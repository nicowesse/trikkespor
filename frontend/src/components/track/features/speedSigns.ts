import type { FeatureCollection, Point } from 'geojson'

import type { Coordinate, Segment } from '../../../api'
import { colors, speedSigns } from '../config'
import { neighbours, pointOnTrack, smooth } from './helpers'

type SpeedSignFeatures = FeatureCollection<
  Point,
  { kmh: number; iconOffset: [number, number]; textOffset: [number, number] }
>

const METERS_PER_DEGREE = 111_320

// A sign every `spacing` metres, to the right of the direction of travel
export function toSpeedSigns(segments: Segment[]): SpeedSignFeatures {
  const speeds = smooth(
    segments.map((s) => s.speed),
    2,
  )
  const features: SpeedSignFeatures['features'] = []
  let travelled = speedSigns.spacing

  segments.forEach((s, i) => {
    travelled += Math.hypot(...toMeters(s.from, s.to))
    const kmh = Math.round((speeds[i] ?? 0) * 3.6)
    if (travelled < speedSigns.spacing || kmh < speedSigns.minKmh) return

    travelled = 0
    const [east, north] = toMeters(...neighbours(segments, i))
    const length = Math.hypot(east, north) || 1
    // On screen, y points down
    const right: [number, number] = [north / length, east / length]
    const offset = (scale: number): [number, number] => [right[0] * scale, right[1] * scale]

    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: pointOnTrack(segments, i, 0.5) },
      properties: {
        kmh,
        iconOffset: offset(speedSigns.distance),
        textOffset: offset(speedSigns.distance / speedSigns.textSize),
      },
    })
  })

  return { type: 'FeatureCollection', features }
}

function toMeters([lon1, lat1]: Coordinate, [lon2, lat2]: Coordinate): [number, number] {
  const east = (lon2 - lon1) * Math.cos((lat1 * Math.PI) / 180) * METERS_PER_DEGREE
  return [east, (lat2 - lat1) * METERS_PER_DEGREE]
}

export function speedSignImage(): ImageData {
  const size = speedSigns.size * 2
  const border = size / 9
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, (size - border) / 2 - 1, 0, 2 * Math.PI)
  ctx.fillStyle = colors.sign
  ctx.fill()
  ctx.strokeStyle = colors.signBorder
  ctx.lineWidth = border
  ctx.stroke()
  return ctx.getImageData(0, 0, size, size)
}
