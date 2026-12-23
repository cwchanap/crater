"""Where walk lines meet the carriageways: stretches that run along one are moved out to the kerb, and those that
run over one are listed as crossings."""
import itertools

import numpy as np
import shapely
from shapely.ops import substring

from common import lines
from crosswalks import StopLines
from roadgraph import CARS, at, heading, left_of, lengths, unit
from streets import Road
from traffic import Network
from walks import CLEARANCE, MIN_LENGTH as MIN_WALK

# m of walk between two stretches of one crossing at most: a median, painted like the road around it
MEDIAN = 12.0
# m of one crossing at most: the slowest walkers (1.5 m/s on the road, src/walkers.ts) need the whole steady green
# figure of src/lights.ts for a little more
LONGEST = 40.0


def keep_to_the_kerb(walks: list, roads: list[Road], obstacles: list) -> list:
    """Some mapped pavements lie inside the carriageway as it is painted here: move those stretches of the walk
    lines out to the kerb (or cut them where there is no room), so that nobody strolls along a lane."""
    major = [r for r in roads if r.cls in CARS]
    # a little wider than the paint, so that a pavement right on its edge moves as a whole and does not zigzag
    carriageways = shapely.union_all([r.line.buffer(r.half + 0.3) for r in major])
    blocked = shapely.union_all(shapely.buffer(np.array(obstacles, dtype=object), CLEARANCE, quad_segs=2))
    shapely.prepare(carriageways)
    shapely.prepare(blocked)
    tree = shapely.STRtree([r.line for r in major])

    def kerb(p, u):
        """`p` itself, the kerb beside it if it walks along a road, or None where there is no room."""
        point = shapely.Point(p)
        for i in tree.query(point, predicate="dwithin", distance=8.0):
            road = major[i]
            s = road.line.project(point)
            v = heading(np.asarray(road.line.coords), s)
            if road.line.distance(point) > road.half + 0.3 or abs(float(u @ v)) < 0.85:
                continue
            foot = np.asarray(road.line.interpolate(s).coords[0])
            side = unit(p - foot) if np.linalg.norm(p - foot) > 0.1 else left_of(v)
            for extra in (1.0, 0.5):
                target = shapely.Point(foot + side * (road.half + extra))
                if not carriageways.intersects(target) and not blocked.intersects(target):
                    return np.asarray(target.coords[0])
            return None
        return p

    out = []
    for walk in walks:
        pts = np.reshape(walk, (-1, 2))
        if not carriageways.intersects(shapely.LineString(pts)):
            out.append(walk)
            continue
        stations = np.unique(np.concatenate((np.arange(0, lengths(pts)[-1], 1.0), lengths(pts))))
        was = at(pts, stations)
        inside = shapely.contains_xy(carriageways, was[:, 0], was[:, 1])
        moved = [kerb(p, heading(pts, s, 2.0)) if on_road else p for p, s, on_road in zip(was, stations, inside)]
        if all(q is p or q is not None and np.array_equal(q, p) for q, p in zip(moved, was)):
            out.append(walk)
            continue
        for room, run in itertools.groupby(moved, key=lambda q: q is not None):
            run = list(run)
            if not room or len(run) < 2:
                continue
            for part in lines(shapely.LineString(run).simplify(0.3).difference(blocked)):
                if part.length >= MIN_WALK:
                    out.append(np.round(part.coords, 1).ravel().tolist())
    return out


def crossings(network: Network, walks: list) -> list:
    """[walk, from, to, group, ...]: the stretches of the walk lines that run over a carriageway cars use.

    `from` and `to` are metres along the walk; `group` is that of the cars there at a junction with lights."""
    shapes = [line.buffer(half, quad_segs=3) for line, half, _ in network.roads]
    shapes += [shapely.LineString(lane["pts"]).buffer(1.6, quad_segs=2) for lane in network.lanes if "turn" in lane]
    area = shapely.union_all(shapes)
    shapely.prepare(area)
    tree = shapely.STRtree([line for line, _, _ in network.roads])
    ways = [shapely.LineString(lane["pts"]) for lane in network.lanes]
    stops, ways = StopLines(network.lanes, ways), shapely.STRtree(ways)
    out = []
    for index, walk in enumerate(walks):
        pts = np.reshape(walk, (-1, 2))
        for start, end in _stretches(pts, area):
            stretch = substring(shapely.LineString(pts), start, end)
            group = next((g for ground, g in network.zones if ground.intersects(stretch)), None)
            if group is None:
                group = _group_at(network, tree, pts, (start + end) / 2)
            if group >= 0:
                group = _group_of_cars(network, stops, ways, stretch, group)
            out += [index, round(start, 2), round(end, 2), group]
    return _over_medians(out, walks, network.groups)


def _group_of_cars(network: Network, stops: StopLines, ways, stretch, group: int) -> int:
    """`group`, unless the cars that come over the stretch from a stop line all go by other lights: then theirs."""
    found = set()
    for i in ways.query(stretch, predicate="intersects"):
        for x in shapely.get_coordinates(stretch.intersection(ways.geometries[i])):
            found |= {g for g, _ in stops.behind(int(i), ways.geometries[i].project(shapely.Point(x))) if g is not None}
    timings = {tuple(network.groups[g]) for g in found}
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


def _stretches(pts: np.ndarray, area) -> list:
    """(from, to) along the polyline where it is inside `area`; gaps under 2 m and grazes are not worth a stop."""
    found, along = [], lengths(pts)
    for s, a, b in zip(along, pts, pts[1:]):
        segment = shapely.LineString((a, b))
        if not area.intersects(segment):
            continue
        for part in lines(segment.intersection(area)):
            ends = (part.coords[0], part.coords[-1])
            found.append(sorted(float(s + np.linalg.norm(np.asarray(p) - a)) for p in ends))
    out = []
    for start, end in sorted(found):
        if out and start - out[-1][1] < 2.0:
            out[-1][1] = max(out[-1][1], end)
        else:
            out.append([start, end])
    return [(start, end) for start, end in out if end - start > 1.5]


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
