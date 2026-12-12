import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} from 'docx'

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
}

// 1. Generate valid 256x256 RGBA PNG inside a standard Windows ICO container
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

function buildAppIconIco() {
  const size = 256
  const stride = size * 4 + 1
  const raw = Buffer.alloc(stride * size)

  for (let y = 0; y < size; y++) {
    const rowStart = y * stride
    raw[rowStart] = 0 // PNG filter type 0
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4
      // Rounded navy badge with gold academic book motif
      const dx = Math.abs(x - 127.5)
      const dy = Math.abs(y - 127.5)
      const corner = dx > 96 && dy > 96 ? Math.hypot(dx - 96, dy - 96) : 0
      if (dx > 120 || dy > 120 || corner > 24) {
        raw[px] = 0
        raw[px + 1] = 0
        raw[px + 2] = 0
        raw[px + 3] = 0
        continue
      }

      // Base navy gradient (#1e3a8a to #172554)
      let r = 28
      let g = Math.round(56 + (1 - y / size) * 20)
      let b = Math.round(138 - (y / size) * 35)
      const a = 255

      // Inner white document silhouette
      const inPage = x >= 68 && x <= 188 && y >= 52 && y <= 204
      if (inPage) {
        r = 248
        g = 250
        b = 252
        // Folded corner accent
        if (x > 158 && y < 82 && x - 158 > y - 52) {
          r = 203
          g = 213
          b = 225
        }
        // Gold header bar & blue lines inside document
        if (y >= 74 && y <= 90 && x >= 86 && x <= 152) {
          r = 217
          g = 119
          b = 6
        } else if (
          ((y >= 110 && y <= 118) || (y >= 134 && y <= 142) || (y >= 158 && y <= 166)) &&
          x >= 86 &&
          x <= 170
        ) {
          r = 30
          g = 64
          b = 175
        }
      }

      raw[px] = r
      raw[px + 1] = g
      raw[px + 2] = b
      raw[px + 3] = a
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const idat = zlib.deflateSync(raw, { level: 9 })
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ])

  // ICO header (6 bytes) + 1 directory entry (16 bytes) + PNG payload
  const icoHeader = Buffer.alloc(6)
  icoHeader.writeUInt16LE(0, 0)
  icoHeader.writeUInt16LE(1, 2)
  icoHeader.writeUInt16LE(1, 4)

  const entry = Buffer.alloc(16)
  entry[0] = 0 // 256px width
  entry[1] = 0 // 256px height
  entry[2] = 0
  entry[3] = 0
  entry.writeUInt16LE(1, 4) // color planes
  entry.writeUInt16LE(32, 6) // bpp
  entry.writeUInt32LE(png.length, 8)
  entry.writeUInt32LE(22, 12) // offset

  return Buffer.concat([icoHeader, entry, png])
}

// 2. Minimal zero-dependency valid PDF 1.4 text generator
function escapePdfText(str) {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function buildTextPdf(lines) {
  const contentLines = ['BT', '/F1 10 Tf', '50 760 Td', '14 TL']
  for (const line of lines) {
    contentLines.push(`(${escapePdfText(line)}) Tj T*`)
  }
  contentLines.push('ET')
  const stream = contentLines.join('\n')

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj'
  ]

  let out = '%PDF-1.4\n'
  const offsets = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(out, 'utf8'))
    out += `${obj}\n`
  }

  const xrefOffset = Buffer.byteLength(out, 'utf8')
  out += `xref\n0 ${objects.length + 1}\n`
  out += '0000000000 65535 f \n'
  for (let i = 1; i <= objects.length; i++) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  out += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(out, 'utf8')
}

// 3. Generate sample .docx templates
function makeCell(text, bold = false, widthPercent) {
  return new TableCell({
    width: widthPercent ? { size: widthPercent, type: WidthType.PERCENTAGE } : undefined,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
      left: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
      right: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' }
    },
    children: [
      new Paragraph({
        children: [new TextRun({ text, bold, size: 20, font: 'Calibri' })]
      })
    ]
  })
}

