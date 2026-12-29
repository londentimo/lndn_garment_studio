import * as THREE from 'three'
import type { FabricPreset, FabricPresetId, FabricStructure, FabricSurface } from '../../materials/fabricPresets'

/**
 * Generates seamless textile maps in the browser. Each RGBA map stores
 * tangent-space normal X/Y, a cavity term and a roughness offset. Every
 * channel is centred on zero, so mip filtering converges to a neutral surface.
 * The V axis of every map runs along the length of the garment panel.
 */

const SIZE = 512
const TAU = Math.PI * 2

interface Field {
  height: Float32Array
  rough: Float32Array
  cavity?: Float32Array
}

export interface FabricMaps {
  micro: THREE.DataTexture
  surface: THREE.DataTexture
}

const cache = new Map<FabricPresetId, FabricMaps>()

export function getFabricMaps(preset: FabricPreset): FabricMaps {
  let maps = cache.get(preset.id)
  if (!maps) {
    maps = {
      micro: toTexture(microField(preset.structure, preset.repeats), 1.5),
      surface: toTexture(surfaceField(preset.surface), 2),
    }
    cache.set(preset.id, maps)
  }
  return maps
}

export function disposeFabricMaps(): void {
  for (const maps of cache.values()) {
    maps.micro.dispose()
    maps.surface.dispose()
  }
  cache.clear()
}

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x + 0x9e37, 0x85ebca6b) ^ Math.imul(y + seed * 131, 0xc2b2ae35)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  h = Math.imul(h, 0x297a2d39)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

const wrap = (i: number, n: number) => ((i % n) + n) % n
const fract = (x: number) => x - Math.floor(x)
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)

/** Tileable value noise in [-1, 1] with fx by fy cells across the tile. */
function noise(fx: number, fy: number, seed: number): (u: number, v: number) => number {
  const grid = new Float32Array(fx * fy)
  for (let j = 0; j < fy; j += 1) for (let i = 0; i < fx; i += 1) grid[j * fx + i] = hash(i, j, seed) * 2 - 1
  return (u, v) => {
    const x = u * fx
    const y = v * fy
    const i = Math.floor(x)
    const j = Math.floor(y)
    const tx = x - i
    const ty = y - j
    const sx = tx * tx * (3 - 2 * tx)
    const sy = ty * ty * (3 - 2 * ty)
    const i0 = wrap(i, fx), i1 = wrap(i + 1, fx), j0 = wrap(j, fy) * fx, j1 = wrap(j + 1, fy) * fx
    const a = grid[j0 + i0] + (grid[j0 + i1] - grid[j0 + i0]) * sx
    const b = grid[j1 + i0] + (grid[j1 + i1] - grid[j1 + i0]) * sx
    return a + (b - a) * sy
  }
}

function build(fn: (u: number, v: number, out: number[]) => void, withCavity = false): Field {
  const height = new Float32Array(SIZE * SIZE)
  const rough = new Float32Array(SIZE * SIZE)
  const cavity = withCavity ? new Float32Array(SIZE * SIZE) : undefined
  const out = [0, 0, 0]
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      fn((x + 0.5) / SIZE, (y + 0.5) / SIZE, out)
      const k = y * SIZE + x
      height[k] = out[0]
      rough[k] = out[1]
      if (cavity) cavity[k] = out[2]
    }
  }
  return { height, rough, cavity }
}

/** Rounded yarn cross-section for a normalized distance from its centre. */
const yarn = (d: number) => {
  const t = clamp01(1 - d * d)
  return t * (2 - t)
}

/** One leg of a knit loop: a tilted, rounded yarn segment in cell coordinates. */
function loopLeg(px: number, py: number, cx: number, cy: number, tilt: number, len: number, wid: number): number {
  const dx = px - cx
  const dy = py - cy
  const a = (dx * tilt + dy) / len
  const c = (dx - dy * tilt) / wid
  return yarn(Math.sqrt(a * a * a * a * 0.6 + a * a * 0.4 + c * c))
}

