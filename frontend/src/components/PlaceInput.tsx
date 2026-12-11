import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'

import { api } from '../api/client'
import type { Place } from '../api/types'
import { useDebounced } from '../hooks/useDebounced'

interface Props {
  label: string
  placeholder: string
  value: Place | null
  onChange: (place: Place | null) => void
  marker: 'origin' | 'destination'
}

/** Accessible combobox: type to search, arrows to move, Enter to pick, Esc to close. */
export function PlaceInput({ label, placeholder, value, onChange, marker }: Props) {
  const id = useId()
  const [text, setText] = useState(value?.label ?? '')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const query = useDebounced(text.trim(), 250)
  const searching = open && query.length >= 2 && query !== value?.label

  const {
    data: results = [],
    isFetching,
    isError,
  } = useQuery({
    queryKey: ['geocode', query],
    queryFn: ({ signal }) => api.geocode(query, signal),
    enabled: searching,
    staleTime: 5 * 60_000,
  })

  const choose = (place: Place) => {
    onChange(place)
    setText(place.label)
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || !results.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % results.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i - 1 + results.length) % results.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(results[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const showList = searching && (results.length > 0 || (!isFetching && query.length >= 2))

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-600">
        {label}
      </label>
      <div className="relative">
        <span
          aria-hidden
          className={`absolute top-1/2 left-3 size-2.5 -translate-y-1/2 rounded-full ring-2 ring-white ${
            marker === 'origin' ? 'bg-slate-900' : 'bg-sky-600'
          }`}
        />
        <input
          id={id}
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showList && results.length ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-8 pl-8 text-sm shadow-xs outline-none placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
          placeholder={placeholder}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setActive(0)
            setOpen(true)
            if (value) onChange(null)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        {isFetching && (
          <span className="absolute top-1/2 right-3 size-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-slate-300 border-t-sky-600" />
        )}
      </div>
      {showList && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg"
        >
          {results.map((place, i) => (
            <li
              key={`${place.label}-${place.lat}-${place.lon}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer px-3 py-2 ${i === active ? 'bg-sky-50 text-sky-900' : 'text-slate-700'}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(place)}
            >
              {place.label}
            </li>
          ))}
          {!results.length && (
            <li className="px-3 py-2 text-slate-500">{isError ? 'Search failed' : 'No matches'}</li>
          )}
        </ul>
      )}
    </div>
  )
}
