import { useEffect, useState } from 'react'

import { useServerStatus } from '../hooks/useServerStatus'
import { AlertIcon, CheckCircleIcon, ServerIcon } from './Icons'

const READY_NOTICE_MS = 4000

function formatElapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function ServerStatus() {
  const { phase, startedAt, wokeUp, retry } = useServerStatus()
  const [now, setNow] = useState(() => Date.now())
  const [showReady, setShowReady] = useState(false)

  useEffect(() => {
    if (phase !== 'waking') return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [phase])

  useEffect(() => {
    if (phase !== 'ready' || !wokeUp) return
    setShowReady(true)
    const id = setTimeout(() => setShowReady(false), READY_NOTICE_MS)
    return () => clearTimeout(id)
  }, [phase, wokeUp])

  const visible = phase === 'waking' || phase === 'down' || (phase === 'ready' && showReady)
  if (!visible) return null

  const elapsed = now - startedAt
  const card =
    'pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border bg-surface/95 p-4 shadow-[var(--shadow-float)] backdrop-blur-md'

  return (
    <div
      className="pointer-events-none fixed inset-x-3 top-[4.5rem] z-50 flex justify-center"
      aria-live="polite"
    >
      {phase === 'waking' && (
        <div role="status" className={`${card} border-line`}>
          <span className="relative mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-500 ring-1 ring-brand-100">
            <ServerIcon className="size-[18px]" />
            <span className="absolute -top-0.5 -right-0.5 size-2.5 animate-ping rounded-full bg-brand-500" />
            <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-brand-500" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-semibold text-fg">Starting the server…</p>
              <span className="text-xs font-medium text-fg-muted tabular-nums">{formatElapsed(elapsed)}</span>
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-fg-3">
              The backend sleeps when idle on its free hosting plan and is waking up now. This usually takes
              30–60 seconds. You can keep filling in your trip meanwhile.
            </p>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-brand-500 transition-[width] duration-1000 ease-linear"
                style={{ width: `${Math.min(95, (elapsed / 60_000) * 100)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {phase === 'down' && (
        <div role="alert" className={`${card} border-red-200`}>
          <AlertIcon className="mt-0.5 size-5 shrink-0 text-red-600" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-fg">Can't reach the server</p>
            <p className="mt-1 text-[13px] text-fg-3">
              It didn't respond after 3 minutes. It may be down or redeploying.
            </p>
          </div>
          <button
            type="button"
            onClick={retry}
            className="shrink-0 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-on-brand transition hover:bg-brand-600"
          >
            Retry
          </button>
        </div>
      )}

      {phase === 'ready' && showReady && (
        <div role="status" className={`${card} items-center border-line`}>
          <CheckCircleIcon className="size-5 shrink-0 text-brand-500" />
          <p className="text-sm font-semibold text-fg">
            Server is ready <span className="font-normal text-fg-muted">· took {formatElapsed(elapsed)}</span>
          </p>
        </div>
      )}
    </div>
  )
}
