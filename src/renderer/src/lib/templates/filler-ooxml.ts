import PizZip from 'pizzip'
import {
  DOMParser,
  XMLSerializer,
  type Document as XmlDocument,
  type Element as XmlElement
} from '@xmldom/xmldom'
import type { TemplateConfirmedMapping } from '@shared/types'
import {
  buildDocxTemplateContext,
  computeCoPoMatrixSummary,
  normalizeRenderPayloadCoCodes,
  type CourseFileRenderPayload
} from './data-builder'
import { extractParagraphText } from './analyzer'
import { mergeJustificationCoColumnCells } from './ooxml-postprocess'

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

function getElementsByTag(parent: XmlElement | XmlDocument, tagName: string): XmlElement[] {
  const list = parent.getElementsByTagName(tagName)
  const out: XmlElement[] = []
  for (let i = 0; i < list.length; i++) {
    const item = list.item(i)
    if (item) out.push(item as XmlElement)
  }
  return out
}

function setCellTextPreservingStyle(doc: XmlDocument, tc: XmlElement, text: string): void {
  const paragraphs = getDirectChildren(tc, 'w:p')
  let p = paragraphs[0]

  if (!p) {
    p = doc.createElementNS(W_NS, 'w:p')
    tc.appendChild(p)
  }

  // Remove secondary paragraphs in the cell so injected single/multi-line value is clean
  for (let i = 1; i < paragraphs.length; i++) {
    tc.removeChild(paragraphs[i])
  }

  // Capture first run's rPr style if available
  const existingRuns = getDirectChildren(p, 'w:r')
  const firstRPr = existingRuns[0] ? getDirectChildren(existingRuns[0], 'w:rPr')[0] : null
  const clonedRPr = firstRPr ? (firstRPr.cloneNode(true) as XmlElement) : null

  // Remove old runs & hyperlinks inside paragraph while keeping w:pPr
  const toRemove: XmlElement[] = []
  for (let i = 0; i < p.childNodes.length; i++) {
    const n = p.childNodes.item(i)
    if (n && n.nodeType === 1 && (n as XmlElement).tagName !== 'w:pPr') {
      toRemove.push(n as XmlElement)
    }
  }
  for (const el of toRemove) {
    p.removeChild(el)
  }

  const lines = String(text ?? '').split(/\r?\n/)
  const run = doc.createElementNS(W_NS, 'w:r')
  if (clonedRPr) {
    run.appendChild(clonedRPr.cloneNode(true))
  }

  lines.forEach((line, idx) => {
    if (idx > 0) {
      run.appendChild(doc.createElementNS(W_NS, 'w:br'))
    }
    const t = doc.createElementNS(W_NS, 'w:t')
    t.setAttribute('xml:space', 'preserve')
    t.appendChild(doc.createTextNode(line))
    run.appendChild(t)
  })

  p.appendChild(run)
}

function stripHeaderFormattingFromClonedRow(tr: XmlElement): void {
  const cells = getDirectChildren(tr, 'w:tc')
  for (const tc of cells) {
    const tcPr = getDirectChildren(tc, 'w:tcPr')[0]
    if (tcPr) {
      const shd = getDirectChildren(tcPr, 'w:shd')[0]
      if (shd) tcPr.removeChild(shd)
    }
    const runs = getElementsByTag(tc, 'w:r')
    for (const r of runs) {
      const rPr = getDirectChildren(r, 'w:rPr')[0]
      if (rPr) {
        const b = getDirectChildren(rPr, 'w:b')[0]
        if (b) rPr.removeChild(b)
      }
    }
  }
}

