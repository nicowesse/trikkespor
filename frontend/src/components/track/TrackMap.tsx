import { Map, Source, Layer } from '@vis.gl/react-maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'

import type { FeatureCollection, LineString } from 'geojson'
import { useMemo } from 'react'

import type { Track } from '../../api'
import { colors, lineWidths, spline, mapStyle } from './style'

import './maplibreSetup'
import {
  percentile,
  smooth,
  smoothPoint,
  lerpValue,
  boundsOf,
  lineWidth,
  lineColor,
} from './helpers'

type TrackFeatures = FeatureCollection<LineString, { accel: number | null }>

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
