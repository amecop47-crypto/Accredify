import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType
} from 'docx'
import type { DocumentType } from '@shared/types'

const HIDDEN_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
}

const HIDDEN_TABLE_BORDERS = {
  ...HIDDEN_BORDERS,
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
}

const CELL_MARGINS = {
  top: 60,
  bottom: 60,
  left: 100,
  right: 100
}

interface CellOptions {
  bold?: boolean
  widthPercent?: number
  alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]
  size?: number
  fill?: string
  margins?: { top: number; bottom: number; left: number; right: number }
  bullet?: boolean
}

function makeCell(
  text: string,
  bold = false,
  widthPercent?: number,
  alignment: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.JUSTIFIED,
  options: Omit<CellOptions, 'bold' | 'widthPercent' | 'alignment'> = {}
): TableCell {
  return new TableCell({
    width: widthPercent ? { size: widthPercent, type: WidthType.PERCENTAGE } : undefined,
    margins: options.margins ?? CELL_MARGINS,
    shading: options.fill ? { fill: options.fill } : undefined,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
      left: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
      right: { style: BorderStyle.SINGLE, size: 4, color: '000000' }
    },
    children: [
      new Paragraph({
        alignment,
        spacing: { before: 0, after: 0 },
        bullet: options.bullet ? { level: 0 } : undefined,
        children: [
          new TextRun({
            text,
            bold,
            size: options.size ?? 24,
            color: '000000',
            font: 'Times New Roman'
          })
        ]
      })
    ]
  })
}

function makeMetadataParagraph(label: string, value: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { before: 0, after: 70 },
    children: [
      new TextRun({
        text: `${label} `,
        bold: true,
        size: 24,
        color: '000000',
        font: 'Times New Roman'
      }),
      new TextRun({
        text: value,
        bold: false,
        size: 24,
        color: '000000',
        font: 'Times New Roman'
      })
    ]
  })
}

function makeHiddenBorderLoopCell(
  openTag: string,
  itemTemplate: string,
  closeTag: string,
  alignment: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.JUSTIFIED,
  options: { bullet?: boolean; size?: number } = {}
): TableCell {
  const fontSize = options.size ?? 24
  return new TableCell({
    width: { size: 100, type: WidthType.PERCENTAGE },
    margins: { top: 45, bottom: 45, left: 40, right: 40 },
    borders: HIDDEN_BORDERS,
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [new TextRun({ text: openTag, size: fontSize, font: 'Times New Roman' })]
      }),
      new Paragraph({
        alignment,
        spacing: { before: 20, after: 20 },
        bullet: options.bullet ? { level: 0 } : undefined,
        children: [
          new TextRun({
            text: itemTemplate,
            size: fontSize,
            color: '000000',
            font: 'Times New Roman'
          })
        ]
      }),
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [new TextRun({ text: closeTag, size: fontSize, font: 'Times New Roman' })]
      })
    ]
  })
}

function makeHiddenBorderCell(
  text: string,
  bold = false,
  widthPercent?: number,
  alignment: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.JUSTIFIED,
  options: { bullet?: boolean; size?: number } = {}
): TableCell {
  return new TableCell({
    width: widthPercent ? { size: widthPercent, type: WidthType.PERCENTAGE } : undefined,
    margins: { top: 45, bottom: 45, left: 40, right: 40 },
    borders: HIDDEN_BORDERS,
    children: [
      new Paragraph({
        alignment,
        spacing: { before: 0, after: 0 },
        bullet: options.bullet ? { level: 0 } : undefined,
        children: [
          new TextRun({
            text,
            bold,
            size: options.size ?? 24,
            color: '000000',
            font: 'Times New Roman'
          })
        ]
      })
    ]
  })
}

function makeSectionHeading(text: string, underline = false): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    alignment: AlignmentType.JUSTIFIED,
    spacing: { before: 200, after: 80 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 24,
        color: '000000',
        font: 'Times New Roman',
        underline: underline ? { type: UnderlineType.SINGLE } : undefined
      })
    ]
  })
}

