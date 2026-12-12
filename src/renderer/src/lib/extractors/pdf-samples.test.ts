import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs'

async function extractPdfTextNode(filePath: string): Promise<string> {
  const data = new Uint8Array(fs.readFileSync(filePath))
  const pdf = await pdfjsLib.getDocument({ data, useWorkerFetch: false, isEvalSupported: false }).promise
  const out: string[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const content = await page.getTextContent()
    out.push(
      content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
    )
  }
  return out.join('\n')
}

describe('Generated sample PDFs', () => {
  it('extracts text from sample syllabus, academic calendar, and timetable PDFs', async () => {
    const root = process.cwd()
    const syllabus = await extractPdfTextNode(path.join(root, 'samples/01_sample_syllabus_DBMS.pdf'))
    expect(syllabus).toContain('CSC501')
    expect(syllabus).toContain('Database Management Systems')

    const calendar = await extractPdfTextNode(path.join(root, 'samples/04_sample_academic_calendar.pdf'))
    expect(calendar).toContain('2026-01-05')
    expect(calendar).toContain('Republic Day')

    const timetable = await extractPdfTextNode(path.join(root, 'samples/05_sample_faculty_timetable.pdf'))
    expect(timetable).toContain('CSC501')
    expect(timetable).toContain('Monday')
  })
})
