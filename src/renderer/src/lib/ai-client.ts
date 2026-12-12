import type { z } from 'zod'
import { ENV_CONFIG, getSupabaseClient } from '@/lib/supabase'
import type { AiProvider } from '@shared/types'

export class AiClientError extends Error {
  status: number
  validationErrors?: unknown

  constructor(message: string, status = 500, validationErrors?: unknown) {
    super(message)
    this.name = 'AiClientError'
    this.status = status
    this.validationErrors = validationErrors
  }
}

export async function invokeAiTask<T>(params: {
  task: string
  payload: unknown
  schema: z.ZodType<T, z.ZodTypeDef, unknown>
  llm?: { provider: AiProvider; model: string }
}): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new AiClientError('You are offline. Connect to the internet to run AI generation.', 0)
  }

  const supabase = getSupabaseClient()
  const {
    data: { session }
  } = await supabase.auth.getSession()
  const token = session?.access_token
  if (!token) {
    throw new AiClientError('Authentication session expired. Please sign in again.', 401)
  }

  const endpoint = `${ENV_CONFIG.supabaseUrl.replace(/\/+$/, '')}/functions/v1/ai-orchestrator`

  let response: Response
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 110000)
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: ENV_CONFIG.supabaseAnonKey
      },
      body: JSON.stringify({
        task: params.task,
        payload: params.payload,
        llm: params.llm
      })
    })
  } catch (networkErr) {
    if (networkErr instanceof DOMException && networkErr.name === 'AbortError') {
      throw new AiClientError(
        'AI request timed out after 110 seconds. Please retry or choose a faster model in Settings.',
        504
      )
    }
    throw new AiClientError(
      networkErr instanceof Error
        ? `Network error reaching AI Edge Function: ${networkErr.message}`
        : 'Network error reaching AI Edge Function.',
      0
    )
  } finally {
    clearTimeout(timeoutId)
  }

  let body: Record<string, unknown>
  try {
    body = (await response.json()) as Record<string, unknown>
  } catch {
    throw new AiClientError(`AI Edge Function returned non-JSON HTTP ${response.status}.`, response.status)
  }

  if (!response.ok) {
    throw new AiClientError(
      typeof body.error === 'string'
        ? body.error
        : `AI Edge Function failed with status ${response.status}.`,
      response.status,
      body.validationErrors
    )
  }

  const parsed = params.schema.safeParse(body.data)
  if (!parsed.success) {
    throw new AiClientError(
      'AI output failed client schema verification.',
      422,
      parsed.error.flatten()
    )
  }

  return parsed.data
}
