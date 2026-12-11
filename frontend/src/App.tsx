import { useQuery } from '@tanstack/react-query'

import { api } from './api/client'
import { MapView } from './components/MapView'

export default function App() {
  const health = useQuery({ queryKey: ['health'], queryFn: api.health })

  return (
    <div className="flex h-full">
      <aside className="flex w-96 shrink-0 flex-col gap-4 border-r border-slate-200 bg-white p-5">
        <h1 className="text-lg font-semibold">Weather-Aware Truck Routing</h1>
        <p className="text-sm text-slate-500">Trip form and route options will go here.</p>
        <div className="mt-auto text-xs text-slate-500">
          API:{' '}
          {health.isPending
            ? 'checking…'
            : health.isError
              ? 'unreachable'
              : `ok · TomTom key ${health.data.providers.tomtom_configured ? 'set' : 'missing'}`}
        </div>
      </aside>
      <main className="relative flex-1">
        <MapView />
      </main>
    </div>
  )
}
