import { Layer, Map, Source, type MapRef } from '@vis.gl/react-maplibre'
import { useEffect, useMemo, useRef } from 'react'

import 'maplibre-gl/dist/maplibre-gl.css'
import './map/maplibreSetup'

import type { Track } from '../../api'
import { arrows, colors, discomfortLimits, jolts, lineWidths, speeds, speedSigns } from './config'
import { arrowImage, toArrows } from './features/arrows'
import { boundsOf } from './features/helpers'
import { toJolts } from './features/jolts'
import { toLine } from './features/line'
import { speedSignImage, toSpeedSigns } from './features/speedSigns'
import { defaultBounds, mapStyle, satellite } from './map/baseMap'
import {
  accelerationLineColor,
  comfortLineColor,
  lineWidth,
  roughnessLineColor,
} from './map/lineStyle'
import type { BaseMap } from './toolbar/BaseMapToolbar'
import type { LineStyle, WidthStyle } from './toolbar/MapToolbar'

const PIECES = 8
const PIECES_WHILE_MOVING = 2

type Props = {
  track?: Track
  moving: boolean
  lineStyle: LineStyle
  widthStyle: WidthStyle
  showJolts: boolean
  showSpeeds: boolean
  baseMap: BaseMap
}

export default function TrackMap({
  track,
  moving,
  lineStyle,
  widthStyle,
  showJolts,
  showSpeeds,
  baseMap,
}: Props) {
  const { bounds, line, arrowGeoJson, joltGeoJson, speedGeoJson } = useMemo(() => {
    const segments = track?.segments ?? []

    return {
      bounds: segments.length > 0 ? boundsOf(segments) : defaultBounds,
      line: toLine(segments, moving ? PIECES_WHILE_MOVING : PIECES),
      arrowGeoJson: toArrows(moving ? [] : segments),
      joltGeoJson: toJolts(segments),
      speedGeoJson: toSpeedSigns(moving ? [] : segments),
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

  const { low, high } = line.roughnessRange
  const widthRange =
    widthStyle === 'speed'
      ? { low: 0, middle: speeds.typical, high: speeds.top }
      : { low, middle: (low + high) / 2, high }

  const lineColors = {
    roughness: roughnessLineColor(line.roughnessRange, colors.low, colors.high, colors.missing),
    acceleration: accelerationLineColor(
      line.forwardsLimit,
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
      onLoad={(e) => {
        e.target.addImage('push-arrow', arrowImage(colors.arrow), { pixelRatio: 2 })
        e.target.addImage('speed-sign', speedSignImage(), { pixelRatio: 2 })
      }}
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

      <Source id="track" type="geojson" data={line.geojson} tolerance={0}>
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

      <Source id="speed-signs" type="geojson" data={speedGeoJson}>
        <Layer
          id="track-speed-signs"
          type="symbol"
          layout={{
            visibility: showSpeeds ? 'visible' : 'none',
            'icon-image': 'speed-sign',
            'icon-offset': ['get', 'iconOffset'],
            'icon-padding': 6,
            'text-field': ['to-string', ['get', 'kmh']],
            'text-font': ['Noto Sans Medium'],
            'text-size': speedSigns.textSize,
            'text-offset': ['get', 'textOffset'],
          }}
          paint={{ 'text-color': colors.label }}
          beforeId="tram-stops"
        />
      </Source>
    </Map>
  )
}
