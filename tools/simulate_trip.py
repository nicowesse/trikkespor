#!/usr/bin/env python3
"""Simulate a tram trip along the real tracks, written as a Sensor Logger JSON export.

    python3 tools/simulate_trip.py trip.json --via 'Kjelsås,Storo (A),Majorstuen'
    python3 tools/import_export.py trip.json

It takes the shortest way through the tracks, so add stops to --via to steer it.
Needs tiles/trams.geojson. Stop names are in tools/tram_stops.json (from OpenStreetMap).
"""

import argparse
import heapq
import json
import math
import random
import sys
from collections import defaultdict
from datetime import datetime
from itertools import accumulate, count
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
METERS_PER_DEGREE = 111_320
LON_SCALE = math.cos(math.radians(59.91))

JOIN_DISTANCE = 0.5
MAX_RAIL_LENGTH = 8
MIN_TURN_COS = 0.6
WRONG_SIDE_FACTOR = 4
VIA_DISTANCE = 35
STOP_DISTANCE = 25

HZ = 20
STEP = 1 / HZ
ACCELERATION = 0.55
BRAKING = 0.5
HARD_BRAKING = 1.5
SIDEWAYS_LIMIT = 0.75


def to_meters(coordinate):
    return coordinate[0] * METERS_PER_DEGREE * LON_SCALE, coordinate[1] * METERS_PER_DEGREE


def distance(p, q):
    return math.hypot(p[0] - q[0], p[1] - q[1])


def between(p, q, t):
    return p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])


def direction(p, q):
    length = distance(p, q)
    return (q[0] - p[0]) / length, (q[1] - p[1]) / length


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1]


def smooth(values, radius):
    sums = [0, *accumulate(values)]
    result = []
    for i in range(len(values)):
        low, high = max(0, i - radius), min(len(values), i + radius + 1)
        result.append((sums[high] - sums[low]) / (high - low))
    return result


