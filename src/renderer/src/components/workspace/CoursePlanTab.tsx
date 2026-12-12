import * as React from 'react'
import { useAuth } from '@/lib/auth-context'
import {
  CheckCircle2,
  Eye,
  FileDown,
  FileText,
  Loader2,
  Sparkles,
  Upload
} from 'lucide-react'
import { useSupabaseClient } from '@/lib/supabase'
import { invokeAiTask } from '@/lib/ai-client'
import { extractTextFromUploadedFile } from '@/lib/extractors/docx'
import {
  buildInitialFacultyAssessmentTools,
  DEFAULT_COURSE_PLAN_INSTITUTION,
  DEFAULT_HOD_LABEL,
  DEFAULT_SYLLABUS_NOTE,
  syncAssessmentToolsWithExtractedSyllabus,
  withCoursePlanFormatDefaults
} from '@/lib/course-plan-defaults'
import {
  formatCoCodeForCourse,
  normalizeAssessmentToolsCoText,
  normalizeCourseOutcomes,
  normalizeMappingsWithCourseCode,
  remapCoPiMapKeys,
  replaceGenericCoTokensInText,
  stripPiMentionsFromJustification
} from '@shared/co-code-utils'
import { buildDefaultOutcomesSeed, withOutcomeDefaults } from '@shared/nba-outcomes-preset'
import {
  applyCoPiMap,
  buildCoPiCompetencyRows,
  buildSelectedPiRows,
  enrichMappingsWithPis,
  extractCoPiMap,
  normalizePiCode
} from '@/lib/co-pi-resolver'
import {
  ALL_WK_CODES,
  build_matrix,
  build_matrix_from_selections,
  compute_level,
  getCandidatePosForWks,
  loadPiCatalog
} from '@/lib/co_po_calc'
import { validateCoursePlanMappings, type CourseKind } from '@/lib/co_po_validation'
import { generateCourseFileDocx } from '@/lib/templates/generate'
import {
  buildDocxTemplateContext,
  computeCoPoMatrixSummary,
  type CourseFileRenderPayload
} from '@/lib/templates/data-builder'
import { fillPlaceholderTemplate } from '@/lib/templates/filler-tags'
import { generateSamplePlaceholderTemplate } from '@/lib/templates/samples'
import { useAutosave } from '@/hooks/useAutosave'
import {
  ExtractCoursePlanOutputSchema,
  ParsePiOutputSchema,
  ParsePoPsoOutputSchema,
  SelectCoPisOutputSchema
} from '@shared/schemas'
import type {
  CoPoMappingCell,
  CourseOutcome,
  CourseRecord,
  DocumentRecord,
  ExtractedCourseDetails,
  POItem,
  PSOItem,
  PerformanceIndicator,
  TemplateRecord,
  UserSettings
} from '@shared/types'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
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
import { CoPiMappingSection } from './CoPiMappingSection'
import { CoPoMatrixGrid } from './CoPoMatrixGrid'
import { CoursePlanDocumentEditor } from './CoursePlanDocumentEditor'
import { FacultyInputsPanel } from './FacultyInputsPanel'
import { OutcomeLibraryPanel } from './OutcomeLibraryPanel'
import { StickyWorkflowBar } from './StickyWorkflowBar'
import { TemplatePanel } from './TemplatePanel'
import { VersionHistory } from './VersionHistory'

interface CoursePlanTabProps {
  course: CourseRecord
  settings: UserSettings
  onCourseUpdated: (updated: CourseRecord) => void
  onAutosaveStatusChange?: (status: 'idle' | 'saving' | 'saved' | 'error') => void
}

const EMPTY_DETAILS: ExtractedCourseDetails = {
  course_code: '',
  course_title: '',
  credits: '',
  contact_hours: '',
  prerequisites: '',
  units: [],
  textbooks: [],
  references: []
}

