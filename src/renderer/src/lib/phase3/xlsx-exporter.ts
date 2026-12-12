import PizZip from 'pizzip'
import type { Phase3CoursePlanContext, Phase3PersistedState } from './attainment-storage'
import { computeFullAttainmentReport, type AttainmentReport } from './attainment-calc'
import { computeGapAnalysis } from './gap-analysis'
import { computeSurveyCoSummaries } from './survey-parser'
import { FIXED_SURVEY_BANDS } from './thresholds'

interface CellSpec {
  value: string | number
  formula?: string
  bold?: boolean
}

type SheetRow = Array<CellSpec | string | number | null | undefined>

interface SheetData {
  name: string
  rows: SheetRow[]
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function colLetter(colIndexZeroBased: number): string {
  let n = colIndexZeroBased + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

function cellRef(rowOneBased: number, colZeroBased: number): string {
  return `${colLetter(colZeroBased)}${rowOneBased}`
}

function buildHeaderRows(ctx: Phase3CoursePlanContext, title: string, extraLine?: string): SheetRow[] {
  const rows: SheetRow[] = [
    [{ value: title, bold: true }],
    [{ value: ctx.department || 'Department of Computer Engineering', bold: true }],
    [],
    [{ value: `Name of Instructor : ${ctx.instructor || '—'}`, bold: true }],
    [],
    [{ value: `Program : ${ctx.program || '—'}`, bold: true }],
    [{ value: `Course Name : ${ctx.courseName || '—'} [ ${ctx.courseCode || '—'} ]`, bold: true }]
  ]
  if (extraLine) {
    rows.push([{ value: extraLine, bold: true }])
  }
  rows.push([])
  return rows
}

/**
 * Sheet 1: Attainment levels
 * Fixed coordinate map referenced by other sheets:
 *   Row 11: D11 = Direct weight (0.8)
 *   Row 14: D14 = Indirect weight (0.2)
 *   Row 18: C18 = ISA threshold (%)
 *   Row 20: C20 = ISA L3 min (%)
 *   Row 21: C21 = ISA L2 min (%)
 *   Row 22: C22 = ISA L1 min (%)
 *   Row 26: C26 = Assignment threshold (%)
 *   Row 28: C28 = Assignment L3 min (%)
 *   Row 29: C29 = Assignment L2 min (%)
 *   Row 30: C30 = Assignment L1 min (%)
 *   Row 36: C36 = Survey L3 min (80)
 *   Row 37: C37 = Survey L2 min (65)
 *   Row 38: C38 = Survey L1 min (40)
 */
function buildAttainmentLevelsSheet(
  ctx: Phase3CoursePlanContext,
  state: Phase3PersistedState,
  report: AttainmentReport
): SheetData {
  const isaThresh = state.thresholdMode === 'keep_defaults' ? 50 : state.isaThreshold
  const assignThresh = state.thresholdMode === 'keep_defaults' ? 70 : state.assignmentThreshold

  const rows: SheetRow[] = [
    ...buildHeaderRows(ctx, 'Attainment Levels'), // rows 1..8
    [
      { value: 'Tools For Assessment', bold: true },
      { value: 'Parameters', bold: true },
      { value: 'Weightage', bold: true },
      { value: 'Category Split', bold: true }
    ], // row 9
    ['Direct Tools:', '1. End Semester Exam(TH)', 'Per CO', state.directWeight], // row 10 (Wait: let's keep D10 = 0.8)
    ['', '2. Internal Tests', 'Per CO', ''], // row 11
    ['', '3. Assignment', 'Per CO', ''], // row 12
    ['Indirect Tools:', 'Course Exit Survey', 1, state.indirectWeight], // row 13 (D13 = 0.2)
    [], // row 14
    [{ value: 'Direct Tools:', bold: true }], // row 15
    [{ value: 'Target Range for End Semester and Internal Tests', bold: true }], // row 16
    ['For Internal test the threshold is:', `${isaThresh}% of the marks`, isaThresh], // row 17 (C17 = isaThresh)
    [
      { value: 'Percentage of Students Above Threshold', bold: true },
      { value: 'Level', bold: true },
      { value: 'Attainment Score', bold: true },
      { value: 'Cut-off Min (%)', bold: true }
    ], // row 18
    [`>= ${report.isaBands.level3Min} %`, 'High (H)', 3, report.isaBands.level3Min], // row 19 (D19)
    [
      `${report.isaBands.level2Min} to < ${report.isaBands.level3Min} %`,
      'Medium (M)',
      2,
      report.isaBands.level2Min
    ], // row 20 (D20)
    [
      `${report.isaBands.level1Min} to < ${report.isaBands.level2Min} %`,
      'Low (L)',
      1,
      report.isaBands.level1Min
    ], // row 21 (D21)
    [`< ${report.isaBands.level1Min} %`, 'Not Attained (NA)', 0, 0], // row 22
    [], // row 23
    [{ value: 'Target Range for Tutorials/Assignments/Practical/ Gap Analysis', bold: true }], // row 24
    ['For assignment the threshold is:', `${assignThresh}% of the marks`, assignThresh], // row 25 (C25 = assignThresh)
    [
      { value: 'Percentage of Students Above Threshold', bold: true },
      { value: 'Level', bold: true },
      { value: 'Attainment Score', bold: true },
      { value: 'Cut-off Min (%)', bold: true }
    ], // row 26
    [`>= ${report.assignmentBands.level3Min} %`, 'High (H)', 3, report.assignmentBands.level3Min], // row 27 (D27)
    [
      `${report.assignmentBands.level2Min} to < ${report.assignmentBands.level3Min} %`,
      'Medium (M)',
      2,
      report.assignmentBands.level2Min
    ], // row 28 (D28)
    [
      `${report.assignmentBands.level1Min} to < ${report.assignmentBands.level2Min} %`,
      'Low (L)',
      1,
      report.assignmentBands.level1Min
    ], // row 29 (D29)
    [`< ${report.assignmentBands.level1Min} %`, 'Not Attained (NA)', 0, 0], // row 30
    [], // row 31
    [{ value: 'INDIRECT TOOLS: - Course Exit Survey (CES)', bold: true }], // row 32
    ['The 3 options to be given are Disagree, Agree and Strongly Agree'], // row 33
    [
      { value: 'Percentage Students Above Threshold', bold: true },
      { value: 'Outcome of the survey', bold: true },
      { value: 'Level', bold: true },
      { value: 'Attainment Score', bold: true },
      { value: 'Cut-off Min (%)', bold: true }
    ], // row 34
    [
      `>= ${FIXED_SURVEY_BANDS.level3Min} %`,
      'Consider Agree and Strongly Agree',
      'High (H)',
      3,
      FIXED_SURVEY_BANDS.level3Min
    ], // row 35 (E35)
    [
      `${FIXED_SURVEY_BANDS.level2Min} to < ${FIXED_SURVEY_BANDS.level3Min} %`,
      '',
      'Medium (M)',
      2,
      FIXED_SURVEY_BANDS.level2Min
    ], // row 36 (E36)
    [
      `> ${FIXED_SURVEY_BANDS.level1Min} to < ${FIXED_SURVEY_BANDS.level2Min} %`,
      '',
      'Low (L)',
      1,
      FIXED_SURVEY_BANDS.level1Min
    ], // row 37 (E37)
    [`<= ${FIXED_SURVEY_BANDS.level1Min} %`, '', 'Not Attained (NA)', 0, 0], // row 38
    [],
    [{ value: `Instructor In-Charge: ${ctx.instructor || '________________'}`, bold: true }]
  ]

  return { name: 'Attainment levels', rows }
}

function buildToolSheet(params: {
  sheetName: string
  examLabel: string
  threshCell: string
  l3Cell: string
  l2Cell: string
  l1Cell: string
  ctx: Phase3CoursePlanContext
  state: Phase3PersistedState
  tests: Phase3PersistedState['isaTests']
  results: AttainmentReport['isaResults']
}): { sheet: SheetData; coLevelCellMap: Record<string, string> } {
  const { sheetName, examLabel, threshCell, l3Cell, l2Cell, l1Cell, ctx, state, tests, results } =
    params
  const coCodes = ctx.cos.map((c) => c.co_code)

  const headerRows = buildHeaderRows(ctx, `${examLabel} CO Attainment`, `Examination : ${examLabel}`) // rows 1..9

  // Build test column layout: SrNo (0), RollNo (1), Name (2), then per test: Qs + Total
  const testTitleRow: SheetRow = ['', '', '']
  const marksRow: SheetRow = ['', '', 'Marks']
  const coRow: SheetRow = ['', '', 'CO']
  const colHeaderRow: SheetRow = [
    { value: 'SrNo', bold: true },
    { value: 'RollNo', bold: true },
    { value: 'Name', bold: true }
  ]

  let cursor = 3
  const qColMap = new Map<string, number>()
  const qColsByCo = new Map<string, number[]>()
  for (const co of coCodes) qColsByCo.set(co, [])
  const testRanges: Array<{ testId: string; startCol: number; endCol: number; totalCol: number }> = []

  for (const test of tests) {
    const startCol = cursor
    test.questions.forEach((q, qIdx) => {
      testTitleRow.push(qIdx === 0 ? `${test.name} Marks` : '')
      marksRow.push(q.maxMarks)
      coRow.push(q.coCode)
      colHeaderRow.push({ value: q.label, bold: true })
      qColMap.set(`${test.id}::${q.id}`, cursor)
      if (q.coCode && qColsByCo.has(q.coCode)) {
        qColsByCo.get(q.coCode)!.push(cursor)
      }
      cursor++
    })
    const endCol = cursor - 1
    const totalCol = cursor
    testTitleRow.push('')
    marksRow.push('')
    coRow.push('')
    colHeaderRow.push({ value: 'Total', bold: true })
    testRanges.push({ testId: test.id, startCol, endCol, totalCol })
    cursor++
  }

  // Per-CO Marks Obtained & Attained (1/0) columns
  const coMarksColMap = new Map<string, number>()
  const coAttColMap = new Map<string, number>()

  coCodes.forEach((co, idx) => {
    const cIdx = cursor + idx
    coMarksColMap.set(co, cIdx)
    const taggedCols = qColsByCo.get(co) || []
    testTitleRow.push(idx === 0 ? 'Threshold marks in each CO' : '')
    marksRow.push(
      taggedCols.length > 0
        ? {
            value: results.find((r) => r.coCode === co)?.thresholdMarks ?? 0,
            formula: `ROUND(SUM(${taggedCols.map((c) => cellRef(11, c)).join(',')})*'Attainment levels'!${threshCell}/100,3)`
          }
        : 0
    )
    coRow.push(idx === 0 ? 'Marks obtained in each CO' : '')
    colHeaderRow.push({ value: co, bold: true })
  })
  cursor += coCodes.length

  coCodes.forEach((co, idx) => {
    const cIdx = cursor + idx
    coAttColMap.set(co, cIdx)
    testTitleRow.push(idx === 0 ? 'note: 1- Attained, 0- Not Attained' : '')
    marksRow.push('')
    coRow.push('')
    colHeaderRow.push({ value: co, bold: true })
  })

  // Row 10 = testTitleRow, Row 11 = marksRow, Row 12 = coRow, Row 13 = colHeaderRow
  const studentStartRow = 14
  const studentRows: SheetRow[] = state.students.map((s, sIdx) => {
    const rNum = studentStartRow + sIdx
    const row: SheetRow = [sIdx + 1, s.rollNo, s.name]

    for (const test of tests) {
      const tr = testRanges.find((x) => x.testId === test.id)!
      let testAb = false
      let testSum = 0
      for (const q of test.questions) {
        const raw = (test.marks[s.rollNo]?.[q.id] ?? '').trim()
        if (raw.toUpperCase() === 'AB') {
          testAb = true
          row.push('AB')
        } else if (raw !== '' && Number.isFinite(Number(raw))) {
          const num = Number(raw)
          testSum += num
          row.push(num)
        } else {
          row.push('')
        }
      }
      const qRange = `${cellRef(rNum, tr.startCol)}:${cellRef(rNum, tr.endCol)}`
      row.push({
        value: testAb ? 'AB' : Math.round(testSum * 100) / 100,
        formula:
          test.questions.length > 0
            ? `IF(COUNTIF(${qRange},"AB")>0,"AB",SUM(${qRange}))`
            : '0'
      })
    }

    // Per-CO Marks Obtained
    for (const co of coCodes) {
      const taggedCols = qColsByCo.get(co) || []
      if (taggedCols.length === 0) {
        row.push(0)
      } else {
        const refs = taggedCols.map((c) => cellRef(rNum, c))
        const abCond = refs.map((r) => `${r}="AB"`).join(',')
        let isAb = false
        let sumVal = 0
        for (const test of tests) {
          for (const q of test.questions.filter((item) => item.coCode === co)) {
            const raw = (test.marks[s.rollNo]?.[q.id] ?? '').trim()
            if (raw.toUpperCase() === 'AB') isAb = true
            else if (raw !== '' && Number.isFinite(Number(raw))) sumVal += Number(raw)
          }
        }
        row.push({
          value: isAb ? 'AB' : Math.round(sumVal * 100) / 100,
          formula: `IF(OR(${abCond}),"AB",SUM(${refs.join(',')}))`
        })
      }
    }

    // Per-CO Attained (1 / 0)
    for (const co of coCodes) {
      const mCol = coMarksColMap.get(co)!
      const mRef = cellRef(rNum, mCol)
      const threshRef = `$${colLetter(mCol)}$11`
      const res = results.find((r) => r.coCode === co)
      const totalMax = res?.totalMarks ?? 0
      if (totalMax === 0) {
        row.push('')
      } else {
        let isAb = false
        let sumVal = 0
        for (const test of tests) {
          for (const q of test.questions.filter((item) => item.coCode === co)) {
            const raw = (test.marks[s.rollNo]?.[q.id] ?? '').trim()
            if (raw.toUpperCase() === 'AB') isAb = true
            else if (raw !== '' && Number.isFinite(Number(raw))) sumVal += Number(raw)
          }
        }
        const threshVal = res?.thresholdMarks ?? 0
        row.push({
          value: isAb ? '' : sumVal >= threshVal ? 1 : 0,
          formula: `IF(${mRef}="AB","",IF(${mRef}>=${threshRef},1,0))`
        })
      }
    }

    return row
  })

  const studentEndRow = studentStartRow + Math.max(0, state.students.length - 1)
  const summaryStartRow = studentEndRow + 2
  const coLevelCellMap: Record<string, string> = {}

  // Bottom summary block matching the reference workbook
  const rHeader: SheetRow = [{ value: 'CO Attainment %', bold: true }]
  const rAchieved: SheetRow = [{ value: 'No of students achieved CO (n)', bold: true }]
  const rCounted: SheetRow = [{ value: 'No of students in class (N)', bold: true }]
  const rPct: SheetRow = [{ value: 'CO Attainment(n/N) %', bold: true }]
  const rLevel: SheetRow = [{ value: 'CO attainment level', bold: true }]

  results.forEach((res, idx) => {
    const colIdx = 2 + idx
    const colL = colLetter(colIdx)
    const attCol = coAttColMap.get(res.coCode)!
    const attRange =
      state.students.length > 0
        ? `${cellRef(studentStartRow, attCol)}:${cellRef(studentEndRow, attCol)}`
        : ''

    const nRow = summaryStartRow + 1
    const bigNRow = summaryStartRow + 2
    const pctRow = summaryStartRow + 3
    const lvlRow = summaryStartRow + 4
    coLevelCellMap[res.coCode] = `${colL}${lvlRow}`

    rHeader[colIdx] = { value: res.coCode, bold: true }
    rAchieved[colIdx] = {
      value: res.nAttained,
      formula: attRange ? `COUNTIF(${attRange},1)` : '0'
    }
    rCounted[colIdx] = {
      value: res.N,
      formula: attRange ? `COUNT(${attRange})` : '0'
    }
    rPct[colIdx] = {
      value: res.attainmentPct,
      formula: `IF(${colL}${bigNRow}>0,ROUND(${colL}${nRow}/${colL}${bigNRow}*100,1),0)`
    }
    rLevel[colIdx] = {
      value: res.level,
      bold: true,
      formula:
        res.totalMarks > 0
          ? `IF(${colL}${bigNRow}=0,0,IF(${colL}${pctRow}>='Attainment levels'!${l3Cell},3,IF(${colL}${pctRow}>='Attainment levels'!${l2Cell},2,IF(${colL}${pctRow}>='Attainment levels'!${l1Cell},1,0))))`
          : '0'
    }
  })

  return {
    sheet: {
      name: sheetName,
      rows: [
        ...headerRows,
        testTitleRow,
        marksRow,
        coRow,
        colHeaderRow,
        ...studentRows,
        [],
        rHeader,
        rAchieved,
        rCounted,
        rPct,
        rLevel,
        [],
        [{ value: `Instructor In-Charge: ${ctx.instructor || '________________'}`, bold: true }]
      ]
    },
    coLevelCellMap
  }
}

function buildSurveySheet(
  ctx: Phase3CoursePlanContext,
  state: Phase3PersistedState,
  report: AttainmentReport
): { sheet: SheetData; surveyLevelCellMap: Record<string, string> } {
  const coCodes = ctx.cos.map((c) => c.co_code)
  const headerRows = buildHeaderRows(ctx, 'Course Exit Survey Attainment') // rows 1..8

  const coToColIdx = new Map<string, number>()
  for (const [colStr, coCode] of Object.entries(state.surveyColumnToCoMap)) {
    if (coCode && !coToColIdx.has(coCode)) {
      coToColIdx.set(coCode, Number(colStr))
    }
  }

  const tableHeader: SheetRow = [{ value: 'Sr. No', bold: true }]
  coCodes.forEach((_, idx) => tableHeader.push({ value: `Q${idx + 1}`, bold: true }))

  const responseStartRow = 10
  const surveyRows = state.survey?.rows || []
  const dataRows: SheetRow[] = surveyRows.map((r, idx) => {
    const row: SheetRow = [idx + 1]
    coCodes.forEach((co) => {
      const srcCol = coToColIdx.get(co)
      row.push(srcCol !== undefined ? r[srcCol] || '' : '')
    })
    return row
  })

  const responseEndRow = responseStartRow + Math.max(0, surveyRows.length - 1)
  const summaryStartRow = responseEndRow + 2
  const surveyLevelCellMap: Record<string, string> = {}

  const rCo: SheetRow = [{ value: 'CO', bold: true }]
  const rAgree: SheetRow = [{ value: 'Count of Agree', bold: true }]
  const rSA: SheetRow = [{ value: 'Count of Strongly Agree', bold: true }]
  const rTotal: SheetRow = [{ value: 'Total', bold: true }]
  const rStudents: SheetRow = [{ value: 'Total No of Students', bold: true }]
  const rPct: SheetRow = [{ value: 'Percentage of students', bold: true }]
  const rLvl: SheetRow = [{ value: 'Attainment Level', bold: true }]

  const surveySummaries = state.survey
    ? computeSurveyCoSummaries(state.survey, state.surveyColumnToCoMap, coCodes)
    : null

  report.surveyResults.forEach((res, idx) => {
    const colIdx = 1 + idx
    const colL = colLetter(colIdx)
    const colRange =
      surveyRows.length > 0
        ? `${cellRef(responseStartRow, colIdx)}:${cellRef(responseEndRow, colIdx)}`
        : ''

    const sumInfo = surveySummaries?.[res.coCode]
    const agreeRow = summaryStartRow + 1
    const saRow = summaryStartRow + 2
    const totRow = summaryStartRow + 3
    const nRow = summaryStartRow + 4
    const pctRow = summaryStartRow + 5
    const lvlRow = summaryStartRow + 6
    surveyLevelCellMap[res.coCode] = `${colL}${lvlRow}`

    rCo[colIdx] = { value: res.coCode, bold: true }
    rAgree[colIdx] = {
      value: sumInfo?.agreeCount ?? 0,
      formula: colRange ? `COUNTIF(${colRange},"Agree")` : '0'
    }
    rSA[colIdx] = {
      value: sumInfo?.stronglyAgreeCount ?? 0,
      formula: colRange ? `COUNTIF(${colRange},"Strongly Agree")` : '0'
    }
    rTotal[colIdx] = {
      value: res.agreePlusStronglyAgree,
      formula: `${colL}${agreeRow}+${colL}${saRow}`
    }
    rStudents[colIdx] = {
      value: res.respondents,
      formula: colRange
        ? `COUNTIF(${colRange},"Disagree")+${colL}${agreeRow}+${colL}${saRow}`
        : '0'
    }
    rPct[colIdx] = {
      value: res.attainmentPct,
      formula: `IF(${colL}${nRow}>0,ROUND(${colL}${totRow}/${colL}${nRow}*100,1),0)`
    }
    rLvl[colIdx] = {
      value: res.level,
      bold: true,
      formula: `IF(${colL}${nRow}=0,0,IF(${colL}${pctRow}>='Attainment levels'!$E$35,3,IF(${colL}${pctRow}>='Attainment levels'!$E$36,2,IF(${colL}${pctRow}>'Attainment levels'!$E$37,1,0))))`
    }
  })

  return {
    sheet: {
      name: 'Course Exit Survey',
      rows: [
        ...headerRows,
        tableHeader,
        ...dataRows,
        [],
        rCo,
        rAgree,
        rSA,
        rTotal,
        rStudents,
        rPct,
        rLvl,
        [],
        [{ value: `Instructor In-Charge: ${ctx.instructor || '________________'}`, bold: true }]
      ]
    },
    surveyLevelCellMap
  }
}

function buildCoAttainmentSheet(params: {
  ctx: Phase3CoursePlanContext
  report: AttainmentReport
  isaLevelCellMap: Record<string, string>
  assignLevelCellMap: Record<string, string>
  surveyLevelCellMap: Record<string, string>
}): { sheet: SheetData; coAttainCellMap: Record<string, string> } {
  const { ctx, report, isaLevelCellMap, assignLevelCellMap, surveyLevelCellMap } = params
  const headerRows = buildHeaderRows(ctx, 'Overall CO Attainment') // rows 1..8
  const coAttainCellMap: Record<string, string> = {}

  const h1: SheetRow = [
    { value: 'CO', bold: true },
    '',
    { value: 'DIRECT (80%)', bold: true },
    '',
    '',
    { value: 'INDIRECT (20%)', bold: true }
  ]
  const h2: SheetRow = [
    '',
    '',
    { value: 'Internal Test', bold: true },
    { value: 'Assignment', bold: true },
    { value: 'End sem exam', bold: true },
    { value: 'Course exit survey', bold: true }
  ]

  const rows: SheetRow[] = [...headerRows, h1, h2]
  let currentRow = 11

  for (const row of report.coRows) {
    const wRow = currentRow
    const lRow = currentRow + 1
    const aRow = currentRow + 2
    coAttainCellMap[row.coCode] = `C${aRow}`

    rows.push([
      { value: row.coCode, bold: true },
      'Weightage',
      row.weights.isa,
      row.weights.assignment,
      row.weights.endSem,
      0.2
    ])
    rows.push([
      '',
      'Level (3/2/1)',
      { value: row.isaLevel, formula: `'Internal test'!${isaLevelCellMap[row.coCode]}` },
      { value: row.assignmentLevel, formula: `'Assignment'!${assignLevelCellMap[row.coCode]}` },
      row.endSemLevel,
      { value: row.surveyLevel, formula: `'Course Exit Survey'!${surveyLevelCellMap[row.coCode]}` }
    ])
    rows.push([
      '',
      { value: 'Attainment', bold: true },
      {
        value: row.overallAttainment,
        bold: true,
        formula: `ROUND('Attainment levels'!$D$10*(C${wRow}*C${lRow}+D${wRow}*D${lRow}+E${wRow}*E${lRow})+'Attainment levels'!$D$13*F${lRow},3)`
      }
    ])
    currentRow += 3
  }

  rows.push([], [{ value: `Instructor In-Charge: ${ctx.instructor || '________________'}`, bold: true }])

  return {
    sheet: { name: 'CO attainment', rows },
    coAttainCellMap
  }
}

function buildPoAttainmentSheet(params: {
  ctx: Phase3CoursePlanContext
  report: AttainmentReport
  coAttainCellMap: Record<string, string>
}): SheetData {
  const { ctx, report, coAttainCellMap } = params
  const poCodes = report.poTable.poCodes
  const headerRows = buildHeaderRows(ctx, 'PO Attainment') // rows 1..8

  const notes: SheetRow[] = [
    [{ value: 'Table from course plan', bold: true }],
    ['• Number 3 indicates weightage given to the course outcome i.e. 100% to respective PO'],
    ['• Number 2 indicates weightage given to the course outcome i.e. 67% to respective PO'],
    ['• Number 1 indicates weightage given to the course outcome i.e. 33% to respective PO'],
    []
  ] // rows 9..13

  // Matrix starts at row 14
  const matrixHeader: SheetRow = [
    { value: "CO's", bold: true },
    '',
    ...poCodes.map((po) => ({ value: po, bold: true }))
  ]
  const matrixStartRow = 15
  const matrixRows: SheetRow[] = ctx.cos.map((co) => [
    { value: co.co_code, bold: true },
    '',
    ...poCodes.map((po) => ctx.matrix[co.co_code]?.[po] ?? 0)
  ])
  const matrixEndRow = matrixStartRow + Math.max(0, ctx.cos.length - 1)
  const relSumRow: SheetRow = [
    { value: 'Relative sum', bold: true },
    '',
    ...poCodes.map((po, pIdx) => {
      const col = 2 + pIdx
      const sumVal = ctx.cos.reduce((s, co) => s + (ctx.matrix[co.co_code]?.[po] ?? 0), 0)
      return {
        value: sumVal,
        bold: true,
        formula:
          ctx.cos.length > 0
            ? `SUM(${cellRef(matrixStartRow, col)}:${cellRef(matrixEndRow, col)})`
            : '0'
      }
    })
  ]
  const relSumRowNum = matrixEndRow + 1

  // PO Attainment table starts at relSumRowNum + 2
  const poHeaderRowNum = relSumRowNum + 2
  const poStartRow = poHeaderRowNum + 1
  const poHeader: SheetRow = [
    { value: "CO's", bold: true },
    { value: 'Attainment level', bold: true },
    ...poCodes.map((po) => ({ value: po, bold: true }))
  ]

  const poRows: SheetRow[] = report.poTable.rows.map((r, idx) => {
    const mRow = matrixStartRow + idx
    const coAttRef = `'CO attainment'!${coAttainCellMap[r.coCode]}`
    const coAttVal = report.coRows.find((c) => c.coCode === r.coCode)?.overallAttainment ?? 0
    return [
      { value: r.coCode, bold: true },
      { value: coAttVal, formula: coAttRef },
      ...poCodes.map((po, pIdx) => {
        const mRef = cellRef(mRow, 2 + pIdx)
        const attRef = `B${poStartRow + idx}`
        return {
          value: r.values[po] ?? 0,
          formula: `IF(${mRef}>0,ROUND(${mRef}*${attRef}/3,3),0)`
        }
      })
    ]
  })

  const poEndRow = poStartRow + Math.max(0, report.poTable.rows.length - 1)
  const sumRow: SheetRow = [
    { value: 'Sum', bold: true },
    '',
    ...poCodes.map((po, pIdx) => {
      const col = 2 + pIdx
      const sumVal = report.poTable.rows.reduce((s, r) => s + (r.values[po] ?? 0), 0)
      return {
        value: Math.round(sumVal * 1000) / 1000,
        bold: true,
        formula:
          report.poTable.rows.length > 0
            ? `SUM(${cellRef(poStartRow, col)}:${cellRef(poEndRow, col)})`
            : '0'
      }
    })
  ]

  const ratioRow: SheetRow = [
    { value: 'Ratio', bold: true },
    '',
    ...poCodes.map((po, pIdx) => {
      const col = 2 + pIdx
      const relRef = cellRef(relSumRowNum, col)
      const pRange = `${cellRef(poStartRow, col)}:${cellRef(poEndRow, col)}`
      return {
        value: report.poTable.ratios[po] ?? 0,
        bold: true,
        formula:
          report.poTable.rows.length > 0
            ? `IF(${relRef}>0,ROUND(MAX(${pRange})*SUM(${pRange})/${relRef},3),0)`
            : '0'
      }
    })
  ]

  return {
    name: 'PO Attainment',
    rows: [
      ...headerRows,
      ...notes,
      matrixHeader,
      ...matrixRows,
      relSumRow,
      [],
      poHeader,
      ...poRows,
      sumRow,
      ratioRow,
      [],
      [
        { value: `Instructor In-Charge: ${ctx.instructor || '________________'}`, bold: true },
        '',
        '',
        { value: 'Head of Department', bold: true }
      ]
    ]
  }
}

function buildGapAnalysisSheet(params: {
  ctx: Phase3CoursePlanContext
  state: Phase3PersistedState
  report: AttainmentReport
}): SheetData {
  const { ctx, state, report } = params
  const headerRows = buildHeaderRows(ctx, 'CO Gap Analysis')
  const gap = computeGapAnalysis(report, state.targetCoAttainment, state)

  if (!gap.enabled || gap.target === null) {
    return {
      name: 'Gap analysis',
      rows: [
        ...headerRows,
        [{ value: 'Target CO Attainment Level', bold: true }, 'Not set'],
        ['Enter a Target CO attainment level (0 to 3) in Step 1 (Setup) to run Gap Analysis.'],
        [],
        [{ value: `Instructor In-Charge: ${ctx.instructor || '________________'}`, bold: true }]
      ]
    }
  }

  const tableHeader: SheetRow = [
    { value: 'CO', bold: true },
    { value: 'CO Attainment', bold: true },
    { value: 'Target', bold: true },
    { value: 'Status', bold: true },
    { value: 'Difference', bold: true },
    { value: 'ISA Lvl (Wt)', bold: true },
    { value: 'ISA n/N (%)', bold: true },
    { value: 'ISA to Next Lvl', bold: true },
    { value: 'Assign Lvl (Wt)', bold: true },
    { value: 'Assign n/N (%)', bold: true },
    { value: 'Assign to Next Lvl', bold: true },
    { value: 'End-sem Lvl (Wt)', bold: true },
    { value: 'Survey Lvl (Wt)', bold: true },
    { value: 'Weakest Contributor', bold: true }
  ]

  const gapTableRows: SheetRow[] = gap.rows.map((r) => [
    { value: r.coCode, bold: true },
    r.coAttainment,
    r.target,
    r.status,
    r.difference,
    `${r.isa.level} (${r.isa.weight})`,
    `${r.isa.n}/${r.isa.N} (${r.isa.attainmentPct}%)`,
    r.isa.distanceToNextLevel !== null ? `+${r.isa.distanceToNextLevel}%` : 'Max (L3)',
    `${r.assignment.level} (${r.assignment.weight})`,
    `${r.assignment.n}/${r.assignment.N} (${r.assignment.attainmentPct}%)`,
    r.assignment.distanceToNextLevel !== null ? `+${r.assignment.distanceToNextLevel}%` : 'Max (L3)',
    `${r.endSem.level} (${r.endSem.weight})`,
    `${r.survey.level} (${r.survey.weight})`,
    r.weakestContributor ? `${r.weakestContributor.name} (L${r.weakestContributor.level})` : '—'
  ])

  const actionRows: SheetRow[] = []
  const gapOnlyRows = gap.rows.filter((r) => r.status === 'Gap')
  if (gapOnlyRows.length === 0) {
    actionRows.push([{ value: 'All COs meet the target CO attainment level.', bold: true }])
  } else {
    actionRows.push(
      [{ value: 'Action Plan for Gap COs', bold: true }],
      [
        { value: 'CO', bold: true },
        { value: 'Reason for the gap', bold: true },
        { value: 'Corrective action taken', bold: true },
        { value: 'Expected improvement', bold: true }
      ]
    )
    for (const r of gapOnlyRows) {
      const plan = state.gapActionPlans[r.coCode]
      actionRows.push([
        { value: r.coCode, bold: true },
        plan?.reason ?? r.defaultReason,
        plan?.correctiveAction ?? '',
        plan?.expectedImprovement ?? ''
      ])
    }
  }

  return {
    name: 'Gap analysis',
    rows: [
      ...headerRows,
      [{ value: 'Target CO Attainment Level', bold: true }, gap.target],
      [],
      tableHeader,
      ...gapTableRows,
      [],
      ...actionRows,
      [],
      [{ value: `Instructor In-Charge: ${ctx.instructor || '________________'}`, bold: true }]
    ]
  }
}

function serializeWorksheetXml(sheet: SheetData): string {
  const rowXmlParts: string[] = []
  sheet.rows.forEach((row, rIdx) => {
    const rowNum = rIdx + 1
    const cellParts: string[] = []
    row.forEach((rawCell, cIdx) => {
      if (rawCell === null || rawCell === undefined) return
      const ref = cellRef(rowNum, cIdx)
      const spec: CellSpec =
        typeof rawCell === 'object' && 'value' in rawCell ? rawCell : { value: rawCell }
      const styleAttr = spec.bold ? ' s="1"' : ''

      if (spec.formula) {
        const val = spec.value
        const isStr = typeof val === 'string'
        const tAttr = isStr ? ' t="str"' : ''
        const vXml = val === '' ? '' : `<v>${escapeXml(String(val))}</v>`
        cellParts.push(
          `<c r="${ref}"${styleAttr}${tAttr}><f>${escapeXml(spec.formula)}</f>${vXml}</c>`
        )
      } else if (typeof spec.value === 'number' && Number.isFinite(spec.value)) {
        cellParts.push(`<c r="${ref}"${styleAttr}><v>${spec.value}</v></c>`)
      } else {
        const txt = String(spec.value)
        if (txt === '') return
        cellParts.push(
          `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(txt)}</t></is></c>`
        )
      }
    })
    if (cellParts.length > 0) {
      rowXmlParts.push(`<row r="${rowNum}">${cellParts.join('')}</row>`)
    }
  })

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowXmlParts.join('')}</sheetData>
</worksheet>`
}

export function exportAttainmentWorkbookXlsx(
  ctx: Phase3CoursePlanContext,
  state: Phase3PersistedState
): Uint8Array {
  const report = computeFullAttainmentReport(ctx, state)

  const sheet1 = buildAttainmentLevelsSheet(ctx, state, report)
  const { sheet: sheet2, coLevelCellMap: isaLevelCellMap } = buildToolSheet({
    sheetName: 'Internal test',
    examLabel: 'Internal Test',
    threshCell: '$C$17',
    l3Cell: '$D$19',
    l2Cell: '$D$20',
    l1Cell: '$D$21',
    ctx,
    state,
    tests: state.isaTests,
    results: report.isaResults
  })
  const { sheet: sheet3, coLevelCellMap: assignLevelCellMap } = buildToolSheet({
    sheetName: 'Assignment',
    examLabel: 'Assignment',
    threshCell: '$C$25',
    l3Cell: '$D$27',
    l2Cell: '$D$28',
    l1Cell: '$D$29',
    ctx,
    state,
    tests: state.assignmentTests,
    results: report.assignmentResults
  })
  const { sheet: sheet4, surveyLevelCellMap } = buildSurveySheet(ctx, state, report)
  const { sheet: sheet5, coAttainCellMap } = buildCoAttainmentSheet({
    ctx,
    report,
    isaLevelCellMap,
    assignLevelCellMap,
    surveyLevelCellMap
  })
  const sheet6 = buildPoAttainmentSheet({ ctx, report, coAttainCellMap })
  const sheet7 = buildGapAnalysisSheet({ ctx, state, report })

  const sheets = [sheet1, sheet2, sheet3, sheet4, sheet5, sheet6, sheet7]
  const zip = new PizZip()

  const contentTypesOverrides = sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('')

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${contentTypesOverrides}
</Types>`
  )

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  )

  const wbSheetsXml = sheets
    .map(
      (s, i) =>
        `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
    )
    .join('')

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <calcPr calcOnSave="1" fullCalcOnLoad="1"/>
  <sheets>${wbSheetsXml}</sheets>
</workbook>`
  )

  const wbRelsXml = sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('')

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRelsXml}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  )

  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`
  )

  sheets.forEach((sheet, idx) => {
    zip.file(`xl/worksheets/sheet${idx + 1}.xml`, serializeWorksheetXml(sheet))
  })

  return zip.generate({ type: 'uint8array' })
}
