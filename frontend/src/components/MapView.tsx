import type { PickingInfo } from '@deck.gl/core'
import { PathLayer, ScatterplotLayer, SolidPolygonLayer, TextLayer } from '@deck.gl/layers'
import { MapboxOverlay, type MapboxOverlayProps } from '@deck.gl/mapbox'
import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useEffect, useMemo, useRef, useState } from 'react'
import Map, { NavigationControl, Popup, useControl, type MapRef } from 'react-map-gl/maplibre'

import type { Checkpoint, Heatmap, LonLat, Route, TripPlan } from '../api/types'
import { formatDayTime, formatMiles } from '../lib/format'
import { boundsOf, mileAtElapsed, positionAtMile } from '../lib/geo'
import { RISK_HEX, RISK_LABEL, RISK_RGB, riskFromScore } from '../lib/risk'
import type { HeatVariable } from './TimeControls'

// MapLibre 6 loads its web worker from a separate file that bundlers don't
// emit automatically; import it as an asset URL so it ships with the build.
setWorkerUrl(workerUrl)

// Muted basemap so risk colours stay readable. Free, no key required.
const BASEMAP_STYLE = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'
const INITIAL_VIEW = { longitude: -96, latitude: 38.5, zoom: 3.6 }

/**
 * deck.gl on its own canvas above the map. (Interleaved rendering would be nicer, but
 * deck.gl 9.4's interleaved mode is incompatible with MapLibre 6's custom-layer API.)
 * Popups are lifted above this canvas in index.css.
 */
function DeckOverlay(props: MapboxOverlayProps) {
  const overlay = useControl(() => new MapboxOverlay(props))
  overlay.setProps(props)
  return null
}

interface SegmentDatum {
  routeId: string
  path: LonLat[]
  color: [number, number, number]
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
  /** Hours since the slider's start (fractional while animating). */
  hour: number
  sliderStart: Date | null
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
}: Props) {
  const mapRef = useRef<MapRef>(null)
  const [cursor, setCursor] = useState<string>('grab')
  const routes = useMemo(() => plan?.routes ?? [], [plan])
  const selected = routes.find((r) => r.id === selectedId) ?? null

  // Fit the view to the routes whenever a new plan arrives.
  useEffect(() => {
    if (!plan || !mapRef.current) return
    const [sw, ne] = boundsOf(plan.routes)
    mapRef.current.fitBounds([sw, ne], {
      padding: { top: 60, bottom: 150, left: 60, right: 60 },
      duration: 800,
    })
  }, [plan])

  // Bring a checkpoint picked from the list into view.
  useEffect(() => {
    if (activeCheckpoint == null || !selected || !mapRef.current) return
    const cp = selected.checkpoints[activeCheckpoint]
    if (!cp) return
    const map = mapRef.current
    if (!map.getBounds().contains([cp.lon, cp.lat])) {
      map.easeTo({ center: [cp.lon, cp.lat], duration: 600 })
    }
  }, [activeCheckpoint, selected])

  // --- static per-plan layer data (unchanged while the slider moves) -----------
  const segmentData = useMemo(() => {
    const out: SegmentDatum[] = []
    for (const r of routes)
      for (const s of r.segments) out.push({ routeId: r.id, path: s.path, color: RISK_RGB[s.level] })
    return out
  }, [routes])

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
      { position: [o.lon, o.lat], color: [15, 23, 42] },
      { position: [d.lon, d.lat], color: [2, 132, 199] },
    ]
    return points
  }, [routes])

  // --- time-dependent data ----------------------------------------------------
  const heatHour = heatmap ? Math.min(Math.round(hour), heatmap.times.length - 1) : 0

  const trucks = useMemo(() => {
    if (!plan || !sliderStart) return []
    const departure = new Date(plan.request.departure).getTime()
    const elapsed = (sliderStart.getTime() + hour * 3_600_000 - departure) / 1000
    return routes.map((r) => ({
      id: r.id,
      position: positionAtMile(r, mileAtElapsed(r, elapsed)),
      arrived: elapsed >= r.duration_s,
      selected: r.id === selectedId,
    }))
  }, [plan, routes, sliderStart, hour, selectedId])

  const isFocus = (id: string) => id === selectedId || id === hoveredId

  // Stable data references: deck.gl recomputes a layer's GPU attributes whenever its
  // `data` changes identity, so nothing here may be rebuilt on slider ticks.
  const [otherSegments, focusSegments] = useMemo(() => {
    const focus = (id: string) => id === selectedId || id === hoveredId
    return [segmentData.filter((d) => !focus(d.routeId)), segmentData.filter((d) => focus(d.routeId))]
  }, [segmentData, selectedId, hoveredId])

  const checkpointData = useMemo(
    () => selected?.checkpoints.map((c, index) => ({ ...c, index })) ?? [],
    [selected],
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
          return [...RISK_RGB[key], key === 'low' ? 28 : 120]
        },
        updateTriggers: { getFillColor: [heatHour, heatVariable, heatmap] },
        transitions: { getFillColor: 180 },
        pickable: true,
      }),
    new PathLayer<SegmentDatum>({
      id: 'route-casing',
      data: segmentData,
      getPath: (d) => d.path,
      getColor: (d) => (isFocus(d.routeId) ? [255, 255, 255, 255] : [255, 255, 255, 160]),
      getWidth: (d) => (isFocus(d.routeId) ? 11 : 7),
      widthUnits: 'pixels',
      capRounded: true,
      jointRounded: true,
      updateTriggers: { getColor: [selectedId, hoveredId], getWidth: [selectedId, hoveredId] },
    }),
    // Unfocused routes first so the selected one draws on top.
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
    selected &&
      new ScatterplotLayer<Checkpoint & { index: number }>({
        id: 'checkpoints',
        data: checkpointData,
        getPosition: (d) => [d.lon, d.lat],
        getFillColor: (d) => RISK_RGB[d.level],
        getLineColor: (d) => (d.index === activeCheckpoint ? [15, 23, 42] : [255, 255, 255]),
        getRadius: (d) => (d.index === activeCheckpoint ? 8 : 5.5),
        radiusUnits: 'pixels',
        lineWidthUnits: 'pixels',
        getLineWidth: 2,
        stroked: true,
        pickable: true,
        updateTriggers: { getLineColor: activeCheckpoint, getRadius: activeCheckpoint },
      }),
    new ScatterplotLayer({
      id: 'endpoints',
      data: endpoints,
      getPosition: (d) => d.position,
      getFillColor: (d) => d.color,
      getLineColor: [255, 255, 255],
      getRadius: 7,
      radiusUnits: 'pixels',
      stroked: true,
      lineWidthUnits: 'pixels',
      getLineWidth: 2.5,
    }),
    sliderStart &&
      new ScatterplotLayer<(typeof trucks)[number]>({
        id: 'trucks',
        data: trucks,
        getPosition: (d) => d.position,
        getFillColor: (d) => (d.selected ? [15, 23, 42, 255] : [71, 85, 105, d.arrived ? 120 : 230]),
        getLineColor: [255, 255, 255],
        getRadius: (d) => (d.selected ? 11 : 9),
        radiusUnits: 'pixels',
        stroked: true,
        lineWidthUnits: 'pixels',
        getLineWidth: 2,
        updateTriggers: { getFillColor: selectedId, getRadius: selectedId },
      }),
    sliderStart &&
      new TextLayer<(typeof trucks)[number]>({
        id: 'truck-labels',
        data: trucks,
        getPosition: (d) => d.position,
        getText: (d) => d.id,
        getColor: [255, 255, 255],
        getSize: 11,
        fontWeight: 700,
        fontFamily: 'Inter, system-ui, sans-serif',
      }),
  ]

  const onClick = (info: PickingInfo) => {
    const layerId = info.layer?.id
    if (layerId === 'checkpoints') {
      onCheckpoint((info.object as { index: number }).index)
    } else if (layerId === 'routes-other' || layerId === 'routes-focus') {
      onSelectRoute((info.object as SegmentDatum).routeId)
      onCheckpoint(null)
    } else {
      onCheckpoint(null)
    }
  }

  const getTooltip = (info: PickingInfo) => {
    if (info.layer?.id !== 'heat-cells' || !heatmap || !info.object) return null
    const i = heatHour * heatmap.points.length + (info.object as HeatCell).index
    const v = heatmap.values
    const level = riskFromScore(v.risk[i])
    return {
      html:
        `<div style="font:12px Inter,system-ui,sans-serif">` +
        `<b style="color:${RISK_HEX[level]}">${RISK_LABEL[level]}</b> · ${formatDayTime(heatmap.times[heatHour])}<br/>` +
        `Wind ${v.wind_mph[i].toFixed(0)} mph · Rain ${v.rain_in_hr[i].toFixed(2)}″/h · Snow ${v.snow_in_hr[i].toFixed(1)}″/h</div>`,
      style: {
        background: 'white',
        color: '#0f172a',
        borderRadius: '8px',
        boxShadow: '0 4px 14px rgb(0 0 0 / .15)',
        padding: '6px 8px',
      },
    }
  }

  const popupCheckpoint = selected && activeCheckpoint != null ? selected.checkpoints[activeCheckpoint] : null

  return (
    <Map
      ref={mapRef}
      initialViewState={INITIAL_VIEW}
      mapStyle={BASEMAP_STYLE}
      style={{ width: '100%', height: '100%' }}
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
      {popupCheckpoint && selected && (
        <CheckpointPopup cp={popupCheckpoint} route={selected} onClose={() => onCheckpoint(null)} />
      )}
    </Map>
  )
}

