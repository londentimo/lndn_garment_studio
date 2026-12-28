const ACCEPTED_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
])

const ACCEPTED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.svg']

export function isAcceptedArtworkFile(file: File): boolean {
  if (ACCEPTED_TYPES.has(file.type)) return true
  const name = file.name.toLowerCase()
  return ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext))
}

function sanitizeSvg(source: string): string {
  return source
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('The image could not be decoded.'))
    image.src = url
  })
}

function drawToCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable in this browser.')
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

async function rasterizeSvg(file: File): Promise<HTMLCanvasElement> {
  const sanitized = sanitizeSvg(await file.text())
  const blob = new Blob([sanitized], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)
  try {
    const image = await loadHtmlImage(url)
    const width = image.naturalWidth || 2048
    const height = image.naturalHeight || 2048
    const maxEdge = 4096
    const scale = Math.min(1, maxEdge / Math.max(width, height))
    return drawToCanvas(image, width * scale, height * scale)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function fileToCanvas(file: File): Promise<HTMLCanvasElement> {
  if (!isAcceptedArtworkFile(file)) {
    throw new Error('Use a PNG, JPEG, WebP or SVG file.')
  }

  if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
    return rasterizeSvg(file)
  }

  const url = URL.createObjectURL(file)
  try {
    const image = await loadHtmlImage(url)
    const maxEdge = 4096
    const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight))
    return drawToCanvas(image, image.naturalWidth * scale, image.naturalHeight * scale)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function canvasToObjectUrl(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('The image preview could not be created.'))
        return
      }
      resolve(URL.createObjectURL(blob))
    }, 'image/png')
  })
}

export function cloneCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  return cropCanvasPixels(source, 0, 0, source.width, source.height)
}

export function cropCanvasPixels(
  source: HTMLCanvasElement,
  minX: number,
  minY: number,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, width)
  canvas.height = Math.max(1, height)
  const sourceCtx = source.getContext('2d', { willReadFrequently: true })
  const ctx = canvas.getContext('2d')
  if (!sourceCtx || !ctx) throw new Error('Canvas is unavailable in this browser.')
  ctx.putImageData(sourceCtx.getImageData(minX, minY, canvas.width, canvas.height), 0, 0)
  return canvas
}
