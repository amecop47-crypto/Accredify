export type DocumentType = 'course_plan' | 'lecture_plan' | 'practical_plan'
export type CourseStatus = 'draft' | 'in_progress' | 'completed'
export type MatrixAverageMode = 'mapped_only' | 'all_cos'
export type AiProvider = 'gemini' | 'openai' | 'anthropic'
export type TemplateMode = 'placeholder' | 'plain'

export interface POItem {
  code: string
  title: string
  description: string
}

export interface PSOItem {
  code: string
  title: string
  description: string
}

export interface PerformanceIndicator {
  code: string
  po_code: string
  description: string
}

export interface UnitModule {
  unit_number: string
  title: string
  hours: number
  topics: string[]
}

export interface RecommendedReadingRow {
  sr_no: number
  title: string
  authors: string
  edition: string
  unit_module: string
  topic: string
}

export interface AssessmentToolRow {
  tool_name: string
  co_codes: string
  units: string
  dissemination_week: string
  submission_week: string
}

export interface RubricLevelRow {
  marks_label: string
  timeline_involvement: string
  structure_presentation: string
  contents_understanding: string
}

export interface PracticalBatchInfo {
  division: string
  batch: 'A' | 'B' | 'C'
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday'
  start_time: string
  end_time: string
  faculty_initials: string
  faculty_name?: string
  room?: string
}

export interface MasterTimetableLabResult {
  class_division: string
  subject_code?: string
  subject_title?: string
  subject_short_form?: string
  batches: PracticalBatchInfo[]
  faculty_directory?: Array<{ name: string; initials: string }>
  subject_faculty_initials?: string[]
  notes?: string
}

export interface PracticalScheduleRow {
  sr_no: number
  week_label: string
  division: string
  batch_label: string
  conducted_text: string
  is_event?: boolean
}

export interface PracticalPlanState {
  lab_course_plan_text?: string
  lab_course_plan_file_path?: string | null
  lab_session_period?: string
  lab_department?: string
  lab_program?: string
  lab_course_code?: string
  lab_course_title?: string
  lab_instructor_name?: string
  calendar_file_path?: string | null
  calendar_json?: CalendarJson | Record<string, never>
  master_timetable_comp1_path?: string | null
  master_timetable_comp1?: MasterTimetableLabResult | null
  master_timetable_comp2_path?: string | null
  master_timetable_comp2?: MasterTimetableLabResult | null
  schedule_comp1?: PracticalScheduleRow[]
  schedule_comp2?: PracticalScheduleRow[]
  active_division?: 'comp1' | 'comp2'
  sessions_per_experiment?: 0 | 1 | 2
}

export interface ExtractedCourseDetails {
  course_code?: string
  course_title?: string
  subject_short_form?: string
  class_division?: string
  institution_name?: string
  instructor_name?: string
  session_period?: string
  program_label?: string
  syllabus_note?: string
  hod_label?: string
  credits?: string
  contact_hours?: string
  prerequisites?: string
  course_type?: 'theory' | 'lab' | 'mini-project' | 'major-project'
  knowledge_profile?: string[]
  objectives?: string[]
  units: UnitModule[]
  textbooks: string[]
  references: string[]
  recommended_reading?: RecommendedReadingRow[]
  assessment_tools?: AssessmentToolRow[]
  rubrics?: RubricLevelRow[]
  co_pi_map?: Record<string, string[]>
  pi_selection_by_co?: Record<string, Record<string, string[]>>
  pi_justifications_by_co?: Record<string, Record<string, string>>
  pi_selection_confirmed?: boolean
  practical_plan?: PracticalPlanState
}

export interface SelectedPiRow {
  code: string
  po_code: string
  description: string
}

export interface CoPiCompetencyRow {
  co_code: string
  po_code: string
  competency: string
  pi_codes_text: string
  pi_codes: string[]
}

export interface CourseOutcome {
  id?: string
  co_code: string
  description: string
  bloom_level: string
  units_modules: string[]
  is_from_syllabus?: boolean
  sort_order?: number
}

export interface CoPoMappingCell {
  co_code: string
  po_code: string
  level: 0 | 1 | 2 | 3
  justification: string
  pi_codes?: string[]
}

export interface CourseRecord {
  id: string
  user_id: string
  course_code: string
  course_title: string
  semester: string
  academic_year: string
  program: string
  department: string
  status: CourseStatus
  course_plan_done: boolean
  lecture_plan_done: boolean
  practical_plan_done: boolean
  course_plan_template_id: string | null
  lecture_plan_template_id: string | null
  practical_plan_template_id: string | null
  created_at: string
  updated_at: string
}

