"""The Rainbow Bridge: its towers, cables and two decks from one anchorage to the other, the ways that climb to it on
either side, and the walk over it (its models: rainbow_mesh.py).

It stands where the map has it and is as large as it is: 570 m between towers of 126 m. A place on it is told by `s`, the
metres from its middle towards Odaiba, and `t`, those to the south of its axis. One walks on the lower deck, beside the
road, on either side: up the stairs on the flanks of the anchorage of Shibaura, and down a ramp of its own to Daiba.
"""
from functools import lru_cache

import numpy as np
import shapely

import skyways
from common import lines
from districts.odaiba import CLIMBS
from handmade import Monument
from monuments_shinjuku import _sign
from railway_sheets import _triangles
from skyways import Way

MIDDLE = np.array((5665.0, 5927.5))
ALONG = np.array((530.0, 207.0)) / np.hypot(530.0, 207.0)
SOUTH = np.array((-ALONG[1], ALONG[0]))
# half the way between the towers and between the ends of the trusses, and where the anchorages stand
TOWER, TRUSS, BLOCK = 284.5, 398.5, (392.0, 463.0)
# the floors of the two decks, how thick they are and half their width
LOWER, UPPER, SLAB, HALF = 48.0, 57.0, 1.4, 15.0
TOP = 126.0
# the walk on the lower deck: from the fence of the road to the railing
WALK = (12.1, 14.6)
# a leg of a tower at the height of the decks: its inner and its outer side, and half its depth
LEG = (14.8, 19.4, 3.0)
# half the width of the anchorages, and the stairs on the flanks of Shibaura's: their two sides, foot, and flights
FLANK = 22.0
STAIRS, FOOT, FLIGHTS, FLIGHT_RUN, LANDING = (22.4, 25.2), -478.0, 4, 19.2, 2.6
# from the head of the stairs to where the walk goes in between the trusses
PORCH = (FOOT + FLIGHTS * FLIGHT_RUN + (FLIGHTS - 1) * LANDING, -387.6)
# the places to look out from, on the side of the towers towards the middle: from and to `s`, and how far out
BALCONY = (268.0, 278.0, 18.4)
# where the road starts to climb in Shibaura and lands in Daiba, and where the expressway does so
ROAD_FOOT, ROAD_LANDS, EXPRESSWAY = 5300.0, (6930.0, 6090.0), shapely.box(*CLIMBS[0])
# the walk past the anchorage of Daiba: its middle beside the axis, half its width, how high the platform is at which its
# two sides meet under the road, that platform, and the way down from there
BESIDE, HALF_WALK, MEET = 15.4, 1.35, 6.4
PLATFORM_X = (6726.0, 6731.0)
DOWN = ((6728.6, 5987.0), (6752.0, 6033.0), (6785.0, 6076.0))
# where the expressway's deck leaves the road's: up to there both stand on the same piers, this far apart
PARTS, PIERS = (6610.0, 5998.0), 62.0
HEADROOM = 7.4
# m: as high as the stairs and the ramp have to be for someone to stand under them
UNDER_IT = 2.2


def at(s: float, t: float = 0.0) -> np.ndarray:
    return MIDDLE + ALONG * s + SOUTH * t


def block(s0: float, s1: float, t0: float, t1: float):
    return shapely.Polygon([at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)])


def _rise(points: np.ndarray, start: float, end: float) -> list:
    return [(0, start), (len(points) - 1, end)]


@lru_cache(maxsize=None)
def _axis() -> tuple:
    """The guideway's middle, and the points of it where the anchorages end and where the road starts and lands."""
    axis = skyways.yurikamome()
    first = int(np.argmax(axis[:, 1] > ROAD_FOOT))
    west, east = (skyways.nearest(axis, at(k * BLOCK[1])) for k in (-1, 1))
    return axis, first, west, east, skyways.nearest(axis, ROAD_LANDS)


def _guideway() -> list[Way]:
    axis, first, west, east, lands = _axis()
    level = skyways.GUIDEWAY
    share = level / LOWER
    leaves, joins = first + round((west - first) * share), lands - round((lands - east) * share)
    up = skyways.with_heights(axis[:west + 1], [(0, level), (leaves, level), (west, LOWER)])
    down = skyways.with_heights(axis[east:], [(0, LOWER), (joins - east, level), (len(axis) - 1 - east, level)])
    return [Way("guideway", up), Way("guideway", down, own_piers=skyways.nearest(down, PARTS))]


