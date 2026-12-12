import * as React from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  History,
  ImagePlus,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { invokeAiTask } from '@/lib/ai-client'
import { extractTextFromUploadedFile } from '@/lib/extractors/docx'
import {
  BLOOM_KEYWORD_CONFIG,
  detectBloomLevelDeterministic,
  type BloomDetectionResult,
  type BloomLevelCode,
  type BloomLevelDefinition
} from '@/lib/phase2/bloom-detector'
import {
  loadPhase1CoursePlan,
  parseCoursePlanFallbackText,
  type QpCoursePlanData,
  type QpPiOption
} from '@/lib/phase2/course-plan-loader'
import {
  buildQpFileNames,
  DEFAULT_QP_DOC_CODE,
  DEFAULT_QP_INSTRUCTIONS,
  generateQuestionPaperDocx,
  generateValidationDocx
} from '@/lib/phase2/qp-docx-generator'
import {
  buildQpCourseKey,
  deleteSavedQpVersion,
  loadSavedQpVersions,
  saveNewQpVersion,
  type SavedQpVersion
} from '@/lib/phase2/qp-versions'
import { getSupabaseClient } from '@/lib/supabase'
import { AnalyzeQpQuestionOutputSchema } from '@shared/schemas'
import type { CourseRecord, UserSettings } from '@shared/types'

const QP_DEFAULTS_STORAGE_KEY = 'accredify_qp_defaults_v1'

const BLOOM_LEVEL_OPTIONS: { code: BloomLevelCode; label: string }[] = [
  { code: 'L1', label: 'L1 - Remember' },
  { code: 'L2', label: 'L2 - Understand' },
  { code: 'L3', label: 'L3 - Apply' },
  { code: 'L4', label: 'L4 - Analyze' },
  { code: 'L5', label: 'L5 - Evaluate' },
  { code: 'L6', label: 'L6 - Create' }
]

export interface QpPaperDetails {
  isaNumber: '1' | '2' | '3'
  date: string
  time: string
  subjectName: string
  subjectCode: string
  totalMarks: number
  numberOfQuestions: number
  collegeName: string
  department: string
  programSemester: string
}

export interface QpQuestionItem {
  qNo: number
  text: string
  marks: number
  imageDataUrl?: string
  imageName?: string
  bloomLevel: BloomLevelCode | ''
  bloomReason: string
  matchedKeywords: string[]
  bloomOverridden: boolean
  needsReframe: boolean
  reframedQuestion: string
  reframedBloomLevel: BloomLevelCode | ''
  reframeChoice: 'pending' | 'approved' | 'editing' | 'kept'
  selectedCos: string[]
  coJustifications: Record<string, string>
  selectedPis: string[]
  piReasons: Record<string, string>
  aiAnalyzedForText?: string
}

/**
 * Single shared Question Paper state object consumed by future document generation.
 */
export interface QuestionPaperState {
  coursePlanSource: 'phase1_db' | 'uploaded_file'
  paperDetails: QpPaperDetails
  questions: Array<{
    qNo: number
    text: string
    imageDataUrl?: string
    imageName?: string
    marks: number
    bloomLevel: BloomLevelCode
    coCodes: string[]
    piCodes: string[]
  }>
}

type StepKey = 'details' | 'questions' | 'mapping' | 'review'

interface SavedQpDefaults {
  collegeName: string
  department: string
  programSemester: string
  docCode: string
  instructions: string
}

function loadSavedDefaults(): SavedQpDefaults {
  try {
    const raw = localStorage.getItem(QP_DEFAULTS_STORAGE_KEY)
    if (!raw) {
      return {
        collegeName: '',
        department: '',
        programSemester: '',
        docCode: DEFAULT_QP_DOC_CODE,
        instructions: DEFAULT_QP_INSTRUCTIONS
      }
    }
    const parsed = JSON.parse(raw) as Partial<SavedQpDefaults>
    return {
      collegeName: parsed.collegeName || '',
      department: parsed.department || '',
      programSemester: parsed.programSemester || '',
      docCode: parsed.docCode || DEFAULT_QP_DOC_CODE,
      instructions: parsed.instructions || DEFAULT_QP_INSTRUCTIONS
    }
  } catch {
    return {
      collegeName: '',
      department: '',
      programSemester: '',
      docCode: DEFAULT_QP_DOC_CODE,
      instructions: DEFAULT_QP_INSTRUCTIONS
    }
  }
}

