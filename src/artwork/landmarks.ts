import type { ArtworkLandmarks } from '../types'

interface RowInfo {
  min: number
  max: number
  runs: Array<{ min: number; max: number }>
}

function rowInfo(data: Uint8ClampedArray, width: number, y: number): RowInfo {
  const runs: Array<{ min: number; max: number }> = []
  let start = -1
  let min = width
  let max = -1
  for (let x = 0; x < width; x += 1) {
    const opaque = data[(y * width + x) * 4 + 3] >= 18
    if (opaque) {
      if (x < min) min = x
      if (x > max) max = x
      if (start < 0) start = x
    }
    if ((!opaque || x === width - 1) && start >= 0) {
      const end = opaque && x === width - 1 ? x : x - 1
      if (end - start >= 2) runs.push({ min: start, max: end })
      start = -1
    }
  }
  return { min, max, runs }
}

function contentRange(data: Uint8ClampedArray, width: number, height: number): { top: number; bottom: number } {
  let top = 0
  let bottom = height - 1
  for (let y = 0; y < height; y += 1) {
    if (rowInfo(data, width, y).max >= 0) {
      top = y
      break
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    if (rowInfo(data, width, y).max >= 0) {
      bottom = y
      break
    }
  }
  return { top, bottom }
}

export function detectArtworkLandmarks(image: ImageData): ArtworkLandmarks {
  const { data, width, height } = image
  const { top, bottom } = contentRange(data, width, height)
  const contentH = Math.max(1, bottom - top)
  const v = (y: number) => (y - top) / contentH
  const u = (x: number) => x / Math.max(width - 1, 1)

  const collarRow = rowInfo(data, width, Math.min(bottom, top + Math.floor(contentH * 0.05)))
  let collarBottomY = top + Math.floor(contentH * 0.14)
  const cx = Math.floor(width / 2)
  for (let y = top; y < top + contentH * 0.28; y += 1) {
    if (data[(y * width + cx) * 4 + 3] < 18) collarBottomY = y
  }
  collarBottomY = Math.min(bottom, collarBottomY + Math.floor(contentH * 0.02))

  let maxWidth = 1
  for (let y = top; y <= bottom; y += 1) {
    const info = rowInfo(data, width, y)
    if (info.max >= info.min) maxWidth = Math.max(maxWidth, info.max - info.min + 1)
  }

  let shoulderY = top + Math.floor(contentH * 0.18)
  for (let y = top; y <= bottom; y += 1) {
    const info = rowInfo(data, width, y)
    if (info.max - info.min + 1 > maxWidth * 0.86) {
      shoulderY = y
      break
    }
  }

  let armpitY = top + Math.floor(contentH * 0.48)
  for (let y = Math.max(shoulderY + 4, top + Math.floor(contentH * 0.28)); y <= bottom; y += 1) {
    const info = rowInfo(data, width, y)
    if (info.runs.length >= 3) {
      const gap = info.runs[1].min - info.runs[0].max
      if (gap > width * 0.012) {
        armpitY = y
        break
      }
    }
  }

  let cuffY = bottom - Math.floor(contentH * 0.06)
  for (let y = bottom; y >= armpitY; y -= 1) {
    const info = rowInfo(data, width, y)
    if (info.runs.length >= 3) {
      cuffY = y
      break
    }
  }

  let hemBottomY = bottom
  for (let y = bottom; y >= armpitY; y -= 1) {
    if (data[(y * width + cx) * 4 + 3] >= 18) {
      hemBottomY = y
      break
    }
  }
  const hemTopY = Math.max(armpitY + 4, hemBottomY - Math.floor(contentH * 0.1))

  const torsoSampleY = Math.min(bottom, Math.max(armpitY + 8, top + Math.floor(contentH * 0.55)))
  const torsoRow = rowInfo(data, width, torsoSampleY)
  const torsoRun = torsoRow.runs.length >= 3 ? torsoRow.runs[1] : { min: torsoRow.min, max: torsoRow.max }
  let leftSleeve = torsoRow.runs.length >= 3 ? { ...torsoRow.runs[0] } : { min: torsoRow.min, max: torsoRun.min }
  let rightSleeve =
    torsoRow.runs.length >= 3
      ? { ...torsoRow.runs[torsoRow.runs.length - 1] }
      : { min: torsoRun.max, max: torsoRow.max }
  for (let y = armpitY; y <= cuffY; y += 1) {
    const info = rowInfo(data, width, y)
    if (info.runs.length < 3) continue
    leftSleeve.min = Math.min(leftSleeve.min, info.runs[0].min)
    leftSleeve.max = Math.max(leftSleeve.max, info.runs[0].max)
    const right = info.runs[info.runs.length - 1]
    rightSleeve.min = Math.min(rightSleeve.min, right.min)
    rightSleeve.max = Math.max(rightSleeve.max, right.max)
  }

  return {
    collarTop: v(top),
    collarBottom: v(collarBottomY),
    shoulder: v(shoulderY),
    armpit: v(armpitY),
    hemTop: v(hemTopY),
    hemBottom: v(hemBottomY),
    cuff: v(cuffY),
    torsoMinX: u(torsoRun.min),
    torsoMaxX: u(torsoRun.max),
    collarMinX: u(collarRow.min),
    collarMaxX: u(collarRow.max),
    leftSleeveMinX: u(leftSleeve.min),
    leftSleeveMaxX: u(leftSleeve.max),
    rightSleeveMinX: u(rightSleeve.min),
    rightSleeveMaxX: u(rightSleeve.max),
  }
}

export function fallbackArtworkLandmarks(): ArtworkLandmarks {
  return {
    collarTop: 0,
    collarBottom: 0.15,
    shoulder: 0.19,
    armpit: 0.5,
    hemTop: 0.9,
    hemBottom: 1,
    cuff: 0.94,
    torsoMinX: 0.18,
    torsoMaxX: 0.82,
    collarMinX: 0.36,
    collarMaxX: 0.64,
    leftSleeveMinX: 0.02,
    leftSleeveMaxX: 0.18,
    rightSleeveMinX: 0.82,
    rightSleeveMaxX: 0.98,
  }
}
