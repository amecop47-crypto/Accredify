import PizZip from 'pizzip'
import { DOMParser } from '@xmldom/xmldom'
import { describe, expect, it } from 'vitest'
import type { Phase3CoursePlanContext, Phase3PersistedState } from './attainment-storage'
import { computeFullAttainmentReport } from './attainment-calc'
import { computeGapAnalysis } from './gap-analysis'
import { exportAttainmentWorkbookXlsx } from './xlsx-exporter'

describe('gap-analysis', () => {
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
      { co_code: 'CMP304.1', description: 'Apply search.' },
      { co_code: 'CMP304.2', description: 'Apply CSP.' }
    ],
    poCodes: ['PO1'],
    matrix: {
      'CMP304.1': { PO1: 3 },
      'CMP304.2': { PO1: 2 }
    }
  }

  const baseState: Phase3PersistedState = {
    activeStep: 6,
    weightsByCo: {
      'CMP304.1': { isa: 0.4, assignment: 0.2, endSem: 0.4 },
      'CMP304.2': { isa: 0.4, assignment: 0.2, endSem: 0.4 }
    },
    directWeight: 0.8,
    indirectWeight: 0.2,
    targetCoAttainment: null,
    gapActionPlans: {},
    thresholdMode: 'keep_defaults',
    isaThreshold: 50,
    assignmentThreshold: 70,
    thresholdsConfirmed: true,
    students: [
      { rollNo: '1', name: 'A' },
      { rollNo: '2', name: 'B' }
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
          '1': { q1: '8', q2: '8' },
          '2': { q1: '8', q2: '2' } // CMP304.1 -> 100% (L3), CMP304.2 -> 50% (L3)
        }
      }
    ],
    assignmentTests: [
      {
        id: 'a1',
        name: 'A1',
        questions: [
          { id: 'aq1', label: 'Q1', maxMarks: 10, coCode: 'CMP304.1' },
          { id: 'aq2', label: 'Q2', maxMarks: 10, coCode: 'CMP304.2' }
        ],
        marks: {
          '1': { aq1: '9', aq2: '4' },
          '2': { aq1: '9', aq2: '4' } // CMP304.1 -> 100% (L3), CMP304.2 -> 0% (L0)
        }
      }
    ],
    survey: {
      fileName: 's.csv',
      headers: ['Q1', 'Q2'],
      rows: [['Agree', 'Agree']]
    },
    surveyColumnToCoMap: { 0: 'CMP304.1', 1: 'CMP304.2' },
    endSemLevels: {
      'CMP304.1': 3,
      'CMP304.2': 3
    }
  }

  it('flags CO below target, identifies weakest contributor, and treats CO equal to target as Attained', () => {
    // CMP304.1: 0.8*(0.4*3 + 0.2*3 + 0.4*3) + 0.2*3 = 3.0
    // CMP304.2: 0.8*(0.4*3 + 0.2*0 + 0.4*3) + 0.2*3 = 0.8*2.4 + 0.6 = 2.52
    const report = computeFullAttainmentReport(ctx, baseState)
    const gap = computeGapAnalysis(report, 3.0, baseState)

    expect(gap.enabled).toBe(true)
    expect(gap.hasAnyGap).toBe(true)
    expect(gap.rows[0].status).toBe('Attained') // 3.0 === target 3.0
    expect(gap.rows[0].difference).toBe(0)

    expect(gap.rows[1].status).toBe('Gap') // 2.52 < 3.0
    expect(gap.rows[1].difference).toBe(-0.48)
    expect(gap.rows[1].weakestContributor?.name).toBe('Assignment')
    expect(gap.rows[1].weakestContributor?.level).toBe(0)
  })

  it('keeps Gap analysis sheet blank-safe when target is not entered', () => {
    const bytes = exportAttainmentWorkbookXlsx(ctx, baseState)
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
    const gapSheetXml = zip.file('xl/worksheets/sheet7.xml')!.asText()
    expect(gapSheetXml).toContain('Target CO Attainment')
    expect(gapSheetXml).toContain('Not set')
  })
})
