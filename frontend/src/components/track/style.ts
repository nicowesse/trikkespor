import { layers, namedFlavor } from '@protomaps/basemaps'
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'

import type { Coordinate } from '../../api'

export const colors = {
  low: 'hsl(120 85% 55%)',
  high: 'hsl(0 80% 55%)',
  missing: 'hsl(220 10% 65%)',
  casing: 'hsl(0 0% 100%)',
  arrow: 'hsl(220 60% 30%)',
  accelerating: 'hsl(120 85% 40%)',
  steady: 'hsl(50 90% 60%)',
  braking: 'hsl(0 80% 55%)',
  tram: 'hsl(200 70% 55%)',
}

export const lineWidths = { min: 3, max: 12 }
export const spline = {
  smoothing: 0.8,
  tension: 0,
}

export const snapping = { enabled: true, keepRight: true }
export const arrows = { minPush: 0.2, maxPush: 0.9, minSize: 0.5, maxSize: 1.5 }

const origin = window.location.origin
const hiddenLayers = ['pois']
const flavor = 'grayscale'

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
  layers: layers('protomaps', namedFlavor(flavor), { lang: 'nb' })
    .filter((l) => !hiddenLayers.includes(l.id))
    .flatMap((l) => (l.id === 'address_label' ? [tramLayer, l] : [l])),
}

type Range = { low: number; high: number }

export function lineWidth(
  { low, high }: Range,
  minWidth: number,
  maxWidth: number,
  offset: number = 0,
): ExpressionSpecification {
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', 'value'], low],
    low,
    minWidth + offset,
    high,
    maxWidth + offset,
  ]
}

export function lineColor(
  { low, high }: Range,
  lowColor: string,
  highColor: string,
  missing: string,
): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'value'], null],
    missing,
    ['interpolate-hcl', ['linear'], ['get', 'value'], low, lowColor, high, highColor],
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

export function endValues(
  values: (number | null)[],
  i: number,
): [start: number | null, end: number | null] {
  const current = values[i]
  if (current === null) return [null, null]

  return [(current + (values[i - 1] ?? current)) / 2, (current + (values[i + 1] ?? current)) / 2]
}
