import * as React from 'react'
import { useAuth } from '@/lib/auth-context'
import {
  Building2,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Eye,
  FileDown,
  FileText,
  FlaskConical,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Users
} from 'lucide-react'
import { useSupabaseClient } from '@/lib/supabase'
import { invokeAiTask } from '@/lib/ai-client'
import { extractDocumentInput, extractTextFromUploadedFile } from '@/lib/extractors/docx'
import { extractPdfPageItems } from '@/lib/extractors/pdf'
import {
  inferTargetClassFromCourse,
  mergeAcademicCalendarResults,
  parseAcademicCalendarText
} from '@/lib/scheduling/academic-calendar-parser'
import {
  buildBatchWeeklyPracticalSchedule,
  formatBatchDetailsLine,
  formatTime12h,
  parseLabCoursePlanText,
  parseMasterTimetableFromPdfItems
} from '@/lib/scheduling/practical-scheduler'
import { generateCourseFileDocx } from '@/lib/templates/generate'
import {
  buildDocxTemplateContext,
  type CourseFileRenderPayload
} from '@/lib/templates/data-builder'
import { fillPlaceholderTemplate } from '@/lib/templates/filler-tags'
import { generateSamplePlaceholderTemplate } from '@/lib/templates/samples'
import { useAutosave } from '@/hooks/useAutosave'
import {
  buildNextCoCode,
  normalizeCourseOutcomes,
  remapMappingsCoCodes
} from '@shared/co-code-utils'
import { buildDefaultOutcomesSeed, withOutcomeDefaults } from '@shared/nba-outcomes-preset'
import {
  CalendarJsonSchema,
  ExtractLabPlanOutputSchema,
  GenerateCoPoMappingOutputSchema,
  MasterTimetableLabOutputSchema,
  ParsePoPsoOutputSchema
} from '@shared/schemas'
import type {
  CalendarJson,
  CoPoMappingCell,
  CourseOutcome,
  CourseRecord,
  DocumentRecord,
  ExtractedCourseDetails,
  LabExperiment,
  MasterTimetableLabResult,
  POItem,
  PSOItem,
  PerformanceIndicator,
  PracticalBatchInfo,
  PracticalPlanState,
  PracticalScheduleRow,
  TemplateRecord,
  UserSettings
} from '@shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { CoPoMatrixGrid } from './CoPoMatrixGrid'
import { StickyWorkflowBar } from './StickyWorkflowBar'
import { TemplatePanel } from './TemplatePanel'
import { VersionHistory } from './VersionHistory'

interface PracticalPlanTabProps {
  course: CourseRecord
  settings: UserSettings
  onCourseUpdated: (updated: CourseRecord) => void
  onAutosaveStatusChange?: (status: 'idle' | 'saving' | 'saved' | 'error') => void
}

const EMPTY_PRACTICAL_CALENDAR: CalendarJson = {
  commencement_date: '',
  end_date: '',
  working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  saturday_policy: 'first_third_off',
  holidays: [],
  exam_periods: [],
  saturday_overrides: []
}

