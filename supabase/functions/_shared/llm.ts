import type { z } from 'npm:zod@3.24.2'

export type LlmProvider = 'gemini' | 'openai' | 'anthropic'

export interface LlmConfig {
  provider: LlmProvider
  model: string
}

export interface LlmImageInput {
  base64: string
  mimeType: string
}

export class SchemaValidationError extends Error {
  details: unknown
  constructor(message: string, details: unknown) {
    super(message)
    this.name = 'SchemaValidationError'
    this.details = details
  }
}

export class LlmHttpError extends Error {
  status: number
  constructor(message: string, status = 502) {
    super(message)
    this.name = 'LlmHttpError'
    this.status = status
  }
}

export interface GeminiRuntimeDeps {
  apiKey?: string
  fetchFn?: typeof fetch
  sleepFn?: (ms: number) => Promise<void>
  timeoutMs?: number
  onModelUsed?: (model: string) => void
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim()
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim()
  }
  return trimmed
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash'

export const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-4-hydrogen',
  'gemini-4-neon',
  DEFAULT_GEMINI_MODEL
] as const

export const LEGACY_GEMINI_MODEL_ALIASES: Record<string, string> = {
  'gemini-2.5-flash': DEFAULT_GEMINI_MODEL,
  'gemini-2.5-pro': DEFAULT_GEMINI_MODEL,
  'gemini-2.0-flash': DEFAULT_GEMINI_MODEL,
  'gemini-1.5-flash': DEFAULT_GEMINI_MODEL,
  'gemini-1.5-pro': DEFAULT_GEMINI_MODEL
}

const TRANSIENT_GEMINI_STATUSES = new Set([408, 429, 500, 502, 503, 504])
const FAILOVER_GEMINI_STATUSES = new Set([404, 408, 429, 500, 502, 503, 504])
const EXCLUDED_DISCOVERY_MODEL_RE =
  /(embedding|aqa|imagen|veo|lyria|tts|audio|image|robotics|computer-use|live|gemma)/i

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function getEnvVar(name: string): string | undefined {
  const denoEnv = (globalThis as { Deno?: { env?: { get(key: string): string | undefined } } }).Deno?.env
  if (denoEnv) {
    return denoEnv.get(name)?.trim()
  }
  return undefined
}

export function buildGeminiCandidateModels(requestedModel: string): string[] {
  const trimmed = requestedModel.trim()
  const primary = LEGACY_GEMINI_MODEL_ALIASES[trimmed] || trimmed || DEFAULT_GEMINI_MODEL
  const seen = new Set<string>()
  const ordered: string[] = []

  for (const candidate of [primary, ...GEMINI_FALLBACK_MODELS]) {
    if (candidate && !seen.has(candidate)) {
      seen.add(candidate)
      ordered.push(candidate)
    }
  }
  return ordered
}

function isFatalGeminiAuthOrKeyError(status: number, errText: string): boolean {
  if (status === 401 || status === 403) return true
  if (status === 400) {
    return /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|invalid api key/i.test(errText)
  }
  return false
}

