import { useEffect } from 'react'

import {
  ClockIcon,
  CloudIcon,
  GithubIcon,
  PanelIcon,
  RouteIcon,
  ShieldIcon,
  SparkIcon,
  TruckIcon,
} from '../components/Icons'
import { RiskChip } from '../components/RiskChip'
import { ThemeMenu } from '../components/ThemeMenu'
import { useTheme } from '../hooks/useTheme'
import { RISK_HEX, RISK_LEVELS } from '../lib/risk'
import { Link } from '../components/Link'

const REPO_URL = 'https://github.com/shamak24/Weather-Aware-Routing'

const FEATURES = [
  {
    icon: RouteIcon,
    title: 'Three truck-legal routes',
    body: 'TomTom truck routing sized to your gross weight and live traffic. When fewer come back, the planner finds genuinely different corridors.',
  },
  {
    icon: ClockIcon,
    title: 'Weather at your ETA',
    body: 'Checkpoints every 10, 25 or 50 road miles, each forecast for the hour your truck actually arrives there, not the hour you leave.',
  },
  {
    icon: ShieldIcon,
    title: 'Load-aware risk rules',
    body: 'Wind, rain and snow are scored against fixed thresholds, and wind limits tighten automatically for loads over 30,000 and 40,000 lb.',
  },
  {
    icon: SparkIcon,
    title: 'A recommendation you can explain',
    body: 'Routes are ranked by No Travel, Severe and High miles, then average risk, then time, and the deciding reason is stated in plain words.',
  },
  {
    icon: CloudIcon,
    title: '48-hour corridor heatmap',
    body: 'Watch weather move along the whole trip corridor with a smooth 0–48 h slider. Switch between overall risk, wind, rain and snow.',
  },
  {
    icon: TruckIcon,
    title: 'Trip simulation',
    body: 'Press play and every truck drives its route in time with the forecast, so you can see exactly when a route meets the weather.',
  },
] as const

const STEPS = [
  {
    title: 'Enter the trip',
    body: 'Origin, destination, departure time and load weight. Search works for any address worldwide.',
  },
  {
    title: 'We check every checkpoint',
    body: 'Each route is split into checkpoints, and each checkpoint gets the forecast for the truck’s ETA.',
  },
  {
    title: 'Pick the safest route',
    body: 'Compare miles by risk level, see why one route wins, and replay the trip against the forecast.',
  },
] as const

const STATS = [
  { value: '3', label: 'routes compared per trip' },
  { value: '10–50 mi', label: 'checkpoint spacing' },
  { value: '0–48 h', label: 'forecast window' },
  { value: '60 fps', label: 'map and playback' },
] as const

const RULES = [
  { factor: 'Wind', unit: 'mph', bands: ['< 25', '25–34', '35–44', '45–54', '≥ 55'] },
  { factor: 'Rain', unit: 'in/hr', bands: ['< 0.10', '0.10–0.25', '0.25–0.50', '0.50–1.00', '> 1.00'] },
  { factor: 'Snow', unit: 'in/hr', bands: ['< 0.5', '0.5–1.0', '1.0–2.0', '2.0–3.0', '> 3.0'] },
] as const

const STACK = [
  'React',
  'TypeScript',
  'Django',
  'TomTom',
  'Open-Meteo',
  'MET Norway',
  'MapLibre',
  'deck.gl',
] as const

