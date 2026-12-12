import * as React from 'react'
import { Check, ChevronDown, ChevronUp, ListChecks } from 'lucide-react'
import { cn } from '@/lib/utils'
import { groupOutcomeIndicators } from '@shared/nba-outcomes-preset'
import type {
  CoPoMappingCell,
  CourseOutcome,
  POItem,
  PSOItem,
  PerformanceIndicator
} from '@shared/types'
import {
  buildCoPiCompetencyRows,
  buildSelectedPiRows,
  comparePiCodes,
  normalizePiCode
} from '@/lib/co-pi-resolver'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

interface CoPiMappingSectionProps {
  cos: CourseOutcome[]
  poList: POItem[]
  psoList: PSOItem[]
  piList: PerformanceIndicator[]
  mappings: CoPoMappingCell[]
  onToggleCellPi: (coCode: string, poCode: string, piCode: string) => void
}

export function CoPiMappingSection({
  cos,
  poList,
  psoList,
  piList,
  mappings,
  onToggleCellPi
}: CoPiMappingSectionProps) {
  const [editingRowKey, setEditingRowKey] = React.useState<string | null>(null)

  const selectedPis = React.useMemo(
    () => buildSelectedPiRows(mappings, piList),
    [mappings, piList]
  )

  const coPiRows = React.useMemo(
    () => buildCoPiCompetencyRows({ cos, poList, psoList, mappings, piList }),
    [cos, poList, psoList, mappings, piList]
  )

  if (coPiRows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-500">
        Generate the Course Plan or assign CO–PO–PSO correlations below to populate Performance
        Indicators and CO–PI Competency mappings.
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Section 5 in Sample: Performance Indicators:- */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-900">Performance Indicators:-</h4>
            <Badge variant="secondary" className="text-[10px] tabular-nums">
              {selectedPis.length} Active PIs
            </Badge>
          </div>
          <span className="text-[11px] text-slate-500">
            Selected from the departmental library based on mapped CO competencies
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <th className="w-28 border-b border-r border-slate-200 px-3 py-2.5">PI</th>
                <th className="border-b border-slate-200 px-3 py-2.5">Statements</th>
              </tr>
            </thead>
            <tbody>
              {selectedPis.length === 0 ? (
                <tr>
                  <td colSpan={2} className="py-4 text-center text-slate-400">
                    No Performance Indicators linked yet. Edit PIs in the table below.
                  </td>
                </tr>
              ) : (
                selectedPis.map((pi) => (
                  <tr key={pi.code} className="hover:bg-slate-50/70">
                    <td className="border-b border-r border-slate-200/80 px-3 py-2 align-top font-mono font-semibold text-navy-900">
                      {pi.code}
                    </td>
                    <td className="border-b border-slate-200/80 px-3 py-2 leading-relaxed text-slate-700">
                      {pi.description}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 6 in Sample: Mapping of COs with PIs: */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-900">Mapping of COs with PIs:</h4>
            <Badge variant="secondary" className="text-[10px] tabular-nums">
              {coPiRows.length} rows
            </Badge>
          </div>
          <span className="text-[11px] text-slate-500">
            Click <strong className="font-medium text-slate-700">Adjust PIs</strong> on any row to add or remove Performance Indicators
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <th className="w-28 border-b border-r border-slate-200 px-3 py-2.5">COs</th>
                <th className="w-24 border-b border-r border-slate-200 px-3 py-2.5">POs/PSOs</th>
                <th className="min-w-[280px] border-b border-r border-slate-200 px-3 py-2.5">
                  Competency
                </th>
                <th className="w-36 border-b border-r border-slate-200 px-3 py-2.5">PIs</th>
                <th className="w-24 border-b border-slate-200 px-2.5 py-2.5 text-right">Edit</th>
              </tr>
            </thead>
            <tbody>
              {coPiRows.map((row) => {
                const rowKey = `${row.co_code}::${row.po_code}`
                const isEditing = editingRowKey === rowKey
                const competencyGroups = groupOutcomeIndicators(row.po_code, piList)
                const activeSet = new Set(row.pi_codes.map(normalizePiCode))

                return (
                  <React.Fragment key={rowKey}>
                    <tr className="align-top transition-colors hover:bg-slate-50/70">
                      <td className="border-b border-r border-slate-200/80 px-3 py-2.5 font-mono font-semibold text-slate-900">
                        {row.co_code}
                      </td>
                      <td className="border-b border-r border-slate-200/80 px-3 py-2.5 font-mono font-semibold text-slate-800">
                        {row.po_code}
                      </td>
                      <td className="whitespace-pre-line border-b border-r border-slate-200/80 px-3 py-2.5 leading-relaxed text-slate-700">
                        {row.competency || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="border-b border-r border-slate-200/80 px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {[...row.pi_codes].sort(comparePiCodes).map((piCode) => (
                            <span
                              key={piCode}
                              className="inline-flex rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800"
                            >
                              {piCode}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="border-b border-slate-200/80 px-2.5 py-2 text-right">
                        <Button
                          type="button"
                          variant={isEditing ? 'secondary' : 'outline'}
                          size="sm"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => setEditingRowKey(isEditing ? null : rowKey)}
                        >
                          <ListChecks className="h-3 w-3" />
                          {isEditing ? (
                            <>
                              Done <ChevronUp className="h-3 w-3" />
                            </>
                          ) : (
                            <>
                              Adjust <ChevronDown className="h-3 w-3" />
                            </>
                          )}
                        </Button>
                      </td>
                    </tr>

                    {isEditing && (
                      <tr>
                        <td colSpan={5} className="border-b border-slate-200 bg-slate-50/90 p-3">
                          <div className="space-y-3">
                            <div className="text-[11px] font-semibold text-slate-800">
                              Select Performance Indicators for{' '}
                              <span className="font-mono text-navy-900">{row.co_code}</span> →{' '}
                              <span className="font-mono text-navy-900">{row.po_code}</span>:
                            </div>
                            {competencyGroups.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                No Performance Indicators found for {row.po_code}.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                                {competencyGroups.map((grp) => (
                                  <div
                                    key={grp.competencyCode}
                                    className="rounded-lg border border-slate-200 bg-white p-2.5"
                                  >
                                    <div className="mb-1.5 text-[11px] font-semibold text-slate-900">
                                      <span className="font-mono text-navy-900">
                                        {grp.competencyCode}
                                      </span>{' '}
                                      {grp.competencyTitle}
                                    </div>
                                    <div className="space-y-1">
                                      {grp.indicators.map(({ item: pi }) => {
                                        const selected = activeSet.has(normalizePiCode(pi.code))
                                        return (
                                          <button
                                            key={pi.code}
                                            type="button"
                                            onClick={() =>
                                              onToggleCellPi(row.co_code, row.po_code, pi.code)
                                            }
                                            className={cn(
                                              'flex w-full items-start gap-2 rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors',
                                              selected
                                                ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950'
                                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                            )}
                                          >
                                            <span
                                              className={cn(
                                                'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                                                selected
                                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                                  : 'border-slate-300 bg-white'
                                              )}
                                            >
                                              {selected && <Check className="h-3 w-3" />}
                                            </span>
                                            <span>
                                              <strong className="font-mono">{pi.code}</strong>{' '}
                                              {pi.description}
                                            </span>
                                          </button>
                                        )
                                      })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
