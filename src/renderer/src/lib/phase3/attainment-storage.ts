import type { SupabaseClient } from '@supabase/supabase-js'
import type { ParsedSurveyData } from './survey-parser'
import type {
  CoPoMappingCell,
  CourseOutcome,
  CourseRecord,
  ExtractedCourseDetails,
  POItem,
  PSOItem
} from '@shared/types'
import {
  DEFAULT_ASSIGNMENT_THRESHOLD,
  DEFAULT_DIRECT_WEIGHT,
  DEFAULT_INDIRECT_WEIGHT,
  DEFAULT_ISA_THRESHOLD
} from './thresholds'

export interface CoToolWeights {
  isa: number
  assignment: number
  endSem: number
}

export interface StudentRecord {
  rollNo: string
  name: string
}

export interface AssessmentQuestion {
  id: string
  label: string
  maxMarks: number
  coCode: string
}

export interface AssessmentTest {
  id: string
  name: string
  questions: AssessmentQuestion[]
  marks: Record<string, Record<string, string>>
}

export interface GapActionPlan {
  reason: string
  correctiveAction: string
  expectedImprovement: string
}

export interface Phase3PersistedState {
  activeStep: 1 | 2 | 3 | 4 | 5 | 6
  weightsByCo: Record<string, CoToolWeights>
  directWeight: number
  indirectWeight: number
  targetCoAttainment: number | null
  gapActionPlans: Record<string, GapActionPlan>
  thresholdMode: 'keep_defaults' | 'change'
  isaThreshold: number
  assignmentThreshold: number
  thresholdsConfirmed: boolean
  students: StudentRecord[]
  isaTests: AssessmentTest[]
  assignmentTests: AssessmentTest[]
  survey: ParsedSurveyData | null
  surveyColumnToCoMap: Record<number, string>
  endSemLevels: Record<string, 0 | 1 | 2 | 3>
}

export interface Phase3CoursePlanContext {
  hasCoursePlan: boolean
  courseId: string
  courseName: string
  courseCode: string
  program: string
  instructor: string
  semester: string
  department: string
  cos: Array<{ co_code: string; description: string }>
  poCodes: string[]
  matrix: Record<string, Record<string, number>>
}

const STORAGE_PREFIX = 'accredify_phase3_state_v1_'

export function buildDefaultPhase3State(coCodes: string[]): Phase3PersistedState {
  const weightsByCo: Record<string, CoToolWeights> = {}
  const endSemLevels: Record<string, 0 | 1 | 2 | 3> = {}
  for (const co of coCodes) {
    weightsByCo[co] = { isa: 0.4, assignment: 0.2, endSem: 0.4 }
    endSemLevels[co] = 0
  }
  const defaultCo = coCodes[0] || ''
  return {
    activeStep: 1,
    weightsByCo,
    directWeight: DEFAULT_DIRECT_WEIGHT,
    indirectWeight: DEFAULT_INDIRECT_WEIGHT,
    targetCoAttainment: null,
    gapActionPlans: {},
    thresholdMode: 'keep_defaults',
    isaThreshold: DEFAULT_ISA_THRESHOLD,
    assignmentThreshold: DEFAULT_ASSIGNMENT_THRESHOLD,
    thresholdsConfirmed: false,
    students: [],
    isaTests: [
      {
        id: 'it1',
        name: 'IT1',
        questions: [{ id: 'it1_q1', label: 'Q1', maxMarks: 5, coCode: defaultCo }],
        marks: {}
      },
      {
        id: 'it2',
        name: 'IT2',
        questions: [{ id: 'it2_q1', label: 'Q1', maxMarks: 5, coCode: defaultCo }],
        marks: {}
      },
      {
        id: 'it3',
        name: 'IT3',
        questions: [{ id: 'it3_q1', label: 'Q1', maxMarks: 5, coCode: defaultCo }],
        marks: {}
      }
    ],
    assignmentTests: [
      {
        id: 'assign1',
        name: 'Assignment 1',
        questions: [{ id: 'assign1_q1', label: 'Q1', maxMarks: 10, coCode: defaultCo }],
        marks: {}
      }
    ],
    survey: null,
    surveyColumnToCoMap: {},
    endSemLevels
  }
}

