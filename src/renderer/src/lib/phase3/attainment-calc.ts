import type {
  AssessmentTest,
  CoToolWeights,
  Phase3CoursePlanContext,
  Phase3PersistedState
} from './attainment-storage'
import {
  computeStudentToolCoMarks,
  computeToolCoTotals,
  findDuplicateRollNumbers,
  validateStudentTestRow
} from './marks-calc'
import {
  computeSurveyCoSummaries,
  findInvalidSurveyValues
} from './survey-parser'
import {
  DEFAULT_ASSIGNMENT_BANDS,
  DEFAULT_ASSIGNMENT_THRESHOLD,
  DEFAULT_ISA_BANDS,
  DEFAULT_ISA_THRESHOLD,
  FIXED_SURVEY_BANDS,
  scaleLevelBands,
  type LevelBandCutoffs
} from './thresholds'

export interface ActivityCoResult {
  coCode: string
  totalMarks: number
  thresholdMarks: number
  nAttained: number
  N: number
  attainmentPct: number
  level: 0 | 1 | 2 | 3
}

export interface SurveyCoResult {
  coCode: string
  agreePlusStronglyAgree: number
  respondents: number
  attainmentPct: number
  level: 0 | 1 | 2 | 3
}

export interface CoAttainmentRow {
  coCode: string
  isaLevel: 0 | 1 | 2 | 3
  assignmentLevel: 0 | 1 | 2 | 3
  endSemLevel: 0 | 1 | 2 | 3
  surveyLevel: 0 | 1 | 2 | 3
  weights: CoToolWeights
  directScore: number
  overallAttainment: number
}

export interface PoAttainmentTable {
  poCodes: string[]
  rows: Array<{
    coCode: string
    values: Record<string, number>
  }>
  ratios: Record<string, number>
}

export interface AttainmentReport {
  isaResults: ActivityCoResult[]
  assignmentResults: ActivityCoResult[]
  surveyResults: SurveyCoResult[]
  coRows: CoAttainmentRow[]
  poTable: PoAttainmentTable
  warnings: string[]
  isaBands: LevelBandCutoffs
  assignmentBands: LevelBandCutoffs
}

export function lookupToolLevel(pct: number, bands: LevelBandCutoffs): 0 | 1 | 2 | 3 {
  if (pct >= bands.level3Min) return 3
  if (pct >= bands.level2Min) return 2
  if (pct >= bands.level1Min) return 1
  return 0
}

export function lookupSurveyLevel(pct: number): 0 | 1 | 2 | 3 {
  if (pct >= FIXED_SURVEY_BANDS.level3Min) return 3
  if (pct >= FIXED_SURVEY_BANDS.level2Min) return 2
  if (pct > FIXED_SURVEY_BANDS.level1Min) return 1
  return 0
}

export function calculateToolCoAttainment(params: {
  tests: AssessmentTest[]
  students: Phase3PersistedState['students']
  coCodes: string[]
  thresholdPct: number
  bands: LevelBandCutoffs
}): ActivityCoResult[] {
  const { tests, students, coCodes, thresholdPct, bands } = params
  const coTotals = computeToolCoTotals(tests, coCodes)
  const studentMarks = computeStudentToolCoMarks(tests, students, coCodes)

  return coCodes.map((coCode) => {
    const totalMarks = coTotals[coCode] || 0
    const thresholdMarks = Math.round(((thresholdPct / 100) * totalMarks) * 1000) / 1000
    let N = 0
    let nAttained = 0

    if (totalMarks > 0) {
      for (const s of students) {
        const val = studentMarks[s.rollNo]?.[coCode]
        if (val === 'AB') continue
        N++
        if (typeof val === 'number' && val >= thresholdMarks) {
          nAttained++
        }
      }
    }

    const attainmentPct = N > 0 ? Math.round((nAttained / N) * 1000) / 10 : 0
    const level = totalMarks > 0 && N > 0 ? lookupToolLevel(attainmentPct, bands) : 0

    return {
      coCode,
      totalMarks,
      thresholdMarks,
      nAttained,
      N,
      attainmentPct,
      level
    }
  })
}

export function calculateCoAttainmentValue(params: {
  directWeight: number
  indirectWeight: number
  weights: CoToolWeights
  isaLevel: number
  assignmentLevel: number
  endSemLevel: number
  surveyLevel: number
}): { directScore: number; overallAttainment: number } {
  const {
    directWeight,
    indirectWeight,
    weights,
    isaLevel,
    assignmentLevel,
    endSemLevel,
    surveyLevel
  } = params
  const directScore =
    weights.isa * isaLevel + weights.assignment * assignmentLevel + weights.endSem * endSemLevel
  const overallAttainment = directWeight * directScore + indirectWeight * surveyLevel
  return {
    directScore: Math.round(directScore * 1000) / 1000,
    overallAttainment: Math.round(overallAttainment * 1000) / 1000
  }
}

