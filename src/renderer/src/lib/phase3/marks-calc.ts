import type { AssessmentTest, StudentRecord } from './attainment-storage'

export interface StudentRowValidation {
  isAllAb: boolean
  isMixedAb: boolean
  hasAnyMark: boolean
}

export function normalizeCellInput(raw: string): string {
  const trimmed = raw.trim()
  if (/^ab$/i.test(trimmed)) return 'AB'
  return trimmed
}

export function validateStudentTestRow(
  test: AssessmentTest,
  rollNo: string
): StudentRowValidation {
  if (test.questions.length === 0) {
    return { isAllAb: false, isMixedAb: false, hasAnyMark: false }
  }
  const studentMarks = test.marks[rollNo] || {}
  let abCount = 0
  let markCount = 0
  for (const q of test.questions) {
    const val = (studentMarks[q.id] ?? '').trim()
    if (val.toUpperCase() === 'AB') {
      abCount++
    } else if (val !== '') {
      markCount++
    }
  }
  const isAllAb = abCount === test.questions.length && abCount > 0
  const isMixedAb = abCount > 0 && abCount < test.questions.length
  return {
    isAllAb,
    isMixedAb,
    hasAnyMark: markCount > 0
  }
}

export function computeToolCoTotals(
  tests: AssessmentTest[],
  coCodes: string[]
): Record<string, number> {
  const totals: Record<string, number> = {}
  for (const co of coCodes) totals[co] = 0
  for (const test of tests) {
    for (const q of test.questions) {
      if (q.coCode && q.maxMarks > 0) {
        totals[q.coCode] = (totals[q.coCode] || 0) + q.maxMarks
      }
    }
  }
  return totals
}

/**
 * Computes each student's running CO marks across all tests in a tool (ISA or Assignment).
 * If a student is marked AB in ANY test that has questions tagged to a CO, that CO's
 * value for the student is 'AB' (so they are excluded from N for that CO per SPEC.md).
 */
export function computeStudentToolCoMarks(
  tests: AssessmentTest[],
  students: StudentRecord[],
  coCodes: string[]
): Record<string, Record<string, number | 'AB'>> {
  const result: Record<string, Record<string, number | 'AB'>> = {}

  for (const student of students) {
    const coMap: Record<string, number | 'AB'> = {}
    for (const co of coCodes) {
      let sum = 0
      let isAbForCo = false

      for (const test of tests) {
        const coQuestions = test.questions.filter((q) => q.coCode === co)
        if (coQuestions.length === 0) continue

        const rowStatus = validateStudentTestRow(test, student.rollNo)
        if (rowStatus.isAllAb) {
          isAbForCo = true
          break
        }

        const studentMarks = test.marks[student.rollNo] || {}
        for (const q of coQuestions) {
          const raw = (studentMarks[q.id] ?? '').trim()
          if (raw.toUpperCase() === 'AB') {
            isAbForCo = true
            break
          }
          const num = Number(raw)
          if (raw !== '' && Number.isFinite(num)) {
            sum += num
          }
        }
        if (isAbForCo) break
      }

      coMap[co] = isAbForCo ? 'AB' : Math.round(sum * 100) / 100
    }
    result[student.rollNo] = coMap
  }

  return result
}

export function findDuplicateRollNumbers(students: StudentRecord[]): string[] {
  const seen = new Set<string>()
  const dupes = new Set<string>()
  for (const s of students) {
    const key = s.rollNo.trim().toUpperCase()
    if (!key) continue
    if (seen.has(key)) dupes.add(s.rollNo.trim())
    seen.add(key)
  }
  return Array.from(dupes)
}

export function parseStudentsFromText(rawText: string): StudentRecord[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const parsed: StudentRecord[] = []
  for (const line of lines) {
    const parts = line.includes('\t') ? line.split('\t') : line.split(',')
    if (parts.length < 1) continue
    const rollNo = (parts[0] || '').trim().replace(/^["']|["']$/g, '')
    const name = (parts.slice(1).join(' ') || '').trim().replace(/^["']|["']$/g, '')
    if (!rollNo) continue
    if (/^roll\s*no/i.test(rollNo) && /^name/i.test(name)) continue
    parsed.push({ rollNo, name: name || rollNo })
  }
  return parsed
}

export function parsePastedMarksGrid(rawText: string): string[][] {
  return rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line, idx, arr) => !(idx === arr.length - 1 && line === ''))
    .map((line) => line.split('\t').map((cell) => normalizeCellInput(cell)))
}
