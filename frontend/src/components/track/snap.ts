import type { Coordinate, Segment, Track } from '../../api'

type Point = [x: number, y: number]
type Rail = { a: Point; b: Point; from: number; to: number; line: number; length: number }
type Network = { nodes: Point[]; rails: Rail[]; neighbours: Set<number>[] }
type Step = { from: number; to: number; length: number; direction: Point; previous: Step | null }
type Candidate = {
  point: Point
  distance: number
  direction: Point
  rail: Rail | null
}

const MAX_DISTANCE = 25
const MAX_CANDIDATES = 8
const MAX_ANGLE_COS = Math.cos(Math.PI / 4)
const JUMP_WEIGHT = 5
const MIN_HEADING_DISTANCE = 10
const MIN_PARALLEL_COS = Math.cos(Math.PI / 12)
const PARALLEL_GAP = { min: 1.5, max: 15 }
const WRONG_SIDE_COST = 20
const JOIN_DISTANCE = 0.5
const ROUTE_SLACK = 15
const DISCONNECTED_COST = 100
const LEAVE_TRACK_COST = 30
const MAX_BACKTRACK = 10
const MIN_TURN_COS = Math.cos(Math.PI / 3)
const MIN_DIRECTION_LENGTH = 1
const DETOUR = { maxAnchorShift: 10, minRatio: 0.5, maxRatio: 1.5, slack: 50, maxDistance: 150 }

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

  const points = [segments[0].from, ...segments.map((s) => s.to)].map(toMeters)
  const network = buildNetwork(tracks)
  const matched = matchPoints(points, network, keepRight)
  const snapped = bridgeDetours(points, matched, network).map(toCoordinate)

  return segments.map((s, i) => ({ ...s, from: snapped[i], to: snapped[i + 1] }))
}

// Every point on the tram lines is a node. Lines meet where the end of one touches another, and
// the touched rail is split there
function buildNetwork(tracks: Coordinate[][]): Network {
  const nodes: Point[] = []
  const lines = tracks.map((track) => track.map((c) => nodes.push(toMeters(c)) - 1))
  const ends = lines.flatMap((line) => [line[0], line[line.length - 1]])

  const neighbours = nodes.map(() => new Set<number>())
  const rails: Rail[] = []

  function addRail(from: number, to: number, line: number) {
    neighbours[from].add(to)
    neighbours[to].add(from)
    const [a, b] = [nodes[from], nodes[to]]
    const length = distance(a, b)
    if (length > 0) rails.push({ a, b, from, to, line, length })
  }

  lines.forEach((line, id) => {
    line.slice(1).forEach((to, i) => {
      const from = line[i]
      const [a, b] = [nodes[from], nodes[to]]
      const length = distance(a, b)
      const joins = ends
        .filter((end) => end !== from && end !== to)
        .map((end) => ({ end, ...project(nodes[end], { a, b, length }) }))
        .filter(({ end, point }) => distance(nodes[end], point) <= JOIN_DISTANCE)
        .sort((x, y) => x.along - y.along)

      const chain = [from, ...joins.map((j) => j.end), to]
      chain.slice(1).forEach((node, k) => addRail(chain[k], node, id))
    })
  })

  return { nodes, rails, neighbours }
}

function project(p: Point, { a, b, length }: Pick<Rail, 'a' | 'b' | 'length'>) {
  if (length === 0) return { point: a, along: 0 }
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length ** 2))
  const point: Point = [a[0] + t * dx, a[1] + t * dy]
  return { point, along: t * length }
}

