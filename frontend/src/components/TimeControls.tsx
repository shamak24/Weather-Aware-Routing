import { useEffect, useRef } from 'react'

import { formatDayTime } from '../lib/format'

export type HeatVariable = 'risk' | 'wind_level' | 'rain_level' | 'snow_level'

const VARIABLES: { key: HeatVariable; label: string }[] = [
  { key: 'risk', label: 'Overall risk' },
  { key: 'wind_level', label: 'Wind' },
  { key: 'rain_level', label: 'Rain' },
  { key: 'snow_level', label: 'Snow' },
]

export const MAX_HOURS = 48
const STEP = 0.25 // trucks glide between hourly forecasts
const HOURS_PER_SECOND = 4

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
}

export function TimeControls(props: Props) {
  const { start, hour, onHour, playing, onPlaying, variable, onVariable, showHeat, onShowHeat } = props
  const hourRef = useRef(hour)
  hourRef.current = hour

  // Playback on requestAnimationFrame: smooth, pauses with the tab, no timer drift.
  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const next = hourRef.current + ((now - last) / 1000) * HOURS_PER_SECOND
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
    <div className="pointer-events-auto rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            if (!playing && hour >= MAX_HOURS) onHour(0)
            onPlaying(!playing)
          }}
          aria-label={playing ? 'Pause forecast animation' : 'Play forecast animation'}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white transition hover:bg-slate-700"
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
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium text-slate-900 tabular-nums">{formatDayTime(current)}</span>
            <span className="text-slate-500 tabular-nums">Forecast +{Math.floor(hour)} h</span>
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
            className="mt-1 w-full accent-slate-900"
          />
          <div className="flex justify-between text-[10px] text-slate-400" aria-hidden>
            {[0, 12, 24, 36, 48].map((h) => (
              <span key={h}>{h}h</span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 pt-2">
        <label className="flex items-center gap-1.5 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={showHeat}
            onChange={(e) => onShowHeat(e.target.checked)}
            className="accent-slate-900"
          />
          Weather heatmap
        </label>
        <div className="flex rounded-md bg-slate-100 p-0.5" role="radiogroup" aria-label="Heatmap layer">
          {VARIABLES.map((v) => (
            <button
              key={v.key}
              type="button"
              role="radio"
              aria-checked={variable === v.key}
              disabled={!showHeat}
              onClick={() => onVariable(v.key)}
              className={`rounded px-2 py-0.5 text-xs transition disabled:opacity-50 ${
                variable === v.key
                  ? 'bg-white font-medium text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <span className="ml-auto text-[11px] text-slate-500" aria-live="polite">
          {props.heatStatus === 'loading' && 'Loading corridor forecast…'}
          {props.heatStatus === 'error' && (
            <span className="text-red-600">{props.heatError ?? 'Heatmap unavailable'}</span>
          )}
        </span>
      </div>
    </div>
  )
}
