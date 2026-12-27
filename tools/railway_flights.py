"""The flights of stairs and escalators between the street and the platforms: where each climbs, what it cuts out of the
platform and of the rail deck, the floor walked on and what is solid round it (docs/railway.md). And the elevators.

A flight is measured by `s` up it from its foot and `t` to the right of someone going up.
"""
from dataclasses import dataclass

import numpy as np
import shapely

from streets import DECK_UNDER, RAIL_TOP
from train_spec import FLOOR

# the platforms, over the street
PLATFORM = round(RAIL_TOP + FLOOR, 2)
# m a flight runs to climb that high
RUN = 12.2
# m over a flight that a head needs: lower than that, the street below is taken by the stair
HEAD = 2.2
# m: the walls beside a flight as the street meets them
THICK = 0.15
# m of the balustrade between two escalators side by side
BALUSTRADE = 0.3
# m of an elevator's shaft, square, and of its glass over the platform
SHAFT, SHAFT_TOP = 1.8, 2.7


def board_rows(count: int) -> tuple:
    """y of the middle of each row on the board over the foot of a flight that leads to `count` platforms."""
    return (3.52, 3.04) if count > 1 else (3.28,)


@dataclass(frozen=True)
class Flight:
    """`track`: the one whose platform it reaches. `way`: the unit vector up the flight. `escalators`: how many of them
    it is, side by side; none for a stair. They do not move, and are walked as a stair is. `under`: the underside of the
    floor it comes up through."""

    track: str
    foot: tuple[float, float]
    way: tuple[float, float]
    width: float
    escalators: int = 0
    rise: float = PLATFORM
    run: float = RUN
    under: float = DECK_UNDER

    @property
    def u(self) -> np.ndarray:
        return np.asarray(self.way, float) / np.linalg.norm(self.way)

    def at(self, s: float, t: float = 0.0) -> np.ndarray:
        u = self.u
        return np.asarray(self.foot, float) + u * s + np.array((-u[1], u[0])) * t

    def rect(self, s0: float, s1: float, t0: float | None = None, t1: float | None = None):
        """The plan from `s0` to `s1`, and from `t0` to `t1` across it: the whole width if not given."""
        t0, t1 = (-self.width / 2, self.width / 2) if t0 is None else (t0, t1)
        return shapely.Polygon([self.at(s0, t0), self.at(s1, t0), self.at(s1, t1), self.at(s0, t1)])

    @property
    def headroom_from(self) -> float:
        """`s` beyond which one can stand under it."""
        return self.run * HEAD / self.rise

    @property
    def opens(self) -> float:
        """`s` beyond which someone on it reaches up into the rail deck, which is cut away from there."""
        return self.run * (self.under - HEAD) / self.rise

    @property
    def lip(self) -> list:
        """The end of the rail deck, under which one comes up out of the stairwell: a board of world.json."""
        ends = (self.at(self.opens, t) for t in (-self.width / 2, self.width / 2))
        return [*(round(float(v), 2) for end in ends for v in end), self.under]

    @property
    def footprint(self):
        return self.rect(0.0, self.run)

    @property
    def feet(self):
        """Where it takes the street's place: from its foot to where it is over head height."""
        return self.rect(0.0, self.headroom_from)

    @property
    def well(self):
        """What it takes out of the rail deck."""
        return self.rect(self.opens, self.run)

    @property
    def top_edge(self):
        """Where it lands on the platform."""
        half = self.width / 2 + 0.03
        return shapely.LineString([self.at(self.run, -half), self.at(self.run, half)])

    def triangles(self) -> list:
        """The floor walked on: two triangles of (x, y, z)."""
        half = self.width / 2
        ends = ((0, -half), (0, half), (self.run, half), (self.run, -half))
        a, b, c, d = ((*self.at(s, t), self.rise * s / self.run) for s, t in ends)
        return [[(p[0], p[2], p[1]) for p in tri] for tri in ((a, b, c), (a, c, d))]

    def side_walls(self) -> list:
        """(the line [x, z, x, z], the floor at either end) of the walls on both its sides, on the floor walked on, and
        of those between two escalators."""
        between = (-BALUSTRADE / 2, BALUSTRADE / 2) if self.escalators == 2 else ()
        return [([*self.at(0, t), *self.at(self.run, t)], [0.0, self.rise])
                for t in (-self.width / 2, *between, self.width / 2)]

    def solids(self) -> list:
        """(polygon, height) of what stops people in the street: the walls beside it and what is under it."""
        half = self.width / 2
        sides = [(self.rect(0.0, self.run, *sorted((k * half, k * (half + THICK)))), self.under) for k in (-1, 1)]
        return [*sides, (self.rect(self.headroom_from, self.run), HEAD)]

    @property
    def board(self) -> float:
        """Half the width of the board over its foot: no narrower than its lettering needs."""
        return max(1.35, min(self.width / 2 + 0.15, 1.85))

    @property
    def board_at(self) -> float:
        """`s` where that board hangs: over the foot, or before the wall round the foot if it is wider than the mouth."""
        return -0.26 if self.board > self.width / 2 + THICK + 1e-6 else 0.0

    def record(self) -> dict:
        """What Blender needs of it."""
        return {"foot": [round(float(v), 2) for v in self.foot], "u": [round(float(v), 4) for v in self.u],
                "width": self.width, "board": self.board, "board_at": self.board_at, "run": self.run, "rise": self.rise,
                "opens": round(self.opens, 2), "escalators": self.escalators}


@dataclass(frozen=True)
class Elevator:
    """One that is out of use: a shaft from the street through a platform. `track` as a flight's; `door` and `door_up`:
    the ways (x, z) its doors face below and on the platform."""

    track: str
    at: tuple[float, float]
    door: tuple[float, float]
    door_up: tuple[float, float]

    @property
    def footprint(self):
        """Square to its door."""
        u = np.asarray(self.door, float) / np.linalg.norm(self.door) * SHAFT / 2
        v = np.array((-u[1], u[0]))
        return shapely.Polygon([self.at + a * u + b * v for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1))])

    def record(self) -> dict:
        """What Blender needs of it."""
        return {"x": self.at[0], "z": self.at[1], "size": SHAFT, "under": DECK_UNDER, "floor": PLATFORM,
                "top": SHAFT_TOP, "door": list(self.door), "door_up": list(self.door_up)}
