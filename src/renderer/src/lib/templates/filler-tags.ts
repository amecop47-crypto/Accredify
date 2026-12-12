import PizZip from 'pizzip'
import Docxtemplater from 'docxtemplater'
import { mergeJustificationCoColumnCells } from './ooxml-postprocess'

function resolveDotPath(scope: unknown, path: string): unknown {
  if (path === '.') return scope
  const parts = path.split('.').map((p) => p.trim()).filter(Boolean)
  let current: unknown = scope
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined
    }
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

export function fillPlaceholderTemplate(
  templateBuffer: ArrayBuffer,
  context: Record<string, unknown>
): Uint8Array {
  const zip = new PizZip(templateBuffer)

  // Support both {{tag}} (double braces) and standard single braces seamlessly if double braces are detected
  const xmlText = zip.file('word/document.xml')?.asText() || ''
  const usesDoubleBraces = xmlText.includes('{{')

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: usesDoubleBraces ? { start: '{{', end: '}}' } : { start: '{', end: '}' },
    parser: (tag: string) => ({
      get(scope: unknown, ctx: { scopeList?: unknown[] }) {
        const cleanTag = tag.trim()
        const direct = resolveDotPath(scope, cleanTag)
        if (direct !== undefined) return direct
        if (Array.isArray(ctx?.scopeList)) {
          for (let i = ctx.scopeList.length - 1; i >= 0; i--) {
            const found = resolveDotPath(ctx.scopeList[i], cleanTag)
            if (found !== undefined) return found
          }
        }
        return undefined
      }
    }),
    nullGetter: () => ''
  })

  doc.render(context)

  const outZip = doc.getZip()
  mergeJustificationCoColumnCells(outZip)

  return outZip.generate({
    type: 'uint8array',
    compression: 'DEFLATE'
  })
}
