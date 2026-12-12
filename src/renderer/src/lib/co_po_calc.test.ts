import { beforeEach, describe, expect, it } from 'vitest'
import {
  WK_PO_MAP,
  build_matrix,
  build_matrix_from_selections,
  clearCoPiCache,
  compute_column_average,
  compute_level,
  compute_level_from_pct,
  getCandidatePosForWks,
  loadPiCatalog
} from './co_po_calc'

describe('co_po_calc deterministic CO-PO matrix calculation', () => {
  beforeEach(() => {
    clearCoPiCache()
  })

  it('loads the 11-PO PI catalog with exact totals (PO1..PO3=12, PO4..PO11=9)', () => {
    const catalog = loadPiCatalog()
    expect(catalog.PO1.totalPis).toBe(12)
    expect(catalog.PO2.totalPis).toBe(12)
    expect(catalog.PO3.totalPis).toBe(12)
    for (const po of ['PO4', 'PO5', 'PO6', 'PO7', 'PO8', 'PO9', 'PO10', 'PO11']) {
      expect(catalog[po].totalPis).toBe(9)
    }
  })

  it('computes levels strictly from relevant PI percentage thresholds', () => {
    expect(compute_level(9, 12)).toBe(3) // 75% -> 3
    expect(compute_level(8, 12)).toBe(2) // 66.7% -> 2
    expect(compute_level(6, 12)).toBe(2) // 50% -> 2
    expect(compute_level(5, 12)).toBe(1) // 41.7% -> 1
    expect(compute_level(3, 9)).toBe(1) // 33.3% -> 1
    expect(compute_level(1, 12)).toBe('-') // 8.3% -> "-"
  })

  it('computes column averages ignoring "-" and rounding to 2 decimals', () => {
    expect(compute_column_average([1, 3, 2, 3])).toBe(2.25)
    expect(compute_column_average([1, 2, 2])).toBe(1.67)
    expect(compute_column_average(['-', '-'])).toBe('-')
  })

  it('computes WK union, discards unknown PI ids, caches per (CO text, PO set), and builds matrix', async () => {
    expect(WK_PO_MAP.WK1).toEqual(['PO1', 'PO2', 'PO6'])
    expect(getCandidatePosForWks(['WK1', 'WK6'])).toEqual(['PO1', 'PO2', 'PO5', 'PO6'])

    const catalog = loadPiCatalog()
    const po1Ids = Array.from(catalog.PO1.validPiIds)
    const po5Ids = Array.from(catalog.PO5.validPiIds)

    let llmCalls = 0
    const mockSelector = async () => {
      llmCalls++
      return {
        PO1: [...po1Ids.slice(0, 9), '99.9.9'], // 9 valid -> 75% -> 3; unknown discarded
        PO5: po5Ids.slice(0, 3), // 3 of 9 -> 33.3% -> 1
        PO6: [Array.from(catalog.PO6.validPiIds)[0]], // 1 of 9 -> 11.1% -> 1
        PO2: [], // 0 -> "-"
        PO9: ['9.1.1'] // Not a candidate PO -> discarded
      }
    }

    const res1 = await build_matrix({
      cos: [{ co_code: 'CMP304.1', description: 'Apply search algorithms to solve AI problems.' }],
      knowledgeProfile: ['WK1', 'WK6'],
      catalog,
      selectPisWithLlm: mockSelector
    })

    expect(llmCalls).toBe(1)
    expect(res1.levelsByCo['CMP304.1'].PO1).toBe(3)
    expect(res1.levelsByCo['CMP304.1'].PO5).toBe(1)
    expect(res1.levelsByCo['CMP304.1'].PO6).toBe(1)
    expect(res1.levelsByCo['CMP304.1'].PO2).toBe('-')
    expect(res1.piSelectionsByCo['CMP304.1'].PO1).toHaveLength(9)
    expect(res1.piSelectionsByCo['CMP304.1'].PO9).toBeUndefined()

    // Re-run with same (CO text, PO set) should hit cache without repeating LLM call
    const res2 = await build_matrix({
      cos: [{ co_code: 'CMP304.1', description: 'Apply search algorithms to solve AI problems.' }],
      knowledgeProfile: ['WK6', 'WK1'],
      catalog,
      selectPisWithLlm: mockSelector
    })
    expect(llmCalls).toBe(1)
    expect(res2.averages.PO1).toBe(3)
  })

  it('loads PSO1/PSO2 into PI catalog and evaluates extraOutcomes in build_matrix', async () => {
    const catalog = loadPiCatalog()
    expect(catalog.PSO1.totalPis).toBe(3)
    expect(catalog.PSO2.totalPis).toBe(3)
    expect(catalog.PSO3).toBeUndefined()
    expect(catalog.PSO4).toBeUndefined()

    const res = await build_matrix({
      cos: [{ co_code: 'CMP304.1', description: 'Design scalable AI software systems.' }],
      knowledgeProfile: ['WK1', 'WK5'],
      extraOutcomes: ['PO8', 'PSO1', 'PSO2'],
      catalog,
      selectPisWithLlm: async () => ({
        PO1: ['1.1.1', '1.2.1'], // 2/12 = 16.7% -> 1
        PSO1: ['PSO1.1.1', 'PSO1.1.2'], // 2/3 = 66.7% -> 2
        PSO2: ['PSO2.1.1'] // 1/3 = 33.3% -> 1
      })
    })

    expect(res.candidatePos).toContain('PSO1')
    expect(res.candidatePos).toContain('PSO2')
    expect(res.candidatePos).toContain('PO8')
    expect(res.levelsByCo['CMP304.1'].PSO1).toBe(2)
    expect(res.levelsByCo['CMP304.1'].PSO2).toBe(1)
    expect(res.averages.PSO1).toBe(2)
    expect(res.averages.PSO2).toBe(1)
  })
  it('computes levels strictly from unrounded percentage boundaries (9.99, 10, 49.99, 50, 70, 70.01, 100)', () => {
    expect(compute_level_from_pct(9.99)).toBe('-')
    expect(compute_level_from_pct(10)).toBe(1)
    expect(compute_level_from_pct(49.99)).toBe(1)
    expect(compute_level_from_pct(50)).toBe(2)
    expect(compute_level_from_pct(70)).toBe(2)
    expect(compute_level_from_pct(70.01)).toBe(3)
    expect(compute_level_from_pct(100)).toBe(3)
  })

  it('passes PART D regression test for CMP-304 Artificial Intelligence (11 POs, 2 PSOs)', () => {
    const catalog = loadPiCatalog()
    const cos = [
      { co_code: 'CMP304.1', description: 'Apply suitable search methods...' },
      { co_code: 'CMP304.2', description: 'Construct AI solutions...' },
      { co_code: 'CMP304.3', description: 'Demonstrate concepts of expert systems...' },
      { co_code: 'CMP304.4', description: 'Illustrate no-code/low-code AI systems...' }
    ]
    const selectedPisByCo = {
      'CMP304.1': {
        PO1: ['1.1.1', '1.1.2', '1.3.1', '1.3.2', '1.4.1', '1.4.3'],
        PO2: ['2.1.1', '2.1.2', '2.1.3', '2.3.1', '2.3.2', '2.3.3'],
        PO5: ['5.1.1', '5.1.2'],
        PSO1: ['PSO1.1.1', 'PSO1.1.2', 'PSO1.1.3']
      },
      'CMP304.2': {
        PO1: ['1.1.1', '1.1.2', '1.3.1', '1.3.2', '1.3.3', '1.4.1', '1.4.2', '1.4.3'],
        PO2: ['2.1.1', '2.1.2', '2.1.3', '2.3.1', '2.3.2', '2.3.3', '2.4.1'],
        PO3: ['3.1.1', '3.1.3', '3.2.1', '3.2.3', '3.3.1', '3.3.2'],
        PO5: ['5.1.1', '5.1.3', '5.2.1'],
        PSO1: ['PSO1.1.1', 'PSO1.1.2', 'PSO1.1.3'],
        PSO2: ['PSO2.1.3']
      },
      'CMP304.3': {
        PO1: ['1.1.1', '1.1.2', '1.3.1', '1.4.1', '1.4.2', '1.4.3'],
        PO2: ['2.1.2', '2.1.3', '2.3.1', '2.3.2', '2.4.1', '2.4.2'],
        PO3: ['3.1.1', '3.1.2', '3.3.1', '3.3.2'],
        PO5: ['5.1.2', '5.1.3', '5.3.1', '5.3.2'],
        PSO1: ['PSO1.1.1', 'PSO1.1.3'],
        PSO2: ['PSO2.1.3']
      },
      'CMP304.4': {
        PO1: ['1.2.3', '1.3.1', '1.4.1', '1.4.2'],
        PO5: ['5.1.1', '5.1.2', '5.1.3', '5.2.1', '5.2.2', '5.3.2'],
        PO11: ['11.1.2', '11.2.1', '11.2.2', '11.2.3', '11.3.2'],
        PSO2: ['PSO2.1.1', 'PSO2.1.3']
      }
    }

    const res = build_matrix_from_selections({
      cos,
      selectedPisByCo,
      catalog
    })

    const cols = ['PO1', 'PO2', 'PO3', 'PO5', 'PO11', 'PSO1', 'PSO2']
    const row = (co: string) => cols.map((c) => res.levelsByCo[co][c])

    expect(row('CMP304.1')).toEqual([2, 2, '-', 1, '-', 3, '-'])
    expect(row('CMP304.2')).toEqual([2, 2, 2, 1, '-', 3, 1])
    expect(row('CMP304.3')).toEqual([2, 2, 1, 1, '-', 2, 1])
    expect(row('CMP304.4')).toEqual([1, '-', '-', 2, 2, '-', 2])

    expect(cols.map((c) => res.averages[c])).toEqual([
      1.75, 2, 1.5, 1.25, 2, 2.67, 1.33
    ])
  })
})
