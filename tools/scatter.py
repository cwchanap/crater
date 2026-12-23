"""Street furniture positions: trees, lamps, vending machines and traffic signals."""
import math

import numpy as np
import shapely

from common import bounds_box, overture, rng
from streets import MAJOR, Road

MAX_TREES = 3900
# the crown of the wider tree of models.py at scale 1: its radius, and the heights it starts and ends at
CROWN, CROWN_LOW, CROWN_TOP = 2.3, 3.5, 8.6
# how far a crown may brush into a wall (never into a sign), and the smallest tree worth planting
BRUSH, SMALLEST = 0.4, 0.55
MAX_LAMPS = 2400
EXTRA_VENDING = 220
CELL = 16.0  # must be at least the largest spacing asked for


class Spots:
    """Accepts positions that are clear of obstacles and not crowding an earlier one."""

    def __init__(self, obstacles):
        self.obstacles = obstacles
        shapely.prepare(obstacles)
        self.inside = bounds_box(-2.0)
        shapely.prepare(self.inside)
        self.cells: dict = {}

    def take(self, x: float, z: float, clearance: float, spacing: float) -> bool:
        p = shapely.Point(x, z)
        if not self.inside.contains(p) or shapely.dwithin(self.obstacles, p, clearance):
            return False
        i, j = int(x // CELL), int(z // CELL)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                if any(math.hypot(x - a, z - b) < spacing for a, b in self.cells.get((i + di, j + dj), ())):
                    return False
        self.cells.setdefault((i, j), []).append((x, z))
        return True


def _along(line, step: float, start: float):
    """(point, unit direction) every `step` metres."""
    for s in np.arange(start, line.length, step):
        p, a, b = line.interpolate(s), line.interpolate(max(s - 0.5, 0)), line.interpolate(min(s + 0.5, line.length))
        d = np.array((b.x - a.x, b.y - a.y))
        yield np.array((p.x, p.y)), d / (np.linalg.norm(d) or 1.0)


def _left(u):
    """Unit vector to the left of heading `u`, seen from above."""
    return np.array((u[1], -u[0]))


def trees(obstacles, roads: list[Road], walk_surface, park, paths, walls: list, signs: list) -> list[float]:
    """Mapped trees first, then avenue rows, then a jittered grid through the parks.

    `walls` (decks included) and `signs` are what a crown has to fit beside, as (geometry, bottom, top). A tree with
    little room is planted smaller."""
    spots = Spots(obstacles)
    blocked_surface = walk_surface
    shapely.prepare(blocked_surface)
    overhead = [(*wall, BRUSH) for wall in walls] + [(*sign, 0.0) for sign in signs]
    nearby = shapely.STRtree([geom for geom, *_ in overhead])
    out = []

    def add(x, z, spacing, scale):
        p = shapely.Point(x, z)
        if len(out) >= MAX_TREES or blocked_surface.intersects(p):
            return
        for i in nearby.query(p, predicate="dwithin", distance=CROWN * scale):
            geom, lo, hi, give = overhead[i]
            if lo < CROWN_TOP * scale and hi > CROWN_LOW * SMALLEST:
                scale = min(scale, (geom.distance(p) + give) / CROWN)
        if scale >= SMALLEST and spots.take(x, z, 0.8, spacing):
            out.append((round(float(x), 1), round(float(z), 1), round(float(scale), 2)))

    for row in overture("land"):
        if row["class"] == "tree" and row["geom"].geom_type == "Point":
            p = row["geom"]
            add(p.x, p.y, 2.5, rng("tree", row["id"]).uniform(0.85, 1.2))
    g = rng("avenue-trees")
    for road in roads:
        if road.cls not in MAJOR:
            continue
        for side in ((1,) if road.oneway else (1, -1)):
            for p, u in _along(road.line, 14.0, 6.0):
                q = p + _left(u) * side * (road.half + 1.3)
                add(q[0], q[1], 9.0, g.uniform(0.75, 1.0))
    cells = []
    shapely.prepare(park)
    spacing = 7.5
    xs, zs = np.meshgrid(np.arange(*park.bounds[0::2], spacing), np.arange(*park.bounds[1::2], spacing))
    g = rng("park-trees")
    jitter = np.array([[g.uniform(-2.8, 2.8), g.uniform(-2.8, 2.8)] for _ in range(xs.size)])
    pts = np.column_stack((xs.ravel(), zs.ravel())) + jitter
    cells = pts[shapely.contains(park, shapely.points(pts))]
    shapely.prepare(paths)
    cells = cells[~shapely.dwithin(paths, shapely.points(cells), 1.6)]
    order = list(range(len(cells)))
    g.shuffle(order)
    for i in order:
        add(cells[i][0], cells[i][1], 4.5, g.uniform(0.7, 1.35))
    return [v for tree in out for v in tree]


def lamps(obstacles, roads: list[Road], road_surface) -> list[float]:
    """Mapped lamps, then more at regular intervals along the kerbs (avenues first), facing the carriageway."""
    spots = Spots(obstacles)
    shapely.prepare(road_surface)
    out = []
    kerbs = shapely.STRtree([r.line for r in roads])
    for row in overture("infrastructure"):
        if row["class"] != "street_lamp":
            continue
        p = row["geom"].centroid
        if road_surface.intersects(p) or not spots.take(p.x, p.y, 0.35, 3.0):
            continue
        line = roads[kerbs.nearest(p)].line
        foot = line.interpolate(line.project(p))
        out.append((round(p.x, 1), round(p.y, 1), round(math.atan2(foot.x - p.x, foot.y - p.y), 2)))
    order = sorted(roads, key=lambda r: (r.cls not in MAJOR, r.cls == "service", -r.line.length))
    for road in order:
        if road.cls == "service":
            continue
        major = road.cls in MAJOR
        sides = (1, -1) if major and not road.oneway else (1,)
        for side in sides:
            for n, (p, u) in enumerate(_along(road.line, 30.0 if major else 27.0, 9.0)):
                facing = side if major else (1 if n % 2 else -1)
                offset = road.half + 0.6
                q = p + _left(u) * facing * offset
                if len(out) >= MAX_LAMPS or road_surface.intersects(shapely.Point(q)):
                    continue
                if spots.take(q[0], q[1], 0.35, 16.0):
                    towards = -_left(u) * facing
                    out.append((round(float(q[0]), 1), round(float(q[1]), 1), round(math.atan2(*towards), 2)))
    return [v for lamp in out for v in lamp]


def vending(obstacles, edges: list[dict], road_surface) -> list[float]:
    """Mapped machines turned away from the nearest wall, plus a sprinkle along street-facing walls."""
    spots = Spots(obstacles)
    shapely.prepare(road_surface)
    out = []

    def add(edge, s):
        q = edge["a"] + edge["u"] * s + edge["n"] * 0.45
        if not road_surface.intersects(shapely.Point(q)) and spots.take(q[0], q[1], 0.3, 1.3):
            out.append((round(float(q[0]), 1), round(float(q[1]), 1), round(math.atan2(*edge["n"]), 2)))

    walls = [shapely.LineString([e["a"], e["a"] + e["u"] * e["len"]]) for e in edges]
    tree = shapely.STRtree(walls)
    for row in overture("infrastructure"):
        if row["class"] == "vending_machine":
            p = row["geom"].centroid
            i = tree.nearest(p)
            if walls[i].distance(p) < 12:
                add(edges[i], min(max(walls[i].project(p), 0.6), edges[i]["len"] - 0.6))
    g = rng("vending")
    order = [e for e in edges if e["len"] > 4]
    g.shuffle(order)
    mapped = len(out)
    for edge in order:
        if len(out) >= mapped + EXTRA_VENDING:
            break
        s = g.uniform(0.9, edge["len"] - 0.9)
        add(edge, s)
    return [v for machine in out for v in machine]


def signals(obstacles, roads: list[Road], road_surface, stops: list[dict]) -> tuple[list[float], list[int]]:
    """Poles on the left kerb beside each mapped signal, facing the traffic they stop, and one at every stop line
    with lights that has none. `stops` are the lit approaches of traffic.py. Returns the poles and the light group
    each one shows (-1: no junction of the cars', so it stays green)."""
    spots = Spots(obstacles)
    shapely.prepare(road_surface)
    out, groups = [], []

    def lit(p, u):
        """The nearest lit stop line a pole at `p` can serve: traffic heading `u`, with the pole ahead of it (far
        side of the junction) or about level."""
        near = [(float(np.hypot(*(p - (s["x"], s["z"])))), i) for i, s in enumerate(stops)
                if u @ (s["ux"], s["uz"]) > 0.8 and (p - (s["x"], s["z"])) @ u > -20.0]
        return stops[min(near)[1]] if near and min(near)[0] <= 30.0 else None

    def add(q, u, spacing: float, stop: dict | None = None) -> bool:
        """Stand a pole at `q` for traffic heading `u`, unless that is on the road or in the way. It shows the
        lights of `stop`, or of whichever stop line it turns out to be at."""
        if road_surface.intersects(shapely.Point(q)) or not spots.take(q[0], q[1], 0.35, spacing):
            return False
        out.append((round(float(q[0]), 1), round(float(q[1]), 1), round(math.atan2(-u[0], -u[1]), 2)))
        stop = stop or lit(q, u)
        groups.append(stop["group"] if stop else -1)
        return True

    major = [r for r in roads if r.cls != "service"]
    tree = shapely.STRtree([r.line for r in major])
    rows = sorted((r for r in overture("infrastructure") if r["class"] == "traffic_signals"), key=lambda r: r["id"])
    for row in rows:
        p = row["geom"].centroid
        near = tree.query(p, predicate="dwithin", distance=14.0)
        if not len(near):
            continue
        road = major[min(near, key=lambda i: (major[i].cls not in MAJOR, major[i].line.distance(p)))]
        s = road.line.project(p)
        a, b = road.line.interpolate(max(s - 1, 0)), road.line.interpolate(min(s + 1, road.line.length))
        u = np.array((b.x - a.x, b.y - a.y))
        u /= np.linalg.norm(u) or 1.0
        c = np.array(road.line.interpolate(s).coords[0])
        if not road.oneway and not lit(c, u) and lit(c, -u):
            u = -u
        for extra in (0.7, 2.0, 4.0, 7.0, 10.0):
            q = c + _left(u) * (road.half + extra)
            if not road_surface.intersects(shapely.Point(q)):
                add(q, u, 9.0)
                break

    for stop in stops:
        at, u = np.array((stop["x"], stop["z"])), np.array((stop["ux"], stop["uz"]))
        served = any(g == stop["group"] and math.hypot(x - at[0], z - at[1]) < 20.0
                     and np.dot((math.sin(yaw), math.cos(yaw)), u) < -0.8 for (x, z, yaw), g in zip(out, groups))
        if not served:
            # at the left kerb of the stop line, or else the nearest free spot: back along the kerb, further from it,
            # or ahead on the far side of the junction
            tries = sorted((abs(back) + extra, back, extra) for back in range(-20, 17)
                           for extra in np.arange(0.7, 16.0, 0.5))
            for _, back, extra in tries:
                q = at - u * back + _left(u) * (stop["half"] + extra)
                if math.hypot(*(q - at)) <= 24.0 and add(q, u, 1.5, stop):
                    break
    return [v for signal in out for v in signal], groups
