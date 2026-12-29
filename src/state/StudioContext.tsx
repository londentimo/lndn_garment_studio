import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { detectBandColor, detectFabricColor, normalizeHex } from '../artwork/color'
import { fileToCanvas, canvasToObjectUrl } from '../artwork/loadImage'
import { extractTemplateViews } from '../artwork/extractTemplateViews'
import { prepareArtwork, yieldToBrowser } from '../artwork/prepare'
import {
  composeTemplateAtlas,
  isFullTemplateArtboard,
  shouldUseTemplateAtlas,
} from '../artwork/templateAtlas'
import { loadGarmentConfig, loadGarmentIndex } from '../garments/registry'
import type {
  ArtworkAdjustments,
  ArtworkSide,
  ArtworkSlotState,
  CameraPreset,
  GarmentConfig,
  GarmentSummary,
  PanelArtworkState,
  PreviewBackground,
  ViewMode,
} from '../types'
import { DEFAULT_ADJUSTMENTS, DEFAULT_FABRIC_COLOR } from '../types'
import { GarmentViewer, isWebGLAvailable } from '../engine/GarmentViewer'
import type { FabricPresetId } from '../materials/fabricPresets'
import {
  defaultFabricAssignment,
  resolveFabricZones,
  type FabricAssignment,
  type FabricZone,
} from '../materials/fabricRegions'

interface StudioContextValue {
  garments: GarmentSummary[]
  garment: GarmentConfig | null
  garmentId: string | null
  libraryError: string | null
  modelError: string | null
  modelLoading: boolean
  webglAvailable: boolean
  sidebarOpen: boolean
  background: PreviewBackground
  viewMode: ViewMode
  zipperVisible: boolean
  pocketsVisible: boolean
  autoRotate: boolean
  cameraPreset: CameraPreset
  fabricColor: string
  lowerColor: string | null
  autoColor: boolean
  hexDraft: string
  fabricZones: FabricZone[]
  fabricAssignment: FabricAssignment
  fabricCustomized: boolean
  front: ArtworkSlotState
  back: ArtworkSlotState
  template: ArtworkSlotState
  mappingMode: 'atlas' | 'projection'
  atlasPreviewUrl: string | null
  atlasDebugVisible: boolean
  panels: PanelArtworkState[]
  panelsOpen: boolean
  adjustmentsOpen: boolean
  alignmentVisible: boolean
  exporting: boolean
  exportError: string | null
  viewer: GarmentViewer | null
  setViewer: (viewer: GarmentViewer | null) => void
  setSidebarOpen: (open: boolean) => void
  selectGarment: (id: string) => Promise<void>
  uploadArtwork: (side: ArtworkSide, file: File) => Promise<void>
  uploadTemplate: (file: File) => Promise<void>
  removeArtwork: (side: ArtworkSide) => void
  removeTemplate: () => void
  restoreArtwork: (side: ArtworkSide) => Promise<void>
  updateAdjustments: (side: ArtworkSide, patch: Partial<ArtworkAdjustments>) => void
  resetAdjustments: (side: ArtworkSide) => void
  fitArtwork: (side: ArtworkSide) => void
  setFabricColor: (hex: string) => void
  setFabricPreset: (regionIds: string[], preset: FabricPresetId) => void
  resetFabricPresets: () => void
  setHexDraft: (value: string) => void
  commitHex: () => void
  setAutoColor: (enabled: boolean) => void
  detectColorFromArtwork: () => void
  setBackground: (background: PreviewBackground) => void
  setViewMode: (mode: ViewMode) => void
  setZipperVisible: (visible: boolean) => void
  setPocketsVisible: (visible: boolean) => void
  setAutoRotate: (enabled: boolean) => void
  setCameraPreset: (preset: CameraPreset) => void
  resetCamera: () => void
  setPanelsOpen: (open: boolean) => void
  setAdjustmentsOpen: (open: boolean) => void
  setAlignmentVisible: (visible: boolean) => void
  setAtlasDebugVisible: (visible: boolean) => void
  uploadPanel: (regionId: string, file: File) => Promise<void>
  removePanel: (regionId: string) => void
  exportPng: (size: 2048 | 4096, transparent: boolean) => Promise<void>
}

