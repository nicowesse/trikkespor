import { Layer, Map, Source } from '@vis.gl/react-maplibre'
import type { FeatureCollection, LineString } from 'geojson'
import { useMemo } from 'react'

import 'maplibre-gl/dist/maplibre-gl.css'
import './maplibreSetup'

import type { Segment, Track } from '../../api'
import {
  boundsOf,
  lerpValue,
  lineColor,
  lineWidth,
  percentile,
  smooth,
  smoothPoint,
} from './helpers'
import { colors, lineWidths, mapStyle, spline } from './style'

type TrackFeatures = FeatureCollection<LineString, { value: number | null }>

const PIECES = 8

export default function TrackMap({ track }: { track: Track }) {
  const { bounds, low, high, geojson } = useMemo(() => {
    const smoothed = smooth(
      track.segments.map((s) => s.roughness),
      4,
    )
    const values = smoothed.filter((v): v is number => v !== null).sort((a, b) => a - b)

    let low = percentile(values, 0.05)
    let high = percentile(values, 0.95)
    if (!(high > low)) [low, high] = [0, 1]

    return {
      bounds: boundsOf(track.segments),
      low,
      high,
      geojson: toGeoJson(track.segments, smoothed),
    }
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

function toGeoJson(segments: Segment[], roughness: (number | null)[]): TrackFeatures {
  const features = segments.flatMap((s, i) => {
    const current = roughness[i]
    const startRoughness = current === null ? null : (current + (roughness[i - 1] ?? current)) / 2
    const endRoughness = current === null ? null : (current + (roughness[i + 1] ?? current)) / 2

    const p0 = segments[i - 1]?.from ?? s.from
    const p3 = segments[i + 1]?.to ?? s.to

    return Array.from({ length: PIECES }, (_, k) => {
      const t0 = k / PIECES
      const t1 = (k + 1) / PIECES
      return {
        type: 'Feature' as const,
        geometry: {
          type: 'LineString' as const,
          coordinates: [
            smoothPoint(p0, s.from, s.to, p3, t0, spline.smoothing, spline.tension),
            smoothPoint(p0, s.from, s.to, p3, t1, spline.smoothing, spline.tension),
          ],
        },
        properties: { value: lerpValue(startRoughness, endRoughness, (t0 + t1) / 2) },
      }
    })
  })

  return { type: 'FeatureCollection', features }
}
