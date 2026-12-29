function toHex(value: number): string {
  return Math.round(value).toString(16).padStart(2, '0')
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function normalizeHex(value: string): string | null {
  const trimmed = value.trim()
  const match = trimmed.match(/^#?([0-9a-fA-F]{6})$/)
  if (!match) return null
  return `#${match[1].toLowerCase()}`
}

export function detectFabricColor(image: ImageData): string {
  const { data, width, height } = image
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>()
  const white = { count: 0, r: 0, g: 0, b: 0 }
  const marginX = Math.floor(width * 0.18)
  const marginY = Math.floor(height * 0.18)

  for (let y = marginY; y < height - marginY; y += 2) {
    for (let x = marginX; x < width - marginX; x += 2) {
      const i = (y * width + x) * 4
      const a = data[i + 3]
      if (a < 200) continue
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      if (max > 242 && min > 230) {
        white.count += 1
        white.r += r
        white.g += g
        white.b += b
        continue
      }
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
      const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 }
      bucket.count += 1
      bucket.r += r
      bucket.g += g
      bucket.b += b
      buckets.set(key, bucket)
    }
  }

  let best: { count: number; r: number; g: number; b: number } | null = null
  for (const bucket of buckets.values()) {
    if (!best || bucket.count > best.count) best = bucket
  }

  if (!best || best.count === 0) {
    // All-white artwork keeps its own white as the fallback fabric color.
    if (white.count > 0) return rgbToHex(white.r / white.count, white.g / white.count, white.b / white.count)
    return '#d7d4ce'
  }
  return rgbToHex(best.r / best.count, best.g / best.count, best.b / best.count)
}

export function detectBandColor(image: ImageData, top: number, bottom: number): string {
  const { data, width, height } = image
  const y0 = Math.max(0, Math.floor(height * top))
  const y1 = Math.min(height, Math.ceil(height * bottom))
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>()
  const marginX = Math.floor(width * 0.18)

  for (let y = y0; y < y1; y += 2) {
    for (let x = marginX; x < width - marginX; x += 2) {
      const i = (y * width + x) * 4
      if (data[i + 3] < 200) continue
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      if (max > 242 && min > 230) continue
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
      const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 }
      bucket.count += 1
      bucket.r += r
      bucket.g += g
      bucket.b += b
      buckets.set(key, bucket)
    }
  }

  let best: { count: number; r: number; g: number; b: number } | null = null
  for (const bucket of buckets.values()) {
    if (!best || bucket.count > best.count) best = bucket
  }
  if (!best || best.count === 0) return detectFabricColor(image)
  return rgbToHex(best.r / best.count, best.g / best.count, best.b / best.count)
}
