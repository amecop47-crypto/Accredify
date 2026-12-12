import { describe, expect, it } from 'vitest'
import {
  buildBatchWeeklyPracticalSchedule,
  formatTime12h,
  parseLabCoursePlanText,
  parseMasterTimetableFromPdfItems
} from './practical-scheduler'
import type { CalendarJson, LabExperiment, PracticalBatchInfo } from '@shared/types'

describe('Practical plan parsers and per-batch scheduler', () => {
  it('parses metadata and Lab COs from uploaded Lab Course Plan text', () => {
    const sample = `
Course Plan (July 2026 - Dec 2026)  Department of Computer Engineering
Name of Instructor: Amey Kerkar
Program: Bachelor of Engineering [Sem V]
Course Name: Artificial Intelligence Lab [CMP-305]
Course Outcomes:
CMP305.1 Apply state - space search techniques to AI problems.
CMP305.2 Compare uninformed and informed search algorithms.
CMP305.3 Develop game - playing and expert system applications.
CMP305.4 Demonstrate logical inference using Resolution and Prolog.
Performance Indicators:-
    `
    const parsed = parseLabCoursePlanText(sample)
    expect(parsed.sessionPeriod).toBe('July 2026 - Dec 2026')
    expect(parsed.department).toBe('Computer Engineering')
    expect(parsed.instructorName).toBe('Amey Kerkar')
    expect(parsed.program).toBe('Bachelor of Engineering [Sem V]')
    expect(parsed.courseTitle).toBe('Artificial Intelligence Lab')
    expect(parsed.courseCode).toBe('CMP-305')
    expect(parsed.labCos).toHaveLength(4)
    expect(parsed.labCos[0].co_code).toBe('CMP305.1')
  })

  it('shifts only affected batches around weekday holidays and internal tests', () => {
    const calendar: CalendarJson = {
      commencement_date: '2026-08-03', // Monday
      end_date: '2026-08-29', // Saturday (4 weeks)
      working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      saturday_policy: 'first_third_off',
      holidays: [{ date: '2026-08-18', name: 'Holiday Tuesday' }],
      exam_periods: []
    }

    const batches: PracticalBatchInfo[] = [
      {
        division: 'TE Comp 1',
        batch: 'A',
        day: 'Tuesday',
        start_time: '14:00',
        end_time: '16:00',
        faculty_initials: 'AK',
        room: 'C5'
      },
      {
        division: 'TE Comp 1',
        batch: 'B',
        day: 'Wednesday',
        start_time: '09:00',
        end_time: '11:00',
        faculty_initials: 'VN',
        room: 'C5'
      },
      {
        division: 'TE Comp 1',
        batch: 'C',
        day: 'Monday',
        start_time: '11:15',
        end_time: '13:15',
        faculty_initials: 'VN',
        room: 'C5'
      }
    ]

    const experiments: LabExperiment[] = [
      {
        exp_no: 1,
        title: 'DFS',
        aim: 'Implement DFS',
        tools_software: 'Python',
        expected_outcome: 'Works',
        co_codes: ['CMP305.1'],
        week_no: 1
      },
      {
        exp_no: 2,
        title: 'BFS',
        aim: 'Implement BFS',
        tools_software: 'Python',
        expected_outcome: 'Works',
        co_codes: ['CMP305.1'],
        week_no: 2
      }
    ]

    const rows = buildBatchWeeklyPracticalSchedule({
      calendar,
      batches,
      experiments,
      classLabel: 'TE Comp 1',
      sessionsPerExperiment: 1
    })

    // Week 3 Tuesday (2026-08-18) is a holiday ONLY for Batch A; Batch B & C finish BFS in W2,
    // while Batch A finishes BFS in W2 and hits holiday in W3 (or if 2 sessions, shifts cleanly).
    const w3Rows = rows.filter((r) => r.sr_no === 3)
    expect(w3Rows.find((r) => r.batch_label.includes('Batch A'))?.conducted_text).toBe(
      'HOLIDAY TUESDAY'
    )
    expect(w3Rows.find((r) => r.batch_label.includes('Batch B'))?.is_event).toBe(true)
  })

  it('extracts slash-aligned Batch A, B, C practical tuples from Master Timetable PDF coordinates', () => {
    const mockMasterPdf = [
      [
        { str: 'T. E. (COMPUTER 1), Semester-V', x: 150, y: 760, width: 160 },
        { str: '9-10', x: 110, y: 700, width: 30 },
        { str: '10-11', x: 170, y: 700, width: 30 },
        { str: '11.15-12.15', x: 240, y: 700, width: 55 },
        { str: '12.15-1.15', x: 310, y: 700, width: 50 },
        { str: '2-3', x: 420, y: 700, width: 25 },
        { str: '3-4', x: 480, y: 700, width: 25 },

        { str: 'MON', x: 45, y: 640, width: 25 },
        { str: 'STQA / DCCN / AI (P)', x: 245, y: 655, width: 95 },
        { str: 'JT / DG / VN', x: 260, y: 643, width: 65 },
        { str: 'A / B / C', x: 268, y: 631, width: 50 },
        { str: 'C2 / C3 / C5', x: 260, y: 619, width: 65 },

        { str: 'TUE', x: 45, y: 570, width: 25 },
        { str: 'BT / DCCN / AI (P)', x: 425, y: 585, width: 95 },
        { str: 'MP / MFD / AK', x: 440, y: 573, width: 65 },
        { str: 'B / C / A', x: 448, y: 561, width: 50 },
        { str: 'C9 / C3 / C5', x: 440, y: 549, width: 65 },

        { str: 'WED', x: 45, y: 500, width: 25 },
        { str: 'DAA / BT / AI (P)', x: 115, y: 515, width: 95 },
        { str: 'DG / MP / VN', x: 130, y: 503, width: 65 },
        { str: 'A / C / B', x: 138, y: 491, width: 50 },
        { str: 'C4 / C9 / C5', x: 130, y: 479, width: 65 },

        { str: 'THU', x: 45, y: 430, width: 25 },
        { str: 'AI ML (P) / BT (P)', x: 425, y: 445, width: 95 },
        { str: 'AN / MP', x: 440, y: 433, width: 65 },
        { str: 'A / B', x: 448, y: 421, width: 50 },
        { str: 'C2 / C9', x: 440, y: 409, width: 65 }
      ]
    ]

    const res = parseMasterTimetableFromPdfItems(mockMasterPdf, {
      courseCode: 'CMP-305',
      courseTitle: 'Artificial Intelligence Lab',
      shortForm: 'AI'
    })
    expect(res).not.toBeNull()
    expect(res!.batches).toHaveLength(3)
    expect(res!.batches[0]).toMatchObject({ batch: 'A', day: 'Tuesday', faculty_initials: 'AK', room: 'C5' })
    expect(res!.batches[1]).toMatchObject({ batch: 'B', day: 'Wednesday', faculty_initials: 'VN', room: 'C5' })
    expect(res!.batches[2]).toMatchObject({ batch: 'C', day: 'Monday', faculty_initials: 'VN', room: 'C5' })
    expect(formatTime12h('14:00')).toBe('2:00 PM')
    expect(formatTime12h('2:00 PM')).toBe('2:00 PM')
  })
})