function jerseyStitch(x: number, y: number, wid: number): number {
  // x, y in cell units. Legs overlap neighbouring rows.
  let h = 0
  for (let r = -1; r <= 1; r += 1) {
    const py = y - r
    h = Math.max(h, loopLeg(x, py, 0.28, 0.5, -0.3, 0.72, wid), loopLeg(x, py, 0.72, 0.5, 0.3, 0.72, wid))
  }
  return h
}

function microField(structure: FabricStructure, n: number): Field {
  const jitter = noise(n, n, 3)
  const fibre = noise(128, 64, 5)
  const drift = noise(6, 6, 6)
  switch (structure) {
    case 'jersey':
      return build((u, v, out) => {
        // A slight wander and per-stitch variation keep the knit from looking machined.
        const cx = u * n + 0.08 * drift(u, v), cy = v * n + 0.08 * drift(v, u)
        const i = wrap(Math.floor(cx), n), j = wrap(Math.floor(cy), n)
        const amp = 0.78 + 0.4 * hash(i, j, 11)
        const h = jerseyStitch(fract(cx), fract(cy), 0.22 + 0.05 * hash(i, j, 14)) * amp
        out[0] = h + 0.1 * fibre(u, v)
        out[1] = 0.5 - h + 0.4 * jitter(u, v)
      })
    case 'tricot':
      return build((u, v, out) => {
        const cx = u * n, cy = v * n
        const x = fract(cx)
        // Fine lengthwise wales with a shallow zigzag of underlaps.
        const wale = 0.5 - 0.5 * Math.cos(TAU * x)
        const zig = Math.cos(TAU * (cy + 0.35 * Math.cos(TAU * cx * 0.5)))
        const h = wale * (0.8 + 0.2 * zig) + 0.08 * jitter(u, v)
        out[0] = h
        out[1] = 0.5 - h + 0.3 * jitter(u, v)
      })
    case 'plain-weave':
      return build((u, v, out) => {
        // Two threads per repeat in each direction, interlaced over and under.
        const m = n * 2
        const tx = u * m, ty = v * m
        const i = Math.floor(tx), j = Math.floor(ty)
        const x = fract(tx), y = fract(ty)
        const warpUp = (i + j) % 2 === 0
        // Each thread rises over one crossing and dips under the next.
        const over = Math.cos(Math.PI * (tx - 0.5)) * Math.cos(Math.PI * (ty - 0.5))
        const warpThread = (0.5 - 0.5 * Math.cos(TAU * x)) * 0.5 + 0.25 + 0.3 * over
        const weftThread = (0.5 - 0.5 * Math.cos(TAU * y)) * 0.5 + 0.25 - 0.3 * over
        const across = Math.max(warpThread, weftThread)
        const h = across * (0.95 + 0.1 * hash(wrap(i, m), wrap(j, m), 12)) + 0.03 * jitter(u, v)
        out[0] = h
        out[1] = (warpUp ? -0.5 : 0.5) * across + 0.3 * jitter(u, v)
      })
    case 'rib':
      // The ribs themselves are evaluated analytically in the shader.
      return build((u, v, out) => {
        const k = n * 3
        const knit = jerseyStitch(fract(u * k), fract(v * k), 0.26)
        out[0] = knit
        out[1] = 0.5 - knit + 0.3 * jitter(u, v)
      })
  }
}

