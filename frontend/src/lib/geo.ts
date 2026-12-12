import type { LonLat, Route } from '../api/types'

const dist = (a: LonLat, b: LonLat) => {
  const k = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180))
  return Math.hypot((b[0] - a[0]) * k, b[1] - a[1])
}

function pointAlong(path: LonLat[], fraction: number): LonLat {
  if (path.length === 1 || fraction <= 0) return path[0]
  const lengths = path.slice(1).map((p, i) => dist(path[i], p))
  const total = lengths.reduce((s, l) => s + l, 0)
  let target = Math.min(fraction, 1) * total
  for (let i = 0; i < lengths.length; i++) {
    if (target <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] ? Math.min(target / lengths[i], 1) : 0
      const [a, b] = [path[i], path[i + 1]]
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    }
    target -= lengths[i]
  }
  return path[path.length - 1]
}

function pathUntil(path: LonLat[], fraction: number): LonLat[] {
  if (fraction >= 1) return path
  if (fraction <= 0 || path.length < 2) return [path[0]]
  const lengths = path.slice(1).map((p, i) => dist(path[i], p))
  let target = fraction * lengths.reduce((s, l) => s + l, 0)
  const out: LonLat[] = [path[0]]
  for (let i = 0; i < lengths.length; i++) {
    if (target <= lengths[i]) {
      const t = lengths[i] ? target / lengths[i] : 0
      const [a, b] = [path[i], path[i + 1]]
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      return out
    }
    target -= lengths[i]
    out.push(path[i + 1])
  }
  return out
}

export function travelledPath(route: Route, mile: number): LonLat[] {
  const out: LonLat[] = []
  for (const seg of route.segments) {
    if (mile <= seg.from_mile) break
    const span = seg.to_mile - seg.from_mile
    const part =
      mile >= seg.to_mile ? seg.path : pathUntil(seg.path, span > 0 ? (mile - seg.from_mile) / span : 1)
    out.push(...(out.length ? part.slice(1) : part))
  }
  return out
}

export function bearingAt(route: Route, mile: number): number {
  const total = route.distance_mi
  const a = positionAtMile(route, Math.max(0, Math.min(mile, total) - 1))
  const b = positionAtMile(route, Math.min(total, Math.max(mile, 0) + 1))
  const k = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180))
  return (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) * 180) / Math.PI
}

export function positionAtMile(route: Route, mile: number): LonLat {
  const segs = route.segments
  if (!segs.length) return [route.checkpoints[0].lon, route.checkpoints[0].lat]
  const seg = segs.find((s) => mile <= s.to_mile) ?? segs[segs.length - 1]
  const span = seg.to_mile - seg.from_mile
  return pointAlong(seg.path, span > 0 ? (mile - seg.from_mile) / span : 0)
}

export function mileAtElapsed(route: Route, elapsedS: number): number {
  const cps = route.checkpoints
  if (elapsedS <= 0) return 0
  for (let i = 1; i < cps.length; i++) {
    const [a, b] = [cps[i - 1], cps[i]]
    if (elapsedS <= b.elapsed_s) {
      const span = b.elapsed_s - a.elapsed_s
      const t = span > 0 ? (elapsedS - a.elapsed_s) / span : 1
      return a.mile + (b.mile - a.mile) * t
    }
  }
  return cps[cps.length - 1].mile
}

export function boundsOf(routes: Route[]): [LonLat, LonLat] {
  let [minLon, minLat, maxLon, maxLat] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const r of routes)
    for (const s of r.segments)
      for (const [lon, lat] of s.path) {
        minLon = Math.min(minLon, lon)
        maxLon = Math.max(maxLon, lon)
        minLat = Math.min(minLat, lat)
        maxLat = Math.max(maxLat, lat)
      }
  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ]
}

export function thinPath(route: Route, max = 300): [number, number][] {
  const all = route.segments.flatMap((s, i) => (i ? s.path.slice(1) : s.path))
  const step = Math.max(1, Math.ceil(all.length / max))
  const kept = all.filter((_, i) => i % step === 0)
  if (kept[kept.length - 1] !== all[all.length - 1]) kept.push(all[all.length - 1])
  return kept.map(([lon, lat]) => [lat, lon])
}
