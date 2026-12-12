export interface LevelBandCutoffs {
  level3Min: number
  level2Min: number
  level1Min: number
}

export const DEFAULT_DIRECT_WEIGHT = 0.8
export const DEFAULT_INDIRECT_WEIGHT = 0.2

export const DEFAULT_ISA_THRESHOLD = 50
export const DEFAULT_ASSIGNMENT_THRESHOLD = 70

export const DEFAULT_ISA_BANDS: LevelBandCutoffs = {
  level3Min: 50,
  level2Min: 40,
  level1Min: 30
}

export const DEFAULT_ASSIGNMENT_BANDS: LevelBandCutoffs = {
  level3Min: 70,
  level2Min: 60,
  level1Min: 40
}

export const FIXED_SURVEY_BANDS: LevelBandCutoffs = {
  level3Min: 80,
  level2Min: 65,
  level1Min: 40
}

function roundOneDecimalCapped(value: number): number {
  const capped = Math.min(100, Math.max(0, value))
  return Math.round(capped * 10) / 10
}

/**
 * Scales attainment level cut-offs proportionally to a new threshold:
 *   new cut-off = old cut-off * (new threshold / old threshold)
 * Capped at 100 and rounded to 1 decimal place.
 */
export function scaleLevelBands(
  defaultThreshold: number,
  newThreshold: number,
  defaultBands: LevelBandCutoffs
): LevelBandCutoffs {
  if (!Number.isFinite(defaultThreshold) || defaultThreshold <= 0) {
    return { ...defaultBands }
  }
  if (!Number.isFinite(newThreshold) || newThreshold <= 0) {
    return { level3Min: 0, level2Min: 0, level1Min: 0 }
  }
  const ratio = newThreshold / defaultThreshold
  return {
    level3Min: roundOneDecimalCapped(defaultBands.level3Min * ratio),
    level2Min: roundOneDecimalCapped(defaultBands.level2Min * ratio),
    level1Min: roundOneDecimalCapped(defaultBands.level1Min * ratio)
  }
}
