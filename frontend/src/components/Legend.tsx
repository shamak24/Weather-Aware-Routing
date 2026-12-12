import { RISK_FILL, RISK_LABEL, RISK_LEVELS } from '../lib/risk'

export function Legend() {
  return (
    <ul
      className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-fg-3"
      aria-label="Risk levels"
    >
      {RISK_LEVELS.map((k) => (
        <li key={k} className="flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-full" style={{ background: RISK_FILL[k] }} />
          {RISK_LABEL[k]}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span className="flex size-4 items-center justify-center rounded-full bg-brand-500 text-[8px] font-bold text-on-brand">
          A
        </span>
        Truck position
      </li>
    </ul>
  )
}
