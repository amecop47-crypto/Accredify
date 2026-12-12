import * as React from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  Plus,
  Trash2,
  Upload,
  UserPlus
} from 'lucide-react'
import { extractTextFromUploadedFile } from '@/lib/extractors/docx'
import { buildQpCourseKey, loadSavedQpVersions } from '@/lib/phase2/qp-versions'
import {
  convertPhase2VersionToIsaQuestions,
  parseDocxQuestionPaper,
  parseTextQuestionPaper
} from '@/lib/phase3/qp-import-parser'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type {
  AssessmentQuestion,
  AssessmentTest,
  StudentRecord
} from '@/lib/phase3/attainment-storage'
import {
  computeStudentToolCoMarks,
  computeToolCoTotals,
  findDuplicateRollNumbers,
  normalizeCellInput,
  parsePastedMarksGrid,
  parseStudentsFromText,
  validateStudentTestRow
} from '@/lib/phase3/marks-calc'

interface StudentMarkRowProps {
  student: StudentRecord
  studentIdx: number
  questions: AssessmentQuestion[]
  studentMarks: Record<string, string>
  coCodes: string[]
  studentCoTotals: Record<string, number | 'AB'>
  isMixedAb: boolean
  isAllAb: boolean
  onCellChange: (rollNo: string, qId: string, qMax: number, rawVal: string) => void
  onCellPaste: (
    studentIdx: number,
    qIdx: number,
    e: React.ClipboardEvent<HTMLInputElement>
  ) => void
  onFillRowAb: (rollNo: string) => void
  onRemoveStudent: (rollNo: string) => void
}

const StudentMarkRow = React.memo(function StudentMarkRow({
  student,
  studentIdx,
  questions,
  studentMarks,
  coCodes,
  studentCoTotals,
  isMixedAb,
  isAllAb,
  onCellChange,
  onCellPaste,
  onFillRowAb,
  onRemoveStudent
}: StudentMarkRowProps) {
  return (
    <tr
      className={`border-b border-slate-100 ${
        isMixedAb ? 'bg-amber-50/70' : isAllAb ? 'bg-slate-50' : 'bg-white'
      }`}
    >
      <td className="sticky left-0 z-10 border-r border-slate-200 bg-inherit px-2.5 py-1.5 font-mono font-semibold text-slate-900">
        {student.rollNo}
      </td>
      <td className="sticky left-[92px] z-10 border-r border-slate-200 bg-inherit px-2.5 py-1.5 text-slate-800">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate max-w-[150px]" title={student.name}>
            {student.name}
          </span>
          {isMixedAb && (
            <button
              type="button"
              onClick={() => onFillRowAb(student.rollNo)}
              className="shrink-0 rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-200"
              title="Fill entire row with AB"
            >
              Fill row AB
            </button>
          )}
        </div>
      </td>
      {questions.map((q, qIdx) => {
        const val = studentMarks[q.id] ?? ''
        return (
          <td key={q.id} className="p-1">
            <Input
              value={val}
              onChange={(e) => onCellChange(student.rollNo, q.id, q.maxMarks, e.target.value)}
              onPaste={(e) => onCellPaste(studentIdx, qIdx, e)}
              placeholder={`0–${q.maxMarks} / AB`}
              className={`h-7 min-w-[78px] px-1.5 text-center text-xs ${
                val.toUpperCase() === 'AB'
                  ? 'border-slate-300 bg-slate-100 font-semibold text-slate-600'
                  : ''
              }`}
            />
          </td>
        )
      })}
      {coCodes.map((co) => (
        <td
          key={co}
          className="border-l border-slate-100 px-2 py-1.5 text-center font-mono text-[11px] font-semibold text-slate-800"
        >
          {studentCoTotals[co] ?? 0}
        </td>
      ))}
      <td className="px-1.5 py-1 text-center">
        <button
          type="button"
          onClick={() => onRemoveStudent(student.rollNo)}
          className="text-slate-400 hover:text-red-600"
          title="Remove student"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </td>
    </tr>
  )
})

export interface AssessmentMarksStepProps {
  title: string
  defaultTestPrefix: string
  coCodes: string[]
  students: StudentRecord[]
  tests: AssessmentTest[]
  onStudentsChange: (next: StudentRecord[]) => void
  onTestsChange: (next: AssessmentTest[]) => void
  showIsaQpUpload?: boolean
  courseId?: string
  courseCode?: string
}

