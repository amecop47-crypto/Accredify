import { createClient } from 'jsr:@supabase/supabase-js@2'

export class AuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AuthError'
  }
}

export async function verifySupabaseUser(req: Request): Promise<{ userId: string }> {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AuthError('Missing Bearer authorization header.')
  }

  const token = authHeader.slice(7).trim()
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim()
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim()

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Server configuration error: SUPABASE_URL or SUPABASE_ANON_KEY missing.')
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    },
    global: {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  })

  const {
    data: { user },
    error
  } = await supabase.auth.getUser(token)

  if (error || !user) {
    throw new AuthError(
      error ? `Invalid authentication token: ${error.message}` : 'Unauthorized user session.'
    )
  }

  return { userId: user.id }
}
