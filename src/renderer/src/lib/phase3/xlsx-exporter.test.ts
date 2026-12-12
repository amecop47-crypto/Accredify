import PizZip from 'pizzip'
import { DOMParser } from '@xmldom/xmldom'
import { describe, expect, it } from 'vitest'
import type { Phase3CoursePlanContext, Phase3PersistedState } from './attainment-storage'
import { computeFullAttainmentReport } from './attainment-calc'
import { exportAttainmentWorkbookXlsx } from './xlsx-exporter'

describe('exportAttainmentWorkbookXlsx', () => {
  const ctx: Phase3CoursePlanContext = {
    hasCoursePlan: true,
    courseId: 'c1',
    courseName: 'Artificial Intelligence',
    courseCode: 'CMP-304',
    program: 'B.E. Computer Engineering',
    instructor: 'Prof. Amey Kerkar',
    semester: 'V',
    department: 'Department of Computer Engineering',
    cos: [
      { co_code: 'CMP304.1', description: 'Apply search strategies.' },
      { co_code: 'CMP304.2', description: 'Apply CSP and planning.' }
    ],
    poCodes: ['PO1', 'PO2'],
    matrix: {
      'CMP304.1': { PO1: 3, PO2: 2 },
      'CMP304.2': { PO1: 2, PO2: 3 }
    }
  }

  const state: Phase3PersistedState = {
    activeStep: 6,
    weightsByCo: {
      'CMP304.1': { isa: 0.4, assignment: 0.2, endSem: 0.4 },
      'CMP304.2': { isa: 0.4, assignment: 0.2, endSem: 0.4 }
    },
    directWeight: 0.8,
    indirectWeight: 0.2,
    targetCoAttainment: null,
    gapActionPlans: {},
    thresholdMode: 'change',
    isaThreshold: 60,
    assignmentThreshold: 70,
    thresholdsConfirmed: true,
    students: [
      { rollNo: '101', name: 'Alice' },
      { rollNo: '102', name: 'Bob' }
    ],
    isaTests: [
      {
        id: 'it1',
        name: 'IT1',
        questions: [
          { id: 'q1', label: 'Q1', maxMarks: 10, coCode: 'CMP304.1' },
          { id: 'q2', label: 'Q2', maxMarks: 10, coCode: 'CMP304.2' }
        ],
        marks: {
          '101': { q1: '8', q2: '9' },
          '102': { q1: 'AB', q2: 'AB' }
        }
      }
    ],
    assignmentTests: [
      {
        id: 'a1',
        name: 'Assignment 1',
        questions: [
          { id: 'aq1', label: 'Q1', maxMarks: 10, coCode: 'CMP304.1' },
          { id: 'aq2', label: 'Q2', maxMarks: 10, coCode: 'CMP304.2' }
        ],
        marks: {
          '101': { aq1: '9', aq2: '8' },
          '102': { aq1: '7', aq2: '4' }
        }
      }
    ],
    survey: {
      fileName: 'survey.csv',
      headers: ['Q1', 'Q2'],
      rows: [
        ['Strongly Agree', 'Agree'],
        ['Agree', 'Disagree']
      ]
    },
    surveyColumnToCoMap: { 0: 'CMP304.1', 1: 'CMP304.2' },
    endSemLevels: {
      'CMP304.1': 3,
      'CMP304.2': 2
    }
  }

  it('exports all 6 sheets in exact SPEC.md order with live non-volatile formulas matching Results', () => {
    const bytes = exportAttainmentWorkbookXlsx(ctx, state)
    const zip = new PizZip(bytes)
    const wbDoc = new DOMParser().parseFromString(zip.file('xl/workbook.xml')!.asText(), 'text/xml')
    const sheetNames = Array.from(wbDoc.getElementsByTagName('sheet')).map((el) =>
      el.getAttribute('name')
    )
    expect(sheetNames).toEqual([
      'Attainment levels',
      'Internal test',
      'Assignment',
      'Course Exit Survey',
      'CO attainment',
      'PO Attainment',
      'Gap analysis'
    ])

    const allSheetXml = [1, 2, 3, 4, 5, 6]
      .map((i) => zip.file(`xl/worksheets/sheet${i}.xml`)!.asText())
      .join('\n')
      .replace(/&apos;/g, "'")
      .replace(/&gt;/g, '>')
      .replace(/&lt;/g, '<')

    const formulaText = Array.from(allSheetXml.matchAll(/<f>(.*?)<\/f>/g))
      .map((m) => m[1])
      .join('\n')
    expect(formulaText).toContain('COUNTIF(')
    expect(formulaText).toContain("'Attainment levels'!$D$19")
    expect(formulaText).toContain("'CO attainment'!C")
    expect(formulaText).not.toMatch(/\b(RANDBETWEEN|RAND|INDIRECT|OFFSET|NOW|TODAY)\s*\(/i)

    // Verify CO attainment and PO Ratio cached values in the exported XML match computeFullAttainmentReport
    const report = computeFullAttainmentReport(ctx, state)
    const coSheetXml = zip.file('xl/worksheets/sheet5.xml')!.asText()
    const poSheetXml = zip.file('xl/worksheets/sheet6.xml')!.asText()
    expect(coSheetXml).toContain(`<v>${report.coRows[0].overallAttainment}</v>`)
    expect(poSheetXml).toContain(`<v>${report.poTable.ratios['PO1']}</v>`)
  })
})
