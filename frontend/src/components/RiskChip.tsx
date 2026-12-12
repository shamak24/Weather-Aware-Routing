import type { RiskKey } from '../api/types'
import { RISK_FILL, RISK_LABEL, riskBadgeStyle } from '../lib/risk'

export function RiskChip({ level, small = false }: { level: RiskKey; small?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full font-medium whitespace-nowrap ${
        small ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      }`}
      style={riskBadgeStyle(level)}
    >
      {RISK_LABEL[level]}
    </span>
  )
}

export function RiskDot({ level, size = 'sm' }: { level: RiskKey; size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 rounded-full ${size === 'md' ? 'size-2.5' : 'size-2'}`}
      style={{ background: RISK_FILL[level] }}
    />
  )
}
