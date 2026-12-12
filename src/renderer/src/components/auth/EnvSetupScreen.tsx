import { AlertTriangle, FileCode2, ShieldCheck } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function EnvSetupScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-2xl overflow-hidden shadow-card">
        <div className="flex items-center gap-3 bg-navy-950 px-6 py-4 text-white">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-white/15 bg-white/[0.06]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight">ACCREDIFY</div>
            <div className="text-[11px] text-slate-400">NBA Course File Generator • Environment Check</div>
          </div>
        </div>

        <CardHeader className="border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-lg font-semibold text-slate-900">
                Supabase Configuration Required
              </CardTitle>
              <CardDescription>
                Configure your Supabase project URL and public key in{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">.env</code>{' '}
                to launch the app.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-5 text-sm">
          <p className="text-slate-600">
            Copy <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">.env.example</code>{' '}
            to <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">.env</code>{' '}
            in the project root and populate these non-secret client environment variables:
          </p>
          <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-navy-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            {`VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
VITE_APP_PROTOCOL=nbafile`}
          </pre>
          <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs text-slate-600">
            <FileCode2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>
              Ensure <strong>Email/Password</strong> and <strong>Google OAuth</strong> (with redirect
              URL <code className="font-mono">nbafile://auth-callback</code>) are configured in
              Supabase Authentication, SQL migrations in{' '}
              <code className="font-mono">supabase/migrations/</code> are applied, and{' '}
              <code className="font-mono">ai-orchestrator</code> is deployed. See{' '}
              <code className="font-mono">README.md</code> for setup details.
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
