"""Where walk lines meet the drawn road. Nobody walks on it but over a crossing: a crosswalk, or the mouth of a small
street that a pavement runs on across. Stretches that run along a road are moved out to its kerb, or cut; those that
go over one are listed as crossings."""
import math

import numpy as np
import shapely
from shapely.ops import substring

from common import lines, polygons
from crosswalks import StopLines
from roadgraph import CARS, at, heading, left_of, lengths, unit
from scramble import painted
from streets import Road, crosswalks
from traffic import Network

# m that walk lines keep off the road outside crossings: more than simplifying and rounding move them
KEEP = 0.35
# as far as a walk line is moved sideways to get it off the road
REACH = 4.0
# the longest way over a small street's mouth, and how far from square to the street it may run (cosine)
MOUTH, ASKEW = 10.0, 0.6
# a way over a road is at most this much longer than the straight line: one that turns a corner out there goes over
# two roads, and no light speaks for both
BENT = 1.15
# a walk this close to the line down the middle of a crosswalk is on it
ON_PAINT = 1.0

# m of walk between two stretches of one crossing at most: a median, painted like the road around it
MEDIAN = 12.0
# m of one crossing at most: the slowest walkers (1.5 m/s on the road, src/walkers.ts) need the whole steady green
# figure of src/lights.ts for a little more
LONGEST = 40.0


class Area:
    """A large polygon cut into tiles, so that short lines are quick to hold against it."""

    def __init__(self, geom, tile: float = 50.0):
        x0, z0, x1, z1 = geom.bounds if not geom.is_empty else (0.0,) * 4
        pieces = []
        # strips first, then their squares, so that no square is cut out of the whole
        for x in np.arange(x0, x1, tile):
            strip = shapely.intersection(geom, shapely.box(x, z0, x + tile, z1))
            squares = [shapely.box(x, z, x + tile, z + tile) for z in np.arange(z0, z1, tile)]
            pieces += list(shapely.intersection(strip, squares))
        self.parts = np.array(polygons(shapely.GeometryCollection(pieces)), dtype=object)
        self.tree = shapely.STRtree(self.parts)


def inside(pts: np.ndarray, area: Area, gap: float = 1e-6) -> list:
    """(from, to) along the polyline where it is in `area`; those less than `gap` apart as one."""
    along = lengths(pts)
    segments = shapely.linestrings(np.stack((pts[:-1], pts[1:]), axis=1))
    which, part = area.tree.query(segments, predicate="intersects")
    found = []
    for i, shared in zip(which, shapely.intersection(segments[which], area.parts[part])):
        for piece in lines(shared):
            ends = np.asarray(piece.coords)[[0, -1]]
            found.append(sorted(along[i] + np.linalg.norm(ends - pts[i], axis=1)))
    out = []
    for start, end in sorted(found):
        if out and start - out[-1][1] < gap:
            out[-1][1] = max(out[-1][1], end)
        else:
            out.append([float(start), float(end)])
    return [(a, b) for a, b in out]


def covered(line, area: Area) -> float:
    """Metres of `line` that are in `area`."""
    return sum(b - a for a, b in inside(np.asarray(line.coords), area))


def _without(line, spans: list) -> list:
    """The parts of `line` outside the (from, to) `spans`, which are in order."""
    ends = [0.0, *(s for span in spans for s in span), line.length]
    return [substring(line, a, b) for a, b in zip(ends[::2], ends[1::2]) if b - a > 0.05]


