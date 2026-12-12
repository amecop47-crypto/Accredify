import type { SupabaseClient } from '@supabase/supabase-js'
import { enrichMappingsWithPis } from '@/lib/co-pi-resolver'
import { DEFAULT_MODIFIED_PIS } from '@shared/nba-outcomes-preset'
import type {
  CoPoMappingCell,
  CourseOutcome,
  CourseRecord,
  ExtractedCourseDetails,
  PerformanceIndicator
} from '@shared/types'

export interface QpCoOption {
  co_code: string
  description: string
  units_modules?: string[]
}

export interface QpPiOption {
  pi_code: string
  po_code: string
  description: string
  linked_cos: string[]
}

export interface QpCoursePlanData {
  source: 'phase1_db' | 'uploaded_file'
  courseId?: string
  courseCode: string
  courseTitle: string
  collegeName: string
  department: string
  programSemester: string
  cos: QpCoOption[]
  pis: QpPiOption[]
  isaCoveredCos: Record<'1' | '2' | '3', string[]>
}

function extractIsaCoveredCos(
  details: ExtractedCourseDetails | undefined,
  cos: QpCoOption[]
): Record<'1' | '2' | '3', string[]> {
  const result: Record<'1' | '2' | '3', string[]> = { '1': [], '2': [], '3': [] }
  const tools = details?.assessment_tools || []
  if (tools.length === 0 || cos.length === 0) return result

  const coCodes = cos.map((c) => c.co_code)
  for (const tool of tools) {
    const label = `${tool.tool_name || ''} ${tool.units || ''}`.toUpperCase()
    const isaMatch = /\b(?:IT|ISA)\s*[-:]?\s*([123]|I{1,3})\b/.exec(label)
    if (!isaMatch) continue
    const token = isaMatch[1]
    const isaNum: '1' | '2' | '3' =
      token === '1' || token === 'I'
        ? '1'
        : token === '2' || token === 'II'
          ? '2'
          : '3'

    const matched = new Set<string>(result[isaNum])
    const coText = `${tool.co_codes || ''} ${tool.units || ''}`.toUpperCase()
    for (const coCode of coCodes) {
      if (coText.includes(coCode.toUpperCase())) {
        matched.add(coCode)
      }
    }
    // Also match unit/module numbers against co.units_modules
    const unitMatches = coText.match(/\b(?:UNIT|MODULE)\s*[-:]?\s*(\d+|[IVX]+)\b/gi) || []
    if (unitMatches.length > 0) {
      for (const co of cos) {
        const coUnits = (co.units_modules || []).map((u) => u.toUpperCase())
        for (const u of unitMatches) {
          if (coUnits.some((cu) => cu.includes(u.toUpperCase()) || u.toUpperCase().includes(cu))) {
            matched.add(co.co_code)
          }
        }
      }
    }
    result[isaNum] = Array.from(matched)
  }

  return result
}

/**
 * Loads the persisted Phase 1 Course Plan (COs, PIs, and CO-PI links) for a course from Supabase.
 */
export async function loadPhase1CoursePlan(
  supabase: SupabaseClient,
  course: CourseRecord
): Promise<QpCoursePlanData | null> {
  const [inputsRes, cosRes, mapRes] = await Promise.all([
    supabase.from('course_inputs').select('*').eq('course_id', course.id).maybeSingle(),
    supabase
      .from('course_outcomes')
      .select('*')
      .eq('course_id', course.id)
      .order('sort_order', { ascending: true }),
    supabase.from('co_po_mappings').select('*').eq('course_id', course.id)
  ])

  const details = (inputsRes.data?.extracted_details || {}) as ExtractedCourseDetails | undefined
  const dbCos = (cosRes.data || []) as CourseOutcome[]
  const dbMappings = (mapRes.data || []) as CoPoMappingCell[]
  const dbPis = (inputsRes.data?.performance_indicators || []) as PerformanceIndicator[]

  if (!course.course_plan_done && dbCos.length === 0) {
    return null
  }

  const cos: QpCoOption[] = dbCos.map((c) => ({
    co_code: c.co_code,
    description: c.description,
    units_modules: c.units_modules || []
  }))

  // Link PIs to COs from co_po_mappings.pi_codes, extracted_details.co_pi_map (keys are "CO::PO"),
  // and resolveCoPiMappings fallback when pi_codes weren't persisted directly on co_po_mappings.
  const piToCos = new Map<string, Set<string>>()
  const linkPiToCo = (piCode: string, coCode: string) => {
    const cleanPi = piCode.trim()
    const cleanCo = coCode.split('::')[0].trim()
    if (!cleanPi || !cleanCo) return
    if (!piToCos.has(cleanPi)) piToCos.set(cleanPi, new Set())
    piToCos.get(cleanPi)!.add(cleanCo)
  }

  const resolvedMappings =
    dbMappings.length > 0
      ? enrichMappingsWithPis({
          cos: dbCos,
          mappings: dbMappings,
          piList: dbPis,
          existingCoPiMap: details?.co_pi_map
        })
      : []

  for (const m of resolvedMappings) {
    if (m.level <= 0) continue
    for (const piCode of m.pi_codes || []) {
      linkPiToCo(piCode, m.co_code)
    }
  }
  if (details?.co_pi_map) {
    for (const [mapKey, piList] of Object.entries(details.co_pi_map)) {
      const cleanCo = mapKey.split('::')[0].trim()
      for (const piCode of piList || []) {
        linkPiToCo(piCode, cleanCo)
      }
    }
  }

  const piDescMap = new Map<string, PerformanceIndicator>()
  for (const pi of DEFAULT_MODIFIED_PIS) {
    piDescMap.set(pi.code.trim(), pi)
  }
  for (const pi of dbPis) {
    piDescMap.set(pi.code.trim(), pi)
  }

  const pis: QpPiOption[] = Array.from(piToCos.entries())
    .map(([piCode, coSet]) => {
      const info = piDescMap.get(piCode)
      const poFromCode = piCode.split('.')[0] ? `PO${piCode.split('.')[0]}` : ''
      return {
        pi_code: piCode,
        po_code: info?.po_code || poFromCode,
        description: info?.description || '',
        linked_cos: Array.from(coSet)
      }
    })
    .sort((a, b) => a.pi_code.localeCompare(b.pi_code, undefined, { numeric: true }))

  return {
    source: 'phase1_db',
    courseId: course.id,
    courseCode: details?.course_code || course.course_code,
    courseTitle: details?.course_title || course.course_title,
    collegeName: details?.institution_name || '',
    department: course.department || '',
    programSemester:
      details?.program_label ||
      [course.program, course.semester].filter(Boolean).join(' / '),
    cos,
    pis,
    isaCoveredCos: extractIsaCoveredCos(details, cos)
  }
}