function triggerDocxDownload(fileName: string, bytes: Uint8Array): void {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function saveDefaults(defaults: SavedQpDefaults): void {
  try {
    localStorage.setItem(QP_DEFAULTS_STORAGE_KEY, JSON.stringify(defaults))
  } catch {
    // Ignore storage quota errors
  }
}

function createEmptyQuestion(qNo: number): QpQuestionItem {
  return {
    qNo,
    text: '',
    marks: 0,
    bloomLevel: '',
    bloomReason: '',
    matchedKeywords: [],
    bloomOverridden: false,
    needsReframe: false,
    reframedQuestion: '',
    reframedBloomLevel: '',
    reframeChoice: 'pending',
    selectedCos: [],
    coJustifications: {},
    selectedPis: [],
    piReasons: {}
  }
}

function resizeQuestions(existing: QpQuestionItem[], targetCount: number): QpQuestionItem[] {
  const safeCount = Math.max(1, Math.floor(targetCount))
  const next: QpQuestionItem[] = []
  for (let i = 0; i < safeCount; i++) {
    const prev = existing[i]
    next.push(prev ? { ...prev, qNo: i + 1 } : createEmptyQuestion(i + 1))
  }
  return next
}

function getCandidatePisForCos(
  allPis: QpPiOption[],
  selectedCos: string[]
): QpPiOption[] {
  if (selectedCos.length === 0) return []
  const coSet = new Set(selectedCos.map((c) => c.toUpperCase()))
  return allPis.filter((pi) => pi.linked_cos.some((c) => coSet.has(c.toUpperCase())))
}

export interface QuestionPaperGeneratorProps {
  courses: CourseRecord[]
  activeCourse: CourseRecord | null
  settings: UserSettings
}

export function QuestionPaperGenerator({
  courses,
  activeCourse,
  settings
}: QuestionPaperGeneratorProps) {
  const [selectedCourseId, setSelectedCourseId] = React.useState<string>(
    activeCourse?.id || courses[0]?.id || ''
  )
  const [coursePlan, setCoursePlan] = React.useState<QpCoursePlanData | null>(null)
  const [loadingPlan, setLoadingPlan] = React.useState(false)
  const [planError, setPlanError] = React.useState<string | null>(null)
  const [uploadingFallback, setUploadingFallback] = React.useState(false)

  const [step, setStep] = React.useState<StepKey>('details')
  const [bloomConfig, setBloomConfig] = React.useState<BloomLevelDefinition[]>(() =>
    BLOOM_KEYWORD_CONFIG.map((b) => ({ ...b, keywords: [...b.keywords] }))
  )
  const [showBloomConfig, setShowBloomConfig] = React.useState(false)

  const savedDefaults = React.useMemo(() => loadSavedDefaults(), [])
  const [details, setDetails] = React.useState<QpPaperDetails>({
    isaNumber: '1',
    date: '',
    time: '9:30 AM - 10:30 AM',
    subjectName: '',
    subjectCode: '',
    totalMarks: 20,
    numberOfQuestions: 4,
    collegeName: savedDefaults.collegeName,
    department: savedDefaults.department,
    programSemester: savedDefaults.programSemester
  })

  const [questions, setQuestions] = React.useState<QpQuestionItem[]>(() =>
    resizeQuestions([], 4)
  )
  const [currentQIndex, setCurrentQIndex] = React.useState(0)
  const [showAllCosForQ, setShowAllCosForQ] = React.useState<Record<number, boolean>>({})
  const [analyzingQIndex, setAnalyzingQIndex] = React.useState<number | null>(null)
  const [aiError, setAiError] = React.useState<string | null>(null)
  const [editingReframeQ, setEditingReframeQ] = React.useState<number | null>(null)
  const [docCode, setDocCode] = React.useState<string>(savedDefaults.docCode)
  const [instructions, setInstructions] = React.useState<string>(savedDefaults.instructions)
  const [generatedDocs, setGeneratedDocs] = React.useState<{
    state: QuestionPaperState
    qpBytes: Uint8Array
    valBytes: Uint8Array
    qpFileName: string
    valFileName: string
    blCounts: Array<[string, number]>
  } | null>(null)
  const [savedVersions, setSavedVersions] = React.useState<SavedQpVersion[]>([])
  const [savingVersion, setSavingVersion] = React.useState(false)

  const courseVersionKey = React.useMemo(
    () => buildQpCourseKey(coursePlan?.courseId, details.subjectCode || coursePlan?.courseCode || ''),
    [coursePlan?.courseCode, coursePlan?.courseId, details.subjectCode]
  )

  React.useEffect(() => {
    setSavedVersions(loadSavedQpVersions(courseVersionKey))
  }, [courseVersionKey])

  React.useEffect(() => {
    if (!selectedCourseId && (activeCourse?.id || courses[0]?.id)) {
      setSelectedCourseId(activeCourse?.id || courses[0]?.id || '')
    }
  }, [activeCourse?.id, courses, selectedCourseId])

  const loadSelectedCoursePlan = React.useCallback(async (courseId: string) => {
    const course = courses.find((c) => c.id === courseId)
    if (!course) {
      setCoursePlan(null)
      return
    }
    setLoadingPlan(true)
    setPlanError(null)
    try {
      const supabase = getSupabaseClient()
      const loaded = await loadPhase1CoursePlan(supabase, course)
      setCoursePlan(loaded)
      if (loaded) {
        setDetails((prev) => ({
          ...prev,
          subjectName: loaded.courseTitle || prev.subjectName,
          subjectCode: loaded.courseCode || prev.subjectCode,
          collegeName: prev.collegeName || loaded.collegeName,
          department: prev.department || loaded.department,
          programSemester: prev.programSemester || loaded.programSemester
        }))
      }
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Failed to load Course Plan from Phase 1.')
      setCoursePlan(null)
    } finally {
      setLoadingPlan(false)
    }
  }, [courses])

  React.useEffect(() => {
    if (selectedCourseId) {
      void loadSelectedCoursePlan(selectedCourseId)
    }
  }, [selectedCourseId, loadSelectedCoursePlan])

  const handleFallbackUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setUploadingFallback(true)
    setPlanError(null)
    try {
      const rawText = await extractTextFromUploadedFile(file)
      const parsed = parseCoursePlanFallbackText(rawText)
      if (parsed.cos.length === 0) {
        setPlanError(
          'Could not detect COs (e.g. CO1, CO2) in the uploaded Course Plan file. Please check the file or generate a Course Plan in Phase 1.'
        )
        return
      }
      setCoursePlan(parsed)
      setDetails((prev) => ({
        ...prev,
        subjectName: parsed.courseTitle || prev.subjectName,
        subjectCode: parsed.courseCode || prev.subjectCode
      }))
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Failed to parse uploaded Course Plan file.')
    } finally {
      setUploadingFallback(false)
    }
  }

  const totalEnteredMarks = React.useMemo(
    () => questions.reduce((sum, q) => sum + (Number.isFinite(q.marks) ? q.marks : 0), 0),
    [questions]
  )
  const marksDiff = details.totalMarks - totalEnteredMarks
  const detailsValid =
    details.subjectName.trim().length > 0 &&
    details.subjectCode.trim().length > 0 &&
    Number.isFinite(details.totalMarks) &&
    details.totalMarks > 0 &&
    Number.isInteger(details.numberOfQuestions) &&
    details.numberOfQuestions >= 1

  const allQuestionsHaveTextAndMarks = questions.every(
    (q) => q.text.trim().length > 0 && q.marks > 0
  )
  const canProceedToMapping =
    marksDiff === 0 &&
    questions.length === details.numberOfQuestions &&
    allQuestionsHaveTextAndMarks

  const handleContinueFromDetails = () => {
    if (!detailsValid) return
    saveDefaults({
      collegeName: details.collegeName,
      department: details.department,
      programSemester: details.programSemester,
      docCode,
      instructions
    })
    setQuestions((prev) => resizeQuestions(prev, details.numberOfQuestions))
    setCurrentQIndex(0)
    setStep('questions')
  }

  const updateQuestion = (index: number, updater: (q: QpQuestionItem) => QpQuestionItem) => {
    setQuestions((prev) => prev.map((q, idx) => (idx === index ? updater(q) : q)))
  }

  const handleImageUpload = (index: number, file: File | undefined) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      updateQuestion(index, (q) => ({
        ...q,
        imageDataUrl: dataUrl,
        imageName: file.name
      }))
    }
    reader.readAsDataURL(file)
  }

  const applyDeterministicBloom = (
    qText: string,
    existing: QpQuestionItem
  ): Pick<
    QpQuestionItem,
    'bloomLevel' | 'bloomReason' | 'matchedKeywords' | 'needsReframe'
  > & { det: BloomDetectionResult } => {
    const det = detectBloomLevelDeterministic(qText, bloomConfig)
    return {
      det,
      bloomLevel: existing.bloomOverridden ? existing.bloomLevel : det.level || '',
      bloomReason: existing.bloomOverridden ? existing.bloomReason : det.reason,
      matchedKeywords: det.matchedKeywords.map((m) => `${m.keyword} (${m.level})`),
      needsReframe: det.needsAiReframe
    }
  }

  const analyzeSingleQuestion = React.useCallback(
    async (index: number, force = false) => {
      if (!coursePlan) return
      const q = questions[index]
      if (!q || !q.text.trim()) return

      const det = detectBloomLevelDeterministic(q.text, bloomConfig)
      const matchedList = det.matchedKeywords.map((m) => `${m.keyword} (${m.level})`)

      if (!force && q.aiAnalyzedForText === q.text.trim()) {
        return
      }

      updateQuestion(index, (prev) => ({
        ...prev,
        bloomLevel: prev.bloomOverridden ? prev.bloomLevel : det.level || '',
        bloomReason: prev.bloomOverridden ? prev.bloomReason : det.reason,
        matchedKeywords: matchedList,
        needsReframe: det.needsAiReframe
      }))

      setAnalyzingQIndex(index)
      setAiError(null)
      try {
        const isaCovered = coursePlan.isaCoveredCos[details.isaNumber] || []
        const result = await invokeAiTask({
          task: 'analyze_qp_question',
          schema: AnalyzeQpQuestionOutputSchema,
          llm: {
            provider: settings.ai_provider,
            model: settings.ai_model
          },
          payload: {
            questionText: q.text,
            marks: q.marks,
            needsBloomAndReframe: det.needsAiReframe || det.isAmbiguous || !det.level,
            allowedCos: (isaCovered.length > 0
              ? coursePlan.cos.filter((c) => isaCovered.includes(c.co_code))
              : coursePlan.cos
            ).map((c) => ({
              co_code: c.co_code,
              description: c.description
            })),
            candidatePis: coursePlan.pis.map((p) => ({
              pi_code: p.pi_code,
              description: p.description,
              linked_cos: p.linked_cos
            }))
          }
        })

        const validCoSet = new Set(coursePlan.cos.map((c) => c.co_code.toUpperCase()))
        const canonicalCoByUpper = new Map(
          coursePlan.cos.map((c) => [c.co_code.toUpperCase(), c.co_code])
        )
        const isaSet = new Set(isaCovered.map((c) => c.toUpperCase()))

        const aiCos = result.suggested_cos
          .map((item) => ({
            co_code: canonicalCoByUpper.get(item.co_code.toUpperCase()) || '',
            justification: item.justification
          }))
          .filter((item) => item.co_code && validCoSet.has(item.co_code.toUpperCase()))
          .filter((item) => isaSet.size === 0 || isaSet.has(item.co_code.toUpperCase()))

        const fallbackCo =
          aiCos[0]?.co_code ||
          (isaCovered.length > 0 ? isaCovered[0] : coursePlan.cos[0]?.co_code || '')
        const chosenCos = aiCos.length > 0 ? [aiCos[0].co_code] : fallbackCo ? [fallbackCo] : []

        const coJustifications: Record<string, string> = {}
        for (const item of aiCos) {
          coJustifications[item.co_code] = item.justification
        }

        const candidatePis = getCandidatePisForCos(coursePlan.pis, chosenCos)
        const candidatePiByUpper = new Map(
          candidatePis.map((p) => [p.pi_code.toUpperCase(), p.pi_code])
        )

        const aiPis = result.suggested_pis
          .map((item) => ({
            pi_code: candidatePiByUpper.get(item.pi_code.toUpperCase()) || '',
            reason: item.reason
          }))
          .filter((item) => Boolean(item.pi_code))

        const piReasons: Record<string, string> = {}
        for (const item of aiPis) {
          piReasons[item.pi_code] = item.reason
        }
        const chosenPis = aiPis.slice(0, 3).map((p) => p.pi_code)

        updateQuestion(index, (prev) => {
          const shouldUseAiBloom =
            !prev.bloomOverridden && (det.needsAiReframe || det.isAmbiguous || !det.level)
          const resolvedBloom = shouldUseAiBloom
            ? result.bloom_level || det.level || ''
            : prev.bloomOverridden
              ? prev.bloomLevel
              : det.level || ''
          const resolvedReason = shouldUseAiBloom
            ? result.bloom_reason || det.reason
            : prev.bloomOverridden
              ? prev.bloomReason
              : det.reason

          return {
            ...prev,
            bloomLevel: resolvedBloom,
            bloomReason: resolvedReason,
            needsReframe:
              det.needsAiReframe || (result.needs_reframe && Boolean(result.reframed_question)),
            reframedQuestion: result.reframed_question || '',
            reframedBloomLevel: (result.reframed_bloom_level as BloomLevelCode | '') || '',
            reframeChoice:
              det.needsAiReframe || result.needs_reframe ? 'pending' : prev.reframeChoice,
            selectedCos: prev.selectedCos.length > 0 ? prev.selectedCos : chosenCos,
            coJustifications: { ...prev.coJustifications, ...coJustifications },
            selectedPis:
              prev.selectedPis.length > 0
                ? prev.selectedPis.filter((p) => candidatePiByUpper.has(p.toUpperCase()))
                : chosenPis,
            piReasons: { ...prev.piReasons, ...piReasons },
            aiAnalyzedForText: prev.text.trim()
          }
        })
      } catch (err) {
        setAiError(
          err instanceof Error
            ? err.message
            : 'AI analysis failed. Check your AI API key/settings or Supabase connection.'
        )
      } finally {
        setAnalyzingQIndex(null)
      }
    },
    [bloomConfig, coursePlan, details.isaNumber, questions, settings.ai_model, settings.ai_provider]
  )

  const handleEnterMappingStep = () => {
    if (!canProceedToMapping) return
    setCurrentQIndex(0)
    setStep('mapping')
    void analyzeSingleQuestion(0)
  }

  const toggleCoForQuestion = (index: number, coCode: string) => {
    if (!coursePlan) return
    updateQuestion(index, (prev) => {
      const exists = prev.selectedCos.includes(coCode)
      const nextCos = exists
        ? prev.selectedCos.filter((c) => c !== coCode)
        : [...prev.selectedCos, coCode]
      const validCandidatePis = new Set(
        getCandidatePisForCos(coursePlan.pis, nextCos).map((p) => p.pi_code)
      )
      return {
        ...prev,
        selectedCos: nextCos,
        selectedPis: prev.selectedPis.filter((p) => validCandidatePis.has(p))
      }
    })
  }

  const togglePiForQuestion = (index: number, piCode: string) => {
    updateQuestion(index, (prev) => {
      const exists = prev.selectedPis.includes(piCode)
      return {
        ...prev,
        selectedPis: exists
          ? prev.selectedPis.filter((p) => p !== piCode)
          : [...prev.selectedPis, piCode]
      }
    })
  }

  const reviewChecks = React.useMemo(() => {
    const marksExact = totalEnteredMarks === details.totalMarks && details.totalMarks > 0
    const countMatches = questions.length === details.numberOfQuestions
    const allHaveBloom = questions.every((q) => Boolean(q.bloomLevel))
    const allHaveCo = questions.every((q) => q.selectedCos.length > 0)
    const allHavePi = questions.every((q) => q.selectedPis.length > 0)
    return {
      marksExact,
      countMatches,
      allHaveBloom,
      allHaveCo,
      allHavePi,
      allPassed: marksExact && countMatches && allHaveBloom && allHaveCo && allHavePi
    }
  }, [details.numberOfQuestions, details.totalMarks, questions, totalEnteredMarks])

  const handleGenerateDocuments = async () => {
    if (!reviewChecks.allPassed || !coursePlan) return
    saveDefaults({
      collegeName: details.collegeName,
      department: details.department,
      programSemester: details.programSemester,
      docCode,
      instructions
    })
    const payload: QuestionPaperState = {
      coursePlanSource: coursePlan.source,
      paperDetails: { ...details },
      questions: questions.map((q) => ({
        qNo: q.qNo,
        text: q.text.trim(),
        imageDataUrl: q.imageDataUrl,
        imageName: q.imageName,
        marks: q.marks,
        bloomLevel: q.bloomLevel as BloomLevelCode,
        coCodes: [...q.selectedCos],
        piCodes: [...q.selectedPis]
      }))
    }
    const qpBytes = generateQuestionPaperDocx(payload, { docCode, instructions })
    const valBytes = generateValidationDocx(payload, { docCode, instructions })
    const { questionPaperFileName, validationFileName } = buildQpFileNames(payload)

    const counts: Record<string, number> = {}
    for (const q of payload.questions) {
      counts[q.bloomLevel] = (counts[q.bloomLevel] || 0) + 1
    }
    const blCounts = Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))

    setGeneratedDocs({
      state: payload,
      qpBytes,
      valBytes,
      qpFileName: questionPaperFileName,
      valFileName: validationFileName,
      blCounts
    })

    setSavingVersion(true)
    try {
      const updated = await saveNewQpVersion({
        supabase: getSupabaseClient(),
        courseKey: courseVersionKey,
        state: payload,
        docCode,
        instructions,
        qpBytes,
        valBytes
      })
      setSavedVersions(updated)
    } finally {
      setSavingVersion(false)
    }
  }

  const handleLoadSavedVersion = (ver: SavedQpVersion) => {
    setDetails({ ...ver.state.paperDetails })
    setDocCode(ver.docCode || DEFAULT_QP_DOC_CODE)
    setInstructions(ver.instructions || DEFAULT_QP_INSTRUCTIONS)
    setQuestions(
      ver.state.questions.map((q) => ({
        qNo: q.qNo,
        text: q.text,
        imageDataUrl: q.imageDataUrl,
        imageName: q.imageName,
        marks: q.marks,
        bloomLevel: q.bloomLevel,
        bloomReason: 'Loaded from saved version',
        matchedKeywords: [],
        bloomOverridden: true,
        needsReframe: false,
        reframedQuestion: '',
        reframedBloomLevel: '',
        reframeChoice: 'kept',
        selectedCos: [...q.coCodes],
        coJustifications: {},
        selectedPis: [...q.piCodes],
        piReasons: {},
        aiAnalyzedForText: q.text
      }))
    )
    setStep('review')
  }

  const handleDeleteVersion = async (ver: SavedQpVersion) => {
    const updated = await deleteSavedQpVersion({
      supabase: getSupabaseClient(),
      courseKey: courseVersionKey,
      versionEntry: ver
    })
    setSavedVersions(updated)
  }

  const currentQuestion = questions[currentQIndex] || questions[0]

  return (
    <div className="flex flex-col gap-5">
      {/* Step 0: Course Plan Data Source */}
      <Card className="border-slate-200/95 bg-white shadow-card">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base text-slate-900">
                Step 0 · Course Plan Data Source (CO &amp; PI Authority)
              </CardTitle>
              <CardDescription className="text-xs">
                CO and PI mapping uses only the COs, POs, and PIs from your Phase 1 Course Plan.
              </CardDescription>
            </div>
            {coursePlan && (
              <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                {coursePlan.source === 'phase1_db' ? 'Loaded from Phase 1' : 'Uploaded Course Plan'}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {courses.length > 0 && (
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[260px] flex-1 space-y-1">
                <Label className="text-xs text-slate-600">Select Phase 1 Course</Label>
                <select
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.course_code} — {c.course_title}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadingPlan || !selectedCourseId}
                onClick={() => void loadSelectedCoursePlan(selectedCourseId)}
                className="h-9 gap-1.5 text-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingPlan ? 'animate-spin' : ''}`} />
                Reload Plan
              </Button>
            </div>
          )}

          {loadingPlan && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading persisted Course Plan from Phase 1...
            </div>
          )}

          {!loadingPlan && !coursePlan && (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="text-sm font-semibold text-amber-900">
                    Generate a Course Plan in Phase 1 first
                  </p>
                  <p className="mt-0.5 text-xs text-amber-800">
                    No persisted Course Plan CO/PI mapping was found for the selected course. You can
                    generate one in Phase 1, or upload an existing Course Plan file (.docx, .pdf, or
                    .txt) below as a fallback.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 shadow-sm hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingFallback ? 'Parsing Course Plan...' : 'Upload Course Plan (.docx / .pdf / .txt)'}
                  <input
                    type="file"
                    accept=".docx,.pdf,.txt,.md"
                    disabled={uploadingFallback}
                    onChange={handleFallbackUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}

          {planError && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {planError}
            </p>
          )}

          {coursePlan && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-700">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-slate-900">
                  {coursePlan.courseCode || 'Course'} {coursePlan.courseTitle ? `· ${coursePlan.courseTitle}` : ''}
                </span>
                <span>• {coursePlan.cos.length} CO(s)</span>
                <span>• {coursePlan.pis.length} Linked PI(s)</span>
              </div>
              <label className="cursor-pointer text-[11px] font-medium text-blue-700 hover:underline">
                Upload different Course Plan file
                <input
                  type="file"
                  accept=".docx,.pdf,.txt,.md"
                  disabled={uploadingFallback}
                  onChange={handleFallbackUpload}
                  className="hidden"
                />
              </label>
            </div>
          )}
        </CardContent>
      </Card>

      {coursePlan && (
        <>
          {/* Step Navigation Bar */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { id: 'details' as StepKey, label: '1. Paper Details' },
              { id: 'questions' as StepKey, label: '2. Question Entry' },
              { id: 'mapping' as StepKey, label: '3–5. BL, CO & PI Mapping' },
              { id: 'review' as StepKey, label: '6. Review & Verify' }
            ].map((item) => {
              const active = step === item.id
              const disabled =
                (item.id === 'questions' && !detailsValid) ||
                ((item.id === 'mapping' || item.id === 'review') && !canProceedToMapping)
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    if (item.id === 'mapping') {
                      handleEnterMappingStep()
                    } else {
                      setStep(item.id)
                    }
                  }}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : disabled
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          {/* STEP 1: PAPER DETAILS FORM */}
          {step === 'details' && (
            <Card className="border-slate-200/95 bg-white shadow-card">
              <CardHeader>
                <CardTitle className="text-base text-slate-900">
                  Step 1 · Paper Details
                </CardTitle>
                <CardDescription className="text-xs">
                  College name, department, and program/semester defaults are remembered from your
                  last use.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">ISA Number</Label>
                    <select
                      value={details.isaNumber}
                      onChange={(e) =>
                        setDetails((p) => ({
                          ...p,
                          isaNumber: e.target.value as '1' | '2' | '3'
                        }))
                      }
                      className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                    >
                      <option value="1">ISA 1</option>
                      <option value="2">ISA 2</option>
                      <option value="3">ISA 3</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Exam Date</Label>
                    <Input
                      type="date"
                      value={details.date}
                      onChange={(e) => setDetails((p) => ({ ...p, date: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Time (e.g. 9:30 AM - 10:30 AM)</Label>
                    <Input
                      value={details.time}
                      onChange={(e) => setDetails((p) => ({ ...p, time: e.target.value }))}
                      placeholder="9:30 AM - 10:30 AM"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Subject Name</Label>
                    <Input
                      value={details.subjectName}
                      onChange={(e) => setDetails((p) => ({ ...p, subjectName: e.target.value }))}
                      placeholder="e.g. Artificial Intelligence"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Subject Code</Label>
                    <Input
                      value={details.subjectCode}
                      onChange={(e) => setDetails((p) => ({ ...p, subjectCode: e.target.value }))}
                      placeholder="e.g. CMP-304"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Total Marks</Label>
                    <Input
                      type="number"
                      min={1}
                      value={details.totalMarks || ''}
                      onChange={(e) =>
                        setDetails((p) => ({ ...p, totalMarks: Number(e.target.value) || 0 }))
                      }
                    />
                    {details.totalMarks <= 0 && (
                      <p className="text-[11px] text-red-600">Total marks must be greater than 0.</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Number of Questions</Label>
                    <Input
                      type="number"
                      min={1}
                      value={details.numberOfQuestions || ''}
                      onChange={(e) =>
                        setDetails((p) => ({
                          ...p,
                          numberOfQuestions: Math.floor(Number(e.target.value) || 0)
                        }))
                      }
                    />
                    {details.numberOfQuestions <= 0 && (
                      <p className="text-[11px] text-red-600">
                        Number of questions must be a positive integer.
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">College Name (saved default)</Label>
                    <Input
                      value={details.collegeName}
                      onChange={(e) => setDetails((p) => ({ ...p, collegeName: e.target.value }))}
                      placeholder="e.g. Don Bosco College of Engineering"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Department (saved default)</Label>
                    <Input
                      value={details.department}
                      onChange={(e) => setDetails((p) => ({ ...p, department: e.target.value }))}
                      placeholder="e.g. Department of Computer Engineering"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Program / Semester Line (saved default)</Label>
                    <Input
                      value={details.programSemester}
                      onChange={(e) =>
                        setDetails((p) => ({ ...p, programSemester: e.target.value }))
                      }
                      placeholder="e.g. T.E. Computer Engineering · Sem V"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Document Code Line (editable setting)</Label>
                    <Input
                      value={docCode}
                      onChange={(e) => setDocCode(e.target.value)}
                      placeholder="DBCE\2018-2019\Ver1.1"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Instructions Block (editable setting)</Label>
                    <Textarea
                      rows={3}
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      className="text-xs"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    type="button"
                    disabled={!detailsValid}
                    onClick={handleContinueFromDetails}
                    className="gap-1.5"
                  >
                    Continue to Question Entry
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* STEP 2: QUESTION ENTRY */}
          {step === 'questions' && currentQuestion && (
            <Card className="border-slate-200/95 bg-white shadow-card">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base text-slate-900">
                      Step 2 · Question {currentQIndex + 1} of {questions.length}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Enter each question (including sub-parts like i), ii), iii)), marks, and an
                      optional figure.
                    </CardDescription>
                  </div>
                  <div
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      marksDiff === 0
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    Running Marks: {totalEnteredMarks} / {details.totalMarks}{' '}
                    {marksDiff > 0
                      ? `(${marksDiff} marks left)`
                      : marksDiff < 0
                        ? `(${Math.abs(marksDiff)} marks exceeded)`
                        : '· Exact match'}
                  </div>
                </div>

                {/* Progress Indicator */}
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-slate-900 transition-all"
                    style={{
                      width: `${Math.round(((currentQIndex + 1) / questions.length) * 100)}%`
                    }}
                  />
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-4">
                  <div className="space-y-1.5 sm:col-span-3">
                    <Label className="text-xs">Question {currentQIndex + 1} Text</Label>
                    <Textarea
                      rows={5}
                      value={currentQuestion.text}
                      onChange={(e) => {
                        const val = e.target.value
                        updateQuestion(currentQIndex, (prev) => ({
                          ...prev,
                          text: val,
                          ...applyDeterministicBloom(val, prev)
                        }))
                      }}
                      placeholder="Enter question text (e.g. Apply A* search to solve... or i) Define... ii) Explain...)"
                    />
                  </div>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Marks</Label>
                      <Input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={currentQuestion.marks || ''}
                        onChange={(e) =>
                          updateQuestion(currentQIndex, (prev) => ({
                            ...prev,
                            marks: Number(e.target.value) || 0
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Optional Figure / Image</Label>
                      <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100">
                        <ImagePlus className="h-3.5 w-3.5" />
                        Upload Image
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            handleImageUpload(currentQIndex, e.target.files?.[0])
                            e.target.value = ''
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                </div>

                {currentQuestion.imageDataUrl && (
                  <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <img
                      src={currentQuestion.imageDataUrl}
                      alt={currentQuestion.imageName || 'Question figure'}
                      className="max-h-36 rounded border border-slate-200 object-contain"
                    />
                    <div className="flex flex-1 items-center justify-between text-xs text-slate-600">
                      <span>{currentQuestion.imageName || 'Attached figure'}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          updateQuestion(currentQIndex, (prev) => ({
                            ...prev,
                            imageDataUrl: undefined,
                            imageName: undefined
                          }))
                        }
                        className="h-7 gap-1 text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        currentQIndex === 0
                          ? setStep('details')
                          : setCurrentQIndex((i) => Math.max(0, i - 1))
                      }
                      className="gap-1.5"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      {currentQIndex === 0 ? 'Paper Details' : 'Back'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={currentQIndex >= questions.length - 1}
                      onClick={() =>
                        setCurrentQIndex((i) => Math.min(questions.length - 1, i + 1))
                      }
                      className="gap-1.5"
                    >
                      Next Question
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  <Button
                    type="button"
                    disabled={!canProceedToMapping}
                    onClick={handleEnterMappingStep}
                    className="gap-1.5"
                  >
                    Proceed to Bloom&apos;s, CO &amp; PI Mapping
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* STEPS 3-5: BLOOM'S LEVEL, CO MAPPING, PI MAPPING */}
          {step === 'mapping' && currentQuestion && (
            <div className="space-y-4">
              <Card className="border-slate-200/95 bg-white shadow-card">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base text-slate-900">
                        Steps 3–5 · Question {currentQIndex + 1} of {questions.length} (
                        {currentQuestion.marks} marks)
                      </CardTitle>
                      <CardDescription className="text-xs">
                        One AI call per question suggests Bloom&apos;s reframing (only if needed),
                        COs, and linked PIs.
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowBloomConfig((s) => !s)}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Bloom&apos;s Keyword Config
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={analyzingQIndex === currentQIndex}
                        onClick={() => void analyzeSingleQuestion(currentQIndex, true)}
                        className="h-8 gap-1.5 text-xs"
                      >
                        {analyzingQIndex === currentQIndex ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        Re-run AI Suggestion
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-5">
                  {showBloomConfig && (
                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-xs font-semibold text-slate-800">
                        Editable Bloom&apos;s Action-Verb Keywords (comma-separated)
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {bloomConfig.map((lvl, idx) => (
                          <div key={lvl.code} className="space-y-1">
                            <Label className="text-[11px] font-medium text-slate-600">
                              {lvl.code} ({lvl.name})
                            </Label>
                            <Input
                              value={lvl.keywords.join(', ')}
                              onChange={(e) => {
                                const nextKeywords = e.target.value
                                  .split(',')
                                  .map((k) => k.trim())
                                  .filter(Boolean)
                                setBloomConfig((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, keywords: nextKeywords } : item
                                  )
                                )
                              }}
                              className="h-8 text-xs"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {aiError && (
                    <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {aiError}
                    </div>
                  )}

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 whitespace-pre-wrap">
                    {currentQuestion.text}
                  </div>

                  {/* STEP 3: BLOOM'S LEVEL */}
                  <div className="space-y-3 rounded-lg border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Step 3 · Bloom&apos;s Taxonomy Level (L1–L6)
                      </h3>
                      <select
                        value={currentQuestion.bloomLevel}
                        onChange={(e) =>
                          updateQuestion(currentQIndex, (prev) => ({
                            ...prev,
                            bloomLevel: e.target.value as BloomLevelCode,
                            bloomOverridden: true
                          }))
                        }
                        className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                      >
                        <option value="">-- Select Level --</option>
                        {BLOOM_LEVEL_OPTIONS.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="text-xs text-slate-600">
                      <span className="font-medium text-slate-800">Matched Keywords: </span>
                      {currentQuestion.matchedKeywords.length > 0
                        ? currentQuestion.matchedKeywords.join(', ')
                        : 'None'}
                    </div>
                    <p className="text-xs text-slate-700">{currentQuestion.bloomReason}</p>

                    {currentQuestion.needsReframe &&
                      currentQuestion.reframedQuestion &&
                      currentQuestion.reframeChoice === 'pending' && (
                        <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                          <p className="text-xs font-semibold text-amber-900">
                            No clear Bloom&apos;s action verb found — AI proposes a reframed question:
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="rounded border border-slate-200 bg-white p-2.5">
                              <p className="text-[11px] font-semibold text-slate-500">Original</p>
                              <p className="mt-1 text-xs text-slate-800 whitespace-pre-wrap">
                                {currentQuestion.text}
                              </p>
                            </div>
                            <div className="rounded border border-emerald-200 bg-white p-2.5">
                              <p className="text-[11px] font-semibold text-emerald-700">
                                Reframed ({currentQuestion.reframedBloomLevel || 'Suggested'})
                              </p>
                              <p className="mt-1 text-xs text-slate-800 whitespace-pre-wrap">
                                {currentQuestion.reframedQuestion}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                updateQuestion(currentQIndex, (prev) => {
                                  const det = detectBloomLevelDeterministic(
                                    prev.reframedQuestion,
                                    bloomConfig
                                  )
                                  return {
                                    ...prev,
                                    text: prev.reframedQuestion,
                                    bloomLevel:
                                      (prev.reframedBloomLevel as BloomLevelCode) ||
                                      det.level ||
                                      prev.bloomLevel,
                                    bloomReason: det.reason,
                                    matchedKeywords: det.matchedKeywords.map(
                                      (m) => `${m.keyword} (${m.level})`
                                    ),
                                    needsReframe: false,
                                    reframeChoice: 'approved',
                                    bloomOverridden: false
                                  }
                                })
                              }}
                            >
                              Approve reframed question
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingReframeQ(currentQIndex)
                                updateQuestion(currentQIndex, (prev) => ({
                                  ...prev,
                                  reframeChoice: 'editing'
                                }))
                              }}
                            >
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                updateQuestion(currentQIndex, (prev) => ({
                                  ...prev,
                                  reframeChoice: 'kept'
                                }))
                              }
                            >
                              Keep my question
                            </Button>
                          </div>
                        </div>
                      )}

                    {editingReframeQ === currentQIndex && (
                      <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <Label className="text-xs">Edit Question &amp; Re-run Detection</Label>
                        <Textarea
                          rows={3}
                          value={currentQuestion.text}
                          onChange={(e) => {
                            const nextText = e.target.value
                            updateQuestion(currentQIndex, (prev) => ({
                              ...prev,
                              text: nextText
                            }))
                          }}
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setEditingReframeQ(null)
                            updateQuestion(currentQIndex, (prev) => {
                              const det = detectBloomLevelDeterministic(prev.text, bloomConfig)
                              return {
                                ...prev,
                                bloomLevel: det.level || '',
                                bloomReason: det.reason,
                                matchedKeywords: det.matchedKeywords.map(
                                  (m) => `${m.keyword} (${m.level})`
                                ),
                                needsReframe: det.needsAiReframe,
                                bloomOverridden: false
                              }
                            })
                          }}
                        >
                          Save &amp; Re-run Level Detection
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* STEP 4: CO MAPPING */}
                  <div className="space-y-3 rounded-lg border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Step 4 · Course Outcome (CO) Mapping
                      </h3>
                      {(coursePlan.isaCoveredCos[details.isaNumber] || []).length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setShowAllCosForQ((prev) => ({
                              ...prev,
                              [currentQIndex]: !prev[currentQIndex]
                            }))
                          }
                          className="text-xs font-medium text-blue-700 hover:underline"
                        >
                          {showAllCosForQ[currentQIndex]
                            ? `Show only ISA ${details.isaNumber} COs`
                            : 'Show all COs'}
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {coursePlan.cos
                        .filter((co) => {
                          const isaList = coursePlan.isaCoveredCos[details.isaNumber] || []
                          if (showAllCosForQ[currentQIndex] || isaList.length === 0) return true
                          return (
                            isaList.includes(co.co_code) ||
                            currentQuestion.selectedCos.includes(co.co_code)
                          )
                        })
                        .map((co) => {
                          const checked = currentQuestion.selectedCos.includes(co.co_code)
                          const justification = currentQuestion.coJustifications[co.co_code]
                          return (
                            <label
                              key={co.co_code}
                              className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-xs ${
                                checked
                                  ? 'border-slate-900 bg-slate-50'
                                  : 'border-slate-200 hover:bg-slate-50/70'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCoForQuestion(currentQIndex, co.co_code)}
                                className="mt-0.5"
                              />
                              <div className="space-y-0.5">
                                <div className="font-semibold text-slate-900">{co.co_code}</div>
                                <div className="text-slate-700">{co.description}</div>
                                {justification && (
                                  <div className="text-[11px] text-emerald-700">
                                    AI Justification: {justification}
                                  </div>
                                )}
                              </div>
                            </label>
                          )
                        })}
                    </div>
                  </div>

                  {/* STEP 5: PI MAPPING */}
                  <div className="space-y-3 rounded-lg border border-slate-200 p-4">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Step 5 · Performance Indicator (PI) Mapping
                    </h3>
                    <p className="text-xs text-slate-600">
                      Showing only PIs linked in your Course Plan to the selected CO(s):{' '}
                      {currentQuestion.selectedCos.join(', ') || 'None selected'}
                    </p>

                    {(() => {
                      const candidates = getCandidatePisForCos(
                        coursePlan.pis,
                        currentQuestion.selectedCos
                      )
                      if (candidates.length === 0) {
                        return (
                          <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                            Select at least one CO above (with linked PIs in your Course Plan) to
                            choose PIs.
                          </p>
                        )
                      }
                      return (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {candidates.map((pi) => {
                            const checked = currentQuestion.selectedPis.includes(pi.pi_code)
                            const reason = currentQuestion.piReasons[pi.pi_code]
                            return (
                              <label
                                key={pi.pi_code}
                                className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-xs ${
                                  checked
                                    ? 'border-slate-900 bg-slate-50'
                                    : 'border-slate-200 hover:bg-slate-50/70'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePiForQuestion(currentQIndex, pi.pi_code)}
                                  className="mt-0.5"
                                />
                                <div className="space-y-0.5">
                                  <div className="font-semibold text-slate-900">
                                    {pi.pi_code}{' '}
                                    <span className="font-normal text-slate-500">
                                      ({pi.po_code})
                                    </span>
                                  </div>
                                  <div className="text-slate-700">{pi.description}</div>
                                  {reason && (
                                    <div className="text-[11px] text-emerald-700">
                                      AI Reason: {reason}
                                    </div>
                                  )}
                                </div>
                              </label>
                            )
                          })}
                        </div>
                      )
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          if (currentQIndex === 0) {
                            setStep('questions')
                          } else {
                            const prevIdx = currentQIndex - 1
                            setCurrentQIndex(prevIdx)
                            void analyzeSingleQuestion(prevIdx)
                          }
                        }}
                        className="gap-1.5"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        {currentQIndex === 0 ? 'Back to Questions' : 'Previous Question'}
                      </Button>

                      {currentQIndex < questions.length - 1 && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            const nextIdx = currentQIndex + 1
                            setCurrentQIndex(nextIdx)
                            void analyzeSingleQuestion(nextIdx)
                          }}
                          className="gap-1.5"
                        >
                          Next Question
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>

                    <Button type="button" onClick={() => setStep('review')} className="gap-1.5">
                      Proceed to Review Screen
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* STEP 6: REVIEW SCREEN */}
          {step === 'review' && (
            <Card className="border-slate-200/95 bg-white shadow-card">
              <CardHeader>
                <CardTitle className="text-base text-slate-900">
                  Step 6 · Review &amp; Validation
                </CardTitle>
                <CardDescription className="text-xs">
                  Every cell is editable. All checks must pass before enabling &quot;Generate
                  documents&quot;.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-5">
                  {[
                    { ok: reviewChecks.marksExact, label: `Marks = ${details.totalMarks}` },
                    {
                      ok: reviewChecks.countMatches,
                      label: `Questions = ${details.numberOfQuestions}`
                    },
                    { ok: reviewChecks.allHaveBloom, label: 'All have BL' },
                    { ok: reviewChecks.allHaveCo, label: 'All have CO' },
                    { ok: reviewChecks.allHavePi, label: 'All have >=1 PI' }
                  ].map((chk) => (
                    <div
                      key={chk.label}
                      className={`flex items-center gap-1.5 font-medium ${
                        chk.ok ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {chk.ok ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0" />
                      )}
                      {chk.label}
                    </div>
                  ))}
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                        <th className="p-2.5 font-semibold">Q.No</th>
                        <th className="min-w-[260px] p-2.5 font-semibold">Question</th>
                        <th className="w-20 p-2.5 font-semibold">Marks</th>
                        <th className="w-28 p-2.5 font-semibold">BL</th>
                        <th className="min-w-[140px] p-2.5 font-semibold">CO</th>
                        <th className="min-w-[180px] p-2.5 font-semibold">PI</th>
                      </tr>
                    </thead>
                    <tbody>
                      {questions.map((q, idx) => {
                        const candidatePis = getCandidatePisForCos(coursePlan.pis, q.selectedCos)
                        return (
                          <tr key={q.qNo} className="border-b border-slate-100 align-top">
                            <td className="p-2.5 font-semibold text-slate-900">Q{q.qNo}</td>
                            <td className="p-2.5">
                              <Textarea
                                rows={3}
                                value={q.text}
                                onChange={(e) =>
                                  updateQuestion(idx, (prev) => ({ ...prev, text: e.target.value }))
                                }
                                className="text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <Input
                                type="number"
                                min={0.5}
                                step={0.5}
                                value={q.marks || ''}
                                onChange={(e) =>
                                  updateQuestion(idx, (prev) => ({
                                    ...prev,
                                    marks: Number(e.target.value) || 0
                                  }))
                                }
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <select
                                value={q.bloomLevel}
                                onChange={(e) =>
                                  updateQuestion(idx, (prev) => ({
                                    ...prev,
                                    bloomLevel: e.target.value as BloomLevelCode,
                                    bloomOverridden: true
                                  }))
                                }
                                className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs"
                              >
                                <option value="">--</option>
                                {BLOOM_LEVEL_OPTIONS.map((opt) => (
                                  <option key={opt.code} value={opt.code}>
                                    {opt.code}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="p-2.5">
                              <div className="flex flex-wrap gap-1">
                                {coursePlan.cos.map((co) => {
                                  const active = q.selectedCos.includes(co.co_code)
                                  return (
                                    <button
                                      key={co.co_code}
                                      type="button"
                                      onClick={() => toggleCoForQuestion(idx, co.co_code)}
                                      className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                                        active
                                          ? 'border-slate-900 bg-slate-900 text-white'
                                          : 'border-slate-200 bg-white text-slate-600'
                                      }`}
                                    >
                                      {co.co_code}
                                    </button>
                                  )
                                })}
                              </div>
                            </td>
                            <td className="p-2.5">
                              {candidatePis.length === 0 ? (
                                <span className="text-[11px] text-amber-700">Select CO first</span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {candidatePis.map((pi) => {
                                    const active = q.selectedPis.includes(pi.pi_code)
                                    return (
                                      <button
                                        key={pi.pi_code}
                                        type="button"
                                        onClick={() => togglePiForQuestion(idx, pi.pi_code)}
                                        className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                                          active
                                            ? 'border-emerald-700 bg-emerald-700 text-white'
                                            : 'border-slate-200 bg-white text-slate-600'
                                        }`}
                                      >
                                        {pi.pi_code}
                                      </button>
                                    )
                                  })}
                                </div>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {generatedDocs && (
                  <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/80 p-4 text-xs text-emerald-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-semibold">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                        Generated Question Paper &amp; Validation Documents
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="border-emerald-300 bg-white text-emerald-800">
                          Total Marks: {generatedDocs.state.paperDetails.totalMarks}
                        </Badge>
                        <Badge variant="outline" className="border-emerald-300 bg-white text-emerald-800">
                          Questions: {generatedDocs.state.questions.length}
                        </Badge>
                        <Badge variant="outline" className="border-emerald-300 bg-white text-emerald-800">
                          BL:{' '}
                          {generatedDocs.blCounts.map(([lvl, cnt]) => `${lvl} (${cnt})`).join(', ')}
                        </Badge>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          triggerDocxDownload(generatedDocs.qpFileName, generatedDocs.qpBytes)
                        }
                        className="gap-1.5 border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Question Paper (.docx)
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          triggerDocxDownload(generatedDocs.valFileName, generatedDocs.valBytes)
                        }
                        className="gap-1.5 border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Validation (.docx)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          triggerDocxDownload(generatedDocs.qpFileName, generatedDocs.qpBytes)
                          setTimeout(
                            () =>
                              triggerDocxDownload(
                                generatedDocs.valFileName,
                                generatedDocs.valBytes
                              ),
                            250
                          )
                        }}
                        className="gap-1.5 bg-emerald-700 text-white hover:bg-emerald-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download both
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStep('mapping')}
                    className="gap-1.5"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Mapping
                  </Button>
                  <Button
                    type="button"
                    disabled={!reviewChecks.allPassed || savingVersion}
                    onClick={() => void handleGenerateDocuments()}
                    className="gap-1.5"
                  >
                    {savingVersion ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                    Generate documents
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Version History Card (mirrors Phase 1 version-wise saving + delete) */}
          {savedVersions.length > 0 && (
            <Card className="border-slate-200/95 bg-white shadow-card">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base text-slate-900">
                      <History className="h-4 w-4 text-slate-600" />
                      Saved Question Paper Versions
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Each generated ISA paper &amp; validation pair is saved version-wise. Load,
                      download, or delete versions to free memory.
                    </CardDescription>
                  </div>
                  <Badge variant="outline" className="text-[11px]">
                    {savedVersions.length} version(s)
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {savedVersions.map((ver) => {
                  const files = buildQpFileNames(ver.state)
                  return (
                    <div
                      key={ver.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="bg-slate-900 text-white">v{ver.version}</Badge>
                        <span className="font-semibold text-slate-900">
                          {ver.state.paperDetails.subjectCode} · ISA-{ver.state.paperDetails.isaNumber}
                        </span>
                        <span className="text-slate-600">
                          {ver.state.questions.length} Qs · {ver.state.paperDetails.totalMarks} marks
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {new Date(ver.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleLoadSavedVersion(ver)}
                          className="h-7 px-2.5 text-[11px]"
                        >
                          Load
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const bytes = generateQuestionPaperDocx(ver.state, {
                              docCode: ver.docCode,
                              instructions: ver.instructions
                            })
                            triggerDocxDownload(
                              files.questionPaperFileName.replace('.docx', `_v${ver.version}.docx`),
                              bytes
                            )
                          }}
                          className="h-7 gap-1 px-2.5 text-[11px]"
                        >
                          <Download className="h-3 w-3" />
                          QP
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const bytes = generateValidationDocx(ver.state, {
                              docCode: ver.docCode,
                              instructions: ver.instructions
                            })
                            triggerDocxDownload(
                              files.validationFileName.replace('.docx', `_v${ver.version}.docx`),
                              bytes
                            )
                          }}
                          className="h-7 gap-1 px-2.5 text-[11px]"
                        >
                          <Download className="h-3 w-3" />
                          Validation
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleDeleteVersion(ver)}
                          className="h-7 px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                          title={`Delete v${ver.version}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
