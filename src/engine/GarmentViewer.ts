import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type {
  ArtworkAdjustments,
  ArtworkSide,
  CameraPreset,
  GarmentConfig,
  PreviewBackground,
  ArtworkLandmarks,
  SleeveBandTable,
  ViewMode,
} from '../types'
import { DEFAULT_ADJUSTMENTS, DEFAULT_FABRIC_COLOR } from '../types'
import { canvasToPngBlob, downloadBlob, exportFilename } from './exportPng'
import {
  applyProjectionShader,
  canvasToTexture,
  computeContainFit,
  createProjectionUniforms,
  disposeTexture,
  setArtworkLandmarks,
  setModelLandmarks,
  setSleeveFrames,
  type ArtworkProjectionState,
  type ProjectionUniforms,
} from './projectionMaterial'
import { FABRIC_PRESETS, type FabricPresetId } from '../materials/fabricPresets'
import { defaultFabricAssignment, defaultFabricPreset, type FabricAssignment } from '../materials/fabricRegions'
import { assignFabricFrames } from './fabric/fabricFrames'
import { fabricZoomReveal, setFabricPreset } from './fabric/fabricShader'
import { disposeFabricMaps } from './fabric/fabricTextures'
import { fallbackArtworkLandmarks } from '../artwork/landmarks'
import {
  applyDetailShader,
  computeStudioOcclusion,
  createStudioLightingUniforms,
} from './studioLighting'
import {
  computeModelLandmarks,
  computeProjectionBounds,
  computeSleeveFrames,
  emptySleeveBands,
  regionKindFromMaterial,
  sleeveBandsToTexture,
  type ProjectionBounds,
} from './silhouette'

const LIGHT_BG = new THREE.Color('#d9d8d4')
const DARK_BG = new THREE.Color('#2b2c2e')
// Close enough to inspect millimetre-scale textile detail.
const MAX_ZOOM = 12

const PRESET_AZIMUTH: Record<CameraPreset, number> = {
  front: 0,
  'front-quarter': Math.PI * 0.22,
  side: Math.PI * 0.5,
  'back-quarter': Math.PI * 0.78,
  back: Math.PI,
}

interface LoadedGarment {
  config: GarmentConfig
  root: THREE.Object3D
  bounds: THREE.Box3
  projectionBounds: ProjectionBounds
  fabricMaterials: THREE.MeshStandardMaterial[]
  detailObjects: THREE.Object3D[]
  panelMaterials: Map<string, THREE.MeshStandardMaterial>
  hasUv1: boolean
}

export class GarmentViewer {
  readonly canvas: HTMLCanvasElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.OrthographicCamera
  private readonly controls: OrbitControls
  private readonly loader = new GLTFLoader()
  private readonly lighting = createStudioLightingUniforms()
  private garment: LoadedGarment | null = null
  private uniforms: ProjectionUniforms | null = null
  private frontArt: ArtworkProjectionState = {
    texture: null,
    bands: null,
    landmarks: fallbackArtworkLandmarks(),
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    fit: { x: 1, y: 1 },
  }
  private backArt: ArtworkProjectionState = {
    texture: null,
    bands: null,
    landmarks: fallbackArtworkLandmarks(),
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    fit: { x: 1, y: 1 },
  }
  private alignmentVisible = false
  private readonly alignmentGroup = new THREE.Group()
  private frontOverlay: THREE.Mesh | null = null
  private backOverlay: THREE.Mesh | null = null
  private atlasTexture: THREE.CanvasTexture | null = null
  private fabricColor = DEFAULT_FABRIC_COLOR
  private lowerColor: string | null = null
  private innerColor: string | null = null
  private interiorColor = '#8d8a84'
  private zipperVisible = true
  private pocketsVisible = true
  private readonly fabricZoom = { value: 0 }
  private fabricAssignment: { garmentId: string; assignment: FabricAssignment } | null = null
  private frameId = 0
  private disposed = false
  private cameraAnim: { from: THREE.Spherical; to: THREE.Spherical; start: number } | null = null
  private readonly target = new THREE.Vector3(0, 0.41, 0)
  private frustumHeight = 1.15
  private minFrustumWidth = 0
  private resizeObserver: ResizeObserver
  private reducedMotion = false

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.shadowMap.enabled = false
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

