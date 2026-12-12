import PizZip from 'pizzip'
import { DOMParser } from '@xmldom/xmldom'
import type { AssessmentQuestion } from './attainment-storage'
import type { SavedQpVersion } from '@/lib/phase2/qp-versions'

/**
 * Normalizes a raw CO string (e.g. "CO1", "CMP304.-1", "CMP 304.2") to match
 * one of the Course Plan's canonical CO codes.
 */
export function matchCourseCoCode(rawCo: string, coCodes: string[]): string {
  const cleaned = rawCo.trim().toUpperCase().replace(/\s+/g, '')
  if (!cleaned || coCodes.length === 0) return coCodes[0] || ''

  const exact = coCodes.find((c) => c.toUpperCase().replace(/\s+/g, '') === cleaned)
  if (exact) return exact

  // Extract trailing CO number (e.g. "CMP304.-1" -> "1", "CO2" -> "2")
  const numMatch = /(\d+)\s*$/.exec(cleaned)
  if (numMatch) {
    const num = numMatch[1]
    const byNum = coCodes.find((c) => new RegExp(`(?:\\.|CO)${num}$`, 'i').test(c.trim()))
    if (byNum) return byNum
  }

  return coCodes[0] || ''
}

/**
 * Parses a Phase 2 Question Paper or Validation .docx buffer directly from its OOXML tables.
 */
export function parseDocxQuestionPaper(
  buffer: ArrayBuffer | Uint8Array,
  coCodes: string[],
  testId: string
): AssessmentQuestion[] {
  const zip = new PizZip(buffer)
  const docFile = zip.file('word/document.xml')
  if (!docFile) return []

  const doc = new DOMParser().parseFromString(docFile.asText(), 'text/xml')
  const tables = doc.getElementsByTagName('w:tbl')

  for (let t = 0; t < tables.length; t++) {
    const rows = tables[t].getElementsByTagName('w:tr')
    if (rows.length < 2) continue

    const headerCells = Array.from(rows[0].getElementsByTagName('w:tc')).map((tc) =>
      (tc.textContent || '').trim().toLowerCase()
    )
    const qNoCol = headerCells.findIndex((h) => /q\.?\s*no/.test(h))
    const marksCol = headerCells.findIndex((h) => /mark/.test(h))
    const coCol = headerCells.findIndex((h) => /\bco\b/.test(h))

    if (qNoCol === -1 || marksCol === -1) continue

    const extracted: AssessmentQuestion[] = []
    for (let r = 1; r < rows.length; r++) {
      const cells = Array.from(rows[r].getElementsByTagName('w:tc')).map((tc) =>
        (tc.textContent || '').trim()
      )
      const rawQNo = cells[qNoCol] || ''
      const rawMarks = cells[marksCol] || ''
      const rawCo = coCol >= 0 ? cells[coCol] || '' : ''

      const marksNum = Number(rawMarks.replace(/[^\d.]/g, ''))
      if (!Number.isFinite(marksNum) || marksNum <= 0) continue

      const qNumMatch = /\d+/.exec(rawQNo)
      const label = qNumMatch ? `Q${qNumMatch[0]}` : `Q${extracted.length + 1}`

      extracted.push({
        id: `${testId}_q${extracted.length + 1}_${Date.now()}`,
        label,
        maxMarks: marksNum,
        coCode: matchCourseCoCode(rawCo, coCodes)
      })
    }

    if (extracted.length > 0) return extracted
  }

  return []
}

/**
 * Fallback parser for PDF/text Question Papers (e.g. "1. ... [05, CMP304.1]" or "Q1 ... (10 Marks) CO2").
 */
export function parseTextQuestionPaper(
  rawText: string,
  coCodes: string[],
  testId: string
): AssessmentQuestion[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const extracted: AssessmentQuestion[] = []
  const coPattern = /\b([A-Z]{2,6}[-\s]?\d{2,4}\.\s*-?\d+|CO\s*\d+)\b/i
  const qStartPattern = /^(?:Q\.?\s*(\d+)\s*[.):]?|(\d+)\s*[.)])\s+/i

  for (const line of lines) {
    const qMatch = qStartPattern.exec(line)
    if (!qMatch) continue

    const qNum = qMatch[1] || qMatch[2]
    const coMatch = coPattern.exec(line)
    const bracketMarks = /\[(\d+(?:\.\d+)?)\s*(?:marks?|m)?/i.exec(line)
    const parenMarks = /\((\d+(?:\.\d+)?)\s*(?:marks?|m)?\)/i.exec(line)
    const trailMarks = /\b(\d+(?:\.\d+)?)\s*(?:marks?)\b/i.exec(line)

    const rawMarks = bracketMarks?.[1] || parenMarks?.[1] || trailMarks?.[1]
    const marksNum = rawMarks ? Number(rawMarks) : 5
    if (!Number.isFinite(marksNum) || marksNum <= 0) continue

    extracted.push({
      id: `${testId}_q${extracted.length + 1}_${Date.now()}`,
      label: `Q${qNum}`,
      maxMarks: marksNum,
      coCode: coMatch ? matchCourseCoCode(coMatch[1], coCodes) : coCodes[0] || ''
    })
  }

  return extracted
}

export function convertPhase2VersionToIsaQuestions(
  savedVersion: SavedQpVersion,
  coCodes: string[],
  testId: string
): AssessmentQuestion[] {
  return savedVersion.state.questions.map((q, idx) => ({
    id: `${testId}_q${idx + 1}_${Date.now()}`,
    label: `Q${q.qNo}`,
    maxMarks: q.marks,
    coCode: matchCourseCoCode(q.coCodes[0] || '', coCodes)
  }))
}
