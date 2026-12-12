import type {
  AssessmentToolRow,
  CourseOutcome,
  CourseRecord,
  ExtractedCourseDetails,
  RecommendedReadingRow,
  RubricLevelRow,
  UnitModule
} from '@shared/types'

export const DEFAULT_COURSE_PLAN_INSTITUTION = 'Don Bosco College of Engineering, Fatorda-Goa'
export const DEFAULT_HOD_LABEL = 'Head of Department'
export const DEFAULT_SYLLABUS_NOTE = 'As per Goa University Revised syllabus & scheme RC 2023-24'

export const STANDARD_COURSE_PLAN_RUBRICS: RubricLevelRow[] = [
  {
    marks_label: '02 Marks',
    timeline_involvement: 'After the due date & late submission next week',
    structure_presentation: 'Very shabby & haphazard work with casual approach',
    contents_understanding: 'No understanding shown & seemingly copied contents'
  },
  {
    marks_label: '04 Marks',
    timeline_involvement: 'On or before due date, during the college hours',
    structure_presentation: 'Major topics covered & are delivered with proper structure',
    contents_understanding: 'Little understanding but improper procedure followed'
  },
  {
    marks_label: '06 Marks',
    timeline_involvement: '---',
    structure_presentation: 'Addressed all major points & delivered what was expected',
    contents_understanding: 'Slight improvement in the methodology & understanding'
  },
  {
    marks_label: '08 Marks',
    timeline_involvement: '---',
    structure_presentation: '---',
    contents_understanding: 'Proper contents, procedure followed & well understood'
  },
  {
    marks_label: '10 Marks',
    timeline_involvement: '---',
    structure_presentation: '---',
    contents_understanding: 'Original work - precise, concise & systematic details'
  }
]

function parseSemesterParity(semester: string): 'odd' | 'even' {
  const s = semester.toUpperCase()
  if (s.includes('EVEN')) return 'even'
  if (s.includes('ODD')) return 'odd'

  const digitMatch = s.match(/\d+/)
  if (digitMatch) {
    return Number(digitMatch[0]) % 2 === 0 ? 'even' : 'odd'
  }

  const romanMap: Record<string, number> = {
    VIII: 8,
    VII: 7,
    VI: 6,
    IV: 4,
    V: 5,
    III: 3,
    II: 2,
    I: 1
  }
  for (const [roman, num] of Object.entries(romanMap)) {
    if (new RegExp(`\\b${roman}\\b`).test(s)) {
      return num % 2 === 0 ? 'even' : 'odd'
    }
  }
  return 'odd'
}

export function deriveDefaultSessionPeriod(semester: string, academicYear: string): string {
  const yrMatch = academicYear.match(/(\d{4})\s*[-/]\s*(\d{2,4})/)
  if (yrMatch) {
    const startYear = Number(yrMatch[1])
    const rawEnd = yrMatch[2]
    const endYear = rawEnd.length === 2 ? Math.floor(startYear / 100) * 100 + Number(rawEnd) : Number(rawEnd)
    return parseSemesterParity(semester) === 'odd'
      ? `July ${startYear} - Dec ${startYear}`
      : `Jan ${endYear} - May ${endYear}`
  }

  const singleYear = academicYear.match(/\d{4}/)?.[0]
  if (singleYear) {
    return parseSemesterParity(semester) === 'odd'
      ? `July ${singleYear} - Dec ${singleYear}`
      : `Jan ${singleYear} - May ${singleYear}`
  }

  return academicYear.trim() || 'July - Dec'
}

function stripCitationPrefix(line: string): string {
  return line
    .replace(/^\s*(?:\[\d+\]|\d+[.)]|T\d+[.:]?|R\d+[.:]?|[-•])\s*/i, '')
    .trim()
}

const PUBLISHER_OR_EDITION_RE =
  /\b(?:edition|ed\.?|press|learning|publication|publications|publishers|hall|hill|wiley|pearson|springer|elsevier|oxford|cambridge|mcgraw|addison|wesley|19\d{2}|20\d{2})\b/i

const BOOK_TITLE_HINT_RE =
  /\b(?:introduction|fundamentals|theory|concepts|principles|approach|guide|handbook|foundations|design|analysis|programming|automata|database|computing|machine\s+learning|data\s+science|systems|algorithms|using|for|of|to|in|with|on)\b/i

function looksLikeAuthorSegment(segment: string): boolean {
  const trimmed = segment.trim()
  if (!trimmed || trimmed.length > 75 || PUBLISHER_OR_EDITION_RE.test(trimmed)) return false
  if (BOOK_TITLE_HINT_RE.test(trimmed)) return false
  if (/\b(?:[A-Z]\.\s*){1,}|et al\./i.test(trimmed)) return true
  const words = trimmed.split(/\s+/)
  return words.length <= 5
}

