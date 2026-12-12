import type {
  CalendarExamPeriod,
  CalendarHoliday,
  CalendarJson,
  CalendarSaturdayOverride
} from '@shared/types'

export type TargetClassLevel = 'FE' | 'SE' | 'TE' | 'BE' | 'ME'

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12
}

const WEEKDAY_TOKENS: Array<{
  pattern: RegExp
  day: CalendarSaturdayOverride['follow_day']
}> = [
  { pattern: /\bmon(?:day)?\b/i, day: 'Monday' },
  { pattern: /\btue(?:s|sday)?\b/i, day: 'Tuesday' },
  { pattern: /\bwed(?:nesday)?\b/i, day: 'Wednesday' },
  { pattern: /\bthu(?:rs|rsday)?\b/i, day: 'Thursday' },
  { pattern: /\bfri(?:day)?\b/i, day: 'Friday' }
]

/**
 * Infers the target year/program tier (FE / SE / TE / BE / ME) from course metadata.
 */
export function inferTargetClassFromCourse(params: {
  program?: string
  programLabel?: string
  semester?: string
  courseCode?: string
}): TargetClassLevel | null {
  const combined = `${params.programLabel || ''} ${params.program || ''} ${params.semester || ''}`
  if (/\b(?:M\.?E\.?|ME\s+DS|Master)\b/i.test(combined)) return 'ME'
  if (/\bB\.?E\.?\b.*\b(?:VII|VIII|7|8)\b|\bBE\s*(?:Comp|IT|CSE|E&TC)?\b/i.test(combined)) {
    return 'BE'
  }
  if (/\bT\.?E\.?\b|\bTE\s*(?:Comp|IT|CSE)?\b|\bSem(?:ester)?\s*(?:V|VI|5|6)\b/i.test(combined)) {
    return 'TE'
  }
  if (/\bS\.?E\.?\b|\bSE\s*(?:Comp|IT|CSE)?\b|\bSem(?:ester)?\s*(?:III|IV|3|4)\b/i.test(combined)) {
    return 'SE'
  }
  if (/\bF\.?E\.?\b|\bFE\s*(?:Comp|First\s+Year)\b|\bSem(?:ester)?\s*(?:I|II|1|2)\b/i.test(combined)) {
    return 'FE'
  }
  const codeNum = params.courseCode?.match(/(\d{3})/)?.[1]
  if (codeNum) {
    const century = Number(codeNum[0])
    if (century === 1) return 'FE'
    if (century === 2) return 'SE'
    if (century === 3) return 'TE'
    if (century === 4) return 'BE'
  }
  return null
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function inferCalendarYearSpan(rawText: string): {
  startYear: number
  endYear: number
  isOddSemester: boolean
} {
  const spanMatch = rawText.match(/20(\d{2})\s*[-–/]\s*(?:20)?(\d{2})/)
  const currentYear = new Date().getFullYear()
  const isEven = /\bSEMESTER\s*:\s*EVEN\b/i.test(rawText)
  if (spanMatch) {
    const startYear = Number(`20${spanMatch[1]}`)
    const endYear = Number(`20${spanMatch[2]}`)
    return { startYear, endYear, isOddSemester: !isEven }
  }
  const singleYearMatch = rawText.match(/\b(20\d{2})\b/)
  const y = singleYearMatch ? Number(singleYearMatch[1]) : currentYear
  return { startYear: y, endYear: y + 1, isOddSemester: !isEven }
}

function resolveYearForMonth(
  month: number,
  span: { startYear: number; endYear: number; isOddSemester: boolean }
): number {
  if (span.startYear === span.endYear) return span.startYear
  // Odd semester typically runs Jun/Jul..Dec (startYear); Jan..May falls in endYear
  // Even semester runs Jan..May/Jun in endYear (or startYear if calendar starts Jan)
  if (span.isOddSemester) {
    return month >= 6 ? span.startYear : span.endYear
  }
  return span.endYear
}

function parseTokenDate(
  dayStr: string,
  monStr: string,
  yrStr: string | undefined,
  span: { startYear: number; endYear: number; isOddSemester: boolean }
): string | null {
  const day = Number(dayStr)
  const mon = MONTH_MAP[monStr.toLowerCase()]
  if (!day || !mon || day < 1 || day > 31) return null
  const year = yrStr
    ? yrStr.length === 2
      ? Number(`20${yrStr}`)
      : Number(yrStr)
    : resolveYearForMonth(mon, span)
  return toIsoDate(year, mon, day)
}

function matchesTargetClass(text: string, targetClass: TargetClassLevel | null): boolean {
  const upper = text.toUpperCase()
  const mentions = (['FE', 'SE', 'TE', 'BE', 'ME'] as const).filter((lvl) =>
    new RegExp(`\\b${lvl}\\b`).test(upper)
  )
  if (mentions.length === 0 || !targetClass) return true
  return mentions.includes(targetClass)
}

function extractMatchingIsaForClass(text: string, targetClass: TargetClassLevel | null): string | null {
  const m = text.match(/Internal\s*Test\s*(.+)/i)
  if (!m) return null
  const rest = m[1]

  if (targetClass) {
    // e.g., "Internal Test 2(SE, TE), 1(BE)" -> match segment whose parentheses contain targetClass
    const segRe = /(\d+)\s*\(([^)]+)\)/gi
    let segMatch: RegExpExecArray | null
    while ((segMatch = segRe.exec(rest)) !== null) {
      if (new RegExp(`\\b${targetClass}\\b`, 'i').test(segMatch[2])) {
        return `ISA ${segMatch[1]}`
      }
    }
    if (/\(([^)]+)\)/.test(rest)) {
      // Has explicit class tags, none of which matched our target class
      return null
    }
  }

  const numMatch = rest.match(/(\d+)/)
  return numMatch ? `ISA ${numMatch[1]}` : 'ISA'
}

