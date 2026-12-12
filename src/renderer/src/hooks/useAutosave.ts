import * as React from 'react'

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export function useAutosave(
  enabled: boolean,
  depsKey: string,
  saveFn: () => Promise<void>,
  delayMs = 1500
): { status: AutosaveStatus; triggerNow: () => Promise<void> } {
  const [status, setStatus] = React.useState<AutosaveStatus>('idle')
  const isFirstRender = React.useRef(true)
  const saveFnRef = React.useRef(saveFn)

  React.useEffect(() => {
    saveFnRef.current = saveFn
  }, [saveFn])

  const triggerNow = React.useCallback(async () => {
    if (!enabled) return
    setStatus('saving')
    try {
      await saveFnRef.current()
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }, [enabled])

  React.useEffect(() => {
    if (!enabled) return
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    setStatus('saving')
    const timer = setTimeout(() => {
      void saveFnRef
        .current()
        .then(() => setStatus('saved'))
        .catch(() => setStatus('error'))
    }, delayMs)
    return () => clearTimeout(timer)
  }, [enabled, depsKey, delayMs])

  return { status, triggerNow }
}
