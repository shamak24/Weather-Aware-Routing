import { memo, useEffect, useRef } from 'react'

import type { Checkpoint, Route, TripPlan } from '../api/types'
import { formatDayTime, formatDuration, formatMiles, formatTime } from '../lib/format'
import { RISK_HEX, RISK_LABEL, RISK_LEVELS } from '../lib/risk'
import { RiskChip } from './RiskChip'

interface Props {
  plan: TripPlan
  selectedId: string
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
  activeCheckpoint: number | null
  onCheckpoint: (index: number) => void
}

// Memoised: the slider re-renders App many times a second; results must not re-render with it.
export const RouteResults = memo(function RouteResults({
  plan,
  selectedId,
  onSelect,
  onHover,
  activeCheckpoint,
  onCheckpoint,
}: Props) {
  const rec = plan.recommendation
  const byRank = [...plan.routes].sort((a, b) => a.rank - b.rank)

  return (
    <section aria-label="Route options" className="space-y-3">
      {rec.all_routes_blocked ? (
        <div
          role="alert"
          className="rounded-lg border border-purple-200 bg-purple-50 p-3 text-sm text-purple-900"
        >
          <p className="font-semibold">No safe route for this departure</p>
          <p className="mt-0.5">{rec.reason}</p>
        </div>
      ) : (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <p className="font-semibold">Recommended: {plan.routes.find((r) => r.id === rec.route_id)?.name}</p>
          <p className="mt-0.5">{rec.reason}</p>
        </div>
      )}

      <ul className="space-y-2">
        {byRank.map((route) => (
          <li key={route.id}>
            <RouteCard
              route={route}
              recommended={route.id === rec.route_id}
              selected={route.id === selectedId}
              onSelect={() => onSelect(route.id)}
              onHover={(on) => onHover(on ? route.id : null)}
            />
            {route.id === selectedId && (
              <CheckpointList route={route} active={activeCheckpoint} onPick={onCheckpoint} />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
})

function RiskBar({ route }: { route: Route }) {
  const miles = route.summary.miles_by_level
  const total = RISK_LEVELS.reduce((s, k) => s + miles[k], 0) || 1
  const label = RISK_LEVELS.filter((k) => miles[k] > 0)
    .map((k) => `${RISK_LABEL[k]} ${formatMiles(miles[k])}`)
    .join(', ')
  return (
    <div
      className="flex h-2 overflow-hidden rounded-full bg-slate-100"
      role="img"
      aria-label={`Miles by risk: ${label}`}
    >
      {RISK_LEVELS.map((k) =>
        miles[k] > 0 ? (
          <div key={k} style={{ width: `${(miles[k] / total) * 100}%`, background: RISK_HEX[k] }} />
        ) : null,
      )}
    </div>
  )
}

function Stat({ label, value, emphasis }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div>
      <dt className="text-[11px] text-slate-500">{label}</dt>
      <dd className={`text-sm tabular-nums ${emphasis ? 'font-semibold text-red-700' : 'text-slate-800'}`}>
        {value}
      </dd>
    </div>
  )
}

interface CardProps {
  route: Route
  recommended: boolean
  selected: boolean
  onSelect: () => void
  onHover: (on: boolean) => void
}

function RouteCard({ route, recommended, selected, onSelect, onHover }: CardProps) {
  const m = route.summary.miles_by_level
  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
      aria-pressed={selected}
      className={`w-full rounded-xl border p-3 text-left transition ${
        selected
          ? 'border-slate-900 bg-white shadow-md ring-1 ring-slate-900'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
          {route.id}
        </span>
        <span className="font-medium">{route.name}</span>
        {recommended && (
          <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white">
            Recommended
          </span>
        )}
        <span className="ml-auto">
          <RiskChip level={route.summary.max_level} small />
        </span>
      </div>
      <div className="mt-2 flex items-baseline gap-2 text-sm">
        <span className="font-semibold tabular-nums">{formatDuration(route.duration_s)}</span>
        <span className="text-slate-500">· {formatMiles(route.distance_mi)}</span>
        <span className="ml-auto text-xs text-slate-500">Arrive {formatDayTime(route.arrival)}</span>
      </div>
      <div className="mt-2">
        <RiskBar route={route} />
      </div>
      <dl className="mt-2 grid grid-cols-4 gap-2">
        <Stat label="No Travel" value={formatMiles(m.no_travel)} emphasis={m.no_travel > 0} />
        <Stat label="Severe" value={formatMiles(m.severe)} emphasis={m.severe > 0} />
        <Stat label="High" value={formatMiles(m.high)} />
        <Stat label="Avg risk" value={`${route.summary.avg_risk.toFixed(2)} / 4`} />
      </dl>
    </button>
  )
}

function CheckpointRow({ cp, active, onPick }: { cp: Checkpoint; active: boolean; onPick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [active])
  const w = cp.weather
  return (
    <button
      ref={ref}
      type="button"
      onClick={onPick}
      className={`grid w-full grid-cols-[3.5rem_4.5rem_1fr_auto] items-center gap-2 px-3 py-1.5 text-left text-xs transition ${
        active ? 'bg-sky-50' : 'hover:bg-slate-50'
      }`}
    >
      <span className="tabular-nums text-slate-500">{formatMiles(cp.mile)}</span>
      <span className="tabular-nums">{formatTime(cp.eta)}</span>
      <span className="truncate text-slate-600 tabular-nums">
        {Math.round(w.wind_mph)} mph · {w.rain_in_hr.toFixed(2)}″ rain · {w.snow_in_hr.toFixed(1)}″ snow
      </span>
      <RiskChip level={cp.level} small />
    </button>
  )
}

function CheckpointList({
  route,
  active,
  onPick,
}: {
  route: Route
  active: number | null
  onPick: (i: number) => void
}) {
  return (
    <div className="mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="grid grid-cols-[3.5rem_4.5rem_1fr_auto] gap-2 border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-500">
        <span>Mile</span>
        <span>ETA</span>
        <span>Wind · rain · snow (per hr)</span>
        <span>Risk</span>
      </div>
      <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
        {route.checkpoints.map((cp, i) => (
          <CheckpointRow key={i} cp={cp} active={active === i} onPick={() => onPick(i)} />
        ))}
      </div>
    </div>
  )
}
