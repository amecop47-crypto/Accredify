import { describe, expect, it } from 'vitest'
import type { QuestionPaperState } from '@/components/phase2/QuestionPaperGenerator'
import { generateQuestionPaperDocx } from '@/lib/phase2/qp-docx-generator'
import {
  matchCourseCoCode,
  parseDocxQuestionPaper,
  parseTextQuestionPaper
} from './qp-import-parser'

describe('qp-import-parser', () => {
  const coCodes = ['CMP304.1', 'CMP304.2', 'CMP304.3']

  it('normalizes CO codes cleanly against course plan COs', () => {
    expect(matchCourseCoCode('CO2', coCodes)).toBe('CMP304.2')
    expect(matchCourseCoCode('CMP304.-1', coCodes)).toBe('CMP304.1')
    expect(matchCourseCoCode('CMP304.3', coCodes)).toBe('CMP304.3')
  })

  it('extracts questions, max marks, and CO tags from a Phase 2 Question Paper .docx', () => {
    const qpState: QuestionPaperState = {
      coursePlanSource: 'phase1_db',
      paperDetails: {
        isaNumber: '1',
        date: '2026-09-08',
        time: '9:30 AM - 10:30 AM',
        subjectName: 'Artificial Intelligence',
        subjectCode: 'CMP-304',
        totalMarks: 20,
        numberOfQuestions: 3,
        collegeName: 'DBCE',
        department: 'Computer Engineering',
        programSemester: 'TE Comp / Sem V'
      },
      questions: [
        { qNo: 1, text: 'Define AI.', marks: 5, bloomLevel: 'L1', coCodes: ['CMP304.1'], piCodes: ['1.2.1'] },
        { qNo: 2, text: 'Apply BFS.', marks: 5, bloomLevel: 'L3', coCodes: ['CMP304.2'], piCodes: ['2.1.1'] },
        { qNo: 3, text: 'Design CSP.', marks: 10, bloomLevel: 'L6', coCodes: ['CMP304.3'], piCodes: ['3.1.1'] }
      ]
    }
    const docxBytes = generateQuestionPaperDocx(qpState)
    const extracted = parseDocxQuestionPaper(docxBytes, coCodes, 'it1')
    expect(extracted).toHaveLength(3)
    expect(extracted.map((q) => ({ label: q.label, maxMarks: q.maxMarks, coCode: q.coCode }))).toEqual([
      { label: 'Q1', maxMarks: 5, coCode: 'CMP304.1' },
      { label: 'Q2', maxMarks: 5, coCode: 'CMP304.2' },
      { label: 'Q3', maxMarks: 10, coCode: 'CMP304.3' }
    ])
  })

  it('extracts questions, marks, and CO tags from plain text/PDF question papers', () => {
    const text = `
      Q1. Explain Turing Test. [05 Marks, CMP304.1]
      Q2. Solve 8-puzzle using A*. (10 Marks) CO2
    `
    const extracted = parseTextQuestionPaper(text, coCodes, 'it2')
    expect(extracted).toHaveLength(2)
    expect(extracted[0]).toMatchObject({ label: 'Q1', maxMarks: 5, coCode: 'CMP304.1' })
    expect(extracted[1]).toMatchObject({ label: 'Q2', maxMarks: 10, coCode: 'CMP304.2' })
  })
})
