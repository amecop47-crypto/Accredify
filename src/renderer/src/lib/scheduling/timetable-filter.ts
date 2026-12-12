import type { TimetableSlot } from '@shared/types'

export interface ParsedClassDescriptor {
  raw: string
  yearLevel: 'FE' | 'SE' | 'TE' | 'BE' | 'ME' | null
  branch: string
  division: string | null
}

export interface DetectedClassSummary {
  key: string
  subjectShortForm: string
  division: string
  count: number
  rooms: string[]
}

export interface FilteredTimetableResult {
  matchedSlots: TimetableSlot[]
  unnumberedSharedSlots: TimetableSlot[]
  rejectedOtherClassSlots: TimetableSlot[]
  rejectedOtherSubjectSlots: TimetableSlot[]
  rejectedLabSlots: TimetableSlot[]
  ambiguousDivisionsForSubject: string[]
  detectedGroups: DetectedClassSummary[]
}

const YEAR_LEVELS = new Set(['FE', 'SE', 'TE', 'BE', 'ME'])
const FILLER_TOKENS = new Set(['DIV', 'DIVISION', 'CLASS', 'BATCH', 'SEC', 'SECTION', 'SEM'])

/**
 * Parses a "HH:MM" or "H.MM" string into minutes since midnight for duration checks.
 */
function parseTimeMinutes(raw: string): number | null {
  const m = raw.trim().match(/^(\d{1,2})[:.](\d{2})$/)
  if (!m) return null
  const hh = Number(m[1])
  const mm = Number(m[2])
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 23 || mm > 59) return null
  return hh * 60 + mm
}

/**
 * Returns true if a timetable slot represents a Practical / Lab "(P)" session rather than a 1-hour Lecture "(L)".
 */
export function isPracticalOrLabSlot(slot: Pick<TimetableSlot, 'slot_type' | 'subject_short_form' | 'division' | 'start_time' | 'end_time'>): boolean {
  if (slot.slot_type === 'Lab') return true

  const subj = (slot.subject_short_form || '').trim()
  const div = (slot.division || '').trim()
  if (/\(\s*p\s*\)/i.test(subj) || /\(\s*p\s*\)/i.test(div)) return true
  if (/\b(?:lab|practical|prac)\b/i.test(subj)) return true

  if (slot.slot_type !== 'Tutorial') {
    const startMin = parseTimeMinutes(slot.start_time || '')
    const endMin = parseTimeMinutes(slot.end_time || '')
    if (startMin !== null && endMin !== null) {
      let diff = endMin - startMin
      // Handle un-normalized afternoon clock like "02:00"-"04:00" or "12:15"-"02:15"
      if (diff < 0) diff += 12 * 60
      if (diff >= 105) return true
    }
  }

  return false
}

/**
 * Strips "(L)" / "(T)" / "(P)" suffixes and punctuation from a subject abbreviation for exact comparison.
 */
export function normalizeSubjectShortForm(raw: string): string {
  return raw
    .replace(/\(\s*[LTP]\s*\)/gi, ' ')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .trim()
    .toUpperCase()
}

/**
 * Parses class/division labels such as "TE COMP 1", "comp2", "T.E. COMP-1 (A)", or "ME DS 2".
 */
