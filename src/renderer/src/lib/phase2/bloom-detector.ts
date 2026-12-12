export type BloomLevelCode = 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6'

export interface BloomLevelDefinition {
  code: BloomLevelCode
  name: string
  keywords: string[]
}

/**
 * Editable configuration table for Bloom's Taxonomy L1-L6 action-verb keywords.
 */
export const BLOOM_KEYWORD_CONFIG: BloomLevelDefinition[] = [
  {
    code: 'L1',
    name: 'Remember',
    keywords: ['define', 'list', 'state', 'name', 'identify', 'recall', 'write down', 'what is']
  },
  {
    code: 'L2',
    name: 'Understand',
    keywords: [
      'explain',
      'describe',
      'discuss',
      'summarize',
      'illustrate',
      'classify',
      'interpret',
      'give an example'
    ]
  },
  {
    code: 'L3',
    name: 'Apply',
    keywords: [
      'apply',
      'solve',
      'compute',
      'calculate',
      'find',
      'show',
      'demonstrate',
      'use',
      'construct',
      'trace',
      'derive',
      'implement'
    ]
  },
  {
    code: 'L4',
    name: 'Analyze',
    keywords: [
      'analyze',
      'compare',
      'contrast',
      'differentiate',
      'distinguish',
      'examine',
      'test whether',
      'determine whether',
      'justify why'
    ]
  },
  {
    code: 'L5',
    name: 'Evaluate',
    keywords: ['evaluate', 'assess', 'critique', 'judge', 'recommend', 'defend']
  },
  {
    code: 'L6',
    name: 'Create',
    keywords: ['design', 'develop', 'formulate', 'propose', 'create', 'build']
  }
]

export interface MatchedBloomKeyword {
  level: BloomLevelCode
  levelName: string
  keyword: string
}

export interface BloomDetectionResult {
  level: BloomLevelCode | null
  matchedKeywords: MatchedBloomKeyword[]
  reason: string
  isAmbiguous: boolean
  needsAiReframe: boolean
}

const LEVEL_RANK: Record<BloomLevelCode, number> = {
  L1: 1,
  L2: 2,
  L3: 3,
  L4: 4,
  L5: 5,
  L6: 6
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Matches Bloom's action-verb keywords case-insensitively across the question text (including sub-parts).
 * Runs in plain code (no AI call). Picks the highest matched level when multiple verbs appear.
 */
export function detectBloomLevelDeterministic(
  questionText: string,
  config: BloomLevelDefinition[] = BLOOM_KEYWORD_CONFIG
): BloomDetectionResult {
  const normalized = questionText.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!normalized) {
    return {
      level: null,
      matchedKeywords: [],
      reason: 'Question text is empty.',
      isAmbiguous: false,
      needsAiReframe: true
    }
  }

  const matchedKeywords: MatchedBloomKeyword[] = []
  for (const def of config) {
    for (const kw of def.keywords) {
      const pattern = new RegExp(`\\b${escapeRegExp(kw)}\\b`, 'i')
      if (pattern.test(normalized)) {
        matchedKeywords.push({
          level: def.code,
          levelName: def.name,
          keyword: kw
        })
      }
    }
  }

  if (matchedKeywords.length === 0) {
    return {
      level: null,
      matchedKeywords: [],
      reason: 'No Bloom action-verb keyword matched; AI check/reframe needed.',
      isAmbiguous: false,
      needsAiReframe: true
    }
  }

  // Pick the highest level required by the overall question
  let best = matchedKeywords[0]
  for (const m of matchedKeywords) {
    if (LEVEL_RANK[m.level] > LEVEL_RANK[best.level]) {
      best = m
    }
  }

  const distinctLevels = Array.from(new Set(matchedKeywords.map((m) => m.level)))
  const highestKeywords = matchedKeywords
    .filter((m) => m.level === best.level)
    .map((m) => `"${m.keyword}"`)
    .join(', ')

  const weakOnly =
    matchedKeywords.length === 1 &&
    (matchedKeywords[0].keyword === 'use' || matchedKeywords[0].keyword === 'show')

  const isAmbiguous = weakOnly || distinctLevels.length >= 3

  const reason =
    distinctLevels.length > 1
      ? `Matched verbs across ${distinctLevels.join(', ')}; assigned highest required level ${best.level} (${best.levelName}) from ${highestKeywords}.`
      : `Matched ${highestKeywords} (${best.level} ${best.levelName}).`

  return {
    level: best.level,
    matchedKeywords,
    reason,
    isAmbiguous,
    needsAiReframe: false
  }
}
