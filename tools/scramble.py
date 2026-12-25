"""The scramble crossings (SCRAMBLES of the districts), where all cars stop and people cross every way at once: where
their zebras lie, what is painted there, the walk lines over them and the signal poles at their corners."""
from dataclasses import dataclass

import numpy as np
import shapely
from shapely.geometry.polygon import orient

from common import lines, polygons, rng, rounded_line
from districts import SCRAMBLES

# width of the zebras along the arms and of those over the middle, of a bar and of the gap to the next
SIDE, DIAGONAL, BAR, GAP = 7.0, 6.0, 0.45, 0.45
# s: the whole cycle, and each direction's green in it
CYCLE, GREEN = 104.0, 24.0
# how far past a listed end of a zebra its kerb is looked for
REACH = 6.0
# m to either side of their walk line that people keep to on a crossing (PAINT in src/walkers.ts)
SPREAD = 1.4


@dataclass
class Scramble:
    sides: list      # (kerb, kerb) of each zebra, as arrays of x, z
    diagonals: list
    zone: object     # the ground that belongs to it, pavements included
    ground: object   # the carriageway in the zone
    bare: object     # where no lane lines are painted


def _unit(v: np.ndarray) -> np.ndarray:
    return v / (np.linalg.norm(v) or 1.0)


