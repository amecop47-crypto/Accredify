import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { detectBloomLevelDeterministic } from './bloom-detector'
import { loadPhase1CoursePlan, parseCoursePlanFallbackText } from './course-plan-loader'

describe('detectBloomLevelDeterministic', () => {
  it('matches L1-L6 keywords case-insensitively', () => {
    expect(detectBloomLevelDeterministic('DEFINE heuristic search.').level).toBe('L1')
    expect(detectBloomLevelDeterministic('Explain the working of BFS.').level).toBe('L2')
    expect(detectBloomLevelDeterministic('Apply A* algorithm to find the path.').level).toBe('L3')
    expect(detectBloomLevelDeterministic('Differentiate between BFS and DFS.').level).toBe('L4')
    expect(detectBloomLevelDeterministic('Evaluate the performance of alpha-beta pruning.').level).toBe('L5')
    expect(detectBloomLevelDeterministic('Design an intelligent agent for vacuum world.').level).toBe('L6')
  })

  it('picks the highest Bloom level when multiple verbs from different levels appear', () => {
    const res = detectBloomLevelDeterministic(
      'Define informed search, apply A*, and compare it with greedy best-first search.'
    )
    expect(res.level).toBe('L4')
    expect(res.isAmbiguous).toBe(true)
    expect(res.matchedKeywords.length).toBeGreaterThanOrEqual(3)
    expect(res.reason).toContain('L4')
  })

  it('flags questions with no Bloom action verbs as needsAiReframe', () => {
    const res = detectBloomLevelDeterministic('Tell me about BFS and DFS')
    expect(res.level).toBeNull()
    expect(res.needsAiReframe).toBe(true)
    expect(res.matchedKeywords).toHaveLength(0)
  })
})

describe('parseCoursePlanFallbackText', () => {
  it('extracts COs and PIs linked to COs from uploaded Course Plan text', () => {
    const sample = `
      Course Code: CMP-304
      Course Title: Artificial Intelligence
      CO1: Understand intelligent agents and problem-solving strategies.
      CO2: Apply search algorithms to solve AI problems.
      1.2.1 Apply mathematical foundations to problem formulation. (CO1, CO2)
      2.1.2 Identify problem-solving requirements. CO2
    `
    const parsed = parseCoursePlanFallbackText(sample)
    expect(parsed.source).toBe('uploaded_file')
    expect(parsed.courseCode).toBe('CMP-304')
    expect(parsed.cos.map((c) => c.co_code)).toEqual(['CO1', 'CO2'])
    expect(parsed.pis).toHaveLength(2)
    expect(parsed.pis[0].pi_code).toBe('1.2.1')
    expect(parsed.pis[0].linked_cos).toEqual(['CO1', 'CO2'])
    expect(parsed.pis[1].pi_code).toBe('2.1.2')
    expect(parsed.pis[1].linked_cos).toEqual(['CO2'])
  })

  it('links PIs from co_pi_map keys formatted as CO::PO and falls back to resolveCoPiMappings', async () => {
    const fakeSupabase = {
      from: (table: string) => ({
        select: () => ({
          eq: () => {
            if (table === 'course_inputs') {
              return {
                maybeSingle: async () => ({
                  data: {
                    extracted_details: {
                      course_code: 'CMP-304',
                      course_title: 'Artificial Intelligence',
                      co_pi_map: {
                        'CMP304.2::PO1': ['1.2.1', '1.4.1']
                      }
                    },
                    performance_indicators: []
                  }
                })
              }
            }
            if (table === 'course_outcomes') {
              return {
                order: async () => ({
                  data: [
                    {
                      co_code: 'CMP304.2',
                      description: 'Construct AI solutions by applying CSP techniques.',
                      bloom_level: 'L3',
                      units_modules: ['Unit 2']
                    }
                  ]
                })
              }
            }
            return Promise.resolve({
              data: [
                {
                  co_code: 'CMP304.2',
                  po_code: 'PO1',
                  level: 3,
                  justification: 'Applies mathematical and algorithmic foundations.'
                }
              ]
            })
          }
        })
      })
    } as unknown as SupabaseClient

    const loaded = await loadPhase1CoursePlan(fakeSupabase, {
      id: 'c1',
      user_id: 'u1',
      course_code: 'CMP-304',
      course_title: 'Artificial Intelligence',
      semester: 'V',
      academic_year: '2026-27',
      program: 'B.E.',
      department: 'Computer Engineering',
      status: 'completed',
      course_plan_done: true,
      lecture_plan_done: false,
      practical_plan_done: false,
      course_plan_template_id: null,
      lecture_plan_template_id: null,
      practical_plan_template_id: null,
      created_at: '',
      updated_at: ''
    })

    expect(loaded).not.toBeNull()
    const linkedToCo2 = loaded!.pis.filter((p) => p.linked_cos.includes('CMP304.2'))
    expect(linkedToCo2.map((p) => p.pi_code)).toEqual(['1.2.1', '1.4.1'])
    expect(linkedToCo2[0].description.length).toBeGreaterThan(0)
  })
})
