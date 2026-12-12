import { useCallback, useEffect, useState } from 'react'

export type Appearance = 'light' | 'dark' | 'system'
export type Accent = 'blue' | 'cyan' | 'graphite'

export interface ThemeState {
  appearance: Appearance
  accent: Accent
}

export interface ResolvedTheme extends ThemeState {
  dark: boolean
  accentRgb: [number, number, number]
  onAccentRgb: [number, number, number]
}

const STORAGE_KEY = 'wa-theme'
const DEFAULTS: ThemeState = { appearance: 'system', accent: 'blue' }
const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

function load(): ThemeState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS
  } catch {
    return DEFAULTS
  }
}

function save(state: ThemeState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    return
  }
}

function cssColor(name: string): [number, number, number] {
  const probe = document.createElement('span')
  probe.style.color = `var(${name})`
  document.body.appendChild(probe)
  const match = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g) ?? ['0', '0', '0']
  probe.remove()
  return [Number(match[0]), Number(match[1]), Number(match[2])]
}

function resolve(state: ThemeState): ResolvedTheme {
  const dark = state.appearance === 'dark' || (state.appearance === 'system' && darkQuery().matches)
  const root = document.documentElement
  root.dataset.theme = dark ? 'dark' : 'light'
  root.dataset.accent = state.accent
  return { ...state, dark, accentRgb: cssColor('--accent'), onAccentRgb: cssColor('--on-accent') }
}

export function useTheme() {
  const [state, setState] = useState<ThemeState>(load)
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolve(load()))

  useEffect(() => {
    save(state)
    setResolved(resolve(state))
    if (state.appearance !== 'system') return
    const query = darkQuery()
    const onChange = () => setResolved(resolve(state))
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [state])

  const setAppearance = useCallback((appearance: Appearance) => setState((s) => ({ ...s, appearance })), [])
  const setAccent = useCallback((accent: Accent) => setState((s) => ({ ...s, accent })), [])

  return { theme: resolved, setAppearance, setAccent }
}
