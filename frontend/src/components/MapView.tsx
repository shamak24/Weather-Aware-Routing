import type { PickingInfo } from '@deck.gl/core'
import { IconLayer, PathLayer, ScatterplotLayer, SolidPolygonLayer, TextLayer } from '@deck.gl/layers'
import { MapboxOverlay, type MapboxOverlayProps } from '@deck.gl/mapbox'
import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useEffect, useMemo, useRef, useState } from 'react'
import Map, { Marker, NavigationControl, Popup, useMap, type MapRef } from 'react-map-gl/maplibre'

import type { Checkpoint, Heatmap, LonLat, RiskKey, Route, TripPlan } from '../api/types'
import type { ResolvedTheme } from '../hooks/useTheme'
import { formatDayTime, formatDurationShort } from '../lib/format'
import { bearingAt, boundsOf, mileAtElapsed, positionAtMile, travelledPath } from '../lib/geo'
import { RISK_LABEL, RISK_RGB, riskFromScore } from '../lib/risk'
import { RiskChip, RiskDot } from './RiskChip'
import type { HeatVariable } from './TimeControls'

setWorkerUrl(workerUrl)

const LIGHT_BASEMAP = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'
const DARK_BASEMAP = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
const INITIAL_VIEW = { longitude: -96, latitude: 38.5, zoom: 3.6 }

function DeckOverlay(props: MapboxOverlayProps) {
  const { current: mapRef } = useMap()
  const overlayRef = useRef<MapboxOverlay | null>(null)

  useEffect(() => {
    if (!mapRef) return
    const map = mapRef.getMap()
    const overlay = new MapboxOverlay({})
    map.addControl(overlay)
    overlayRef.current = overlay
    return () => {
      overlayRef.current = null
      if (map.hasControl(overlay)) map.removeControl(overlay)
    }
  }, [mapRef])

  useEffect(() => {
    overlayRef.current?.setProps(props)
  })

  return null
}

interface SegmentDatum {
  routeId: string
  path: LonLat[]
  color: [number, number, number]
}

interface CheckpointDatum extends Checkpoint {
  routeId: string
  routeName: string
  index: number
  selected: boolean
}

const LABEL_AT = [0.4, 0.55, 0.7]

const arrowIcon = (fill: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">` +
      `<path d="M32 5 53 57 32 45 11 57Z" fill="${fill}" stroke="#fff" stroke-width="5" stroke-linejoin="round"/></svg>`,
  )}`

type RGB = [number, number, number]

const toHex = (rgb: RGB) => `#${rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`

function mapPalette(theme: ResolvedTheme) {
  const dark = theme.dark
  const otherTruck: RGB = dark ? [161, 161, 170] : [63, 63, 70]
  return {
    basemap: dark ? DARK_BASEMAP : LIGHT_BASEMAP,
    risk: (dark ? { ...RISK_RGB, no_travel: [244, 244, 245] } : RISK_RGB) as Record<RiskKey, RGB>,
    casing: (dark ? [12, 14, 19] : [255, 255, 255]) as RGB,
    stroke: (dark ? [19, 22, 28] : [255, 255, 255]) as RGB,
    origin: (dark ? [238, 240, 243] : [24, 24, 27]) as RGB,
    labelBg: (dark ? [19, 22, 28] : [255, 255, 255]) as RGB,
    labelFg: (dark ? [238, 240, 243] : [24, 24, 27]) as RGB,
    accent: theme.accentRgb,
    onAccent: theme.onAccentRgb,
    arrowSelected: arrowIcon(toHex(theme.accentRgb)),
    arrowOther: arrowIcon(toHex(otherTruck)),
  }
}

interface TruckDatum {
  id: string
  position: LonLat
  bearing: number
  mile: number
  arrived: boolean
  selected: boolean
}

const TOOLTIP_STYLE = {
  background: 'var(--color-surface)',
  color: 'var(--color-fg)',
  border: '1px solid var(--color-line)',
  borderRadius: '10px',
  boxShadow: 'var(--shadow-float)',
  padding: '8px 11px',
}

interface HeatCell {
  index: number
  polygon: LonLat[]
}

