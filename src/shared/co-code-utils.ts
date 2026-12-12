import type { AssessmentToolRow, CoPoMappingCell, CourseOutcome } from './types'

/**
 * Strips spaces and hyphens from a course code to build the standard CO prefix.
 * Examples: "CMP-304" -> "CMP304", "COM 102" -> "COM102", "CSC501" -> "CSC501".
 */
export function normalizeCourseCodePrefix(courseCode: string): string {
  const cleaned = courseCode.trim().replace(/[\s-]+/g, '').toUpperCase()
  return cleaned || 'CO'
}

/**
 * Converts a CO identifier (such as "CO1", "CO 2", "CMP-304.1", "1") into "<COMPACT_COURSE_CODE>.<N>"
 * when derived from CO numbering or variant forms of the course's own code.
 */
export function formatCoCodeForCourse(
  courseCode: string,
  rawCoCode: string | undefined | null,
  fallbackIndex = 0
): string {
  const prefix = normalizeCourseCodePrefix(courseCode)
  const fallbackNumber = Math.max(1, fallbackIndex + 1)
  const raw = (rawCoCode ?? '').trim()

  if (!raw) {
    return `${prefix}.${fallbackNumber}`
  }

  // Generic CO patterns: "CO1", "CO 1", "CO-1", "CO.1", "LCO1", "Lab CO 2", "1"
  const genericMatch = raw.match(/^(?:(?:LAB\s*)?L?CO[\s._-]*|#?)(\d+)$/i)
  if (genericMatch) {
    return `${prefix}.${Number(genericMatch[1])}`
  }

  // Exact or hyphen/space variant of this course code: e.g. "CMP-304.1", "cmp 304-2", "CMP304 1"
  const strippedRaw = raw.replace(/[\s-]+/g, '').toUpperCase()
  if (prefix !== 'CO' && strippedRaw.startsWith(prefix)) {
    const remainder = strippedRaw.slice(prefix.length).replace(/^[.:_-]+/, '')
    if (/^\d+$/.test(remainder)) {
      return `${prefix}.${Number(remainder)}`
    }
  }

  return raw
}

/**
 * Computes the next sequential CO code for manual "+ Add CO" actions.
 */
export function buildNextCoCode(
  courseCode: string,
  existingCos: Array<{ co_code: string }>
): string {
  const prefix = normalizeCourseCodePrefix(courseCode)
  let maxNum = existingCos.length
  const prefixRe = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.(\\d+)$`, 'i')
  for (const co of existingCos) {
    const match = co.co_code.trim().match(prefixRe) || co.co_code.trim().match(/(\d+)$/)
    if (match) {
      const n = Number(match[1])
      if (Number.isFinite(n) && n > maxNum) maxNum = n
    }
  }
  return `${prefix}.${maxNum + 1}`
}

/**
 * Normalizes an array of Course Outcomes to "<PREFIX>.<N>" and returns a lookup map
 * of any renamed old codes so matrices, CO-PI maps, and assessment tools stay aligned.
 */
export function normalizeCourseOutcomes(
  courseCode: string,
  cos: CourseOutcome[]
): { cos: CourseOutcome[]; renamedMap: Map<string, string> } {
  const renamedMap = new Map<string, string>()
  const nextCos = cos.map((co, idx) => {
    const oldCode = co.co_code.trim()
    const nextCode = formatCoCodeForCourse(courseCode, oldCode, idx)
    if (oldCode && oldCode !== nextCode) {
      renamedMap.set(oldCode, nextCode)
      renamedMap.set(oldCode.toUpperCase(), nextCode)
    }
    return {
      ...co,
      co_code: nextCode
    }
  })
  return { cos: nextCos, renamedMap }
}

/**
 * Rewrites old CO references inside CO-PO mappings when CO codes are normalized.
 */
export function remapMappingsCoCodes(
  mappings: CoPoMappingCell[],
  renamedMap: Map<string, string>
): CoPoMappingCell[] {
  if (renamedMap.size === 0) return mappings
  return mappings.map((cell) => {
    const nextCo = renamedMap.get(cell.co_code) ?? renamedMap.get(cell.co_code.toUpperCase())
    return nextCo ? { ...cell, co_code: nextCo } : cell
  })
}

/**
 * Rewrites old CO references inside co_pi_map ("oldCo::poCode" -> "newCo::poCode").
 */
export function remapCoPiMapKeys(
  coPiMap: Record<string, string[]> | undefined,
  renamedMap: Map<string, string>
): Record<string, string[]> | undefined {
  if (!coPiMap || renamedMap.size === 0) return coPiMap
  const out: Record<string, string[]> = {}
  for (const [key, pis] of Object.entries(coPiMap)) {
    const [coCode, poCode] = key.split('::')
    if (!poCode) {
      out[key] = pis
      continue
    }
    const nextCo = renamedMap.get(coCode) ?? renamedMap.get(coCode.toUpperCase()) ?? coCode
    out[`${nextCo}::${poCode}`] = pis
  }
  return out
}

/**
 * Rewrites whole-token old CO references inside AssessmentToolRow.co_codes strings.
 */
export function remapAssessmentToolsCoCodes(
  tools: AssessmentToolRow[] | undefined,
  renamedMap: Map<string, string>
): AssessmentToolRow[] | undefined {
  if (!tools || renamedMap.size === 0) return tools
  return tools.map((tool) => {
    let updated = tool.co_codes
    for (const [oldCode, nextCode] of renamedMap.entries()) {
      if (oldCode !== oldCode.toUpperCase()) continue
      const escaped = oldCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      updated = updated.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), nextCode)
    }
    return { ...tool, co_codes: updated }
  })
}

/**
 * Replaces any standalone generic CO tokens (e.g., "CO1", "CO 2", "CO-3") or hyphenated course CO tokens
 * (e.g., "CMP-302.1") inside arbitrary document text with "<COMPACT_COURSE_CODE>.<NUMBER>".
 */
export function replaceGenericCoTokensInText(courseCode: string, text: string): string {
  if (!text) return text
  const prefix = normalizeCourseCodePrefix(courseCode)
  if (prefix === 'CO') return text

  let out = text.replace(/\bCO[\s-]?(\d+)\b/gi, `${prefix}.$1`)

  const parts = courseCode
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (parts.length > 0) {
    const joinedPattern = parts.join('[\\s-]*')
    const variantRe = new RegExp(`\\b${joinedPattern}[\\s._-]+(\\d+)\\b`, 'gi')
    out = out.replace(variantRe, `${prefix}.$1`)
  }
  return out
}

/**
 * Normalizes AssessmentToolRow entries by rewriting both renamed COs and generic CO1/CO2 tokens.
 */
export function normalizeAssessmentToolsCoText(
  courseCode: string,
  tools: AssessmentToolRow[] | undefined,
  renamedMap?: Map<string, string>
): AssessmentToolRow[] | undefined {
  if (!tools) return tools
  const remapped = renamedMap ? remapAssessmentToolsCoCodes(tools, renamedMap) : tools
  return (remapped ?? []).map((tool) => ({
    ...tool,
    tool_name: replaceGenericCoTokensInText(courseCode, tool.tool_name),
    co_codes: replaceGenericCoTokensInText(courseCode, tool.co_codes)
  }))
}

/**
 * Removes all Performance Indicator (PI) citations of any PO or PSO (e.g. "(PI 1.1.1)",
 * "(1.1.1, 1.4.1)", "PIs: 2.1.2, PSO1.2.1", "supporting PI 1.4.1", "via PSO 1.2.1")
 * from CO-PO/PSO justification text while preserving CO codes and normal prose.
 */
export function stripPiMentionsFromJustification(text: string): string {
  if (!text || !text.trim()) return ''

  const hadTerminalPeriod = /\.\s*$/.test(text.trim())
  const piCodeGroup =
    '(?:PSO\\s*[-.]?\\s*\\d+\\.\\d+(?:\\.\\d+)?|(?:1[01]|[1-9])\\.\\d+\\.\\d+)'
  const piLabelGroup = '(?:Performance\\s+Indicators?|PIs?)'
  const piListPattern = `${piCodeGroup}(?:\\s*(?:,|;|/|&|\\band\\b|\\bor\\b)\\s*(?:${piLabelGroup}[\\s:.-]*)?${piCodeGroup})*`
  const piLeadVerb =
    '(?:supporting|addressing|covering|demonstrating|achieving|reflecting|aligning\\s+(?:to|with)|aligned\\s+(?:to|with)|mapped\\s+(?:to|via|with)|related\\s+to|via|through|using|per|under|including|such\\s+as|for|in|by)'

  let out = text
    // 1. Parenthetical/bracketed PI citations with or without the word "PI"
    .replace(
      new RegExp(
        `\\s*[\\(\\[]\\s*(?:(?:${piLeadVerb})\\s+)?(?:${piLabelGroup}\\b[^\\)\\]]*|${piListPattern})\\s*[\\)\\]]`,
        'gi'
      ),
      ''
    )
    // 2. Clauses with PI label + code list
    .replace(
      new RegExp(
        `\\s*(?:[,;—–-]\\s*|\\b${piLeadVerb}\\s+)?\\b${piLabelGroup}\\b[\\s:#.-]*${piListPattern}?`,
        'gi'
      ),
      ''
    )
    // 3. Bare PO/PSO PI code tokens anywhere (e.g. "1.1.1", "PSO1.2.1", "PSO 1.2")
    .replace(
      new RegExp(
        `\\s*(?:[,;—–/&-]\\s*|\\b(?:${piLeadVerb}|and|or)\\s+)?${piListPattern}`,
        'gi'
      ),
      ''
    )

  // Clean orphaned prepositions/conjunctions right before punctuation or end of sentence
  for (let pass = 0; pass < 3; pass++) {
    out = out
      .replace(/\(\s*[,;:.&-]*\s*\)/g, '')
      .replace(/\[\s*[,;:.&-]*\s*\]/g, '')
      .replace(
        /\s*(?:[,;—–-])?\s*\b(?:supporting|addressing|covering|demonstrating|achieving|reflecting|aligning|aligned|mapped|related|via|through|using|per|under|including|such\s+as|and|or|to|with|of|for|by|in)\s*(?=[.,;:]|$)/gi,
        ''
      )
  }

  out = out
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/([,;:])\s*([.,;:])/g, '$2')
    .replace(/^[\s,.;:-]+|[\s,;:-]+$/g, '')
    .trim()

  if (out && hadTerminalPeriod && !/[.!?]$/.test(out)) {
    out += '.'
  }
  return out
}

/**
 * Normalizes mappings by rewriting co_code and replacing CO1/CO2 mentions inside justifications.
 */
export function normalizeMappingsWithCourseCode(
  courseCode: string,
  mappings: CoPoMappingCell[],
  renamedMap?: Map<string, string>
): CoPoMappingCell[] {
  const step1 = renamedMap ? remapMappingsCoCodes(mappings, renamedMap) : mappings
  return step1.map((cell) => ({
    ...cell,
    co_code: formatCoCodeForCourse(courseCode, cell.co_code),
    justification: replaceGenericCoTokensInText(courseCode, cell.justification)
  }))
}
