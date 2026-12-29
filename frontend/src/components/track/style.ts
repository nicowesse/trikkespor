import { layers, namedFlavor } from '@protomaps/basemaps'
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'

import type { Coordinate, Segment } from '../../api'

export const colors = {
  low: 'hsl(120 85% 55%)',
  high: 'hsl(0 80% 55%)',
  missing: 'hsl(220 10% 65%)',
  casing: 'hsl(0 0% 100%)',
  arrow: 'hsl(300 80% 20%)',
  label: 'hsl(220 60% 25%)',
  accelerating: 'hsl(120 85% 40%)',
  steady: 'hsl(50 90% 60%)',
  braking: 'hsl(0 80% 55%)',
  calm: 'hsl(220 15% 82%)',
  uneasy: 'hsl(45 95% 55%)',
  tram: 'hsl(200 70% 55%)',
  jolt: 'hsl(285 70% 45%)',
}

export const lineWidths = { min: 3, max: 12 }
// In m/s, like the data. The typical speed gets the middle line width
export const speeds = { typical: 20 / 3.6, top: 70 / 3.6 }
// The peak jerk (m/s³) and force (m/s²) that count as fully uncomfortable.
// The jerk limit is also HARD_JOLT in the backend's comfort.rs
export const discomfortLimits = { jerk: 0.8, force: 1.2 }
export const spline = {
  smoothing: 0.8,
  tension: 0,
}

export const slideDuration = 400
export const snapping = { enabled: true, keepRight: true }
export const arrows = { minPush: 0.2, maxPush: 0.9, minSize: 0.3, maxSize: 0.8 }
// sameJolt is in ms, and matches SAME_JOLT in the backend's comfort.rs
export const jolts = { sameJolt: 3000, minRadius: 4, maxRadius: 10 }

const origin = window.location.origin
const features = {
  labels: /label|^places_/,
  pois: /^pois$/,
  roadSigns: /^roads_(oneway|shields)$/,
  buildings: /^buildings$/,
  landuse: /^(landuse_|landcover$)/,
  rail: /^roads_rail$/,
  boundaries: /^boundaries/,
}
const hidden: (keyof typeof features)[] = ['labels', 'pois', 'roadSigns']
const flavor = 'white'

const baseLayers = layers('protomaps', namedFlavor(flavor), { lang: 'nb' }).filter(
  (l) => !hidden.some((feature) => features[feature].test(l.id)),
)

// Coordinate-bounds of Oslo
export const defaultBounds: [Coordinate, Coordinate] = [
  [10.65, 59.88],
  [10.85, 59.96],
]

const tramLayer: LayerSpecification = {
  id: 'tram-tracks',
  type: 'line',
  source: 'trams',
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: {
    'line-color': colors.tram,
    'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 14, 1.5, 18, 5],
  },
}

const tramStopLayers: LayerSpecification[] = [
  {
    id: 'tram-stops',
    type: 'circle',
    source: 'protomaps',
    'source-layer': 'pois',
    filter: ['==', ['get', 'kind'], 'tram_stop'],
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 3, 18, 7],
      'circle-color': colors.casing,
      'circle-stroke-color': colors.tram,
      'circle-stroke-width': 2,
    },
  },
  {
    id: 'tram-stop-names',
    type: 'symbol',
    source: 'protomaps',
    'source-layer': 'pois',
    filter: ['==', ['get', 'kind'], 'tram_stop'],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12,
      'text-offset': [0, 0.8],
      'text-anchor': 'top',
    },
    paint: {
      'text-color': colors.label,
      'text-halo-color': colors.casing,
      'text-halo-width': 1.5,
    },
  },
]

export const mapStyle: StyleSpecification = {
  version: 8,
  glyphs: `${origin}/map/fonts/{fontstack}/{range}.pbf`,
  sprite: `${origin}/map/sprites/v4/${flavor}`,
  sources: {
    protomaps: {
      type: 'vector',
      url: `pmtiles://${origin}/map/oslo.pmtiles`,
      attribution:
        '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>',
    },
    trams: { type: 'geojson', data: `${origin}/map/trams.geojson` },
  },
  layers: [
    ...baseLayers.filter((l) => l.type !== 'symbol'),
    tramLayer,
    ...baseLayers.filter((l) => l.type === 'symbol'),
    ...tramStopLayers,
  ],
}

// The host must also be allowed by connect-src in the Caddyfile
export const satellite = {
  tiles: [
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  ],
  tileSize: 256,
  maxzoom: 19,
  attribution: 'Powered by Esri | Esri, Maxar, Earthstar Geographics, and the GIS User Community',
}

type Range = { low: number; high: number }
type WidthRange = Range & { middle: number }

export function lineWidth(
  property: 'speed' | 'roughness',
  { low, middle, high }: WidthRange,
  minWidth: number,
  maxWidth: number,
  offset: number = 0,
): ExpressionSpecification {
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', property], low],
    low,
    minWidth + offset,
    middle,
    (minWidth + maxWidth) / 2 + offset,
    high,
    maxWidth + offset,
  ]
}

export function roughnessLineColor(
  { low, high }: Range,
  lowColor: string,
  highColor: string,
  missing: string,
): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'roughness'], null],
    missing,
    ['interpolate-hcl', ['linear'], ['get', 'roughness'], low, lowColor, high, highColor],
  ]
}

export function accelerationLineColor(
  limit: number,
  accelerating: string,
  steady: string,
  braking: string,
  missing: string,
): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'forwards'], null],
    missing,
    [
      'interpolate-hcl',
      ['linear'],
      ['get', 'forwards'],
      -limit,
      accelerating,
      0,
      steady,
      limit,
      braking,
    ],
  ]
}

export function comfortLineColor(
  calm: string,
  uneasy: string,
  uncomfortable: string,
  missing: string,
): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'discomfort'], null],
    missing,
    ['interpolate', ['linear'], ['get', 'discomfort'], 0.4, calm, 0.7, uneasy, 1, uncomfortable],
  ]
}

// 0 is calm, 1 is at the limit for jerk or force, whichever is worse
export function discomfort({ peak_jerk, peak_force }: Segment): number | null {
  if (peak_jerk === null || peak_force === null) return null
  return Math.max(peak_jerk / discomfortLimits.jerk, peak_force / discomfortLimits.force)
}

export function endValues(
  values: (number | null)[],
  i: number,
): [start: number | null, end: number | null] {
  const current = values[i]
  if (current === null) return [null, null]

  return [(current + (values[i - 1] ?? current)) / 2, (current + (values[i + 1] ?? current)) / 2]
}

// The arrow image is only drawn when the map loads, so hot reload would keep the old one
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload())