function resolveKeyValueField(label: string, ctx: Record<string, unknown>): string | null {
  const norm = label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (!norm) return null
  if (norm.includes('course code') || norm === 'code' || norm.includes('subject code')) {
    return String(ctx.course_code || '')
  }
  if (norm.includes('course title') || norm.includes('course name') || norm.includes('subject name')) {
    return String(ctx.course_title || '')
  }
  if (norm.includes('semester') || norm === 'sem') {
    return String(ctx.semester || '')
  }
  if (norm.includes('academic year') || norm.includes('session') || norm === 'year') {
    return String(ctx.session_period || ctx.academic_year || '')
  }
  if (norm.includes('program') || norm.includes('branch') || norm.includes('degree')) {
    return String(ctx.program_label || ctx.program || '')
  }
  if (norm.includes('department') || norm === 'dept') {
    return String(ctx.department || '')
  }
  if (norm.includes('institution') || norm.includes('college')) {
    return String(ctx.institution_name || '')
  }
  if (norm.includes('faculty') || norm.includes('instructor') || norm.includes('teacher')) {
    return String(ctx.instructor_name || ctx.faculty_name || '')
  }
  if (norm.includes('syllabus note')) {
    return String(ctx.syllabus_note || '')
  }
  if (norm.includes('credit')) {
    return String(ctx.credits || '')
  }
  if (norm.includes('contact') || norm.includes('hours')) {
    return String(ctx.contact_hours || '')
  }
  if (norm.includes('prerequisite')) {
    return String(ctx.prerequisites || '')
  }
  return null
}

function populateKeyValueTable(
  doc: XmlDocument,
  tbl: XmlElement,
  ctx: Record<string, unknown>
): void {
  const rows = getDirectChildren(tbl, 'w:tr')
  for (const row of rows) {
    const cells = getDirectChildren(row, 'w:tc')
    for (let i = 0; i < cells.length - 1; i += 2) {
      const labelText = getDirectChildren(cells[i], 'w:p')
        .map(extractParagraphText)
        .join(' ')
        .trim()
      const matched = resolveKeyValueField(labelText, ctx)
      if (matched !== null && matched !== '') {
        setCellTextPreservingStyle(doc, cells[i + 1], matched)
      }
    }
  }
}

function resolveRowCellValue(
  rowObj: Record<string, unknown>,
  colKey: string,
  headerText: string
): string {
  if (colKey && rowObj[colKey] !== undefined) {
    const val = rowObj[colKey]
    return Array.isArray(val) ? val.join(', ') : String(val ?? '')
  }

  const h = headerText.toLowerCase()
  if (/\bsr\.?\s*no\b|\bs\.?\s*no\b|^no\.?$/i.test(headerText.trim())) {
    return String(rowObj.lecture_no ?? rowObj.exp_no ?? rowObj.sr_no ?? '')
  }
  if (h.includes('author')) return String(rowObj.authors ?? '')
  if (h.includes('edition')) return String(rowObj.edition ?? '')
  if (h.includes('unit/module') || h.includes('unit / module')) {
    return String(rowObj.unit_module ?? rowObj.unit_number ?? rowObj.units ?? '')
  }
  if (h.includes('assessment tool') || h.includes('tool_name')) {
    return String(rowObj.tool_name ?? '')
  }
  if (h.includes('dissemination')) return String(rowObj.dissemination_week ?? '')
  if (h.includes('submission')) return String(rowObj.submission_week ?? '')
  if (h.includes('indicator') || h.includes('marks')) return String(rowObj.marks_label ?? '')
  if (h.includes('timeline') || h.includes('involvement')) {
    return String(rowObj.timeline_involvement ?? '')
  }
  if (h.includes('structure') || h.includes('presentation')) {
    return String(rowObj.structure_presentation ?? '')
  }
  if (h.includes('contents') || h.includes('methodology')) {
    return String(rowObj.contents_understanding ?? '')
  }
  if (h.includes('date')) return String(rowObj.planned_date ?? '')
  if (h.includes('week')) return String(rowObj.week_no ?? '')
  if (h.includes('day')) return String(rowObj.day ?? '')
  if (h.includes('unit') || h.includes('module')) {
    return String(rowObj.unit_number ?? rowObj.units ?? '')
  }
  if (h.includes('hour') || h.includes('hrs')) return String(rowObj.hours ?? '')
  if (h.includes('title')) return String(rowObj.title ?? '')
  if (h.includes('aim')) return String(rowObj.aim ?? '')
  if (h.includes('tool') || h.includes('software') || h.includes('apparatus')) {
    return String(rowObj.tools_software ?? '')
  }
  if (h.includes('outcome') && !h.includes('co') && !h.includes('program')) {
    return String(rowObj.expected_outcome ?? '')
  }
  if (h.includes('topic') || h.includes('content') || h.includes('syllabus')) {
    return String(rowObj.topic ?? rowObj.topics_text ?? '')
  }
  if (h.includes('bloom') || h.includes('level') || h.includes('btl')) {
    return String(rowObj.bloom_level ?? rowObj.level ?? '')
  }
  if (h.includes('method') || h.includes('pedagogy') || h.includes('delivery')) {
    return String(rowObj.teaching_method ?? '')
  }
  if (h.includes('ref') || h.includes('book') || h.includes('text')) {
    return String(rowObj.reference ?? '')
  }
  if (h.includes('competency')) return String(rowObj.competency ?? '')
  if (h === 'pis' || h === 'pi') return String(rowObj.pi_codes ?? rowObj.code ?? '')
  if (h.includes('justif') || h.includes('reason')) {
    return String(rowObj.justification ?? '')
  }
  if ((h.includes('program') || h.includes('po')) && !h.includes('co')) {
    return String(rowObj.po_label ?? rowObj.po_code ?? '')
  }
  if (h.includes('co') || h.includes('code')) {
    return String(rowObj.co_code ?? rowObj.co_codes ?? rowObj.code ?? '')
  }
  if (h.includes('statement') || h.includes('description')) {
    return String(rowObj.description ?? '')
  }
  return ''
}

