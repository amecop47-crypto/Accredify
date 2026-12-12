import {
  DEFAULT_MODIFIED_PIS,
  OUTCOME_COMPETENCY_TITLES,
  getCompetencyCodeForPi
} from '@shared/nba-outcomes-preset'
import type { CoPoMappingCell, CourseOutcome, PerformanceIndicator } from '@shared/types'

export const WK_PO_MAP: Readonly<Record<string, readonly string[]>> = {
  WK1: ['PO1', 'PO2', 'PO6'],
  WK2: ['PO1', 'PO2', 'PO5'],
  WK3: ['PO1', 'PO2'],
  WK4: ['PO1', 'PO2'],
  WK5: ['PO3', 'PO6'],
  WK6: ['PO5'],
  WK7: ['PO6'],
  WK8: ['PO4', 'PO11'],
  WK9: ['PO7']
}

export const ALL_WK_CODES = Object.keys(WK_PO_MAP)

export const PO_PI_TOTALS: Readonly<Record<string, number>> = {
  PO1: 12,
  PO2: 12,
  PO3: 12,
  PO4: 9,
  PO5: 9,
  PO6: 9,
  PO7: 9,
  PO8: 9,
  PO9: 9,
  PO10: 9,
  PO11: 9
}

export interface PiCatalogEntry {
  id: string
  description: string
}

export interface CompetencyCatalogEntry {
  code: string
  statement: string
  pis: PiCatalogEntry[]
}

export interface PoCatalogEntry {
  poCode: string
  totalPis: number
  competencies: CompetencyCatalogEntry[]
  validPiIds: Set<string>
}

export type PiCatalog = Record<string, PoCatalogEntry>

const MEMORY_CACHE = new Map<string, Record<string, string[]>>()
const STORAGE_CACHE_KEY = 'accredify_co_pi_calc_cache_v7'

function makeCacheKey(coText: string, candidatePos: readonly string[], coContext?: string): string {
  const normText = coText.trim().replace(/\s+/g, ' ').toLowerCase()
  const normCtx = (coContext ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
  const normPos = [...candidatePos].map((p) => p.trim().toUpperCase()).sort().join(',')
  return normCtx ? `${normPos}::${normText}::${normCtx}` : `${normPos}::${normText}`
}

function readStorageCache(): Record<string, Record<string, string[]>> {
  try {
    if (typeof globalThis.localStorage === 'undefined') return {}
    const raw = globalThis.localStorage.getItem(STORAGE_CACHE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, Record<string, string[]>>) : {}
  } catch {
    return {}
  }
}

function writeStorageCache(key: string, value: Record<string, string[]>): void {
  try {
    if (typeof globalThis.localStorage === 'undefined') return
    const existing = readStorageCache()
    existing[key] = value
    globalThis.localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(existing))
  } catch {
    // Ignore storage quota or SSR errors
  }
}

export function clearCoPiCache(): void {
  MEMORY_CACHE.clear()
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.removeItem(STORAGE_CACHE_KEY)
    }
  } catch {
    // Ignore
  }
}

/**
 * Loads the PI catalog grouped by PO -> competency -> PI ids.
 */
export function loadPiCatalog(pis: readonly PerformanceIndicator[] = DEFAULT_MODIFIED_PIS): PiCatalog {
  const catalog: PiCatalog = {}

  for (const pi of pis) {
    const poCode = pi.po_code.trim().toUpperCase()
    if (!/^(PO|PSO)\d+$/i.test(poCode)) continue

    if (!catalog[poCode]) {
      catalog[poCode] = {
        poCode,
        totalPis: 0,
        competencies: [],
        validPiIds: new Set<string>()
      }
    }

    const compCode = getCompetencyCodeForPi(pi.code)
    let comp = catalog[poCode].competencies.find((c) => c.code === compCode)
    if (!comp) {
      comp = {
        code: compCode,
        statement: OUTCOME_COMPETENCY_TITLES[compCode] ?? '',
        pis: []
      }
      catalog[poCode].competencies.push(comp)
    }

    if (!catalog[poCode].validPiIds.has(pi.code)) {
      catalog[poCode].validPiIds.add(pi.code)
      comp.pis.push({ id: pi.code, description: pi.description })
    }
  }

  for (const entry of Object.values(catalog)) {
    entry.totalPis = entry.validPiIds.size
  }

  return catalog
}

/**
 * Computes candidate POs for a course as the union of WK->PO mappings.
 */
export function getCandidatePosForWks(wks: readonly string[]): string[] {
  const set = new Set<string>()
  for (const raw of wks) {
    const key = raw.trim().toUpperCase()
    const mapped = WK_PO_MAP[key]
    if (mapped) {
      for (const po of mapped) set.add(po)
    }
  }
  return Array.from(set).sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')))
}

