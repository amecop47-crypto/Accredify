import type { AssessmentToolRow, CourseOutcome } from '@shared/types'
import { detectBloomLevelDeterministic } from './phase2/bloom-detector'

export type CourseKind = 'theory' | 'lab' | 'mini-project' | 'major-project'

export interface CoPoValidationWarning {
  id: string
  category: 'co_count' | 'bloom_level' | 'unmapped_co' | 'uncovered_assessment'
  message: string
}

function parseBloomNumber(levelCode?: string | null): number | null {
  if (!levelCode) return null
  const m = levelCode.match(/(\d+)/)
  return m ? Number(m[1]) : null
}

/**
 * Computes non-blocking NBA Course Plan validation warnings (PART B.5).
 * Never auto-fixes user data.
 */
export function validateCoursePlanMappings(params: {
  cos: readonly CourseOutcome[]
  courseType?: CourseKind
  selectedPisByCo: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>
  assessments?: readonly AssessmentToolRow[]
}): CoPoValidationWarning[] {
  const warnings: CoPoValidationWarning[] = []
  const courseType: CourseKind = params.courseType ?? 'theory'

  // 1. CO count outside 4-6
  if (params.cos.length > 0 && (params.cos.length < 4 || params.cos.length > 6)) {
    warnings.push({
      id: 'co-count',
      category: 'co_count',
      message: `Course has ${params.cos.length} Course Outcomes (recommended: 4–6 COs).`
    })
  }

  // 2. Bloom level of CO verb outside allowed range
  const allowedRange: [number, number] =
    courseType === 'lab'
      ? [3, 5]
      : courseType === 'mini-project' || courseType === 'major-project'
        ? [1, 6]
        : [2, 5]

  const coveredByAssessment = new Set<string>()
  for (const tool of params.assessments ?? []) {
    const text = (tool.co_codes || '').toUpperCase()
    for (const co of params.cos) {
      if (text.includes(co.co_code.trim().toUpperCase())) {
        coveredByAssessment.add(co.co_code.trim().toUpperCase())
      }
      // Also match short suffix like CO1 or .1
      const dotNum = co.co_code.match(/(\d+)$/)?.[1]
      if (dotNum && new RegExp(`(?:CO|\\.)${dotNum}\\b`, 'i').test(text)) {
        coveredByAssessment.add(co.co_code.trim().toUpperCase())
      }
    }
  }

  for (const co of params.cos) {
    const detected = detectBloomLevelDeterministic(co.description)
    const levelNum = parseBloomNumber(detected.level) ?? parseBloomNumber(co.bloom_level)
    if (levelNum !== null && (levelNum < allowedRange[0] || levelNum > allowedRange[1])) {
      warnings.push({
        id: `bloom-${co.co_code}`,
        category: 'bloom_level',
        message: `${co.co_code}: Bloom level L${levelNum} (${detected.matchedKeywords.map((m) => m.keyword).join(', ') || 'verb'}) is outside L${allowedRange[0]}–L${allowedRange[1]} for ${courseType}.`
      })
    }

    const coPim = params.selectedPisByCo[co.co_code] ?? {}
    const mappedPos = Object.entries(coPim).filter(
      ([code, pis]) => /^PO\d+$/i.test(code) && pis.length > 0
    )
    const mappedAny = Object.entries(coPim).filter(([, pis]) => pis.length > 0)

    // 3. CO with no PO mapped
    if (Object.keys(params.selectedPisByCo).length > 0 && mappedPos.length === 0) {
      warnings.push({
        id: `no-po-${co.co_code}`,
        category: 'unmapped_co',
        message: `${co.co_code} has no PO mapped.`
      })
    }

    // 4. PO/PSO ticked by a CO that no assessment covers
    if ((params.assessments?.length ?? 0) > 0 && mappedAny.length > 0) {
      if (!coveredByAssessment.has(co.co_code.trim().toUpperCase())) {
        warnings.push({
          id: `no-assess-${co.co_code}`,
          category: 'uncovered_assessment',
          message: `${co.co_code} maps to ${mappedAny.map(([c]) => c).join(', ')}, but no assessment tool currently covers ${co.co_code}.`
        })
      }
    }
  }

  return warnings
}
