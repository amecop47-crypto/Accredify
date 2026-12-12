import * as React from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ToastVariant = 'default' | 'success' | 'error' | 'warning'

export interface ToastItem {
  id: string
  title: string
  description?: string
  variant?: ToastVariant
  actionLabel?: string
  onAction?: () => void
}

interface ToastContextValue {
  toast: (item: Omit<ToastItem, 'id'>) => void
  dismiss: (id: string) => void
}

const ToastContext = React.createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([])

  const dismiss = React.useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const toast = React.useCallback(
    (item: Omit<ToastItem, 'id'>) => {
      const id = crypto.randomUUID()
      setItems((prev) => [...prev.slice(-4), { ...item, id }])
      setTimeout(() => {
        dismiss(id)
      }, 5500)
    },
    [dismiss]
  )

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              'flex items-start gap-3 rounded-xl border border-slate-200/95 bg-white p-3.5 text-slate-900 shadow-modal transition-all',
              item.variant === 'error' && 'border-l-[3px] border-l-red-600',
              item.variant === 'success' && 'border-l-[3px] border-l-emerald-600',
              item.variant === 'warning' && 'border-l-[3px] border-l-amber-500',
              (!item.variant || item.variant === 'default') && 'border-l-[3px] border-l-primary'
            )}
          >
            {item.variant === 'error' && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />}
            {item.variant === 'success' && (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            )}
            {(!item.variant || item.variant === 'default' || item.variant === 'warning') && (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            )}
            <div className="flex-1 text-sm">
              <div className="font-semibold">{item.title}</div>
              {item.description && <div className="mt-0.5 text-xs opacity-90">{item.description}</div>}
              {item.actionLabel && item.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    item.onAction?.()
                    dismiss(item.id)
                  }}
                  className="mt-1.5 text-xs font-semibold underline hover:opacity-80"
                >
                  {item.actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="rounded p-0.5 opacity-60 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = React.useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return ctx
}
