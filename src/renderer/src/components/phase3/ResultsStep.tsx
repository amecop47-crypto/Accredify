import * as React from 'react'
import { AlertTriangle, CheckCircle2, FileSpreadsheet } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type {
  GapActionPlan,
  Phase3CoursePlanContext,
  Phase3PersistedState
} from '@/lib/phase3/attainment-storage'
import { computeFullAttainmentReport } from '@/lib/phase3/attainment-calc'
import { computeGapAnalysis } from '@/lib/phase3/gap-analysis'
import { exportAttainmentWorkbookXlsx } from '@/lib/phase3/xlsx-exporter'

export interface ResultsStepProps {
  courseCtx: Phase3CoursePlanContext
  state: Phase3PersistedState
  onActionPlanChange: (coCode: string, plan: GapActionPlan) => void
}

function triggerXlsxDownload(fileName: string, bytes: Uint8Array): void {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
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

export function ResultsStep({ courseCtx, state, onActionPlanChange }: ResultsStepProps) {
  const report = React.useMemo(
    () => computeFullAttainmentReport(courseCtx, state),
    [courseCtx, state]
  )
  const gapSummary = React.useMemo(
    () => computeGapAnalysis(report, state.targetCoAttainment, state),
    [report, state]
  )

  const handleExportWorkbook = () => {
    const bytes = exportAttainmentWorkbookXlsx(courseCtx, state)
    const safeCode = (courseCtx.courseCode || 'COURSE')
      .trim()
      .replace(/[^A-Za-z0-9_-]+/g, '_')
    triggerXlsxDownload(`${safeCode}_CO_PO_Attainment.xlsx`, bytes)
  }

  return (
    <div className="space-y-5">
      {/* Validation Warnings */}
      {report.warnings.length > 0 ? (
        <Card className="border-amber-200 bg-amber-50/70 shadow-card">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              Validation Warnings ({report.warnings.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 text-xs text-amber-900">
              {report.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          All validation checks passed with zero warnings.
        </div>
      )}

      {/* Activity Tables: ISA, Assignment, Course Exit Survey */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* ISA Activity */}
        <Card className="border-slate-200/95 bg-white shadow-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-slate-900">ISA Attainment</CardTitle>
            <CardDescription className="text-[11px]">
              Bands: L3 &ge;{report.isaBands.level3Min}% · L2 &ge;{report.isaBands.level2Min}% · L1
              &ge;{report.isaBands.level1Min}%
            </CardDescription>
          </CardHeader>
          <CardContent>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                  <th className="p-2 font-semibold">CO</th>
                  <th className="p-2 text-right font-semibold">n / N</th>
                  <th className="p-2 text-right font-semibold">%</th>
                  <th className="p-2 text-right font-semibold">Level</th>
                </tr>
              </thead>
              <tbody>
                {report.isaResults.map((r) => (
                  <tr key={r.coCode} className="border-b border-slate-100">
                    <td className="p-2 font-semibold text-slate-900">{r.coCode}</td>
                    <td className="p-2 text-right font-mono">
                      {r.nAttained} / {r.N}
                    </td>
                    <td className="p-2 text-right font-mono">{r.attainmentPct}%</td>
                    <td className="p-2 text-right font-bold text-slate-900">{r.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {/* Assignment Activity */}
        <Card className="border-slate-200/95 bg-white shadow-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-slate-900">Assignment Attainment</CardTitle>
            <CardDescription className="text-[11px]">
              Bands: L3 &ge;{report.assignmentBands.level3Min}% · L2 &ge;
              {report.assignmentBands.level2Min}% · L1 &ge;{report.assignmentBands.level1Min}%
            </CardDescription>
          </CardHeader>
          <CardContent>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                  <th className="p-2 font-semibold">CO</th>
                  <th className="p-2 text-right font-semibold">n / N</th>
                  <th className="p-2 text-right font-semibold">%</th>
                  <th className="p-2 text-right font-semibold">Level</th>
                </tr>
              </thead>
              <tbody>
                {report.assignmentResults.map((r) => (
                  <tr key={r.coCode} className="border-b border-slate-100">
                    <td className="p-2 font-semibold text-slate-900">{r.coCode}</td>
                    <td className="p-2 text-right font-mono">
                      {r.nAttained} / {r.N}
                    </td>
                    <td className="p-2 text-right font-mono">{r.attainmentPct}%</td>
                    <td className="p-2 text-right font-bold text-slate-900">{r.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {/* Survey Activity */}
        <Card className="border-slate-200/95 bg-white shadow-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-slate-900">Course Exit Survey</CardTitle>
            <CardDescription className="text-[11px]">
              Fixed bands: L3 &ge;80% · L2 &ge;65% · L1 &gt;40%
            </CardDescription>
          </CardHeader>
          <CardContent>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                  <th className="p-2 font-semibold">CO</th>
                  <th className="p-2 text-right font-semibold">n / N</th>
                  <th className="p-2 text-right font-semibold">%</th>
                  <th className="p-2 text-right font-semibold">Level</th>
                </tr>
              </thead>
              <tbody>
                {report.surveyResults.map((r) => (
                  <tr key={r.coCode} className="border-b border-slate-100">
                    <td className="p-2 font-semibold text-slate-900">{r.coCode}</td>
                    <td className="p-2 text-right font-mono">
                      {r.agreePlusStronglyAgree} / {r.respondents}
                    </td>
                    <td className="p-2 text-right font-mono">{r.attainmentPct}%</td>
                    <td className="p-2 text-right font-bold text-slate-900">{r.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      {/* CO Attainment Table */}
      <Card className="border-slate-200/95 bg-white shadow-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-base text-slate-900">CO Attainment Summary</CardTitle>
          <CardDescription className="text-xs">
            Overall CO = {Math.round(state.directWeight * 100)}% × Direct Score +{' '}
            {Math.round(state.indirectWeight * 100)}% × Survey Level
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                  <th className="p-2.5 font-semibold">CO</th>
                  <th className="p-2.5 text-right font-semibold">ISA (w)</th>
                  <th className="p-2.5 text-right font-semibold">Assignment (w)</th>
                  <th className="p-2.5 text-right font-semibold">End-sem (w)</th>
                  <th className="p-2.5 text-right font-semibold">Direct Score</th>
                  <th className="p-2.5 text-right font-semibold">Survey</th>
                  <th className="p-2.5 text-right font-semibold">CO Attainment</th>
                </tr>
              </thead>
              <tbody>
                {report.coRows.map((row) => (
                  <tr key={row.coCode} className="border-b border-slate-100">
                    <td className="p-2.5 font-semibold text-slate-900">{row.coCode}</td>
                    <td className="p-2.5 text-right font-mono">
                      {row.isaLevel} ({row.weights.isa})
                    </td>
                    <td className="p-2.5 text-right font-mono">
                      {row.assignmentLevel} ({row.weights.assignment})
                    </td>
                    <td className="p-2.5 text-right font-mono">
                      {row.endSemLevel} ({row.weights.endSem})
                    </td>
                    <td className="p-2.5 text-right font-mono">{row.directScore}</td>
                    <td className="p-2.5 text-right font-mono">{row.surveyLevel}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                      {row.overallAttainment}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* PO Attainment Table */}
      <Card className="border-slate-200/95 bg-white shadow-card">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base text-slate-900">PO Attainment</CardTitle>
              <CardDescription className="text-xs">
                Cell = (Matrix × CO Attainment) / 3 · Ratio = MAX(col) × SUM(col) / SUM(matrix col)
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={handleExportWorkbook}
              className="gap-1.5 text-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export Excel Workbook (.xlsx)
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-center text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                  <th className="p-2 text-left font-semibold">CO</th>
                  {report.poTable.poCodes.map((po) => (
                    <th key={po} className="p-2 font-semibold">
                      {po}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.poTable.rows.map((r) => (
                  <tr key={r.coCode} className="border-b border-slate-100">
                    <td className="p-2 text-left font-semibold text-slate-900">{r.coCode}</td>
                    {report.poTable.poCodes.map((po) => {
                      const val = r.values[po] ?? 0
                      return (
                        <td key={po} className="p-2 font-mono text-slate-700">
                          {val > 0 ? val : '—'}
                        </td>
                      )
                    })}
                  </tr>
                ))}
                <tr className="bg-slate-100 font-bold text-slate-900">
                  <td className="p-2 text-left">Ratio</td>
                  {report.poTable.poCodes.map((po) => (
                    <td key={po} className="p-2 font-mono">
                      {report.poTable.ratios[po] > 0 ? report.poTable.ratios[po] : '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Gap Analysis */}
      <Card className="border-slate-200/95 bg-white shadow-card">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base text-slate-900">CO Gap Analysis</CardTitle>
              <CardDescription className="text-xs">
                Compares calculated CO attainment against your Target CO attainment level (read-only
                on marks).
              </CardDescription>
            </div>
            {gapSummary.enabled && (
              <Badge variant="outline" className="text-[11px]">
                Target: {gapSummary.target}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!gapSummary.enabled ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              Gap analysis is disabled until you enter a Target CO attainment level (0 to 3) in Step
              1 (Setup).
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                      <th className="p-2.5 font-semibold">CO</th>
                      <th className="p-2.5 text-right font-semibold">CO Attainment</th>
                      <th className="p-2.5 text-right font-semibold">Target</th>
                      <th className="p-2.5 font-semibold">Status</th>
                      <th className="p-2.5 text-right font-semibold">Diff</th>
                      <th className="p-2.5 font-semibold">ISA (n/N, %, Next)</th>
                      <th className="p-2.5 font-semibold">Assign (n/N, %, Next)</th>
                      <th className="p-2.5 font-semibold">End-sem</th>
                      <th className="p-2.5 font-semibold">Survey</th>
                      <th className="p-2.5 font-semibold">Weakest</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gapSummary.rows.map((r) => {
                      const isGap = r.status === 'Gap'
                      const weakName = r.weakestContributor?.name
                      return (
                        <tr
                          key={r.coCode}
                          className={`border-b border-slate-100 ${isGap ? 'bg-red-50/40' : ''}`}
                        >
                          <td className="p-2.5 font-semibold text-slate-900">{r.coCode}</td>
                          <td className="p-2.5 text-right font-mono font-semibold">
                            {r.coAttainment}
                          </td>
                          <td className="p-2.5 text-right font-mono">{r.target}</td>
                          <td className="p-2.5">
                            <Badge
                              variant={isGap ? 'destructive' : 'success'}
                              className="text-[10px]"
                            >
                              {r.status}
                            </Badge>
                          </td>
                          <td
                            className={`p-2.5 text-right font-mono font-semibold ${
                              r.difference < 0 ? 'text-red-700' : 'text-emerald-700'
                            }`}
                          >
                            {r.difference > 0 ? `+${r.difference}` : r.difference}
                          </td>
                          <td
                            className={`p-2.5 text-[11px] ${
                              isGap && weakName === 'ISA' ? 'font-bold text-red-700' : 'text-slate-700'
                            }`}
                          >
                            L{r.isa.level} (w {r.isa.weight}) · {r.isa.n}/{r.isa.N} (
                            {r.isa.attainmentPct}%)
                            {r.isa.distanceToNextLevel !== null
                              ? ` · +${r.isa.distanceToNextLevel}%`
                              : ' · Max'}
                          </td>
                          <td
                            className={`p-2.5 text-[11px] ${
                              isGap && weakName === 'Assignment'
                                ? 'font-bold text-red-700'
                                : 'text-slate-700'
                            }`}
                          >
                            L{r.assignment.level} (w {r.assignment.weight}) · {r.assignment.n}/
                            {r.assignment.N} ({r.assignment.attainmentPct}%)
                            {r.assignment.distanceToNextLevel !== null
                              ? ` · +${r.assignment.distanceToNextLevel}%`
                              : ' · Max'}
                          </td>
                          <td
                            className={`p-2.5 text-[11px] ${
                              isGap && weakName === 'End-sem'
                                ? 'font-bold text-red-700'
                                : 'text-slate-700'
                            }`}
                          >
                            L{r.endSem.level} (w {r.endSem.weight})
                          </td>
                          <td
                            className={`p-2.5 text-[11px] ${
                              isGap && weakName === 'Survey'
                                ? 'font-bold text-red-700'
                                : 'text-slate-700'
                            }`}
                          >
                            L{r.survey.level} (w {r.survey.weight})
                          </td>
                          <td className="p-2.5 text-[11px] font-semibold text-slate-900">
                            {isGap && r.weakestContributor
                              ? `${r.weakestContributor.name} (L${r.weakestContributor.level})`
                              : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {!gapSummary.hasAnyGap ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  All COs meet the target CO attainment level ({gapSummary.target}).
                </div>
              ) : (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    Action Plan for Gap COs
                  </h3>
                  {gapSummary.rows
                    .filter((r) => r.status === 'Gap')
                    .map((r) => {
                      const currentPlan: GapActionPlan = state.gapActionPlans[r.coCode] ?? {
                        reason: r.defaultReason,
                        correctiveAction: '',
                        expectedImprovement: ''
                      }
                      return (
                        <div
                          key={r.coCode}
                          className="space-y-3 rounded-lg border border-red-200/80 bg-red-50/30 p-3.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-900">
                              {r.coCode} · Attainment {r.coAttainment} vs Target {r.target} (
                              {r.difference})
                            </span>
                            {r.weakestContributor && (
                              <Badge variant="destructive" className="text-[10px]">
                                Weakest: {r.weakestContributor.name} (L{r.weakestContributor.level})
                              </Badge>
                            )}
                          </div>
                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="space-y-1">
                              <Label className="text-[11px]">Reason for the gap</Label>
                              <Textarea
                                rows={3}
                                value={currentPlan.reason}
                                onChange={(e) =>
                                  onActionPlanChange(r.coCode, {
                                    ...currentPlan,
                                    reason: e.target.value
                                  })
                                }
                                className="bg-white text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px]">
                                Corrective action taken (e.g. remedial lectures, tutorial)
                              </Label>
                              <Textarea
                                rows={3}
                                value={currentPlan.correctiveAction}
                                onChange={(e) =>
                                  onActionPlanChange(r.coCode, {
                                    ...currentPlan,
                                    correctiveAction: e.target.value
                                  })
                                }
                                placeholder="Enter corrective action taken..."
                                className="bg-white text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px]">Expected improvement</Label>
                              <Textarea
                                rows={3}
                                value={currentPlan.expectedImprovement}
                                onChange={(e) =>
                                  onActionPlanChange(r.coCode, {
                                    ...currentPlan,
                                    expectedImprovement: e.target.value
                                  })
                                }
                                placeholder="Enter expected improvement..."
                                className="bg-white text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      )
                    })}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