function makeOfficialCoursePlanDoc(
  institutionFooterText: string,
  courseTitleFooterText: string,
  children: Array<Paragraph | Table>
): Document {
  return new Document({
    styles: {
      default: {
        document: {
          paragraph: {
            alignment: AlignmentType.JUSTIFIED
          },
          run: {
            font: 'Times New Roman',
            size: 24,
            color: '000000'
          }
        }
      },
      paragraphStyles: [
        {
          id: 'Heading1',
          name: 'Heading 1',
          basedOn: 'Normal',
          next: 'Normal',
          run: { font: 'Times New Roman', size: 32, bold: true, color: '000000' }
        },
        {
          id: 'Heading2',
          name: 'Heading 2',
          basedOn: 'Normal',
          next: 'Normal',
          paragraph: { alignment: AlignmentType.JUSTIFIED },
          run: { font: 'Times New Roman', size: 24, bold: true, color: '000000' }
        }
      ]
    },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1080,
              right: 840,
              bottom: 1080,
              left: 840,
              footer: 360
            }
          }
        },
        headers: {
          default: new Header({
            children: [new Paragraph({ text: '' })]
          })
        },
        footers: {
          default: new Footer({
            children: [
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                borders: {
                  top: { style: BorderStyle.DOUBLE, size: 6, color: '622423' },
                  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
                },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({
                        width: { size: 80, type: WidthType.PERCENTAGE },
                        borders: {
                          top: { style: BorderStyle.DOUBLE, size: 6, color: '622423' },
                          bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
                        },
                        children: [
                          new Paragraph({
                            spacing: { before: 40, after: 0 },
                            children: [
                              new TextRun({
                                text: institutionFooterText,
                                bold: true,
                                size: 20,
                                color: '000000',
                                font: 'Times New Roman'
                              })
                            ]
                          }),
                          new Paragraph({
                            spacing: { before: 0, after: 0 },
                            children: [
                              new TextRun({
                                text: courseTitleFooterText,
                                bold: true,
                                size: 20,
                                color: '000000',
                                font: 'Times New Roman'
                              })
                            ]
                          })
                        ]
                      }),
                      new TableCell({
                        width: { size: 20, type: WidthType.PERCENTAGE },
                        borders: {
                          top: { style: BorderStyle.DOUBLE, size: 6, color: '622423' },
                          bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
                          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
                        },
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.RIGHT,
                            spacing: { before: 40, after: 0 },
                            children: [
                              new TextRun({
                                text: 'Page ',
                                size: 20,
                                color: '000000',
                                font: 'Times New Roman'
                              }),
                              new TextRun({
                                children: [PageNumber.CURRENT],
                                size: 20,
                                color: '000000',
                                font: 'Times New Roman'
                              })
                            ]
                          })
                        ]
                      })
                    ]
                  })
                ]
              })
            ]
          })
        },
        children
      }
    ]
  })
}

function makeDocFrame(title: string, children: Array<Paragraph | Table>): Document {
  return new Document({
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: 'NBA Accreditation Course File • Department of Engineering',
                    size: 18,
                    color: '64748B',
                    font: 'Calibri'
                  })
                ]
              })
            ]
          })
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: title,
                    size: 18,
                    color: '64748B',
                    font: 'Calibri'
                  })
                ]
              })
            ]
          })
        },
        children
      }
    ]
  })
}

