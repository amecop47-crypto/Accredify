import * as React from 'react'
import { Eye, FileDown, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface WorkflowStepAnchor {
  id: string
  label: string
  done: boolean
}

interface StickyWorkflowBarProps {
  steps: WorkflowStepAnchor[]
  busy: boolean
  onPreview: () => void
  onGenerate: () => void
}

export function StickyWorkflowBar({
  steps,
  busy,
  onPreview,
  onGenerate
}: StickyWorkflowBarProps) {
  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/95 bg-white/95 px-4 py-2.5 shadow-card backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {steps.map((step) => (
          <button
            key={step.id}
            type="button"
            onClick={() => scrollToSection(step.id)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors',
              step.done
                ? 'border-emerald-200/90 bg-emerald-50/55 text-emerald-800 hover:border-emerald-300'
                : 'border-slate-200 bg-slate-50/80 text-slate-600 hover:border-slate-300 hover:bg-white hover:text-slate-900'
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                step.done ? 'bg-emerald-600' : 'bg-slate-300'
              )}
            />
            {step.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={onPreview}>
          <Eye className="h-3.5 w-3.5" />
          Preview
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-8 text-xs"
          disabled={busy}
          onClick={onGenerate}
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FileDown className="h-3.5 w-3.5" />
          )}
          Generate .docx
        </Button>
      </div>
    </div>
  )
}
