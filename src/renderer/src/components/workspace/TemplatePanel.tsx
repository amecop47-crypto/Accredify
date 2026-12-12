import * as React from 'react'
import { useAuth } from '@/lib/auth-context'
import {
  CheckCircle2,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Upload
} from 'lucide-react'
import { useSupabaseClient } from '@/lib/supabase'
import { invokeAiTask } from '@/lib/ai-client'
import { analyzeDocxTemplate } from '@/lib/templates/analyzer'
import { generateSamplePlaceholderTemplate } from '@/lib/templates/samples'
import { MapPlainTemplateOutputSchema } from '@shared/schemas'
import type {
  AiProvider,
  DocumentType,
  PlainTemplateTargetMapping,
  TemplateConfirmedMapping,
  TemplateRecord
} from '@shared/types'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useToast } from '@/components/ui/toast'

interface TemplatePanelProps {
  courseId: string
  documentType: DocumentType
  selectedTemplateId: string | null
  aiConfig: { provider: AiProvider; model: string }
  onTemplateSelected: (template: TemplateRecord) => Promise<void>
  onTemplateCleared?: () => Promise<void>
  onActiveTemplateLoaded?: (template: TemplateRecord | null) => void
}

const KEY_OPTIONS_BY_TYPE: Record<DocumentType, Array<{ key: string; label: string }>> = {
  course_plan: [
    { key: 'course_metadata', label: 'Course Metadata (Key-Value Grid)' },
    { key: 'units', label: 'Syllabus Units Table' },
    { key: 'course_outcomes', label: 'Course Outcomes (COs) Table' },
    { key: 'selected_pis', label: 'Performance Indicators (PI | Statements) Table' },
    { key: 'co_pi_mappings', label: 'Mapping of COs with PIs Table' },
    { key: 'co_po_matrix', label: 'CO–PO–PSO Mapping Matrix' },
    { key: 'co_po_justifications', label: 'CO–PO Justifications Table' },
    { key: 'recommended_reading', label: 'Recommended Reading Table' },
    { key: 'assessment_tools', label: 'Assessment Tools Table' },
    { key: 'rubrics', label: 'Rubrics Table' },
    { key: 'textbooks_references', label: 'Textbooks & References (Section)' }
  ],
  lecture_plan: [
    { key: 'course_metadata', label: 'Course Metadata (Key-Value Grid)' },
    { key: 'course_outcomes', label: 'Course Outcomes (COs) Table' },
    { key: 'lecture_plan_rows', label: 'Lecture Plan Schedule Table' }
  ],
  practical_plan: [
    { key: 'course_metadata', label: 'Course Metadata (Key-Value Grid)' },
    { key: 'lab_cos', label: 'Lab Course Outcomes Table' },
    { key: 'co_po_matrix', label: 'Lab CO–PO–PSO Mapping Matrix' },
    { key: 'experiments', label: 'Lab Experiments & Schedule Table' }
  ]
}

