import * as THREE from 'three'
import { FABRIC_PRESETS, type FabricPresetId } from '../../materials/fabricPresets'

/**
 * Eases the broad shading response of neighbouring regions into each other
 * across their shared seam, so a change of material leaves no tonal step.
 * The blended response lives in two extra vertex attributes; positions,
 * normals and UVs are untouched.
 */

export const FABRIC_LOBE_ATTRIBUTE = 'fabricLobe'
export const FABRIC_RESPONSE_ATTRIBUTE = 'fabricResponse'

const RADIUS = 0.05
const SAMPLE = 0.006

interface BlendRegion {
  regionId: string | null
  lobe: THREE.BufferAttribute
  response: THREE.BufferAttribute
  /** Per vertex: [other region index, weight, ...] */
  influences: number[][]
}

export interface FabricBlend {
  regions: BlendRegion[]
}

function responseOf(id: FabricPresetId): number[] {
  const p = FABRIC_PRESETS[id]
  return [p.roughness, p.specular, p.anisotropy, p.sheen, p.sheenRoughness, p.sheenTint, p.lustre, p.bloom]
}

export function createFabricBlend(panels: Array<{ regionId: string | null; mesh: THREE.Mesh; blend: boolean }>): FabricBlend {
  const v = new THREE.Vector3()
  const worlds = panels.map(({ mesh }) => {
    mesh.updateWorldMatrix(true, false)
    const position = mesh.geometry.getAttribute('position')
    const out = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i += 1) {
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray(out, i * 3)
    }
    return out
  })

  const cellKey = (x: number, y: number, z: number) => ((x + 256) * 512 + (y + 256)) * 512 + (z + 256)
  const grid = new Map<number, number[]>()
  panels.forEach((panel, r) => {
    if (!panel.blend) return
    const w = worlds[r]
    const seen = new Set<number>()
    for (let i = 0; i < w.length; i += 3) {
      const s = cellKey(Math.floor(w[i] / SAMPLE), Math.floor(w[i + 1] / SAMPLE), Math.floor(w[i + 2] / SAMPLE))
      if (seen.has(s)) continue
      seen.add(s)
      const key = cellKey(Math.floor(w[i] / RADIUS), Math.floor(w[i + 1] / RADIUS), Math.floor(w[i + 2] / RADIUS))
      let list = grid.get(key)
      if (!list) grid.set(key, (list = []))
      list.push(w[i], w[i + 1], w[i + 2], r)
    }
  })

  const nearest = new Float32Array(panels.length)
  const regions = panels.map((panel, r) => {
    const w = worlds[r]
    const count = w.length / 3
    const influences: number[][] = []
    for (let i = 0; i < count; i += 1) {
      const list: number[] = []
      influences.push(list)
      if (!panel.blend) continue
      const x = w[i * 3], y = w[i * 3 + 1], z = w[i * 3 + 2]
      const cx = Math.floor(x / RADIUS), cy = Math.floor(y / RADIUS), cz = Math.floor(z / RADIUS)
      nearest.fill(RADIUS * RADIUS)
      for (let a = -1; a <= 1; a += 1) {
        for (let b = -1; b <= 1; b += 1) {
          for (let c = -1; c <= 1; c += 1) {
            const cell = grid.get(cellKey(cx + a, cy + b, cz + c))
            if (!cell) continue
            for (let k = 0; k < cell.length; k += 4) {
              const o = cell[k + 3]
              if (o === r) continue
              const dx = cell[k] - x, dy = cell[k + 1] - y, dz = cell[k + 2] - z
              const d2 = dx * dx + dy * dy + dz * dz
              if (d2 < nearest[o]) nearest[o] = d2
            }
          }
        }
      }
      for (let o = 0; o < panels.length; o += 1) {
        if (o === r || nearest[o] >= RADIUS * RADIUS) continue
        // Allow for the sampling spacing so both sides of a seam meet at an even mix.
        const weight = 1 - THREE.MathUtils.smoothstep(Math.sqrt(nearest[o]), SAMPLE * 1.5, RADIUS)
        if (weight > 0) list.push(o, weight)
      }
    }
    const lobe = new THREE.BufferAttribute(new Float32Array(count * 4), 4)
    const response = new THREE.BufferAttribute(new Float32Array(count * 4), 4)
    panel.mesh.geometry.setAttribute(FABRIC_LOBE_ATTRIBUTE, lobe)
    panel.mesh.geometry.setAttribute(FABRIC_RESPONSE_ATTRIBUTE, response)
    return { regionId: panel.regionId, lobe, response, influences }
  })
  return { regions }
}

export function updateFabricBlend(blend: FabricBlend, presetFor: (regionId: string | null) => FabricPresetId): void {
  const values = blend.regions.map((region) => responseOf(presetFor(region.regionId)))
  const sum = new Float32Array(8)
  blend.regions.forEach((region, r) => {
    const lobe = region.lobe.array as Float32Array
    const response = region.response.array as Float32Array
    region.influences.forEach((list, i) => {
      sum.set(values[r])
      let total = 1
      for (let k = 0; k < list.length; k += 2) {
        const other = values[list[k]]
        const weight = list[k + 1]
        total += weight
        for (let c = 0; c < 8; c += 1) sum[c] += other[c] * weight
      }
      for (let c = 0; c < 4; c += 1) {
        lobe[i * 4 + c] = sum[c] / total
        response[i * 4 + c] = sum[c + 4] / total
      }
    })
    region.lobe.needsUpdate = true
    region.response.needsUpdate = true
  })
}
