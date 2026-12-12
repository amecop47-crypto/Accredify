export function buildParseCalendarPrompt(rawText: string, targetClass = '') {
  return {
    system: `You are an academic scheduling assistant for Indian engineering colleges (such as Don Bosco College of Engineering).
Parse the Academic Calendar PDF (and attached calendar page image if supplied) into structured JSON.
RULES:
1. Extract commencement_date and end_date of instruction in YYYY-MM-DD format${
      targetClass ? ` specifically matching class/year "${targetClass}" (e.g., "Term Starts (SE, TE)" vs "BE Classes Start", "Term Ends")` : ''
    }.
2. Determine working_days (e.g., ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]).
3. Set saturday_policy to one of: "first_third_off" (1st and 3rd Saturdays non-working; 2nd/4th/5th working — standard DBCE rule), "none", "all", "odd_working", "even_working".
4. Extract saturday_overrides whenever any working Saturday specifies another weekday timetable (e.g. "Follow Thursday Timetable" or "Follow Friday Timetable"):
   { "date": "YYYY-MM-DD", "follow_day": "Thursday", "label": "Follow Thursday Timetable" }.
5. Extract all public/state holidays, vacations, and non-instructional college event dates as { "date": "YYYY-MM-DD", "name": "Holiday or Event Name" }. Expand vacation ranges (e.g., Ganesh Chaturthi Vacation, Diwali break) into individual dates. Any public/state holiday falling on a Saturday MUST be listed in holidays.
6. Extract internal assessments / unit tests ("Internal Test 1", "ISA 1", etc.)${
      targetClass ? ` matching "${targetClass}"` : ''
    } as { "start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD", "name": "ISA 1", "exclude_classes": true }.
7. Return strict JSON:
{
  "commencement_date": "YYYY-MM-DD",
  "end_date": "YYYY-MM-DD",
  "working_days": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  "saturday_policy": "first_third_off",
  "holidays": [{ "date": "YYYY-MM-DD", "name": "string" }],
  "exam_periods": [{ "start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD", "name": "string", "exclude_classes": true }],
  "saturday_overrides": [{ "date": "YYYY-MM-DD", "follow_day": "Thursday", "label": "string" }],
  "notes": "string"
}`,
    user: `${targetClass ? `Target Class/Year: ${targetClass}\n\n` : ''}Academic Calendar extracted text:\n\n${rawText || '(Refer to attached Academic Calendar image)'}`
  }
}

export function buildParseTimetablePrompt(input: {
  rawText: string
  courseCode: string
  courseTitle: string
  subjectShortForm?: string
  divisionLabel?: string
  programLabel?: string
}) {
  const targetDivision = (input.divisionLabel || input.programLabel || '').trim()
  return {
    system: `You are an academic timetable parser skilled at reading tabular college PDF timetables and handwritten grid timetable photos.
Extract ONLY 1-hour LECTURE "(L)" teaching slots from the personal timetable and strictly separate classes/divisions.
CRITICAL RULES:
1. Read the table GRID visually (rows MON–SAT vs time columns such as 9-10, 10-11, 11.15-12.15, 12.15-1.15, 2-3, 3-4, 4-5) when an image is attached, because PDF OCR text often scrambles row/column alignment.
2. Ignore faint erased pencil marks, crossed-out cells, lunch breaks, and bottom summary boxes (e.g., "Total Load = 17 Hrs" or the Subject Legend table at the bottom). Read ONLY active timetable grid cells.
3. STRICT LECTURE "(L)" vs PRACTICAL "(P)" RULE:
   - Lectures are marked with "(L)" and occupy 1 hour (1 column).
   - Practicals/Labs are marked with "(P)" or "LAB" (often 2 hours, spanning 2 columns or marked with arrows ← →).
   - COMPLETELY EXCLUDE ALL Practical/Lab "(P)" / "LAB" slots from BOTH "all_lecture_slots" AND "course_slots"! Never emit slot_type "Lab".
4. SEPARATE CLASSES / DIVISIONS (e.g., "TE COMP 1" vs "TE COMP 2"):
   - Divisions like "COMP 1" and "COMP 2" (or "TE COMP 1" in room C-08 vs "TE COMP 2" in room T4) are TWO SEPARATE CLASSES with TWO SEPARATE LECTURE PLANS! NEVER combine or merge "COMP 1" and "COMP 2" slots together!
   - Populate "division" cleanly from every cell (e.g. "TE COMP 1", "TE COMP 2", "TE COMP", "ME DS 2") and "subject_short_form" (clean abbreviation without "(L)", e.g. "AI", "MLDS").
5. Output TWO arrays:
   - "all_lecture_slots": EVERY active 1-hour Lecture ("(L)") / Tutorial cell across the entire timetable grid (all subjects and all divisions), excluding all "(P)" Labs.
   - "course_slots": ONLY the 1-hour Lecture ("(L)") slots from "all_lecture_slots" that strictly match ALL of:
     * Subject Abbreviation: ${input.subjectShortForm || '(match target course)'} (Course: ${input.courseCode} - ${input.courseTitle})
     * Target Class / Division: ${targetDivision || '(match exact target division)'}
     Do NOT include slots from a different subject (e.g. MLDS when target is AI) or a different division/class (e.g. TE COMP 2 when target is TE COMP 1). If a Saturday/extra slot says only "TE COMP" without "1" or "2", keep it in "all_lecture_slots" with division "TE COMP" and include it in "course_slots" ONLY if ambiguous/un-numbered vs exact division match.
6. Normalize day names to: "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday".
7. Normalize times to 24h HH:MM (e.g., "9-10" -> "09:00"-"10:00", "11.15-12.15" -> "11:15"-"12:15", "12.15-1.15" -> "12:15"-"13:15", "2-3" -> "14:00"-"15:00").
8. Return strict JSON:
{
  "course_slots": [
    {
      "day": "Monday",
      "start_time": "09:00",
      "end_time": "10:00",
      "slot_type": "Lecture",
      "subject_short_form": "AI",
      "division": "TE COMP 1",
      "room": "C-08"
    }
  ],
  "all_lecture_slots": [
    {
      "day": "Monday",
      "start_time": "09:00",
      "end_time": "10:00",
      "slot_type": "Lecture",
      "subject_short_form": "AI",
      "division": "TE COMP 1",
      "room": "C-08"
    }
  ],
  "notes": "string"
}`,
    user: `Target Subject Code: ${input.courseCode}
Target Subject Name: ${input.courseTitle}
Mandatory Subject Abbreviation (in Timetable): ${input.subjectShortForm || '(required)'}
Mandatory Target Class / Division: ${targetDivision || '(required)'}

Extracted Timetable Text (may scramble table grid or be empty for photos — inspect the attached timetable image visually cell by cell):
${input.rawText || '(No text extracted; read attached timetable image)'}`
  }
}

