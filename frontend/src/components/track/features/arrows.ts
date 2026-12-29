import type { FeatureCollection, Point } from 'geojson'

import type { Coordinate, Segment } from '../../../api'
import { arrows } from '../config'
import { neighbours, pointOnTrack, smooth } from './helpers'

type ArrowFeatures = FeatureCollection<Point, { strength: number; rotation: number }>

export function toArrows(segments: Segment[]): ArrowFeatures {
  const smoothed_sideways = smooth(
    segments.map((s) => s.sideways_motion),
    8,
  )

  const features = segments.flatMap((_, i) => {
    const push = smoothed_sideways[i]
    if (push === null || Math.abs(push) < arrows.minPush) return []

    return {
      type: 'Feature' as const,
      geometry: {
        type: 'Point' as const,
        coordinates: pointOnTrack(segments, i, 0.5),
      },
      properties: {
        strength: Math.abs(push),
        // Positive x: passengers are pushed to the right
        rotation: bearing(...neighbours(segments, i)) + (push > 0 ? 90 : -90),
      },
    }
  })

  return { type: 'FeatureCollection', features }
}

function bearing([lon1, lat1]: Coordinate, [lon2, lat2]: Coordinate): number {
  const east = (lon2 - lon1) * Math.cos((lat1 * Math.PI) / 180)
  const north = lat2 - lat1
  return (Math.atan2(east, north) * 180) / Math.PI
}

export function arrowImage(color: string): ImageData {
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.strokeStyle = color
  ctx.lineWidth = 6
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(16, 60)
  ctx.lineTo(16, 6)
  ctx.moveTo(5, 18)
  ctx.lineTo(16, 6)
  ctx.lineTo(27, 18)
  ctx.stroke()
  return ctx.getImageData(0, 0, 32, 64)
}
