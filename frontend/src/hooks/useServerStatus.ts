import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'

import { api, ApiError } from '../api/client'

export type ServerPhase = 'checking' | 'waking' | 'ready' | 'down'

const SLOW_AFTER_MS = 2500
const ATTEMPT_TIMEOUT_MS = 12_000
const RETRY_EVERY_MS = 3000
const GIVE_UP_AFTER_MS = 3 * 60_000
const RECHECK_IF_HIDDEN_FOR_MS = 10 * 60_000

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function isServerAsleep(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return true
  return err instanceof ApiError && (err.status === 0 || err.status >= 500)
}

export function useServerStatus() {
  const queryClient = useQueryClient()
  const [phase, setPhase] = useState<ServerPhase>('checking')
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const [wokeUp, setWokeUp] = useState(false)
  const [run, setRun] = useState(0)
  const hiddenSince = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    let controller: AbortController | null = null
    let waking = false
    const begin = Date.now()
    setStartedAt(begin)
    setPhase('checking')
    setWokeUp(false)

    const markWaking = () => {
      if (cancelled || waking) return
      waking = true
      setPhase('waking')
    }
    const slowTimer = setTimeout(markWaking, SLOW_AFTER_MS)

    const check = async () => {
      while (!cancelled) {
        controller = new AbortController()
        const timeout = setTimeout(() => controller?.abort(), ATTEMPT_TIMEOUT_MS)
        try {
          await api.health(controller.signal)
          clearTimeout(timeout)
          if (cancelled) return
          clearTimeout(slowTimer)
          setWokeUp(waking)
          setPhase('ready')
          if (waking) void queryClient.invalidateQueries({ queryKey: ['health'] })
          return
        } catch (err) {
          clearTimeout(timeout)
          if (cancelled) return
          if (!isServerAsleep(err)) {
            clearTimeout(slowTimer)
            setPhase('ready')
            return
          }
          markWaking()
          if (Date.now() - begin > GIVE_UP_AFTER_MS) {
            setPhase('down')
            return
          }
          await sleep(RETRY_EVERY_MS)
        }
      }
    }
    void check()

    return () => {
      cancelled = true
      clearTimeout(slowTimer)
      controller?.abort()
    }
  }, [run, queryClient])

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenSince.current = Date.now()
      } else if (hiddenSince.current && Date.now() - hiddenSince.current > RECHECK_IF_HIDDEN_FOR_MS) {
        hiddenSince.current = null
        setRun((r) => r + 1)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  const retry = useCallback(() => setRun((r) => r + 1), [])

  return { phase, startedAt, wokeUp, retry }
}
