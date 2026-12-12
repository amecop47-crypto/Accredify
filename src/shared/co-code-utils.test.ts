import { describe, expect, it } from 'vitest'
import {
  buildNextCoCode,
  formatCoCodeForCourse,
  normalizeAssessmentToolsCoText,
  normalizeCourseCodePrefix,
  normalizeCourseOutcomes,
  normalizeMappingsWithCourseCode,
  remapAssessmentToolsCoCodes,
  remapCoPiMapKeys,
  remapMappingsCoCodes,
  replaceGenericCoTokensInText,
  stripPiMentionsFromJustification
} from './co-code-utils'

describe('Course code CO normalization', () => {
  it('strips spaces and hyphens to build compact course code prefixes', () => {
    expect(normalizeCourseCodePrefix('CMP-304')).toBe('CMP304')
    expect(normalizeCourseCodePrefix('COM 102')).toBe('COM102')
    expect(normalizeCourseCodePrefix('csc501')).toBe('CSC501')
    expect(normalizeCourseCodePrefix('')).toBe('CO')
  })

  it('converts generic CO1/CO2 and hyphenated course CO variants into CMP304.1, CMP304.2', () => {
    expect(formatCoCodeForCourse('CMP-304', 'CO1', 0)).toBe('CMP304.1')
    expect(formatCoCodeForCourse('CMP-304', 'CO 2', 1)).toBe('CMP304.2')
    expect(formatCoCodeForCourse('CMP-304', 'CMP-304.3', 2)).toBe('CMP304.3')
    expect(formatCoCodeForCourse('CMP-304', 'cmp 304-4', 3)).toBe('CMP304.4')
    expect(formatCoCodeForCourse('CMP-304', '1', 0)).toBe('CMP304.1')
  })

  it('generates next sequential CO codes and remaps dependent matrices, CO-PI maps, and tools', () => {
    const rawCos = [
      { co_code: 'CO1', description: 'Explain concepts', bloom_level: 'L2: Understand', units_modules: ['Unit 1'] },
      { co_code: 'CO2', description: 'Apply algorithms', bloom_level: 'L3: Apply', units_modules: ['Unit 2'] }
    ]

    const { cos, renamedMap } = normalizeCourseOutcomes('CMP-304', rawCos)
    expect(cos.map((c) => c.co_code)).toEqual(['CMP304.1', 'CMP304.2'])
    expect(buildNextCoCode('CMP-304', cos)).toBe('CMP304.3')

    const remappedMatrix = remapMappingsCoCodes(
      [{ co_code: 'CO1', po_code: 'PO1', level: 3, justification: 'Solid math foundation', pi_codes: ['1.1.1'] }],
      renamedMap
    )
    expect(remappedMatrix[0].co_code).toBe('CMP304.1')

    const remappedPiMap = remapCoPiMapKeys({ 'CO2::PO3': ['3.1.1'] }, renamedMap)
    expect(remappedPiMap).toEqual({ 'CMP304.2::PO3': ['3.1.1'] })

    const remappedTools = remapAssessmentToolsCoCodes(
      [
        {
          tool_name: 'ISA 01',
          co_codes: 'CO1, CO2',
          units: '1, 2',
          dissemination_week: '10/08/2026',
          submission_week: 'NA'
        }
      ],
      renamedMap
    )
    expect(remappedTools?.[0].co_codes).toBe('CMP304.1, CMP304.2')

    expect(
      replaceGenericCoTokensInText(
        'CMP-302',
        'CO1 covers architecture while CO 2 analyzes multiplexing and CO-PO mapping'
      )
    ).toBe('CMP302.1 covers architecture while CMP302.2 analyzes multiplexing and CO-PO mapping')

    const normMappings = normalizeMappingsWithCourseCode('CMP-302', [
      { co_code: 'CO1', po_code: 'PO1', level: 3, justification: 'CO1 explains fundamentals' }
    ])
    expect(normMappings[0].co_code).toBe('CMP302.1')
    expect(normMappings[0].justification).toBe('CMP302.1 explains fundamentals')

    const normTools = normalizeAssessmentToolsCoText('CMP-302', [
      {
        tool_name: 'ISA 01 (CO1, CO2)',
        co_codes: 'CO1, CO2',
        units: '1,2',
        dissemination_week: '10/08/2026',
        submission_week: 'NA'
      }
    ])
    expect(normTools?.[0].co_codes).toBe('CMP302.1, CMP302.2')
    expect(normTools?.[0].tool_name).toBe('ISA 01 (CMP302.1, CMP302.2)')
  })

  it('strips explicit PI references of any PO or PSO from CO-PO justifications cleanly', () => {
    expect(
      stripPiMentionsFromJustification(
        'CMP304.1 applies discrete structures (PI 1.1.1, 1.4.1).'
      )
    ).toBe('CMP304.1 applies discrete structures.')

    expect(
      stripPiMentionsFromJustification(
        'Designs modular SQL schemas, supporting PI 3.1.2 and PSO1.2.1'
      )
    ).toBe('Designs modular SQL schemas')

    expect(
      stripPiMentionsFromJustification('Demonstrates teamwork; via Performance Indicators: 9.1.1, 9.2.1.')
    ).toBe('Demonstrates teamwork.')

    expect(
      stripPiMentionsFromJustification(
        'Builds system models (PSO 1.2.1, PSO1.2.2) and applies math (1.1.1, 1.4.1).'
      )
    ).toBe('Builds system models and applies math.')

    expect(
      stripPiMentionsFromJustification(
        'Solves problems aligned with PSO1.2.1 through 2.1.2 and 2.1.3.'
      )
    ).toBe('Solves problems.')
  })
})