/**
 * Deterministic level calculation from unrounded percentage.
 */
export function compute_level_from_pct(pct: number): 1 | 2 | 3 | '-' {
  if (!Number.isFinite(pct) || pct < 10) return '-'
  if (pct > 70) return 3
  if (pct >= 50) return 2
  return 1
}

/**
 * Deterministic level calculation from relevant PI count and PO total PIs.
 */
export function compute_level(relevantCount: number, totalPis: number): 1 | 2 | 3 | '-' {
  if (totalPis <= 0 || relevantCount <= 0) return '-'
  const pct = (relevantCount / totalPis) * 100
  return compute_level_from_pct(pct)
}

/**
 * Computes the column average ignoring "-" cells, rounded to 2 decimals.
 */
export function compute_column_average(cells: ReadonlyArray<number | '-'>): number | '-' {
  const numeric = cells.filter((c): c is number => typeof c === 'number' && Number.isFinite(c) && c > 0)
  if (numeric.length === 0) return '-'
  const mean = numeric.reduce((sum, n) => sum + n, 0) / numeric.length
  return Number(mean.toFixed(2))
}

export type CoPiSelectorFn = (params: {
  coText: string
  coContext?: string
  candidateCatalog: Array<{
    poCode: string
    competencies: CompetencyCatalogEntry[]
  }>
}) => Promise<Record<string, string[]>>

/**
 * Resolves relevant PI IDs per candidate PO/PSO for a single CO, using a cache keyed by (CO text, PO/PSO set, context).
 */
export async function relevant_pis_for_co(params: {
  coText: string
  coContext?: string
  candidatePos: readonly string[]
  catalog: PiCatalog
  selectPisWithLlm: CoPiSelectorFn
}): Promise<Record<string, string[]>> {
  const { coText, coContext, candidatePos, catalog, selectPisWithLlm } = params
  const validCandidatePos = candidatePos.filter((po) => Boolean(catalog[po]))
  if (validCandidatePos.length === 0) return {}

  const cacheKey = makeCacheKey(coText, validCandidatePos, coContext)
  const memHit = MEMORY_CACHE.get(cacheKey)
  if (memHit) return memHit

  const diskCache = readStorageCache()
  if (diskCache[cacheKey]) {
    MEMORY_CACHE.set(cacheKey, diskCache[cacheKey])
    return diskCache[cacheKey]
  }

  const candidateCatalog = validCandidatePos.map((poCode) => ({
    poCode,
    competencies: catalog[poCode].competencies
  }))

  const rawSelection = await selectPisWithLlm({ coText, coContext, candidateCatalog })
  const sanitized: Record<string, string[]> = {}

  for (const poCode of validCandidatePos) {
    const validIds = catalog[poCode].validPiIds
    const rawList = Array.isArray(rawSelection?.[poCode]) ? rawSelection[poCode] : []
    const uniqueValid = Array.from(
      new Set(rawList.map((id) => String(id).trim()).filter((id) => validIds.has(id)))
    )
    sanitized[poCode] = uniqueValid
  }

  MEMORY_CACHE.set(cacheKey, sanitized)
  writeStorageCache(cacheKey, sanitized)
  return sanitized
}

export interface CalculationRow {
  co_code: string
  po_code: string
  pi_codes: string[]
  n: number
  total: number
  pct: number
  level: 1 | 2 | 3
}

export interface BuiltMatrixResult {
  candidatePos: string[]
  piSelectionsByCo: Record<string, Record<string, string[]>>
  levelsByCo: Record<string, Record<string, 1 | 2 | 3 | '-'>>
  percentagesByCo: Record<string, Record<string, number | null>>
  averages: Record<string, number | '-'>
  calculations: CalculationRow[]
  mappings: CoPoMappingCell[]
}

function sortOutcomeCodes(codes: Iterable<string>): string[] {
  return Array.from(new Set(codes)).sort((a, b) => {
    const aIsPso = /^PSO/i.test(a)
    const bIsPso = /^PSO/i.test(b)
    if (aIsPso !== bIsPso) return aIsPso ? 1 : -1
    return Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, ''))
  })
}

/**
 * Pure deterministic matrix builder from stored/confirmed PI selections.
 */
