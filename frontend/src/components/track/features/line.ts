import type { FeatureCollection, LineString } from 'geojson'

import type { Segment } from '../../../api'
import { discomfortLimits } from '../config'
import { lerpValue, percentile, pointOnTrack, smooth } from './helpers'

type TrackFeatures = FeatureCollection<
  LineString,
  {
    roughness: number | null
    forwards: number | null
    speed: number | null
    discomfort: number | null
  }
>

const SMOOTHING_RADIUS = 4

// The line in short pieces, with the ranges its colours and widths are scaled to
export function toLine(segments: Segment[], pieces: number) {
  const roughness = smooth(
    segments.map((s) => s.roughness),
    SMOOTHING_RADIUS,
  )
  const forwards = smooth(
    segments.map((s) => s.forwards_motion),
    SMOOTHING_RADIUS,
  )
  const speed = smooth(
    segments.map((s) => s.speed),
    SMOOTHING_RADIUS,
  )

  let [low, high] = getEdges(roughness)
  if (!(high > low)) [low, high] = [0, 1]

  const [, forwardsLimit] = getEdges(forwards.map((v) => (v === null ? null : Math.abs(v))))

  return {
    geojson: toGeoJson(segments, roughness, forwards, speed, pieces),
    roughnessRange: { low, high },
    forwardsLimit,
  }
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

    return Array.from({ length: pieces }, (_, k) => {
      const t0 = k / pieces
      const t1 = (k + 1) / pieces
      return {
        type: 'Feature' as const,
        geometry: {
          type: 'LineString' as const,
          coordinates: [pointOnTrack(segments, i, t0), pointOnTrack(segments, i, t1)],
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

function getEdges(
  values: (number | null)[],
  lowerPercentile: number = 0.05,
  upperPercentile: number = 0.95,
) {
  const vals = values.filter((v): v is number => v !== null).sort((a, b) => a - b)
  return [percentile(vals, lowerPercentile) || 0, percentile(vals, upperPercentile) || 1]
}

// 0 is calm, 1 is at the limit for jerk or force, whichever is worse
function discomfort({ peak_jerk, peak_force }: Segment): number | null {
  if (peak_jerk === null || peak_force === null) return null
  return Math.max(peak_jerk / discomfortLimits.jerk, peak_force / discomfortLimits.force)
}

function endValues(
  values: (number | null)[],
  i: number,
): [start: number | null, end: number | null] {
  const current = values[i]
  if (current === null) return [null, null]

  return [(current + (values[i - 1] ?? current)) / 2, (current + (values[i + 1] ?? current)) / 2]
}
