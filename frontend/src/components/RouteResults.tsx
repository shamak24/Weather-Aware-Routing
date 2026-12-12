import { memo, useEffect, useRef } from 'react'

import type { Checkpoint, Route, TripPlan } from '../api/types'
import { formatDayTime, formatDuration, formatMiles, formatTime } from '../lib/format'
import { RISK_FILL, RISK_LABEL, RISK_LEVELS } from '../lib/risk'
import { AlertIcon, ClockIcon, SparkIcon } from './Icons'
import { RiskChip, RiskDot } from './RiskChip'

interface Props {
  plan: TripPlan
  selectedId: string
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
  activeCheckpoint: number | null
  onCheckpoint: (index: number) => void
}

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
  const best = plan.routes.find((r) => r.id === rec.route_id)
  const selected = plan.routes.find((r) => r.id === selectedId)

  return (
    <section aria-label="Route options" className="space-y-4">
      {rec.all_routes_blocked ? (
        <div role="alert" className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
          <AlertIcon className="mt-0.5 size-5 shrink-0 text-red-600" />
          <div className="text-sm">
            <p className="font-semibold text-red-900">No route is safe for this departure</p>
            <p className="mt-1 leading-relaxed text-red-700">{rec.reason}</p>
          </div>
        </div>
      ) : (
        <div className="flex gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-on-brand">
            <SparkIcon className="size-4" />
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-fg">
              Take {best?.name}
              {best && (
                <span className="font-normal text-fg-muted">
                  {' '}
                  · {formatDuration(best.duration_s)}, {formatMiles(best.distance_mi)}
                </span>
              )}
            </p>
            <p className="mt-0.5 leading-relaxed text-fg-3">{rec.reason}</p>
          </div>
        </div>
      )}

      <div>
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-fg">Route options</h2>
          <span className="text-xs text-fg-muted">Ranked by safety, then time</span>
        </div>
        <ul className="space-y-2.5">
          {byRank.map((route) => (
            <li key={route.id}>
              <RouteCard
                route={route}
                recommended={route.id === rec.route_id}
                selected={route.id === selectedId}
                onSelect={() => onSelect(route.id)}
                onHover={(on) => onHover(on ? route.id : null)}
              />
            </li>
          ))}
        </ul>
      </div>

      {selected && <CheckpointTable route={selected} active={activeCheckpoint} onPick={onCheckpoint} />}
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
      className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={`Miles by risk: ${label}`}
    >
      {RISK_LEVELS.map((k) =>
        miles[k] > 0 ? (
          <div key={k} style={{ width: `${(miles[k] / total) * 100}%`, background: RISK_FILL[k] }} />
        ) : null,
      )}
    </div>
  )
}

function Stat({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className={`mt-0.5 text-sm font-medium tabular-nums ${alert ? 'text-red-600' : 'text-fg'}`}>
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
      className={`w-full rounded-xl border bg-surface p-4 text-left transition focus-visible:outline-none ${
        selected
          ? 'border-brand-500 shadow-[0_0_0_4px_var(--color-brand-100)]'
          : 'border-line shadow-[var(--shadow-card)] hover:border-line-strong focus-visible:border-brand-500'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <span
          className={`flex size-7 items-center justify-center rounded-lg text-xs font-semibold ${
            selected ? 'bg-brand-500 text-on-brand' : 'bg-muted text-fg-2'
          }`}
        >
          {route.id}
        </span>
        <span className="text-sm font-semibold text-fg">{route.name}</span>
        {recommended && (
          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700 ring-1 ring-brand-200 ring-inset">
            Recommended
          </span>
        )}
        <span className="ml-auto">
          <RiskChip level={route.summary.max_level} small />
        </span>
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-xl font-semibold tracking-tight text-fg tabular-nums">
          {formatDuration(route.duration_s)}
        </span>
        <span className="text-sm text-fg-muted tabular-nums">{formatMiles(route.distance_mi)}</span>
        <span className="ml-auto flex items-center gap-1 text-xs text-fg-muted">
          <ClockIcon className="size-3.5" />
          Arrives {formatDayTime(route.arrival)}
        </span>
      </div>

      <div className="mt-3">
        <RiskBar route={route} />
      </div>

      <dl className="mt-3 grid grid-cols-4 gap-3 border-t border-line-soft pt-3">
        <Stat label="No travel" value={formatMiles(m.no_travel)} alert={m.no_travel > 0} />
        <Stat label="Severe" value={formatMiles(m.severe)} alert={m.severe > 0} />
        <Stat label="High" value={formatMiles(m.high)} />
        <Stat label="Avg risk" value={`${route.summary.avg_risk.toFixed(2)}/4`} />
      </dl>
    </button>
  )
}

const COLS = 'grid grid-cols-[3rem_4.75rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_5.5rem] gap-2'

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
      className={`${COLS} w-full items-center px-4 py-2 text-left text-[13px] tabular-nums transition ${
        active ? 'bg-brand-50' : 'hover:bg-subtle'
      }`}
    >
      <span className="text-fg-muted">{Math.round(cp.mile)}</span>
      <span className="text-fg">{formatTime(cp.eta)}</span>
      <span className="text-fg-2">{Math.round(w.wind_mph)}</span>
      <span className="text-fg-2">{w.rain_in_hr.toFixed(2)}</span>
      <span className="text-fg-2">{w.snow_in_hr.toFixed(1)}</span>
      <span className="flex items-center gap-1.5">
        <RiskDot level={cp.level} />
        <span className={cp.level === 'low' ? 'text-fg-muted' : 'font-medium text-fg'}>
          {RISK_LABEL[cp.level]}
        </span>
      </span>
    </button>
  )
}

function CheckpointTable({
  route,
  active,
  onPick,
}: {
  route: Route
  active: number | null
  onPick: (i: number) => void
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-card)]">
      <div className="flex items-baseline justify-between px-4 pt-3.5 pb-2.5">
        <h3 className="text-sm font-semibold text-fg">Checkpoints · {route.name}</h3>
        <span className="text-xs text-fg-muted">Wind mph · rain, snow in/hr</span>
      </div>
      <div
        className={`${COLS} border-y border-line-soft bg-subtle px-4 py-2 text-[11px] font-medium whitespace-nowrap text-fg-muted`}
      >
        <span>Mile</span>
        <span>ETA</span>
        <span>Wind</span>
        <span>Rain</span>
        <span>Snow</span>
        <span>Risk</span>
      </div>
      <div className="thin-scroll max-h-80 divide-y divide-line-soft overflow-y-auto">
        {route.checkpoints.map((cp, i) => (
          <CheckpointRow key={i} cp={cp} active={active === i} onPick={() => onPick(i)} />
        ))}
      </div>
    </div>
  )
}
