import { useEffect, useRef, useState } from 'react'

import { formatDayTime } from '../lib/format'
import { Legend } from './Legend'

export type HeatVariable = 'risk' | 'wind_level' | 'rain_level' | 'snow_level'

const VARIABLES: { key: HeatVariable; label: string }[] = [
  { key: 'risk', label: 'Risk' },
  { key: 'wind_level', label: 'Wind' },
  { key: 'rain_level', label: 'Rain' },
  { key: 'snow_level', label: 'Snow' },
]

export const MAX_HOURS = 48
const STEP = 0.25
const SPEEDS = [
  { label: '1×', hoursPerSecond: 2 },
  { label: '2×', hoursPerSecond: 4 },
  { label: '4×', hoursPerSecond: 8 },
] as const

export interface TripProgress {
  routeId: string
  mile: number
  totalMiles: number
  status: string
}

interface Props {
  start: Date
  hour: number
  onHour: (h: number) => void
  playing: boolean
  onPlaying: (p: boolean) => void
  variable: HeatVariable
  onVariable: (v: HeatVariable) => void
  showHeat: boolean
  onShowHeat: (v: boolean) => void
  heatStatus: 'loading' | 'ready' | 'error'
  heatError?: string
  progress: TripProgress | null
}

export function TimeControls(props: Props) {
  const { start, hour, onHour, playing, onPlaying, variable, onVariable, showHeat, onShowHeat } = props
  const [speed, setSpeed] = useState(0)
  const hourRef = useRef(hour)
  hourRef.current = hour
  const rateRef = useRef<number>(SPEEDS[0].hoursPerSecond)
  rateRef.current = SPEEDS[speed].hoursPerSecond

  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const next = hourRef.current + ((now - last) / 1000) * rateRef.current
      last = now
      if (next >= MAX_HOURS) {
        onHour(MAX_HOURS)
        onPlaying(false)
        return
      }
      onHour(next)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, onHour, onPlaying])

  const current = new Date(start.getTime() + hour * 3_600_000)

  return (
    <div className="pointer-events-auto rounded-2xl border border-line bg-surface/95 p-3 shadow-[var(--shadow-float)] backdrop-blur sm:p-4">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => {
            if (!playing && hour >= MAX_HOURS) onHour(0)
            onPlaying(!playing)
          }}
          aria-label={playing ? 'Pause trip simulation' : 'Play trip simulation'}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-500 text-on-brand shadow-sm transition hover:bg-brand-600 focus-visible:ring-4 focus-visible:ring-brand-200 focus-visible:outline-none"
        >
          {playing ? (
            <svg viewBox="0 0 16 16" className="size-3.5 fill-current" aria-hidden>
              <rect x="3" y="2" width="3.5" height="12" rx="1" />
              <rect x="9.5" y="2" width="3.5" height="12" rx="1" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" className="ml-0.5 size-3.5 fill-current" aria-hidden>
              <path d="M4 2.5v11a.5.5 0 0 0 .77.42l8.5-5.5a.5.5 0 0 0 0-.84l-8.5-5.5A.5.5 0 0 0 4 2.5Z" />
            </svg>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-fg tabular-nums">{formatDayTime(current)}</span>
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-fg-3 tabular-nums">
              +{Math.floor(hour)}h forecast
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={MAX_HOURS}
            step={STEP}
            value={hour}
            onChange={(e) => {
              onPlaying(false)
              onHour(Number(e.target.value))
            }}
            aria-label="Forecast hour"
            aria-valuetext={`${formatDayTime(current)}, ${Math.floor(hour)} hours into the forecast`}
            className="mt-2 w-full"
          />
          <div className="flex justify-between text-[10px] text-fg-subtle tabular-nums" aria-hidden>
            {[0, 12, 24, 36, 48].map((h) => (
              <span key={h}>{h}h</span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3">
        {props.progress && (
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-1.5 font-medium text-fg tabular-nums">
                <span className="flex size-4 shrink-0 items-center justify-center rounded bg-brand-500 text-[10px] font-bold text-on-brand">
                  {props.progress.routeId}
                </span>
                <span className="truncate">
                  {Math.round(props.progress.mile).toLocaleString()}/
                  {Math.round(props.progress.totalMiles).toLocaleString()} mi
                </span>
              </span>
              <span className="shrink-0 text-fg-muted">{props.progress.status}</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-brand-500"
                style={{
                  width: `${Math.min(100, (props.progress.mile / Math.max(props.progress.totalMiles, 1)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}
        <div
          className="flex shrink-0 rounded-lg bg-muted p-0.5"
          role="radiogroup"
          aria-label="Playback speed"
        >
          {SPEEDS.map((sp, i) => (
            <button
              key={sp.label}
              type="button"
              role="radio"
              aria-checked={speed === i}
              onClick={() => setSpeed(i)}
              className={`rounded-md px-2 py-0.5 text-xs font-medium tabular-nums transition ${
                speed === i
                  ? 'bg-surface text-fg shadow-[0_1px_3px_rgb(16_24_40/0.1)]'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              {sp.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line-soft pt-3">
        <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-fg-2">
          <input type="checkbox" checked={showHeat} onChange={(e) => onShowHeat(e.target.checked)} />
          Weather overlay
        </label>
        <div className="flex rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="Overlay layer">
          {VARIABLES.map((v) => (
            <button
              key={v.key}
              type="button"
              role="radio"
              aria-checked={variable === v.key}
              disabled={!showHeat}
              onClick={() => onVariable(v.key)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition disabled:opacity-40 ${
                variable === v.key
                  ? 'bg-surface text-fg shadow-[0_1px_3px_rgb(16_24_40/0.1)]'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-fg-muted" aria-live="polite">
          {props.heatStatus === 'loading' && (
            <span className="flex items-center gap-1.5">
              <span className="size-3 animate-spin rounded-full border-2 border-line border-t-brand-500" />
              Loading forecast
            </span>
          )}
          {props.heatStatus === 'error' && (
            <span className="text-red-600">{props.heatError ?? 'Overlay unavailable'}</span>
          )}
        </span>
      </div>
      <div className="mt-3 hidden border-t border-line-soft pt-3 sm:block">
        <Legend />
      </div>
    </div>
  )
}
