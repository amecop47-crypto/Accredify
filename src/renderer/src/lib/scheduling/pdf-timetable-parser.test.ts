import { describe, expect, it } from 'vitest'
import { parseTimetableFromPdfItems } from './pdf-timetable-parser'
import { filterLectureSlotsForTarget } from './timetable-filter'
import type { PositionedTextItem } from '@/lib/extractors/pdf'

describe('Deterministic PDF timetable grid parser', () => {
  // Exact coordinate layout mirroring Prof. Amey Kerkar's Odd Sem 2026-27 DBCE Timetable PDF
  const sampleItems: PositionedTextItem[] = [
    // Column headers (y = 700)
    { str: 'DAY/TIME', x: 50, y: 700, width: 45 },
    { str: '9-10', x: 120, y: 700, width: 25 },
    { str: '10-11', x: 185, y: 700, width: 30 },
    { str: '11.15-12.15', x: 250, y: 700, width: 55 },
    { str: '12.15-1.15', x: 330, y: 700, width: 50 },
    { str: '1-2', x: 410, y: 700, width: 20 },
    { str: '2-3', x: 470, y: 700, width: 20 },
    { str: '3-4', x: 530, y: 700, width: 20 },

    // MON (y = 650)
    { str: 'MON', x: 55, y: 650, width: 25 },
    { str: 'AI (L)', x: 120, y: 660, width: 25 },
    { str: 'TE COMP 1', x: 112, y: 648, width: 45 },
    { str: 'C-08', x: 120, y: 636, width: 25 },
    { str: 'AI (L)', x: 262, y: 660, width: 25 },
    { str: 'TE COMP 2', x: 252, y: 648, width: 45 },
    { str: 'T4', x: 268, y: 636, width: 15 },

    // TUE (y = 600)
    { str: 'TUE', x: 55, y: 600, width: 25 },
    { str: 'MLDS (L)', x: 115, y: 610, width: 38 },
    { str: 'ME DS 2', x: 115, y: 598, width: 38 },
    { str: 'C11 ALB', x: 115, y: 586, width: 38 },
    { str: 'AI (L)', x: 262, y: 610, width: 25 },
    { str: 'TE COMP 2', x: 252, y: 598, width: 45 },
    { str: 'T4', x: 268, y: 586, width: 15 },
    // Merged Lab cell spanning 2-3 & 3-4
    { str: 'AI LAB (P)', x: 485, y: 608, width: 50 },
    { str: 'TE COMP 1 (A)', x: 480, y: 596, width: 60 },
    { str: 'C5 LAB', x: 492, y: 584, width: 35 },

    // WED (y = 550)
    { str: 'WED', x: 55, y: 550, width: 25 },
    { str: 'AI (L)', x: 185, y: 560, width: 25 },
    { str: 'TE COMP 2', x: 177, y: 548, width: 45 },
    { str: 'T4', x: 192, y: 536, width: 15 },
    { str: 'AI (L)', x: 468, y: 560, width: 25 },
    { str: 'TE COMP 1', x: 458, y: 548, width: 45 },
    { str: 'C-08', x: 468, y: 536, width: 25 },

    // THU (y = 500)
    { str: 'THU', x: 55, y: 500, width: 25 },
    { str: 'MLDS (L)', x: 258, y: 510, width: 38 },
    { str: 'ME DS 2', x: 258, y: 498, width: 38 },
    { str: 'C11 ALB', x: 258, y: 486, width: 38 },

    // FRI (y = 450)
    { str: 'FRI', x: 55, y: 450, width: 25 },
    { str: 'MLDS (L)', x: 115, y: 460, width: 38 },
    { str: 'ME DS 2', x: 115, y: 448, width: 38 },
    { str: 'C11 ALB', x: 115, y: 436, width: 38 },
    { str: 'AI (L)', x: 342, y: 460, width: 25 },
    { str: 'TE COMP 1', x: 332, y: 448, width: 45 },
    { str: 'C-08', x: 342, y: 436, width: 25 },

    // SAT (y = 400)
    { str: 'SAT', x: 55, y: 400, width: 25 },
    { str: 'AI (L)', x: 262, y: 410, width: 25 },
    { str: 'TE COMP', x: 256, y: 398, width: 38 },
    { str: 'C-08', x: 262, y: 386, width: 25 },

    // Legend below
    { str: 'Subject Code', x: 50, y: 340, width: 55 }
  ]

  it('extracts exact times and divisions from PDF coordinates and isolates TE COMP 1 vs TE COMP 2', () => {
    const slots = parseTimetableFromPdfItems([sampleItems])
    expect(slots).not.toBeNull()

    const comp1 = filterLectureSlotsForTarget(slots!, {
      shortForm: 'AI',
      courseCode: 'CMP-304',
      courseTitle: 'Artificial Intelligence',
      targetClass: 'TE COMP 1'
    })
    expect(comp1.matchedSlots.map((s) => `${s.day} ${s.start_time}-${s.end_time} (${s.room})`)).toEqual([
      'Monday 09:00-10:00 (C-08)',
      'Wednesday 14:00-15:00 (C-08)',
      'Friday 12:15-13:15 (C-08)'
    ])

    const comp2 = filterLectureSlotsForTarget(slots!, {
      shortForm: 'AI',
      courseCode: 'CMP-304',
      courseTitle: 'Artificial Intelligence',
      targetClass: 'TE COMP 2'
    })
    expect(comp2.matchedSlots.map((s) => `${s.day} ${s.start_time}-${s.end_time} (${s.room})`)).toEqual([
      'Monday 11:15-12:15 (T4)',
      'Tuesday 11:15-12:15 (T4)',
      'Wednesday 10:00-11:00 (T4)'
    ])
  })
})
