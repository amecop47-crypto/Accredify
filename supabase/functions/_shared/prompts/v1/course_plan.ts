export const PROMPT_VERSION = 'v1'

export function buildParsePoPsoPrompt(rawText: string) {
  return {
    system: `You are an NBA (National Board of Accreditation, India) Outcome-Based Education curriculum specialist.
Extract Program Outcomes (POs) and Program Specific Outcomes (PSOs) from raw faculty text into structured JSON.
RULES:
1. Extract ONLY the POs and PSOs present in the supplied text. NEVER invent missing POs or PSOs.
2. Normalize codes cleanly (e.g., "PO1", "PO2", ..., "PSO1", "PSO2").
3. Return strict JSON with shape:
{
  "po_list": [{ "code": "PO1", "title": "Engineering knowledge", "description": "..." }],
  "pso_list": [{ "code": "PSO1", "title": "...", "description": "..." }]
}`,
    user: `Extract POs and PSOs from the following text:\n\n${rawText}`
  }
}

export function buildParsePiPrompt(rawText: string, poCodes: string[]) {
  return {
    system: `You are an NBA Outcome-Based Education specialist.
Parse Performance Indicators (PIs) from faculty-supplied text and link each PI to its corresponding Program Outcome code.
RULES:
1. Only link PIs to supplied PO/PSO codes when possible: ${poCodes.join(', ') || 'PO1..PO11, PSO1..PSO2'}.
2. Preserve PI codes if present (e.g., "1.1.1", "PI 1.2.1"); otherwise assign sequential codes like "1.1", "1.2".
3. Return strict JSON with shape:
{
  "performance_indicators": [{ "code": "1.1.1", "po_code": "PO1", "description": "..." }]
}`,
    user: `Extract Performance Indicators from the following text:\n\n${rawText}`
  }
}

export function buildExtractCoursePlanPrompt(input: {
  syllabusText: string
  courseCode: string
  courseTitle: string
  semester: string
  program: string
  department: string
}) {
  return {
    system: `You are an NBA curriculum analyst for Indian engineering colleges.
Analyze the supplied course syllabus and extract structured course details and Course Outcomes (COs).

CRITICAL RULES:
1. Derive the compact course code prefix by removing spaces and hyphens (e.g., course code "CMP-304" -> "CMP304"). Name every Course Outcome sequentially as "<COMPACT_COURSE_CODE>.1", "<COMPACT_COURSE_CODE>.2", etc. (e.g., convert "CO1" -> "CMP304.1", "CO2" -> "CMP304.2")! If CO statements are present in the syllabus, preserve their wording VERBATIM and set "is_from_syllabus": true, determining the Revised Bloom's Taxonomy level (e.g., "L2: Understand", "L3: Apply", "L4: Analyze") and mapped unit numbers ("Unit 1", etc.).
   - If NO COs are listed in the syllabus, generate 4 to 6 measurable NBA Course Outcomes covering all units using Bloom's action verbs, formatted as "<COMPACT_COURSE_CODE>.1", "<COMPACT_COURSE_CODE>.2", etc., with "is_from_syllabus": false.
2. Extract all syllabus units/modules in order with module/unit number (e.g. "Unit 1"), title, contact hours (numeric, estimate proportionally if omitted), and detailed topics list.
3. Extract prerequisites, course objectives ("objectives" array of concise statements describing what the course enables students to do — extract from the syllabus's Course Objectives section or infer cleanly if absent), syllabus scheme note (e.g. "As per Goa University Revised syllabus & scheme RC 2023-24"), textbooks, reference books, and structured "recommended_reading" rows (splitting title, authors, edition/publisher+year, and mapped units/topics) if present.
4. Infer the applicable Washington Accord / NBA Knowledge Profile codes ("knowledge_profile") from ["WK1", "WK2", "WK3", "WK4", "WK5", "WK6", "WK7", "WK8", "WK9"] based on the course content and COs:
   - WK1: Natural sciences applicable to the discipline
   - WK2: Mathematics, numerical analysis, statistics, formal computer/information science
   - WK3: Engineering fundamentals
   - WK4: Specialist engineering knowledge / practice-area theory
   - WK5: Engineering design in a practice area
   - WK6: Engineering practice & modern tools/technology
   - WK7: Role of engineering in society, sustainability, legal/cultural/safety aspects
   - WK8: Research literature, experimentation, investigation, lifelong learning
   - WK9: Professional ethics and responsibility
   Include all WKs genuinely covered by the syllabus (typically 4 to 7 WKs; e.g., include WK5 if design/architecture is covered, WK6 if tools/programming/labs are covered, WK8 if analysis/investigation/research is covered).
5. Return strict JSON with exact keys:
{
  "extracted_details": {
    "course_code": "string",
    "course_title": "string",
    "syllabus_note": "string",
    "credits": "string",
    "contact_hours": "string",
    "prerequisites": "string",
    "knowledge_profile": ["WK1", "WK2", "WK3", "WK4", "WK5", "WK6"],
    "objectives": ["string"],
    "units": [{ "unit_number": "Unit 1", "title": "string", "hours": 8, "topics": ["string"] }],
    "textbooks": ["string"],
    "references": ["string"],
    "recommended_reading": [
      { "sr_no": 1, "title": "string", "authors": "string", "edition": "string", "unit_module": "All", "topic": "All" }
    ]
  },
  "course_outcomes": [
    {
      "co_code": "CO1",
      "description": "string",
      "bloom_level": "L3: Apply",
      "units_modules": ["Unit 1"],
      "is_from_syllabus": true
    }
  ]
}`,
    user: `Course Metadata:
Code: ${input.courseCode}
Title: ${input.courseTitle}
Semester: ${input.semester}
Program: ${input.program}
Department: ${input.department}

Syllabus Text:
${input.syllabusText}`
  }
}

