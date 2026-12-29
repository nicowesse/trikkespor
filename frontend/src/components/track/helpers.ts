import type { ExpressionSpecification } from 'maplibre-gl'

import type { Coordinate, Segment } from '../../api'

export function percentile(sorted: number[], p: number): number {
  return sorted[Math.floor((sorted.length - 1) * p)] ?? 0
}

export function boundsOf(segments: Segment[]): [Coordinate, Coordinate] {
  let [minLon, minLat] = segments[0].from
  let [maxLon, maxLat] = [minLon, minLat]
  for (const { from, to } of segments) {
    for (const [lon, lat] of [from, to]) {
      minLon = Math.min(minLon, lon)
      maxLon = Math.max(maxLon, lon)
      minLat = Math.min(minLat, lat)
      maxLat = Math.max(maxLat, lat)
    }
  }
  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ]
}

export function smooth(values: (number | null)[], radius: number): (number | null)[] {
  return values.map((_, i) => {
    let sum = 0
    let n = 0
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
      const v = values[j]
      if (v !== null) {
        sum += v
        n++
      }
    }
    return n > 0 ? sum / n : null
  })
}

export function lerpValue(a: number | null, b: number | null, t: number): number | null {
  if (a === null || b === null) return null

  return a + (b - a) * t
}

export function cardinal(
  p0: Coordinate,
  p1: Coordinate,
  p2: Coordinate,
  p3: Coordinate,
  t: number,
  tension = 0,
): Coordinate {
  const s = (1 - tension) / 2
  const t2 = t * t
  const t3 = t2 * t
  const h00 = 2 * t3 - 3 * t2 + 1
  const h10 = t3 - 2 * t2 + t
  const h01 = 3 * t2 - 2 * t3
  const h11 = t3 - t2
  const f = (a: number, b: number, c: number, d: number) =>
    h00 * b + h10 * s * (c - a) + h01 * c + h11 * s * (d - b)
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]
}

export function bspline(
  p0: Coordinate,
  p1: Coordinate,
  p2: Coordinate,
  p3: Coordinate,
  t: number,
): Coordinate {
  const u = 1 - t
  const b0 = (u * u * u) / 6
  const b1 = (3 * t ** 3 - 6 * t ** 2 + 4) / 6
  const b2 = (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6
  const b3 = t ** 3 / 6
  const f = (a: number, b: number, c: number, d: number) => b0 * a + b1 * b + b2 * c + b3 * d
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]
}

export function smoothPoint(
  p0: Coordinate,
  p1: Coordinate,
  p2: Coordinate,
  p3: Coordinate,
  t: number,
  smoothing: number,
  tension = 0,
): Coordinate {
  const a = cardinal(p0, p1, p2, p3, t, tension)
  const b = bspline(p0, p1, p2, p3, t)
  return [a[0] + (b[0] - a[0]) * smoothing, a[1] + (b[1] - a[1]) * smoothing]
}

type Range = { low: number; high: number }

export function lineWidth(
  { low, high }: Range,
  minWidth: number,
  maxWidth: number,
  offset: number = 0,
): ExpressionSpecification {
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', 'value'], low],
    low,
    minWidth + offset,
    high,
    maxWidth + offset,
  ]
}

export function lineColor(
  { low, high }: Range,
  lowColor: string,
  highColor: string,
  missing: string,
): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'value'], null],
    missing,
    ['interpolate-hcl', ['linear'], ['get', 'value'], low, lowColor, high, highColor],
  ]
}