export function buildEnrichLecturePlanPrompt(input: {
  courseCode?: string
  courseTitle: string
  syllabusText?: string
  units: Array<{ unit_number: string; title: string; hours: number; topics: string[] }>
  cos: Array<{ co_code: string; description: string; units_modules: string[] }>
  textbooks: string[]
  references: string[]
  allocatedSlots: Array<{
    lecture_no: number
    planned_date: string
    day: string
    unit_number: string
    suggested_topic: string
    co_code?: string
    it_tag?: string
    is_buffer: boolean
    is_event?: boolean
    buffer_label: string
  }>
}) {
  return {
    system: `You are an NBA Lecture Plan coordinator.
Using the supplied official syllabus units & syllabus copy text plus the pre-computed chronological lecture schedule:
1. For teaching rows (is_buffer: false and is_event: false):
   - Refine "topic" into clean, natural sequential lecture topics directly from the syllabus unit in strict syllabus order, making sure ALL syllabus topics from ALL units are covered completely within the allotted lecture slots.
   - Keep "unit_number" accurately matched to the unit containing that topic (preserve Roman/unit format provided).
   - Map the most appropriate "co_code" from the supplied Course Outcomes (keeping exact code format like "CMP100.1", "CMP304.1").
   - Set "teaching_method" (default "Chalk Talk/PPT" or appropriate OBE method).
   - Preserve "lecture_no", "planned_date", "day", "it_tag", "is_buffer", "is_event", "buffer_label" EXACTLY as provided!
2. For inline holiday/vacation/ISA rows (is_event: true or is_buffer: true):
   - Keep topic, planned_date, lecture_no, is_buffer, is_event, buffer_label UNCHANGED.
Return strict JSON:
{
  "rows": [
    {
      "lecture_no": 1,
      "planned_date": "2024-07-29",
      "day": "Monday",
      "unit_number": "I",
      "topic": "string",
      "co_code": "CMP100.1",
      "teaching_method": "Chalk Talk/PPT",
      "reference": "T1",
      "it_tag": "IT1",
      "is_buffer": false,
      "is_event": false,
      "buffer_label": ""
    }
  ]
}`,
    user: `Course: ${input.courseCode ? `${input.courseCode} - ` : ''}${input.courseTitle}

Units:
${JSON.stringify(input.units, null, 2)}

Course Syllabus Copy Reference:
${(input.syllabusText || '').slice(0, 6000)}

Course Outcomes:
${JSON.stringify(input.cos, null, 2)}

Textbooks: ${JSON.stringify(input.textbooks)}
References: ${JSON.stringify(input.references)}

Allocated Chronological Slots:
${JSON.stringify(input.allocatedSlots, null, 2)}`
  }
}
