import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js'

export const ENV_CONFIG = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL || '').trim(),
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim(),
  appProtocol: (import.meta.env.VITE_APP_PROTOCOL || 'nbafile').trim()
}

export function isEnvConfigured(): boolean {
  return (
    ENV_CONFIG.supabaseUrl.startsWith('http') &&
    ENV_CONFIG.supabaseAnonKey.length > 20 &&
    !ENV_CONFIG.supabaseUrl.includes('your-project-ref') &&
    !ENV_CONFIG.supabaseAnonKey.includes('replace_with')
  )
}

const electronAuthStorage: SupportedStorage = {
  getItem: async (key: string) => {
    if (typeof window !== 'undefined' && window.electronApi?.authStorage) {
      return window.electronApi.authStorage.getItem(key)
    }
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  },
  setItem: async (key: string, value: string) => {
    if (typeof window !== 'undefined' && window.electronApi?.authStorage) {
      await window.electronApi.authStorage.setItem(key, value)
      return
    }
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  },
  removeItem: async (key: string) => {
    if (typeof window !== 'undefined' && window.electronApi?.authStorage) {
      await window.electronApi.authStorage.removeItem(key)
      return
    }
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key)
  }
}

let cachedClient: SupabaseClient | null = null

export function getSupabaseClient(): SupabaseClient {
  if (!cachedClient) {
    cachedClient = createClient(ENV_CONFIG.supabaseUrl, ENV_CONFIG.supabaseAnonKey, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storage: electronAuthStorage
      }
    })
  }
  return cachedClient
}

export function useSupabaseClient(): SupabaseClient {
  return getSupabaseClient()
}
