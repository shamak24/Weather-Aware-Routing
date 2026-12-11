// Mirrors the JSON produced by backend/api/presenters.py. Coordinates are [lon, lat].

export type RiskKey = 'low' | 'moderate' | 'high' | 'severe' | 'no_travel'
export type LonLat = [number, number]

export interface Place {
  label: string
  lat: number
  lon: number
}

export interface PlanRequest {
  origin: Place
  destination: Place
  departure: string // ISO 8601 with offset
  load_lbs: number
  interval_mi: 10 | 25 | 50
}

export interface Checkpoint {
  mile: number
  lat: number
  lon: number
  eta: string
  elapsed_s: number
  level: RiskKey
  weather: {
    wind_mph: number
    gust_mph: number | null
    rain_in_hr: number
    snow_in_hr: number
  }
  factors: { wind: RiskKey; rain: RiskKey; snow: RiskKey }
  drivers: string[]
}

export interface Segment {
  from_mile: number
  to_mile: number
  level: RiskKey
  path: LonLat[]
}

export interface Route {
  id: string
  name: string
  rank: number
  distance_mi: number
  duration_s: number
  traffic_delay_s: number
  departure: string
  arrival: string
  summary: {
    miles_by_level: Record<RiskKey, number>
    avg_risk: number
    max_level: RiskKey
  }
  segments: Segment[]
  checkpoints: Checkpoint[]
}

export interface TripPlan {
  demo: boolean
  request: { departure: string; load_lbs: number; interval_mi: number }
  recommendation: {
    route_id: string | null
    ranking: string[]
    reason: string
    all_routes_blocked: boolean
  }
  routes: Route[]
}

export interface HeatmapRequest {
  paths: [number, number][][] // [lat, lon]
  start: string
  hours: number
  load_lbs: number
}

export interface Heatmap {
  demo: boolean
  start: string
  times: string[]
  spacing_mi: number
  cell_deg: { lat: number; lon: number }
  points: LonLat[]
  // Hour-major: value for point i at hour h is at h * points.length + i.
  values: {
    risk: number[]
    wind_level: number[]
    rain_level: number[]
    snow_level: number[]
    wind_mph: number[]
    rain_in_hr: number[]
    snow_in_hr: number[]
  }
}

export interface HealthResponse {
  status: 'ok'
  demo: boolean
  providers: { tomtom_configured: boolean }
}
