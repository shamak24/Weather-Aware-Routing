import { useEffect, useRef, useState } from 'react'

import type { Accent, Appearance, ResolvedTheme } from '../hooks/useTheme'
import { MonitorIcon, MoonIcon, PaletteIcon, SunIcon } from './Icons'

const APPEARANCES: { key: Appearance; label: string; icon: typeof SunIcon }[] = [
  { key: 'light', label: 'Light', icon: SunIcon },
  { key: 'dark', label: 'Dark', icon: MoonIcon },
  { key: 'system', label: 'System', icon: MonitorIcon },
]

const ACCENTS: { key: Accent; label: string; light: string; dark: string }[] = [
  { key: 'blue', label: 'Cobalt', light: '#2f6bff', dark: '#4d82ff' },
  { key: 'cyan', label: 'Cyan', light: '#0891b2', dark: '#22c3e0' },
  { key: 'graphite', label: 'Graphite', light: '#18181b', dark: '#f4f4f5' },
]

interface Props {
  theme: ResolvedTheme
  onAppearance: (a: Appearance) => void
  onAccent: (a: Accent) => void
}

export function ThemeMenu({ theme, onAppearance, onAccent }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition ${
          open ? 'bg-muted text-fg' : 'text-fg-3 hover:bg-muted hover:text-fg'
        }`}
      >
        <PaletteIcon className="size-4" />
        <span className="hidden sm:inline">Theme</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Theme settings"
          className="absolute top-full right-0 z-30 mt-2 w-64 rounded-xl border border-line bg-surface p-3 shadow-[var(--shadow-float)]"
        >
          <p className="mb-2 text-[11px] font-semibold tracking-wide text-fg-muted uppercase">Appearance</p>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Appearance">
            {APPEARANCES.map(({ key, label, icon: Icon }) => {
              const active = theme.appearance === key
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onAppearance(key)}
                  className={`flex flex-col items-center gap-1.5 rounded-lg border py-2.5 text-xs font-medium transition ${
                    active
                      ? 'border-brand-500 bg-brand-50 text-fg'
                      : 'border-line text-fg-3 hover:border-line-strong hover:text-fg'
                  }`}
                >
                  <Icon className="size-[18px]" />
                  {label}
                </button>
              )
            })}
          </div>

          <p className="mt-4 mb-2 text-[11px] font-semibold tracking-wide text-fg-muted uppercase">Accent</p>
          <div className="space-y-1" role="radiogroup" aria-label="Accent colour">
            {ACCENTS.map(({ key, label, light, dark }) => {
              const active = theme.accent === key
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onAccent(key)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition ${
                    active ? 'bg-muted font-medium text-fg' : 'text-fg-3 hover:bg-subtle hover:text-fg'
                  }`}
                >
                  <span
                    className="size-4 rounded-full ring-2 ring-surface"
                    style={{
                      background: theme.dark ? dark : light,
                      boxShadow: `0 0 0 3px ${active ? (theme.dark ? dark : light) + '55' : 'transparent'}`,
                    }}
                  />
                  {label}
                  {active && (
                    <svg viewBox="0 0 16 16" className="ml-auto size-3.5 text-brand-500" aria-hidden>
                      <path
                        d="m3.5 8.5 3 3 6-7"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
