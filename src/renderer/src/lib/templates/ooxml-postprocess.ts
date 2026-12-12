import type PizZip from 'pizzip'
import {
  DOMParser,
  XMLSerializer,
  type Document as XmlDocument,
  type Element as XmlElement
} from '@xmldom/xmldom'

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

function getDirectChildren(parent: XmlElement, tagName?: string): XmlElement[] {
  const out: XmlElement[] = []
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes.item(i)
    if (node && node.nodeType === 1) {
      const el = node as XmlElement
      if (!tagName || el.tagName === tagName) {
        out.push(el)
      }
    }
  }
  return out
}

function getElementText(el: XmlElement): string {
  const texts = el.getElementsByTagName('w:t')
  let out = ''
  for (let i = 0; i < texts.length; i++) {
    out += texts.item(i)?.textContent || ''
  }
  return out.replace(/\s+/g, ' ').trim()
}

function clearCellText(doc: XmlDocument, tc: XmlElement): void {
  const paragraphs = getDirectChildren(tc, 'w:p')
  if (paragraphs.length === 0) {
    tc.appendChild(doc.createElementNS(W_NS, 'w:p'))
    return
  }
  for (let i = 1; i < paragraphs.length; i++) {
    tc.removeChild(paragraphs[i])
  }
  const p = paragraphs[0]
  const runs = getDirectChildren(p, 'w:r')
  for (const r of runs) {
    p.removeChild(r)
  }
}

function ensureTcPr(doc: XmlDocument, tc: XmlElement): XmlElement {
  const existing = getDirectChildren(tc, 'w:tcPr')[0]
  if (existing) return existing
  const tcPr = doc.createElementNS(W_NS, 'w:tcPr')
  if (tc.firstChild) {
    tc.insertBefore(tcPr, tc.firstChild)
  } else {
    tc.appendChild(tcPr)
  }
  return tcPr
}

/**
 * Inserts a `<w:tcPr>` child respecting Word's strict CT_TcPr schema order.
 */
function setTcPrFlag(
  doc: XmlDocument,
  tcPr: XmlElement,
  tagName: 'w:vMerge' | 'w:vAlign' | 'w:gridSpan',
  valAttr?: string
): void {
  for (const old of getDirectChildren(tcPr, tagName)) {
    tcPr.removeChild(old)
  }
  const el = doc.createElementNS(W_NS, tagName)
  if (valAttr) {
    el.setAttributeNS(W_NS, 'w:val', valAttr)
  }

  const orderMap: Record<string, string[]> = {
    'w:gridSpan': [
      'w:hMerge',
      'w:vMerge',
      'w:tcBorders',
      'w:shd',
      'w:noWrap',
      'w:tcMar',
      'w:textDirection',
      'w:tcFitText',
      'w:vAlign',
      'w:hideMark'
    ],
    'w:vMerge': [
      'w:tcBorders',
      'w:shd',
      'w:noWrap',
      'w:tcMar',
      'w:textDirection',
      'w:tcFitText',
      'w:vAlign',
      'w:hideMark'
    ],
    'w:vAlign': ['w:hideMark']
  }

  const afterSet = new Set(orderMap[tagName] || [])
  const anchor = getDirectChildren(tcPr).find((c) => afterSet.has(c.tagName))
  if (anchor) {
    tcPr.insertBefore(el, anchor)
  } else {
    tcPr.appendChild(el)
  }
}