export function CoursePlanTab({
  course,
  settings,
  onCourseUpdated,
  onAutosaveStatusChange
}: CoursePlanTabProps) {
  const supabase = useSupabaseClient()
  const { userId, displayName } = useAuth()
  const { toast } = useToast()
  const { confirm, ConfirmModal } = useConfirmDialog()

  const [loading, setLoading] = React.useState(true)
  const [syllabusText, setSyllabusText] = React.useState('')
  const [syllabusFilePath, setSyllabusFilePath] = React.useState<string | null>(null)
  const [poRawText, setPoRawText] = React.useState('')
  const [piRawText, setPiRawText] = React.useState('')

  const [poList, setPoList] = React.useState<POItem[]>([])
  const [psoList, setPsoList] = React.useState<PSOItem[]>([])
  const [piList, setPiList] = React.useState<PerformanceIndicator[]>([])
  const [details, setDetails] = React.useState<ExtractedCourseDetails>(EMPTY_DETAILS)
  const [cos, setCos] = React.useState<CourseOutcome[]>([])
  const [mappings, setMappings] = React.useState<CoPoMappingCell[]>([])

  const [activeTemplate, setActiveTemplate] = React.useState<TemplateRecord | null>(null)
  const [versions, setVersions] = React.useState<DocumentRecord[]>([])
  const [previewOpen, setPreviewOpen] = React.useState(false)

  // Track manual edits to prevent accidental overwrite on regenerate
  const [editedDetailsOrCos, setEditedDetailsOrCos] = React.useState(false)
  const [editedMatrix, setEditedMatrix] = React.useState(false)

  const [progressMsg, setProgressMsg] = React.useState<string | null>(null)
  const [busyTask, setBusyTask] = React.useState<string | null>(null)

  const syllabusFileRef = React.useRef<HTMLInputElement>(null)

  // Initial load from Supabase
  React.useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      try {
        const [inputsRes, cosRes, mapRes, docsRes] = await Promise.all([
          supabase.from('course_inputs').select('*').eq('course_id', course.id).maybeSingle(),
          supabase
            .from('course_outcomes')
            .select('*')
            .eq('course_id', course.id)
            .order('sort_order', { ascending: true }),
          supabase.from('co_po_mapping').select('*').eq('course_id', course.id),
          supabase
            .from('documents')
            .select('*')
            .eq('course_id', course.id)
            .eq('type', 'course_plan')
            .order('version', { ascending: false })
        ])

        if (!active) return
        const rawLoadedCos = (cosRes.data as CourseOutcome[]) || []
        const resolvedOutcomes = withOutcomeDefaults({
          poList: inputsRes.data?.po_list as POItem[] | undefined,
          psoList: inputsRes.data?.pso_list as PSOItem[] | undefined,
          piList: inputsRes.data?.performance_indicators as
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

        const effectiveCourseCode =
          inputsRes.data?.extracted_details?.course_code || course.course_code
        const { cos: normalizedLoadedCos, renamedMap } = normalizeCourseOutcomes(
          effectiveCourseCode,
          rawLoadedCos
        )
        const loadedCos = normalizedLoadedCos.map((c) => ({
          ...c,
          description: replaceGenericCoTokensInText(effectiveCourseCode, c.description)
        }))
        if (cosRes.data) {
          setCos(loadedCos)
        }

        const resolvedDetails = withCoursePlanFormatDefaults(
          inputsRes.data?.extracted_details || undefined,
          course,
          displayName,
          loadedCos
        )
        resolvedDetails.co_pi_map = remapCoPiMapKeys(resolvedDetails.co_pi_map, renamedMap)
        resolvedDetails.assessment_tools = normalizeAssessmentToolsCoText(
          effectiveCourseCode,
          resolvedDetails.assessment_tools,
          renamedMap
        )
        if (!resolvedDetails.assessment_tools || resolvedDetails.assessment_tools.length === 0) {
          resolvedDetails.assessment_tools = buildInitialFacultyAssessmentTools(
            loadedCos,
            resolvedDetails.units
          )
        }
        if (inputsRes.data) {
          setSyllabusText(inputsRes.data.syllabus_text || '')
          setSyllabusFilePath(inputsRes.data.syllabus_file_path || null)
        }
        setDetails(resolvedDetails)

        if (mapRes.data) {
          const remapped = normalizeMappingsWithCourseCode(
            effectiveCourseCode,
            mapRes.data as CoPoMappingCell[],
            renamedMap
          )
          const restored = applyCoPiMap(remapped, resolvedDetails.co_pi_map)
          setMappings(
            enrichMappingsWithPis({
              cos: loadedCos,
              mappings: restored,
              piList: resolvedOutcomes.piList,
              existingCoPiMap: resolvedDetails.co_pi_map
            }).map((cell) => ({
              ...cell,
              justification: stripPiMentionsFromJustification(cell.justification)
            }))
          )
        }
        if (docsRes.data) {
          setVersions(docsRes.data as DocumentRecord[])
        }
      } catch (err) {
        toast({
          variant: 'error',
          title: 'Failed to load Course Plan data',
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

  // Persist current draft to Supabase
  const persistDraft = React.useCallback(async () => {
    const detailsWithPiMap: ExtractedCourseDetails = {
      ...details,
      co_pi_map: extractCoPiMap(mappings)
    }
    const { error: inputErr } = await supabase.from('course_inputs').upsert({
      course_id: course.id,
      syllabus_text: syllabusText,
      syllabus_file_path: syllabusFilePath,
      extracted_details: detailsWithPiMap,
      po_list: poList,
      pso_list: psoList,
      performance_indicators: piList
    })
    if (inputErr) throw inputErr

    // Sync COs cleanly
    const { error: delCoErr } = await supabase
      .from('course_outcomes')
      .delete()
      .eq('course_id', course.id)
    if (delCoErr) throw delCoErr

    if (cos.length > 0) {
      const { error: insCoErr } = await supabase.from('course_outcomes').insert(
        cos.map((co, idx) => ({
          course_id: course.id,
          co_code:
            co.co_code.trim() ||
            formatCoCodeForCourse(details.course_code || course.course_code, '', idx),
          description: co.description,
          bloom_level: co.bloom_level,
          units_modules: co.units_modules || [],
          is_from_syllabus: Boolean(co.is_from_syllabus),
          sort_order: idx
        }))
      )
      if (insCoErr) throw insCoErr
    }

    // Sync CO-PO Mapping cleanly
    const { error: delMapErr } = await supabase
      .from('co_po_mapping')
      .delete()
      .eq('course_id', course.id)
    if (delMapErr) throw delMapErr

    const validMappings = mappings.filter((m) => m.level > 0 || m.justification)
    if (validMappings.length > 0) {
      const { error: insMapErr } = await supabase.from('co_po_mapping').insert(
        validMappings.map((m) => ({
          course_id: course.id,
          co_code: m.co_code,
          po_code: m.po_code,
          level: m.level,
          justification: m.justification || ''
        }))
      )
      if (insMapErr) throw insMapErr
    }
  }, [supabase, course.id, syllabusText, syllabusFilePath, details, poList, psoList, piList, cos, mappings])

  const depsKey = React.useMemo(
    () =>
      JSON.stringify({
        syllabusText,
        syllabusFilePath,
        details,
        poList,
        psoList,
        piList,
        cos,
        mappings
      }),
    [syllabusText, syllabusFilePath, details, poList, psoList, piList, cos, mappings]
  )

  const { status: autosaveStatus, triggerNow } = useAutosave(!loading, depsKey, persistDraft)

  React.useEffect(() => {
    onAutosaveStatusChange?.(autosaveStatus)
  }, [autosaveStatus, onAutosaveStatusChange])

  const aiConfig = React.useMemo(
    () => ({ provider: settings.ai_provider, model: settings.ai_model }),
    [settings.ai_provider, settings.ai_model]
  )

  const handleUploadSyllabus = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !userId) return
    e.target.value = ''

    setBusyTask('syllabus_file')
    setProgressMsg('Reading syllabus file...')
    try {
      const text = await extractTextFromUploadedFile(file, (msg) => setProgressMsg(msg))
      const storagePath = `${userId}/${course.id}/syllabus_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const buf = await file.arrayBuffer()
      const { error } = await supabase.storage.from('uploads').upload(storagePath, buf, {
        upsert: true
      })
      if (error) throw error

      setSyllabusText(text)
      setSyllabusFilePath(storagePath)
      toast({
        variant: 'success',
        title: 'Syllabus Text Extracted',
        description: 'Review and edit the extracted syllabus text below before running AI extraction.'
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Syllabus Upload Failed',
        description: err instanceof Error ? err.message : 'Unknown error'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleUploadRawToState = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void,
    label: string
  ) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setBusyTask(label)
    setProgressMsg(`Extracting ${label}...`)
    try {
      const text = await extractTextFromUploadedFile(file, (msg) => setProgressMsg(msg))
      setter(text)
      toast({ variant: 'success', title: `${label} extracted`, description: 'Click Parse with AI.' })
    } catch (err) {
      toast({
        variant: 'error',
        title: `Failed to read ${label}`,
        description: err instanceof Error ? err.message : 'Unknown error'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleParsePoPso = async () => {
    if (!poRawText.trim()) {
      toast({ variant: 'warning', title: 'Missing Input', description: 'Paste or upload PO/PSO text first.' })
      return
    }
    if (poList.length > 0 || psoList.length > 0) {
      const ok = await confirm({
        title: 'Replace existing PO / PSO list?',
        description: 'Parsing new POs and PSOs will replace the current items in your Reference POs & PSOs list.',
        confirmLabel: 'Replace List'
      })
      if (!ok) return
    }

    setBusyTask('parse_po_pso')
    setProgressMsg('Parsing POs & PSOs with AI...')
    try {
      const res = await invokeAiTask({
        task: 'parse_po_pso',
        payload: { rawText: poRawText },
        schema: ParsePoPsoOutputSchema,
        llm: aiConfig
      })
      setPoList(res.po_list)
      setPsoList(res.pso_list)
      toast({
        variant: 'success',
        title: 'POs & PSOs Parsed',
        description: `Extracted ${res.po_list.length} POs and ${res.pso_list.length} PSOs.`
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

  const handleParsePi = async () => {
    if (!piRawText.trim()) {
      toast({ variant: 'warning', title: 'Missing Input', description: 'Paste or upload Performance Indicators first.' })
      return
    }
    if (piList.length > 0) {
      const ok = await confirm({
        title: 'Replace Performance Indicators?',
        description: 'Parsing new indicators will replace the existing Performance Indicators table.',
        confirmLabel: 'Replace PIs'
      })
      if (!ok) return
    }

    setBusyTask('parse_pi')
    setProgressMsg('Parsing Performance Indicators with AI...')
    try {
      const res = await invokeAiTask({
        task: 'parse_performance_indicators',
        payload: {
          rawText: piRawText,
          poCodes: [...poList.map((p) => p.code), ...psoList.map((p) => p.code)]
        },
        schema: ParsePiOutputSchema,
        llm: aiConfig
      })
      setPiList(res.performance_indicators)
      toast({
        variant: 'success',
        title: 'Performance Indicators Parsed',
        description: `Extracted ${res.performance_indicators.length} Performance Indicators.`
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'PI Parsing Failed',
        description: err instanceof Error ? err.message : 'AI error'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleResetPresetOutcomes = async () => {
    const ok = await confirm({
      title: 'Reset Outcomes & PIs to Departmental Standard?',
      description:
        'This restores the built-in Modified 11 POs, 2 PSOs, and 114 Performance Indicators for the Department of Computer Engineering.',
      confirmLabel: 'Reset to Standard'
    })
    if (!ok) return
    const seed = buildDefaultOutcomesSeed()
    setPoList(seed.poList)
    setPsoList(seed.psoList)
    setPiList(seed.piList)
    toast({
      variant: 'success',
      title: 'Departmental Preset Restored',
      description: `Loaded ${seed.poList.length} POs, ${seed.psoList.length} PSOs, and ${seed.piList.length} Performance Indicators.`
    })
  }

  const handleExtractCoursePlan = async () => {
    if (syllabusText.trim().length < 30) {
      toast({
        variant: 'warning',
        title: 'Syllabus Required',
        description: 'Paste or upload the course syllabus before extracting units and COs.'
      })
      return
    }
    if ((cos.length > 0 || details.units.length > 0) && editedDetailsOrCos) {
      const ok = await confirm({
        title: 'Overwrite Manual Course Plan Edits?',
        description:
          'You have manual edits in Course Details or Course Outcomes. Regenerating will replace them with fresh AI extraction.',
        confirmLabel: 'Regenerate & Overwrite'
      })
      if (!ok) return
    }

    setBusyTask('extract_course_plan')
    setProgressMsg('Analyzing syllabus, units, textbooks, and Course Outcomes...')
    try {
      const res = await invokeAiTask({
        task: 'extract_course_plan',
        payload: {
          syllabusText,
          courseCode: course.course_code,
          courseTitle: course.course_title,
          semester: course.semester,
          program: course.program,
          department: course.department
        },
        schema: ExtractCoursePlanOutputSchema,
        llm: aiConfig
      })
      const activeCourseCode =
        details.course_code?.trim() ||
        res.extracted_details.course_code?.trim() ||
        course.course_code
      const { cos: normalizedCos } = normalizeCourseOutcomes(activeCourseCode, res.course_outcomes)

      const cleanCos = normalizedCos.map((c) => ({
        ...c,
        description: replaceGenericCoTokensInText(activeCourseCode, c.description)
      }))

      const nextDetails = withCoursePlanFormatDefaults(
        {
          ...res.extracted_details,
          course_code: details.course_code?.trim() || res.extracted_details.course_code,
          course_title: details.course_title?.trim() || res.extracted_details.course_title,
          syllabus_note: details.syllabus_note?.trim() || res.extracted_details.syllabus_note,
          prerequisites: details.prerequisites?.trim() || res.extracted_details.prerequisites,
          knowledge_profile: resolveActiveWks(
            res.extracted_details.knowledge_profile,
            details.knowledge_profile
          ),
          objectives:
            (details.objectives || []).some((o) => o.trim().length > 0)
              ? details.objectives
              : res.extracted_details.objectives,
          institution_name: details.institution_name,
          instructor_name: details.instructor_name,
          session_period: details.session_period,
          program_label: details.program_label,
          hod_label: details.hod_label,
          rubrics: details.rubrics,
          assessment_tools: normalizeAssessmentToolsCoText(
            activeCourseCode,
            syncAssessmentToolsWithExtractedSyllabus(
              details.assessment_tools,
              cleanCos,
              res.extracted_details.units
            )
          ),
          co_pi_map: details.co_pi_map
        },
        course,
        displayName,
        cleanCos
      )
      setDetails(nextDetails)
      setCos(cleanCos)
      setEditedDetailsOrCos(false)
      toast({
        variant: 'success',
        title: 'Course Plan Extracted',
        description: `Extracted ${res.extracted_details.units.length} units and ${cleanCos.length} Course Outcomes.`
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Course Extraction Failed',
        description: err instanceof Error ? err.message : 'AI extraction failed'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const DEFAULT_WKS = ['WK2', 'WK3', 'WK4', 'WK5', 'WK6']

  const resolveActiveWks = (
    primary?: readonly string[] | null,
    secondary?: readonly string[] | null
  ): string[] => {
    const validSet = new Set(ALL_WK_CODES)
    const normalize = (list?: readonly string[] | null) =>
      (list ?? [])
        .map((wk) => wk.trim().toUpperCase())
        .filter((wk) => validSet.has(wk))
    const first = normalize(primary)
    if (first.length > 0) return Array.from(new Set(first))
    const second = normalize(secondary)
    if (second.length > 0) return Array.from(new Set(second))
    return DEFAULT_WKS
  }

  const buildExtraCandidateOutcomes = (
    _activePoList: readonly POItem[],
    activePsoList: readonly PSOItem[]
  ): string[] => {
    return activePsoList.map((pso) => pso.code.trim().toUpperCase()).filter(Boolean)
  }

  const buildCoMatrixInput = (
    courseTitle: string,
    coList: readonly CourseOutcome[],
    units: ReadonlyArray<{ unit_number: string; title: string; topics: string[] }>,
    assessments: ReadonlyArray<{ tool_name: string; co_codes?: string }> = details.assessment_tools || []
  ) =>
    coList.map((co) => {
      const mappedUnits = units.filter((u) =>
        (co.units_modules || []).some(
          (m) => m.trim().toLowerCase() === u.unit_number.trim().toLowerCase()
        )
      )
      const relevantUnits = mappedUnits.length > 0 ? mappedUnits : units
      const unitSummary = relevantUnits
        .slice(0, 3)
        .map((u) => `${u.unit_number} (${u.title}): ${(u.topics || []).slice(0, 6).join(', ')}`)
        .join(' | ')
      const matchingAssessments = assessments
        .filter((a) => (a.co_codes || '').toUpperCase().includes(co.co_code.toUpperCase()))
        .map((a) => a.tool_name)
        .filter(Boolean)
      return {
        co_code: co.co_code,
        description: co.description,
        coContext: `Course: ${courseTitle} (${details.course_type ?? 'theory'})${unitSummary ? `\nUnits: ${unitSummary}` : ''}${matchingAssessments.length > 0 ? `\nAssessments: ${matchingAssessments.join(', ')}` : ''}`
      }
    })

  const applyConfirmedPiSelection = (
    nextSelection: Record<string, Record<string, string[]>>,
    nextJustifications?: Record<string, Record<string, string>>
  ) => {
    const activeCode = details.course_code?.trim() || course.course_code
    const activeWks = resolveActiveWks(details.knowledge_profile)
    const extraOutcomes = buildExtraCandidateOutcomes(poList, psoList)
    const outcomeCodes = Array.from(
      new Set([...getCandidatePosForWks(activeWks), ...extraOutcomes])
    )
    const built = build_matrix_from_selections({
      cos,
      selectedPisByCo: nextSelection,
      catalog: loadPiCatalog(piList),
      outcomeCodes,
      justificationsByCo: nextJustifications ?? details.pi_justifications_by_co
    })
    const enrichedMappings = normalizeMappingsWithCourseCode(
      activeCode,
      built.mappings
    ).map((cell) => ({
      ...cell,
      justification: stripPiMentionsFromJustification(cell.justification)
    }))
    setMappings(enrichedMappings)
    setDetails((prev) => ({
      ...prev,
      pi_selection_by_co: built.piSelectionsByCo,
      pi_justifications_by_co: nextJustifications ?? prev.pi_justifications_by_co,
      pi_selection_confirmed: true,
      co_pi_map: extractCoPiMap(enrichedMappings)
    }))
    setEditedMatrix(false)
    toast({
      variant: 'success',
      title: 'PI Selection Confirmed',
      description: 'CO–PO–PSO matrix recalculated deterministically from confirmed PIs.'
    })
  }

  const handleGenerateMatrix = async (forceRepropose = false) => {
    if (cos.length === 0) {
      toast({ variant: 'warning', title: 'No Course Outcomes', description: 'Extract or add COs first.' })
      return
    }
    if (poList.length === 0 && psoList.length === 0) {
      toast({ variant: 'warning', title: 'No POs/PSOs', description: 'Parse or enter POs and PSOs first.' })
      return
    }

    // PART B.4: Reuse stored confirmed selection unless user explicitly asks to re-propose
    if (!forceRepropose && details.pi_selection_confirmed && details.pi_selection_by_co) {
      applyConfirmedPiSelection(details.pi_selection_by_co, details.pi_justifications_by_co)
      return
    }

    if (mappings.length > 0 && editedMatrix) {
      const ok = await confirm({
        title: 'Re-propose PIs & Overwrite Edits?',
        description:
          'You have manual correlation or justification edits in the CO–PO–PSO matrix. Propose fresh PIs from AI?',
        confirmLabel: 'Re-propose PIs'
      })
      if (!ok) return
    }

    const activeWks = resolveActiveWks(details.knowledge_profile)
    const extraOutcomes = buildExtraCandidateOutcomes(poList, psoList)
    const activeTitle = details.course_title?.trim() || course.course_title

    setBusyTask('generate_co_po_mapping')
    setProgressMsg('Proposing PIs per CO from CO wording, units, and assessments...')
    try {
      const proposedJustifications: Record<string, Record<string, string>> = {}
      const built = await build_matrix({
        cos: buildCoMatrixInput(activeTitle, cos, details.units || []),
        knowledgeProfile: activeWks,
        extraOutcomes,
        catalog: loadPiCatalog(piList),
        selectPisWithLlm: async ({ coText, coContext, candidateCatalog }) => {
          const res = await invokeAiTask({
            task: 'select_co_pis',
            payload: { coText, coContext, candidateCatalog },
            schema: SelectCoPisOutputSchema,
            llm: aiConfig
          })
          const matchedCo = cos.find((c) => c.description.trim() === coText.trim())
          if (matchedCo && res.justifications) {
            proposedJustifications[matchedCo.co_code] = res.justifications
          }
          return res.selected_pis
        }
      })
      setDetails((prev) => ({
        ...prev,
        knowledge_profile: activeWks,
        pi_selection_by_co: built.piSelectionsByCo,
        pi_justifications_by_co: proposedJustifications,
        pi_selection_confirmed: false
      }))
      toast({
        variant: 'success',
        title: 'PIs Proposed — Review & Confirm',
        description: 'Review or edit the ticked PIs below and click Confirm PI Selection to update the matrix.'
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'PI Proposal Failed',
        description: err instanceof Error ? err.message : 'AI mapping failed'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleGenerateCoursePlanNow = async () => {
    if (syllabusText.trim().length < 30) {
      toast({
        variant: 'warning',
        title: 'Syllabus Copy Required',
        description:
          'Please upload or paste your syllabus copy containing Course Outcomes before generating.'
      })
      return
    }
    if (
      (cos.length > 0 || details.units.length > 0 || mappings.length > 0) &&
      (editedDetailsOrCos || editedMatrix)
    ) {
      const ok = await confirm({
        title: 'Regenerate Course Plan & Overwrite Manual Edits?',
        description:
          'You have manual edits in the Course Plan or CO–PO matrix. Regenerating will replace extracted items and AI mappings while keeping your Faculty Header and Assessment dates.',
        confirmLabel: 'Regenerate Now'
      })
      if (!ok) return
    }

    const activeOutcomes =
      poList.length === 0 && psoList.length === 0 ? buildDefaultOutcomesSeed().poList : poList
    const activePsos =
      poList.length === 0 && psoList.length === 0 ? buildDefaultOutcomesSeed().psoList : psoList
    const activePis = piList.length === 0 ? buildDefaultOutcomesSeed().piList : piList

    setBusyTask('generate_full_course_plan')
    setProgressMsg('Step 1/2 — Reading syllabus, units, Course Outcomes & reading references...')
    try {
      const extracted = await invokeAiTask({
        task: 'extract_course_plan',
        payload: {
          syllabusText,
          courseCode: details.course_code || course.course_code,
          courseTitle: details.course_title || course.course_title,
          semester: course.semester,
          program: course.program,
          department: course.department
        },
        schema: ExtractCoursePlanOutputSchema,
        llm: aiConfig
      })

      const activeCourseCode =
        details.course_code?.trim() ||
        extracted.extracted_details.course_code?.trim() ||
        course.course_code
      const { cos: normalizedCos } = normalizeCourseOutcomes(
        activeCourseCode,
        extracted.course_outcomes
      )

      setProgressMsg(
        'Step 2/2 — Selecting PIs per CO and computing CO–PO–PSO matrix from Knowledge Profile...'
      )
      const syncedTools = normalizeAssessmentToolsCoText(
        activeCourseCode,
        syncAssessmentToolsWithExtractedSyllabus(
          details.assessment_tools,
          normalizedCos,
          extracted.extracted_details.units
        )
      )

      const activeWks = resolveActiveWks(
        extracted.extracted_details.knowledge_profile,
        details.knowledge_profile
      )
      const extraOutcomes = buildExtraCandidateOutcomes(activeOutcomes, activePsos)
      const activeTitle =
        details.course_title?.trim() ||
        extracted.extracted_details.course_title?.trim() ||
        course.course_title
      const proposedJustifications: Record<string, Record<string, string>> = {}
      const built =
        details.pi_selection_confirmed && details.pi_selection_by_co
          ? build_matrix_from_selections({
              cos: normalizedCos,
              selectedPisByCo: details.pi_selection_by_co,
              catalog: loadPiCatalog(activePis),
              outcomeCodes: Array.from(
                new Set([...getCandidatePosForWks(activeWks), ...extraOutcomes])
              ),
              justificationsByCo: details.pi_justifications_by_co
            })
          : await build_matrix({
              cos: buildCoMatrixInput(
                activeTitle,
                normalizedCos,
                extracted.extracted_details.units || [],
                syncedTools
              ),
              knowledgeProfile: activeWks,
              extraOutcomes,
              catalog: loadPiCatalog(activePis),
              selectPisWithLlm: async ({ coText, coContext, candidateCatalog }) => {
                const res = await invokeAiTask({
                  task: 'select_co_pis',
                  payload: { coText, coContext, candidateCatalog },
                  schema: SelectCoPisOutputSchema,
                  llm: aiConfig
                })
                const matchedCo = normalizedCos.find((c) => c.description.trim() === coText.trim())
                if (matchedCo && res.justifications) {
                  proposedJustifications[matchedCo.co_code] = res.justifications
                }
                return res.selected_pis
              }
            })

      const enrichedMappings = normalizeMappingsWithCourseCode(
        activeCourseCode,
        built.mappings
      ).map((cell) => ({
        ...cell,
        justification: stripPiMentionsFromJustification(cell.justification)
      }))

      const cleanCos = normalizedCos.map((co) => ({
        ...co,
        description: replaceGenericCoTokensInText(activeCourseCode, co.description)
      }))

      const mergedDetails = withCoursePlanFormatDefaults(
        {
          ...extracted.extracted_details,
          course_code: details.course_code?.trim() || extracted.extracted_details.course_code,
          course_title: details.course_title?.trim() || extracted.extracted_details.course_title,
          syllabus_note:
            details.syllabus_note?.trim() || extracted.extracted_details.syllabus_note,
          prerequisites:
            details.prerequisites?.trim() || extracted.extracted_details.prerequisites,
          knowledge_profile: activeWks,
          objectives:
            (details.objectives || []).some((o) => o.trim().length > 0)
              ? details.objectives
              : extracted.extracted_details.objectives,
          institution_name: details.institution_name,
          instructor_name: details.instructor_name,
          session_period: details.session_period,
          program_label: details.program_label,
          hod_label: details.hod_label,
          rubrics: details.rubrics,
          assessment_tools: syncedTools,
          pi_selection_by_co: built.piSelectionsByCo,
          pi_justifications_by_co:
            Object.keys(proposedJustifications).length > 0
              ? proposedJustifications
              : details.pi_justifications_by_co,
          pi_selection_confirmed: details.pi_selection_confirmed ?? false,
          co_pi_map: extractCoPiMap(enrichedMappings)
        },
        course,
        displayName,
        cleanCos
      )

      setDetails(mergedDetails)
      setCos(cleanCos)
      setMappings(enrichedMappings)
      setEditedDetailsOrCos(false)
      setEditedMatrix(false)

      toast({
        variant: 'success',
        title: 'Final Course Plan Generated',
        description: `Generated ${normalizedCos.length} COs, Competencies, PIs, Matrix, and Assessment schedule in standard format.`
      })

      setTimeout(() => {
        document.getElementById('cp-final-plan')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        })
      }, 150)
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Course Plan Generation Failed',
        description: err instanceof Error ? err.message : 'AI generation failed'
      })
    } finally {
      setBusyTask(null)
      setProgressMsg(null)
    }
  }

  const handleToggleCellPi = (coCode: string, poCode: string, piCode: string) => {
    const normTarget = normalizePiCode(piCode)
    setEditedMatrix(true)
    setMappings((prev) => {
      const next = prev.map((cell) => {
        if (cell.co_code !== coCode || cell.po_code !== poCode) return cell
        const current = cell.pi_codes ?? []
        const exists = current.some((p) => normalizePiCode(p) === normTarget)
        const updatedPis = exists
          ? current.filter((p) => normalizePiCode(p) !== normTarget)
          : [...current, piCode]
        return { ...cell, pi_codes: updatedPis }
      })
      return next
    })
  }

  const handleTemplateSelected = async (template: TemplateRecord) => {
    const { error } = await supabase
      .from('courses')
      .update({ course_plan_template_id: template.id })
      .eq('id', course.id)
    if (error) {
      toast({ variant: 'error', title: 'Failed to link template', description: error.message })
      return
    }
    setActiveTemplate(template)
    onCourseUpdated({ ...course, course_plan_template_id: template.id })
  }

  const handleTemplateCleared = async () => {
    const { error } = await supabase
      .from('courses')
      .update({ course_plan_template_id: null })
      .eq('id', course.id)
    if (error) {
      toast({ variant: 'error', title: 'Failed to reset template', description: error.message })
      return
    }
    setActiveTemplate(null)
    onCourseUpdated({ ...course, course_plan_template_id: null })
  }

  const buildPayload = (): CourseFileRenderPayload => ({
    course,
    facultyName: details.instructor_name || displayName,
    details,
    poList,
    psoList,
    performanceIndicators: piList,
    cos,
    mappings,
    averageMode: settings.matrix_average_mode
  })

  const handleGenerateAndDownload = async () => {
    if (!userId) return
    if (cos.length === 0) {
      toast({ variant: 'warning', title: 'Incomplete Course Plan', description: 'Click "Generate Course Plan Now" or add Course Outcomes first.' })
      return
    }
    const usesStaleBuiltinSample = activeTemplate?.name === 'Course_Plan_Sample_Template.docx'
    if (
      activeTemplate &&
      !usesStaleBuiltinSample &&
      activeTemplate.mode === 'plain' &&
      !activeTemplate.is_confirmed
    ) {
      toast({
        variant: 'warning',
        title: 'Confirm Template Mapping',
        description: 'Click "Confirm Mapping" in the Custom Template panel before generating.'
      })
      return
    }

    setBusyTask('generate_docx')
    setProgressMsg('Generating formatted Word document (.docx)...')
    try {
      await triggerNow()

      const payload = buildPayload()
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
          documentType: 'course_plan'
        })
      } else {
        const standardBytes = await generateSamplePlaceholderTemplate('course_plan')
        const standardBuffer = standardBytes.buffer.slice(
          standardBytes.byteOffset,
          standardBytes.byteOffset + standardBytes.byteLength
        ) as ArrayBuffer
        docxBytes = fillPlaceholderTemplate(standardBuffer, buildDocxTemplateContext(payload))
      }

      const nextVersion = (versions[0]?.version ?? 0) + 1
      const filePath = `${userId}/${course.id}/course_plan_v${nextVersion}.docx`

      const { error: upErr } = await supabase.storage
        .from('generated')
        .upload(filePath, docxBytes, {
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          upsert: true
        })
      if (upErr) throw upErr

      const { data: docRow, error: docErr } = await supabase
        .from('documents')
        .insert({
          course_id: course.id,
          type: 'course_plan',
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
          course_plan_done: true,
          status: course.lecture_plan_done && course.practical_plan_done ? 'completed' : 'in_progress'
        })
        .eq('id', course.id)
        .select('*')
        .single()
      if (courseErr) throw courseErr

      setVersions((prev) => [docRow as DocumentRecord, ...prev])
      onCourseUpdated(updatedCourse as CourseRecord)

      const saveRes = await window.electronApi.saveDocxDialog(
        `${course.course_code}_Course_Plan_v${nextVersion}.docx`,
        docxBytes
      )

      toast({
        variant: 'success',
        title: `Course Plan v${nextVersion} Saved & Tab 2 Unlocked`,
        description: saveRes.saved
          ? `Downloaded to ${saveRes.filePath}`
          : 'Saved to cloud version history. Lecture Plan tab is now unlocked!'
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

  const matrixSummary = React.useMemo(
    () => computeCoPoMatrixSummary(cos, poList, psoList, mappings, settings.matrix_average_mode),
    [cos, poList, psoList, mappings, settings.matrix_average_mode]
  )

  const mappedCount = React.useMemo(
    () => mappings.filter((m) => m.level > 0).length,
    [mappings]
  )

  const hasGeneratedPlan = React.useMemo(
    () => cos.length > 0 || details.units.length > 0 || mappings.length > 0,
    [cos.length, details.units.length, mappings.length]
  )

  const previewSelectedPis = React.useMemo(
    () => buildSelectedPiRows(mappings, piList),
    [mappings, piList]
  )

  const previewCoPiRows = React.useMemo(
    () => buildCoPiCompetencyRows({ cos, poList, psoList, mappings, piList }),
    [cos, poList, psoList, mappings, piList]
  )

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <p className="text-xs text-slate-500">Loading Course Plan workspace...</p>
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
          { id: 'cp-step-syllabus', label: '1. Syllabus Copy', done: syllabusText.trim().length >= 20 },
          { id: 'cp-step-faculty-inputs', label: '2. Faculty Inputs', done: (details.assessment_tools?.length ?? 0) > 0 },
          { id: 'cp-final-plan', label: '3. Final Course Plan', done: hasGeneratedPlan },
          { id: 'cp-step-matrix', label: '4. CO–PO Matrix', done: mappedCount > 0 },
          {
            id: 'cp-step-template',
            label: '5. Export .docx',
            done: Boolean(hasGeneratedPlan && (!activeTemplate || activeTemplate.mode === 'placeholder' || activeTemplate.is_confirmed))
          }
        ]}
      />

      {progressMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/95 border-l-[3px] border-l-primary bg-white px-4 py-3 text-sm font-medium text-slate-800 shadow-card">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>{progressMsg}</span>
        </div>
      )}

      {/* Step 1: Upload Syllabus Copy (Containing Course Outcomes) + Built-in Outcomes Reference */}
      <Card id="cp-step-syllabus" className="scroll-mt-32 overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-slate-900">
                <span className="step-pill">01</span>
                Upload Syllabus Copy (Containing Course Outcomes)
                {syllabusText.trim().length >= 20 && (
                  <Badge variant="success" className="ml-1 text-[10px]">
                    Syllabus Ready
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>
                Upload your syllabus PDF/DOCX/TXT (with Course Outcomes) or paste the syllabus copy
                below. Departmental POs, PSOs &amp; PIs are already built in.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={syllabusFileRef}
                type="file"
                accept=".pdf,.docx,.txt"
                className="hidden"
                onChange={(e) => void handleUploadSyllabus(e)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!!busyTask}
                onClick={() => syllabusFileRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Syllabus PDF / DOCX
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <Textarea
            value={syllabusText}
            onChange={(e) => setSyllabusText(e.target.value)}
            placeholder="Paste syllabus copy containing Course Outcomes (e.g., CMP304.1 / CO1...), Unit/Module contents, hours, textbooks, and reference books..."
            className="min-h-[168px] text-[13px] leading-relaxed"
          />

          <OutcomeLibraryPanel
            poList={poList}
            psoList={psoList}
            piList={piList}
            poRawText={poRawText}
            piRawText={piRawText}
            busyTask={busyTask}
            onPoListChange={setPoList}
            onPsoListChange={setPsoList}
            onPiListChange={setPiList}
            onPoRawTextChange={setPoRawText}
            onPiRawTextChange={setPiRawText}
            onUploadRawFile={handleUploadRawToState}
            onParsePoPso={handleParsePoPso}
            onParsePi={handleParsePi}
            onResetToPreset={handleResetPresetOutcomes}
          />
        </CardContent>
      </Card>

      {/* Step 2: Faculty-Populated Sections Before Generation */}
      <FacultyInputsPanel
        course={course}
        details={details}
        cos={cos}
        hasGeneratedPlan={hasGeneratedPlan}
        onDetailsChange={setDetails}
        onMarkEdited={() => setEditedDetailsOrCos(true)}
      />

      {/* Primary Action Bar: Generate Course Plan Now */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-200/80 bg-gradient-to-r from-navy-950/[0.04] via-blue-50/70 to-indigo-50/50 px-5 py-4 shadow-sm">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
            <span>Ready to Generate Course Plan in Standard Institutional Format</span>
            {hasGeneratedPlan && (
              <Badge variant="success" className="text-[10px]">
                Generated &amp; Editable Below
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-600">
            Uses your uploaded syllabus Course Outcomes, faculty schedule above, and pre-loaded{' '}
            <strong className="font-medium text-slate-800">
              {poList.length} POs • {psoList.length} PSOs • {piList.length} PIs
            </strong>{' '}
            to generate the complete editable Course Plan (including Selected PIs, CO–PI Competency
            table, Matrix &amp; Justifications).
          </p>
        </div>

        <Button
          type="button"
          size="lg"
          disabled={!!busyTask || syllabusText.trim().length < 20}
          onClick={() => void handleGenerateCoursePlanNow()}
          className="h-10 shrink-0 px-5 text-sm font-semibold shadow-sm"
        >
          {busyTask === 'generate_full_course_plan' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          {hasGeneratedPlan ? 'Regenerate Course Plan Now' : 'Generate Course Plan Now'}
        </Button>
      </div>

      {/* Step 3: Final Generated & Editable Course Plan (Standard Sample Layout) */}
      {hasGeneratedPlan && (
        <div id="cp-final-plan" className="scroll-mt-32 space-y-6">
          <CoursePlanDocumentEditor
            course={course}
            details={details}
            cos={cos}
            busy={!!busyTask}
            canRegenerate={syllabusText.trim().length >= 20}
            onDetailsChange={setDetails}
            onCosChange={setCos}
            onMarkEdited={() => setEditedDetailsOrCos(true)}
            onRegenerate={() => void handleExtractCoursePlan()}
            headerActions={
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewOpen(true)}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview Layout
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!!busyTask}
                  onClick={() => void handleGenerateAndDownload()}
                >
                  <FileDown className="h-3.5 w-3.5" />
                  Download .docx
                </Button>
              </>
            }
            outcomeMappingSlot={
              <div className="space-y-6 rounded-xl border border-slate-200/90 bg-slate-50/40 p-4">
                {/* Sections 5 & 6: Performance Indicators & Mapping of COs with PIs */}
                <CoPiMappingSection
                  cos={cos}
                  poList={poList}
                  psoList={psoList}
                  piList={piList}
                  mappings={mappings}
                  onToggleCellPi={handleToggleCellPi}
                />

                {/* Sections 7 & 8: Mapping of CO with PO/PSO & Justification */}
                <div
                  id="cp-step-matrix"
                  className="scroll-mt-32 space-y-3 border-t border-slate-200/80 pt-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-semibold text-slate-900">
                          Mapping of CO with PO / PSO :- &amp; Justifications
                        </h4>
                        {mappedCount > 0 && (
                          <Badge variant="success" className="text-[10px] tabular-nums">
                            {mappedCount} mapped cells
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Click any cell (0–3) or edit justifications directly. Adding a correlation
                        automatically selects matching Competencies &amp; PIs above.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={details.course_type ?? 'theory'}
                        onChange={(e) =>
                          setDetails((prev) => ({
                            ...prev,
                            course_type: e.target.value as CourseKind
                          }))
                        }
                        className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700"
                        title="Course Type for Bloom Level Validation"
                      >
                        <option value="theory">Theory (L2–L5)</option>
                        <option value="lab">Lab (L3–L5)</option>
                        <option value="mini-project">Mini-Project (L1–L6)</option>
                        <option value="major-project">Major Project (L1–L6)</option>
                      </select>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          !!busyTask ||
                          cos.length === 0 ||
                          (poList.length === 0 && psoList.length === 0)
                        }
                        onClick={() => void handleGenerateMatrix(true)}
                      >
                        {busyTask === 'generate_co_po_mapping' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        {details.pi_selection_by_co ? 'Re-propose PIs (AI)' : 'Propose PIs (AI)'}
                      </Button>
                    </div>
                  </div>

                  {(() => {
                    const activeSelection = details.pi_selection_by_co ?? {}
                    const warnings = validateCoursePlanMappings({
                      cos,
                      courseType: details.course_type ?? 'theory',
                      selectedPisByCo: activeSelection,
                      assessments: details.assessment_tools
                    })
                    const catalog = loadPiCatalog(piList)
                    const activeWks = resolveActiveWks(details.knowledge_profile)
                    const candidateOutcomes = Array.from(
                      new Set([
                        ...getCandidatePosForWks(activeWks),
                        ...buildExtraCandidateOutcomes(poList, psoList)
                      ])
                    )

                    return (
                      <>
                        {warnings.length > 0 && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
                            <p className="font-semibold">Validation Warnings (not auto-fixed):</p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4">
                              {warnings.map((w) => (
                                <li key={w.id}>{w.message}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {Object.keys(activeSelection).length > 0 && (
                          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="text-xs font-semibold text-slate-800">
                                  PI Selection Proposal &amp; Confirmation (CO × PO/PSO)
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  Toggle PI ticks or edit justifications below, then confirm to lock the deterministic matrix.
                                </p>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant={details.pi_selection_confirmed ? 'outline' : 'default'}
                                onClick={() =>
                                  applyConfirmedPiSelection(
                                    activeSelection,
                                    details.pi_justifications_by_co
                                  )
                                }
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {details.pi_selection_confirmed
                                  ? 'Recompute Matrix from Confirmed PIs'
                                  : 'Confirm PI Selection & Build Matrix'}
                              </Button>
                            </div>

                            <div className="max-h-72 overflow-auto rounded border border-slate-200 bg-white">
                              <table className="w-full border-collapse text-[11px]">
                                <thead>
                                  <tr className="border-b border-slate-200 bg-slate-100/80 text-left">
                                    <th className="px-2 py-1.5 font-semibold text-slate-700">CO</th>
                                    <th className="px-2 py-1.5 font-semibold text-slate-700">PO/PSO</th>
                                    <th className="px-2 py-1.5 font-semibold text-slate-700">Ticked PIs</th>
                                    <th className="px-2 py-1.5 font-semibold text-slate-700">n / Total (%) → Level</th>
                                    <th className="px-2 py-1.5 font-semibold text-slate-700">Justification</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {cos.flatMap((co) =>
                                    candidateOutcomes.map((poCode) => {
                                      const entry = catalog[poCode]
                                      if (!entry) return null
                                      const allPisForPo = entry.competencies.flatMap((c) => c.pis)
                                      const ticked = activeSelection[co.co_code]?.[poCode] ?? []
                                      const total = entry.totalPis
                                      const pct = total > 0 ? ((ticked.length / total) * 100).toFixed(1) : '0.0'
                                      const lvl = compute_level(ticked.length, total)
                                      const justifText =
                                        details.pi_justifications_by_co?.[co.co_code]?.[poCode] ?? ''

                                      return (
                                        <tr
                                          key={`${co.co_code}-${poCode}`}
                                          className="border-b border-slate-100 align-top"
                                        >
                                          <td className="whitespace-nowrap px-2 py-1.5 font-semibold text-slate-800">
                                            {co.co_code}
                                          </td>
                                          <td className="whitespace-nowrap px-2 py-1.5 font-medium text-slate-700">
                                            {poCode}
                                          </td>
                                          <td className="px-2 py-1.5">
                                            <div className="flex flex-wrap gap-1">
                                              {allPisForPo.map((pi) => {
                                                const isTicked = ticked.includes(pi.id)
                                                return (
                                                  <button
                                                    key={pi.id}
                                                    type="button"
                                                    title={pi.description}
                                                    onClick={() => {
                                                      const nextTicked = isTicked
                                                        ? ticked.filter((id) => id !== pi.id)
                                                        : [...ticked, pi.id]
                                                      setDetails((prev) => ({
                                                        ...prev,
                                                        pi_selection_confirmed: false,
                                                        pi_selection_by_co: {
                                                          ...(prev.pi_selection_by_co ?? {}),
                                                          [co.co_code]: {
                                                            ...(prev.pi_selection_by_co?.[co.co_code] ?? {}),
                                                            [poCode]: nextTicked
                                                          }
                                                        }
                                                      }))
                                                    }}
                                                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                                                      isTicked
                                                        ? 'border-blue-600 bg-blue-600 text-white'
                                                        : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'
                                                    }`}
                                                  >
                                                    {pi.id}
                                                  </button>
                                                )
                                              })}
                                            </div>
                                          </td>
                                          <td className="whitespace-nowrap px-2 py-1.5 font-mono text-slate-700">
                                            {ticked.length}/{total} ({pct}%) →{' '}
                                            <span className="font-bold">{lvl}</span>
                                          </td>
                                          <td className="px-2 py-1.5">
                                            <input
                                              type="text"
                                              value={justifText}
                                              placeholder="One-line justification..."
                                              onChange={(e) => {
                                                const val = e.target.value
                                                setDetails((prev) => ({
                                                  ...prev,
                                                  pi_justifications_by_co: {
                                                    ...(prev.pi_justifications_by_co ?? {}),
                                                    [co.co_code]: {
                                                      ...(prev.pi_justifications_by_co?.[co.co_code] ?? {}),
                                                      [poCode]: val
                                                    }
                                                  }
                                                }))
                                              }}
                                              className="w-full min-w-[180px] rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-700"
                                            />
                                          </td>
                                        </tr>
                                      )
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </>
                    )
                  })()}

                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-700">Knowledge Profile (WKs):</span>
                    {ALL_WK_CODES.map((wk) => {
                      const activeWks = resolveActiveWks(details.knowledge_profile)
                      const selected = activeWks.includes(wk)
                      return (
                        <button
                          key={wk}
                          type="button"
                          onClick={() => {
                            const next = selected
                              ? activeWks.filter((item) => item !== wk)
                              : [...activeWks, wk]
                            setEditedDetailsOrCos(true)
                            setDetails((prev) => ({ ...prev, knowledge_profile: next }))
                          }}
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                            selected
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {wk}
                        </button>
                      )
                    })}
                    <span className="ml-1 text-[11px] text-slate-500">
                      Candidate POs &amp; PSOs:{' '}
                      {[
                        ...getCandidatePosForWks(resolveActiveWks(details.knowledge_profile)),
                        ...buildExtraCandidateOutcomes(poList, psoList)
                      ]
                        .filter((v, i, a) => a.indexOf(v) === i)
                        .join(', ') || 'None'}
                    </span>
                  </div>

                  <CoPoMatrixGrid
                    cos={cos}
                    poList={poList}
                    psoList={psoList}
                    mappings={mappings}
                    averageMode={settings.matrix_average_mode}
                    onChange={(next) => {
                      setEditedMatrix(true)
                      const prevLookup = new Map(
                        mappings.map((m) => [`${m.co_code}::${m.po_code}`, m])
                      )
                      const preserved = next.map((cell) => {
                        const prevCell = prevLookup.get(`${cell.co_code}::${cell.po_code}`)
                        if (cell.level > 0 && (!cell.pi_codes || cell.pi_codes.length === 0)) {
                          if (prevCell?.pi_codes && prevCell.pi_codes.length > 0) {
                            return { ...cell, pi_codes: prevCell.pi_codes }
                          }
                          return enrichMappingsWithPis({ cos, mappings: [cell], piList })[0]
                        }
                        return cell
                      })
                      setMappings(preserved)
                    }}
                  />
                </div>
              </div>
            }
          />
        </div>
      )}

      {/* Export Bar, Optional Custom Word Template & Version History */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/95 bg-white p-5 shadow-card">
        <div className="space-y-0.5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            {course.course_plan_done ? (
              <Badge variant="success" className="gap-1.5 px-3 py-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Course Plan Completed — Lecture Plan Unlocked
              </Badge>
            ) : (
              <span className="font-medium text-slate-800">
                Download your Final Course Plan <code className="font-mono text-xs">.docx</code> to
                unlock Tab 2 (Lecture Plan).
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {activeTemplate && activeTemplate.name !== 'Course_Plan_Sample_Template.docx'
              ? `Using custom template: ${activeTemplate.name}`
              : 'Exports directly in the built-in Official Standard Course Plan format (or upload a custom college template below).'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button type="button" variant="outline" onClick={() => setPreviewOpen(true)}>
            <Eye className="h-4 w-4" />
            Preview Course Plan
          </Button>
          <Button
            type="button"
            disabled={!!busyTask || cos.length === 0}
            onClick={() => void handleGenerateAndDownload()}
          >
            {busyTask === 'generate_docx' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="h-4 w-4" />
            )}
            Download Course Plan (.docx)
          </Button>
        </div>
      </div>

      {/* Optional Custom Institutional Template */}
      <div id="cp-step-template" className="scroll-mt-32">
        <TemplatePanel
          courseId={course.id}
          documentType="course_plan"
          selectedTemplateId={course.course_plan_template_id}
          aiConfig={aiConfig}
          onTemplateSelected={handleTemplateSelected}
          onTemplateCleared={handleTemplateCleared}
          onActiveTemplateLoaded={setActiveTemplate}
        />
      </div>

      <VersionHistory
        courseId={course.id}
        courseCode={course.course_code}
        documentType="course_plan"
        versions={versions}
        onVersionDeleted={(id) => setVersions((prev) => prev.filter((v) => v.id !== id))}
      />

      {/* In-App Preview Modal (Full Institutional Course Plan Layout) */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>
              Course Plan Preview — {details.course_title || course.course_title} [
              {details.course_code || course.course_code}]
            </DialogTitle>
            <DialogDescription>
              Structured preview of content written into{' '}
              <strong>
                {activeTemplate && activeTemplate.name !== 'Course_Plan_Sample_Template.docx'
                  ? activeTemplate.name
                  : 'the built-in Official Standard Course Plan (.docx)'}
              </strong>
              .
            </DialogDescription>
          </DialogHeader>
          <div
            className="max-h-[76vh] space-y-5 overflow-y-auto rounded-xl border border-slate-200 bg-white p-7 text-justify text-[13px] text-black shadow-card"
            style={{ fontFamily: '"Times New Roman", Times, serif' }}
          >
            {/* Boxed Institutional Title */}
            <div className="border-2 border-black bg-white px-4 py-3 text-center">
              <div className="text-[16px] font-bold">
                Course Plan ({details.session_period || course.academic_year})
              </div>
              <div className="mt-2 text-[16px] font-bold">
                Department of {course.department || 'Computer Engineering'}
              </div>
            </div>

            <div className="space-y-1.5 leading-relaxed text-justify">
              <div>
                <strong>Name of Instructor:</strong> {details.instructor_name || displayName || ''}
              </div>
              <div>
                <strong>Program:</strong> {details.program_label || course.program || ''}
              </div>
              <div>
                <strong>Course Name:</strong> {details.course_title || course.course_title} [
                {details.course_code || course.course_code}]
              </div>
              <div>
                <strong>Pre-Requisites:</strong> {details.prerequisites || ''}
              </div>
            </div>

            {/* Course Objectives (Bulleted Borderless Table) */}
            <div>
              <h4 className="mb-1 font-bold">Course Objectives:</h4>
              <table className="w-full border-collapse border-0 text-[13px]">
                <tbody>
                  <tr>
                    <td className="border-0 py-0.5 text-justify">
                      This course will enable students to:
                    </td>
                  </tr>
                  {(details.objectives || [])
                    .map((o) => o.replace(/^\s*(?:\d+[.)]\s*|[-•]\s*)/, '').trim())
                    .filter(Boolean)
                    .map((obj, idx) => (
                      <tr key={`preview-obj-${idx}`}>
                        <td className="border-0 py-0.5 pl-4 text-justify">
                          <span className="mr-2">•</span>
                          {obj}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {/* Course Outcomes (Bulleted Borderless Table: • {code}.{num} {description}) */}
            <div>
              <h4 className="mb-1 font-bold">Course Outcomes:</h4>
              <table className="w-full border-collapse border-0 text-[13px]">
                <tbody>
                  {cos.map((co) => (
                    <tr key={co.co_code}>
                      <td className="border-0 py-0.5 pl-4 text-justify">
                        <span className="mr-2">•</span>
                        {co.co_code} {co.description}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Performance Indicators:- */}
            {previewSelectedPis.length > 0 && (
              <div>
                <h4 className="mb-1.5 font-bold underline">Performance Indicators:-</h4>
                <table className="w-full border-collapse border border-black text-[12px]">
                  <thead>
                    <tr className="bg-white">
                      <th className="w-24 border border-black px-2 py-1 text-left font-bold">PI</th>
                      <th className="border border-black px-2 py-1 text-left font-bold">Statements</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewSelectedPis.map((pi) => (
                      <tr key={pi.code}>
                        <td className="border border-black px-2 py-1">{pi.code}</td>
                        <td className="border border-black px-2 py-1">{pi.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Mapping of COs with PIs: */}
            {previewCoPiRows.length > 0 && (
              <div>
                <h4 className="mb-1.5 font-bold">Mapping of COs with PIs:</h4>
                <table className="w-full border-collapse border border-black text-[12px]">
                  <thead>
                    <tr className="bg-white">
                      <th className="w-24 border border-black px-2 py-1 text-left font-bold">COs</th>
                      <th className="w-24 border border-black px-2 py-1 text-left font-bold">POs/PSOs</th>
                      <th className="border border-black px-2 py-1 text-left font-bold">Competency</th>
                      <th className="w-24 border border-black px-2 py-1 text-left font-bold">PIs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewCoPiRows.map((row) => (
                      <tr key={`${row.co_code}-${row.po_code}`}>
                        <td className="border border-black px-2 py-1">{row.co_code}</td>
                        <td className="border border-black px-2 py-1">{row.po_code}</td>
                        <td className="whitespace-pre-line border border-black px-2 py-1">
                          {row.competency}
                        </td>
                        <td className="whitespace-pre-line border border-black px-2 py-1">
                          {row.pi_codes_text}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* CO-PO-PSO Matrix + Note (12pt Times New Roman) */}
            {matrixSummary.poCodes.length > 0 && (
              <div className="space-y-3">
                <h4 className="font-bold underline">Mapping of CO with PO / PSO :-</h4>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse border border-black text-[12px]">
                    <thead>
                      <tr className="bg-white">
                        <th className="border border-black px-1.5 py-1 text-left font-bold">CO</th>
                        {matrixSummary.poCodes.map((code) => (
                          <th key={code} className="border border-black px-1 py-1 text-center font-bold">
                            {code.replace(/^(PSO|PO)(\d+)$/, '$1-$2')}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {matrixSummary.rows.map((r) => (
                        <tr key={r.co_code}>
                          <td className="border border-black px-1.5 py-1">{r.co_code}</td>
                          {matrixSummary.poCodes.map((code) => (
                            <td key={code} className="border border-black px-1 py-1 text-center font-bold">
                              {r.values[code] === '-' ? '' : r.values[code]}
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr className="bg-white font-bold">
                        <td className="border border-black px-1.5 py-1">Avg</td>
                        {matrixSummary.poCodes.map((code) => (
                          <td key={code} className="border border-black px-1 py-1 text-center">
                            {matrixSummary.averages[code] === '-' ? '' : matrixSummary.averages[code]}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div>
                  <div className="font-bold">Note:</div>
                  <ul className="list-disc pl-6 text-[12px]">
                    <li>Number 3 indicates weightage given to the course outcome i.e. 100% to respective PO</li>
                    <li>Number 2 indicates weightage given to the course outcome i.e. 67% to respective PO</li>
                    <li>Number 1 indicates weightage given to the course outcome i.e. 33% to respective PO</li>
                  </ul>
                </div>
              </div>
            )}

            {/* Justifications Table (Merged CO Column + No PI Mentions) */}
            {mappings.some((m) => m.level > 0) && (
              <div>
                <h4 className="mb-1.5 font-bold underline">Mapping of CO with PO with Justification:-</h4>
                <table className="w-full border-collapse border border-black text-[12px]">
                  <thead>
                    <tr className="bg-white">
                      <th className="w-24 border border-black px-2 py-1 text-center font-bold">
                        Course Outcomes
                      </th>
                      <th className="w-52 border border-black px-2 py-1 text-center font-bold">
                        Program Outcomes & Program Specific Outcomes
                      </th>
                      <th className="border border-black px-2 py-1 text-center font-bold">Justification</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const coOrder = new Map<string, number>()
                      cos.forEach((c, idx) => coOrder.set(c.co_code, idx))
                      const parseOutcomeOrder = (code: string): number => {
                        const up = code.toUpperCase()
                        if (up.startsWith('PSO')) return 100 + (parseInt(up.replace(/\D+/g, ''), 10) || 0)
                        if (up.startsWith('PO')) return parseInt(up.replace(/\D+/g, ''), 10) || 99
                        return 999
                      }
                      const sorted = mappings
                        .filter((m) => m.level > 0)
                        .slice()
                        .sort((a, b) => {
                          const ca = coOrder.get(a.co_code) ?? 999
                          const cb = coOrder.get(b.co_code) ?? 999
                          if (ca !== cb) return ca - cb
                          return parseOutcomeOrder(a.po_code) - parseOutcomeOrder(b.po_code)
                        })
                      const groupSizes = new Map<number, number>()
                      let gStart = 0
                      for (let i = 0; i < sorted.length; i++) {
                        if (i === 0 || sorted[i].co_code !== sorted[gStart].co_code) {
                          gStart = i
                          groupSizes.set(gStart, 1)
                        } else {
                          groupSizes.set(gStart, (groupSizes.get(gStart) || 1) + 1)
                        }
                      }
                      return sorted.map((m, idx) => {
                        const outcomeMeta =
                          poList.find((p) => p.code === m.po_code) ||
                          psoList.find((p) => p.code === m.po_code)
                        const rowSpan = groupSizes.get(idx)
                        return (
                          <tr key={`${m.co_code}-${m.po_code}-${idx}`}>
                            {rowSpan !== undefined && (
                              <td
                                rowSpan={rowSpan}
                                className="border border-black px-2 py-1 text-center align-middle font-bold"
                              >
                                {m.co_code}
                              </td>
                            )}
                            <td className="border border-black px-2 py-1 font-bold">
                              {outcomeMeta?.title ? `${m.po_code}: ${outcomeMeta.title}` : m.po_code}
                            </td>
                            <td className="border border-black px-2 py-1">
                              {stripPiMentionsFromJustification(m.justification)}
                            </td>
                          </tr>
                        )
                      })
                    })()}
                  </tbody>
                </table>
              </div>
            )}

            {/* Course Syllabus */}
            <div>
              <h4 className="mb-1 font-bold">Course Syllabus:</h4>
              <p>{DEFAULT_SYLLABUS_NOTE}</p>
            </div>

            {/* Recommended Reading */}
            {(details.recommended_reading || []).length > 0 && (
              <div>
                <h4 className="mb-1.5 font-bold">Recommended Reading:</h4>
                <table className="w-full border-collapse border border-black text-[12px]">
                  <thead>
                    <tr className="bg-[#F2F2F2]">
                      <th className="border border-black px-2 py-1 text-left font-bold">Sr. No.</th>
                      <th className="border border-black px-2 py-1 text-left font-bold">Titles</th>
                      <th className="border border-black px-2 py-1 text-left font-bold">Author/s</th>
                      <th className="border border-black px-2 py-1 text-left font-bold">Edition</th>
                      <th className="border border-black px-2 py-1 text-left font-bold">Unit</th>
                      <th className="border border-black px-2 py-1 text-left font-bold">Topic.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(details.recommended_reading || []).map((row) => (
                      <tr key={row.sr_no}>
                        <td className="border border-black px-2 py-1">{row.sr_no}</td>
                        <td className="border border-black px-2 py-1">{row.title}</td>
                        <td className="border border-black px-2 py-1">{row.authors}</td>
                        <td className="border border-black px-2 py-1">{row.edition}</td>
                        <td className="border border-black px-2 py-1">{row.unit_module}</td>
                        <td className="border border-black px-2 py-1">{row.topic}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Assessment Tools */}
            {(details.assessment_tools || []).length > 0 && (
              <div>
                <h4 className="mb-1.5 font-bold">Assessment Tools:(Instructions):</h4>
                <table className="w-full border-collapse border border-black text-[12px]">
                  <thead>
                    <tr className="bg-white">
                      <th className="border border-black px-2 py-1 text-left font-bold">
                        Assessment Tools
                      </th>
                      <th className="border border-black px-2 py-1 text-left font-bold">CO</th>
                      <th className="border border-black px-2 py-1 text-left font-bold">Units</th>
                      <th className="border border-black px-2 py-1 text-left font-bold">
                        Dissemination Week
                      </th>
                      <th className="border border-black px-2 py-1 text-left font-bold">
                        Submission Week
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(details.assessment_tools || []).map((row, idx) => (
                      <tr key={idx}>
                        <td className="border border-black px-2 py-1">{row.tool_name}</td>
                        <td className="whitespace-pre-line border border-black px-2 py-1">
                          {row.co_codes}
                        </td>
                        <td className="border border-black px-2 py-1">{row.units}</td>
                        <td className="border border-black px-2 py-1">
                          {row.dissemination_week}
                        </td>
                        <td className="border border-black px-2 py-1">{row.submission_week}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Rubrics */}
            {(details.rubrics || []).length > 0 && (
              <div>
                <h4 className="mb-1.5 font-bold">
                  Rubrics for Assessing Course Outcomes for Tutorial/Assignments/ Practical Sessions:-
                </h4>
                <table className="w-full border-collapse border border-black text-[11px]">
                  <thead>
                    <tr className="bg-white">
                      <th className="border border-black px-2 py-1 text-center font-bold">
                        Indicators & Marks Obtained
                      </th>
                      <th className="border border-black px-2 py-1 text-center font-bold">
                        Timeline, Involvement, Participation & Skills
                      </th>
                      <th className="border border-black px-2 py-1 text-center font-bold">
                        Structure, Approach, Organization & Presentation
                      </th>
                      <th className="border border-black px-2 py-1 text-center font-bold">
                        Contents, Understanding, Procedure & Methodology
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(details.rubrics || []).map((row, idx) => (
                      <tr key={idx}>
                        <td className="border border-black px-2 py-1 text-center">
                          {row.marks_label}
                        </td>
                        <td className="border border-black px-2 py-1 text-center">
                          {row.timeline_involvement}
                        </td>
                        <td className="border border-black px-2 py-1 text-center">
                          {row.structure_presentation}
                        </td>
                        <td className="border border-black px-2 py-1 text-center">
                          {row.contents_understanding}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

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
                  Course Plan – ({details.course_title || course.course_title}- [
                  {details.course_code || course.course_code}])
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
