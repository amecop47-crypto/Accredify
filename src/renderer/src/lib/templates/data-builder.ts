import type {
  CoPoMappingCell,
  CourseOutcome,
  CourseRecord,
  ExtractedCourseDetails,
  LabExperiment,
  LecturePlanRow,
  MatrixAverageMode,
  POItem,
  PSOItem,
  PerformanceIndicator
} from '@shared/types'
import {
  formatCoCodeForCourse,
  normalizeAssessmentToolsCoText,
  normalizeCourseOutcomes,
  normalizeMappingsWithCourseCode,
  remapCoPiMapKeys,
  replaceGenericCoTokensInText,
  stripPiMentionsFromJustification
} from '@shared/co-code-utils'
import {
  DEFAULT_COURSE_PLAN_INSTITUTION,
  DEFAULT_SYLLABUS_NOTE
} from '../course-plan-defaults'
import { formatProposedDate, toRomanUnitLabel } from '../scheduling/lecture-scheduler'
import {
  buildCoPiCompetencyRows,
  buildSelectedPiRows,
  enrichMappingsWithPis
} from '../co-pi-resolver'
import { loadPiCatalog } from '../co_po_calc'

export interface ComputedMatrixSummary {
  poCodes: string[]
  rows: Array<{
    co_code: string
    values: Record<string, string>
  }>
  averages: Record<string, string>
}

export function computeCoPoMatrixSummary(
  cos: Array<{ co_code: string }>,
  poList: POItem[],
  psoList: PSOItem[],
  mappings: CoPoMappingCell[],
  averageMode: MatrixAverageMode
): ComputedMatrixSummary {
  const poCodes = [...poList.map((p) => p.code), ...psoList.map((p) => p.code)]
  const lookup = new Map<string, number>()
  for (const m of mappings) {
    lookup.set(`${m.co_code}::${m.po_code}`, m.level)
  }

  const rows = cos.map((co) => {
    const values: Record<string, string> = {}
    for (const code of poCodes) {
      const level = lookup.get(`${co.co_code}::${code}`) ?? 0
      values[code] = level > 0 ? String(level) : '-'
    }
    return { co_code: co.co_code, values }
  })

  const averages: Record<string, string> = {}
  for (const code of poCodes) {
    const levels = cos.map((co) => lookup.get(`${co.co_code}::${code}`) ?? 0)
    const nonZero = levels.filter((lvl) => lvl > 0)
    if (nonZero.length === 0) {
      averages[code] = '-'
      continue
    }
    const denominator = averageMode === 'all_cos' ? Math.max(1, cos.length) : nonZero.length
    const sum = nonZero.reduce((acc, v) => acc + v, 0)
    averages[code] = (sum / denominator).toFixed(2)
  }

  return { poCodes, rows, averages }
}

export interface CourseFileRenderPayload {
  course: CourseRecord
  facultyName?: string
  details?: ExtractedCourseDetails
  poList?: POItem[]
  psoList?: PSOItem[]
  performanceIndicators?: PerformanceIndicator[]
  cos?: CourseOutcome[]
  mappings?: CoPoMappingCell[]
  averageMode?: MatrixAverageMode
  lectures?: LecturePlanRow[]
  labCos?: CourseOutcome[]
  labMappings?: CoPoMappingCell[]
  experiments?: LabExperiment[]
  practicalDivision?: string
  practicalInstructorName?: string
  practicalProgramLabel?: string
  practicalSessionPeriod?: string
  practicalCourseTitle?: string
  practicalCourseCode?: string
  practicalBatches?: Array<{
    batch: string
    line: string
  }>
  practicalScheduleRows?: Array<{
    sr_no: string
    proposed_week: string
    batch_label: string
    practical_conducted: string
  }>
}

/**
 * Normalizes every CO identifier and any generic "CO1"/"CO2" mentions across a CourseFileRenderPayload
 * into "<COMPACT_COURSE_CODE>.<N>" (e.g., "CMP-302" -> "CMP302.1").
 */
