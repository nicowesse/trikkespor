import type { FeatureCollection, Point } from 'geojson'

import type { Segment } from '../../../api'
import { discomfortLimits, jolts } from '../config'
import { pointOnTrack } from './helpers'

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

  const features = peaks.map(({ index, jerk }) => ({
    type: 'Feature' as const,
    geometry: { type: 'Point' as const, coordinates: pointOnTrack(segments, index, 0.5) },
    properties: { jerk },
  }))

  return { type: 'FeatureCollection', features }
}
