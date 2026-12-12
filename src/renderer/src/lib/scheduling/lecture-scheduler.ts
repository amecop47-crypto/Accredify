import type {
  CalendarJson,
  CourseOutcome,
  LecturePlanRow,
  ScheduleConfig,
  TimetableJson,
  UnitModule
} from '@shared/types'
import { isPracticalOrLabSlot } from './timetable-filter'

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

export interface TeachingDateSlot {
  planned_date: string
  day: string
  slot_type: string
  start_time: string
}

function parseIsoDateUtc(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  return new Date(Date.UTC(y, mo - 1, d))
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

/**
 * Formats an ISO date ("2024-07-29") or date range as "29th July" / "6th Sept -12th Sept".
 */
export function formatProposedDate(iso: string, endIso?: string): string {
  const dt = parseIsoDateUtc(iso)
  if (!dt) return iso
  const startLabel = `${ordinalSuffix(dt.getUTCDate())} ${SHORT_MONTHS[dt.getUTCMonth()]}`
  if (endIso && endIso !== iso) {
    const endDt = parseIsoDateUtc(endIso)
    if (endDt) {
      const endLabel = `${ordinalSuffix(endDt.getUTCDate())} ${SHORT_MONTHS[endDt.getUTCMonth()]}`
      return `${startLabel} -${endLabel}`
    }
  }
  return startLabel
}

/**
 * Converts unit strings ("Unit 1", "Module 2", "1") into clean Roman numerals ("I", "II", ...).
 */
export function toRomanUnitLabel(unitNumber: string): string {
  const trimmed = unitNumber.trim()
  if (!trimmed || trimmed === '-') return ''
  if (/^[IVXLCDM]+$/i.test(trimmed)) return trimmed.toUpperCase()
  const numMatch = trimmed.match(/(\d+)/)
  if (!numMatch) return trimmed
  let num = Number(numMatch[1])
  if (!Number.isFinite(num) || num <= 0 || num > 39) return trimmed
  const numerals: Array<[number, string]> = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I']
  ]
  let out = ''
  for (const [val, sym] of numerals) {
    while (num >= val) {
      out += sym
      num -= val
    }
  }
  return out
}