export interface CourseInputsRecord {
  course_id: string
  syllabus_text: string
  syllabus_file_path: string | null
  extracted_details: ExtractedCourseDetails
  po_list: POItem[]
  pso_list: PSOItem[]
  performance_indicators: PerformanceIndicator[]
  updated_at: string
}

export interface TemplateSectionInfo {
  index: number
  heading: string
  style: string
  sampleText: string
}

export interface TemplateTableInfo {
  index: number
  precedingHeading: string
  rowCount: number
  colCount: number
  headers: string[]
  sampleRows: string[][]
  isKeyValueCandidate: boolean
}

export interface TemplateParsedStructure {
  mode: TemplateMode
  placeholders: string[]
  loops: string[]
  sections: TemplateSectionInfo[]
  tables: TemplateTableInfo[]
}

export interface PlainTemplateTargetMapping {
  key: string
  label: string
  targetType: 'table_key_value' | 'table_rows' | 'table_matrix' | 'section_paragraphs' | 'skip'
  targetIndex: number
  notes?: string
  columnOrder?: string[]
}

export interface TemplateConfirmedMapping {
  mode: TemplateMode
  targets: PlainTemplateTargetMapping[]
}

export interface TemplateRecord {
  id: string
  user_id: string
  name: string
  type: DocumentType
  mode: TemplateMode
  file_path: string
  parsed_structure: TemplateParsedStructure
  confirmed_mapping: TemplateConfirmedMapping | Record<string, never>
  is_confirmed: boolean
  created_at: string
  updated_at: string
}

export interface DocumentRecord {
  id: string
  course_id: string
  type: DocumentType
  version: number
  file_path: string
  content_json: Record<string, unknown>
  created_at: string
}

export interface CalendarHoliday {
  date: string
  name: string
}

export interface CalendarExamPeriod {
  start_date: string
  end_date: string
  name: string
  exclude_classes: boolean
}

export interface CalendarSaturdayOverride {
  date: string
  follow_day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday'
  label?: string
}

export interface CalendarJson {
  commencement_date: string
  end_date: string
  working_days: string[]
  saturday_policy: 'none' | 'all' | 'odd_working' | 'even_working' | 'first_third_off'
  holidays: CalendarHoliday[]
  exam_periods: CalendarExamPeriod[]
  saturday_overrides?: CalendarSaturdayOverride[]
  notes?: string
}

export interface TimetableSlot {
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday'
  start_time: string
  end_time: string
  slot_type: 'Lecture' | 'Tutorial' | 'Lab'
  subject_short_form?: string
  division?: string
  room?: string
}

export interface TimetableJson {
  course_slots: TimetableSlot[]
  all_lecture_slots?: TimetableSlot[]
  subject_short_form?: string
  target_class_division?: string
  notes?: string
}

export interface ScheduleConfig {
  buffer_slots_count: number
  revision_slots_count: number
  test_slots_count: number
}

export interface LecturePlanRow {
  lecture_no: number
  planned_date: string
  day: string
  unit_number: string
  topic: string
  co_code: string
  teaching_method: string
  reference: string
  it_tag?: string
  is_buffer?: boolean
  is_event?: boolean
  event_end_date?: string
  buffer_label?: string
}

export interface LectureInputsRecord {
  course_id: string
  academic_calendar_file_path: string | null
  calendar_json: CalendarJson | Record<string, never>
  timetable_file_path: string | null
  timetable_json: TimetableJson | Record<string, never>
  schedule_config: ScheduleConfig
  plan_rows_json: LecturePlanRow[]
  updated_at: string
}

export interface LabExperiment {
  exp_no: number
  title: string
  aim: string
  tools_software: string
  expected_outcome: string
  co_codes: string[]
  week_no: number
  planned_date?: string
}

export interface LabInputsRecord {
  course_id: string
  lab_syllabus_text: string
  lab_syllabus_file_path: string | null
  lab_cos: CourseOutcome[]
  lab_co_po_mapping: CoPoMappingCell[]
  experiments: LabExperiment[]
  updated_at: string
}

export interface UserSettings {
  user_id?: string
  ai_provider: AiProvider
  ai_model: string
  practical_requires_course_plan: boolean
  matrix_average_mode: MatrixAverageMode
  updated_at?: string
}

export interface ElectronBridgeApi {
  saveDocxDialog: (defaultFileName: string, data: Uint8Array) => Promise<{ saved: boolean; filePath?: string }>
  openExternalUrl: (url: string) => Promise<void>
  getAppInfo: () => Promise<{ version: string; platform: string; isPackaged: boolean }>
  authStorage: {
    getItem: (key: string) => Promise<string | null>
    setItem: (key: string, value: string) => Promise<void>
    removeItem: (key: string) => Promise<void>
  }
  onOAuthCallback: (listener: (callbackUrl: string) => void) => () => void
  consumePendingOAuthCallback: () => Promise<string | null>
}
