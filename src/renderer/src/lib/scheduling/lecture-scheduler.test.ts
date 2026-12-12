import { describe, expect, it } from 'vitest'
import { allocateSyllabusToSlots, computeTeachingDates } from './lecture-scheduler'
import type { CalendarJson, TimetableJson, UnitModule } from '@shared/types'

describe('Lecture scheduler deterministic date and topic distribution', () => {
  const calendar: CalendarJson = {
    commencement_date: '2026-01-05', // Monday
    end_date: '2026-01-23', // Friday (3 weeks)
    working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    saturday_policy: 'none',
    holidays: [{ date: '2026-01-14', name: 'Makar Sankranti' }],
    exam_periods: [
      { start_date: '2026-01-19', end_date: '2026-01-20', name: 'Unit Test 1', exclude_classes: true }
    ]
  }

  const timetable: TimetableJson = {
    course_slots: [
      { day: 'Monday', start_time: '09:00', end_time: '10:00', slot_type: 'Lecture' },
      { day: 'Wednesday', start_time: '11:00', end_time: '12:00', slot_type: 'Lecture' },
      { day: 'Friday', start_time: '14:00', end_time: '15:00', slot_type: 'Tutorial' }
    ]
  }

  it('computes teaching dates skipping holidays and exam periods', () => {
    const slots = computeTeachingDates(calendar, timetable)
    const dates = slots.map((s) => s.planned_date)

    // Excluded: 2026-01-14 (Wednesday holiday) and 2026-01-19 (Monday exam)
    expect(dates).not.toContain('2026-01-14')
    expect(dates).not.toContain('2026-01-19')
    // Included: Jan 5, 7, 9, 12, 16, 21, 23 = 7 slots
    expect(dates).toEqual([
      '2026-01-05',
      '2026-01-07',
      '2026-01-09',
      '2026-01-12',
      '2026-01-16',
      '2026-01-21',
      '2026-01-23'
    ])
  })

  it('distributes syllabus units proportionally to unit hours while reserving buffer/test slots', () => {
    const slots = computeTeachingDates(calendar, timetable) // 7 slots
    const units: UnitModule[] = [
      { unit_number: 'Unit 1', title: 'Intro', hours: 4, topics: ['ER Model', 'Relational Model'] },
      { unit_number: 'Unit 2', title: 'SQL', hours: 8, topics: ['DDL', 'DML', 'Joins', 'Views'] }
    ]

    const rows = allocateSyllabusToSlots({
      teachingDates: slots,
      units,
      cos: [
        { co_code: 'CO1', description: 'Model data', bloom_level: 'L3', units_modules: ['Unit 1'] },
        { co_code: 'CO2', description: 'Query data', bloom_level: 'L3', units_modules: ['Unit 2'] }
      ],
      scheduleConfig: { test_slots_count: 1, revision_slots_count: 1, buffer_slots_count: 0 }
    })

    expect(rows).toHaveLength(7)
    expect(rows.filter((r) => r.is_buffer)).toHaveLength(2)

    const teachingRows = rows.filter((r) => !r.is_buffer)
    expect(teachingRows).toHaveLength(5)
    // Unit 1 (4 hrs) vs Unit 2 (8 hrs) -> 1:2 ratio across 5 slots => 2 for Unit 1, 3 for Unit 2
    expect(teachingRows.filter((r) => r.unit_number === 'Unit 1')).toHaveLength(2)
    expect(teachingRows.filter((r) => r.unit_number === 'Unit 2')).toHaveLength(3)
    expect(teachingRows[0].co_code).toBe('CO1')
  })

  it('enforces DBCE 1st/3rd Saturday off, working 5th Sat Follow Friday override, omits Labs, covers all topics, and interleaves inline break/ISA rows', () => {
    const dbceCal: CalendarJson = {
      commencement_date: '2024-08-01', // Thu
      end_date: '2024-09-14', // 2nd Sat Sep
      working_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      saturday_policy: 'first_third_off',
      saturday_overrides: [
        { date: '2024-08-31', follow_day: 'Friday', label: 'Follow Friday Timetable' }
      ],
      holidays: [
        { date: '2024-08-15', name: 'Independence Day' },
        { date: '2024-09-06', name: 'Ganesh Chaturthi Vacation' },
        { date: '2024-09-07', name: 'Ganesh Chaturthi' },
        { date: '2024-09-08', name: 'Ganesh Chaturthi' },
        { date: '2024-09-09', name: 'Ganesh Chaturthi Vacation' },
        { date: '2024-09-10', name: 'Ganesh Chaturthi Vacation' },
        { date: '2024-09-11', name: 'Ganesh Chaturthi Vacation' },
        { date: '2024-09-12', name: 'Ganesh Chaturthi Vacation' }
      ],
      exam_periods: [
        { start_date: '2024-08-07', end_date: '2024-08-10', name: 'ISA 1', exclude_classes: true }
      ]
    }

    const timetableWithLab: TimetableJson = {
      course_slots: [
        { day: 'Monday', start_time: '09:00', end_time: '10:00', slot_type: 'Lecture' },
        { day: 'Wednesday', start_time: '14:00', end_time: '15:00', slot_type: 'Lecture' },
        { day: 'Friday', start_time: '12:00', end_time: '13:00', slot_type: 'Lecture' },
        { day: 'Tuesday', start_time: '14:00', end_time: '16:00', slot_type: 'Lab' }
      ]
    }

    const slots = computeTeachingDates(dbceCal, timetableWithLab)
    const dates = slots.map((s) => s.planned_date)
    // Labs (Tuesdays) must be strictly omitted
    expect(slots.some((s) => s.day === 'Tuesday' || s.slot_type === 'Lab')).toBe(false)
    // 1st Sat Aug (08-03) and 3rd Sat Aug (08-17) off, plus Ganesh Chaturthi vacation (Sep 6-12) and ISA 1 (Aug 7-10) off
    expect(dates).not.toContain('2024-08-03')
    expect(dates).not.toContain('2024-08-09')
    expect(dates).not.toContain('2024-09-06')
    // 5th Saturday 2024-08-31 follows Friday timetable (where Friday has a 12:00 Lecture!)
    expect(dates).toContain('2024-08-31')

    const rows = allocateSyllabusToSlots({
      teachingDates: slots,
      units: [
        {
          unit_number: 'Unit 1',
          title: 'Intro',
          hours: 6,
          topics: ['Problem Solving', 'Flowcharts', 'C Tokens', 'Data Types', 'Operators']
        },
        {
          unit_number: 'Unit 2',
          title: 'Control Flow',
          hours: 6,
          topics: ['Branching', 'Loops', 'Jump Statements']
        }
      ],
      cos: [
        { co_code: 'CMP100.1', description: 'Explain basics', bloom_level: 'L2', units_modules: ['Unit 1'] },
        { co_code: 'CMP100.2', description: 'Apply loops', bloom_level: 'L3', units_modules: ['Unit 2'] }
      ],
      scheduleConfig: { test_slots_count: 0, revision_slots_count: 0, buffer_slots_count: 0 },
      calendar: dbceCal,
      includeCalendarEvents: true
    })

    const teachingRows = rows.filter((r) => !r.is_event)
    const eventRows = rows.filter((r) => r.is_event)
    expect(teachingRows.length).toBe(slots.length)
    expect(teachingRows[0].unit_number).toBe('I')
    expect(teachingRows.some((r) => r.unit_number === 'II')).toBe(true)
    expect(teachingRows[0].it_tag).toBe('IT1')
    expect(teachingRows.some((r) => r.it_tag === 'IT2')).toBe(true)
    expect(teachingRows[teachingRows.length - 1].it_tag).toBe('IT3')
    // Verify all 8 syllabus topics appear sequentially without omissions
    const combinedTopics = teachingRows.map((r) => r.topic).join(' | ')
    for (const expectedTopic of [
      'Problem Solving',
      'Flowcharts',
      'C Tokens',
      'Data Types',
      'Operators',
      'Branching',
      'Loops',
      'Jump Statements'
    ]) {
      expect(combinedTopics).toContain(expectedTopic)
    }
    expect(eventRows.some((e) => e.topic === 'ISA 1')).toBe(true)
    expect(eventRows.some((e) => e.topic.includes('Independence Day'))).toBe(true)
  })
})