async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchFn(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function callGeminiOnce(
  model: string,
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  images?: LlmImageInput[]
): Promise<Response> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`

  const parts: Array<Record<string, unknown>> = [{ text: userPrompt }]
  for (const img of images ?? []) {
    if (img?.base64) {
      parts.push({
        inlineData: {
          mimeType: img.mimeType || 'image/jpeg',
          data: img.base64
        }
      })
    }
  }

  return fetchWithTimeout(
    fetchFn,
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }]
        },
        contents: [
          {
            role: 'user',
            parts
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      })
    },
    timeoutMs
  )
}

async function discoverLiveGeminiModels(
  apiKey: string,
  exclude: Set<string>,
  fetchFn: typeof fetch
): Promise<string[]> {
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    const resp = await fetchWithTimeout(fetchFn, endpoint, { method: 'GET' }, 8000)
    if (!resp.ok) return []

    const json = (await resp.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>
    }
    const candidates = (json.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, '').trim())
      .filter(
        (id) =>
          id.startsWith('gemini-') &&
          !exclude.has(id) &&
          !EXCLUDED_DISCOVERY_MODEL_RE.test(id)
      )

    candidates.sort((a, b) => {
      const rank = (id: string) =>
        /(flash|hydrogen|neon)/i.test(id) ? 0 : /(argon|pro|carbon)/i.test(id) ? 1 : 2
      return rank(a) - rank(b)
    })

    return candidates.slice(0, 3)
  } catch {
    return []
  }
}

export async function callGemini(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  deps: GeminiRuntimeDeps = {},
  images?: LlmImageInput[]
): Promise<string> {
  const apiKey = (deps.apiKey ?? getEnvVar('GEMINI_API_KEY'))?.trim()
  if (!apiKey) {
    throw new LlmHttpError('GEMINI_API_KEY secret is not configured in Supabase Edge Functions.', 500)
  }

  const fetchFn = deps.fetchFn ?? fetch
  const sleepFn = deps.sleepFn ?? defaultSleep
  const timeoutMs = deps.timeoutMs ?? 35000

  const staticCandidates = buildGeminiCandidateModels(model)
  const triedModels = new Set<string>()
  const failures: Array<{ model: string; status: number; errText: string }> = []

  const tryCandidate = async (candidate: string, retryOnTransient: boolean): Promise<string | null> => {
    triedModels.add(candidate)
    const maxAttempts = retryOnTransient ? 2 : 1

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let response: Response
      try {
        response = await callGeminiOnce(
          candidate,
          apiKey,
          systemPrompt,
          userPrompt,
          fetchFn,
          timeoutMs,
          images
        )
      } catch (networkErr) {
        const msg = networkErr instanceof Error ? networkErr.message : 'Network error calling Gemini API'
        failures.push({ model: candidate, status: 504, errText: msg })
        if (attempt === 0 && retryOnTransient) {
          await sleepFn(900)
          continue
        }
        return null
      }

      if (response.ok) {
        const data = await response.json()
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
        if (!text || typeof text !== 'string') {
          failures.push({ model: candidate, status: 502, errText: 'Gemini returned an empty response.' })
          return null
        }
        if (candidate !== staticCandidates[0]) {
          console.warn(`Gemini failover succeeded with ${candidate} (requested: ${model})`)
        }
        deps.onModelUsed?.(candidate)
        return text
      }

      const errText = await response.text()
      if (isFatalGeminiAuthOrKeyError(response.status, errText)) {
        throw new LlmHttpError(`Gemini API error (${response.status}): ${errText}`, response.status)
      }

      failures.push({ model: candidate, status: response.status, errText })

      if (attempt === 0 && retryOnTransient && TRANSIENT_GEMINI_STATUSES.has(response.status)) {
        await sleepFn(900)
        continue
      }

      if (FAILOVER_GEMINI_STATUSES.has(response.status) || response.status === 400) {
        return null
      }

      throw new LlmHttpError(`Gemini API error (${response.status}): ${errText}`, response.status)
    }

    return null
  }

  for (let i = 0; i < staticCandidates.length; i++) {
    const candidate = staticCandidates[i]
    const text = await tryCandidate(candidate, i === 0)
    if (text !== null) {
      return text
    }
    if (i < staticCandidates.length - 1) {
      await sleepFn(200)
    }
  }

  const discovered = await discoverLiveGeminiModels(apiKey, triedModels, fetchFn)
  for (const candidate of discovered) {
    const text = await tryCandidate(candidate, false)
    if (text !== null) {
      return text
    }
  }

  const lastFailure = failures[failures.length - 1]
  const lastStatus = lastFailure?.status ?? 503
  const httpStatus = lastStatus === 429 || lastStatus === 503 || lastStatus === 504 ? lastStatus : 502
  const attemptedList = Array.from(triedModels).join(' -> ')
  const prefix =
    lastStatus === 503 || lastStatus === 429
      ? `Gemini is currently experiencing high demand across attempted models (${attemptedList}). Please wait 15-30 seconds and retry, or switch provider/model in Settings.`
      : `Gemini request failed across attempted models (${attemptedList}).`

  throw new LlmHttpError(
    `${prefix} Last error (${lastStatus}): ${lastFailure?.errText || 'Unknown error'}`,
    httpStatus
  )
}

async function callOpenAI(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  images?: LlmImageInput[]
): Promise<string> {
  const apiKey = getEnvVar('OPENAI_API_KEY')
  if (!apiKey) {
    throw new LlmHttpError('OPENAI_API_KEY secret is not configured in Supabase Edge Functions.', 500)
  }

  const userContent: unknown =
    images && images.length > 0
      ? [
          { type: 'text', text: userPrompt },
          ...images.map((img) => ({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType || 'image/jpeg'};base64,${img.base64}` }
          }))
        ]
      : userPrompt

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent }
      ]
    })
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new LlmHttpError(`OpenAI API error (${response.status}): ${errText}`, response.status)
  }

  const data = await response.json()
  const text = data?.choices?.[0]?.message?.content
  if (!text || typeof text !== 'string') {
    throw new LlmHttpError('OpenAI returned an empty response.', 502)
  }
  return text
}