export function calculatePoCellValue(matrixValue: number, coAttainment: number): number {
  if (!matrixValue || matrixValue <= 0) return 0
  return Math.round(((matrixValue * coAttainment) / 3) * 1000) / 1000
}

/**
 * Isolated PO Ratio formula (SPEC.md):
 *   Ratio = MAX(cells in PO column) * SUM(cells in PO column) / SUM(matrix values in PO column)
 */
export function calculatePoRatio(cellValues: number[], matrixValues: number[]): number {
  const sumMatrix = matrixValues.reduce((acc, v) => acc + (v > 0 ? v : 0), 0)
  if (sumMatrix <= 0 || cellValues.length === 0) return 0
  const maxCell = Math.max(...cellValues, 0)
  const sumCells = cellValues.reduce((acc, v) => acc + v, 0)
  return Math.round(((maxCell * sumCells) / sumMatrix) * 1000) / 1000
}

export function collectAttainmentWarnings(
  ctx: Phase3CoursePlanContext,
  state: Phase3PersistedState,
  isaResults: ActivityCoResult[],
  assignmentResults: ActivityCoResult[],
  surveyResults: SurveyCoResult[]
): string[] {
  const warnings: string[] = []
  const coCodes = ctx.cos.map((c) => c.co_code)

  // 1. Unique roll numbers
  const dupes = findDuplicateRollNumbers(state.students)
  if (dupes.length > 0) {
    warnings.push(`Duplicate roll numbers found: ${dupes.join(', ')}.`)
  }

  // 2. Question CO tags, marks <= max, and mixed AB rows
  for (const [toolLabel, tests] of [
    ['ISA', state.isaTests] as const,
    ['Assignment', state.assignmentTests] as const
  ]) {
    for (const test of tests) {
      for (const q of test.questions) {
        if (!q.coCode) {
          warnings.push(`${toolLabel} "${test.name}" question "${q.label}" is missing a CO tag.`)
        }
        for (const s of state.students) {
          const raw = (test.marks[s.rollNo]?.[q.id] ?? '').trim()
          if (raw && raw.toUpperCase() !== 'AB') {
            const num = Number(raw)
            if (!Number.isFinite(num) || num < 0 || num > q.maxMarks) {
              warnings.push(
                `${toolLabel} "${test.name}" ${q.label} for Roll ${s.rollNo} has invalid mark "${raw}" (max ${q.maxMarks}).`
              )
            }
          }
        }
      }
      for (const s of state.students) {
        if (validateStudentTestRow(test, s.rollNo).isMixedAb) {
          warnings.push(
            `${toolLabel} "${test.name}" Roll ${s.rollNo} has mixed AB and marks; a row must be all AB or all marks.`
          )
        }
      }
    }
  }

  // 3. Weights sum to 1 + warn if tool has questions for CO but weight is 0
  const isaTotals = computeToolCoTotals(state.isaTests, coCodes)
  const assignTotals = computeToolCoTotals(state.assignmentTests, coCodes)

  for (const co of coCodes) {
    const w = state.weightsByCo[co] || { isa: 0, assignment: 0, endSem: 0 }
    const sum = w.isa + w.assignment + w.endSem
    if (Math.abs(sum - 1) > 1e-6) {
      warnings.push(`Weights for ${co} sum to ${Math.round(sum * 1000) / 1000} (must equal 1).`)
    }
    if ((isaTotals[co] || 0) > 0 && w.isa === 0) {
      warnings.push(`${co} has ISA questions tagged, but ISA weight is 0.`)
    }
    if ((assignTotals[co] || 0) > 0 && w.assignment === 0) {
      warnings.push(`${co} has Assignment questions tagged, but Assignment weight is 0.`)
    }
  }

  // 4. Every CO has marks & survey data
  for (const co of coCodes) {
    const isaRes = isaResults.find((r) => r.coCode === co)
    const assignRes = assignmentResults.find((r) => r.coCode === co)
    const survRes = surveyResults.find((r) => r.coCode === co)
    if ((isaRes?.totalMarks || 0) === 0 && (assignRes?.totalMarks || 0) === 0) {
      warnings.push(`${co} has no ISA or Assignment marks entered.`)
    }
    if ((survRes?.respondents || 0) === 0) {
      warnings.push(`${co} has no Course Exit Survey responses mapped.`)
    }
  }

  // 5. Invalid survey responses
  if (state.survey) {
    const invalidSurvey = findInvalidSurveyValues(state.survey, state.surveyColumnToCoMap)
    if (invalidSurvey.length > 0) {
      warnings.push(
        `${invalidSurvey.length} survey response(s) are not Disagree, Agree, or Strongly Agree.`
      )
    }
  }

  return warnings
}

