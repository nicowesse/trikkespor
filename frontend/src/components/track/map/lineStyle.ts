import type { ExpressionSpecification } from 'maplibre-gl'

type Range = { low: number; high: number }
type WidthRange = Range & { middle: number }

export function lineWidth(
  property: 'speed' | 'roughness',
  { low, middle, high }: WidthRange,
  minWidth: number,
  maxWidth: number,
  offset: number = 0,
): ExpressionSpecification {
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', property], low],
    low,
    minWidth + offset,
    middle,
    (minWidth + maxWidth) / 2 + offset,
    high,
    maxWidth + offset,
  ]
}

export function roughnessLineColor(
  { low, high }: Range,
  lowColor: string,
  highColor: string,
  missing: string,
): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'roughness'], null],
    missing,
    ['interpolate-hcl', ['linear'], ['get', 'roughness'], low, lowColor, high, highColor],
  ]
}

export function accelerationLineColor(
  limit: number,
  accelerating: string,
  steady: string,
  braking: string,
  missing: string,
): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'forwards'], null],
    missing,
    [
      'interpolate-hcl',
      ['linear'],
      ['get', 'forwards'],
      -limit,
      accelerating,
      0,
      steady,
      limit,
      braking,
    ],
  ]
}

export function comfortLineColor(
  calm: string,
  uneasy: string,
  uncomfortable: string,
  missing: string,
): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'discomfort'], null],
    missing,
    ['interpolate', ['linear'], ['get', 'discomfort'], 0.4, calm, 0.7, uneasy, 1, uncomfortable],
  ]
}