def _roads() -> list[Way]:
    out = []
    for line in skyways.bridge_roads(tuple(MIDDLE)):
        points = skyways.even(line)
        first = int(np.argmax(points[:, 1] > ROAD_FOOT))
        west = skyways.nearest(points, at(-BLOCK[1]))
        east, lands = skyways.nearest(points, at(BLOCK[1])), skyways.nearest(points, ROAD_LANDS)
        up, down = points[first:west + 1], points[east:lands + 1]
        out.append(Way("road", skyways.with_heights(up, _rise(up, 0.0, LOWER))))
        out.append(Way("road", skyways.with_heights(down, _rise(down, LOWER, 0.0)), own_piers=skyways.nearest(down, PARTS)))
    return out


def _expressway() -> list[Way]:
    points = skyways.between(*skyways.expressway_lines(EXPRESSWAY))
    west, east = (skyways.nearest(points, at(k * BLOCK[1])) for k in (-1, 1))
    up, down = points[:west + 1], points[east:]
    level = skyways.EXPRESSWAY
    return [Way("expressway", skyways.with_heights(up, _rise(up, level, UPPER))),
            Way("expressway", skyways.with_heights(down, _rise(down, UPPER, level)), own_piers=skyways.nearest(down, PARTS))]


@lru_cache(maxsize=None)
def approaches() -> list[Way]:
    """What climbs to the bridge on either side of it."""
    return [*_guideway(), *_roads(), *_expressway()]


def _walks_down() -> list[np.ndarray]:
    """The middle of the walk on the south and on the north side from the anchorage of Daiba to the platform, with heights."""
    axis, _, _, east, _ = _axis()
    out = []
    for side in (1, -1):
        end = east + int(np.argmax(axis[east:, 0] > PLATFORM_X[0]))
        points = axis[east:end + 1]
        ahead = np.gradient(points, axis=0)
        ahead /= np.linalg.norm(ahead, axis=1)[:, None]
        run = np.arange(len(points)) * skyways.STEP
        beside = np.interp(run, (0.0, 24.0), (sum(WALK) / 2, BESIDE))
        course = points + np.column_stack((-ahead[:, 1], ahead[:, 0])) * (side * beside)[:, None]
        course[0] = at(BLOCK[1], side * sum(WALK) / 2)
        course[-1, 0] = PLATFORM_X[0]
        out.append(np.column_stack((course, np.interp(run, (0.0, run[-1]), (LOWER, MEET)))))
    return out


def _platform() -> tuple[float, float]:
    """The ends of the platform under the road, in z."""
    south, north = _walks_down()
    return float(north[-1, 1]) - HALF_WALK, float(south[-1, 1]) + HALF_WALK


def _way_down() -> np.ndarray:
    points = np.array([(DOWN[0][0], _platform()[1]), *DOWN[1:]])
    run = np.concatenate(([0.0], np.cumsum(np.hypot(*np.diff(points, axis=0).T))))
    return np.column_stack((points, np.interp(run, (0.0, run[-1]), (MEET, 0.0))))


def flights(side: int) -> np.ndarray:
    """The middle of the stairs on one flank, from the street to the lower deck: s, t and height."""
    out, s, y = [(FOOT, 0.0)], FOOT, 0.0
    for i in range(FLIGHTS):
        s, y = s + FLIGHT_RUN, y + LOWER / FLIGHTS
        out.append((s, y))
        if i < FLIGHTS - 1:
            s += LANDING
            out.append((s, y))
    t = side * sum(STAIRS) / 2
    return np.array([(s, t, y) for s, y in out])


def level_floor():
    """Where the lower deck is walked on or driven on, in the open and between the trusses."""
    parts = [block(PORCH[0], BLOCK[1], -WALK[1], WALK[1])]
    for k in (-1, 1):
        parts.append(block(*PORCH, *sorted((k * 14.0, k * STAIRS[1]))))
        parts += [block(*sorted((j * BALCONY[0], j * BALCONY[1])), *sorted((k * 14.0, k * BALCONY[2]))) for j in (-1, 1)]
    return shapely.union_all(parts)


