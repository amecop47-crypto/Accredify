import * as React from 'react'
import { ChevronDown, ChevronRight, ClipboardList, Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  buildInitialFacultyAssessmentTools,
  DEFAULT_COURSE_PLAN_INSTITUTION,
  DEFAULT_HOD_LABEL
} from '@/lib/course-plan-defaults'
import type {
  AssessmentToolRow,
  CourseOutcome,
  CourseRecord,
  ExtractedCourseDetails
} from '@shared/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

interface FacultyInputsPanelProps {
  course: CourseRecord
  details: ExtractedCourseDetails
  cos: CourseOutcome[]
  hasGeneratedPlan: boolean
  onDetailsChange: (updater: (prev: ExtractedCourseDetails) => ExtractedCourseDetails) => void
  onMarkEdited: () => void
}

export function FacultyInputsPanel({
  course,
  details,
  cos,
  hasGeneratedPlan,
  onDetailsChange,
  onMarkEdited
}: FacultyInputsPanelProps) {
  const [expanded, setExpanded] = React.useState(!hasGeneratedPlan)

  React.useEffect(() => {
    if (!hasGeneratedPlan) {
      setExpanded(true)
    } else {
      setExpanded(false)
    }
  }, [hasGeneratedPlan])

  const assessmentRows = details.assessment_tools ?? []

  const updateDetails = (updater: (prev: ExtractedCourseDetails) => ExtractedCourseDetails) => {
    onMarkEdited()
    onDetailsChange(updater)
  }

  const updateAssessmentRow = (idx: number, patch: Partial<AssessmentToolRow>) => {
    updateDetails((d) => ({
      ...d,
      assessment_tools: (d.assessment_tools ?? []).map((row, i) =>
        i === idx ? { ...row, ...patch } : row
      )
    }))
  }

  return (
    <Card id="cp-step-faculty-inputs" className="scroll-mt-32 overflow-hidden">
      <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-slate-900">
              <span className="step-pill">02</span>
              Sections Populated From Faculty Input
              <Badge variant="secondary" className="ml-1 text-[10px]">
                {assessmentRows.length} Assessment Tools
              </Badge>
            </CardTitle>
            <CardDescription>
              Provide course batch metadata and assessment dissemination/submission dates. All
              syllabus details, COs, PIs, Competency mappings, and CO–PO–PSO tables are generated
              automatically.
            </CardDescription>
          </div>

          {hasGeneratedPlan && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  Hide Pre-Generation Form
                </>
              ) : (
                <>
                  <ChevronRight className="h-3.5 w-3.5" />
                  Edit Faculty Inputs
                </>
              )}
            </Button>
          )}
        </div>
      </CardHeader>

      {!expanded ? (
        <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
              <ClipboardList className="h-3.5 w-3.5 text-primary" />
              {details.session_period || course.academic_year}
            </span>
            <span>
              <strong>Instructor:</strong> {details.instructor_name || '—'}
            </span>
            <span>
              <strong>Program:</strong> {details.program_label || course.program || '—'}
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            All sections can also be edited directly in the Final Course Plan below.
          </span>
        </CardContent>
      ) : (
        <CardContent className="space-y-5 pt-5">
          {/* Course Header Metadata */}
          <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-12">
            <div className="flex flex-col gap-1 md:col-span-4">
              <Label className="text-xs font-semibold">Course Plan Session Period:</Label>
              <Input
                value={details.session_period || ''}
                onChange={(e) => updateDetails((d) => ({ ...d, session_period: e.target.value }))}
                placeholder="e.g., July 2026 - December 2026"
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1 md:col-span-4">
              <Label className="text-xs font-semibold">Name of Instructor:</Label>
              <Input
                value={details.instructor_name || ''}
                onChange={(e) => updateDetails((d) => ({ ...d, instructor_name: e.target.value }))}
                placeholder="e.g., Prof. Amey Kerkar"
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1 md:col-span-4">
              <Label className="text-xs font-semibold">Program / Class &amp; Semester:</Label>
              <Input
                value={details.program_label || ''}
                onChange={(e) => updateDetails((d) => ({ ...d, program_label: e.target.value }))}
                placeholder="e.g., First Year Engineering [F.E. Comp / Semester I]"
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1 md:col-span-5">
              <Label className="text-xs font-semibold">Course Name &amp; Code:</Label>
              <div className="flex items-center gap-2">
                <Input
                  value={details.course_title || course.course_title}
                  onChange={(e) => updateDetails((d) => ({ ...d, course_title: e.target.value }))}
                  placeholder="Course Name"
                  className="h-8 flex-1 text-xs"
                />
                <Input
                  value={details.course_code || course.course_code}
                  onChange={(e) => updateDetails((d) => ({ ...d, course_code: e.target.value }))}
                  placeholder="Code"
                  className="h-8 w-28 font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1 md:col-span-4">
              <Label className="text-xs font-semibold">
                Syllabus Reference Note <span className="font-normal text-slate-400">(auto-fills if in syllabus)</span>
              </Label>
              <Input
                value={details.syllabus_note || ''}
                onChange={(e) => updateDetails((d) => ({ ...d, syllabus_note: e.target.value }))}
                placeholder="e.g., As per Goa University Revised Syllabus (RC 23-24)"
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1 md:col-span-3">
              <Label className="text-xs font-semibold">Signatory (Right):</Label>
              <Input
                value={details.hod_label || DEFAULT_HOD_LABEL}
                onChange={(e) => updateDetails((d) => ({ ...d, hod_label: e.target.value }))}
                placeholder={DEFAULT_HOD_LABEL}
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1 md:col-span-6">
              <Label className="text-xs font-semibold">
                Pre-Requisites <span className="font-normal text-slate-400">(optional override)</span>
              </Label>
              <Input
                value={details.prerequisites || ''}
                onChange={(e) => updateDetails((d) => ({ ...d, prerequisites: e.target.value }))}
                placeholder="Leave blank to extract from syllabus or enter manually..."
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1 md:col-span-6">
              <Label className="text-xs font-semibold">Institution Name (Page Header/Footer):</Label>
              <Input
                value={details.institution_name || ''}
                onChange={(e) => updateDetails((d) => ({ ...d, institution_name: e.target.value }))}
                placeholder={DEFAULT_COURSE_PLAN_INSTITUTION}
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1 md:col-span-12">
              <Label className="text-xs font-semibold">
                Course Objectives <span className="font-normal text-slate-400">(optional — one per line; prints under "This course will enable students to:")</span>
              </Label>
              <Textarea
                rows={3}
                value={(details.objectives || []).join('\n')}
                onChange={(e) => {
                  const lines = e.target.value
                    .split('\n')
                    .map((line) => line.replace(/^\s*(?:\d+[.)]\s*|[-•]\s*)/, ''))
                  updateDetails((d) => ({ ...d, objectives: lines }))
                }}
                placeholder="Write algorithms, flowcharts and programs.&#10;Implement different programming constructs..."
                className="min-h-[68px] text-xs"
              />
            </div>
          </div>

          {/* Assessment Tools Schedule (User Dates) */}
          <div className="space-y-2.5 rounded-xl border border-slate-200/90 bg-slate-50/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label className="text-xs font-semibold text-slate-900">
                  Assessment Tools:(Instructions) — Enter Dissemination &amp; Submission Dates
                </Label>
                <p className="text-[11px] text-slate-500">
                  Enter scheduled dates or weeks for ISAs and Assignments. Blank CO/Unit columns
                  will auto-populate when you generate the Course Plan.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 bg-white text-xs"
                  onClick={() =>
                    updateDetails((d) => ({
                      ...d,
                      assessment_tools: buildInitialFacultyAssessmentTools(cos, d.units)
                    }))
                  }
                >
                  <RotateCcw className="h-3 w-3" /> Reset Default Tools
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 bg-white text-xs"
                  onClick={() =>
                    updateDetails((d) => ({
                      ...d,
                      assessment_tools: [
                        ...(d.assessment_tools ?? []),
                        {
                          tool_name: '',
                          co_codes: '',
                          units: '',
                          dissemination_week: '',
                          submission_week: ''
                        }
                      ]
                    }))
                  }
                >
                  <Plus className="h-3 w-3" /> Add Tool
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    <th className="min-w-[150px] border-b border-r border-slate-200 px-2.5 py-2">
                      Assessment Tools
                    </th>
                    <th className="min-w-[140px] border-b border-r border-slate-200 px-2.5 py-2">
                      CO
                    </th>
                    <th className="w-24 border-b border-r border-slate-200 px-2.5 py-2">Units</th>
                    <th className="w-36 border-b border-r border-slate-200 px-2.5 py-2">
                      Dissemination Week
                    </th>
                    <th className="w-36 border-b border-r border-slate-200 px-2.5 py-2">
                      Submission Week
                    </th>
                    <th className="w-10 border-b border-slate-200 px-1 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {assessmentRows.map((row, idx) => (
                    <tr key={`setup-tool-${idx}`} className="align-top hover:bg-slate-50/70">
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={row.tool_name}
                          onChange={(e) => updateAssessmentRow(idx, { tool_name: e.target.value })}
                          placeholder="ISA 01"
                          className="table-cell-input h-8 text-xs font-medium"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={row.co_codes}
                          onChange={(e) => updateAssessmentRow(idx, { co_codes: e.target.value })}
                          placeholder="Auto-filled on generate"
                          className="table-cell-input h-8 font-mono text-xs"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={row.units}
                          onChange={(e) => updateAssessmentRow(idx, { units: e.target.value })}
                          placeholder="Auto"
                          className="table-cell-input h-8 text-xs"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={row.dissemination_week}
                          onChange={(e) =>
                            updateAssessmentRow(idx, { dissemination_week: e.target.value })
                          }
                          placeholder="DD/MM/YYYY"
                          className="table-cell-input tabular-nums h-8 text-xs"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={row.submission_week}
                          onChange={(e) =>
                            updateAssessmentRow(idx, { submission_week: e.target.value })
                          }
                          placeholder="DD/MM/YYYY or NA"
                          className="table-cell-input tabular-nums h-8 text-xs"
                        />
                      </td>
                      <td className="border-b border-slate-200/80 p-1 text-center">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-slate-400 hover:bg-red-50 hover:text-destructive"
                          onClick={() =>
                            updateDetails((d) => ({
                              ...d,
                              assessment_tools: (d.assessment_tools ?? []).filter((_, i) => i !== idx)
                            }))
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  )
}
