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
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-fg-2">
        {label}
      </label>
      <div className="relative">
        <span
          aria-hidden
          className={`absolute top-1/2 left-3.5 size-2.5 -translate-y-1/2 rounded-full ${
            marker === 'origin' ? 'border-2 border-fg bg-surface' : 'bg-brand-500 ring-3 ring-brand-100'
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
          className="h-10 w-full rounded-lg border border-line-strong bg-surface pr-9 pl-9 text-sm text-fg shadow-[0_1px_2px_rgb(16_24_40/0.05)] transition outline-none placeholder:text-fg-subtle hover:border-line-hover focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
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
          <span className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin rounded-full border-2 border-line border-t-brand-500" />
        )}
      </div>
      {showList && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-20 mt-1.5 max-h-64 w-full overflow-auto rounded-xl border border-line bg-surface p-1 text-sm shadow-[var(--shadow-float)]"
        >
          {results.map((place, i) => (
            <li
              key={`${place.label}-${place.lat}-${place.lon}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer rounded-lg px-3 py-2 ${
                i === active ? 'bg-muted text-fg' : 'text-fg-2'
              }`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(place)}
            >
              {place.label}
            </li>
          ))}
          {!results.length && (
            <li className="px-3 py-2 text-fg-muted">{isError ? 'Search failed' : 'No matches'}</li>
          )}
        </ul>
      )}
    </div>
  )
}
