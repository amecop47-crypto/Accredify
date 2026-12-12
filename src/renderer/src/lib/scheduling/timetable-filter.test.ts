import { describe, expect, it } from 'vitest'
import {
  filterLectureSlotsForTarget,
  isPracticalOrLabSlot,
  parseClassDescriptor
} from './timetable-filter'
import type { TimetableSlot } from '@shared/types'

describe('Timetable strict (L) vs (P) filtering and COMP 1 vs COMP 2 division isolation', () => {
  // Mirrors the real DBCE Prof. Amey Kerkar Odd Sem 2026-27 timetable PDF
  const fullTimetableSlots: TimetableSlot[] = [
    // AI (L) TE COMP 1
    {
      day: 'Monday',
      start_time: '09:00',
      end_time: '10:00',
      slot_type: 'Lecture',
      subject_short_form: 'AI',
      division: 'TE COMP 1',
      room: 'C-08'
    },
    {
      day: 'Wednesday',
      start_time: '14:00',
      end_time: '15:00',
      slot_type: 'Lecture',
      subject_short_form: 'AI',
      division: 'TE COMP 1',
      room: 'C-08'
    },
    {
      day: 'Friday',
      start_time: '12:15',
      end_time: '13:15',
      slot_type: 'Lecture',
      subject_short_form: 'AI',
      division: 'TE COMP 1',
      room: 'C-08'
    },
    // AI (L) TE COMP 2
    {
      day: 'Monday',
      start_time: '11:15',
      end_time: '12:15',
      slot_type: 'Lecture',
      subject_short_form: 'AI',
      division: 'TE COMP 2',
      room: 'T4'
    },
    {
      day: 'Tuesday',
      start_time: '11:15',
      end_time: '12:15',
      slot_type: 'Lecture',
      subject_short_form: 'AI',
      division: 'TE COMP 2',
      room: 'T4'
    },
    {
      day: 'Wednesday',
      start_time: '10:00',
      end_time: '11:00',
      slot_type: 'Lecture',
      subject_short_form: 'AI',
      division: 'TE COMP 2',
      room: 'T4'
    },
    // Saturday un-numbered TE COMP
    {
      day: 'Saturday',
      start_time: '11:15',
      end_time: '12:15',
      slot_type: 'Lecture',
      subject_short_form: 'AI',
      division: 'TE COMP',
      room: 'C-08'
    },
    // MLDS (L) ME DS 2 (room mentions ALB/LAB typo — must NOT be falsely rejected as Lab!)
    {
      day: 'Tuesday',
      start_time: '09:00',
      end_time: '10:00',
      slot_type: 'Lecture',
      subject_short_form: 'MLDS (L)',
      division: 'ME DS 2',
      room: 'C11 ALB'
    },
    {
      day: 'Thursday',
      start_time: '11:15',
      end_time: '12:15',
      slot_type: 'Lecture',
      subject_short_form: 'MLDS',
      division: 'ME DS 2',
      room: 'C11 ALB'
    },
    {
      day: 'Friday',
      start_time: '09:00',
      end_time: '10:00',
      slot_type: 'Lecture',
      subject_short_form: 'MLDS',
      division: 'ME DS 2',
      room: 'C11 ALB'
    },
    // Practicals (P) — MUST ALWAYS BE EXCLUDED
    {
      day: 'Tuesday',
      start_time: '14:00',
      end_time: '16:00',
      slot_type: 'Lab',
      subject_short_form: 'AI LAB (P)',
      division: 'TE COMP 1 (A)',
      room: 'C5 LAB'
    },
    {
      day: 'Wednesday',
      start_time: '11:15',
      end_time: '13:15',
      slot_type: 'Lecture', // even if an extractor mislabels a 2-hr AI LAB (P) as Lecture
      subject_short_form: 'AI LAB (P)',
      division: 'TE COMP 2 (A)',
      room: 'C5 LAB'
    },
    {
      day: 'Friday',
      start_time: '14:00',
      end_time: '16:00',
      slot_type: 'Lab',
      subject_short_form: 'MLDS LAB (P)',
      division: 'ME DS 2',
      room: 'C11 LAB'
    }
  ]

  it('parses class variations including comp1, TE COMP 1, COMP-2, and ME DS 2 cleanly', () => {
    expect(parseClassDescriptor('comp1')).toEqual({
      raw: 'comp1',
      yearLevel: null,
      branch: 'COMP',
      division: '1'
    })
    expect(parseClassDescriptor('T.E. COMP 2 (C)')).toEqual({
      raw: 'T.E. COMP 2 (C)',
      yearLevel: 'TE',
      branch: 'COMP',
      division: '2'
    })
    expect(parseClassDescriptor('ME DS 2')).toEqual({
      raw: 'ME DS 2',
      yearLevel: 'ME',
      branch: 'DS',
      division: '2'
    })
  })

  it('strictly isolates TE COMP 1 lectures and keeps un-numbered Saturday TE COMP separate without mixing COMP 2 or Labs', () => {
    const res = filterLectureSlotsForTarget(fullTimetableSlots, {
      shortForm: 'AI',
      courseCode: 'CMP-304',
      courseTitle: 'Artificial Intelligence',
      targetClass: 'TE COMP 1'
    })

    expect(res.rejectedLabSlots).toHaveLength(3)
    expect(res.matchedSlots).toHaveLength(3)
    expect(res.matchedSlots.map((s) => `${s.day} ${s.start_time}`)).toEqual([
      'Monday 09:00',
      'Wednesday 14:00',
      'Friday 12:15'
    ])
    expect(res.unnumberedSharedSlots).toHaveLength(1)
    expect(res.unnumberedSharedSlots[0].day).toBe('Saturday')
    expect(res.rejectedOtherClassSlots).toHaveLength(3) // TE COMP 2 slots
    expect(res.rejectedOtherSubjectSlots).toHaveLength(3) // MLDS slots
  })

  it('isolates comp2 ("TE COMP 2") cleanly even when entered as "comp2"', () => {
    const res = filterLectureSlotsForTarget(fullTimetableSlots, {
      shortForm: 'AI',
      courseCode: 'CMP-304',
      courseTitle: 'Artificial Intelligence',
      targetClass: 'comp2'
    })

    expect(res.matchedSlots).toHaveLength(3)
    expect(res.matchedSlots.map((s) => `${s.day} ${s.start_time}`)).toEqual([
      'Monday 11:15',
      'Tuesday 11:15',
      'Wednesday 10:00'
    ])
  })

  it('keeps MLDS (L) ME DS 2 slots even when room is "C11 ALB" while rejecting MLDS LAB (P)', () => {
    const mldsLecture: TimetableSlot = {
      day: 'Tuesday',
      start_time: '09:00',
      end_time: '10:00',
      slot_type: 'Lecture',
      subject_short_form: 'MLDS (L)',
      division: 'ME DS 2',
      room: 'C11 ALB'
    }
    expect(isPracticalOrLabSlot(mldsLecture)).toBe(false)

    const res = filterLectureSlotsForTarget(fullTimetableSlots, {
      shortForm: 'MLDS',
      courseCode: 'DEN-600',
      courseTitle: 'Machine Learning for Data Sciences',
      targetClass: 'ME DS 2'
    })

    expect(res.matchedSlots).toHaveLength(3)
    expect(res.matchedSlots.map((s) => s.day)).toEqual(['Tuesday', 'Thursday', 'Friday'])
  })
})
