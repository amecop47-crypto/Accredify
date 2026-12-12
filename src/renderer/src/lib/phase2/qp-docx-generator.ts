import PizZip from 'pizzip'
import {
  DOMParser,
  XMLSerializer,
  type Document as XmlDocument,
  type Element as XmlElement
} from '@xmldom/xmldom'
import type { QuestionPaperState } from '@/components/phase2/QuestionPaperGenerator'
import {
  QUESTION_PAPER_TEMPLATE_BASE64,
  VALIDATION_TEMPLATE_BASE64
} from './qp-templates-data'

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const WP_NS = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const C_NS = 'http://schemas.openxmlformats.org/drawingml/2006/chart'

export const DEFAULT_QP_DOC_CODE = 'DBCE\\2018-2019\\Ver1.1'
export const DEFAULT_QP_INSTRUCTIONS =
  'Instructions: (1) Marks and course outcome mapping is mentioned in square brackets\nagainst each question.\n(2) Assume data and state assumptions wherever necessary'

function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'))
  }
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function isaToRoman(isa: '1' | '2' | '3'): string {
  return isa === '1' ? 'I' : isa === '2' ? 'II' : 'III'
}

export function formatTwoDigitMarks(marks: number): string {
  if (!Number.isFinite(marks)) return '00'
  if (Number.isInteger(marks)) {
    return marks < 10 ? `0${marks}` : String(marks)
  }
  return String(marks)
}

export function formatConsistentCo(coCodes: string[], subjectCode: string): string {
  const prefix = subjectCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return coCodes
    .map((raw) => {
      const trimmed = raw.trim()
      const coNumMatch = /^CO\s*[-.:]?\s*(\d+)$/i.exec(trimmed)
      if (coNumMatch && prefix) {
        return `${prefix}.${coNumMatch[1]}`
      }
      const dotMatch = /^([A-Za-z]{2,6})[-\s]?(\d{2,4})\.\s*-?(\d+)$/.exec(trimmed)
      if (dotMatch) {
        return `${dotMatch[1].toUpperCase()}${dotMatch[2]}.${dotMatch[3]}`
      }
      return trimmed
    })
    .join(', ')
}

export function splitQuestionLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return ['']
  const rawLines = normalized.split('\n')
  const out: string[] = []
  for (const line of rawLines) {
    // Also split inline sub-parts like "... Explain. ii) Depth..." onto new lines
    const withBreaks = line
      .replace(/([^\n])\s+((?:[ivxIVX]+|[a-zA-Z])\)\s+)/g, '$1\n$2')
      .split('\n')
    for (const part of withBreaks) {
      const trimmed = part.trim()
      if (trimmed) out.push(trimmed)
    }
  }
  return out.length > 0 ? out : ['']
}

function formatDateDisplay(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (m) {
    return `${Number(m[3])}/${m[2]}/${m[1]}`
  }
  return dateStr.trim()
}

function getBodyChildrenByTag(body: XmlElement): XmlElement[] {
  const result: XmlElement[] = []
  for (let i = 0; i < body.childNodes.length; i++) {
    const n = body.childNodes[i]
    if (n.nodeType === 1 && (n.nodeName === 'w:p' || n.nodeName === 'w:tbl')) {
      result.push(n as XmlElement)
    }
  }
  return result
}

function getDirectChildren(parent: XmlElement, tagName: string): XmlElement[] {
  const out: XmlElement[] = []
  for (let i = 0; i < parent.childNodes.length; i++) {
    const n = parent.childNodes[i]
    if (n.nodeType === 1 && n.nodeName === tagName) {
      out.push(n as XmlElement)
    }
  }
  return out
}

