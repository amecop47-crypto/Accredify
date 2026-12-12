import { createWorker } from 'tesseract.js'

export interface VisionImagePayload {
  base64: string
  mimeType: string
}

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp']

export function isImageFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase()
  return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('Failed to read image data.'))
    reader.readAsDataURL(blob)
  })
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode uploaded image file.'))
    img.src = src
  })
}

/**
 * Resizes and re-encodes an uploaded image into a compact high-legibility JPEG for Vision LLMs.
 */
export async function preprocessImageForVision(
  file: File,
  maxDimension = 1800
): Promise<VisionImagePayload> {
  const rawUrl = await readBlobAsDataUrl(file)
  const img = await loadImageElement(rawUrl)

  const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1))
  const width = Math.max(1, Math.round(img.width * scale))
  const height = Math.max(1, Math.round(img.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const commaIdx = rawUrl.indexOf(',')
    return {
      base64: commaIdx >= 0 ? rawUrl.slice(commaIdx + 1) : rawUrl,
      mimeType: file.type || 'image/jpeg'
    }
  }

  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0, width, height)

  const outUrl = canvas.toDataURL('image/jpeg', 0.9)
  const commaIdx = outUrl.indexOf(',')
  return {
    base64: commaIdx >= 0 ? outUrl.slice(commaIdx + 1) : outUrl,
    mimeType: 'image/jpeg'
  }
}

export async function runOcrOnImageFile(
  file: File,
  onProgress?: (status: string) => void
): Promise<string> {
  onProgress?.('Running OCR on uploaded image...')
  const worker = await createWorker('eng', 1, {
    logger: (info) => {
      if (info.status === 'recognizing text') {
        const pct = Math.round((info.progress || 0) * 100)
        onProgress?.(`OCR scanning timetable photo (${pct}%)...`)
      }
    }
  })
  try {
    const {
      data: { text }
    } = await worker.recognize(file)
    return text.trim()
  } finally {
    await worker.terminate()
  }
}
