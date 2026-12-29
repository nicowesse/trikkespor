import type { Coordinate, Segment } from '../../api'

type Point = [x: number, y: number]
type Rail = { a: Point; b: Point }
type Candidate = { point: Point; distance: number; direction: Point }

const MAX_DISTANCE = 25
const MAX_CANDIDATES = 8
const MAX_ANGLE_COS = Math.cos(Math.PI / 4)
const JUMP_WEIGHT = 5
const MIN_HEADING_DISTANCE = 10
const MIN_PARALLEL_COS = Math.cos(Math.PI / 12)
const PARALLEL_GAP = { min: 1.5, max: 8 }
const WRONG_SIDE_COST = 20

const METERS_PER_DEGREE = 111_320
const LON_SCALE = Math.cos((59.91 * Math.PI) / 180)

const toMeters = ([lon, lat]: Coordinate): Point => [
  lon * METERS_PER_DEGREE * LON_SCALE,
  lat * METERS_PER_DEGREE,
]
const toCoordinate = ([x, y]: Point): Coordinate => [
  x / (METERS_PER_DEGREE * LON_SCALE),
  y / METERS_PER_DEGREE,
]
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1]
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

// keepRight: on double track, prefer the track to the right of the direction of travel
export function snapToTracks(
  segments: Segment[],
  tracks: Coordinate[][],
  { keepRight = false } = {},
): Segment[] {
  if (segments.length === 0) return segments

  const rails = tracks.flatMap((line) => {
    const points = line.map(toMeters)
    return points.slice(1).map((b, i): Rail => ({ a: points[i], b }))
  })
  const points = [segments[0].from, ...segments.map((s) => s.to)].map(toMeters)
  const snapped = matchPoints(points, rails, keepRight).map(toCoordinate)

  return segments.map((s, i) => ({ ...s, from: snapped[i], to: snapped[i + 1] }))
}

// Viterbi: the cheapest path through the candidates, where both the distance to the track and
// moving further or shorter than the GPS did cost something
function matchPoints(points: Point[], rails: Rail[], keepRight: boolean): Point[] {
  const headings = getHeadings(points, keepRight)
  const steps = points.map((p, i) => findCandidates(p, headings[i], rails, keepRight))

  let costs = steps[0].map((c) => c.distance)
  const previous: number[][] = [[]]

  for (let i = 1; i < steps.length; i++) {
    const move: Point = [points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]]
    const back: number[] = []
    costs = steps[i].map((c, j) => {
      let best = Infinity
      steps[i - 1].forEach((prev, k) => {
        const expected: Point = [prev.point[0] + move[0], prev.point[1] + move[1]]
        const cost = costs[k] + JUMP_WEIGHT * distance(expected, c.point)
        if (cost < best) [best, back[j]] = [cost, k]
      })
      return best + c.distance
    })
    previous.push(back)
  }

  let current = costs.indexOf(Math.min(...costs))
  const path: Point[] = []
  for (let i = steps.length - 1; i >= 0; i--) {
    path[i] = steps[i][current].point
    current = previous[i][current]
  }
  return path
}

// Unit vectors, or null when standing still, unless the last known heading is kept
function getHeadings(points: Point[], keepLast: boolean): (Point | null)[] {
  let last: Point | null = null
  return points.map((_, i) => {
    const before = points[Math.max(0, i - 3)]
    const after = points[Math.min(points.length - 1, i + 3)]
    const length = distance(before, after)
    if (length <= MIN_HEADING_DISTANCE) return keepLast ? last : null

    last = [(after[0] - before[0]) / length, (after[1] - before[1]) / length]
    return last
  })
}

function findCandidates(
  p: Point,
  heading: Point | null,
  rails: Rail[],
  keepRight: boolean,
): Candidate[] {
  const found: Candidate[] = []

  for (const { a, b } of rails) {
    if (Math.min(a[0], b[0]) - p[0] > MAX_DISTANCE || p[0] - Math.max(a[0], b[0]) > MAX_DISTANCE)
      continue
    if (Math.min(a[1], b[1]) - p[1] > MAX_DISTANCE || p[1] - Math.max(a[1], b[1]) > MAX_DISTANCE)
      continue

    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const length = Math.hypot(dx, dy)
    if (length === 0) continue

    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length ** 2))
    const point: Point = [a[0] + t * dx, a[1] + t * dy]
    const d = distance(p, point)
    if (d > MAX_DISTANCE) continue

    const direction: Point = [dx / length, dy / length]
    if (heading && Math.abs(dot(heading, direction)) < MAX_ANGLE_COS) continue

    found.push({ point, distance: d, direction })
  }

  const candidates =
    keepRight && heading
      ? found.map((c) =>
          found.some((other) => isRightOf(other, c, heading))
            ? { ...c, distance: c.distance + WRONG_SIDE_COST }
            : c,
        )
      : found
  candidates.sort((x, y) => x.distance - y.distance)

  const gpsCost = keepRight ? MAX_DISTANCE + WRONG_SIDE_COST : MAX_DISTANCE
  return [
    ...candidates.slice(0, MAX_CANDIDATES),
    { point: p, distance: gpsCost, direction: [0, 0] },
  ]
}

function isRightOf(other: Candidate, c: Candidate, heading: Point): boolean {
  if (Math.abs(dot(other.direction, c.direction)) < MIN_PARALLEL_COS) return false
  const offset: Point = [other.point[0] - c.point[0], other.point[1] - c.point[1]]
  const gap = dot(offset, [heading[1], -heading[0]])
  return gap > PARALLEL_GAP.min && gap < PARALLEL_GAP.max
}
