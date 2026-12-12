import { useMutation, useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { api, ApiError } from './api/client'
import type { PlanRequest, TripPlan } from './api/types'
import {
  AlertIcon,
  ChevronDownIcon,
  CloudIcon,
  GithubIcon,
  PanelIcon,
  RouteIcon,
  ShieldIcon,
  TruckIcon,
} from './components/Icons'
import { MapView } from './components/MapView'
import { RouteResults } from './components/RouteResults'
import { ThemeMenu } from './components/ThemeMenu'
import { MAX_HOURS, TimeControls, type HeatVariable, type TripProgress } from './components/TimeControls'
import { TripForm } from './components/TripForm'
import { useMediaQuery } from './hooks/useMediaQuery'
import { useTheme } from './hooks/useTheme'
import { formatDurationShort } from './lib/format'
import { mileAtElapsed, thinPath } from './lib/geo'
import { Link } from './components/Link'

const REPO_URL = 'https://github.com/shamak24/Weather-Aware-Routing'

function sliderStartFor(plan: TripPlan): Date {
  const d = new Date(plan.request.departure)
  d.setUTCMinutes(0, 0, 0)
  return d
}

const FEATURES = [
  {
    icon: RouteIcon,
    title: 'Three truck routes',
    body: 'Truck-legal options from TomTom, sized for your gross weight and live traffic.',
  },
  {
    icon: CloudIcon,
    title: 'Weather at your ETA',
    body: 'Forecasts checked at every checkpoint for the hour your truck actually gets there.',
  },
  {
    icon: ShieldIcon,
    title: 'Load-aware risk',
    body: 'Wind, rain and snow limits, tightened for heavy loads, decide the safest route.',
  },
] as const

export default function App() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => api.health(signal),
    staleTime: Infinity,
  })
  const { theme, setAppearance, setAccent } = useTheme()
  const desktop = useMediaQuery('(min-width: 768px)')
  const [panelOpen, setPanelOpen] = useState(true)

  useEffect(() => {
    document.title = 'Trip planner · Weather-Aware Routing'
  }, [])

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

  const progress = useMemo<TripProgress | null>(() => {
    const route = plan?.routes.find((r) => r.id === selectedId)
    if (!plan || !route || !sliderStart) return null
    const elapsed =
      (sliderStart.getTime() + hour * 3_600_000 - new Date(plan.request.departure).getTime()) / 1000
    const status =
      elapsed < 0
        ? 'Not departed yet'
        : elapsed >= route.duration_s
          ? 'Arrived'
          : `${formatDurationShort(route.duration_s - elapsed)} left`
    return {
      routeId: route.id,
      mile: mileAtElapsed(route, elapsed),
      totalMiles: route.distance_mi,
      status,
    }
  }, [plan, selectedId, sliderStart, hour])

  const selectRoute = useCallback((id: string) => {
    setSelectedId(id)
    setActiveCheckpoint(null)
  }, [])

  const fitPadding = useMemo(
    () =>
      desktop
        ? { top: 60, right: 70, bottom: 260, left: panelOpen ? 470 : 70 }
        : { top: 240, right: 40, bottom: panelOpen ? Math.round(window.innerHeight * 0.6) : 80, left: 40 },
    [desktop, panelOpen],
  )

  const selectedRoute = plan?.routes.find((r) => r.id === selectedId)
  const planError = planMutation.error
  const heatStatus = heatmapQuery.isError ? 'error' : heatmapQuery.data ? 'ready' : 'loading'
  const demo = plan?.demo ?? health.data?.demo

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4 md:px-5">
        <Link
          href="/"
          title="Back to the home page"
          className="flex items-center gap-3 rounded-lg transition hover:opacity-80"
        >
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-500 text-on-brand shadow-sm">
            <TruckIcon className="size-[18px]" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-fg">Weather-Aware Routing</span>
        </Link>
        <span className="hidden h-5 w-px bg-muted-strong sm:block" />
        <span className="hidden text-sm text-fg-muted sm:block">Trip planner</span>
        <div className="ml-auto flex items-center gap-2">
          {demo && (
            <span
              className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-200 ring-inset"
              title="Synthetic routes and weather (DEMO_PROVIDERS=true)"
            >
              Demo data
            </span>
          )}
          <ThemeMenu theme={theme} onAppearance={setAppearance} onAccent={setAccent} />
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="flex size-8 items-center justify-center rounded-lg text-fg-muted transition hover:bg-muted hover:text-fg"
            aria-label="Source code on GitHub"
          >
            <GithubIcon className="size-[18px]" />
          </a>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0">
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
            playing={playing}
            theme={theme}
            fitPadding={fitPadding}
          />
        </div>

        <aside
          aria-label="Trip planner"
          className={`absolute inset-x-3 bottom-3 z-20 max-h-[60%] flex-col overflow-hidden rounded-2xl border border-line bg-surface/95 shadow-[var(--shadow-float)] backdrop-blur-md md:inset-x-auto md:top-4 md:bottom-4 md:left-4 md:max-h-none md:w-[26rem] ${
            panelOpen ? 'flex' : 'hidden'
          }`}
        >
          <div className="flex items-start gap-3 border-b border-line-soft px-5 pt-4 pb-3.5">
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-semibold tracking-tight text-fg">Plan a trip</h1>
              <p className="mt-0.5 text-sm text-fg-muted">
                Compare routes by forecast weather at each checkpoint.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              aria-label="Hide trip panel"
              title="Hide panel"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-fg-muted transition hover:bg-muted hover:text-fg"
            >
              <ChevronDownIcon className="size-[18px] md:rotate-90" />
            </button>
          </div>
          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
            <section className="px-5 pt-4 pb-6">
              <div>
                <TripForm onSubmit={planMutation.mutate} pending={planMutation.isPending} />
              </div>
            </section>

            <div className="border-t border-line-soft bg-subtle/60 px-5 py-5">
              {planError && (
                <div role="alert" className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
                  <AlertIcon className="mt-0.5 size-5 shrink-0 text-red-600" />
                  <div className="text-sm">
                    <p className="font-medium text-red-900">Couldn't plan this trip</p>
                    <p className="mt-0.5 text-red-700">{planError.message}</p>
                    {planError instanceof ApiError && planError.status === 503 && (
                      <p className="mt-1 text-xs text-red-600/80">
                        This is a server-side limit, not a problem with your trip.
                      </p>
                    )}
                  </div>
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

              {planMutation.isPending && (
                <div className="space-y-3" aria-hidden>
                  <div className="h-24 animate-pulse rounded-xl bg-muted-strong/60" />
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-36 animate-pulse rounded-xl bg-muted-strong/50" />
                  ))}
                </div>
              )}

              {!plan && !planMutation.isPending && !planError && (
                <ul className="space-y-4">
                  {FEATURES.map(({ icon: Icon, title, body }) => (
                    <li key={title} className="flex gap-3.5">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface text-brand-600 shadow-[var(--shadow-card)] ring-1 ring-line">
                        <Icon className="size-[18px]" />
                      </span>
                      <div>
                        <p className="text-sm font-medium text-fg">{title}</p>
                        <p className="mt-0.5 text-sm leading-relaxed text-fg-muted">{body}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </aside>

        {!panelOpen && (
          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            className="absolute bottom-3 left-3 z-20 flex max-w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-xl border border-line bg-surface/95 py-2.5 pr-4 pl-3 text-sm font-medium text-fg shadow-[var(--shadow-float)] backdrop-blur-md transition hover:border-line-strong md:top-4 md:bottom-auto md:left-4"
          >
            <PanelIcon className="size-[18px] shrink-0 text-brand-500" />
            <span className="truncate">
              {selectedRoute
                ? `${selectedRoute.name} · ${formatDurationShort(selectedRoute.duration_s)}`
                : 'Plan a trip'}
            </span>
          </button>
        )}

        {plan && sliderStart && (
          <div
            className={`pointer-events-none absolute top-3 right-14 left-3 z-10 md:top-auto md:bottom-6 md:mx-auto md:max-w-2xl md:right-4 ${
              panelOpen ? 'md:left-[28rem]' : 'md:left-4'
            }`}
          >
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
              progress={progress}
            />
          </div>
        )}
        {planMutation.isPending && (
          <div className="pointer-events-none absolute inset-x-0 top-5 z-10 flex justify-center">
            <div className="flex items-center gap-2.5 rounded-full border border-line bg-surface px-4 py-2 text-sm font-medium text-fg-2 shadow-[var(--shadow-float)]">
              <span className="size-4 animate-spin rounded-full border-2 border-line border-t-brand-500" />
              Fetching routes and forecasts
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
