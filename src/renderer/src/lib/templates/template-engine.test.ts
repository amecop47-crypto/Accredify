import { describe, expect, it } from 'vitest'
import PizZip from 'pizzip'
import mammoth from 'mammoth'
import { analyzeDocxTemplate } from './analyzer'
import { buildDocxTemplateContext, type CourseFileRenderPayload } from './data-builder'
import { fillPlaceholderTemplate } from './filler-tags'
import { fillPlainTemplate } from './filler-ooxml'
import {
  generateSamplePlaceholderTemplate,
  generateSamplePlainCoursePlanTemplate
} from './samples'
import type { TemplateConfirmedMapping } from '@shared/types'

const samplePayload: CourseFileRenderPayload = {
  course: {
    id: 'course-1',
    user_id: 'user_123',
    course_code: 'CSC501',
    course_title: 'Database Management Systems',
    semester: 'Sem V',
    academic_year: '2025-26',
    program: 'B.E. Computer Engineering',
    department: 'Computer Engineering',
    status: 'in_progress',
    course_plan_done: false,
    lecture_plan_done: false,
    practical_plan_done: false,
    course_plan_template_id: null,
    lecture_plan_template_id: null,
    practical_plan_template_id: null,
    created_at: '',
    updated_at: ''
  },
  facultyName: 'Dr. A. Sharma',
  details: {
    course_code: 'CSC501',
    course_title: 'Database Management Systems',
    institution_name: 'Don Bosco College of Engineering, Fatorda-Goa',
    instructor_name: 'Dr. A. Sharma',
    session_period: 'July 2025 - Dec 2025',
    program_label: 'Bachelor of Engineering [TE Comp / V]',
    syllabus_note: 'As per Goa University Revised Syllabus and Scheme of Instructions',
    hod_label: 'Head of Department',
    credits: '4',
    contact_hours: '4 Hrs/Week',
    prerequisites: 'Data Structures (CSC302)',
    objectives: [
      'Understand relational database architecture and data modeling.',
      'Apply SQL, normalization, and transaction concurrency control.'
    ],
    units: [
      {
        unit_number: 'Unit 1',
        title: 'ER Modeling & Relational Algebra',
        hours: 8,
        topics: ['ER Diagrams', 'EER', 'Relational Model', 'Relational Algebra']
      },
      {
        unit_number: 'Unit 2',
        title: 'SQL & Normalization',
        hours: 10,
        topics: ['DDL/DML', 'Joins', '1NF to BCNF']
      }
    ],
    textbooks: ['Silberschatz, Korth, Sudarshan, Database System Concepts, 7th Ed.'],
    references: ['Elmasri & Navathe, Fundamentals of Database Systems'],
    recommended_reading: [
      {
        sr_no: 1,
        title: 'Database System Concepts',
        authors: 'Silberschatz, Korth, Sudarshan',
        edition: '7th Edition',
        unit_module: 'All',
        topic: 'All'
      }
    ],
    assessment_tools: [
      {
        tool_name: 'Internal Test I',
        co_codes: 'CO1',
        units: '1',
        dissemination_week: '19/08/2025',
        submission_week: 'NA'
      }
    ],
    rubrics: [
      {
        marks_label: '02 Marks',
        timeline_involvement: 'Late submission next week',
        structure_presentation: 'Casual approach',
        contents_understanding: 'Copied contents'
      }
    ]
  },
  poList: [
    { code: 'PO1', title: 'Engineering Knowledge', description: 'Apply engineering math and CS' },
    { code: 'PO2', title: 'Problem Analysis', description: 'Identify and analyze problems' },
    { code: 'PO3', title: 'Design/Development', description: 'Design solutions' }
  ],
  psoList: [{ code: 'PSO1', title: 'Software Systems', description: 'Build scalable software' }],
  cos: [
    {
      co_code: 'CO1',
      description: 'Design conceptual ER schemas for enterprise systems.',
      bloom_level: 'L3: Apply',
      units_modules: ['Unit 1']
    },
    {
      co_code: 'CO2',
      description: 'Formulate optimized SQL queries and normalize relational tables.',
      bloom_level: 'L4: Analyze',
      units_modules: ['Unit 2']
    }
  ],
  mappings: [
    {
      co_code: 'CO1',
      po_code: 'PO1',
      level: 3,
      justification: 'Applies ER modeling fundamentals (PI 1.1.2, 1.4.1).'
    },
    { co_code: 'CO1', po_code: 'PO3', level: 2, justification: 'Designs schema models.' },
    { co_code: 'CO2', po_code: 'PO2', level: 3, justification: 'Analyzes functional dependencies.' },
    {
      co_code: 'CO2',
      po_code: 'PSO1',
      level: 3,
      justification: 'Implements production SQL via PSO1.1.1.'
    }
  ],
  averageMode: 'mapped_only'
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

describe('Dual-mode Word template engine', () => {
  it('analyzes and fills Mode (a) placeholder Course Plan template preserving headers/footers', async () => {
    const templateBytes = await generateSamplePlaceholderTemplate('course_plan')
    const buf = toArrayBuffer(templateBytes)

    const structure = await analyzeDocxTemplate(buf)
    expect(structure.mode).toBe('placeholder')
    expect(structure.placeholders).toContain('course_code')
    expect(structure.loops).toContain('cos')
    expect(structure.loops).toContain('co_po_matrix')

    const ctx = buildDocxTemplateContext(samplePayload)
    const matrix = ctx.co_po_matrix as Array<Record<string, string>>
    expect(matrix[0].po2).toBe('')
    const justifications = ctx.co_po_justifications as Array<Record<string, unknown>>
    expect(justifications.map((j) => j.display_co_code)).toEqual(['CSC501.1', '', 'CSC501.2', ''])
    expect(justifications[0].justification).toBe('Applies ER modeling fundamentals.')
    expect(justifications[3].justification).toBe('Implements production SQL.')

    const filled = fillPlaceholderTemplate(buf, ctx)
    const zip = new PizZip(filled)
    const docXml = zip.file('word/document.xml')?.asText() || ''
    expect(docXml).toContain('PO-1')
    expect(docXml).toContain('PO-11')
    expect(docXml).toContain('PSO-1')
    expect(docXml).toContain('PSO-2')
    expect(docXml).toContain('w:val="restart"')
    expect(docXml).toContain('<w:numPr>')
    expect(docXml).toContain('w:jc w:val="both"')
    expect(docXml).not.toContain('w:jc w:val="left"')
    expect(docXml).toContain('w:sz w:val="24"')
    expect(docXml).not.toContain('w:sz w:val="18"')
    const footerXml = zip.file('word/footer1.xml')?.asText() || ''
    expect(footerXml).toContain('Don Bosco College of Engineering')
    expect(footerXml).toContain('Course Plan – (Database Management Systems- [CSC501])')
    expect(footerXml).toContain('622423')

    const extractedHtml = (await mammoth.convertToHtml({ buffer: Buffer.from(filled) })).value
    expect(extractedHtml).toContain('<li>Understand relational database architecture and data modeling.</li>')
    expect(extractedHtml).toContain('<li>CSC501.1 Design conceptual ER schemas for enterprise systems.</li>')

    const extracted = await mammoth.extractRawText({ buffer: Buffer.from(filled) })
    expect(extracted.value).toContain('CSC501')
    expect(extracted.value).toContain('CSC501.1 Design conceptual ER schemas')
    expect(extracted.value).toContain('CSC501.2 Formulate optimized SQL queries')
    expect(extracted.value).toContain('Course Objectives:')
    expect(extracted.value).toContain('This course will enable students to:')
    expect(extracted.value).toContain('Understand relational database architecture and data modeling.')
    expect(extracted.value).not.toContain('CO1')
    expect(extracted.value).not.toContain('CO2')
    expect(extracted.value).not.toContain('(PI 1.1.2')
    expect(extracted.value).not.toContain('via PSO1.1.1')
    expect(extracted.value).toContain('Database Management Systems')
    expect(extracted.value).toContain('Performance Indicators:-')
    expect(extracted.value).toContain('Mapping of COs with PIs:')
    expect(extracted.value).toContain('1.1.2')
    expect(extracted.value).toContain('3.00')
    expect(extracted.value).toContain('As per Goa University Revised syllabus & scheme RC 2023-24')
    expect(extracted.value).not.toContain('ER Modeling & Relational Algebra')
    expect(extracted.value).toContain('Database System Concepts')
    expect(extracted.value).toContain('Internal Test I')
    expect(extracted.value).toContain('02 Marks')
    expect(extracted.value).not.toContain('Course Outcome Statement')
    expect(extracted.value).not.toContain('Inclusive of theory CO')
    expect(extracted.value).not.toContain('Bloom Level')
    expect(extracted.value).not.toContain('{{course_code}}')
    expect(extracted.value).not.toContain('{{co_pi_mappings}}')
  })

  it('analyzes and fills Mode (b) plain Course Plan template via OOXML cloning while preserving headers/footers', async () => {
    const plainBytes = await generateSamplePlainCoursePlanTemplate()
    const buf = toArrayBuffer(plainBytes)

    const structure = await analyzeDocxTemplate(buf)
    expect(structure.mode).toBe('plain')
    expect(structure.tables.length).toBeGreaterThanOrEqual(4)
    expect(structure.tables[0].isKeyValueCandidate).toBe(true)

    const refHeadingIdx = structure.sections.find((s) =>
      s.heading.toLowerCase().includes('textbook')
    )!.index

    const mapping: TemplateConfirmedMapping = {
      mode: 'plain',
      targets: [
        { key: 'course_metadata', label: 'Metadata', targetType: 'table_key_value', targetIndex: 0 },
        {
          key: 'units',
          label: 'Syllabus Units',
          targetType: 'table_rows',
          targetIndex: 1,
          columnOrder: ['unit_number', 'title', 'hours', 'topics_text']
        },
        {
          key: 'course_outcomes',
          label: 'COs',
          targetType: 'table_rows',
          targetIndex: 2,
          columnOrder: ['co_code', 'description']
        },
        {
          key: 'selected_pis',
          label: 'Performance Indicators',
          targetType: 'table_rows',
          targetIndex: 3,
          columnOrder: ['code', 'description']
        },
        {
          key: 'co_pi_mappings',
          label: 'Mapping of COs with PIs',
          targetType: 'table_rows',
          targetIndex: 4,
          columnOrder: ['co_code', 'po_code', 'competency', 'pi_codes']
        },
        { key: 'co_po_matrix', label: 'CO-PO Matrix', targetType: 'table_matrix', targetIndex: 5 },
        {
          key: 'textbooks_references',
          label: 'References',
          targetType: 'section_paragraphs',
          targetIndex: refHeadingIdx
        }
      ]
    }

    const filled = fillPlainTemplate(buf, mapping, samplePayload, 'course_plan')
    const zip = new PizZip(filled)
    const footerXml = zip.file('word/footer1.xml')?.asText() || ''
    expect(footerXml).toContain('Don Bosco College of Engineering')

    const extracted = await mammoth.extractRawText({ buffer: Buffer.from(filled) })
    expect(extracted.value).toContain('CSC501')
    expect(extracted.value).toContain('CSC501.1')
    expect(extracted.value).not.toContain('CO1')
    expect(extracted.value).toContain('ER Modeling & Relational Algebra')
    expect(extracted.value).toContain('Formulate optimized SQL queries')
    expect(extracted.value).toContain('Average')
    expect(extracted.value).toContain('3.00')
    expect(extracted.value).toContain('Silberschatz')
  })

  it('fills Lecture Plan and Practical Plan placeholder templates cleanly', async () => {
    const lecBytes = await generateSamplePlaceholderTemplate('lecture_plan')
    const lecBuf = toArrayBuffer(lecBytes)
    const lecCtx = buildDocxTemplateContext({
      ...samplePayload,
      lectures: [
        {
          lecture_no: 1,
          planned_date: '2026-01-05',
          day: 'Monday',
          unit_number: 'Unit 1',
          topic: 'Introduction to ER Modeling',
          co_code: 'CO1',
          teaching_method: 'Chalk Talk/PPT',
          reference: 'T1: Ch. 2',
          it_tag: 'IT1'
        },
        {
          lecture_no: 2,
          planned_date: '2026-01-07',
          day: 'Wednesday',
          unit_number: 'Unit 1',
          topic: 'Extended ER Entities and Relations',
          co_code: 'CO1',
          teaching_method: 'Chalk Talk/PPT',
          reference: 'T1: Ch. 2',
          it_tag: 'IT1'
        },
        {
          lecture_no: 0,
          planned_date: '2024-09-06',
          event_end_date: '2024-09-12',
          day: '',
          unit_number: '',
          topic: 'Ganesh Chaturthi Break',
          co_code: '',
          teaching_method: '',
          reference: '',
          it_tag: '',
          is_buffer: true,
          is_event: true
        }
      ]
    })
    const filledLec = fillPlaceholderTemplate(lecBuf, lecCtx)
    const lecZip = new PizZip(filledLec)
    const lecDocXml = lecZip.file('word/document.xml')?.asText() || ''
    expect(lecDocXml).toContain('w:gridSpan w:val="4"')
    expect(lecDocXml).toContain('w:val="restart"')
    const lecFooterXml = lecZip.file('word/footer1.xml')?.asText() || ''
    expect(lecFooterXml).toContain('Lecture Plan – (Database Management Systems- [CSC501])')
    expect(lecFooterXml).toContain('622423')

    const lecHtml = (await mammoth.convertToHtml({ buffer: Buffer.from(filledLec) })).value
    expect(lecHtml).toContain('rowspan="2"')
    expect(lecHtml).toContain('colspan="4"')

    const lecText = (await mammoth.extractRawText({ buffer: Buffer.from(filledLec) })).value
    expect(lecText).toContain('DBCE/2018-2019/Ver1.1')
    expect(lecText).toContain('Unit/ Module')
    expect(lecText).toContain('Topics to be included for IT')
    expect(lecText).toContain('Introduction to ER Modeling')
    expect(lecText).toContain('5th Jan')
    expect(lecText).toContain('6th Sept -12th Sept')
    expect(lecText).toContain('Ganesh Chaturthi Break')
    expect(lecText).toContain('CSC501.1')
    expect(lecText).toContain('IT1')
    expect(lecText).not.toContain('CO1')

    const labBytes = await generateSamplePlaceholderTemplate('practical_plan')
    const labBuf = toArrayBuffer(labBytes)
    const labCtx = buildDocxTemplateContext({
      ...samplePayload,
      practicalDivision: 'TE Comp 1',
      practicalInstructorName: 'Asst. Prof. Amey Kerkar / Asst. Prof. Vidhya N',
      practicalProgramLabel: 'Bachelor of Engineering [TE Comp 1 / Semester V]',
      practicalSessionPeriod: '2026-27 Odd Sem',
      practicalCourseTitle: 'Artificial Intelligence Lab',
      practicalCourseCode: 'CMP-305',
      practicalBatches: [
        { batch: 'A', line: 'TE Comp 1 BATCH A: TUESDAY - 2:00 PM – 4:00 PM AK' },
        { batch: 'B', line: 'TE Comp 1 BATCH B: WEDNESDAY - 9:00 AM – 11:00 AM VN' },
        { batch: 'C', line: 'TE Comp 1 BATCH C: FRIDAY - 2:00 PM – 4:00 PM AK' }
      ],
      practicalScheduleRows: [
        {
          sr_no: '1',
          proposed_week: '1st July to 4th July',
          batch_label: 'A',
          practical_conducted: 'Exp 1: ER Schema & SQL DDL'
        },
        {
          sr_no: '1',
          proposed_week: '1st July to 4th July',
          batch_label: 'B',
          practical_conducted: 'Exp 1: ER Schema & SQL DDL'
        },
        {
          sr_no: '1',
          proposed_week: '1st July to 4th July',
          batch_label: 'C',
          practical_conducted: 'Exp 1: ER Schema & SQL DDL'
        }
      ],
      labCos: [
        {
          co_code: 'CO1',
          description: 'Implement SQL queries and triggers.',
          bloom_level: 'L3: Apply',
          units_modules: ['Exp 1']
        }
      ],
      experiments: [
        {
          exp_no: 1,
          week_no: 1,
          planned_date: 'Week 1',
          title: 'ER Schema & SQL DDL',
          aim: 'Create normalized relational tables in PostgreSQL',
          tools_software: 'PostgreSQL 16',
          expected_outcome: 'Verified schema with constraints',
          co_codes: ['CO1']
        }
      ]
    })
    const filledLab = fillPlaceholderTemplate(labBuf, labCtx)
    const labHtml = (await mammoth.convertToHtml({ buffer: Buffer.from(filledLab) })).value
    expect(labHtml).toContain('rowspan="3"')

    const labText = (await mammoth.extractRawText({ buffer: Buffer.from(filledLab) })).value
    expect(labText).toContain('Practical Plan (2026-27 Odd Sem)')
    expect(labText).toContain('List of Experiments:')
    expect(labText).toContain('ER Schema & SQL DDL')
    expect(labText).toContain('Batch Details:')
    expect(labText).toContain('TE Comp 1 BATCH A')
    expect(labText).toContain('1st July to 4th July')
    expect(labText).toContain('Laboratory Incharge')
  })
})
