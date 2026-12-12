import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-tight transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        royal: 'border-slate-300/90 bg-slate-100 text-slate-800',
        secondary: 'border-slate-200/80 bg-slate-100/80 text-slate-700',
        outline: 'border-slate-200 bg-white text-slate-600',
        success: 'border-emerald-200/90 bg-emerald-50/80 text-emerald-800',
        warning: 'border-amber-200/90 bg-amber-50/80 text-amber-800',
        destructive: 'border-red-200/90 bg-red-50/80 text-red-700'
      }
    },
    defaultVariants: {
      variant: 'default'
    }
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}