function populateRepeatingRowsTable(
  doc: XmlDocument,
  tbl: XmlElement,
  rowsData: Array<Record<string, unknown>>,
  columnOrder?: string[]
): void {
  const existingRows = getDirectChildren(tbl, 'w:tr')
  if (existingRows.length === 0 || rowsData.length === 0) return

  const headerRow = existingRows[0]
  const headers = getDirectChildren(headerRow, 'w:tc').map((tc) =>
    getDirectChildren(tc, 'w:p').map(extractParagraphText).join(' ').trim()
  )

  let prototypeRow: XmlElement
  if (existingRows.length > 1) {
    prototypeRow = existingRows[1].cloneNode(true) as XmlElement
  } else {
    prototypeRow = headerRow.cloneNode(true) as XmlElement
    stripHeaderFormattingFromClonedRow(prototypeRow)
  }

  for (let i = 1; i < existingRows.length; i++) {
    tbl.removeChild(existingRows[i])
  }

  for (const item of rowsData) {
    const newRow = prototypeRow.cloneNode(true) as XmlElement
    const cells = getDirectChildren(newRow, 'w:tc')
    cells.forEach((cell, colIdx) => {
      const colKey = columnOrder?.[colIdx] || ''
      const val = resolveRowCellValue(item, colKey, headers[colIdx] || '')
      setCellTextPreservingStyle(doc, cell, val)
    })
    tbl.appendChild(newRow)
  }
}

function populateMatrixTable(
  doc: XmlDocument,
  tbl: XmlElement,
  payload: CourseFileRenderPayload,
  isLab: boolean
): void {
  const existingRows = getDirectChildren(tbl, 'w:tr')
  if (existingRows.length === 0) return

  const cos = isLab ? payload.labCos || [] : payload.cos || []
  const mappings = isLab ? payload.labMappings || [] : payload.mappings || []
  const poList = payload.poList || []
  const psoList = payload.psoList || []
  const summary = computeCoPoMatrixSummary(
    cos,
    poList,
    psoList,
    mappings,
    payload.averageMode || 'mapped_only'
  )

  if (summary.rows.length === 0) return

  const headerRow = existingRows[0]
  const headerCells = getDirectChildren(headerRow, 'w:tc')
  const headerTexts = headerCells.map((tc) =>
    getDirectChildren(tc, 'w:p').map(extractParagraphText).join(' ').trim().toUpperCase()
  )

  // If template matrix header has enough columns beyond col 0, ensure PO/PSO headers match supplied codes
  if (headerTexts.every((h, idx) => idx === 0 || !h)) {
    summary.poCodes.forEach((code, idx) => {
      if (headerCells[idx + 1]) {
        setCellTextPreservingStyle(doc, headerCells[idx + 1], code)
        headerTexts[idx + 1] = code.toUpperCase()
      }
    })
  }

  let prototypeRow: XmlElement
  if (existingRows.length > 1) {
    prototypeRow = existingRows[1].cloneNode(true) as XmlElement
  } else {
    prototypeRow = headerRow.cloneNode(true) as XmlElement
    stripHeaderFormattingFromClonedRow(prototypeRow)
  }

  for (let i = 1; i < existingRows.length; i++) {
    tbl.removeChild(existingRows[i])
  }

  const fillMatrixRow = (rowLabel: string, valuesMap: Record<string, string>) => {
    const newRow = prototypeRow.cloneNode(true) as XmlElement
    const cells = getDirectChildren(newRow, 'w:tc')
    cells.forEach((cell, colIdx) => {
      if (colIdx === 0) {
        setCellTextPreservingStyle(doc, cell, rowLabel)
        return
      }
      const headerLabel = (headerTexts[colIdx] || '').replace(/\s+/g, '')
      if (headerLabel === 'AVG' || headerLabel === 'AVERAGE') {
        const nums = Object.values(valuesMap)
          .map((v) => Number(v))
          .filter((n) => !Number.isNaN(n) && n > 0)
        const rowAvg =
          nums.length > 0 ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2) : '-'
        setCellTextPreservingStyle(doc, cell, rowAvg)
        return
      }
      const code = headerLabel || summary.poCodes[colIdx - 1] || ''
      setCellTextPreservingStyle(doc, cell, valuesMap[code] ?? '-')
    })
    tbl.appendChild(newRow)
  }

  for (const row of summary.rows) {
    fillMatrixRow(row.co_code, row.values)
  }
  fillMatrixRow('Average', summary.averages)
}

