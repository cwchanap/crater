"""The Marunouchi Line from Shinjuku to Tokyo Station (docs/railway.md): its two tracks and how deep they lie, its ten
stations with their floors and stairs, and what of it shows in the streets.

All of it but Yotsuya is under the street, so it is planned apart from the lines on viaducts. A place in a station is told by
`s`, m along the track to Tokyo from where the middle of a train stops, and `t`, m to the right of that track.
"""
from dataclasses import dataclass, field
from functools import cached_property, lru_cache

import numpy as np
import pyarrow.parquet as pq
import shapely

import metro_stairs
import railway_track as rt
from area import AREAS
from common import lines, polygons, primary_name, to_local
from metro_stairs import SLOPE, Stair
from monuments_shinjuku import lanes
from train_spec import FLOOR

DATA = AREAS["akasaka"].overture
LINE = {"code": "M", "name": "Marunouchi Line", "nameJa": "丸ノ内線", "color": "#f62e36"}
NAMED = "Tokyo Metro Marunouchi Line"
EAST, WEST = ("for Tokyo & Ikebukuro", "東京・池袋方面"), ("for Shinjuku & Ogikubo", "新宿・荻窪方面")
GINZA_LINE = {"code": "G05", "color": "#ff9500"}

# the floors under the street: the concourses, the platforms, and at Akasaka-mitsuke a second pair of platforms under those
CONCOURSE, PLATFORM, LOWER = -5.6, -11.2, -16.8
# m from the rails to a tunnel's roof, and over a concourse's floor to its ceiling
ROOF, STOREY = 4.6, 3.0
# m from a track's middle to the edge of a platform, half a platform's length, and half the width of a tunnel for one track
EDGE, HALF, TUBE = 1.5, 57.0, 2.0
# m of the platforms beside the tracks, and of the stairs down to them
SIDE_PLATFORM, SIDE_STAIR = 4.6, 2.2
# m from the middle of a station to its rows of gates and to the ends of its concourse, and to the heads of the stairs
GATES, ENDS, HEADS = 22.0, 36.0, 13.0
# m of a row of gates, and of the corridors and stairs to the street
ROW, CORRIDOR, STREET_STAIR = 9.0, 4.0, 3.0
# m from one column on a platform to the next
COLUMNS = 8.0
# m between the two tracks where they run side by side
APART = 3.8
# m of the line drawn past the last stations
BEYOND = 620.0


@dataclass(frozen=True)
class Entrance:
    """Stairs from the street to one end of a concourse (-1 or 1). They lie along the tracks at `t`, and climb the way to
    Tokyo (`way` 1) or against it from their foot at `s`."""

    end: int
    t: float
    way: int
    s: float


@dataclass(frozen=True)
class Stop:
    """`at`: a point by the track to Tokyo where the middle of a train stops; `kind`: "island", "sides", "stacked" (one track
    under the other), "open" (in a cutting) or "promenade" (an island under Shinjuku's passages); `platforms`: the numbers
    for trains to Tokyo and to Shinjuku; `gate`: the names of the rows of gates at either end."""

    id: str
    code: str
    name: str
    name_ja: str
    at: tuple
    kind: str
    platforms: tuple
    entrances: tuple = ()
    gates: tuple = (("改札口", "Ticket Gates"),) * 2
    rail: float = PLATFORM - FLOOR
    half: tuple = (HALF, HALF)


