import type { PositionedTextItem } from '@/lib/extractors/pdf'
import type { TimetableSlot } from '@shared/types'

const DAY_ALIASES: Readonly<Record<string, TimetableSlot['day']>> = {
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

interface TimeColBand {
  label: string
  startTime: string
  endTime: string
  xCenter: number
  xMin: number
  xMax: number
}

interface DayRowBand {
  day: TimetableSlot['day']
  yCenter: number
  yMin: number
  yMax: number
}

function normalizeCollegeHour(hour: number, minute: number): string {
  // Morning: 8..12 stays 08..12; Afternoon: 1..7 -> 13..19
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

function itemCenterX(item: PositionedTextItem): number {
  const w = typeof item.width === 'number' && item.width > 0 ? item.width : item.str.length * 4
  return item.x + w / 2
}

function groupIntoVisualLines(items: PositionedTextItem[]): string[] {
  if (items.length === 0) return []
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(a.y - b.y) > 4) return b.y - a.y
    return a.x - b.x
  })

  const rows: PositionedTextItem[][] = []
  for (const it of sorted) {
    const last = rows[rows.length - 1]
    if (last && Math.abs(last[0].y - it.y) <= 4) {
      last.push(it)
    } else {
      rows.push([it])
    }
  }

  return rows
    .map((line) =>
      line
        .sort((a, b) => a.x - b.x)
        .map((t) => t.str.trim())
        .filter(Boolean)
        .join(' ')
        .trim()
    )
    .filter(Boolean)
}

/**
 * Deterministically parses a structured PDF timetable grid using exact (x, y) PDF coordinates.
 * Returns null if no tabular Day x Time grid is found (e.g., scanned/handwritten PDF).
 */
