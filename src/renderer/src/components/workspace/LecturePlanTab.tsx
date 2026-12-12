import * as React from 'react'
import { useAuth } from '@/lib/auth-context'
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Eye,
  FileDown,
  Filter,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload
} from 'lucide-react'
import { useSupabaseClient } from '@/lib/supabase'
import { invokeAiTask } from '@/lib/ai-client'
import { extractDocumentInput } from '@/lib/extractors/docx'
import {
  DEFAULT_COURSE_PLAN_INSTITUTION,
  DEFAULT_HOD_LABEL
} from '@/lib/course-plan-defaults'
import {
  inferTargetClassFromCourse,
  mergeAcademicCalendarResults,
  parseAcademicCalendarText,
  type TargetClassLevel
} from '@/lib/scheduling/academic-calendar-parser'
import {
  allocateSyllabusToSlots,
  computeTeachingDates,
  formatProposedDate,
  toRomanUnitLabel
} from '@/lib/scheduling/lecture-scheduler'
import {
  filterLectureSlotsForTarget,
  isPracticalOrLabSlot
} from '@/lib/scheduling/timetable-filter'
import { parseTimetableFromPdfItems } from '@/lib/scheduling/pdf-timetable-parser'
import { generateCourseFileDocx } from '@/lib/templates/generate'
import {
  buildDocxTemplateContext,
  type CourseFileRenderPayload
} from '@/lib/templates/data-builder'
import { fillPlaceholderTemplate } from '@/lib/templates/filler-tags'
import { generateSamplePlaceholderTemplate } from '@/lib/templates/samples'
import { useAutosave } from '@/hooks/useAutosave'
import {
  formatCoCodeForCourse,
  normalizeCourseOutcomes,
  replaceGenericCoTokensInText
} from '@shared/co-code-utils'
import {
  CalendarJsonSchema,
  EnrichLecturePlanOutputSchema,
  TimetableJsonSchema
} from '@shared/schemas'
import type {
  CalendarJson,
  CalendarSaturdayOverride,
  CourseOutcome,
  CourseRecord,
  DocumentRecord,
  ExtractedCourseDetails,
  LecturePlanRow,
  ScheduleConfig,
  TemplateRecord,
  TimetableJson,
  UserSettings
} from '@shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { StickyWorkflowBar } from './StickyWorkflowBar'
import { TemplatePanel } from './TemplatePanel'
import { VersionHistory } from './VersionHistory'

interface LecturePlanTabProps {
  course: CourseRecord
  settings: UserSettings
  onCourseUpdated: (updated: CourseRecord) => void
  onAutosaveStatusChange?: (status: 'idle' | 'saving' | 'saved' | 'error') => void
}

const DEFAULT_CALENDAR: CalendarJson = {
  commencement_date: '',
  end_date: '',
  working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  saturday_policy: 'first_third_off',
  holidays: [],
  exam_periods: [],
  saturday_overrides: [],
  notes: ''
}

const DEFAULT_TIMETABLE: TimetableJson = {
  course_slots: [],
  notes: ''
}

