"""The stairs of the stations of metro.py, each from one floor up to the next, and those floors as sheets of the railway's
data (docs/railway.md)."""
from dataclasses import dataclass

import numpy as np
import shapely

from common import lines
from railway_flights import HEAD
from railway_sheets import _triangles

# how steep they are (m up for each m along), and m of the slab between two floors that hides the ceiling of a stairwell
SLOPE, SLAB = 0.6, 0.35
# m: the wall or parapet beside a stair, and the parapet round one in the street
SIDE, KERB = 0.15, 0.4
# m from the steps of a flight from the street down to its underside, and from the street up to those from where on one passes
# under them (OVER_STREET in src/places.ts)
BODY, PASSED = 0.42, 4.0


@dataclass(frozen=True)
class Stair:
    """`foot`: the middle of its lowest step; `way`: the unit vector up it; `low`, `high`: the floors it joins; `roof`: the
    ceiling of the lower one. `kind`: what is round its head: a "parapet" on the floor of a station, that of an entrance in
    the "street", the walls of a "shaft", or the "parapet" in the "hall" over a cutting. Or it is a "flight" from the street
    up to a platform, a sheet of its own as it passes under that."""

    foot: tuple[float, float]
    way: tuple[float, float]
    width: float
    low: float
    high: float
    roof: float
    kind: str = "parapet"

    @property
    def u(self) -> np.ndarray:
        return np.asarray(self.way, float) / np.linalg.norm(self.way)

    @property
    def rise(self) -> float:
        return round(self.high - self.low, 3)

    @property
    def run(self) -> float:
        return round(self.rise / SLOPE, 2)

    def at(self, s: float, t: float = 0.0) -> np.ndarray:
        """`s` m up it from its foot and `t` to the right of someone going up."""
        u = self.u
        return np.asarray(self.foot, float) + u * s + np.array((-u[1], u[0])) * t

    def rect(self, s0: float, s1: float, more: float = 0.0):
        half = self.width / 2 + more
        return shapely.Polygon([self.at(s0, -half), self.at(s1, -half), self.at(s1, half), self.at(s0, half)])

    def strip(self, s0: float, s1: float, t0: float, t1: float):
        return shapely.Polygon([self.at(s0, t0), self.at(s1, t0), self.at(s1, t1), self.at(s0, t1)])

    def edge(self, s: float):
        half = self.width / 2
        return shapely.LineString([self.at(s, -half), self.at(s, half)])

    @property
    def open(self) -> float:
        """m down from its head over which the upper floor is open: a head fits under it from there on."""
        slab = self.high - self.roof if self.kind == "flight" else SLAB
        return round(min((HEAD + slab) / SLOPE, self.run), 2)

    @property
    def well(self) -> float:
        """m down from its head as far as it runs between the two floors: beyond, the lower one's ceiling is over it."""
        return round(min(max((self.high - self.roof + HEAD) / SLOPE, self.open), self.run), 2)

    @property
    def opening(self):
        """What it takes out of the upper floor."""
        return self.rect(self.run - self.open, self.run)

    @property
    def parapets(self) -> list:
        """What stands round that, but for where one steps on to it."""
        s0, half = self.run - self.open, self.width / 2
        sides = [shapely.Polygon([self.at(s0 - SIDE, k * half), self.at(self.run, k * half), self.at(self.run, k * (half + SIDE)),
                                  self.at(s0 - SIDE, k * (half + SIDE))]) for k in (-1, 1)]
        return [*sides, self.rect(s0 - SIDE, s0)]

    @property
    def headroom_from(self) -> float:
        """m up a flight from the street beyond which one can stand under it."""
        return round(HEAD / SLOPE, 2)

    @property
    def closed(self) -> float:
        """m up a flight from the street as far as the room under it is closed up."""
        return PASSED * self.run / self.rise

    @property
    def feet(self):
        """Where a flight takes the street's place: from its foot to where it is over head height."""
        return self.rect(0.0, self.headroom_from)

    @property
    def kerb(self):
        """The parapet round its opening in the street."""
        s0 = self.run - self.open
        return self.rect(s0 - KERB, self.run, KERB).difference(self.rect(s0, self.run + 1.0))

    def triangles(self) -> list:
        """The floor walked on: two triangles of (x, y, z)."""
        half = self.width / 2
        a, b, c, d = ((*self.at(s, t), y) for s, t, y in ((0, -half, self.low), (0, half, self.low),
                                                          (self.run, half, self.high), (self.run, -half, self.high)))
        return [[(p[0], p[2], p[1]) for p in tri] for tri in ((a, b, c), (a, c, d))]

    def side_walls(self) -> list:
        """(the line [x, z, x, z], the floor at either end) of the walls on both its sides."""
        return [([*self.at(0, k * self.width / 2), *self.at(self.run, k * self.width / 2)], [self.low, self.high])
                for k in (-1, 1)]


def flight(ident: str, stair: Stair, headroom: float) -> dict:
    """The sheet of a flight of stairs by itself."""
    walls = stair.side_walls()
    return {"id": ident, "points": [round(float(v), 3) for tri in stair.triangles() for p in tri for v in p], "triangles": [*range(6)],
            "walls": [[round(float(v), 2) for v in line] for line, _ in walls], "wallFloors": [floors for _, floors in walls],
            "headroom": headroom, "hollow": True}


def ground(plan, up: list[Stair], down: list[Stair]):
    """What of a floor is walked on: not where stairs climb from it, or come up in it."""
    taken = [s.rect(0.0, s.run, SIDE) for s in up if plan.intersects(s.rect(0.5, s.run))] + [s.opening for s in down]
    out = plan.difference(shapely.union_all(taken), grid_size=0.001)
    if out.geom_type != "Polygon":
        raise ValueError(f"stairs cut a floor into {len(out.geoms)} pieces near {plan.centroid}")
    return out


def borders(floor, up: list[Stair], down: list[Stair]) -> list:
    """The lines along which a floor ends: all of its outline but where a stair is stepped on to."""
    steps = shapely.union_all([*(s.edge(0.0).buffer(0.06, cap_style="flat") for s in up),
                               *(s.edge(s.run).buffer(0.06, cap_style="flat") for s in down)])
    return [part for ring in (floor.exterior, *floor.interiors)
            for part in lines(shapely.LineString(ring.coords).difference(steps)) if part.length > 0.02]


def sheet(ident: str, plan, level: float, up: list[Stair], down: list[Stair], standing: list, headroom: float) -> dict:
    """One floor with the stairs that climb from it. `standing`: polygons on it that one walks round."""
    floor = ground(plan, up, down)
    flat, corners = _triangles(floor)
    points = [[float(x), level, float(z)] for x, z in flat]
    triangles = [int(i) for i in corners.ravel()]
    for stair in up:
        for tri in stair.triangles():
            triangles += range(len(points), len(points) + 3)
            points += [list(map(float, p)) for p in tri]
    walls = [(np.ravel(part.coords), [level] * len(part.coords)) for part in borders(floor, up, down)]
    walls += [wall for stair in up for wall in stair.side_walls()]
    walls += [(np.ravel(p.exterior.coords), [level] * len(p.exterior.coords)) for p in standing]
    return {"id": ident, "points": [round(v, 3) for p in points for v in p], "triangles": triangles,
            "walls": [[round(float(v), 2) for v in line] for line, _ in walls],
            "wallFloors": [[round(float(v), 2) for v in floors] for _, floors in walls], "headroom": headroom}
