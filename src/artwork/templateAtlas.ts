import type { ArtworkAdjustments, TemplateMapping } from '../types'

export interface AtlasPlacement {
  canvas: HTMLCanvasElement
  adjustments: ArtworkAdjustments
}

function atlasAspect(mapping: TemplateMapping): number {
  return mapping.atlasViewBox[2] / Math.max(mapping.atlasViewBox[3], 0.0001)
}

function isBackgroundSample(data: Uint8ClampedArray, index: number): boolean {
  if (data[index + 3] < 18) return true
  return data[index] > 245 && data[index + 1] > 245 && data[index + 2] > 245
}

function contentMasses(canvas: HTMLCanvasElement): { left: number; right: number } {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { left: 0, right: 0 }
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  let left = 0
  let right = 0
  const mid = Math.floor(width / 2)
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (isBackgroundSample(data, (y * width + x) * 4)) continue
      if (x < mid) left += 1
      else right += 1
    }
  }
  return { left, right }
}

export function isFullTemplateArtboard(canvas: HTMLCanvasElement, mapping: TemplateMapping): boolean {
  const aspect = canvas.width / Math.max(canvas.height, 1)
  if (aspect < 1.15) return false
  const masses = contentMasses(canvas)
  if (masses.left <= 40 || masses.right <= 40) return false
  const target = atlasAspect(mapping)
  return Math.abs(aspect - target) / target <= 0.2 || aspect >= 1.35
}

export function looksLikeTemplateView(canvas: HTMLCanvasElement): boolean {
  const aspect = canvas.width / Math.max(canvas.height, 1)
  return aspect > 0.52 && aspect < 0.98
}

export function shouldUseTemplateAtlas(
  mapping: TemplateMapping | undefined,
  options: {
    templateCanvas: HTMLCanvasElement | null
    frontCanvas: HTMLCanvasElement | null
    backCanvas: HTMLCanvasElement | null
    hasUv1: boolean
  },
): boolean {
  if (!mapping?.enabled || !options.hasUv1) return false
  if (options.templateCanvas) return true
  const views = [options.frontCanvas, options.backCanvas].filter(
    (canvas): canvas is HTMLCanvasElement => canvas !== null,
  )
  if (views.length === 0) return false
  if (views.some((canvas) => isFullTemplateArtboard(canvas, mapping))) return true
  return views.every((canvas) => looksLikeTemplateView(canvas))
}

function svgRectToPixels(
  bounds: [number, number, number, number],
  mapping: TemplateMapping,
  width: number,
  height: number,
): { x: number; y: number; w: number; h: number } {
  const [, , viewW, viewH] = mapping.atlasViewBox
  const [x0, y0, x1, y1] = bounds
  return {
    x: (x0 / viewW) * width,
    y: (y0 / viewH) * height,
    w: ((x1 - x0) / viewW) * width,
    h: ((y1 - y0) / viewH) * height,
  }
}

function drawPlacedView(
  ctx: CanvasRenderingContext2D,
  placement: AtlasPlacement,
  rect: { x: number; y: number; w: number; h: number },
): void {
  const { canvas, adjustments } = placement
  const fit = Math.min(rect.w / Math.max(canvas.width, 1), rect.h / Math.max(canvas.height, 1))
  const drawW = canvas.width * fit * adjustments.scale
  const drawH = canvas.height * fit * adjustments.scale
  const cx = rect.x + rect.w / 2 + adjustments.offsetX * rect.w
  const cy = rect.y + rect.h / 2 + adjustments.offsetY * rect.h
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((adjustments.rotation * Math.PI) / 180)
  ctx.drawImage(canvas, -drawW / 2, -drawH / 2, drawW, drawH)
  ctx.restore()
}

export function composeTemplateAtlas(options: {
  mapping: TemplateMapping
  fabricColor: string
  templateCanvas?: HTMLCanvasElement | null
  front: AtlasPlacement | null
  back: AtlasPlacement | null
}): HTMLCanvasElement {
  const width = options.mapping.atlasWidth || 2048
  const height = options.mapping.atlasHeight || 1315
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  ctx.fillStyle = options.fabricColor
  ctx.fillRect(0, 0, width, height)

  if (options.front) {
    drawPlacedView(ctx, options.front, svgRectToPixels(options.mapping.frontArtworkBounds, options.mapping, width, height))
  }
  if (options.back) {
    drawPlacedView(ctx, options.back, svgRectToPixels(options.mapping.backArtworkBounds, options.mapping, width, height))
  }
  return canvas
}