class _Sheet:
    """A floor as railway.json has them, from strips that slope and polygons that do not."""

    def __init__(self) -> None:
        self.points: list = []
        self.triangles: list = []
        self.walls: list = []
        self.floors: list = []

    def wall(self, pts) -> None:
        self.walls.append([round(float(v), 2) for p in pts for v in p[:2]])
        self.floors.append([round(float(p[2]), 2) for p in pts])

    def corners(self, pts) -> None:
        """Triangles, three (x, z, y) each."""
        self.triangles += range(len(self.points), len(self.points) + len(pts))
        self.points += [(float(x), float(y), float(z)) for x, z, y in pts]

    def flat(self, polygon, y: float) -> None:
        points, index = _triangles(polygon)
        self.corners([(*points[i], y) for i in index.ravel()])

    def strip(self, middle: np.ndarray, half: float) -> None:
        """A way along `middle` with a railing on both sides."""
        ahead = np.gradient(middle[:, :2], axis=0)
        ahead /= np.linalg.norm(ahead, axis=1)[:, None]
        side = np.column_stack((-ahead[:, 1], ahead[:, 0])) * half
        left, right = (np.column_stack((middle[:, :2] + k * side, middle[:, 2])) for k in (-1, 1))
        for i in range(len(middle) - 1):
            a, b, c, d = left[i], right[i], right[i + 1], left[i + 1]
            self.corners([a, b, c, a, c, d])
        for edge in (left, right):
            self.wall(edge[skyways.bends(edge, 0.02)])

    def record(self, ident: str) -> dict:
        return {"id": ident, "points": [round(v, 3) for p in self.points for v in p], "triangles": self.triangles,
                "walls": self.walls, "wallFloors": self.floors, "headroom": HEADROOM, "open": True}


@lru_cache(maxsize=None)
def record() -> dict:
    """The walk as the game's railway data has the platforms: one floor from Shibaura to Daiba."""
    sheet = _Sheet()
    level = level_floor()
    sheet.flat(level, LOWER)
    openings = [block(PORCH[0] - 0.2, PORCH[0] + 0.2, *sorted((k * STAIRS[0], k * STAIRS[1]))) for k in (-1, 1)]
    openings += [block(BLOCK[1] - 0.2, BLOCK[1] + 0.2, *sorted((k * WALK[0], k * (WALK[1] + 0.1)))) for k in (-1, 1)]
    for ring in [level.exterior, *level.interiors]:
        for part in lines(shapely.LineString(ring.coords).difference(shapely.union_all(openings))):
            sheet.wall([(*p, LOWER) for p in part.coords])
    for k in (-1, 1):
        # the fence of the road
        sheet.wall([(*at(s, k * WALK[0]), LOWER) for s in (PORCH[0], BLOCK[1])])
        stairs = flights(k)
        course = np.array([(*at(s, t), y) for s, t, y in stairs])
        sheet.strip(course, (STAIRS[1] - STAIRS[0]) / 2)
    walks, (z0, z1), down = _walks_down(), _platform(), _way_down()
    for walk in walks:
        sheet.strip(walk, HALF_WALK)
    platform = shapely.box(PLATFORM_X[0], z0, PLATFORM_X[1], z1)
    sheet.flat(platform, MEET)
    ways_in = [shapely.box(PLATFORM_X[0] - 0.2, w[-1, 1] - HALF_WALK, PLATFORM_X[0] + 0.2, w[-1, 1] + HALF_WALK) for w in walks]
    ways_in.append(shapely.box(down[0, 0] - HALF_WALK, z1 - 0.2, down[0, 0] + HALF_WALK, z1 + 0.2))
    for part in lines(shapely.LineString(platform.exterior.coords).difference(shapely.union_all(ways_in))):
        sheet.wall([(*p, MEET) for p in part.coords])
    sheet.strip(_dense(down), HALF_WALK)
    return {"stations": [], "tracks": [], "sheets": [sheet.record("rainbow_bridge")], "gates": [], "signs": [], "others": [], "fares": [],
            "walks": [{"sheet": 0, "points": np.round(line[:, :2], 1).ravel().tolist()} for line in strolls()],
            "feet": [np.round(np.asarray(g.exterior.coords)[:-1], 2).ravel().tolist() for g in feet()]}


def _dense(line: np.ndarray, step: float = 2.0) -> np.ndarray:
    """A bent way with its corners rounded."""
    course = shapely.LineString(line)
    points = shapely.get_coordinates(course.interpolate(np.arange(0.0, course.length, step)), include_z=True)
    points = np.concatenate((points, line[-1:]))
    out = points.copy()
    for i in range(1, len(points) - 1):
        w = min(i, len(points) - 1 - i, 3)
        out[i, :2] = points[i - w:i + w + 1, :2].mean(axis=0)
    return out


