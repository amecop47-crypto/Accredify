import * as React from 'react'
import {
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Mail,
  ShieldCheck,
  WifiOff,
  X
} from 'lucide-react'
import { ENV_CONFIG, getSupabaseClient } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'

interface LoginScreenProps {
  isOnline: boolean
}

export function LoginScreen({ isOnline }: LoginScreenProps) {
  const supabase = React.useMemo(() => getSupabaseClient(), [])

  const [mode, setMode] = React.useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [fullName, setFullName] = React.useState('')
  const [submitting, setSubmitting] = React.useState(false)
  const [googlePending, setGooglePending] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)
  const [infoMsg, setInfoMsg] = React.useState<string | null>(null)

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setInfoMsg(null)

    if (!email.trim() || !password) {
      setErrorMsg('Please enter both email and password.')
      return
    }
    if (mode === 'signup' && password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.')
      return
    }

    setSubmitting(true)
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        })
        if (error) throw error
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() }
          }
        })
        if (error) throw error
        if (!data.session) {
          setInfoMsg(
            'Account created! Check your inbox to confirm your email address, then sign in.'
          )
          setMode('signin')
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleForgotPassword = async () => {
    setErrorMsg(null)
    setInfoMsg(null)
    if (!email.trim()) {
      setErrorMsg('Enter your email address first to receive a password reset link.')
      return
    }
    setSubmitting(true)
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${ENV_CONFIG.appProtocol}://auth-callback`
      })
      if (error) throw error
      setInfoMsg('Password reset instructions sent to your email.')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send reset email.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setErrorMsg(null)
    setInfoMsg(null)
    setGooglePending(true)
    try {
      const redirectTo = `${ENV_CONFIG.appProtocol}://auth-callback`
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true
        }
      })
      if (error) throw error
      if (!data?.url) {
        throw new Error('Supabase did not return an OAuth authorization URL.')
      }
      await window.electronApi.openExternalUrl(data.url)
      setInfoMsg(
        'Opened Google sign-in in your system browser. Complete login there to return automatically.'
      )
    } catch (err) {
      setGooglePending(false)
      setErrorMsg(err instanceof Error ? err.message : 'Could not start Google sign-in.')
    }
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-background lg:grid-cols-12">
      {/* Left Architectural Institutional Panel */}
      <div className="relative flex flex-col justify-between overflow-hidden border-r border-slate-800/80 bg-navy-950 p-8 text-slate-100 lg:col-span-5 lg:p-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:36px_36px]"
        />
        <div className="relative space-y-8">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[17px] font-semibold tracking-tight text-white">
                  ACCREDIFY
                </span>
                <span className="rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-slate-300">
                  NBA
                </span>
              </div>
              <div className="text-xs text-slate-400">
                NBA Course File Generator • Windows Desktop
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t border-white/10 pt-6">
            <div className="font-mono text-[11px] uppercase tracking-widest text-slate-400">
              Outcome-Based Education Suite
            </div>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-white lg:text-[28px]">
              Accreditation-ready NBA Course Files with structured precision.
            </h1>
            <p className="text-[13px] leading-relaxed text-slate-400">
              Engineered for faculty coordinators to prepare, audit, and export standardized NBA
              documentation directly into institutional Word templates.
            </p>
          </div>

          <div className="divide-y divide-white/[0.08] overflow-hidden rounded-lg border border-white/10 bg-white/[0.025] text-sm">
            <div className="flex items-start gap-3.5 p-4">
              <span className="mt-0.5 rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                01
              </span>
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-[13px] font-medium text-white">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Course Plan &amp; CO–PO–PSO Matrix</span>
                </div>
                <div className="text-xs leading-relaxed text-slate-400">
                  Extract syllabus COs &amp; units, map Performance Indicators, and refine
                  justifications.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-4">
              <span className="mt-0.5 rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                02
              </span>
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-[13px] font-medium text-white">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-slate-300" />
                  <span>Lecture &amp; Practical/Lab Plans</span>
                </div>
                <div className="text-xs leading-relaxed text-slate-400">
                  Align academic calendar dates, faculty timetable slots, and ordered syllabus
                  topics.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3.5 p-4">
              <span className="mt-0.5 rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                03
              </span>
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-[13px] font-medium text-white">
                  <ShieldCheck className="h-3.5 w-3.5 text-slate-300" />
                  <span>Format-Preserving .docx Export</span>
                </div>
                <div className="text-xs leading-relaxed text-slate-400">
                  Generates standardized college Word records ready for NBA audit submission.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative flex items-center justify-between border-t border-white/10 pt-5 text-[11px] text-slate-500">
          <span>Private Faculty Workspace</span>
          <span>Secured via Supabase RLS</span>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="flex flex-col items-center justify-center bg-background p-6 lg:col-span-7">
        {!isOnline && (
          <div className="mb-4 flex w-full max-w-md items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              You appear to be offline. Internet connectivity is required to sign in and sync your
              course files.
            </span>
          </div>
        )}

        <Card className="w-full max-w-md border-slate-200/95 shadow-card">
          <CardHeader className="space-y-1 pb-4">
            <CardTitle className="text-xl font-semibold tracking-tight text-slate-900">
              {mode === 'signin' ? 'Faculty Sign In' : 'Create Faculty Account'}
            </CardTitle>
            <CardDescription className="text-[13px]">
              {mode === 'signin'
                ? 'Sign in with Google or your institutional email and password.'
                : 'Register with your institutional email to initialize your ACCREDIFY workspace.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                disabled={!isOnline || submitting || googlePending}
                onClick={() => void handleGoogleSignIn()}
              >
                {googlePending ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.03 21.14 7.21 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.02 14.01c-.25-.73-.39-1.52-.39-2.34s.14-1.61.39-2.34V6.19H1.01C.37 7.47 0 8.91 0 10.67s.37 3.2 1.01 4.48l4.01-1.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.86 1.01 7.01l4.01 3.14c.98-2.95 3.73-5.4 6.98-5.4Z"
                    />
                  </svg>
                )}
                {googlePending ? 'Waiting for Google in Browser...' : 'Continue with Google'}
              </Button>
              {googlePending && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="Cancel Google sign-in wait"
                  onClick={() => {
                    setGooglePending(false)
                    setInfoMsg(null)
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Separator className="flex-1" />
              <span className="text-xs uppercase text-muted-foreground">or</span>
              <Separator className="flex-1" />
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-3">
              {mode === 'signup' && (
                <div className="space-y-1.5">
                  <Label htmlFor="full_name">Faculty Name</Label>
                  <Input
                    id="full_name"
                    placeholder="e.g., Dr. A. Sharma"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="faculty@college.edu.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => void handleForgotPassword()}
                      className="text-xs text-primary hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <Input
                  id="password"
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              {errorMsg && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}

              {infoMsg && (
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  {infoMsg}
                </div>
              )}

              <Button type="submit" className="w-full" disabled={!isOnline || submitting}>
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Mail className="h-4 w-4" />
                )}
                {mode === 'signin' ? 'Sign In' : 'Create Account'}
              </Button>
            </form>

            <div className="pt-1 text-center text-xs text-muted-foreground">
              {mode === 'signin' ? (
                <>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup')
                      setErrorMsg(null)
                      setInfoMsg(null)
                    }}
                    className="font-semibold text-primary hover:underline"
                  >
                    Create one
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin')
                      setErrorMsg(null)
                      setInfoMsg(null)
                    }}
                    className="font-semibold text-primary hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </CardContent>
        </Card>

        <p className="mt-4 max-w-sm text-center text-xs text-muted-foreground">
          Google Sign-In opens securely in your system browser and returns via{' '}
          <code>{ENV_CONFIG.appProtocol}://auth-callback</code>.
        </p>
      </div>
    </div>
  )
}