class Kerbs:
    """The drawn road and its crossings, as the walk lines meet them."""

    def __init__(self, road, roads: list[Road], blocked, scrambles: list):
        self.on_road = Area(road)
        wider = road.buffer(KEEP, quad_segs=3)
        self.margin = Area(wider)
        # each carried on to the pavement it leads to
        self.crosswalks = crosswalks(roads, wider, scrambles, beyond=0.65)
        # the lines over a scramble are laid by `scramble.walk_lines`
        self.painted = Area(shapely.union_all([*(c.buffer(ON_PAINT, cap_style="flat") for c in self.crosswalks),
                                               *painted(scrambles)]))
        self.small = [r.line for r in roads if r.cls not in CARS]
        self.streets = shapely.STRtree(self.small)
        self.carriageways = shapely.union_all([r.line.buffer(r.half) for r in roads if r.cls in CARS])
        self.wider, self.blocked = wider, blocked
        for geom in (wider, self.carriageways, blocked):
            shapely.prepare(geom)

    def _over(self, line, start: float, end: float) -> bool:
        """Whether that stretch of `line`, which is on the road, is a way over it."""
        part = substring(line, start, end)
        if part.length > min(LONGEST, BENT * math.dist(part.coords[0], part.coords[-1])):
            return False
        off_paint = part.length - covered(part, self.painted)
        return off_paint < 0.3 or self._mouth(part, start > 0.1 and end < line.length - 0.1)

    def _mouth(self, part, pavement_both_ends: bool) -> bool:
        """Whether `part` goes briefly and about squarely over a small street."""
        if not pavement_both_ends or part.length > MOUTH + 1.5 or covered(part, self.on_road) > MOUTH:
            return False
        if self.carriageways.intersects(part):
            return False
        chord = unit(np.subtract(part.coords[-1], part.coords[0]))
        for i in self.streets.query(part, predicate="intersects"):
            s = self.small[i].project(part.intersection(self.small[i]).centroid)
            if abs(float(chord @ heading(np.asarray(self.small[i].coords), s))) <= ASKEW:
                return True
        return False

    def _beside(self, p: np.ndarray, u: np.ndarray, side: int) -> tuple[np.ndarray | None, int]:
        """The nearest clear point off the road square to heading `u` at `p`, trying `side` first."""
        normal = left_of(u) * side
        steps = np.arange(0.2, REACH, 0.2)[:, None]
        tries = np.stack((p + steps * normal, p - steps * normal), axis=1).reshape(-1, 2)
        free = ~(shapely.contains_xy(self.wider, *tries.T) | shapely.contains_xy(self.blocked, *tries.T))
        if not free.any():
            return None, side
        first = int(np.argmax(free))
        return tries[first], side if first % 2 == 0 else -side

    def off_crosswalks(self, line) -> list:
        """What is left of `line` without the stretches along a crosswalk, which is a walk line of its own."""
        along = [(a, b) for a, b in inside(np.asarray(line.coords), self.painted) if b - a > 3 * ON_PAINT]
        return _without(line, along)

    def keep_off(self, line) -> list:
        """`line` with the stretches that run along the road moved off it, and cut where that cannot be done."""
        pts = np.asarray(line.coords)
        along = [(a, b) for a, b in inside(pts, self.margin) if not self._over(line, a, b)]
        if not along:
            return [line]
        stations = np.unique(np.concatenate((np.arange(0, line.length, 1.0), lengths(pts))))
        moved, side = list(at(pts, stations)), 1
        ways = heading(pts, stations, 2.0)
        for k, s in enumerate(stations):
            if any(a - 1e-6 <= s <= b + 1e-6 for a, b in along):
                moved[k], side = self._beside(moved[k], ways[k], side)
        out, run = [], []
        for p in [*moved, None]:
            # a long step is a jump from one side of the road to the other
            if p is None or (run and np.linalg.norm(p - run[-1]) > 3.0):
                if len(run) > 1:
                    out.append(shapely.LineString(run).simplify(0.2))
                run = []
            if p is not None:
                run.append(p)
        return out

    def cut(self, line) -> list:
        """The parts of `line` that are off the road but where it goes over: none begins or ends on it."""
        return _without(line, [(a, b) for a, b in inside(np.asarray(line.coords), self.margin)
                               if not (a > 0.05 and b < line.length - 0.05 and self._over(line, a, b))])


