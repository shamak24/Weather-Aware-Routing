import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import Map, { NavigationControl } from 'react-map-gl/maplibre'

// MapLibre 6 loads its web worker from a separate file that bundlers don't
// emit automatically; import it as an asset URL so it ships with the build.
setWorkerUrl(workerUrl)

// Muted basemap so risk colours stay readable. Free, no key required.
const BASEMAP_STYLE = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'

const INITIAL_VIEW = { longitude: -96, latitude: 38.5, zoom: 3.6 }

export function MapView() {
  return (
    <Map initialViewState={INITIAL_VIEW} mapStyle={BASEMAP_STYLE} style={{ width: '100%', height: '100%' }}>
      <NavigationControl position="top-right" />
    </Map>
  )
}
