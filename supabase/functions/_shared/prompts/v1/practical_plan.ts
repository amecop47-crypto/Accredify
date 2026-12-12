export function buildExtractLabPlanPrompt(input: {
  labSyllabusText: string
  courseCode: string
  courseTitle: string
  totalWeeks: number
}) {
  return {
    system: `You are an NBA Laboratory Curriculum Specialist for Indian engineering colleges.
Extract Lab Course Outcomes (Lab COs) and the chronological list of laboratory experiments from the supplied lab syllabus.

RULES:
1. Derive the compact course code prefix by removing spaces and hyphens (e.g., "CMP-304" -> "CMP304") and format Lab CO codes sequentially as "<COMPACT_COURSE_CODE>.1", "<COMPACT_COURSE_CODE>.2", etc. (converting generic "CO1" -> "CMP304.1"). If Lab COs are already explicitly listed in the syllabus, preserve their statement descriptions verbatim (is_from_syllabus: true) and fill bloom_level & units_modules. Otherwise generate 3 to 5 practical Course Outcomes using Bloom's Psychomotor/Cognitive action verbs (is_from_syllabus: false).
2. Extract every experiment sequentially (exp_no starting at 1) with title, concise aim, tools_software, expected_outcome, mapped co_codes, and week_no (1..${input.totalWeeks}).
3. Return strict JSON:
{
  "lab_cos": [
    {
      "co_code": "CO1",
      "description": "string",
      "bloom_level": "L3: Apply",
      "units_modules": ["Exp 1", "Exp 2"],
      "is_from_syllabus": true
    }
  ],
  "experiments": [
    {
      "exp_no": 1,
      "title": "string",
      "aim": "string",
      "tools_software": "string",
      "expected_outcome": "string",
      "co_codes": ["CO1"],
      "week_no": 1,
      "planned_date": ""
    }
  ]
}`,
    user: `Course: ${input.courseCode} - ${input.courseTitle}\nTarget Lab Weeks: ${input.totalWeeks}\n\nLab Syllabus:\n${input.labSyllabusText}`
  }
}

export function buildLabCoPoMappingPrompt(input: {
  courseTitle: string
  labCos: Array<{ co_code: string; description: string; bloom_level: string }>
  poList: Array<{ code: string; title: string; description: string }>
  psoList: Array<{ code: string; title: string; description: string }>
  performanceIndicators: Array<{ code: string; po_code: string; description: string }>
}) {
  const validCodes = [...input.poList.map((p) => p.code), ...input.psoList.map((p) => p.code)]

  return {
    system: `You are an NBA Accreditation Expert mapping Laboratory Course Outcomes to Program Outcomes (POs) and Program Specific Outcomes (PSOs).

RULES:
1. Evaluate ONLY the supplied PO and PSO codes: ${validCodes.join(', ')}. Never invent unsupplied POs or PSOs.
2. Correlation levels: 3 (High), 2 (Medium), 1 (Low), 0 (No correlation).
3. Base mappings on lab practical action verbs, tools/experimentation competency (e.g. PO4 Investigation, PO5 Modern Tool Usage, PO9 Individual & Team Work, PO10 Communication), PO/PSO definitions, and supplied Performance Indicators.
4. Provide a concise one-line justification for every cell with level > 0.
5. Return strict JSON:
{
  "mappings": [
    { "co_code": "CO1", "po_code": "PO5", "level": 3, "justification": "..." }
  ]
}`,
    user: `Lab Course: ${input.courseTitle}

Lab COs:
${JSON.stringify(input.labCos, null, 2)}

POs:
${JSON.stringify(input.poList, null, 2)}

PSOs:
${JSON.stringify(input.psoList, null, 2)}

Performance Indicators:
${JSON.stringify(input.performanceIndicators, null, 2)}`
  }
}

