export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(response.status, body?.detail ?? response.statusText)
  }
  return body as T
}

export interface HealthResponse {
  status: 'ok'
  providers: { tomtom_configured: boolean }
}

export const api = {
  health: () => request<HealthResponse>('/health'),
}
