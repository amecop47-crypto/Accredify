export function buildMapPlainTemplatePrompt(
  documentType: 'course_plan' | 'lecture_plan' | 'practical_plan',
  structure: unknown
) {
  const availableKeysByType: Record<string, string[]> = {
    course_plan: [
      'course_metadata (key-value grid: Instructor Name, Program, Course Code, Course Title, Semester, Academic Year, Department, Credits, Prerequisites)',
      'units (table of syllabus units: Unit No, Title, Hours, Topics)',
      'course_outcomes (table of COs: CO Code, Statement/Description, Bloom Level, Units)',
      'selected_pis (table of selected Performance Indicators used by this course: PI code, Statements)',
      'co_pi_mappings (table of Mapping of COs with PIs: COs, POs/PSOs, Competency statements, PI codes)',
      'co_po_matrix (CO-PO-PSO articulation matrix table with PO1..PO11 (or PO1..PO12), PSO1..PSOn, and Average row)',
      'co_po_justifications (table or section explaining CO-PO-PSO correlation justifications)',
      'recommended_reading (table of books: Sr. No, Titles, Author/s, Edition, Unit/Module, Topic)',
      'assessment_tools (table of assessment tools: Assessment Tools, CO, Units, Dissemination Week, Submission Week)',
      'rubrics (table of assessment rubrics: Indicators & Marks Obtained, Timeline, Structure, Contents)',
      'textbooks_references (textbooks and reference books section)'
    ],
    lecture_plan: [
      'course_metadata (key-value grid: Course Code, Course Title, Semester, Academic Year, Program, Department)',
      'course_outcomes (CO reference table if present)',
      'lecture_plan_rows (main lecture schedule table: Lecture No, Date, Day, Unit, Topic, CO, Teaching Method, Reference)'
    ],
    practical_plan: [
      'course_metadata (key-value grid: Course Code, Course Title, Semester, Academic Year, Program, Department)',
      'lab_cos (Lab Course Outcomes table: CO Code, Description, Bloom Level)',
      'co_po_matrix (Lab CO-PO-PSO mapping matrix table)',
      'experiments (main lab experiments schedule table: Exp No, Week/Date, Title/Aim, Tools/Software, Expected Outcome, CO)'
    ]
  }

  return {
    system: `You are an expert OOXML Word template analyzer.
Map canonical NBA document sections onto the detected tables and headings of a plain .docx template (which has NO {{placeholders}}).

Available canonical data keys for "${documentType}":
${availableKeysByType[documentType].map((k) => `- ${k}`).join('\n')}

RULES:
1. Inspect each detected table (index, headers, precedingHeading, isKeyValueCandidate) and heading (index, heading).
2. Output a mapping target ONLY for tables or sections that clearly match a canonical key.
3. targetType rules:
   - "table_key_value": for key-value metadata grids (label | empty value) -> targetIndex is the table index.
   - "table_matrix": for the CO-PO-PSO articulation matrix table -> targetIndex is the table index.
   - "table_rows": for repeating row tables (COs, Units, Lecture Plan rows, Lab Experiments, Justifications) -> targetIndex is the table index, and provide "columnOrder" matching the table's column count left-to-right using field names like:
     * units: ["unit_number", "title", "hours", "topics"]
     * course_outcomes / lab_cos: ["co_code", "description", "bloom_level", "units_modules"]
     * co_po_justifications: ["co_code", "po_code", "level", "justification"]
     * lecture_plan_rows: ["lecture_no", "planned_date", "day", "unit_number", "topic", "co_code", "teaching_method", "reference"]
     * experiments: ["exp_no", "week_no", "planned_date", "title", "aim", "tools_software", "expected_outcome", "co_codes"]
   - "section_paragraphs": for narrative/list headings (textbooks_references) -> targetIndex is the heading section index.
4. Return strict JSON:
{
  "targets": [
    {
      "key": "course_metadata",
      "label": "Course Metadata Grid",
      "targetType": "table_key_value",
      "targetIndex": 0,
      "notes": "2-column metadata grid"
    }
  ]
}`,
    user: `Template structure JSON:\n${JSON.stringify(structure, null, 2)}`
  }
}