// Viterbi: the cheapest path through the candidates. It costs to be far from the GPS, to move
// differently than the GPS did, and most of all to move between rails that aren't connected
function matchPoints(points: Point[], network: Network, keepRight: boolean): Candidate[] {
  const headings = getHeadings(points)
  const steps = points.map((p, i) => findCandidates(p, headings[i], network.rails, keepRight))

  let costs = steps[0].map((c) => c.distance)
  const previous: number[][] = [[]]

  for (let i = 1; i < steps.length; i++) {
    const move: Point = [points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]]
    const limit = Math.hypot(...move) + ROUTE_SLACK
    const next = steps[i].map(() => Infinity)
    const back: number[] = []

    steps[i - 1].forEach((prev, k) => {
      const expected: Point = [prev.point[0] + move[0], prev.point[1] + move[1]]
      const ahead = explore(prev, network, limit)
      const behind = explore(reverse(prev), network, MAX_BACKTRACK)

      steps[i].forEach((c, j) => {
        let cost = costs[k] + c.distance + JUMP_WEIGHT * distance(expected, c.point)
        if (!prev.rail !== !c.rail) cost += LEAVE_TRACK_COST
        else if (
          c.rail &&
          routeLength(prev, c, ahead) > limit &&
          routeLength(reverse(prev), reverse(c), behind) > MAX_BACKTRACK
        )
          cost += DISCONNECTED_COST

        if (cost < next[j]) [next[j], back[j]] = [cost, k]
      })
    })
    costs = next
    previous.push(back)
  }

  let current = costs.indexOf(Math.min(...costs))
  const path: Candidate[] = []
  for (let i = steps.length - 1; i >= 0; i--) {
    path[i] = steps[i][current]
    current = previous[i][current]
  }
  return path
}

// iOS sometimes moves the GPS onto a nearby road. If the line leaves the rails and comes back, and
// the rails in between are about as long, it follows the rails instead
function bridgeDetours(points: Point[], matched: Candidate[], network: Network): Point[] {
  const result = matched.map((c) => c.point)

  for (let i = 1; i < matched.length; i++) {
    if (matched[i].rail) continue

    let end = i
    while (end < matched.length && !matched[end].rail) end++
    if (matched[i - 1].rail && end < matched.length) bridge(i - 1, end)
    i = end
  }
  return result

  // The points next to a detour may already be off, so the way back is also tried from further out
  function bridge(start: number, end: number) {
    for (let shift = 0; shift <= DETOUR.maxAnchorShift; shift++) {
      const [from, to] = [start - shift, end + shift]
      if (!matched[from]?.rail || !matched[to]?.rail) return

      const travelled = [0]
      for (let i = from + 1; i <= to; i++)
        travelled.push(travelled[travelled.length - 1] + distance(points[i - 1], points[i]))
      const total = travelled[travelled.length - 1]

      const limit = total * DETOUR.maxRatio + DETOUR.slack
      const route = findRoute(matched[from], matched[to], network, limit)
      if (!route) continue

      const length = route.slice(1).reduce((sum, p, i) => sum + distance(route[i], p), 0)
      if (length < total * DETOUR.minRatio - DETOUR.slack) continue

      const onRoute = travelled.map((d) => pointAlong(route, total > 0 ? (d / total) * length : 0))
      if (onRoute.some((p, i) => distance(p, points[from + i]) > DETOUR.maxDistance)) continue

      onRoute.forEach((p, i) => (result[from + i] = p))
      return
    }
  }
}

function pointAlong(route: Point[], target: number): Point {
  let left = target
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]]
    const length = distance(a, b)
    if (length > 0 && left <= length)
      return [a[0] + ((b[0] - a[0]) * left) / length, a[1] + ((b[1] - a[1]) * left) / length]
    left -= length
  }
  return route[route.length - 1]
}

const reverse = (c: Candidate): Candidate => ({
  ...c,
  direction: [-c.direction[0], -c.direction[1]],
})

// The rail a candidate is on, as a step in its direction of travel
function toStep({ rail, direction, point }: Candidate): Step | null {
  if (!rail) return null
  const forward =
    (rail.b[0] - rail.a[0]) * direction[0] + (rail.b[1] - rail.a[1]) * direction[1] > 0
  const [from, to, end] = forward ? [rail.from, rail.to, rail.b] : [rail.to, rail.from, rail.a]
  return { from, to, length: distance(point, end), direction, previous: null }
}

const stepKey = (from: number, to: number) => `${from}>${to}`