    this.scene = new THREE.Scene()
    this.scene.background = LIGHT_BG.clone()

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20)
    this.camera.position.set(0, 0.41, 2.2)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = !this.reducedMotion
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = true
    this.controls.screenSpacePanning = true
    this.controls.minZoom = 0.55
    this.controls.maxZoom = MAX_ZOOM
    this.controls.target.copy(this.target)
    this.controls.autoRotate = false
    this.controls.autoRotateSpeed = 0.7

    this.alignmentGroup.name = 'alignment-overlay'
    this.alignmentGroup.visible = false
    this.scene.add(this.alignmentGroup)

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(1.4, 48),
      new THREE.ShadowMaterial({ opacity: 0.12 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = 0
    ground.receiveShadow = true
    ground.name = 'studio-ground'
    this.scene.add(ground)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(canvas.parentElement ?? canvas)
    this.resize()
    this.tick()
  }

  async loadGarment(config: GarmentConfig, modelUrl: string): Promise<void> {
    this.clearGarment()
    this.fabricColor = config.fabricDefaults?.upper ?? this.fabricColor
    this.lowerColor = config.fabricDefaults?.shorts ?? null
    this.innerColor = config.fabricDefaults?.innerShorts ?? config.fabricDefaults?.shorts ?? null
    this.interiorColor = config.fabricDefaults?.interior ?? '#8d8a84'
    const gltf = await this.loader.loadAsync(modelUrl)
    const root = gltf.scene
    const uniforms = createProjectionUniforms(config, this.lighting)
    const exteriorMeshes: THREE.Mesh[] = []
    const fabricMaterials: THREE.MeshStandardMaterial[] = []
    const detailObjects: THREE.Object3D[] = []
    const panelMaterials = new Map<string, THREE.MeshStandardMaterial>()
    const regionByMaterial = new Map(config.regions.map((region) => [region.material, region]))
    let hasUv1 = false
    const fabricPanels: Parameters<typeof assignFabricFrames>[0] = []

    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      if (object.geometry.getAttribute('uv1')) hasUv1 = true
      object.castShadow = true
      object.receiveShadow = true
      const source = object.material
      const materials = Array.isArray(source) ? source : [source]
      const next = materials.map((material) => {
        const name = material.name || ''
        const region = regionByMaterial.get(name)
        const isDetail = name.startsWith(config.detailPrefix)
        const isInterior = region ? !region.projectArtwork : name === 'Fabric_Interior'
        const std = new THREE.MeshStandardMaterial({
          color: isDetail ? '#c8c4bc' : this.regionBaseColor(config, region, isInterior),
          roughness: isDetail ? 0.62 : 0.86,
          metalness: isDetail ? 0.08 : 0.0,
          side: isInterior ? THREE.DoubleSide : THREE.FrontSide,
        })
        std.name = name
        if (!isDetail) {
          const local = applyProjectionShader(std, uniforms, !isInterior, regionKindFromMaterial(name))
          local.fabric.uFabricZoom = this.fabricZoom
          if (region) fabricPanels.push({ regionId: region.id, mesh: object, uniforms: local.fabric })
          std.userData.projectArtwork = !isInterior
          fabricMaterials.push(std)
          std.userData.regionId = region?.id ?? null
          std.userData.defaultColor = region?.defaultColor ?? null
          if (region) panelMaterials.set(region.id, std)
          if (!isInterior) exteriorMeshes.push(object)
        } else {
          applyDetailShader(std, this.lighting)
        }
        material.dispose()
        return std
      })
      object.material = next.length === 1 ? next[0] : next
      if (object.name.startsWith(config.detailPrefix) || materials.some((m) => m.name.startsWith(config.detailPrefix))) {
        detailObjects.push(object)
      }
    })

    this.scene.add(root)
    assignFabricFrames(fabricPanels)
    computeStudioOcclusion(root, exteriorMeshes)
    const bounds = new THREE.Box3().setFromObject(root)
    const projectionBounds = computeProjectionBounds(root, {
      minX: config.projection.modelBounds.x[0],
      maxX: config.projection.modelBounds.x[1],
      minY: config.projection.modelBounds.y[0],
      maxY: config.projection.modelBounds.y[1],
    })
    uniforms.uBoundsMin.value.set(projectionBounds.minX, projectionBounds.minY, config.projection.modelBounds.z[0])
    uniforms.uBoundsMax.value.set(projectionBounds.maxX, projectionBounds.maxY, config.projection.modelBounds.z[1])
    setSleeveFrames(uniforms, computeSleeveFrames(root).left, computeSleeveFrames(root).right)
    setModelLandmarks(uniforms, computeModelLandmarks(root))
    this.garment = { config, root, bounds, projectionBounds, fabricMaterials, detailObjects, panelMaterials, hasUv1 }
    this.uniforms = uniforms
    this.applyFabricColor()
    this.applyFabricMaterials()
    this.applyArtworkUniforms()
    this.setZipperVisible(this.zipperVisible)
    this.setPocketsVisible(this.pocketsVisible)
    this.frameGarment()
    this.updateAlignmentOverlay()
    this.setCameraPreset('front-quarter', false)
  }

  setArtwork(
    side: ArtworkSide,
    canvas: HTMLCanvasElement | null,
    adjustments: ArtworkAdjustments,
    sleeveBands?: SleeveBandTable | null,
    landmarks?: ArtworkLandmarks | null,
  ): void {
    const slot = side === 'front' ? this.frontArt : this.backArt
    disposeTexture(slot.texture)
    disposeTexture(slot.bands)
    slot.texture = canvas ? canvasToTexture(canvas) : null
    slot.bands = canvas ? sleeveBandsToTexture(sleeveBands ?? emptySleeveBands(canvas.height)) : null
    slot.landmarks = landmarks ?? fallbackArtworkLandmarks()
    slot.adjustments = { ...adjustments }
    if (canvas && this.garment) {
      const bounds = this.garment.projectionBounds
      slot.fit = computeContainFit(
        canvas.width,
        canvas.height,
        bounds.maxX - bounds.minX,
        bounds.maxY - bounds.minY,
      )
    } else {
      slot.fit = { x: 1, y: 1 }
    }
    if (side === 'front') this.frontArt = slot
    else this.backArt = slot
    if (side === 'front' && canvas) this.setZipperVisible(false)
    this.applyArtworkUniforms()
    this.updateAlignmentOverlay()
  }

  setAdjustments(side: ArtworkSide, adjustments: ArtworkAdjustments): void {
    const slot = side === 'front' ? this.frontArt : this.backArt
    slot.adjustments = { ...adjustments }
    this.applyArtworkUniforms()
  }

  hasTemplateUv(): boolean {
    return this.garment?.hasUv1 ?? false
  }

  setTemplateAtlas(canvas: HTMLCanvasElement | null): void {
    if (this.garment) {
      for (const material of this.garment.fabricMaterials) material.map = null
    }
    disposeTexture(this.atlasTexture)
    this.atlasTexture = canvas ? canvasToTexture(canvas, 1) : null
    if (this.uniforms) this.uniforms.uUseAtlas.value = this.atlasTexture ? 1 : 0
    if (!this.garment) return
    for (const material of this.garment.fabricMaterials) {
      const projectArtwork = material.userData.projectArtwork === true
      const localUniforms = material.userData.projectionUniforms as ProjectionUniforms | undefined
      if (localUniforms) localUniforms.uUseAtlas.value = this.atlasTexture && projectArtwork ? 1 : 0
      if (this.atlasTexture && projectArtwork) {
        material.map = this.atlasTexture
        material.color.set('#ffffff')
      } else {
        material.map = null
        material.color.set(this.materialDisplayColor(material))
      }
      material.needsUpdate = true
    }
  }

  setPanelArtwork(regionId: string, canvas: HTMLCanvasElement | null): void {
    if (!this.garment) return
    const material = this.garment.panelMaterials.get(regionId)
    if (!material) return
    const localUniforms = material.userData.projectionUniforms as ProjectionUniforms | undefined
    if (!localUniforms) return
    disposeTexture(localUniforms.uPanelMap.value)
    if (!canvas) {
      localUniforms.uPanelMap.value = null
      localUniforms.uHasPanel.value = 0
      return
    }
    localUniforms.uPanelMap.value = canvasToTexture(canvas)
    localUniforms.uHasPanel.value = 1
  }

  setAlignmentVisible(visible: boolean): void {
    this.alignmentVisible = visible
    this.alignmentGroup.visible = visible
    this.updateAlignmentOverlay()
  }

  /** Sets the fabric preset of each region. Safe to call before the garment loads. */
  setFabricMaterials(garmentId: string, assignment: FabricAssignment): void {
    this.fabricAssignment = { garmentId, assignment: { ...assignment } }
    this.applyFabricMaterials()
  }

  setFabricColor(hex: string): void {
    this.fabricColor = hex
    this.applyFabricColor()
  }

  setFabricPalette(palette: {
    upper: string
    lower?: string | null
    inner?: string | null
    interior?: string | null
  }): void {
    this.fabricColor = palette.upper
    this.lowerColor = palette.lower ?? null
    this.innerColor = palette.inner ?? null
    this.interiorColor = palette.interior ?? '#8d8a84'
    this.applyFabricColor()
  }

  setBackground(background: PreviewBackground): void {
    this.scene.background = (background === 'light' ? LIGHT_BG : DARK_BG).clone()
    const ground = this.scene.getObjectByName('studio-ground')
    if (ground instanceof THREE.Mesh && ground.material instanceof THREE.ShadowMaterial) {
      ground.material.opacity = background === 'light' ? 0.12 : 0.22
    }
  }

  setViewMode(mode: ViewMode): void {
    this.lighting.uColorCheck.value = mode === 'color-check' ? 1 : 0
  }

  setZipperVisible(visible: boolean): void {
    this.zipperVisible = visible
    if (!this.garment) return
    const prefix = this.garment.config.zipperDetailPrefix ?? this.garment.config.detailPrefix
    for (const object of this.garment.detailObjects) {
      if (object.name.startsWith(prefix) || this.objectHasMaterialPrefix(object, prefix)) {
        object.visible = visible
      }
    }
  }

  setPocketsVisible(visible: boolean): void {
    this.pocketsVisible = visible
    if (!this.garment?.config.pocketDetailToggle) return
    const prefix = this.garment.config.pocketDetailPrefix
    if (!prefix) return
    for (const object of this.garment.detailObjects) {
      if (object.name.startsWith(prefix) || this.objectHasMaterialPrefix(object, prefix)) {
        object.visible = visible
      }
    }
  }

  setAutoRotate(enabled: boolean): void {
    this.controls.autoRotate = enabled && !this.reducedMotion
  }

  setCameraPreset(preset: CameraPreset, animate = true): void {
    const spherical = new THREE.Spherical(2.2, Math.PI / 2, PRESET_AZIMUTH[preset])
    if (!animate || this.reducedMotion) {
      this.applySpherical(spherical)
      return
    }
    const current = new THREE.Spherical().setFromVector3(
      this.camera.position.clone().sub(this.controls.target),
    )
    this.cameraAnim = { from: current, to: spherical, start: performance.now() }
  }

  resetCamera(): void {
    this.controls.target.copy(this.target)
    this.camera.zoom = 1
    this.camera.updateProjectionMatrix()
    this.setCameraPreset('front-quarter')
  }

  getZoom(): number {
    return this.camera.zoom
  }

  adjustZoom(direction: 1 | -1): number {
    const factor = direction > 0 ? 1.12 : 1 / 1.12
    const next = Math.min(this.controls.maxZoom, Math.max(this.controls.minZoom, this.camera.zoom * factor))
    this.camera.zoom = next
    this.camera.updateProjectionMatrix()
    return next
  }

  onCameraChange(listener: () => void): () => void {
    const handler = () => listener()
    this.controls.addEventListener('change', handler)
    return () => this.controls.removeEventListener('change', handler)
  }

  getNearestPreset(): CameraPreset {
    const offset = this.camera.position.clone().sub(this.controls.target)
    const spherical = new THREE.Spherical().setFromVector3(offset)
    let theta = spherical.theta
    while (theta < 0) theta += Math.PI * 2
    while (theta >= Math.PI * 2) theta -= Math.PI * 2
    let best: CameraPreset = 'front'
    let bestDelta = Infinity
    for (const [preset, azimuth] of Object.entries(PRESET_AZIMUTH) as Array<[CameraPreset, number]>) {
      const delta = Math.abs(Math.atan2(Math.sin(theta - azimuth), Math.cos(theta - azimuth)))
      if (delta < bestDelta) {
        best = preset
        bestDelta = delta
      }
    }
    return best
  }

  async exportPng(options: {
    size: 2048 | 4096
    transparent: boolean
    garmentId: string
  }): Promise<void> {
    const maxSize = this.renderer.capabilities.maxTextureSize
    const size = Math.min(options.size, maxSize)
    const width = this.canvas.clientWidth || 1
    const height = this.canvas.clientHeight || 1
    const aspect = width / height
    const exportWidth = aspect >= 1 ? size : Math.round(size * aspect)
    const exportHeight = aspect >= 1 ? Math.round(size / aspect) : size

    const previousTarget = this.renderer.getRenderTarget()
    const previousSize = new THREE.Vector2()
    this.renderer.getSize(previousSize)
    const previousPixelRatio = this.renderer.getPixelRatio()
    const previousBackground = this.scene.background
    const previousClear = this.renderer.getClearAlpha()
    const ground = this.scene.getObjectByName('studio-ground')
    const groundVisible = ground?.visible ?? true

    const target = new THREE.WebGLRenderTarget(exportWidth, exportHeight, {
      samples: 4,
      colorSpace: THREE.SRGBColorSpace,
    })

    try {
      if (options.transparent) {
        this.scene.background = null
        this.renderer.setClearColor(0x000000, 0)
        if (ground) ground.visible = false
      }
      this.renderer.setPixelRatio(1)
      this.renderer.setRenderTarget(target)
      this.renderFrame()

      const pixels = new Uint8Array(exportWidth * exportHeight * 4)
      this.renderer.readRenderTargetPixels(target, 0, 0, exportWidth, exportHeight, pixels)

      const canvas = document.createElement('canvas')
      canvas.width = exportWidth
      canvas.height = exportHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('PNG export is unavailable.')
      const image = ctx.createImageData(exportWidth, exportHeight)
      for (let y = 0; y < exportHeight; y += 1) {
        const src = (exportHeight - 1 - y) * exportWidth * 4
        const dst = y * exportWidth * 4
        image.data.set(pixels.subarray(src, src + exportWidth * 4), dst)
      }
      ctx.putImageData(image, 0, 0)
      const blob = await canvasToPngBlob(canvas)
      downloadBlob(blob, exportFilename(options.garmentId, this.getNearestPreset()))
    } finally {
      target.dispose()
      this.renderer.setRenderTarget(previousTarget)
      this.renderer.setPixelRatio(previousPixelRatio)
      this.renderer.setSize(previousSize.x, previousSize.y, false)
      this.scene.background = previousBackground
      this.renderer.setClearAlpha(previousClear)
      if (ground) ground.visible = groundVisible
      this.resize()
    }
  }

  resize(): void {
    const parent = this.canvas.parentElement
    const width = parent?.clientWidth || this.canvas.clientWidth || 1
    const height = parent?.clientHeight || this.canvas.clientHeight || 1
    this.renderer.setSize(width, height, false)
    this.updateCameraFrustum(width / height)
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.frameId)
    this.resizeObserver.disconnect()
    this.controls.dispose()
    this.clearGarment()
    disposeFabricMaps()
    this.renderer.dispose()
  }

  private tick = (): void => {
    if (this.disposed) return
    this.frameId = requestAnimationFrame(this.tick)
    if (this.cameraAnim) {
      const t = Math.min(1, (performance.now() - this.cameraAnim.start) / 420)
      const eased = 1 - (1 - t) ** 3
      const spherical = new THREE.Spherical(
        THREE.MathUtils.lerp(this.cameraAnim.from.radius, this.cameraAnim.to.radius, eased),
        THREE.MathUtils.lerp(this.cameraAnim.from.phi, this.cameraAnim.to.phi, eased),
        lerpAngle(this.cameraAnim.from.theta, this.cameraAnim.to.theta, eased),
      )
      this.applySpherical(spherical)
      if (t >= 1) this.cameraAnim = null
    }
    this.controls.update()
    this.renderFrame()
  }

  private renderFrame(): void {
    const dx = this.camera.position.x - this.controls.target.x
    const dz = this.camera.position.z - this.controls.target.z
    const length = Math.hypot(dx, dz)
    if (length > 1e-4) this.lighting.uStudioYaw.value.set(dx / length, dz / length)
    this.fabricZoom.value = fabricZoomReveal(this.camera.zoom)
    this.renderer.render(this.scene, this.camera)
  }

  private applySpherical(spherical: THREE.Spherical): void {
    const offset = new THREE.Vector3().setFromSpherical(spherical)
    this.camera.position.copy(this.controls.target).add(offset)
    this.camera.lookAt(this.controls.target)
    this.controls.update()
  }

  private frameGarment(): void {
    if (!this.garment) return
    const bounds = this.garment.bounds.clone()
    const configBounds = this.garment.config.projection.modelBounds
    if (!Number.isFinite(bounds.min.x) || bounds.isEmpty()) {
      bounds.min.set(configBounds.x[0], configBounds.y[0], configBounds.z[0])
      bounds.max.set(configBounds.x[1], configBounds.y[1], configBounds.z[1])
    }
    bounds.getCenter(this.target)
    this.controls.target.copy(this.target)
    const size = bounds.getSize(new THREE.Vector3())
    const configSizeY = configBounds.y[1] - configBounds.y[0]
    const configSizeX = configBounds.x[1] - configBounds.x[0]
    this.frustumHeight = Math.max(size.y * 1.38, size.x * 1.55, configSizeY * 1.38, configSizeX * 1.55, 0.9)
    this.minFrustumWidth = this.garment.config.fitCameraToWidth ? Math.max(size.x, configSizeX) * 1.2 : 0
    const radius = Math.max(2.2, size.length() * 1.7)
    this.camera.near = 0.01
    this.camera.far = Math.max(20, radius * 6)
    const ground = this.scene.getObjectByName('studio-ground')
    if (ground) ground.position.y = bounds.min.y - 0.002
    this.camera.zoom = 1
    this.updateCameraFrustum((this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1))
  }

  private updateCameraFrustum(aspect: number): void {
    const halfH = Math.max(this.frustumHeight, this.minFrustumWidth / Math.max(aspect, 0.01)) / 2
    const halfW = halfH * aspect
    this.camera.left = -halfW
    this.camera.right = halfW
    this.camera.top = halfH
    this.camera.bottom = -halfH
    this.camera.updateProjectionMatrix()
  }

  private applyFabricMaterials(): void {
    if (!this.garment) return
    const { config, fabricMaterials } = this.garment
    const fallback = defaultFabricPreset(config)
    const assignment =
      this.fabricAssignment?.garmentId === config.id ? this.fabricAssignment.assignment : defaultFabricAssignment(config)
    for (const material of fabricMaterials) {
      const local = material.userData.projectionUniforms as ProjectionUniforms | undefined
      if (!local) continue
      const regionId = material.userData.regionId as string | null
      const preset: FabricPresetId = (regionId && assignment[regionId]) || fallback
      // Linings are mostly hidden and read better with a quieter surface.
      const strength = regionId === 'interior' ? 0.5 : 1
      setFabricPreset(local.fabric, preset, strength)
      material.roughness = FABRIC_PRESETS[preset].roughness
    }
  }

  private applyFabricColor(): void {
    if (!this.uniforms) return
    this.uniforms.uFabricColor.value.set(this.fabricColor)
    this.uniforms.uInteriorColor.value.set(this.interiorColor)
    if (!this.garment) return
    for (const material of this.garment.fabricMaterials) {
      const display = material.map ? '#ffffff' : this.materialDisplayColor(material)
      material.color.set(display)
      const localUniforms = material.userData.projectionUniforms as ProjectionUniforms | undefined
      if (!localUniforms) continue
      localUniforms.uFabricColor.value.set(display)
      const regionId = typeof material.userData.regionId === 'string' ? material.userData.regionId : null
      localUniforms.uInteriorColor.value.set(
        regionId === 'inner-shorts' ? (this.innerColor ?? this.interiorColor) : this.interiorColor,
      )
    }
  }

  private regionBaseColor(
    config: GarmentConfig,
    region: GarmentConfig['regions'][number] | undefined,
    isInterior: boolean,
  ): string {
    if (region?.defaultColor) return region.defaultColor
    if (region?.id === 'inner-shorts') return config.fabricDefaults?.innerShorts ?? this.innerColor ?? '#231f20'
    if (isInterior || region?.id === 'interior') {
      return config.fabricDefaults?.interior ?? this.interiorColor
    }
    if (this.isLowerRegion(region?.id)) return config.fabricDefaults?.shorts ?? this.lowerColor ?? this.fabricColor
    return config.fabricDefaults?.upper ?? this.fabricColor
  }

  private isLowerRegion(regionId: string | null | undefined): boolean {
    return Boolean(
      regionId &&
        (regionId === 'shorts' ||
          regionId.endsWith('-leg') ||
          regionId.endsWith('-leg-gripper') ||
          regionId === 'inner-shorts'),
    )
  }

  private materialDisplayColor(material: THREE.MeshStandardMaterial): string {
    const regionId = typeof material.userData.regionId === 'string' ? material.userData.regionId : null
    const projectArtwork = material.userData.projectArtwork === true
    if (!projectArtwork) {
      if (regionId === 'inner-shorts') return this.innerColor ?? material.userData.defaultColor ?? '#231f20'
      return this.interiorColor
    }
    if (this.isLowerRegion(regionId) && this.lowerColor) return this.lowerColor
    return this.fabricColor
  }

  private objectHasMaterialPrefix(object: THREE.Object3D, prefix: string): boolean {
    if (!(object instanceof THREE.Mesh)) return false
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    return materials.some((material) => material.name.startsWith(prefix))
  }

  private applyArtworkUniforms(): void {
    if (!this.uniforms) return
    this.uniforms.uFrontMap.value = this.frontArt.texture
    this.uniforms.uBackMap.value = this.backArt.texture
    if (this.frontArt.bands) this.uniforms.uFrontBands.value = this.frontArt.bands
    if (this.backArt.bands) this.uniforms.uBackBands.value = this.backArt.bands
    setArtworkLandmarks(this.uniforms, 'front', this.frontArt.landmarks)
    setArtworkLandmarks(this.uniforms, 'back', this.backArt.landmarks)
    this.uniforms.uHasFront.value = this.frontArt.texture ? 1 : 0
    this.uniforms.uHasBack.value = this.backArt.texture ? 1 : 0
    this.uniforms.uFrontOffset.value.set(
      this.frontArt.adjustments.offsetX,
      this.frontArt.adjustments.offsetY,
    )
    this.uniforms.uBackOffset.value.set(
      this.backArt.adjustments.offsetX,
      this.backArt.adjustments.offsetY,
    )
    this.uniforms.uFrontScale.value = this.frontArt.adjustments.scale
    this.uniforms.uBackScale.value = this.backArt.adjustments.scale
    this.uniforms.uFrontRotation.value = THREE.MathUtils.degToRad(this.frontArt.adjustments.rotation)
    this.uniforms.uBackRotation.value = THREE.MathUtils.degToRad(this.backArt.adjustments.rotation)
    this.uniforms.uFrontFit.value.set(this.frontArt.fit.x, this.frontArt.fit.y)
    this.uniforms.uBackFit.value.set(this.backArt.fit.x, this.backArt.fit.y)
  }

  private clearGarment(): void {
    if (!this.garment) return
    this.scene.remove(this.garment.root)
    this.garment.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.geometry.dispose()
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        if (material instanceof THREE.MeshStandardMaterial) disposeTexture(material.map)
        material.dispose()
      }
    })
    this.garment = null
    this.uniforms = null
    disposeTexture(this.atlasTexture)
    this.atlasTexture = null
    this.clearAlignmentOverlay()
  }

  private updateAlignmentOverlay(): void {
    this.clearAlignmentOverlay()
    if (!this.garment || !this.alignmentVisible) {
      this.alignmentGroup.visible = false
      return
    }
    this.alignmentGroup.visible = true
    const bounds = this.garment.projectionBounds
    const width = bounds.maxX - bounds.minX
    const height = bounds.maxY - bounds.minY
    const cx = (bounds.minX + bounds.maxX) / 2
    const cy = (bounds.minY + bounds.maxY) / 2
    const zFront = this.garment.config.projection.modelBounds.z[1] + 0.012
    const zBack = this.garment.config.projection.modelBounds.z[0] - 0.012

    if (this.frontArt.texture) {
      this.frontOverlay = this.makeOverlayMesh(
        this.frontArt.texture,
        width * this.frontArt.fit.x,
        height * this.frontArt.fit.y,
      )
      this.frontOverlay.position.set(
        cx + this.frontArt.adjustments.offsetX * width,
        cy - this.frontArt.adjustments.offsetY * height,
        zFront,
      )
      this.alignmentGroup.add(this.frontOverlay)
    }
    if (this.backArt.texture) {
      this.backOverlay = this.makeOverlayMesh(
        this.backArt.texture,
        width * this.backArt.fit.x,
        height * this.backArt.fit.y,
      )
      this.backOverlay.position.set(
        cx - this.backArt.adjustments.offsetX * width,
        cy - this.backArt.adjustments.offsetY * height,
        zBack,
      )
      this.backOverlay.rotation.y = Math.PI
      this.alignmentGroup.add(this.backOverlay)
    }
  }

  private makeOverlayMesh(texture: THREE.Texture, width: number, height: number): THREE.Mesh {
    const overlayTexture = texture.clone()
    overlayTexture.flipY = true
    overlayTexture.needsUpdate = true
    const material = new THREE.MeshBasicMaterial({
      map: overlayTexture,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
    mesh.renderOrder = 4
    return mesh
  }

  private clearAlignmentOverlay(): void {
    for (const child of [...this.alignmentGroup.children]) {
      this.alignmentGroup.remove(child)
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose()
        if (child.material instanceof THREE.MeshBasicMaterial) {
          child.material.map?.dispose()
          child.material.dispose()
        }
      }
    }
    this.frontOverlay = null
    this.backOverlay = null
  }
}

function lerpAngle(from: number, to: number, t: number): number {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + delta * t
}

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}
