import { memo, useState } from 'react'

import type { Place, PlanRequest } from '../api/types'
import { localInputToIso, localTimeZone, nextQuarterHour, toLocalInputValue } from '../lib/format'
import { PlaceInput } from './PlaceInput'

const INTERVALS = [10, 25, 50] as const
const MAX_LOAD = 80_000
const MAX_DAYS_AHEAD = 7

const LABEL = 'mb-1.5 block text-[13px] font-medium text-fg-2'
const FIELD =
  'h-10 w-full min-w-0 rounded-lg border border-line-strong bg-surface text-sm text-fg tabular-nums shadow-[0_1px_2px_rgb(16_24_40/0.05)] transition outline-none hover:border-line-hover focus:border-brand-500 focus:ring-4 focus:ring-brand-100'

interface Props {
  onSubmit: (request: PlanRequest) => void
  pending: boolean
}

export const TripForm = memo(function TripForm({ onSubmit, pending }: Props) {
  const [origin, setOrigin] = useState<Place | null>(null)
  const [destination, setDestination] = useState<Place | null>(null)
  const [departure, setDeparture] = useState(() => toLocalInputValue(nextQuarterHour()))
  const [load, setLoad] = useState('40000')
  const [interval, setInterval] = useState<(typeof INTERVALS)[number]>(25)
  const [touched, setTouched] = useState(false)

  const loadNum = Number(load)
  const departDate = new Date(departure)
  const now = Date.now()
  const errors = {
    origin: !origin && 'Choose a starting point from the list',
    destination: !destination && 'Choose a destination from the list',
    same:
      origin && destination && origin.lat === destination.lat && origin.lon === destination.lon
        ? 'Origin and destination are the same'
        : false,
    departure: Number.isNaN(departDate.getTime())
      ? 'Enter a departure time'
      : departDate.getTime() < now - 60 * 60_000
        ? 'Departure is in the past'
        : departDate.getTime() > now + MAX_DAYS_AHEAD * 86_400_000
          ? `Departure must be within ${MAX_DAYS_AHEAD} days (forecast range)`
          : false,
    load:
      load === '' || !Number.isFinite(loadNum) || loadNum < 0 || loadNum > MAX_LOAD
        ? `Load must be 0–${MAX_LOAD.toLocaleString()} lb`
        : false,
  }
  const valid = !Object.values(errors).some(Boolean)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (!valid || !origin || !destination) return
    onSubmit({
      origin,
      destination,
      departure: localInputToIso(departure),
      load_lbs: loadNum,
      interval_mi: interval,
    })
  }

  const show = (msg: string | boolean) =>
    touched && typeof msg === 'string' ? <p className="mt-1.5 text-[13px] text-red-600">{msg}</p> : null

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div>
        <PlaceInput
          label="Origin"
          placeholder="Search a city or address"
          value={origin}
          onChange={setOrigin}
          marker="origin"
        />
        {show(errors.origin)}
      </div>
      <div>
        <PlaceInput
          label="Destination"
          placeholder="Search a city or address"
          value={destination}
          onChange={setDestination}
          marker="destination"
        />
        {show(errors.destination || errors.same)}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
        <div>
          <label htmlFor="departure" className={LABEL}>
            Departure <span className="font-normal text-fg-subtle">{localTimeZone}</span>
          </label>
          <input
            id="departure"
            type="datetime-local"
            className={`${FIELD} px-3`}
            value={departure}
            onChange={(e) => setDeparture(e.target.value)}
          />
          {show(errors.departure)}
        </div>
        <div>
          <label htmlFor="load" className={LABEL}>
            Load weight
          </label>
          <div className="relative">
            <input
              id="load"
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_LOAD}
              step={500}
              className={`${FIELD} pr-9 pl-3`}
              value={load}
              onChange={(e) => setLoad(e.target.value)}
            />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-fg-subtle">
              lb
            </span>
          </div>
          {show(errors.load)}
        </div>
      </div>

      <fieldset>
        <legend className={LABEL}>Weather checkpoint every</legend>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
          {INTERVALS.map((mi) => (
            <label
              key={mi}
              className={`cursor-pointer rounded-md py-1.5 text-center text-sm font-medium transition has-focus-visible:ring-2 has-focus-visible:ring-brand-500 ${
                interval === mi
                  ? 'bg-surface text-fg shadow-[0_1px_3px_rgb(16_24_40/0.1)]'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              <input
                type="radio"
                name="interval"
                value={mi}
                checked={interval === mi}
                onChange={() => setInterval(mi)}
                className="sr-only"
              />
              {mi} mi
            </label>
          ))}
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={pending}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-500 text-sm font-semibold text-on-brand shadow-[0_1px_2px_rgb(16_24_40/0.1),inset_0_1px_0_rgb(255_255_255/0.12)] transition hover:bg-brand-600 focus-visible:ring-4 focus-visible:ring-brand-200 focus-visible:outline-none active:bg-brand-700 disabled:cursor-wait disabled:opacity-70"
      >
        {pending && (
          <span className="size-4 animate-spin rounded-full border-2 border-on-brand/30 border-t-on-brand" />
        )}
        {pending ? 'Checking routes and weather…' : 'Find safest route'}
      </button>
    </form>
  )
})
