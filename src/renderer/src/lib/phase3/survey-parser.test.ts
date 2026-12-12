import { describe, expect, it } from 'vitest'
import {
  computeSurveyCoSummaries,
  detectSurveyCoColumnMap,
  findInvalidSurveyValues,
  parseCsvSurveyText
} from './survey-parser'

describe('survey-parser', () => {
  const csv = [
    'Timestamp,"Roll No","How well can you apply search algorithms? (CO1)","How well can you design CSP solutions?"',
    '2026-10-01,101,Strongly Agree,Agree',
    '2026-10-01,102,Agree,Disagree',
    '2026-10-01,103,Maybe,Strongly Agree'
  ].join('\n')

  it('parses Google Forms CSV, detects CO columns, and flags invalid values', () => {
    const parsed = parseCsvSurveyText(csv, 'survey.csv')
    expect(parsed.headers).toHaveLength(4)
    expect(parsed.rows).toHaveLength(3)

    const colMap = detectSurveyCoColumnMap(parsed.headers, parsed.rows, ['CMP304.1', 'CMP304.2'])
    expect(colMap).toEqual({
      2: 'CMP304.1',
      3: 'CMP304.2'
    })

    const invalid = findInvalidSurveyValues(parsed, colMap)
    expect(invalid).toHaveLength(1)
    expect(invalid[0]).toMatchObject({
      rowIndex: 2,
      colIndex: 2,
      coCode: 'CMP304.1',
      value: 'Maybe'
    })

    const summaries = computeSurveyCoSummaries(parsed, colMap, ['CMP304.1', 'CMP304.2'])
    expect(summaries['CMP304.1'].respondents).toBe(2)
    expect(summaries['CMP304.1'].agreePct).toBe(100)
    expect(summaries['CMP304.2'].respondents).toBe(3)
    expect(summaries['CMP304.2'].agreePct).toBe(66.7)
  })
})
