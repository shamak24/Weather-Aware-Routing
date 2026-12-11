import { memo, useState } from 'react'

import type { Place, PlanRequest } from '../api/types'
import { localInputToIso, localTimeZone, nextQuarterHour, toLocalInputValue } from '../lib/format'
import { PlaceInput } from './PlaceInput'

const INTERVALS = [10, 25, 50] as const
const MAX_LOAD = 80_000
const MAX_DAYS_AHEAD = 7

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
    touched && typeof msg === 'string' ? <p className="mt-1 text-xs text-red-600">{msg}</p> : null

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <div>
        <PlaceInput
          label="From"
          placeholder="City or address"
          value={origin}
          onChange={setOrigin}
          marker="origin"
        />
        {show(errors.origin)}
      </div>
      <div>
        <PlaceInput
          label="To"
          placeholder="City or address"
          value={destination}
          onChange={setDestination}
          marker="destination"
        />
        {show(errors.destination || errors.same)}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3">
        <div>
          <label htmlFor="departure" className="mb-1 block text-xs font-medium text-slate-600">
            Departure <span className="font-normal text-slate-400">({localTimeZone})</span>
          </label>
          <input
            id="departure"
            type="datetime-local"
            className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm shadow-xs outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
            value={departure}
            onChange={(e) => setDeparture(e.target.value)}
          />
          {show(errors.departure)}
        </div>
        <div>
          <label htmlFor="load" className="mb-1 block text-xs font-medium text-slate-600">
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
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-8 pl-2.5 text-sm shadow-xs outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              value={load}
              onChange={(e) => setLoad(e.target.value)}
            />
            <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-slate-400">
              lb
            </span>
          </div>
          {show(errors.load)}
        </div>
      </div>

      <fieldset>
        <legend className="mb-1 block text-xs font-medium text-slate-600">Weather checkpoint every</legend>
        <div className="grid grid-cols-3 rounded-lg bg-slate-100 p-0.5">
          {INTERVALS.map((mi) => (
            <label
              key={mi}
              className={`cursor-pointer rounded-md py-1.5 text-center text-sm transition has-focus-visible:ring-2 has-focus-visible:ring-sky-500 ${
                interval === mi
                  ? 'bg-white font-medium text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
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
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-70"
      >
        {pending && (
          <span className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
        )}
        {pending ? 'Checking routes and weather…' : 'Find safest route'}
      </button>
    </form>
  )
})