/**
 * Fallback parser: extracts COs (code + description) and PIs (code + description + linked COs)
 * from an uploaded Course Plan (.docx / .pdf / .txt) text.
 */
export function parseCoursePlanFallbackText(rawText: string): QpCoursePlanData {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  let courseCode = ''
  let courseTitle = ''
  let collegeName = ''
  let department = ''
  let programSemester = ''

  for (const line of lines.slice(0, 40)) {
    if (!collegeName && /college\s+of\s+engineering|institute/i.test(line)) {
      collegeName = line
    }
    if (!department && /^department\s+of\s+/i.test(line)) {
      department = line.replace(/^department\s+of\s+/i, '').trim()
    }
    if (!programSemester && /^program\s*:/i.test(line)) {
      programSemester = line.replace(/^program\s*:/i, '').trim()
    }
    if (!courseCode && /^course\s+code\s*:/i.test(line)) {
      courseCode = line.replace(/^course\s+code\s*:/i, '').trim()
    }
    if (!courseTitle && /^course\s+(?:name|title)\s*:/i.test(line)) {
      const val = line.replace(/^course\s+(?:name|title)\s*:/i, '').trim()
      const m = val.match(/^(.*?)\s*[\[(]([A-Z]{2,5}[-\s]?\d{2,4})[\])]\s*$/i)
      if (m) {
        courseTitle = m[1].trim()
        courseCode = m[2].trim()
      } else {
        courseTitle = val
      }
    }
  }

  const cosMap = new Map<string, QpCoOption>()
  const piDescMap = new Map<string, string>()
  const piToCos = new Map<string, Set<string>>()

  // 1. Parse CO statements: e.g. "CMP304.1 Design..." or "CO1: ..."
  for (const line of lines) {
    const coMatch = /^((?:[A-Z]{2,5}[-\s]?\d{2,4}\.\d+)|(?:CO\s*\d+))[:.\s-]+(.{12,})$/i.exec(
      line
    )
    if (coMatch) {
      const code = coMatch[1].replace(/\s+/g, '')
      const desc = coMatch[2].trim()
      if (!cosMap.has(code) && !/^\d+\.\d+\.\d+/.test(code)) {
        cosMap.set(code, { co_code: code, description: desc })
      }
    }
  }

  // 2. Parse PI descriptions: e.g. "1.2.1 Apply laws of natural science..."
  for (const line of lines) {
    const piMatch = /^(\d+\.\d+\.\d+)\s+(.{8,})$/.exec(line)
    if (piMatch) {
      piDescMap.set(piMatch[1], piMatch[2].trim())
    }
  }

  // 3. Parse CO -> PI links from mapping lines mentioning a CO and one or more PI codes
  const coCodeRegex = /\b(?:[A-Z]{2,5}[-\s]?\d{2,4}\.\d+|CO\s*\d+)\b/gi
  const piCodeRegex = /\b\d+\.\d+\.\d+\b/g
  let currentCo = ''
  for (const line of lines) {
    const foundCos = line.match(coCodeRegex) || []
    const normalizedCos = Array.from(new Set(foundCos.map((c) => c.replace(/\s+/g, ''))))
    if (normalizedCos.length > 0) {
      currentCo = normalizedCos[normalizedCos.length - 1]
    }
    const foundPis = line.match(piCodeRegex) || []
    if (foundPis.length > 0) {
      const targetCos = normalizedCos.length > 0 ? normalizedCos : currentCo ? [currentCo] : []
      for (const pi of foundPis) {
        if (!piToCos.has(pi)) piToCos.set(pi, new Set())
        for (const co of targetCos) {
          piToCos.get(pi)!.add(co)
        }
      }
    }
  }

  // Include any PIs from piDescMap even if link wasn't on a separate row
  for (const piCode of piDescMap.keys()) {
    if (!piToCos.has(piCode)) {
      piToCos.set(piCode, new Set(Array.from(cosMap.keys()).slice(0, 1)))
    }
  }

  const pis: QpPiOption[] = Array.from(piToCos.entries())
    .map(([piCode, coSet]) => ({
      pi_code: piCode,
      po_code: piCode.split('.')[0] ? `PO${piCode.split('.')[0]}` : '',
      description: piDescMap.get(piCode) || '',
      linked_cos: Array.from(coSet)
    }))
    .sort((a, b) => a.pi_code.localeCompare(b.pi_code, undefined, { numeric: true }))

  return {
    source: 'uploaded_file',
    courseCode,
    courseTitle,
    collegeName,
    department,
    programSemester,
    cos: Array.from(cosMap.values()),
    pis,
    isaCoveredCos: { '1': [], '2': [], '3': [] }
  }
}