STOPS = [
    Stop("MetroShinjuku", "M08", "Shinjuku", "新宿", (9.1, -255.8), "promenade", ("2", "1"), rail=-13.13, half=(77.0, 72.0)),
    Stop("ShinjukuSanchome", "M09", "Shinjuku-sanchome", "新宿三丁目", (327.8, -139.0), "island", ("2", "1"),
         (Entrance(-1, 12.7, 1, -27.0),)),
    Stop("ShinjukuGyoemmae", "M10", "Shinjuku-gyoemmae", "新宿御苑前", (925.5, 156.1), "sides", ("2", "1"),
         (Entrance(-1, 17.0, 1, -27.0),)),
    Stop("YotsuyaSanchome", "M11", "Yotsuya-sanchome", "四谷三丁目", (1814.7, 220.7), "sides", ("2", "1"),
         (Entrance(-1, -22.7, 1, -27.0),)),
    Stop("MetroYotsuya", "M12", "Yotsuya", "四ツ谷", (2668.9, 627.0), "open", ("2", "1"), rail=-5.2),
    Stop("AkasakaMitsuke", "M13", "Akasaka-mitsuke", "赤坂見附", (3350.9, 1510.3), "stacked", ("4", "2"),
         (Entrance(-1, -20.0, 1, -27.0), Entrance(1, 19.5, -1, 27.0))),
    Stop("KokkaiGijidomae", "M14", "Kokkai-gijidomae", "国会議事堂前", (4074.8, 1710.7), "sides", ("2", "1"),
         (Entrance(-1, 16.0, 1, -27.0), Entrance(1, 16.0, -1, 27.0))),
    Stop("Kasumigaseki", "M15", "Kasumigaseki", "霞ケ関", (4711.3, 1737.5), "island", ("2", "1"),
         (Entrance(-1, -18.0, 1, -27.0),)),
    Stop("Ginza", "M16", "Ginza", "銀座", (5658.3, 1898.1), "island", ("4", "3"),
         (Entrance(-1, 33.0, 1, -33.0), Entrance(1, -4.5, -1, 27.0))),
    Stop("MetroTokyo", "M17", "Tokyo", "東京", (5820.9, 889.3), "island", ("2", "1"),
         (Entrance(-1, 24.0, 1, -27.0), Entrance(1, 24.0, -1, 27.0))),
]
YOTSUYA, AKASAKA = 4, 5
# Tokyo Metro's kilometres from Ogikubo, and its fares with an IC card since March 2026: yen up to so many km
KM = [7.6, 7.9, 8.6, 9.5, 10.5, 11.8, 12.7, 13.4, 14.4, 15.5]
FARES = ((0, 0), (6, 178), (11, 209))


# ---- the tracks

@lru_cache(maxsize=1)
def _mapped() -> tuple[np.ndarray, np.ndarray]:
    """The tracks to Tokyo and to Shinjuku as the map has them."""
    rows = [row for row in pq.read_table(DATA / "segment.parquet").to_pylist() if primary_name(row) == NAMED]
    found = sorted((np.asarray(g.coords) for g in to_local(shapely.from_wkb([row["geometry"] for row in rows]))),
                   key=lambda line: line[0, 0])
    if len(found) != 2:
        raise ValueError(f"{len(found)} tracks of the {NAMED} in the data, two expected")
    return found[0], found[1]