function applyVerticalMergeOnColumn(
  doc: XmlDocument,
  rows: XmlElement[],
  colIdx = 0
): boolean {
  let modified = false
  let groupStart = -1
  let groupVal = ''
  let groupCount = 0

  const flushGroup = () => {
    if (groupStart < 0 || groupCount <= 1) return
    const startTc = getDirectChildren(rows[groupStart], 'w:tc')[colIdx]
    if (startTc) {
      const tcPr = ensureTcPr(doc, startTc)
      setTcPrFlag(doc, tcPr, 'w:vMerge', 'restart')
      setTcPrFlag(doc, tcPr, 'w:vAlign', 'center')
    }
    for (let k = groupStart + 1; k < groupStart + groupCount; k++) {
      const contTc = getDirectChildren(rows[k], 'w:tc')[colIdx]
      if (!contTc) continue
      clearCellText(doc, contTc)
      const tcPr = ensureTcPr(doc, contTc)
      setTcPrFlag(doc, tcPr, 'w:vMerge')
    }
    modified = true
  }

  for (let i = 0; i < rows.length; i++) {
    const cells = getDirectChildren(rows[i], 'w:tc')
    if (cells.length === 0) continue
    const valText = getElementText(cells[colIdx])

    if (valText && (groupStart < 0 || valText !== groupVal)) {
      flushGroup()
      groupStart = i
      groupVal = valText
      groupCount = 1
    } else if (groupStart >= 0 && (!valText || valText === groupVal)) {
      groupCount += 1
    }
  }
  flushGroup()
  return modified
}

function formatLessonPlanTable(doc: XmlDocument, tbl: XmlElement): boolean {
  const rows = getDirectChildren(tbl, 'w:tr')
  if (rows.length < 2) return false

  const headerCells = getDirectChildren(rows[0], 'w:tc')
  if (headerCells.length !== 7) return false

  const h0 = getElementText(headerCells[0]).toLowerCase()
  const h1 = getElementText(headerCells[1]).toLowerCase()
  const h2 = getElementText(headerCells[2]).toLowerCase()
  const h3 = getElementText(headerCells[3]).toLowerCase()
  if (!h0.includes('unit') || !h1.includes('lecture') || !h2.includes('date') || !h3.includes('topic')) {
    return false
  }

  let modified = false
  const dataRows = rows.slice(1)
  let unitSegment: XmlElement[] = []

  const flushUnitSegment = () => {
    if (unitSegment.length > 1) {
      if (applyVerticalMergeOnColumn(doc, unitSegment, 0)) {
        modified = true
      }
    }
    unitSegment = []
  }

  for (const row of dataRows) {
    const cells = getDirectChildren(row, 'w:tc')
    if (cells.length !== 7) {
      flushUnitSegment()
      continue
    }

    const c0 = getElementText(cells[0])
    const c1 = getElementText(cells[1])
    const c3 = getElementText(cells[3])
    const c4 = getElementText(cells[4])
    const c5 = getElementText(cells[5])
    const c6 = getElementText(cells[6])

    const isInlineEventRow = c0 === '' && c1 === '' && c3 !== '' && c4 === '' && c5 === '' && c6 === ''
    if (isInlineEventRow) {
      flushUnitSegment()
      const tcTopic = cells[3]
      const tcPr = ensureTcPr(doc, tcTopic)
      // Sum percentage/twip widths from columns 4..7 cleanly if numeric
      const tcWs = [cells[3], cells[4], cells[5], cells[6]].map((tc) => {
        const pr = getDirectChildren(tc, 'w:tcPr')[0]
        const tw = pr ? getDirectChildren(pr, 'w:tcW')[0] : undefined
        const wAttr = tw?.getAttribute('w:w')
        return wAttr ? Number(wAttr) : 0
      })
      const sumW = tcWs.reduce((a, b) => a + b, 0)
      if (sumW > 0) {
        const twEl = getDirectChildren(tcPr, 'w:tcW')[0]
        if (twEl) twEl.setAttributeNS(W_NS, 'w:w', String(sumW))
      }
      setTcPrFlag(doc, tcPr, 'w:gridSpan', '4')
      // Bold & center event label cleanly
      for (const p of getDirectChildren(tcTopic, 'w:p')) {
        const pPr = getDirectChildren(p, 'w:pPr')[0] || doc.createElementNS(W_NS, 'w:pPr')
        if (!pPr.parentNode) p.insertBefore(pPr, p.firstChild)
        for (const jc of getDirectChildren(pPr, 'w:jc')) pPr.removeChild(jc)
        const jc = doc.createElementNS(W_NS, 'w:jc')
        jc.setAttributeNS(W_NS, 'w:val', 'center')
        pPr.appendChild(jc)
        for (const r of getDirectChildren(p, 'w:r')) {
          const rPr = getDirectChildren(r, 'w:rPr')[0] || doc.createElementNS(W_NS, 'w:rPr')
          if (!rPr.parentNode) r.insertBefore(rPr, r.firstChild)
          if (getDirectChildren(rPr, 'w:b').length === 0) {
            rPr.appendChild(doc.createElementNS(W_NS, 'w:b'))
          }
        }
      }
      row.removeChild(cells[6])
      row.removeChild(cells[5])
      row.removeChild(cells[4])
      modified = true
    } else {
      unitSegment.push(row)
    }
  }
  flushUnitSegment()

  return modified
}

