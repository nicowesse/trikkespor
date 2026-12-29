import {
  addProtocol,
  setWorkerUrl,
  type StyleSpecification,
  type ExpressionSpecification,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { Map, Source, Layer } from '@vis.gl/react-maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'

import { Protocol } from 'pmtiles'
import { layers, namedFlavor } from '@protomaps/basemaps'
import type { FeatureCollection, LineString } from 'geojson'
import { useMemo } from 'react'

import type { Track, Segment, Coordinate } from './api'

addProtocol('pmtiles', new Protocol().tile)
setWorkerUrl(workerUrl)

type TrackFeatures = FeatureCollection<LineString, { accel: number | null }>

const origin = window.location.origin
const flavor = 'grayscale'

const hiddenLayers = ['pois']

const colors = {
  low: 'hsl(120 85% 55%)',
  high: 'hsl(0 80% 55%)',
  missing: 'hsl(220 10% 65%)',
  casing: 'hsl(0 0% 100%)',
}

const lineWidths = { min: 3, max: 12 }
const spline = {
  smoothing: 0.8,
  tension: 0,
}

const mapStyle: StyleSpecification = {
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
  },
  layers: layers('protomaps', namedFlavor(flavor), { lang: 'nb' }).filter(
    (l) => !hiddenLayers.includes(l.id),
  ),
}

export default function TrackMap({ track }: { track: Track }) {
  const { bounds, low, high, geojson } = useMemo(() => {
    const pieces = 8
    const smoothed = smooth(
      track.segments.map((s) => s.accel_rms),
      pieces,
    )
    const accel = smoothed.filter((v): v is number => v !== null).sort((a, b) => a - b)

    let low = percentile(accel, 0.05)
    let high = percentile(accel, 0.95)
    if (!(high > low)) [low, high] = [0, 1]

    const features = track.segments.flatMap((s, i) => {
      const v = smoothed[i]
      const start = v === null ? null : (v + (smoothed[i - 1] ?? v)) / 2
      const end = v === null ? null : (v + (smoothed[i + 1] ?? v)) / 2

      const p0 = track.segments[i - 1]?.from ?? s.from
      const p3 = track.segments[i + 1]?.to ?? s.to

      return Array.from({ length: pieces }, (_, k) => {
        const t0 = k / pieces
        const t1 = (k + 1) / pieces
        return {
          type: 'Feature' as const,
          geometry: {
            type: 'LineString' as const,
            coordinates: [
              smoothPoint(p0, s.from, s.to, p3, t0, spline.smoothing, spline.tension),
              smoothPoint(p0, s.from, s.to, p3, t1, spline.smoothing, spline.tension),
            ],
          },
          properties: { accel: lerpValue(start, end, (t0 + t1) / 2) },
        }
      })
    })

    const geojson: TrackFeatures = {
      type: 'FeatureCollection',
      features,
    }

    return { bounds: boundsOf(track.segments), low, high, geojson }
  }, [track])

  const range = { low, high }

  return (
    <Map
      initialViewState={{ bounds, fitBoundsOptions: { padding: 40 } }}
      mapStyle={mapStyle}
      maxBounds={[10.4, 59.8, 11.1, 60.05]}
    >
      <Source id="track" type="geojson" data={geojson} tolerance={0}>
        <Layer
          id="track-casing"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-width': lineWidth(range, lineWidths.min, lineWidths.max, 3),
            'line-color': colors.casing,
          }}
        />
        <Layer
          id="track-line"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-width': lineWidth(range, lineWidths.min, lineWidths.max),
            'line-color': lineColor(range, colors.low, colors.high, colors.missing),
          }}
        />
      </Source>
    </Map>
  )
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.floor((sorted.length - 1) * p)] ?? 0
}

function boundsOf(segments: Segment[]): [Coordinate, Coordinate] {
  let [minLon, minLat] = segments[0].from
  let [maxLon, maxLat] = [minLon, minLat]
  for (const { from, to } of segments) {
    for (const [lon, lat] of [from, to]) {
      minLon = Math.min(minLon, lon)
      maxLon = Math.max(maxLon, lon)
      minLat = Math.min(minLat, lat)
      maxLat = Math.max(maxLat, lat)
    }
  }
  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ]
}

function smooth(values: (number | null)[], radius: number): (number | null)[] {
  return values.map((_, i) => {
    let sum = 0
    let n = 0
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
      const v = values[j]
      if (v !== null) {
        sum += v
        n++
      }
    }
    return n > 0 ? sum / n : null
  })
}

function lerpValue(a: number | null, b: number | null, t: number): number | null {
  if (a === null || b === null) return null

  return a + (b - a) * t
}

// function catmullRom(
//   p0: Coordinate,
//   p1: Coordinate,
//   p2: Coordinate,
//   p3: Coordinate,
//   t: number,
// ): Coordinate {
//   const t2 = t * t
//   const t3 = t2 * t
//   const f = (a: number, b: number, c: number, d: number) =>
//     0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3)
//   return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]
// }

function cardinal(
  p0: Coordinate,
  p1: Coordinate,
  p2: Coordinate,
  p3: Coordinate,
  t: number,
  tension = 0,
): Coordinate {
  const s = (1 - tension) / 2
  const t2 = t * t
  const t3 = t2 * t
  const h00 = 2 * t3 - 3 * t2 + 1
  const h10 = t3 - 2 * t2 + t
  const h01 = 3 * t2 - 2 * t3
  const h11 = t3 - t2
  const f = (a: number, b: number, c: number, d: number) =>
    h00 * b + h10 * s * (c - a) + h01 * c + h11 * s * (d - b)
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]
}

function bspline(
  p0: Coordinate,
  p1: Coordinate,
  p2: Coordinate,
  p3: Coordinate,
  t: number,
): Coordinate {
  const u = 1 - t
  const b0 = (u * u * u) / 6
  const b1 = (3 * t ** 3 - 6 * t ** 2 + 4) / 6
  const b2 = (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6
  const b3 = t ** 3 / 6
  const f = (a: number, b: number, c: number, d: number) => b0 * a + b1 * b + b2 * c + b3 * d
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]
}

function smoothPoint(
  p0: Coordinate,
  p1: Coordinate,
  p2: Coordinate,
  p3: Coordinate,
  t: number,
  smoothing: number,
  tension = 0,
): Coordinate {
  const a = cardinal(p0, p1, p2, p3, t, tension)
  const b = bspline(p0, p1, p2, p3, t)
  return [a[0] + (b[0] - a[0]) * smoothing, a[1] + (b[1] - a[1]) * smoothing]
}

type Range = { low: number; high: number }

function lineWidth(
  { low, high }: Range,
  minWidth: number,
  maxWidth: number,
  offset: number = 0,
): ExpressionSpecification {
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', 'accel'], low],
    low,
    minWidth + offset,
    high,
    maxWidth + offset,
  ]
}

function lineColor(
  { low, high }: Range,
  lowColor: string,
  highColor: string,
  missing: string,
): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'accel'], null],
    missing,
    ['interpolate-hcl', ['linear'], ['get', 'accel'], low, lowColor, high, highColor],
  ]
}