export function parseClassDescriptor(raw: string): ParsedClassDescriptor {
  const cleaned = raw
    .replace(/\(\s*[LTP]\s*\)/gi, ' ')
    // Normalize dotted degree/year prefixes like "T.E.", "F.E.", "S.E.", "B.E.", "M.E."
    .replace(/\b([FfSsTtBbMm])\s*\.\s*([Ee])\s*\.?/g, '$1$2 ')
    // Parenthesized single letters like "(A)" or "(C)" indicate lab sub-batches, not class division
    .replace(/\(\s*[A-Z0-9]{1,2}\s*\)/gi, ' ')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2')
    .replace(/[._/\-]+/g, ' ')
    .toUpperCase()
    .trim()

  const tokens = cleaned
    .split(/\s+/)
    .filter(Boolean)
    .filter((t) => !FILLER_TOKENS.has(t))

  let yearLevel: ParsedClassDescriptor['yearLevel'] = null
  const remaining: string[] = []

  for (const tok of tokens) {
    if (!yearLevel && YEAR_LEVELS.has(tok)) {
      yearLevel = tok as ParsedClassDescriptor['yearLevel']
      continue
    }
    remaining.push(tok)
  }

  // Normalize common department words
  const normRemaining: string[] = []
  for (let i = 0; i < remaining.length; i++) {
    const tok = remaining[i]
    if (tok === 'COMPUTER' || tok === 'COMPUTERS' || tok === 'COMPS') {
      normRemaining.push('COMP')
    } else if (tok === 'DATA' && remaining[i + 1] === 'SCIENCE') {
      normRemaining.push('DS')
      i++
    } else if (tok === 'DATASCIENCE') {
      normRemaining.push('DS')
    } else if (tok === 'ELECTRONICS' || tok === 'ENTC') {
      normRemaining.push('ETC')
    } else {
      normRemaining.push(tok)
    }
  }

  let division: string | null = null
  const branchTokens: string[] = []

  for (let i = 0; i < normRemaining.length; i++) {
    const tok = normRemaining[i]
    if (/^\d+$/.test(tok)) {
      division = tok
    } else if (
      i === normRemaining.length - 1 &&
      branchTokens.length > 0 &&
      /^[A-D]$/.test(tok)
    ) {
      division = tok
    } else {
      branchTokens.push(tok)
    }
  }

  return {
    raw: raw.trim(),
    yearLevel,
    branch: branchTokens.join(' '),
    division
  }
}

export function stripLectureSuffix(subject: string): string {
  return subject.replace(/\(\s*[LT]\s*\)/gi, '').replace(/\s+/g, ' ').trim()
}

export function slotMatchesSubject(
  slot: TimetableSlot,
  target: { shortForm: string; courseCode?: string; courseTitle?: string }
): boolean {
  const slotToken = normalizeSubjectShortForm(slot.subject_short_form || '')
  if (!slotToken) return true

  const shortToken = normalizeSubjectShortForm(target.shortForm || '')
  const codeToken = normalizeSubjectShortForm(target.courseCode || '')
  const titleToken = normalizeSubjectShortForm(target.courseTitle || '')

  if (shortToken && slotToken === shortToken) return true
  if (codeToken && slotToken === codeToken) return true
  if (titleToken && slotToken === titleToken) return true
  return false
}

export type DivisionMatchOutcome = 'exact' | 'unnumbered_shared' | 'mismatch'

export function matchSlotDivision(
  slotDivisionRaw: string | undefined,
  targetDivisionRaw: string
): DivisionMatchOutcome {
  const target = parseClassDescriptor(targetDivisionRaw)
  if (!target.raw) return 'exact'

  const slot = parseClassDescriptor(slotDivisionRaw || '')
  if (!slot.raw) return 'unnumbered_shared'

  if (slot.yearLevel && target.yearLevel && slot.yearLevel !== target.yearLevel) {
    return 'mismatch'
  }

  if (slot.branch && target.branch && slot.branch !== target.branch) {
    return 'mismatch'
  }

  if (slot.division && target.division) {
    return slot.division === target.division ? 'exact' : 'mismatch'
  }

  if (target.division && !slot.division) {
    // e.g., target is "TE COMP 1", Saturday slot says "TE COMP" with no division number
    return 'unnumbered_shared'
  }

  if (!target.division && slot.division) {
    // User didn't pick 1 or 2, while slot specifies division e.g. "TE COMP 1"
    return 'mismatch'
  }

  return 'exact'
}

/**
 * Deterministically filters uploaded timetable slots so:
 * 1. ALL Practical/Lab "(P)" slots are excluded.
 * 2. Only slots matching the target Subject Abbreviation / Course Code are kept.
 * 3. Separate divisions (e.g., "TE COMP 1" vs "TE COMP 2") are never merged together.
 */
