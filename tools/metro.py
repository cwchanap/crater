"""The lines under the streets (docs/railway.md): the tracks of one and how deep they lie, its stations with their floors and
stairs, and what of it shows in the streets. What is particular to a line is in a module of its own: marunouchi.py and
ginza_line.py.

Nearly all of a line is under the street, so it is planned apart from those on viaducts. Its two tracks are `east`, the way its
stations are counted, and `west` beside it on its right, going back. A place in a station is told by `s`, m along `east` from
where the middle of a train stops, and `t`, m to the right of that track.
"""
from collections.abc import Callable
from dataclasses import dataclass, field, replace
from functools import cached_property
from pathlib import Path

import numpy as np
import shapely

import metro_stairs
import railway_track as rt
from common import lines, polygons
from metro_stairs import SLOPE, Stair
from monuments_shinjuku import lanes
from train_spec import FLOOR

# the floors under the street: the concourses, which at some stations are the platforms too, the platforms under those, and at
# Akasaka-mitsuke a second pair of platforms
CONCOURSE, PLATFORM, LOWER = -5.6, -11.2, -16.8
# m from the rails to a tunnel's roof, and over a concourse's floor to its ceiling
ROOF, STOREY = 4.6, 3.0
# half the width of a tunnel for one track
TUBE = 2.0
# where the trains of a platform go from the last station of the line
ARRIVALS = ("Arrivals only", "降車専用")
# m of the platforms beside the tracks, and of the stairs down to them; and of those between two lines' tracks
SIDE_PLATFORM, SIDE_STAIR, STACK = 4.6, 2.2, 7.2
# m from the middle of a station to its rows of gates and to the ends of its concourse, and to the heads of the stairs
GATES, ENDS, HEADS = 22.0, 36.0, 13.0
# m of a row of gates, and of the corridors and stairs to the street
ROW, CORRIDOR, STREET_STAIR = 9.0, 4.0, 3.0
# m from one column on a platform to the next
COLUMNS = 8.0
# m between the two tracks where they run side by side
APART = 3.8
# Tokyo Metro's fares with an IC card since March 2026: yen up to so many km
FARES = ((0, 0), (6, 178), (11, 209), (19, 252))


@dataclass(frozen=True)
class Entrance:
    """Stairs from the street to one end of a concourse (-1 or 1), or to the platform on that side of the tracks where there is
    none. Their foot is at `s` and `t`; they climb the way of `east` (`way` 1) or against it, or `turned` so many degrees to the
    right from that."""

    end: int
    t: float
    way: int
    s: float
    width: float = STREET_STAIR
    turned: float = 0.0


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


@dataclass(frozen=True)
class Hall:
    """On the ground under a station over the street, from `s0` to `s1` and from `t0` to `t1`: its row of `gates` goes from one
    (s, t) of its wall to another, and the stairs to the platform have their foot at `foot` and climb the way of `east` (`way`
    1) or against it."""

    names: tuple
    s0: float
    s1: float
    t0: float
    t1: float
    gates: tuple
    foot: float
    way: int


@dataclass(frozen=True)
class Beside:
    """Another line's tracks on the far side of both platforms. `platforms`, `bound`: the numbers there and where its trains go,
    first on the platform of `east`; `edge`: m from the middle of its tracks to the platforms; `neighbours`: of a line that is
    not there itself, its stations before and after this one, the way of `east`. Its tunnels end a little past the platforms."""

    about: dict
    platforms: tuple
    bound: tuple
    edge: float = 1.5
    neighbours: tuple = ()


@dataclass(frozen=True)
class Stop:
    """`at`: a point by the track `east` where the middle of a train stops; `kind`: "island", "sides", "double" (the other sides
    of both platforms are another line's), "stacked" (one track under the other, and so are another line's), "shallow" (the gates
    are beside the platforms), "open" (in a cutting), "raised" (an island over the street, with its `halls` under it),
    "promenade" (an island under Shinjuku's passages) or "joined" (another line's station has its platforms); `platforms`: the
    numbers for trains on `east` and on `west`; `entrances`: before the first of them one arrives who picks the station from the
    list, so there has to be room for the camera; `gates`: the names of the rows of gates at either end, or side; `half`: m of
    the platforms before and past the middle, if not as at the other stations; `sides`: that of the doors in another line's
    station, 1 for the right one, of the trains on `east` and on `west`."""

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
    half: tuple | None = None
    doors: tuple = ()
    halls: tuple = ()
    beside: Beside | None = None
    sides: tuple = ()


