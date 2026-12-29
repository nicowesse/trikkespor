import { Layer, Map, Source, type MapRef } from '@vis.gl/react-maplibre'
import type { FeatureCollection, LineString } from 'geojson'
import { useEffect, useMemo, useRef } from 'react'

import 'maplibre-gl/dist/maplibre-gl.css'
import './maplibreSetup'

import type { Segment, Track } from '../../api'
import { arrowImage, toArrows } from './arrows'
import { boundsOf, lerpValue, percentile, smooth, smoothPoint } from './helpers'
import {
  accelerationLineColor,
  arrows,
  colors,
  defaultBounds,
  endValues,
  lineWidth,
  lineWidths,
  mapStyle,
  spline,
} from './style'

type TrackFeatures = FeatureCollection<
  LineString,
  { value: number | null; forwards: number | null }
>

const PIECES = 8

function getEdges(
  values: (number | null)[],
  lowerPercentile: number = 0.05,
  upperPercentile: number = 0.95,
) {
  const vals = values.filter((v): v is number => v !== null).sort((a, b) => a - b)
  return [percentile(vals, lowerPercentile) || 0, percentile(vals, upperPercentile) || 1]
}

export default function TrackMap({ track }: { track?: Track }) {
  const { bounds, low, high, forwardsLimit, geojson, arrowGeoJson } = useMemo(() => {
    const segments = track?.segments ?? []

    const smoothed_roughness = smooth(
      segments.map((s) => s.roughness),
      4,
    )

    let [low, high] = getEdges(smoothed_roughness)
    if (!(high > low)) [low, high] = [0, 1]

    const smoothed_forwards = smooth(
      segments.map((s) => s.forwards_motion),
      4,
    )
    const [, forwardsLimit] = getEdges(
      smoothed_forwards.map((v) => (v === null ? null : Math.abs(v))),
    )

    return {
      bounds: segments.length > 0 ? boundsOf(segments) : defaultBounds,
      low,
      high,
      forwardsLimit,
      geojson: toGeoJson(segments, smoothed_roughness, smoothed_forwards),
      arrowGeoJson: toArrows(segments),
    }
  }, [track])

  const mapRef = useRef<MapRef>(null)

  useEffect(() => {
    if (track?.segments.length) mapRef.current?.fitBounds(bounds, { padding: 120 })
  }, [track, bounds])

  const range = { low, high }

  return (
    <Map
      initialViewState={{ bounds, fitBoundsOptions: { padding: 40 } }}
      mapStyle={mapStyle}
      maxBounds={[10.4, 59.8, 11.1, 60.05]}
      onLoad={(e) => e.target.addImage('arrow', arrowImage(colors.arrow), { pixelRatio: 2 })}
      ref={mapRef}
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
            'line-color': accelerationLineColor(
              forwardsLimit,
              colors.accelerating,
              colors.steady,
              colors.braking,
              colors.missing,
            ),
          }}
        />
      </Source>

      <Source id="arrows" type="geojson" data={arrowGeoJson}>
        <Layer
          id="track-arrows"
          type="symbol"
          layout={{
            'icon-image': 'arrow',
            'icon-anchor': 'bottom',
            'icon-rotate': ['get', 'rotation'],
            'icon-rotation-alignment': 'map',
            'icon-padding': 0,
            'icon-allow-overlap': ['step', ['zoom'], false, 14, true],
            'icon-size': [
              'interpolate',
              ['linear'],
              ['get', 'strength'],
              arrows.minPush,
              arrows.minSize,
              arrows.maxPush,
              arrows.maxSize,
            ],
            'symbol-sort-key': ['-', ['get', 'strength']],
          }}
        />
      </Source>
    </Map>
  )
}

function toGeoJson(
  segments: Segment[],
  roughness: (number | null)[],
  forwards: (number | null)[],
): TrackFeatures {
  const features = segments.flatMap((s, i) => {
    const [startRoughness, endRoughness] = endValues(roughness, i)
    const [startForwards, endForwards] = endValues(forwards, i)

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
        properties: {
          value: lerpValue(startRoughness, endRoughness, (t0 + t1) / 2),
          forwards: lerpValue(startForwards, endForwards, (t0 + t1) / 2),
        },
      }
    })
  })

  return { type: 'FeatureCollection', features }
}
