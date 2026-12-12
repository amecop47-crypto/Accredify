import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createWorker } from 'tesseract.js'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export interface PositionedTextItem {
  str: string
  x: number
  y: number
  width?: number
}

export async function extractPdfPageItems(
  buffer: ArrayBuffer,
  maxPages = 2
): Promise<PositionedTextItem[][]> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) })
  const pdf = await loadingTask.promise
  const limit = Math.min(pdf.numPages, maxPages)
  const pages: PositionedTextItem[][] = []

  for (let i = 1; i <= limit; i++) {
    const page = await pdf.getPage(i)
    const content = await page.getTextContent()
    const items: PositionedTextItem[] = []
    for (const rawItem of content.items) {
      if ('str' in rawItem && rawItem.str.trim().length > 0) {
        items.push({
          str: rawItem.str,
          x: rawItem.transform[4] ?? 0,
          y: rawItem.transform[5] ?? 0,
          width: typeof rawItem.width === 'number' ? rawItem.width : undefined
        })
      }
    }
    pages.push(items)
  }
  return pages
}

function reconstructPageLines(items: PositionedTextItem[]): string {
  if (items.length === 0) return ''

  // Sort top-to-bottom (higher y in PDF coordinates is higher up on page), then left-to-right
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(a.y - b.y) > 4) {
      return b.y - a.y
    }
    return a.x - b.x
  })

  const lines: PositionedTextItem[][] = []
  for (const item of sorted) {
    const lastLine = lines[lines.length - 1]
    if (lastLine && Math.abs(lastLine[0].y - item.y) <= 4) {
      lastLine.push(item)
    } else {
      lines.push([item])
    }
  }

  return lines
    .map((line) => {
      line.sort((a, b) => a.x - b.x)
      let row = ''
      let prevX: number | null = null
      for (const token of line) {
        if (prevX !== null) {
          const gap = token.x - prevX
          row += gap > 24 ? '\t' : ' '
        }
        row += token.str
        prevX = token.x + token.str.length * 4
      }
      return row.trim()
    })
    .filter(Boolean)
    .join('\n')
}

async function runOcrOnPdfPage(
  page: pdfjsLib.PDFPageProxy,
  pageNumber: number,
  totalPages: number,
  onProgress?: (status: string) => void
): Promise<string> {
  const viewport = page.getViewport({ scale: 2.0 })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for PDF OCR.')
  }

  await page.render({ canvasContext: ctx, viewport }).promise

  const worker = await createWorker('eng', 1, {
    logger: (info) => {
      if (info.status === 'recognizing text') {
        const pct = Math.round((info.progress || 0) * 100)
        onProgress?.(`OCR scanning page ${pageNumber} of ${totalPages} (${pct}%)...`)
      }
    }
  })

  try {
    const {
      data: { text }
    } = await worker.recognize(canvas)
    return text.trim()
  } finally {
    await worker.terminate()
  }
}

export async function extractTextFromPdf(
  buffer: ArrayBuffer,
  onProgress?: (status: string) => void
): Promise<string> {
  onProgress?.('Loading PDF document...')
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) })
  const pdf = await loadingTask.promise

  const pagesText: string[] = []

  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.(`Reading PDF page ${i} of ${pdf.numPages}...`)
    const page = await pdf.getPage(i)
    const content = await page.getTextContent()

    const positioned: PositionedTextItem[] = []
    for (const rawItem of content.items) {
      if ('str' in rawItem && rawItem.str.trim().length > 0) {
        positioned.push({
          str: rawItem.str,
          x: rawItem.transform[4] ?? 0,
          y: rawItem.transform[5] ?? 0
        })
      }
    }

    let pageText = reconstructPageLines(positioned)

    // Scanned / image-only page fallback via Tesseract.js OCR
    if (pageText.replace(/\s+/g, '').length < 30) {
      onProgress?.(`Page ${i} appears scanned; starting OCR fallback...`)
      try {
        const ocrText = await runOcrOnPdfPage(page, i, pdf.numPages, onProgress)
        if (ocrText.length > pageText.length) {
          pageText = ocrText
        }
      } catch (ocrErr) {
        console.warn(`OCR fallback failed on page ${i}:`, ocrErr)
      }
    }

    if (pageText.trim()) {
      pagesText.push(`--- Page ${i} ---\n${pageText.trim()}`)
    }
  }

  return pagesText.join('\n\n').trim()
}

export async function renderPdfPagesAsImages(
  buffer: ArrayBuffer,
  maxPages = 2
): Promise<Array<{ base64: string; mimeType: string }>> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) })
  const pdf = await loadingTask.promise
  const limit = Math.min(pdf.numPages, maxPages)
  const images: Array<{ base64: string; mimeType: string }> = []

  for (let i = 1; i <= limit; i++) {
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale: 1.8 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) continue

    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport }).promise
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88)
    const commaIdx = dataUrl.indexOf(',')
    if (commaIdx >= 0) {
      images.push({
        base64: dataUrl.slice(commaIdx + 1),
        mimeType: 'image/jpeg'
      })
    }
  }

  return images
}