function replaceParagraphTextPreservingFormat(
  doc: XmlDocument,
  p: XmlElement,
  newText: string,
  boldOverride?: boolean
): void {
  const pPr = getDirectChildren(p, 'w:pPr')[0] || null
  const firstRun = getDirectChildren(p, 'w:r')[0] || null
  const templateRPr = firstRun ? getDirectChildren(firstRun, 'w:rPr')[0] : null

  // Preserve any VML/Drawing runs (e.g. horizontal divider line)
  const preservedMediaRuns: XmlElement[] = []
  for (const r of getDirectChildren(p, 'w:r')) {
    if (
      r.getElementsByTagName('w:pict').length > 0 ||
      r.getElementsByTagName('w:drawing').length > 0
    ) {
      preservedMediaRuns.push(r.cloneNode(true) as XmlElement)
    }
  }

  while (p.firstChild) {
    p.removeChild(p.firstChild)
  }
  if (pPr) {
    p.appendChild(pPr)
  }

  for (const mediaRun of preservedMediaRuns) {
    p.appendChild(mediaRun)
  }

  if (newText.length > 0 || preservedMediaRuns.length === 0) {
    const r = doc.createElementNS(W_NS, 'w:r')
    if (templateRPr) {
      const rPrClone = templateRPr.cloneNode(true) as XmlElement
      if (boldOverride === true && getDirectChildren(rPrClone, 'w:b').length === 0) {
        rPrClone.appendChild(doc.createElementNS(W_NS, 'w:b'))
      } else if (boldOverride === false) {
        for (const b of getDirectChildren(rPrClone, 'w:b')) rPrClone.removeChild(b)
      }
      r.appendChild(rPrClone)
    } else if (boldOverride) {
      const rPr = doc.createElementNS(W_NS, 'w:rPr')
      rPr.appendChild(doc.createElementNS(W_NS, 'w:b'))
      r.appendChild(rPr)
    }
    const t = doc.createElementNS(W_NS, 'w:t')
    t.setAttribute('xml:space', 'preserve')
    t.appendChild(doc.createTextNode(newText))
    r.appendChild(t)
    p.appendChild(r)
  }
}

function setCellSingleText(
  doc: XmlDocument,
  tc: XmlElement,
  text: string,
  boldOverride?: boolean
): void {
  const ps = getDirectChildren(tc, 'w:p')
  const firstP = ps[0] || doc.createElementNS(W_NS, 'w:p')
  for (let i = 1; i < ps.length; i++) {
    tc.removeChild(ps[i])
  }
  if (!firstP.parentNode) tc.appendChild(firstP)
  replaceParagraphTextPreservingFormat(doc, firstP, text, boldOverride)
}

function ensureCantSplit(doc: XmlDocument, tr: XmlElement): void {
  let trPr = getDirectChildren(tr, 'w:trPr')[0]
  if (!trPr) {
    trPr = doc.createElementNS(W_NS, 'w:trPr')
    tr.insertBefore(trPr, tr.firstChild)
  }
  if (getDirectChildren(trPr, 'w:cantSplit').length === 0) {
    trPr.appendChild(doc.createElementNS(W_NS, 'w:cantSplit'))
  }
}

function updateHeaderTable(headerTbl: XmlElement, doc: XmlDocument, state: QuestionPaperState): void {
  const d = state.paperDetails
  const ps = headerTbl.getElementsByTagName('w:p')
  const roman = isaToRoman(d.isaNumber)
  const dateDisplay = formatDateDisplay(d.date)

  if (ps[0]) replaceParagraphTextPreservingFormat(doc, ps[0], d.collegeName.trim())
  if (ps[1]) {
    replaceParagraphTextPreservingFormat(
      doc,
      ps[1],
      `                                                     ${d.department.trim()}`
    )
  }
  if (ps[2]) {
    replaceParagraphTextPreservingFormat(
      doc,
      ps[2],
      `                                                              ISA-${roman}`
    )
  }
  if (ps[3]) {
    replaceParagraphTextPreservingFormat(
      doc,
      ps[3],
      `Program: ${d.programSemester.trim()}              Time: ${d.time.trim()}`
    )
  }
  if (ps[4]) {
    replaceParagraphTextPreservingFormat(
      doc,
      ps[4],
      `Course Name: ${d.subjectName.trim()} [${d.subjectCode.trim()}]                         Date: ${dateDisplay}`
    )
  }
  if (ps[5]) {
    replaceParagraphTextPreservingFormat(doc, ps[5], `Max. Marks:${d.totalMarks}`)
  }
}

function updateInstructionsParagraphs(
  doc: XmlDocument,
  pList: XmlElement[],
  instructionsText: string
): void {
  const lines = instructionsText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

  for (let i = 0; i < pList.length; i++) {
    const p = pList[i]
    const line = lines[i] ?? ''
    const hasPict = p.getElementsByTagName('w:pict').length > 0
    if (i === pList.length - 1 && lines.length > pList.length) {
      const rest = lines.slice(i).join(' ')
      replaceParagraphTextPreservingFormat(doc, p, hasPict ? `                       ${rest}` : rest)
    } else if (hasPict && line) {
      replaceParagraphTextPreservingFormat(doc, p, `                       ${line}`)
    } else {
      replaceParagraphTextPreservingFormat(doc, p, line)
    }
  }
}

