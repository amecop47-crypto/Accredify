import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  buildGeminiCandidateModels,
  callGemini,
  generateValidatedJson,
  LlmHttpError
} from './llm'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

function geminiSuccessResponse(text: string): Response {
  return jsonResponse({
    candidates: [{ content: { parts: [{ text }] } }]
  })
}

describe('Gemini retry and model failover', () => {
  it('normalizes deprecated Gemini models and deduplicates candidates', () => {
    const candidates = buildGeminiCandidateModels('gemini-2.5-flash')
    expect(candidates[0]).toBe('gemini-3.8-flash')
    expect(candidates).toContain('gemini-3.5-flash-lite')
    expect(candidates).toContain('gemini-3.6-flash')
    expect(new Set(candidates).size).toBe(candidates.length)
  })

  it('retries primary once on 503 then fails over cleanly to fallback model', async () => {
    const calledUrls: string[] = []
    const sleepCalls: number[] = []
    let usedModel = ''

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input)
      calledUrls.push(url)

      if (url.includes('models/gemini-3.8-flash:generateContent')) {
        return jsonResponse(
          { error: { code: 503, message: 'High demand', status: 'UNAVAILABLE' } },
          503
        )
      }
      if (url.includes('models/gemini-3.5-flash-lite:generateContent')) {
        return geminiSuccessResponse('{"ok":true}')
      }
      return jsonResponse({ error: 'unexpected model' }, 500)
    }

    const result = await generateValidatedJson(
      { provider: 'gemini', model: 'gemini-3.8-flash' },
      'sys',
      'user',
      z.object({ ok: z.boolean() }),
      {
        apiKey: 'test-key',
        fetchFn: mockFetch,
        sleepFn: async (ms) => {
          sleepCalls.push(ms)
        },
        onModelUsed: (m) => {
          usedModel = m
        }
      }
    )

    expect(result).toEqual({ ok: true })
    expect(usedModel).toBe('gemini-3.5-flash-lite')
    expect(calledUrls.filter((u) => u.includes('gemini-3.8-flash')).length).toBe(2)
    expect(calledUrls.filter((u) => u.includes('gemini-3.5-flash-lite')).length).toBe(1)
    expect(sleepCalls).toEqual([900, 200])
  })

  it('discovers live generateContent flash models when static candidates return 503', async () => {
    const calledModels: string[] = []

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input)
      if (url.includes('/v1beta/models?')) {
        return jsonResponse({
          models: [
            { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/gemini-3.8-flash-tts', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.7-flash-exp', supportedGenerationMethods: ['generateContent'] }
          ]
        })
      }

      const match = url.match(/models\/([^:]+):generateContent/)
      const model = match?.[1] ?? ''
      calledModels.push(model)
      if (model === 'gemini-3.7-flash-exp') {
        return geminiSuccessResponse('{"recovered":true}')
      }
      return jsonResponse({ error: { code: 503, status: 'UNAVAILABLE' } }, 503)
    }

    const text = await callGemini('gemini-3.8-flash', 'sys', 'user', {
      apiKey: 'test-key',
      fetchFn: mockFetch,
      sleepFn: async () => {}
    })

    expect(text).toBe('{"recovered":true}')
    expect(calledModels).toContain('gemini-3.7-flash-exp')
    expect(calledModels).not.toContain('gemini-3.8-flash-tts')
  })

  it('fails immediately without retrying fallbacks on invalid API key', async () => {
    let calls = 0
    const mockFetch: typeof fetch = async () => {
      calls++
      return jsonResponse(
        { error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } },
        400
      )
    }

    await expect(
      callGemini('gemini-3.8-flash', 'sys', 'user', {
        apiKey: 'bad-key',
        fetchFn: mockFetch,
        sleepFn: async () => {}
      })
    ).rejects.toMatchObject({ name: 'LlmHttpError', status: 400 })
    expect(calls).toBe(1)
  })

  it('preserves 503 status when all attempted Gemini models stay overloaded', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input)
      if (url.includes('/v1beta/models?')) {
        return jsonResponse({ models: [] })
      }
      return jsonResponse(
        { error: { code: 503, message: 'Temporary spike in demand', status: 'UNAVAILABLE' } },
        503
      )
    }

    let caught: unknown
    try {
      await callGemini('gemini-3.8-flash', 'sys', 'user', {
        apiKey: 'test-key',
        fetchFn: mockFetch,
        sleepFn: async () => {}
      })
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(LlmHttpError)
    expect((caught as LlmHttpError).status).toBe(503)
    expect((caught as LlmHttpError).message).toContain('high demand across attempted models')
  })
})
