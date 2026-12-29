import { Layer, Map, Source, type MapRef } from '@vis.gl/react-maplibre'
import type { FeatureCollection, LineString } from 'geojson'
import { useEffect, useMemo, useRef } from 'react'

import 'maplibre-gl/dist/maplibre-gl.css'
import './maplibreSetup'

import type { Segment, Track } from '../../api'
import { arrowImage, toArrows } from './arrows'
import type { BaseMap } from './BaseMapToolbar'
import { boundsOf, lerpValue, percentile, smooth, smoothPoint } from './helpers'
import { toJolts } from './jolts'
import type { LineStyle, WidthStyle } from './MapToolbar'
import {
  accelerationLineColor,
  arrows,
  colors,
  comfortLineColor,
  defaultBounds,
  discomfort,
  discomfortLimits,
  endValues,
  jolts,
  lineWidth,
  lineWidths,
  mapStyle,
  roughnessLineColor,
  satellite,
  speeds,
  spline,
} from './style'

type TrackFeatures = FeatureCollection<
  LineString,
  {
    roughness: number | null
    forwards: number | null
    speed: number | null
    discomfort: number | null
  }
>

const PIECES = 8
const PIECES_WHILE_MOVING = 2

function getEdges(
  values: (number | null)[],
  lowerPercentile: number = 0.05,
  upperPercentile: number = 0.95,
) {
  const vals = values.filter((v): v is number => v !== null).sort((a, b) => a - b)
  return [percentile(vals, lowerPercentile) || 0, percentile(vals, upperPercentile) || 1]
}

type Props = {
  track?: Track
  moving: boolean
  lineStyle: LineStyle
  widthStyle: WidthStyle
  showJolts: boolean
  baseMap: BaseMap
}

export default function TrackMap({
  track,
  moving,
  lineStyle,
  widthStyle,
  showJolts,
  baseMap,
}: Props) {
  const { bounds, low, high, forwardsLimit, geojson, arrowGeoJson, joltGeoJson } = useMemo(() => {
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

    const smoothed_speed = smooth(
      segments.map((s) => s.speed),
      4,
    )

    return {
      bounds: segments.length > 0 ? boundsOf(segments) : defaultBounds,
      low,
      high,
      forwardsLimit,
      geojson: toGeoJson(
        segments,
        smoothed_roughness,
        smoothed_forwards,
        smoothed_speed,
        moving ? PIECES_WHILE_MOVING : PIECES,
      ),
      arrowGeoJson: toArrows(moving ? [] : segments),
      joltGeoJson: toJolts(segments),
    }
  }, [track, moving])

  const mapRef = useRef<MapRef>(null)
  const shownSession = useRef<string | null>(null)

  useEffect(() => {
    // Only when the session changes, so that switching snapping keeps the view
    if (!mapRef.current || !track?.segments.length || track.session_id === shownSession.current)
      return

    shownSession.current = track.session_id
    mapRef.current.fitBounds(bounds, { padding: 120 })
  }, [track, bounds])

  const range = { low, high }
  const widthRange =
    widthStyle === 'speed'
      ? { low: 0, middle: speeds.typical, high: speeds.top }
      : { low, middle: (low + high) / 2, high }

  const lineColors = {
    roughness: roughnessLineColor(range, colors.low, colors.high, colors.missing),
    acceleration: accelerationLineColor(
      forwardsLimit,
      colors.accelerating,
      colors.steady,
      colors.braking,
      colors.missing,
    ),
    comfort: comfortLineColor(colors.calm, colors.uneasy, colors.braking, colors.missing),
  }

  return (
    <Map
      initialViewState={{ bounds, fitBoundsOptions: { padding: 40 } }}
      mapStyle={mapStyle}
      maxBounds={[10.4, 59.8, 11.1, 60.05]}
      onLoad={(e) => e.target.addImage('push-arrow', arrowImage(colors.arrow), { pixelRatio: 2 })}
      ref={mapRef}
    >
      {baseMap === 'satellite' && (
        <Source id="satellite" type="raster" {...satellite}>
          <Layer
            id="satellite"
            type="raster"
            beforeId="tram-tracks"
            paint={{
              'raster-saturation': -0.7,
              'raster-contrast': 0.2,
              'raster-brightness-min': 0.3,
              'raster-brightness-max': 1.0,
            }}
          />
        </Source>
      )}

      <Source id="arrows" type="geojson" data={arrowGeoJson}>
        <Layer
          id="track-arrows"
          type="symbol"
          layout={{
            'icon-image': 'push-arrow',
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
          beforeId="tram-stops"
        />
      </Source>

      <Source id="track" type="geojson" data={geojson} tolerance={0}>
        <Layer
          id="track-casing"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-width': lineWidth(widthStyle, widthRange, lineWidths.min, lineWidths.max, 4),
            'line-color': colors.casing,
          }}
          beforeId="tram-stops"
        />
        <Layer
          id="track-line"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-width': lineWidth(widthStyle, widthRange, lineWidths.min, lineWidths.max),
            'line-color': lineColors[lineStyle],
          }}
          beforeId="tram-stops"
        />
      </Source>

      <Source id="jolts" type="geojson" data={joltGeoJson}>
        <Layer
          id="track-jolts"
          type="circle"
          layout={{ visibility: showJolts ? 'visible' : 'none' }}
          paint={{
            'circle-radius': [
              'interpolate',
              ['linear'],
              ['get', 'jerk'],
              discomfortLimits.jerk,
              jolts.minRadius,
              discomfortLimits.jerk * 2,
              jolts.maxRadius,
            ],
            'circle-color': colors.jolt,
            'circle-stroke-color': colors.casing,
            'circle-stroke-width': 2,
          }}
          beforeId="tram-stops"
        />
      </Source>
    </Map>
  )
}

function toGeoJson(
  segments: Segment[],
  roughness: (number | null)[],
  forwards: (number | null)[],
  speed: (number | null)[],
  pieces: number,
): TrackFeatures {
  const features = segments.flatMap((s, i) => {
    const [startRoughness, endRoughness] = endValues(roughness, i)
    const [startForwards, endForwards] = endValues(forwards, i)
    const [startSpeed, endSpeed] = endValues(speed, i)

    const p0 = segments[i - 1]?.from ?? s.from
    const p3 = segments[i + 1]?.to ?? s.to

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
        properties: {
          roughness: lerpValue(startRoughness, endRoughness, (t0 + t1) / 2),
          forwards: lerpValue(startForwards, endForwards, (t0 + t1) / 2),
          speed: lerpValue(startSpeed, endSpeed, (t0 + t1) / 2),
          discomfort: discomfort(s),
        },
      }
    })
  })

  return { type: 'FeatureCollection', features }
}