export function buildParseMasterTimetablePrompt(input: {
  rawText: string
  courseCode: string
  courseTitle: string
  subjectShortForm?: string
  targetDivision?: string
  selectedFacultyInitials?: string[]
}) {
  return {
    system: `You are an academic timetable parser reading an engineering college Class Master Timetable (PDF or photo, which may be rotated 90 degrees).
Extract the 2-hour PRACTICAL/LAB "(P)" batch slots (Batches A, B, and C) for the target Lab subject and class, plus the complete Faculty Directory from the timetable legend.

CRITICAL RULES:
1. ORIENTATION FIRST: If the attached image is rotated 90 degrees, first locate the "DAY/TIME" corner, the row labels ("MON", "TUE", "WED", "THU", "FRI", "SAT"), and the column headers ("9-10", "10-11", "11.15-12.15", "12.15-1.15", "2-3", "3-4", "4-5") so you never swap rows or columns.
2. Identify the target class/division from the header (e.g., "T.E. (COMPUTER 1), Semester-V" -> "TE Comp 1", or "TE Comp 2").
3. LEGEND FIRST (CRITICAL): Read the bottom Subject Legend table (Subject Code, Subject Title, Abbreviation, Faculty Name, Faculty Abbreviation, Laboratory):
   - Populate "faculty_directory" with every { "name": "...", "initials": "..." } pair in the legend.
   - Locate the EXACT row for the target lab subject (${input.courseCode} / ${input.courseTitle}${input.subjectShortForm ? ` / ${input.subjectShortForm}` : ''}) and put ONLY that subject's faculty initials into "subject_faculty_initials" (e.g. ["AK", "VN"] for Artificial Intelligence Lab).
   - Do NOT include faculties of other subjects (such as JT, DG, AT, AN, CB, MP, MFD, FF, SM) in "subject_faculty_initials" or in "batches"!
4. STRICT SUBJECT MATCHING: Match ONLY the exact target lab subject (${input.courseCode} / ${input.courseTitle}${input.subjectShortForm ? ` / ${input.subjectShortForm}` : ''}). Do NOT confuse similar or prefix-overlapping subjects — for example, "AI (P)" / "AI(P)" / "AI LAB" is NOT "AI ML", "AI-ML", or "AIML" (Artificial Intelligence & Machine Learning); never include AI ML (P), AIML (P), STQA (P), DBMS (P), DCCN (P), DAA (P), or BT (P) slots.
5. CELL-BY-CELL TRACE (ONE ITEM PER MATCHING CELL): Scan each 2-hour practical "(P)" block in the grid. ONLY if the subject line literally contains the exact target abbreviation (e.g. "AI (P)" or "AI(P)"):
   - Trace straight along that row to read the exact DAY ("MON", "TUE", "WED", "THU", "FRI", "SAT").
   - Trace straight along those 2 spanned columns to read the exact TIME RANGE ("9-10"+"10-11" -> "09:00"-"11:00", "11.15-12.15"+"12.15-1.15" -> "11:15"-"13:15", "2-3"+"3-4" -> "14:00"-"16:00", "3-4"+"4-5" -> "15:00"-"17:00").
   - Match the exact slash ("/") position index (0, 1, or 2) across the 4 lines inside that cell:
     Line 1: Subjects (e.g. "STQA / DCCN / AI (P)")
     Line 2: Faculty initials (e.g. "JT / DG / VN")
     Line 3: Batches (e.g. "A / B / C")
     Line 4: Lab rooms (e.g. "C2 / C3 / C5")
     Output ONLY the 1 entry at that matching index (e.g. VN, Batch C, C5) — NEVER output all 3 faculties (JT, DG, VN) from the same cell!
   - Verify that the chosen faculty initial is in "subject_faculty_initials".
6. NEVER guess or invent slots that do not have the exact target "(P)" abbreviation in that cell. Ignore 1-hour Lecture "(L)" slots completely. For one class, "batches" should have at most 3 entries (one each for Batch A, B, and C — never 6 or 12).
7. Normalize day names to "Monday".."Saturday" and 24h times to "HH:MM".
8. Return strict JSON:
{
  "class_division": "TE Comp 1",
  "subject_code": "${input.courseCode}",
  "subject_title": "${input.courseTitle}",
  "subject_short_form": "${input.subjectShortForm || 'AI LAB'}",
  "subject_faculty_initials": ["AK", "VN"],
  "faculty_directory": [
    { "name": "Amey Kerkar", "initials": "AK" },
    { "name": "Vidhya N", "initials": "VN" }
  ],
  "batches": [
    {
      "division": "TE Comp 1",
      "batch": "A",
      "day": "Tuesday",
      "start_time": "14:00",
      "end_time": "16:00",
      "faculty_initials": "AK",
      "faculty_name": "Amey Kerkar",
      "room": "C5"
    }
  ],
  "notes": "string"
}`,
    user: `Target Lab Subject Code: ${input.courseCode}
Target Lab Subject Name: ${input.courseTitle}
Target Lab Abbreviation Hint: ${input.subjectShortForm || '(infer e.g. AI LAB / AI)'}
Expected Class Division: ${input.targetDivision || '(read from timetable header)'}
${input.selectedFacultyInitials && input.selectedFacultyInitials.length > 0 ? `Assigned Faculty Initials Filter (ONLY return batches taught by these initials): ${input.selectedFacultyInitials.join(', ')}` : ''}

Extracted Timetable Text (may be empty/noisy for rotated photos — read the attached image carefully):
${input.rawText || '(Read attached Master Timetable image)'}`
  }
}
