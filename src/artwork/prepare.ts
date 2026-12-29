import { detectFabricColor } from './color'
import { detectArtworkLandmarks } from './landmarks'
import { cloneCanvas, cropCanvasPixels } from './loadImage'
import type { ArtworkAdjustments, PreparedArtwork } from '../types'

interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

function getImageData(canvas: HTMLCanvasElement): ImageData {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

function putImageData(canvas: HTMLCanvasElement, image: ImageData): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  ctx.putImageData(image, 0, 0)
}

function hasUsefulAlpha(image: ImageData): boolean {
  const { data } = image
  let transparent = 0
  const total = data.length / 4
  for (let i = 3; i < data.length; i += 16) {
    if (data[i] < 250) transparent += 1
  }
  return transparent > total * 0.002
}

function hasTransparentBackground(image: ImageData): boolean {
  const { data, width, height } = image
  let samples = 0
  let transparent = 0
  const consider = (x: number, y: number) => {
    samples += 1
    if (data[(y * width + x) * 4 + 3] < 18) transparent += 1
  }

  for (let x = 0; x < width; x += Math.max(1, Math.floor(width / 48))) {
    consider(x, 0)
    consider(x, height - 1)
  }
  for (let y = 0; y < height; y += Math.max(1, Math.floor(height / 48))) {
    consider(0, y)
    consider(width - 1, y)
  }

  return samples > 0 && transparent > samples * 0.4
}

function colorDistance(
  data: Uint8ClampedArray,
  index: number,
  r: number,
  g: number,
  b: number,
): number {
  const dr = data[index] - r
  const dg = data[index + 1] - g
  const db = data[index + 2] - b
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

function sampleBackground(image: ImageData): { r: number; g: number; b: number } {
  const { data, width, height } = image
  const samples: Array<[number, number, number]> = []
  const push = (x: number, y: number) => {
    const i = (y * width + x) * 4
    samples.push([data[i], data[i + 1], data[i + 2]])
  }

  for (let x = 0; x < width; x += Math.max(1, Math.floor(width / 40))) {
    push(x, 0)
    push(x, height - 1)
  }
  for (let y = 0; y < height; y += Math.max(1, Math.floor(height / 40))) {
    push(0, y)
    push(width - 1, y)
  }

  samples.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]))
  const mid = samples[Math.floor(samples.length / 2)] ?? [255, 255, 255]
  return { r: mid[0], g: mid[1], b: mid[2] }
}

function floodFillBackground(image: ImageData, tolerance: number): void {
  const { data, width, height } = image
  const bg = sampleBackground(image)
  const visited = new Uint8Array(width * height)
  const stack: number[] = []

  const tryPush = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const idx = y * width + x
    if (visited[idx]) return
    const i = idx * 4
    if (data[i + 3] < 8) {
      visited[idx] = 1
      return
    }
    if (colorDistance(data, i, bg.r, bg.g, bg.b) > tolerance) return
    visited[idx] = 1
    stack.push(idx)
  }

  for (let x = 0; x < width; x += 1) {
    tryPush(x, 0)
    tryPush(x, height - 1)
  }
  for (let y = 0; y < height; y += 1) {
    tryPush(0, y)
    tryPush(width - 1, y)
  }

  while (stack.length > 0) {
    const idx = stack.pop()
    if (idx === undefined) break
    const x = idx % width
    const y = (idx - x) / width
    data[idx * 4 + 3] = 0
    tryPush(x + 1, y)
    tryPush(x - 1, y)
    tryPush(x, y + 1)
    tryPush(x, y - 1)
  }
}

function punchInteriorBackgroundHoles(image: ImageData, tolerance: number): void {
  const { data, width, height } = image
  const bg = sampleBackground(image)
  const visited = new Uint8Array(width * height)
  const bounds = contentBounds(image, 8)
  const largeHole = Math.max(900, Math.floor(width * height * 0.004))

  for (let start = 0; start < width * height; start += 1) {
    if (visited[start]) continue
    const si = start * 4
    if (data[si + 3] < 8) {
      visited[start] = 1
      continue
    }
    if (colorDistance(data, si, bg.r, bg.g, bg.b) > tolerance) {
      visited[start] = 1
      continue
    }

    const component: number[] = []
    const stack = [start]
    visited[start] = 1
    let touchesArtwork = false
    let sumX = 0
    let sumY = 0

    while (stack.length > 0) {
      const idx = stack.pop()
      if (idx === undefined) break
      component.push(idx)
      const x = idx % width
      const y = (idx - x) / width
      sumX += x
      sumY += y
      const neighbors = [idx + 1, idx - 1, idx + width, idx - width]
      for (const next of neighbors) {
        if (next < 0 || next >= width * height) continue
        const nx = next % width
        if (Math.abs(nx - x) + Math.abs(((next - nx) / width) - y) !== 1) continue
        if (visited[next]) continue
        const ni = next * 4
        if (data[ni + 3] < 8) {
          visited[next] = 1
          continue
        }
        if (colorDistance(data, ni, bg.r, bg.g, bg.b) > tolerance) {
          touchesArtwork = true
          continue
        }
        visited[next] = 1
        stack.push(next)
      }
    }

    if (!touchesArtwork || !bounds || component.length < largeHole) continue

    const cx = sumX / component.length
    const cy = sumY / component.length
    const inCollarZone =
      cy <= bounds.minY + (bounds.maxY - bounds.minY) * 0.28 &&
      cx >= bounds.minX + (bounds.maxX - bounds.minX) * 0.22 &&
      cx <= bounds.minX + (bounds.maxX - bounds.minX) * 0.78

    // Punch only large enclosed collar openings. White logos stay intact.
    if (inCollarZone) {
      for (const idx of component) data[idx * 4 + 3] = 0
    }
  }
}