function parseDataUrlImage(dataUrl: string): { ext: string; mime: string; bytes: Uint8Array } | null {
  const match = /^data:(image\/([a-zA-Z0-9+.-]+));base64,(.+)$/.exec(dataUrl)
  if (!match) return null
  const mime = match[1].toLowerCase()
  let ext = match[2].toLowerCase()
  if (ext === 'jpeg') ext = 'jpg'
  if (ext === 'svg+xml') return null
  return {
    ext,
    mime,
    bytes: base64ToUint8Array(match[3])
  }
}

function addImageToPackage(
  zip: PizZip,
  imageName: string,
  ext: string,
  mime: string,
  bytes: Uint8Array
): string {
  const mediaPath = `word/media/${imageName}.${ext}`
  zip.file(mediaPath, bytes)

  // Ensure Content_Types has extension
  const ctFile = zip.file('[Content_Types].xml')
  if (ctFile) {
    const ctDoc = new DOMParser().parseFromString(ctFile.asText(), 'text/xml')
    const types = ctDoc.documentElement!
    const defaults = types.getElementsByTagName('Default')
    let hasExt = false
    for (let i = 0; i < defaults.length; i++) {
      if (defaults[i].getAttribute('Extension')?.toLowerCase() === ext) {
        hasExt = true
        break
      }
    }
    if (!hasExt) {
      const defEl = ctDoc.createElementNS(types.namespaceURI, 'Default')
      defEl.setAttribute('Extension', ext)
      defEl.setAttribute('ContentType', mime)
      types.appendChild(defEl)
      zip.file('[Content_Types].xml', new XMLSerializer().serializeToString(ctDoc))
    }
  }

  // Add relationship in word/_rels/document.xml.rels
  const relsPath = 'word/_rels/document.xml.rels'
  const relsFile = zip.file(relsPath)
  const relsDoc = new DOMParser().parseFromString(relsFile!.asText(), 'text/xml')
  const relsRoot = relsDoc.documentElement!
  const existingRels = relsRoot.getElementsByTagName('Relationship')
  let maxId = 100
  for (let i = 0; i < existingRels.length; i++) {
    const idAttr = existingRels[i].getAttribute('Id') || ''
    const m = /^rId(\d+)$/.exec(idAttr)
    if (m) maxId = Math.max(maxId, Number(m[1]))
  }
  const newRid = `rId${maxId + 1}`
  const relEl = relsDoc.createElementNS(relsRoot.namespaceURI, 'Relationship')
  relEl.setAttribute('Id', newRid)
  relEl.setAttribute(
    'Type',
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'
  )
  relEl.setAttribute('Target', `media/${imageName}.${ext}`)
  relsRoot.appendChild(relEl)
  zip.file(relsPath, new XMLSerializer().serializeToString(relsDoc))

  return newRid
}

function buildScaledDrawingNode(
  templateDrawing: XmlElement,
  rId: string,
  docPrId: number,
  imageName: string
): XmlElement {
  const drawing = templateDrawing.cloneNode(true) as XmlElement
  const maxCx = 2700000 // ~2.95 inches, fits inside Questions column
  const maxCy = 1900000 // ~2.08 inches

  const extents = drawing.getElementsByTagNameNS(WP_NS, 'extent')
  for (let i = 0; i < extents.length; i++) {
    extents[i].setAttribute('cx', String(maxCx))
    extents[i].setAttribute('cy', String(maxCy))
  }
  const aExts = drawing.getElementsByTagNameNS(A_NS, 'ext')
  for (let i = 0; i < aExts.length; i++) {
    aExts[i].setAttribute('cx', String(maxCx))
    aExts[i].setAttribute('cy', String(maxCy))
  }
  const docPrs = drawing.getElementsByTagNameNS(WP_NS, 'docPr')
  for (let i = 0; i < docPrs.length; i++) {
    docPrs[i].setAttribute('id', String(docPrId))
    docPrs[i].setAttribute('name', imageName)
  }
  const blips = drawing.getElementsByTagNameNS(A_NS, 'blip')
  for (let i = 0; i < blips.length; i++) {
    blips[i].setAttributeNS(R_NS, 'r:embed', rId)
  }
  return drawing
}

