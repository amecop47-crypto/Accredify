import { z } from 'zod'

export const POItemSchema = z.object({
  code: z.string().min(1),
  title: z.string().default(''),
  description: z.string().min(1)
})

export const PSOItemSchema = z.object({
  code: z.string().min(1),
  title: z.string().default(''),
  description: z.string().min(1)
})

export const ParsePoPsoOutputSchema = z.object({
  po_list: z.array(POItemSchema),
  pso_list: z.array(PSOItemSchema)
})

export const PerformanceIndicatorSchema = z.object({
  code: z.string().min(1),
  po_code: z.string().min(1),
  description: z.string().min(1)
})

export const ParsePiOutputSchema = z.object({
  performance_indicators: z.array(PerformanceIndicatorSchema)
})

export const UnitModuleSchema = z.object({
  unit_number: z.string().min(1),
  title: z.string().min(1),
  hours: z.number().nonnegative().default(0),
  topics: z.array(z.string()).default([])
})

export const RecommendedReadingRowSchema = z.object({
  sr_no: z.number().int().positive().default(1),
  title: z.string().default(''),
  authors: z.string().default(''),
  edition: z.string().default(''),
  unit_module: z.string().default('All'),
  topic: z.string().default('All')
})

export const AssessmentToolRowSchema = z.object({
  tool_name: z.string().default(''),
  co_codes: z.string().default(''),
  units: z.string().default(''),
  dissemination_week: z.string().default('NA'),
  submission_week: z.string().default('NA')
})

export const RubricLevelRowSchema = z.object({
  marks_label: z.string().default(''),
  timeline_involvement: z.string().default(''),
  structure_presentation: z.string().default(''),
  contents_understanding: z.string().default('')
})

export const ExtractedCourseDetailsSchema = z.object({
  course_code: z.string().optional().default(''),
  course_title: z.string().optional().default(''),
  subject_short_form: z.string().optional().default(''),
  class_division: z.string().optional().default(''),
  institution_name: z.string().optional().default(''),
  instructor_name: z.string().optional().default(''),
  session_period: z.string().optional().default(''),
  program_label: z.string().optional().default(''),
  syllabus_note: z.string().optional().default(''),
  hod_label: z.string().optional().default(''),
  credits: z.string().optional().default(''),
  contact_hours: z.string().optional().default(''),
  prerequisites: z.string().optional().default(''),
  knowledge_profile: z.array(z.string()).optional().default([]),
  objectives: z.array(z.string()).default([]),
  units: z.array(UnitModuleSchema).default([]),
  textbooks: z.array(z.string()).default([]),
  references: z.array(z.string()).default([]),
  recommended_reading: z.array(RecommendedReadingRowSchema).optional().default([]),
  assessment_tools: z.array(AssessmentToolRowSchema).optional().default([]),
  rubrics: z.array(RubricLevelRowSchema).optional().default([])
})

export const CourseOutcomeSchema = z.object({
  co_code: z.string().min(1),
  description: z.string().min(1),
  bloom_level: z.string().min(1),
  units_modules: z.array(z.string()).default([]),
  is_from_syllabus: z.boolean().default(false)
})

export const ExtractCoursePlanOutputSchema = z.object({
  extracted_details: ExtractedCourseDetailsSchema,
  course_outcomes: z.array(CourseOutcomeSchema).min(1)
})

export const CoPoMappingCellSchema = z.object({
  co_code: z.string().min(1),
  po_code: z.string().min(1),
  level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  justification: z.string().default(''),
  pi_codes: z.array(z.string()).optional().default([])
})

export const GenerateCoPoMappingOutputSchema = z.object({
  mappings: z.array(CoPoMappingCellSchema)
})

export const SelectCoPisOutputSchema = z.object({
  selected_pis: z.record(z.string(), z.array(z.string())),
  justifications: z.record(z.string(), z.string()).optional()
})

export const PlainTemplateTargetMappingSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  targetType: z.enum(['table_key_value', 'table_rows', 'table_matrix', 'section_paragraphs', 'skip']),
  targetIndex: z.number().int().nonnegative(),
  columnOrder: z.array(z.string()).optional(),
  notes: z.string().optional()
})

export const MapPlainTemplateOutputSchema = z.object({
  targets: z.array(PlainTemplateTargetMappingSchema)
})

export const CalendarSaturdayOverrideSchema = z.object({
  date: z.string(),
  follow_day: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']),
  label: z.string().optional().default('')
})

