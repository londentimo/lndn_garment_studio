import * as THREE from 'three'
import type { ArtworkAdjustments, ArtworkLandmarks, GarmentConfig } from '../types'
import { fallbackArtworkLandmarks } from '../artwork/landmarks'
import { createStudioLightingUniforms, injectStudioLighting, type StudioLightingUniforms } from './studioLighting'
import { FABRIC_LIGHTING_BODY, createFabricUniforms, injectFabricShader, type FabricUniforms } from './fabric/fabricShader'
import {
  emptySleeveBands,
  sleeveBandsToTexture,
  type ModelLandmarks,
  type RegionKind,
  type SleeveFrame,
} from './silhouette'

export interface ProjectionUniforms {
  uFrontMap: { value: THREE.Texture | null }
  uBackMap: { value: THREE.Texture | null }
  uFrontBands: { value: THREE.Texture | null }
  uBackBands: { value: THREE.Texture | null }
  uHasFront: { value: number }
  uHasBack: { value: number }
  uProjectArtwork: { value: number }
  uRegionKind: { value: number }
  uFabricColor: { value: THREE.Color }
  uInteriorColor: { value: THREE.Color }
  uBoundsMin: { value: THREE.Vector3 }
  uBoundsMax: { value: THREE.Vector3 }
  uFrontXDir: { value: THREE.Vector3 }
  uBackXDir: { value: THREE.Vector3 }
  uImageYDir: { value: THREE.Vector3 }
  uFrontOffset: { value: THREE.Vector2 }
  uBackOffset: { value: THREE.Vector2 }
  uFrontScale: { value: number }
  uBackScale: { value: number }
  uFrontRotation: { value: number }
  uBackRotation: { value: number }
  uFrontFit: { value: THREE.Vector2 }
  uBackFit: { value: THREE.Vector2 }
  uLeftShoulder: { value: THREE.Vector3 }
  uLeftCuff: { value: THREE.Vector3 }
  uRightShoulder: { value: THREE.Vector3 }
  uRightCuff: { value: THREE.Vector3 }
  uLeftSleeveRadius: { value: number }
  uRightSleeveRadius: { value: number }
  uPanelMap: { value: THREE.Texture | null }
  uHasPanel: { value: number }
  uUseAtlas: { value: number }
  lighting: StudioLightingUniforms
  fabric: FabricUniforms
  uModelY: { value: THREE.Vector4 }
  uModelY2: { value: THREE.Vector3 }
  uModelX: { value: THREE.Vector4 }
  uModelSleeveX: { value: THREE.Vector4 }
  uFrontArtY: { value: THREE.Vector4 }
  uFrontArtY2: { value: THREE.Vector3 }
  uFrontArtX: { value: THREE.Vector4 }
  uFrontSleeveX: { value: THREE.Vector4 }
  uBackArtY: { value: THREE.Vector4 }
  uBackArtY2: { value: THREE.Vector3 }
  uBackArtX: { value: THREE.Vector4 }
  uBackSleeveX: { value: THREE.Vector4 }
}

export interface ArtworkProjectionState {
  texture: THREE.Texture | null
  bands: THREE.Texture | null
  landmarks: ArtworkLandmarks
  adjustments: ArtworkAdjustments
  fit: { x: number; y: number }
}

const VERTEX_PARS = `
varying vec3 vGarmentWorldPos;
varying vec3 vGarmentWorldNormal;
varying vec2 vGarmentUv;
`

const VERTEX_ASSIGN = `
vGarmentWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vGarmentWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
vGarmentUv = uv;
`

