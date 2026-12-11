import type { RiskKey } from '../api/types'
import { RISK_LABEL, riskChipStyle } from '../lib/risk'

export function RiskChip({ level, small = false }: { level: RiskKey; small?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border font-medium whitespace-nowrap ${
        small ? 'px-1.5 py-px text-[10px]' : 'px-2 py-0.5 text-xs'
      }`}
      style={riskChipStyle(level)}
    >
      {RISK_LABEL[level]}
    </span>
  )
}