function populateQuestionCell(
  doc: XmlDocument,
  zip: PizZip,
  tc: XmlElement,
  questionText: string,
  boldText: boolean,
  imageDataUrl: string | undefined,
  templateDrawing: XmlElement | null,
  qIndex: number,
  filePrefix: string
): void {
  const existingPs = getDirectChildren(tc, 'w:p')
  const templateP = (existingPs[0] || doc.createElementNS(W_NS, 'w:p')).cloneNode(true) as XmlElement
  for (const p of existingPs) tc.removeChild(p)

  const lines = splitQuestionLines(questionText)
  for (const line of lines) {
    const p = templateP.cloneNode(true) as XmlElement
    replaceParagraphTextPreservingFormat(doc, p, line, boldText)
    tc.appendChild(p)
  }

  if (imageDataUrl && templateDrawing) {
    const parsedImg = parseDataUrlImage(imageDataUrl)
    if (parsedImg) {
      const imgName = `${filePrefix}_q${qIndex + 1}`
      const rId = addImageToPackage(zip, imgName, parsedImg.ext, parsedImg.mime, parsedImg.bytes)
      const imgP = doc.createElementNS(W_NS, 'w:p')
      const pPr = doc.createElementNS(W_NS, 'w:pPr')
      const jc = doc.createElementNS(W_NS, 'w:jc')
      jc.setAttributeNS(W_NS, 'w:val', 'center')
      pPr.appendChild(jc)
      imgP.appendChild(pPr)
      const r = doc.createElementNS(W_NS, 'w:r')
      r.appendChild(buildScaledDrawingNode(templateDrawing, rId, 500 + qIndex, imgName))
      imgP.appendChild(r)
      tc.appendChild(imgP)
    }
  }
}

export interface GenerateQpDocxOptions {
  docCode?: string
  instructions?: string
}

export function generateQuestionPaperDocx(
  state: QuestionPaperState,
  options: GenerateQpDocxOptions = {}
): Uint8Array {
  const zip = new PizZip(base64ToUint8Array(QUESTION_PAPER_TEMPLATE_BASE64))
  const docXml = zip.file('word/document.xml')!.asText()
  const doc = new DOMParser().parseFromString(docXml, 'text/xml')
  const body = doc.getElementsByTagName('w:body')[0]
  const bodyChildren = getBodyChildrenByTag(body)

  // Header table is bodyChildren[1]
  updateHeaderTable(bodyChildren[1], doc, state)

  // Doc code line is bodyChildren[3], instructions are bodyChildren[4..6]
  replaceParagraphTextPreservingFormat(
    doc,
    bodyChildren[3],
    (options.docCode ?? DEFAULT_QP_DOC_CODE).trim()
  )
  updateInstructionsParagraphs(
    doc,
    [bodyChildren[4], bodyChildren[5], bodyChildren[6]],
    options.instructions ?? DEFAULT_QP_INSTRUCTIONS
  )

  // Questions table is bodyChildren[8]
  const qTable = bodyChildren[8]
  const rows = getDirectChildren(qTable, 'w:tr')
  const templateRow = rows[1].cloneNode(true) as XmlElement
  const sampleDrawing = qTable.getElementsByTagName('w:drawing')[0]
    ? (qTable.getElementsByTagName('w:drawing')[0].cloneNode(true) as XmlElement)
    : null

  for (let i = 1; i < rows.length; i++) {
    qTable.removeChild(rows[i])
  }

  const subjectCode = state.paperDetails.subjectCode
  state.questions.forEach((q, idx) => {
    const tr = templateRow.cloneNode(true) as XmlElement
    ensureCantSplit(doc, tr)
    const cells = getDirectChildren(tr, 'w:tc')
    setCellSingleText(doc, cells[0], String(q.qNo))
    populateQuestionCell(
      doc,
      zip,
      cells[1],
      q.text,
      false,
      q.imageDataUrl,
      sampleDrawing,
      idx,
      'qp'
    )
    setCellSingleText(doc, cells[2], formatTwoDigitMarks(q.marks))
    setCellSingleText(doc, cells[3], formatConsistentCo(q.coCodes, subjectCode))
    qTable.appendChild(tr)
  })

  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc))
  return zip.generate({ type: 'uint8array' })
}

