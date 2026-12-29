/**
 * Reusable textile presets. Sizes are in millimetres so every garment shows
 * the same physical fabric scale, independent of its artwork UVs.
 */

export type FabricPresetId = 'technical-knit' | 'stretch-lycra' | 'woven-windproof' | 'aero-rib'

export type FabricStructure = 'jersey' | 'tricot' | 'plain-weave' | 'rib'

export type FabricPattern = 'mesh' | 'none' | 'ripstop' | 'rib'

export type FabricSurface = 'heather' | 'satin' | 'crinkle' | 'rib-drift'

export interface FabricPreset {
  id: FabricPresetId
  label: string
  description: string
  /** Micro structure baked into the tileable normal map. */
  structure: FabricStructure
  /** Width of one stitch, thread pair or rib. */
  pitchMm: number
  /** Number of repeats across one texture tile. */
  repeats: number
  /** Slope scale of the micro normal map. */
  normalStrength: number
  /** Zero-mean brightness variation between yarn crowns and gaps. */
  cavity: number
  /** Larger-scale irregularity that remains visible at normal distance. */
  surface: FabricSurface
  surfaceTileMm: number
  surfaceFeatureMm: number
  surfaceNormal: number
  surfaceCavity: number
  /**
   * Mid-scale, analytically filtered structure. It is faint in the full view
   * and reaches full strength as the view zooms in.
   */
  pattern: FabricPattern
  patternPitchMm: number
  patternStrength: number
  /** Zero-mean redistribution of diffuse light that shapes form and lustre. */
  lustre: number
  /** Zero-mean brightening toward grazing angles for matte fibres. */
  bloom: number
  /** Perceptual roughness of the fibre lobe, 0 (gloss) to 1 (matte). */
  roughness: number
  roughnessVariation: number
  /** Strength of the broad fibre reflection. */
  specular: number
  /** Stretch of the reflection across the yarn direction, 0 to 1. */
  anisotropy: number
  /** Strength of the grazing-angle textile sheen. */
  sheen: number
  sheenRoughness: number
  /** How far the sheen takes on the fabric color, 0 (neutral) to 1. */
  sheenTint: number
}

export const FABRIC_PRESETS: Record<FabricPresetId, FabricPreset> = {
  'technical-knit': {
    id: 'technical-knit',
    label: 'Technical jersey knit',
    description: 'Matte polyester jersey with visible knit loops and a soft fibre sheen.',
    structure: 'jersey',
    pitchMm: 1.5,
    repeats: 16,
    normalStrength: 0.26,
    cavity: 0.07,
    surface: 'heather',
    surfaceTileMm: 192,
    surfaceFeatureMm: 6,
    surfaceNormal: 0.025,
    surfaceCavity: 0.03,
    pattern: 'mesh',
    patternPitchMm: 6,
    patternStrength: 0.04,
    lustre: 0.0,
    bloom: 0.03,
    roughness: 0.82,
    roughnessVariation: 0.06,
    specular: 0.95,
    anisotropy: 0.15,
    sheen: 1.15,
    sheenRoughness: 0.6,
    sheenTint: 0.5,
  },
  'stretch-lycra': {
    id: 'stretch-lycra',
    label: 'Stretch Lycra',
    description: 'Dense, smooth warp knit with a soft satin lustre.',
    structure: 'tricot',
    pitchMm: 0.9,
    repeats: 16,
    normalStrength: 0.18,
    cavity: 0.045,
    surface: 'satin',
    surfaceTileMm: 240,
    surfaceFeatureMm: 10,
    surfaceNormal: 0.02,
    surfaceCavity: 0.025,
    pattern: 'none',
    patternPitchMm: 10,
    patternStrength: 0,
    lustre: 0.08,
    bloom: 0.0,
    roughness: 0.56,
    roughnessVariation: 0.06,
    specular: 1.15,
    anisotropy: 0.45,
    sheen: 0.75,
    sheenRoughness: 0.4,
    sheenTint: 0.35,
  },
  'woven-windproof': {
    id: 'woven-windproof',
    label: 'Lightweight woven windproof',
    description: 'Fine ripstop nylon weave with light crinkle and a crisp, low lustre.',
    structure: 'plain-weave',
    pitchMm: 2,
    repeats: 16,
    normalStrength: 0.18,
    cavity: 0.05,
    surface: 'crinkle',
    surfaceTileMm: 240,
    surfaceFeatureMm: 12,
    surfaceNormal: 0.03,
    surfaceCavity: 0.015,
    pattern: 'ripstop',
    patternPitchMm: 6,
    patternStrength: 0.05,
    lustre: 0.04,
    bloom: 0.0,
    roughness: 0.62,
    roughnessVariation: 0.08,
    specular: 1.1,
    anisotropy: 0.1,
    sheen: 0.6,
    sheenRoughness: 0.45,
    sheenTint: 0.3,
  },
  'aero-rib': {
    id: 'aero-rib',
    label: 'Ribbed aerodynamic sleeve',
    description: 'Lengthwise aerodynamic ribs over a fine compression knit.',
    structure: 'rib',
    pitchMm: 4.8,
    repeats: 4,
    normalStrength: 0.2,
    cavity: 0.05,
    surface: 'rib-drift',
    surfaceTileMm: 240,
    surfaceFeatureMm: 10,
    surfaceNormal: 0.015,
    surfaceCavity: 0.008,
    pattern: 'rib',
    patternPitchMm: 4,
    patternStrength: 0.09,
    lustre: 0.04,
    bloom: 0.0,
    roughness: 0.64,
    roughnessVariation: 0.08,
    specular: 1.15,
    anisotropy: 0.6,
    sheen: 0.85,
    sheenRoughness: 0.45,
    sheenTint: 0.4,
  },
}

export const FABRIC_PRESET_LIST: FabricPreset[] = Object.values(FABRIC_PRESETS)

export const DEFAULT_FABRIC_PRESET: FabricPresetId = 'technical-knit'

export function isFabricPresetId(value: unknown): value is FabricPresetId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FABRIC_PRESETS, value)
}
