import type { GarmentConfig, GarmentRegion, GarmentSummary } from '../types'

interface GarmentIndex {
  garments: string[]
}

interface RawRegion {
  id: string
  material: string
  projectArtwork?: boolean
  panelUpload?: boolean
  defaultColor?: string
  fabric?: string
}

interface RawGarmentConfig extends Omit<GarmentConfig, 'regions'> {
  regions: RawRegion[]
}

const REGION_LABELS: Record<string, string> = {
  body: 'Body',
  'left-sleeve': "Wearer's left sleeve",
  'right-sleeve': "Wearer's right sleeve",
  collar: 'Collar',
  'left-cuff': "Wearer's left cuff",
  'right-cuff': "Wearer's right cuff",
  hem: 'Hem',
  'left-side-panel': "Wearer's left side panel",
  'right-side-panel': "Wearer's right side panel",
  interior: 'Interior',
  shorts: 'Shorts',
  'left-leg': "Wearer's left leg",
  'right-leg': "Wearer's right leg",
  'left-leg-gripper': "Wearer's left leg gripper",
  'right-leg-gripper': "Wearer's right leg gripper",
  'back-pocket': 'Back pocket',
  'inner-shorts': 'Inner shorts',
}

function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`
}

function withAssetVersion(url: string, version?: string): string {
  if (!version) return url
  return `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(version)}`
}

function regionLabel(id: string): string {
  return REGION_LABELS[id] ?? id.replace(/-/g, ' ')
}

function normalizeRegion(region: RawRegion): GarmentRegion {
  const interior = region.id === 'interior' || region.projectArtwork === false
  return {
    id: region.id,
    label: regionLabel(region.id),
    material: region.material,
    projectArtwork: interior ? false : region.projectArtwork !== false,
    panelUpload: interior ? false : region.panelUpload !== false && region.id !== 'body',
    defaultColor: region.defaultColor,
    fabric: region.fabric,
  }
}

export function garmentAssetUrl(garmentId: string, fileName: string, version?: string): string {
  return withAssetVersion(assetUrl(`garments/${garmentId}/${fileName}`), version)
}

export async function loadGarmentIndex(): Promise<GarmentSummary[]> {
  const response = await fetch(assetUrl('garments/index.json'), { cache: 'no-store' })
  if (!response.ok) {
    throw new Error('The garment library could not be loaded.')
  }
  const index = (await response.json()) as GarmentIndex
  const summaries: GarmentSummary[] = []

  for (const id of index.garments) {
    try {
      const config = await loadGarmentConfig(id)
      summaries.push({
        id: config.id,
        label: config.label,
        category: config.category,
        thumbnailUrl: garmentAssetUrl(config.id, config.thumbnail, config.assetVersion),
        configUrl: garmentAssetUrl(config.id, `${config.id}.json`, config.assetVersion),
        modelUrl: garmentAssetUrl(config.id, config.model, config.assetVersion),
      })
    } catch {
      // Skip garments whose assets are not actually available.
    }
  }

  return summaries
}

export async function loadGarmentConfig(id: string): Promise<GarmentConfig> {
  const response = await fetch(garmentAssetUrl(id, `${id}.json`), { cache: 'no-store' })
  if (!response.ok) {
    throw new Error(`Garment configuration for ${id} is missing.`)
  }
  const raw = (await response.json()) as RawGarmentConfig
  return {
    ...raw,
    regions: raw.regions.map(normalizeRegion),
  }
}

export function groupGarments(garments: GarmentSummary[]): Array<{
  category: string
  items: GarmentSummary[]
}> {
  const groups = new Map<string, GarmentSummary[]>()
  for (const garment of garments) {
    const list = groups.get(garment.category) ?? []
    list.push(garment)
    groups.set(garment.category, list)
  }
  return [...groups.entries()].map(([category, items]) => ({ category, items }))
}
