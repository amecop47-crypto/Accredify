import PizZip from 'pizzip'
import { DOMParser } from '@xmldom/xmldom'

export type SurveyOptionValue = 'Disagree' | 'Agree' | 'Strongly Agree'

export interface ParsedSurveyData {
  fileName: string
  headers: string[]
  rows: string[][]
}

export interface SurveyInvalidCell {
  rowIndex: number
  colIndex: number
  coCode: string
  header: string
  value: string
}

export interface SurveyCoSummary {
  coCode: string
  respondents: number
  disagreeCount: number
  agreeCount: number
  stronglyAgreeCount: number
  agreePct: number
}

const METADATA_HEADER_RE = /^(timestamp|email|email address|name|student name|roll|roll no|roll number|usn|prn|score)$/i

export function normalizeSurveyValue(raw: string): SurveyOptionValue | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ').toLowerCase()
  if (cleaned === 'disagree') return 'Disagree'
  if (cleaned === 'agree') return 'Agree'
  if (cleaned === 'strongly agree') return 'Strongly Agree'
  return null
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

export function parseCsvSurveyText(csvText: string, fileName: string): ParsedSurveyData {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0)

  if (lines.length === 0) {
    return { fileName, headers: [], rows: [] }
  }
  const headers = parseCsvLine(lines[0])
  const rows = lines.slice(1).map((l) => {
    const row = parseCsvLine(l)
    while (row.length < headers.length) row.push('')
    return row.slice(0, headers.length)
  })
  return { fileName, headers, rows }
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase()
  let idx = 0
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64)
  }
  return Math.max(0, idx - 1)
}

export function parseXlsxSurveyBuffer(buffer: ArrayBuffer | Uint8Array, fileName: string): ParsedSurveyData {
  const zip = new PizZip(buffer)
  const sharedStrings: string[] = []
  const ssFile = zip.file('xl/sharedStrings.xml')
  if (ssFile) {
    const ssDoc = new DOMParser().parseFromString(ssFile.asText(), 'text/xml')
    const sis = ssDoc.getElementsByTagName('si')
    for (let i = 0; i < sis.length; i++) {
      const ts = sis[i].getElementsByTagName('t')
      let text = ''
      for (let j = 0; j < ts.length; j++) {
        text += ts[j].textContent || ''
      }
      sharedStrings.push(text)
    }
  }

  const sheetFile = zip.file('xl/worksheets/sheet1.xml')
  if (!sheetFile) {
    throw new Error('Could not find sheet1.xml in the uploaded .xlsx file.')
  }
  const sheetDoc = new DOMParser().parseFromString(sheetFile.asText(), 'text/xml')
  const rowEls = sheetDoc.getElementsByTagName('row')
  const rawRows: string[][] = []
  let maxCols = 0

  for (let r = 0; r < rowEls.length; r++) {
    const cells = rowEls[r].getElementsByTagName('c')
    const rowArr: string[] = []
    for (let c = 0; c < cells.length; c++) {
      const cell = cells[c]
      const ref = cell.getAttribute('r') || ''
      const colIdx = ref ? colRefToIndex(ref) : c
      const type = cell.getAttribute('t') || ''
      let val = ''
      if (type === 's') {
        const v = cell.getElementsByTagName('v')[0]?.textContent
        const idx = v ? Number(v) : -1
        val = idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : ''
      } else if (type === 'inlineStr') {
        val = cell.getElementsByTagName('t')[0]?.textContent || ''
      } else {
        val = cell.getElementsByTagName('v')[0]?.textContent || ''
      }
      rowArr[colIdx] = val.trim()
      maxCols = Math.max(maxCols, colIdx + 1)
    }
    if (rowArr.some((v) => v && v.length > 0)) {
      rawRows.push(rowArr)
    }
  }

  if (rawRows.length === 0) {
    return { fileName, headers: [], rows: [] }
  }
  const headers = Array.from({ length: maxCols }, (_, i) => rawRows[0][i] || `Column ${i + 1}`)
  const rows = rawRows.slice(1).map((r) => Array.from({ length: maxCols }, (_, i) => r[i] || ''))
  return { fileName, headers, rows }
}

