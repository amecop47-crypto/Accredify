import { describe, expect, it } from 'vitest'
import type { AssessmentTest, StudentRecord } from './attainment-storage'
import {
  computeStudentToolCoMarks,
  computeToolCoTotals,
  findDuplicateRollNumbers,
  parsePastedMarksGrid,
  parseStudentsFromText,
  validateStudentTestRow
} from './marks-calc'

describe('marks-calc', () => {
  const students: StudentRecord[] = [
    { rollNo: '101', name: 'Alice' },
    { rollNo: '102', name: 'Bob' }
  ]

  const tests: AssessmentTest[] = [
    {
      id: 'it1',
      name: 'IT1',
      questions: [
        { id: 'q1', label: 'Q1', maxMarks: 5, coCode: 'CO1' },
        { id: 'q2', label: 'Q2', maxMarks: 5, coCode: 'CO2' }
      ],
      marks: {
        '101': { q1: '4', q2: '3' },
        '102': { q1: 'AB', q2: 'AB' }
      }
    },
    {
      id: 'it2',
      name: 'IT2',
      questions: [{ id: 'q3', label: 'Q1', maxMarks: 10, coCode: 'CO1' }],
      marks: {
        '101': { q3: '8' },
        '102': { q3: '7' }
      }
    }
  ]

  it('computes CO total marks across all tests from question tags', () => {
    expect(computeToolCoTotals(tests, ['CO1', 'CO2'])).toEqual({
      CO1: 15,
      CO2: 5
    })
  })

  it('computes running CO marks per student and marks AB for CO if absent in any test with that CO', () => {
    const res = computeStudentToolCoMarks(tests, students, ['CO1', 'CO2'])
    expect(res['101']).toEqual({ CO1: 12, CO2: 3 })
    // Bob was AB in IT1 (which has CO1 & CO2), so both CO1 and CO2 are AB
    expect(res['102']).toEqual({ CO1: 'AB', CO2: 'AB' })
  })

  it('flags mixed AB rows and detects duplicate roll numbers', () => {
    const mixedTest: AssessmentTest = {
      id: 't1',
      name: 'IT1',
      questions: [
        { id: 'q1', label: 'Q1', maxMarks: 5, coCode: 'CO1' },
        { id: 'q2', label: 'Q2', maxMarks: 5, coCode: 'CO1' }
      ],
      marks: {
        '101': { q1: 'AB', q2: '4' }
      }
    }
    expect(validateStudentTestRow(mixedTest, '101').isMixedAb).toBe(true)
    expect(
      findDuplicateRollNumbers([
        { rollNo: '101', name: 'A' },
        { rollNo: '101', name: 'B' }
      ])
    ).toEqual(['101'])
  })

  it('parses students from CSV/TSV and pasted Excel grid marks', () => {
    const parsedStudents = parseStudentsFromText('Roll No\tName\n101\tAlice\n102, Bob')
    expect(parsedStudents).toEqual([
      { rollNo: '101', name: 'Alice' },
      { rollNo: '102', name: 'Bob' }
    ])
    expect(parsePastedMarksGrid('5\tab\n3\t4')).toEqual([
      ['5', 'AB'],
      ['3', '4']
    ])
  })
})