export function parseTextbookLinesToRecommendedReading(
  textbooks: string[],
  references: string[]
): RecommendedReadingRow[] {
  const combined = [...textbooks, ...references]
    .map(stripCitationPrefix)
    .filter((line, idx, arr) => line.length > 0 && arr.indexOf(line) === idx)

  return combined.map((raw, idx) => {
    const parts = raw
      .split(/\s*[;,]\s*/)
      .map((p) => p.trim())
      .filter(Boolean)

    if (parts.length >= 3) {
      let editionStart = parts.length - 1
      while (editionStart > 1 && PUBLISHER_OR_EDITION_RE.test(parts[editionStart - 1])) {
        editionStart--
      }
      const editionParts = parts.slice(editionStart)
      const bodyParts = parts.slice(0, editionStart)

      let authors = ''
      let title = ''
      if (bodyParts.length >= 2) {
        if (looksLikeAuthorSegment(bodyParts[0])) {
          authors = bodyParts[0]
          title = bodyParts.slice(1).join(', ')
        } else if (looksLikeAuthorSegment(bodyParts[bodyParts.length - 1])) {
          authors = bodyParts[bodyParts.length - 1]
          title = bodyParts.slice(0, -1).join(', ')
        } else {
          title = bodyParts[0]
          authors = bodyParts.slice(1).join(', ')
        }
      } else {
        title = bodyParts[0] || raw
      }

      return {
        sr_no: idx + 1,
        title: title || raw,
        authors,
        edition: editionParts.join(', '),
        unit_module: 'All',
        topic: 'All'
      }
    }

    if (parts.length === 2) {
      const [first, second] = parts
      const firstIsAuthor = looksLikeAuthorSegment(first) && !looksLikeAuthorSegment(second)
      return {
        sr_no: idx + 1,
        title: firstIsAuthor ? second : first,
        authors: firstIsAuthor ? first : second,
        edition: '',
        unit_module: 'All',
        topic: 'All'
      }
    }

    return {
      sr_no: idx + 1,
      title: raw,
      authors: '',
      edition: '',
      unit_module: 'All',
      topic: 'All'
    }
  })
}

function compactUnitNumbers(units: UnitModule[]): string[] {
  return units.map((u, idx) => {
    const digits = u.unit_number.match(/\d+/)?.[0]
    return digits || String(idx + 1)
  })
}

export function buildDefaultAssessmentTools(
  cos: CourseOutcome[],
  units: UnitModule[]
): AssessmentToolRow[] {
  const coList = cos.map((c) => c.co_code).filter(Boolean)
  const unitLabels = compactUnitNumbers(units)
  const midSplit = Math.max(1, Math.ceil(unitLabels.length / 2))
  const firstHalfUnits = unitLabels.slice(0, midSplit).join(',') || '1,2'
  const secondHalfUnits = unitLabels.slice(midSplit).join(',') || firstHalfUnits
  const allUnits = unitLabels.join(',') || '1,2,3,4'

  const coSplit = Math.max(1, Math.ceil(coList.length / 2))
  const firstHalfCos = coList.slice(0, coSplit).join('\n') || 'CO1\nCO2'
  const allCos = coList.join('\n') || 'CO1\nCO2\nCO3\nCO4'

  const tutorialCount = Math.min(Math.max(unitLabels.length, 4), 6)
  const tutorials: AssessmentToolRow[] = Array.from({ length: tutorialCount }, (_, idx) => {
    const roman = ['I', 'II', 'III', 'IV', 'V', 'VI'][idx] || String(idx + 1)
    const coCode = coList[Math.min(idx, Math.max(0, coList.length - 1))] || `CO${idx + 1}`
    const unitNum = unitLabels[Math.min(idx, Math.max(0, unitLabels.length - 1))] || String(idx + 1)
    return {
      tool_name: `Tutorial ${roman}`,
      co_codes: coCode,
      units: unitNum,
      dissemination_week: '',
      submission_week: ''
    }
  })

  return [
    {
      tool_name: 'Internal Test I',
      co_codes: firstHalfCos,
      units: firstHalfUnits,
      dissemination_week: '',
      submission_week: 'NA'
    },
    {
      tool_name: 'Internal Test II',
      co_codes: allCos,
      units: secondHalfUnits,
      dissemination_week: '',
      submission_week: 'NA'
    },
    ...tutorials,
    {
      tool_name: 'End Semester Exam',
      co_codes: allCos,
      units: allUnits,
      dissemination_week: 'NA',
      submission_week: 'NA'
    }
  ]
}

/**
 * Initial Assessment Tools table matching the institutional sample schedule (ISA 01-03, Assignment/Term Work, End Semester Exam).
 */