function isSundayIso(iso: string): boolean {
  const dt = new Date(`${iso}T00:00:00Z`)
  return dt.getUTCDay() === 0
}

/**
 * Deterministically extracts DBCE-style academic calendar dates, Saturday rules,
 * Saturday timetable substitutions ("Follow Thursday Timetable"), holidays, breaks, and ISA dates.
 */
export function parseAcademicCalendarText(
  rawText: string,
  targetClass: TargetClassLevel | null = null
): CalendarJson | null {
  const trimmed = rawText.trim()
  if (!trimmed) return null

  const span = inferCalendarYearSpan(trimmed)
  const dateHeaderRe = /\b(\d{1,2})[-/\s](Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b/gi

  interface DayEntry {
    date: string
    notes: string
  }
  const dayEntries: DayEntry[] = []

  // First clean DURATION line so it doesn't pollute day cells, while extracting global fallback bounds
  let globalDurationStart = ''
  let globalDurationEnd = ''
  const durationMatch = trimmed.match(
    /DURATION\s*:\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s*(\d{2,4})?\s*[-–]\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s*(\d{2,4})?/i
  )
  if (durationMatch) {
    globalDurationStart =
      parseTokenDate(durationMatch[1], durationMatch[2], durationMatch[3], span) || ''
    globalDurationEnd =
      parseTokenDate(durationMatch[4], durationMatch[5], durationMatch[6], span) || ''
  }

  // Isolate calendar grid section before right-side legend if interleaved, keeping all lines with DD-Mon tokens
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.replace(/\t+/g, ' ').trim())
    .filter(Boolean)

  let currentDate: string | null = null
  let currentNotes: string[] = []

  const flushCurrent = () => {
    if (currentDate) {
      const joined = currentNotes.join(' ').replace(/\s+/g, ' ').trim()
      dayEntries.push({ date: currentDate, notes: joined })
    }
    currentDate = null
    currentNotes = []
  }

  for (const line of lines) {
    if (/^DURATION\s*:/i.test(line) || /^SEMESTER\s*:/i.test(line)) continue
    if (/^(Week\s+SUN|Class\s+Class Teachers|Lab In-?charges|Lab Assistant|Lab Attendant|Compiled By|Head of Department)/i.test(line)) {
      flushCurrent()
      continue
    }

    // Check if the line contains one or more DD-Mon tokens (horizontal week row in OCR)
    dateHeaderRe.lastIndex = 0
    const matches = Array.from(line.matchAll(dateHeaderRe))
    if (matches.length > 0) {
      flushCurrent()
      for (let i = 0; i < matches.length; i++) {
        const m = matches[i]
        const iso = parseTokenDate(m[1], m[2], undefined, span)
        if (!iso) continue
        const sliceStart = (m.index ?? 0) + m[0].length
        const sliceEnd = i + 1 < matches.length ? (matches[i + 1].index ?? line.length) : line.length
        const trailing = line.slice(sliceStart, sliceEnd).replace(/^[\s,-]+/, '').trim()
        if (i + 1 < matches.length || trailing) {
          dayEntries.push({ date: iso, notes: trailing })
        } else {
          // Wait for subsequent lines belonging to this cell
          currentDate = iso
          if (trailing) currentNotes.push(trailing)
        }
      }
      continue
    }

    if (currentDate) {
      currentNotes.push(line)
    }
  }
  flushCurrent()

  if (dayEntries.length === 0 && !globalDurationStart) {
    return null
  }

  // Merge entries sharing the same date
  const byDate = new Map<string, string>()
  for (const entry of dayEntries) {
    const prev = byDate.get(entry.date)
    const combined = [prev, entry.notes].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
    byDate.set(entry.date, combined)
  }

  let commencementDate = ''
  let endDate = ''
  let examStartFallback = ''
  const holidays: CalendarHoliday[] = []
  const examPeriods: CalendarExamPeriod[] = []
  const saturdayOverrides: CalendarSaturdayOverride[] = []

  // Sort chronologically
  const sortedDates = Array.from(byDate.keys()).sort()
  for (const date of sortedDates) {
    const rawNote = byDate.get(date) || ''
    if (!rawNote) continue

    // Remove noise like Week tokens ("W08")
    const note = rawNote.replace(/\bW\d{2}\b/g, '').trim()
    if (!note) continue

    // 1. Saturday timetable substitution override
    const followMatch = note.match(/Follow\s+([A-Za-z]+)\s+Timetable/i)
    if (followMatch) {
      const matchedDay = WEEKDAY_TOKENS.find((w) => w.pattern.test(followMatch[1]))
      if (matchedDay) {
        saturdayOverrides.push({
          date,
          follow_day: matchedDay.day,
          label: `Follow ${matchedDay.day} Timetable`
        })
      }
    }

    // 2. Term start & end detection
    if (/(?:Term\s+Starts|Classes\s+Start)/i.test(note) && matchesTargetClass(note, targetClass)) {
      if (!commencementDate) commencementDate = date
    }
    if (/Term\s+Ends/i.test(note) && matchesTargetClass(note, targetClass)) {
      endDate = date
    }
    if (/Start\s+of\s+Term\s+End\s+Exam/i.test(note)) {
      examStartFallback = date
    }

    // 3. Internal Test / Exam ranges
    if (/Internal\s+Test/i.test(note)) {
      const isaLabel = extractMatchingIsaForClass(note, targetClass)
      if (isaLabel) {
        const lastExam = examPeriods[examPeriods.length - 1]
        const dtPrev = lastExam ? new Date(`${lastExam.end_date}T00:00:00Z`) : null
        const dtCurr = new Date(`${date}T00:00:00Z`)
        const diffDays = dtPrev ? Math.round((dtCurr.getTime() - dtPrev.getTime()) / 86400000) : 99
        if (lastExam && lastExam.name === isaLabel && diffDays >= 1 && diffDays <= 2) {
          lastExam.end_date = date
        } else {
          examPeriods.push({
            start_date: date,
            end_date: date,
            name: isaLabel,
            exclude_classes: true
          })
        }
      }
      continue
    }

    // Ignore non-class administrative items that do NOT suspend classes
    if (
      /^(?:Term\s+Starts|BE\s+Classes\s+Start|Term\s+Ends|Project\s+Review|NPTEL\s+EXAMS|Teachers\s+Workshop|Start\s+of\s+Term\s+End|End\s+of\s+Term\s+End|Follow\s+\w+\s+Timetable)/i.test(
        note
      )
    ) {
      continue
    }

    // Strip trailing "Project Review ... Follow Friday Timetable" prefix cleanly
    const cleanedNote = note
      .replace(/Project\s+Review\s+[IVX]+(?:\s*\/\s*NPTEL\s+EXAMS)?/gi, '')
      .replace(/Follow\s+[A-Za-z]+\s+Timetable/gi, '')
      .trim()
    if (!cleanedNote) continue

    // Check class specificity (e.g. "Field Visit (SE, TE)")
    if (!matchesTargetClass(cleanedNote, targetClass)) continue

    // Clean class parentheticals like "(SE, TE)" in holiday/event label if desired, keep recognizable
    const cleanHolidayName = cleanedNote
      .replace(/\bNPTEL\s+EXAMS\b/gi, '')
      .replace(/Ganesh\s+Chaturti/gi, 'Ganesh Chaturthi')
      .replace(/\s+/g, ' ')
      .trim()
    if (!cleanHolidayName) continue

    // Ignore Sunday markers like Sunday Ganesh Chaturthi unless needed inside a contiguous break
    if (isSundayIso(date) && !/Vacation/i.test(cleanHolidayName)) {
      const prevHol = holidays[holidays.length - 1]
      if (!prevHol || !/Vacation/i.test(prevHol.name)) continue
    }

    holidays.push({ date, name: cleanHolidayName })
  }

  const finalStart = commencementDate || globalDurationStart || sortedDates[0] || ''
  const finalEnd = endDate || globalDurationEnd || examStartFallback || sortedDates[sortedDates.length - 1] || ''
  if (!finalStart || !finalEnd) return null

  // Keep only holidays & exams inside the active term range
  const termHolidays = holidays.filter((h) => h.date >= finalStart && h.date <= finalEnd)
  const termExams = examPeriods.filter((e) => e.start_date >= finalStart && e.start_date <= finalEnd)
  const termOverrides = saturdayOverrides.filter((o) => o.date >= finalStart && o.date <= finalEnd)

  return {
    commencement_date: finalStart,
    end_date: finalEnd,
    working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    saturday_policy: 'first_third_off',
    holidays: termHolidays,
    exam_periods: termExams,
    saturday_overrides: termOverrides,
    notes: targetClass ? `Parsed for ${targetClass} from Academic Calendar` : 'Parsed from Academic Calendar'
  }
}

