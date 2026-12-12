import * as React from 'react'
import { cn } from '@/lib/utils'

interface StatCardProps {
  label: string
  value: number | string
  suffix?: string
  icon: React.ReactNode
  tone?: 'royal' | 'emerald' | 'amber' | 'slate'
}

const TONE_MAP: Record<NonNullable<StatCardProps['tone']>, string> = {
  royal: 'border border-slate-200/90 bg-slate-100/90 text-slate-800',
  emerald: 'border border-emerald-200/80 bg-emerald-50/75 text-emerald-700',
  amber: 'border border-amber-200/80 bg-amber-50/75 text-amber-700',
  slate: 'border border-slate-200/80 bg-slate-100/75 text-slate-700'
}

export function StatCard({ label, value, suffix, icon, tone = 'royal' }: StatCardProps) {
  return (
    <div className="flex items-center gap-3.5 rounded-xl border border-slate-200/95 bg-white p-4 shadow-card transition-colors hover:border-slate-300">
      <div
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
          TONE_MAP[tone]
        )}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </div>
        <div className="tabular-nums mt-0.5 text-xl font-semibold tracking-tight text-slate-900">
          {value}
          {suffix && <span className="ml-1 text-xs font-normal text-slate-400">{suffix}</span>}
        </div>
      </div>
    </div>
  )
}