function Nav() {
  const { theme, setAppearance, setAccent } = useTheme()
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-500 text-on-brand shadow-sm">
            <TruckIcon className="size-[18px]" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight whitespace-nowrap text-fg">
            Weather-Aware Routing
          </span>
        </Link>
        <nav className="ml-8 hidden items-center gap-6 text-sm text-fg-3 md:flex">
          <a href="#features" className="transition hover:text-fg">
            Features
          </a>
          <a href="#how" className="transition hover:text-fg">
            How it works
          </a>
          <a href="#rules" className="transition hover:text-fg">
            Risk rules
          </a>
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <ThemeMenu theme={theme} onAppearance={setAppearance} onAccent={setAccent} />
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            aria-label="Source code on GitHub"
            className="hidden size-8 items-center justify-center rounded-lg text-fg-muted transition hover:bg-muted hover:text-fg sm:flex"
          >
            <GithubIcon className="size-[18px]" />
          </a>
          <Link
            href="/plan"
            className="ml-1 rounded-lg bg-brand-500 px-3.5 py-2 text-sm font-semibold whitespace-nowrap text-on-brand shadow-sm transition hover:bg-brand-600"
          >
            <span className="sm:hidden">Plan</span>
            <span className="hidden sm:inline">Open planner</span>
          </Link>
        </div>
      </div>
    </header>
  )
}

