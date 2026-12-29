import type { GarmentConfig } from '../types'
import { DEFAULT_FABRIC_PRESET, isFabricPresetId, type FabricPresetId } from './fabricPresets'

/** A set of garment regions that share one material control in the inspector. */
export interface FabricZoneConfig {
  id: string
  label: string
  preset?: string
  regions: string[]
}

/** Optional `fabricMaterials` block in a garment's JSON config. */
export interface FabricMaterialsConfig {
  default?: string
  zones?: FabricZoneConfig[]
}

export interface FabricZone {
  id: string
  label: string
  preset: FabricPresetId
  regions: string[]
}

/** Preset per garment region id. */
export type FabricAssignment = Record<string, FabricPresetId>

export function defaultFabricPreset(config: GarmentConfig): FabricPresetId {
  const preset = config.fabricMaterials?.default
  return isFabricPresetId(preset) ? preset : DEFAULT_FABRIC_PRESET
}

/**
 * Resolves the configurable zones of a garment. Regions left out of every zone
 * get their own zone, with left and right counterparts paired.
 */
export function resolveFabricZones(config: GarmentConfig): FabricZone[] {
  const fallback = defaultFabricPreset(config)
  const known = new Map(config.regions.map((region) => [region.id, region]))
  const claimed = new Set<string>()
  const zones: FabricZone[] = []

  for (const zone of config.fabricMaterials?.zones ?? []) {
    const regions = (zone.regions ?? []).filter((id) => known.has(id) && !claimed.has(id))
    if (regions.length === 0) continue
    for (const id of regions) claimed.add(id)
    zones.push({
      id: zone.id,
      label: zone.label || zone.id,
      preset: isFabricPresetId(zone.preset) ? zone.preset : fallback,
      regions,
    })
  }

  for (const region of config.regions) {
    if (claimed.has(region.id) || !region.projectArtwork) continue
    claimed.add(region.id)
    const preset = isFabricPresetId(region.fabric) ? region.fabric : fallback
    const match = /^left-(.+)$/.exec(region.id)
    const twin = match ? known.get(`right-${match[1]}`) : undefined
    if (match && twin && twin.projectArtwork && !claimed.has(twin.id) && twin.fabric === region.fabric) {
      claimed.add(twin.id)
      const name = match[1].replace(/-/g, ' ')
      zones.push({
        id: `${match[1]}s`,
        label: `${name[0].toUpperCase()}${name.slice(1)}s`,
        preset,
        regions: [region.id, twin.id],
      })
    } else {
      zones.push({ id: region.id, label: region.label, preset, regions: [region.id] })
    }
  }
  return zones
}

export function defaultFabricAssignment(config: GarmentConfig): FabricAssignment {
  const fallback = defaultFabricPreset(config)
  const assignment: FabricAssignment = {}
  for (const region of config.regions) {
    assignment[region.id] = isFabricPresetId(region.fabric) ? region.fabric : fallback
  }
  for (const zone of resolveFabricZones(config)) {
    for (const id of zone.regions) {
      const own = config.regions.find((region) => region.id === id)?.fabric
      assignment[id] = isFabricPresetId(own) ? own : zone.preset
    }
  }
  return assignment
}