const StudioContext = createContext<StudioContextValue | null>(null)

function emptySlot(): ArtworkSlotState {
  return {
    fileName: null,
    originalUrl: null,
    thumbnailUrl: null,
    prepared: null,
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    processing: false,
    error: null,
  }
}

function revokeSlot(slot: ArtworkSlotState): void {
  if (slot.originalUrl) URL.revokeObjectURL(slot.originalUrl)
  if (slot.thumbnailUrl) URL.revokeObjectURL(slot.thumbnailUrl)
}

export function StudioProvider({ children }: { children: ReactNode }) {
  const originals = useRef<{
    front: HTMLCanvasElement | null
    back: HTMLCanvasElement | null
    template: HTMLCanvasElement | null
  }>({
    front: null,
    back: null,
    template: null,
  })
  const extractedFromTemplate = useRef<{ front: boolean; back: boolean }>({
    front: false,
    back: false,
  })
  // Views cut from a transparent template keep their authored alpha when reprocessed.
  const preservedAlphaViews = useRef(new WeakSet<HTMLCanvasElement>())
  const [garments, setGarments] = useState<GarmentSummary[]>([])
  const [garment, setGarment] = useState<GarmentConfig | null>(null)
  const [garmentId, setGarmentId] = useState<string | null>(null)
  const [libraryError, setLibraryError] = useState<string | null>(null)
  const [modelError, setModelError] = useState<string | null>(null)
  const [modelLoading, setModelLoading] = useState(false)
  const [webglAvailable] = useState(() => isWebGLAvailable())
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [background, setBackgroundState] = useState<PreviewBackground>('light')
  const [viewMode, setViewModeState] = useState<ViewMode>('studio')
  const [zipperVisible, setZipperVisibleState] = useState(true)
  const [pocketsVisible, setPocketsVisibleState] = useState(true)
  const [autoRotate, setAutoRotateState] = useState(false)
  const [cameraPreset, setCameraPresetState] = useState<CameraPreset>('front-quarter')
  const [fabricColor, setFabricColorState] = useState(DEFAULT_FABRIC_COLOR)
  const [lowerColor, setLowerColorState] = useState<string | null>(null)
  const [autoColor, setAutoColorState] = useState(true)
  const [hexDraft, setHexDraft] = useState(DEFAULT_FABRIC_COLOR)
  // Material choices are kept per garment for the session.
  const [fabricChoices, setFabricChoices] = useState<Record<string, FabricAssignment>>({})
  const fabricZones = useMemo(() => (garment ? resolveFabricZones(garment) : []), [garment])
  const fabricDefaults = useMemo(() => (garment ? defaultFabricAssignment(garment) : {}), [garment])
  const fabricAssignment = useMemo(
    () => ({ ...fabricDefaults, ...(garment ? fabricChoices[garment.id] : undefined) }),
    [fabricChoices, fabricDefaults, garment],
  )
  const fabricCustomized = Object.keys(fabricDefaults).some((id) => fabricAssignment[id] !== fabricDefaults[id])
  const [front, setFront] = useState<ArtworkSlotState>(emptySlot)
  const [back, setBack] = useState<ArtworkSlotState>(emptySlot)
  const [template, setTemplate] = useState<ArtworkSlotState>(emptySlot)
  const [mappingMode, setMappingMode] = useState<'atlas' | 'projection'>('projection')
  const [atlasPreviewUrl, setAtlasPreviewUrl] = useState<string | null>(null)
  const [atlasDebugVisible, setAtlasDebugVisibleState] = useState(false)
  const [panels, setPanels] = useState<PanelArtworkState[]>([])
  const [panelsOpen, setPanelsOpen] = useState(false)
  const [adjustmentsOpen, setAdjustmentsOpen] = useState(false)
  const [alignmentVisible, setAlignmentVisibleState] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [viewer, setViewer] = useState<GarmentViewer | null>(null)
  const frontRef = useRef(front)
  const backRef = useRef(back)
  const fabricColorRef = useRef(fabricColor)
  const lowerColorRef = useRef(lowerColor)
  frontRef.current = front
  backRef.current = back
  fabricColorRef.current = fabricColor
  lowerColorRef.current = lowerColor

  const syncViewerArtwork = useCallback(
    (side: ArtworkSide, slot: ArtworkSlotState) => {
      viewer?.setArtwork(
        side,
        slot.prepared?.canvas ?? null,
        slot.adjustments,
        slot.prepared?.sleeveBands ?? null,
        slot.prepared?.landmarks ?? null,
      )
    },
    [viewer],
  )

  const syncMapping = useCallback(
    (
      nextFront: ArtworkSlotState,
      nextBack: ArtworkSlotState,
      color: string,
      nextLower: string | null = lowerColor,
    ) => {
      if (!viewer) return
      const useAtlas = shouldUseTemplateAtlas(garment?.templateMapping, {
        templateCanvas: null,
        frontCanvas: nextFront.prepared?.canvas ?? null,
        backCanvas: nextBack.prepared?.canvas ?? null,
        hasUv1: viewer.hasTemplateUv(),
      })
      setMappingMode(useAtlas ? 'atlas' : 'projection')
      if (useAtlas && garment?.templateMapping) {
        const atlas = composeTemplateAtlas({
          mapping: garment.templateMapping,
          fabricColor: color,
          lowerColor: nextLower ?? garment.fabricDefaults?.shorts ?? undefined,
          front: nextFront.prepared
            ? { canvas: nextFront.prepared.canvas, adjustments: nextFront.adjustments }
            : null,
          back: nextBack.prepared
            ? { canvas: nextBack.prepared.canvas, adjustments: nextBack.adjustments }
            : null,
        })
        viewer.setTemplateAtlas(atlas)
        void canvasToObjectUrl(atlas).then((url) => {
          setAtlasPreviewUrl((current) => {
            if (current) URL.revokeObjectURL(current)
            return url
          })
        })
        return
      }
      viewer.setTemplateAtlas(null)
      setAtlasPreviewUrl((current) => {
        if (current) URL.revokeObjectURL(current)
        return null
      })
      viewer.setArtwork(
        'front',
        nextFront.prepared?.canvas ?? null,
        nextFront.adjustments,
        nextFront.prepared?.sleeveBands ?? null,
        nextFront.prepared?.landmarks ?? null,
      )
      viewer.setArtwork(
        'back',
        nextBack.prepared?.canvas ?? null,
        nextBack.adjustments,
        nextBack.prepared?.sleeveBands ?? null,
        nextBack.prepared?.landmarks ?? null,
      )
    },
    [garment, lowerColor, viewer],
  )

  const applyGarmentPalette = useCallback(
    (config: GarmentConfig, upper: string, lower: string | null) => {
      viewer?.setFabricPalette({
        upper,
        lower: lower ?? config.fabricDefaults?.shorts ?? null,
        inner: config.fabricDefaults?.innerShorts ?? null,
        interior: config.fabricDefaults?.interior ?? null,
      })
    },
    [viewer],
  )

  const colorsFromArtwork = (canvas: HTMLCanvasElement, config: GarmentConfig | null) => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) {
      return {
        upper: DEFAULT_FABRIC_COLOR,
        lower: config?.fabricDefaults?.shorts ?? null,
      }
    }
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    if (config?.fabricDefaults?.shorts) {
      return {
        upper: detectBandColor(image, 0.08, 0.46),
        lower: detectBandColor(image, 0.56, 0.94),
      }
    }
    return { upper: detectFabricColor(image), lower: null }
  }

  useEffect(() => {
    frontRef.current = front
    backRef.current = back
    fabricColorRef.current = fabricColor
    lowerColorRef.current = lowerColor
  }, [front, back, fabricColor, lowerColor])

  useEffect(() => {
    let cancelled = false
    loadGarmentIndex()
      .then((items) => {
        if (cancelled) return
        setGarments(items)
        if (items[0]) void selectGarmentInternal(items[0].id)
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLibraryError(error instanceof Error ? error.message : 'The garment library could not be loaded.')
        }
      })
    return () => {
      cancelled = true
    }
    // Initial library load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const selectGarmentInternal = async (id: string) => {
    setModelLoading(true)
    setModelError(null)
    try {
      const config = await loadGarmentConfig(id)
      const summary = (await loadGarmentIndex()).find((item) => item.id === id)
      if (!summary) throw new Error('This garment is not available.')
      const switching = garmentId !== null && garmentId !== id
      const nextUpper = config.fabricDefaults?.upper ?? DEFAULT_FABRIC_COLOR
      const nextLower = config.fabricDefaults?.shorts ?? null
      if (switching) {
        setFront((current) => {
          revokeSlot(current)
          return emptySlot()
        })
        setBack((current) => {
          revokeSlot(current)
          return emptySlot()
        })
        setTemplate((current) => {
          revokeSlot(current)
          return emptySlot()
        })
        originals.current = { front: null, back: null, template: null }
        extractedFromTemplate.current = { front: false, back: false }
        frontRef.current = emptySlot()
        backRef.current = emptySlot()
        setCameraPresetState('front-quarter')
        setZipperVisibleState(true)
        setPocketsVisibleState(true)
        viewer?.setArtwork('front', null, DEFAULT_ADJUSTMENTS, null, null)
        viewer?.setArtwork('back', null, DEFAULT_ADJUSTMENTS, null, null)
        viewer?.setTemplateAtlas(null)
      }
      fabricColorRef.current = nextUpper
      lowerColorRef.current = nextLower
      setFabricColorState(nextUpper)
      setLowerColorState(nextLower)
      setHexDraft(nextUpper)
      setGarment(config)
      setGarmentId(id)
      setPanels(
        config.regions
          .filter((region) => region.panelUpload)
          .map((region) => ({
            regionId: region.id,
            fileName: null,
            thumbnailUrl: null,
            canvas: null,
            error: null,
          })),
      )
    } catch (error) {
      setModelError(error instanceof Error ? error.message : 'The garment model could not be loaded.')
      setModelLoading(false)
    }
  }

  useEffect(() => {
    if (viewer && garment) viewer.setFabricMaterials(garment.id, fabricAssignment)
  }, [viewer, garment, fabricAssignment])

  useEffect(() => {
    if (!viewer || !garment || !garmentId) return
    const summary = garments.find((item) => item.id === garmentId)
    if (!summary) return
    let cancelled = false
    setModelLoading(true)
    viewer
      .loadGarment(garment, summary.modelUrl)
      .then(() => {
        if (cancelled) return
        const currentFront = frontRef.current
        const currentBack = backRef.current
        applyGarmentPalette(garment, fabricColorRef.current, lowerColorRef.current)
        viewer.setBackground(background)
        viewer.setViewMode(viewMode)
        viewer.setZipperVisible(zipperVisible)
        viewer.setPocketsVisible(pocketsVisible)
        viewer.setArtwork('front', currentFront.prepared?.canvas ?? null, currentFront.adjustments, currentFront.prepared?.sleeveBands ?? null, currentFront.prepared?.landmarks ?? null)
        viewer.setArtwork('back', currentBack.prepared?.canvas ?? null, currentBack.adjustments, currentBack.prepared?.sleeveBands ?? null, currentBack.prepared?.landmarks ?? null)
        syncMapping(currentFront, currentBack, fabricColorRef.current, lowerColorRef.current)
        viewer.setAlignmentVisible(alignmentVisible)
        viewer.resetCamera()
        setModelError(null)
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setModelError(error instanceof Error ? error.message : 'The garment model could not be loaded.')
        }
      })
      .finally(() => {
        if (!cancelled) setModelLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [viewer, garment, garmentId, garments])

  const processSlot = async (
    side: ArtworkSide,
    original: HTMLCanvasElement,
    adjustments: ArtworkAdjustments,
    fileName: string,
    originalUrl: string,
  ) => {
    const setter = side === 'front' ? setFront : setBack
    setter((current) => ({ ...current, processing: true, error: null }))
    await yieldToBrowser()
    try {
      const prepared = prepareArtwork(original, adjustments, preservedAlphaViews.current.has(original))
      const thumbnailUrl = await canvasToObjectUrl(prepared.canvas)
      setter((current) => {
        if (current.thumbnailUrl) URL.revokeObjectURL(current.thumbnailUrl)
        const next = {
          ...current,
          fileName,
          originalUrl,
          thumbnailUrl,
          prepared,
          adjustments,
          processing: false,
          error: null,
        }
        syncViewerArtwork(side, next)
        const nextFront = side === 'front' ? next : front
        const nextBack = side === 'back' ? next : back
        const detected = colorsFromArtwork(prepared.canvas, garment)
        const color = autoColor ? detected.upper : fabricColor
        if (autoColor && detected.lower) setLowerColorState(detected.lower)
        syncMapping(nextFront, nextBack, color, autoColor ? detected.lower : lowerColor)
        return next
      })
      if (autoColor) {
        const detected = colorsFromArtwork(prepared.canvas, garment)
        setFabricColorState(detected.upper)
        setHexDraft(detected.upper)
        if (detected.lower) setLowerColorState(detected.lower)
        if (garment) applyGarmentPalette(garment, detected.upper, detected.lower)
      }
      if (side === 'front') {
        setZipperVisibleState(false)
        viewer?.setZipperVisible(false)
      }
    } catch (error) {
      setter((current) => ({
        ...current,
        processing: false,
        error: error instanceof Error ? error.message : 'The image could not be processed.',
      }))
    }
  }

  const slotFromPrepared = async (
    fileName: string,
    originalUrl: string,
    prepared: ReturnType<typeof prepareArtwork>,
  ): Promise<ArtworkSlotState> => {
    const thumbnailUrl = await canvasToObjectUrl(prepared.canvas)
    return {
      fileName,
      originalUrl,
      thumbnailUrl,
      prepared,
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      processing: false,
      error: null,
    }
  }

  const uploadTemplate = async (file: File) => {
    setTemplate((current) => ({ ...current, processing: true, error: null }))
    setFront((current) => ({ ...current, processing: true, error: null }))
    setBack((current) => ({ ...current, processing: true, error: null }))
    try {
      const canvas = await fileToCanvas(file)
      const extracted = extractTemplateViews(canvas, garment?.templateMapping)
      await yieldToBrowser()
      if (extracted.preserveAlpha) {
        preservedAlphaViews.current.add(extracted.front)
        preservedAlphaViews.current.add(extracted.back)
      }
      const frontPrepared = prepareArtwork(extracted.front, DEFAULT_ADJUSTMENTS, extracted.preserveAlpha)
      const backPrepared = prepareArtwork(extracted.back, DEFAULT_ADJUSTMENTS, extracted.preserveAlpha)
      const originalUrl = URL.createObjectURL(file)
      const frontOriginalUrl = await canvasToObjectUrl(extracted.front)
      const backOriginalUrl = await canvasToObjectUrl(extracted.back)
      const templateThumbnailUrl = await canvasToObjectUrl(canvas)
      const nextFront = await slotFromPrepared(`${file.name} · front`, frontOriginalUrl, frontPrepared)
      const nextBack = await slotFromPrepared(`${file.name} · back`, backOriginalUrl, backPrepared)
      const detected = colorsFromArtwork(frontPrepared.canvas, garment)
      const color = autoColor ? detected.upper : fabricColor

      originals.current.template = canvas
      originals.current.front = extracted.front
      originals.current.back = extracted.back
      extractedFromTemplate.current = { front: true, back: true }

      setFront((current) => {
        revokeSlot(current)
        return nextFront
      })
      setBack((current) => {
        revokeSlot(current)
        return nextBack
      })
      setTemplate((current) => {
        revokeSlot(current)
        return {
          fileName: file.name,
          originalUrl,
          thumbnailUrl: templateThumbnailUrl,
          prepared: {
            canvas,
            width: canvas.width,
            height: canvas.height,
            detectedColor: color,
            usedAlpha: frontPrepared.usedAlpha,
            sleeveBands: frontPrepared.sleeveBands,
            landmarks: frontPrepared.landmarks,
          },
          adjustments: { ...DEFAULT_ADJUSTMENTS },
          processing: false,
          error: null,
        }
      })

      if (autoColor) {
        setFabricColorState(color)
        setHexDraft(color)
        if (detected.lower) setLowerColorState(detected.lower)
        if (garment) applyGarmentPalette(garment, color, detected.lower)
      }
      syncViewerArtwork('front', nextFront)
      syncViewerArtwork('back', nextBack)
      syncMapping(nextFront, nextBack, color, autoColor ? detected.lower : lowerColor)
      setZipperVisibleState(false)
      viewer?.setZipperVisible(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The template could not be uploaded.'
      setTemplate((current) => ({ ...current, processing: false, error: message }))
      setFront((current) => ({ ...current, processing: false }))
      setBack((current) => ({ ...current, processing: false }))
    }
  }

  const uploadArtwork = async (side: ArtworkSide, file: File) => {
    const setter = side === 'front' ? setFront : setBack
    setter((current) => ({ ...current, processing: true, error: null }))
    try {
      const canvas = await fileToCanvas(file)
      if (garment?.templateMapping && isFullTemplateArtboard(canvas, garment.templateMapping)) {
        setter((current) => ({ ...current, processing: false }))
        await uploadTemplate(file)
        return
      }
      const originalUrl = URL.createObjectURL(file)
      originals.current[side] = canvas
      extractedFromTemplate.current[side] = false
      const current = side === 'front' ? front : back
      if (current.originalUrl) URL.revokeObjectURL(current.originalUrl)
      await processSlot(side, canvas, current.adjustments, file.name, originalUrl)
    } catch (error) {
      setter((current) => ({
        ...current,
        processing: false,
        error: error instanceof Error ? error.message : 'The image could not be uploaded.',
      }))
    }
  }

  const value = useMemo<StudioContextValue>(
    () => ({
      garments,
      garment,
      garmentId,
      libraryError,
      modelError,
      modelLoading,
      webglAvailable,
      sidebarOpen,
      background,
      viewMode,
      zipperVisible,
      pocketsVisible,
      autoRotate,
      cameraPreset,
      fabricColor,
      lowerColor,
      autoColor,
      hexDraft,
      fabricZones,
      fabricAssignment,
      fabricCustomized,
      front,
      back,
      template,
      mappingMode,
      atlasPreviewUrl,
      atlasDebugVisible,
      panels,
      panelsOpen,
      adjustmentsOpen,
      alignmentVisible,
      exporting,
      exportError,
      viewer,
      setViewer,
      setSidebarOpen,
      selectGarment: selectGarmentInternal,
      uploadArtwork,
      uploadTemplate,
      removeArtwork: (side) => {
        const setter = side === 'front' ? setFront : setBack
        setter((current) => {
          revokeSlot(current)
          originals.current[side] = null
          extractedFromTemplate.current[side] = false
          const next = emptySlot()
          viewer?.setArtwork(side, null, next.adjustments, null, null)
          const nextFront = side === 'front' ? next : front
          const nextBack = side === 'back' ? next : back
          syncMapping(nextFront, nextBack, fabricColor)
          if (side === 'front' && !template.prepared) {
            setZipperVisibleState(true)
            viewer?.setZipperVisible(true)
          }
          return next
        })
      },
      removeTemplate: () => {
        const clearFront = extractedFromTemplate.current.front
        const clearBack = extractedFromTemplate.current.back
        const nextFront = clearFront ? emptySlot() : front
        const nextBack = clearBack ? emptySlot() : back
        if (clearFront) {
          setFront((current) => {
            revokeSlot(current)
            originals.current.front = null
            extractedFromTemplate.current.front = false
            viewer?.setArtwork('front', null, nextFront.adjustments, null, null)
            return nextFront
          })
        }
        if (clearBack) {
          setBack((current) => {
            revokeSlot(current)
            originals.current.back = null
            extractedFromTemplate.current.back = false
            viewer?.setArtwork('back', null, nextBack.adjustments, null, null)
            return nextBack
          })
        }
        setTemplate((current) => {
          revokeSlot(current)
          originals.current.template = null
          const next = emptySlot()
          syncMapping(nextFront, nextBack, fabricColor)
          if (!nextFront.prepared) {
            setZipperVisibleState(true)
            viewer?.setZipperVisible(true)
          }
          return next
        })
      },
      restoreArtwork: async (side) => {
        const original = originals.current[side]
        const slot = side === 'front' ? front : back
        if (!original || !slot.originalUrl || !slot.fileName) return
        const adjustments = { ...slot.adjustments, backgroundRemoval: false }
        await processSlot(side, original, adjustments, slot.fileName, slot.originalUrl)
      },
      updateAdjustments: (side, patch) => {
        const slot = side === 'front' ? front : back
        const original = originals.current[side]
        const adjustments = { ...slot.adjustments, ...patch }
        const setter = side === 'front' ? setFront : setBack
        setter((current) => ({ ...current, adjustments }))
        viewer?.setAdjustments(side, adjustments)
        const nextFront = side === 'front' ? { ...front, adjustments } : front
        const nextBack = side === 'back' ? { ...back, adjustments } : back
        syncMapping(nextFront, nextBack, fabricColor)
        const needsReprep =
          original &&
          (patch.backgroundRemoval !== undefined || patch.backgroundTolerance !== undefined)
        if (needsReprep && original && slot.fileName && slot.originalUrl) {
          void processSlot(side, original, adjustments, slot.fileName, slot.originalUrl)
        }
      },
      resetAdjustments: (side) => {
        const slot = side === 'front' ? front : back
        const original = originals.current[side]
        const setter = side === 'front' ? setFront : setBack
        setter((current) => ({ ...current, adjustments: { ...DEFAULT_ADJUSTMENTS } }))
        viewer?.setAdjustments(side, { ...DEFAULT_ADJUSTMENTS })
        const nextFront = side === 'front' ? { ...front, adjustments: { ...DEFAULT_ADJUSTMENTS } } : front
        const nextBack = side === 'back' ? { ...back, adjustments: { ...DEFAULT_ADJUSTMENTS } } : back
        syncMapping(nextFront, nextBack, fabricColor)
        if (original && slot.fileName && slot.originalUrl) {
          void processSlot(side, original, { ...DEFAULT_ADJUSTMENTS }, slot.fileName, slot.originalUrl)
        }
      },
      fitArtwork: (side) => {
        const adjustments = {
          ...(side === 'front' ? front.adjustments : back.adjustments),
          offsetX: 0,
          offsetY: 0,
          scale: 1,
          rotation: 0,
        }
        const setter = side === 'front' ? setFront : setBack
        setter((current) => ({ ...current, adjustments }))
        viewer?.setAdjustments(side, adjustments)
        const nextFront = side === 'front' ? { ...front, adjustments } : front
        const nextBack = side === 'back' ? { ...back, adjustments } : back
        syncMapping(nextFront, nextBack, fabricColor)
      },
      setFabricColor: (hex) => {
        const normalized = normalizeHex(hex)
        if (!normalized) return
        setAutoColorState(false)
        setFabricColorState(normalized)
        setHexDraft(normalized)
        if (garment) applyGarmentPalette(garment, normalized, lowerColor)
        else viewer?.setFabricColor(normalized)
        syncMapping(front, back, normalized)
      },
      setFabricPreset: (regionIds, preset) => {
        if (!garment) return
        setFabricChoices((current) => {
          const next = { ...current[garment.id] }
          for (const id of regionIds) next[id] = preset
          return { ...current, [garment.id]: next }
        })
      },
      resetFabricPresets: () => {
        if (!garment) return
        setFabricChoices((current) => ({ ...current, [garment.id]: {} }))
      },
      setHexDraft,
      commitHex: () => {
        const normalized = normalizeHex(hexDraft)
        if (!normalized) {
          setHexDraft(fabricColor)
          return
        }
        setAutoColorState(false)
        setFabricColorState(normalized)
        if (garment) applyGarmentPalette(garment, normalized, lowerColor)
        else viewer?.setFabricColor(normalized)
        syncMapping(front, back, normalized)
      },
      setAutoColor: (enabled) => {
        setAutoColorState(enabled)
        if (enabled) {
          const canvas = front.prepared?.canvas ?? back.prepared?.canvas
          if (!canvas) return
          const detected = colorsFromArtwork(canvas, garment)
          setFabricColorState(detected.upper)
          setHexDraft(detected.upper)
          if (detected.lower) setLowerColorState(detected.lower)
          if (garment) applyGarmentPalette(garment, detected.upper, detected.lower)
          syncMapping(front, back, detected.upper)
        }
      },
      detectColorFromArtwork: () => {
        const canvas = front.prepared?.canvas ?? back.prepared?.canvas ?? template.prepared?.canvas
        if (!canvas) return
        const detected = colorsFromArtwork(canvas, garment)
        setFabricColorState(detected.upper)
        setHexDraft(detected.upper)
        if (detected.lower) setLowerColorState(detected.lower)
        if (garment) applyGarmentPalette(garment, detected.upper, detected.lower)
        syncMapping(front, back, detected.upper)
      },
      setBackground: (next) => {
        setBackgroundState(next)
        viewer?.setBackground(next)
      },
      setViewMode: (mode) => {
        setViewModeState(mode)
        viewer?.setViewMode(mode)
      },
      setZipperVisible: (visible) => {
        setZipperVisibleState(visible)
        viewer?.setZipperVisible(visible)
      },
      setPocketsVisible: (visible) => {
        setPocketsVisibleState(visible)
        viewer?.setPocketsVisible(visible)
      },
      setAutoRotate: (enabled) => {
        setAutoRotateState(enabled)
        viewer?.setAutoRotate(enabled)
      },
      setCameraPreset: (preset) => {
        setCameraPresetState(preset)
        viewer?.setCameraPreset(preset)
      },
      resetCamera: () => {
        setCameraPresetState('front-quarter')
        viewer?.resetCamera()
      },
      setPanelsOpen,
      setAdjustmentsOpen,
      setAlignmentVisible: (visible) => {
        setAlignmentVisibleState(visible)
        viewer?.setAlignmentVisible(visible)
        if (visible) {
          setCameraPresetState('front')
          viewer?.setCameraPreset('front')
        }
      },
      setAtlasDebugVisible: (visible) => {
        setAtlasDebugVisibleState(visible)
      },
      uploadPanel: async (regionId, file) => {
        try {
          const canvas = await fileToCanvas(file)
          const thumbnailUrl = await canvasToObjectUrl(canvas)
          setPanels((current) =>
            current.map((panel) => {
              if (panel.regionId !== regionId) return panel
              if (panel.thumbnailUrl) URL.revokeObjectURL(panel.thumbnailUrl)
              return { regionId, fileName: file.name, thumbnailUrl, canvas, error: null }
            }),
          )
          viewer?.setPanelArtwork(regionId, canvas)
        } catch (error) {
          setPanels((current) =>
            current.map((panel) =>
              panel.regionId === regionId
                ? {
                    ...panel,
                    error: error instanceof Error ? error.message : 'Panel artwork could not be uploaded.',
                  }
                : panel,
            ),
          )
        }
      },
      removePanel: (regionId) => {
        setPanels((current) =>
          current.map((panel) => {
            if (panel.regionId !== regionId) return panel
            if (panel.thumbnailUrl) URL.revokeObjectURL(panel.thumbnailUrl)
            return { regionId, fileName: null, thumbnailUrl: null, canvas: null, error: null }
          }),
        )
        viewer?.setPanelArtwork(regionId, null)
      },
      exportPng: async (size, transparent) => {
        if (!viewer || !garmentId) return
        setExporting(true)
        setExportError(null)
        try {
          await viewer.exportPng({ size, transparent, garmentId })
        } catch (error) {
          setExportError(error instanceof Error ? error.message : 'PNG export failed.')
        } finally {
          setExporting(false)
        }
      },
    }),
    [
      garments,
      garment,
      garmentId,
      libraryError,
      modelError,
      modelLoading,
      webglAvailable,
      sidebarOpen,
      background,
      viewMode,
      zipperVisible,
      pocketsVisible,
      autoRotate,
      cameraPreset,
      fabricColor,
      lowerColor,
      autoColor,
      hexDraft,
      front,
      back,
      template,
      mappingMode,
      atlasPreviewUrl,
      atlasDebugVisible,
      panels,
      panelsOpen,
      adjustmentsOpen,
      alignmentVisible,
      exporting,
      fabricZones,
      fabricAssignment,
      fabricCustomized,
      exportError,
      viewer,
    ],
  )

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>
}

export function useStudio(): StudioContextValue {
  const value = useContext(StudioContext)
  if (!value) throw new Error('Studio context is missing.')
  return value
}