class Network:
    """The tram tracks as short rails between nodes, joined where the end of a line touches another."""

    def __init__(self, lines):
        self.nodes = []
        self.neighbours = defaultdict(set)
        self._node_grid = defaultdict(list)
        self._rail_grid = defaultdict(list)
        self._wrong_side = {}

        ends = [end for line in lines for end in (line[0], line[-1])]
        for line in lines:
            ids = [self._node(p) for p in self._split(line, ends)]
            for a, b in zip(ids, ids[1:]):
                if a != b:
                    self.neighbours[a].add(b)
                    self.neighbours[b].add(a)

        for a in self.neighbours:
            for b in self.neighbours[a]:
                p, q = self.nodes[a], self.nodes[b]
                middle = between(p, q, 0.5)
                cell = int(middle[0] // 20), int(middle[1] // 20)
                self._rail_grid[cell].append((middle, direction(p, q)))

    def _split(self, line, ends):
        points = [line[0]]
        for p, q in zip(line, line[1:]):
            length = distance(p, q)
            if length == 0:
                continue
            parts = max(1, round(length / MAX_RAIL_LENGTH))
            splits = [k / parts for k in range(1, parts)]
            for end in ends:
                t = dot((end[0] - p[0], end[1] - p[1]), direction(p, q)) / length
                if 0 < t < 1 and distance(end, between(p, q, t)) < JOIN_DISTANCE:
                    splits.append(t)
            points += [between(p, q, t) for t in sorted(splits)] + [q]
        return points

    def _node(self, point):
        x, y = int(point[0]), int(point[1])
        for i in range(x - 1, x + 2):
            for j in range(y - 1, y + 2):
                for node in self._node_grid[i, j]:
                    if distance(self.nodes[node], point) < JOIN_DISTANCE:
                        return node
        self.nodes.append(point)
        self._node_grid[x, y].append(len(self.nodes) - 1)
        return len(self.nodes) - 1

    def is_wrong_side(self, a, b):
        """Whether there is a parallel track to the right, which is where trams drive."""
        if (a, b) not in self._wrong_side:
            self._wrong_side[a, b] = self._has_track_to_the_right(self.nodes[a], self.nodes[b])
        return self._wrong_side[a, b]

    def _has_track_to_the_right(self, p, q):
        heading = direction(p, q)
        middle = between(p, q, 0.5)
        x, y = int(middle[0] // 20), int(middle[1] // 20)
        for i in range(x - 1, x + 2):
            for j in range(y - 1, y + 2):
                for other, other_heading in self._rail_grid[i, j]:
                    offset = other[0] - middle[0], other[1] - middle[1]
                    if (
                        1.5 < dot(offset, (heading[1], -heading[0])) < 8
                        and abs(dot(offset, heading)) < 6
                        and dot(heading, other_heading) > 0.95
                    ):
                        return True
        return False

    def route(self, via):
        """The cheapest way past all the stops in order, without turns too sharp for a tram."""
        near = [
            {n for n in self.neighbours if min(distance(self.nodes[n], p) for p in stop) < VIA_DISTANCE}
            for stop in via
        ]
        order = count()
        queue = [(0, next(order), (None, n, 1), None) for n in near[0]]
        came_from = {}

        while queue:
            cost, _, state, previous = heapq.heappop(queue)
            if state in came_from:
                continue
            came_from[state] = previous
            before, node, passed = state
            if passed == len(via):
                return self._points(state, came_from)

            for after in self.neighbours[node]:
                if after == before or (before is not None and self._too_sharp(before, node, after)):
                    continue
                length = distance(self.nodes[node], self.nodes[after])
                if self.is_wrong_side(node, after):
                    length *= WRONG_SIDE_FACTOR
                following = (node, after, passed + (after in near[passed]))
                heapq.heappush(queue, (cost + length, next(order), following, state))
        return None

    def _too_sharp(self, a, b, c):
        a, b, c = (self.nodes[n] for n in (a, b, c))
        return dot(direction(a, b), direction(b, c)) < MIN_TURN_COS

    def _points(self, state, came_from):
        points = []
        while state:
            points.append(self.nodes[state[1]])
            state = came_from[state]
        return points[::-1]


def one_point_per_meter(route):
    travelled = [0, *accumulate(distance(p, q) for p, q in zip(route, route[1:]))]
    points, i = [], 0
    for meter in range(int(travelled[-1]) + 1):
        while travelled[i + 1] < meter:
            i += 1
        t = (meter - travelled[i]) / (travelled[i + 1] - travelled[i])
        points.append(between(route[i], route[i + 1], t))
    return list(zip(smooth([p[0] for p in points], 7), smooth([p[1] for p in points], 7)))


def headings_and_curves(points):
    """The heading in radians, and the curvature (1/m, positive to the left), for every metre."""
    last = len(points) - 1
    headings = []
    for m in range(last + 1):
        p, q = points[max(0, m - 4)], points[min(last, m + 4)]
        headings.append(math.atan2(q[1] - p[1], q[0] - p[0]))

    curves = []
    for m in range(last + 1):
        turn = headings[min(last, m + 4)] - headings[max(0, m - 4)]
        curves.append(((turn + math.pi) % (2 * math.pi) - math.pi) / 8)
    return headings, smooth(curves, 5)


def plan_halts(points, stops, rnd):
    """Where the tram stops (in metres) and for how many seconds, plus the names of the stops."""
    last = len(points) - 1
    halts, names = {}, {}
    for name, platforms in stops.items():
        off, meter = min((min(distance(p, q) for q in platforms), m) for m, p in enumerate(points))
        if off < STOP_DISTANCE:
            halts[meter], names[meter] = rnd.uniform(14, 32), name

    for _ in range(max(2, last // 1500)):  # traffic lights and queues
        meter = rnd.randrange(100, last - 100)
        if all(abs(meter - other) > 80 for other in halts):
            halts[meter] = rnd.uniform(5, 25)

    halts.setdefault(0, 8)
    halts[last] = 10
    return halts, [names[m] for m in sorted(names)]


def plan_speeds(curves, halts, rnd):
    """The highest comfortable speed for every metre."""
    last = len(curves) - 1
    zones = [rnd.uniform(8, 12.5) for _ in range(last // 400 + 2)]
    speeds = [
        min(zones[m // 400], math.sqrt(SIDEWAYS_LIMIT / max(abs(curve), 1e-4)))
        for m, curve in enumerate(curves)
    ]
    order = sorted(halts)
    hard = set(rnd.sample(order[1:-1], max(1, len(order) // 5)))
    for meter in order:
        speeds[meter] = 0

    for m in range(1, last + 1):
        speeds[m] = min(speeds[m], math.sqrt(speeds[m - 1] ** 2 + 2 * ACCELERATION))
    next_halt = last
    for m in range(last - 1, -1, -1):
        if m in halts:
            next_halt = m
        braking = HARD_BRAKING if next_halt in hard else BRAKING
        speeds[m] = min(speeds[m], math.sqrt(speeds[m + 1] ** 2 + 2 * braking))
    return speeds


def drive(planned, halts):
    """The position (in metres) and speed for every time step."""
    last = len(planned) - 1
    order = sorted(halts)
    done = {0}
    waiting, position = halts[0], 0.0
    steps = []
    while position < last - 0.5 or waiting > 0:
        speed = 0
        if waiting > 0:
            waiting -= STEP
        else:
            m = int(position)
            speed = max(0.35, planned[m] + (planned[min(last, m + 1)] - planned[m]) * (position % 1))
            position = min(last, position + speed * STEP)
            for meter in order:
                if meter not in done and position >= meter - 0.4:
                    done.add(meter)
                    waiting, position, speed = halts[meter], float(meter), 0
        steps.append((position, speed))
    return steps


def simulate(points, stops, softness, label, start, rnd):
    headings, curves = headings_and_curves(points)
    halts, names = plan_halts(points, stops, rnd)
    steps = drive(plan_speeds(curves, halts, rnd), halts)

    meters = [int(position) for position, _ in steps]
    speeds = smooth(smooth([speed for _, speed in steps], softness), softness)
    last = len(speeds) - 1
    forwards = [
        (speeds[min(last, i + 1)] - speeds[max(0, i - 1)]) / (2 * STEP) for i in range(last + 1)
    ]
    leftwards = smooth([speeds[i] ** 2 * curves[m] for i, m in enumerate(meters)], 8)
    patches = [rnd.choice([0.4, 0.7, 1, 1, 1.9]) for _ in range((len(points) - 1) // 60 + 2)]
    rail_wear = smooth([patch for patch in patches for _ in range(60)], 15)

    start_ns = int(start.timestamp() * 1e9)
    readings = []

    def add(sensor, elapsed_ns, **values):
        readings.append(
            {
                "sensor": sensor,
                "time": str(start_ns + elapsed_ns),
                "seconds_elapsed": str(elapsed_ns / 1e9),
                **{key: str(value) for key, value in values.items()},
            }
        )

    add("Annotation", 0, text=label, millisecond_press_duration=100)
    gps_x = gps_y = sway = 0.0
    for i, m in enumerate(meters):
        elapsed = i * 1_000_000_000 // HZ
        shake = 0.02 + 0.027 * speeds[i] * rail_wear[m]
        sway = 0.9 * sway + rnd.gauss(0, 0.3 * shake)
        # iOS reports the force on the passenger, which points opposite to the acceleration
        add(
            "Accelerometer",
            elapsed + 7_000_000,
            x=leftwards[i] + sway + rnd.gauss(0, shake * 0.8),
            y=-forwards[i] + rnd.gauss(0, shake),
            z=rnd.gauss(0, shake * 0.8),
        )
        if i % HZ == 0:
            gps_x = 0.93 * gps_x + rnd.gauss(0, 0.8)
            gps_y = 0.93 * gps_y + rnd.gauss(0, 0.8)
            add(
                "Location",
                elapsed,
                latitude=(points[m][1] + gps_y) / METERS_PER_DEGREE,
                longitude=(points[m][0] + gps_x) / (METERS_PER_DEGREE * LON_SCALE),
                speed=max(0, speeds[i] + rnd.gauss(0, 0.1)) if speeds[i] > 0.1 else 0,
                bearing=(90 - math.degrees(headings[m])) % 360,
                horizontalAccuracy=round(rnd.uniform(4, 9), 1),
                verticalAccuracy=5,
                speedAccuracy=0.5,
                bearingAccuracy=10,
                altitude=50,
            )

    readings.append(
        {
            "sensor": "Metadata",
            "device id": "simulated",
            "device name": "simulated",
            "recording epoch time": str(start_ns // 10**6),
            "recording time": start.isoformat(),
        }
    )
    return readings, names, len(steps) * STEP


def main():
    parser = argparse.ArgumentParser(
        description="Simulate a tram trip, written as a Sensor Logger JSON export."
    )
    parser.add_argument("out", type=Path, help="the .json file to write")
    parser.add_argument("--via", required=True, help="stop names in order, separated by commas")
    parser.add_argument("--label", help="default: SIMULATED <first stop> - <last stop>")
    parser.add_argument(
        "--start", type=datetime.fromisoformat, help="like 2026-12-28T10:00 (default: 2 hours ago)"
    )
    parser.add_argument("--seed", type=int, default=1, help="another number gives another trip")
    parser.add_argument(
        "--softness", type=int, default=17, help="higher: gentler driving, fewer jolts (default: 17)"
    )
    args = parser.parse_args()

    stops = json.loads((ROOT / "tools/tram_stops.json").read_text(encoding="utf-8"))
    stops = {name: [to_meters(c) for c in platforms] for name, platforms in stops.items()}
    via = [name.strip() for name in args.via.split(",")]
    if unknown := [name for name in via if name not in stops]:
        sys.exit(f"error: unknown stops: {', '.join(unknown)}\nknown: {', '.join(sorted(stops))}")
    if len(via) < 2:
        sys.exit("error: --via needs at least two stops")

    try:
        tracks = json.loads((ROOT / "tiles/trams.geojson").read_text(encoding="utf-8"))
    except OSError as e:
        sys.exit(f"error: cannot read the tram tracks: {e}")
    lines = [[to_meters(c) for c in line] for line in tracks["geometry"]["coordinates"]]

    route = Network(lines).route([stops[name] for name in via])
    if not route:
        sys.exit("error: found no way between those stops")
    points = one_point_per_meter(route)
    if len(points) < 300:
        sys.exit("error: the trip is shorter than 300 m")

    start = args.start or datetime.fromtimestamp(int(datetime.now().timestamp()) - 7200)
    label = args.label or f"SIMULATED {via[0]} - {via[-1]}"
    readings, names, seconds = simulate(
        points, stops, args.softness, label, start.astimezone(), random.Random(args.seed)
    )
    args.out.write_text(json.dumps(readings, ensure_ascii=False), encoding="utf-8")
    print(f"{label}: {len(points) / 1000:.1f} km, {seconds / 60:.0f} min, {len(readings)} readings")
    print(f"Stops: {', '.join(names)}")


if __name__ == "__main__":
    main()
