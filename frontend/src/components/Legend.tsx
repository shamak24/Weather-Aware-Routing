import { RISK_HEX, RISK_LABEL, RISK_LEVELS } from '../lib/risk'

export function Legend() {
  return (
    <div className="pointer-events-auto rounded-lg border border-slate-200 bg-white/95 px-2.5 py-2 text-[11px] shadow-md backdrop-blur">
      <p className="mb-1 font-medium text-slate-700">Risk</p>
      <ul className="space-y-0.5">
        {RISK_LEVELS.map((k) => (
          <li key={k} className="flex items-center gap-1.5 text-slate-600">
            <span className="h-1.5 w-4 rounded-full" style={{ background: RISK_HEX[k] }} />
            {RISK_LABEL[k]}
          </li>
        ))}
      </ul>
      <div className="mt-1.5 space-y-0.5 border-t border-slate-100 pt-1.5 text-slate-600">
        <p className="flex items-center gap-1.5">
          <span className="flex size-3.5 items-center justify-center rounded-full bg-slate-900 text-[8px] font-bold text-white">
            A
          </span>
          Truck at slider time
        </p>
        <p className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full border-2 border-white bg-slate-900 shadow" /> Origin
          <span className="ml-1.5 size-2.5 rounded-full border-2 border-white bg-sky-600 shadow" />{' '}
          Destination
        </p>
      </div>
    </div>
  )
}