export function TemplatePanel({
  courseId,
  documentType,
  selectedTemplateId,
  aiConfig,
  onTemplateSelected,
  onTemplateCleared,
  onActiveTemplateLoaded
}: TemplatePanelProps) {
  const supabase = useSupabaseClient()
  const { userId } = useAuth()
  const { toast } = useToast()

  const [templates, setTemplates] = React.useState<TemplateRecord[]>([])
  const [loading, setLoading] = React.useState(true)
  const [uploading, setUploading] = React.useState(false)
  const [savingMapping, setSavingMapping] = React.useState(false)
  const [draftTargets, setDraftTargets] = React.useState<PlainTemplateTargetMapping[]>([])
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  const activeTemplate = React.useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId]
  )

  React.useEffect(() => {
    onActiveTemplateLoaded?.(activeTemplate)
    if (activeTemplate?.mode === 'plain') {
      const confirmed = activeTemplate.confirmed_mapping as TemplateConfirmedMapping | undefined
      setDraftTargets(confirmed?.targets ?? [])
    } else {
      setDraftTargets([])
    }
  }, [activeTemplate, onActiveTemplateLoaded])

  const loadTemplates = React.useCallback(async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('templates')
        .select('*')
        .eq('type', documentType)
        .order('updated_at', { ascending: false })

      if (error) throw error
      setTemplates((data as TemplateRecord[]) ?? [])
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Could not load templates',
        description: err instanceof Error ? err.message : 'Unknown error'
      })
    } finally {
      setLoading(false)
    }
  }, [supabase, documentType, toast])

  React.useEffect(() => {
    void loadTemplates()
  }, [loadTemplates])

  const handleUploadTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !userId) return
    e.target.value = ''

    if (!file.name.toLowerCase().endsWith('.docx')) {
      toast({
        variant: 'error',
        title: 'Invalid File',
        description: 'Please upload a Microsoft Word (.docx) template.'
      })
      return
    }

    setUploading(true)
    try {
      const buffer = await file.arrayBuffer()
      const parsedStructure = await analyzeDocxTemplate(buffer)

      const storagePath = `${userId}/${courseId}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const { error: uploadErr } = await supabase.storage
        .from('templates')
        .upload(storagePath, buffer, {
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          upsert: true
        })

      if (uploadErr) throw uploadErr

      let initialConfirmedMapping: TemplateConfirmedMapping | Record<string, never> = {}
      let isConfirmed = parsedStructure.mode === 'placeholder'

      if (parsedStructure.mode === 'plain') {
        try {
          const aiMapped = await invokeAiTask({
            task: 'map_plain_template',
            payload: { documentType, structure: parsedStructure },
            schema: MapPlainTemplateOutputSchema,
            llm: aiConfig
          })
          initialConfirmedMapping = {
            mode: 'plain',
            targets: aiMapped.targets
          }
          isConfirmed = false // Require explicit user confirmation on plain template first upload
        } catch (aiErr) {
          toast({
            variant: 'warning',
            title: 'Uploaded template — manual mapping needed',
            description:
              aiErr instanceof Error
                ? aiErr.message
                : 'AI mapping could not run automatically; please configure targets below.'
          })
          initialConfirmedMapping = {
            mode: 'plain',
            targets: []
          }
        }
      } else {
        initialConfirmedMapping = {
          mode: 'placeholder',
          targets: []
        }
      }

      const { data: inserted, error: dbErr } = await supabase
        .from('templates')
        .insert({
          user_id: userId,
          name: file.name,
          type: documentType,
          mode: parsedStructure.mode,
          file_path: storagePath,
          parsed_structure: parsedStructure,
          confirmed_mapping: initialConfirmedMapping,
          is_confirmed: isConfirmed
        })
        .select('*')
        .single()

      if (dbErr) throw dbErr
      const record = inserted as TemplateRecord

      setTemplates((prev) => [record, ...prev])
      await onTemplateSelected(record)

      toast({
        variant: 'success',
        title: `Template Analyzed (${record.mode === 'placeholder' ? 'Placeholder Mode' : 'Plain Word Mode'})`,
        description:
          record.mode === 'placeholder'
            ? `Detected ${parsedStructure.placeholders.length} tags and ${parsedStructure.loops.length} loops.`
            : 'Review the detected sections & tables below and click Confirm Mapping.'
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Template Upload Failed',
        description: err instanceof Error ? err.message : 'Could not process .docx template.'
      })
    } finally {
      setUploading(false)
    }
  }

  const handleConfirmMapping = async () => {
    if (!activeTemplate) return
    setSavingMapping(true)
    try {
      const updatedMapping: TemplateConfirmedMapping = {
        mode: activeTemplate.mode,
        targets: draftTargets.filter((t) => t.targetType !== 'skip')
      }
      const { data, error } = await supabase
        .from('templates')
        .update({
          confirmed_mapping: updatedMapping,
          is_confirmed: true
        })
        .eq('id', activeTemplate.id)
        .select('*')
        .single()

      if (error) throw error
      const updated = data as TemplateRecord
      setTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
      await onTemplateSelected(updated)
      toast({
        variant: 'success',
        title: 'Template Mapping Confirmed',
        description: 'Saved for this course and reusable across future courses.'
      })
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Failed to Save Mapping',
        description: err instanceof Error ? err.message : 'Unknown error'
      })
    } finally {
      setSavingMapping(false)
    }
  }

  const handleDownloadSample = async () => {
    try {
      const bytes = await generateSamplePlaceholderTemplate(documentType)
      const label =
        documentType === 'course_plan'
          ? 'Course_Plan_Sample_Template.docx'
          : documentType === 'lecture_plan'
            ? 'Lecture_Plan_Sample_Template.docx'
            : 'Practical_Plan_Sample_Template.docx'
      const res = await window.electronApi.saveDocxDialog(label, bytes)
      if (res.saved) {
        toast({
          variant: 'success',
          title: 'Sample Template Saved',
          description: res.filePath
        })
      }
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Download Failed',
        description: err instanceof Error ? err.message : 'Could not save sample template.'
      })
    }
  }

  const handleTableMappingChange = (tableIndex: number, key: string) => {
    if (key === '__skip__') {
      setDraftTargets((prev) =>
        prev.filter((t) => !(t.targetIndex === tableIndex && t.targetType !== 'section_paragraphs'))
      )
      return
    }

    const targetType =
      key === 'course_metadata'
        ? 'table_key_value'
        : key === 'co_po_matrix'
          ? 'table_matrix'
          : 'table_rows'

    const label = KEY_OPTIONS_BY_TYPE[documentType].find((k) => k.key === key)?.label || key

    setDraftTargets((prev) => {
      const without = prev.filter(
        (t) => !(t.targetIndex === tableIndex && t.targetType !== 'section_paragraphs')
      )
      return [...without, { key, label, targetType, targetIndex: tableIndex }]
    })
  }

  const handleSectionMappingChange = (sectionIndex: number, key: string) => {
    if (key === '__skip__') {
      setDraftTargets((prev) =>
        prev.filter((t) => !(t.targetIndex === sectionIndex && t.targetType === 'section_paragraphs'))
      )
      return
    }
    const label = KEY_OPTIONS_BY_TYPE[documentType].find((k) => k.key === key)?.label || key
    setDraftTargets((prev) => {
      const without = prev.filter(
        (t) => !(t.targetIndex === sectionIndex && t.targetType === 'section_paragraphs')
      )
      return [
        ...without,
        { key, label, targetType: 'section_paragraphs', targetIndex: sectionIndex }
      ]
    })
  }

  return (
    <Card>
      <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-slate-900">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileSpreadsheet className="h-4 w-4" />
              </div>
              Word Template (.docx)
            </CardTitle>
            <CardDescription className="mt-1">
              Upload a placeholder template (<code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">{'{{tags}}'}</code>) or any plain college Word
              template, or reuse one saved from another course.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void handleDownloadSample()}>
              <Download className="h-3.5 w-3.5" />
              Sample Template
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx"
              className="hidden"
              onChange={(e) => void handleUploadTemplate(e)}
            />
            <Button
              type="button"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {uploading ? 'Analyzing...' : 'Upload .docx'}
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-[280px] flex-1">
            <Select
              value={selectedTemplateId || (onTemplateCleared ? '__builtin__' : '')}
              disabled={loading || (!onTemplateCleared && templates.length === 0)}
              onValueChange={(id) => {
                if (id === '__builtin__') {
                  void onTemplateCleared?.()
                  return
                }
                const found = templates.find((t) => t.id === id)
                if (found) void onTemplateSelected(found)
              }}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    loading
                      ? 'Loading saved templates...'
                      : templates.length === 0
                        ? 'No saved templates yet — upload a .docx or download the sample'
                        : 'Select a saved template...'
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {onTemplateCleared && (
                  <SelectItem value="__builtin__">
                    Built-in Standard Sample Course Plan (Default — Recommended)
                  </SelectItem>
                )}
                {templates.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name} ({t.mode === 'placeholder' ? 'Tags' : 'Plain'})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {activeTemplate && (
            <div className="flex items-center gap-2">
              <Badge variant={activeTemplate.mode === 'placeholder' ? 'default' : 'secondary'}>
                {activeTemplate.mode === 'placeholder' ? 'Placeholder Mode' : 'Plain Word Mode'}
              </Badge>
              <Badge variant={activeTemplate.is_confirmed ? 'success' : 'warning'}>
                {activeTemplate.is_confirmed ? (
                  <>
                    <CheckCircle2 className="mr-1 h-3 w-3" />
                    Confirmed
                  </>
                ) : (
                  'Needs Mapping Confirmation'
                )}
              </Badge>
            </div>
          )}
        </div>

        {/* Template Analysis Panel */}
        {activeTemplate && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FileCheck2 className="h-4 w-4 text-primary" />
                Template Analysis: {activeTemplate.name}
              </div>
              {activeTemplate.mode === 'plain' && (
                <Button
                  size="sm"
                  onClick={() => void handleConfirmMapping()}
                  disabled={savingMapping}
                >
                  {savingMapping ? 'Saving...' : 'Confirm Mapping'}
                </Button>
              )}
            </div>

            {activeTemplate.mode === 'placeholder' ? (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  <span className="font-medium text-slate-600">Placeholders:</span>
                  {activeTemplate.parsed_structure.placeholders.map((tag) => (
                    <Badge key={tag} variant="outline" className="font-mono text-[11px]">
                      {`{{${tag}}}`}
                    </Badge>
                  ))}
                </div>
                {activeTemplate.parsed_structure.loops.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="font-medium text-slate-600">Table Loops:</span>
                    {activeTemplate.parsed_structure.loops.map((loop) => (
                      <Badge key={loop} variant="royal" className="font-mono text-[11px]">
                        {`{#${loop}}`}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <p className="flex items-center gap-1.5 text-xs text-slate-600">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Verify or adjust how detected tables and headings map to generated content, then
                  click <strong>Confirm Mapping</strong>.
                </p>

                {activeTemplate.parsed_structure.tables.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Detected Tables ({activeTemplate.parsed_structure.tables.length})
                    </div>
                    <div className="space-y-2">
                      {activeTemplate.parsed_structure.tables.map((tbl) => {
                        const mapped = draftTargets.find(
                          (t) =>
                            t.targetIndex === tbl.index && t.targetType !== 'section_paragraphs'
                        )
                        return (
                          <div
                            key={tbl.index}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs"
                          >
                            <div className="min-w-[220px] flex-1">
                              <div className="font-semibold text-slate-900">
                                Table {tbl.index + 1}: {tbl.precedingHeading}
                              </div>
                              <div className="text-slate-500">
                                {tbl.rowCount} rows × {tbl.colCount} cols • Headers:{' '}
                                {tbl.headers.filter(Boolean).join(' | ') || '(blank)'}
                              </div>
                            </div>
                            <div className="w-full sm:w-64">
                              <Select
                                value={mapped?.key || '__skip__'}
                                onValueChange={(v) => handleTableMappingChange(tbl.index, v)}
                              >
                                <SelectTrigger className="h-8 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__skip__">Do not modify (Skip)</SelectItem>
                                  {KEY_OPTIONS_BY_TYPE[documentType]
                                    .filter((o) => o.key !== 'textbooks_references')
                                    .map((opt) => (
                                      <SelectItem key={opt.key} value={opt.key}>
                                        {opt.label}
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {activeTemplate.parsed_structure.sections.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Detected Section Headings ({activeTemplate.parsed_structure.sections.length})
                    </div>
                    <div className="space-y-2">
                      {activeTemplate.parsed_structure.sections.map((sec) => {
                        const mapped = draftTargets.find(
                          (t) =>
                            t.targetIndex === sec.index && t.targetType === 'section_paragraphs'
                        )
                        return (
                          <div
                            key={sec.index}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs"
                          >
                            <div className="min-w-[220px] flex-1">
                              <div className="font-semibold text-slate-900">{sec.heading}</div>
                              <div className="text-slate-500">Style: {sec.style}</div>
                            </div>
                            <div className="w-full sm:w-64">
                              <Select
                                value={mapped?.key || '__skip__'}
                                onValueChange={(v) => handleSectionMappingChange(sec.index, v)}
                              >
                                <SelectTrigger className="h-8 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__skip__">Keep heading static</SelectItem>
                                  {KEY_OPTIONS_BY_TYPE[documentType]
                                    .filter(
                                      (o) =>
                                        o.key === 'textbooks_references' || o.key === 'units'
                                    )
                                    .map((opt) => (
                                      <SelectItem key={opt.key} value={opt.key}>
                                        {opt.label}
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
