import { describe, expect, it } from 'vitest'
import {
  inferTargetClassFromCourse,
  parseAcademicCalendarText
} from './academic-calendar-parser'

const SAMPLE_DBCE_CALENDAR_OCR = `DON BOSCO COLLEGE OF ENGINEERING, FATORDA-GOA
SEMESTER: ODD COMPUTER DEPARTMENTAL ACADEMIC CALENDAR 2024-2025 DURATION: 1st July 24 - 12th Nov 24
Week SUN MON TUE WED THU FRI SAT
W01 30-Jun 01-July Term Starts (SE, TE) 02-July 03-July 04-July 05-July 06-July
W02 07-July 08-July 09-July 10-July 11-July 12-July 13-July Follow Thursday Timetable
W06 04-Aug 05-Aug 06-Aug 07-Aug Internal Test 1 (SE, TE) 08-Aug Internal Test 1 (SE, TE) 09-Aug Internal Test 1 (SE, TE) 10-Aug Internal Test 1 (SE, TE)
W07 11-Aug 12-Aug 13-Aug 14-Aug 15-Aug Independence Day 16-Aug 17-Aug
W09 25-Aug 26-Aug BE Classes Start 27-Aug 28-Aug 29-Aug 30-Aug 31-Aug Project Review I Follow Friday Timetable
W10 01-Sept 02-Sept 03-Sept 04-Sept 05-Sept Teachers Day Celebration 06-Sept Ganesh Chaturti Vacation 07-Sept Ganesh Chaturti
W11 08-Sept Ganesh Chaturti 09-Sept Ganesh Chaturti Vacation 10-Sept Ganesh Chaturti Vacation 11-Sept Ganesh Chaturti Vacation 12-Sept Ganesh Chaturti Vacation 13-Sept 14-Sept Engineers Day - TechTalks
W12 15-Sept 16-Sept Eid 17-Sept 18-Sept 19-Sept 20-Sept Field Visit (SE, TE) 21-Sept NPTEL EXAMS
W13 22-Sept NPTEL EXAMS 23-Sept 24-Sept 25-Sept Internal Test 2(SE, TE), 1(BE) 26-Sept Internal Test 2(SE, TE), 1(BE) 27-Sept Internal Test 2(SE, TE), 1(BE) 28-Sept Internal Test 2(SE, TE), 1(BE)
W14 29-Sept 30-Sept 01-Oct 02-Oct Gandhi Jayanti 03-Oct 04-Oct 05-Oct
W15 06-Oct 07-Oct 08-Oct 09-Oct 10-Oct DBCE TEKFEST INSPIRUS' 24 11-Oct DBCE TEKFEST INSPIRUS' 24 12-Oct Dussehra
W18 27-Oct NPTEL EXAMS 28-Oct Internal Test 2 (BE) 29-Oct Internal Test 2 (BE) 30-Oct Project Review II 31-Oct Diwali 01-Nov Project Review III 02-Nov NPTEL EXAMS
W19 03-Nov NPTEL EXAMS 04-Nov 05-Nov 06-Nov Internal Test 3 (SE, TE, BE) 07-Nov Internal Test 3 (SE, TE, BE) 08-Nov Internal Test 3 (SE, TE, BE) 09-Nov Internal Test 3 (SE, TE, BE)
W20 10-Nov 11-Nov 12-Nov Term Ends 13-Nov 14-Nov 15-Nov Teachers Workshop 16-Nov`

describe('Academic Calendar Parser (DBCE Rules & Overrides)', () => {
  it('infers class tier cleanly from program and course code', () => {
    expect(inferTargetClassFromCourse({ programLabel: 'TE COMP 1', courseCode: 'CMP302' })).toBe('TE')
    expect(inferTargetClassFromCourse({ program: 'BE Computer Engineering' })).toBe('BE')
    expect(inferTargetClassFromCourse({ semester: 'Sem I', courseCode: 'CMP100' })).toBe('FE')
  })

  it('extracts TE dates, Saturday Follow Thursday/Friday overrides, holidays, and matching ISA windows', () => {
    const teCal = parseAcademicCalendarText(SAMPLE_DBCE_CALENDAR_OCR, 'TE')
    expect(teCal).not.toBeNull()
    expect(teCal!.commencement_date).toBe('2024-07-01')
    expect(teCal!.end_date).toBe('2024-11-12')
    expect(teCal!.saturday_policy).toBe('first_third_off')

    expect(teCal!.saturday_overrides).toEqual([
      { date: '2024-07-13', follow_day: 'Thursday', label: 'Follow Thursday Timetable' },
      { date: '2024-08-31', follow_day: 'Friday', label: 'Follow Friday Timetable' }
    ])

    // Should match TE ISAs (ISA 1 Aug 7-10, ISA 2 Sep 25-28, ISA 3 Nov 6-9) and skip BE-only Test 2 Oct 28-29
    expect(teCal!.exam_periods.map((e) => [e.name, e.start_date, e.end_date])).toEqual([
      ['ISA 1', '2024-08-07', '2024-08-10'],
      ['ISA 2', '2024-09-25', '2024-09-28'],
      ['ISA 3', '2024-11-06', '2024-11-09']
    ])

    const holidayDates = new Map(teCal!.holidays.map((h) => [h.date, h.name]))
    expect(holidayDates.get('2024-08-15')).toContain('Independence Day')
    expect(holidayDates.get('2024-09-16')).toContain('Eid')
    expect(holidayDates.get('2024-10-02')).toContain('Gandhi Jayanti')
    expect(holidayDates.get('2024-10-12')).toContain('Dussehra')
    expect(holidayDates.get('2024-09-20')).toContain('Field Visit')
  })

  it('switches commencement and ISA numbering automatically when target class is BE', () => {
    const beCal = parseAcademicCalendarText(SAMPLE_DBCE_CALENDAR_OCR, 'BE')
    expect(beCal).not.toBeNull()
    expect(beCal!.commencement_date).toBe('2024-08-26')
    expect(beCal!.exam_periods.map((e) => [e.name, e.start_date])).toEqual([
      ['ISA 1', '2024-09-25'],
      ['ISA 2', '2024-10-28'],
      ['ISA 3', '2024-11-06']
    ])
    // TE/SE-only Field Visit (Sep 20) should be skipped for BE
    expect(beCal!.holidays.some((h) => h.date === '2024-09-20')).toBe(false)
  })
})
