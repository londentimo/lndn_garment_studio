import type { TemplateMapping } from '../types'

interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

interface Component {
  area: number
  bounds: Bounds
}

export interface ExtractedTemplateViews {
  front: HTMLCanvasElement
  back: HTMLCanvasElement
  /** True when the crops hold the untouched RGBA of a transparent upload. */
  preserveAlpha: boolean
}

function getImageData(canvas: HTMLCanvasElement): ImageData {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

function sampleBackground(image: ImageData): { r: number; g: number; b: number; a: number } {
  const { data, width, height } = image
  const samples: Array<[number, number, number, number]> = []
  const push = (x: number, y: number) => {
    const i = (y * width + x) * 4
    samples.push([data[i], data[i + 1], data[i + 2], data[i + 3]])
  }

  for (let x = 0; x < width; x += Math.max(1, Math.floor(width / 40))) {
    push(x, 0)
    push(x, height - 1)
  }
  for (let y = 0; y < height; y += Math.max(1, Math.floor(height / 40))) {
    push(0, y)
    push(width - 1, y)
  }

  const transparent = samples.filter((sample) => sample[3] < 18).length
  if (transparent > samples.length * 0.4) {
    return { r: 255, g: 255, b: 255, a: 0 }
  }

  samples.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]))
  const mid = samples[Math.floor(samples.length / 2)] ?? [255, 255, 255, 255]
  return { r: mid[0], g: mid[1], b: mid[2], a: mid[3] }
}

function isContentPixel(
  data: Uint8ClampedArray,
  index: number,
  background: { r: number; g: number; b: number; a: number },
): boolean {
  const alpha = data[index + 3]
  if (alpha < 18) return false
  if (background.a < 18) return true
  const dr = data[index] - background.r
  const dg = data[index + 1] - background.g
  const db = data[index + 2] - background.b
  return Math.sqrt(dr * dr + dg * dg + db * db) > 28
}

function contentMask(
  image: ImageData,
  background: { r: number; g: number; b: number; a: number },
): Uint8Array {
  const { data, width, height } = image
  const mask = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (isContentPixel(data, (y * width + x) * 4, background)) mask[y * width + x] = 1
    }
  }
  return mask
}

function connectedComponents(mask: Uint8Array, width: number, height: number): Component[] {
  const visited = new Uint8Array(mask.length)
  const components: Component[] = []
  const stack: number[] = []

  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || visited[start]) continue
    let area = 0
    let minX = width
    let minY = height
    let maxX = -1
    let maxY = -1
    stack.push(start)
    visited[start] = 1
    while (stack.length > 0) {
      const index = stack.pop() as number
      const x = index % width
      const y = (index - x) / width
      area += 1
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
      const neighbors = [index - 1, index + 1, index - width, index + width]
      for (const next of neighbors) {
        if (next < 0 || next >= mask.length || visited[next] || !mask[next]) continue
        const nx = next % width
        if (Math.abs(nx - x) + Math.abs((next - nx) / width - y) !== 1) continue
        visited[next] = 1
        stack.push(next)
      }
    }
    if (maxX >= minX && maxY >= minY) {
      components.push({ area, bounds: { minX, minY, maxX, maxY } })
    }
  }

  return components
}

function largestGarmentPair(components: Component[]): Component[] {
  if (components.length === 0) return []
  const ranked = [...components].sort((a, b) => b.area - a.area)
  const largest = ranked[0]?.area ?? 0
  const garments = ranked.filter((component) => component.area >= Math.max(80, largest * 0.12))
  return garments.slice(0, 2).sort((a, b) => a.bounds.minX - b.bounds.minX)
}

function columnOccupancy(image: ImageData, background: { r: number; g: number; b: number; a: number }): number[] {
  const { data, width, height } = image
  const columns = Array.from({ length: width }, () => 0)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (isContentPixel(data, (y * width + x) * 4, background)) columns[x] += 1
    }
  }
  return columns
}

function contentRanges(columns: number[], minCount: number): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = []
  let start = -1
  for (let x = 0; x < columns.length; x += 1) {
    if (columns[x] >= minCount) {
      if (start < 0) start = x
    } else if (start >= 0) {
      ranges.push({ start, end: x - 1 })
      start = -1
    }
  }
  if (start >= 0) ranges.push({ start, end: columns.length - 1 })
  return ranges.filter((range) => range.end - range.start + 1 >= 12)
}