export function normalizeRenderPayloadCoCodes(
  payload: CourseFileRenderPayload
): CourseFileRenderPayload {
  const activeCode = payload.details?.course_code?.trim() || payload.course.course_code || ''
  const { cos: normalizedCos, renamedMap } = normalizeCourseOutcomes(
    activeCode,
    payload.cos ?? []
  )
  const cleanCos = normalizedCos.map((co) => ({
    ...co,
    description: replaceGenericCoTokensInText(activeCode, co.description)
  }))

  const { cos: normalizedLabCos, renamedMap: labRenamedMap } = normalizeCourseOutcomes(
    activeCode,
    payload.labCos ?? []
  )
  const cleanLabCos = normalizedLabCos.map((co) => ({
    ...co,
    description: replaceGenericCoTokensInText(activeCode, co.description)
  }))

  const cleanMappings = normalizeMappingsWithCourseCode(
    activeCode,
    payload.mappings ?? [],
    renamedMap
  )
  const cleanLabMappings = normalizeMappingsWithCourseCode(
    activeCode,
    payload.labMappings ?? [],
    labRenamedMap
  )

  const cleanDetails: ExtractedCourseDetails | undefined = payload.details
    ? {
        ...payload.details,
        prerequisites: replaceGenericCoTokensInText(
          activeCode,
          payload.details.prerequisites || ''
        ),
        syllabus_note: replaceGenericCoTokensInText(
          activeCode,
          payload.details.syllabus_note || ''
        ),
        objectives: (payload.details.objectives || [])
          .map((o) =>
            replaceGenericCoTokensInText(activeCode, o)
              .replace(/^\s*(?:\d+[.)]\s*|[-•]\s*)/, '')
              .trim()
          )
          .filter(Boolean),
        units: (payload.details.units || []).map((u) => ({
          ...u,
          title: replaceGenericCoTokensInText(activeCode, u.title),
          topics: (u.topics || []).map((t) => replaceGenericCoTokensInText(activeCode, t))
        })),
        assessment_tools: normalizeAssessmentToolsCoText(
          activeCode,
          payload.details.assessment_tools,
          renamedMap
        ),
        co_pi_map: remapCoPiMapKeys(payload.details.co_pi_map, renamedMap)
      }
    : undefined

  const cleanLectures = (payload.lectures ?? []).map((lec) => {
    const rawCo = (lec.co_code || '').trim()
    const normalizedCo =
      !rawCo || lec.is_event
        ? ''
        : /[,;/]|\s+/.test(rawCo)
          ? replaceGenericCoTokensInText(activeCode, rawCo)
          : replaceGenericCoTokensInText(
              activeCode,
              renamedMap.get(rawCo) ?? formatCoCodeForCourse(activeCode, rawCo)
            )
    return {
      ...lec,
      co_code: normalizedCo,
      topic: replaceGenericCoTokensInText(activeCode, lec.topic)
    }
  })

  const cleanExperiments = (payload.experiments ?? []).map((exp) => ({
    ...exp,
    title: replaceGenericCoTokensInText(activeCode, exp.title),
    aim: replaceGenericCoTokensInText(activeCode, exp.aim),
    expected_outcome: replaceGenericCoTokensInText(activeCode, exp.expected_outcome),
    co_codes: (exp.co_codes || []).map(
      (c) =>
        labRenamedMap.get(c) ??
        labRenamedMap.get(c.toUpperCase()) ??
        formatCoCodeForCourse(activeCode, c)
    )
  }))

  return {
    ...payload,
    details: cleanDetails,
    cos: cleanCos,
    mappings: cleanMappings,
    lectures: cleanLectures,
    labCos: cleanLabCos,
    labMappings: cleanLabMappings,
    experiments: cleanExperiments
  }
}