export function build_matrix_from_selections(params: {
  cos: ReadonlyArray<Pick<CourseOutcome, 'co_code' | 'description'>>
  selectedPisByCo: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>
  catalog?: PiCatalog
  outcomeCodes?: readonly string[]
  justificationsByCo?: Readonly<Record<string, Readonly<Record<string, string>>>>
}): BuiltMatrixResult {
  const catalog = params.catalog ?? loadPiCatalog()
  const candidatePos = sortOutcomeCodes(
    params.outcomeCodes && params.outcomeCodes.length > 0
      ? params.outcomeCodes.map((c) => c.trim().toUpperCase()).filter((c) => Boolean(catalog[c]))
      : Object.keys(catalog)
  )
  const piSelectionsByCo: Record<string, Record<string, string[]>> = {}
  const levelsByCo: Record<string, Record<string, 1 | 2 | 3 | '-'>> = {}
  const percentagesByCo: Record<string, Record<string, number | null>> = {}
  const calculations: CalculationRow[] = []
  const mappings: CoPoMappingCell[] = []

  for (const co of params.cos) {
    const rawSelected = params.selectedPisByCo[co.co_code] ?? {}
    const selectedByPo: Record<string, string[]> = {}
    levelsByCo[co.co_code] = {}
    percentagesByCo[co.co_code] = {}

    for (const poCode of candidatePos) {
      const validSet = catalog[poCode]?.validPiIds
      const distinctValid = Array.from(
        new Set((rawSelected[poCode] ?? []).map((id) => id.trim()).filter((id) => validSet?.has(id)))
      )
      selectedByPo[poCode] = distinctValid

      const totalPis = catalog[poCode]?.totalPis ?? 0
      const pct = totalPis > 0 && distinctValid.length > 0 ? (distinctValid.length / totalPis) * 100 : null
      const level = compute_level(distinctValid.length, totalPis)
      levelsByCo[co.co_code][poCode] = level
      percentagesByCo[co.co_code][poCode] = pct !== null ? Number(pct.toFixed(1)) : null

      if (level !== '-' && pct !== null) {
        const customJustif = params.justificationsByCo?.[co.co_code]?.[poCode]?.trim()
        const compStatements = Array.from(
          new Set(
            distinctValid
              .map((id) => OUTCOME_COMPETENCY_TITLES[getCompetencyCodeForPi(id)])
              .filter(Boolean)
          )
        )
        const justification =
          customJustif ||
          (compStatements.length > 0
            ? `${co.co_code} addresses ${compStatements.slice(0, 2).join('; ')}`
            : `${co.co_code} maps to ${poCode} via ${distinctValid.length} of ${totalPis} performance indicators.`)

        calculations.push({
          co_code: co.co_code,
          po_code: poCode,
          pi_codes: distinctValid,
          n: distinctValid.length,
          total: totalPis,
          pct: Number(pct.toFixed(1)),
          level
        })

        mappings.push({
          co_code: co.co_code,
          po_code: poCode,
          level,
          pi_codes: distinctValid,
          justification
        })
      }
    }
    piSelectionsByCo[co.co_code] = selectedByPo
  }

  const averages: Record<string, number | '-'> = {}
  for (const poCode of candidatePos) {
    const columnCells = params.cos.map((co) => levelsByCo[co.co_code]?.[poCode] ?? '-')
    averages[poCode] = compute_column_average(columnCells)
  }

  return {
    candidatePos,
    piSelectionsByCo,
    levelsByCo,
    percentagesByCo,
    averages,
    calculations,
    mappings
  }
}

/**
 * Builds the deterministic CO-PO-PSO matrix from COs, WK Knowledge Profile, extra outcomes (e.g. PSOs), PI catalog, and per-CO PI selection.
 */
export async function build_matrix(params: {
  cos: ReadonlyArray<Pick<CourseOutcome, 'co_code' | 'description'> & { coContext?: string }>
  knowledgeProfile: readonly string[]
  extraOutcomes?: readonly string[]
  catalog?: PiCatalog
  selectPisWithLlm: CoPiSelectorFn
}): Promise<BuiltMatrixResult> {
  const catalog = params.catalog ?? loadPiCatalog()
  const wkPos = getCandidatePosForWks(params.knowledgeProfile)
  const extra = (params.extraOutcomes ?? [])
    .map((code) => code.trim().toUpperCase())
    .filter((code) => Boolean(catalog[code]))
  const candidatePos = sortOutcomeCodes([...wkPos, ...extra])
  const selectedPisByCo: Record<string, Record<string, string[]>> = {}

  for (const co of params.cos) {
    selectedPisByCo[co.co_code] = await relevant_pis_for_co({
      coText: co.description,
      coContext: co.coContext,
      candidatePos,
      catalog,
      selectPisWithLlm: params.selectPisWithLlm
    })
  }

  return build_matrix_from_selections({
    cos: params.cos,
    selectedPisByCo,
    catalog,
    outcomeCodes: candidatePos
  })
}