export function PracticalPlanTab({
  course,
  settings,
  onCourseUpdated,
  onAutosaveStatusChange
}: PracticalPlanTabProps) {
  const supabase = useSupabaseClient()
  const { userId, displayName } = useAuth()
  const { toast } = useToast()
  const { confirm, ConfirmModal } = useConfirmDialog()

  const [loading, setLoading] = React.useState(true)
  const [labSyllabusText, setLabSyllabusText] = React.useState('')
  const [labSyllabusFilePath, setLabSyllabusFilePath] = React.useState<string | null>(null)
  const [totalWeeks, setTotalWeeks] = React.useState(12)

  // Lab Course Plan inputs
  const [labCoursePlanText, setLabCoursePlanText] = React.useState('')
  const [labCoursePlanFilePath, setLabCoursePlanFilePath] = React.useState<string | null>(null)
  const [labSessionPeriod, setLabSessionPeriod] = React.useState(course.academic_year || '')
  const [labDepartment, setLabDepartment] = React.useState(course.department || '')
  const [labProgram, setLabProgram] = React.useState(course.program || 'Bachelor of Engineering')
  const [labCourseCode, setLabCourseCode] = React.useState(course.course_code || '')
  const [labCourseTitle, setLabCourseTitle] = React.useState(course.course_title || '')
  const [labInstructorName, setLabInstructorName] = React.useState('')
  const [labShortForm, setLabShortForm] = React.useState('')

  const [labCos, setLabCos] = React.useState<CourseOutcome[]>([])
  const [labMappings, setLabMappings] = React.useState<CoPoMappingCell[]>([])
  const [experiments, setExperiments] = React.useState<LabExperiment[]>([])

  // Shared POs/PSOs/PIs from course_inputs (or entered directly if Tab 3 is used first)
  const [poList, setPoList] = React.useState<POItem[]>([])
  const [psoList, setPsoList] = React.useState<PSOItem[]>([])
  const [piList, setPiList] = React.useState<PerformanceIndicator[]>([])
  const [quickPoRawText, setQuickPoRawText] = React.useState('')
  const existingCourseDetailsRef = React.useRef<ExtractedCourseDetails>({
    units: [],
    textbooks: [],
    references: []
  })

  // Practical Plan Academic Calendar & Master Timetables (Comp 1 + Comp 2)
  const [lectureCalendarData, setLectureCalendarData] = React.useState<CalendarJson | null>(null)
  const [calendarData, setCalendarData] = React.useState<CalendarJson>(EMPTY_PRACTICAL_CALENDAR)
  const [calendarFilePath, setCalendarFilePath] = React.useState<string | null>(null)

  const [masterComp1Path, setMasterComp1Path] = React.useState<string | null>(null)
  const [masterComp1, setMasterComp1] = React.useState<MasterTimetableLabResult | null>(null)
  const [masterComp2Path, setMasterComp2Path] = React.useState<string | null>(null)
  const [masterComp2, setMasterComp2] = React.useState<MasterTimetableLabResult | null>(null)
  const [scheduleComp1, setScheduleComp1] = React.useState<PracticalScheduleRow[]>([])
  const [scheduleComp2, setScheduleComp2] = React.useState<PracticalScheduleRow[]>([])
  const [activeDivisionTab, setActiveDivisionTab] = React.useState<'comp1' | 'comp2'>('comp1')
  const [sessionsPerExp, setSessionsPerExp] = React.useState<0 | 1 | 2>(0)

  // Quick Class / Faculty / Abbreviation / Batch assignment dropdown state
  const [assignClass, setAssignClass] = React.useState<'comp1' | 'comp2'>('comp1')
  const [assignFacultyName, setAssignFacultyName] = React.useState('')
  const [assignFacultyInitials, setAssignFacultyInitials] = React.useState('')
  const [assignBatch, setAssignBatch] = React.useState<'A' | 'B' | 'C'>('A')

  const [activeTemplate, setActiveTemplate] = React.useState<TemplateRecord | null>(null)
  const [versions, setVersions] = React.useState<DocumentRecord[]>([])
  const [previewOpen, setPreviewOpen] = React.useState(false)
  const [editedLab, setEditedLab] = React.useState(false)
  const [editedMatrix, setEditedMatrix] = React.useState(false)
  const [progressMsg, setProgressMsg] = React.useState<string | null>(null)
  const [busyTask, setBusyTask] = React.useState<string | null>(null)

  const labFileRef = React.useRef<HTMLInputElement>(null)
  const labCoursePlanFileRef = React.useRef<HTMLInputElement>(null)
  const calendarFileRef = React.useRef<HTMLInputElement>(null)
  const masterComp1FileRef = React.useRef<HTMLInputElement>(null)
  const masterComp2FileRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      try {
        const [labRes, courseInputsRes, lecRes, docsRes] = await Promise.all([
          supabase.from('lab_inputs').select('*').eq('course_id', course.id).maybeSingle(),
          supabase.from('course_inputs').select('*').eq('course_id', course.id).maybeSingle(),
          supabase.from('lecture_inputs').select('*').eq('course_id', course.id).maybeSingle(),
          supabase
            .from('documents')
            .select('*')
            .eq('course_id', course.id)
            .eq('type', 'practical_plan')
            .order('version', { ascending: false })
        ])

        if (!active) return
        if (labRes.data) {
          setLabSyllabusText(labRes.data.lab_syllabus_text || '')
          setLabSyllabusFilePath(labRes.data.lab_syllabus_file_path || null)
          const rawLabCos = (labRes.data.lab_cos as CourseOutcome[]) || []
          const { cos: normalizedLabCos, renamedMap } = normalizeCourseOutcomes(
            course.course_code,
            rawLabCos
          )
          setLabCos(normalizedLabCos)
          setLabMappings(
            remapMappingsCoCodes(
              (labRes.data.lab_co_po_mapping as CoPoMappingCell[]) || [],
              renamedMap
            )
          )
          const loadedExps = (labRes.data.experiments as LabExperiment[]) || []
          setExperiments(
            renamedMap.size === 0
              ? loadedExps
              : loadedExps.map((exp) => ({
                  ...exp,
                  co_codes: (exp.co_codes || []).map(
                    (c) => renamedMap.get(c) ?? renamedMap.get(c.toUpperCase()) ?? c
                  )
                }))
          )
        }
        const resolvedOutcomes = withOutcomeDefaults({
          poList: courseInputsRes.data?.po_list as POItem[] | undefined,
          psoList: courseInputsRes.data?.pso_list as PSOItem[] | undefined,
          piList: courseInputsRes.data?.performance_indicators as
            | PerformanceIndicator[]
            | undefined
        })
        setPoList(resolvedOutcomes.poList)
        setPsoList(resolvedOutcomes.psoList)
        setPiList(resolvedOutcomes.piList)
        if (resolvedOutcomes.seededOutcomes || resolvedOutcomes.seededPis) {
          void supabase.from('course_inputs').upsert({
            course_id: course.id,
            po_list: resolvedOutcomes.poList,
            pso_list: resolvedOutcomes.psoList,
            performance_indicators: resolvedOutcomes.piList
          })
        }
        const details = (courseInputsRes.data?.extracted_details || {}) as ExtractedCourseDetails
        existingCourseDetailsRef.current = details
        const savedPractical = details.practical_plan
        if (savedPractical) {
          if (savedPractical.lab_course_plan_text) setLabCoursePlanText(savedPractical.lab_course_plan_text)
          if (savedPractical.lab_course_plan_file_path !== undefined) {
            setLabCoursePlanFilePath(savedPractical.lab_course_plan_file_path || null)
          }
          if (savedPractical.lab_session_period) setLabSessionPeriod(savedPractical.lab_session_period)
          if (savedPractical.lab_department) setLabDepartment(savedPractical.lab_department)
          if (savedPractical.lab_program) setLabProgram(savedPractical.lab_program)
          if (savedPractical.lab_course_code) setLabCourseCode(savedPractical.lab_course_code)
          if (savedPractical.lab_course_title) setLabCourseTitle(savedPractical.lab_course_title)
          if (savedPractical.lab_instructor_name) setLabInstructorName(savedPractical.lab_instructor_name)
          if (savedPractical.calendar_file_path !== undefined) {
            setCalendarFilePath(savedPractical.calendar_file_path || null)
          }
          if (
            savedPractical.calendar_json &&
            'commencement_date' in savedPractical.calendar_json &&
            savedPractical.calendar_json.commencement_date
          ) {
            setCalendarData({ ...EMPTY_PRACTICAL_CALENDAR, ...savedPractical.calendar_json })
          }
          if (savedPractical.master_timetable_comp1_path !== undefined) {
            setMasterComp1Path(savedPractical.master_timetable_comp1_path || null)
          }
          if (savedPractical.master_timetable_comp1) {
            setMasterComp1({
              ...savedPractical.master_timetable_comp1,
              batches: (savedPractical.master_timetable_comp1.batches || []).map((b) => ({
                ...b,
                start_time: formatTime12h(b.start_time),
                end_time: formatTime12h(b.end_time)
              }))
            })
          }
          if (savedPractical.master_timetable_comp2_path !== undefined) {
            setMasterComp2Path(savedPractical.master_timetable_comp2_path || null)
          }
          if (savedPractical.master_timetable_comp2) {
            setMasterComp2({
              ...savedPractical.master_timetable_comp2,
              batches: (savedPractical.master_timetable_comp2.batches || []).map((b) => ({
                ...b,
                start_time: formatTime12h(b.start_time),
                end_time: formatTime12h(b.end_time)
              }))
            })
          }
          if (Array.isArray(savedPractical.schedule_comp1)) {
            setScheduleComp1(savedPractical.schedule_comp1)
          }
          if (Array.isArray(savedPractical.schedule_comp2)) {
            setScheduleComp2(savedPractical.schedule_comp2)
          }
          if (savedPractical.active_division) {
            setActiveDivisionTab(savedPractical.active_division)
          }
          if (savedPractical.sessions_per_experiment !== undefined) {
            setSessionsPerExp(savedPractical.sessions_per_experiment)
          }
        }
        if (lecRes.data?.calendar_json?.commencement_date) {
          setLectureCalendarData({ ...EMPTY_PRACTICAL_CALENDAR, ...(lecRes.data.calendar_json as CalendarJson) })
        }
        if (docsRes.data) {
          setVersions(docsRes.data as DocumentRecord[])
        }
      } catch (err) {
        toast({
          variant: 'error',
          title: 'Failed to load Practical Plan data',
          description: err instanceof Error ? err.message : 'Unknown error'
        })
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [course.id, supabase, toast])

  const practicalPlanState = React.useMemo<PracticalPlanState>(
    () => ({
      lab_course_plan_text: labCoursePlanText,
      lab_course_plan_file_path: labCoursePlanFilePath,
      lab_session_period: labSessionPeriod,
      lab_department: labDepartment,
      lab_program: labProgram,
      lab_course_code: labCourseCode,
      lab_course_title: labCourseTitle,
      lab_instructor_name: labInstructorName,
      calendar_file_path: calendarFilePath,
      calendar_json: calendarData,
      master_timetable_comp1_path: masterComp1Path,
      master_timetable_comp1: masterComp1,
      master_timetable_comp2_path: masterComp2Path,
      master_timetable_comp2: masterComp2,
      schedule_comp1: scheduleComp1,
      schedule_comp2: scheduleComp2,
      active_division: activeDivisionTab,
      sessions_per_experiment: sessionsPerExp
    }),
    [
      labCoursePlanText,
      labCoursePlanFilePath,
      labSessionPeriod,
      labDepartment,
      labProgram,
      labCourseCode,
      labCourseTitle,
      labInstructorName,
      calendarFilePath,
      calendarData,
      masterComp1Path,
      masterComp1,
      masterComp2Path,
      masterComp2,
      scheduleComp1,
      scheduleComp2,
      activeDivisionTab,
      sessionsPerExp
    ]
  )

  const persistDraft = React.useCallback(async () => {
    const updatedDetails: ExtractedCourseDetails = {
      ...existingCourseDetailsRef.current,
      practical_plan: practicalPlanState
    }
    existingCourseDetailsRef.current = updatedDetails
    const [labUpsert, detailsUpsert] = await Promise.all([
      supabase.from('lab_inputs').upsert({
        course_id: course.id,
        lab_syllabus_text: labSyllabusText,
        lab_syllabus_file_path: labSyllabusFilePath,
        lab_cos: labCos,
        lab_co_po_mapping: labMappings,
        experiments
      }),
      supabase.from('course_inputs').upsert({
        course_id: course.id,
        extracted_details: updatedDetails
      })
    ])
    if (labUpsert.error) throw labUpsert.error
    if (detailsUpsert.error) throw detailsUpsert.error
  }, [
    supabase,
    course.id,
    labSyllabusText,
    labSyllabusFilePath,
    labCos,
    labMappings,
    experiments,
    practicalPlanState
  ])

  const depsKey = React.useMemo(
    () =>
      JSON.stringify({
        labSyllabusText,
        labSyllabusFilePath,
        labCos,
        labMappings,
        experiments,
        practicalPlanState
      }),
    [labSyllabusText, labSyllabusFilePath, labCos, labMappings, experiments, practicalPlanState]
  )

  const { status: autosaveStatus, triggerNow } = useAutosave(!loading, depsKey, persistDraft)

  React.useEffect(() => {
    onAutosaveStatusChange?.(autosaveStatus)
  }, [autosaveStatus, onAutosaveStatusChange])

  const aiConfig = React.useMemo(
    () => ({ provider: settings.ai_provider, model: settings.ai_model }),
    [settings.ai_provider, settings.ai_model]
  )

  const handleUploadLabSyllabus = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !userId) return
    e.target.value = ''

    setBusyTask('lab_file')
    setProgressMsg('Extracting Lab Syllabus...')
    try {
      const text = await extractTextFromUploadedFile(file, (m) => setProgressMsg(m))
      const storagePath = `${userId}/${course.id}/lab_syllabus_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const buf = await file.arrayBuffer()
      const { error } = await supabase.storage.from('uploads').upload(storagePath, buf, {
        upsert: true
      })
      if (error) throw error

      setLabSyllabusText(text)
      setLabSyllabusFilePath(storagePath)
      toast({
        variant: 'success',
        title: 'Lab Syllabus Extracted',
        description: 'Review or edit the text below before extracting Lab COs and experiments.'
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Lab Syllabus Upload Failed',
        description: err instanceof Error ? err.message : 'Unknown error'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleQuickParsePoPso = async () => {
    if (!quickPoRawText.trim()) return
    setBusyTask('quick_po')
    setProgressMsg('Parsing POs & PSOs for Lab Matrix...')
    try {
      const res = await invokeAiTask({
        task: 'parse_po_pso',
        payload: { rawText: quickPoRawText },
        schema: ParsePoPsoOutputSchema,
        llm: aiConfig
      })
      setPoList(res.po_list)
      setPsoList(res.pso_list)
      await supabase.from('course_inputs').upsert({
        course_id: course.id,
        po_list: res.po_list,
        pso_list: res.pso_list
      })
      toast({
        variant: 'success',
        title: 'POs & PSOs Saved',
        description: `Loaded ${res.po_list.length} POs and ${res.pso_list.length} PSOs (shared with Tab 1).`
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'PO/PSO Parsing Failed',
        description: err instanceof Error ? err.message : 'AI error'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleExtractLabPlan = async () => {
    if (labSyllabusText.trim().length < 20) {
      toast({
        variant: 'warning',
        title: 'Lab Syllabus Required',
        description: 'Paste or upload the lab syllabus first.'
      })
      return
    }
    if ((labCos.length > 0 || experiments.length > 0) && editedLab) {
      const ok = await confirm({
        title: 'Overwrite Manual Lab Plan Edits?',
        description:
          'You have manual edits in Lab COs or experiments. Overwrite them with fresh AI extraction?',
        confirmLabel: 'Overwrite Lab Plan'
      })
      if (!ok) return
    }

    setBusyTask('extract_lab')
    setProgressMsg('Extracting Lab COs and experiment schedule...')
    try {
      const res = await invokeAiTask({
        task: 'extract_lab_plan',
        payload: {
          labSyllabusText,
          courseCode: course.course_code,
          courseTitle: course.course_title,
          totalWeeks
        },
        schema: ExtractLabPlanOutputSchema,
        llm: aiConfig
      })
      const { cos: normalizedLabCos, renamedMap } = normalizeCourseOutcomes(
        course.course_code,
        res.lab_cos
      )
      setLabCos(normalizedLabCos)
      setExperiments(
        renamedMap.size === 0
          ? res.experiments
          : res.experiments.map((exp) => ({
              ...exp,
              co_codes: (exp.co_codes || []).map(
                (c) => renamedMap.get(c) ?? renamedMap.get(c.toUpperCase()) ?? c
              )
            }))
      )
      setEditedLab(false)
      toast({
        variant: 'success',
        title: 'Lab Plan Extracted',
        description: `Extracted ${res.lab_cos.length} Lab COs and ${res.experiments.length} experiments.`
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Lab Extraction Failed',
        description: err instanceof Error ? err.message : 'AI error'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleGenerateLabMatrix = async () => {
    if (labCos.length === 0) {
      toast({ variant: 'warning', title: 'No Lab COs', description: 'Extract or add Lab COs first.' })
      return
    }
    if (poList.length === 0 && psoList.length === 0) {
      toast({
        variant: 'warning',
        title: 'POs & PSOs Needed',
        description: 'Add POs/PSOs in Tab 1 or use the Quick PO/PSO section below.'
      })
      return
    }
    if (labMappings.length > 0 && editedMatrix) {
      const ok = await confirm({
        title: 'Overwrite Lab Matrix Edits?',
        description:
          'You have manual correlation or justification edits in the Lab CO–PO–PSO matrix. Overwrite them with AI mappings?',
        confirmLabel: 'Overwrite Matrix'
      })
      if (!ok) return
    }

    setBusyTask('lab_matrix')
    setProgressMsg('Generating Lab CO–PO–PSO mapping matrix...')
    try {
      const res = await invokeAiTask({
        task: 'generate_lab_co_po_mapping',
        payload: {
          courseTitle: course.course_title,
          labCos,
          poList,
          psoList,
          performanceIndicators: piList
        },
        schema: GenerateCoPoMappingOutputSchema,
        llm: aiConfig
      })
      setLabMappings(res.mappings)
      setEditedMatrix(false)
      toast({
        variant: 'success',
        title: 'Lab CO–PO–PSO Matrix Generated',
        description: 'Review correlation levels and justifications below.'
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Lab Matrix Generation Failed',
        description: err instanceof Error ? err.message : 'AI error'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleUploadLabCoursePlan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !userId) return
    e.target.value = ''

    setBusyTask('lab_course_plan')
    setProgressMsg('Extracting Lab Course Plan (metadata & Lab COs)...')
    try {
      const text = await extractTextFromUploadedFile(file, (m) => setProgressMsg(m))
      const storagePath = `${userId}/${course.id}/lab_course_plan_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const buf = await file.arrayBuffer()
      const { error: upErr } = await supabase.storage.from('uploads').upload(storagePath, buf, {
        upsert: true
      })
      if (upErr) throw upErr
      setLabCoursePlanFilePath(storagePath)
      setLabCoursePlanText(text)

      const parsed = parseLabCoursePlanText(text)
      if (parsed.sessionPeriod) setLabSessionPeriod(parsed.sessionPeriod)
      if (parsed.department) setLabDepartment(parsed.department)
      if (parsed.program) setLabProgram(parsed.program)
      if (parsed.courseCode) setLabCourseCode(parsed.courseCode)
      if (parsed.courseTitle) setLabCourseTitle(parsed.courseTitle)
      if (parsed.instructorName) setLabInstructorName(parsed.instructorName)

      if (parsed.labCos.length > 0 && (!editedLab || labCos.length === 0)) {
        const { cos: normalizedLabCos } = normalizeCourseOutcomes(
          parsed.courseCode || course.course_code,
          parsed.labCos
        )
        setLabCos(normalizedLabCos)
      }

      toast({
        variant: 'success',
        title: 'Lab Course Plan Parsed',
        description: `Extracted ${parsed.courseCode || course.course_code} metadata and ${parsed.labCos.length} Lab CO(s).`
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Lab Course Plan Upload Failed',
        description: err instanceof Error ? err.message : 'Could not read Lab Course Plan.'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleUploadCalendar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !userId) return
    e.target.value = ''

    setBusyTask('practical_calendar')
    setProgressMsg('Extracting Academic Calendar PDF / image...')
    try {
      const extracted = await extractDocumentInput(file, (m) => setProgressMsg(m), {
        includePdfImages: true,
        maxPdfPagesForVision: 2
      })
      const storagePath = `${userId}/${course.id}/practical_calendar_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const buf = await file.arrayBuffer()
      const { error: upErr } = await supabase.storage.from('uploads').upload(storagePath, buf, {
        upsert: true
      })
      if (upErr) throw upErr
      setCalendarFilePath(storagePath)

      const targetClass = inferTargetClassFromCourse(course)
      const deterministic = parseAcademicCalendarText(extracted.text, targetClass)

      setProgressMsg('Parsing semester weeks, holidays, and ISA/exam windows...')
      let aiParsed: CalendarJson | null = null
      try {
        aiParsed = await invokeAiTask({
          task: 'parse_calendar',
          payload: {
            rawText: extracted.text,
            targetClass: targetClass || '',
            images: extracted.images
          },
          schema: CalendarJsonSchema,
          llm: aiConfig
        })
      } catch (aiErr) {
        if (!deterministic) throw aiErr
      }

      const merged = mergeAcademicCalendarResults(deterministic, aiParsed)
      setCalendarData(merged)
      toast({
        variant: 'success',
        title: 'Academic Calendar Loaded',
        description: `Loaded ${merged.holidays.length} holidays/events and ${merged.exam_periods.length} exam/ISA windows.`
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Calendar Parsing Failed',
        description: err instanceof Error ? err.message : 'Unknown error'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleCopyLectureCalendar = () => {
    if (!lectureCalendarData?.commencement_date) return
    setCalendarData({ ...EMPTY_PRACTICAL_CALENDAR, ...lectureCalendarData })
    toast({
      variant: 'success',
      title: 'Copied Academic Calendar',
      description: 'Copied semester calendar from Lecture Plan tab.'
    })
  }

  const handleUploadMasterTimetable = async (
    targetKey: 'comp1' | 'comp2',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0]
    if (!file || !userId) return
    e.target.value = ''

    const divisionLabel = targetKey === 'comp1' ? 'TE Comp 1' : 'TE Comp 2'
    setBusyTask(`master_${targetKey}`)
    setProgressMsg(`Extracting ${divisionLabel} Master Timetable (Batches A, B, C)...`)
    try {
      const extracted = await extractDocumentInput(file, (m) => setProgressMsg(m), {
        includePdfImages: true,
        maxPdfPagesForVision: 2
      })
      const storagePath = `${userId}/${course.id}/master_${targetKey}_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const buf = await file.arrayBuffer()
      const { error: upErr } = await supabase.storage.from('uploads').upload(storagePath, buf, {
        upsert: true
      })
      if (upErr) throw upErr

      const effectiveCode = (labCourseCode || course.course_code).trim()
      const effectiveTitle = (labCourseTitle || course.course_title).trim()
      const effectiveShort = labShortForm.trim()

      let parsed: MasterTimetableLabResult | null = null
      if (file.name.toLowerCase().endsWith('.pdf')) {
        try {
          const pages = await extractPdfPageItems(buf)
          parsed = parseMasterTimetableFromPdfItems(pages, {
            courseCode: effectiveCode,
            courseTitle: effectiveTitle,
            shortForm: effectiveShort || undefined,
            targetDivision: divisionLabel
          })
        } catch {
          parsed = null
        }
      }

      if (!parsed || parsed.batches.length === 0) {
        setProgressMsg(`Analyzing ${divisionLabel} Master Timetable with AI Vision...`)
        const aiParsed = await invokeAiTask({
          task: 'parse_master_timetable',
          payload: {
            rawText: extracted.text,
            images: extracted.images,
            courseCode: effectiveCode,
            courseTitle: effectiveTitle,
            shortForm: effectiveShort || undefined,
            targetDivision: divisionLabel,
            selectedFacultyInitials: assignFacultyInitials.trim()
              ? [assignFacultyInitials.trim().toUpperCase()]
              : undefined
          },
          schema: MasterTimetableLabOutputSchema,
          llm: aiConfig
        })
        parsed = aiParsed
      }

      const rawBatches = (parsed?.batches || []).map((b) => ({
        ...b,
        division: b.division || parsed?.class_division || divisionLabel,
        start_time: formatTime12h(b.start_time),
        end_time: formatTime12h(b.end_time)
      }))

      const legendInitials = new Set(
        (parsed?.subject_faculty_initials || [])
          .map((x) => x.trim().toUpperCase())
          .filter(Boolean)
      )
      const coursePlanInitials = new Set(
        labInstructorName
          .split(/[\/,]/)
          .map((p) =>
            p
              .replace(/\b(?:Dr|Asst|Assoc|Prof|Mr|Ms|Mrs)\.?\b/gi, '')
              .trim()
              .split(/\s+/)
              .filter(Boolean)
              .map((w) => w[0].toUpperCase())
              .join('')
          )
          .filter(Boolean)
      )
      const allowedInitials = legendInitials.size > 0 ? legendInitials : coursePlanInitials
      const facultyFiltered =
        allowedInitials.size > 0
          ? rawBatches.filter((b) => allowedInitials.has((b.faculty_initials || '').trim().toUpperCase()))
          : rawBatches
      const candidateBatches = facultyFiltered.length > 0 ? facultyFiltered : rawBatches
      const dedupedBatches: PracticalBatchInfo[] = []
      const seenBatchCodes = new Set<string>()
      for (const b of candidateBatches) {
        if (!seenBatchCodes.has(b.batch)) {
          seenBatchCodes.add(b.batch)
          dedupedBatches.push(b)
        }
      }

      const normalizedResult: MasterTimetableLabResult = {
        class_division: parsed?.class_division || divisionLabel,
        subject_code: parsed?.subject_code || effectiveCode,
        subject_title: parsed?.subject_title || effectiveTitle,
        subject_short_form: parsed?.subject_short_form || effectiveShort || undefined,
        batches: dedupedBatches,
        faculty_directory: parsed?.faculty_directory || [],
        subject_faculty_initials: parsed?.subject_faculty_initials || [],
        notes: parsed?.notes
      }

      if (targetKey === 'comp1') {
        setMasterComp1Path(storagePath)
        setMasterComp1(normalizedResult)
      } else {
        setMasterComp2Path(storagePath)
        setMasterComp2(normalizedResult)
      }

      toast({
        variant: normalizedResult.batches.length > 0 ? 'success' : 'warning',
        title: `${divisionLabel} Timetable Parsed`,
        description:
          normalizedResult.batches.length > 0
            ? `Found ${normalizedResult.batches.length} batch practical slot(s) (${normalizedResult.batches.map((b) => `Batch ${b.batch}`).join(', ')}).`
            : 'No matching lab batch slots found automatically — you can add Batches A, B, C manually below.'
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: `${divisionLabel} Timetable Failed`,
        description: err instanceof Error ? err.message : 'Could not parse master timetable.'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleUpdateBatch = (
    targetKey: 'comp1' | 'comp2',
    idx: number,
    patch: Partial<PracticalBatchInfo>
  ) => {
    const setter = targetKey === 'comp1' ? setMasterComp1 : setMasterComp2
    const divDefault = targetKey === 'comp1' ? 'TE Comp 1' : 'TE Comp 2'
    setter((prev) => {
      const base: MasterTimetableLabResult = prev || { class_division: divDefault, batches: [] }
      return {
        ...base,
        batches: base.batches.map((b, i) => (i === idx ? { ...b, ...patch } : b))
      }
    })
  }

  const handleAddBatch = (targetKey: 'comp1' | 'comp2') => {
    const setter = targetKey === 'comp1' ? setMasterComp1 : setMasterComp2
    const divDefault = targetKey === 'comp1' ? 'TE Comp 1' : 'TE Comp 2'
    setter((prev) => {
      const base: MasterTimetableLabResult = prev || { class_division: divDefault, batches: [] }
      const used = new Set(base.batches.map((b) => b.batch))
      const nextBatch: 'A' | 'B' | 'C' = !used.has('A') ? 'A' : !used.has('B') ? 'B' : 'C'
      return {
        ...base,
        batches: [
          ...base.batches,
          {
            division: base.class_division || divDefault,
            batch: nextBatch,
            day: 'Tuesday',
            start_time: '2:00 PM',
            end_time: '4:00 PM',
            faculty_initials: '',
            faculty_name: '',
            room: ''
          }
        ]
      }
    })
  }

  const handleRemoveBatch = (targetKey: 'comp1' | 'comp2', idx: number) => {
    const setter = targetKey === 'comp1' ? setMasterComp1 : setMasterComp2
    setter((prev) =>
      prev ? { ...prev, batches: prev.batches.filter((_, i) => i !== idx) } : prev
    )
  }

  const computeBothSchedules = React.useCallback((): {
    rows1: PracticalScheduleRow[]
    rows2: PracticalScheduleRow[]
  } | null => {
    if (!calendarData.commencement_date) {
      toast({
        variant: 'warning',
        title: 'Academic Calendar Required',
        description: 'Upload the Semester Academic Calendar (or copy from Lecture Plan) first.'
      })
      return null
    }
    if (experiments.length === 0) {
      toast({
        variant: 'warning',
        title: 'Lab Experiments Required',
        description: 'Extract or add the List of Experiments from the Lab Syllabus first.'
      })
      return null
    }
    const batches1 = masterComp1?.batches || []
    const batches2 = masterComp2?.batches || []
    if (batches1.length === 0 && batches2.length === 0) {
      toast({
        variant: 'warning',
        title: 'Master Timetable Required',
        description: 'Upload at least one Class Master Timetable (Comp 1 and/or Comp 2) with Batch A, B, C slots.'
      })
      return null
    }

    const rows1 =
      batches1.length > 0
        ? buildBatchWeeklyPracticalSchedule({
            calendar: calendarData,
            batches: batches1,
            experiments,
            classLabel: masterComp1?.class_division || 'TE Comp 1',
            sessionsPerExperiment: sessionsPerExp
          })
        : []
    const rows2 =
      batches2.length > 0
        ? buildBatchWeeklyPracticalSchedule({
            calendar: calendarData,
            batches: batches2,
            experiments,
            classLabel: masterComp2?.class_division || 'TE Comp 2',
            sessionsPerExperiment: sessionsPerExp
          })
        : []

    setScheduleComp1(rows1)
    setScheduleComp2(rows2)
    if (rows1.length > 0 && rows2.length === 0) setActiveDivisionTab('comp1')
    else if (rows2.length > 0 && rows1.length === 0) setActiveDivisionTab('comp2')
    return { rows1, rows2 }
  }, [calendarData, experiments, masterComp1, masterComp2, sessionsPerExp, toast])

  const interleaveSchedulesByWeek = React.useCallback(
    (rows1: PracticalScheduleRow[], rows2: PracticalScheduleRow[]): PracticalScheduleRow[] => {
      const byWeek = new Map<number, PracticalScheduleRow[]>()
      const weekOrder: number[] = []
      const pushRow = (r: PracticalScheduleRow) => {
        if (!byWeek.has(r.sr_no)) {
          byWeek.set(r.sr_no, [])
          weekOrder.push(r.sr_no)
        }
        byWeek.get(r.sr_no)!.push(r)
      }
      for (const r of rows1) pushRow(r)
      for (const r of rows2) pushRow(r)
      weekOrder.sort((a, b) => a - b)
      return weekOrder.flatMap((w) => byWeek.get(w) || [])
    },
    []
  )

  const combinedScheduleRows = React.useMemo(
    () => interleaveSchedulesByWeek(scheduleComp1, scheduleComp2),
    [interleaveSchedulesByWeek, scheduleComp1, scheduleComp2]
  )

  const handleGeneratePracticalSchedules = async () => {
    await handleGenerateAndDownload()
  }

  const getCombinedInstructorNames = (batches: PracticalBatchInfo[]): string => {
    const names = Array.from(
      new Set(
        batches
          .map((b) => (b.faculty_name || '').trim() || (b.faculty_initials || '').trim())
          .filter(Boolean)
      )
    )
    if (names.length > 0) return names.join(' / ')
    return (labInstructorName || displayName || '').trim()
  }

  const buildCombinedDocPayload = (
    rows1Override?: PracticalScheduleRow[],
    rows2Override?: PracticalScheduleRow[]
  ): CourseFileRenderPayload => {
    const batches1 = masterComp1?.batches || []
    const batches2 = masterComp2?.batches || []
    const allBatches = [...batches1, ...batches2]
    const div1 = masterComp1?.class_division || 'TE Comp 1'
    const div2 = masterComp2?.class_division || 'TE Comp 2'
    const combinedDivLabel =
      batches1.length > 0 && batches2.length > 0
        ? `${div1} and ${div2}`
        : batches1.length > 0
          ? div1
          : div2
    const rows = interleaveSchedulesByWeek(
      rows1Override ?? scheduleComp1,
      rows2Override ?? scheduleComp2
    )
    const semMatch = (course.semester || '').match(/(Semester\s+[IVX0-9]+|Sem\s+[IVX0-9]+)/i)
    const semLabel = semMatch ? semMatch[1] : course.semester || ''
    const progBase = labProgram || course.program || 'Bachelor of Engineering'
    const programBracket = [combinedDivLabel, semLabel].filter(Boolean).join(' / ')

    return {
      course,
      facultyName: displayName,
      details: {
        ...existingCourseDetailsRef.current,
        practical_plan: practicalPlanState
      },
      poList,
      psoList,
      performanceIndicators: piList,
      labCos,
      labMappings,
      experiments,
      averageMode: settings.matrix_average_mode,
      practicalDivision: combinedDivLabel,
      practicalInstructorName: getCombinedInstructorNames(allBatches),
      practicalProgramLabel: programBracket ? `${progBase} [${programBracket}]` : progBase,
      practicalSessionPeriod: labSessionPeriod || course.academic_year,
      practicalCourseTitle: labCourseTitle || course.course_title,
      practicalCourseCode: labCourseCode || course.course_code,
      practicalBatches: allBatches.map((b) => ({
        batch: b.batch,
        line: formatBatchDetailsLine(b)
      })),
      practicalScheduleRows: rows.map((r) => ({
        sr_no: String(r.sr_no),
        proposed_week: r.week_label,
        batch_label: r.batch_label,
        practical_conducted: r.conducted_text
      }))
    }
  }

  const handleTemplateSelected = async (template: TemplateRecord) => {
    const { error } = await supabase
      .from('courses')
      .update({ practical_plan_template_id: template.id })
      .eq('id', course.id)
    if (error) {
      toast({ variant: 'error', title: 'Failed to link template', description: error.message })
      return
    }
    setActiveTemplate(template)
    onCourseUpdated({ ...course, practical_plan_template_id: template.id })
  }

  const handleGenerateAndDownload = async () => {
    if (!userId) return
    if (!labCoursePlanText.trim() && labCos.length === 0) {
      toast({
        variant: 'warning',
        title: 'Lab Course Plan Required',
        description: 'Upload the Lab Course Plan first so course metadata and Lab COs are populated.'
      })
      return
    }
    if (experiments.length === 0) {
      toast({ variant: 'warning', title: 'No Experiments', description: 'Add or extract lab experiments first.' })
      return
    }
    if (!calendarData.commencement_date) {
      toast({
        variant: 'warning',
        title: 'Academic Calendar Required',
        description: 'Upload the Semester Academic Calendar (PDF or photo) first.'
      })
      return
    }
    if ((masterComp1?.batches.length || 0) === 0 && (masterComp2?.batches.length || 0) === 0) {
      toast({
        variant: 'warning',
        title: 'Master Timetable Required',
        description: 'Upload at least one Class Master Timetable (Comp 1 and/or Comp 2) before generating.'
      })
      return
    }
    const computed = computeBothSchedules()
    if (!computed) return

    setBusyTask('generate_docx')
    setProgressMsg('Creating Practical Plan Word document (.docx)...')
    try {
      await triggerNow()

      const nextVersion = (versions[0]?.version ?? 0) + 1
      const baseCode = (labCourseCode || course.course_code).replace(/[^a-zA-Z0-9_-]/g, '')
      const payload = buildCombinedDocPayload(computed.rows1, computed.rows2)

      const sampleBytes = await generateSamplePlaceholderTemplate('practical_plan')
      const sampleBuf = sampleBytes.buffer.slice(
        sampleBytes.byteOffset,
        sampleBytes.byteOffset + sampleBytes.byteLength
      ) as ArrayBuffer
      const ctx = buildDocxTemplateContext(payload)
      const docxBytes = fillPlaceholderTemplate(sampleBuf, ctx)

      const filePath = `${userId}/${course.id}/practical_plan_v${nextVersion}.docx`
      const { error: upErr } = await supabase.storage.from('generated').upload(filePath, docxBytes, {
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        upsert: true
      })
      if (upErr) throw upErr

      const { data: docRow, error: docErr } = await supabase
        .from('documents')
        .insert({
          course_id: course.id,
          type: 'practical_plan',
          version: nextVersion,
          file_path: filePath,
          content_json: payload
        })
        .select('*')
        .single()
      if (docErr) throw docErr

      const { data: updatedCourse, error: courseErr } = await supabase
        .from('courses')
        .update({
          practical_plan_done: true,
          status: course.course_plan_done && course.lecture_plan_done ? 'completed' : 'in_progress'
        })
        .eq('id', course.id)
        .select('*')
        .single()
      if (courseErr) throw courseErr

      setVersions((prev) => [docRow as DocumentRecord, ...prev])
      onCourseUpdated(updatedCourse as CourseRecord)

      const saveRes = await window.electronApi.saveDocxDialog(
        `${baseCode}_Practical_Plan_v${nextVersion}.docx`,
        docxBytes
      )

      toast({
        variant: 'success',
        title: `Practical Plan v${nextVersion} Generated & Saved`,
        description: saveRes.saved
          ? `Saved to ${saveRes.filePath}`
          : 'Saved to cloud version history. Use "Save Practical Plan (.docx)" below to save to disk.'
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Document Generation Failed',
        description: err instanceof Error ? err.message : 'Unknown error generating .docx'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const latestGeneratedDoc = versions[0] || null

  const handleSaveLatestPracticalPlan = async () => {
    if (!latestGeneratedDoc) return
    setBusyTask('download_practical_plan')
    setProgressMsg('Downloading saved Practical Plan (.docx)...')
    try {
      const { data: blob, error } = await supabase.storage
        .from('generated')
        .download(latestGeneratedDoc.file_path)
      if (error || !blob) throw error || new Error('Could not download generated document.')
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const baseCode = (labCourseCode || course.course_code).replace(/[^a-zA-Z0-9_-]/g, '')
      const saveRes = await window.electronApi.saveDocxDialog(
        `${baseCode}_Practical_Plan_v${latestGeneratedDoc.version}.docx`,
        bytes
      )
      if (saveRes.saved) {
        toast({
          variant: 'success',
          title: 'Practical Plan Saved',
          description: `Saved to ${saveRes.filePath}`
        })
      }
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Save Failed',
        description: err instanceof Error ? err.message : 'Unknown error saving .docx'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-8">
      <StickyWorkflowBar
        busy={!!busyTask}
        onPreview={() => setPreviewOpen(true)}
        onGenerate={() => void handleGenerateAndDownload()}
        steps={[
          {
            id: 'pp-step-course-plan',
            label: '1. Lab Course Plan & Syllabus',
            done: Boolean((labCoursePlanText.trim() || labCos.length > 0) && labSyllabusText.trim().length >= 20)
          },
          {
            id: 'pp-step-calendar',
            label: '2. Academic Calendar',
            done: Boolean(calendarData.commencement_date)
          },
          {
            id: 'pp-step-timetable',
            label: '3. Master Timetables',
            done: Boolean((masterComp1?.batches.length || 0) > 0 || (masterComp2?.batches.length || 0) > 0)
          },
          { id: 'pp-step-experiments', label: '4. Experiments', done: experiments.length > 0 },
          {
            id: 'pp-step-schedule',
            label: '5. Schedule & Export',
            done: scheduleComp1.length > 0 || scheduleComp2.length > 0
          }
        ]}
      />

      {progressMsg && (
        <div className="sticky top-[108px] z-20 flex items-center gap-2.5 rounded-xl border border-slate-200/95 border-l-[3px] border-l-primary bg-white/95 px-4 py-3 text-sm font-medium text-slate-800 shadow-card backdrop-blur-sm">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>{progressMsg}</span>
        </div>
      )}

      {/* 1. Lab Course Plan & Lab Syllabus */}
      <Card id="pp-step-course-plan" className="scroll-mt-32 overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <span className="step-pill">01</span>
                <FileText className="h-4 w-4 text-primary" />
                Lab Course Plan & Syllabus
                {labCoursePlanFilePath && (
                  <Badge variant="success" className="ml-1 text-[10px]">
                    <CheckCircle2 className="mr-1 h-3 w-3" /> Course Plan Loaded
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="mt-1">
                Upload the Lab Course Plan (.pdf / .docx) to auto-extract course metadata & Lab COs,
                then upload or paste the Lab Syllabus for the List of Experiments.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={labCoursePlanFileRef}
                type="file"
                accept=".pdf,.docx,.txt"
                className="hidden"
                onChange={(e) => void handleUploadLabCoursePlan(e)}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!!busyTask}
                onClick={() => labCoursePlanFileRef.current?.click()}
              >
                {busyTask === 'lab_course_plan' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Upload Lab Course Plan
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label className="text-[11px] text-slate-600">Session Period</Label>
              <Input
                value={labSessionPeriod}
                onChange={(e) => setLabSessionPeriod(e.target.value)}
                placeholder="e.g. 2026-27 Odd Sem"
                className="h-8 bg-white text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-slate-600">Department</Label>
              <Input
                value={labDepartment}
                onChange={(e) => setLabDepartment(e.target.value)}
                placeholder="e.g. Computer Engineering"
                className="h-8 bg-white text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-slate-600">Program</Label>
              <Input
                value={labProgram}
                onChange={(e) => setLabProgram(e.target.value)}
                placeholder="e.g. Bachelor of Engineering"
                className="h-8 bg-white text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-slate-600">Primary Instructor</Label>
              <Input
                value={labInstructorName}
                onChange={(e) => setLabInstructorName(e.target.value)}
                placeholder="e.g. Asst. Prof. Amey Kerkar"
                className="h-8 bg-white text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-slate-600">Lab Course Code</Label>
              <Input
                value={labCourseCode}
                onChange={(e) => setLabCourseCode(e.target.value)}
                placeholder="e.g. CMP-305"
                className="h-8 bg-white font-mono text-xs"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-[11px] text-slate-600">Lab Course Title</Label>
              <Input
                value={labCourseTitle}
                onChange={(e) => setLabCourseTitle(e.target.value)}
                placeholder="e.g. Artificial Intelligence Lab"
                className="h-8 bg-white text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-slate-600">Timetable Short Form</Label>
              <Input
                value={labShortForm}
                onChange={(e) => setLabShortForm(e.target.value)}
                placeholder="e.g. AI LAB or AI (P)"
                className="h-8 bg-white font-mono text-xs"
              />
            </div>
          </div>

          <div id="pp-step-syllabus" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <FlaskConical className="h-3.5 w-3.5 text-primary" />
                Lab Syllabus & Experiment List
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs">
                  <Label>Lab Weeks:</Label>
                  <Input
                    type="number"
                    min={1}
                    max={24}
                    value={totalWeeks}
                    onChange={(e) => setTotalWeeks(Number(e.target.value) || 12)}
                    className="tabular-nums h-8 w-16 text-xs"
                  />
                </div>
                <input
                  ref={labFileRef}
                  type="file"
                  accept=".pdf,.docx,.txt"
                  className="hidden"
                  onChange={(e) => void handleUploadLabSyllabus(e)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!!busyTask}
                  onClick={() => labFileRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Lab Syllabus (PDF / DOCX)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!!busyTask || labSyllabusText.trim().length < 20}
                  onClick={() => void handleExtractLabPlan()}
                >
                  {busyTask === 'extract_lab' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {experiments.length > 0 ? 'Regenerate Lab Plan' : 'Extract Lab COs & Experiments'}
                </Button>
              </div>
            </div>
            <Textarea
              value={labSyllabusText}
              onChange={(e) => setLabSyllabusText(e.target.value)}
              placeholder="Paste practical/laboratory syllabus including Lab Course Outcomes (if listed) and experiment titles/aims..."
              className="min-h-[120px] text-[13px] leading-relaxed"
            />
          </div>
        </CardContent>
      </Card>

      {/* 2. Semester Academic Calendar (PDF or Photo) */}
      <Card id="pp-step-calendar" className="scroll-mt-32 overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <span className="step-pill">02</span>
                <Calendar className="h-4 w-4 text-primary" />
                Semester Academic Calendar (PDF or Photo)
                {calendarData.commencement_date && (
                  <Badge variant="success" className="ml-1 text-[10px]">
                    <CheckCircle2 className="mr-1 h-3 w-3" /> Loaded
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="mt-1">
                Extracts teaching weeks (W1–W19), public holidays, vacations, and ISA/exam dates to
                automatically shift affected batch practicals.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {lectureCalendarData?.commencement_date && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!!busyTask}
                  onClick={handleCopyLectureCalendar}
                >
                  <CalendarCheck2 className="h-3.5 w-3.5" />
                  Copy from Lecture Plan Calendar
                </Button>
              )}
              <input
                ref={calendarFileRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => void handleUploadCalendar(e)}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!!busyTask}
                onClick={() => calendarFileRef.current?.click()}
              >
                {busyTask === 'practical_calendar' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Upload Calendar (PDF / Photo)
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          {!calendarData.commencement_date ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-6 text-center text-xs text-slate-500">
              Upload the Semester Academic Calendar (PDF or image) or copy it from the Lecture Plan
              tab.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="secondary">
                Commencement: {calendarData.commencement_date}
              </Badge>
              <Badge variant="secondary">
                Term End: {calendarData.end_date || 'N/A'}
              </Badge>
              <Badge variant="outline">
                {calendarData.holidays.length} Holiday(s) / Events
              </Badge>
              <Badge variant="outline">
                {calendarData.exam_periods.length} ISA / Exam Window(s)
              </Badge>
              <Badge variant="outline">
                Saturdays: {calendarData.saturday_policy === 'first_third_off' ? '1st & 3rd Off' : calendarData.saturday_policy}
              </Badge>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Practical Batch Slots (Manual Entry for Comp 1 & Comp 2) */}
      <Card id="pp-step-timetable" className="scroll-mt-32 overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <span className="step-pill">03</span>
                <Building2 className="h-4 w-4 text-primary" />
                Practical Slots (Comp 1 & Comp 2)
                <Badge variant="outline" className="ml-1 tabular-nums text-[11px]">
                  {(masterComp1?.batches.length || 0) + (masterComp2?.batches.length || 0)}
                </Badge>
              </CardTitle>
              <CardDescription className="mt-1">
                Enter the practical slots for TE Comp 1 and TE Comp 2 (Class, Batch, Day, Time, and
                Faculty Abbreviation).
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(masterComp1?.batches.length || 0) === 0 &&
                (masterComp2?.batches.length || 0) === 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const makeDefaultBatches = (div: string): PracticalBatchInfo[] =>
                        (['A', 'B', 'C'] as const).map((batch) => ({
                          division: div,
                          batch,
                          day: 'Tuesday',
                          start_time: '2:00 PM',
                          end_time: '4:00 PM',
                          faculty_initials: '',
                          faculty_name: '',
                          room: ''
                        }))
                      setMasterComp1({
                        class_division: 'TE Comp 1',
                        batches: makeDefaultBatches('TE Comp 1')
                      })
                      setMasterComp2({
                        class_division: 'TE Comp 2',
                        batches: makeDefaultBatches('TE Comp 2')
                      })
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Comp 1 & Comp 2 (A, B, C)
                  </Button>
                )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleAddBatch(activeDivisionTab)}
              >
                <Plus className="h-3.5 w-3.5" /> Add Slot
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-5">
          {(() => {
            const combinedRows: Array<{
              divKey: 'comp1' | 'comp2'
              idx: number
              batch: PracticalBatchInfo
            }> = [
              ...(masterComp1?.batches || []).map((batch, idx) => ({
                divKey: 'comp1' as const,
                idx,
                batch
              })),
              ...(masterComp2?.batches || []).map((batch, idx) => ({
                divKey: 'comp2' as const,
                idx,
                batch
              }))
            ]

            if (combinedRows.length === 0) {
              return (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center text-xs text-slate-500">
                  No practical slots entered yet. Click{' '}
                  <strong>&quot;Add Comp 1 &amp; Comp 2 (A, B, C)&quot;</strong> or{' '}
                  <strong>&quot;+ Add Slot&quot;</strong> to enter day, time, faculty
                  abbreviation, and class.
                </p>
              )
            }

            const moveRowClass = (
              fromKey: 'comp1' | 'comp2',
              fromIdx: number,
              toKey: 'comp1' | 'comp2',
              row: PracticalBatchInfo
            ) => {
              if (fromKey === toKey) return
              const nextDiv = toKey === 'comp1' ? 'TE Comp 1' : 'TE Comp 2'
              const fromSetter = fromKey === 'comp1' ? setMasterComp1 : setMasterComp2
              const toSetter = toKey === 'comp1' ? setMasterComp1 : setMasterComp2
              fromSetter((prev) =>
                prev ? { ...prev, batches: prev.batches.filter((_, i) => i !== fromIdx) } : prev
              )
              toSetter((prev) => {
                const base: MasterTimetableLabResult = prev || {
                  class_division: nextDiv,
                  batches: []
                }
                return {
                  ...base,
                  batches: [...base.batches, { ...row, division: nextDiv }]
                }
              })
            }

            return (
              <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full border-collapse text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="border-b border-r border-slate-200 px-2.5 py-2 text-left">
                        Class
                      </th>
                      <th className="border-b border-r border-slate-200 px-2.5 py-2 text-left">
                        Batch
                      </th>
                      <th className="border-b border-r border-slate-200 px-2.5 py-2 text-left">
                        Day
                      </th>
                      <th className="border-b border-r border-slate-200 px-2.5 py-2 text-left">
                        Start Time
                      </th>
                      <th className="border-b border-r border-slate-200 px-2.5 py-2 text-left">
                        End Time
                      </th>
                      <th className="border-b border-r border-slate-200 px-2.5 py-2 text-left">
                        Faculty Abbr.
                      </th>
                      <th className="border-b border-r border-slate-200 px-2.5 py-2 text-left">
                        Faculty Name
                      </th>
                      <th className="border-b border-r border-slate-200 px-2.5 py-2 text-left">
                        Room
                      </th>
                      <th className="border-b border-slate-200 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {combinedRows.map(({ divKey, idx, batch: b }) => (
                      <tr key={`slot-${divKey}-${idx}`} className="hover:bg-slate-50/70">
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <select
                            value={divKey}
                            onChange={(e) =>
                              moveRowClass(
                                divKey,
                                idx,
                                e.target.value as 'comp1' | 'comp2',
                                b
                              )
                            }
                            className="h-8 w-28 rounded border border-slate-200 bg-white px-2 text-xs font-semibold"
                          >
                            <option value="comp1">TE Comp 1</option>
                            <option value="comp2">TE Comp 2</option>
                          </select>
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <select
                            value={b.batch}
                            onChange={(e) =>
                              handleUpdateBatch(divKey, idx, {
                                batch: e.target.value as 'A' | 'B' | 'C'
                              })
                            }
                            className="h-8 w-24 rounded border border-slate-200 bg-white px-2 font-mono text-xs font-semibold"
                          >
                            <option value="A">Batch A</option>
                            <option value="B">Batch B</option>
                            <option value="C">Batch C</option>
                          </select>
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <select
                            value={b.day}
                            onChange={(e) =>
                              handleUpdateBatch(divKey, idx, {
                                day: e.target.value as PracticalBatchInfo['day']
                              })
                            }
                            className="h-8 w-28 rounded border border-slate-200 bg-white px-1.5 text-xs"
                          >
                            {[
                              'Monday',
                              'Tuesday',
                              'Wednesday',
                              'Thursday',
                              'Friday',
                              'Saturday'
                            ].map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            value={b.start_time}
                            onChange={(e) =>
                              handleUpdateBatch(divKey, idx, { start_time: e.target.value })
                            }
                            placeholder="2:00 PM"
                            className="h-8 w-24 font-mono text-xs"
                          />
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            value={b.end_time}
                            onChange={(e) =>
                              handleUpdateBatch(divKey, idx, { end_time: e.target.value })
                            }
                            placeholder="4:00 PM"
                            className="h-8 w-24 font-mono text-xs"
                          />
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            value={b.faculty_initials}
                            onChange={(e) =>
                              handleUpdateBatch(divKey, idx, {
                                faculty_initials: e.target.value.toUpperCase()
                              })
                            }
                            placeholder="AK"
                            className="h-8 w-20 font-mono text-xs uppercase"
                          />
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            value={b.faculty_name || ''}
                            onChange={(e) =>
                              handleUpdateBatch(divKey, idx, { faculty_name: e.target.value })
                            }
                            placeholder="Optional full name"
                            className="h-8 min-w-[140px] text-xs"
                          />
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            value={b.room || ''}
                            onChange={(e) =>
                              handleUpdateBatch(divKey, idx, { room: e.target.value })
                            }
                            placeholder="C5"
                            className="h-8 w-20 font-mono text-xs"
                          />
                        </td>
                        <td className="border-b border-slate-200/80 p-1 text-center">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-slate-400 hover:bg-red-50 hover:text-destructive"
                            title="Remove slot"
                            onClick={() => handleRemoveBatch(divKey, idx)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          })()}
        </CardContent>
      </Card>

      {/* 4. List of Experiments (Expt No. | TITLE | CO) */}
      <Card id="pp-step-experiments" className="scroll-mt-32 overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <span className="step-pill">04</span>
                List of Experiments
                <Badge variant="outline" className="ml-1 tabular-nums text-[11px]">
                  {experiments.length}
                </Badge>
              </CardTitle>
              <CardDescription className="mt-1">
                Review or edit the experiment list (Expt No., Title, and mapped COs) matching the
                Practical Plan format.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditedLab(true)
                  setExperiments((prev) => [
                    ...prev,
                    {
                      exp_no: prev.length + 1,
                      week_no: prev.length + 1,
                      planned_date: '',
                      title: '',
                      aim: '',
                      tools_software: '',
                      expected_outcome: '',
                      co_codes: [labCos[0]?.co_code || 'CO1']
                    }
                  ])
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add Experiment
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-5">
          {experiments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center text-xs text-slate-500">
              Extract experiments from the Lab Syllabus in Step 01 or add rows manually.
            </p>
          ) : (
            <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="w-20 border-b border-r border-slate-200 px-3 py-2.5 text-center">
                      Expt No.
                    </th>
                    <th className="border-b border-r border-slate-200 px-3 py-2.5 text-left">
                      TITLE
                    </th>
                    <th className="w-40 border-b border-r border-slate-200 px-3 py-2.5 text-center">
                      CO
                    </th>
                    <th className="w-12 border-b border-slate-200 px-2 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {experiments.map((exp, idx) => (
                    <tr key={`exp-${idx}`} className="transition-colors hover:bg-slate-50/70">
                      <td className="tabular-nums border-b border-r border-slate-200/80 px-3 py-1.5 text-center font-mono font-semibold text-slate-600">
                        {exp.exp_no}
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={exp.title}
                          onChange={(e) => {
                            setEditedLab(true)
                            setExperiments((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, title: e.target.value } : item
                              )
                            )
                          }}
                          placeholder="Experiment Title"
                          className="table-cell-input h-8 w-full text-xs font-medium"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={(exp.co_codes || []).join(', ')}
                          onChange={(e) => {
                            setEditedLab(true)
                            const co_codes = e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                            setExperiments((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, co_codes } : item))
                            )
                          }}
                          placeholder="CMP305.1"
                          className="table-cell-input h-8 w-full text-center font-mono text-xs"
                        />
                      </td>
                      <td className="border-b border-slate-200/80 p-1 text-center">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-slate-400 hover:bg-red-50 hover:text-destructive"
                          onClick={() => {
                            setEditedLab(true)
                            setExperiments((prev) =>
                              prev
                                .filter((_, i) => i !== idx)
                                .map((item, i) => ({ ...item, exp_no: i + 1 }))
                            )
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 5. Weekly Batch Schedule (Comp 1 & Comp 2 Combined) */}
      <Card id="pp-step-schedule" className="scroll-mt-32 overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <span className="step-pill">05</span>
                <Clock className="h-4 w-4 text-primary" />
                Practical Schedule (Comp 1 & Comp 2)
              </CardTitle>
              <CardDescription className="mt-1">
                Generates the unified weekly schedule for both TE Comp 1 and TE Comp 2 (Batches A,
                B, C) using the Academic Calendar and Master Timetables.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <Label>Sessions / Expt:</Label>
                <select
                  value={sessionsPerExp}
                  onChange={(e) => setSessionsPerExp(Number(e.target.value) as 0 | 1 | 2)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                >
                  <option value={0}>Auto</option>
                  <option value={1}>1 week / exp</option>
                  <option value={2}>2 weeks / exp</option>
                </select>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={!!busyTask}
                onClick={() => void handleGeneratePracticalSchedules()}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate Practical Schedule
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          {(() => {
            const allBatches = [...(masterComp1?.batches || []), ...(masterComp2?.batches || [])]
            const activeRows = combinedScheduleRows

            if (activeRows.length === 0) {
              return (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center text-xs text-slate-500">
                  Click &quot;Generate Practical Schedule&quot; after uploading the Lab Course Plan,
                  Lab Syllabus, Academic Calendar, and Master Timetables of both classes.
                </p>
              )
            }

            const weekGroupSpans = activeRows.map((row, idx) => {
              const prevSame =
                idx > 0 &&
                activeRows[idx - 1].sr_no === row.sr_no &&
                activeRows[idx - 1].week_label === row.week_label
              if (prevSame) return 0
              let span = 1
              while (
                idx + span < activeRows.length &&
                activeRows[idx + span].sr_no === row.sr_no &&
                activeRows[idx + span].week_label === row.week_label
              ) {
                span += 1
              }
              return span
            })

            const comp1Div = masterComp1?.class_division || 'TE Comp 1'

            return (
              <div className="space-y-3">
                {allBatches.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs">
                    <div className="mb-1 font-semibold text-slate-800">Batch Details:</div>
                    <div className="space-y-0.5 font-mono text-[11px] text-slate-700">
                      {allBatches.map((b, i) => (
                        <div key={`bd-${i}`}>{formatBatchDetailsLine(b)}</div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="border-b border-r border-slate-200 px-3 py-2 text-center">
                          Sr. No.
                        </th>
                        <th className="border-b border-r border-slate-200 px-3 py-2 text-center">
                          Proposed Week
                        </th>
                        <th className="border-b border-r border-slate-200 px-3 py-2 text-center">
                          Batch
                        </th>
                        <th className="border-b border-slate-200 px-3 py-2 text-left">
                          Practical to be conducted
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeRows.map((row, idx) => {
                        const span = weekGroupSpans[idx]
                        const isComp1Row = row.division === comp1Div
                        return (
                          <tr key={`pr-row-${idx}`} className="hover:bg-slate-50/70">
                            {span > 0 && (
                              <td
                                rowSpan={span}
                                className="tabular-nums border-b border-r border-slate-200 px-3 py-2 text-center align-middle font-mono font-semibold text-slate-700"
                              >
                                {row.sr_no}
                              </td>
                            )}
                            {span > 0 && (
                              <td
                                rowSpan={span}
                                className="border-b border-r border-slate-200 px-3 py-2 text-center align-middle font-medium text-slate-800"
                              >
                                {row.week_label}
                              </td>
                            )}
                            <td className="border-b border-r border-slate-200 px-3 py-2 text-center font-mono font-semibold text-slate-700">
                              {row.batch_label}
                            </td>
                            <td className="border-b border-slate-200 p-1">
                              <Input
                                value={row.conducted_text}
                                onChange={(e) => {
                                  const val = e.target.value
                                  const setter = isComp1Row ? setScheduleComp1 : setScheduleComp2
                                  setter((prev) =>
                                    prev.map((item) =>
                                      item.sr_no === row.sr_no &&
                                      item.batch_label === row.batch_label
                                        ? { ...item, conducted_text: val }
                                        : item
                                    )
                                  )
                                }}
                                className="table-cell-input h-7 w-full text-xs"
                              />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })()}
        </CardContent>
      </Card>

      {/* Footer Actions & Version History */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/95 bg-white p-5 shadow-card">
        <div className="flex items-center gap-2 text-sm">
          {course.practical_plan_done ? (
            <Badge variant="success" className="gap-1.5 px-2.5 py-1">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Practical / Lab Plan Completed
            </Badge>
          ) : (
            <span className="text-slate-600">
              Review Lab COs, CO–PO matrix, and experiment allocations before generating{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">
                .docx
              </code>
              .
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="button" variant="outline" onClick={() => setPreviewOpen(true)}>
            <Eye className="h-4 w-4" />
            Preview Practical Plan
          </Button>
          <Button
            type="button"
            disabled={!!busyTask}
            onClick={() => void handleGenerateAndDownload()}
          >
            {busyTask === 'generate_docx' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="h-4 w-4" />
            )}
            Generate Practical Plan (.docx)
          </Button>
        </div>
      </div>

      <VersionHistory
        courseId={course.id}
        courseCode={course.course_code}
        documentType="practical_plan"
        versions={versions}
        onVersionDeleted={(id) => setVersions((prev) => prev.filter((v) => v.id !== id))}
      />

      {latestGeneratedDoc && (
        <div className="flex flex-wrap items-center justify-end gap-3 rounded-xl border border-slate-200/95 bg-white p-4 shadow-card">
          <Button
            type="button"
            variant="outline"
            disabled={!!busyTask}
            onClick={() => void handleSaveLatestPracticalPlan()}
          >
            {busyTask === 'download_practical_plan' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="h-4 w-4" />
            )}
            Save Practical Plan (v{latestGeneratedDoc.version} .docx)
          </Button>
        </div>
      )}

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              Practical Plan Preview — {labCourseCode || course.course_code} ({experiments.length}{' '}
              Experiments)
            </DialogTitle>
            <DialogDescription>
              Template: <strong>{activeTemplate?.name || 'Built-in Sample Practical Plan Format'}</strong>
            </DialogDescription>
          </DialogHeader>
          {(() => {
            const batches1 = masterComp1?.batches || []
            const batches2 = masterComp2?.batches || []
            const allBatches = [...batches1, ...batches2]
            const activeRows = combinedScheduleRows
            const div1 = masterComp1?.class_division || 'TE Comp 1'
            const div2 = masterComp2?.class_division || 'TE Comp 2'
            const divLabel =
              batches1.length > 0 && batches2.length > 0
                ? `${div1} and ${div2}`
                : batches1.length > 0
                  ? div1
                  : div2
            const instructorCombined = getCombinedInstructorNames(allBatches)
            const weekSpans = activeRows.map((row, idx) => {
              const prevSame =
                idx > 0 &&
                activeRows[idx - 1].sr_no === row.sr_no &&
                activeRows[idx - 1].week_label === row.week_label
              if (prevSame) return 0
              let span = 1
              while (
                idx + span < activeRows.length &&
                activeRows[idx + span].sr_no === row.sr_no &&
                activeRows[idx + span].week_label === row.week_label
              ) {
                span += 1
              }
              return span
            })

            return (
              <div className="max-h-[65vh] space-y-4 overflow-y-auto rounded-lg border border-slate-200 bg-white p-5 font-serif text-xs text-slate-900">
                <div className="border-2 border-slate-900 px-4 py-3 text-center">
                  <div className="text-base font-bold">
                    Practical Plan ({labSessionPeriod || course.academic_year})
                  </div>
                  <div className="text-sm font-bold">
                    Department of {labDepartment || course.department}
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  <div>
                    <strong>Name of Instructor:</strong> {instructorCombined || displayName}
                  </div>
                  <div>
                    <strong>Program:</strong> {labProgram || course.program} [{divLabel} /{' '}
                    {course.semester}]
                  </div>
                  <div>
                    <strong>Course Name:</strong> {labCourseTitle || course.course_title} [
                    {labCourseCode || course.course_code}]
                  </div>
                </div>

                <div>
                  <h4 className="mb-1.5 font-bold underline">List of Experiments:</h4>
                  <table className="w-full border-collapse border border-slate-400">
                    <thead>
                      <tr className="bg-slate-100">
                        <th className="w-16 border border-slate-400 px-2 py-1.5 text-center">
                          Expt No.
                        </th>
                        <th className="border border-slate-400 px-2 py-1.5 text-left">TITLE</th>
                        <th className="w-28 border border-slate-400 px-2 py-1.5 text-center">CO</th>
                      </tr>
                    </thead>
                    <tbody>
                      {experiments.map((exp) => (
                        <tr key={`prev-exp-${exp.exp_no}`}>
                          <td className="border border-slate-400 px-2 py-1 text-center">
                            {exp.exp_no}
                          </td>
                          <td className="border border-slate-400 px-2 py-1">{exp.title}</td>
                          <td className="border border-slate-400 px-2 py-1 text-center">
                            {(exp.co_codes || []).join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <h4 className="mb-1 font-bold underline">Batch Details:</h4>
                  {allBatches.length === 0 ? (
                    <p className="italic text-slate-500">
                      No batches extracted for {divLabel}.
                    </p>
                  ) : (
                    <div className="space-y-0.5">
                      {allBatches.map((b, i) => (
                        <div key={`prev-b-${i}`}>{formatBatchDetailsLine(b)}</div>
                      ))}
                    </div>
                  )}
                </div>

                {activeRows.length > 0 && (
                  <table className="w-full border-collapse border border-slate-400">
                    <thead>
                      <tr className="bg-slate-100">
                        <th className="w-14 border border-slate-400 px-2 py-1.5 text-center">
                          Sr. No.
                        </th>
                        <th className="w-40 border border-slate-400 px-2 py-1.5 text-center">
                          Proposed Week
                        </th>
                        <th className="w-16 border border-slate-400 px-2 py-1.5 text-center">
                          Batch
                        </th>
                        <th className="border border-slate-400 px-2 py-1.5 text-left">
                          Practical to be conducted
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeRows.map((row, idx) => {
                        const span = weekSpans[idx]
                        return (
                          <tr key={`prev-pr-${idx}`}>
                            {span > 0 && (
                              <td
                                rowSpan={span}
                                className="border border-slate-400 px-2 py-1 text-center align-middle font-semibold"
                              >
                                {row.sr_no}
                              </td>
                            )}
                            {span > 0 && (
                              <td
                                rowSpan={span}
                                className="border border-slate-400 px-2 py-1 text-center align-middle"
                              >
                                {row.week_label}
                              </td>
                            )}
                            <td className="border border-slate-400 px-2 py-1 text-center font-semibold">
                              {row.batch_label}
                            </td>
                            <td className="border border-slate-400 px-2 py-1">
                              {row.conducted_text}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}

                <div className="grid grid-cols-3 pt-8 text-xs font-bold">
                  <div className="text-left">Instructor In-Charge</div>
                  <div className="text-center">Laboratory Incharge</div>
                  <div className="text-right">Head of the Department</div>
                </div>
              </div>
            )
          })()}
        </DialogContent>
      </Dialog>

      {ConfirmModal}
    </div>
  )
}
