import PizZip from 'pizzip'
import { DOMParser, type Document as XmlDocument, type Element as XmlElement } from '@xmldom/xmldom'
import type {
  TemplateParsedStructure,
  TemplateSectionInfo,
  TemplateTableInfo
} from '@shared/types'

function getElementsByTag(parent: XmlElement | XmlDocument, tagName: string): XmlElement[] {
  const list = parent.getElementsByTagName(tagName)
  const out: XmlElement[] = []
  for (let i = 0; i < list.length; i++) {
    const item = list.item(i)
    if (item) out.push(item as XmlElement)
  }
  return out
}

function getDirectChildElements(parent: XmlElement, localTagName?: string): XmlElement[] {
  const out: XmlElement[] = []
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes.item(i)
    if (node && node.nodeType === 1) {
      const el = node as XmlElement
      if (!localTagName || el.tagName === localTagName || el.localName === localTagName) {
        out.push(el)
      }
    }
  }
  return out
}

export function extractParagraphText(pEl: XmlElement): string {
  const texts = getElementsByTag(pEl, 'w:t')
  return texts.map((t) => t.textContent || '').join('').trim()
}

function getParagraphStyle(pEl: XmlElement): string {
  const pPr = getDirectChildElements(pEl, 'w:pPr')[0]
  if (!pPr) return 'Normal'
  const pStyle = getDirectChildElements(pPr, 'w:pStyle')[0]
  return pStyle?.getAttribute('w:val') || 'Normal'
}

function extractCellText(tcEl: XmlElement): string {
  const paragraphs = getDirectChildElements(tcEl, 'w:p')
  return paragraphs
    .map((p) => extractParagraphText(p))
    .filter(Boolean)
    .join(' / ')
    .trim()
}

function scanTagsInXml(xmlString: string, tags: Set<string>, loops: Set<string>): void {
  const doc = new DOMParser().parseFromString(xmlString, 'text/xml')
  const paragraphs = getElementsByTag(doc, 'w:p')
  const tagRegex = /\{\{\s*([^{}]+?)\s*\}\}|\{\s*([#/][^{}\s]+)\s*\}/g

  for (const p of paragraphs) {
    const text = extractParagraphText(p)
    let match: RegExpExecArray | null
    while ((match = tagRegex.exec(text)) !== null) {
      if (match[1]) {
        tags.add(match[1].trim())
      } else if (match[2]) {
        const raw = match[2].trim()
        if (raw.startsWith('#')) {
          loops.add(raw.slice(1))
        }
      }
    }
  }

  // Fallback raw scan across text nodes for single-brace docxtemplater tags like {course_code}
  const singleBraceRegex = /\{([#/]?[a-zA-Z0-9_]+)\}/g
  const allText = paragraphs.map((p) => extractParagraphText(p)).join('\n')
  let m2: RegExpExecArray | null
  while ((m2 = singleBraceRegex.exec(allText)) !== null) {
    const token = m2[1]
    if (token.startsWith('#')) {
      loops.add(token.slice(1))
    } else if (!token.startsWith('/')) {
      tags.add(token)
    }
  }
}

export async function analyzeDocxTemplate(buffer: ArrayBuffer): Promise<TemplateParsedStructure> {
  const zip = new PizZip(buffer)
  const docFile = zip.file('word/document.xml')
  if (!docFile) {
    throw new Error('Invalid .docx file: word/document.xml is missing.')
  }

  const tags = new Set<string>()
  const loops = new Set<string>()

  const xmlPaths = Object.keys(zip.files).filter(
    (name) =>
      name === 'word/document.xml' ||
      /^word\/header\d*\.xml$/i.test(name) ||
      /^word\/footer\d*\.xml$/i.test(name)
  )

  for (const path of xmlPaths) {
    const xmlStr = zip.file(path)?.asText()
    if (xmlStr) {
      scanTagsInXml(xmlStr, tags, loops)
    }
  }

  const docXml = docFile.asText()
  const doc = new DOMParser().parseFromString(docXml, 'text/xml')
  const body = getElementsByTag(doc, 'w:body')[0]
  if (!body) {
    throw new Error('Invalid .docx file: w:body not found.')
  }

  const sections: TemplateSectionInfo[] = []
  const tables: TemplateTableInfo[] = []

  const topChildren = getDirectChildElements(body)
  let paragraphIdx = 0
  let tableIdx = 0
  let lastHeading = ''

  for (const child of topChildren) {
    if (child.tagName === 'w:p') {
      const text = extractParagraphText(child)
      const style = getParagraphStyle(child)
      const isHeading =
        /heading/i.test(style) ||
        /title/i.test(style) ||
        (text.length > 0 && text.length <= 80 && !text.endsWith('.'))

      if (text && isHeading) {
        lastHeading = text
        sections.push({
          index: paragraphIdx,
          heading: text,
          style,
          sampleText: text
        })
      }
      paragraphIdx++
    } else if (child.tagName === 'w:tbl') {
      const trs = getDirectChildElements(child, 'w:tr')
      const rowsData = trs.map((tr) =>
        getDirectChildElements(tr, 'w:tc').map((tc) => extractCellText(tc))
      )
      const headers = rowsData[0] ?? []
      const colCount = rowsData.reduce((max, row) => Math.max(max, row.length), 0)
      const sampleRows = rowsData.slice(1, 4)
      const isKeyValueCandidate =
        (colCount === 2 || colCount === 4) &&
        rowsData.some((r) =>
          r.some((cell) => /course|code|title|semester|department|program|faculty|year/i.test(cell))
        )

      tables.push({
        index: tableIdx,
        precedingHeading: lastHeading || `Table ${tableIdx + 1}`,
        rowCount: rowsData.length,
        colCount,
        headers,
        sampleRows,
        isKeyValueCandidate
      })
      tableIdx++
    }
  }

  const mode = tags.size > 0 || loops.size > 0 ? 'placeholder' : 'plain'

  return {
    mode,
    placeholders: Array.from(tags).sort(),
    loops: Array.from(loops).sort(),
    sections,
    tables
  }
}
