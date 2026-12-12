import type { AttainmentReport } from './attainment-calc'
import type { Phase3PersistedState } from './attainment-storage'
import type { LevelBandCutoffs } from './thresholds'

export interface ActivityGapMetric {
  level: 0 | 1 | 2 | 3
  weight: number
  n: number
  N: number
  attainmentPct: number
  distanceToNextLevel: number | null
}

export interface GapAnalysisRow {
  coCode: string
  coAttainment: number
  target: number
  status: 'Attained' | 'Gap'
  difference: number
  isa: ActivityGapMetric
  assignment: ActivityGapMetric
  endSem: { level: 0 | 1 | 2 | 3; weight: number }
  survey: { level: 0 | 1 | 2 | 3; weight: number }
  weakestContributor: {
    name: 'ISA' | 'Assignment' | 'End-sem' | 'Survey'
    level: number
    weight: number
  } | null
  defaultReason: string
}

export interface GapAnalysisSummary {
  enabled: boolean
  target: number | null
  rows: GapAnalysisRow[]
  hasAnyGap: boolean
}

function computeDistanceToNextLevel(
  level: 0 | 1 | 2 | 3,
  pct: number,
  bands: LevelBandCutoffs
): number | null {
  if (level >= 3) return null
  const nextCutoff =
    level === 2 ? bands.level3Min : level === 1 ? bands.level2Min : bands.level1Min
  const diff = Math.max(0, nextCutoff - pct)
  return Math.round(diff * 10) / 10
}

export function computeGapAnalysis(
  report: AttainmentReport,
  target: number | null,
  state: Phase3PersistedState
): GapAnalysisSummary {
  if (target === null || !Number.isFinite(target) || target < 0 || target > 3) {
    return {
      enabled: false,
      target: null,
      rows: [],
      hasAnyGap: false
    }
  }

  const rows: GapAnalysisRow[] = report.coRows.map((coRow) => {
    const isaRes = report.isaResults.find((r) => r.coCode === coRow.coCode)
    const assignRes = report.assignmentResults.find((r) => r.coCode === coRow.coCode)

    const status: 'Attained' | 'Gap' = coRow.overallAttainment >= target ? 'Attained' : 'Gap'
    const difference = Math.round((coRow.overallAttainment - target) * 1000) / 1000

    const isaLevel = coRow.isaLevel
    const assignLevel = coRow.assignmentLevel
    const isaPct = isaRes?.attainmentPct ?? 0
    const assignPct = assignRes?.attainmentPct ?? 0

    const allContributors: Array<{
      name: 'ISA' | 'Assignment' | 'End-sem' | 'Survey'
      level: number
      weight: number
    }> = [
      { name: 'ISA', level: isaLevel, weight: coRow.weights.isa },
      { name: 'Assignment', level: assignLevel, weight: coRow.weights.assignment },
      { name: 'End-sem', level: coRow.endSemLevel, weight: coRow.weights.endSem },
      { name: 'Survey', level: coRow.surveyLevel, weight: state.indirectWeight }
    ]
    const contributors = allContributors.filter((c) => c.weight > 0)

    // Weakest contributor: lowest level; tie-break by highest weight (pulls overall CO down the most)
    contributors.sort((a, b) => a.level - b.level || b.weight - a.weight)
    const weakestContributor = contributors[0] || null

    const defaultReason = weakestContributor
      ? `Weakest contributor: ${weakestContributor.name} (Level ${weakestContributor.level}, weight ${weakestContributor.weight})`
      : ''

    return {
      coCode: coRow.coCode,
      coAttainment: coRow.overallAttainment,
      target,
      status,
      difference,
      isa: {
        level: isaLevel,
        weight: coRow.weights.isa,
        n: isaRes?.nAttained ?? 0,
        N: isaRes?.N ?? 0,
        attainmentPct: isaPct,
        distanceToNextLevel: computeDistanceToNextLevel(isaLevel, isaPct, report.isaBands)
      },
      assignment: {
        level: assignLevel,
        weight: coRow.weights.assignment,
        n: assignRes?.nAttained ?? 0,
        N: assignRes?.N ?? 0,
        attainmentPct: assignPct,
        distanceToNextLevel: computeDistanceToNextLevel(
          assignLevel,
          assignPct,
          report.assignmentBands
        )
      },
      endSem: { level: coRow.endSemLevel, weight: coRow.weights.endSem },
      survey: { level: coRow.surveyLevel, weight: state.indirectWeight },
      weakestContributor,
      defaultReason
    }
  })

  return {
    enabled: true,
    target,
    rows,
    hasAnyGap: rows.some((r) => r.status === 'Gap')
  }
}