function boundsForRange(
  image: ImageData,
  background: { r: number; g: number; b: number; a: number },
  startX: number,
  endX: number,
): Bounds | null {
  const { data, width, height } = image
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = startX; x <= endX; x += 1) {
      if (!isContentPixel(data, (y * width + x) * 4, background)) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < minX || maxY < minY) return null
  return { minX, minY, maxX, maxY }
}

function cropBounds(source: HTMLCanvasElement, bounds: Bounds, padding = 2): HTMLCanvasElement {
  const minX = Math.max(0, bounds.minX - padding)
  const minY = Math.max(0, bounds.minY - padding)
  const maxX = Math.min(source.width - 1, bounds.maxX + padding)
  const maxY = Math.min(source.height - 1, bounds.maxY + padding)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, maxX - minX + 1)
  canvas.height = Math.max(1, maxY - minY + 1)
  const sourceCtx = source.getContext('2d', { willReadFrequently: true })
  const ctx = canvas.getContext('2d')
  if (!sourceCtx || !ctx) throw new Error('Canvas is unavailable in this browser.')
  ctx.putImageData(sourceCtx.getImageData(minX, minY, canvas.width, canvas.height), 0, 0)
  return canvas
}

// Transparent full-template extraction. The main silhouettes only locate the
// front and back view groups; every component in a group counts toward its bounds.

const ALPHA_MIN = 18
const CROP_PADDING = 2
// Log-ratio tolerances against the calibrated view proportions.
const KEEP_ALL_TOLERANCE = 0.04
const FIT_TOLERANCE = 0.025
const EXPECTED_MARGIN = 0.015

interface Size {
  w: number
  h: number
}

interface ViewGroups {
  front: Component[]
  back: Component[]
  /** First column of the back half, when a clean vertical gap exists. */
  split: number | null
}

function widthOf(b: Bounds): number {
  return b.maxX - b.minX + 1
}

function heightOf(b: Bounds): number {
  return b.maxY - b.minY + 1
}

function centerXOf(b: Bounds): number {
  return (b.minX + b.maxX) / 2
}

function unionBounds(a: Bounds, b: Bounds): Bounds {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  }
}

function groupBounds(components: Component[]): Bounds {
  return components.reduce((acc, c) => unionBounds(acc, c.bounds), components[0].bounds)
}

function gapBetween(a: Bounds, b: Bounds): number {
  const dx = Math.max(0, b.minX - a.maxX - 1, a.minX - b.maxX - 1)
  const dy = Math.max(0, b.minY - a.maxY - 1, a.minY - b.maxY - 1)
  return Math.hypot(dx, dy)
}

function alphaComponents(mask: Uint8Array, width: number, height: number): Component[] {
  const components: Component[] = []
  const stack = new Int32Array(mask.length)
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] !== 1) continue
    let top = 0
    stack[top++] = start
    mask[start] = 2
    let area = 0
    let minX = width
    let minY = height
    let maxX = -1
    let maxY = -1
    while (top > 0) {
      const index = stack[--top]
      const x = index % width
      const y = (index - x) / width
      area += 1
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (x > 0 && mask[index - 1] === 1) {
        mask[index - 1] = 2
        stack[top++] = index - 1
      }
      if (x < width - 1 && mask[index + 1] === 1) {
        mask[index + 1] = 2
        stack[top++] = index + 1
      }
      if (y > 0 && mask[index - width] === 1) {
        mask[index - width] = 2
        stack[top++] = index - width
      }
      if (y < height - 1 && mask[index + width] === 1) {
        mask[index + width] = 2
        stack[top++] = index + width
      }
    }
    components.push({ area, bounds: { minX, minY, maxX, maxY } })
  }
  return components.sort((a, b) => b.area - a.area)
}

function alphaColumns(image: ImageData, minY: number, maxY: number): Int32Array {
  const { data, width } = image
  const columns = new Int32Array(width)
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] >= ALPHA_MIN) columns[x] += 1
    }
  }
  return columns
}