def _ease(x: np.ndarray, x0: float, x1: float) -> np.ndarray:
    """0 up to x0, 1 from x1 on, and smooth between."""
    t = np.clip((x - x0) / (x1 - x0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


@lru_cache(maxsize=1)
def tracks() -> dict:
    """`east` to Tokyo, and `west` beside it on its right, going back: trains keep left. The map has the two closer together
    here and there than two trains need."""
    there, back = _mapped()
    line = rt.smooth(there, sigma=12.0)
    s0, s1 = rt.along(line, STOPS[0].at) - BEYOND, rt.along(line, STOPS[-1].at) + BEYOND
    east = rt.at(line, np.arange(s0, s1, 2.0))
    s = np.arange(0.0, len(east)) * 2.0
    ahead = rt.at(east, s + 0.5) - rt.at(east, s - 0.5)
    right = np.column_stack((-ahead[:, 1], ahead[:, 0])) / np.linalg.norm(ahead, axis=1)[:, None]
    other = shapely.LineString(back)
    beside = shapely.get_coordinates(other.interpolate(other.project(shapely.points(east)))) - east
    away = np.clip((beside * right).sum(axis=1), APART, 17.0)
    stacked = np.abs(s - rt.along(east, STOPS[AKASAKA].at))
    away = 0.9 + (away - 0.9) * _ease(stacked, 70.0, 150.0)
    kernel = np.exp(-0.5 * (np.arange(-24, 25) / 8.0) ** 2)
    away = np.convolve(np.pad(away, 24, mode="edge"), kernel / kernel.sum(), "valid")
    return {"east": east, "west": rt.smooth((east + right * away[:, None])[::-1], sigma=6.0)}


@lru_cache(maxsize=1)
def stops() -> list[float]:
    """m along the track to Tokyo at which its trains stop."""
    return [rt.along(tracks()["east"], stop.at) for stop in STOPS]


# m from the middle of a station over which its tracks are level, and by which they are as deep as the tunnels between
LEVEL, SLOPES = 85.0, 330.0


@lru_cache(maxsize=1)
def _profile() -> dict:
    """For each track (m along the one to Tokyo, how high the rails lie there)."""
    middle = PLATFORM - FLOOR
    s = np.arange(0.0, rt.lengths(tracks()["east"])[-1] + 1.0)
    out = {}
    for track in ("east", "west"):
        # the way in from the west passes under the lowest of Shinjuku's floors
        knots = [(0.0, STOPS[0].rail - 1.4), (stops()[0] - 150.0, STOPS[0].rail - 1.4)]
        for k, (at, stop) in enumerate(zip(stops(), STOPS)):
            y = LOWER - FLOOR if stop.kind == "stacked" and track == "east" else stop.rail
            level = 150.0 if stop.kind == "stacked" else LEVEL
            if y == middle:
                continue
            if k:
                knots.append((at - SLOPES, middle))
            knots += [(at - level, y), (at + level, y)]
            # the first station is close to the second
            knots.append((at + (180.0 if k == 0 else SLOPES), middle))
        y = np.interp(s, *zip(*knots))
        kernel = np.exp(-0.5 * (np.arange(-36, 37) / 12.0) ** 2)
        out[track] = np.convolve(np.pad(y, 36, mode="edge"), kernel / kernel.sum(), "valid")
    return {"s": s, **out}


def heights(track: str, points: np.ndarray) -> np.ndarray:
    """How high the rails of a track lie at points of it."""
    along = shapely.line_locate_point(shapely.LineString(tracks()["east"]), shapely.points(points))
    return np.interp(along, _profile()["s"], _profile()[track])


# ---- the stations

@dataclass
class Face:
    """The side of a platform where trains stop. `t`: where the middle of its track is; `side`: -1 where the track is to the
    left of the platform, looking to Tokyo."""

    number: str
    track: str | None  # none: another line's
    side: int
    bound: tuple


@dataclass
class Floor:
    """A floor of a station: the concourse or a platform."""

    name: str
    level: float
    plan: object
    roof: float | None  # none under the open sky
    faces: list = field(default_factory=list)
    up: list = field(default_factory=list)  # the stairs that climb from it
    down: list = field(default_factory=list)  # and those that come up to it
    standing: list = field(default_factory=list)  # what one walks round


@dataclass(frozen=True)
class Row:
    """A row of ticket gates across a concourse, or in the street."""

    names: tuple
    a: np.ndarray
    b: np.ndarray
    out: np.ndarray
    floor: int | None  # of its station: none for the street, or for Shinjuku's own passages
    below: bool = False
    level: float = 0.0  # of those


class Station:
    """One of STOPS, planned."""

    def __init__(self, index: int):
        self.index, self.stop, self.s0 = index, STOPS[index], stops()[index]
        self.east, self.west = tracks()["east"], tracks()["west"]
        self.entrances: list[Stair] = []
        self.rows: list[Row] = []
        self.floors: list[Floor] = []
        {"promenade": self._promenade, "open": self._cutting}.get(self.stop.kind, self._underground)()

    # -- places

    def way(self, s: float) -> np.ndarray:
        ahead = rt.at(self.east, self.s0 + s + 0.5) - rt.at(self.east, self.s0 + s - 0.5)
        return ahead / np.linalg.norm(ahead)

    def at(self, s: float, t: float = 0.0) -> np.ndarray:
        return rt.at(self.east, self.s0 + s) - rt.left(self.way(s)) * t

    def apart(self, s: float) -> float:
        """m to the track to Shinjuku."""
        p = self.at(s)
        return float(np.linalg.norm(rt.at(self.west, rt.along(self.west, p)) - p))

    def band(self, s0: float, s1: float, near, far):
        """The ground from `s0` to `s1` between two lines along the tracks, each `t` or a function of `s`."""
        s = np.linspace(s0, s1, max(round((s1 - s0) / 3), 1) + 1)
        sides = [[self.at(v, t(v) if callable(t) else t) for v in s] for t in (near, far)]
        return shapely.set_precision(shapely.Polygon([*sides[0], *sides[1][::-1]]), 0.001)

    def side_line(self, floor: "Floor", face: "Face") -> np.ndarray:
        """The middle of the track beside a face of a platform, along it and a little further, the way to Tokyo."""
        s = np.arange(-self.stop.half[0] - 30.0, self.stop.half[1] + 31.0, 3.0)
        if face.track == "west":
            return np.array([self.at(v, self.apart(v)) for v in s])
        beyond = self.apart(0.0) + 2 * EDGE + STACK if face.track is None else 0.0
        return np.array([self.at(v, beyond) for v in s])

    def axis(self, floor: "Floor") -> np.ndarray:
        """The middle of a platform, from one end to the other."""
        a, b = self.stop.half
        near, far = self._edges(floor)
        return np.array([self.at(v, (near(v) + far(v)) / 2) for v in np.linspace(-a, b, 41)])

    # -- floors

    def _platforms(self) -> list[Floor]:
        kind, (a, b) = self.stop.kind, self.stop.half
        level = self.stop.rail + FLOOR
        east, west = (Face(number, track, side, bound) for number, track, side, bound in
                      zip(self.stop.platforms, ("east", "west"), (-1, 1), (EAST, WEST)))
        roof = None if kind == "open" else round(self.stop.rail + ROOF, 2)
        if kind in ("island", "promenade"):
            plan = self.band(-a, b, EDGE, lambda s: self.apart(s) - EDGE)
            return [Floor("platform", level, plan, roof, [east, west])]
        if kind == "stacked":
            # another line's track is on the far side of both
            far = self.apart(0.0) + EDGE + STACK
            west.side = -1
            upper, lower = ([face, Face(number, None, 1, bound)] for face, number, bound in (
                (west, "1", ("Ginza Line for Shibuya", "銀座線 渋谷方面")), (east, "3", ("Ginza Line for Asakusa", "銀座線 浅草方面"))))
            return [Floor("upper", level, self.band(-a, b, lambda s: self.apart(s) + EDGE, far), roof, upper),
                    Floor("lower", LOWER, self.band(-a, b, EDGE, far), round(LOWER - FLOOR + ROOF, 2), lower)]
        east.side, west.side = 1, -1
        return [Floor("east", level, self.band(-a, b, -EDGE - SIDE_PLATFORM, -EDGE), roof, [east]),
                Floor("west", level, self.band(-a, b, lambda s: self.apart(s) + EDGE,
                                               lambda s: self.apart(s) + EDGE + SIDE_PLATFORM), roof, [west])]

    def _edges(self, floor: Floor) -> tuple:
        """The `t` of a platform's two sides, each as a function of `s`."""
        kind = self.stop.kind
        if kind == "stacked":
            return (lambda s: EDGE if floor.name == "lower" else self.apart(s) + EDGE), lambda s: self.apart(0.0) + EDGE + STACK
        if len(floor.faces) == 2:
            return (lambda s: EDGE), lambda s: self.apart(s) - EDGE
        if floor.faces[0].track == "east":
            return (lambda s: -EDGE - SIDE_PLATFORM), lambda s: -EDGE
        return (lambda s: self.apart(s) + EDGE), lambda s: self.apart(s) + EDGE + SIDE_PLATFORM

    def _columns(self, floor: Floor) -> list:
        """What holds up the roof over a platform with tracks on both sides, clear of its stairs."""
        if len(floor.faces) < 2:
            return []
        near, far = self._edges(floor)
        taken = shapely.union_all([stair.rect(-1.5, stair.run + 1.5) for stair in [*floor.up, *floor.down]])
        out = []
        for s in np.arange(-self.stop.half[0] + 5.0, self.stop.half[1] - 4.0, COLUMNS):
            at, u = self.at(s, (near(s) + far(s)) / 2), self.way(s) * 0.28
            v = np.array((-u[1], u[0]))
            post = shapely.Polygon([at - u - v, at + u - v, at + u + v, at - u + v])
            if not post.buffer(0.6).intersects(taken):
                out.append(post)
        return out

    def _stair(self, s: float, t: float, way: int, width: float, low: Floor, high: float, kind: str = "parapet") -> Stair:
        """Stairs along the tracks with their head at `s`, that climb the way to Tokyo or against it."""
        rough = Stair((0, 0), (1, 0), width, low.level, high, low.roof if low.roof is not None else 0.0, kind)
        head = self.at(s, t)
        # straight, though the platform may curve
        ahead = (head - self.at(s - way * rough.run, t)) / rough.run
        ahead /= np.linalg.norm(ahead)
        return Stair(tuple(head - ahead * rough.run), tuple(ahead), width, low.level, high, rough.roof, kind)

    def _across(self, floor: Floor, s: float) -> float:
        """The middle of a platform's stairs."""
        if len(floor.faces) == 1:
            outer = EDGE + SIDE_PLATFORM - SIDE_STAIR / 2 - 2 * metro_stairs.SIDE
            return -outer if floor.faces[0].track == "east" else self.apart(s) + outer
        if self.stop.kind == "stacked":
            return (self.apart(0.0) + 2 * EDGE + STACK) / 2 - EDGE / 2 + 0.3
        return self.apart(s) / 2

    def _underground(self) -> None:
        stop, platforms = self.stop, self._platforms()
        ends = {entrance.end for entrance in stop.entrances}
        low, high = (-ENDS if -1 in ends else -GATES), (ENDS if 1 in ends else GATES)
        reach = [t for floor in platforms for t in self._reach(floor)]
        near, far = min(reach) - 0.5, max(reach) + 0.5
        plan = self.band(low, high, near, far)
        concourse = Floor("concourse", CONCOURSE, plan, CONCOURSE + STOREY)
        middle = (near + far) / 2
        for entrance in stop.entrances:
            stair, corridor = self._entrance(entrance, middle, concourse)
            self.entrances.append(stair)
            plan = shapely.union(plan, corridor)
            self.rows.append(self._row(entrance.end, near, far, concourse))
        concourse.plan = shapely.set_precision(plan, 0.001)
        concourse.up = self.entrances
        served = platforms[:1] if stop.kind == "stacked" else platforms
        for floor in served:
            width = SIDE_STAIR if len(floor.faces) == 1 else min(3.0, self.apart(0.0) - 2 * EDGE - 3.0) \
                if stop.kind == "island" else 2.6
            for way in (-1, 1):
                stair = self._stair(way * HEADS, self._across(floor, way * (HEADS - 4.0)), way, round(width, 2), floor, CONCOURSE)
                floor.up.append(stair)
                concourse.down.append(stair)
        if stop.kind == "stacked":
            upper, lower = platforms
            for way in (-1, 1):
                stair = self._stair(way * 22.0, self._across(lower, 0.0), -way, 2.6, lower, upper.level)
                lower.up.append(stair)
                upper.down.append(stair)
        for floor in platforms:
            floor.standing = self._columns(floor)
        self.floors = [concourse, *platforms]

    def _reach(self, floor: Floor) -> tuple:
        """The `t` from which to which a platform lies."""
        if self.stop.kind == "stacked":
            return EDGE, self.apart(0.0) + EDGE + STACK
        if len(floor.faces) == 2:
            return EDGE, self.apart(0.0) - EDGE
        if floor.faces[0].track == "east":
            return -EDGE - SIDE_PLATFORM, -EDGE
        return self.apart(0.0) + EDGE, self.apart(0.0) + EDGE + SIDE_PLATFORM

    def _entrance(self, entrance: Entrance, middle: float, concourse: Floor) -> tuple:
        """The stairs up to the street, and the corridor to their foot."""
        head = entrance.s + entrance.way * -CONCOURSE / SLOPE
        stair = self._stair(head, entrance.t, entrance.way, STREET_STAIR, concourse, 0.0, "street")
        foot, before = np.asarray(stair.foot), np.asarray(stair.foot) - stair.u * 3.0
        start = self.at(entrance.end * (GATES + ENDS) / 2, middle)
        # square to the stairs
        side = np.array((-stair.u[1], stair.u[0]))
        turn = before + side * ((start - before) @ side)
        path = shapely.LineString([turn, before, foot])
        return stair, path.buffer(CORRIDOR / 2, cap_style="flat", join_style="mitre")

    def _row(self, end: int, near: float, far: float, concourse: Floor) -> Row:
        """The gates across the concourse, and the walls on either side of them."""
        s, middle = end * GATES, (near + far) / 2
        half = min(ROW, far - near - 0.4) / 2
        a, b = self.at(s, middle - half), self.at(s, middle + half)
        ends = [self.at(s, near - 0.5), self.at(s, far + 0.5)]
        for p, q in ((ends[0], a), (b, ends[1])):
            wall = shapely.LineString([p, q]).buffer(0.12, cap_style="flat").intersection(concourse.plan)
            concourse.standing += polygons(wall, 0.01)
        concourse.standing += machines(a, b)
        return Row(self.stop.gates[0 if end < 0 else 1], a, b, self.way(s) * end, 0)

    # -- Shinjuku: under the passages that were there before

    def _promenade(self) -> None:
        platform = self._platforms()[0]
        for door in PROMENADE:
            head, way = np.asarray(door.head), np.asarray(door.way) / np.linalg.norm(door.way)
            rough = Stair((0, 0), (1, 0), door.width, platform.level, door.level, platform.roof, "shaft")
            platform.up.append(Stair(tuple(head - way * rough.run), tuple(way), door.width, platform.level, door.level,
                                     platform.roof, "shaft"))
            a, b = (np.asarray(p, float) for p in door.gate)
            self.rows.append(Row(door.names, a, b, way, None, True, door.level))
        platform.standing = self._columns(platform)
        self.floors = [platform]

    def landings(self) -> dict:
        """The sheet of the ground between the stairs of the platform, some of which lies under it, and the gates."""
        points, triangles, walls, floors = [], [], [], []
        for door, stair in zip(PROMENADE, self.floors[0].up):
            ground = landing(door)
            corners = np.asarray(ground.exterior.coords[:-1])
            first = len(points) // 3
            points += [round(float(v), 3) for x, z in corners for v in (x, door.level, z)]
            triangles += [first + i for k in range(1, len(corners) - 1) for i in (0, k, k + 1)]
            sill = shapely.LineString(door.gate).buffer(SILL + 0.1, cap_style="flat").buffer(0.02)
            ways = shapely.union(sill, stair.edge(stair.run).buffer(0.1, cap_style="flat"))
            standing = [np.asarray(p.exterior.coords) for p in machines(*(np.asarray(p, float) for p in door.gate))]
            for line in [np.asarray(part.coords) for part in lines(ground.exterior.difference(ways)) if part.length > 0.05] + standing:
                walls.append(line.round(2).ravel().tolist())
                floors.append([door.level] * len(line))
        return {"id": f"{self.stop.code.lower()}_gates", "points": points, "triangles": triangles, "walls": walls, "wallFloors": floors,
                "headroom": 2.5}

    # -- Yotsuya: in a cutting, with its gates in the street over the end of it

    def _cutting(self) -> None:
        platforms = self._platforms()
        for floor in platforms:
            t = self._across(floor, HALL[1])
            floor.up.append(self._stair(HALL[1] - 13.0, t, -1, SIDE_STAIR, floor, 0.0, "hall"))
        a, b = self.at(HALL[0], self.hall_sides[1]), self.at(HALL[0], self.hall_sides[0])
        middle, across = (a + b) / 2, (b - a) / np.linalg.norm(b - a)
        self.rows.append(Row(("赤坂口", "Akasaka Gate"), middle - across * ROW / 2, middle + across * ROW / 2, -self.way(HALL[0]), None))
        self.floors = platforms

    @property
    def hall_sides(self) -> tuple[float, float]:
        """The `t` of the walls on either side of Yotsuya's hall."""
        out = EDGE + SIDE_PLATFORM + 0.4
        return -out, self.apart(-HALF) + out

    @property
    def trench(self) -> tuple:
        """The `t` of the walls of Yotsuya's cutting, each as a function of `s`."""
        out = EDGE + SIDE_PLATFORM
        return (lambda s: -out), lambda s: self.apart(s) + out

    @cached_property
    def hall(self):
        """The ground behind Yotsuya's gates."""
        return self.band(*HALL, *self.hall_sides)


# m across the platforms at Akasaka-mitsuke, between the tracks of the two lines
STACK = 7.2
# where, in m along the track, the hall over the end of Yotsuya's platforms starts and ends, and the cutting ends beyond it
HALL, CUTTING_END = (-92.0, -48.0), 74.0
# m: the walls of that hall, and of the parapet round the cutting
WALLS, RIM = 0.4, 0.4


@dataclass(frozen=True)
class Door:
    """A way from Shinjuku's passages down to the platform: the row of `gate`s in the wall, the ground behind it as far as the
    `head` of the stairs, which climb along `way` to it from the platform, the height of the passage's floor there, and how far
    over that its ceiling is at the lowest."""

    names: tuple
    gate: tuple
    head: tuple
    way: tuple
    width: float
    level: float
    ceiling: float


PROMENADE = (
    Door(("西改札", "West Gate"), ((-67.0, -243.0), (-66.4, -237.6)), (-63.6, -240.7), (-0.99, 0.12), 3.4, -6.45, 2.03),
    Door(("東改札", "East Gate"), ((60.2, -249.8), (60.2, -254.9)), (56.6, -252.3), (1.0, 0.0), 3.4, -5.6, 2.25),
)


# m that the ground behind Shinjuku's gates reaches out before them
SILL = 0.3


def landing(door: Door):
    """The ground from a little before the gates of a door, over the edge of the passage's floor, to its stairs."""
    way = np.asarray(door.way) / np.linalg.norm(door.way)
    before = [np.asarray(p) + way * SILL for p in door.gate]
    side = np.array((-way[1], way[0])) * door.width / 2
    return shapely.MultiPoint([*before, np.asarray(door.head) + side, np.asarray(door.head) - side]).convex_hull


def machines(a: np.ndarray, b: np.ndarray) -> list:
    """The ticket gates of a row, and the staffed window at its end, as one walks round them."""
    u = (b - a) / np.linalg.norm(b - a)
    side = np.array((-u[1], u[0]))
    found, _, (room, length) = lanes(a, b)

    def box(s0: float, s1: float, half: float):
        return shapely.Polygon([a + u * s0 - side * half, a + u * s1 - side * half, a + u * s1 + side * half, a + u * s0 + side * half])

    return [*(box(s - 0.22, s + 0.22, 0.86) for s in found), box(room, length, 1.0)]


@lru_cache(maxsize=1)
def stations() -> list[Station]:
    return [Station(k) for k in range(len(STOPS))]