const DEFAULT_SCHEDULE_CONFIG: ScheduleConfig = {
  test_slots_count: 0,
  revision_slots_count: 0,
  buffer_slots_count: 0
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const OVERRIDE_WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const

function inferSubjectShortForm(courseTitle: string, courseCode: string): string {
  const words = courseTitle
    .replace(/\b(?:using|and|of|in|for|the|to|lab|laboratory)\b/gi, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (words.length >= 2) {
    return words.map((w) => w[0].toUpperCase()).join('')
  }
  return courseCode.trim()
}

function recountLectureNumbers(rows: LecturePlanRow[]): LecturePlanRow[] {
  let seq = 0
  return rows.map((r) => {
    const isEvent = Boolean(r.is_event)
    if (isEvent) {
      return { ...r, lecture_no: 0, is_event: true, is_buffer: true }
    }
    seq += 1
    return { ...r, lecture_no: seq, is_event: false }
  })
}

function formatPreviewRowDate(row: LecturePlanRow): string {
  const raw = (row.planned_date || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return formatProposedDate(raw, row.event_end_date?.trim())
  }
  return raw
}

export function LecturePlanTab({
  course,
  settings,
  onCourseUpdated,
  onAutosaveStatusChange
}: LecturePlanTabProps) {
  const supabase = useSupabaseClient()
  const { userId, displayName } = useAuth()
  const { toast } = useToast()
  const { confirm, ConfirmModal } = useConfirmDialog()

  const [loading, setLoading] = React.useState(true)
  const [calendarFilePath, setCalendarFilePath] = React.useState<string | null>(null)
  const [timetableFilePath, setTimetableFilePath] = React.useState<string | null>(null)
  const [calendar, setCalendar] = React.useState<CalendarJson>(DEFAULT_CALENDAR)
  const [timetable, setTimetable] = React.useState<TimetableJson>(DEFAULT_TIMETABLE)
  const [scheduleConfig, setScheduleConfig] = React.useState<ScheduleConfig>(DEFAULT_SCHEDULE_CONFIG)
  const [planRows, setPlanRows] = React.useState<LecturePlanRow[]>([])

  // Mandatory identifiers for Lecture Plan & Timetable filtering
  const [targetClassOverride, setTargetClassOverride] = React.useState<TargetClassLevel | 'Auto'>(
    'Auto'
  )
  const [courseCodeInput, setCourseCodeInput] = React.useState(course.course_code || '')
  const [subjectNameInput, setSubjectNameInput] = React.useState(course.course_title || '')
  const [subjectShortForm, setSubjectShortForm] = React.useState('')
  const [divisionLabel, setDivisionLabel] = React.useState(() => {
    const p = (course.program || '').trim()
    return p && !/^b\.?e\.?\s*\/?\s*b\.?tech$/i.test(p) ? p : ''
  })
  const [identityValidationActive, setIdentityValidationActive] = React.useState(false)

  // Tab 1 Syllabus Copy, Units & COs loaded automatically
  const [syllabusText, setSyllabusText] = React.useState('')
  const [details, setDetails] = React.useState<ExtractedCourseDetails>({
    units: [],
    textbooks: [],
    references: []
  })
  const [cos, setCos] = React.useState<CourseOutcome[]>([])

  const [activeTemplate, setActiveTemplate] = React.useState<TemplateRecord | null>(null)
  const [versions, setVersions] = React.useState<DocumentRecord[]>([])
  const [previewOpen, setPreviewOpen] = React.useState(false)
  const [editedPlan, setEditedPlan] = React.useState(false)
  const [progressMsg, setProgressMsg] = React.useState<string | null>(null)
  const [busyTask, setBusyTask] = React.useState<string | null>(null)

  const calendarFileRef = React.useRef<HTMLInputElement>(null)
  const timetableFileRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      try {
        const [lecRes, inputsRes, cosRes, docsRes] = await Promise.all([
          supabase.from('lecture_inputs').select('*').eq('course_id', course.id).maybeSingle(),
          supabase.from('course_inputs').select('*').eq('course_id', course.id).maybeSingle(),
          supabase
            .from('course_outcomes')
            .select('*')
            .eq('course_id', course.id)
            .order('sort_order', { ascending: true }),
          supabase
            .from('documents')
            .select('*')
            .eq('course_id', course.id)
            .eq('type', 'lecture_plan')
            .order('version', { ascending: false })
        ])

        if (!active) return
        let loadedTimetable: Partial<TimetableJson> = {}
        if (lecRes.data) {
          setCalendarFilePath(lecRes.data.academic_calendar_file_path || null)
          setTimetableFilePath(lecRes.data.timetable_file_path || null)
          if (lecRes.data.calendar_json && lecRes.data.calendar_json.commencement_date) {
            setCalendar({ ...DEFAULT_CALENDAR, ...lecRes.data.calendar_json })
          }
          if (lecRes.data.timetable_json && Array.isArray(lecRes.data.timetable_json.course_slots)) {
            loadedTimetable = lecRes.data.timetable_json as Partial<TimetableJson>
            const loadedSlots = (loadedTimetable.course_slots || []).filter(
              (s) => !isPracticalOrLabSlot(s)
            )
            const loadedAllSlots = (loadedTimetable.all_lecture_slots || []).filter(
              (s) => !isPracticalOrLabSlot(s)
            )
            setTimetable({
              ...DEFAULT_TIMETABLE,
              ...loadedTimetable,
              course_slots: loadedSlots,
              all_lecture_slots: loadedAllSlots
            })
          }
          if (
            lecRes.data.schedule_config &&
            typeof lecRes.data.schedule_config.test_slots_count === 'number'
          ) {
            setScheduleConfig({ ...DEFAULT_SCHEDULE_CONFIG, ...lecRes.data.schedule_config })
          }
          if (Array.isArray(lecRes.data.plan_rows_json)) {
            setPlanRows(lecRes.data.plan_rows_json as LecturePlanRow[])
          }
        }

        const loadedDetails = (inputsRes.data?.extracted_details || {}) as Partial<ExtractedCourseDetails>
        if (inputsRes.data?.syllabus_text) {
          setSyllabusText(inputsRes.data.syllabus_text)
        }
        if (inputsRes.data?.extracted_details) {
          setDetails(inputsRes.data.extracted_details as ExtractedCourseDetails)
        }
        const effectiveCourseCode = loadedDetails.course_code?.trim() || course.course_code || ''
        const effectiveCourseTitle = loadedDetails.course_title?.trim() || course.course_title || ''
        const savedShortForm = (
          loadedTimetable.subject_short_form ||
          loadedDetails.subject_short_form ||
          ''
        ).trim()
        const nonGenericProgram =
          course.program && !/^b\.?e\.?\s*\/?\s*b\.?tech$/i.test(course.program.trim())
            ? course.program.trim()
            : ''
        const savedClass = (
          loadedTimetable.target_class_division ||
          loadedDetails.class_division ||
          nonGenericProgram ||
          ''
        ).trim()

        setCourseCodeInput(effectiveCourseCode)
        setSubjectNameInput(effectiveCourseTitle)
        setSubjectShortForm(savedShortForm)
        setDivisionLabel(savedClass)

        if (cosRes.data) {
          const { cos: normalizedCos } = normalizeCourseOutcomes(
            effectiveCourseCode,
            cosRes.data as CourseOutcome[]
          )
          setCos(normalizedCos)
        }
        if (docsRes.data) {
          setVersions(docsRes.data as DocumentRecord[])
        }
      } catch (err) {
        toast({
          variant: 'error',
          title: 'Failed to load Lecture Plan data',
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
  }, [course.id, course.course_code, course.course_title, course.program, supabase, toast])

  const timetablePayloadForSave = React.useMemo<TimetableJson>(
    () => ({
      ...timetable,
      course_slots: (timetable.course_slots || []).filter((s) => !isPracticalOrLabSlot(s)),
      all_lecture_slots: (timetable.all_lecture_slots || []).filter((s) => !isPracticalOrLabSlot(s)),
      subject_short_form: subjectShortForm.trim(),
      target_class_division: divisionLabel.trim()
    }),
    [timetable, subjectShortForm, divisionLabel]
  )

  const persistDraft = React.useCallback(async () => {
    const { error } = await supabase.from('lecture_inputs').upsert({
      course_id: course.id,
      academic_calendar_file_path: calendarFilePath,
      calendar_json: calendar,
      timetable_file_path: timetableFilePath,
      timetable_json: timetablePayloadForSave,
      schedule_config: scheduleConfig,
      plan_rows_json: planRows
    })
    if (error) throw error
  }, [
    supabase,
    course.id,
    calendarFilePath,
    calendar,
    timetableFilePath,
    timetablePayloadForSave,
    scheduleConfig,
    planRows
  ])

  const depsKey = React.useMemo(
    () =>
      JSON.stringify({
        calendarFilePath,
        calendar,
        timetableFilePath,
        timetable: timetablePayloadForSave,
        scheduleConfig,
        planRows
      }),
    [calendarFilePath, calendar, timetableFilePath, timetablePayloadForSave, scheduleConfig, planRows]
  )

  const { status: autosaveStatus, triggerNow } = useAutosave(!loading, depsKey, persistDraft)

  React.useEffect(() => {
    onAutosaveStatusChange?.(autosaveStatus)
  }, [autosaveStatus, onAutosaveStatusChange])

  const aiConfig = React.useMemo(
    () => ({ provider: settings.ai_provider, model: settings.ai_model }),
    [settings.ai_provider, settings.ai_model]
  )

  const suggestedShortForm = React.useMemo(
    () =>
      inferSubjectShortForm(
        subjectNameInput || course.course_title,
        courseCodeInput || course.course_code
      ),
    [subjectNameInput, course.course_title, courseCodeInput, course.course_code]
  )

  const missingIdentityFields = React.useMemo(() => {
    const missing: string[] = []
    if (!courseCodeInput.trim()) missing.push('Course / Subject Code')
    if (!subjectNameInput.trim()) missing.push('Subject Name')
    if (!subjectShortForm.trim()) missing.push('Subject Abbreviation')
    if (!divisionLabel.trim()) missing.push('Target Class / Division')
    return missing
  }, [courseCodeInput, subjectNameInput, subjectShortForm, divisionLabel])

  const timetableFilterAnalysis = React.useMemo(() => {
    const allSlots = timetable.all_lecture_slots || []
    if (allSlots.length === 0) return null
    return filterLectureSlotsForTarget(allSlots, {
      shortForm: subjectShortForm.trim(),
      courseCode: courseCodeInput.trim(),
      courseTitle: subjectNameInput.trim(),
      targetClass: divisionLabel.trim()
    })
  }, [
    timetable.all_lecture_slots,
    subjectShortForm,
    courseCodeInput,
    subjectNameInput,
    divisionLabel
  ])

  const buildEffectiveDetails = React.useCallback((): ExtractedCourseDetails => {
    const code = courseCodeInput.trim() || details.course_code || course.course_code
    const title = subjectNameInput.trim() || details.course_title || course.course_title
    const shortForm = subjectShortForm.trim()
    const targetCls = divisionLabel.trim()
    const baseProgramLabel = (details.program_label || course.program || '').trim()

    let programLabel = baseProgramLabel
    if (targetCls) {
      if (!baseProgramLabel || /^b\.?e\.?\s*\/?\s*b\.?tech$/i.test(baseProgramLabel)) {
        programLabel = [targetCls, course.semester ? `[${course.semester}]` : '']
          .filter(Boolean)
          .join(' ')
      } else if (!baseProgramLabel.toLowerCase().includes(targetCls.toLowerCase())) {
        programLabel = `${baseProgramLabel} — ${targetCls}`
      }
    }

    return {
      ...details,
      course_code: code,
      course_title: title,
      subject_short_form: shortForm,
      class_division: targetCls,
      program_label: programLabel
    }
  }, [details, courseCodeInput, subjectNameInput, subjectShortForm, divisionLabel, course])

  const syncCourseIdentityMetadata = React.useCallback(async () => {
    const nextDetails = buildEffectiveDetails()
    setDetails(nextDetails)
    const nextCode = nextDetails.course_code || course.course_code
    const nextTitle = nextDetails.course_title || course.course_title
    const nextClass = divisionLabel.trim()
    const nextProgram =
      nextClass && (!course.program || /^b\.?e\.?\s*\/?\s*b\.?tech$/i.test(course.program.trim()))
        ? nextClass
        : nextClass || course.program

    try {
      await Promise.all([
        supabase
          .from('course_inputs')
          .update({ extracted_details: nextDetails })
          .eq('course_id', course.id),
        nextCode !== course.course_code ||
        nextTitle !== course.course_title ||
        nextProgram !== course.program
          ? supabase
              .from('courses')
              .update({
                course_code: nextCode,
                course_title: nextTitle,
                program: nextProgram
              })
              .eq('id', course.id)
          : Promise.resolve()
      ])
      if (
        nextCode !== course.course_code ||
        nextTitle !== course.course_title ||
        nextProgram !== course.program
      ) {
        onCourseUpdated({
          ...course,
          course_code: nextCode,
          course_title: nextTitle,
          program: nextProgram
        })
      }
    } catch {
      // Non-fatal background metadata sync; lecture_inputs autosave already preserves timetable_json
    }
  }, [buildEffectiveDetails, course, divisionLabel, onCourseUpdated, supabase])

  const validateMandatoryIdentity = React.useCallback(() => {
    if (missingIdentityFields.length === 0) {
      setIdentityValidationActive(false)
      return true
    }
    setIdentityValidationActive(true)
    document
      .getElementById('lp-step-identity')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    toast({
      variant: 'warning',
      title: 'Mandatory Subject & Class Details Required',
      description: `Please enter: ${missingIdentityFields.join(', ')}. Separate Lecture Plans are generated per class (e.g., COMP 1 vs COMP 2).`
    })
    return false
  }, [missingIdentityFields, toast])

  const inferredTargetClass = React.useMemo(() => {
    if (targetClassOverride !== 'Auto') return targetClassOverride
    return inferTargetClassFromCourse({
      program: course.program,
      programLabel: divisionLabel || details.program_label,
      semester: course.semester,
      courseCode: courseCodeInput || details.course_code || course.course_code
    })
  }, [
    targetClassOverride,
    course.program,
    course.semester,
    course.course_code,
    divisionLabel,
    details.program_label,
    details.course_code,
    courseCodeInput
  ])

  const computedDates = React.useMemo(
    () => computeTeachingDates(calendar, timetable),
    [calendar, timetable]
  )

  const totalSyllabusTopicsCount = React.useMemo(
    () =>
      (details.units || []).reduce(
        (sum, u) => sum + (u.topics?.length > 0 ? u.topics.length : 1),
        0
      ),
    [details.units]
  )

  const handleUploadCalendar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !userId) return
    e.target.value = ''

    setBusyTask('calendar')
    setProgressMsg('Extracting Academic Calendar PDF / image...')
    try {
      const extracted = await extractDocumentInput(file, (m) => setProgressMsg(m), {
        includePdfImages: true,
        maxPdfPagesForVision: 2
      })
      const storagePath = `${userId}/${course.id}/calendar_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const buf = await file.arrayBuffer()
      const { error: upErr } = await supabase.storage.from('uploads').upload(storagePath, buf, {
        upsert: true
      })
      if (upErr) throw upErr
      setCalendarFilePath(storagePath)

      const deterministic = parseAcademicCalendarText(extracted.text, inferredTargetClass)

      setProgressMsg('Parsing holidays, 1st/3rd Saturday rules, overrides, and ISAs...')
      let aiParsed: CalendarJson | null = null
      try {
        aiParsed = await invokeAiTask({
          task: 'parse_calendar',
          payload: {
            rawText: extracted.text,
            targetClass: inferredTargetClass || '',
            images: extracted.images
          },
          schema: CalendarJsonSchema,
          llm: aiConfig
        })
      } catch (aiErr) {
        if (!deterministic) throw aiErr
      }

      const merged = mergeAcademicCalendarResults(deterministic, aiParsed)
      setCalendar(merged)
      toast({
        variant: 'success',
        title: 'Academic Calendar Parsed',
        description: `Loaded ${merged.holidays.length} holidays/events, ${merged.exam_periods.length} ISA/exam windows, and ${(merged.saturday_overrides || []).length} Saturday timetable overrides.`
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

  const handleApplyTargetFilter = React.useCallback(
    (nextShortForm?: string, nextClassDivision?: string, sourceOverride?: TimetableJson['course_slots']) => {
      const shortVal = (nextShortForm ?? subjectShortForm).trim()
      const classVal = (nextClassDivision ?? divisionLabel).trim()
      const sourceAll = (sourceOverride ?? timetable.all_lecture_slots ?? []).filter(
        (s) => !isPracticalOrLabSlot(s)
      )
      if (sourceAll.length === 0) return

      const filtered = filterLectureSlotsForTarget(sourceAll, {
        shortForm: shortVal,
        courseCode: courseCodeInput.trim(),
        courseTitle: subjectNameInput.trim(),
        targetClass: classVal
      })
      const hasAnyDivisionTags = sourceAll.some((s) => Boolean(s.division?.trim()))
      const resolvedSlots =
        filtered.matchedSlots.length > 0
          ? filtered.matchedSlots
          : !hasAnyDivisionTags
            ? sourceAll
            : []
      setTimetable((prev) => ({
        ...prev,
        all_lecture_slots: sourceAll,
        course_slots: resolvedSlots,
        subject_short_form: shortVal,
        target_class_division: classVal
      }))
      toast({
        variant: 'success',
        title: `Filtered ${shortVal || courseCodeInput} (${classVal})`,
        description: `${resolvedSlots.length} Lecture (L) slot(s) selected.`
      })
    },
    [
      subjectShortForm,
      divisionLabel,
      timetable.all_lecture_slots,
      courseCodeInput,
      subjectNameInput,
      toast
    ]
  )

  const handleUploadTimetable = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !userId) return
    e.target.value = ''

    if (!validateMandatoryIdentity()) return
    await syncCourseIdentityMetadata()

    setBusyTask('timetable')
    setProgressMsg('Reading Personal Timetable (PDF / Handwritten Photo)...')
    try {
      const extracted = await extractDocumentInput(file, (m) => setProgressMsg(m), {
        includePdfImages: true,
        maxPdfPagesForVision: 2
      })
      const storagePath = `${userId}/${course.id}/timetable_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const buf = await file.arrayBuffer()
      const { error: upErr } = await supabase.storage.from('uploads').upload(storagePath, buf, {
        upsert: true
      })
      if (upErr) throw upErr
      setTimetableFilePath(storagePath)

      const activeCode = courseCodeInput.trim() || course.course_code
      const activeTitle = subjectNameInput.trim() || course.course_title
      const activeShort = subjectShortForm.trim()
      const activeClass = divisionLabel.trim()

      setProgressMsg(
        `Detecting weekly 1-hour Lecture (L) slots for ${activeShort} (${activeClass}) — omitting Practicals (P)...`
      )

      let deterministicSlots: TimetableJson['course_slots'] | null = null
      if (file.name.toLowerCase().endsWith('.pdf')) {
        try {
          const { extractPdfPageItems } = await import('@/lib/extractors/pdf')
          const pageItems = await extractPdfPageItems(buf, 2)
          deterministicSlots = parseTimetableFromPdfItems(pageItems)
        } catch {
          deterministicSlots = null
        }
      }

      const parsed =
        deterministicSlots && deterministicSlots.length > 0
          ? {
              course_slots: deterministicSlots,
              all_lecture_slots: deterministicSlots,
              notes: 'Parsed directly from PDF timetable grid coordinates.'
            }
          : await invokeAiTask({
              task: 'parse_timetable',
              payload: {
                rawText: extracted.text,
                images: extracted.images,
                courseCode: activeCode,
                courseTitle: activeTitle,
                subjectShortForm: activeShort,
                divisionLabel: activeClass,
                programLabel: activeClass || details.program_label || course.program
              },
              schema: TimetableJsonSchema,
              llm: aiConfig
            })

      // Strictly exclude all Practical/Lab (P) slots at multiple layers
      const rawAll = (
        parsed.all_lecture_slots && parsed.all_lecture_slots.length > 0
          ? parsed.all_lecture_slots
          : parsed.course_slots
      ).filter((s) => !isPracticalOrLabSlot(s))

      const filtered = filterLectureSlotsForTarget(rawAll, {
        shortForm: activeShort,
        courseCode: activeCode,
        courseTitle: activeTitle,
        targetClass: activeClass
      })

      const hasAnyDivisionTags = rawAll.some((s) => Boolean(s.division?.trim()))
      const finalMatched =
        filtered.matchedSlots.length > 0
          ? filtered.matchedSlots
          : !hasAnyDivisionTags && rawAll.length > 0
            ? rawAll
            : parsed.course_slots.filter((s) => !isPracticalOrLabSlot(s))

      setTimetable({
        ...parsed,
        all_lecture_slots: rawAll,
        course_slots: finalMatched,
        subject_short_form: activeShort,
        target_class_division: activeClass
      })

      const excludedSummary: string[] = []
      if (filtered.rejectedLabSlots.length > 0) {
        excludedSummary.push(`${filtered.rejectedLabSlots.length} Practical/Lab (P) omitted`)
      }
      if (filtered.rejectedOtherClassSlots.length > 0) {
        excludedSummary.push(`${filtered.rejectedOtherClassSlots.length} other-class omitted`)
      }
      if (filtered.rejectedOtherSubjectSlots.length > 0) {
        excludedSummary.push(`${filtered.rejectedOtherSubjectSlots.length} other-subject omitted`)
      }

      toast({
        variant: finalMatched.length > 0 ? 'success' : 'warning',
        title:
          finalMatched.length > 0
            ? `Lecture (L) Slots Extracted for ${activeClass}`
            : `No Matching Lecture Slots for ${activeShort} (${activeClass})`,
        description:
          finalMatched.length > 0
            ? `Detected ${finalMatched.length} weekly 1-hour Lecture slot(s)${
                excludedSummary.length > 0 ? ` (${excludedSummary.join(', ')})` : ''
              }.`
            : `Check Subject Abbreviation ("${activeShort}") & Target Class ("${activeClass}"), or pick from detected classes below.`
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Timetable Parsing Failed',
        description: err instanceof Error ? err.message : 'Unknown error'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleGenerateLecturePlan = async () => {
    if (!validateMandatoryIdentity()) return
    await syncCourseIdentityMetadata()

    if (computedDates.length === 0) {
      toast({
        variant: 'warning',
        title: 'No Teaching Dates Computed',
        description:
          'Verify commencement/end dates, working days, and at least one weekly Lecture (L) slot.'
      })
      return
    }
    if ((details.units || []).length === 0 && !syllabusText.trim()) {
      toast({
        variant: 'warning',
        title: 'Course Plan Syllabus Missing',
        description:
          'Upload and generate Units/Topics in Tab 1 (Course Plan) first so Lecture Plan can map your syllabus topics in order.'
      })
      return
    }
    if (planRows.length > 0 && editedPlan) {
      const ok = await confirm({
        title: 'Regenerate Lecture Plan?',
        description:
          'You have manual edits in the Lesson Plan table. Regenerating will rebuild the schedule while you can edit any cell afterward.',
        confirmLabel: 'Regenerate Plan'
      })
      if (!ok) return
    }

    setBusyTask('generate_plan')
    setProgressMsg('Ordering all syllabus topics across allotted weekly lectures & academic events...')
    try {
      const activeCode = courseCodeInput.trim() || details.course_code?.trim() || course.course_code
      const activeTitle = subjectNameInput.trim() || details.course_title || course.course_title
      const baseRows = allocateSyllabusToSlots({
        teachingDates: computedDates,
        units: details.units || [],
        cos,
        scheduleConfig,
        defaultReference: details.textbooks?.[0] ? `T1: ${details.textbooks[0].slice(0, 32)}` : 'T1',
        calendar,
        includeCalendarEvents: true
      })

      setProgressMsg('Refining ordered daily lecture topics from Course Plan syllabus with AI...')
      try {
        const teachingOnlyForAi = baseRows.filter((r) => !r.is_event)
        const enriched = await invokeAiTask({
          task: 'enrich_lecture_plan',
          payload: {
            courseCode: activeCode,
            courseTitle: activeTitle,
            syllabusText,
            units: details.units || [],
            cos,
            textbooks: details.textbooks || [],
            references: details.references || [],
            allocatedSlots: teachingOnlyForAi.map((r) => ({
              lecture_no: r.lecture_no,
              planned_date: r.planned_date,
              day: r.day,
              unit_number: r.unit_number,
              suggested_topic: r.topic,
              co_code: r.co_code,
              it_tag: r.it_tag || '',
              is_buffer: Boolean(r.is_buffer),
              is_event: false,
              buffer_label: r.buffer_label || ''
            }))
          },
          schema: EnrichLecturePlanOutputSchema,
          llm: aiConfig
        })

        const byLectureNo = new Map(enriched.rows.map((r) => [r.lecture_no, r]))
        const mergedRows: LecturePlanRow[] = baseRows.map((base) => {
          if (base.is_event) return base
          const aiRow = byLectureNo.get(base.lecture_no)
          if (!aiRow) return base
          return {
            ...base,
            topic: replaceGenericCoTokensInText(activeCode, aiRow.topic || base.topic),
            unit_number: toRomanUnitLabel(aiRow.unit_number || base.unit_number),
            co_code: replaceGenericCoTokensInText(activeCode, aiRow.co_code || base.co_code),
            teaching_method: aiRow.teaching_method || base.teaching_method,
            reference: aiRow.reference || base.reference,
            it_tag: aiRow.it_tag || base.it_tag || ''
          }
        })
        setPlanRows(mergedRows)
      } catch {
        setPlanRows(baseRows)
      }

      setEditedPlan(false)
      toast({
        variant: 'success',
        title: 'Lecture Plan Generated',
        description: `Scheduled ${computedDates.length} lectures covering all syllabus topics from ${formatProposedDate(computedDates[0].planned_date)} to ${formatProposedDate(computedDates[computedDates.length - 1].planned_date)}.`
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleTemplateSelected = async (template: TemplateRecord) => {
    const { error } = await supabase
      .from('courses')
      .update({ lecture_plan_template_id: template.id })
      .eq('id', course.id)
    if (error) {
      toast({ variant: 'error', title: 'Failed to link template', description: error.message })
      return
    }
    setActiveTemplate(template)
    onCourseUpdated({ ...course, lecture_plan_template_id: template.id })
  }

  const handleTemplateCleared = async () => {
    const { error } = await supabase
      .from('courses')
      .update({ lecture_plan_template_id: null })
      .eq('id', course.id)
    if (error) {
      toast({ variant: 'error', title: 'Failed to reset template', description: error.message })
      return
    }
    setActiveTemplate(null)
    onCourseUpdated({ ...course, lecture_plan_template_id: null })
  }

  const effDetails = React.useMemo(() => buildEffectiveDetails(), [buildEffectiveDetails])

  const buildDocPayload = (): CourseFileRenderPayload => ({
    course: {
      ...course,
      course_code: effDetails.course_code || course.course_code,
      course_title: effDetails.course_title || course.course_title,
      program: divisionLabel.trim() || course.program
    },
    facultyName: effDetails.instructor_name || displayName,
    details: effDetails,
    cos,
    lectures: planRows
  })

  const handleGenerateAndDownload = async () => {
    if (!userId) return
    if (!validateMandatoryIdentity()) return
    await syncCourseIdentityMetadata()
    if (planRows.length === 0) {
      toast({
        variant: 'warning',
        title: 'Lecture Plan Empty',
        description: 'Build or add lecture rows first.'
      })
      return
    }
    const usesStaleBuiltinSample = activeTemplate?.name === 'Lecture_Plan_Sample_Template.docx'
    if (
      activeTemplate &&
      !usesStaleBuiltinSample &&
      activeTemplate.mode === 'plain' &&
      !activeTemplate.is_confirmed
    ) {
      toast({
        variant: 'warning',
        title: 'Confirm Template Mapping',
        description: 'Click "Confirm Mapping" in the Custom Template panel first.'
      })
      return
    }

    setBusyTask('generate_docx')
    setProgressMsg('Generating formatted Lecture Plan Word document (.docx)...')
    try {
      await triggerNow()

      const payload = buildDocPayload()
      let docxBytes: Uint8Array
      if (activeTemplate && !usesStaleBuiltinSample) {
        const { data: tplBlob, error: dlErr } = await supabase.storage
          .from('templates')
          .download(activeTemplate.file_path)
        if (dlErr || !tplBlob) throw dlErr || new Error('Could not download template from storage.')
        const tplBuffer = await tplBlob.arrayBuffer()
        docxBytes = generateCourseFileDocx({
          templateBuffer: tplBuffer,
          template: activeTemplate,
          payload,
          documentType: 'lecture_plan'
        })
      } else {
        const standardBytes = await generateSamplePlaceholderTemplate('lecture_plan')
        const standardBuffer = standardBytes.buffer.slice(
          standardBytes.byteOffset,
          standardBytes.byteOffset + standardBytes.byteLength
        ) as ArrayBuffer
        docxBytes = fillPlaceholderTemplate(standardBuffer, buildDocxTemplateContext(payload))
      }

      const nextVersion = (versions[0]?.version ?? 0) + 1
      const filePath = `${userId}/${course.id}/lecture_plan_v${nextVersion}.docx`

      const { error: upErr } = await supabase.storage.from('generated').upload(filePath, docxBytes, {
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        upsert: true
      })
      if (upErr) throw upErr

      const { data: docRow, error: docErr } = await supabase
        .from('documents')
        .insert({
          course_id: course.id,
          type: 'lecture_plan',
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
          lecture_plan_done: true,
          status: course.course_plan_done && course.practical_plan_done ? 'completed' : 'in_progress'
        })
        .eq('id', course.id)
        .select('*')
        .single()
      if (courseErr) throw courseErr

      setVersions((prev) => [docRow as DocumentRecord, ...prev])
      onCourseUpdated(updatedCourse as CourseRecord)

      const cleanCodeTag = (effDetails.course_code || course.course_code).replace(/[^a-zA-Z0-9_-]+/g, '_')
      const cleanClassTag = divisionLabel
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
      const suggestedFilename = cleanClassTag
        ? `${cleanCodeTag}_${cleanClassTag}_Lecture_Plan_v${nextVersion}.docx`
        : `${cleanCodeTag}_Lecture_Plan_v${nextVersion}.docx`

      const saveRes = await window.electronApi.saveDocxDialog(suggestedFilename, docxBytes)

      toast({
        variant: 'success',
        title: `Lecture Plan v${nextVersion} Saved`,
        description: saveRes.saved
          ? `Downloaded to ${saveRes.filePath}`
          : 'Saved to cloud version history.'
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

  const toggleWorkingDay = (day: string) => {
    setCalendar((prev) => {
      const exists = prev.working_days.includes(day)
      return {
        ...prev,
        working_days: exists
          ? prev.working_days.filter((d) => d !== day)
          : [...prev.working_days, day]
      }
    })
  }

  const teachingLectureCount = React.useMemo(
    () => planRows.filter((r) => !r.is_event).length,
    [planRows]
  )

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
            id: 'lp-step-identity',
            label: '1. Subject & Class',
            done: missingIdentityFields.length === 0
          },
          {
            id: 'lp-step-calendar',
            label: '2. Calendar',
            done: Boolean(calendar.commencement_date && calendar.end_date)
          },
          {
            id: 'lp-step-timetable',
            label: '3. Timetable (L)',
            done: timetable.course_slots.length > 0
          },
          { id: 'lp-step-schedule', label: '4. Lesson Plan', done: planRows.length > 0 },
          {
            id: 'lp-step-template',
            label: '5. Export .docx',
            done: Boolean(course.lecture_plan_done)
          }
        ]}
      />

      {progressMsg && (
        <div className="sticky top-[108px] z-20 flex items-center gap-2.5 rounded-xl border border-slate-200/95 border-l-[3px] border-l-primary bg-white/95 px-4 py-3 text-sm font-medium text-slate-800 shadow-card backdrop-blur-sm">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>{progressMsg}</span>
        </div>
      )}

      {/* Linked Syllabus Copy Summary Banner (from Course Plan Tab) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5 text-slate-700">
          <BookOpen className="h-4 w-4 text-primary" />
          <span>
            <strong>Linked Course Plan Syllabus:</strong> {(details.units || []).length} Units (
            {totalSyllabusTopicsCount} syllabus topics) &amp; {cos.length} COs ready for ordered
            topic allocation.
          </span>
        </div>
        {(details.units || []).length === 0 && (
          <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">
            Generate Course Plan in Tab 1 first to load Syllabus Units
          </Badge>
        )}
      </div>

      {/* Step 01: Mandatory Subject, Abbreviation & Target Class / Division */}
      <Card id="lp-step-identity" className="scroll-mt-32 overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/60 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex flex-wrap items-center gap-2">
                <span className="step-pill">01</span>
                <span>Subject Name, Code, Abbreviation &amp; Target Class</span>
                {missingIdentityFields.length === 0 ? (
                  <Badge variant="success" className="text-[10px]">
                    All Mandatory Fields Ready
                  </Badge>
                ) : (
                  <Badge variant="warning" className="text-[10px]">
                    Required Before Uploading Timetable
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="mt-1">
                Separate Lecture Plans are generated per class/division (e.g.,{' '}
                <strong>TE COMP 1</strong> vs <strong>TE COMP 2</strong>). Enter the exact subject
                abbreviation shown in your timetable — only 1-hour Lectures{' '}
                <code className="font-mono text-[11px]">(L)</code> are extracted, while Practicals{' '}
                <code className="font-mono text-[11px]">(P)</code> are omitted.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 pt-5 text-xs">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Course / Subject Code <span className="text-destructive">*</span>
              </Label>
              <Input
                value={courseCodeInput}
                onChange={(e) => setCourseCodeInput(e.target.value)}
                onBlur={() => void syncCourseIdentityMetadata()}
                placeholder="e.g., CMP-304"
                className={`h-8 font-mono text-xs ${
                  identityValidationActive && !courseCodeInput.trim()
                    ? 'border-destructive ring-1 ring-destructive/30'
                    : ''
                }`}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Subject Name <span className="text-destructive">*</span>
              </Label>
              <Input
                value={subjectNameInput}
                onChange={(e) => setSubjectNameInput(e.target.value)}
                onBlur={() => void syncCourseIdentityMetadata()}
                placeholder="e.g., Artificial Intelligence"
                className={`h-8 text-xs ${
                  identityValidationActive && !subjectNameInput.trim()
                    ? 'border-destructive ring-1 ring-destructive/30'
                    : ''
                }`}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Subject Abbreviation <span className="text-destructive">*</span>
                </Label>
                {!subjectShortForm.trim() && suggestedShortForm && (
                  <button
                    type="button"
                    onClick={() => setSubjectShortForm(suggestedShortForm)}
                    className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                  >
                    Use {suggestedShortForm}
                  </button>
                )}
              </div>
              <Input
                value={subjectShortForm}
                onChange={(e) => setSubjectShortForm(e.target.value)}
                onBlur={() => void syncCourseIdentityMetadata()}
                placeholder="e.g., AI, MLDS, DBMS"
                className={`h-8 font-mono text-xs uppercase ${
                  identityValidationActive && !subjectShortForm.trim()
                    ? 'border-destructive ring-1 ring-destructive/30'
                    : ''
                }`}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Target Class / Division <span className="text-destructive">*</span>
              </Label>
              <Input
                value={divisionLabel}
                onChange={(e) => setDivisionLabel(e.target.value)}
                onBlur={() => void syncCourseIdentityMetadata()}
                placeholder="e.g., TE COMP 1, TE COMP 2, ME DS 2"
                className={`h-8 text-xs ${
                  identityValidationActive && !divisionLabel.trim()
                    ? 'border-destructive ring-1 ring-destructive/30'
                    : ''
                }`}
              />
            </div>
          </div>

          {identityValidationActive && missingIdentityFields.length > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Missing mandatory fields: {missingIdentityFields.join(', ')}.</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Inputs Row: Academic Calendar + Faculty Timetable */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Academic Calendar */}
        <Card id="lp-step-calendar" className="scroll-mt-32 overflow-hidden">
          <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <span className="step-pill">02</span>
                  <CalendarDays className="h-4 w-4 text-primary" />
                  Semester Academic Calendar
                </CardTitle>
                <CardDescription className="mt-1">
                  1st &amp; 3rd Saturdays non-working + holiday Saturdays off + Thursday/Friday
                  timetable substitutions.
                </CardDescription>
              </div>
              <input
                ref={calendarFileRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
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
                <Upload className="h-3.5 w-3.5" />
                Upload Calendar PDF
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-5 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Target Year/Class</Label>
                <Select
                  value={targetClassOverride}
                  onValueChange={(v) => setTargetClassOverride(v as TargetClassLevel | 'Auto')}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Auto">
                      Auto ({inferredTargetClass || 'All'})
                    </SelectItem>
                    <SelectItem value="FE">FE</SelectItem>
                    <SelectItem value="SE">SE</SelectItem>
                    <SelectItem value="TE">TE</SelectItem>
                    <SelectItem value="BE">BE</SelectItem>
                    <SelectItem value="ME">ME</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Term Starts</Label>
                <Input
                  type="date"
                  value={calendar.commencement_date}
                  onChange={(e) =>
                    setCalendar((c) => ({ ...c, commencement_date: e.target.value }))
                  }
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Term Ends</Label>
                <Input
                  type="date"
                  value={calendar.end_date}
                  onChange={(e) => setCalendar((c) => ({ ...c, end_date: e.target.value }))}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Working Days &amp; Saturday Policy</Label>
              <div className="flex flex-wrap items-center gap-1.5">
                {WEEKDAYS.map((day) => {
                  const active = calendar.working_days.includes(day)
                  return (
                    <Button
                      key={day}
                      type="button"
                      size="sm"
                      variant={active ? 'default' : 'outline'}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => toggleWorkingDay(day)}
                    >
                      {day.slice(0, 3)}
                    </Button>
                  )
                })}
                <Select
                  value={calendar.saturday_policy}
                  onValueChange={(v) =>
                    setCalendar((c) => ({
                      ...c,
                      saturday_policy: v as CalendarJson['saturday_policy']
                    }))
                  }
                >
                  <SelectTrigger className="h-7 w-60 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="first_third_off">
                      Saturdays: 2nd/4th/5th Working (1st &amp; 3rd Off)
                    </SelectItem>
                    <SelectItem value="none">Saturdays: All Off</SelectItem>
                    <SelectItem value="all">Saturdays: All Working</SelectItem>
                    <SelectItem value="odd_working">Saturdays: 1st/3rd/5th</SelectItem>
                    <SelectItem value="even_working">Saturdays: 2nd/4th Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Working Saturday Weekday Overrides */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  Saturday Timetable Substitutions ({(calendar.saturday_overrides || []).length})
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() =>
                    setCalendar((c) => ({
                      ...c,
                      saturday_overrides: [
                        ...(c.saturday_overrides || []),
                        { date: '', follow_day: 'Thursday', label: 'Follow Thursday Timetable' }
                      ]
                    }))
                  }
                >
                  <Plus className="h-3 w-3" /> Add Sat Override
                </Button>
              </div>
              {(calendar.saturday_overrides || []).length > 0 && (
                <div className="max-h-24 space-y-1.5 overflow-y-auto rounded border p-2">
                  {(calendar.saturday_overrides || []).map((ov, idx) => (
                    <div key={`sat-ov-${idx}`} className="flex items-center gap-2">
                      <Input
                        type="date"
                        value={ov.date}
                        onChange={(e) =>
                          setCalendar((c) => ({
                            ...c,
                            saturday_overrides: (c.saturday_overrides || []).map((item, i) =>
                              i === idx ? { ...item, date: e.target.value } : item
                            )
                          }))
                        }
                        className="h-7 w-36 text-xs"
                      />
                      <span className="text-[11px] text-slate-500">Follow:</span>
                      <Select
                        value={ov.follow_day}
                        onValueChange={(v) =>
                          setCalendar((c) => ({
                            ...c,
                            saturday_overrides: (c.saturday_overrides || []).map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    follow_day: v as CalendarSaturdayOverride['follow_day'],
                                    label: `Follow ${v} Timetable`
                                  }
                                : item
                            )
                          }))
                        }
                      >
                        <SelectTrigger className="h-7 w-36 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {OVERRIDE_WEEKDAYS.map((wd) => (
                            <SelectItem key={wd} value={wd}>
                              {wd} Timetable
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive"
                        onClick={() =>
                          setCalendar((c) => ({
                            ...c,
                            saturday_overrides: (c.saturday_overrides || []).filter(
                              (_, i) => i !== idx
                            )
                          }))
                        }
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Holidays & Vacations */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  Holidays / Vacations / College Events ({calendar.holidays.length})
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() =>
                    setCalendar((c) => ({
                      ...c,
                      holidays: [...c.holidays, { date: '', name: '' }]
                    }))
                  }
                >
                  <Plus className="h-3 w-3" /> Add Holiday
                </Button>
              </div>
              <div className="max-h-28 space-y-1.5 overflow-y-auto rounded border p-2">
                {calendar.holidays.length === 0 ? (
                  <p className="text-center text-muted-foreground">No holidays listed.</p>
                ) : (
                  calendar.holidays.map((h, idx) => (
                    <div key={`hol-${idx}`} className="flex items-center gap-2">
                      <Input
                        type="date"
                        value={h.date}
                        onChange={(e) =>
                          setCalendar((c) => ({
                            ...c,
                            holidays: c.holidays.map((item, i) =>
                              i === idx ? { ...item, date: e.target.value } : item
                            )
                          }))
                        }
                        className="h-7 w-36 text-xs"
                      />
                      <Input
                        value={h.name}
                        onChange={(e) =>
                          setCalendar((c) => ({
                            ...c,
                            holidays: c.holidays.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item
                            )
                          }))
                        }
                        placeholder="Holiday / Break / Event"
                        className="h-7 flex-1 text-xs"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive"
                        onClick={() =>
                          setCalendar((c) => ({
                            ...c,
                            holidays: c.holidays.filter((_, i) => i !== idx)
                          }))
                        }
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* ISA / Exam Periods */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  ISA / Exam Windows ({calendar.exam_periods.length})
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() =>
                    setCalendar((c) => ({
                      ...c,
                      exam_periods: [
                        ...c.exam_periods,
                        { start_date: '', end_date: '', name: 'ISA 1', exclude_classes: true }
                      ]
                    }))
                  }
                >
                  <Plus className="h-3 w-3" /> Add ISA / Exam
                </Button>
              </div>
              <div className="max-h-28 space-y-1.5 overflow-y-auto rounded border p-2">
                {calendar.exam_periods.length === 0 ? (
                  <p className="text-center text-muted-foreground">No ISA/exam windows listed.</p>
                ) : (
                  calendar.exam_periods.map((ex, idx) => (
                    <div key={`ex-${idx}`} className="flex items-center gap-1.5">
                      <Input
                        type="date"
                        value={ex.start_date}
                        onChange={(e) =>
                          setCalendar((c) => ({
                            ...c,
                            exam_periods: c.exam_periods.map((item, i) =>
                              i === idx ? { ...item, start_date: e.target.value } : item
                            )
                          }))
                        }
                        className="h-7 w-32 text-xs"
                      />
                      <Input
                        type="date"
                        value={ex.end_date}
                        onChange={(e) =>
                          setCalendar((c) => ({
                            ...c,
                            exam_periods: c.exam_periods.map((item, i) =>
                              i === idx ? { ...item, end_date: e.target.value } : item
                            )
                          }))
                        }
                        className="h-7 w-32 text-xs"
                      />
                      <Input
                        value={ex.name}
                        onChange={(e) =>
                          setCalendar((c) => ({
                            ...c,
                            exam_periods: c.exam_periods.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item
                            )
                          }))
                        }
                        placeholder="ISA 1"
                        className="h-7 flex-1 text-xs"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive"
                        onClick={() =>
                          setCalendar((c) => ({
                            ...c,
                            exam_periods: c.exam_periods.filter((_, i) => i !== idx)
                          }))
                        }
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Personal Timetable */}
        <Card id="lp-step-timetable" className="scroll-mt-32 overflow-hidden">
          <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <span className="step-pill">03</span>
                  <Clock className="h-4 w-4 text-primary" />
                  Personal Timetable (Lectures (L) Only)
                </CardTitle>
                <CardDescription className="mt-1">
                  Extracts 1-hour Lecture <code className="font-mono text-[11px]">(L)</code> slots
                  strictly for{' '}
                  <strong>{subjectShortForm.trim() || 'your subject abbreviation'}</strong> in{' '}
                  <strong>{divisionLabel.trim() || 'your target class'}</strong> — Labs{' '}
                  <code className="font-mono text-[11px]">(P)</code> and other divisions are
                  omitted.
                </CardDescription>
              </div>
              <input
                ref={timetableFileRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
                className="hidden"
                onChange={(e) => void handleUploadTimetable(e)}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!!busyTask}
                onClick={() => {
                  if (!validateMandatoryIdentity()) return
                  timetableFileRef.current?.click()
                }}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Photo / PDF
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-5 text-xs">
            {/* Active Subject & Class Filter Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/90 bg-slate-50/70 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                <span className="font-medium text-slate-800">Active Filter:</span>
                <Badge variant="royal" className="font-mono text-[10px]">
                  {subjectShortForm.trim() || 'No Abbreviation'}
                </Badge>
                <Badge variant="outline" className="text-[10px]">
                  {divisionLabel.trim() || 'No Class Selected'}
                </Badge>
                {timetableFilterAnalysis && (
                  <>
                    {timetableFilterAnalysis.rejectedLabSlots.length > 0 && (
                      <Badge variant="secondary" className="text-[10px]">
                        {timetableFilterAnalysis.rejectedLabSlots.length} Practical (P) Excluded
                      </Badge>
                    )}
                    {timetableFilterAnalysis.rejectedOtherClassSlots.length > 0 && (
                      <Badge variant="secondary" className="text-[10px]">
                        {timetableFilterAnalysis.rejectedOtherClassSlots.length} Other Division
                        Excluded
                      </Badge>
                    )}
                  </>
                )}
              </div>
              {timetable.all_lecture_slots && timetable.all_lecture_slots.length > 0 && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  className="h-6 gap-1 bg-white text-[11px]"
                  onClick={() => {
                    if (!validateMandatoryIdentity()) return
                    handleApplyTargetFilter()
                  }}
                >
                  <Filter className="h-3 w-3" />
                  Apply Target Filter
                </Button>
              )}
            </div>

            {/* Detected Subject + Division Chips when multiple classes appear on one personal timetable */}
            {timetableFilterAnalysis &&
              timetableFilterAnalysis.detectedGroups.some(
                (g) => g.division !== '(Unassigned Class)'
              ) && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-600">
                    Detected Lecture <code className="font-mono">(L)</code> Classes in Uploaded
                    Timetable:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {timetableFilterAnalysis.detectedGroups.map((g) => {
                      const isActive =
                        subjectShortForm.trim().toUpperCase() === g.subjectShortForm.toUpperCase() &&
                        divisionLabel.trim().toUpperCase() === g.division.toUpperCase()
                      return (
                        <button
                          key={g.key}
                          type="button"
                          onClick={() => {
                            setSubjectShortForm(g.subjectShortForm)
                            if (g.division !== '(Unassigned Class)') {
                              setDivisionLabel(g.division)
                            }
                            handleApplyTargetFilter(
                              g.subjectShortForm,
                              g.division === '(Unassigned Class)' ? divisionLabel : g.division
                            )
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                            isActive
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <span className="font-mono font-semibold">{g.subjectShortForm}</span>
                          <span>·</span>
                          <span>{g.division}</span>
                          <span
                            className={`tabular-nums rounded px-1 text-[10px] ${
                              isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {g.count}L
                          </span>
                          {g.rooms.length > 0 && (
                            <span className="opacity-70">({g.rooms.join('/')})</span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">
                Weekly 1-Hr Lecture Slots ({timetable.course_slots.length})
              </Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() =>
                  setTimetable((t) => ({
                    ...t,
                    course_slots: [
                      ...t.course_slots,
                      { day: 'Monday', start_time: '09:00', end_time: '10:00', slot_type: 'Lecture' }
                    ]
                  }))
                }
              >
                <Plus className="h-3 w-3" /> Add Lecture Slot
              </Button>
            </div>

            <div className="max-h-56 space-y-2 overflow-y-auto rounded border p-2.5">
              {timetable.course_slots.length === 0 ? (
                <p className="py-6 text-center text-muted-foreground">
                  Upload your Personal Timetable photo/PDF or add your weekly 1-hour Lecture days
                  manually.
                </p>
              ) : (
                timetable.course_slots.map((slot, idx) => (
                  <div key={`slot-${idx}`} className="flex flex-wrap items-center gap-2">
                    <Select
                      value={slot.day}
                      onValueChange={(v) =>
                        setTimetable((t) => ({
                          ...t,
                          course_slots: t.course_slots.map((s, i) =>
                            i === idx ? { ...s, day: v as typeof slot.day } : s
                          )
                        }))
                      }
                    >
                      <SelectTrigger className="h-7 w-28 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WEEKDAYS.map((d) => (
                          <SelectItem key={d} value={d}>
                            {d}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      value={slot.start_time}
                      onChange={(e) =>
                        setTimetable((t) => ({
                          ...t,
                          course_slots: t.course_slots.map((s, i) =>
                            i === idx ? { ...s, start_time: e.target.value } : s
                          )
                        }))
                      }
                      placeholder="09:00"
                      className="h-7 w-20 text-xs"
                    />
                    <Input
                      value={slot.end_time}
                      onChange={(e) =>
                        setTimetable((t) => ({
                          ...t,
                          course_slots: t.course_slots.map((s, i) =>
                            i === idx ? { ...s, end_time: e.target.value } : s
                          )
                        }))
                      }
                      placeholder="10:00"
                      className="h-7 w-20 text-xs"
                    />
                    <Select
                      value={slot.slot_type}
                      onValueChange={(v) =>
                        setTimetable((t) => ({
                          ...t,
                          course_slots: t.course_slots.map((s, i) =>
                            i === idx ? { ...s, slot_type: v as typeof slot.slot_type } : s
                          )
                        }))
                      }
                    >
                      <SelectTrigger className="h-7 w-24 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Lecture">Lecture (1h)</SelectItem>
                        <SelectItem value="Tutorial">Tutorial (1h)</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      onClick={() =>
                        setTimetable((t) => ({
                          ...t,
                          course_slots: t.course_slots.filter((_, i) => i !== idx)
                        }))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5 text-[11px] text-slate-600">
                  <div>
                    Allotted semester teaching lectures: <strong>{computedDates.length}</strong> (
                    {timetable.course_slots.length} hr/week)
                  </div>
                  <div>
                    Course Plan syllabus coverage:{' '}
                    <strong>
                      {totalSyllabusTopicsCount} topic(s) across {(details.units || []).length}{' '}
                      unit(s)
                    </strong>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={!!busyTask || computedDates.length === 0}
                  onClick={() => void handleGenerateLecturePlan()}
                >
                  {busyTask === 'generate_plan' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {planRows.length > 0 ? 'Regenerate Lesson Plan' : 'Generate Lesson Plan'}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Editable 7-Column Institutional Lesson Plan Table */}
      <Card id="lp-step-schedule" className="scroll-mt-32 overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <span className="step-pill">04</span>
                Lesson Plan (Institutional 7-Column Format)
                <Badge variant="outline" className="ml-1 tabular-nums text-[11px]">
                  {teachingLectureCount} Lectures
                </Badge>
              </CardTitle>
              <CardDescription className="mt-1">
                Syllabus topics assigned in order across allotted weekly lectures. Edit any CO,
                Delivery Method, Topic, IT tag, or break/ISA row inline.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditedPlan(true)
                  setPlanRows((prev) =>
                    recountLectureNumbers([
                      ...prev,
                      {
                        lecture_no: prev.length + 1,
                        planned_date: '',
                        day: 'Monday',
                        unit_number: toRomanUnitLabel(details.units?.[0]?.unit_number || 'I'),
                        topic: '',
                        co_code: cos[0]?.co_code || formatCoCodeForCourse(course.course_code, 'CO1', 0),
                        teaching_method: 'Chalk Talk/PPT',
                        reference: 'T1',
                        it_tag: 'IT3',
                        is_event: false
                      }
                    ])
                  )
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add Lecture Row
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditedPlan(true)
                  setPlanRows((prev) => [
                    ...prev,
                    {
                      lecture_no: 0,
                      planned_date: '',
                      event_end_date: '',
                      day: '',
                      unit_number: '',
                      topic: 'Holiday / Break',
                      co_code: '',
                      teaching_method: '',
                      reference: '',
                      it_tag: '',
                      is_buffer: true,
                      is_event: true
                    }
                  ])
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add Break / ISA Row
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-5">
          <datalist id="lp-co-options">
            {cos.map((c) => (
              <option key={c.co_code} value={c.co_code}>
                {c.description.slice(0, 70)}
              </option>
            ))}
          </datalist>
          <datalist id="lp-method-options">
            <option value="Chalk Talk/PPT" />
            <option value="Chalk & Talk" />
            <option value="PPT / Live Demo" />
            <option value="Problem Solving" />
            <option value="Interactive Discussion" />
          </datalist>

          {planRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center text-xs text-slate-500">
              Upload your Academic Calendar &amp; Personal Timetable above, then click{' '}
              <strong className="text-slate-700">Generate Lesson Plan</strong>.
            </div>
          ) : (
            <div className="max-h-[500px] overflow-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-700">
                  <tr>
                    <th className="w-20 border-b border-r border-slate-200 px-2 py-2.5 text-left">
                      Unit/ Module
                    </th>
                    <th className="w-16 border-b border-r border-slate-200 px-2 py-2.5 text-left">
                      Lecture No.
                    </th>
                    <th className="w-36 border-b border-r border-slate-200 px-2 py-2.5 text-left">
                      Proposed Date
                    </th>
                    <th className="border-b border-r border-slate-200 px-2 py-2.5 text-left">Topic</th>
                    <th className="w-28 border-b border-r border-slate-200 px-2 py-2.5 text-left">CO</th>
                    <th className="w-36 border-b border-r border-slate-200 px-2 py-2.5 text-left">
                      Lecture Delivery Methods
                    </th>
                    <th className="w-24 border-b border-r border-slate-200 px-2 py-2.5 text-left">
                      Topics for IT
                    </th>
                    <th className="w-10 border-b border-slate-200 px-1.5 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {planRows.map((row, idx) => {
                    const isEvent = Boolean(row.is_event)
                    if (isEvent) {
                      return (
                        <tr
                          key={`lec-ev-${idx}`}
                          className="bg-amber-50/70 transition-colors hover:bg-amber-50"
                        >
                          <td className="border-b border-r border-slate-200/80 px-2 py-1 text-center text-[11px] text-slate-400">
                            —
                          </td>
                          <td className="border-b border-r border-slate-200/80 px-2 py-1 text-center text-[11px] text-slate-400">
                            —
                          </td>
                          <td className="border-b border-r border-slate-200/80 p-1">
                            <Input
                              value={formatPreviewRowDate(row)}
                              onChange={(e) => {
                                setEditedPlan(true)
                                setPlanRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? { ...r, planned_date: e.target.value, event_end_date: '' }
                                      : r
                                  )
                                )
                              }}
                              placeholder="e.g. 6th Sept -12th Sept"
                              className="table-cell-input h-7 w-32 text-xs font-medium"
                            />
                          </td>
                          <td colSpan={4} className="border-b border-r border-slate-200/80 p-1">
                            <Input
                              value={row.topic}
                              onChange={(e) => {
                                setEditedPlan(true)
                                setPlanRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, topic: e.target.value } : r))
                                )
                              }}
                              placeholder="Holiday / Break / ISA 1"
                              className="table-cell-input h-7 w-full text-center text-xs font-semibold text-amber-950"
                            />
                          </td>
                          <td className="border-b border-slate-200/80 p-1 text-center">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-slate-400 hover:bg-red-50 hover:text-destructive"
                              onClick={() => {
                                setEditedPlan(true)
                                setPlanRows((prev) =>
                                  recountLectureNumbers(prev.filter((_, i) => i !== idx))
                                )
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </tr>
                      )
                    }

                    return (
                      <tr key={`lec-${idx}`} className="transition-colors hover:bg-slate-50/70">
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            value={row.unit_number}
                            onChange={(e) => {
                              setEditedPlan(true)
                              setPlanRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, unit_number: e.target.value } : r
                                )
                              )
                            }}
                            className="table-cell-input h-7 w-16 text-xs font-semibold"
                          />
                        </td>
                        <td className="tabular-nums border-b border-r border-slate-200/80 px-2 py-1 font-mono text-slate-600">
                          {row.lecture_no > 0 ? row.lecture_no : ''}
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            value={row.planned_date}
                            onChange={(e) => {
                              setEditedPlan(true)
                              setPlanRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, planned_date: e.target.value } : r
                                )
                              )
                            }}
                            title={`Prints as: ${formatPreviewRowDate(row)}`}
                            className="table-cell-input tabular-nums h-7 w-32 text-xs"
                          />
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            value={row.topic}
                            onChange={(e) => {
                              setEditedPlan(true)
                              setPlanRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, topic: e.target.value } : r))
                              )
                            }}
                            className="table-cell-input h-7 min-w-[240px] text-xs"
                          />
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            list="lp-co-options"
                            value={row.co_code}
                            onChange={(e) => {
                              setEditedPlan(true)
                              setPlanRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, co_code: e.target.value } : r))
                              )
                            }}
                            className="table-cell-input h-7 w-24 font-mono text-xs"
                          />
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            list="lp-method-options"
                            value={row.teaching_method}
                            onChange={(e) => {
                              setEditedPlan(true)
                              setPlanRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, teaching_method: e.target.value } : r
                                )
                              )
                            }}
                            className="table-cell-input h-7 w-32 text-xs"
                          />
                        </td>
                        <td className="border-b border-r border-slate-200/80 p-1">
                          <Input
                            value={row.it_tag || ''}
                            onChange={(e) => {
                              setEditedPlan(true)
                              setPlanRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, it_tag: e.target.value } : r))
                              )
                            }}
                            placeholder="IT1"
                            className="table-cell-input h-7 w-16 font-mono text-xs"
                          />
                        </td>
                        <td className="border-b border-slate-200/80 p-1 text-center">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-slate-400 hover:bg-red-50 hover:text-destructive"
                            onClick={() => {
                              setEditedPlan(true)
                              setPlanRows((prev) =>
                                recountLectureNumbers(prev.filter((_, i) => i !== idx))
                              )
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Optional Custom Word Template */}
      <div id="lp-step-template" className="scroll-mt-32">
        <TemplatePanel
          courseId={course.id}
          documentType="lecture_plan"
          selectedTemplateId={course.lecture_plan_template_id}
          aiConfig={aiConfig}
          onTemplateSelected={handleTemplateSelected}
          onTemplateCleared={handleTemplateCleared}
          onActiveTemplateLoaded={setActiveTemplate}
        />
      </div>

      {/* Footer Actions & Version History */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/95 bg-white p-5 shadow-card">
        <div className="space-y-0.5 text-sm">
          <div className="flex items-center gap-2">
            {course.lecture_plan_done ? (
              <Badge variant="success" className="gap-1.5 px-3 py-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Lecture Plan Completed
              </Badge>
            ) : (
              <span className="font-medium text-slate-700">
                Download your Official Institutional Lecture Plan <code className="font-mono text-xs">.docx</code>.
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {activeTemplate && activeTemplate.name !== 'Lecture_Plan_Sample_Template.docx'
              ? `Using custom template: ${activeTemplate.name}`
              : 'Exports directly in the Official DBCE 7-column Institutional Lecture Plan format.'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button type="button" variant="outline" onClick={() => setPreviewOpen(true)}>
            <Eye className="h-4 w-4" />
            Preview Lecture Plan
          </Button>
          <Button
            type="button"
            disabled={!!busyTask || planRows.length === 0}
            onClick={() => void handleGenerateAndDownload()}
          >
            {busyTask === 'generate_docx' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="h-4 w-4" />
            )}
            Download Lecture Plan (.docx)
          </Button>
        </div>
      </div>

      <VersionHistory
        courseId={course.id}
        courseCode={course.course_code}
        documentType="lecture_plan"
        versions={versions}
        onVersionDeleted={(id) => setVersions((prev) => prev.filter((v) => v.id !== id))}
      />

      {/* Exact Institutional Print Preview Modal */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>
              Lecture Plan Preview — {effDetails.course_title} [{effDetails.course_code}]
            </DialogTitle>
            <DialogDescription>
              Institutional preview matching your exported Word document (
              <strong>{teachingLectureCount}</strong> lectures
              {divisionLabel.trim() ? ` • ${divisionLabel.trim()}` : ''}).
            </DialogDescription>
          </DialogHeader>
          <div
            className="max-h-[75vh] space-y-4 overflow-y-auto rounded-xl border border-slate-200 bg-white p-7 text-justify text-[13px] text-black shadow-card"
            style={{ fontFamily: '"Times New Roman", Times, serif' }}
          >
            {/* Boxed Title */}
            <div className="border-2 border-black bg-white px-4 py-3 text-center">
              <div className="text-[16px] font-bold">
                Lecture Plan ({effDetails.session_period || course.academic_year})
              </div>
              <div className="mt-2 text-[16px] font-bold">
                Department of {course.department || 'Computer Engineering'}
              </div>
            </div>

            <div className="text-[12px] font-bold">DBCE/2018-2019/Ver1.1</div>

            <div className="space-y-1 text-[13px] leading-relaxed">
              <div>
                <strong>Name of Instructor:</strong> {effDetails.instructor_name || displayName || ''}
              </div>
              <div>
                <strong>Program:</strong> {effDetails.program_label || course.program || ''}
              </div>
              <div>
                <strong>Course Name:</strong> {effDetails.course_title} [{effDetails.course_code}]
              </div>
            </div>

            <div>
              <h4 className="mb-1.5 font-bold">Lesson Plan:</h4>
              <table className="w-full border-collapse border border-black text-[12px]">
                <thead>
                  <tr className="bg-white">
                    <th className="border border-black px-2 py-1 text-left font-bold">
                      Unit/ Module
                    </th>
                    <th className="border border-black px-2 py-1 text-left font-bold">
                      Lecture No.
                    </th>
                    <th className="border border-black px-2 py-1 text-left font-bold">
                      Proposed Date
                    </th>
                    <th className="border border-black px-2 py-1 text-left font-bold">Topic</th>
                    <th className="border border-black px-2 py-1 text-left font-bold">CO</th>
                    <th className="border border-black px-2 py-1 text-left font-bold">
                      Lecture Delivery Methods
                    </th>
                    <th className="border border-black px-2 py-1 text-left font-bold">
                      Topics to be included for IT
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    // Precompute rowSpans per unit segment cleanly (splitting around inline event rows)
                    const unitSpans = new Map<number, number>()
                    let segStart = -1
                    let segUnit = ''
                    for (let i = 0; i < planRows.length; i++) {
                      const r = planRows[i]
                      if (r.is_event) {
                        segStart = -1
                        segUnit = ''
                        continue
                      }
                      const u = toRomanUnitLabel(r.unit_number || '')
                      if (segStart >= 0 && u === segUnit) {
                        unitSpans.set(segStart, (unitSpans.get(segStart) || 1) + 1)
                      } else {
                        segStart = i
                        segUnit = u
                        unitSpans.set(segStart, 1)
                      }
                    }

                    return planRows.map((r, idx) => {
                      if (r.is_event) {
                        return (
                          <tr key={`pv-ev-${idx}`}>
                            <td className="border border-black px-2 py-1" />
                            <td className="border border-black px-2 py-1" />
                            <td className="whitespace-nowrap border border-black px-2 py-1">
                              {formatPreviewRowDate(r)}
                            </td>
                            <td
                              colSpan={4}
                              className="border border-black px-2 py-1 text-center font-bold"
                            >
                              {r.topic}
                            </td>
                          </tr>
                        )
                      }
                      const romanUnit = toRomanUnitLabel(r.unit_number || '')
                      const span = unitSpans.get(idx)
                      return (
                        <tr key={`pv-${idx}`}>
                          {span !== undefined && (
                            <td
                              rowSpan={span}
                              className="border border-black px-2 py-1 text-center align-middle font-bold"
                            >
                              {romanUnit}
                            </td>
                          )}
                          <td className="border border-black px-2 py-1">
                            {r.lecture_no > 0 ? r.lecture_no : ''}
                          </td>
                          <td className="whitespace-nowrap border border-black px-2 py-1">
                            {formatPreviewRowDate(r)}
                          </td>
                          <td className="border border-black px-2 py-1">{r.topic}</td>
                          <td className="border border-black px-2 py-1">{r.co_code}</td>
                          <td className="border border-black px-2 py-1">{r.teaching_method}</td>
                          <td className="border border-black px-2 py-1">{r.it_tag || ''}</td>
                        </tr>
                      )
                    })
                  })()}
                </tbody>
              </table>
            </div>

            {/* Signatories & Footer */}
            <div className="space-y-4 pt-6">
              <div className="flex justify-between font-bold">
                <span>Instructor In-Charge</span>
                <span>{details.hod_label || DEFAULT_HOD_LABEL}</span>
              </div>
              <div className="border-t-4 border-double border-[#622423] pt-1.5 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-bold">
                    {details.institution_name || DEFAULT_COURSE_PLAN_INSTITUTION}
                  </span>
                  <span>Page 1</span>
                </div>
                <div className="font-bold">
                  Lecture Plan – ({effDetails.course_title}- [{effDetails.course_code}])
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {ConfirmModal}
    </div>
  )
}