export function filterLectureSlotsForTarget(
  rawSlots: TimetableSlot[],
  target: {
    shortForm: string
    courseCode?: string
    courseTitle?: string
    targetClass: string
  }
): FilteredTimetableResult {
  const rejectedLabSlots: TimetableSlot[] = []
  const rejectedOtherSubjectSlots: TimetableSlot[] = []
  const rejectedOtherClassSlots: TimetableSlot[] = []
  const unnumberedSharedSlots: TimetableSlot[] = []
  const matchedSlots: TimetableSlot[] = []

  const groupMap = new Map<string, DetectedClassSummary>()
  const subjectDivisions = new Set<string>()
  const lectureSlotsOnly: TimetableSlot[] = []

  for (const rawSlot of rawSlots) {
    if (isPracticalOrLabSlot(rawSlot)) {
      rejectedLabSlots.push(rawSlot)
      continue
    }

    const cleanSlot: TimetableSlot = {
      ...rawSlot,
      slot_type: rawSlot.slot_type === 'Tutorial' ? 'Tutorial' : 'Lecture',
      subject_short_form: stripLectureSuffix(rawSlot.subject_short_form || ''),
      division: (rawSlot.division || '').replace(/\s+/g, ' ').trim(),
      room: (rawSlot.room || '').replace(/\s+/g, ' ').trim()
    }
    lectureSlotsOnly.push(cleanSlot)

    const gSubj = cleanSlot.subject_short_form || '(Subject)'
    const gDiv = cleanSlot.division || '(Unassigned Class)'
    const gKey = `${gSubj.toUpperCase()}::${gDiv.toUpperCase()}`
    const existing = groupMap.get(gKey)
    if (existing) {
      existing.count += 1
      if (cleanSlot.room && !existing.rooms.includes(cleanSlot.room)) {
        existing.rooms.push(cleanSlot.room)
      }
    } else {
      groupMap.set(gKey, {
        key: gKey,
        subjectShortForm: gSubj,
        division: gDiv,
        count: 1,
        rooms: cleanSlot.room ? [cleanSlot.room] : []
      })
    }

    if (slotMatchesSubject(cleanSlot, target)) {
      const desc = parseClassDescriptor(cleanSlot.division || '')
      if (desc.division && cleanSlot.division) {
        subjectDivisions.add(cleanSlot.division)
      }
    }
  }

  for (const slot of lectureSlotsOnly) {
    if (!slotMatchesSubject(slot, target)) {
      rejectedOtherSubjectSlots.push(slot)
      continue
    }

    const match = matchSlotDivision(slot.division, target.targetClass)
    if (match === 'exact') {
      matchedSlots.push(slot)
    } else if (match === 'unnumbered_shared') {
      // Only treat as exact if NO division numbers exist anywhere for this subject in the timetable
      if (!slot.division && subjectDivisions.size === 0 && !parseClassDescriptor(target.targetClass).division) {
        matchedSlots.push(slot)
      } else {
        unnumberedSharedSlots.push(slot)
      }
    } else {
      rejectedOtherClassSlots.push(slot)
    }
  }

  const targetParsed = parseClassDescriptor(target.targetClass)
  const ambiguousDivisionsForSubject =
    !targetParsed.division && subjectDivisions.size > 1 ? Array.from(subjectDivisions).sort() : []

  const dedupeSort = (arr: TimetableSlot[]) => {
    const seen = new Set<string>()
    return arr.filter((s) => {
      const k = `${s.day}|${s.start_time}|${s.end_time}|${s.division || ''}|${s.subject_short_form || ''}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  }

  return {
    matchedSlots: dedupeSort(matchedSlots),
    unnumberedSharedSlots: dedupeSort(unnumberedSharedSlots),
    rejectedOtherClassSlots,
    rejectedOtherSubjectSlots,
    rejectedLabSlots,
    ambiguousDivisionsForSubject,
    detectedGroups: Array.from(groupMap.values()).sort((a, b) =>
      `${a.subjectShortForm} ${a.division}`.localeCompare(`${b.subjectShortForm} ${b.division}`)
    )
  }
}