function populateSectionParagraphs(
  doc: XmlDocument,
  body: XmlElement,
  headingParagraphIndex: number,
  lines: string[]
): void {
  if (lines.length === 0) return

  const topChildren = getDirectChildren(body)
  let currentParaIdx = 0
  let headingNodeIndex = -1

  for (let i = 0; i < topChildren.length; i++) {
    if (topChildren[i].tagName === 'w:p') {
      if (currentParaIdx === headingParagraphIndex) {
        headingNodeIndex = i
        break
      }
      currentParaIdx++
    }
  }

  if (headingNodeIndex === -1) return

  const headingEl = topChildren[headingNodeIndex]
  let insertBeforeEl: XmlElement | null = null
  let styleSamplePPr: XmlElement | null = null
  let styleSampleRPr: XmlElement | null = null
  const nodesToRemove: XmlElement[] = []

  for (let i = headingNodeIndex + 1; i < topChildren.length; i++) {
    const el = topChildren[i]
    if (el.tagName === 'w:tbl' || el.tagName === 'w:sectPr') {
      insertBeforeEl = el
      break
    }
    if (el.tagName === 'w:p') {
      const pPr = getDirectChildren(el, 'w:pPr')[0]
      const pStyle = pPr ? getDirectChildren(pPr, 'w:pStyle')[0]?.getAttribute('w:val') || '' : ''
      if (/heading|title/i.test(pStyle)) {
        insertBeforeEl = el
        break
      }
      if (!styleSamplePPr && pPr) styleSamplePPr = pPr.cloneNode(true) as XmlElement
      const run = getDirectChildren(el, 'w:r')[0]
      const rPr = run ? getDirectChildren(run, 'w:rPr')[0] : null
      if (!styleSampleRPr && rPr) styleSampleRPr = rPr.cloneNode(true) as XmlElement
      nodesToRemove.push(el)
    }
  }

  for (const oldEl of nodesToRemove) {
    body.removeChild(oldEl)
  }

  for (const line of lines) {
    const p = doc.createElementNS(W_NS, 'w:p')
    if (styleSamplePPr) p.appendChild(styleSamplePPr.cloneNode(true))
    const r = doc.createElementNS(W_NS, 'w:r')
    if (styleSampleRPr) r.appendChild(styleSampleRPr.cloneNode(true))
    const t = doc.createElementNS(W_NS, 'w:t')
    t.setAttribute('xml:space', 'preserve')
    t.appendChild(doc.createTextNode(line))
    r.appendChild(t)
    p.appendChild(r)

    if (insertBeforeEl) {
      body.insertBefore(p, insertBeforeEl)
    } else if (headingEl.nextSibling) {
      body.insertBefore(p, headingEl.nextSibling)
    } else {
      body.appendChild(p)
    }
  }
}