export function AssessmentMarksStep({
  title,
  defaultTestPrefix,
  coCodes,
  students,
  tests,
  onStudentsChange,
  onTestsChange,
  showIsaQpUpload = false,
  courseId,
  courseCode
}: AssessmentMarksStepProps) {
  const [activeTestIdx, setActiveTestIdx] = React.useState(0)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)
  const [newRoll, setNewRoll] = React.useState('')
  const [newName, setNewName] = React.useState('')
  const [showPasteStudents, setShowPasteStudents] = React.useState(false)
  const [pasteStudentsText, setPasteStudentsText] = React.useState('')

  const safeIdx = Math.min(activeTestIdx, Math.max(0, tests.length - 1))
  const activeTest = tests[safeIdx]

  const coTotalMarks = React.useMemo(
    () => computeToolCoTotals(tests, coCodes),
    [tests, coCodes]
  )
  const studentCoMarks = React.useMemo(
    () => computeStudentToolCoMarks(tests, students, coCodes),
    [tests, students, coCodes]
  )
  const duplicateRolls = React.useMemo(() => findDuplicateRollNumbers(students), [students])

  const mixedAbRows = React.useMemo(() => {
    if (!activeTest) return []
    return students
      .filter((s) => validateStudentTestRow(activeTest, s.rollNo).isMixedAb)
      .map((s) => s.rollNo)
  }, [activeTest, students])

  const updateActiveTest = React.useCallback(
    (updater: (t: AssessmentTest) => AssessmentTest) => {
      onTestsChange(tests.map((t, idx) => (idx === safeIdx ? updater(t) : t)))
    },
    [onTestsChange, safeIdx, tests]
  )

  const handleAddTest = () => {
    const nextNum = tests.length + 1
    const id = `${defaultTestPrefix.toLowerCase().replace(/\s+/g, '')}_${Date.now()}`
    const newTest: AssessmentTest = {
      id,
      name: `${defaultTestPrefix}${defaultTestPrefix.endsWith(' ') ? '' : ' '}${nextNum}`.replace(
        /^IT (\d+)$/,
        'IT$1'
      ),
      questions: [
        {
          id: `${id}_q1`,
          label: 'Q1',
          maxMarks: 5,
          coCode: coCodes[0] || ''
        }
      ],
      marks: {}
    }
    onTestsChange([...tests, newTest])
    setActiveTestIdx(tests.length)
  }

  const handleRemoveTest = (idx: number) => {
    if (tests.length <= 1) return
    const next = tests.filter((_, i) => i !== idx)
    onTestsChange(next)
    setActiveTestIdx(Math.max(0, idx - 1))
  }

  const handleAddQuestion = () => {
    if (!activeTest) return
    const nextNum = activeTest.questions.length + 1
    updateActiveTest((t) => ({
      ...t,
      questions: [
        ...t.questions,
        {
          id: `${t.id}_q${Date.now()}_${nextNum}`,
          label: `Q${nextNum}`,
          maxMarks: 5,
          coCode: coCodes[0] || ''
        }
      ]
    }))
  }

  const handleAddSingleStudent = () => {
    const rollNo = newRoll.trim()
    const name = newName.trim()
    if (!rollNo) return
    if (students.some((s) => s.rollNo.trim().toUpperCase() === rollNo.toUpperCase())) {
      setErrorMsg(`Duplicate roll number "${rollNo}" rejected. Roll numbers must be unique.`)
      return
    }
    setErrorMsg(null)
    onStudentsChange([...students, { rollNo, name: name || rollNo }])
    setNewRoll('')
    setNewName('')
  }

  const mergeImportedStudents = (incoming: StudentRecord[]) => {
    if (incoming.length === 0) {
      setErrorMsg('No valid student rows found. Use Roll No and Name columns.')
      return
    }
    const existingKeys = new Set(students.map((s) => s.rollNo.trim().toUpperCase()))
    const added: StudentRecord[] = []
    const skipped: string[] = []
    for (const s of incoming) {
      const key = s.rollNo.trim().toUpperCase()
      if (existingKeys.has(key)) {
        skipped.push(s.rollNo)
      } else {
        existingKeys.add(key)
        added.push(s)
      }
    }
    if (added.length > 0) {
      onStudentsChange([...students, ...added])
    }
    if (skipped.length > 0) {
      setErrorMsg(
        `Added ${added.length} student(s). Skipped ${skipped.length} duplicate roll number(s): ${skipped.slice(0, 5).join(', ')}`
      )
    } else {
      setErrorMsg(null)
    }
  }

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const text = await file.text()
    mergeImportedStudents(parseStudentsFromText(text))
  }

  const handleCellChange = React.useCallback(
    (rollNo: string, qId: string, qMax: number, rawVal: string) => {
      const val = normalizeCellInput(rawVal)
      if (val !== '' && val !== 'AB') {
        const num = Number(val)
        if (!Number.isFinite(num) || num < 0) {
          setErrorMsg(`Invalid mark "${rawVal}" for Roll No ${rollNo}. Enter 0–${qMax} or AB.`)
          return
        }
        if (num > qMax) {
          setErrorMsg(
            `Rejected: Mark ${num} for Roll No ${rollNo} exceeds question maximum (${qMax}).`
          )
          return
        }
      }
      setErrorMsg(null)
      updateActiveTest((t) => ({
        ...t,
        marks: {
          ...t.marks,
          [rollNo]: {
            ...(t.marks[rollNo] || {}),
            [qId]: val
          }
        }
      }))
    },
    [updateActiveTest]
  )

  const handleCellPaste = React.useCallback(
    (studentIdx: number, qIdx: number, e: React.ClipboardEvent<HTMLInputElement>) => {
      if (!activeTest) return
      const text = e.clipboardData.getData('text')
      if (!text || (!text.includes('\t') && !text.includes('\n'))) return
      e.preventDefault()

      const grid = parsePastedMarksGrid(text)
      const nextMarks: Record<string, Record<string, string>> = { ...activeTest.marks }
      const rejected: string[] = []

      for (let r = 0; r < grid.length; r++) {
        const targetStudent = students[studentIdx + r]
        if (!targetStudent) break
        const rowCopy = { ...(nextMarks[targetStudent.rollNo] || {}) }

        for (let c = 0; c < grid[r].length; c++) {
          const targetQ = activeTest.questions[qIdx + c]
          if (!targetQ) break
          const val = grid[r][c]
          if (val !== '' && val !== 'AB') {
            const num = Number(val)
            if (!Number.isFinite(num) || num < 0 || num > targetQ.maxMarks) {
              rejected.push(`${targetStudent.rollNo} ${targetQ.label}: "${val}" (max ${targetQ.maxMarks})`)
              continue
            }
          }
          rowCopy[targetQ.id] = val
        }
        nextMarks[targetStudent.rollNo] = rowCopy
      }

      updateActiveTest((t) => ({ ...t, marks: nextMarks }))
      if (rejected.length > 0) {
        setErrorMsg(
          `Some pasted marks were rejected (exceeded max or invalid): ${rejected.slice(0, 4).join('; ')}`
        )
      } else {
        setErrorMsg(null)
      }
    },
    [activeTest, students, updateActiveTest]
  )

  const handleFillRowAb = React.useCallback(
    (rollNo: string) => {
      if (!activeTest) return
      const abRow: Record<string, string> = {}
      for (const q of activeTest.questions) {
        abRow[q.id] = 'AB'
      }
      updateActiveTest((t) => ({
        ...t,
        marks: {
          ...t.marks,
          [rollNo]: abRow
        }
      }))
    },
    [activeTest, updateActiveTest]
  )

  const handleRemoveStudent = React.useCallback(
    (rollNo: string) => {
      onStudentsChange(students.filter((s) => s.rollNo !== rollNo))
    },
    [onStudentsChange, students]
  )

  const [isaImportStatus, setIsaImportStatus] = React.useState<Record<number, string>>({})
  const phase2Versions = React.useMemo(() => {
    if (!showIsaQpUpload) return []
    const key = buildQpCourseKey(courseId, courseCode || '')
    return loadSavedQpVersions(key)
  }, [courseCode, courseId, showIsaQpUpload])

  const applyImportedQuestionsToIsa = (
    isaNumber: 1 | 2 | 3,
    questions: AssessmentQuestion[],
    sourceLabel: string
  ) => {
    if (questions.length === 0) {
      setErrorMsg(
        `Could not detect questions with marks and COs in ${sourceLabel}. You can still edit questions manually below.`
      )
      return
    }
    setErrorMsg(null)
    const targetName = `IT${isaNumber}`
    const targetIdx = isaNumber - 1
    const nextTests = [...tests]
    while (nextTests.length <= targetIdx) {
      const n = nextTests.length + 1
      nextTests.push({
        id: `it${n}_${Date.now()}`,
        name: `IT${n}`,
        questions: [],
        marks: {}
      })
    }
    nextTests[targetIdx] = {
      ...nextTests[targetIdx],
      name: nextTests[targetIdx].name || targetName,
      questions
    }
    onTestsChange(nextTests)
    setActiveTestIdx(targetIdx)
    const totalM = questions.reduce((s, q) => s + q.maxMarks, 0)
    const cosList = Array.from(new Set(questions.map((q) => q.coCode).filter(Boolean))).join(', ')
    setIsaImportStatus((prev) => ({
      ...prev,
      [isaNumber]: `${questions.length} Qs · ${totalM} marks · ${cosList}`
    }))
  }

  const handleUploadIsaQp = async (
    isaNumber: 1 | 2 | 3,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    try {
      const testId = tests[isaNumber - 1]?.id || `it${isaNumber}`
      let parsed: AssessmentQuestion[] = []
      if (/\.docx$/i.test(file.name)) {
        const buf = await file.arrayBuffer()
        parsed = parseDocxQuestionPaper(buf, coCodes, testId)
        if (parsed.length === 0) {
          const text = await extractTextFromUploadedFile(file)
          parsed = parseTextQuestionPaper(text, coCodes, testId)
        }
      } else {
        const text = await extractTextFromUploadedFile(file)
        parsed = parseTextQuestionPaper(text, coCodes, testId)
      }
      applyImportedQuestionsToIsa(isaNumber, parsed, file.name)
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : `Failed to parse ${file.name} for ISA ${isaNumber}.`
      )
    }
  }

  return (
    <div className="space-y-5">
      {showIsaQpUpload && (
        <Card className="border-slate-200/95 bg-white shadow-card">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <FileText className="h-4 w-4 text-slate-600" />
              Import 3 ISA Question Papers (ISA 1, ISA 2, ISA 3)
            </CardTitle>
            <CardDescription className="text-xs">
              Upload your ISA 1, ISA 2, and ISA 3 question papers (.docx, .pdf, or .txt) or pick a
              saved Phase 2 paper to automatically populate each question&apos;s max marks and CO
              mapping.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-3">
              {([1, 2, 3] as const).map((isaNo) => {
                const matchingP2 = phase2Versions.filter(
                  (v) => v.state.paperDetails.isaNumber === String(isaNo)
                )
                return (
                  <div
                    key={isaNo}
                    className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">ISA {isaNo} (IT{isaNo})</span>
                      {isaImportStatus[isaNo] && (
                        <Badge
                          variant="outline"
                          className="border-emerald-200 bg-emerald-50 text-[10px] text-emerald-700"
                        >
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Loaded
                        </Badge>
                      )}
                    </div>
                    <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                      <Upload className="h-3.5 w-3.5" />
                      Upload ISA {isaNo} QP
                      <input
                        type="file"
                        accept=".docx,.pdf,.txt,.md"
                        onChange={(e) => void handleUploadIsaQp(isaNo, e)}
                        className="hidden"
                      />
                    </label>
                    {matchingP2.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const ver = matchingP2.find((v) => v.id === e.target.value)
                          if (!ver) return
                          const qs = convertPhase2VersionToIsaQuestions(
                            ver,
                            coCodes,
                            tests[isaNo - 1]?.id || `it${isaNo}`
                          )
                          applyImportedQuestionsToIsa(
                            isaNo,
                            qs,
                            `Phase 2 v${ver.version}`
                          )
                        }}
                        className="h-7 w-full rounded-md border border-slate-200 bg-white px-2 text-[11px]"
                      >
                        <option value="">-- Use Phase 2 Saved QP --</option>
                        {matchingP2.map((v) => (
                          <option key={v.id} value={v.id}>
                            v{v.version} ({v.state.questions.length} Qs ·{' '}
                            {v.state.paperDetails.totalMarks}m)
                          </option>
                        ))}
                      </select>
                    )}
                    {isaImportStatus[isaNo] && (
                      <p className="text-[11px] text-emerald-700">{isaImportStatus[isaNo]}</p>
                    )}
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Test Tabs + Running CO Total Marks */}
      <Card className="border-slate-200/95 bg-white shadow-card">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base text-slate-900">{title}</CardTitle>
              <CardDescription className="text-xs">
                Configure questions &amp; CO tags per test, then enter or paste student marks from
                Excel.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {coCodes.map((co) => (
                <Badge key={co} variant="outline" className="text-[11px]">
                  {co} Total: {coTotalMarks[co] || 0}
                </Badge>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Test Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            {tests.map((t, idx) => (
              <div key={t.id} className="flex items-center">
                <Button
                  type="button"
                  size="sm"
                  variant={idx === safeIdx ? 'default' : 'outline'}
                  onClick={() => setActiveTestIdx(idx)}
                  className="h-8 text-xs"
                >
                  {t.name}
                </Button>
                {tests.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveTest(idx)}
                    className="ml-1 text-slate-400 hover:text-red-600"
                    title={`Remove ${t.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={handleAddTest} className="h-8 gap-1 text-xs">
              <Plus className="h-3.5 w-3.5" />
              Add Test
            </Button>
          </div>

          {/* Question Table for Active Test */}
          {activeTest && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700">Test Name:</span>
                  <Input
                    value={activeTest.name}
                    onChange={(e) => updateActiveTest((t) => ({ ...t, name: e.target.value }))}
                    className="h-7 w-40 text-xs font-semibold"
                  />
                </div>
                <Button type="button" variant="outline" size="sm" onClick={handleAddQuestion} className="h-7 gap-1 text-xs">
                  <Plus className="h-3.5 w-3.5" />
                  Add Question
                </Button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                      <th className="p-2 font-semibold">Question</th>
                      <th className="w-32 p-2 font-semibold">Max marks</th>
                      <th className="w-48 p-2 font-semibold">CO</th>
                      <th className="w-12 p-2 text-center font-semibold">Del</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeTest.questions.map((q) => (
                      <tr key={q.id} className="border-b border-slate-100">
                        <td className="p-1.5">
                          <Input
                            value={q.label}
                            onChange={(e) =>
                              updateActiveTest((t) => ({
                                ...t,
                                questions: t.questions.map((item) =>
                                  item.id === q.id ? { ...item, label: e.target.value } : item
                                )
                              }))
                            }
                            className="h-7 text-xs"
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            type="number"
                            min={1}
                            step={0.5}
                            value={q.maxMarks || ''}
                            onChange={(e) =>
                              updateActiveTest((t) => ({
                                ...t,
                                questions: t.questions.map((item) =>
                                  item.id === q.id
                                    ? { ...item, maxMarks: Math.max(0, Number(e.target.value) || 0) }
                                    : item
                                )
                              }))
                            }
                            className="h-7 text-xs"
                          />
                        </td>
                        <td className="p-1.5">
                          <select
                            value={q.coCode}
                            onChange={(e) =>
                              updateActiveTest((t) => ({
                                ...t,
                                questions: t.questions.map((item) =>
                                  item.id === q.id ? { ...item, coCode: e.target.value } : item
                                )
                              }))
                            }
                            className="h-7 w-full rounded-md border border-slate-200 bg-white px-2 text-xs"
                          >
                            <option value="">-- Select CO --</option>
                            {coCodes.map((co) => (
                              <option key={co} value={co}>
                                {co}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-1.5 text-center">
                          <button
                            type="button"
                            disabled={activeTest.questions.length <= 1}
                            onClick={() =>
                              updateActiveTest((t) => ({
                                ...t,
                                questions: t.questions.filter((item) => item.id !== q.id)
                              }))
                            }
                            className="text-slate-400 hover:text-red-600 disabled:opacity-30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Student Roster & Marks Grid */}
      {activeTest && (
        <Card className="border-slate-200/95 bg-white shadow-card">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base text-slate-900">
                  {activeTest.name} · Student Marks Grid ({students.length} students)
                </CardTitle>
                <CardDescription className="text-xs">
                  Paste marks directly from Excel into any question cell. Type <code>AB</code> for
                  absent students.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPasteStudents((s) => !s)}
                  className="h-8 gap-1.5 text-xs"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Paste Students
                </Button>
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  Upload CSV
                  <input type="file" accept=".csv,.txt" onChange={handleCsvUpload} className="hidden" />
                </label>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Add Single Student */}
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <Input
                value={newRoll}
                onChange={(e) => setNewRoll(e.target.value)}
                placeholder="Roll No (e.g. 24101)"
                className="h-8 w-40 bg-white text-xs"
              />
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Student Name"
                className="h-8 min-w-[200px] flex-1 bg-white text-xs"
              />
              <Button type="button" size="sm" onClick={handleAddSingleStudent} className="h-8 gap-1 text-xs">
                <UserPlus className="h-3.5 w-3.5" />
                Add Student
              </Button>
            </div>

            {showPasteStudents && (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-medium text-slate-700">
                  Paste Roll No &amp; Name columns from Excel or CSV (one student per line):
                </p>
                <Textarea
                  rows={4}
                  value={pasteStudentsText}
                  onChange={(e) => setPasteStudentsText(e.target.value)}
                  placeholder={'24101\tAarav Naik\n24102\tDiya Sawant'}
                  className="bg-white text-xs"
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      mergeImportedStudents(parseStudentsFromText(pasteStudentsText))
                      setPasteStudentsText('')
                      setShowPasteStudents(false)
                    }}
                  >
                    Import Students
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowPasteStudents(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {errorMsg}
              </div>
            )}

            {duplicateRolls.length > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                Duplicate roll numbers found: {duplicateRolls.join(', ')}
              </div>
            )}

            {mixedAbRows.length > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                Mixed AB and marks detected for Roll No: {mixedAbRows.join(', ')}. A row must be
                all AB or all marks — click &quot;Fill row AB&quot; on the row or fix the marks.
              </div>
            )}

            {/* Scrollable Sticky Grid for 100+ students */}
            <div className="max-h-[460px] overflow-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 shadow-sm">
                  <tr className="border-b border-slate-200">
                    <th className="sticky left-0 z-30 w-[92px] min-w-[92px] border-r border-slate-200 bg-slate-100 px-2.5 py-2 font-semibold">
                      Roll No
                    </th>
                    <th className="sticky left-[92px] z-30 min-w-[180px] border-r border-slate-200 bg-slate-100 px-2.5 py-2 font-semibold">
                      Name
                    </th>
                    {activeTest.questions.map((q) => (
                      <th key={q.id} className="min-w-[86px] px-2 py-2 text-center font-semibold">
                        <div>{q.label}</div>
                        <div className="text-[10px] font-normal text-slate-500">
                          /{q.maxMarks} · {q.coCode || 'No CO'}
                        </div>
                      </th>
                    ))}
                    {coCodes.map((co) => (
                      <th
                        key={co}
                        className="min-w-[74px] border-l border-slate-200 px-2 py-2 text-center font-semibold"
                      >
                        <div>{co}</div>
                        <div className="text-[10px] font-normal text-slate-500">
                          /{coTotalMarks[co] || 0}
                        </div>
                      </th>
                    ))}
                    <th className="w-10 px-2 py-2 text-center font-semibold">Del</th>
                  </tr>
                </thead>
                <tbody>
                  {students.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3 + activeTest.questions.length + coCodes.length}
                        className="p-6 text-center text-xs text-slate-500"
                      >
                        No students added yet. Add students above, paste from Excel, or upload a
                        CSV.
                      </td>
                    </tr>
                  ) : (
                    students.map((student, studentIdx) => {
                      const rowStatus = validateStudentTestRow(activeTest, student.rollNo)
                      return (
                        <StudentMarkRow
                          key={`${student.rollNo}_${studentIdx}`}
                          student={student}
                          studentIdx={studentIdx}
                          questions={activeTest.questions}
                          studentMarks={activeTest.marks[student.rollNo] || {}}
                          coCodes={coCodes}
                          studentCoTotals={studentCoMarks[student.rollNo] || {}}
                          isMixedAb={rowStatus.isMixedAb}
                          isAllAb={rowStatus.isAllAb}
                          onCellChange={handleCellChange}
                          onCellPaste={handleCellPaste}
                          onFillRowAb={handleFillRowAb}
                          onRemoveStudent={handleRemoveStudent}
                        />
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