function transparentRuns(columns: Int32Array, from: number, to: number): Array<{ start: number; end: number }> {
  const runs: Array<{ start: number; end: number }> = []
  let start = -1
  for (let x = from; x <= to + 1; x += 1) {
    const empty = x <= to && columns[x] === 0
    if (empty && start < 0) start = x
    if (!empty && start >= 0) {
      runs.push({ start, end: x - 1 })
      start = -1
    }
  }
  return runs
}

function widestGap(columns: Int32Array, from: number, to: number): number | null {
  if (to < from) return null
  const middle = (from + to) / 2
  let best: { start: number; end: number } | null = null
  for (const run of transparentRuns(columns, from, to)) {
    if (!best) {
      best = run
      continue
    }
    const diff = run.end - run.start - (best.end - best.start)
    const closer = Math.abs((run.start + run.end) / 2 - middle) < Math.abs((best.start + best.end) / 2 - middle)
    if (diff > 0 || (diff === 0 && closer)) best = run
  }
  return best ? Math.ceil((best.start + best.end + 1) / 2) : null
}

function sideBySideAnchors(components: Component[]): [Component, Component] | null {
  const first = components[0]
  if (!first) return null
  const minimum = Math.max(80, first.area * 0.12)
  for (const other of components.slice(1)) {
    if (other.area < minimum) break
    const overlap = Math.min(first.bounds.maxX, other.bounds.maxX) - Math.max(first.bounds.minX, other.bounds.minX) + 1
    if (overlap > 0.25 * Math.min(widthOf(first.bounds), widthOf(other.bounds))) continue
    return centerXOf(first.bounds) <= centerXOf(other.bounds) ? [first, other] : [other, first]
  }
  return null
}

/** Gap search for artwork too fragmented to offer two main silhouettes. */
function balancedGap(columns: Int32Array): number | null {
  let total = 0
  for (const count of columns) total += count
  if (total === 0) return null
  let best: number | null = null
  let bestScore = 0
  let left = 0
  let x = 0
  for (const run of transparentRuns(columns, 0, columns.length - 1)) {
    while (x < run.start) left += columns[x++]
    const balance = Math.min(left, total - left) / total
    if (balance < 0.25) continue
    const score = (run.end - run.start + 1) * balance
    if (score > bestScore) {
      bestScore = score
      best = Math.ceil((run.start + run.end + 1) / 2)
    }
  }
  return best
}

function splitAt(components: Component[], split: number, clean: boolean): ViewGroups | null {
  const front = components.filter((c) => c.bounds.maxX < split)
  const back = components.filter((c) => c.bounds.minX >= split)
  if (front.length === 0 || back.length === 0) return null
  return { front, back, split: clean ? split : null }
}

function findViewGroups(image: ImageData, components: Component[]): ViewGroups | null {
  const columns = alphaColumns(image, 0, image.height - 1)
  const anchors = sideBySideAnchors(components)
  if (!anchors) {
    const split = balancedGap(columns)
    return split === null ? null : splitAt(components, split, true)
  }

  const [left, right] = anchors
  const from = left.bounds.maxX + 1
  const to = right.bounds.minX - 1
  const split = widestGap(columns, from, to)
  if (split !== null) return splitAt(components, split, true)

  // Something spans both views above or below them, such as a title.
  const rows = unionBounds(left.bounds, right.bounds)
  const rowSplit = widestGap(alphaColumns(image, rows.minY, rows.maxY), from, to)
  if (rowSplit !== null) return splitAt(components, rowSplit, false)

  // The silhouettes overlap horizontally; group by the nearer silhouette.
  const middle = (left.bounds.maxX + right.bounds.minX) / 2
  const front = components.filter((c) => c === left || (c !== right && centerXOf(c.bounds) < middle))
  const back = components.filter((c) => c === right || (c !== left && centerXOf(c.bounds) >= middle))
  return { front, back, split: null }
}

function calibratedSize(rect: [number, number, number, number]): Size {
  return { w: rect[2] - rect[0], h: rect[3] - rect[1] }
}

function aspectError(b: Bounds, size: Size): number {
  return Math.abs(Math.log(widthOf(b) / heightOf(b) / (size.w / size.h)))
}

