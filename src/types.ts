import type { FabricMaterialsConfig } from './materials/fabricRegions'

export type ArtworkSide = 'front' | 'back'

export type PreviewBackground = 'light' | 'dark'

export type ViewMode = 'studio' | 'color-check'

export type CameraPreset =
  | 'front'
  | 'front-quarter'
  | 'side'
  | 'back-quarter'
  | 'back'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface AxisBounds {
  x: [number, number]
  y: [number, number]
  z: [number, number]
}

export interface GarmentRegion {
  id: string
  label: string
  material: string
  projectArtwork: boolean
  panelUpload: boolean
  defaultColor?: string
  /** Fabric preset id for this region; overrides its zone. */
  fabric?: string
}

export interface FabricDefaults {
  upper?: string
  shorts?: string
  innerShorts?: string
  interior?: string
}

export interface GarmentProjection {
  method: string
  frontViewDirection: [number, number, number]
  backViewDirection: [number, number, number]
  frontImageXDirection: [number, number, number]
  backImageXDirection: [number, number, number]
  imageYDirection: [number, number, number]
  modelBounds: AxisBounds
  defaultFit: string
}

export interface TemplateMapping {
  enabled: boolean
  method: string
  calibration: string
  templateId: string
  atlasViewBox: [number, number, number, number]
  atlasWidth: number
  atlasHeight: number
  frontArtworkBounds: [number, number, number, number]
  backArtworkBounds: [number, number, number, number]
  uvAttribute: string
  panelUvAttribute: string
  textureFlipY: boolean
  fallback: string
}

export interface GarmentConfig {
  schemaVersion: number
  id: string
  label: string
  category: string
  model: string
  thumbnail: string
  units: string
  coordinateSystem: {
    up: string
    front: string
    wearerLeft: string
    wearerRight: string
  }
  projection: GarmentProjection
  regions: GarmentRegion[]
  detailPrefix: string
  zipperDetailPrefix?: string
  pocketDetailPrefix?: string
  /** Offers a separate visibility control for the `pocketDetailPrefix` overlays. */
  pocketDetailToggle?: boolean
  /** Widens the camera frame on narrow viewports so the full garment width stays visible. */
  fitCameraToWidth?: boolean
  fabricDefaults?: FabricDefaults
  fabricMaterials?: FabricMaterialsConfig
  assetVersion?: string
  templateMapping?: TemplateMapping
}

export interface GarmentSummary {
  id: string
  label: string
  category: string
  thumbnailUrl: string
  configUrl: string
  modelUrl: string
}

export interface ArtworkAdjustments {
  offsetX: number
  offsetY: number
  scale: number
  rotation: number
  backgroundRemoval: boolean
  backgroundTolerance: number
}

export interface SleeveBandTable {
  height: number
  data: Float32Array
}

export interface ArtworkLandmarks {
  collarTop: number
  collarBottom: number
  shoulder: number
  armpit: number
  hemTop: number
  hemBottom: number
  cuff: number
  torsoMinX: number
  torsoMaxX: number
  collarMinX: number
  collarMaxX: number
  leftSleeveMinX: number
  leftSleeveMaxX: number
  rightSleeveMinX: number
  rightSleeveMaxX: number
}

export interface PreparedArtwork {
  canvas: HTMLCanvasElement
  width: number
  height: number
  detectedColor: string
  usedAlpha: boolean
  sleeveBands: SleeveBandTable
  landmarks: ArtworkLandmarks
}

export interface ArtworkSlotState {
  fileName: string | null
  originalUrl: string | null
  thumbnailUrl: string | null
  prepared: PreparedArtwork | null
  adjustments: ArtworkAdjustments
  processing: boolean
  error: string | null
}

export interface PanelArtworkState {
  regionId: string
  fileName: string | null
  thumbnailUrl: string | null
  canvas: HTMLCanvasElement | null
  error: string | null
}

export const DEFAULT_ADJUSTMENTS: ArtworkAdjustments = {
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  rotation: 0,
  backgroundRemoval: true,
  backgroundTolerance: 28,
}

export const DEFAULT_FABRIC_COLOR = '#d7d4ce'

export const CAMERA_PRESET_LABELS: Record<CameraPreset, string> = {
  front: 'Front',
  'front-quarter': 'Front ¾',
  side: 'Side',
  'back-quarter': 'Back ¾',
  back: 'Back',
}