export function buildInitialFacultyAssessmentTools(
  cos: CourseOutcome[] = [],
  units: UnitModule[] = []
): AssessmentToolRow[] {
  const coList = cos.map((c) => c.co_code).filter(Boolean)
  const unitLabels = compactUnitNumbers(units)
  const midSplit = Math.max(1, Math.ceil(unitLabels.length / 2))
  const firstHalfUnits = unitLabels.length > 0 ? unitLabels.slice(0, midSplit).join(', ') : ''
  const midUnits =
    unitLabels.length >= 3
      ? unitLabels.slice(1, 3).join(', ')
      : unitLabels.length > 0
        ? firstHalfUnits
        : ''
  const secondHalfUnits =
    unitLabels.length > 0 ? unitLabels.slice(Math.max(1, midSplit - 1)).join(', ') : ''
  const allCos = coList.join(', ')

  const firstCos = coList.length >= 2 ? coList.slice(0, Math.ceil(coList.length / 2)).join(', ') : allCos
  const midCos =
    coList.length >= 3 ? [coList[0], coList[coList.length - 1]].join(', ') : allCos

  return [
    {
      tool_name: 'ISA 01',
      co_codes: firstCos,
      units: firstHalfUnits,
      dissemination_week: '',
      submission_week: ''
    },
    {
      tool_name: 'ISA 02',
      co_codes: midCos,
      units: midUnits,
      dissemination_week: '',
      submission_week: ''
    },
    {
      tool_name: 'ISA 03',
      co_codes: midCos,
      units: secondHalfUnits,
      dissemination_week: '',
      submission_week: ''
    },
    {
      tool_name: 'Assignment (Term Work)',
      co_codes: allCos,
      units: 'All',
      dissemination_week: '',
      submission_week: ''
    },
    {
      tool_name: 'End Semester Exam',
      co_codes: allCos,
      units: 'All',
      dissemination_week: 'NA',
      submission_week: 'NA'
    }
  ]
}

/**
 * Fills empty CO / Unit references in user-configured assessment tools after syllabus extraction
 * without overwriting faculty-supplied dates or manually entered COs/units.
 */
export function syncAssessmentToolsWithExtractedSyllabus(
  currentTools: AssessmentToolRow[] | undefined,
  cos: CourseOutcome[],
  units: UnitModule[]
): AssessmentToolRow[] {
  if (!currentTools || currentTools.length === 0) {
    return buildInitialFacultyAssessmentTools(cos, units)
  }

  const defaults = buildInitialFacultyAssessmentTools(cos, units)
  return currentTools.map((tool, idx) => {
    const fallback =
      defaults.find((d) => d.tool_name.toLowerCase() === tool.tool_name.trim().toLowerCase()) ??
      defaults[idx]
    return {
      ...tool,
      co_codes: tool.co_codes.trim() ? tool.co_codes : fallback?.co_codes || '',
      units: tool.units.trim() ? tool.units : fallback?.units || ''
    }
  })
}

export function withCoursePlanFormatDefaults(
  rawDetails: Partial<ExtractedCourseDetails> | undefined,
  course: CourseRecord,
  instructorDisplayName: string,
  cos: CourseOutcome[] = []
): ExtractedCourseDetails {
  const units = rawDetails?.units ?? []
  const textbooks = rawDetails?.textbooks ?? []
  const references = rawDetails?.references ?? []

  const existingReading = rawDetails?.recommended_reading
  const recommended_reading =
    existingReading && existingReading.length > 0
      ? existingReading.map((r, i) => ({
          sr_no: r.sr_no || i + 1,
          title: r.title || '',
          authors: r.authors || '',
          edition: r.edition || '',
          unit_module: r.unit_module || 'All',
          topic: r.topic || 'All'
        }))
      : parseTextbookLinesToRecommendedReading(textbooks, references)

  const rubrics =
    rawDetails?.rubrics && rawDetails.rubrics.length > 0
      ? rawDetails.rubrics
      : STANDARD_COURSE_PLAN_RUBRICS.map((r) => ({ ...r }))

  const assessment_tools =
    rawDetails?.assessment_tools && rawDetails.assessment_tools.length > 0
      ? rawDetails.assessment_tools
      : []

  return {
    course_code: rawDetails?.course_code || course.course_code,
    course_title: rawDetails?.course_title || course.course_title,
    institution_name: rawDetails?.institution_name || DEFAULT_COURSE_PLAN_INSTITUTION,
    instructor_name: rawDetails?.instructor_name || instructorDisplayName || '',
    session_period:
      rawDetails?.session_period || deriveDefaultSessionPeriod(course.semester, course.academic_year),
    program_label:
      rawDetails?.program_label ||
      [course.program, course.semester ? `[${course.semester}]` : ''].filter(Boolean).join(' '),
    syllabus_note: rawDetails?.syllabus_note || DEFAULT_SYLLABUS_NOTE,
    hod_label: rawDetails?.hod_label || DEFAULT_HOD_LABEL,
    credits: rawDetails?.credits || '',
    contact_hours: rawDetails?.contact_hours || '',
    prerequisites: rawDetails?.prerequisites || '',
    objectives: (rawDetails?.objectives || []).map((o) => o.trim()).filter(Boolean),
    units,
    textbooks,
    references,
    recommended_reading,
    assessment_tools:
      assessment_tools.length > 0
        ? assessment_tools
        : cos.length > 0 || units.length > 0
          ? buildDefaultAssessmentTools(cos, units)
          : [],
    rubrics
  }
}