def feet() -> list:
    """Where the stairs and the ramp take the street's place: up to where one could stand under them."""
    out = []
    for k in (-1, 1):
        out.append(block(FOOT, FOOT + UNDER_IT * FLIGHT_RUN * FLIGHTS / LOWER, *sorted((k * STAIRS[0], k * STAIRS[1]))))
    down = _dense(_way_down())
    out.append(shapely.LineString(down[down[:, 2] < UNDER_IT][:, :2]).buffer(HALF_WALK, cap_style="flat"))
    return out


def strolls() -> list[np.ndarray]:
    """The lines people follow on the bridge."""
    south, north = _walks_down()
    middle = sum(WALK) / 2
    out = []
    for side, walk in ((1, south), (-1, north)):
        level = np.array([at(s, side * middle) for s in np.arange(PORCH[1] + 4, BLOCK[1], 40.0)])
        out.append(np.concatenate((level, walk[::6, :2])))
    return out


def crossing(side: int = -1) -> list:
    """The way over the bridge for the yellow line, from the street of Shibaura to that of Daiba."""
    walk, down = _walks_down()[0 if side > 0 else 1], _way_down()
    t, middle = side * sum(STAIRS) / 2, side * sum(WALK) / 2
    points = [at(FOOT - 6.0, t), at((PORCH[0] + PORCH[1]) / 2, t), at((PORCH[0] + PORCH[1]) / 2, middle), at(BLOCK[1], middle)]
    points += [*walk[skyways.bends(walk[:, :2], 0.2)[1:], :2], (DOWN[0][0], walk[-1, 1]), *down[:, :2]]
    end = down[-1, :2] + (down[-1, :2] - down[-2, :2]) / np.linalg.norm(down[-1, :2] - down[-2, :2]) * 5.0
    return [tuple(np.round(p, 1).tolist()) for p in [*points, end]]


def _spec(s0: float, s1: float, **more) -> dict:
    return {"origin": MIDDLE.tolist(), "along": ALONG.tolist(), "s": [round(s0, 3), round(s1, 3)], **more}


def _piece(model: str, s0: float, s1: float, solids: list = (), node: str = "", **more) -> Monument:
    x, z = at((s0 + s1) / 2)
    return Monument(model, float(x), float(z), _spec(s0, s1, **more), solids=list(solids), node=node)


def _joint_piers() -> list[Monument]:
    """The piers that carry the two decks from the anchorage of Daiba to where they part."""
    axis, _, _, east, _ = _axis()
    until = skyways.nearest(axis, PARTS)
    guide, roads, express = approaches()[1], [w for w in approaches() if w.kind == "road" and w.points[0, 0] > 6000], approaches()[-1]
    south, north = _walks_down()
    out = []
    for i in range(east + round(PIERS / 2 / skyways.STEP), until + 1, round(PIERS / skyways.STEP)):
        p = axis[i]
        ahead = axis[i + 1] - axis[i - 1]
        height = lambda points: float(points[np.argmin(np.hypot(*(points[:, :2] - p).T)), 2])
        spec = {"at": p.tolist(), "along": (ahead / np.linalg.norm(ahead)).tolist(), "lower": height(roads[0].points),
                "upper": height(express.points), "walk": height(south), "beside": BESIDE}
        across = np.array((-ahead[1], ahead[0])) / np.linalg.norm(ahead)
        solids = [(shapely.Point(p + across * k * 13.2).buffer(1.6, quad_segs=2), spec["upper"] - SLAB) for k in (-1, 1)]
        out.append(Monument("rainbow_pier", float(p[0]), float(p[1]), spec, solids=solids))
    return out


def _signs() -> list:
    out = []
    for k in (-1, 1):
        t = k * sum(STAIRS) / 2
        out.append(_sign("レインボープロムナード", at(FOOT - 0.58, t), -ALONG, 4.5, 4.8, 0.55, 5))
        out.append(_sign("Rainbow Promenade", at(FOOT - 0.58, t), -ALONG, 3.95, 4.8, 0.4, 5))
    return out


