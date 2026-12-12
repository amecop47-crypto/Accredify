import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MODIFIED_PIS,
  DEFAULT_MODIFIED_POS,
  DEFAULT_MODIFIED_PSOS,
  buildDefaultOutcomesSeed,
  groupOutcomeIndicators,
  isUsingStandardOutcomePreset,
  withOutcomeDefaults
} from './nba-outcomes-preset'

describe('Built-in Modified 11 POs, 2 PSOs & Performance Indicators preset', () => {
  it('contains exact Revised 11 POs (no PO12) and 2 PSOs', () => {
    expect(DEFAULT_MODIFIED_POS).toHaveLength(11)
    expect(DEFAULT_MODIFIED_POS.map((p) => p.code)).toEqual([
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
      'PO11'
    ])
    for (const po of DEFAULT_MODIFIED_POS) {
      expect(po.title.trim().length).toBeGreaterThan(0)
      expect(po.description.trim().length).toBeGreaterThan(20)
    }

    expect(DEFAULT_MODIFIED_PSOS).toHaveLength(2)
    expect(DEFAULT_MODIFIED_PSOS.map((p) => p.code)).toEqual(['PSO1', 'PSO2'])
    for (const pso of DEFAULT_MODIFIED_PSOS) {
      expect(pso.description.trim().length).toBeGreaterThan(20)
    }
  })

  it('contains all 114 valid Performance Indicators linked cleanly to PO1..PO11 and PSO1..PSO2', () => {
    expect(DEFAULT_MODIFIED_PIS).toHaveLength(114)

    const validOutcomeCodes = new Set([
      ...DEFAULT_MODIFIED_POS.map((p) => p.code),
      ...DEFAULT_MODIFIED_PSOS.map((p) => p.code)
    ])
    const uniquePiCodes = new Set<string>()
    const countsByOutcome = new Map<string, number>()

    for (const pi of DEFAULT_MODIFIED_PIS) {
      expect(validOutcomeCodes.has(pi.po_code)).toBe(true)
      expect(pi.description.trim().length).toBeGreaterThan(10)
      expect(uniquePiCodes.has(pi.code)).toBe(false)
      uniquePiCodes.add(pi.code)
      countsByOutcome.set(pi.po_code, (countsByOutcome.get(pi.po_code) ?? 0) + 1)
    }

    // Blank 1.4.4 in source PDF must remain omitted
    expect(uniquePiCodes.has('1.4.4')).toBe(false)

    expect(countsByOutcome.get('PO1')).toBe(12)
    expect(countsByOutcome.get('PO2')).toBe(12)
    expect(countsByOutcome.get('PO3')).toBe(12)
    for (const poCode of ['PO4', 'PO5', 'PO6', 'PO7', 'PO8', 'PO9', 'PO10', 'PO11']) {
      expect(countsByOutcome.get(poCode)).toBe(9)
    }
    expect(countsByOutcome.get('PSO1')).toBe(3)
    expect(countsByOutcome.get('PSO2')).toBe(3)
  })

  it('returns fresh isolated clones from buildDefaultOutcomesSeed', () => {
    const first = buildDefaultOutcomesSeed()
    const second = buildDefaultOutcomesSeed()
    first.poList[0].description = 'Modified'
    first.piList[0].description = 'Modified PI'
    expect(second.poList[0].description).not.toBe('Modified')
    expect(second.piList[0].description).not.toBe('Modified PI')
  })

  it('auto-populates missing outcomes and preserves customized course outcomes', () => {
    const emptyResolved = withOutcomeDefaults({})
    expect(emptyResolved.seededOutcomes).toBe(true)
    expect(emptyResolved.seededPis).toBe(true)
    expect(emptyResolved.poList).toHaveLength(11)
    expect(emptyResolved.psoList).toHaveLength(2)
    expect(emptyResolved.piList).toHaveLength(114)

    const customPo = [{ code: 'PO1', title: 'Custom', description: 'Custom description' }]
    const customResolved = withOutcomeDefaults({
      poList: customPo,
      psoList: [],
      piList: [{ code: '1.1', po_code: 'PO1', description: 'Custom PI' }]
    })
    expect(customResolved.seededOutcomes).toBe(false)
    expect(customResolved.seededPis).toBe(false)
    expect(customResolved.poList).toEqual(customPo)
    expect(customResolved.piList).toHaveLength(1)
  })

  it('detects standard preset vs customized state and groups competencies accurately', () => {
    const seed = buildDefaultOutcomesSeed()
    expect(isUsingStandardOutcomePreset(seed.poList, seed.psoList, seed.piList)).toBe(true)

    const editedPos = seed.poList.map((p, i) => (i === 0 ? { ...p, title: 'Custom Title' } : p))
    expect(isUsingStandardOutcomePreset(editedPos, seed.psoList, seed.piList)).toBe(false)

    const po1Groups = groupOutcomeIndicators('PO1', seed.piList)
    expect(po1Groups.map((g) => g.competencyCode)).toEqual(['1.1', '1.2', '1.3', '1.4'])
    expect(po1Groups.reduce((sum, g) => sum + g.indicators.length, 0)).toBe(12)

    const pso1Groups = groupOutcomeIndicators('PSO1', seed.piList)
    expect(pso1Groups).toHaveLength(1)
    expect(pso1Groups[0].competencyCode).toBe('PSO1.1')
    expect(pso1Groups[0].competencyTitle).toContain('reliable and scalable software and hardware systems')
    expect(pso1Groups[0].indicators.map((i) => i.item.code)).toEqual([
      'PSO1.1.1',
      'PSO1.1.2',
      'PSO1.1.3'
    ])
  })
})
