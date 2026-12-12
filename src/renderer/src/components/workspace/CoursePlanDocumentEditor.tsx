import * as React from 'react'
import { Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { buildNextCoCode } from '@shared/co-code-utils'
import {
  buildInitialFacultyAssessmentTools,
  DEFAULT_COURSE_PLAN_INSTITUTION,
  DEFAULT_HOD_LABEL,
  parseTextbookLinesToRecommendedReading,
  STANDARD_COURSE_PLAN_RUBRICS
} from '@/lib/course-plan-defaults'
import type {
  AssessmentToolRow,
  CourseOutcome,
  CourseRecord,
  ExtractedCourseDetails,
  RecommendedReadingRow,
  RubricLevelRow
} from '@shared/types'

interface CoursePlanDocumentEditorProps {
  course: CourseRecord
  details: ExtractedCourseDetails
  cos: CourseOutcome[]
  busy: boolean
  canRegenerate: boolean
  outcomeMappingSlot?: React.ReactNode
  headerActions?: React.ReactNode
  onDetailsChange: (updater: (prev: ExtractedCourseDetails) => ExtractedCourseDetails) => void
  onCosChange: (updater: (prev: CourseOutcome[]) => CourseOutcome[]) => void
  onMarkEdited: () => void
  onRegenerate: () => void
}

export function CoursePlanDocumentEditor({
  course,
  details,
  cos,
  busy,
  canRegenerate,
  outcomeMappingSlot,
  headerActions,
  onDetailsChange,
  onCosChange,
  onMarkEdited,
  onRegenerate
}: CoursePlanDocumentEditorProps) {
  const readingRows = details.recommended_reading ?? []
  const assessmentRows = details.assessment_tools ?? []
  const rubricRows = details.rubrics ?? []

  const updateDetails = (updater: (prev: ExtractedCourseDetails) => ExtractedCourseDetails) => {
    onMarkEdited()
    onDetailsChange(updater)
  }

  const updateReadingRow = (
    idx: number,
    patch: Partial<RecommendedReadingRow>
  ) => {
    updateDetails((d) => ({
      ...d,
      recommended_reading: (d.recommended_reading ?? []).map((row, i) =>
        i === idx ? { ...row, ...patch } : row
      )
    }))
  }

  const updateAssessmentRow = (
    idx: number,
    patch: Partial<AssessmentToolRow>
  ) => {
    updateDetails((d) => ({
      ...d,
      assessment_tools: (d.assessment_tools ?? []).map((row, i) =>
        i === idx ? { ...row, ...patch } : row
      )
    }))
  }

  const updateRubricRow = (
    idx: number,
    patch: Partial<RubricLevelRow>
  ) => {
    updateDetails((d) => ({
      ...d,
      rubrics: (d.rubrics ?? []).map((row, i) =>
        i === idx ? { ...row, ...patch } : row
      )
    }))
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-slate-900">
              <span className="step-pill">03</span>
              Final Course Plan (Standard Sample Format — Editable)
              {cos.length > 0 && (
                <Badge variant="success" className="ml-1 text-[10px]">
                  {cos.length} COs • {details.units.length} Units
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Structured in exact institutional order: Header → COs → Performance Indicators →
              CO–PI Competencies → CO–PO–PSO Matrix → Justifications → Syllabus → Recommended
              Reading → Assessment Tools → Rubrics. Edit any field inline.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {headerActions}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || !canRegenerate}
              onClick={onRegenerate}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Regenerate Units &amp; COs
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-5">
        {/* 4A. Header & Course Metadata (Boxed Title + Borderless Metadata Above COs) */}
        <div className="space-y-4 py-1">
          <div className="mx-auto max-w-2xl border-2 border-slate-900 bg-white px-4 py-3 text-center">
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-sm font-bold text-slate-900">
              <span>Course Plan (</span>
              <Input
                value={details.session_period || ''}
                onChange={(e) => updateDetails((d) => ({ ...d, session_period: e.target.value }))}
                placeholder="July 2026 - Dec 2026"
                className="h-7 w-44 text-center text-xs font-semibold"
              />
              <span>)</span>
            </div>
            <div className="mt-1.5 text-sm font-bold text-slate-900">
              Department of {course.department || 'Computer Engineering'}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-12">
            <div className="flex flex-col gap-1 md:col-span-6">
              <Label className="text-xs font-semibold">Name of Instructor:</Label>
              <Input
                value={details.instructor_name || ''}
                onChange={(e) => updateDetails((d) => ({ ...d, instructor_name: e.target.value }))}
                placeholder="e.g., Mr. Amey D.S. Kerkar"
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1 md:col-span-6">
              <Label className="text-xs font-semibold">Program:</Label>
              <Input
                value={details.program_label || ''}
                onChange={(e) => updateDetails((d) => ({ ...d, program_label: e.target.value }))}
                placeholder="e.g., Bachelor of Engineering [TE Comp / V]"
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1 md:col-span-6">
              <Label className="text-xs font-semibold">Course Name & Code:</Label>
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

            <div className="grid grid-cols-2 gap-2 md:col-span-6">
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-semibold">Credits</Label>
                <Input
                  value={details.credits || ''}
                  onChange={(e) => updateDetails((d) => ({ ...d, credits: e.target.value }))}
                  placeholder="e.g., 3"
                  className="h-8 text-xs"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-semibold">Contact Hours</Label>
                <Input
                  value={details.contact_hours || ''}
                  onChange={(e) => updateDetails((d) => ({ ...d, contact_hours: e.target.value }))}
                  placeholder="e.g., 40 hrs/sem"
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1 md:col-span-12">
              <Label className="text-xs font-semibold">Pre-Requisites:</Label>
              <Textarea
                rows={2}
                value={details.prerequisites || ''}
                onChange={(e) => updateDetails((d) => ({ ...d, prerequisites: e.target.value }))}
                placeholder="e.g., Set theory, Discrete Mathematical Structures, Proof techniques..."
                className="min-h-[54px] text-xs"
              />
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-12">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label className="text-xs font-semibold">Course Objectives:</Label>
                  <p className="text-[11px] text-muted-foreground">
                    Prints in borderless rows under "This course will enable students to:".
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() =>
                    updateDetails((d) => ({
                      ...d,
                      objectives: [...(d.objectives ?? []), '']
                    }))
                  }
                >
                  <Plus className="h-3 w-3" /> Add Objective
                </Button>
              </div>
              {(details.objectives ?? []).length === 0 ? (
                <p className="rounded border border-dashed px-3 py-2 text-[11px] text-muted-foreground">
                  No Course Objectives added yet. Click "+ Add Objective" or generate from syllabus.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {(details.objectives ?? []).map((obj, idx) => (
                    <div key={`obj-${idx}`} className="flex items-center gap-2">
                      <span className="w-6 shrink-0 text-right font-mono text-xs text-muted-foreground">
                        {idx + 1}.
                      </span>
                      <Input
                        value={obj}
                        onChange={(e) =>
                          updateDetails((d) => ({
                            ...d,
                            objectives: (d.objectives ?? []).map((item, i) =>
                              i === idx ? e.target.value : item
                            )
                          }))
                        }
                        placeholder="Enter course objective..."
                        className="h-8 flex-1 text-xs"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 shrink-0 text-destructive"
                        onClick={() =>
                          updateDetails((d) => ({
                            ...d,
                            objectives: (d.objectives ?? []).filter((_, i) => i !== idx)
                          }))
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 md:col-span-12 md:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-semibold text-muted-foreground">
                  Institution Name (Page Header/Footer)
                </Label>
                <Input
                  value={details.institution_name || ''}
                  onChange={(e) => updateDetails((d) => ({ ...d, institution_name: e.target.value }))}
                  placeholder={DEFAULT_COURSE_PLAN_INSTITUTION}
                  className="h-8 text-xs"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs font-semibold text-muted-foreground">
                  University Syllabus Reference Note
                </Label>
                <Input
                  value={details.syllabus_note || ''}
                  onChange={(e) => updateDetails((d) => ({ ...d, syllabus_note: e.target.value }))}
                  placeholder="e.g., As per Goa University Revised Syllabus and Scheme of Instructions"
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* 4B. Course Outcomes */}
        <div className="space-y-2.5 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-semibold">
                Course Outcomes: ({cos.length})
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Each CO uses your course code prefix (e.g., CMP302.1, CMP304.1).
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                onMarkEdited()
                onCosChange((prev) => [
                  ...prev,
                  {
                    co_code: buildNextCoCode(details.course_code || course.course_code, prev),
                    description: '',
                    bloom_level: 'L3: Apply',
                    units_modules: [],
                    is_from_syllabus: false
                  }
                ])
              }}
            >
              <Plus className="h-3 w-3" /> Add CO
            </Button>
          </div>

          {cos.length === 0 ? (
            <p className="rounded border border-dashed py-5 text-center text-xs text-muted-foreground">
              Click "Extract Syllabus & COs" above or add Course Outcomes manually.
            </p>
          ) : (
            <div className="space-y-2.5">
              {cos.map((co, idx) => (
                <div
                  key={`co-${idx}`}
                  className="rounded-md border bg-muted/20 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-start gap-2.5">
                    <span className="mt-2 font-bold text-muted-foreground">•</span>
                    <div className="flex w-32 shrink-0 flex-col gap-1">
                      <Input
                        value={co.co_code}
                        onChange={(e) => {
                          onMarkEdited()
                          onCosChange((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, co_code: e.target.value } : c))
                          )
                        }}
                        className="h-8 font-mono text-xs font-semibold"
                      />
                      {co.is_from_syllabus && (
                        <Badge variant="success" className="w-fit px-1.5 py-0 text-[10px]">
                          Syllabus
                        </Badge>
                      )}
                    </div>

                    <div className="min-w-[260px] flex-1">
                      <Textarea
                        rows={2}
                        value={co.description}
                        onChange={(e) => {
                          onMarkEdited()
                          onCosChange((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, description: e.target.value } : c
                            )
                          )
                        }}
                        placeholder="Course Outcome statement..."
                        className="min-h-[56px] w-full resize-y text-xs leading-relaxed"
                      />
                    </div>

                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 shrink-0 text-destructive"
                      onClick={() => {
                        onMarkEdited()
                        onCosChange((prev) => prev.filter((_, i) => i !== idx))
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 5-8: Performance Indicators, CO-PI Competency Table, CO-PO-PSO Matrix & Justifications */}
        {outcomeMappingSlot && <div className="space-y-6">{outcomeMappingSlot}</div>}

        {/* 9. Syllabus Units / Modules */}
        <div className="space-y-2.5 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-semibold">
                Course Syllabus — Units / Modules ({details.units.length})
              </Label>
              {details.syllabus_note && (
                <p className="text-[11px] text-muted-foreground">{details.syllabus_note}</p>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() =>
                updateDetails((d) => ({
                  ...d,
                  units: [
                    ...d.units,
                    {
                      unit_number: `Unit ${d.units.length + 1}`,
                      title: '',
                      hours: 6,
                      topics: []
                    }
                  ]
                }))
              }
            >
              <Plus className="h-3 w-3" /> Add Unit
            </Button>
          </div>

          {details.units.length === 0 ? (
            <p className="rounded border border-dashed py-4 text-center text-xs text-muted-foreground">
              No syllabus units extracted yet.
            </p>
          ) : (
            <div className="space-y-2">
              {details.units.map((u, idx) => (
                <div
                  key={`unit-${idx}`}
                  className="grid grid-cols-12 items-start gap-2 rounded-md border bg-muted/10 p-2.5 text-xs"
                >
                  <Input
                    value={u.unit_number}
                    onChange={(e) =>
                      updateDetails((d) => ({
                        ...d,
                        units: d.units.map((item, i) =>
                          i === idx ? { ...item, unit_number: e.target.value } : item
                        )
                      }))
                    }
                    className="col-span-12 h-8 font-mono text-xs md:col-span-2"
                  />
                  <Input
                    value={u.title}
                    onChange={(e) =>
                      updateDetails((d) => ({
                        ...d,
                        units: d.units.map((item, i) =>
                          i === idx ? { ...item, title: e.target.value } : item
                        )
                      }))
                    }
                    placeholder="Unit title"
                    className="col-span-9 h-8 text-xs md:col-span-3"
                  />
                  <Input
                    type="number"
                    min={0}
                    value={u.hours}
                    onChange={(e) =>
                      updateDetails((d) => ({
                        ...d,
                        units: d.units.map((item, i) =>
                          i === idx ? { ...item, hours: Number(e.target.value) || 0 } : item
                        )
                      }))
                    }
                    placeholder="Hrs"
                    className="col-span-3 h-8 text-xs md:col-span-1"
                  />
                  <Textarea
                    rows={2}
                    value={u.topics.join('; ')}
                    onChange={(e) => {
                      const topics = e.target.value
                        .split(/[;\n]+/)
                        .map((s) => s.trim())
                        .filter(Boolean)
                      updateDetails((d) => ({
                        ...d,
                        units: d.units.map((item, i) => (i === idx ? { ...item, topics } : item))
                      }))
                    }}
                    placeholder="Topics separated by semicolons..."
                    className="col-span-11 min-h-[48px] resize-y text-xs md:col-span-5"
                  />
                  <div className="col-span-1 flex justify-end">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive"
                      onClick={() =>
                        updateDetails((d) => ({
                          ...d,
                          units: d.units.filter((_, i) => i !== idx)
                        }))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 4E. Recommended Reading Table (Page 4 6-Column Format) */}
        <div className="space-y-2.5 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-semibold">
                Recommended Reading: ({readingRows.length})
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Structured as Sr. No | Titles | Author/s | Edition | Unit/Module | Topic.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(details.textbooks.length > 0 || details.references.length > 0) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    const parsed = parseTextbookLinesToRecommendedReading(
                      details.textbooks,
                      details.references
                    )
                    updateDetails((d) => ({ ...d, recommended_reading: parsed }))
                  }}
                >
                  <RotateCcw className="h-3 w-3" /> Import Extracted Books
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() =>
                  updateDetails((d) => ({
                    ...d,
                    recommended_reading: [
                      ...(d.recommended_reading ?? []),
                      {
                        sr_no: (d.recommended_reading?.length ?? 0) + 1,
                        title: '',
                        authors: '',
                        edition: '',
                        unit_module: 'All',
                        topic: 'All'
                      }
                    ]
                  }))
                }
              >
                <Plus className="h-3 w-3" /> Add Book
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <th className="w-16 border-b border-r border-slate-200 px-2.5 py-2.5">Sr. No</th>
                  <th className="min-w-[200px] border-b border-r border-slate-200 px-2.5 py-2.5">Titles</th>
                  <th className="min-w-[150px] border-b border-r border-slate-200 px-2.5 py-2.5">Author/s</th>
                  <th className="min-w-[150px] border-b border-r border-slate-200 px-2.5 py-2.5">Edition</th>
                  <th className="w-28 border-b border-r border-slate-200 px-2.5 py-2.5">Unit/Module</th>
                  <th className="w-28 border-b border-r border-slate-200 px-2.5 py-2.5">Topic.</th>
                  <th className="w-10 border-b border-slate-200 px-1.5 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {readingRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-5 text-center text-slate-400">
                      No books added yet. Extract syllabus or click "+ Add Book".
                    </td>
                  </tr>
                ) : (
                  readingRows.map((row, idx) => (
                    <tr key={`book-${idx}`} className="align-top transition-colors hover:bg-slate-50/70">
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          type="number"
                          min={1}
                          value={row.sr_no}
                          onChange={(e) =>
                            updateReadingRow(idx, { sr_no: Number(e.target.value) || idx + 1 })
                          }
                          className="table-cell-input tabular-nums h-8 text-center text-xs"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Textarea
                          rows={2}
                          value={row.title}
                          onChange={(e) => updateReadingRow(idx, { title: e.target.value })}
                          placeholder="Book Title"
                          className="table-cell-input min-h-[48px] text-xs"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Textarea
                          rows={2}
                          value={row.authors}
                          onChange={(e) => updateReadingRow(idx, { authors: e.target.value })}
                          placeholder="Author names"
                          className="table-cell-input min-h-[48px] text-xs"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Textarea
                          rows={2}
                          value={row.edition}
                          onChange={(e) => updateReadingRow(idx, { edition: e.target.value })}
                          placeholder="Publisher, Edition, Year"
                          className="table-cell-input min-h-[48px] text-xs"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={row.unit_module}
                          onChange={(e) => updateReadingRow(idx, { unit_module: e.target.value })}
                          className="table-cell-input h-8 text-xs"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={row.topic}
                          onChange={(e) => updateReadingRow(idx, { topic: e.target.value })}
                          className="table-cell-input h-8 text-xs"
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
                              recommended_reading: (d.recommended_reading ?? [])
                                .filter((_, i) => i !== idx)
                                .map((item, newIdx) => ({ ...item, sr_no: newIdx + 1 }))
                            }))
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <details className="rounded border bg-muted/20 px-3 py-2 text-xs">
            <summary className="cursor-pointer font-medium text-muted-foreground">
              Raw Textbooks ({details.textbooks.length}) & Reference Books ({details.references.length}) lines
            </summary>
            <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Textbooks (one per line)</Label>
                <Textarea
                  value={(details.textbooks || []).join('\n')}
                  onChange={(e) =>
                    updateDetails((d) => ({
                      ...d,
                      textbooks: e.target.value.split('\n').filter((s) => s.trim().length > 0)
                    }))
                  }
                  className="min-h-[70px] text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Reference Books (one per line)</Label>
                <Textarea
                  value={(details.references || []).join('\n')}
                  onChange={(e) =>
                    updateDetails((d) => ({
                      ...d,
                      references: e.target.value.split('\n').filter((s) => s.trim().length > 0)
                    }))
                  }
                  className="min-h-[70px] text-xs"
                />
              </div>
            </div>
          </details>
        </div>

        {/* 4F. Assessment Tools:(Instructions) (Pages 4-5 5-Column Table) */}
        <div className="space-y-2.5 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-semibold">
                Assessment Tools:(Instructions): ({assessmentRows.length})
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Map Internal Tests, Tutorials, and End Semester Exam to COs, Units, Dissemination
                Week, and Submission Week.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() =>
                  updateDetails((d) => ({
                    ...d,
                    assessment_tools: buildInitialFacultyAssessmentTools(cos, d.units)
                  }))
                }
              >
                <RotateCcw className="h-3 w-3" /> Load Standard Tools
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() =>
                  updateDetails((d) => ({
                    ...d,
                    assessment_tools: [
                      ...(d.assessment_tools ?? []),
                      {
                        tool_name: '',
                        co_codes: cos[0]?.co_code || 'CO1',
                        units: '1',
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

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <th className="min-w-[160px] border-b border-r border-slate-200 px-2.5 py-2.5">
                    Assessment Tools
                  </th>
                  <th className="min-w-[140px] border-b border-r border-slate-200 px-2.5 py-2.5">CO</th>
                  <th className="w-28 border-b border-r border-slate-200 px-2.5 py-2.5">Units</th>
                  <th className="w-36 border-b border-r border-slate-200 px-2.5 py-2.5">
                    Dissemination Week
                  </th>
                  <th className="w-36 border-b border-r border-slate-200 px-2.5 py-2.5">
                    Submission Week
                  </th>
                  <th className="w-10 border-b border-slate-200 px-1.5 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {assessmentRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-5 text-center text-slate-400">
                      No assessment tools added yet. Click "Load Standard Tools" or "+ Add Tool".
                    </td>
                  </tr>
                ) : (
                  assessmentRows.map((row, idx) => (
                    <tr key={`tool-${idx}`} className="align-top transition-colors hover:bg-slate-50/70">
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={row.tool_name}
                          onChange={(e) => updateAssessmentRow(idx, { tool_name: e.target.value })}
                          placeholder="e.g., Internal Test I"
                          className="table-cell-input h-8 text-xs font-medium"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Textarea
                          rows={2}
                          value={row.co_codes}
                          onChange={(e) => updateAssessmentRow(idx, { co_codes: e.target.value })}
                          placeholder="CO1, CO2..."
                          className="table-cell-input min-h-[44px] font-mono text-xs"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={row.units}
                          onChange={(e) => updateAssessmentRow(idx, { units: e.target.value })}
                          placeholder="1,2"
                          className="table-cell-input h-8 text-xs"
                        />
                      </td>
                      <td className="border-b border-r border-slate-200/80 p-1">
                        <Input
                          value={row.dissemination_week}
                          onChange={(e) =>
                            updateAssessmentRow(idx, { dissemination_week: e.target.value })
                          }
                          placeholder="DD/MM/YYYY or Week"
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
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 4G. Rubrics Table & Signatory Labels (Page 5 Format) */}
        <div className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-semibold">
                Rubrics for Assessing Course Outcomes for Tutorial/Assignments/Practicals:-
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Pre-loaded with the standard 5-tier marks rubric; customize any descriptor cell.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() =>
                  updateDetails((d) => ({
                    ...d,
                    rubrics: STANDARD_COURSE_PLAN_RUBRICS.map((r) => ({ ...r }))
                  }))
                }
              >
                <RotateCcw className="h-3 w-3" /> Reset Standard Rubrics
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() =>
                  updateDetails((d) => ({
                    ...d,
                    rubrics: [
                      ...(d.rubrics ?? []),
                      {
                        marks_label: '',
                        timeline_involvement: '---',
                        structure_presentation: '---',
                        contents_understanding: ''
                      }
                    ]
                  }))
                }
              >
                <Plus className="h-3 w-3" /> Add Rubric Row
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  <th className="w-32 border-b border-r border-slate-200 px-2.5 py-2.5">
                    Indicators & Marks Obtained
                  </th>
                  <th className="min-w-[180px] border-b border-r border-slate-200 px-2.5 py-2.5">
                    Timeline, Involvement, Participation & Skills
                  </th>
                  <th className="min-w-[180px] border-b border-r border-slate-200 px-2.5 py-2.5">
                    Structure, Approach, Organization & Presentation
                  </th>
                  <th className="min-w-[180px] border-b border-r border-slate-200 px-2.5 py-2.5">
                    Contents, Understanding, Procedure & Methodology
                  </th>
                  <th className="w-10 border-b border-slate-200 px-1.5 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rubricRows.map((row, idx) => (
                  <tr key={`rubric-${idx}`} className="align-top transition-colors hover:bg-slate-50/70">
                    <td className="border-b border-r border-slate-200/80 p-1">
                      <Input
                        value={row.marks_label}
                        onChange={(e) => updateRubricRow(idx, { marks_label: e.target.value })}
                        placeholder="02 Marks"
                        className="table-cell-input tabular-nums h-8 text-center text-xs font-semibold"
                      />
                    </td>
                    <td className="border-b border-r border-slate-200/80 p-1">
                      <Textarea
                        rows={2}
                        value={row.timeline_involvement}
                        onChange={(e) =>
                          updateRubricRow(idx, { timeline_involvement: e.target.value })
                        }
                        className="table-cell-input min-h-[48px] text-xs"
                      />
                    </td>
                    <td className="border-b border-r border-slate-200/80 p-1">
                      <Textarea
                        rows={2}
                        value={row.structure_presentation}
                        onChange={(e) =>
                          updateRubricRow(idx, { structure_presentation: e.target.value })
                        }
                        className="table-cell-input min-h-[48px] text-xs"
                      />
                    </td>
                    <td className="border-b border-r border-slate-200/80 p-1">
                      <Textarea
                        rows={2}
                        value={row.contents_understanding}
                        onChange={(e) =>
                          updateRubricRow(idx, { contents_understanding: e.target.value })
                        }
                        className="table-cell-input min-h-[48px] text-xs"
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
                            rubrics: (d.rubrics ?? []).filter((_, i) => i !== idx)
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

          <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-3 text-xs text-muted-foreground">
            <span>Signatory Left: <strong>Instructor In-Charge</strong> ({details.instructor_name || 'Faculty'})</span>
            <div className="flex items-center gap-2">
              <span>Signatory Right:</span>
              <Input
                value={details.hod_label || DEFAULT_HOD_LABEL}
                onChange={(e) => updateDetails((d) => ({ ...d, hod_label: e.target.value }))}
                className="h-7 w-44 text-xs"
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