def plan() -> list[Monument]:
    out = []
    panels = 84
    step = 2 * TRUSS / panels
    # five panels of the truss in a piece, six in the two at the ends
    cuts = [0, *range(7, 84, 7), 84]
    for a, b in zip(cuts[:-1], cuts[1:]):
        s0, s1 = -TRUSS + a * step, -TRUSS + b * step
        out.append(_piece("rainbow_span", s0, s1, first=a, panels=b - a))
        out.append(_piece("rainbow_fine", s0, s1, node="fine_bridge", first=a, panels=b - a))
    for k in (-1, 1):
        legs = [(block(*sorted((k * TOWER - LEG[2], k * TOWER + LEG[2])), *sorted((j * LEG[0], j * LEG[1]))), TOP) for j in (-1, 1)]
        out.append(_piece("rainbow_tower", k * TOWER - 5, k * TOWER + 5, legs))
        s0, s1 = sorted((k * BLOCK[0], k * BLOCK[1]))
        out.append(_piece("rainbow_block", s0, s1, [(block(s0, s1, -FLANK, FLANK), LOWER - SLAB)], side=k))
    for k in (-1, 1):
        stairs = flights(k)
        low = [(block(a[0], b[0], *sorted((k * STAIRS[0], k * STAIRS[1]))), max(0.4, float(a[2]) - 0.5))
               for a, b in zip(_steps(stairs)[:-1], _steps(stairs)[1:]) if a[2] < 5.0 and b[2] > UNDER_IT]
        low += [(block(FOOT - 0.7, FOOT - 0.3, *sorted((t - 0.2, t + 0.2))), 5.0) for t in (k * (STAIRS[0] - 1.2), k * (STAIRS[1] + 1.2))]
        out.append(_piece("rainbow_stairs", FOOT, PORCH[1], low, side=k, path=np.round(stairs, 3).tolist()))
    out += _joint_piers()
    down = _dense(_way_down())
    for walk in _walks_down():
        out += _walkway(walk)
    out += _walkway(down)
    z0, z1 = _platform()
    out.append(Monument("rainbow_platform", sum(PLATFORM_X) / 2, (z0 + z1) / 2, {"box": [PLATFORM_X[0], z0, PLATFORM_X[1], z1], "y": MEET}))
    ground = shapely.union_all([block(FOOT - 9.0, BLOCK[0] * -1, -STAIRS[1] - 1.5, STAIRS[1] + 1.5),
                                shapely.LineString(down[:, :2]).buffer(3.0)])
    replaced = shapely.union_all([block(-BLOCK[1] - 1, -BLOCK[0] + 1, -FLANK - 4, FLANK + 4), *feet()])
    paved = block(FOOT - 9.0, FOOT + 20.0, -STAIRS[1] - 3.0, STAIRS[1] + 3.0)
    out[0].clear, out[0].replaces, out[0].paved, out[0].signs, out[0].overhead = ground, replaced, paved, _signs(), raised()
    return out


def _steps(stairs: np.ndarray) -> np.ndarray:
    return shapely.get_coordinates(shapely.LineString(stairs).segmentize(2.0), include_z=True)


def _walkway(points: np.ndarray, length: int = 12) -> list[Monument]:
    """A walk on its own slab, in pieces, on posts or on the piers of the decks. Where it is low nobody passes under it, and
    at its foot it takes the street's place (`feet`)."""
    out = []
    for i in range(0, len(points) - 1, length):
        part = points[i:i + length + 1]
        if len(part) < 2:
            break
        low = part[(part[:, 2] > UNDER_IT - 0.2) & (part[:, 2] < skyways.CLEAR + 0.6)]
        solids = [(shapely.LineString(low[:, :2]).buffer(HALF_WALK, cap_style="flat"), float(low[:, 2].min()) - 0.1)] if len(low) > 1 else []
        x, z = part[len(part) // 2, :2]
        path = part[skyways.bends(part, 0.03)]
        spec = {"path": np.round(path, 3).tolist(), "half": HALF_WALK}
        out.append(Monument("rainbow_walkway", float(x), float(z), spec, solids=solids))
        out.append(Monument("rainbow_rails", float(x), float(z), spec, node="fine_bridge"))
    return out


def raised():
    """The plan of its decks and of the walk, for the minimap."""
    ways = [shapely.LineString(line[:, :2]).buffer(HALF_WALK, cap_style="flat") for line in [*_walks_down(), _dense(_way_down())]]
    z0, z1 = _platform()
    return shapely.union_all([block(-BLOCK[1], BLOCK[1], -HALF, HALF), level_floor(), *ways, shapely.box(PLATFORM_X[0], z0, PLATFORM_X[1], z1)])
