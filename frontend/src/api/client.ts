import type { Heatmap, HeatmapRequest, HealthResponse, Place, PlanRequest, TripPlan } from './types'

const API_BASE = `${(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')}/api`

export class ApiError extends Error {
  readonly status: number
  readonly fieldErrors?: Record<string, unknown>

  constructor(status: number, message: string, fieldErrors?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, 'Cannot reach the server. Check your connection.')
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(response.status, body?.detail ?? `Request failed (${response.status})`, body?.errors)
  }
  return body as T
}

const post = <T>(path: string, body: unknown, signal?: AbortSignal) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body), signal })

export const api = {
  health: (signal?: AbortSignal) => request<HealthResponse>('/health', { signal, cache: 'no-store' }),
  geocode: (q: string, signal?: AbortSignal) =>
    request<{ results: Place[] }>(`/geocode?q=${encodeURIComponent(q)}`, { signal }).then((r) => r.results),
  plan: (body: PlanRequest) => post<TripPlan>('/trips/plan', body),
  heatmap: (body: HeatmapRequest, signal?: AbortSignal) => post<Heatmap>('/heatmap', body, signal),
}