export function computeTeachingDates(
  calendar: CalendarJson,
  timetable: TimetableJson
): TeachingDateSlot[] {
  const start = parseIsoDateUtc(calendar.commencement_date)
  const end = parseIsoDateUtc(calendar.end_date)
  if (!start || !end || start.getTime() > end.getTime()) {
    return []
  }

  const workingSet = new Set(calendar.working_days.map((d) => d.trim().toLowerCase()))
  const holidaySet = new Set((calendar.holidays || []).map((h) => h.date.trim()))
  const excludedRanges = (calendar.exam_periods || []).filter((e) => e.exclude_classes !== false)
  const overrideMap = new Map(
    (calendar.saturday_overrides || []).map((o) => [o.date.trim(), o.follow_day.toLowerCase()])
  )

  // Lecture Plan strictly includes Lectures (and optional Tutorials), NEVER Labs or (P) practicals
  const lectureSlots = (timetable.course_slots || []).filter(
    (s) => (s.slot_type === 'Lecture' || s.slot_type === 'Tutorial') && !isPracticalOrLabSlot(s)
  )
  if (lectureSlots.length === 0) return []

  const results: TeachingDateSlot[] = []
  const cursor = new Date(start.getTime())

  while (cursor.getTime() <= end.getTime()) {
    const iso = formatIsoDateUtc(cursor)
    const dayName = DAY_NAMES[cursor.getUTCDay()]
    const dayLower = dayName.toLowerCase()

    let isWorking = workingSet.has(dayLower)
    if (dayName === 'Saturday') {
      const satOccurrence = Math.ceil(cursor.getUTCDate() / 7)
      if (calendar.saturday_policy === 'none') isWorking = false
      else if (calendar.saturday_policy === 'all') isWorking = true
      else if (calendar.saturday_policy === 'odd_working') isWorking = satOccurrence % 2 === 1
      else if (calendar.saturday_policy === 'even_working') isWorking = satOccurrence % 2 === 0
      else if (calendar.saturday_policy === 'first_third_off') {
        isWorking = satOccurrence !== 1 && satOccurrence !== 3
      }
      if (overrideMap.has(iso)) {
        isWorking = satOccurrence !== 1 && satOccurrence !== 3
      }
    }

    const isHoliday = holidaySet.has(iso)
    const isExam = excludedRanges.some((r) => iso >= r.start_date && iso <= r.end_date)

    if (isWorking && !isHoliday && !isExam) {
      const effectiveTimetableDay =
        dayName === 'Saturday' && overrideMap.has(iso) ? overrideMap.get(iso)! : dayLower

      const daySlots = lectureSlots
        .filter((s) => s.day.toLowerCase() === effectiveTimetableDay)
        .sort((a, b) => a.start_time.localeCompare(b.start_time))

      for (const slot of daySlots) {
        results.push({
          planned_date: iso,
          day: dayName,
          slot_type: slot.slot_type,
          start_time: slot.start_time
        })
      }
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  return results
}

function apportionSlotsByHours(totalTeachingSlots: number, units: UnitModule[]): number[] {
  if (units.length === 0 || totalTeachingSlots <= 0) return []
  const weights = units.map((u) => Math.max(1, u.hours || 1))
  const totalWeight = weights.reduce((a, b) => a + b, 0)

  const exact = weights.map((w) => (w / totalWeight) * totalTeachingSlots)
  const floors = exact.map((e) => Math.floor(e))
  const remaining = totalTeachingSlots - floors.reduce((a, b) => a + b, 0)

  const remainders = exact
    .map((e, idx) => ({ idx, rem: e - floors[idx] }))
    .sort((a, b) => b.rem - a.rem)

  for (let i = 0; i < remaining; i++) {
    floors[remainders[i % remainders.length].idx] += 1
  }
  return floors
}

function findCoForUnit(unitNumber: string, cos: CourseOutcome[]): string {
  const norm = unitNumber.trim().toLowerCase()
  const normRoman = toRomanUnitLabel(unitNumber).toLowerCase()
  const matched = cos.find((co) =>
    (co.units_modules || []).some((u) => {
      const uNorm = u.trim().toLowerCase()
      const uRoman = toRomanUnitLabel(u).toLowerCase()
      return (
        uNorm === norm ||
        uNorm.includes(norm) ||
        norm.includes(uNorm) ||
        (normRoman && uRoman === normRoman)
      )
    })
  )
  return matched?.co_code || cos[0]?.co_code || 'CO1'
}

/**
 * Splits long multi-clause syllabus topic strings into finer ordered sub-topics cleanly when more slots are allotted.
 */
function splitCompoundTopic(topic: string): string[] {
  const trimmed = topic.trim()
  if (!trimmed) return []

  // Split around semicolons first, then colon-prefixed sub-clauses, then commas outside parens
  const semiParts = trimmed.split(/\s*;\s*/).filter(Boolean)
  if (semiParts.length > 1) return semiParts

  const colonIdx = trimmed.indexOf(':')
  if (colonIdx > 3 && colonIdx < trimmed.length - 4) {
    const prefix = trimmed.slice(0, colonIdx).trim()
    const rest = trimmed.slice(colonIdx + 1).trim()
    const commaSubs = rest.split(/\s*,\s*/).filter(Boolean)
    if (commaSubs.length >= 3) {
      return [
        `${prefix}: ${commaSubs[0]}, ${commaSubs[1]}`,
        ...commaSubs.slice(2).map((sub, i) => (i === 0 && sub.length < 25 ? `${prefix}: ${sub}` : sub))
      ]
    }
    if (commaSubs.length === 2) {
      return [`${prefix}: ${commaSubs[0]}`, `${prefix}: ${commaSubs[1]}`]
    }
  }

  const commaParts = trimmed.split(/\s*,\s*/).filter(Boolean)
  if (commaParts.length >= 2) {
    return commaParts
  }
  return [trimmed]
}

function buildUnitTopicChunks(unit: UnitModule, slotCount: number): string[] {
  if (slotCount <= 0) return []
  let items = (unit.topics.length > 0 ? unit.topics : [unit.title]).map((t) => t.trim()).filter(Boolean)
  if (items.length === 0) items = [unit.title || unit.unit_number]

  // While we have more allotted lectures than items, split the longest compound item in place
  while (items.length < slotCount) {
    let bestIdx = -1
    let bestParts: string[] = []
    let bestScore = 0
    for (let i = 0; i < items.length; i++) {
      const parts = splitCompoundTopic(items[i])
      if (parts.length > 1 && items[i].length > bestScore) {
        bestScore = items[i].length
        bestIdx = i
        bestParts = parts
      }
    }
    if (bestIdx < 0) break
    const room = slotCount - items.length + 1
    const mergedTail =
      bestParts.length > room
        ? [...bestParts.slice(0, room - 1), bestParts.slice(room - 1).join(', ')]
        : bestParts
    items = [...items.slice(0, bestIdx), ...mergedTail, ...items.slice(bestIdx + 1)]
  }

  if (items.length === slotCount) {
    return items
  }
  if (items.length > slotCount) {
    // Merge adjacent items in exact sequential order so 100% of syllabus topics remain covered
    const chunks: string[] = []
    for (let i = 0; i < slotCount; i++) {
      const startIdx = Math.floor((i * items.length) / slotCount)
      const endIdx = Math.floor(((i + 1) * items.length) / slotCount)
      chunks.push(items.slice(startIdx, Math.max(startIdx + 1, endIdx)).join(', '))
    }
    return chunks
  }

  // Remaining excess slots after exhausting compound splits: expand longer topics with Part labels
  const expanded: string[] = []
  for (let i = 0; i < slotCount; i++) {
    const topicIdx = Math.floor((i * items.length) / slotCount)
    const countForTopic =
      Math.floor(((topicIdx + 1) * slotCount) / items.length) -
      Math.floor((topicIdx * slotCount) / items.length)
    const occIdx = i - Math.floor((topicIdx * slotCount) / items.length)
    const base = items[topicIdx]
    expanded.push(countForTopic > 1 ? `${base} (Part ${occIdx + 1})` : base)
  }
  return expanded
}

interface CalendarInlineEvent {
  start_date: string
  end_date: string
  label: string
}

function buildInlineCalendarEvents(calendar: CalendarJson): CalendarInlineEvent[] {
  const events: CalendarInlineEvent[] = []
  const sortedHolidays = [...(calendar.holidays || [])]
    .filter((h) => h.date && h.name)
    .sort((a, b) => a.date.localeCompare(b.date))

  for (const h of sortedHolidays) {
    const prev = events[events.length - 1]
    const normName = h.name.replace(/\s*Vacation\s*$/i, ' Break').trim()
    const isContiguousSame =
      prev &&
      prev.label.toLowerCase() === normName.toLowerCase() &&
      (() => {
        const dtPrev = parseIsoDateUtc(prev.end_date)
        const dtCurr = parseIsoDateUtc(h.date)
        return dtPrev && dtCurr ? Math.round((dtCurr.getTime() - dtPrev.getTime()) / 86400000) <= 2 : false
      })()

    if (isContiguousSame) {
      prev.end_date = h.date
    } else {
      events.push({ start_date: h.date, end_date: h.date, label: normName })
    }
  }

  for (const ex of calendar.exam_periods || []) {
    if (!ex.start_date || !ex.name) continue
    events.push({
      start_date: ex.start_date,
      end_date: ex.end_date || ex.start_date,
      label: ex.name
    })
  }

  return events.sort((a, b) => a.start_date.localeCompare(b.start_date))
}

function computeItTagForDate(
  isoDate: string,
  lectureIdx: number,
  totalLectures: number,
  calendar?: CalendarJson
): string {
  const exams = [...(calendar?.exam_periods || [])]
    .filter((e) => e.start_date && /ISA|Internal\s*Test/i.test(e.name))
    .sort((a, b) => a.start_date.localeCompare(b.start_date))

  if (exams.length >= 2) {
    const isa1Start = exams[0].start_date
    const isa2Start = exams[1].start_date
    if (isoDate < isa1Start) return 'IT1'
    if (isoDate < isa2Start) return 'IT2'
    return 'IT3'
  }
  if (exams.length === 1) {
    if (isoDate < exams[0].start_date) return 'IT1'
    const progress = lectureIdx / Math.max(1, totalLectures)
    return progress < 0.72 ? 'IT2' : 'IT3'
  }
  const progress = lectureIdx / Math.max(1, totalLectures)
  if (progress < 0.38) return 'IT1'
  if (progress < 0.72) return 'IT2'
  return 'IT3'
}

export function allocateSyllabusToSlots(params: {
  teachingDates: TeachingDateSlot[]
  units: UnitModule[]
  cos: CourseOutcome[]
  scheduleConfig: ScheduleConfig
  defaultReference?: string
  calendar?: CalendarJson
  includeCalendarEvents?: boolean
}): LecturePlanRow[] {
  const {
    teachingDates,
    units,
    cos,
    scheduleConfig,
    defaultReference = 'T1',
    calendar,
    includeCalendarEvents = false
  } = params
  const totalSlots = teachingDates.length
  if (totalSlots === 0) return []

  const requestedReserve = includeCalendarEvents
    ? 0
    : Math.max(0, scheduleConfig.test_slots_count || 0) +
      Math.max(0, scheduleConfig.revision_slots_count || 0) +
      Math.max(0, scheduleConfig.buffer_slots_count || 0)

  const maxReserve = Math.max(0, totalSlots - Math.min(totalSlots, Math.max(1, units.length)))
  const actualReserve = Math.min(requestedReserve, maxReserve)
  const teachingCount = totalSlots - actualReserve

  const reserveIndices = new Map<number, string>()
  if (actualReserve > 0) {
    const tests = Math.min(scheduleConfig.test_slots_count || 0, actualReserve)
    const revisions = Math.min(scheduleConfig.revision_slots_count || 0, actualReserve - tests)
    const buffers = actualReserve - tests - revisions

    for (let t = 0; t < tests; t++) {
      const targetPos =
        tests === 1
          ? Math.floor(totalSlots * 0.5)
          : Math.floor(((t + 1) / (tests + 1)) * (totalSlots - revisions - buffers))
      let pos = Math.min(totalSlots - 1, Math.max(1, targetPos))
      while (reserveIndices.has(pos) && pos < totalSlots - 1) pos++
      reserveIndices.set(pos, `Internal Assessment / Unit Test ${t + 1}`)
    }

    let tailPos = totalSlots - 1
    for (let b = 0; b < buffers; b++) {
      while (reserveIndices.has(tailPos) && tailPos > 0) tailPos--
      reserveIndices.set(tailPos, 'Buffer / Catch-up Slot')
    }
    for (let r = 0; r < revisions; r++) {
      while (reserveIndices.has(tailPos) && tailPos > 0) tailPos--
      reserveIndices.set(tailPos, 'Syllabus Revision & Question Bank Discussion')
    }
  }

  const effectiveUnits: UnitModule[] =
    units.length > 0
      ? units
      : [{ unit_number: 'Unit 1', title: 'Course Topics', hours: 10, topics: ['Core Syllabus'] }]

  const countsPerUnit = apportionSlotsByHours(teachingCount, effectiveUnits)

  const unitTopicQueue: Array<{ unit_number: string; topic: string; co_code: string }> = []
  effectiveUnits.forEach((unit, idx) => {
    const slotCount = countsPerUnit[idx] || 0
    const chunks = buildUnitTopicChunks(unit, slotCount)
    const coCode = findCoForUnit(unit.unit_number, cos)
    for (const topic of chunks) {
      unitTopicQueue.push({
        unit_number: includeCalendarEvents ? toRomanUnitLabel(unit.unit_number) : unit.unit_number,
        topic,
        co_code: coCode
      })
    }
  })

  let qIdx = 0
  const scheduledTeachingRows: LecturePlanRow[] = teachingDates.map((slot, idx) => {
    const reserveLabel = reserveIndices.get(idx)
    if (reserveLabel) {
      return {
        lecture_no: idx + 1,
        planned_date: slot.planned_date,
        day: slot.day,
        unit_number: '-',
        topic: reserveLabel,
        co_code: cos.map((c) => c.co_code).slice(0, 2).join(', ') || 'All COs',
        teaching_method: reserveLabel.includes('Test') ? 'Written Assessment' : 'Interactive Review',
        reference: 'Question Bank / Notes',
        it_tag: computeItTagForDate(slot.planned_date, idx, totalSlots, calendar),
        is_buffer: true,
        is_event: false,
        buffer_label: reserveLabel
      }
    }

    const item = unitTopicQueue[qIdx++] || {
      unit_number: includeCalendarEvents
        ? toRomanUnitLabel(effectiveUnits[effectiveUnits.length - 1].unit_number)
        : effectiveUnits[effectiveUnits.length - 1].unit_number,
      topic: 'Course Topic Review',
      co_code: cos[0]?.co_code || 'CO1'
    }

    return {
      lecture_no: idx + 1,
      planned_date: slot.planned_date,
      day: slot.day,
      unit_number: item.unit_number,
      topic: item.topic,
      co_code: item.co_code,
      teaching_method: includeCalendarEvents
        ? 'Chalk Talk/PPT'
        : slot.slot_type === 'Tutorial'
          ? 'Problem Solving / Tutorial'
          : 'Chalk & Talk / PPT',
      reference: defaultReference,
      it_tag: computeItTagForDate(slot.planned_date, idx, totalSlots, calendar),
      is_buffer: false,
      is_event: false,
      buffer_label: ''
    }
  })

  if (!includeCalendarEvents || !calendar) {
    return scheduledTeachingRows
  }

  // Merge inline holiday, vacation, college event, and ISA rows chronologically
  const inlineEvents = buildInlineCalendarEvents(calendar).filter(
    (ev) => ev.start_date >= calendar.commencement_date && ev.start_date <= calendar.end_date
  )

  const combined: LecturePlanRow[] = []
  let evIdx = 0
  for (const row of scheduledTeachingRows) {
    while (evIdx < inlineEvents.length && inlineEvents[evIdx].start_date <= row.planned_date) {
      const ev = inlineEvents[evIdx++]
      combined.push({
        lecture_no: 0,
        planned_date: ev.start_date,
        event_end_date: ev.end_date,
        day: '',
        unit_number: '',
        topic: ev.label,
        co_code: '',
        teaching_method: '',
        reference: '',
        it_tag: '',
        is_buffer: true,
        is_event: true,
        buffer_label: ev.label
      })
    }
    combined.push(row)
  }
  while (evIdx < inlineEvents.length) {
    const ev = inlineEvents[evIdx++]
    combined.push({
      lecture_no: 0,
      planned_date: ev.start_date,
      event_end_date: ev.end_date,
      day: '',
      unit_number: '',
      topic: ev.label,
      co_code: '',
      teaching_method: '',
      reference: '',
      it_tag: '',
      is_buffer: true,
      is_event: true,
      buffer_label: ev.label
    })
  }

  return combined
}
