import { describe, expect, it } from 'vitest'
import {
  applyCoPiMap,
  buildCoPiCompetencyRows,
  buildSelectedPiRows,
  enrichMappingsWithPis,
  extractCoPiMap
} from './co-pi-resolver'
import { buildDefaultOutcomesSeed, getCompetencyForPi } from '@shared/nba-outcomes-preset'

describe('CO-PI & Competency resolution', () => {
  const seed = buildDefaultOutcomesSeed()
  const cos = [
    {
      co_code: 'CMP100.1',
      description:
        'Explain algorithms, different data types, functions, arrays, strings, structures, unions and file handling in C programming.',
      bloom_level: 'L2: Understand',
      units_modules: ['Unit 1', 'Unit 2']
    },
    {
      co_code: 'CMP100.2',
      description: 'Develop algorithmic solutions to simple computational problems.',
      bloom_level: 'L3: Apply',
      units_modules: ['Unit 2']
    }
  ]

  it('resolves non-null Competency statements for every single built-in PO & PSO PI', () => {
    for (const pi of seed.piList) {
      const comp = getCompetencyForPi(pi.code)
      expect(comp).not.toBeNull()
      expect(comp!.statement.trim().length).toBeGreaterThan(15)
    }
    expect(getCompetencyForPi('3.4.3')?.statement).toContain('carbon')
    expect(getCompetencyForPi('PSO1.1.1')?.statement).toContain('software and hardware systems')
  })

  it('resolves PIs from AI pi_codes, justification text citations, or deterministic keyword fallback', () => {
    const rawMappings = [
      {
        co_code: 'CMP100.1',
        po_code: 'PO1',
        level: 3 as const,
        justification: 'Direct mapping',
        pi_codes: ['1.4.1', '1.1.1']
      },
      {
        co_code: 'CMP100.1',
        po_code: 'PO2',
        level: 2 as const,
        justification: 'Relates to formulating engineering problems (PI 2.1.2, 2.1.3).'
      },
      {
        co_code: 'CMP100.2',
        po_code: 'PSO1',
        level: 2 as const,
        justification: 'Develops algorithmic software solutions using C.'
      },
      {
        co_code: 'CMP100.2',
        po_code: 'PO5',
        level: 0 as const,
        justification: ''
      }
    ]

    const enriched = enrichMappingsWithPis({
      cos,
      mappings: rawMappings,
      piList: seed.piList
    })

    expect(enriched[0].pi_codes).toEqual(['1.1.1', '1.4.1'])
    expect(enriched[1].pi_codes).toEqual(['2.1.2', '2.1.3'])
    expect(enriched[2].pi_codes?.length).toBeGreaterThanOrEqual(1)
    expect(enriched[2].pi_codes?.[0]).toMatch(/^PSO1\.1\./)
    expect(enriched[3].pi_codes).toEqual([])

    const selectedRows = buildSelectedPiRows(enriched, seed.piList)
    expect(selectedRows.map((r) => r.code)).toContain('1.1.1')
    expect(selectedRows.map((r) => r.code)).toContain('2.1.2')
    expect(selectedRows.map((r) => r.code)).toContain(enriched[2].pi_codes![0])

    const compRows = buildCoPiCompetencyRows({
      cos,
      poList: seed.poList,
      psoList: seed.psoList,
      mappings: enriched,
      piList: seed.piList
    })
    expect(compRows).toHaveLength(3)
    expect(compRows[0].competency).toContain('1.1 Demonstrate competence')
    expect(compRows[0].competency).toContain('1.4 Demonstrate competence')
    expect(compRows[0].pi_codes_text).toBe('1.1.1\n1.4.1')
  })

  it('serializes and restores co_pi_map without losing custom PI selections', () => {
    const initial = [
      {
        co_code: 'CMP100.1',
        po_code: 'PO1',
        level: 3 as const,
        justification: 'Applies fundamentals',
        pi_codes: ['1.1.1', '1.3.1']
      }
    ]
    const serialized = extractCoPiMap(initial)
    expect(serialized).toEqual({ 'CMP100.1::PO1': ['1.1.1', '1.3.1'] })

    const reloadedFromDb = [
      {
        co_code: 'CMP100.1',
        po_code: 'PO1',
        level: 3 as const,
        justification: 'Applies fundamentals'
      }
    ]
    const restored = applyCoPiMap(reloadedFromDb, serialized)
    expect(restored[0].pi_codes).toEqual(['1.1.1', '1.3.1'])
  })
})
