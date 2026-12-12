import * as React from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  SlidersHorizontal
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AssessmentMarksStep } from '@/components/phase3/AssessmentMarksStep'
import { ResultsStep } from '@/components/phase3/ResultsStep'
import { SurveyAndEndSemStep } from '@/components/phase3/SurveyAndEndSemStep'
import {
  loadPhase3CourseContext,
  loadPhase3CourseState,
  savePhase3CourseState,
  type CoToolWeights,
  type Phase3CoursePlanContext,
  type Phase3PersistedState
} from '@/lib/phase3/attainment-storage'
import {
  DEFAULT_ASSIGNMENT_BANDS,
  DEFAULT_ASSIGNMENT_THRESHOLD,
  DEFAULT_ISA_BANDS,
  DEFAULT_ISA_THRESHOLD,
  FIXED_SURVEY_BANDS,
  scaleLevelBands
} from '@/lib/phase3/thresholds'
import { useSupabaseClient } from '@/lib/supabase'
import type { CourseRecord } from '@shared/types'

export interface Phase3ScreenProps {
  courses: CourseRecord[]
  activeCourse: CourseRecord | null
}

type WizardStep = 1 | 2 | 3 | 4 | 5 | 6

const WIZARD_STEPS: Array<{ step: WizardStep; label: string }> = [
  { step: 1, label: '1. Setup' },
  { step: 2, label: '2. Thresholds' },
  { step: 3, label: '3. ISA marks' },
  { step: 4, label: '4. Assignment marks' },
  { step: 5, label: '5. Survey and end-sem' },
  { step: 6, label: '6. Results and export' }
]

function roundThree(n: number): number {
  return Math.round(n * 1000) / 1000
}

