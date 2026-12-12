import * as React from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { getSupabaseClient } from '@/lib/supabase'
import { useToast } from '@/components/ui/toast'

interface AuthContextValue {
  session: Session | null
  user: User | null
  userId: string | null
  displayName: string
  isLoaded: boolean
  isSignedIn: boolean
  signOut: () => Promise<void>
}

const AuthContext = React.createContext<AuthContextValue | null>(null)

export function SupabaseAuthProvider({ children }: { children: React.ReactNode }) {
  const supabase = React.useMemo(() => getSupabaseClient(), [])
  const { toast } = useToast()

  const [session, setSession] = React.useState<Session | null>(null)
  const [isLoaded, setIsLoaded] = React.useState(false)

  const handleOAuthCallbackUrl = React.useCallback(
    async (rawUrl: string) => {
      try {
        const parsed = new URL(rawUrl)
        const errorDesc =
          parsed.searchParams.get('error_description') || parsed.searchParams.get('error')
        if (errorDesc) {
          toast({
            variant: 'error',
            title: 'Google Sign-In Failed',
            description: decodeURIComponent(errorDesc)
          })
          return
        }

        const code = parsed.searchParams.get('code')
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code)
          if (error) throw error
          toast({
            variant: 'success',
            title: 'Signed In',
            description: 'Google authentication completed.'
          })
          return
        }

        // Fallback if implicit tokens were returned in URL hash
        if (parsed.hash) {
          const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''))
          const accessToken = hashParams.get('access_token')
          const refreshToken = hashParams.get('refresh_token')
          if (accessToken && refreshToken) {
            const { error } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken
            })
            if (error) throw error
            toast({
              variant: 'success',
              title: 'Signed In',
              description: 'Google authentication completed.'
            })
          }
        }
      } catch (err) {
        toast({
          variant: 'error',
          title: 'OAuth Callback Error',
          description: err instanceof Error ? err.message : 'Could not complete sign-in.'
        })
      }
    },
    [supabase, toast]
  )

  React.useEffect(() => {
    let mounted = true

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return
        setSession(data.session ?? null)
        setIsLoaded(true)
      })
      .catch(() => {
        if (mounted) setIsLoaded(true)
      })

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) {
        setSession(nextSession)
        setIsLoaded(true)
      }
    })

    let unlistenOAuth: (() => void) | undefined
    if (window.electronApi?.onOAuthCallback) {
      unlistenOAuth = window.electronApi.onOAuthCallback((url) => {
        void handleOAuthCallbackUrl(url)
      })
    }
    if (window.electronApi?.consumePendingOAuthCallback) {
      void window.electronApi.consumePendingOAuthCallback().then((pending) => {
        if (pending) void handleOAuthCallbackUrl(pending)
      })
    }

    return () => {
      mounted = false
      subscription.unsubscribe()
      unlistenOAuth?.()
    }
  }, [supabase, handleOAuthCallbackUrl])

  const signOut = React.useCallback(async () => {
    const { error } = await supabase.auth.signOut()
    if (error) {
      toast({ variant: 'error', title: 'Sign Out Failed', description: error.message })
    }
  }, [supabase, toast])

  const value = React.useMemo<AuthContextValue>(() => {
    const user = session?.user ?? null
    const metaName = user?.user_metadata?.full_name
    const displayName =
      (typeof metaName === 'string' && metaName.trim()) || user?.email || 'Faculty'
    return {
      session,
      user,
      userId: user?.id ?? null,
      displayName,
      isLoaded,
      isSignedIn: Boolean(user),
      signOut
    }
  }, [session, isLoaded, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within SupabaseAuthProvider')
  }
  return ctx
}
