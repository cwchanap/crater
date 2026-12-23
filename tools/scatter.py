"""Street furniture positions: trees, lamps, vending machines and traffic signals for cars and walkers."""
import math

import numpy as np
import shapely
from shapely.ops import substring

from common import bounds_box, lines as line_parts, overture, rng
from crosswalks import AT_STOP, StopLines
from kerbs import MEDIAN
from streets import MAJOR, Road

MAX_TREES = 3900
# the crown of the wider tree of models.py at scale 1: its radius, and the heights it starts and ends at
CROWN, CROWN_LOW, CROWN_TOP = 2.3, 3.5, 8.6
# how far a crown may brush into a wall (never into a sign), and the smallest tree worth planting
BRUSH, SMALLEST = 0.4, 0.55
MAX_LAMPS = 2400
# m off the kerb that a lamp may stand, best first, and how far from the lines people walk along
LAMP_OFFSETS, PASSING = (0.6, 0.3, 1.8), 0.6
EXTRA_VENDING = 220
CELL = 16.0  # must be at least the largest spacing asked for
# the heights the head of a pedestrian signal (models.py) starts and ends at
PED_LOW, PED_TOP = 2.3, 3.2
# a shorter stretch only clips a corner of the road, and a walk that stops this far out in it goes nowhere
SHORTEST, DEAD_END = 5.0, 3.0
# m past a paint's end that the kerb is looked for
TO_KERB = 25.0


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
        self.add(x, z)
        return True

    def add(self, x: float, z: float) -> None:
        """Something already standing there."""
        self.cells.setdefault((int(x // CELL), int(z // CELL)), []).append((x, z))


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


def lamps(obstacles, roads: list[Road], road_surface, walk_lines) -> list[float]:
    """Mapped lamps, then more at regular intervals along the kerbs (avenues first), facing the carriageway, where they
    are not in the way of people on the `walk_lines`."""
    spots = Spots(obstacles)
    shapely.prepare(walk_lines)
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
                towards = -_left(u) * facing
                for offset in LAMP_OFFSETS:
                    q = np.round(p - towards * (road.half + offset), 1)
                    foot = shapely.Point(q)
                    if len(out) >= MAX_LAMPS or road_surface.intersects(foot) or walk_lines.dwithin(foot, PASSING):
                        continue
                    if spots.take(q[0], q[1], 0.35, 16.0):
                        out.append((float(q[0]), float(q[1]), round(math.atan2(*towards), 2)))
                        break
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


def lit_crossings(walks: list, crossings: list, road) -> list[tuple]:
    """(end, end, group) of each way the walk lines have over a road with lights, from kerb to kerb.

    `crossings` is that of world.json and `road` the road surface."""
    kerbs = road.boundary
    shapely.prepare(road)
    shapely.prepare(kerbs)
    out = []
    for walk, start, end, group in zip(*[iter(crossings)] * 4):
        if group < 0:
            continue
        line = shapely.LineString(np.reshape(walks[walk], (-1, 2)))
        ends = [(s, line.interpolate(s)) for s in (start, end)]
        dead = any((s < 0.3 or s > line.length - 0.3) and road.intersects(p) and not kerbs.dwithin(p, DEAD_END)
                   for s, p in ends)
        if end - start >= SHORTEST and not dead:
            out.append((*(np.array(p.coords[0]) for _, p in ends), group))
    return out


def split_crossings(walks: list, traffic: dict) -> list[tuple]:
    """(kerb, median, timing, median, kerb) of each way onto a road whose halves go by different lights: the ends of
    the near half, the timing of its cars (None without lights), and the ends of the far one.

    `traffic` is that of world.json."""
    groups = traffic["groups"]
    ways = shapely.STRtree([shapely.LineString(np.reshape(lane["p"], (-1, 2))) for lane in traffic["lanes"]])
    # the mouth of a small street has no cars to be wrong about
    spans = [(walk, start, end, group) for walk, start, end, group in zip(*[iter(traffic["crossings"])] * 4)
             if group >= 0 or len(ways.query(substring(shapely.LineString(np.reshape(walks[walk], (-1, 2))), start, end),
                                             predicate="intersects"))]
    out = []
    for (walk, start, end, group), (other, *beyond, far_group) in zip(spans, spans[1:]):
        near, far = (tuple(groups[g]) if g >= 0 else None for g in (group, far_group))
        if walk != other or near == far or beyond[0] - end >= MEDIAN:
            continue
        line = shapely.LineString(np.reshape(walks[walk], (-1, 2)))
        a, b, c, d = (np.array(line.interpolate(s).coords[0]) for s in (start, end, *beyond))
        # round a corner, the other one is out of sight of this one
        if (b - a) @ (d - c) > 0.8 * math.dist(a, b) * math.dist(c, d):
            out += [(a, b, near, c, d), (d, c, far, b, a)]
    return out


def _to_kerb(p, u, road):
    """`p` moved along `u` until it is off the road; `p` itself where the road goes on and on."""
    for s in np.arange(0.0, TO_KERB, 0.25):
        if not road.contains(shapely.Point(p + u * s)):
            return p + u * s
    return p


def painted_crossings(paint: list, road, traffic: dict) -> list[tuple]:
    """(end, end, groups) of each painted crosswalk just past a lit stop line, from kerb to kerb.

    `paint` are the crosswalks' centrelines and `traffic` that of world.json. `groups` are those of the stop lines
    that the cars over the crosswalk come from, with None among them for cars that no light holds."""
    lanes = traffic["lanes"]
    ways = [shapely.LineString(np.reshape(lane["p"], (-1, 2))) for lane in lanes]
    stops = StopLines(lanes, ways)
    shapely.prepare(road)
    tree = shapely.STRtree(ways)
    seen, out = [], []
    for part in (part for line in paint for part in line_parts(line.intersection(road))):
        a, b = (np.array(part.coords[i]) for i in (0, -1))
        if math.dist(a, b) < 1.0:
            continue
        u = (b - a) / np.linalg.norm(b - a)
        a, b = _to_kerb(a, -u, road), _to_kerb(b, u, road)
        if math.dist(a, b) < SHORTEST:
            continue
        # the halves of a dual carriageway, and crosswalks mapped twice, come out the same
        if any(abs(u @ v) > 0.9 and math.dist((a + b) / 2, mid) < 4.0 for mid, v in seen):
            continue
        seen.append(((a + b) / 2, u))
        over = shapely.LineString([a, b])
        found = []
        for i in tree.query(over, predicate="intersects"):
            for x in shapely.get_coordinates(over.intersection(ways[i])):
                t = ways[i].project(shapely.Point(x))
                p, q = (np.array(ways[i].interpolate(max(t + d, 0.0)).coords[0]) for d in (-0.5, 0.5))
                v = (q - p) / (np.linalg.norm(q - p) or 1.0)
                if abs(u @ v) < 0.87:  # across it, not along
                    found += stops.behind(int(i), t)
        if any(group is not None and since < AT_STOP for group, since in found):
            out.append((a, b, {group for group, _ in found}))
    return out


def ped_signals(buildings, keep_clear, road_surface, traffic: dict, walks: list, paint: list, poles: list,
                signs: list) -> tuple[list[float], list[int], int]:
    """A pedestrian signal by both ends of every lit crossing, facing back across the road at whoever waits there:
    first where the walk lines cross, then by the painted crosswalks that have none yet.

    Nothing stands in `keep_clear`, and only `buildings` hide a signal. `traffic` is that of world.json, `paint` are the
    centrelines of the painted crosswalks, `poles` the vehicle signals and `signs` what hangs on the walls, as in
    `trees`. Returns the posts, the group of the cars each one's crossing stops, and the number of ends left without
    one."""
    spots = Spots(keep_clear)
    shapely.prepare(buildings)
    for x, z in np.reshape(poles, (-1, 3))[:, :2]:
        spots.add(x, z)
    groups = traffic["groups"]
    lines = shapely.STRtree([shapely.LineString(np.reshape(w, (-1, 2))) for w in walks])
    crosswalks = shapely.STRtree(paint)
    boards = shapely.STRtree([geom for geom, low, _ in signs if low < PED_TOP])
    posts, skipped = [], 0
    # beside the crosswalk (3.6 m wide) on either side and just behind the kerb, or else further off
    tries = sorted((max(back, -2 * back) + abs(side) - 2.3, back, side)
                   for back in np.arange(-2.0, 7.6, 0.25) for side in (2.3, -2.3, 2.8, -2.8, 3.5, -3.5, 4.5, -4.5, 6.0, -6.0))

    def facing(end, far, reach: float, least: float = 0.8) -> set:
        """The timings shown by the posts by `end` that look towards `far`."""
        u = (far - end) / np.linalg.norm(far - end)
        return {tuple(groups[g]) for q, f, g in posts if math.dist(q, end) < reach and u @ f > least}

    def stand(end, far, group) -> bool:
        u = (far - end) / np.linalg.norm(far - end)
        for _, back, side in tries:
            q = end - u * back + _left(u) * side
            p = shapely.Point(q)
            if (not road_surface.dwithin(p, 0.35)
                    and not len(lines.query(p, predicate="dwithin", distance=0.6))
                    and not len(crosswalks.query(p, predicate="dwithin", distance=2.1))
                    and not len(boards.query(p, predicate="dwithin", distance=0.4))
                    # nothing between it and the other kerb
                    and not buildings.intersects(shapely.LineString([q, far]))
                    # nor may it say otherwise than a neighbour that looks the same way: a little stricter than
                    # check_world.py, which sees rounded posts
                    and facing(q, q + u, 8.2, 0.78) <= {tuple(groups[group])}
                    and spots.take(q[0], q[1], 0.35, 1.2)):
                posts.append((q, u, group))
                return True
        return False

    for a, b, group in lit_crossings(walks, traffic["crossings"], road_surface):
        for end, far in ((a, b), (b, a)):
            # walk lines often cross side by side: one post for each way will do there
            if tuple(groups[group]) not in facing(end, far, 6.0) and not stand(end, far, group):
                skipped += 1
    for a, b, lights in painted_crossings(paint, road_surface, traffic):
        timings = {None if g is None else tuple(groups[g]) for g in lights}
        # one signal cannot speak for cars that go by different lights, nor contradict one that is there
        if None in timings or len(timings | facing(a, b, 10.0) | facing(b, a, 10.0)) > 1:
            continue
        for end, far in ((a, b), (b, a)):
            if not facing(end, far, 10.0) and not stand(end, far, min(lights)):
                skipped += 1
    # whoever sees only the light of the far half of a road takes it for that of the near one: better none at all
    split = split_crossings(walks, traffic)
    count = None
    while count != len(posts):  # without that one, the next road's may be the only one in sight
        count = len(posts)
        for kerb, median, timing, beyond, end in split:
            if timing not in facing(median, kerb, 10.0):
                u = (beyond - end) / np.linalg.norm(beyond - end)
                posts = [(q, f, g) for q, f, g in posts
                         if math.dist(q, end) >= 10.2 or u @ f <= 0.78 or tuple(groups[g]) == timing]
        skipped += count - len(posts)
    flat = [round(float(v), n) for q, u, _ in posts for v, n in ((q[0], 1), (q[1], 1), (math.atan2(*u), 2))]
    return flat, [group for _, _, group in posts], skipped
