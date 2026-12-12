import { describe, expect, it } from 'vitest'
import {
  buildDefaultAssessmentTools,
  buildInitialFacultyAssessmentTools,
  deriveDefaultSessionPeriod,
  parseTextbookLinesToRecommendedReading,
  STANDARD_COURSE_PLAN_RUBRICS,
  syncAssessmentToolsWithExtractedSyllabus,
  withCoursePlanFormatDefaults
} from './course-plan-defaults'
import type { CourseRecord } from '@shared/types'

const mockCourse: CourseRecord = {
  id: 'c1',
  user_id: 'u1',
  course_code: 'COMP 6.3',
  course_title: 'Automata Languages and Computation',
  semester: 'Sem V',
  academic_year: '2025-26',
  program: 'Bachelor of Engineering',
  department: 'Computer Engineering',
  status: 'in_progress',
  course_plan_done: false,
  lecture_plan_done: false,
  practical_plan_done: false,
  course_plan_template_id: null,
  lecture_plan_template_id: null,
  practical_plan_template_id: null,
  created_at: '',
  updated_at: ''
}

describe('Course Plan format defaults and helpers', () => {
  it('derives July-Dec for odd semesters and Jan-May for even semesters', () => {
    expect(deriveDefaultSessionPeriod('Sem V', '2025-26')).toBe('July 2025 - Dec 2025')
    expect(deriveDefaultSessionPeriod('Sem VI', '2025-26')).toBe('Jan 2026 - May 2026')
    expect(deriveDefaultSessionPeriod('4', '2024-2025')).toBe('Jan 2025 - May 2025')
  })

  it('parses extracted textbook lines into structured Recommended Reading rows', () => {
    const rows = parseTextbookLinesToRecommendedReading(
      [
        '1. Peter Linz, An Introduction to Formal Languages and Automata, Jones & Bartlett Learning, 2006',
        'Introduction to Languages and the Theory of Computation, John C Martin, Tata McGraw Hill, Fourth Edition, 2010'
      ],
      ['Theory of Computer Science, K. L. P. Mishra, PHI Publications, 2008']
    )

    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({
      sr_no: 1,
      authors: 'Peter Linz',
      title: 'An Introduction to Formal Languages and Automata',
      edition: 'Jones & Bartlett Learning, 2006',
      unit_module: 'All',
      topic: 'All'
    })
    expect(rows[1].authors).toContain('John C Martin')
    expect(rows[1].title).toContain('Theory of Computation')
    expect(rows[2].sr_no).toBe(3)
  })

  it('populates default assessment tools and standard 5-tier rubrics when empty', () => {
    const cos = [
      {
        co_code: 'COMP5.2.1',
        description: 'Identify formal languages',
        bloom_level: 'L2: Understand',
        units_modules: ['Unit 1']
      },
      {
        co_code: 'COMP5.2.2',
        description: 'Apply NFA/DFA conversion',
        bloom_level: 'L3: Apply',
        units_modules: ['Unit 2']
      }
    ]
    const units = [
      { unit_number: 'Unit 1', title: 'Automata', hours: 10, topics: ['DFA'] },
      { unit_number: 'Unit 2', title: 'CFG', hours: 10, topics: ['PDA'] }
    ]

    const tools = buildDefaultAssessmentTools(cos, units)
    expect(tools[0].tool_name).toBe('Internal Test I')
    expect(tools[tools.length - 1].tool_name).toBe('End Semester Exam')
    expect(STANDARD_COURSE_PLAN_RUBRICS).toHaveLength(5)

    const merged = withCoursePlanFormatDefaults(
      {
        credits: '3',
        units,
        textbooks: ['Peter Linz, Automata, Jones & Bartlett, 2006'],
        references: []
      },
      mockCourse,
      'Mr. Amey D.S. Kerkar',
      cos
    )

    expect(merged.instructor_name).toBe('Mr. Amey D.S. Kerkar')
    expect(merged.session_period).toBe('July 2025 - Dec 2025')
    expect(merged.recommended_reading).toHaveLength(1)
    expect(merged.assessment_tools?.length).toBeGreaterThanOrEqual(7)
    expect(merged.rubrics).toHaveLength(5)
  })

  it('preserves faculty-entered assessment dates when syncing COs and units from extracted syllabus', () => {
    const initial = buildInitialFacultyAssessmentTools()
    expect(initial.map((t) => t.tool_name)).toContain('ISA 01')
    expect(initial.map((t) => t.tool_name)).toContain('End Semester Exam')

    initial[0].dissemination_week = '28/09/2026'
    const cos = [
      { co_code: 'CMP100.1', description: 'CO1', bloom_level: 'L2: Understand', units_modules: ['Unit 1'] },
      { co_code: 'CMP100.2', description: 'CO2', bloom_level: 'L3: Apply', units_modules: ['Unit 2'] }
    ]
    const units = [
      { unit_number: 'Unit 1', title: 'Basics', hours: 8, topics: [] },
      { unit_number: 'Unit 2', title: 'Arrays', hours: 8, topics: [] }
    ]

    const synced = syncAssessmentToolsWithExtractedSyllabus(initial, cos, units)
    expect(synced[0].dissemination_week).toBe('28/09/2026')
    expect(synced[0].co_codes).toContain('CMP100.1')
    expect(synced[0].units).toContain('1')
  })
})
