import * as React from 'react'
import { computeCoPoMatrixSummary } from '@/lib/templates/data-builder'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import type {
  CoPoMappingCell,
  CourseOutcome,
  MatrixAverageMode,
  POItem,
  PSOItem
} from '@shared/types'

interface CoPoMatrixGridProps {
  cos: CourseOutcome[]
  poList: POItem[]
  psoList: PSOItem[]
  mappings: CoPoMappingCell[]
  averageMode: MatrixAverageMode
  onChange: (nextMappings: CoPoMappingCell[]) => void
}

const LEVEL_STYLES: Record<number, string> = {
  0: 'bg-background text-muted-foreground hover:bg-muted/50',
  1: 'bg-amber-50/70 text-amber-800 border-amber-200 hover:bg-amber-100/70',
  2: 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200/80',
  3: 'bg-emerald-50/80 text-emerald-800 border-emerald-200 font-semibold hover:bg-emerald-100/70'
}

export function CoPoMatrixGrid({
  cos,
  poList,
  psoList,
  mappings,
  averageMode,
  onChange
}: CoPoMatrixGridProps) {
  const [selectedCell, setSelectedCell] = React.useState<{
    co_code: string
    po_code: string
  } | null>(null)
  const [justificationSearch, setJustificationSearch] = React.useState('')

  const summary = React.useMemo(
    () => computeCoPoMatrixSummary(cos, poList, psoList, mappings, averageMode),
    [cos, poList, psoList, mappings, averageMode]
  )

  const getCell = (coCode: string, poCode: string): CoPoMappingCell => {
    return (
      mappings.find((m) => m.co_code === coCode && m.po_code === poCode) ?? {
        co_code: coCode,
        po_code: poCode,
        level: 0,
        justification: ''
      }
    )
  }

  const updateCell = (coCode: string, poCode: string, level: 0 | 1 | 2 | 3, justification?: string) => {
    const existing = getCell(coCode, poCode)
    const nextCell: CoPoMappingCell = {
      co_code: coCode,
      po_code: poCode,
      level,
      justification:
        level === 0 ? '' : justification !== undefined ? justification : existing.justification
    }
    const filtered = mappings.filter(
      (m) => !(m.co_code === coCode && m.po_code === poCode)
    )
    if (level > 0 || nextCell.justification) {
      filtered.push(nextCell)
    }
    onChange(filtered)
  }

  const activeCell = selectedCell ? getCell(selectedCell.co_code, selectedCell.po_code) : null
  const mappedCells = mappings.filter((m) => m.level > 0)
  const visibleJustifications = React.useMemo(() => {
    const q = justificationSearch.trim().toLowerCase()
    if (!q) return mappedCells
    return mappedCells.filter(
      (c) =>
        c.co_code.toLowerCase().includes(q) ||
        c.po_code.toLowerCase().includes(q) ||
        c.justification.toLowerCase().includes(q)
    )
  }, [mappedCells, justificationSearch])

  if (cos.length === 0 || summary.poCodes.length === 0) {
    return (
      <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
        Generate or enter Course Outcomes and POs/PSOs first to populate the CO–PO–PSO mapping
        matrix.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-700">Correlation Legend:</span>
          <Badge variant="outline" className="border-emerald-200 bg-emerald-50/80 text-emerald-800">
            3 = High (100%)
          </Badge>
          <Badge variant="outline" className="border-slate-300 bg-slate-100 text-slate-800">
            2 = Medium (67%)
          </Badge>
          <Badge variant="outline" className="border-amber-200 bg-amber-50/70 text-amber-800">
            1 = Low (33%)
          </Badge>
          <Badge variant="outline" className="bg-white">
            Blank (-) = None
          </Badge>
        </div>
        <span>
          Click to cycle or press <kbd className="rounded border border-slate-200 bg-white px-1 font-mono text-[10px]">0</kbd>–<kbd className="rounded border border-slate-200 bg-white px-1 font-mono text-[10px]">3</kbd> • Average:{' '}
          <strong className="text-slate-900">
            {averageMode === 'mapped_only' ? 'Mapped COs only' : 'All COs'}
          </strong>
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/95 text-slate-700">
              <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-100/95 px-3.5 py-2.5 text-left font-semibold shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)]">
                CO
              </th>
              {summary.poCodes.map((code) => (
                <th
                  key={code}
                  className="min-w-[56px] border-b border-r border-slate-200 px-2 py-2.5 text-center font-semibold tracking-tight"
                >
                  {code}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cos.map((co) => (
              <tr key={co.co_code} className="hover:bg-slate-50/70">
                <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-3.5 py-2 font-mono font-semibold text-slate-800 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)]">
                  {co.co_code}
                </td>
                {summary.poCodes.map((poCode) => {
                  const cell = getCell(co.co_code, poCode)
                  const isSelected =
                    selectedCell?.co_code === co.co_code && selectedCell?.po_code === poCode
                  return (
                    <td key={poCode} className="border-b border-r border-slate-200/80 p-1 text-center">
                      <button
                        type="button"
                        title={
                          cell.justification ||
                          'Click to cycle (0 → 1 → 2 → 3) or press 0, 1, 2, 3 keys'
                        }
                        onClick={() => {
                          setSelectedCell({ co_code: co.co_code, po_code: poCode })
                          const nextLvl = ((cell.level + 1) % 4) as 0 | 1 | 2 | 3
                          updateCell(co.co_code, poCode, nextLvl)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === '0' || e.key === '1' || e.key === '2' || e.key === '3') {
                            e.preventDefault()
                            setSelectedCell({ co_code: co.co_code, po_code: poCode })
                            updateCell(co.co_code, poCode, Number(e.key) as 0 | 1 | 2 | 3)
                          }
                        }}
                        className={cn(
                          'tabular-nums h-7 w-full rounded-md border text-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                          LEVEL_STYLES[cell.level],
                          isSelected && 'ring-2 ring-primary ring-offset-1'
                        )}
                      >
                        {cell.level > 0 ? cell.level : '-'}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
            <tr className="bg-slate-100/90 font-semibold text-slate-900">
              <td className="sticky left-0 z-10 border-r border-t-2 border-slate-300 bg-slate-100 px-3.5 py-2.5 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)]">
                Average
              </td>
              {summary.poCodes.map((poCode) => (
                <td
                  key={poCode}
                  className="tabular-nums border-r border-t-2 border-slate-300 px-2 py-2.5 text-center"
                >
                  {summary.averages[poCode]}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {/* Selected Cell Quick Editor */}
      {activeCell && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/20 bg-primary/[0.03] p-3.5 text-xs">
          <Badge variant="secondary" className="border border-primary/20 bg-white font-mono font-semibold text-primary">
            {activeCell.co_code} → {activeCell.po_code}
          </Badge>
          <div className="flex items-center gap-1">
            {([0, 1, 2, 3] as const).map((lvl) => (
              <Button
                key={lvl}
                type="button"
                size="sm"
                variant={activeCell.level === lvl ? 'default' : 'outline'}
                className="h-7 px-2.5 text-xs"
                onClick={() => updateCell(activeCell.co_code, activeCell.po_code, lvl)}
              >
                {lvl === 0 ? 'None' : lvl}
              </Button>
            ))}
          </div>
          {activeCell.level > 0 && (
            <Input
              value={activeCell.justification}
              onChange={(e) =>
                updateCell(
                  activeCell.co_code,
                  activeCell.po_code,
                  activeCell.level,
                  e.target.value
                )
              }
              placeholder="One-line justification explaining how this CO achieves the mapped PO/PSO..."
              className="h-8 min-w-[260px] flex-1 bg-white text-xs"
            />
          )}
        </div>
      )}

      {/* Editable Justifications Summary */}
      {mappedCells.length > 0 && (
        <details className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <summary className="flex cursor-pointer select-none items-center justify-between px-4 py-3 text-xs font-semibold text-slate-800 hover:bg-slate-50">
            <span>View & Edit All Mapping Justifications</span>
            <Badge variant="secondary" className="tabular-nums">
              {mappedCells.length} mapped cells
            </Badge>
          </summary>
          <div className="border-t border-slate-100 p-3.5">
            <div className="mb-3">
              <Input
                value={justificationSearch}
                onChange={(e) => setJustificationSearch(e.target.value)}
                placeholder="Filter justifications by CO, PO, or keyword..."
                className="h-8 text-xs"
              />
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {visibleJustifications.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  No justifications match your filter.
                </p>
              ) : (
                visibleJustifications.map((cell) => (
                  <div
                    key={`${cell.co_code}::${cell.po_code}`}
                    className="flex flex-wrap items-center gap-2 text-xs"
                  >
                    <Badge variant="royal" className="w-28 justify-center font-mono font-semibold">
                      {cell.co_code}–{cell.po_code}
                    </Badge>
                    <Input
                      value={cell.justification}
                      onChange={(e) =>
                        updateCell(cell.co_code, cell.po_code, cell.level, e.target.value)
                      }
                      placeholder="Justification..."
                      className="h-8 flex-1 text-xs"
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        </details>
      )}
    </div>
  )
}