def crossings(network: Network, walks: list, road) -> list:
    """[walk, from, to, group, ...]: the stretches of the walk lines that run over the road.

    `from` and `to` are metres along the walk; `group` is that of the cars there at a junction with lights."""
    shapes = [line.buffer(half, quad_segs=3) for line, half, _ in network.roads]
    shapes += [shapely.LineString(lane["pts"]).buffer(1.6, quad_segs=2) for lane in network.lanes if "turn" in lane]
    shapes += [s.ground for s, _ in network.scrambles]
    cars = shapely.union_all(shapes)
    # turn lanes may sweep a little beyond the road as drawn: cars are there all the same
    area = Area(shapely.union(road, cars))
    shapely.prepare(road)
    shapely.prepare(cars)
    tree = shapely.STRtree([line for line, _, _ in network.roads])
    ways = [shapely.LineString(lane["pts"]) for lane in network.lanes]
    stops, ways = StopLines(network.lanes, ways), shapely.STRtree(ways)
    walking = {group for _, (_, _, group, _) in network.scrambles}
    out = []
    for index, walk in enumerate(walks):
        pts = np.reshape(walk, (-1, 2))
        for start, end in inside(pts, area, gap=2.0):
            stretch = substring(shapely.LineString(pts), start, end)
            # grazes of a lane are not worth a stop; any way over the road is listed
            if end - start <= 1.5 and not road.intersects(stretch):
                continue
            group = next((g for ground, g in network.zones if ground.intersects(stretch)), None)
            if group is None:
                group = _group_at(network, tree, pts, (start + end) / 2) if cars.intersects(stretch) else -1
            # at a scramble people have lights of their own, anywhere else they go by those of the cars
            if group >= 0 and group not in walking:
                group = _group_of_cars(network, stops, ways, stretch, group)
            out += [index, round(start, 2), round(end, 2), group]
    return _over_medians(out, walks, network.groups)


def _group_of_cars(network: Network, stops: StopLines, ways, stretch, group: int) -> int:
    """`group`, unless the cars that come over the stretch from a stop line all go by other lights: then theirs. -1
    where some go by the one and some by the other, so that no light is right for whoever walks there."""
    found = set()
    for i in ways.query(stretch, predicate="intersects"):
        for x in shapely.get_coordinates(stretch.intersection(ways.geometries[i])):
            found |= {g for g, _ in stops.behind(int(i), ways.geometries[i].project(shapely.Point(x))) if g is not None}
    timings = {tuple(network.groups[g]) for g in found}
    if len(timings) > 1:
        return -1
    return min(found) if len(timings) == 1 and tuple(network.groups[group]) not in timings else group


def _over_medians(crossings: list, walks: list, groups: list) -> list:
    """Two lit stretches of a walk with the same timing and only a median between them become one crossing, so that
    nobody is left standing mid-road when the walking figure goes. Round a corner it is no median but the pavement."""
    def straight(walk: int, *along: float) -> bool:
        a, b, c, d = (at(np.reshape(walks[walk], (-1, 2)), s) for s in along)
        return float(unit(b - a) @ unit(d - c)) > 0.8

    out = []
    for walk, start, end, group in zip(*[iter(crossings)] * 4):
        if (out and group >= 0 and out[-1] >= 0 and out[-4] == walk and groups[out[-1]] == groups[group]
                and start - out[-2] < MEDIAN and end - out[-3] < LONGEST and straight(walk, *out[-3:-1], start, end)):
            out[-2] = end
        else:
            out += [walk, start, end, group]
    return out


def _group_at(network: Network, tree, pts: np.ndarray, s: float) -> int:
    """The lights of the road crossed at distance `s` along a walk, or -1."""
    p, walking = at(pts, s), heading(pts, s)
    point = shapely.Point(p)
    near = []
    for i in tree.query(point, predicate="dwithin", distance=12.0):
        line, half, ends = network.roads[i]
        v = heading(np.asarray(line.coords), line.project(point))
        # the road being crossed, not one the walk runs beside
        near.append((line.distance(point) > half + 1.6, abs(float(v @ walking)) > 0.8, line.distance(point), i))
    if not near:
        return -1
    ends = network.roads[min(near)[3]][2]
    reach = [(min(np.linalg.norm(node - p) for node in junction.nodes) - junction.reach, group)
             for junction, group in ends]
    distance, group = min(reach, default=(1.0, -1))
    return group if distance <= 4.0 else -1