const FRAGMENT_PARS = `
varying vec3 vGarmentWorldPos;
varying vec3 vGarmentWorldNormal;
varying vec2 vGarmentUv;
uniform sampler2D uFrontMap;
uniform sampler2D uBackMap;
uniform sampler2D uFrontBands;
uniform sampler2D uBackBands;
uniform sampler2D uPanelMap;
uniform float uUseAtlas;
uniform float uHasFront;
uniform float uHasBack;
uniform float uHasPanel;
uniform float uProjectArtwork;
uniform float uRegionKind;
uniform vec3 uFabricColor;
uniform vec3 uInteriorColor;
uniform vec3 uBoundsMin;
uniform vec3 uBoundsMax;
uniform vec3 uFrontXDir;
uniform vec3 uBackXDir;
uniform vec3 uImageYDir;
uniform vec2 uFrontOffset;
uniform vec2 uBackOffset;
uniform float uFrontScale;
uniform float uBackScale;
uniform float uFrontRotation;
uniform float uBackRotation;
uniform vec2 uFrontFit;
uniform vec2 uBackFit;
uniform vec3 uLeftShoulder;
uniform vec3 uLeftCuff;
uniform vec3 uRightShoulder;
uniform vec3 uRightCuff;
uniform float uLeftSleeveRadius;
uniform float uRightSleeveRadius;
uniform vec4 uModelY;
uniform vec3 uModelY2;
uniform vec4 uModelX;
uniform vec4 uModelSleeveX;
uniform vec4 uFrontArtY;
uniform vec3 uFrontArtY2;
uniform vec4 uFrontArtX;
uniform vec4 uFrontSleeveX;
uniform vec4 uBackArtY;
uniform vec3 uBackArtY2;
uniform vec4 uBackArtX;
uniform vec4 uBackSleeveX;

float remapRange(float value, float fromA, float fromB, float toA, float toB) {
  float t;
  if (fromB < fromA) t = clamp((fromA - value) / max(fromA - fromB, 0.0001), 0.0, 1.0);
  else t = clamp((value - fromA) / max(fromB - fromA, 0.0001), 0.0, 1.0);
  return mix(toA, toB, t);
}

float remapModelY(float y, vec4 artY, vec3 artY2) {
  float collarTop = uModelY.x;
  float collarBottom = uModelY.y;
  float shoulder = uModelY.z;
  float armpit = uModelY.w;
  float hemTop = uModelY2.x;
  float hemBottom = uModelY2.y;
  float cuff = uModelY2.z;
  if (y >= collarBottom) return remapRange(y, collarTop, collarBottom, artY.x, artY.y);
  if (y >= shoulder) return remapRange(y, collarBottom, shoulder, artY.y, artY.z);
  if (y >= armpit) return remapRange(y, shoulder, armpit, artY.z, artY.w);
  if (y >= hemTop) return remapRange(y, armpit, hemTop, artY.w, artY2.x);
  if (y >= cuff) return remapRange(y, hemTop, cuff, artY2.x, artY2.z);
  return remapRange(y, cuff, hemBottom, artY2.z, artY2.y);
}

float remapSleeveY(float y, vec4 artY, vec3 artY2) {
  float shoulder = uModelY.z;
  float armpit = uModelY.w;
  float cuff = uModelY2.z;
  if (y >= armpit) return remapRange(y, shoulder, armpit, artY.z, artY.w);
  return remapRange(y, armpit, cuff, artY.w, artY2.z);
}

vec2 applyAdjustments(vec2 uv, vec2 offset, float scale, float rotation) {
  uv = (uv - 0.5) / max(scale, 0.05);
  float c = cos(rotation);
  float s = sin(rotation);
  uv = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y);
  uv += 0.5 + offset;
  return uv;
}

vec2 garmentProjectUv(vec3 worldPos, vec3 xDir, vec2 fit, vec2 offset, float scale, float rotation) {
  vec3 size = max(uBoundsMax - uBoundsMin, vec3(0.0001));
  vec3 n = (worldPos - uBoundsMin) / size;
  float u = xDir.x < 0.0 ? 1.0 - n.x : n.x;
  float v = 1.0 - n.y;
  if (uImageYDir.y > 0.0) v = n.y;
  vec2 uv = vec2(u, v);
  uv = (uv - 0.5) / max(fit, vec2(0.0001));
  return applyAdjustments(uv, offset, scale, rotation);
}

vec2 regionProjectUv(vec3 worldPos, bool backView, vec2 offset, float scale, float rotation) {
  vec4 artY = backView ? uBackArtY : uFrontArtY;
  vec3 artY2 = backView ? uBackArtY2 : uFrontArtY2;
  vec4 artX = backView ? uBackArtX : uFrontArtX;
  float v = remapModelY(worldPos.y, artY, artY2);
  float torsoT = remapRange(worldPos.x, uModelX.x, uModelX.y, 0.0, 1.0);
  float u = backView ? mix(artX.y, artX.x, torsoT) : mix(artX.x, artX.y, torsoT);
  if (uRegionKind > 2.5 && uRegionKind < 3.5) {
    float collarT = remapRange(worldPos.x, uModelX.z, uModelX.w, 0.0, 1.0);
    u = backView ? mix(artX.w, artX.z, collarT) : mix(artX.z, artX.w, collarT);
  }
  return applyAdjustments(vec2(u, v), offset, scale, rotation);
}

vec2 sleeveProjectUv(vec3 worldPos, bool leftSleeve, bool backView, vec2 offset, float scale, float rotation) {
  vec4 artY = backView ? uBackArtY : uFrontArtY;
  vec3 artY2 = backView ? uBackArtY2 : uFrontArtY2;
  vec4 sleeveX = backView ? uBackSleeveX : uFrontSleeveX;
  float v = remapSleeveY(worldPos.y, artY, artY2);
  vec3 size = max(uBoundsMax - uBoundsMin, vec3(0.0001));
  float u = (worldPos.x - uBoundsMin.x) / size.x;
  if (backView) u = 1.0 - u;

  if (v >= artY.w) {
    float t;
    if (leftSleeve) {
      t = remapRange(worldPos.x, uModelSleeveX.x, uModelSleeveX.y, 0.0, 1.0);
      u = backView ? mix(sleeveX.y, sleeveX.x, t) : mix(sleeveX.z, sleeveX.w, t);
    } else {
      t = remapRange(worldPos.x, uModelSleeveX.z, uModelSleeveX.w, 0.0, 1.0);
      u = backView ? mix(sleeveX.w, sleeveX.z, t) : mix(sleeveX.y, sleeveX.x, t);
    }
  }
  return applyAdjustments(vec2(u, v), offset, scale, rotation);
}

vec4 sampleArtwork(sampler2D map, vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
  return texture2D(map, uv);
}

float sleeveFrontWeight(vec3 worldPos, vec3 shoulder, vec3 cuff) {
  vec3 axis = cuff - shoulder;
  float axisLen = max(length(axis), 0.0001);
  vec3 axisDir = axis / axisLen;
  float along = clamp(dot(worldPos - shoulder, axisDir) / axisLen, 0.0, 1.0);
  vec3 center = mix(shoulder, cuff, along);
  vec3 radial = worldPos - center;
  radial -= axisDir * dot(radial, axisDir);
  return smoothstep(-0.18, 0.22, radial.z);
}
`

