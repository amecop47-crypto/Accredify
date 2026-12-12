import * as React from 'react'
import {
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  NBA_OUTCOMES_PRESET_DEPARTMENT,
  groupOutcomeIndicators,
  isUsingStandardOutcomePreset
} from '@shared/nba-outcomes-preset'
import type { POItem, PSOItem, PerformanceIndicator } from '@shared/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

interface OutcomeLibraryPanelProps {
  poList: POItem[]
  psoList: PSOItem[]
  piList: PerformanceIndicator[]
  poRawText: string
  piRawText: string
  busyTask: string | null
  onPoListChange: React.Dispatch<React.SetStateAction<POItem[]>>
  onPsoListChange: React.Dispatch<React.SetStateAction<PSOItem[]>>
  onPiListChange: React.Dispatch<React.SetStateAction<PerformanceIndicator[]>>
  onPoRawTextChange: (value: string) => void
  onPiRawTextChange: (value: string) => void
  onUploadRawFile: (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (text: string) => void,
    label: string
  ) => Promise<void>
  onParsePoPso: () => Promise<void>
  onParsePi: () => Promise<void>
  onResetToPreset: () => Promise<void>
}

type OutcomeFilter = 'all' | 'po' | 'pso'

interface TaggedOutcome {
  kind: 'po' | 'pso'
  listIndex: number
  key: string
  item: POItem | PSOItem
}