function scaleOf(b: Bounds, size: Size): number {
  return Math.sqrt((widthOf(b) / size.w) * (heightOf(b) / size.h))
}

/** Merges many small pieces into coarse cells so the growth search stays cheap. */
function coarseComponents(components: Component[], limit = 300): Component[] {
  if (components.length <= limit) return components
  const all = groupBounds(components)
  const cell = Math.max(1, Math.ceil(Math.max(widthOf(all), heightOf(all)) / 24))
  const cells = new Map<number, Component>()
  for (const c of components.slice(1)) {
    const key = Math.floor(centerXOf(c.bounds) / cell) * 100000 + Math.floor((c.bounds.minY + c.bounds.maxY) / 2 / cell)
    const found = cells.get(key)
    if (found) {
      found.area += c.area
      found.bounds = unionBounds(found.bounds, c.bounds)
    } else {
      cells.set(key, { area: c.area, bounds: c.bounds })
    }
  }
  return [components[0], ...cells.values()]
}

/** Candidate extents, growing outward from the main silhouette nearest piece first. */
function growthCandidates(components: Component[], axis: 'both' | 'x' | 'y'): Bounds[] {
  let current = components[0].bounds
  const candidates = [current]
  const remaining = components.slice(1).map((c) => c.bounds)
  while (remaining.length > 0) {
    let bestIndex = -1
    let bestGap = Infinity
    for (let i = 0; i < remaining.length; i += 1) {
      const b = remaining[i]
      if (axis === 'x' && (b.minY < current.minY || b.maxY > current.maxY)) continue
      if (axis === 'y' && (b.minX < current.minX || b.maxX > current.maxX)) continue
      const gap = gapBetween(current, b)
      if (gap < bestGap) {
        bestGap = gap
        bestIndex = i
      }
    }
    if (bestIndex < 0) break
    const next = unionBounds(current, remaining[bestIndex])
    remaining[bestIndex] = remaining[remaining.length - 1]
    remaining.pop()
    if (widthOf(next) !== widthOf(current) || heightOf(next) !== heightOf(current)) candidates.push(next)
    current = next
  }
  return candidates
}

function fittingCandidates(components: Component[], size: Size): Bounds[] {
  const coarse = coarseComponents(components)
  const seen = new Set<string>()
  const result: Bounds[] = []
  for (const axis of ['both', 'x', 'y'] as const) {
    for (const b of growthCandidates(coarse, axis)) {
      const key = `${b.minX},${b.minY},${b.maxX},${b.maxY}`
      if (seen.has(key) || aspectError(b, size) > FIT_TOLERANCE) continue
      seen.add(key)
      result.push(b)
    }
  }
  return result
}

/** Union of every component that fits inside the calibrated extent around `core`. */
function boundsWithinExpected(components: Component[], core: Bounds, size: Size, scale: number): Bounds {
  const w = size.w * scale
  const h = size.h * scale
  const mx = w * EXPECTED_MARGIN
  const my = h * EXPECTED_MARGIN
  const minX = Math.min(core.minX, core.maxX + 1 - w) - mx
  const maxX = Math.max(core.maxX, core.minX - 1 + w) + mx
  const minY = Math.min(core.minY, core.maxY + 1 - h) - my
  const maxY = Math.max(core.maxY, core.minY - 1 + h) + my
  let result = core
  for (const { bounds: b } of components) {
    if (b.minX >= minX && b.maxX <= maxX && b.minY >= minY && b.maxY <= maxY) result = unionBounds(result, b)
  }
  return result
}

/**
 * Keeps every component of each view. Detached content is left out only when
 * the full extent disagrees with the calibrated proportions and a smaller
 * extent around each main silhouette matches them, as with template titles.
 */