interface Props {
  plan: TripPlan | null
  selectedId: string | null
  hoveredId: string | null
  onSelectRoute: (id: string) => void
  activeCheckpoint: number | null
  onCheckpoint: (index: number | null) => void
  heatmap: Heatmap | null
  heatVariable: HeatVariable
  showHeat: boolean
  hour: number
  sliderStart: Date | null
  playing: boolean
  theme: ResolvedTheme
  fitPadding: { top: number; right: number; bottom: number; left: number }
}

export function MapView({
  plan,
  selectedId,
  hoveredId,
  onSelectRoute,
  activeCheckpoint,
  onCheckpoint,
  heatmap,
  heatVariable,
  showHeat,
  hour,
  sliderStart,
  playing,
  theme,
  fitPadding,
}: Props) {
  const mapRef = useRef<MapRef>(null)
  const [cursor, setCursor] = useState<string>('grab')
  const routes = useMemo(() => plan?.routes ?? [], [plan])
  const pal = useMemo(() => mapPalette(theme), [theme])
  const selected = routes.find((r) => r.id === selectedId) ?? null

  useEffect(() => {
    if (!plan || !mapRef.current) return
    const [sw, ne] = boundsOf(plan.routes)
    const map = mapRef.current
    map.resize()
    map.fitBounds([sw, ne], { padding: fitPadding, duration: 800 })
  }, [plan, fitPadding])

  useEffect(() => {
    if (activeCheckpoint == null || !selected || !mapRef.current) return
    const cp = selected.checkpoints[activeCheckpoint]
    if (!cp) return
    const map = mapRef.current
    if (!map.getBounds().contains([cp.lon, cp.lat])) {
      map.easeTo({ center: [cp.lon, cp.lat], duration: 600 })
    }
  }, [activeCheckpoint, selected])

  const segmentData = useMemo(() => {
    const out: SegmentDatum[] = []
    for (const r of routes)
      for (const s of r.segments) out.push({ routeId: r.id, path: s.path, color: pal.risk[s.level] })
    return out
  }, [routes, pal])

  const heatCells = useMemo<HeatCell[]>(() => {
    if (!heatmap) return []
    const hl = heatmap.cell_deg.lat / 2
    const hn = heatmap.cell_deg.lon / 2
    return heatmap.points.map(([lon, lat], index) => ({
      index,
      polygon: [
        [lon - hn, lat - hl],
        [lon + hn, lat - hl],
        [lon + hn, lat + hl],
        [lon - hn, lat + hl],
      ],
    }))
  }, [heatmap])

  const endpoints = useMemo(() => {
    const first = routes[0]?.checkpoints
    if (!first) return []
    const [o, d] = [first[0], first[first.length - 1]]
    type Endpoint = { position: LonLat; color: [number, number, number] }
    const points: Endpoint[] = [
      { position: [o.lon, o.lat], color: pal.origin },
      { position: [d.lon, d.lat], color: pal.accent },
    ]
    return points
  }, [routes, pal])

  const heatHour = heatmap ? Math.min(Math.round(hour), heatmap.times.length - 1) : 0

  const trucks = useMemo<TruckDatum[]>(() => {
    if (!plan || !sliderStart) return []
    const departure = new Date(plan.request.departure).getTime()
    const elapsed = (sliderStart.getTime() + hour * 3_600_000 - departure) / 1000
    return routes.map((r) => {
      const mile = mileAtElapsed(r, elapsed)
      return {
        id: r.id,
        position: positionAtMile(r, mile),
        bearing: bearingAt(r, mile),
        mile,
        arrived: elapsed >= r.duration_s,
        selected: r.id === selectedId,
      }
    })
  }, [plan, routes, sliderStart, hour, selectedId])

  const trail = useMemo(() => {
    const truck = trucks.find((t) => t.selected)
    if (!selected || !truck || truck.mile <= 0) return []
    return [{ path: travelledPath(selected, truck.mile) }]
  }, [selected, trucks])

  const isFocus = (id: string) => id === selectedId || id === hoveredId

  const [otherSegments, focusSegments] = useMemo(() => {
    const focus = (id: string) => id === selectedId || id === hoveredId
    return [segmentData.filter((d) => !focus(d.routeId)), segmentData.filter((d) => focus(d.routeId))]
  }, [segmentData, selectedId, hoveredId])

  const checkpointData = useMemo<CheckpointDatum[]>(() => {
    const out: CheckpointDatum[] = []
    for (const r of routes) {
      if (r.id === selectedId) continue
      r.checkpoints.forEach((c, index) =>
        out.push({ ...c, routeId: r.id, routeName: r.name, index, selected: false }),
      )
    }
    for (const r of routes) {
      if (r.id !== selectedId) continue
      r.checkpoints.forEach((c, index) =>
        out.push({ ...c, routeId: r.id, routeName: r.name, index, selected: true }),
      )
    }
    return out
  }, [routes, selectedId])

  const routeLabels = useMemo(
    () =>
      routes.map((r, i) => {
        const [lon, lat] = positionAtMile(r, r.distance_mi * LABEL_AT[i % LABEL_AT.length])
        return { route: r, lon, lat }
      }),
    [routes],
  )

  const layers = [
    showHeat &&
      heatmap &&
      new SolidPolygonLayer<HeatCell>({
        id: 'heat-cells',
        data: heatCells,
        getPolygon: (d) => d.polygon,
        getFillColor: (d) => {
          const v = heatmap.values[heatVariable][heatHour * heatmap.points.length + d.index]
          const key = riskFromScore(v)
          return [...pal.risk[key], key === 'low' ? (theme.dark ? 46 : 34) : key === 'no_travel' ? 150 : 125]
        },
        updateTriggers: { getFillColor: [heatHour, heatVariable, heatmap, pal] },
        transitions: { getFillColor: 180 },
        pickable: true,
      }),
    new PathLayer<SegmentDatum>({
      id: 'route-casing',
      data: segmentData,
      getPath: (d) => d.path,
      getColor: (d) => [...pal.casing, isFocus(d.routeId) ? 255 : 160],
      getWidth: (d) => (isFocus(d.routeId) ? 11 : 7),
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
      updateTriggers: { getColor: [selectedId, hoveredId, pal], getWidth: [selectedId, hoveredId] },
    }),
    new PathLayer<SegmentDatum>({
      id: 'routes-other',
      data: otherSegments,
      getPath: (d) => d.path,
      getColor: (d) => [...d.color, 150],
      getWidth: 4,
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
      pickable: true,
    }),
    new PathLayer<SegmentDatum>({
      id: 'routes-focus',
      data: focusSegments,
      getPath: (d) => d.path,
      getColor: (d) => [...d.color, 255],
      getWidth: (d) => (d.routeId === selectedId ? 7 : 5),
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
      pickable: true,
      updateTriggers: { getWidth: selectedId },
    }),
    new PathLayer<{ path: LonLat[] }>({
      id: 'trail',
      data: trail,
      getPath: (d) => d.path,
      getColor: [...pal.accent, 235],
      updateTriggers: { getColor: pal },
      getWidth: 7,
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
    }),
    new ScatterplotLayer<CheckpointDatum>({
      id: 'checkpoints',
      data: checkpointData,
      getPosition: (d) => [d.lon, d.lat],
      getFillColor: (d) => [...pal.risk[d.level], d.selected ? 255 : 210],
      getLineColor: (d) => (d.selected && d.index === activeCheckpoint ? pal.accent : pal.stroke),
      getRadius: (d) => (!d.selected ? 3.5 : d.index === activeCheckpoint ? 8 : 5.5),
      getLineWidth: (d) => (d.selected ? 2 : 1.25),
      radiusUnits: 'pixels',
      lineWidthUnits: 'pixels',
      stroked: true,
      pickable: true,
      updateTriggers: {
        getFillColor: pal,
        getLineColor: [activeCheckpoint, pal],
        getRadius: activeCheckpoint,
      },
    }),
    new ScatterplotLayer({
      id: 'endpoints',
      data: endpoints,
      getPosition: (d) => d.position,
      getFillColor: (d) => d.color,
      getLineColor: pal.stroke,
      getRadius: 7,
      radiusUnits: 'pixels',
      stroked: true,
      lineWidthUnits: 'pixels',
      getLineWidth: 2.5,
    }),
    new ScatterplotLayer<TruckDatum>({
      id: 'truck-halo',
      data: trucks.filter((t) => t.selected),
      getPosition: (d) => d.position,
      getFillColor: [...pal.accent, theme.dark ? 70 : 45],
      getRadius: 22,
      radiusUnits: 'pixels',
    }),
    new IconLayer<TruckDatum>({
      id: 'trucks',
      data: trucks,
      getPosition: (d) => d.position,
      getIcon: (d) => ({
        url: d.selected ? pal.arrowSelected : pal.arrowOther,
        width: 64,
        height: 64,
        anchorX: 32,
        anchorY: 32,
      }),
      getSize: (d) => (d.selected ? 34 : 26),
      sizeUnits: 'pixels',
      getAngle: (d) => -d.bearing,
      getColor: (d) => [255, 255, 255, d.arrived && !d.selected ? 140 : 255],
      updateTriggers: { getIcon: [selectedId, pal], getSize: selectedId },
    }),
    new TextLayer<TruckDatum>({
      id: 'truck-labels',
      data: trucks,
      getPosition: (d) => d.position,
      getText: (d) => d.id,
      getPixelOffset: [0, 26],
      getSize: 11,
      getColor: (d) => (d.selected ? pal.onAccent : pal.labelFg),
      background: true,
      getBackgroundColor: (d) => (d.selected ? pal.accent : pal.labelBg),
      backgroundPadding: [5, 2],
      fontWeight: 700,
      fontFamily: 'Inter, system-ui, sans-serif',
      updateTriggers: { getColor: [selectedId, pal], getBackgroundColor: [selectedId, pal] },
    }),
  ]

  const onClick = (info: PickingInfo) => {
    const layerId = info.layer?.id
    if (layerId === 'checkpoints') {
      const d = info.object as CheckpointDatum
      if (d.routeId !== selectedId) onSelectRoute(d.routeId)
      onCheckpoint(d.index)
    } else if (layerId === 'routes-other' || layerId === 'routes-focus') {
      onSelectRoute((info.object as SegmentDatum).routeId)
      onCheckpoint(null)
    } else {
      onCheckpoint(null)
    }
  }

  const getTooltip = (info: PickingInfo) => {
    if (info.layer?.id === 'checkpoints' && info.object) {
      const d = info.object as CheckpointDatum
      return {
        html:
          `<div style="font:12px Inter,system-ui,sans-serif;line-height:1.55">` +
          `<b>${d.routeName}</b> <span style="color:var(--color-fg-muted)">· mile ${d.mile.toFixed(0)}</span><br/>` +
          `<span style="color:var(--color-fg-3);font-variant-numeric:tabular-nums">` +
          `ETA ${formatDayTime(d.eta)} · ${RISK_LABEL[d.level]}</span></div>`,
        style: TOOLTIP_STYLE,
      }
    }
    if (info.layer?.id !== 'heat-cells' || !heatmap || !info.object) return null
    const i = heatHour * heatmap.points.length + (info.object as HeatCell).index
    const v = heatmap.values
    const level = riskFromScore(v.risk[i])
    return {
      html:
        `<div style="font:12px Inter,system-ui,sans-serif;line-height:1.55">` +
        `<b>${RISK_LABEL[level]}</b> <span style="color:var(--color-fg-muted)">· ${formatDayTime(heatmap.times[heatHour])}</span><br/>` +
        `<span style="color:var(--color-fg-3);font-variant-numeric:tabular-nums">` +
        `${v.wind_mph[i].toFixed(0)} mph · ${v.rain_in_hr[i].toFixed(2)}″ rain · ${v.snow_in_hr[i].toFixed(1)}″ snow</span></div>`,
      style: TOOLTIP_STYLE,
    }
  }

  const popupCheckpoint = selected && activeCheckpoint != null ? selected.checkpoints[activeCheckpoint] : null

  return (
    <Map
      ref={mapRef}
      initialViewState={INITIAL_VIEW}
      mapStyle={pal.basemap}
      style={{ width: '100%', height: '100%', isolation: 'isolate' }}
      cursor={cursor}
      dragRotate={false}
      touchPitch={false}
      attributionControl={{ compact: true }}
    >
      <NavigationControl position="top-right" showCompass={false} />
      <DeckOverlay
        layers={layers.filter(Boolean)}
        onClick={onClick}
        getTooltip={getTooltip}
        onHover={(info) => {
          const id = info.layer?.id
          setCursor(id && id !== 'heat-cells' ? 'pointer' : 'grab')
        }}
      />
      {!playing &&
        routeLabels.map(({ route, lon, lat }) => (
          <Marker key={route.id} longitude={lon} latitude={lat} anchor="bottom" offset={[0, -10]}>
            <RouteLabel
              route={route}
              selected={route.id === selectedId}
              recommended={route.id === plan?.recommendation.route_id}
              onClick={() => {
                onSelectRoute(route.id)
                onCheckpoint(null)
              }}
            />
          </Marker>
        ))}
      {popupCheckpoint && selected && (
        <CheckpointPopup cp={popupCheckpoint} route={selected} onClose={() => onCheckpoint(null)} />
      )}
    </Map>
  )
}