export function Phase3Screen({ courses, activeCourse }: Phase3ScreenProps) {
  const supabase = useSupabaseClient()
  const [selectedCourseId, setSelectedCourseId] = React.useState<string>(
    activeCourse?.id || courses[0]?.id || ''
  )
  const [courseCtx, setCourseCtx] = React.useState<Phase3CoursePlanContext | null>(null)
  const [loadingCtx, setLoadingCtx] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [state, setState] = React.useState<Phase3PersistedState | null>(null)

  React.useEffect(() => {
    if (!selectedCourseId && (activeCourse?.id || courses[0]?.id)) {
      setSelectedCourseId(activeCourse?.id || courses[0]?.id || '')
    }
  }, [activeCourse?.id, courses, selectedCourseId])

  React.useEffect(() => {
    const course = courses.find((c) => c.id === selectedCourseId)
    if (!course) {
      setCourseCtx(null)
      setState(null)
      return
    }

    let cancelled = false
    setLoadingCtx(true)
    setLoadError(null)
    void loadPhase3CourseContext(supabase, course)
      .then((ctx) => {
        if (cancelled) return
        setCourseCtx(ctx)
        const loadedState = loadPhase3CourseState(
          ctx.courseId,
          ctx.cos.map((c) => c.co_code)
        )
        setState(loadedState)
      })
      .catch((err) => {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : 'Failed to load course plan.')
      })
      .finally(() => {
        if (!cancelled) setLoadingCtx(false)
      })

    return () => {
      cancelled = true
    }
  }, [courses, selectedCourseId, supabase])

  const updateState = React.useCallback(
    (updater: (prev: Phase3PersistedState) => Phase3PersistedState) => {
      setState((prev) => {
        if (!prev || !courseCtx) return prev
        const next = updater(prev)
        savePhase3CourseState(courseCtx.courseId, next)
        return next
      })
    },
    [courseCtx]
  )

  const handleWeightChange = (coCode: string, field: keyof CoToolWeights, rawVal: string) => {
    const parsed = Number(rawVal)
    const val = Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 0
    updateState((prev) => ({
      ...prev,
      weightsByCo: {
        ...prev.weightsByCo,
        [coCode]: {
          ...(prev.weightsByCo[coCode] || { isa: 0.4, assignment: 0.2, endSem: 0.4 }),
          [field]: val
        }
      }
    }))
  }

  const allWeightsValid = React.useMemo(() => {
    if (!courseCtx || !state || courseCtx.cos.length === 0) return false
    return courseCtx.cos.every((co) => {
      const w = state.weightsByCo[co.co_code]
      if (!w) return false
      const sum = w.isa + w.assignment + w.endSem
      return Math.abs(sum - 1) < 1e-6
    })
  }, [courseCtx, state])

  const setupComplete = Boolean(courseCtx?.hasCoursePlan && courseCtx.cos.length > 0 && allWeightsValid)

  const effectiveIsaThreshold =
    state?.thresholdMode === 'keep_defaults'
      ? DEFAULT_ISA_THRESHOLD
      : state?.isaThreshold ?? DEFAULT_ISA_THRESHOLD
  const effectiveAssignThreshold =
    state?.thresholdMode === 'keep_defaults'
      ? DEFAULT_ASSIGNMENT_THRESHOLD
      : state?.assignmentThreshold ?? DEFAULT_ASSIGNMENT_THRESHOLD

  const isaBands = React.useMemo(
    () => scaleLevelBands(DEFAULT_ISA_THRESHOLD, effectiveIsaThreshold, DEFAULT_ISA_BANDS),
    [effectiveIsaThreshold]
  )
  const assignBands = React.useMemo(
    () =>
      scaleLevelBands(
        DEFAULT_ASSIGNMENT_THRESHOLD,
        effectiveAssignThreshold,
        DEFAULT_ASSIGNMENT_BANDS
      ),
    [effectiveAssignThreshold]
  )

  const thresholdsValid =
    effectiveIsaThreshold > 0 &&
    effectiveIsaThreshold <= 100 &&
    effectiveAssignThreshold > 0 &&
    effectiveAssignThreshold <= 100

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/95 bg-white px-5 py-4 shadow-card">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            CO-PO Attainment Automation
          </h1>
          <p className="mt-0.5 text-xs text-slate-600">
            Phase 3 · Step-by-step attainment calculation and live-formula Excel export.
          </p>
        </div>

        {courses.length > 0 && (
          <div className="min-w-[260px]">
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.course_code} — {c.course_title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* 6-Step Wizard Stepper */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {WIZARD_STEPS.map((item) => {
          const active = state?.activeStep === item.step
          const disabled =
            !state ||
            (item.step >= 2 && !setupComplete) ||
            (item.step >= 3 && !state.thresholdsConfirmed)
          return (
            <button
              key={item.step}
              type="button"
              disabled={disabled}
              onClick={() => updateState((prev) => ({ ...prev, activeStep: item.step }))}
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

      {loadingCtx && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-600 shadow-card">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading course plan details, COs, and CO-PO matrix...
        </div>
      )}

      {loadError && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {loadError}
        </div>
      )}

      {!loadingCtx && courses.length === 0 && (
        <Card className="border-slate-200/95 bg-white shadow-card">
          <CardContent className="flex items-center gap-2.5 p-6 text-sm text-amber-800">
            <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />
            No courses found. Create a course and generate its Course Plan in Phase 1 first.
          </CardContent>
        </Card>
      )}

      {/* STEP 1: SETUP */}
      {!loadingCtx && courseCtx && state && state.activeStep === 1 && (
        <div className="space-y-5">
          <Card className="border-slate-200/95 bg-white shadow-card">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base text-slate-900">
                    Step 1 · Course Details &amp; Course Plan (Read-Only)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Loaded automatically from your Phase 1 Course Plan.
                  </CardDescription>
                </div>
                <Badge variant="outline" className="text-[11px]">
                  Direct {Math.round(state.directWeight * 100)}% · Indirect{' '}
                  {Math.round(state.indirectWeight * 100)}%
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-slate-500">Course Name:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {courseCtx.courseName || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Course Code:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {courseCtx.courseCode || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Program:</span>{' '}
                  <span className="font-semibold text-slate-900">{courseCtx.program || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500">Instructor:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {courseCtx.instructor || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Semester:</span>{' '}
                  <span className="font-semibold text-slate-900">{courseCtx.semester || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500">Department:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {courseCtx.department || '—'}
                  </span>
                </div>
              </div>

              {(!courseCtx.hasCoursePlan || courseCtx.cos.length === 0) ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-semibold">No Course Plan found for this course</p>
                    <p className="mt-0.5 text-amber-800">
                      Generate and save the Course Plan (COs and CO-PO Matrix) in Phase 1 first
                      before running attainment calculations in Phase 3.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Read-only COs */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Course Outcomes ({courseCtx.cos.length})
                    </h3>
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                            <th className="w-32 p-2.5 font-semibold">CO</th>
                            <th className="p-2.5 font-semibold">Description</th>
                          </tr>
                        </thead>
                        <tbody>
                          {courseCtx.cos.map((co) => (
                            <tr key={co.co_code} className="border-b border-slate-100">
                              <td className="p-2.5 font-semibold text-slate-900">{co.co_code}</td>
                              <td className="p-2.5 text-slate-700">{co.description}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Read-only CO-PO Matrix */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      CO-PO Matrix (Read-Only)
                    </h3>
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full border-collapse text-center text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                            <th className="p-2 text-left font-semibold">CO</th>
                            {courseCtx.poCodes.map((po) => (
                              <th key={po} className="p-2 font-semibold">
                                {po}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {courseCtx.cos.map((co) => (
                            <tr key={co.co_code} className="border-b border-slate-100">
                              <td className="p-2 text-left font-semibold text-slate-900">
                                {co.co_code}
                              </td>
                              {courseCtx.poCodes.map((po) => {
                                const val = courseCtx.matrix[co.co_code]?.[po] ?? 0
                                return (
                                  <td key={po} className="p-2 text-slate-700">
                                    {val > 0 ? val : '—'}
                                  </td>
                                )
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Weights Table */}
          {courseCtx.hasCoursePlan && courseCtx.cos.length > 0 && (
            <Card className="border-slate-200/95 bg-white shadow-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-base text-slate-900">
                  Direct Assessment Tool Weights per CO
                </CardTitle>
                <CardDescription className="text-xs">
                  Enter weights for ISA, Assignment, and End-sem per CO. Each row must add up to 1.
                  Overall split: Direct 80% + Indirect (Survey) 20%.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                        <th className="p-2.5 font-semibold">CO</th>
                        <th className="w-32 p-2.5 font-semibold">ISA</th>
                        <th className="w-32 p-2.5 font-semibold">Assignment</th>
                        <th className="w-32 p-2.5 font-semibold">End-sem</th>
                        <th className="w-32 p-2.5 font-semibold">Row Sum</th>
                      </tr>
                    </thead>
                    <tbody>
                      {courseCtx.cos.map((co) => {
                        const w = state.weightsByCo[co.co_code] || {
                          isa: 0.4,
                          assignment: 0.2,
                          endSem: 0.4
                        }
                        const sum = roundThree(w.isa + w.assignment + w.endSem)
                        const valid = Math.abs(sum - 1) < 1e-6
                        return (
                          <tr key={co.co_code} className="border-b border-slate-100">
                            <td className="p-2.5 font-semibold text-slate-900">{co.co_code}</td>
                            <td className="p-2">
                              <Input
                                type="number"
                                step="0.05"
                                min={0}
                                max={1}
                                value={w.isa}
                                onChange={(e) =>
                                  handleWeightChange(co.co_code, 'isa', e.target.value)
                                }
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="p-2">
                              <Input
                                type="number"
                                step="0.05"
                                min={0}
                                max={1}
                                value={w.assignment}
                                onChange={(e) =>
                                  handleWeightChange(co.co_code, 'assignment', e.target.value)
                                }
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="p-2">
                              <Input
                                type="number"
                                step="0.05"
                                min={0}
                                max={1}
                                value={w.endSem}
                                onChange={(e) =>
                                  handleWeightChange(co.co_code, 'endSem', e.target.value)
                                }
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="p-2.5">
                              <span
                                className={`font-semibold ${
                                  valid ? 'text-emerald-700' : 'text-red-600'
                                }`}
                              >
                                {sum} {valid ? '✓' : '(must equal 1)'}
                              </span>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-900">
                      Target CO Attainment Level (0 to 3, optional — enables Gap Analysis)
                    </Label>
                    <p className="text-[11px] text-slate-500">
                      Leave blank to keep Gap Analysis disabled.
                    </p>
                  </div>
                  <Input
                    type="number"
                    min={0}
                    max={3}
                    step={0.1}
                    placeholder="e.g. 2.5"
                    value={state.targetCoAttainment ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim()
                      if (raw === '') {
                        updateState((prev) => ({ ...prev, targetCoAttainment: null }))
                        return
                      }
                      const num = Number(raw)
                      if (Number.isFinite(num) && num >= 0 && num <= 3) {
                        updateState((prev) => ({ ...prev, targetCoAttainment: num }))
                      }
                    }}
                    className="h-8 w-32 bg-white text-xs font-semibold"
                  />
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={!setupComplete}
                    onClick={() => updateState((prev) => ({ ...prev, activeStep: 2 }))}
                    className="gap-1.5"
                  >
                    Next: Thresholds
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* STEP 2: THRESHOLDS */}
      {!loadingCtx && courseCtx && state && state.activeStep === 2 && (
        <Card className="border-slate-200/95 bg-white shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <SlidersHorizontal className="h-4 w-4 text-slate-600" />
              Step 2 · Thresholds &amp; Scaled Level Bands
            </CardTitle>
            <CardDescription className="text-xs">
              Default thresholds are ISA 50%, Assignment 70%. Do you want to change any of them?
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant={state.thresholdMode === 'keep_defaults' ? 'default' : 'outline'}
                size="sm"
                onClick={() =>
                  updateState((prev) => ({
                    ...prev,
                    thresholdMode: 'keep_defaults',
                    isaThreshold: DEFAULT_ISA_THRESHOLD,
                    assignmentThreshold: DEFAULT_ASSIGNMENT_THRESHOLD,
                    thresholdsConfirmed: false
                  }))
                }
              >
                Keep defaults (ISA 50%, Assignment 70%)
              </Button>
              <Button
                type="button"
                variant={state.thresholdMode === 'change' ? 'default' : 'outline'}
                size="sm"
                onClick={() =>
                  updateState((prev) => ({
                    ...prev,
                    thresholdMode: 'change',
                    thresholdsConfirmed: false
                  }))
                }
              >
                Change thresholds
              </Button>
            </div>

            {state.thresholdMode === 'change' && (
              <div className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">ISA Threshold (% of marks)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    step={0.5}
                    value={state.isaThreshold}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        isaThreshold: Number(e.target.value) || 0,
                        thresholdsConfirmed: false
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Assignment Threshold (% of marks)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    step={0.5}
                    value={state.assignmentThreshold}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        assignmentThreshold: Number(e.target.value) || 0,
                        thresholdsConfirmed: false
                      }))
                    }
                  />
                </div>
              </div>
            )}

            {/* Final Bands Table */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Final Attainment Level Bands (% of students / respondents)
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                      <th className="p-2.5 font-semibold">Tool</th>
                      <th className="p-2.5 font-semibold">Threshold</th>
                      <th className="p-2.5 font-semibold">Level 3</th>
                      <th className="p-2.5 font-semibold">Level 2</th>
                      <th className="p-2.5 font-semibold">Level 1</th>
                      <th className="p-2.5 font-semibold">Level 0</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-100">
                      <td className="p-2.5 font-semibold text-slate-900">ISA</td>
                      <td className="p-2.5">{effectiveIsaThreshold}%</td>
                      <td className="p-2.5">&ge; {isaBands.level3Min}%</td>
                      <td className="p-2.5">
                        {isaBands.level2Min}% to &lt; {isaBands.level3Min}%
                      </td>
                      <td className="p-2.5">
                        {isaBands.level1Min}% to &lt; {isaBands.level2Min}%
                      </td>
                      <td className="p-2.5">&lt; {isaBands.level1Min}%</td>
                    </tr>
                    <tr className="border-b border-slate-100">
                      <td className="p-2.5 font-semibold text-slate-900">Assignment</td>
                      <td className="p-2.5">{effectiveAssignThreshold}%</td>
                      <td className="p-2.5">&ge; {assignBands.level3Min}%</td>
                      <td className="p-2.5">
                        {assignBands.level2Min}% to &lt; {assignBands.level3Min}%
                      </td>
                      <td className="p-2.5">
                        {assignBands.level1Min}% to &lt; {assignBands.level2Min}%
                      </td>
                      <td className="p-2.5">&lt; {assignBands.level1Min}%</td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-semibold text-slate-900">
                        Course Exit Survey (Fixed)
                      </td>
                      <td className="p-2.5">Fixed</td>
                      <td className="p-2.5">&ge; {FIXED_SURVEY_BANDS.level3Min}%</td>
                      <td className="p-2.5">
                        {FIXED_SURVEY_BANDS.level2Min}% to &lt; {FIXED_SURVEY_BANDS.level3Min}%
                      </td>
                      <td className="p-2.5">
                        &gt; {FIXED_SURVEY_BANDS.level1Min}% to &lt; {FIXED_SURVEY_BANDS.level2Min}%
                      </td>
                      <td className="p-2.5">&le; {FIXED_SURVEY_BANDS.level1Min}%</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={state.thresholdsConfirmed}
                  disabled={!thresholdsValid}
                  onChange={(e) =>
                    updateState((prev) => ({ ...prev, thresholdsConfirmed: e.target.checked }))
                  }
                />
                I confirm these thresholds and final level bands before proceeding.
              </label>
              {state.thresholdsConfirmed && (
                <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Confirmed
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => updateState((prev) => ({ ...prev, activeStep: 1 }))}
                className="gap-1.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back: Setup
              </Button>
              <Button
                type="button"
                disabled={!thresholdsValid || !state.thresholdsConfirmed}
                onClick={() => updateState((prev) => ({ ...prev, activeStep: 3 }))}
                className="gap-1.5"
              >
                Next: ISA marks
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 3: ISA MARKS */}
      {!loadingCtx && courseCtx && state && state.activeStep === 3 && (
        <div className="space-y-4">
          <AssessmentMarksStep
            title="Step 3 · ISA Marks (IT1, IT2, IT3...)"
            defaultTestPrefix="IT"
            coCodes={courseCtx.cos.map((c) => c.co_code)}
            students={state.students}
            tests={state.isaTests}
            onStudentsChange={(students) => updateState((prev) => ({ ...prev, students }))}
            onTestsChange={(isaTests) => updateState((prev) => ({ ...prev, isaTests }))}
            showIsaQpUpload
            courseId={courseCtx.courseId}
            courseCode={courseCtx.courseCode}
          />
          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => updateState((prev) => ({ ...prev, activeStep: 2 }))}
              className="gap-1.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back: Thresholds
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => updateState((prev) => ({ ...prev, activeStep: 4 }))}
              className="gap-1.5"
            >
              Next: Assignment marks
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 4: ASSIGNMENT MARKS */}
      {!loadingCtx && courseCtx && state && state.activeStep === 4 && (
        <div className="space-y-4">
          <AssessmentMarksStep
            title="Step 4 · Assignment Marks"
            defaultTestPrefix="Assignment "
            coCodes={courseCtx.cos.map((c) => c.co_code)}
            students={state.students}
            tests={state.assignmentTests}
            onStudentsChange={(students) => updateState((prev) => ({ ...prev, students }))}
            onTestsChange={(assignmentTests) =>
              updateState((prev) => ({ ...prev, assignmentTests }))
            }
          />
          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => updateState((prev) => ({ ...prev, activeStep: 3 }))}
              className="gap-1.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back: ISA marks
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => updateState((prev) => ({ ...prev, activeStep: 5 }))}
              className="gap-1.5"
            >
              Next: Survey and end-sem
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 5: SURVEY AND END-SEM */}
      {!loadingCtx && courseCtx && state && state.activeStep === 5 && (
        <div className="space-y-4">
          <SurveyAndEndSemStep
            coCodes={courseCtx.cos.map((c) => c.co_code)}
            survey={state.survey}
            surveyColumnToCoMap={state.surveyColumnToCoMap}
            endSemLevels={state.endSemLevels}
            onSurveyChange={(survey, surveyColumnToCoMap) =>
              updateState((prev) => ({ ...prev, survey, surveyColumnToCoMap }))
            }
            onColumnMapChange={(surveyColumnToCoMap) =>
              updateState((prev) => ({ ...prev, surveyColumnToCoMap }))
            }
            onEndSemChange={(endSemLevels) => updateState((prev) => ({ ...prev, endSemLevels }))}
          />
          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => updateState((prev) => ({ ...prev, activeStep: 4 }))}
              className="gap-1.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back: Assignment marks
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => updateState((prev) => ({ ...prev, activeStep: 6 }))}
              className="gap-1.5"
            >
              Next: Results and export
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 6: RESULTS AND EXPORT */}
      {!loadingCtx && courseCtx && state && state.activeStep === 6 && (
        <div className="space-y-4">
          <ResultsStep
            courseCtx={courseCtx}
            state={state}
            onActionPlanChange={(coCode, plan) =>
              updateState((prev) => ({
                ...prev,
                gapActionPlans: {
                  ...prev.gapActionPlans,
                  [coCode]: plan
                }
              }))
            }
          />
          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => updateState((prev) => ({ ...prev, activeStep: 5 }))}
              className="gap-1.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back: Survey and end-sem
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