const FRAGMENT_APPLY = `
if (uUseAtlas > 0.5 && uProjectArtwork > 0.5) {
  vec3 mapped = diffuseColor.rgb;
#ifdef USE_MAP
  // Sample the atlas directly so no material tint can reach the artwork.
  mapped = sampledDiffuseColor.rgb;
#endif
  if (uHasPanel > 0.5) {
    vec4 panel = texture2D(uPanelMap, vGarmentUv);
    mapped = mix(mapped, panel.rgb, panel.a);
  }
  diffuseColor.rgb = mapped;
} else if (uProjectArtwork > 0.5) {
  vec3 worldNormal = normalize(vGarmentWorldNormal);
  if (!gl_FrontFacing) worldNormal = -worldNormal;
  vec3 mapped = diffuseColor.rgb;
  bool isSleeve = uRegionKind > 0.5 && uRegionKind < 2.5;
  bool isSidePanel = uRegionKind > 3.5 && uRegionKind < 4.5;
  bool leftSleeve = uRegionKind < 1.5;

  if (isSidePanel) {
    mapped = diffuseColor.rgb;
  } else if (isSleeve) {
    vec3 shoulder = leftSleeve ? uLeftShoulder : uRightShoulder;
    vec3 cuff = leftSleeve ? uLeftCuff : uRightCuff;
    float frontWeight = sleeveFrontWeight(vGarmentWorldPos, shoulder, cuff);
    bool sleeveSide = abs(worldNormal.x) > 0.58 && abs(worldNormal.z) < 0.24;
    if (!sleeveSide && uHasFront > 0.5 && frontWeight > 0.56) {
      vec2 uv = sleeveProjectUv(vGarmentWorldPos, leftSleeve, false, uFrontOffset, uFrontScale, uFrontRotation);
      vec4 sampleColor = sampleArtwork(uFrontMap, uv);
      mapped = mix(mapped, sampleColor.rgb, sampleColor.a);
    } else if (!sleeveSide && uHasBack > 0.5 && frontWeight < 0.44) {
      vec2 uv = sleeveProjectUv(vGarmentWorldPos, leftSleeve, true, uBackOffset, uBackScale, uBackRotation);
      vec4 sampleColor = sampleArtwork(uBackMap, uv);
      mapped = mix(mapped, sampleColor.rgb, sampleColor.a);
    }
  } else {
    bool isCollar = uRegionKind > 2.5 && uRegionKind < 3.5;
    float frontCut = isCollar ? 0.16 : 0.36;
    float backCut = isCollar ? 0.16 : 0.36;
    if (uHasFront > 0.5 && worldNormal.z > frontCut && worldNormal.z >= -worldNormal.z) {
      vec2 uv = regionProjectUv(vGarmentWorldPos, false, uFrontOffset, uFrontScale, uFrontRotation);
      vec4 sampleColor = sampleArtwork(uFrontMap, uv);
      mapped = mix(mapped, sampleColor.rgb, sampleColor.a);
    } else if (uHasBack > 0.5 && -worldNormal.z > backCut) {
      vec2 uv = regionProjectUv(vGarmentWorldPos, true, uBackOffset, uBackScale, uBackRotation);
      vec4 sampleColor = sampleArtwork(uBackMap, uv);
      mapped = mix(mapped, sampleColor.rgb, sampleColor.a);
    }
  }

  if (uHasPanel > 0.5) {
    vec4 panel = texture2D(uPanelMap, vGarmentUv);
    mapped = mix(mapped, panel.rgb, panel.a);
  }

  diffuseColor.rgb = mapped;
} else {
  diffuseColor.rgb = gl_FrontFacing ? diffuseColor.rgb : uInteriorColor;
}

if (!gl_FrontFacing && uProjectArtwork > 0.5 && uColorCheck < 0.5) {
  diffuseColor.rgb = mix(uInteriorColor, diffuseColor.rgb, 0.18);
}
`