function garmentBounds(groups: ViewGroups, mapping?: TemplateMapping): [Bounds, Bounds] {
  const all: [Bounds, Bounds] = [groupBounds(groups.front), groupBounds(groups.back)]
  if (!mapping) return all
  const frontSize = calibratedSize(mapping.frontArtworkBounds)
  const backSize = calibratedSize(mapping.backArtworkBounds)
  if (!(frontSize.w > 0 && frontSize.h > 0 && backSize.w > 0 && backSize.h > 0)) return all

  const errors = (f: Bounds, b: Bounds) => [
    aspectError(f, frontSize),
    aspectError(b, backSize),
    Math.abs(Math.log(scaleOf(f, frontSize) / scaleOf(b, backSize))),
  ]
  if (errors(all[0], all[1]).every((e) => e <= KEEP_ALL_TOLERANCE)) return all

  const fits: Array<{ f: Bounds; b: Bounds; cost: number; extent: number }> = []
  const backCandidates = fittingCandidates(groups.back, backSize)
  for (const f of fittingCandidates(groups.front, frontSize)) {
    for (const b of backCandidates) {
      const e = errors(f, b)
      if (e.some((value) => value > FIT_TOLERANCE)) continue
      fits.push({
        f,
        b,
        cost: e[0] + e[1] + e[2],
        extent: widthOf(f) * heightOf(f) + widthOf(b) * heightOf(b),
      })
    }
  }
  if (fits.length === 0) return all

  const lowest = fits.reduce((min, fit) => Math.min(min, fit.cost), Infinity)
  const best = fits
    .filter((fit) => fit.cost <= lowest + 0.015)
    .reduce((a, b) => (b.extent > a.extent ? b : a))
  const scale = Math.sqrt(scaleOf(best.f, frontSize) * scaleOf(best.b, backSize))
  return [
    boundsWithinExpected(groups.front, best.f, frontSize, scale),
    boundsWithinExpected(groups.back, best.b, backSize, scale),
  ]
}

function cropView(source: HTMLCanvasElement, bounds: Bounds, limitMinX: number, limitMaxX: number): HTMLCanvasElement {
  // cropBounds clamps the vertical padding to the image.
  return cropBounds(
    source,
    {
      minX: Math.max(limitMinX, bounds.minX - CROP_PADDING),
      maxX: Math.min(limitMaxX, bounds.maxX + CROP_PADDING),
      minY: bounds.minY - CROP_PADDING,
      maxY: bounds.maxY + CROP_PADDING,
    },
    0,
  )
}

function extractTransparentViews(
  source: HTMLCanvasElement,
  image: ImageData,
  mapping?: TemplateMapping,
): ExtractedTemplateViews | null {
  const { data, width, height } = image
  const mask = new Uint8Array(width * height)
  for (let i = 0; i < mask.length; i += 1) {
    if (data[i * 4 + 3] >= ALPHA_MIN) mask[i] = 1
  }
  const groups = findViewGroups(image, alphaComponents(mask, width, height))
  if (!groups) return null
  const [front, back] = garmentBounds(groups, mapping)
  return {
    front: cropView(source, front, 0, groups.split === null ? width - 1 : groups.split - 1),
    back: cropView(source, back, groups.split ?? 0, width - 1),
    preserveAlpha: true,
  }
}

export function extractTemplateViews(source: HTMLCanvasElement, mapping?: TemplateMapping): ExtractedTemplateViews {
  const image = getImageData(source)
  const background = sampleBackground(image)
  if (background.a < ALPHA_MIN) {
    const views = extractTransparentViews(source, image, mapping)
    if (views) return views
  }
  const components = largestGarmentPair(connectedComponents(contentMask(image, background), source.width, source.height))

  if (components.length >= 2) {
    return {
      front: cropBounds(source, components[0].bounds),
      back: cropBounds(source, components[1].bounds),
      preserveAlpha: false,
    }
  }

  const columns = columnOccupancy(image, background)
  const minCount = Math.max(4, Math.floor(source.height * 0.01))
  const ranges = contentRanges(columns, minCount).sort((a, b) => b.end - b.start - (a.end - a.start))

  if (ranges.length < 2) {
    throw new Error('The template image needs separate front and back garment views.')
  }

  const views = ranges.slice(0, 2).sort((a, b) => a.start - b.start)
  const frontBounds = boundsForRange(image, background, views[0].start, views[0].end)
  const backBounds = boundsForRange(image, background, views[1].start, views[1].end)
  if (!frontBounds || !backBounds) {
    throw new Error('The front and back garment silhouettes could not be found.')
  }

  return {
    front: cropBounds(source, frontBounds),
    back: cropBounds(source, backBounds),
    preserveAlpha: false,
  }
}