def _across(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    u = _unit(b - a)
    return np.array((-u[1], u[0]))


def _fit(a, b, width: float, road) -> tuple[np.ndarray, np.ndarray]:
    """The crossing from about `a` to about `b`, taken out or cut back to reach the kerbs across all of its width.

    Where a kerb runs aslant, the end is where it lies furthest out: the paint is cut to the road."""
    a, b = np.array(a, float), np.array(b, float)
    u, n = _unit(b - a), _across(a, b)
    length = float(np.linalg.norm(b - a))
    starts, ends = [], []
    for side in np.linspace(-width / 2, width / 2, 5):
        p, q = a + n * side, b + n * side
        listed = shapely.LineString([p, q])
        on_road = shapely.LineString([p - u * REACH, q + u * REACH]).intersection(road)
        at = [float((np.array(c) - p) @ u) for part in lines(on_road) if part.distance(listed) < 0.1
              for c in part.coords]
        # no kerb where the line runs on into another street
        if at and min(at) > 0.1 - REACH:
            starts.append(min(at))
        if at and max(at) < length + REACH - 0.1:
            ends.append(max(at))
    if not (starts and ends):
        raise ValueError(f"no kerb found for the crossing listed from {a.tolist()} to {b.tolist()}")
    return a + u * min(starts), a + u * max(ends)


def scrambles(road) -> list[Scramble]:
    """The scrambles on the drawn `road`."""
    out = []
    for spec in SCRAMBLES:
        near = road.intersection(shapely.Point(spec["at"]).buffer(80))
        sides = [_fit(a, b, SIDE, near) for a, b in spec["sides"]]
        diagonals = [_fit(a, b, DIAGONAL, near) for a, b in spec["diagonals"]]
        zone = shapely.MultiPoint([p for pair in sides + diagonals for p in pair]).convex_hull.buffer(4.0, quad_segs=3)
        also = shapely.MultiPoint([*(p for pair in sides for p in pair), *spec.get("bare", ())]).convex_hull
        out.append(Scramble(sides, diagonals, zone, near.intersection(zone), zone.union(also.buffer(4.0))))
    return out


def side_lines(found: list[Scramble]) -> list:
    """Two lines along each zebra of the arms, near its edges: what the lanes stop short of."""
    inset = SIDE / 2 - 1.8
    return [shapely.LineString([a + n, b + n])
            for s in found for a, b in s.sides for n in (_across(a, b) * inset, -_across(a, b) * inset)]


def painted(found: list[Scramble], beyond: float = 0.0) -> list:
    """The ground of each zebra, over its whole width and `beyond` metres past either kerb."""
    return [shapely.LineString([a - u * beyond, b + u * beyond]).buffer(width / 2, cap_style="flat") for s in found
            for width, pairs in ((SIDE, s.sides), (DIAGONAL, s.diagonals))
            for a, b in pairs for u in (_unit(b - a),)]


def zebras(found: list[Scramble], road_poly) -> list:
    """The bars of every zebra as polygons of [x, z], none painted over another crossing."""
    out = []
    for scramble in found:
        covered = shapely.Polygon()
        for width, pairs in ((SIDE, scramble.sides), (DIAGONAL, scramble.diagonals)):
            for a, b in pairs:
                u, n = _unit(b - a), _across(a, b) * width / 2
                length = float(np.linalg.norm(b - a))
                count = int((length - BAR) // (BAR + GAP)) + 1
                first = (length - (count - 1) * (BAR + GAP) - BAR) / 2
                for i in range(count):
                    p = a + u * (first + i * (BAR + GAP))
                    q = p + u * BAR
                    bar = shapely.Polygon([p - n, p + n, q + n, q - n]).difference(covered).intersection(road_poly)
                    out += [np.round(orient(part, sign=-1.0).exterior.coords, 2)[:-1].tolist()
                            for part in polygons(bar, 0.2)]
                covered = covered.union(shapely.Polygon([a - n, b - n, b + n, a + n]))
    return out


def stop_lines(found: list[tuple], lanes: list) -> list:
    """A line across the end of every lane that waits at a scramble. `found` as in `traffic.Network.scrambles`."""
    out = []
    waiting = {group for _, (first, second, _, _) in found for group in (first, second)} - {None}
    for lane in lanes:
        if lane.get("group") not in waiting:
            continue
        end = np.asarray(lane["pts"][-1], float)
        u = _unit(end - np.asarray(lane["pts"][-2], float))
        v = np.array((-u[1], u[0])) * 1.6
        back = end + u * 0.1
        front = end + u * 0.55
        quad = orient(shapely.Polygon([back - v, back + v, front + v, front - v]), sign=-1.0)
        out.append(np.round(quad.exterior.coords, 2)[:-1].tolist())
    return out


def _way_back(end: np.ndarray, u: np.ndarray, far: float, road, blocked) -> list:
    """Points from the kerb `end` onto the pavement, `far` metres or as far as there is room, starting out in the
    direction `u` or turned as little as needed."""
    off = end
    while road.intersects(shapely.Point(off)) and np.linalg.norm(off - end) < 5.0:
        off = off + u * 0.5
    best = [end, off]
    for turn in (0.0, 30.0, -30.0, 60.0, -60.0, 90.0, -90.0, 120.0, -120.0):
        c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
        v = np.array((c * u[0] - s * u[1], s * u[0] + c * u[1]))
        room = 0.0
        while room < far and not blocked.intersects(shapely.LineString([off + v * 0.1, off + v * (room + 1.0)])):
            room += 1.0
        if room > np.linalg.norm(best[-1] - off):
            best = [end, off, off + v * room]
        if room >= min(far, 8.0):
            break
    return best


def walk_lines(found: list[Scramble], walks: list, obstacles: list, carriageway) -> list[list[float]]:
    """Lines side by side over every zebra, from well back on the pavement to well back on the other side, each end
    joined to an ordinary walk line where one is near."""
    g = rng("scramble-walks")
    solid = shapely.buffer(np.array(obstacles, dtype=object), 0.5, quad_segs=2)
    ordinary = shapely.union_all([shapely.LineString(np.reshape(w, (-1, 2))) for w in walks])
    out = []
    for scramble in found:
        near = scramble.zone.buffer(30.0)
        shapely.prepare(near)
        road = shapely.union(carriageway.intersection(near), scramble.ground)
        blocked = shapely.union_all([*[o for o in solid if near.intersects(o)], road])
        shapely.prepare(blocked)
        around = ordinary.intersection(near).difference(blocked)
        for width, pairs in ((SIDE, scramble.sides), (DIAGONAL, scramble.diagonals)):
            count = max(2, round(width / 2.75))
            for a, b in pairs:
                u, n = _unit(b - a), _across(a, b)
                # the outer lines far enough in that whoever keeps to them is on the paint
                for offset in (np.arange(count) - (count - 1) / 2) * (width - 2 * SPREAD) / (count - 1):
                    ends = []
                    for end, away in ((a + n * offset, -u), (b + n * offset, u)):
                        path = _way_back(end, away, g.uniform(14.0, 20.0), road, blocked)
                        if not around.is_empty:
                            step = shapely.shortest_line(shapely.Point(path[-1]), around)
                            join = np.array(step.coords[-1])
                            # on to an ordinary walk line ahead, never doubling back
                            if step.length < 9.0 and (join - path[-1]) @ (path[-1] - path[-2]) > 0 \
                                    and not blocked.intersects(step):
                                path.append(join)
                        ends.append(path)
                    # an end of a zebra that is on the pavement already needs no step off the road
                    out.append(rounded_line(np.array([*ends[0][::-1], *ends[1]])))
    return out


def corners(found: list[Scramble], groups: list) -> list:
    """(spot, heading of the cars, their group) for a pole at both ends of each zebra along the arms that cars wait at:
    `groups` has each scramble's two car groups, None for a direction without cars, and the direction of the first."""
    out = []
    for scramble, (first, second, axis) in zip(found, groups):
        middle = np.array(scramble.zone.centroid.coords[0])
        for a, b in scramble.sides:
            u, n = _unit(b - a), _across(a, b)
            for end, outward in ((a, -u), (b, u)):
                # the cars that the zebra crosses drive at right angles to it, into the junction
                cars = n if (end - middle) @ n < 0 else -n
                group = first if abs(float(cars @ axis)) > 0.7 else second
                if group is None:
                    continue
                # beside the zebra where they arrive, a step back from the kerb
                out.append((end + outward * 0.9 - cars * (SIDE / 2 + 0.3), cars, group))
    return out