function CheckpointPopup({ cp, route, onClose }: { cp: Checkpoint; route: Route; onClose: () => void }) {
  const w = cp.weather
  const row = (label: string, value: string, level: Checkpoint['level']) => (
    <div className="flex items-center justify-between gap-3">
      <span className="text-slate-500">{label}</span>
      <span className="tabular-nums">
        {value}{' '}
        <span
          className="ml-1 inline-block size-2 rounded-full align-middle"
          style={{ background: RISK_HEX[level] }}
        />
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
      maxWidth="260px"
      className="checkpoint-popup"
    >
      <div className="space-y-1.5 text-xs text-slate-800">
        <div className="flex items-center gap-2 pr-4">
          <span className="font-semibold">
            {route.name} · {formatMiles(cp.mile)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
            style={{ background: RISK_HEX[cp.level] }}
          >
            {RISK_LABEL[cp.level]}
          </span>
          <span className="text-slate-500">ETA {formatDayTime(cp.eta)}</span>
        </div>
        <div className="space-y-0.5 border-t border-slate-100 pt-1.5">
          {row(
            'Wind',
            `${w.wind_mph.toFixed(0)} mph${w.gust_mph ? ` (gusts ${w.gust_mph.toFixed(0)})` : ''}`,
            cp.factors.wind,
          )}
          {row('Rain', `${w.rain_in_hr.toFixed(2)} in/hr`, cp.factors.rain)}
          {row('Snow', `${w.snow_in_hr.toFixed(2)} in/hr`, cp.factors.snow)}
        </div>
        {cp.drivers.length > 0 && (
          <ul className="list-disc space-y-0.5 border-t border-slate-100 pt-1.5 pl-4 text-slate-600">
            {cp.drivers.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}
      </div>
    </Popup>
  )
}