export function createProjectionUniforms(
  config: GarmentConfig,
  lighting: StudioLightingUniforms = createStudioLightingUniforms(),
): ProjectionUniforms {
  const bounds = config.projection.modelBounds
  const emptyBands = sleeveBandsToTexture(emptySleeveBands())
  return {
    uFrontMap: { value: null },
    uBackMap: { value: null },
    uFrontBands: { value: emptyBands },
    uBackBands: { value: emptyBands },
    uHasFront: { value: 0 },
    uHasBack: { value: 0 },
    uProjectArtwork: { value: 1 },
    uRegionKind: { value: 0 },
    uFabricColor: { value: new THREE.Color('#d7d4ce') },
    uInteriorColor: { value: new THREE.Color('#8d8a84') },
    uBoundsMin: { value: new THREE.Vector3(bounds.x[0], bounds.y[0], bounds.z[0]) },
    uBoundsMax: { value: new THREE.Vector3(bounds.x[1], bounds.y[1], bounds.z[1]) },
    uFrontXDir: { value: new THREE.Vector3(...config.projection.frontImageXDirection) },
    uBackXDir: { value: new THREE.Vector3(...config.projection.backImageXDirection) },
    uImageYDir: { value: new THREE.Vector3(...config.projection.imageYDirection) },
    uFrontOffset: { value: new THREE.Vector2(0, 0) },
    uBackOffset: { value: new THREE.Vector2(0, 0) },
    uFrontScale: { value: 1 },
    uBackScale: { value: 1 },
    uFrontRotation: { value: 0 },
    uBackRotation: { value: 0 },
    uFrontFit: { value: new THREE.Vector2(1, 1) },
    uBackFit: { value: new THREE.Vector2(1, 1) },
    uLeftShoulder: { value: new THREE.Vector3(0.27, 0.52, 0) },
    uLeftCuff: { value: new THREE.Vector3(0.31, 0.05, 0) },
    uRightShoulder: { value: new THREE.Vector3(-0.27, 0.52, 0) },
    uRightCuff: { value: new THREE.Vector3(-0.31, 0.05, 0) },
    uLeftSleeveRadius: { value: 0.045 },
    uRightSleeveRadius: { value: 0.045 },
    uPanelMap: { value: null },
    uHasPanel: { value: 0 },
    uUseAtlas: { value: 0 },
    fabric: createFabricUniforms(),
    lighting,
    uModelY: { value: new THREE.Vector4(0.819, 0.701, 0.676, 0.461) },
    uModelY2: { value: new THREE.Vector3(0.109, 0.004, 0.04) },
    uModelX: { value: new THREE.Vector4(-0.181, 0.182, -0.092, 0.094) },
    uModelSleeveX: { value: new THREE.Vector4(0.133, 0.301, -0.133, -0.301) },
    uFrontArtY: { value: new THREE.Vector4(0, 0.15, 0.19, 0.5) },
    uFrontArtY2: { value: new THREE.Vector3(0.9, 1, 0.94) },
    uFrontArtX: { value: new THREE.Vector4(0.18, 0.82, 0.36, 0.64) },
    uFrontSleeveX: { value: new THREE.Vector4(0.02, 0.18, 0.82, 0.98) },
    uBackArtY: { value: new THREE.Vector4(0, 0.15, 0.19, 0.5) },
    uBackArtY2: { value: new THREE.Vector3(0.9, 1, 0.94) },
    uBackArtX: { value: new THREE.Vector4(0.18, 0.82, 0.36, 0.64) },
    uBackSleeveX: { value: new THREE.Vector4(0.02, 0.18, 0.82, 0.98) },
  }
}