export function buildDocxTemplateContext(
  rawPayload: CourseFileRenderPayload
): Record<string, unknown> {
  const payload = normalizeRenderPayloadCoCodes(rawPayload)
  const {
    course,
    facultyName = '',
    details,
    poList = [],
    psoList = [],
    performanceIndicators = [],
    cos = [],
    mappings = [],
    averageMode = 'mapped_only',
    lectures = [],
    labCos = [],
    labMappings = [],
    experiments = []
  } = payload

  const theoryMatrix = computeCoPoMatrixSummary(cos, poList, psoList, mappings, averageMode)
  const labMatrix = computeCoPoMatrixSummary(labCos, poList, psoList, labMappings, averageMode)

  const formatMatrixRow = (
    coCode: string,
    values: Record<string, string>
  ): Record<string, string> => {
    const row: Record<string, string> = { co_code: coCode }
    for (let i = 1; i <= 12; i++) {
      const key = `PO${i}`
      const val = values[key]
      row[`po${i}`] = val && val !== '-' ? val : ''
    }
    for (let i = 1; i <= 5; i++) {
      const key = `PSO${i}`
      const val = values[key]
      row[`pso${i}`] = val && val !== '-' ? val : ''
    }
    return row
  }

  const coPoMatrixRows = theoryMatrix.rows.map((r) => formatMatrixRow(r.co_code, r.values))
  const labMatrixRows = labMatrix.rows.map((r) => formatMatrixRow(r.co_code, r.values))

  const avgRow = formatMatrixRow('Avg', theoryMatrix.averages)
  const labAvgRow = formatMatrixRow('Avg', labMatrix.averages)

  const poLookup = new Map<string, string>()
  for (const p of [...poList, ...psoList]) {
    poLookup.set(p.code, p.title || '')
  }

  const enrichedMappings = enrichMappingsWithPis({
    cos,
    mappings,
    piList: performanceIndicators,
    existingCoPiMap: details?.co_pi_map
  })
  const selectedPis = buildSelectedPiRows(enrichedMappings, performanceIndicators)
  const coPiMappings = buildCoPiCompetencyRows({
    cos,
    poList,
    psoList,
    mappings: enrichedMappings,
    piList: performanceIndicators
  })

  return {
    course_code: details?.course_code || course.course_code,
    course_title: details?.course_title || course.course_title,
    semester: course.semester,
    academic_year: course.academic_year,
    program: course.program,
    program_label:
      details?.program_label ||
      [course.program, course.semester ? `[${course.semester}]` : ''].filter(Boolean).join(' '),
    department: course.department,
    institution_name: details?.institution_name || DEFAULT_COURSE_PLAN_INSTITUTION,
    doc_version_code: 'DBCE/2018-2019/Ver1.1',
    session_period: details?.session_period || course.academic_year,
    syllabus_note: details?.syllabus_note || DEFAULT_SYLLABUS_NOTE,
    hod_label: details?.hod_label || 'Head of Department',
    faculty_name: details?.instructor_name || facultyName,
    instructor_name: details?.instructor_name || facultyName,
    credits: details?.credits || '',
    contact_hours: details?.contact_hours || '',
    prerequisites: details?.prerequisites || '',
    ...(() => {
      const cleanObjectives = (details?.objectives || [])
        .map((o) => o.replace(/^\s*(?:\d+[.)]\s*|[-•]\s*)/, '').trim())
        .filter(Boolean)
      return {
        objectives_text: cleanObjectives.map((o, i) => `${i + 1}. ${o}`).join('\n'),
        objectives: cleanObjectives.map((text, i) => ({
          number: i + 1,
          text,
          line: `${i + 1}. ${text}`
        }))
      }
    })(),
    units: (details?.units || []).map((u) => ({
      unit_number: u.unit_number,
      title: u.title,
      hours: u.hours,
      topics_text: u.topics.join('; ')
    })),
    textbooks_text: (details?.textbooks || []).map((t, i) => `T${i + 1}. ${t}`).join('\n'),
    references_text: (details?.references || []).map((r, i) => `R${i + 1}. ${r}`).join('\n'),
    textbooks: (details?.textbooks || []).map((title, i) => ({ code: `T${i + 1}`, title })),
    references: (details?.references || []).map((title, i) => ({ code: `R${i + 1}`, title })),
    recommended_reading: (details?.recommended_reading || []).map((row, idx) => ({
      sr_no: row.sr_no || idx + 1,
      title: row.title,
      authors: row.authors,
      edition: row.edition,
      unit_module: row.unit_module,
      topic: row.topic
    })),
    assessment_tools: (details?.assessment_tools || []).map((row) => ({
      tool_name: row.tool_name,
      co_codes: row.co_codes,
      units: row.units,
      dissemination_week: row.dissemination_week,
      submission_week: row.submission_week
    })),
    rubrics: (details?.rubrics || []).map((row) => ({
      marks_label: row.marks_label,
      timeline_involvement: row.timeline_involvement,
      structure_presentation: row.structure_presentation,
      contents_understanding: row.contents_understanding
    })),
    pos: poList,
    psos: psoList,
    performance_indicators: performanceIndicators,
    selected_pis: selectedPis.map((pi) => ({
      code: pi.code,
      po_code: pi.po_code,
      description: pi.description
    })),
    co_pi_mappings: coPiMappings.map((row) => ({
      co_code: row.co_code,
      po_code: row.po_code,
      competency: row.competency,
      pi_codes: row.pi_codes_text
    })),
    cos: cos.map((c) => ({
      co_code: c.co_code,
      description: c.description,
      bloom_level: c.bloom_level,
      units: (c.units_modules || []).join(', ')
    })),
    co_po_matrix: coPoMatrixRows,
    co_po_average: avgRow,
    co_po_calculations: (() => {
      const catalog = loadPiCatalog(performanceIndicators)
      const coOrder = new Map<string, number>()
      cos.forEach((c, idx) => coOrder.set(c.co_code, idx))
      const parseOutcomeOrder = (code: string): number => {
        const up = code.toUpperCase()
        if (up.startsWith('PSO')) return 100 + (parseInt(up.replace(/\D+/g, ''), 10) || 0)
        if (up.startsWith('PO')) return parseInt(up.replace(/\D+/g, ''), 10) || 99
        return 999
      }
      return enrichedMappings
        .filter((m) => m.level > 0)
        .slice()
        .sort((a, b) => {
          const ca = coOrder.get(a.co_code) ?? 999
          const cb = coOrder.get(b.co_code) ?? 999
          if (ca !== cb) return ca - cb
          return parseOutcomeOrder(a.po_code) - parseOutcomeOrder(b.po_code)
        })
        .map((m) => {
          const piCodes = m.pi_codes ?? []
          const total = catalog[m.po_code.toUpperCase()]?.totalPis ?? 0
          const pct = total > 0 ? ((piCodes.length / total) * 100).toFixed(1) : '0.0'
          return {
            co_code: m.co_code,
            po_code: m.po_code,
            pi_codes_text: piCodes.join(', '),
            n_over_total: `${piCodes.length}/${total}`,
            pct_text: `${pct}%`,
            level: String(m.level)
          }
        })
    })(),
    co_po_matrix_json: JSON.stringify({
      course_code: details?.course_code || course.course_code,
      course_title: details?.course_title || course.course_title,
      rows: theoryMatrix.rows,
      averages: theoryMatrix.averages
    }),
    co_po_justifications: (() => {
      const coOrder = new Map<string, number>()
      cos.forEach((c, idx) => coOrder.set(c.co_code, idx))
      const parseOutcomeOrder = (code: string): number => {
        const up = code.toUpperCase()
        if (up.startsWith('PSO')) return 100 + (parseInt(up.replace(/\D+/g, ''), 10) || 0)
        if (up.startsWith('PO')) return parseInt(up.replace(/\D+/g, ''), 10) || 99
        return 999
      }
      const sorted = enrichedMappings
        .filter((m) => m.level > 0)
        .slice()
        .sort((a, b) => {
          const ca = coOrder.get(a.co_code) ?? 999
          const cb = coOrder.get(b.co_code) ?? 999
          if (ca !== cb) return ca - cb
          return parseOutcomeOrder(a.po_code) - parseOutcomeOrder(b.po_code)
        })
      let prevCo = ''
      return sorted.map((m) => {
        const poTitle = poLookup.get(m.po_code) || ''
        const displayCoCode = m.co_code === prevCo ? '' : m.co_code
        prevCo = m.co_code
        return {
          co_code: m.co_code,
          display_co_code: displayCoCode,
          po_code: m.po_code,
          po_title: poTitle,
          po_label: poTitle ? `${m.po_code}: ${poTitle}` : m.po_code,
          level: m.level,
          justification: stripPiMentionsFromJustification(m.justification)
        }
      })
    })(),
    lectures: lectures.map((l) => {
      const isEvent = Boolean(l.is_event || (l.lecture_no === 0 && !l.co_code && !l.unit_number))
      const rawDate = (l.planned_date || '').trim()
      const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
        ? formatProposedDate(rawDate, l.event_end_date?.trim())
        : rawDate
      const romanUnit = isEvent ? '' : toRomanUnitLabel(l.unit_number || '')
      return {
        lecture_no: l.lecture_no,
        display_lecture_no: isEvent || l.lecture_no <= 0 ? '' : String(l.lecture_no),
        planned_date: rawDate,
        display_date: displayDate,
        day: l.day,
        unit_number: l.unit_number,
        display_unit: romanUnit,
        topic: l.topic,
        co_code: isEvent ? '' : l.co_code,
        teaching_method: isEvent ? '' : l.teaching_method,
        reference: l.reference,
        it_tag: isEvent ? '' : l.it_tag || '',
        is_event: isEvent
      }
    }),
    lab_cos: labCos.map((c) => ({
      co_code: c.co_code,
      description: c.description,
      bloom_level: c.bloom_level
    })),
    lab_co_po_matrix: labMatrixRows,
    lab_co_po_average: labAvgRow,
    lab_justifications: labMappings
      .filter((m) => m.level > 0)
      .map((m) => ({
        co_code: m.co_code,
        po_code: m.po_code,
        level: m.level,
        justification: m.justification
      })),
    experiments: experiments.map((exp) => ({
      exp_no: exp.exp_no,
      week_no: exp.week_no,
      planned_date: exp.planned_date || `Week ${exp.week_no}`,
      title: exp.title,
      aim: exp.aim,
      tools_software: exp.tools_software,
      expected_outcome: exp.expected_outcome,
      co_codes: (exp.co_codes || []).join(', ')
    })),
    practical_session_period:
      payload.practicalSessionPeriod ||
      details?.practical_plan?.lab_session_period ||
      details?.session_period ||
      course.academic_year,
    practical_department: details?.practical_plan?.lab_department || course.department,
    practical_instructor_name:
      payload.practicalInstructorName ||
      details?.practical_plan?.lab_instructor_name ||
      details?.instructor_name ||
      facultyName,
    practical_program_label:
      payload.practicalProgramLabel ||
      details?.practical_plan?.lab_program ||
      details?.program_label ||
      [course.program, course.semester ? `[${course.semester}]` : ''].filter(Boolean).join(' '),
    practical_course_title:
      payload.practicalCourseTitle ||
      details?.practical_plan?.lab_course_title ||
      details?.course_title ||
      course.course_title,
    practical_course_code:
      payload.practicalCourseCode ||
      details?.practical_plan?.lab_course_code ||
      details?.course_code ||
      course.course_code,
    batch_details: (payload.practicalBatches || []).map((b) => ({
      batch: b.batch,
      line: b.line
    })),
    practical_rows: (payload.practicalScheduleRows || []).map((r) => ({
      sr_no: r.sr_no,
      proposed_week: r.proposed_week,
      batch_label: r.batch_label,
      practical_conducted: r.practical_conducted
    }))
  }
}