export async function generateSamplePlaceholderTemplate(type: DocumentType): Promise<Uint8Array> {
  if (type === 'course_plan') {
    const poHeaders = [
      'CO',
      'PO-1',
      'PO-2',
      'PO-3',
      'PO-4',
      'PO-5',
      'PO-6',
      'PO-7',
      'PO-8',
      'PO-9',
      'PO-10',
      'PO-11',
      'PSO-1',
      'PSO-2'
    ]
    const matrixWidths = [11, 6, 6, 6, 6, 6, 6, 6, 6, 6, 8, 8, 9, 10]
    const matrixCellMargins = { top: 45, bottom: 45, left: 20, right: 20 }
    const matrixTags = [
      '{{co_code}}',
      '{{po1}}',
      '{{po2}}',
      '{{po3}}',
      '{{po4}}',
      '{{po5}}',
      '{{po6}}',
      '{{po7}}',
      '{{po8}}',
      '{{po9}}',
      '{{po10}}',
      '{{po11}}',
      '{{pso1}}',
      '{{pso2}}'
    ]

    const doc = makeOfficialCoursePlanDoc(
      '{{institution_name}}',
      'Course Plan – ({{course_title}}- [{{course_code}}])',
      [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
            bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
            left: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
            right: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
            insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  margins: { top: 140, bottom: 160, left: 160, right: 160 },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                    bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                    left: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                    right: { style: BorderStyle.SINGLE, size: 12, color: '000000' }
                  },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 0, after: 140 },
                      children: [
                        new TextRun({
                          text: 'Course Plan ({{session_period}})',
                          bold: true,
                          size: 32,
                          color: '000000',
                          font: 'Times New Roman'
                        })
                      ]
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 0, after: 0 },
                      children: [
                        new TextRun({
                          text: 'Department of {{department}}',
                          bold: true,
                          size: 32,
                          color: '000000',
                          font: 'Times New Roman'
                        })
                      ]
                    })
                  ]
                })
              ]
            })
          ]
        }),
        new Paragraph({ text: '', spacing: { before: 0, after: 120 } }),
        makeMetadataParagraph('Name of Instructor:', '{{instructor_name}}'),
        makeMetadataParagraph('Program:', '{{program_label}}'),
        makeMetadataParagraph('Course Name:', '{{course_title}} [{{course_code}}]'),
        makeMetadataParagraph('Credits:', '{{credits}}'),
        makeMetadataParagraph('Pre-Requisites:', '{{prerequisites}}'),
        makeSectionHeading('Course Objectives:'),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: HIDDEN_TABLE_BORDERS,
          rows: [
            new TableRow({
              children: [
                makeHiddenBorderCell(
                  'This course will enable students to:',
                  false,
                  100,
                  AlignmentType.JUSTIFIED
                )
              ]
            }),
            new TableRow({
              children: [
                makeHiddenBorderLoopCell(
                  '{{#objectives}}',
                  '{{text}}',
                  '{{/objectives}}',
                  AlignmentType.JUSTIFIED,
                  { bullet: true }
                )
              ]
            })
          ]
        }),
        makeSectionHeading('Course Outcomes:'),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: HIDDEN_TABLE_BORDERS,
          rows: [
            new TableRow({
              children: [
                makeHiddenBorderLoopCell(
                  '{{#cos}}',
                  '{{co_code}} {{description}}',
                  '{{/cos}}',
                  AlignmentType.JUSTIFIED,
                  { bullet: true }
                )
              ]
            })
          ]
        }),
        makeSectionHeading('Performance Indicators:-', true),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: [makeCell('PI', true, 14), makeCell('Statements', true, 86)]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('{{#selected_pis}}{{code}}', false, 14),
                makeCell('{{description}}{{/selected_pis}}', false, 86)
              ]
            })
          ]
        }),
        makeSectionHeading('Mapping of COs with PIs:'),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: [
                makeCell('COs', true, 18),
                makeCell('POs/PSOs', true, 14),
                makeCell('Competency', true, 48),
                makeCell('PIs', true, 20)
              ]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('{{#co_pi_mappings}}{{co_code}}', false, 18),
                makeCell('{{po_code}}', false, 14),
                makeCell('{{competency}}', false, 48),
                makeCell('{{pi_codes}}{{/co_pi_mappings}}', false, 20)
              ]
            })
          ]
        }),
        makeSectionHeading('Mapping of CO with PO / PSO :-', true),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: poHeaders.map((h, idx) =>
                makeCell(h, true, matrixWidths[idx], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                })
              )
            }),
            new TableRow({
              cantSplit: true,
              children: matrixTags.map((tag, idx) =>
                makeCell(
                  idx === 0
                    ? `{{#co_po_matrix}}${tag}`
                    : idx === matrixTags.length - 1
                      ? `${tag}{{/co_po_matrix}}`
                      : tag,
                  idx > 0,
                  matrixWidths[idx],
                  AlignmentType.JUSTIFIED,
                  { size: 24, margins: matrixCellMargins }
                )
              )
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('Avg', true, matrixWidths[0], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po1}}', true, matrixWidths[1], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po2}}', true, matrixWidths[2], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po3}}', true, matrixWidths[3], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po4}}', true, matrixWidths[4], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po5}}', true, matrixWidths[5], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po6}}', true, matrixWidths[6], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po7}}', true, matrixWidths[7], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po8}}', true, matrixWidths[8], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po9}}', true, matrixWidths[9], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po10}}', true, matrixWidths[10], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.po11}}', true, matrixWidths[11], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.pso1}}', true, matrixWidths[12], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                }),
                makeCell('{{co_po_average.pso2}}', true, matrixWidths[13], AlignmentType.JUSTIFIED, {
                  size: 24,
                  margins: matrixCellMargins
                })
              ]
            })
          ]
        }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { before: 120, after: 40 },
          children: [new TextRun({ text: 'Note:', bold: true, size: 24, font: 'Times New Roman' })]
        }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 20 },
          indent: { left: 360, hanging: 180 },
          children: [
            new TextRun({
              text: '•  Level 3: > 70% of PIs mapped; Level 2: 50%–70% of PIs mapped; Level 1: 10%–<50% of PIs mapped; blank (<10% or 0 PIs).',
              size: 24,
              font: 'Times New Roman'
            })
          ]
        }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 120 },
          indent: { left: 360, hanging: 180 },
          children: [
            new TextRun({
              text: '•  Avg row shows the mean of levels of only the COs mapped to each PO/PSO (blanks ignored, rounded to 2 decimals).',
              size: 24,
              font: 'Times New Roman'
            })
          ]
        }),
        makeSectionHeading('CO–PO/PSO Mapping Calculation:-'),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: [
                makeCell('CO', true, 14),
                makeCell('PO/PSO', true, 12),
                makeCell('Relevant PIs', true, 40),
                makeCell('n / Total', true, 12),
                makeCell('%', true, 11),
                makeCell('Level', true, 11)
              ]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('{{#co_po_calculations}}{{co_code}}', false, 14),
                makeCell('{{po_code}}', false, 12),
                makeCell('{{pi_codes_text}}', false, 40),
                makeCell('{{n_over_total}}', false, 12),
                makeCell('{{pct_text}}', false, 11),
                makeCell('{{level}}{{/co_po_calculations}}', false, 11)
              ]
            })
          ]
        }),
        makeSectionHeading('Mapping of CO with PO with Justification:-', true),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: [
                makeCell('Course Outcomes', true, 16, AlignmentType.JUSTIFIED),
                makeCell(
                  'Program Outcomes & Program Specific Outcomes',
                  true,
                  26,
                  AlignmentType.JUSTIFIED
                ),
                makeCell('Justification', true, 58, AlignmentType.JUSTIFIED)
              ]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(
                  '{{#co_po_justifications}}{{display_co_code}}',
                  true,
                  16,
                  AlignmentType.JUSTIFIED
                ),
                makeCell('{{po_label}}', true, 26, AlignmentType.JUSTIFIED),
                makeCell(
                  '{{justification}}{{/co_po_justifications}}',
                  false,
                  58,
                  AlignmentType.JUSTIFIED
                )
              ]
            })
          ]
        }),
        makeSectionHeading('Course Syllabus:'),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 140 },
          children: [
            new TextRun({
              text: 'As per Goa University Revised syllabus & scheme RC 2023-24',
              size: 24,
              font: 'Times New Roman'
            })
          ]
        }),
        makeSectionHeading('Recommended Reading:'),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: [
                makeCell('Sr. No.', true, 7, AlignmentType.JUSTIFIED, { fill: 'F2F2F2' }),
                makeCell('Titles', true, 24, AlignmentType.JUSTIFIED, { fill: 'F2F2F2' }),
                makeCell('Author/s', true, 18, AlignmentType.JUSTIFIED, { fill: 'F2F2F2' }),
                makeCell('Edition', true, 28, AlignmentType.JUSTIFIED, { fill: 'F2F2F2' }),
                makeCell('Unit', true, 11, AlignmentType.JUSTIFIED, { fill: 'F2F2F2' }),
                makeCell('Topic.', true, 12, AlignmentType.JUSTIFIED, { fill: 'F2F2F2' })
              ]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('{{#recommended_reading}}{{sr_no}}', false, 7),
                makeCell('{{title}}', false, 24),
                makeCell('{{authors}}', false, 18),
                makeCell('{{edition}}', false, 28),
                makeCell('{{unit_module}}', false, 11),
                makeCell('{{topic}}{{/recommended_reading}}', false, 12)
              ]
            })
          ]
        }),
        makeSectionHeading('Assessment Tools:(Instructions):'),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: [
                makeCell('Assessment Tools', true, 22),
                makeCell('CO', true, 25),
                makeCell('Units', true, 13),
                makeCell('Dissemination Week', true, 21),
                makeCell('Submission Week', true, 19)
              ]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('{{#assessment_tools}}{{tool_name}}', false, 22),
                makeCell('{{co_codes}}', false, 25),
                makeCell('{{units}}', false, 13),
                makeCell('{{dissemination_week}}', false, 21),
                makeCell('{{submission_week}}{{/assessment_tools}}', false, 19)
              ]
            })
          ]
        }),
        makeSectionHeading(
          'Rubrics for Assessing Course Outcomes for Tutorial/Assignments/ Practical Sessions:-'
        ),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: [
                makeCell('Indicators & Marks Obtained', true, 19, AlignmentType.JUSTIFIED, {
                  size: 22
                }),
                makeCell(
                  'Timeline, Involvement, Participation & Skills',
                  true,
                  24,
                  AlignmentType.JUSTIFIED,
                  { size: 22 }
                ),
                makeCell(
                  'Structure, Approach, Organization & Presentation',
                  true,
                  29,
                  AlignmentType.JUSTIFIED,
                  { size: 22 }
                ),
                makeCell(
                  'Contents, Understanding, Procedure & Methodology',
                  true,
                  28,
                  AlignmentType.JUSTIFIED,
                  { size: 22 }
                )
              ]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('{{#rubrics}}{{marks_label}}', false, 19, AlignmentType.JUSTIFIED, {
                  size: 22
                }),
                makeCell('{{timeline_involvement}}', false, 24, AlignmentType.JUSTIFIED, {
                  size: 22
                }),
                makeCell('{{structure_presentation}}', false, 29, AlignmentType.JUSTIFIED, {
                  size: 22
                }),
                makeCell(
                  '{{contents_understanding}}{{/rubrics}}',
                  false,
                  28,
                  AlignmentType.JUSTIFIED,
                  { size: 22 }
                )
              ]
            })
          ]
        }),
        new Paragraph({ text: '', spacing: { before: 360 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: HIDDEN_TABLE_BORDERS,
          rows: [
            new TableRow({
              children: [
                makeHiddenBorderCell('Instructor In-Charge', true, 50, AlignmentType.JUSTIFIED),
                makeHiddenBorderCell('{{hod_label}}', true, 50, AlignmentType.RIGHT)
              ]
            })
          ]
        })
      ]
    )

    return new Uint8Array(await Packer.toArrayBuffer(doc))
  }

  if (type === 'lecture_plan') {
    const doc = makeOfficialCoursePlanDoc(
      '{{institution_name}}',
      'Lecture Plan – ({{course_title}}- [{{course_code}}])',
      [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
            bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
            left: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
            right: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
            insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  margins: { top: 140, bottom: 160, left: 160, right: 160 },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                    bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                    left: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                    right: { style: BorderStyle.SINGLE, size: 12, color: '000000' }
                  },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 0, after: 140 },
                      children: [
                        new TextRun({
                          text: 'Lecture Plan ({{session_period}})',
                          bold: true,
                          size: 32,
                          color: '000000',
                          font: 'Times New Roman'
                        })
                      ]
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 0, after: 0 },
                      children: [
                        new TextRun({
                          text: 'Department of {{department}}',
                          bold: true,
                          size: 32,
                          color: '000000',
                          font: 'Times New Roman'
                        })
                      ]
                    })
                  ]
                })
              ]
            })
          ]
        }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { before: 100, after: 80 },
          children: [
            new TextRun({
              text: '{{doc_version_code}}',
              bold: true,
              size: 22,
              color: '000000',
              font: 'Times New Roman'
            })
          ]
        }),
        makeMetadataParagraph('Name of Instructor:', '{{instructor_name}}'),
        makeMetadataParagraph('Program:', '{{program_label}}'),
        makeMetadataParagraph('Course Name:', '{{course_title}} [{{course_code}}]'),
        makeSectionHeading('Lesson Plan:'),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: [
                makeCell('Unit/ Module', true, 8, AlignmentType.JUSTIFIED, { size: 22 }),
                makeCell('Lecture No.', true, 9, AlignmentType.JUSTIFIED, { size: 22 }),
                makeCell('Proposed Date', true, 14, AlignmentType.JUSTIFIED, { size: 22 }),
                makeCell('Topic', true, 35, AlignmentType.JUSTIFIED, { size: 22 }),
                makeCell('CO', true, 11, AlignmentType.JUSTIFIED, { size: 22 }),
                makeCell('Lecture Delivery Methods', true, 13, AlignmentType.JUSTIFIED, {
                  size: 22
                }),
                makeCell('Topics to be included for IT', true, 10, AlignmentType.JUSTIFIED, {
                  size: 22
                })
              ]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('{{#lectures}}{{display_unit}}', true, 8, AlignmentType.JUSTIFIED, {
                  size: 22
                }),
                makeCell('{{display_lecture_no}}', false, 9, AlignmentType.JUSTIFIED, {
                  size: 22
                }),
                makeCell('{{display_date}}', false, 14, AlignmentType.JUSTIFIED, { size: 22 }),
                makeCell('{{topic}}', false, 35, AlignmentType.JUSTIFIED, { size: 22 }),
                makeCell('{{co_code}}', false, 11, AlignmentType.JUSTIFIED, { size: 22 }),
                makeCell('{{teaching_method}}', false, 13, AlignmentType.JUSTIFIED, { size: 22 }),
                makeCell('{{it_tag}}{{/lectures}}', false, 10, AlignmentType.JUSTIFIED, {
                  size: 22
                })
              ]
            })
          ]
        }),
        new Paragraph({ text: '', spacing: { before: 360 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: HIDDEN_TABLE_BORDERS,
          rows: [
            new TableRow({
              children: [
                makeHiddenBorderCell('Instructor In-Charge', true, 50, AlignmentType.JUSTIFIED),
                makeHiddenBorderCell('{{hod_label}}', true, 50, AlignmentType.RIGHT)
              ]
            })
          ]
        })
      ]
    )
    return new Uint8Array(await Packer.toArrayBuffer(doc))
  }

  // practical_plan
  const doc = makeOfficialCoursePlanDoc(
    '{{institution_name}}',
    'Practical Plan – ({{practical_course_title}}- [{{practical_course_code}}])',
    [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
          bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
          left: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
          right: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
          insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 100, type: WidthType.PERCENTAGE },
                margins: { top: 140, bottom: 160, left: 160, right: 160 },
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                  bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                  left: { style: BorderStyle.SINGLE, size: 12, color: '000000' },
                  right: { style: BorderStyle.SINGLE, size: 12, color: '000000' }
                },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: 140 },
                    children: [
                      new TextRun({
                        text: 'Practical Plan ({{practical_session_period}})',
                        bold: true,
                        size: 32,
                        color: '000000',
                        font: 'Times New Roman'
                      })
                    ]
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: 0 },
                    children: [
                      new TextRun({
                        text: 'Department of {{practical_department}}',
                        bold: true,
                        size: 32,
                        color: '000000',
                        font: 'Times New Roman'
                      })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      }),
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        spacing: { before: 100, after: 80 },
        children: [
          new TextRun({
            text: '{{doc_version_code}}',
            bold: true,
            size: 22,
            color: '000000',
            font: 'Times New Roman'
          })
        ]
      }),
      makeMetadataParagraph('Name of Instructor:', '{{practical_instructor_name}}'),
      makeMetadataParagraph('Program:', '{{practical_program_label}}'),
      makeMetadataParagraph('Course Name:', '{{practical_course_title}} [{{practical_course_code}}]'),
      makeSectionHeading('List of Experiments:'),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeCell('Expt No.', true, 12, AlignmentType.CENTER, { size: 22 }),
              makeCell('TITLE', true, 72, AlignmentType.JUSTIFIED, { size: 22 }),
              makeCell('CO', true, 16, AlignmentType.CENTER, { size: 22 })
            ]
          }),
          new TableRow({
            cantSplit: true,
            children: [
              makeCell('{{#experiments}}{{exp_no}}', false, 12, AlignmentType.CENTER, { size: 22 }),
              makeCell('{{title}}', false, 72, AlignmentType.JUSTIFIED, { size: 22 }),
              makeCell('{{co_codes}}{{/experiments}}', false, 16, AlignmentType.CENTER, {
                size: 22
              })
            ]
          })
        ]
      }),
      makeSectionHeading('Batch Details:'),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: HIDDEN_TABLE_BORDERS,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              makeHiddenBorderCell(
                '{{#batch_details}}{{line}}{{/batch_details}}',
                false,
                100,
                AlignmentType.LEFT,
                { size: 22 }
              )
            ]
          })
        ]
      }),
      new Paragraph({ text: '', spacing: { before: 120, after: 40 } }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeCell('Sr. No.', true, 10, AlignmentType.CENTER, { size: 22 }),
              makeCell('Proposed Week', true, 24, AlignmentType.CENTER, { size: 22 }),
              makeCell('Batch', true, 12, AlignmentType.CENTER, { size: 22 }),
              makeCell('Practical to be conducted', true, 54, AlignmentType.JUSTIFIED, { size: 22 })
            ]
          }),
          new TableRow({
            cantSplit: true,
            children: [
              makeCell('{{#practical_rows}}{{sr_no}}', false, 10, AlignmentType.CENTER, {
                size: 22
              }),
              makeCell('{{proposed_week}}', false, 24, AlignmentType.CENTER, { size: 22 }),
              makeCell('{{batch_label}}', false, 12, AlignmentType.CENTER, { size: 22 }),
              makeCell('{{practical_conducted}}{{/practical_rows}}', false, 54, AlignmentType.JUSTIFIED, {
                size: 22
              })
            ]
          })
        ]
      }),
      new Paragraph({ text: '', spacing: { before: 360 } }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: HIDDEN_TABLE_BORDERS,
        rows: [
          new TableRow({
            children: [
              makeHiddenBorderCell('Instructor In-Charge', true, 34, AlignmentType.LEFT),
              makeHiddenBorderCell('Laboratory Incharge', true, 33, AlignmentType.CENTER),
              makeHiddenBorderCell('Head of the Department', true, 33, AlignmentType.RIGHT)
            ]
          })
        ]
      })
    ]
  )
  return new Uint8Array(await Packer.toArrayBuffer(doc))
}