export const CalendarJsonSchema = z.object({
  commencement_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  working_days: z.array(z.string()).min(1),
  saturday_policy: z
    .enum(['none', 'all', 'odd_working', 'even_working', 'first_third_off'])
    .default('first_third_off'),
  holidays: z.array(z.object({ date: z.string(), name: z.string() })).default([]),
  exam_periods: z
    .array(
      z.object({
        start_date: z.string(),
        end_date: z.string(),
        name: z.string(),
        exclude_classes: z.boolean().default(true)
      })
    )
    .default([]),
  saturday_overrides: z.array(CalendarSaturdayOverrideSchema).optional().default([]),
  notes: z.string().optional().default('')
})

export const TimetableSlotSchema = z.object({
  day: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']),
  start_time: z.string().min(1),
  end_time: z.string().min(1),
  slot_type: z.enum(['Lecture', 'Tutorial', 'Lab']).default('Lecture'),
  subject_short_form: z.string().optional().default(''),
  division: z.string().optional().default(''),
  room: z.string().optional().default('')
})

export const TimetableJsonSchema = z.object({
  course_slots: z.array(TimetableSlotSchema),
  all_lecture_slots: z.array(TimetableSlotSchema).optional().default([]),
  subject_short_form: z.string().optional().default(''),
  target_class_division: z.string().optional().default(''),
  notes: z.string().optional().default('')
})

export const LecturePlanRowSchema = z.object({
  lecture_no: z.number().int().nonnegative(),
  planned_date: z.string().min(1),
  day: z.string().min(1),
  unit_number: z.string().default(''),
  topic: z.string().min(1),
  co_code: z.string().default(''),
  teaching_method: z.string().default('Chalk Talk/PPT'),
  reference: z.string().default(''),
  it_tag: z.string().optional().default(''),
  is_buffer: z.boolean().optional().default(false),
  is_event: z.boolean().optional().default(false),
  event_end_date: z.string().optional().default(''),
  buffer_label: z.string().optional().default('')
})

export const EnrichLecturePlanOutputSchema = z.object({
  rows: z.array(LecturePlanRowSchema).min(1)
})

export const LabExperimentSchema = z.object({
  exp_no: z.number().int().positive(),
  title: z.string().min(1),
  aim: z.string().min(1),
  tools_software: z.string().default(''),
  expected_outcome: z.string().default(''),
  co_codes: z.array(z.string()).default([]),
  week_no: z.number().int().positive().default(1),
  planned_date: z.string().optional().default('')
})

export const ExtractLabPlanOutputSchema = z.object({
  lab_cos: z.array(CourseOutcomeSchema).min(1),
  experiments: z.array(LabExperimentSchema).min(1)
})

export const PracticalBatchInfoSchema = z.object({
  division: z.string().min(1),
  batch: z.enum(['A', 'B', 'C']),
  day: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']),
  start_time: z.string().min(1),
  end_time: z.string().min(1),
  faculty_initials: z.string().default(''),
  faculty_name: z.string().optional().default(''),
  room: z.string().optional().default('')
})

export const MasterTimetableLabOutputSchema = z.object({
  class_division: z.string().default(''),
  subject_code: z.string().optional().default(''),
  subject_title: z.string().optional().default(''),
  subject_short_form: z.string().optional().default(''),
  batches: z.array(PracticalBatchInfoSchema),
  faculty_directory: z
    .array(z.object({ name: z.string(), initials: z.string() }))
    .optional()
    .default([]),
  subject_faculty_initials: z.array(z.string()).optional().default([]),
  notes: z.string().optional().default('')
})

export const AnalyzeQpQuestionOutputSchema = z.object({
  bloom_level: z.enum(['L1', 'L2', 'L3', 'L4', 'L5', 'L6']).nullable().default(null),
  bloom_reason: z.string().default(''),
  needs_reframe: z.boolean().default(false),
  reframed_question: z.string().default(''),
  reframed_bloom_level: z.enum(['L1', 'L2', 'L3', 'L4', 'L5', 'L6', '']).default(''),
  suggested_cos: z
    .array(
      z.object({
        co_code: z.string(),
        justification: z.string().default('')
      })
    )
    .default([]),
  suggested_pis: z
    .array(
      z.object({
        pi_code: z.string(),
        reason: z.string().default('')
      })
    )
    .default([])
})