export function generateValidationDocx(
  state: QuestionPaperState,
  options: GenerateQpDocxOptions = {}
): Uint8Array {
  const zip = new PizZip(base64ToUint8Array(VALIDATION_TEMPLATE_BASE64))
  const docXml = zip.file('word/document.xml')!.asText()
  const doc = new DOMParser().parseFromString(docXml, 'text/xml')
  const body = doc.getElementsByTagName('w:body')[0]
  const bodyChildren = getBodyChildrenByTag(body)

  // Header table is bodyChildren[1]
  updateHeaderTable(bodyChildren[1], doc, state)

  // Instructions are bodyChildren[2..3]
  updateInstructionsParagraphs(
    doc,
    [bodyChildren[2], bodyChildren[3]],
    options.instructions ?? DEFAULT_QP_INSTRUCTIONS
  )

  // Questions validation table is bodyChildren[5]
  const qTable = bodyChildren[5]
  const rows = getDirectChildren(qTable, 'w:tr')
  const templateRow = rows[1].cloneNode(true) as XmlElement
  const sampleDrawing = qTable.getElementsByTagName('w:drawing')[0]
    ? (qTable.getElementsByTagName('w:drawing')[0].cloneNode(true) as XmlElement)
    : null

  for (let i = 1; i < rows.length; i++) {
    qTable.removeChild(rows[i])
  }

  const subjectCode = state.paperDetails.subjectCode
  state.questions.forEach((q, idx) => {
    const tr = templateRow.cloneNode(true) as XmlElement
    ensureCantSplit(doc, tr)
    const cells = getDirectChildren(tr, 'w:tc')
    setCellSingleText(doc, cells[0], String(q.qNo))
    populateQuestionCell(
      doc,
      zip,
      cells[1],
      q.text,
      true,
      q.imageDataUrl,
      sampleDrawing,
      idx,
      'val'
    )
    setCellSingleText(doc, cells[2], formatTwoDigitMarks(q.marks))
    setCellSingleText(doc, cells[3], formatConsistentCo(q.coCodes, subjectCode))
    setCellSingleText(doc, cells[4], q.bloomLevel)
    setCellSingleText(doc, cells[5], q.piCodes.join('  '))
    qTable.appendChild(tr)
  })

  // Comments table is bodyChildren[13]
  const commentsTable = bodyChildren[13]
  const commentRows = getDirectChildren(commentsTable, 'w:tr')
  const commentTemplateRow = commentRows[1].cloneNode(true) as XmlElement
  for (let i = 1; i < commentRows.length; i++) {
    commentsTable.removeChild(commentRows[i])
  }
  state.questions.forEach((q) => {
    const tr = commentTemplateRow.cloneNode(true) as XmlElement
    ensureCantSplit(doc, tr)
    const cells = getDirectChildren(tr, 'w:tc')
    setCellSingleText(doc, cells[0], String(q.qNo))
    setCellSingleText(doc, cells[1], '')
    commentsTable.appendChild(tr)
  })

  // Signature table is bodyChildren[18]
  const sigTable = bodyChildren[18]
  const sigRows = getDirectChildren(sigTable, 'w:tr')
  if (sigRows[1]) {
    const sigCells = getDirectChildren(sigRows[1], 'w:tc')
    for (const tc of sigCells) {
      setCellSingleText(doc, tc, state.paperDetails.department.trim())
    }
  }

  // Update embedded Pie Charts:
  // chart1.xml -> Distribution of Bloom's Level (L1..L6 vs marks)
  // chart2.xml -> COs vs marks
  const bloomEntries = computeBloomMarksDistribution(state)
  const coEntries = computeCoMarksDistribution(state)

  const chart1File = zip.file('word/charts/chart1.xml')
  if (chart1File && bloomEntries.length > 0) {
    zip.file('word/charts/chart1.xml', updatePieChartXml(chart1File.asText(), bloomEntries))
  }
  const chart2File = zip.file('word/charts/chart2.xml')
  if (chart2File && coEntries.length > 0) {
    zip.file('word/charts/chart2.xml', updatePieChartXml(chart2File.asText(), coEntries))
  }

  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc))
  return zip.generate({ type: 'uint8array' })
}

export function computeBloomMarksDistribution(
  state: QuestionPaperState
): Array<{ label: string; value: number }> {
  const map = new Map<string, number>()
  for (const q of state.questions) {
    if (!q.bloomLevel || q.marks <= 0) continue
    map.set(q.bloomLevel, (map.get(q.bloomLevel) || 0) + q.marks)
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([label, value]) => ({ label, value: Math.round(value * 100) / 100 }))
}