export function loadPhase3CourseState(courseId: string, coCodes: string[]): Phase3PersistedState {
  const defaults = buildDefaultPhase3State(coCodes)
  if (!courseId) return defaults
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${courseId}`)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<Phase3PersistedState>
    const mergedWeights: Record<string, CoToolWeights> = {}
    for (const co of coCodes) {
      mergedWeights[co] = parsed.weightsByCo?.[co] ?? defaults.weightsByCo[co]
    }
    return {
      activeStep: parsed.activeStep || 1,
      weightsByCo: mergedWeights,
      directWeight:
        typeof parsed.directWeight === 'number' ? parsed.directWeight : DEFAULT_DIRECT_WEIGHT,
      indirectWeight:
        typeof parsed.indirectWeight === 'number' ? parsed.indirectWeight : DEFAULT_INDIRECT_WEIGHT,
      targetCoAttainment:
        typeof parsed.targetCoAttainment === 'number' ? parsed.targetCoAttainment : null,
      gapActionPlans: parsed.gapActionPlans ?? {},
      thresholdMode: parsed.thresholdMode === 'change' ? 'change' : 'keep_defaults',
      isaThreshold:
        typeof parsed.isaThreshold === 'number' ? parsed.isaThreshold : DEFAULT_ISA_THRESHOLD,
      assignmentThreshold:
        typeof parsed.assignmentThreshold === 'number'
          ? parsed.assignmentThreshold
          : DEFAULT_ASSIGNMENT_THRESHOLD,
      thresholdsConfirmed: Boolean(parsed.thresholdsConfirmed),
      students: Array.isArray(parsed.students) ? parsed.students : defaults.students,
      isaTests:
        Array.isArray(parsed.isaTests) && parsed.isaTests.length > 0
          ? parsed.isaTests
          : defaults.isaTests,
      assignmentTests:
        Array.isArray(parsed.assignmentTests) && parsed.assignmentTests.length > 0
          ? parsed.assignmentTests
          : defaults.assignmentTests,
      survey: parsed.survey ?? null,
      surveyColumnToCoMap: parsed.surveyColumnToCoMap ?? {},
      endSemLevels: { ...defaults.endSemLevels, ...(parsed.endSemLevels || {}) }
    }
  } catch {
    return defaults
  }
}

export function savePhase3CourseState(courseId: string, state: Phase3PersistedState): void {
  if (!courseId) return
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${courseId}`, JSON.stringify(state))
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadPhase3CourseContext(
  supabase: SupabaseClient,
  course: CourseRecord
): Promise<Phase3CoursePlanContext> {
  const [inputsRes, cosRes, mapRes] = await Promise.all([
    supabase.from('course_inputs').select('*').eq('course_id', course.id).maybeSingle(),
    supabase
      .from('course_outcomes')
      .select('*')
      .eq('course_id', course.id)
      .order('sort_order', { ascending: true }),
    supabase.from('co_po_mapping').select('*').eq('course_id', course.id)
  ])

  const details = (inputsRes.data?.extracted_details || {}) as ExtractedCourseDetails | undefined
  const dbCos = (cosRes.data || []) as CourseOutcome[]
  const dbMappings = (mapRes.data || []) as CoPoMappingCell[]
  const poList = (inputsRes.data?.po_list || []) as POItem[]
  const psoList = (inputsRes.data?.pso_list || []) as PSOItem[]

  const poSet = new Set<string>()
  for (const p of [...poList, ...psoList]) {
    if (p.code) poSet.add(p.code.trim())
  }
  for (const m of dbMappings) {
    if (m.po_code) poSet.add(m.po_code.trim())
  }
  const poCodes = Array.from(poSet).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  )

  const matrix: Record<string, Record<string, number>> = {}
  for (const co of dbCos) {
    matrix[co.co_code] = {}
    for (const po of poCodes) {
      matrix[co.co_code][po] = 0
    }
  }
  for (const m of dbMappings) {
    if (!matrix[m.co_code]) matrix[m.co_code] = {}
    matrix[m.co_code][m.po_code] = Number(m.level) || 0
  }

  return {
    hasCoursePlan: Boolean(course.course_plan_done || dbCos.length > 0),
    courseId: course.id,
    courseName: details?.course_title || course.course_title || '',
    courseCode: details?.course_code || course.course_code || '',
    program: details?.program_label || course.program || '',
    instructor: details?.instructor_name || '',
    semester: course.semester || '',
    department: course.department || '',
    cos: dbCos.map((c) => ({ co_code: c.co_code, description: c.description })),
    poCodes,
    matrix
  }
}