function formatPracticalScheduleTable(doc: XmlDocument, tbl: XmlElement): boolean {
  const rows = getDirectChildren(tbl, 'w:tr')
  if (rows.length < 3) return false

  const headerCells = getDirectChildren(rows[0], 'w:tc')
  if (headerCells.length !== 4) return false

  const h0 = getElementText(headerCells[0]).toLowerCase()
  const h1 = getElementText(headerCells[1]).toLowerCase()
  const h2 = getElementText(headerCells[2]).toLowerCase()
  const h3 = getElementText(headerCells[3]).toLowerCase()
  if (!h0.includes('sr') || !h1.includes('week') || !h2.includes('batch') || !h3.includes('practical')) {
    return false
  }

  const dataRows = rows.slice(1)
  const mergedSr = applyVerticalMergeOnColumn(doc, dataRows, 0)
  const mergedWeek = applyVerticalMergeOnColumn(doc, dataRows, 1)
  return mergedSr || mergedWeek
}

/**
 * Applies post-render OOXML structural enhancements:
 * 1. Vertically merges repeating CO cells in "Mapping of CO with PO with Justification" tables.
 * 2. Horizontally spans (colspan=4) break/holiday/ISA rows and vertically merges "Unit/ Module"
 *    cells in institutional 7-column Lesson Plan tables.
 * 3. Vertically merges "Sr. No." and "Proposed Week" cells across Batches A, B, C in 4-column
 *    Practical Plan schedule tables.
 */
export function mergeJustificationCoColumnCells(zip: PizZip): void {
  const docFile = zip.file('word/document.xml')
  if (!docFile) return

  const doc = new DOMParser().parseFromString(docFile.asText(), 'application/xml')
  const tables = doc.getElementsByTagName('w:tbl')
  let modified = false

  for (let tIdx = 0; tIdx < tables.length; tIdx++) {
    const tbl = tables.item(tIdx) as XmlElement | null
    if (!tbl) continue

    if (formatLessonPlanTable(doc, tbl)) {
      modified = true
      continue
    }

    if (formatPracticalScheduleTable(doc, tbl)) {
      modified = true
      continue
    }

    const rows = getDirectChildren(tbl, 'w:tr')
    if (rows.length < 3) continue

    const headerCells = getDirectChildren(rows[0], 'w:tc')
    if (headerCells.length < 2) continue

    const firstHeader = getElementText(headerCells[0]).toLowerCase()
    const hasJustificationHeader = headerCells.some((c) =>
      getElementText(c).toLowerCase().includes('justification')
    )
    if (!firstHeader.includes('course outcome') || !hasJustificationHeader) {
      continue
    }

    if (applyVerticalMergeOnColumn(doc, rows.slice(1), 0)) {
      modified = true
    }
  }

  if (modified) {
    zip.file('word/document.xml', new XMLSerializer().serializeToString(doc))
  }
}