function dilateOpaqueColor(image: ImageData): void {
  const { data, width, height } = image
  const src = new Uint8ClampedArray(data)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x
      if (src[idx * 4 + 3] >= 18) continue
      let found = -1
      for (let oy = -4; oy <= 4 && found < 0; oy += 1) {
        for (let ox = -4; ox <= 4; ox += 1) {
          const nx = x + ox
          const ny = y + oy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          const nidx = ny * width + nx
          if (src[nidx * 4 + 3] >= 18) {
            found = nidx
            break
          }
        }
      }
      if (found < 0) continue
      data[idx * 4] = src[found * 4]
      data[idx * 4 + 1] = src[found * 4 + 1]
      data[idx * 4 + 2] = src[found * 4 + 2]
    }
  }
}

function contentBounds(image: ImageData, alphaMin = 18): Bounds | null {
  const { data, width, height } = image
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] < alphaMin) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < minX || maxY < minY) return null
  return { minX, minY, maxX, maxY }
}

function cropCanvas(source: HTMLCanvasElement, bounds: Bounds, padding = 2): HTMLCanvasElement {
  const minX = Math.max(0, bounds.minX - padding)
  const minY = Math.max(0, bounds.minY - padding)
  const maxX = Math.min(source.width - 1, bounds.maxX + padding)
  const maxY = Math.min(source.height - 1, bounds.maxY + padding)
  return cropCanvasPixels(source, minX, minY, maxX - minX + 1, maxY - minY + 1)
}

function prepareWorkingCanvas(
  original: HTMLCanvasElement,
  adjustments: ArtworkAdjustments,
  preserveAlpha = false,
): { canvas: HTMLCanvasElement; usedAlpha: boolean } {
  const working = cloneCanvas(original)
  const image = getImageData(working)
  const usedAlpha = hasUsefulAlpha(image)
  const transparentBackground = hasTransparentBackground(image)

  // Transparent uploads already carry authored alpha. Keep original RGB/alpha.
  if (preserveAlpha || !adjustments.backgroundRemoval || transparentBackground) {
    return { canvas: working, usedAlpha }
  }

  floodFillBackground(image, adjustments.backgroundTolerance)
  punchInteriorBackgroundHoles(image, adjustments.backgroundTolerance)
  dilateOpaqueColor(image)
  putImageData(working, image)

  return { canvas: working, usedAlpha }
}

export function prepareAtlasSource(
  original: HTMLCanvasElement,
  adjustments: ArtworkAdjustments,
): HTMLCanvasElement {
  return prepareWorkingCanvas(original, adjustments).canvas
}

export function prepareArtwork(
  original: HTMLCanvasElement,
  adjustments: ArtworkAdjustments,
  preserveAlpha = false,
): PreparedArtwork {
  const { canvas: working, usedAlpha } = prepareWorkingCanvas(original, adjustments, preserveAlpha)

  const preparedData = getImageData(working)
  const bounds = contentBounds(preparedData)
  const cropped = bounds ? cropCanvas(working, bounds) : working
  const croppedData = getImageData(cropped)

  return {
    canvas: cropped,
    width: cropped.width,
    height: cropped.height,
    detectedColor: detectFabricColor(croppedData),
    usedAlpha,
    sleeveBands: detectSleeveBands(croppedData),
    landmarks: detectArtworkLandmarks(croppedData),
  }
}

export function detectSleeveBands(image: ImageData): { height: number; data: Float32Array } {
  const { data, width, height } = image
  const table = new Float32Array(height * 4)
  let lastLeftMin = 0.02
  let lastLeftMax = 0.22
  let lastRightMin = 0.78
  let lastRightMax = 0.98

  const rowBands: Array<[number, number, number, number] | null> = Array.from({ length: height }, () => null)

  for (let y = 0; y < height; y += 1) {
    const runs: Array<{ min: number; max: number }> = []
    let runStart = -1
    for (let x = 0; x < width; x += 1) {
      const opaque = data[(y * width + x) * 4 + 3] >= 18
      if (opaque && runStart < 0) runStart = x
      if ((!opaque || x === width - 1) && runStart >= 0) {
        const runEnd = opaque && x === width - 1 ? x : x - 1
        if (runEnd - runStart >= 2) runs.push({ min: runStart, max: runEnd })
        runStart = -1
      }
    }

    if (runs.length >= 3) {
      rowBands[y] = [
        runs[0].min / width,
        runs[0].max / width,
        runs[runs.length - 1].min / width,
        runs[runs.length - 1].max / width,
      ]
    }
  }

  for (let y = 0; y < height; y += 1) {
    const found = rowBands[y]
    if (found) {
      lastLeftMin = found[0]
      lastLeftMax = found[1]
      lastRightMin = found[2]
      lastRightMax = found[3]
      break
    }
  }

  for (let y = 0; y < height; y += 1) {
    const found = rowBands[y]
    if (found) {
      lastLeftMin = found[0]
      lastLeftMax = found[1]
      lastRightMin = found[2]
      lastRightMax = found[3]
    }
    const i = y * 4
    table[i] = lastLeftMin
    table[i + 1] = lastLeftMax
    table[i + 2] = lastRightMin
    table[i + 3] = lastRightMax
  }

  return { height, data: table }
}

export function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0)
  })
}
