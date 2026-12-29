import type { FeatureCollection, Point } from 'geojson'

import type { Segment } from '../../api'
import { smoothPoint } from './helpers'
import { discomfortLimits, jolts, spline } from './style'

type JoltFeatures = FeatureCollection<Point, { jerk: number }>

// Groups peaks like the backend's comfort.rs, so the dots match the jolt count
export function toJolts(segments: Segment[]): JoltFeatures {
  const peaks: { index: number; jerk: number }[] = []
  let lastEnd = -Infinity

  segments.forEach(({ peak_jerk: jerk, start_time, end_time }, index) => {
    if (jerk === null || jerk <= discomfortLimits.jerk) return

    const current = peaks.at(-1)
    if (!current || Date.parse(start_time) - lastEnd > jolts.sameJolt) peaks.push({ index, jerk })
    else if (jerk > current.jerk) peaks[peaks.length - 1] = { index, jerk }
    lastEnd = Date.parse(end_time)
  })

  const features = peaks.map(({ index, jerk }) => {
    const { from, to } = segments[index]
    const p0 = segments[index - 1]?.from ?? from
    const p3 = segments[index + 1]?.to ?? to

    return {
      type: 'Feature' as const,
      geometry: {
        type: 'Point' as const,
        coordinates: smoothPoint(p0, from, to, p3, 0.5, spline.smoothing, spline.tension),
      },
      properties: { jerk },
    }
  })

  return { type: 'FeatureCollection', features }
}