export function buildCoPoMappingPrompt(input: {
  courseTitle: string
  cos: Array<{ co_code: string; description: string; bloom_level: string; units_modules: string[] }>
  poList: Array<{ code: string; title: string; description: string }>
  psoList: Array<{ code: string; title: string; description: string }>
  performanceIndicators: Array<{ code: string; po_code: string; description: string }>
}) {
  const validCodes = [...input.poList.map((p) => p.code), ...input.psoList.map((p) => p.code)]

  return {
    system: `You are an NBA Accreditation Expert evaluating CO-PO-PSO articulation matrices for engineering courses in India.

CRITICAL RULES:
1. Evaluate ONLY the supplied PO and PSO codes: ${validCodes.join(', ')}. NEVER invent any PO or PSO code not in that list.
2. Correlation levels:
   - 3 = High (direct strong alignment of CO action verbs, cognitive level, and core syllabus content with PO/PI competencies)
   - 2 = Medium (moderate or partial alignment)
   - 1 = Low (supporting or indirect alignment)
   - 0 = No correlation (do NOT force mappings where no genuine alignment exists)
3. Base every mapping decision on:
   - The action verb & Bloom's level of the CO
   - The PO/PSO description
   - The supplied Performance Indicators (PIs) for that PO or PSO
4. For every cell with level 1, 2, or 3:
   - Populate "pi_codes" with 1 to 3 exact PI codes selected ONLY from the supplied Performance Indicators belonging to that PO or PSO (e.g., ["1.1.1", "1.4.1"] for PO1, or ["PSO1.1.1"] for PSO1).
   - Provide a concise clear justification explaining how the CO achieves the mapped PO/PSO. Do NOT mention PI codes or PI numbers (like "PI 1.1.1") inside the "justification" text — keep PI codes strictly in "pi_codes".
   For level 0, set "justification": "" and "pi_codes": [].
5. Return strict JSON with shape:
{
  "mappings": [
    {
      "co_code": "CO1",
      "po_code": "PO1",
      "level": 3,
      "pi_codes": ["1.1.1", "1.4.1"],
      "justification": "This CO explains fundamental engineering principles essential for applying mathematics, computing, and specialized concepts."
    }
  ]
}`,
    user: `Course: ${input.courseTitle}

Course Outcomes:
${JSON.stringify(input.cos, null, 2)}

Program Outcomes (POs):
${JSON.stringify(input.poList, null, 2)}

Program Specific Outcomes (PSOs):
${JSON.stringify(input.psoList, null, 2)}

Performance Indicators (PIs):
${JSON.stringify(input.performanceIndicators, null, 2)}`
  }
}

