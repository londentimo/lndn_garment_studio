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

export function extractTemplateViews(source: HTMLCanvasElement): ExtractedTemplateViews {
  const image = getImageData(source)
  const background = sampleBackground(image)
  const components = largestGarmentPair(connectedComponents(contentMask(image, background), source.width, source.height))

  if (components.length >= 2) {
    return {
      front: cropBounds(source, components[0].bounds),
      back: cropBounds(source, components[1].bounds),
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
  }
}