@dataclass(eq=False)
class Line:
    """`ident`: what the names of its tracks begin with; `data`: the folder for its models and what the game and the streets
    are told of it; `about`: its code, names and colour; `bound`: where the trains of a track go, in English and Japanese; `km`:
    of its stations from one end of it; `draw`: makes its tracks; `knots`: how high the rails of a track lie, as (m along
    `east`, y) between which they slope evenly; `offsets`: s on the game's clock at which the first train of a track sets out;
    `districts`: under which each station is a place to go to; `namesakes`: those that share a name with one of another
    railway there; `changes`: for each line planned before it to which one can change, at which of the stops of that and of this;
    `half`: half the length of a platform; `edge`: m from the middle of a track to it."""

    ident: str
    data: Path
    about: dict
    bound: dict
    stops: list
    km: list
    draw: Callable
    knots: Callable
    offsets: dict
    districts: dict
    namesakes: tuple = ()
    changes: dict = field(default_factory=dict)
    half: float = 57.0
    edge: float = 1.5

    @cached_property
    def tracks(self) -> dict:
        return self.draw(self)

    @cached_property
    def middles(self) -> list[float]:
        """m along `east` at which its trains stop."""
        return [rt.along(self.tracks["east"], stop.at) for stop in self.stops]

    @cached_property
    def _profile(self) -> dict:
        """For each track (m along `east`, how high the rails lie there)."""
        s = np.arange(0.0, rt.lengths(self.tracks["east"])[-1] + 1.0)
        out = {"s": s}
        for track in ("east", "west"):
            y = np.interp(s, *zip(*self.knots(self, track)))
            kernel = np.exp(-0.5 * (np.arange(-36, 37) / 12.0) ** 2)
            out[track] = np.convolve(np.pad(y, 36, mode="edge"), kernel / kernel.sum(), "valid")
        return out

    def heights(self, track: str, points: np.ndarray) -> np.ndarray:
        """How high the rails of a track lie at points of it."""
        along = shapely.line_locate_point(shapely.LineString(self.tracks["east"]), shapely.points(points))
        return np.interp(along, self._profile["s"], self._profile[track])

    @cached_property
    def stations(self) -> list["Station"]:
        return [Station(self, k) for k in range(len(self.stops))]

    @property
    def rgb(self) -> tuple:
        return tuple(bytes.fromhex(self.about["color"][1:]))


def beside(east: np.ndarray, away: Callable) -> np.ndarray:
    """The track back, on the right of `east`. `away`: how far, for m along it, before that is eased."""
    s = np.arange(0.0, len(east)) * 2.0
    ahead = rt.at(east, s + 0.5) - rt.at(east, s - 0.5)
    right = np.column_stack((-ahead[:, 1], ahead[:, 0])) / np.linalg.norm(ahead, axis=1)[:, None]
    kernel = np.exp(-0.5 * (np.arange(-24, 25) / 8.0) ** 2)
    off = np.convolve(np.pad(away(s, right), 24, mode="edge"), kernel / kernel.sum(), "valid")
    return rt.smooth((east + right * off[:, None])[::-1], sigma=6.0)