export function parseTimetableFromPdfItems(pages: PositionedTextItem[][]): TimetableSlot[] | null {
  for (const pageItems of pages) {
    if (pageItems.length < 6) continue

    // 1. Locate time-column header row (horizontal row with >= 3 time ranges like "9-10", "11.15-12.15")
    const byY = [...pageItems].sort((a, b) => b.y - a.y)
    const yRows: PositionedTextItem[][] = []
    for (const item of byY) {
      const last = yRows[yRows.length - 1]
      if (last && Math.abs(last[0].y - item.y) <= 6) {
        last.push(item)
      } else {
        yRows.push([item])
      }
    }

    let headerRowY: number | null = null
    let rawTimeCols: Array<{ label: string; startTime: string; endTime: string; xCenter: number }> = []

    for (const row of yRows) {
      const candidateCols: Array<{
        label: string
        startTime: string
        endTime: string
        xCenter: number
      }> = []
      for (const item of row) {
        const parsed = parseTimeRangeHeader(item.str)
        if (parsed) {
          candidateCols.push({
            label: item.str.trim(),
            startTime: parsed.startTime,
            endTime: parsed.endTime,
            xCenter: itemCenterX(item)
          })
        }
      }
      if (candidateCols.length >= 3) {
        headerRowY = row.reduce((s, i) => s + i.y, 0) / row.length
        rawTimeCols = candidateCols.sort((a, b) => a.xCenter - b.xCenter)
        break
      }
    }

    if (headerRowY === null || rawTimeCols.length < 3) continue

    const timeCols: TimeColBand[] = rawTimeCols.map((col, idx) => {
      const prevGap =
        idx > 0 ? col.xCenter - rawTimeCols[idx - 1].xCenter : rawTimeCols[1].xCenter - col.xCenter
      const nextGap =
        idx < rawTimeCols.length - 1
          ? rawTimeCols[idx + 1].xCenter - col.xCenter
          : col.xCenter - rawTimeCols[idx - 1].xCenter
      return {
        ...col,
        xMin: col.xCenter - prevGap / 2,
        xMax: col.xCenter + nextGap / 2
      }
    })

    // 2. Locate Day rows ("MON".."SAT") below the time header row and left of time columns
    const dayAnchors: Array<{ day: TimetableSlot['day']; yCenter: number }> = []
    const leftBound = timeCols[0].xMin + 12

    for (const item of pageItems) {
      if (item.y >= headerRowY - 6) continue
      if (itemCenterX(item) > leftBound) continue
      const key = item.str.replace(/[^a-zA-Z]/g, '').toUpperCase()
      const mappedDay = DAY_ALIASES[key]
      if (mappedDay && !dayAnchors.some((d) => d.day === mappedDay)) {
        dayAnchors.push({ day: mappedDay, yCenter: item.y })
      }
    }

    if (dayAnchors.length < 3) continue
    dayAnchors.sort((a, b) => b.yCenter - a.yCenter)

    // Find optional bottom table boundary (e.g. "Subject Code" / "Total Load")
    const legendItem = pageItems
      .filter(
        (it) =>
          it.y < dayAnchors[dayAnchors.length - 1].yCenter - 8 &&
          /\b(?:Subject Code|Subject Title|Abbreviation|Total Load)\b/i.test(it.str)
      )
      .sort((a, b) => b.y - a.y)[0]

    const avgRowStep =
      dayAnchors.length > 1
        ? (dayAnchors[0].yCenter - dayAnchors[dayAnchors.length - 1].yCenter) /
          (dayAnchors.length - 1)
        : 45

    const dayBands: DayRowBand[] = dayAnchors.map((anchor, idx) => {
      const yMax =
        idx === 0
          ? Math.min(headerRowY - 6, anchor.yCenter + avgRowStep * 0.55)
          : (dayAnchors[idx - 1].yCenter + anchor.yCenter) / 2
      const defaultYMin = anchor.yCenter - avgRowStep * 0.55
      const yMin =
        idx === dayAnchors.length - 1
          ? legendItem
            ? Math.max(legendItem.y + 6, defaultYMin)
            : defaultYMin
          : (anchor.yCenter + dayAnchors[idx + 1].yCenter) / 2
      return {
        day: anchor.day,
        yCenter: anchor.yCenter,
        yMin,
        yMax
      }
    })

    // 3. Bucket cell items into (day, timeCol)
    const extractedSlots: TimetableSlot[] = []

    for (const dayBand of dayBands) {
      for (const col of timeCols) {
        const cellItems = pageItems.filter((it) => {
          const cx = itemCenterX(it)
          return (
            it.y >= dayBand.yMin &&
            it.y < dayBand.yMax &&
            cx >= col.xMin &&
            cx < col.xMax
          )
        })
        if (cellItems.length === 0) continue

        const lines = groupIntoVisualLines(cellItems)
        if (lines.length === 0) continue
        const fullCellText = lines.join(' ')

        // Strictly skip Practical / Lab "(P)" / "LAB" cells
        if (/\(\s*p\s*\)|\b(?:lab|practical|prac)\b/i.test(fullCellText)) {
          continue
        }

        const isTutorial = /\(\s*t\s*\)|\btutorial\b/i.test(fullCellText)
        const subjectLine =
          lines.find((l) => /\(\s*[LT]\s*\)/i.test(l)) || lines[0] || ''
        const subjectShortForm = subjectLine
          .replace(/\(\s*[LT]\s*\)/gi, '')
          .replace(/\s+/g, ' ')
          .trim()

        const remainingLines = lines.filter((l) => l !== subjectLine)
        const divisionLine =
          remainingLines.find((l) =>
            /\b(?:FE|SE|TE|BE|ME|COMP|IT|CSE|DS|ECS|EXTC|MECH|CIVIL|DIV|CLASS)\b/i.test(l)
          ) ||
          (remainingLines.length >= 2 ? remainingLines[0] : '')

        const roomLine =
          remainingLines.find((l) => l !== divisionLine) || ''

        if (!subjectShortForm) continue

        extractedSlots.push({
          day: dayBand.day,
          start_time: col.startTime,
          end_time: col.endTime,
          slot_type: isTutorial ? 'Tutorial' : 'Lecture',
          subject_short_form: subjectShortForm,
          division: divisionLine.trim(),
          room: roomLine.trim()
        })
      }
    }

    if (extractedSlots.length > 0) {
      return extractedSlots
    }
  }

  return null
}