async function callAnthropic(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  images?: LlmImageInput[]
): Promise<string> {
  const apiKey = getEnvVar('ANTHROPIC_API_KEY')
  if (!apiKey) {
    throw new LlmHttpError('ANTHROPIC_API_KEY secret is not configured in Supabase Edge Functions.', 500)
  }

  const content: unknown =
    images && images.length > 0
      ? [
          ...images.map((img) => ({
            type: 'image',
            source: {
              type: 'base64',
              media_type: img.mimeType || 'image/jpeg',
              data: img.base64
            }
          })),
          { type: 'text', text: userPrompt }
        ]
      : userPrompt

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: 8192,
      temperature: 0.2,
      system: `${systemPrompt}\nRespond ONLY with valid JSON. Do not include markdown fences or commentary.`,
      messages: [{ role: 'user', content }]
    })
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new LlmHttpError(`Anthropic API error (${response.status}): ${errText}`, response.status)
  }

  const data = await response.json()
  const text = data?.content?.[0]?.text
  if (!text || typeof text !== 'string') {
    throw new LlmHttpError('Anthropic returned an empty response.', 502)
  }
  return text
}

async function invokeRawLlm(
  config: LlmConfig,
  systemPrompt: string,
  userPrompt: string,
  geminiDeps?: GeminiRuntimeDeps,
  images?: LlmImageInput[]
): Promise<string> {
  switch (config.provider) {
    case 'gemini':
      return callGemini(config.model || DEFAULT_GEMINI_MODEL, systemPrompt, userPrompt, geminiDeps, images)
    case 'openai': {
      const model = config.model || 'gpt-4o-mini'
      const text = await callOpenAI(model, systemPrompt, userPrompt, images)
      geminiDeps?.onModelUsed?.(model)
      return text
    }
    case 'anthropic': {
      const model = config.model || 'claude-3-5-sonnet-latest'
      const text = await callAnthropic(model, systemPrompt, userPrompt, images)
      geminiDeps?.onModelUsed?.(model)
      return text
    }
    default:
      throw new LlmHttpError(`Unsupported AI provider: ${String(config.provider)}`, 400)
  }
}

/**
 * Runs an LLM prompt and validates JSON output with Zod.
 * Automatically retries ONCE with the Zod validation errors on schema failure.
 */
export async function generateValidatedJson<T>(
  config: LlmConfig,
  systemPrompt: string,
  userPrompt: string,
  schema: z.ZodType<T>,
  geminiDeps?: GeminiRuntimeDeps,
  images?: LlmImageInput[]
): Promise<T> {
  let lastRaw = ''
  let lastError: unknown = null

  for (let attempt = 0; attempt < 2; attempt++) {
    const effectiveUserPrompt =
      attempt === 0
        ? userPrompt
        : `${userPrompt}

---
PREVIOUS OUTPUT FAILED JSON SCHEMA VALIDATION.
Previous output:
${lastRaw}

Validation errors:
${JSON.stringify(lastError)}

Fix ONLY the schema/format issues and return valid JSON matching the exact required structure.`

    lastRaw = await invokeRawLlm(config, systemPrompt, effectiveUserPrompt, geminiDeps, images)
    try {
      const parsed = JSON.parse(stripJsonFences(lastRaw))
      const result = schema.safeParse(parsed)
      if (result.success) {
        return result.data
      }
      lastError = result.error.flatten()
    } catch (parseErr) {
      lastError = {
        jsonParseError: parseErr instanceof Error ? parseErr.message : 'Invalid JSON syntax'
      }
    }
  }

  throw new SchemaValidationError(
    'AI response failed schema validation after automatic retry.',
    lastError
  )
}
