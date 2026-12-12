import PizZip from 'pizzip'
import { DOMParser } from '@xmldom/xmldom'
import { describe, expect, it } from 'vitest'
import type { QuestionPaperState } from '@/components/phase2/QuestionPaperGenerator'
import {
  buildQpFileNames,
  formatConsistentCo,
  formatTwoDigitMarks,
  generateQuestionPaperDocx,
  generateValidationDocx,
  splitQuestionLines
} from './qp-docx-generator'

// 1x1 transparent PNG data URL
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

const SAMPLE_STATE: QuestionPaperState = {
  coursePlanSource: 'phase1_db',
  paperDetails: {
    isaNumber: '2',
    date: '2026-09-08',
    time: '9:30 AM - 10:30 AM',
    subjectName: 'Artificial Intelligence',
    subjectCode: 'CMP-304',
    totalMarks: 20,
    numberOfQuestions: 4,
    collegeName: 'DON BOSCO COLLEGE OF ENGINEERING – FATORDA',
    department: 'Department of Computer Engineering',
    programSemester: 'Bachelor of Engineering [TE Comp / Sem V]'
  },
  questions: [
    {
      qNo: 1,
      text: 'Discuss how to decide whether a machine is intelligent.',
      marks: 5,
      bloomLevel: 'L2',
      coCodes: ['CO1'],
      piCodes: ['2.1.3']
    },
    {
      qNo: 2,
      text: 'Compare search algorithms: i) Breadth First Search ii) Depth First Search',
      marks: 5,
      bloomLevel: 'L4',
      coCodes: ['CMP304.1'],
      piCodes: ['5.1.2', '2.3.2']
    },
    {
      qNo: 3,
      text: 'Apply Depth-Bounded DFS on the given state space.',
      imageDataUrl: TINY_PNG_DATA_URL,
      imageName: 'graph.png',
      marks: 5,
      bloomLevel: 'L3',
      coCodes: ['CMP304.2'],
      piCodes: ['1.1.1', '1.3.2']
    },
    {
      qNo: 4,
      text: 'Design a heuristic function for 8-puzzle.',
      marks: 5,
      bloomLevel: 'L6',
      coCodes: ['CMP304.2'],
      piCodes: ['3.1.1']
    }
  ]
}

describe('qp-docx-generator helpers', () => {
  it('formats two-digit marks and consistent CO codes', () => {
    expect(formatTwoDigitMarks(5)).toBe('05')
    expect(formatTwoDigitMarks(10)).toBe('10')
    expect(formatConsistentCo(['CO1'], 'CMP-304')).toBe('CMP304.1')
    expect(formatConsistentCo(['CMP304.-1'], 'CMP-304')).toBe('CMP304.1')
  })

  it('splits sub-parts onto separate lines', () => {
    expect(splitQuestionLines('Compare: i) BFS ii) DFS')).toEqual([
      'Compare:',
      'i) BFS',
      'ii) DFS'
    ])
  })

  it('builds expected file names', () => {
    expect(buildQpFileNames(SAMPLE_STATE)).toEqual({
      questionPaperFileName: 'CMP-304_ISA2_Question_Paper.docx',
      validationFileName: 'CMP-304_ISA2_Validation.docx'
    })
  })
})

describe('generateQuestionPaperDocx and generateValidationDocx', () => {
  it('generates both .docx files preserving templates, swapped-fix header, cantSplit, and dynamic question count', () => {
    const qpBytes = generateQuestionPaperDocx(SAMPLE_STATE, {
      docCode: 'DBCE\\2026-2027\\Ver2.0'
    })
    const valBytes = generateValidationDocx(SAMPLE_STATE)

    const qpZip = new PizZip(qpBytes)
    const valZip = new PizZip(valBytes)

    const qpDoc = new DOMParser().parseFromString(qpZip.file('word/document.xml')!.asText(), 'text/xml')
    const valDoc = new DOMParser().parseFromString(valZip.file('word/document.xml')!.asText(), 'text/xml')

    const qpText = qpDoc.documentElement?.textContent || ''
    const valText = valDoc.documentElement?.textContent || ''

    expect(qpText).toContain('ISA-II')
    expect(qpText).toContain('Time: 9:30 AM - 10:30 AM')
    expect(qpText).toContain('Date: 8/09/2026')
    expect(qpText).toContain('DBCE\\2026-2027\\Ver2.0')
    expect(qpText).toContain('CMP304.1')
    expect(qpText).toContain('05')
    expect(qpText).toContain('Design a heuristic function for 8-puzzle.')

    // Question Paper should have 5 rows in question table (header + 4 questions) with cantSplit
    const qpTables = qpDoc.getElementsByTagName('w:tbl')
    const qpQRows = qpTables[1].getElementsByTagName('w:tr')
    expect(qpQRows.length).toBe(5)
    expect(qpQRows[1].getElementsByTagName('w:cantSplit').length).toBeGreaterThan(0)
    // Q3 has embedded image added to word/media
    expect(qpZip.file('word/media/qp_q3.png')).toBeTruthy()

    // Validation should have 5 rows in question table, 5 rows in comments table, and department in signatures
    const valTables = valDoc.getElementsByTagName('w:tbl')
    expect(valTables[1].getElementsByTagName('w:tr').length).toBe(5)
    expect(valTables[3].getElementsByTagName('w:tr').length).toBe(5)
    expect(valText).toContain('5.1.2  2.3.2')
    expect(valText).toContain('L6')
    expect(valText).toContain('Department of Computer Engineering')

    // Verify embedded pie charts in Validation .docx (chart1 = Bloom's vs marks, chart2 = CO vs marks)
    const chart1Xml = valZip.file('word/charts/chart1.xml')!.asText()
    const chart2Xml = valZip.file('word/charts/chart2.xml')!.asText()
    const chart1Doc = new DOMParser().parseFromString(chart1Xml, 'text/xml')
    const chart2Doc = new DOMParser().parseFromString(chart2Xml, 'text/xml')

    const c1Cats = Array.from(chart1Doc.getElementsByTagName('c:strCache')[0].getElementsByTagName('c:v')).map(
      (n) => n.textContent
    )
    const c1Vals = Array.from(chart1Doc.getElementsByTagName('c:numCache')[0].getElementsByTagName('c:v')).map(
      (n) => n.textContent
    )
    expect(c1Cats).toEqual(['L2', 'L3', 'L4', 'L6'])
    expect(c1Vals).toEqual(['5', '5', '5', '5'])

    const c2Cats = Array.from(chart2Doc.getElementsByTagName('c:strCache')[0].getElementsByTagName('c:v')).map(
      (n) => n.textContent
    )
    const c2Vals = Array.from(chart2Doc.getElementsByTagName('c:numCache')[0].getElementsByTagName('c:v')).map(
      (n) => n.textContent
    )
    expect(c2Cats).toEqual(['CMP304.1', 'CMP304.2'])
    expect(c2Vals).toEqual(['10', '10'])
  })
})