function RouteLabel({
  route,
  selected,
  recommended,
  onClick,
}: {
  route: Route
  selected: boolean
  recommended: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      aria-label={`Select ${route.name}`}
      className={`flex items-center gap-2 rounded-full border bg-surface py-1 pr-3 pl-1 text-left whitespace-nowrap shadow-[var(--shadow-float)] transition ${
        selected ? 'border-brand-500 ring-4 ring-brand-100' : 'border-line hover:border-line-strong'
      }`}
    >
      <span
        className={`flex size-5 items-center justify-center rounded-full text-[11px] font-semibold ${
          selected ? 'bg-brand-500 text-on-brand' : 'bg-muted text-fg-2'
        }`}
      >
        {route.id}
      </span>
      <span className="text-xs font-semibold text-fg tabular-nums">
        {formatDurationShort(route.duration_s)}
      </span>
      <span className="text-xs text-fg-muted tabular-nums">
        {Math.round(route.distance_mi).toLocaleString()} mi
      </span>
      <RiskDot level={route.summary.max_level} />
      {recommended && <span className="text-[11px] font-medium text-brand-600">Recommended</span>}
    </button>
  )
}

function CheckpointPopup({ cp, route, onClose }: { cp: Checkpoint; route: Route; onClose: () => void }) {
  const w = cp.weather
  const row = (label: string, value: string, level: Checkpoint['level']) => (
    <div className="flex items-center justify-between gap-6">
      <span className="text-fg-muted">{label}</span>
      <span className="flex items-center gap-2 font-medium text-fg tabular-nums">
        {value}
        <RiskDot level={level} />
      </span>
    </div>
  )
  return (
    <Popup
      longitude={cp.lon}
      latitude={cp.lat}
      onClose={onClose}
      closeOnClick={false}
      offset={12}
      maxWidth="290px"
      className="checkpoint-popup"
    >
      <div className="space-y-3 text-[13px] text-fg-2">
        <div className="pr-6">
          <p className="text-xs text-fg-muted">
            {route.name} · Mile {cp.mile.toFixed(0)}
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <RiskChip level={cp.level} />
            <span className="text-sm font-semibold text-fg">ETA {formatDayTime(cp.eta)}</span>
          </div>
        </div>
        <div className="space-y-1.5 border-t border-line-soft pt-3">
          {row(
            'Wind',
            `${w.wind_mph.toFixed(0)} mph${w.gust_mph ? ` (gust ${w.gust_mph.toFixed(0)})` : ''}`,
            cp.factors.wind,
          )}
          {row('Rain', `${w.rain_in_hr.toFixed(2)} in/hr`, cp.factors.rain)}
          {row('Snow', `${w.snow_in_hr.toFixed(2)} in/hr`, cp.factors.snow)}
        </div>
        {cp.drivers.length > 0 && (
          <ul className="space-y-1 rounded-lg bg-subtle px-3 py-2 text-xs text-fg-3">
            {cp.drivers.map((d) => (
              <li key={d} className="leading-snug">
                {d}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Popup>
  )
}
