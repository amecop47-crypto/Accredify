import {
  DEFAULT_MODIFIED_PIS,
  getCompetencyCodeForPi,
  getCompetencyForPi
} from '@shared/nba-outcomes-preset'
import type {
  CoPiCompetencyRow,
  CoPoMappingCell,
  CourseOutcome,
  POItem,
  PSOItem,
  PerformanceIndicator,
  SelectedPiRow
} from '@shared/types'

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'into',
  'using',
  'that',
  'this',
  'such',
  'will',
  'able',
  'students',
  'engineering',
  'problems',
  'problem',
  'solutions',
  'solution',
  'apply',
  'appropriate',
  'relevant',
  'complex',
  'based',
  'demonstrate',
  'ability',
  'competence'
])

export function normalizePiCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/^PI\s*/i, '')
    .replace(/^(PSO)\s+/i, '$1')
    .replace(/\s+/g, '')
}

function tokenizeKeywords(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t))
  return new Set(tokens)
}

export function extractPiCodesFromText(text: string, candidatePis: PerformanceIndicator[]): string[] {
  if (!text.trim() || candidatePis.length === 0) return []
  const byNorm = new Map<string, string>()
  for (const pi of candidatePis) {
    byNorm.set(normalizePiCode(pi.code), pi.code)
  }

  const found: string[] = []
  const matches = text.match(/\b(?:PSO\s*\d+\.\d+\.\d+|\d+\.\d+\.\d+)\b/gi) || []
  for (const raw of matches) {
    const canonical = byNorm.get(normalizePiCode(raw))
    if (canonical && !found.includes(canonical)) {
      found.push(canonical)
    }
  }
  return found
}

function scorePiMatch(
  queryTokens: Set<string>,
  pi: PerformanceIndicator,
  competencyStatement: string | null
): number {
  const targetTokens = tokenizeKeywords(
    `${pi.description} ${competencyStatement ?? ''}`
  )
  let score = 0
  for (const tok of queryTokens) {
    if (targetTokens.has(tok)) {
      score += 2
      continue
    }
    const prefix = tok.slice(0, Math.min(tok.length, 5))
    if (prefix.length >= 4) {
      for (const target of targetTokens) {
        if (target.startsWith(prefix)) {
          score += 1
          break
        }
      }
    }
  }
  return score
}

/**
 * Compares two PI codes naturally: numeric PIs (1.1.1 .. 11.3.3) before PSO PIs (PSO1.1.1 ..).
 */
export function comparePiCodes(a: string, b: string): number {
  const normA = normalizePiCode(a)
  const normB = normalizePiCode(b)
  const isPsoA = normA.startsWith('PSO')
  const isPsoB = normB.startsWith('PSO')
  if (isPsoA !== isPsoB) return isPsoA ? 1 : -1

  const partsA = normA.replace(/^PSO/, '').split('.').map(Number)
  const partsB = normB.replace(/^PSO/, '').split('.').map(Number)
  const len = Math.max(partsA.length, partsB.length)
  for (let i = 0; i < len; i++) {
    const va = Number.isFinite(partsA[i]) ? partsA[i] : 0
    const vb = Number.isFinite(partsB[i]) ? partsB[i] : 0
    if (va !== vb) return va - vb
  }
  return normA.localeCompare(normB)
}

export function buildEffectivePiLookup(
  piList: PerformanceIndicator[]
): Map<string, PerformanceIndicator> {
  const map = new Map<string, PerformanceIndicator>()
  for (const presetPi of DEFAULT_MODIFIED_PIS) {
    map.set(normalizePiCode(presetPi.code), presetPi)
  }
  for (const pi of piList) {
    map.set(normalizePiCode(pi.code), pi)
  }
  return map
}

export function enrichMappingsWithPis(params: {
  cos: Array<{ co_code: string; description: string; units_modules?: string[] }>
  mappings: CoPoMappingCell[]
  piList: PerformanceIndicator[]
  existingCoPiMap?: Record<string, string[]>
}): CoPoMappingCell[] {
  const { cos, mappings, piList, existingCoPiMap } = params
  const effectivePis = piList.length > 0 ? piList : [...DEFAULT_MODIFIED_PIS]
  const coLookup = new Map(cos.map((c) => [c.co_code.trim().toUpperCase(), c]))

  return mappings.map((cell) => {
    if (cell.level === 0) {
      return { ...cell, pi_codes: [] }
    }

    const normPo = cell.po_code.trim().toUpperCase()
    const candidates = effectivePis.filter(
      (pi) => pi.po_code.trim().toUpperCase() === normPo
    )
    if (candidates.length === 0) {
      return { ...cell, pi_codes: cell.pi_codes ?? [] }
    }

    const candidateByNorm = new Map(candidates.map((pi) => [normalizePiCode(pi.code), pi.code]))

    const filterValid = (rawList: string[] | undefined): string[] => {
      if (!rawList || rawList.length === 0) return []
      const out: string[] = []
      for (const raw of rawList) {
        const canonical = candidateByNorm.get(normalizePiCode(raw))
        if (canonical && !out.includes(canonical)) out.push(canonical)
      }
      return out
    }

    // 1. Respect explicit PI codes on the cell (from AI or manual edit)
    const directValid = filterValid(cell.pi_codes)
    if (directValid.length > 0) {
      return { ...cell, pi_codes: [...directValid].sort(comparePiCodes) }
    }

    // 2. Respect persisted CO-PO -> PI map from saved draft JSONB
    const savedValid = filterValid(existingCoPiMap?.[`${cell.co_code}::${cell.po_code}`])
    if (savedValid.length > 0) {
      return { ...cell, pi_codes: [...savedValid].sort(comparePiCodes) }
    }

    // 3. Extract any explicit PI codes referenced in the justification string
    const fromJustif = extractPiCodesFromText(cell.justification || '', candidates)
    if (fromJustif.length > 0) {
      return { ...cell, pi_codes: [...fromJustif].sort(comparePiCodes) }
    }

    // 4. Deterministic keyword/relevance fallback against supplied PO/PSO PIs
    const co = coLookup.get(cell.co_code.trim().toUpperCase())
    const queryTokens = tokenizeKeywords(
      `${co?.description || ''} ${cell.justification || ''} ${(co?.units_modules || []).join(' ')}`
    )

    const ranked = candidates
      .map((pi) => ({
        pi,
        score: scorePiMatch(
          queryTokens,
          pi,
          getCompetencyForPi(pi.code)?.statement ?? null
        )
      }))
      .sort((a, b) => b.score - a.score || comparePiCodes(a.pi.code, b.pi.code))

    const topPositive = ranked.filter((r) => r.score > 0).slice(0, 2)
    const chosen =
      topPositive.length > 0
        ? topPositive.map((r) => r.pi.code)
        : [ranked[0].pi.code]

    return {
      ...cell,
      pi_codes: chosen.sort(comparePiCodes)
    }
  })
}