export function fillPlainTemplate(
  templateBuffer: ArrayBuffer,
  mapping: TemplateConfirmedMapping,
  payload: CourseFileRenderPayload,
  documentType: 'course_plan' | 'lecture_plan' | 'practical_plan'
): Uint8Array {
  const zip = new PizZip(templateBuffer)
  const docFile = zip.file('word/document.xml')
  if (!docFile) {
    throw new Error('Invalid .docx template: missing word/document.xml')
  }

  const doc = new DOMParser().parseFromString(docFile.asText(), 'text/xml')
  const body = getElementsByTag(doc, 'w:body')[0]
  if (!body) {
    throw new Error('Invalid .docx template: missing w:body')
  }

  const normalizedPayload = normalizeRenderPayloadCoCodes(payload)
  const tables = getDirectChildren(body, 'w:tbl')
  const ctx = buildDocxTemplateContext(normalizedPayload)

  for (const target of mapping.targets) {
    if (target.targetType === 'skip') continue

    if (target.targetType === 'table_key_value') {
      const tbl = tables[target.targetIndex]
      if (tbl) populateKeyValueTable(doc, tbl, ctx)
      continue
    }

    if (target.targetType === 'table_matrix') {
      const tbl = tables[target.targetIndex]
      if (tbl) {
        populateMatrixTable(doc, tbl, normalizedPayload, documentType === 'practical_plan')
      }
      continue
    }

    if (target.targetType === 'table_rows') {
      const tbl = tables[target.targetIndex]
      if (!tbl) continue
      const key = target.key
      let rows: Array<Record<string, unknown>> = []
      if (key === 'units') rows = (ctx.units as Array<Record<string, unknown>>) || []
      else if (key === 'course_outcomes') rows = (ctx.cos as Array<Record<string, unknown>>) || []
      else if (key === 'lab_cos') rows = (ctx.lab_cos as Array<Record<string, unknown>>) || []
      else if (key === 'co_po_justifications') {
        rows = (ctx.co_po_justifications as Array<Record<string, unknown>>) || []
      } else if (key === 'recommended_reading') {
        rows = (ctx.recommended_reading as Array<Record<string, unknown>>) || []
      } else if (key === 'assessment_tools') {
        rows = (ctx.assessment_tools as Array<Record<string, unknown>>) || []
      } else if (key === 'rubrics') {
        rows = (ctx.rubrics as Array<Record<string, unknown>>) || []
      } else if (key === 'lecture_plan_rows') {
        rows = (ctx.lectures as Array<Record<string, unknown>>) || []
      } else if (key === 'experiments') {
        rows = (ctx.experiments as Array<Record<string, unknown>>) || []
      } else if (key === 'performance_indicators' || key === 'selected_pis') {
        rows =
          (ctx[key === 'selected_pis' ? 'selected_pis' : 'performance_indicators'] as Array<
            Record<string, unknown>
          >) || []
      } else if (key === 'co_pi_mappings') {
        rows = (ctx.co_pi_mappings as Array<Record<string, unknown>>) || []
      }

      populateRepeatingRowsTable(doc, tbl, rows, target.columnOrder)
      continue
    }

    if (target.targetType === 'section_paragraphs') {
      let lines: string[] = []
      if (target.key === 'objectives') {
        lines = (payload.details?.objectives || []).map((o, i) => `${i + 1}. ${o}`)
      } else if (target.key === 'textbooks_references') {
        const tbs = (payload.details?.textbooks || []).map((t, i) => `T${i + 1}. ${t}`)
        const refs = (payload.details?.references || []).map((r, i) => `R${i + 1}. ${r}`)
        lines = [...tbs, ...refs]
      } else if (target.key === 'units') {
        lines = (payload.details?.units || []).map(
          (u) => `${u.unit_number}: ${u.title} (${u.hours} Hrs) - ${u.topics.join('; ')}`
        )
      }
      populateSectionParagraphs(doc, body, target.targetIndex, lines)
    }
  }

  const serialized = new XMLSerializer().serializeToString(doc)
  zip.file('word/document.xml', serialized)
  mergeJustificationCoColumnCells(zip)

  return zip.generate({
    type: 'uint8array',
    compression: 'DEFLATE'
  })
}
