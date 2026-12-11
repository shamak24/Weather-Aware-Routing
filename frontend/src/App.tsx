import { useMutation, useQuery } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'

import { api, ApiError } from './api/client'
import type { PlanRequest, TripPlan } from './api/types'
import { Legend } from './components/Legend'
import { MapView } from './components/MapView'
import { RouteResults } from './components/RouteResults'
import { MAX_HOURS, TimeControls, type HeatVariable } from './components/TimeControls'
import { TripForm } from './components/TripForm'
import { thinPath } from './lib/geo'

/** The slider starts at the top of the departure hour, matching the backend's forecast grid. */
function sliderStartFor(plan: TripPlan): Date {
  const d = new Date(plan.request.departure)
  d.setUTCMinutes(0, 0, 0)
  return d
}

export default function App() {
  const health = useQuery({ queryKey: ['health'], queryFn: api.health, staleTime: Infinity })

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [activeCheckpoint, setActiveCheckpoint] = useState<number | null>(null)
  const [hour, setHour] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [heatVariable, setHeatVariable] = useState<HeatVariable>('risk')
  const [showHeat, setShowHeat] = useState(true)

  const planMutation = useMutation({
    mutationFn: (req: PlanRequest) => api.plan(req),
    onSuccess: (plan) => {
      setSelectedId(plan.recommendation.route_id ?? plan.recommendation.ranking[0])
      setActiveCheckpoint(null)
      setHour(0)
      setPlaying(false)
    },
  })
  const plan = planMutation.data ?? null
  const sliderStart = useMemo(() => (plan ? sliderStartFor(plan) : null), [plan])

  // Corridor heatmap loads after the routes are shown; the slider never refetches.
  const heatmapQuery = useQuery({
    queryKey: ['heatmap', plan?.request, plan?.routes.map((r) => r.id + r.distance_mi)],
    enabled: !!plan,
    staleTime: 10 * 60_000,
    retry: 0,
    queryFn: ({ signal }) =>
      api.heatmap(
        {
          paths: plan!.routes.map((r) => thinPath(r)),
          start: plan!.request.departure,
          hours: MAX_HOURS,
          load_lbs: plan!.request.load_lbs,
        },
        signal,
      ),
  })

  const selectRoute = useCallback((id: string) => {
    setSelectedId(id)
    setActiveCheckpoint(null)
  }, [])

  const planError = planMutation.error
  const heatStatus = heatmapQuery.isError ? 'error' : heatmapQuery.data ? 'ready' : 'loading'
  const demo = plan?.demo ?? health.data?.demo

  return (
    <div className="flex h-full flex-col md:flex-row">
      <aside className="order-2 flex min-h-0 flex-1 flex-col border-slate-200 bg-slate-50 md:order-1 md:w-[25rem] md:flex-none md:border-r">
        <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-5 py-3.5">
          <svg
            viewBox="0 0 24 24"
            className="size-6 text-sky-600"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <path d="M3 17h2l1-4h9l2 4h4M6 13l2-6h7l3 6" strokeLinejoin="round" />
            <circle cx="7.5" cy="17.5" r="1.8" />
            <circle cx="16.5" cy="17.5" r="1.8" />
          </svg>
          <div>
            <h1 className="text-[15px] leading-tight font-semibold">Weather-Aware Truck Routing</h1>
            <p className="text-xs text-slate-500">Safest route by forecast at your ETA</p>
          </div>
          {demo && (
            <span
              className="ml-auto rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800"
              title="Synthetic routes and weather (DEMO_PROVIDERS=true)"
            >
              Demo data
            </span>
          )}
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <TripForm onSubmit={planMutation.mutate} pending={planMutation.isPending} />

          {planError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <p className="font-medium">Couldn't plan this trip</p>
              <p className="mt-0.5">{planError.message}</p>
              {planError instanceof ApiError && planError.status === 503 && (
                <p className="mt-1 text-xs text-red-700">
                  This is a server-side limit, not a problem with your trip.
                </p>
              )}
            </div>
          )}

          {plan && selectedId && !planMutation.isPending && (
            <RouteResults
              plan={plan}
              selectedId={selectedId}
              onSelect={selectRoute}
              onHover={setHoveredId}
              activeCheckpoint={activeCheckpoint}
              onCheckpoint={setActiveCheckpoint}
            />
          )}

          {!plan && !planMutation.isPending && !planError && (
            <p className="text-sm leading-relaxed text-slate-500">
              Enter a trip to compare three truck routes. Weather is checked at each checkpoint for the time
              the truck will actually be there, then scored against wind, rain and snow limits for your load.
            </p>
          )}
        </div>
      </aside>

      <main className="relative order-1 h-[55vh] shrink-0 md:order-2 md:h-auto md:flex-1">
        <MapView
          plan={plan}
          selectedId={selectedId}
          hoveredId={hoveredId}
          onSelectRoute={selectRoute}
          activeCheckpoint={activeCheckpoint}
          onCheckpoint={setActiveCheckpoint}
          heatmap={heatmapQuery.data ?? null}
          heatVariable={heatVariable}
          showHeat={showHeat}
          hour={hour}
          sliderStart={sliderStart}
        />
        <div className="pointer-events-none absolute top-3 left-3 hidden sm:block">
          <Legend />
        </div>
        {plan && sliderStart && (
          <div className="pointer-events-none absolute inset-x-3 bottom-8 mx-auto max-w-2xl md:bottom-8">
            <TimeControls
              start={sliderStart}
              hour={hour}
              onHour={setHour}
              playing={playing}
              onPlaying={setPlaying}
              variable={heatVariable}
              onVariable={setHeatVariable}
              showHeat={showHeat}
              onShowHeat={setShowHeat}
              heatStatus={heatStatus}
              heatError={heatmapQuery.error?.message}
            />
          </div>
        )}
        {planMutation.isPending && (
          <div className="pointer-events-none absolute inset-0 flex items-start justify-center pt-6">
            <div className="rounded-full bg-white px-4 py-2 text-sm text-slate-700 shadow-lg">
              Fetching routes and forecasts…
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
