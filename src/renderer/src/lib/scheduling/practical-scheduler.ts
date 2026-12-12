import type {
  CalendarJson,
  CourseOutcome,
  LabExperiment,
  MasterTimetableLabResult,
  PracticalBatchInfo,
  PracticalScheduleRow
} from '@shared/types'
import type { PositionedTextItem } from '@/lib/extractors/pdf'

export interface ParsedLabCoursePlan {
  sessionPeriod: string
  department: string
  instructorName: string
  program: string
  courseTitle: string
  courseCode: string
  labCos: CourseOutcome[]
}

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
] as const

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'June',
  'July',
  'Aug',
  'Sept',
  'Oct',
  'Nov',
  'Dec'
] as const

function parseIsoDateUtc(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!m) return null
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
}

function formatIsoDateUtc(dt: Date): string {
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function ordinalSuffix(day: number): string {
  const mod100 = day % 100
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`
  switch (day % 10) {
    case 1:
      return `${day}st`
    case 2:
      return `${day}nd`
    case 3:
      return `${day}rd`
    default:
      return `${day}th`
  }
}

export function formatTime12h(hhmm: string): string {
  const trimmed = hhmm.trim()
  const ampmMatch = trimmed.match(/^(\d{1,2})[:.](\d{2})\s*(AM|PM)$/i)
  if (ampmMatch) {
    return `${Number(ampmMatch[1])}:${ampmMatch[2]} ${ampmMatch[3].toUpperCase()}`
  }
  const m = trimmed.match(/^(\d{1,2})[:.](\d{2})$/)
  if (!m) return hhmm
  let h = Number(m[1])
  const min = m[2]
  const suffix = h >= 12 ? 'PM' : 'AM'
  if (h === 0) h = 12
  else if (h > 12) h -= 12
  return `${h}:${min} ${suffix}`
}

export function formatBatchDetailsLine(batch: PracticalBatchInfo): string {
  const timeRange = `${formatTime12h(batch.start_time)} – ${formatTime12h(batch.end_time)}`
  const faculty = batch.faculty_initials ? `   ${batch.faculty_initials}` : ''
  const room = batch.room ? ` (${batch.room})` : ''
  return `${batch.division} BATCH ${batch.batch}: ${batch.day.toUpperCase()} - ${timeRange}${faculty}${room}`
}

/**
 * Deterministically parses metadata and Course Outcomes from an uploaded Lab Course Plan document.
 */
export function parseLabCoursePlanText(rawText: string): ParsedLabCoursePlan {
  const clean = rawText.replace(/\r\n/g, '\n')
  const sessionMatch = clean.match(/Course\s+Plan\s*\(([^)]+)\)/i)
  const deptMatch = clean.match(/Department\s+of\s+([^\n|]+)/i)
  const instrMatch = clean.match(/Name\s+of\s+Instructor\s*:\s*([^\n]+)/i)
  const progMatch = clean.match(/Program\s*:\s*([^\n]+)/i)
  const courseMatch = clean.match(/Course\s+Name\s*:\s*([^\n\[]+)\[([^\]]+)\]/i)

  const labCos: CourseOutcome[] = []
  const coBlockMatch = clean.match(
    /Course\s+Outcomes\s*:\s*([\s\S]*?)(?=Performance\s+Indicators|Mapping\s+of\s+COs|$)/i
  )
  const coSource = coBlockMatch ? coBlockMatch[1] : clean
  const coRegex = /\b([A-Z]{2,5}[-\s]?\d{3}\.\d+|CO\d+)\s*[:.\-]?\s+([^|\n]+?)(?=\s+[A-Z]{2,5}[-\s]?\d{3}\.\d+|\s+CO\d+\b|\s*$|\n|\|)/gi
  let m: RegExpExecArray | null
  const seenCos = new Set<string>()
  while ((m = coRegex.exec(coSource)) !== null) {
    const code = m[1].replace(/\s+/g, '').toUpperCase()
    const desc = m[2].replace(/\s+/g, ' ').trim()
    if (desc.length >= 8 && !seenCos.has(code)) {
      seenCos.add(code)
      labCos.push({
        co_code: code,
        description: desc,
        bloom_level: 'L3: Apply',
        units_modules: [],
        is_from_syllabus: true
      })
    }
  }

  return {
    sessionPeriod: sessionMatch ? sessionMatch[1].trim() : '',
    department: deptMatch ? deptMatch[1].replace(/\|/g, '').trim() : '',
    instructorName: instrMatch ? instrMatch[1].trim() : '',
    program: progMatch ? progMatch[1].trim() : '',
    courseTitle: courseMatch ? courseMatch[1].trim() : '',
    courseCode: courseMatch ? courseMatch[2].trim() : '',
    labCos
  }
}

function normalizeCollegeHour(hour: number, minute: number): string {
  const h24 = hour >= 1 && hour <= 7 ? hour + 12 : hour
  return `${String(h24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function parseTimeRangeHeader(raw: string): { startTime: string; endTime: string } | null {
  const m = raw.trim().match(/^(\d{1,2})(?:[.:](\d{2}))?\s*[-–—]\s*(\d{1,2})(?:[.:](\d{2}))?$/)
  if (!m) return null
  const h1 = Number(m[1])
  const m1 = m[2] ? Number(m[2]) : 0
  const h2 = Number(m[3])
  const m2 = m[4] ? Number(m[4]) : 0
  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return null
  return {
    startTime: normalizeCollegeHour(h1, m1),
    endTime: normalizeCollegeHour(h2, m2)
  }
}

const DAY_ALIASES: Readonly<Record<string, PracticalBatchInfo['day']>> = {
  MON: 'Monday',
  MONDAY: 'Monday',
  TUE: 'Tuesday',
  TUES: 'Tuesday',
  TUESDAY: 'Tuesday',
  WED: 'Wednesday',
  WEDNESDAY: 'Wednesday',
  THU: 'Thursday',
  THUR: 'Thursday',
  THURS: 'Thursday',
  THURSDAY: 'Thursday',
  FRI: 'Friday',
  FRIDAY: 'Friday',
  SAT: 'Saturday',
  SATURDAY: 'Saturday'
}

/**
 * Deterministically parses a Class Master Timetable PDF for 2-hour batch practical "(P)" cells
 * using positional slash ("/") tuple matching (e.g. "STQA / DCCN / AI (P)" + "JT / DG / VN" + "A / B / C" + "C2 / C3 / C5").
 */
export function parseMasterTimetableFromPdfItems(
  pages: PositionedTextItem[][],
  target: { courseCode: string; courseTitle: string; shortForm?: string; targetDivision?: string }
): MasterTimetableLabResult | null {
  for (const pageItems of pages) {
    if (pageItems.length < 10) continue

    const itemCenterX = (it: PositionedTextItem) =>
      it.x + (typeof it.width === 'number' && it.width > 0 ? it.width / 2 : it.str.length * 4)

    // Detect header division
    const fullText = pageItems.map((i) => i.str).join(' ')
    const divMatch = fullText.match(/([TFBSME]\.?\s*E\.?\s*\(?COMPUTER\s*[12]?\)?|[TFBSME]E\s+COMP\s*[12]?)/i)
    const detectedDiv = divMatch
      ? divMatch[1].replace(/[().]/g, '').replace(/COMPUTER/i, 'Comp').replace(/\s+/g, ' ').trim()
      : target.targetDivision || 'TE Comp 1'

    // Group rows by Y to locate Time Header row
    const byY = [...pageItems].sort((a, b) => b.y - a.y)
    const yRows: PositionedTextItem[][] = []
    for (const it of byY) {
      const last = yRows[yRows.length - 1]
      if (last && Math.abs(last[0].y - it.y) <= 6) last.push(it)
      else yRows.push([it])
    }

    let headerY: number | null = null
    let rawCols: Array<{ startTime: string; endTime: string; xCenter: number }> = []
    for (const row of yRows) {
      const cols: Array<{ startTime: string; endTime: string; xCenter: number }> = []
      for (const it of row) {
        const parsed = parseTimeRangeHeader(it.str)
        if (parsed) cols.push({ ...parsed, xCenter: itemCenterX(it) })
      }
      if (cols.length >= 3) {
        headerY = row.reduce((s, i) => s + i.y, 0) / row.length
        rawCols = cols.sort((a, b) => a.xCenter - b.xCenter)
        break
      }
    }
    if (headerY === null || rawCols.length < 3) continue

    const timeCols = rawCols.map((col, idx) => {
      const prevGap = idx > 0 ? col.xCenter - rawCols[idx - 1].xCenter : rawCols[1].xCenter - col.xCenter
      const nextGap = idx < rawCols.length - 1 ? rawCols[idx + 1].xCenter - col.xCenter : col.xCenter - rawCols[idx - 1].xCenter
      return {
        ...col,
        xMin: col.xCenter - prevGap / 2,
        xMax: col.xCenter + nextGap / 2
      }
    })

    const leftBound = timeCols[0].xMin + 12
    const dayAnchors: Array<{ day: PracticalBatchInfo['day']; yCenter: number }> = []
    for (const it of pageItems) {
      if (it.y >= headerY - 6 || itemCenterX(it) > leftBound) continue
      const key = it.str.replace(/[^a-zA-Z]/g, '').toUpperCase()
      const d = DAY_ALIASES[key]
      if (d && !dayAnchors.some((a) => a.day === d)) {
        dayAnchors.push({ day: d, yCenter: it.y })
      }
    }
    if (dayAnchors.length < 3) continue
    dayAnchors.sort((a, b) => b.yCenter - a.yCenter)

    const avgStep = (dayAnchors[0].yCenter - dayAnchors[dayAnchors.length - 1].yCenter) / Math.max(1, dayAnchors.length - 1)
    const dayBands = dayAnchors.map((a, idx) => ({
      day: a.day,
      yMax: idx === 0 ? Math.min(headerY - 6, a.yCenter + avgStep * 0.55) : (dayAnchors[idx - 1].yCenter + a.yCenter) / 2,
      yMin: idx === dayAnchors.length - 1 ? a.yCenter - avgStep * 0.55 : (a.yCenter + dayAnchors[idx + 1].yCenter) / 2
    }))

    // Determine target lab short-form token (e.g. "AI" from "AI LAB" or courseTitle)
    const baseShort = (target.shortForm || '')
      .replace(/\b(?:lab|practical)\b/gi, '')
      .replace(/\(\s*p\s*\)/gi, '')
      .trim()
      .toUpperCase()
    const initialsGuess = target.courseTitle
      .replace(/\b(?:lab|laboratory|and|of|for|the)\b/gi, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0].toUpperCase())
      .join('')
    const targetToken = baseShort || initialsGuess

    const batches: PracticalBatchInfo[] = []

    for (const dayBand of dayBands) {
      // Group practical cells (could span 2 columns in master timetable)
      const rowItems = pageItems.filter(
        (it) => it.y >= dayBand.yMin && it.y < dayBand.yMax && itemCenterX(it) >= timeCols[0].xMin
      )
      if (rowItems.length === 0) continue

      // Cluster X-contiguous blocks inside this day row
      const sortedRow = [...rowItems].sort((a, b) => a.x - b.x)
      const xClusters: PositionedTextItem[][] = []
      for (const it of sortedRow) {
        const lastCluster = xClusters[xClusters.length - 1]
        const cx = itemCenterX(it)
        if (
          lastCluster &&
          lastCluster.some((prev) => Math.abs(itemCenterX(prev) - cx) < 65)
        ) {
          lastCluster.push(it)
        } else {
          xClusters.push([it])
        }
      }

      for (const cluster of xClusters) {
        // Reconstruct lines inside cluster
        const lineGroups: PositionedTextItem[][] = []
        for (const it of [...cluster].sort((a, b) => (Math.abs(a.y - b.y) > 4 ? b.y - a.y : a.x - b.x))) {
          const last = lineGroups[lineGroups.length - 1]
          if (last && Math.abs(last[0].y - it.y) <= 4) last.push(it)
          else lineGroups.push([it])
        }
        const lines = lineGroups.map((lg) =>
          lg.sort((a, b) => a.x - b.x).map((t) => t.str.trim()).filter(Boolean).join(' ')
        )
        const joined = lines.join(' ')
        if (!/\(\s*p\s*\)/i.test(joined)) continue

        const subjLine = lines.find((l) => l.includes('/') && /\(\s*p\s*\)/i.test(l)) || lines[0] || ''
        const subjects = subjLine
          .split('/')
          .map((s) => s.replace(/\(\s*p\s*\)/gi, '').replace(/\s+/g, ' ').trim().toUpperCase())
        const matchIdx = subjects.findIndex(
          (s) =>
            s === targetToken ||
            s === `${targetToken} LAB` ||
            s === `${targetToken}LAB` ||
            s === `${targetToken} PRACTICAL`
        )
        if (matchIdx < 0) continue

        // Determine spanned time columns
        const minCx = Math.min(...cluster.map(itemCenterX))
        const maxCx = Math.max(...cluster.map(itemCenterX))
        const coveredCols = timeCols.filter((c) => c.xMax >= minCx && c.xMin <= maxCx)
        const startTime = coveredCols[0]?.startTime || '11:15'
        const endTime = coveredCols[Math.min(coveredCols.length - 1, 1)]?.endTime || '13:15'

        const slashLines = lines.filter((l) => l.includes('/'))
        const facLine = slashLines.find((l) => l !== subjLine && !/\b[ABC]\s*\//i.test(l) && !/C\d+/i.test(l)) || slashLines[1] || ''
        const batchLine = slashLines.find((l) => /^[ABC]\s*\//i.test(l.trim()) || /\/\s*[ABC]\b/i.test(l)) || slashLines[2] || ''
        const roomLine = slashLines.find((l) => /C\d+|LAB/i.test(l)) || slashLines[3] || ''

        const faculties = facLine.split('/').map((s) => s.trim())
        const batchLetters = batchLine.split('/').map((s) => s.replace(/[^ABC]/gi, '').toUpperCase())
        const rooms = roomLine.split('/').map((s) => s.trim())

        const batchCode = (batchLetters[matchIdx] || 'A') as 'A' | 'B' | 'C'
        if (!batches.some((b) => b.batch === batchCode)) {
          batches.push({
            division: detectedDiv,
            batch: batchCode,
            day: dayBand.day,
            start_time: startTime,
            end_time: endTime,
            faculty_initials: faculties[matchIdx] || '',
            room: rooms[matchIdx] || ''
          })
        }
      }
    }

    if (batches.length === 0) return null
    batches.sort((a, b) => a.batch.localeCompare(b.batch))
    return {
      class_division: detectedDiv,
      subject_code: target.courseCode,
      subject_title: target.courseTitle,
      subject_short_form: target.shortForm || targetToken,
      batches
    }
  }

  return null
}

/**
 * Generates the batch-wise weekly Practical Plan schedule (W1..WN) matching the DBCE format,
 * independently pausing only the batch(es) whose lab day falls on a holiday, event, or ISA.
 */
export function buildBatchWeeklyPracticalSchedule(params: {
  calendar: CalendarJson
  batches: PracticalBatchInfo[]
  experiments: LabExperiment[]
  classLabel: string
  sessionsPerExperiment?: 0 | 1 | 2
}): PracticalScheduleRow[] {
  const { calendar, batches, experiments, classLabel, sessionsPerExperiment = 0 } = params
  const start = parseIsoDateUtc(calendar.commencement_date)
  const end = parseIsoDateUtc(calendar.end_date)
  if (!start || !end || start.getTime() > end.getTime() || batches.length === 0 || experiments.length === 0) {
    return []
  }

  const holidayMap = new Map<string, string>()
  for (const h of calendar.holidays || []) {
    if (h.date && h.name) holidayMap.set(h.date.trim(), h.name.trim())
  }
  const examRanges = (calendar.exam_periods || []).filter((e) => e.exclude_classes !== false)
  const overrideMap = new Map(
    (calendar.saturday_overrides || []).map((o) => [o.date.trim(), o.follow_day])
  )

  // Group dates into calendar weeks (Sunday..Saturday or Mon..Sat clipped to [start, end])
  const weeks: Array<{ weekNum: number; dates: Date[] }> = []
  let cursor = new Date(start.getTime())
  let currentDates: Date[] = []

  while (cursor.getTime() <= end.getTime()) {
    const dow = cursor.getUTCDay()
    if (dow === 0 && currentDates.length > 0) {
      weeks.push({ weekNum: weeks.length + 1, dates: currentDates })
      currentDates = []
    }
    if (dow !== 0) {
      currentDates.push(new Date(cursor.getTime()))
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  if (currentDates.length > 0) {
    weeks.push({ weekNum: weeks.length + 1, dates: currentDates })
  }

  // Decide 1 vs 2 weeks/sessions per experiment automatically so all experiments fit comfortably
  const approxTeachingWeeks = weeks.filter((w) => {
    const allHoliday = w.dates.every((dt) => holidayMap.has(formatIsoDateUtc(dt)))
    const allExam = w.dates.every((dt) => {
      const iso = formatIsoDateUtc(dt)
      return examRanges.some((r) => iso >= r.start_date && iso <= r.end_date)
    })
    return !allHoliday && !allExam
  }).length

  const effectiveSessionsPerExp =
    sessionsPerExperiment === 1 || sessionsPerExperiment === 2
      ? sessionsPerExperiment
      : approxTeachingWeeks >= experiments.length * 2 - 1
        ? 2
        : 1

  const orderedExps = [...experiments].sort((a, b) => a.exp_no - b.exp_no)
  const expSessionQueue: string[] = []
  for (const exp of orderedExps) {
    for (let s = 0; s < effectiveSessionsPerExp; s++) {
      expSessionQueue.push(exp.title)
    }
  }

  const orderedBatches = [...batches].sort((a, b) => a.batch.localeCompare(b.batch))
  const batchPointers = new Map<string, number>()
  for (const b of orderedBatches) {
    batchPointers.set(b.batch, 0)
  }

  const rows: PracticalScheduleRow[] = []

  for (const wk of weeks) {
    const firstDt = wk.dates[0]
    const lastDt = wk.dates[wk.dates.length - 1]
    const yearSuffix = lastDt.getUTCFullYear()
    const startText = `${ordinalSuffix(firstDt.getUTCDate())} ${SHORT_MONTHS[firstDt.getUTCMonth()]}`
    const endText = `${ordinalSuffix(lastDt.getUTCDate())} ${SHORT_MONTHS[lastDt.getUTCMonth()]} ${yearSuffix}`
    const weekLabel = `W${wk.weekNum} (${startText} – ${endText})`

    // Check if the entire week is a non-instructional vacation (skip or mark cleanly)
    const weekVacations = wk.dates.map((dt) => holidayMap.get(formatIsoDateUtc(dt)) || '').filter(Boolean)
    const isFullWeekVacation =
      weekVacations.length === wk.dates.length && weekVacations.some((v) => /vacation|break/i.test(v))
    if (isFullWeekVacation) {
      for (const b of orderedBatches) {
        const batchLabel = `${classLabel} Batch ${b.batch}${b.faculty_initials ? ` [${b.faculty_initials}]` : ''}`
        rows.push({
          sr_no: wk.weekNum,
          week_label: weekLabel,
          division: classLabel,
          batch_label: batchLabel,
          conducted_text: weekVacations[0].toUpperCase(),
          is_event: true
        })
      }
      continue
    }

    for (const b of orderedBatches) {
      const batchLabel = `${classLabel} Batch ${b.batch}${b.faculty_initials ? ` [${b.faculty_initials}]` : ''}`

      // Locate the date in this week matching batch's lab day (or Saturday override)
      const matchingDate = wk.dates.find((dt) => {
        const iso = formatIsoDateUtc(dt)
        const actualDay = DAY_NAMES[dt.getUTCDay()]
        if (actualDay === 'Saturday' && overrideMap.has(iso)) {
          return overrideMap.get(iso) === b.day
        }
        return actualDay === b.day
      })

      if (!matchingDate) {
        // Short partial week (e.g. Term Ends before this batch's weekday)
        const lastIso = formatIsoDateUtc(lastDt)
        const examHit = examRanges.find((r) => lastIso >= r.start_date && lastIso <= r.end_date)
        rows.push({
          sr_no: wk.weekNum,
          week_label: weekLabel,
          division: classLabel,
          batch_label: batchLabel,
          conducted_text: examHit ? examHit.name.toUpperCase() : 'CERTIFICATION / SUBMISSION',
          is_event: true
        })
        continue
      }

      const iso = formatIsoDateUtc(matchingDate)
      const holidayName = holidayMap.get(iso)
      const examHit = examRanges.find((r) => iso >= r.start_date && iso <= r.end_date)

      if (examHit) {
        rows.push({
          sr_no: wk.weekNum,
          week_label: weekLabel,
          division: classLabel,
          batch_label: batchLabel,
          conducted_text: examHit.name.toUpperCase(),
          is_event: true
        })
      } else if (holidayName) {
        rows.push({
          sr_no: wk.weekNum,
          week_label: weekLabel,
          division: classLabel,
          batch_label: batchLabel,
          conducted_text: holidayName.toUpperCase(),
          is_event: true
        })
      } else {
        const ptr = batchPointers.get(b.batch) ?? 0
        if (ptr < expSessionQueue.length) {
          rows.push({
            sr_no: wk.weekNum,
            week_label: weekLabel,
            division: classLabel,
            batch_label: batchLabel,
            conducted_text: expSessionQueue[ptr],
            is_event: false
          })
          batchPointers.set(b.batch, ptr + 1)
        } else {
          rows.push({
            sr_no: wk.weekNum,
            week_label: weekLabel,
            division: classLabel,
            batch_label: batchLabel,
            conducted_text: 'CERTIFICATION / REVISION WEEK',
            is_event: true
          })
        }
      }
    }
  }

  return rows
}
