import type { CSSProperties } from 'react'

import type { RiskKey } from '../api/types'

export const RISK_LEVELS: RiskKey[] = ['low', 'moderate', 'high', 'severe', 'no_travel']

export const RISK_LABEL: Record<RiskKey, string> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  severe: 'Severe',
  no_travel: 'No Travel',
}

// Ordered green → purple; chosen to stay distinguishable on the light basemap.
export const RISK_HEX: Record<RiskKey, string> = {
  low: '#16a34a',
  moderate: '#eab308',
  high: '#f97316',
  severe: '#dc2626',
  no_travel: '#7e22ce',
}

type RGB = [number, number, number]

function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export const RISK_RGB: Record<RiskKey, RGB> = Object.fromEntries(
  RISK_LEVELS.map((k) => [k, hexToRgb(RISK_HEX[k])]),
) as Record<RiskKey, RGB>

/** Backend numeric score (0–4) → key. */
export const riskFromScore = (score: number): RiskKey => RISK_LEVELS[Math.max(0, Math.min(4, score))]

/** Tailwind-free inline chip style for a level. */
export function riskChipStyle(level: RiskKey): CSSProperties {
  return {
    backgroundColor: `${RISK_HEX[level]}1f`,
    color: level === 'moderate' ? '#854d0e' : RISK_HEX[level],
    borderColor: `${RISK_HEX[level]}55`,
  }
}
