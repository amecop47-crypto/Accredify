import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ASSIGNMENT_BANDS,
  DEFAULT_ASSIGNMENT_THRESHOLD,
  DEFAULT_ISA_BANDS,
  DEFAULT_ISA_THRESHOLD,
  scaleLevelBands
} from './thresholds'

describe('scaleLevelBands', () => {
  it('scales ISA bands from 50% to 60% as 60, 48, 36', () => {
    const result = scaleLevelBands(DEFAULT_ISA_THRESHOLD, 60, DEFAULT_ISA_BANDS)
    expect(result).toEqual({
      level3Min: 60,
      level2Min: 48,
      level1Min: 36
    })
  })

  it('scales Assignment bands from 70% to 75% as 75, 64.3, 42.9', () => {
    const result = scaleLevelBands(DEFAULT_ASSIGNMENT_THRESHOLD, 75, DEFAULT_ASSIGNMENT_BANDS)
    expect(result).toEqual({
      level3Min: 75,
      level2Min: 64.3,
      level1Min: 42.9
    })
  })

  it('caps any scaled cut-off above 100 at 100', () => {
    const isaCapped = scaleLevelBands(DEFAULT_ISA_THRESHOLD, 130, DEFAULT_ISA_BANDS)
    expect(isaCapped).toEqual({
      level3Min: 100,
      level2Min: 100,
      level1Min: 78
    })

    const assignCapped = scaleLevelBands(DEFAULT_ASSIGNMENT_THRESHOLD, 110, DEFAULT_ASSIGNMENT_BANDS)
    expect(assignCapped).toEqual({
      level3Min: 100,
      level2Min: 94.3,
      level1Min: 62.9
    })
  })
})