function HeroPreview() {
  const seg = (d: string, color: string, width = 5, opacity = 1) => (
    <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" opacity={opacity} />
  )
  return (
    <div className="relative">
      <div
        aria-hidden
        className="absolute -inset-6 -z-10 rounded-[2rem] opacity-60 blur-3xl"
        style={{ background: 'radial-gradient(60% 60% at 50% 40%, var(--color-brand-200), transparent 70%)' }}
      />
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-float)]">
        <div className="flex items-center gap-1.5 border-b border-line-soft px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-muted-strong" />
          <span className="size-2.5 rounded-full bg-muted-strong" />
          <span className="size-2.5 rounded-full bg-muted-strong" />
          <span className="ml-3 text-xs text-fg-muted">Denver, CO → Chicago, IL · 40,000 lb</span>
        </div>
        <div className="relative bg-subtle">
          <svg
            viewBox="0 0 560 340"
            className="block w-full"
            role="img"
            aria-label="Three routes coloured by weather risk"
          >
            <defs>
              <pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse">
                <path d="M28 0H0V28" fill="none" stroke="var(--color-line)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="560" height="340" fill="url(#grid)" opacity="0.7" />
            <ellipse cx="300" cy="150" rx="120" ry="70" fill={RISK_HEX.high} opacity="0.12" />
            <ellipse cx="320" cy="150" rx="60" ry="38" fill={RISK_HEX.severe} opacity="0.14" />

            {seg('M60 230 C 140 90, 260 60, 360 80 S 480 120, 500 150', 'var(--color-line-strong)', 9)}
            {seg('M60 230 C 140 90, 260 60, 360 80 S 480 120, 500 150', RISK_HEX.low, 4, 0.8)}

            {seg('M60 230 C 160 170, 240 150, 300 150', 'var(--color-surface)', 10)}
            {seg('M60 230 C 160 170, 240 150, 300 150', RISK_HEX.moderate, 5)}
            {seg('M300 150 C 340 150, 360 152, 380 156', RISK_HEX.severe, 5)}
            {seg('M380 156 C 430 165, 470 160, 500 150', RISK_HEX.high, 5)}

            {seg('M60 230 C 170 300, 330 300, 420 250 S 490 170, 500 150', 'var(--color-surface)', 12)}
            {seg('M60 230 C 170 300, 330 300, 420 250 S 490 170, 500 150', 'var(--color-brand-500)', 6)}

            {[
              [118, 268],
              [176, 287],
              [236, 295],
              [296, 291],
              [356, 279],
              [412, 255],
              [458, 214],
            ].map(([x, y]) => (
              <circle
                key={`${x}`}
                cx={x}
                cy={y}
                r="4.5"
                fill={RISK_HEX.low}
                stroke="var(--color-surface)"
                strokeWidth="2"
              />
            ))}
            <circle
              cx="60"
              cy="230"
              r="8"
              fill="var(--color-surface)"
              stroke="var(--color-fg)"
              strokeWidth="3"
            />
            <circle
              cx="500"
              cy="150"
              r="8"
              fill="var(--color-brand-500)"
              stroke="var(--color-surface)"
              strokeWidth="3"
            />
            <g transform="translate(300 293) rotate(80)">
              <circle r="16" fill="var(--color-brand-500)" opacity="0.18" />
              <path
                d="M0 -11 8 9 0 5 -8 9Z"
                fill="var(--color-brand-500)"
                stroke="#fff"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </g>
          </svg>

          <div className="absolute top-4 left-4 w-56 rounded-xl border border-line bg-surface/95 p-3 shadow-[var(--shadow-float)] backdrop-blur">
            <div className="flex items-center gap-2">
              <span className="flex size-6 items-center justify-center rounded-md bg-brand-500 text-on-brand">
                <SparkIcon className="size-3.5" />
              </span>
              <span className="text-[13px] font-semibold text-fg">Take Route C</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-fg-3">
              Fewest Severe miles: 0 mi vs 42 mi on Route B.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line-soft px-4 py-3">
          <span className="text-xs font-semibold text-fg tabular-nums">Sun 6:00 PM</span>
          <div className="h-1.5 min-w-24 flex-1 rounded-full bg-muted">
            <div className="h-full w-[30%] rounded-full bg-brand-500" />
          </div>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-fg-3">+14h forecast</span>
          <div className="flex items-center gap-1.5">
            {RISK_LEVELS.slice(0, 4).map((k) => (
              <RiskChip key={k} level={k} small />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export function Landing() {
  useEffect(() => {
    document.title = 'Weather-Aware Routing · Safest truck routes by forecast'
  }, [])

  return (
    <div className="min-h-full bg-canvas text-fg">
      <Nav />

      <main>
        <section className="relative overflow-hidden">
          <div
            aria-hidden
            className="absolute inset-x-0 top-0 -z-0 h-[36rem]"
            style={{
              background:
                'radial-gradient(50% 60% at 20% 0%, var(--color-brand-100), transparent 70%), radial-gradient(40% 50% at 90% 10%, var(--color-brand-50), transparent 70%)',
            }}
          />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pt-16 pb-20 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1 text-xs font-medium text-fg-3 shadow-[var(--shadow-card)]">
                <span className="size-1.5 rounded-full bg-brand-500" />
                Forecast at every checkpoint, at your ETA
              </span>
              <h1 className="mt-5 text-4xl leading-[1.08] font-semibold tracking-tight text-fg sm:text-5xl lg:text-[3.4rem]">
                Route around the weather,
                <span className="block text-brand-500">not into it.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-fg-3">
                Compare three truck routes against the forecast for the exact hour your rig reaches each
                stretch of road. Load-aware risk scoring picks the safest route and tells you why.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/plan"
                  className="rounded-xl bg-brand-500 px-5 py-3 text-sm font-semibold text-on-brand shadow-[0_8px_24px_-8px_var(--color-brand-500)] transition hover:bg-brand-600"
                >
                  Plan a trip — it’s free
                </Link>
                <a
                  href="#how"
                  className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold text-fg shadow-[var(--shadow-card)] transition hover:border-line-strong"
                >
                  See how it works
                </a>
              </div>
              <p className="mt-5 text-sm text-fg-muted">
                No sign-up. Live TomTom routing and Open-Meteo forecasts.
              </p>
            </div>
            <HeroPreview />
          </div>
        </section>

        <section className="border-y border-line bg-surface">
          <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-y-6 px-5 py-8 md:grid-cols-4">
            {STATS.map(({ value, label }) => (
              <div key={label} className="text-center">
                <dt className="text-2xl font-semibold tracking-tight text-fg tabular-nums">{value}</dt>
                <dd className="mt-1 text-sm text-fg-muted">{label}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-brand-500">Features</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-fg">
              Everything a dispatcher checks, in one view
            </h2>
            <p className="mt-3 text-fg-3">
              Routes, forecasts, risk and timing are tied together, so you see which stretch of which route is
              risky, and when.
            </p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="group rounded-2xl border border-line bg-surface p-6 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[var(--shadow-float)]"
              >
                <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-500 ring-1 ring-brand-100">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 font-semibold text-fg">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-3">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="how" className="scroll-mt-20 border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-brand-500">How it works</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-fg">
                From addresses to a decision
              </h2>
            </div>
            <ol className="mt-12 grid gap-6 md:grid-cols-3">
              {STEPS.map(({ title, body }, i) => (
                <li key={title} className="relative rounded-2xl border border-line bg-canvas p-6">
                  <span className="flex size-9 items-center justify-center rounded-full bg-brand-500 text-sm font-semibold text-on-brand">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 font-semibold text-fg">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-fg-3">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="rules" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr] lg:items-start">
            <div>
              <p className="text-sm font-semibold text-brand-500">Risk rules</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-fg">
                Transparent, testable thresholds
              </h2>
              <p className="mt-3 text-fg-3">
                Every checkpoint takes the worst of its wind, rain and snow levels. Heavy loads raise the wind
                level:
              </p>
              <ul className="mt-5 space-y-3 text-sm">
                {[
                  ['45–54 mph with load over 30,000 lb', 'no_travel'],
                  ['35–44 mph with load over 40,000 lb', 'severe'],
                  ['55 mph or more, any load', 'no_travel'],
                ].map(([rule, level]) => (
                  <li
                    key={rule}
                    className="flex items-center justify-between gap-4 rounded-xl border border-line bg-surface px-4 py-3"
                  >
                    <span className="text-fg-2">{rule}</span>
                    <RiskChip level={level as 'severe' | 'no_travel'} small />
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-sm leading-relaxed text-fg-muted">
                Routes are ranked by fewest No Travel miles, then Severe, then High, then average risk, then
                travel time.
              </p>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b border-line bg-subtle text-left">
                    <th className="px-4 py-3 font-medium text-fg-muted">Condition</th>
                    {RISK_LEVELS.map((k) => (
                      <th key={k} className="px-3 py-3">
                        <RiskChip level={k} small />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {RULES.map(({ factor, unit, bands }) => (
                    <tr key={factor}>
                      <td className="px-4 py-3.5">
                        <span className="font-medium text-fg">{factor}</span>
                        <span className="ml-1 text-xs text-fg-muted">{unit}</span>
                      </td>
                      {bands.map((b) => (
                        <td key={b} className="px-3 py-3.5 text-fg-2 tabular-nums">
                          {b}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="border-t border-line bg-surface">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-5 py-8 text-sm font-medium text-fg-muted">
            <span className="text-fg-subtle">Built with</span>
            {STACK.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20">
          <div className="relative overflow-hidden rounded-3xl bg-brand-500 px-8 py-14 text-center text-on-brand sm:px-16">
            <div
              aria-hidden
              className="absolute inset-0 opacity-30"
              style={{
                background:
                  'radial-gradient(40% 80% at 10% 10%, rgb(255 255 255 / 0.35), transparent 60%), radial-gradient(40% 80% at 90% 90%, rgb(0 0 0 / 0.25), transparent 60%)',
              }}
            />
            <div className="relative">
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                Your next run, minus the surprises.
              </h2>
              <p className="mx-auto mt-3 max-w-xl opacity-85">
                Plan a trip in under a minute and see the safest route before the truck leaves the yard.
              </p>
              <Link
                href="/plan"
                className="mt-8 inline-flex items-center gap-2 rounded-xl bg-surface px-5 py-3 text-sm font-semibold text-fg shadow-lg transition hover:opacity-90"
              >
                <PanelIcon className="size-4 text-brand-500" />
                Open the trip planner
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-fg-muted">
          <span className="flex items-center gap-2">
            <TruckIcon className="size-4 text-brand-500" />
            Weather-Aware Routing
          </span>
          <span>
            Routing by TomTom · Forecasts by Open-Meteo and MET Norway · Map data © OpenStreetMap, CARTO
          </span>
        </div>
      </footer>
    </div>
  )
}