export function buildSelectCoPisPrompt(input: {
  coText: string
  coContext?: string
  candidateCatalog: Array<{
    poCode: string
    competencies: Array<{
      code: string
      statement: string
      pis: Array<{ id: string; description: string }>
    }>
  }>
}) {
  return {
    system: `You are an NBA Accreditation Expert selecting relevant Performance Indicators (PIs) for a single Course Outcome (CO).

RULES:
1. Evaluate EVERY candidate PO and PSO (e.g. PO1..PO11, PSO1, PSO2) and ALL PI IDs provided in the catalog below.
2. Evidence-based selection: Tick a PI ONLY if at least one of these 3 sources clearly supports it:
   (a) the CO's action verb and wording,
   (b) the content of the unit(s) that serve the CO,
   (c) what the assessments for that CO actually test (ISA, assignment, lab, project, presentation).
   Do NOT tick PIs just to push a cell to a higher level, and do NOT leave out a PI that is clearly supported just to keep a level low.
3. Guide by PO (apply for every course):
   - PO1: 1.1 maths/numerical/statistical methods and modelling; 1.2 natural science or engineering fundamentals; 1.3 computing concepts/methods; 1.4 specialised or integrated discipline knowledge.
   - PO2: 2.1 define/formulate the problem, constraints; 2.2 literature review (only if a CO or assessment involves survey/review); 2.3 analysis, relationships, comparing alternatives; 2.4 interpreting results, justifying conclusions.
   - PO3: only if the CO/unit involves designing, constructing or developing systems.
   - PO4: only if investigations, experiments, data collection or analysis of data.
   - PO5: tools, software, platforms, simulators, selection and limits of tools.
   - PO6–PO10: only if the CO, unit or assessment explicitly covers societal/environment, ethics, teamwork, communication/reports/presentations, or project management/finance (e.g. mini-project, seminar).
   - PO11: emerging technologies, self-study assignments, critical evaluation of new technology.
   - PSOs: use the department PSO PI wording; tick by the same evidence rule.
   Empty list [] is allowed when a PO or PSO has no genuine alignment.
4. Only PI IDs from the supplied catalog are allowed. Never invent PI IDs or PO/PSO codes.
5. WORKED CALIBRATION EXAMPLES (from DBCE WK–PO–PI Mapping Methodology):
   - Example A (Apply/Select hardware/concepts CO: "Select suitable robot configurations, end effectors and locomotion mechanisms for given industrial or service tasks."):
     -> PO1: ["1.2.1", "1.2.2", "1.2.3", "1.4.1", "1.4.3"] (5/12 = 41.7% -> Level 1)
     -> PO2: ["2.1.2", "2.3.3"] (2/12 = 16.7% -> Level 1)
     -> PO3: ["3.1.3", "3.3.1"] (2/12 = 16.7% -> Level 1)
   - Example B (Analyse mathematical/modeling CO: "Analyse robot motion using spatial transformations, forward and inverse kinematics, Jacobians, singularities and trajectory-planning methods."):
     -> PO1: ["1.1.1", "1.1.2", "1.1.3", "1.2.2", "1.2.3", "1.3.1", "1.3.2", "1.4.1", "1.4.3"] (9/12 = 75% -> Level 3)
     -> PO2: ["2.1.1", "2.1.2", "2.1.3", "2.3.1", "2.3.2", "2.3.3", "2.4.1", "2.4.2"] (8/12 = 66.7% -> Level 2)
   - Example C (Implement programming/tools CO: "Implement robot programs and robotic applications using robot programming languages, Python, ROS, sensors, Arduino and Raspberry Pi."):
     -> PO1: ["1.2.3", "1.3.1", "1.3.2", "1.4.1", "1.4.2", "1.4.3"] (6/12 = 50% -> Level 2)
     -> PO5: ["5.2.1", "5.2.2", "5.2.3"] (3/9 = 33.3% -> Level 1)
   - Example D (Solve algorithmic/analytical problems CO: "Solve robotic planning and decision-making problems using intelligent agents, appropriate search strategies and probabilistic reasoning techniques."):
     -> PO1: ["1.1.1", "1.1.2", "1.1.3", "1.2.2", "1.3.1", "1.3.2", "1.4.1", "1.4.2", "1.4.3", "1.2.1"] (10/12 = 83.3% -> Level 3)
     -> PO2: ["2.1.1", "2.1.2", "2.1.3", "2.3.1", "2.3.2", "2.3.3", "2.4.1", "2.4.2"] (8/12 = 66.7% -> Level 2)
6. Return strict JSON with exact shape (include a one-line justification per mapped PO/PSO):
{
  "selected_pis": {
    "PO1": ["1.2.2", "1.4.1"],
    "PO2": [],
    "PSO1": ["PSO1.1.1", "PSO1.1.2"]
  },
  "justifications": {
    "PO1": "One-line justification linking CO/units/assessments to PO1.",
    "PSO1": "One-line justification linking CO/units/assessments to PSO1."
  }
}`,
    user: `Course Outcome:
${input.coText}${input.coContext ? `\n\nCourse & Syllabus Unit Context:\n${input.coContext}` : ''}

Candidate POs/PSOs and PI Catalog:
${JSON.stringify(input.candidateCatalog, null, 2)}`
  }
}