/**
 * Generates a plain (no-placeholder) Course Plan template for testing Mode (b) OOXML analysis & injection.
 */
export async function generateSamplePlainCoursePlanTemplate(): Promise<Uint8Array> {
  const poHeaders = [
    'CO',
    'PO1',
    'PO2',
    'PO3',
    'PO4',
    'PO5',
    'PO6',
    'PO7',
    'PO8',
    'PO9',
    'PO10',
    'PO11',
    'PSO1',
    'PSO2'
  ]

  const doc = makeOfficialCoursePlanDoc(
    'Don Bosco College of Engineering, Fatorda-Goa',
    'Course Plan',
    [
      new Paragraph({
        text: 'INSTITUTIONAL COURSE PLAN',
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: HIDDEN_TABLE_BORDERS,
        rows: [
          new TableRow({
            children: [
              makeHiddenBorderCell('Course Code', true, 20),
              makeHiddenBorderCell('', false, 30),
              makeHiddenBorderCell('Academic Year', true, 20),
              makeHiddenBorderCell('', false, 30)
            ]
          }),
          new TableRow({
            children: [
              makeHiddenBorderCell('Course Title', true, 20),
              makeHiddenBorderCell('', false, 30),
              makeHiddenBorderCell('Semester', true, 20),
              makeHiddenBorderCell('', false, 30)
            ]
          }),
          new TableRow({
            children: [
              makeHiddenBorderCell('Program', true, 20),
              makeHiddenBorderCell('', false, 30),
              makeHiddenBorderCell('Department', true, 20),
              makeHiddenBorderCell('', false, 30)
            ]
          })
        ]
      }),
      new Paragraph({ text: 'Syllabus Units', heading: HeadingLevel.HEADING_2 }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeCell('Unit', true),
              makeCell('Title', true),
              makeCell('Hours', true),
              makeCell('Topics', true)
            ]
          }),
          new TableRow({ children: [makeCell(''), makeCell(''), makeCell(''), makeCell('')] })
        ]
      }),
      new Paragraph({ text: 'Course Outcomes:', heading: HeadingLevel.HEADING_2 }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeCell('CO Code', true, 20),
              makeCell('Course Outcome Statement', true, 80)
            ]
          }),
          new TableRow({ children: [makeCell(''), makeCell('')] })
        ]
      }),
    new Paragraph({ text: 'Performance Indicators:-', heading: HeadingLevel.HEADING_2 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ children: [makeCell('PI', true, 18), makeCell('Statements', true, 82)] }),
        new TableRow({ children: [makeCell(''), makeCell('')] })
      ]
    }),
    new Paragraph({ text: 'Mapping of COs with PIs:', heading: HeadingLevel.HEADING_2 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('COs', true, 16),
            makeCell('POs/PSOs', true, 14),
            makeCell('Competency', true, 52),
            makeCell('PIs', true, 18)
          ]
        }),
        new TableRow({ children: [makeCell(''), makeCell(''), makeCell(''), makeCell('')] })
      ]
    }),
    new Paragraph({ text: 'CO-PO-PSO Mapping Matrix', heading: HeadingLevel.HEADING_2 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ children: poHeaders.map((h) => makeCell(h, true)) }),
        new TableRow({ children: poHeaders.map(() => makeCell('')) })
      ]
    }),
    new Paragraph({ text: 'Textbooks & References', heading: HeadingLevel.HEADING_2 }),
    new Paragraph({ text: 'References will be inserted here.' })
  ])

  return new Uint8Array(await Packer.toArrayBuffer(doc))
}