export function OutcomeLibraryPanel({
  poList,
  psoList,
  piList,
  poRawText,
  piRawText,
  busyTask,
  onPoListChange,
  onPsoListChange,
  onPiListChange,
  onPoRawTextChange,
  onPiRawTextChange,
  onUploadRawFile,
  onParsePoPso,
  onParsePi,
  onResetToPreset
}: OutcomeLibraryPanelProps) {
  const [expanded, setExpanded] = React.useState(false)
  const [showImportDrawer, setShowImportDrawer] = React.useState(false)
  const [filter, setFilter] = React.useState<OutcomeFilter>('all')
  const [search, setSearch] = React.useState('')
  const [openOutcomeKeys, setOpenOutcomeKeys] = React.useState<Record<string, boolean>>({})
  const [editingOutcomeKey, setEditingOutcomeKey] = React.useState<string | null>(null)
  const [editingPiIndex, setEditingPiIndex] = React.useState<number | null>(null)

  const poFileRef = React.useRef<HTMLInputElement>(null)
  const piFileRef = React.useRef<HTMLInputElement>(null)

  const isStandardPreset = React.useMemo(
    () => isUsingStandardOutcomePreset(poList, psoList, piList),
    [poList, psoList, piList]
  )

  const allOutcomes = React.useMemo<TaggedOutcome[]>(() => {
    const pos: TaggedOutcome[] = poList.map((item, listIndex) => ({
      kind: 'po',
      listIndex,
      key: `po-${listIndex}`,
      item
    }))
    const psos: TaggedOutcome[] = psoList.map((item, listIndex) => ({
      kind: 'pso',
      listIndex,
      key: `pso-${listIndex}`,
      item
    }))
    return [...pos, ...psos]
  }, [poList, psoList])

  const piCountByOutcome = React.useMemo(() => {
    const counts = new Map<string, number>()
    for (const pi of piList) {
      const code = pi.po_code.trim().toUpperCase()
      counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    return counts
  }, [piList])

  const trimmedQuery = search.trim().toLowerCase()

  const filteredOutcomes = React.useMemo(() => {
    return allOutcomes.filter(({ kind, item }) => {
      if (filter !== 'all' && kind !== filter) return false
      if (!trimmedQuery) return true
      const matchOutcome =
        item.code.toLowerCase().includes(trimmedQuery) ||
        item.title.toLowerCase().includes(trimmedQuery) ||
        item.description.toLowerCase().includes(trimmedQuery)
      if (matchOutcome) return true
      const normCode = item.code.trim().toUpperCase()
      return piList.some(
        (pi) =>
          pi.po_code.trim().toUpperCase() === normCode &&
          (pi.code.toLowerCase().includes(trimmedQuery) ||
            pi.description.toLowerCase().includes(trimmedQuery))
      )
    })
  }, [allOutcomes, filter, trimmedQuery, piList])

  const orphanPis = React.useMemo(() => {
    const knownCodes = new Set(allOutcomes.map((o) => o.item.code.trim().toUpperCase()))
    return piList
      .map((item, index) => ({ index, item }))
      .filter(({ item }) => !knownCodes.has(item.po_code.trim().toUpperCase()))
  }, [allOutcomes, piList])

  const toggleOutcomeAccordion = (key: string) => {
    setOpenOutcomeKeys((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const updateOutcome = (kind: 'po' | 'pso', idx: number, patch: Partial<POItem>) => {
    const setter = kind === 'po' ? onPoListChange : onPsoListChange
    setter((prev) => prev.map((entry, i) => (i === idx ? { ...entry, ...patch } : entry)))
  }

  const removeOutcome = (kind: 'po' | 'pso', idx: number) => {
    const setter = kind === 'po' ? onPoListChange : onPsoListChange
    setter((prev) => prev.filter((_, i) => i !== idx))
  }

  const updatePi = (piIndex: number, patch: Partial<PerformanceIndicator>) => {
    onPiListChange((prev) => prev.map((entry, i) => (i === piIndex ? { ...entry, ...patch } : entry)))
  }

  const removePi = (piIndex: number) => {
    if (editingPiIndex === piIndex) setEditingPiIndex(null)
    onPiListChange((prev) => prev.filter((_, i) => i !== piIndex))
  }

  const handleAddPiForOutcome = (outcomeCode: string, key: string) => {
    const existing = piList.filter(
      (pi) => pi.po_code.trim().toUpperCase() === outcomeCode.trim().toUpperCase()
    )
    const cleanCode = outcomeCode.trim()
    const nextSuffix = existing.length + 1
    const suggestedCode = cleanCode.startsWith('PO')
      ? `${cleanCode.replace(/^PO/i, '')}.${nextSuffix}`
      : `${cleanCode}.1.${nextSuffix}`

    const nextIndex = piList.length
    onPiListChange((prev) => [
      ...prev,
      { code: suggestedCode, po_code: cleanCode, description: '' }
    ])
    setOpenOutcomeKeys((prev) => ({ ...prev, [key]: true }))
    setEditingPiIndex(nextIndex)
  }

  return (
    <div className="rounded-xl border border-slate-200/90 bg-slate-50/75 transition-colors">
      {/* Compact Header Bar (Default View) */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
              isStandardPreset
                ? 'border-emerald-200/90 bg-emerald-50/70 text-emerald-700'
                : 'border-slate-200 bg-slate-100 text-slate-700'
            )}
          >
            <BookOpenCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Departmental Outcomes &amp; PI Library
              </span>
              {isStandardPreset ? (
                <Badge variant="success" className="text-[10px]">
                  Pre-loaded Standard
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-[10px]">
                  Customized for This Course
                </Badge>
              )}
              <span className="hidden text-[11px] text-slate-400 sm:inline">•</span>
              <span className="text-[11px] font-medium tabular-nums text-slate-700">
                {poList.length} POs • {psoList.length} PSOs • {piList.length} PIs
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              {isStandardPreset
                ? `${NBA_OUTCOMES_PRESET_DEPARTMENT} revised 11 POs, 2 PSOs & Performance Indicators are pre-loaded automatically — no manual entry needed.`
                : 'Using customized outcomes & PIs for this course. You can inspect, edit, or reset to the departmental standard at any time.'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!isStandardPreset && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!!busyTask}
              onClick={() => void onResetToPreset()}
              className="h-8 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Dept. Preset
            </Button>
          )}
          <Button
            type="button"
            variant={expanded ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setExpanded((v) => !v)}
            className="h-8 text-xs"
          >
            {expanded ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                Hide Library
              </>
            ) : (
              <>
                <ChevronRight className="h-3.5 w-3.5" />
                Inspect / Customize
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Expandable Library Drawer */}
      {expanded && (
        <div className="space-y-4 border-t border-slate-200/80 bg-white/80 p-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100/70 p-0.5">
              {(
                [
                  { id: 'all', label: `All (${poList.length + psoList.length})` },
                  { id: 'po', label: `POs (${poList.length})` },
                  { id: 'pso', label: `PSOs (${psoList.length})` }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
              <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search PO, PSO, PI code, or keyword..."
                  className="h-8 bg-white pl-8 text-xs"
                />
              </div>
              <Button
                type="button"
                variant={showImportDrawer ? 'secondary' : 'outline'}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setShowImportDrawer((v) => !v)}
              >
                <Upload className="h-3.5 w-3.5" />
                {showImportDrawer ? 'Close Custom Import' : 'Import Custom PDF/Text'}
              </Button>
              {isStandardPreset && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!!busyTask}
                  onClick={() => void onResetToPreset()}
                  className="h-8 text-xs text-slate-500"
                  title="Reload the built-in 11 POs, 2 PSOs & 114 PIs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reload Preset
                </Button>
              )}
            </div>
          </div>

          {/* Optional Custom Import Drawer */}
          {showImportDrawer && (
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Override POs &amp; PSOs from File / Text
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Optional AI parser if your department uses different PO/PSO statements.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={poFileRef}
                      type="file"
                      accept=".pdf,.docx,.txt"
                      className="hidden"
                      onChange={(e) => void onUploadRawFile(e, onPoRawTextChange, 'PO/PSO file')}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px]"
                      disabled={!!busyTask}
                      onClick={() => poFileRef.current?.click()}
                    >
                      <Upload className="h-3 w-3" /> Upload
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 text-[11px]"
                      disabled={!!busyTask || !poRawText.trim()}
                      onClick={() => void onParsePoPso()}
                    >
                      <Sparkles className="h-3 w-3" /> Parse PO/PSO
                    </Button>
                  </div>
                </div>
                <Textarea
                  value={poRawText}
                  onChange={(e) => onPoRawTextChange(e.target.value)}
                  placeholder="Paste custom PO1–PO11 and PSO1–PSOn text..."
                  className="min-h-[72px] bg-white text-xs"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Override Performance Indicators from File / Text
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Optional AI parser for custom PI definitions linked to PO/PSO codes.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={piFileRef}
                      type="file"
                      accept=".pdf,.docx,.txt"
                      className="hidden"
                      onChange={(e) =>
                        void onUploadRawFile(e, onPiRawTextChange, 'Performance Indicators')
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px]"
                      disabled={!!busyTask}
                      onClick={() => piFileRef.current?.click()}
                    >
                      <Upload className="h-3 w-3" /> Upload
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 text-[11px]"
                      disabled={!!busyTask || !piRawText.trim()}
                      onClick={() => void onParsePi()}
                    >
                      <Sparkles className="h-3 w-3" /> Parse PIs
                    </Button>
                  </div>
                </div>
                <Textarea
                  value={piRawText}
                  onChange={(e) => onPiRawTextChange(e.target.value)}
                  placeholder="Paste custom PIs (e.g., 1.1.1 Apply mathematical techniques...)..."
                  className="min-h-[72px] bg-white text-xs"
                />
              </div>
            </div>
          )}

          {/* Outcome -> Competency -> PI Accordion List */}
          <div className="max-h-[460px] space-y-2.5 overflow-y-auto pr-1">
            {filteredOutcomes.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-white py-8 text-center text-xs text-slate-500">
                No outcomes or performance indicators match &ldquo;{search}&rdquo;.
              </div>
            ) : (
              filteredOutcomes.map(({ kind, listIndex, key, item }) => {
                const piCount = piCountByOutcome.get(item.code.trim().toUpperCase()) ?? 0
                const competencies = groupOutcomeIndicators(item.code, piList)
                const isEditing = editingOutcomeKey === key
                const isOpen =
                  isEditing ||
                  Boolean(openOutcomeKeys[key]) ||
                  (trimmedQuery.length > 0 &&
                    piList.some(
                      (pi) =>
                        pi.po_code.trim().toUpperCase() === item.code.trim().toUpperCase() &&
                        (pi.code.toLowerCase().includes(trimmedQuery) ||
                          pi.description.toLowerCase().includes(trimmedQuery))
                    ))

                return (
                  <div
                    key={key}
                    className={cn(
                      'overflow-hidden rounded-xl border bg-white transition-colors',
                      kind === 'pso' ? 'border-indigo-200/80' : 'border-slate-200/90'
                    )}
                  >
                    <div className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleOutcomeAccordion(key)}
                        className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                      >
                        <span className="mt-0.5 text-slate-400">
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                'inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-bold',
                                kind === 'pso'
                                  ? 'bg-indigo-50 text-indigo-800 ring-1 ring-inset ring-indigo-200'
                                  : 'bg-slate-100 text-slate-900 ring-1 ring-inset ring-slate-200'
                              )}
                            >
                              {item.code || (kind === 'pso' ? 'PSO' : 'PO')}
                            </span>
                            {item.title && (
                              <span className="text-xs font-semibold text-slate-900">
                                {item.title}
                              </span>
                            )}
                            <Badge variant="outline" className="text-[10px] tabular-nums">
                              {piCount} {piCount === 1 ? 'PI' : 'PIs'}
                            </Badge>
                          </div>
                          {!isEditing && (
                            <p className="text-xs leading-relaxed text-slate-600">
                              {item.description || 'No description provided.'}
                            </p>
                          )}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-slate-500 hover:text-slate-900"
                          title={isEditing ? 'Done editing outcome' : 'Edit outcome'}
                          onClick={() => setEditingOutcomeKey(isEditing ? null : key)}
                        >
                          {isEditing ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Pencil className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-slate-400 hover:text-destructive"
                          title="Delete outcome"
                          onClick={() => removeOutcome(kind, listIndex)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="space-y-2 border-t border-slate-100 bg-slate-50/70 px-3.5 py-3">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[96px_1fr]">
                          <Input
                            value={item.code}
                            onChange={(e) =>
                              updateOutcome(kind, listIndex, { code: e.target.value })
                            }
                            placeholder="Code"
                            className="h-8 bg-white font-mono text-xs font-semibold"
                          />
                          <Input
                            value={item.title}
                            onChange={(e) =>
                              updateOutcome(kind, listIndex, { title: e.target.value })
                            }
                            placeholder="Short title (optional)"
                            className="h-8 bg-white text-xs"
                          />
                        </div>
                        <Textarea
                          rows={2}
                          value={item.description}
                          onChange={(e) =>
                            updateOutcome(kind, listIndex, { description: e.target.value })
                          }
                          placeholder="Full outcome statement..."
                          className="min-h-[56px] bg-white text-xs leading-relaxed"
                        />
                      </div>
                    )}

                    {/* Nested Competencies & Performance Indicators */}
                    {isOpen && (
                      <div className="space-y-3 border-t border-slate-100 bg-slate-50/50 px-3.5 py-3">
                        {competencies.length === 0 ? (
                          <p className="text-[11px] text-slate-500">
                            No Performance Indicators linked to {item.code} yet.
                          </p>
                        ) : (
                          competencies.map((comp) => {
                            const visibleIndicators = trimmedQuery
                              ? comp.indicators.filter(
                                  ({ item: pi }) =>
                                    pi.code.toLowerCase().includes(trimmedQuery) ||
                                    pi.description.toLowerCase().includes(trimmedQuery) ||
                                    item.code.toLowerCase().includes(trimmedQuery) ||
                                    item.title.toLowerCase().includes(trimmedQuery) ||
                                    item.description.toLowerCase().includes(trimmedQuery)
                                )
                              : comp.indicators

                            if (visibleIndicators.length === 0) return null

                            return (
                              <div key={comp.competencyCode} className="space-y-1.5">
                                <div className="flex flex-wrap items-baseline gap-2">
                                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                    Competency {comp.competencyCode}
                                  </span>
                                  {comp.competencyTitle && (
                                    <span className="text-[11px] font-medium text-slate-700">
                                      — {comp.competencyTitle}
                                    </span>
                                  )}
                                </div>
                                <div className="space-y-1">
                                  {visibleIndicators.map(({ index: piIndex, item: pi }) => {
                                    const editingThisPi = editingPiIndex === piIndex
                                    return (
                                      <div
                                        key={`${pi.code}-${piIndex}`}
                                        className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs"
                                      >
                                        {editingThisPi ? (
                                          <div className="flex flex-wrap items-start gap-2">
                                            <Input
                                              value={pi.code}
                                              onChange={(e) =>
                                                updatePi(piIndex, { code: e.target.value })
                                              }
                                              className="h-7 w-24 shrink-0 font-mono text-xs font-semibold"
                                            />
                                            <Input
                                              value={pi.po_code}
                                              onChange={(e) =>
                                                updatePi(piIndex, { po_code: e.target.value })
                                              }
                                              className="h-7 w-20 shrink-0 font-mono text-xs"
                                            />
                                            <Textarea
                                              rows={1}
                                              value={pi.description}
                                              onChange={(e) =>
                                                updatePi(piIndex, { description: e.target.value })
                                              }
                                              className="min-h-[32px] min-w-[200px] flex-1 text-xs leading-snug"
                                            />
                                            <Button
                                              type="button"
                                              size="icon"
                                              variant="ghost"
                                              className="h-7 w-7 text-emerald-600"
                                              onClick={() => setEditingPiIndex(null)}
                                            >
                                              <Check className="h-3.5 w-3.5" />
                                            </Button>
                                          </div>
                                        ) : (
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="flex min-w-0 items-start gap-2">
                                              <span className="mt-0.5 shrink-0 font-mono text-[11px] font-semibold text-navy-900">
                                                {pi.code}
                                              </span>
                                              <span className="leading-relaxed text-slate-700">
                                                {pi.description}
                                              </span>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-0.5">
                                              <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-6 w-6 text-slate-400 hover:text-slate-900"
                                                title="Edit PI"
                                                onClick={() => setEditingPiIndex(piIndex)}
                                              >
                                                <Pencil className="h-3 w-3" />
                                              </Button>
                                              <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-6 w-6 text-slate-400 hover:text-destructive"
                                                title="Delete PI"
                                                onClick={() => removePi(piIndex)}
                                              >
                                                <Trash2 className="h-3 w-3" />
                                              </Button>
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )
                          })
                        )}

                        <div className="pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 bg-white text-[11px]"
                            onClick={() => handleAddPiForOutcome(item.code, key)}
                          >
                            <Plus className="h-3 w-3" /> Add PI under {item.code || 'Outcome'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })
            )}

            {/* Any PIs whose po_code doesn't match a current PO/PSO */}
            {orphanPis.length > 0 && !trimmedQuery && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs">
                <div className="mb-1.5 font-semibold text-amber-900">
                  Other Performance Indicators ({orphanPis.length})
                </div>
                <div className="space-y-1">
                  {orphanPis.map(({ index, item }) => (
                    <div
                      key={`orphan-${index}`}
                      className="flex items-start justify-between gap-2 rounded-lg border border-amber-200/80 bg-white px-2.5 py-1.5"
                    >
                      <div className="flex items-start gap-2">
                        <span className="font-mono font-semibold text-slate-900">{item.code}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {item.po_code || 'Unlinked'}
                        </Badge>
                        <span className="text-slate-700">{item.description}</span>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-slate-400 hover:text-destructive"
                        onClick={() => removePi(index)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Add Outcome Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 bg-white text-xs"
                onClick={() => {
                  const idx = poList.length
                  const key = `po-${idx}`
                  onPoListChange((p) => [
                    ...p,
                    { code: `PO${idx + 1}`, title: '', description: '' }
                  ])
                  setFilter('all')
                  setEditingOutcomeKey(key)
                  setOpenOutcomeKeys((prev) => ({ ...prev, [key]: true }))
                }}
              >
                <Plus className="h-3 w-3" /> Add PO
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 bg-white text-xs"
                onClick={() => {
                  const idx = psoList.length
                  const key = `pso-${idx}`
                  onPsoListChange((p) => [
                    ...p,
                    { code: `PSO${idx + 1}`, title: '', description: '' }
                  ])
                  setFilter('all')
                  setEditingOutcomeKey(key)
                  setOpenOutcomeKeys((prev) => ({ ...prev, [key]: true }))
                }}
              >
                <Plus className="h-3 w-3" /> Add PSO
              </Button>
            </div>
            <span className="text-[11px] text-slate-500">
              Changes autosave directly to this course without affecting other courses.
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