// Dijkstra from a candidate in its direction of travel, without turns too sharp for a tram.
// A step's length is measured to its end
function explore(c: Candidate, { nodes, neighbours }: Network, limit: number): Map<string, Step> {
  const reached = new Map<string, Step>()
  const first = toStep(c)
  const queue = first ? [first] : []

  while (queue.length > 0) {
    let nearest = 0
    queue.forEach((step, i) => {
      if (step.length < queue[nearest].length) nearest = i
    })
    const [step] = queue.splice(nearest, 1)
    const key = stepKey(step.from, step.to)
    if (reached.has(key)) continue

    reached.set(key, step)
    if (step.length > limit) continue

    for (const next of neighbours[step.to]) {
      if (next === step.from || reached.has(stepKey(step.to, next))) continue

      const [a, b] = [nodes[step.to], nodes[next]]
      const length = distance(a, b)
      const isLong = length >= MIN_DIRECTION_LENGTH
      const direction: Point = isLong
        ? [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
        : step.direction
      if (dot(direction, step.direction) < MIN_TURN_COS) continue

      queue.push({
        from: step.to,
        to: next,
        length: step.length + length,
        direction,
        previous: step,
      })
    }
  }
  return reached
}

function routeLength(from: Candidate, to: Candidate, reached: Map<string, Step>): number {
  const [start, end] = [toStep(from), toStep(to)]
  if (!start || !end) return Infinity
  const step = reached.get(stepKey(end.from, end.to))
  const length = step ? step.length - end.length : Infinity
  return length >= 0 ? length : Infinity
}

function findRoute(from: Candidate, to: Candidate, network: Network, limit: number) {
  const reached = explore(from, network, limit)
  if (routeLength(from, to, reached) > limit) return null

  const end = toStep(to)!
  const route = [to.point]
  let step = reached.get(stepKey(end.from, end.to))?.previous
  while (step) {
    route.push(network.nodes[step.to])
    step = step.previous
  }
  return [...route, from.point].reverse()
}

// Unit vectors. Standing still says nothing about direction, so the last known heading is kept
function getHeadings(points: Point[]): (Point | null)[] {
  let last: Point | null = null
  return points.map((_, i) => {
    const before = points[Math.max(0, i - 3)]
    const after = points[Math.min(points.length - 1, i + 3)]
    const length = distance(before, after)
    if (length > MIN_HEADING_DISTANCE)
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
  const nearest = new Map<number, Candidate>()

  for (const rail of rails) {
    const { a, b, line, length } = rail
    if (Math.min(a[0], b[0]) - p[0] > MAX_DISTANCE || p[0] - Math.max(a[0], b[0]) > MAX_DISTANCE)
      continue
    if (Math.min(a[1], b[1]) - p[1] > MAX_DISTANCE || p[1] - Math.max(a[1], b[1]) > MAX_DISTANCE)
      continue

    const { point } = project(p, rail)
    const d = distance(p, point)
    if (d > MAX_DISTANCE || d >= (nearest.get(line)?.distance ?? Infinity)) continue

    const direction: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
    const cos = heading ? dot(heading, direction) : 1
    if (Math.abs(cos) < MAX_ANGLE_COS) continue

    const travel: Point = cos < 0 ? [-direction[0], -direction[1]] : direction
    nearest.set(line, { point, distance: d, direction: travel, rail })
  }

  const found = [...nearest.values()]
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
    { point: p, distance: gpsCost, direction: [0, 0], rail: null },
  ]
}

function isRightOf(other: Candidate, c: Candidate, heading: Point): boolean {
  if (Math.abs(dot(other.direction, c.direction)) < MIN_PARALLEL_COS) return false
  const offset: Point = [other.point[0] - c.point[0], other.point[1] - c.point[1]]
  const gap = dot(offset, [heading[1], -heading[0]])
  return gap > PARALLEL_GAP.min && gap < PARALLEL_GAP.max
}

// The track part of the way from raw (0) to snapped (1)
export function slideTrack(raw: Track, snapped: Track, progress: number): Track {
  if (progress === 0) return raw
  if (progress === 1) return snapped

  const between = (a: Coordinate, b: Coordinate): Coordinate => [
    a[0] + (b[0] - a[0]) * progress,
    a[1] + (b[1] - a[1]) * progress,
  ]
  return {
    ...raw,
    segments: raw.segments.map((s, i) => ({
      ...s,
      from: between(s.from, snapped.segments[i].from),
      to: between(s.to, snapped.segments[i].to),
    })),
  }
}