/**
 * Detects likely CO survey columns (ignoring Timestamp / Roll / Name metadata)
 * and suggests CO mappings when headers mention CO codes or appear in order.
 */
export function detectSurveyCoColumnMap(
  headers: string[],
  rows: string[][],
  coCodes: string[]
): Record<number, string> {
  const map: Record<number, string> = {}
  const candidateCols: number[] = []

  for (let colIdx = 0; colIdx < headers.length; colIdx++) {
    const header = headers[colIdx].trim()
    if (!header || METADATA_HEADER_RE.test(header)) continue

    // Check if column has at least one survey response value
    const hasSurveyText = rows.some((r) => normalizeSurveyValue(r[colIdx] || '') !== null)
    const looksLikeQuestion = header.length > 15 || /\bCO\s*\d+\b/i.test(header)
    if (hasSurveyText || looksLikeQuestion) {
      candidateCols.push(colIdx)
    }
  }

  const usedCos = new Set<string>()
  for (const colIdx of candidateCols) {
    const hUpper = headers[colIdx].toUpperCase()
    const matchedCo = coCodes.find((co) => {
      const coUpper = co.toUpperCase()
      const suffixMatch = /\.(\d+)$/.exec(coUpper)
      return (
        hUpper.includes(coUpper) ||
        (suffixMatch ? new RegExp(`\\bCO\\s*${suffixMatch[1]}\\b`, 'i').test(hUpper) : false)
      )
    })
    if (matchedCo && !usedCos.has(matchedCo)) {
      map[colIdx] = matchedCo
      usedCos.add(matchedCo)
    }
  }

  // Fill remaining candidate columns sequentially with unmapped COs
  let nextCoIdx = 0
  for (const colIdx of candidateCols) {
    if (map[colIdx]) continue
    while (nextCoIdx < coCodes.length && usedCos.has(coCodes[nextCoIdx])) {
      nextCoIdx++
    }
    if (nextCoIdx < coCodes.length) {
      map[colIdx] = coCodes[nextCoIdx]
      usedCos.add(coCodes[nextCoIdx])
      nextCoIdx++
    }
  }

  return map
}

export function findInvalidSurveyValues(
  data: ParsedSurveyData,
  columnToCoMap: Record<number, string>
): SurveyInvalidCell[] {
  const invalid: SurveyInvalidCell[] = []
  for (let r = 0; r < data.rows.length; r++) {
    for (const [colStr, coCode] of Object.entries(columnToCoMap)) {
      if (!coCode) continue
      const colIndex = Number(colStr)
      const val = (data.rows[r][colIndex] ?? '').trim()
      if (normalizeSurveyValue(val) === null) {
        invalid.push({
          rowIndex: r,
          colIndex,
          coCode,
          header: data.headers[colIndex] || `Col ${colIndex + 1}`,
          value: val || '(blank)'
        })
      }
    }
  }
  return invalid
}

export function computeSurveyCoSummaries(
  data: ParsedSurveyData,
  columnToCoMap: Record<number, string>,
  coCodes: string[]
): Record<string, SurveyCoSummary> {
  const summaries: Record<string, SurveyCoSummary> = {}
  for (const co of coCodes) {
    summaries[co] = {
      coCode: co,
      respondents: 0,
      disagreeCount: 0,
      agreeCount: 0,
      stronglyAgreeCount: 0,
      agreePct: 0
    }
  }

  for (const [colStr, coCode] of Object.entries(columnToCoMap)) {
    if (!coCode || !summaries[coCode]) continue
    const colIdx = Number(colStr)
    const s = summaries[coCode]
    for (const row of data.rows) {
      const norm = normalizeSurveyValue(row[colIdx] || '')
      if (!norm) continue
      s.respondents++
      if (norm === 'Disagree') s.disagreeCount++
      else if (norm === 'Agree') s.agreeCount++
      else if (norm === 'Strongly Agree') s.stronglyAgreeCount++
    }
    s.agreePct =
      s.respondents > 0
        ? Math.round(((s.agreeCount + s.stronglyAgreeCount) / s.respondents) * 1000) / 10
        : 0
  }

  return summaries
}