export function cloneProjectionUniforms(
  uniforms: ProjectionUniforms,
  projectArtwork: boolean,
  regionKind: RegionKind = 0,
): ProjectionUniforms {
  return {
    ...uniforms,
    uProjectArtwork: { value: projectArtwork ? 1 : 0 },
    uRegionKind: { value: regionKind },
    uFabricColor: { value: uniforms.uFabricColor.value.clone() },
    uInteriorColor: { value: uniforms.uInteriorColor.value.clone() },
    uPanelMap: { value: null },
    uHasPanel: { value: 0 },
    uUseAtlas: { value: 0 },
    fabric: createFabricUniforms(),
  }
}

export function applyProjectionShader(
  material: THREE.MeshStandardMaterial,
  uniforms: ProjectionUniforms,
  projectArtwork: boolean,
  regionKind: RegionKind = 0,
): ProjectionUniforms {
  const localUniforms = cloneProjectionUniforms(uniforms, projectArtwork, regionKind)
  material.onBeforeCompile = (shader) => {
    const { lighting, fabric, ...projection } = localUniforms
    Object.assign(shader.uniforms, projection)
    injectStudioLighting(shader, lighting, 1, FABRIC_LIGHTING_BODY)
    injectFabricShader(shader, fabric)

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${VERTEX_ASSIGN}`)

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENT_APPLY}`)
  }
  material.customProgramCacheKey = () =>
    `garment-projection-v26-${projectArtwork ? 'ext' : 'int'}-${regionKind}`
  material.needsUpdate = true
  material.userData.projectionUniforms = localUniforms
  return localUniforms
}