function surfaceField(surface: FabricSurface): Field {
  const a = noise(8, 8, 21)
  const b = noise(16, 16, 22)
  switch (surface) {
    case 'heather': {
      // Irregular yarn grain, slightly elongated along the knit columns.
      const wale = noise(80, 32, 23)
      const grain = noise(96, 72, 24)
      const course = noise(40, 80, 31)
      const w = noise(12, 12, 33)
      return build((u, v, out) => {
        const wu = u + 0.006 * w(u, v), wv = v + 0.006 * w(v, u)
        const s = wale(wu, wv) * 0.75 + grain(wu, wv) * 0.45 + course(u, v) * 0.2
        out[0] = s
        out[1] = b(u, v) + s
        out[2] = s
      }, true)
    }
    case 'satin': {
      const streak = noise(24, 3, 25)
      const pull = noise(4, 10, 32)
      return build((u, v, out) => {
        out[0] = pull(u, v) + a(u, v) * 0.5
        out[1] = streak(u, v) * 0.7 + b(u, v) * 0.5
        out[2] = streak(u, v) * 0.7 + pull(u, v) * 0.4
      }, true)
    }
    case 'crinkle': {
      const c = noise(8, 8, 26)
      const d = noise(16, 16, 27)
      const w = noise(4, 4, 29)
      return build((u, v, out) => {
        const wu = u + 0.08 * w(u, v)
        const wv = v + 0.08 * w(v, u)
        // Softened ridges read as light creasing in thin nylon.
        const ridge = (t: number) => 1 - Math.sqrt(t * t + 0.08)
        const crease = ridge(c(wu, wv)) + 0.45 * ridge(d(wu, wv))
        out[0] = crease
        out[1] = b(u, v) * 0.6 + crease
        out[2] = crease
      }, true)
    }
    case 'rib-drift': {
      const streak = noise(24, 4, 30)
      return build((u, v, out) => {
        out[0] = a(u, v) + 0.3 * b(u, v)
        out[1] = streak(u, v) + 0.4 * b(u, v)
        out[2] = streak(u, v) + 0.3 * b(u, v)
      }, true)
    }
  }
}

/** Recentres a channel on zero and scales it so one unit is about 2 sigma. */
function normalize(values: Float32Array): void {
  let mean = 0
  for (let i = 0; i < values.length; i += 1) mean += values[i]
  mean /= values.length
  let variance = 0
  for (let i = 0; i < values.length; i += 1) variance += (values[i] - mean) ** 2
  const scale = 1 / (2 * Math.sqrt(variance / values.length) || 1)
  let clipped = 0
  for (let i = 0; i < values.length; i += 1) {
    values[i] = Math.max(-1, Math.min(1, (values[i] - mean) * scale))
    clipped += values[i]
  }
  clipped /= values.length
  for (let i = 0; i < values.length; i += 1) values[i] -= clipped
}

function blur(src: Float32Array, passes: number): Float32Array {
  let cur = src
  for (let p = 0; p < passes; p += 1) {
    const tmp = new Float32Array(cur.length)
    const dst = new Float32Array(cur.length)
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const r = y * SIZE
        tmp[r + x] = (cur[r + wrap(x - 1, SIZE)] + 2 * cur[r + x] + cur[r + wrap(x + 1, SIZE)]) / 4
      }
    }
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        dst[y * SIZE + x] = (tmp[wrap(y - 1, SIZE) * SIZE + x] + 2 * tmp[y * SIZE + x] + tmp[wrap(y + 1, SIZE) * SIZE + x]) / 4
      }
    }
    cur = dst
  }
  return cur
}

function toTexture(field: Field, passes: number): THREE.DataTexture {
  const h = blur(field.height, Math.round(passes))
  const count = SIZE * SIZE
  const nx = new Float32Array(count)
  const ny = new Float32Array(count)
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const k = y * SIZE + x
      nx[k] = h[y * SIZE + wrap(x - 1, SIZE)] - h[y * SIZE + wrap(x + 1, SIZE)]
      ny[k] = h[wrap(y - 1, SIZE) * SIZE + x] - h[wrap(y + 1, SIZE) * SIZE + x]
    }
  }
  // Share one scale for both slope axes to keep the structure's proportions.
  let energy = 0
  for (let i = 0; i < count; i += 1) energy += nx[i] * nx[i] + ny[i] * ny[i]
  const slope = 1 / (2.4 * Math.sqrt(energy / (2 * count)) || 1)
  const cavity = Float32Array.from(field.cavity ?? h)
  const rough = blur(field.rough, 1)
  normalize(cavity)
  normalize(rough)

  const encode = (value: number) => Math.round(128 + 127 * Math.max(-1, Math.min(1, value)))
  const data = new Uint8Array(count * 4)
  for (let i = 0; i < count; i += 1) {
    data[i * 4] = encode(nx[i] * slope)
    data[i * 4 + 1] = encode(ny[i] * slope)
    data[i * 4 + 2] = encode(cavity[i])
    data[i * 4 + 3] = encode(rough[i])
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  texture.colorSpace = THREE.NoColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}