export function computeCoMarksDistribution(
  state: QuestionPaperState
): Array<{ label: string; value: number }> {
  const map = new Map<string, number>()
  const subjectCode = state.paperDetails.subjectCode
  for (const q of state.questions) {
    if (q.marks <= 0 || q.coCodes.length === 0) continue
    const perCo = q.marks / q.coCodes.length
    for (const rawCo of q.coCodes) {
      const label = formatConsistentCo([rawCo], subjectCode)
      map.set(label, (map.get(label) || 0) + perCo)
    }
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([label, value]) => ({ label, value: Math.round(value * 100) / 100 }))
}

function updatePieChartXml(
  chartXmlText: string,
  entries: Array<{ label: string; value: number }>
): string {
  const chartDoc = new DOMParser().parseFromString(chartXmlText, 'text/xml')
  const ser = chartDoc.getElementsByTagName('c:ser')[0]
  if (!ser) return chartXmlText

  // 1. Update slice data points (<c:dPt>) so every slice gets a distinct theme accent color
  const existingDpts = getDirectChildren(ser, 'c:dPt')
  const templateDpt = existingDpts[0] ? (existingDpts[0].cloneNode(true) as XmlElement) : null
  const insertBeforeNode =
    getDirectChildren(ser, 'c:dLbls')[0] || getDirectChildren(ser, 'c:cat')[0] || null

  for (const dpt of existingDpts) {
    ser.removeChild(dpt)
  }
  if (templateDpt) {
    entries.forEach((_, idx) => {
      const dpt = templateDpt.cloneNode(true) as XmlElement
      const idxEl = dpt.getElementsByTagName('c:idx')[0]
      if (idxEl) idxEl.setAttribute('val', String(idx))
      const schemeClrs = dpt.getElementsByTagName('a:schemeClr')
      for (let i = 0; i < schemeClrs.length; i++) {
        schemeClrs[i].setAttribute('val', `accent${(idx % 6) + 1}`)
      }
      if (insertBeforeNode) {
        ser.insertBefore(dpt, insertBeforeNode)
      } else {
        ser.appendChild(dpt)
      }
    })
  }

  // 2. Update category cache (<c:cat> -> <c:strCache>)
  const cat = getDirectChildren(ser, 'c:cat')[0]
  const strCache = cat ? cat.getElementsByTagName('c:strCache')[0] : null
  if (strCache) {
    while (strCache.firstChild) strCache.removeChild(strCache.firstChild)
    const ptCount = chartDoc.createElementNS(C_NS, 'c:ptCount')
    ptCount.setAttribute('val', String(entries.length))
    strCache.appendChild(ptCount)
    entries.forEach((entry, idx) => {
      const pt = chartDoc.createElementNS(C_NS, 'c:pt')
      pt.setAttribute('idx', String(idx))
      const v = chartDoc.createElementNS(C_NS, 'c:v')
      v.appendChild(chartDoc.createTextNode(entry.label))
      pt.appendChild(v)
      strCache.appendChild(pt)
    })
  }

  // 3. Update value cache (<c:val> -> <c:numCache>)
  const val = getDirectChildren(ser, 'c:val')[0]
  const numCache = val ? val.getElementsByTagName('c:numCache')[0] : null
  if (numCache) {
    const fmtEl = numCache.getElementsByTagName('c:formatCode')[0]
    const fmtClone = fmtEl ? (fmtEl.cloneNode(true) as XmlElement) : null
    while (numCache.firstChild) numCache.removeChild(numCache.firstChild)
    if (fmtClone) numCache.appendChild(fmtClone)
    const ptCount = chartDoc.createElementNS(C_NS, 'c:ptCount')
    ptCount.setAttribute('val', String(entries.length))
    numCache.appendChild(ptCount)
    entries.forEach((entry, idx) => {
      const pt = chartDoc.createElementNS(C_NS, 'c:pt')
      pt.setAttribute('idx', String(idx))
      const v = chartDoc.createElementNS(C_NS, 'c:v')
      v.appendChild(chartDoc.createTextNode(String(entry.value)))
      pt.appendChild(v)
      numCache.appendChild(pt)
    })
  }

  return new XMLSerializer().serializeToString(chartDoc)
}

export function buildQpFileNames(state: QuestionPaperState): {
  questionPaperFileName: string
  validationFileName: string
} {
  const safeCode = (state.paperDetails.subjectCode || 'COURSE')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const isa = state.paperDetails.isaNumber
  return {
    questionPaperFileName: `${safeCode}_ISA${isa}_Question_Paper.docx`,
    validationFileName: `${safeCode}_ISA${isa}_Validation.docx`
  }
}