function makeDocFrame(title, children) {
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

async function main() {
  ensureDir('build')
  ensureDir('samples')
  ensureDir('samples/templates')

  fs.writeFileSync('build/icon.ico', buildAppIconIco())

  // Sample Academic Calendar PDF
  const calendarLines = [
    'ACADEMIC CALENDAR - ODD / EVEN SEMESTER 2025-26',
    'Department of Computer Engineering',
    'Commencement of Instruction: 2026-01-05 (Monday)',
    'Last Day of Instruction: 2026-04-24 (Friday)',
    'Working Days: Monday to Friday (Saturdays Off)',
    'Public Holidays:',
    '  2026-01-14 : Makar Sankranti',
    '  2026-01-26 : Republic Day',
    '  2026-02-19 : Chhatrapati Shivaji Maharaj Jayanti',
    '  2026-03-04 : Holi',
    '  2026-03-20 : Gudi Padwa',
    '  2026-04-03 : Good Friday',
    '  2026-04-14 : Dr. Ambedkar Jayanti',
    'Internal Assessment / Exam Dates (No regular lectures):',
    '  2026-02-23 to 2026-02-26 : Internal Assessment Test 1 (IA-1)',
    '  2026-04-06 to 2026-04-09 : Internal Assessment Test 2 (IA-2)'
  ]
  fs.writeFileSync('samples/04_sample_academic_calendar.pdf', buildTextPdf(calendarLines))

  // Sample Faculty Timetable PDF
  const timetableLines = [
    'FACULTY PERSONAL TIMETABLE (SEMESTER V - 2025-26)',
    'Faculty: Dr. A. Sharma | Department of Computer Engineering',
    'Day       09:00-10:00    10:00-11:00    11:15-12:15    14:00-16:00',
    'Monday    CSC501 (L)     Free           OS (L)         --',
    'Tuesday   Free           CSC501 (L)     Research       CSL501 Lab (Batch A)',
    'Wednesday AI (L)         Free           CSC501 (L)     --',
    'Thursday  Free           AI (L)         Free           CSL501 Lab (Batch B)',
    'Friday    CSC501 (T)     Mentoring      Department     --',
    'Course Legend: CSC501 - Database Management Systems (3L + 1T), CSL501 - DBMS Lab'
  ]
  fs.writeFileSync('samples/05_sample_faculty_timetable.pdf', buildTextPdf(timetableLines))

  // Sample Syllabus PDF (copy of 01_sample_syllabus_DBMS.txt lines)
  const syllabusLines = fs
    .readFileSync('samples/01_sample_syllabus_DBMS.txt', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 48)
  fs.writeFileSync('samples/01_sample_syllabus_DBMS.pdf', buildTextPdf(syllabusLines))

  // Generate sample .docx templates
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
    'PO12',
    'PSO1',
    'PSO2'
  ]

  const coursePlainDoc = makeDocFrame('Institutional Plain Course Plan Template', [
    new Paragraph({
      text: 'COURSE PLAN (PLAIN INSTITUTIONAL TEMPLATE)',
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('Course Code', true, 20),
            makeCell('', false, 30),
            makeCell('Academic Year', true, 20),
            makeCell('', false, 30)
          ]
        }),
        new TableRow({
          children: [
            makeCell('Course Title', true, 20),
            makeCell('', false, 30),
            makeCell('Semester', true, 20),
            makeCell('', false, 30)
          ]
        }),
        new TableRow({
          children: [
            makeCell('Program', true, 20),
            makeCell('', false, 30),
            makeCell('Department', true, 20),
            makeCell('', false, 30)
          ]
        })
      ]
    }),
    new Paragraph({ text: 'Course Objectives', heading: HeadingLevel.HEADING_2 }),
    new Paragraph({ text: 'To be filled.' }),
    new Paragraph({ text: 'Syllabus Units', heading: HeadingLevel.HEADING_2 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [makeCell('Unit', true), makeCell('Title', true), makeCell('Hours', true), makeCell('Topics', true)]
        }),
        new TableRow({ children: [makeCell(''), makeCell(''), makeCell(''), makeCell('')] })
      ]
    }),
    new Paragraph({ text: 'Course Outcomes', heading: HeadingLevel.HEADING_2 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [makeCell('CO Code', true), makeCell('Description', true), makeCell('Bloom Level', true), makeCell('Units', true)]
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
    new Paragraph({ text: 'To be filled.' })
  ])

  fs.writeFileSync(
    'samples/templates/Course_Plan_Plain_Template.docx',
    Buffer.from(await Packer.toArrayBuffer(coursePlainDoc))
  )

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
    '{{po12}}',
    '{{pso1}}',
    '{{pso2}}'
  ]

  const courseTagDoc = makeDocFrame('Course Plan Placeholder Template', [
    new Paragraph({
      text: 'COURSE PLAN (PLACEHOLDER TEMPLATE)',
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('Course Code', true, 20),
            makeCell('{{course_code}}', false, 30),
            makeCell('Academic Year', true, 20),
            makeCell('{{academic_year}}', false, 30)
          ]
        }),
        new TableRow({
          children: [
            makeCell('Course Title', true, 20),
            makeCell('{{course_title}}', false, 30),
            makeCell('Semester', true, 20),
            makeCell('{{semester}}', false, 30)
          ]
        })
      ]
    }),
    new Paragraph({ text: 'Course Objectives', heading: HeadingLevel.HEADING_2 }),
    new Paragraph({ text: '{{objectives_text}}' }),
    new Paragraph({ text: 'Course Outcomes', heading: HeadingLevel.HEADING_2 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [makeCell('CO', true), makeCell('Description', true), makeCell('Bloom', true), makeCell('Units', true)]
        }),
        new TableRow({
          children: [
            makeCell('{{#cos}}{{co_code}}'),
            makeCell('{{description}}'),
            makeCell('{{bloom_level}}'),
            makeCell('{{units}}{{/cos}}')
          ]
        })
      ]
    }),
    new Paragraph({ text: 'CO-PO-PSO Matrix', heading: HeadingLevel.HEADING_2 }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ children: poHeaders.map((h) => makeCell(h, true)) }),
        new TableRow({
          children: matrixTags.map((tag, idx) =>
            makeCell(
              idx === 0
                ? `{{#co_po_matrix}}${tag}`
                : idx === matrixTags.length - 1
                  ? `${tag}{{/co_po_matrix}}`
                  : tag
            )
          )
        })
      ]
    })
  ])

  fs.writeFileSync(
    'samples/templates/Course_Plan_Placeholder_Template.docx',
    Buffer.from(await Packer.toArrayBuffer(courseTagDoc))
  )

  const lectureDoc = makeDocFrame('Lecture Plan Placeholder Template', [
    new Paragraph({
      text: 'LECTURE PLAN (PLACEHOLDER TEMPLATE)',
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER
    }),
    new Paragraph({ text: 'Course: {{course_code}} - {{course_title}} | {{semester}} ({{academic_year}})' }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('No', true),
            makeCell('Date', true),
            makeCell('Day', true),
            makeCell('Unit', true),
            makeCell('Topic', true),
            makeCell('CO', true),
            makeCell('Method', true),
            makeCell('Reference', true)
          ]
        }),
        new TableRow({
          children: [
            makeCell('{{#lectures}}{{lecture_no}}'),
            makeCell('{{planned_date}}'),
            makeCell('{{day}}'),
            makeCell('{{unit_number}}'),
            makeCell('{{topic}}'),
            makeCell('{{co_code}}'),
            makeCell('{{teaching_method}}'),
            makeCell('{{reference}}{{/lectures}}')
          ]
        })
      ]
    })
  ])

  fs.writeFileSync(
    'samples/templates/Lecture_Plan_Placeholder_Template.docx',
    Buffer.from(await Packer.toArrayBuffer(lectureDoc))
  )

  const labDoc = makeDocFrame('Practical Plan Placeholder Template', [
    new Paragraph({
      text: 'PRACTICAL / LAB PLAN (PLACEHOLDER TEMPLATE)',
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER
    }),
    new Paragraph({ text: 'Course: {{course_code}} - {{course_title}} | {{semester}}' }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('Exp', true),
            makeCell('Week', true),
            makeCell('Title & Aim', true),
            makeCell('Tools', true),
            makeCell('Outcome', true),
            makeCell('COs', true)
          ]
        }),
        new TableRow({
          children: [
            makeCell('{{#experiments}}{{exp_no}}'),
            makeCell('{{planned_date}}'),
            makeCell('{{title}} - {{aim}}'),
            makeCell('{{tools_software}}'),
            makeCell('{{expected_outcome}}'),
            makeCell('{{co_codes}}{{/experiments}}')
          ]
        })
      ]
    })
  ])

  fs.writeFileSync(
    'samples/templates/Practical_Plan_Placeholder_Template.docx',
    Buffer.from(await Packer.toArrayBuffer(labDoc))
  )

  console.log('Generated icon.ico, sample PDFs, and sample .docx templates.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
