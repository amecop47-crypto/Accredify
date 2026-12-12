import mammoth from 'mammoth'
import {
  isImageFileName,
  preprocessImageForVision,
  runOcrOnImageFile,
  type VisionImagePayload
} from './image'

export interface ExtractedDocumentInput {
  text: string
  images: VisionImagePayload[]
  isImage: boolean
}

export async function extractTextFromDocx(buffer: ArrayBuffer): Promise<string> {
  const result = await mammoth.extractRawText({ arrayBuffer: buffer })
  return result.value.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

export async function extractTextFromUploadedFile(
  file: File,
  onProgress?: (status: string) => void
): Promise<string> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv')) {
    return (await file.text()).trim()
  }
  if (lower.endsWith('.docx')) {
    onProgress?.('Extracting text from Word document...')
    const buffer = await file.arrayBuffer()
    return extractTextFromDocx(buffer)
  }
  if (lower.endsWith('.pdf')) {
    const { extractTextFromPdf } = await import('./pdf')
    const buffer = await file.arrayBuffer()
    return extractTextFromPdf(buffer, onProgress)
  }
  if (isImageFileName(lower)) {
    return runOcrOnImageFile(file, onProgress)
  }
  throw new Error(
    'Unsupported file format. Please upload a .pdf, .docx, .txt, or image (.jpg, .png, .webp) file.'
  )
}

export async function extractDocumentInput(
  file: File,
  onProgress?: (status: string) => void,
  options: { includePdfImages?: boolean; maxPdfPagesForVision?: number } = {}
): Promise<ExtractedDocumentInput> {
  const lower = file.name.toLowerCase()
  if (isImageFileName(lower)) {
    onProgress?.('Preparing photo for Vision AI & OCR...')
    const visionImg = await preprocessImageForVision(file)
    let ocrText = ''
    try {
      ocrText = await runOcrOnImageFile(file, onProgress)
    } catch {
      ocrText = ''
    }
    return { text: ocrText, images: [visionImg], isImage: true }
  }

  if (lower.endsWith('.pdf')) {
    const { extractTextFromPdf, renderPdfPagesAsImages } = await import('./pdf')
    const buffer = await file.arrayBuffer()
    const text = await extractTextFromPdf(buffer, onProgress)
    let images: VisionImagePayload[] = []
    if (options.includePdfImages) {
      try {
        onProgress?.('Rendering PDF page image for layout inspection...')
        images = await renderPdfPagesAsImages(buffer, options.maxPdfPagesForVision ?? 2)
      } catch {
        images = []
      }
    }
    return { text, images, isImage: false }
  }

  const text = await extractTextFromUploadedFile(file, onProgress)
  return { text, images: [], isImage: false }
}
