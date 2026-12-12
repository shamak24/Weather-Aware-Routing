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

export const RISK_HEX: Record<RiskKey, string> = {
  low: '#7b93b5',
  moderate: '#e3a008',
  high: '#ec6a12',
  severe: '#dc2f3c',
  no_travel: '#18181b',
}

type RGB = [number, number, number]

function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export const RISK_RGB: Record<RiskKey, RGB> = Object.fromEntries(
  RISK_LEVELS.map((k) => [k, hexToRgb(RISK_HEX[k])]),
) as Record<RiskKey, RGB>

export const RISK_FILL: Record<RiskKey, string> = {
  ...RISK_HEX,
  no_travel: 'repeating-linear-gradient(135deg, #18181b 0 3px, #f4f4f5 3px 5px)',
}

export const riskFromScore = (score: number): RiskKey => RISK_LEVELS[Math.max(0, Math.min(4, score))]

export function riskBadgeStyle(level: RiskKey): CSSProperties {
  if (level === 'no_travel') {
    return {
      backgroundColor: RISK_HEX.no_travel,
      color: '#ffffff',
      boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.22)',
    }
  }
  return {
    backgroundColor: `${RISK_HEX[level]}24`,
    color: `var(--risk-${level}-fg)`,
    boxShadow: `inset 0 0 0 1px ${RISK_HEX[level]}45`,
  }
}