export function canvasToTexture(canvas: HTMLCanvasElement, channel = 0): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.flipY = false
  texture.channel = channel
  texture.anisotropy = 8
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  return texture
}

export function computeContainFit(
  artworkWidth: number,
  artworkHeight: number,
  boundsWidth: number,
  boundsHeight: number,
): { x: number; y: number } {
  const artworkAspect = artworkWidth / Math.max(artworkHeight, 1)
  const boundsAspect = boundsWidth / Math.max(boundsHeight, 1)
  if (artworkAspect > boundsAspect) {
    return { x: 1, y: boundsAspect / artworkAspect }
  }
  return { x: artworkAspect / boundsAspect, y: 1 }
}

export function disposeTexture(texture: THREE.Texture | null | undefined): void {
  texture?.dispose()
}

export function setSleeveFrames(
  uniforms: ProjectionUniforms,
  left: SleeveFrame,
  right: SleeveFrame,
): void {
  uniforms.uLeftShoulder.value.copy(left.shoulder)
  uniforms.uLeftCuff.value.copy(left.cuff)
  uniforms.uRightShoulder.value.copy(right.shoulder)
  uniforms.uRightCuff.value.copy(right.cuff)
  uniforms.uLeftSleeveRadius.value = left.radius
  uniforms.uRightSleeveRadius.value = right.radius
}

export function setModelLandmarks(uniforms: ProjectionUniforms, marks: ModelLandmarks): void {
  uniforms.uModelY.value.set(marks.collarTop, marks.collarBottom, marks.shoulder, marks.armpit)
  uniforms.uModelY2.value.set(marks.hemTop, marks.hemBottom, marks.cuff)
  uniforms.uModelX.value.set(marks.torsoMinX, marks.torsoMaxX, marks.collarMinX, marks.collarMaxX)
  uniforms.uModelSleeveX.value.set(
    marks.leftSleeveInnerX,
    marks.leftSleeveOuterX,
    marks.rightSleeveInnerX,
    marks.rightSleeveOuterX,
  )
}

export function setArtworkLandmarks(
  uniforms: ProjectionUniforms,
  side: 'front' | 'back',
  marks: ArtworkLandmarks = fallbackArtworkLandmarks(),
): void {
  const artY = side === 'front' ? uniforms.uFrontArtY : uniforms.uBackArtY
  const artY2 = side === 'front' ? uniforms.uFrontArtY2 : uniforms.uBackArtY2
  const artX = side === 'front' ? uniforms.uFrontArtX : uniforms.uBackArtX
  const sleeveX = side === 'front' ? uniforms.uFrontSleeveX : uniforms.uBackSleeveX
  artY.value.set(marks.collarTop, marks.collarBottom, marks.shoulder, marks.armpit)
  artY2.value.set(marks.hemTop, marks.hemBottom, marks.cuff)
  artX.value.set(marks.torsoMinX, marks.torsoMaxX, marks.collarMinX, marks.collarMaxX)
  sleeveX.value.set(marks.leftSleeveMinX, marks.leftSleeveMaxX, marks.rightSleeveMinX, marks.rightSleeveMaxX)
}
