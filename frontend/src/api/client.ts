import type { Heatmap, HeatmapRequest, HealthResponse, Place, PlanRequest, TripPlan } from './types'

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
    response = await fetch(`/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    })
  } catch {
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
  health: () => request<HealthResponse>('/health'),
  geocode: (q: string, signal?: AbortSignal) =>
    request<{ results: Place[] }>(`/geocode?q=${encodeURIComponent(q)}`, { signal }).then((r) => r.results),
  plan: (body: PlanRequest) => post<TripPlan>('/trips/plan', body),
  heatmap: (body: HeatmapRequest, signal?: AbortSignal) => post<Heatmap>('/heatmap', body, signal),
}