/**
 * Merges deterministic DBCE academic calendar extraction with AI-parsed calendar fields.
 */
export function mergeAcademicCalendarResults(
  deterministic: CalendarJson | null,
  aiParsed: CalendarJson | null
): CalendarJson {
  if (!deterministic && aiParsed) return aiParsed
  if (deterministic && !aiParsed) return deterministic
  if (!deterministic && !aiParsed) {
    return {
      commencement_date: '',
      end_date: '',
      working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      saturday_policy: 'first_third_off',
      holidays: [],
      exam_periods: [],
      saturday_overrides: []
    }
  }

  const det = deterministic!
  const ai = aiParsed!

  const holidayMap = new Map<string, CalendarHoliday>()
  for (const h of ai.holidays || []) {
    if (h.date >= det.commencement_date && h.date <= det.end_date) {
      holidayMap.set(h.date, h)
    }
  }
  for (const h of det.holidays) {
    holidayMap.set(h.date, h)
  }

  const examPeriods =
    det.exam_periods.length > 0 ? det.exam_periods : ai.exam_periods || []

  const overrideMap = new Map<string, CalendarSaturdayOverride>()
  for (const o of ai.saturday_overrides || []) overrideMap.set(o.date, o)
  for (const o of det.saturday_overrides || []) overrideMap.set(o.date, o)

  return {
    commencement_date: det.commencement_date || ai.commencement_date,
    end_date: det.end_date || ai.end_date,
    working_days: det.working_days.length >= 5 ? det.working_days : ai.working_days,
    saturday_policy: det.saturday_policy || ai.saturday_policy,
    holidays: Array.from(holidayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    exam_periods: examPeriods,
    saturday_overrides: Array.from(overrideMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    notes: det.notes || ai.notes || ''
  }
}