export function computeFullAttainmentReport(
  ctx: Phase3CoursePlanContext,
  state: Phase3PersistedState
): AttainmentReport {
  const coCodes = ctx.cos.map((c) => c.co_code)
  const isaThreshold =
    state.thresholdMode === 'keep_defaults' ? DEFAULT_ISA_THRESHOLD : state.isaThreshold
  const assignThreshold =
    state.thresholdMode === 'keep_defaults'
      ? DEFAULT_ASSIGNMENT_THRESHOLD
      : state.assignmentThreshold

  const isaBands = scaleLevelBands(DEFAULT_ISA_THRESHOLD, isaThreshold, DEFAULT_ISA_BANDS)
  const assignmentBands = scaleLevelBands(
    DEFAULT_ASSIGNMENT_THRESHOLD,
    assignThreshold,
    DEFAULT_ASSIGNMENT_BANDS
  )

  const isaResults = calculateToolCoAttainment({
    tests: state.isaTests,
    students: state.students,
    coCodes,
    thresholdPct: isaThreshold,
    bands: isaBands
  })

  const assignmentResults = calculateToolCoAttainment({
    tests: state.assignmentTests,
    students: state.students,
    coCodes,
    thresholdPct: assignThreshold,
    bands: assignmentBands
  })

  const surveySummaries = state.survey
    ? computeSurveyCoSummaries(state.survey, state.surveyColumnToCoMap, coCodes)
    : null

  const surveyResults: SurveyCoResult[] = coCodes.map((coCode) => {
    const s = surveySummaries?.[coCode]
    const respondents = s?.respondents || 0
    const agreePlusStronglyAgree = (s?.agreeCount || 0) + (s?.stronglyAgreeCount || 0)
    const attainmentPct =
      respondents > 0 ? Math.round((agreePlusStronglyAgree / respondents) * 1000) / 10 : 0
    const level = respondents > 0 ? lookupSurveyLevel(attainmentPct) : 0
    return {
      coCode,
      agreePlusStronglyAgree,
      respondents,
      attainmentPct,
      level
    }
  })

  const coRows: CoAttainmentRow[] = coCodes.map((coCode) => {
    const isaLevel = isaResults.find((r) => r.coCode === coCode)?.level ?? 0
    const assignmentLevel = assignmentResults.find((r) => r.coCode === coCode)?.level ?? 0
    const endSemLevel = state.endSemLevels[coCode] ?? 0
    const surveyLevel = surveyResults.find((r) => r.coCode === coCode)?.level ?? 0
    const weights = state.weightsByCo[coCode] || { isa: 0.4, assignment: 0.2, endSem: 0.4 }

    const { directScore, overallAttainment } = calculateCoAttainmentValue({
      directWeight: state.directWeight,
      indirectWeight: state.indirectWeight,
      weights,
      isaLevel,
      assignmentLevel,
      endSemLevel,
      surveyLevel
    })

    return {
      coCode,
      isaLevel,
      assignmentLevel,
      endSemLevel,
      surveyLevel,
      weights,
      directScore,
      overallAttainment
    }
  })

  const poRows = coRows.map((coRow) => {
    const values: Record<string, number> = {}
    for (const po of ctx.poCodes) {
      const mVal = ctx.matrix[coRow.coCode]?.[po] ?? 0
      values[po] = calculatePoCellValue(mVal, coRow.overallAttainment)
    }
    return { coCode: coRow.coCode, values }
  })

  const ratios: Record<string, number> = {}
  for (const po of ctx.poCodes) {
    const cellValues = poRows.map((r) => r.values[po] ?? 0)
    const matrixValues = coCodes.map((co) => ctx.matrix[co]?.[po] ?? 0)
    ratios[po] = calculatePoRatio(cellValues, matrixValues)
  }

  const warnings = collectAttainmentWarnings(ctx, state, isaResults, assignmentResults, surveyResults)

  return {
    isaResults,
    assignmentResults,
    surveyResults,
    coRows,
    poTable: {
      poCodes: ctx.poCodes,
      rows: poRows,
      ratios
    },
    warnings,
    isaBands,
    assignmentBands
  }
}