def ease(x: np.ndarray, x0: float, x1: float) -> np.ndarray:
    """0 up to x0, 1 from x1 on, and smooth between."""
    t = np.clip((x - x0) / (x1 - x0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---- the stations

@dataclass
class Face:
    """The side of a platform where trains stop. `t`: where the middle of its track is, at `s`; `side`: -1 where the track is to
    the left of the platform, looking the way of `east`; `other`: the line that track is of, if not this one."""

    number: str
    track: str | None
    side: int
    bound: tuple
    t: Callable
    other: dict | None = None


@dataclass
class Floor:
    """A floor of a station: the concourse, or a platform. `near`, `far`: the `t` of a platform's two sides, at `s`."""

    name: str
    level: float
    plan: object
    roof: float | None  # none under the open sky
    faces: list = field(default_factory=list)
    near: Callable | None = None
    far: Callable | None = None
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
    over: float = 2.2  # m from the floor to what hangs over them


class Station:
    """One of the stops of a line, planned."""

    def __init__(self, line: Line, index: int):
        self.line, self.index, self.stop, self.s0 = line, index, line.stops[index], line.middles[index]
        self.east, self.west = line.tracks["east"], line.tracks["west"]
        self.half = self.stop.half or (line.half, line.half)
        self.entrances: list[Stair] = []
        self.rows: list[Row] = []
        self.floors: list[Floor] = []
        plans = {"promenade": self._promenade, "open": self._cutting, "shallow": self._shallow, "raised": self._raised,
                 "joined": lambda: None}
        plans.get(self.stop.kind, self._underground)()

    @property
    def shared(self) -> bool:
        """Are both tracks in one room, with a platform on either side?"""
        return self.stop.kind in ("sides", "shallow", "double", "open")

    # -- places

    def way(self, s: float) -> np.ndarray:
        ahead = rt.at(self.east, self.s0 + s + 0.5) - rt.at(self.east, self.s0 + s - 0.5)
        return ahead / np.linalg.norm(ahead)

    def at(self, s: float, t: float = 0.0) -> np.ndarray:
        return rt.at(self.east, self.s0 + s) - rt.left(self.way(s)) * t

    def apart(self, s: float) -> float:
        """m to the track `west`."""
        p = self.at(s)
        return float(np.linalg.norm(rt.at(self.west, rt.along(self.west, p)) - p))

    def band(self, s0: float, s1: float, near, far):
        """The ground from `s0` to `s1` between two lines along the tracks, each `t` or a function of `s`."""
        s = np.linspace(s0, s1, max(round((s1 - s0) / 3), 1) + 1)
        sides = [[self.at(v, t(v) if callable(t) else t) for v in s] for t in (near, far)]
        return shapely.set_precision(shapely.Polygon([*sides[0], *sides[1][::-1]]), 0.001)

    def side_line(self, face: Face) -> np.ndarray:
        """The middle of the track beside a face of a platform, along it and a little further, the way of `east`."""
        return np.array([self.at(v, face.t(v)) for v in np.arange(-self.half[0] - 30.0, self.half[1] + 31.0, 3.0)])

    def drawn(self, s0: float, s1: float) -> list[tuple]:
        """The tunnels from `s0` to `s1` that are drawn with this station: all but what the other line's station has that its
        platforms are in, and where the tracks are over the street."""
        if self.stop.kind == "raised":
            return [(PORTAL, s1)]
        if self.stop.kind != "joined":
            return [(s0, s1)]
        host = self.host
        a, b = sorted(rt.along(self.east, host.at(s, host.floors[-1].far(s))) - self.s0 for s in (-host.half[0] - PAST, host.half[1] + PAST))
        return [(s0, a), (b, s1)]

    @property
    def host(self) -> "Station":
        """The other line's station that has the platforms of this one."""
        return next(other.stations[i] for other, pairs in self.line.changes.items() for i, j in pairs if j == self.index)

    def axis(self, floor: Floor) -> np.ndarray:
        """The middle of a platform, from one end to the other."""
        a, b = self.half
        return np.array([self.at(v, (floor.near(v) + floor.far(v)) / 2) for v in np.linspace(-a, b, 41)])

    # -- floors

    def _platforms(self) -> list[Floor]:
        kind, edge, apart, other = self.stop.kind, self.line.edge, self.apart, self.stop.beside
        level = self.stop.rail + FLOOR
        roof = None if kind == "open" else round(self.stop.rail + ROOF, 2)

        def face(track: str, side: int) -> Face:
            number = self.stop.platforms[0 if track == "east" else 1]
            last = self.index == (len(self.line.stops) - 1 if track == "east" else 0)
            return Face(number, track, side, ARRIVALS if last else self.line.bound[track], apart if track == "west" else lambda s: 0.0)

        def theirs(track: str, side: int, t: Callable) -> Face:
            """Another line's, across the platform from `track`."""
            k = 0 if track == "east" else 1
            return Face(other.platforms[k], None, side, other.bound[k], lambda s: t(s) + side * other.edge, other.about)

        def floor(name: str, near: Callable, far: Callable, faces: list, level: float = level, roof: float | None = roof) -> Floor:
            return Floor(name, level, self.band(-self.half[0], self.half[1], near, far), roof, faces, near, far)

        if kind in ("island", "promenade", "raised"):
            return [floor("platform", lambda s: edge, lambda s: apart(s) - edge, [face("east", -1), face("west", 1)])]
        if kind == "stacked":
            # the other line's tracks are on the far side of both, one over the other too
            far = lambda s: apart(0.0) + edge + STACK  # noqa: E731
            return [floor("upper", lambda s: apart(s) + edge, far, [face("west", -1), theirs("west", 1, far)]),
                    floor("lower", lambda s: edge, far, [face("east", -1), theirs("east", 1, far)], LOWER, round(LOWER - FLOOR + ROOF, 2))]
        wide = STACK if kind == "double" else SIDE_PLATFORM
        left, right = (lambda s: -edge - wide), (lambda s: apart(s) + edge + wide)
        east = floor("east", left, lambda s: -edge, [face("east", 1)])
        west = floor("west", lambda s: apart(s) + edge, right, [face("west", -1)])
        if kind == "double":
            east.faces.append(theirs("east", -1, left))
            west.faces.append(theirs("west", 1, right))
        return [east, west]

    def _columns(self, floor: Floor) -> list:
        """What holds up the roof over a platform with tracks on both sides, clear of its stairs."""
        if len(floor.faces) < 2:
            return []
        taken = shapely.union_all([stair.rect(-1.5, stair.run + 1.5) for stair in [*floor.up, *floor.down]])
        out = []
        for s in np.arange(-self.half[0] + 5.0, self.half[1] - 4.0, COLUMNS):
            at, u = self.at(s, (floor.near(s) + floor.far(s)) / 2), self.way(s) * 0.28
            v = np.array((-u[1], u[0]))
            post = shapely.Polygon([at - u - v, at + u - v, at + u + v, at - u + v])
            if not post.buffer(0.6).intersects(taken):
                out.append(post)
        return out

    def _stair(self, s: float, t: float, way: int, width: float, low: Floor, high: float, kind: str = "parapet") -> Stair:
        """Stairs along the tracks with their head at `s`, that climb the way of `east` or against it."""
        rough = Stair((0, 0), (1, 0), width, low.level, high, low.roof if low.roof is not None else 0.0, kind)
        head = self.at(s, t)
        # straight, though the platform may curve
        ahead = (head - self.at(s - way * rough.run, t)) / rough.run
        ahead /= np.linalg.norm(ahead)
        return Stair(tuple(head - ahead * rough.run), tuple(ahead), width, low.level, high, rough.roof, kind)

    def _across(self, floor: Floor, s: float) -> float:
        """The middle of a platform's stairs."""
        if len(floor.faces) == 1:
            outer = self.line.edge + SIDE_PLATFORM - SIDE_STAIR / 2 - 2 * metro_stairs.SIDE
            return -outer if floor.faces[0].track == "east" else self.apart(s) + outer
        if self.stop.kind == "stacked":
            return (self.apart(0.0) + 2 * self.line.edge + STACK) / 2 - self.line.edge / 2 + 0.3
        return (floor.near(s) + floor.far(s)) / 2

    def _underground(self) -> None:
        stop, platforms = self.stop, self._platforms()
        ends = {entrance.end for entrance in stop.entrances}
        low, high = (-ENDS if -1 in ends else -GATES), (ENDS if 1 in ends else GATES)
        near = min(floor.near(0.0) for floor in platforms) - 0.5
        far = max(floor.far(0.0) for floor in platforms) + 0.5
        plan = self.band(low, high, near, far)
        concourse = Floor("concourse", CONCOURSE, plan, CONCOURSE + STOREY)
        middle = (near + far) / 2
        for entrance in stop.entrances:
            stair, corridor = self._entrance(entrance, middle, concourse)
            self.entrances.append(stair)
            plan = shapely.union(plan, corridor)
        self.rows = [self._row(end, near, far, concourse) for end in sorted(ends)]
        concourse.plan = shapely.set_precision(plan, 0.001)
        concourse.up = self.entrances
        served = platforms[:1] if stop.kind == "stacked" else platforms
        for floor in served:
            width = SIDE_STAIR if len(floor.faces) == 1 else min(3.0, self.apart(0.0) - 2 * self.line.edge - 3.0) \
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

    def _entrance(self, entrance: Entrance, middle: float, concourse: Floor) -> tuple:
        """The stairs up to the street, and the corridor to their foot."""
        stair = self._to_street(entrance, concourse)
        foot, before = np.asarray(stair.foot), np.asarray(stair.foot) - stair.u * 3.0
        start = self.at(entrance.end * (GATES + ENDS) / 2, middle)
        # square to the stairs
        side = np.array((-stair.u[1], stair.u[0]))
        turn = before + side * ((start - before) @ side)
        path = shapely.LineString([start, turn, before, foot])
        return stair, path.buffer(CORRIDOR / 2, cap_style="flat", join_style="mitre")

    def _to_street(self, entrance: Entrance, floor: Floor) -> Stair:
        head = entrance.s + entrance.way * -floor.level / SLOPE
        stair = self._stair(head, entrance.t, entrance.way, entrance.width, floor, 0.0, "street")
        if not entrance.turned:
            return stair
        cos, sin = np.cos(np.radians(entrance.turned)), np.sin(np.radians(entrance.turned))
        x, z = stair.way
        return replace(stair, foot=tuple(self.at(entrance.s, entrance.t)), way=(x * cos - z * sin, x * sin + z * cos))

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

    # -- right under the street: the gates are beside the platforms, for either way its own

    def _shallow(self) -> None:
        self.floors = self._platforms()
        for entrance in self.stop.entrances:
            k = entrance.end
            index = 0 if k < 0 else 1
            floor = self.floors[index]
            wall = floor.near if k < 0 else floor.far
            stair = self._to_street(entrance, floor)
            # the passage with the gates leads through the platform's wall to a hall before the stairs
            middle = entrance.s - entrance.way * (ROW / 2 + HALL_MORE + SILL)
            depth = max(abs(entrance.t) + entrance.width / 2 + HALL_MORE, abs(wall(middle)) + PASSAGE + HALL_DEPTH)
            wide = ROW / 2 + HALL_MORE
            parts = [self.band(middle - ROW / 2, middle + ROW / 2, lambda s: wall(s) - k * 0.4, lambda s: wall(s) + k * (PASSAGE + 0.4)),
                     self.band(middle - wide, middle + wide, lambda s: wall(s) + k * PASSAGE, k * depth), stair.rect(-3.0, 0.0, SILL)]
            floor.plan = shapely.set_precision(shapely.union_all([floor.plan, *parts]), 0.001)
            floor.up.append(stair)
            self.entrances.append(stair)
            a, b = (self.at(middle + side * ROW / 2, wall(middle + side * ROW / 2) + k * PASSAGE / 2) for side in (-1, 1))
            floor.standing += machines(a, b)
            self.rows.append(Row(self.stop.gates[index], a, b, -rt.left(self.way(middle)) * k, index))

    # -- Shinjuku: under the passages that were there before

    def _promenade(self) -> None:
        platform = self._platforms()[0]
        for door in self.stop.doors:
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
        for door, stair in zip(self.stop.doors, self.floors[0].up):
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
        self.rows.append(Row(self.stop.gates[0], middle - across * ROW / 2, middle + across * ROW / 2, -self.way(HALL[0]), None))
        self.floors = platforms

    # -- Shibuya: over the street, with its gates in halls on the ground under it

    def _raised(self) -> None:
        platform, street = self._platforms()[0], Floor("street", 0.0, None, UNDERSIDE)
        for hall in self.stop.halls:
            head = hall.foot + hall.way * platform.level / SLOPE
            middle = (platform.near(head) + platform.far(head)) / 2
            platform.down.append(self._stair(head, middle, hall.way, STREET_STAIR, street, platform.level, "flight"))
            a, b = (self.at(*p) for p in hall.gates)
            out = np.array(((b - a)[1], -(b - a)[0])) / np.linalg.norm(b - a)
            inside = self.at((hall.s0 + hall.s1) / 2, (hall.t0 + hall.t1) / 2)
            self.rows.append(Row(hall.names, a, b, out if out @ (a - inside) > 0 else -out, None, over=2.7))
        self.floors = [platform]

    @property
    def hall_sides(self) -> tuple[float, float]:
        """The `t` of the walls on either side of Yotsuya's hall."""
        out = self.line.edge + SIDE_PLATFORM + 0.4
        return -out, self.apart(-self.half[0]) + out

    @property
    def trench(self) -> tuple:
        """The `t` of the walls of Yotsuya's cutting, each as a function of `s`."""
        out = self.line.edge + SIDE_PLATFORM
        return (lambda s: -out), lambda s: self.apart(s) + out

    @cached_property
    def hall(self):
        """The ground behind Yotsuya's gates."""
        return self.band(*HALL, *self.hall_sides)


# where, in m along the track, the hall over the end of Yotsuya's platforms starts and ends, and the cutting ends beyond it
HALL, CUTTING_END = (-92.0, -48.0), 74.0
# m: the walls of that hall, and of the parapet round the cutting
WALLS, RIM = 0.4, 0.4
# m that the ground behind Shinjuku's gates, or before a flight of stairs in a hall, reaches out
SILL = 0.3
# m over the street to the underside of Shibuya's station, and along the track to where that has come down into its tunnel
UNDERSIDE, PORTAL = 10.6, 243.0
# m past the ends of a platform to which another line's tracks beside it are drawn with it
PAST = 14.0
# m through the gates beside a platform, of the hall behind them, and that it is wider than they are on either side
PASSAGE, HALL_DEPTH, HALL_MORE = 2.2, 5.5, 0.8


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