export function extractCoPiMap(mappings: CoPoMappingCell[]): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const cell of mappings) {
    if (cell.level > 0 && cell.pi_codes && cell.pi_codes.length > 0) {
      out[`${cell.co_code}::${cell.po_code}`] = cell.pi_codes
    }
  }
  return out
}

export function applyCoPiMap(
  mappings: CoPoMappingCell[],
  coPiMap?: Record<string, string[]>
): CoPoMappingCell[] {
  if (!coPiMap) return mappings
  return mappings.map((cell) => {
    const saved = coPiMap[`${cell.co_code}::${cell.po_code}`]
    if (saved && saved.length > 0 && (!cell.pi_codes || cell.pi_codes.length === 0)) {
      return { ...cell, pi_codes: saved }
    }
    return cell
  })
}

export function buildSelectedPiRows(
  mappings: CoPoMappingCell[],
  piList: PerformanceIndicator[]
): SelectedPiRow[] {
  const lookup = buildEffectivePiLookup(piList)
  const usedByNorm = new Map<string, SelectedPiRow>()

  for (const cell of mappings) {
    if (cell.level <= 0 || !cell.pi_codes) continue
    for (const rawCode of cell.pi_codes) {
      const norm = normalizePiCode(rawCode)
      if (!norm || usedByNorm.has(norm)) continue
      const pi = lookup.get(norm)
      if (pi) {
        usedByNorm.set(norm, {
          code: pi.code,
          po_code: pi.po_code,
          description: pi.description
        })
      }
    }
  }

  return Array.from(usedByNorm.values()).sort((a, b) => comparePiCodes(a.code, b.code))
}

export function buildCoPiCompetencyRows(params: {
  cos: Array<{ co_code: string }>
  poList: POItem[]
  psoList: PSOItem[]
  mappings: CoPoMappingCell[]
  piList: PerformanceIndicator[]
}): CoPiCompetencyRow[] {
  const { cos, poList, psoList, mappings, piList } = params
  const lookup = buildEffectivePiLookup(piList)

  const coOrder = new Map(cos.map((c, i) => [c.co_code.trim().toUpperCase(), i]))
  const poOrder = new Map(
    [...poList, ...psoList].map((p, i) => [p.code.trim().toUpperCase(), i])
  )

  const activeCells = mappings
    .filter((m) => m.level > 0)
    .sort((a, b) => {
      const ca = coOrder.get(a.co_code.trim().toUpperCase()) ?? 999
      const cb = coOrder.get(b.co_code.trim().toUpperCase()) ?? 999
      if (ca !== cb) return ca - cb
      const pa = poOrder.get(a.po_code.trim().toUpperCase()) ?? 999
      const pb = poOrder.get(b.po_code.trim().toUpperCase()) ?? 999
      if (pa !== pb) return pa - pb
      return a.po_code.localeCompare(b.po_code)
    })

  return activeCells.map((cell) => {
    const sortedPiCodes = [...(cell.pi_codes ?? [])].sort(comparePiCodes)
    const competencyLines: string[] = []
    const seenCompCodes = new Set<string>()

    for (const piCode of sortedPiCodes) {
      const piObj = lookup.get(normalizePiCode(piCode))
      const resolvedCode = piObj?.code ?? piCode
      const compCode = getCompetencyCodeForPi(resolvedCode)
      if (seenCompCodes.has(compCode)) continue
      seenCompCodes.add(compCode)
      const comp = getCompetencyForPi(resolvedCode)
      if (comp) {
        competencyLines.push(`${comp.competencyCode} ${comp.statement}`)
      } else {
        competencyLines.push(compCode)
      }
    }

    return {
      co_code: cell.co_code,
      po_code: cell.po_code,
      competency: competencyLines.join('\n'),
      pi_codes_text: sortedPiCodes.join('\n'),
      pi_codes: sortedPiCodes
    }
  })
}
