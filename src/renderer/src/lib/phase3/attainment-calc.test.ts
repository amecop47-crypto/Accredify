import { describe, expect, it } from 'vitest'
import type { AssessmentTest, StudentRecord } from './attainment-storage'
import {
  calculateCoAttainmentValue,
  calculatePoCellValue,
  calculatePoRatio,
  calculateToolCoAttainment,
  lookupSurveyLevel
} from './attainment-calc'
import {
  DEFAULT_ISA_BANDS,
  DEFAULT_ISA_THRESHOLD,
  scaleLevelBands
} from './thresholds'

describe('attainment-calc', () => {
  it('excludes AB student from N for COs in that ISA, but counts them for COs that ISA does not cover', () => {
    const students: StudentRecord[] = [
      { rollNo: '1', name: 'A' },
      { rollNo: '2', name: 'B' },
      { rollNo: '3', name: 'C' }
    ]
    const tests: AssessmentTest[] = [
      {
        id: 'it1',
        name: 'IT1',
        questions: [{ id: 'q1', label: 'Q1', maxMarks: 10, coCode: 'CO1' }],
        marks: {
          '1': { q1: '8' },
          '2': { q1: 'AB' },
          '3': { q1: '6' }
        }
      },
      {
        id: 'it2',
        name: 'IT2',
        questions: [{ id: 'q2', label: 'Q1', maxMarks: 10, coCode: 'CO2' }],
        marks: {
          '1': { q2: '7' },
          '2': { q2: '9' },
          '3': { q2: '4' }
        }
      }
    ]

    const res = calculateToolCoAttainment({
      tests,
      students,
      coCodes: ['CO1', 'CO2'],
      thresholdPct: 50,
      bands: DEFAULT_ISA_BANDS
    })

    // Roll 2 was AB in IT1 (CO1) -> N=2 for CO1; Roll 2 was present in IT2 (CO2) -> N=3 for CO2
    expect(res[0]).toMatchObject({ coCode: 'CO1', nAttained: 2, N: 2, attainmentPct: 100, level: 3 })
    expect(res[1]).toMatchObject({ coCode: 'CO2', nAttained: 2, N: 3, attainmentPct: 66.7, level: 3 })
  })

  it('computes CO4 attainment = 2.8 for weights 0.3/0.2/0.5, levels 3/3/3 and survey level 2', () => {
    const res = calculateCoAttainmentValue({
      directWeight: 0.8,
      indirectWeight: 0.2,
      weights: { isa: 0.3, assignment: 0.2, endSem: 0.5 },
      isaLevel: 3,
      assignmentLevel: 3,
      endSemLevel: 3,
      surveyLevel: 2
    })
    expect(res.directScore).toBe(3)
    expect(res.overallAttainment).toBe(2.8)
  })

  it('computes survey percentage and fixed level for 53/61 and 47/61', () => {
    const pct1 = Math.round((53 / 61) * 1000) / 10
    expect(pct1).toBe(86.9)
    expect(lookupSurveyLevel(pct1)).toBe(3)

    const pct2 = Math.round((47 / 61) * 1000) / 10
    expect(pct2).toBe(77.0)
    expect(lookupSurveyLevel(pct2)).toBe(2)
  })

  it('changes ISA level when threshold is raised and bands scale accordingly', () => {
    // 11 out of 20 students attained = 55%
    const students: StudentRecord[] = Array.from({ length: 20 }, (_, i) => ({
      rollNo: String(i + 1),
      name: `S${i + 1}`
    }))
    const marks: Record<string, Record<string, string>> = {}
    students.forEach((s, idx) => {
      marks[s.rollNo] = { q1: idx < 11 ? '8' : '2' }
    })
    const tests: AssessmentTest[] = [
      {
        id: 'it1',
        name: 'IT1',
        questions: [{ id: 'q1', label: 'Q1', maxMarks: 10, coCode: 'CO1' }],
        marks
      }
    ]

    const defaultRes = calculateToolCoAttainment({
      tests,
      students,
      coCodes: ['CO1'],
      thresholdPct: 50,
      bands: DEFAULT_ISA_BANDS
    })
    expect(defaultRes[0].level).toBe(3)

    const raisedBands = scaleLevelBands(DEFAULT_ISA_THRESHOLD, 60, DEFAULT_ISA_BANDS)
    const raisedRes = calculateToolCoAttainment({
      tests,
      students,
      coCodes: ['CO1'],
      thresholdPct: 60,
      bands: raisedBands
    })
    expect(raisedRes[0].level).toBe(2)
  })

  it('computes PO cell and isolated Ratio formula correctly', () => {
    const c1 = calculatePoCellValue(3, 2.8)
    const c2 = calculatePoCellValue(2, 2.4)
    expect(c1).toBe(2.8)
    expect(c2).toBe(1.6)
    expect(calculatePoRatio([c1, c2], [3, 2])).toBe(2.464)
  })
})
