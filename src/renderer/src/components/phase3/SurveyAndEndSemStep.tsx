import * as React from 'react'
import { AlertCircle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  computeSurveyCoSummaries,
  detectSurveyCoColumnMap,
  findInvalidSurveyValues,
  parseCsvSurveyText,
  parseXlsxSurveyBuffer,
  type ParsedSurveyData
} from '@/lib/phase3/survey-parser'

export interface SurveyAndEndSemStepProps {
  coCodes: string[]
  survey: ParsedSurveyData | null
  surveyColumnToCoMap: Record<number, string>
  endSemLevels: Record<string, 0 | 1 | 2 | 3>
  onSurveyChange: (survey: ParsedSurveyData | null, colMap: Record<number, string>) => void
  onColumnMapChange: (colMap: Record<number, string>) => void
  onEndSemChange: (endSemLevels: Record<string, 0 | 1 | 2 | 3>) => void
}

export function SurveyAndEndSemStep({
  coCodes,
  survey,
  surveyColumnToCoMap,
  endSemLevels,
  onSurveyChange,
  onColumnMapChange,
  onEndSemChange
}: SurveyAndEndSemStepProps) {
  const [uploadError, setUploadError] = React.useState<string | null>(null)

  const handleSurveyUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setUploadError(null)
    try {
      let parsed: ParsedSurveyData
      if (/\.csv$/i.test(file.name)) {
        parsed = parseCsvSurveyText(await file.text(), file.name)
      } else if (/\.xlsx$/i.test(file.name)) {
        parsed = parseXlsxSurveyBuffer(await file.arrayBuffer(), file.name)
      } else {
        setUploadError('Please upload a .csv or .xlsx Google Forms export.')
        return
      }

      if (parsed.headers.length === 0) {
        setUploadError('The uploaded survey file appears to be empty.')
        return
      }
      const detectedMap = detectSurveyCoColumnMap(parsed.headers, parsed.rows, coCodes)
      onSurveyChange(parsed, detectedMap)
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to read the uploaded survey file.'
      )
    }
  }

  const invalidCells = React.useMemo(
    () => (survey ? findInvalidSurveyValues(survey, surveyColumnToCoMap) : []),
    [survey, surveyColumnToCoMap]
  )

  const coSummaries = React.useMemo(
    () => (survey ? computeSurveyCoSummaries(survey, surveyColumnToCoMap, coCodes) : null),
    [survey, surveyColumnToCoMap, coCodes]
  )

  const handleFixCell = (rowIndex: number, colIndex: number, newValue: string) => {
    if (!survey) return
    const nextRows = survey.rows.map((r, idx) =>
      idx === rowIndex ? r.map((c, cIdx) => (cIdx === colIndex ? newValue : c)) : r
    )
    onSurveyChange({ ...survey, rows: nextRows }, surveyColumnToCoMap)
  }

  return (
    <div className="space-y-5">
      {/* Course Exit Survey */}
      <Card className="border-slate-200/95 bg-white shadow-card">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base text-slate-900">
                <FileSpreadsheet className="h-4 w-4 text-slate-600" />
                Step 5A · Course Exit Survey (Google Forms CSV / XLSX)
              </CardTitle>
              <CardDescription className="text-xs">
                Upload the Google Forms export, map each question column to its CO, and review any
                non-standard responses.
              </CardDescription>
            </div>
            {survey && (
              <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                {survey.rows.length} response(s) read · {survey.fileName}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100">
              <Upload className="h-3.5 w-3.5" />
              {survey ? 'Upload Different Survey (.csv / .xlsx)' : 'Upload Survey Export (.csv / .xlsx)'}
              <input
                type="file"
                accept=".csv,.xlsx"
                onChange={handleSurveyUpload}
                className="hidden"
              />
            </label>
          </div>

          {uploadError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {uploadError}
            </div>
          )}

          {survey && (
            <>
              {/* Column -> CO Mapping */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Map Survey Columns to COs
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                        <th className="p-2.5 font-semibold">Survey Column Header</th>
                        <th className="w-52 p-2.5 font-semibold">Sample Value</th>
                        <th className="w-48 p-2.5 font-semibold">Mapped CO</th>
                      </tr>
                    </thead>
                    <tbody>
                      {survey.headers.map((header, colIdx) => {
                        const mappedCo = surveyColumnToCoMap[colIdx] || ''
                        const sampleVal = survey.rows[0]?.[colIdx] || '—'
                        return (
                          <tr key={colIdx} className="border-b border-slate-100">
                            <td className="p-2.5 text-slate-800">{header}</td>
                            <td className="p-2.5 text-slate-500">{sampleVal}</td>
                            <td className="p-2">
                              <select
                                value={mappedCo}
                                onChange={(e) => {
                                  const next = { ...surveyColumnToCoMap }
                                  if (e.target.value) next[colIdx] = e.target.value
                                  else delete next[colIdx]
                                  onColumnMapChange(next)
                                }}
                                className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs"
                              >
                                <option value="">-- Ignore Column --</option>
                                {coCodes.map((co) => (
                                  <option key={co} value={co}>
                                    {co}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Invalid Values Alert & Inline Fix */}
              {invalidCells.length > 0 ? (
                <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                    Found {invalidCells.length} value(s) that are not Disagree, Agree, or Strongly
                    Agree:
                  </div>
                  <div className="max-h-48 overflow-auto rounded border border-amber-200 bg-white">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-amber-100 bg-amber-50/70 text-amber-900">
                          <th className="p-2 font-semibold">Row</th>
                          <th className="p-2 font-semibold">CO</th>
                          <th className="p-2 font-semibold">Found Value</th>
                          <th className="p-2 font-semibold">Fix Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invalidCells.map((cell) => (
                          <tr
                            key={`${cell.rowIndex}_${cell.colIndex}`}
                            className="border-b border-amber-50"
                          >
                            <td className="p-2 font-mono">{cell.rowIndex + 1}</td>
                            <td className="p-2 font-semibold">{cell.coCode}</td>
                            <td className="p-2 text-red-700">{cell.value}</td>
                            <td className="p-1.5">
                              <select
                                value=""
                                onChange={(e) => {
                                  if (e.target.value) {
                                    handleFixCell(cell.rowIndex, cell.colIndex, e.target.value)
                                  }
                                }}
                                className="h-7 rounded border border-slate-200 bg-white px-2 text-xs"
                              >
                                <option value="">-- Fix to... --</option>
                                <option value="Disagree">Disagree</option>
                                <option value="Agree">Agree</option>
                                <option value="Strongly Agree">Strongly Agree</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  All mapped survey responses are valid (Disagree / Agree / Strongly Agree).
                </div>
              )}

              {/* Quick CO Summary */}
              {coSummaries && (
                <div className="flex flex-wrap gap-2">
                  {coCodes.map((co) => {
                    const s = coSummaries[co]
                    return (
                      <Badge key={co} variant="outline" className="text-[11px]">
                        {co}: {s.agreePct}% ({s.agreeCount + s.stronglyAgreeCount}/{s.respondents})
                      </Badge>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* End-sem Manual Levels */}
      <Card className="border-slate-200/95 bg-white shadow-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-slate-900">
            Step 5B · End-Semester Attainment Level (Manual)
          </CardTitle>
          <CardDescription className="text-xs">
            Enter a manual level (0, 1, 2, or 3) for each CO. No calculation is performed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {coCodes.map((co) => (
              <div
                key={co}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2"
              >
                <span className="text-xs font-semibold text-slate-900">{co}</span>
                <select
                  value={endSemLevels[co] ?? 0}
                  onChange={(e) =>
                    onEndSemChange({
                      ...endSemLevels,
                      [co]: Number(e.target.value) as 0 | 1 | 2 | 3
                    })
                  }
                  className="h-8 w-24 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold"
                >
                  <option value={0}>0</option>
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                </select>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
