"""The ways out to the street: the made-up stairs, stairwell openings, parapets and entrance frames."""
from dataclasses import dataclass, field

import numpy as np
import shapely

from common import polygons
from station_floor import Floor, Sheet, plane_of
from station_survey import normal
from streets import GRID

# the street is open over floor higher than this (y); under it a ceiling 0.4 m down still leaves 2 m
OPEN_ABOVE = -2.4
PARAPET_WIDTH = 0.2
STAIR_SLOPE = np.radians(29)
# m within which floor that is laid borders on a surveyed one
BESIDE = 0.3


@dataclass
class Exit:
    at: np.ndarray  # plan point at the top of the stair
    name: tuple  # Japanese, English, shown over the entrance
    uphill: np.ndarray = None  # unit plan vector up the stair
    sheet: int = -1
    hole: shapely.Polygon = None
    mouth: tuple = None  # (end, end, outward normal) of the way out
    parapets: list = field(default_factory=list)
    sign: tuple = ("出口", "Exit", "exit")  # over the foot of the stair, with the board's style
    # of a made-up stair, the ends of its lowest step, the y it starts from and its length in plan
    step: tuple | None = None
    low: float = 0.0
    run: float = 0.0

    @property
    def plan(self) -> shapely.Polygon:
        """The ground a made-up stair takes."""
        a, b = self.step
        return shapely.Polygon([a, b, b + self.uphill * self.run, a + self.uphill * self.run])


def laid_floor(ring: list, floors: list[Floor]) -> list[Floor]:
    """Floor over the plan `ring` where there is none yet, level with the floors it borders on."""
    shape = shapely.Polygon(ring)
    beside = [f for f in floors if f.shape.dwithin(shape, BESIDE)]
    if not beside:
        raise ValueError(f"no floor beside the one laid at {ring[0]}")
    edge = [(x, float(f.y((x, z))[0]), z) for f in beside
            for x, z in shapely.get_coordinates(f.shape.intersection(shape.buffer(BESIDE)))]
    points = np.array(edge)
    # it tilts along the edge as they do, but not away from it
    plane = plane_of(points, least=0.2)
    top = max(f.top for f in beside)
    elevation = float(np.mean([f.elevation for f in beside]))
    taken = shapely.union_all([f.shape for f in beside])
    return [Floor(part, plane, elevation, top) for part in polygons(shape.difference(taken), 0.05)]


def made_up(spec: dict, floors: list[Floor]) -> tuple[list[Floor], Exit]:
    """Adds a straight stair up to the street, and the floor before its foot where that is laid too. Returns the floors and the exit at its
    top."""
    foot = np.asarray(spec["foot"], float)
    u = np.asarray(spec["heading"], float) / np.linalg.norm(spec["heading"])
    across = np.array((-u[1], u[0])) * spec["width"] / 2
    laid = laid_floor(spec["floor"], floors) if "floor" in spec else []
    here = shapely.Point(foot)
    under = min(laid or floors, key=lambda f: f.shape.distance(here))
    low = float(under.y(foot)[0])
    run = -low / np.tan(STAIR_SLOPE)
    exit_ = Exit(foot + u * (run - 0.1), spec["name"], u, step=(foot - across, foot + across), low=low, run=run)
    exit_.sign = spec.get("sign", exit_.sign)
    slope = u * -low / run
    stair = Floor(exit_.plan, np.array((low - slope @ foot, *slope)), under.elevation, under.top)
    kept = [Floor(part, f.plane, f.elevation, f.top)
            for f in [*floors, *laid] for part in polygons(f.shape.difference(stair.shape), 0.05)]
    return [*kept, stair], exit_


def top_elevation(rings: list[np.ndarray], at: tuple) -> float:
    """The elevation at the head of a stair: of the highest surveyed floor there, thin doorsills apart."""
    here = shapely.Point(at)
    found = []
    for ring in rings:
        if shapely.LineString(ring[[*range(len(ring)), 0]][:, [0, 2]]).dwithin(here, 1.5):
            n, area = normal(ring)
            if area > 1.0 or abs(n[1]) < 0.98:
                found.append(float(ring[:, 1].max()))
    return max(found)


def uphill(sheets: list[Sheet], at: np.ndarray) -> np.ndarray:
    """The direction up the stair whose top is at `at`."""
    here = shapely.Point(at)
    total = np.zeros(2)
    for sheet in sheets:
        a, b, c = (sheet.corners[:, i] for i in range(3))
        normal = np.cross(b - a, c - a)
        length = np.maximum(np.linalg.norm(normal, axis=1), 1e-9)
        steep = (np.abs(normal[:, 1]) < 0.99 * length) & (sheet.corners[:, :, 1].max(axis=1) > -1.5)
        for i in sheet.tree.query(here, predicate="dwithin", distance=7.0):
            if steep[i]:
                # the gradient of the plane, weighted by its plan area
                total -= normal[i, [0, 2]] * np.sign(normal[i, 1])
    if np.linalg.norm(total) < 1e-6:
        raise ValueError(f"no stair at {at}")
    return total / np.linalg.norm(total)


def top_sheet(sheets: list[Sheet], at: np.ndarray) -> int:
    """The sheet that reaches highest beside `at`."""
    def reach(sheet: Sheet) -> float:
        near = np.hypot(sheet.points[:, 0] - at[0], sheet.points[:, 2] - at[1]) < 4.5
        return float(sheet.points[near, 1].max()) if near.any() else -np.inf
    return max(range(len(sheets)), key=lambda k: reach(sheets[k]))


def opening(sheets: list[Sheet], at: np.ndarray) -> shapely.Polygon:
    """The stairwell in the street: the part of the stair too high to be roofed over."""
    here = shapely.Point(at)
    high = []
    for sheet in sheets:
        near = sheet.corners[np.sort(sheet.tree.query(here, predicate="dwithin", distance=12.0))]
        for corners in near[near[:, :, 1].max(axis=1) > OPEN_ABOVE] if len(near) else []:
            keep = []
            for i in range(3):
                p, q = corners[i], corners[(i + 1) % 3]
                if p[1] > OPEN_ABOVE:
                    keep.append(p[[0, 2]])
                if (p[1] > OPEN_ABOVE) != (q[1] > OPEN_ABOVE):
                    keep.append((p + (q - p) * (OPEN_ABOVE - p[1]) / (q[1] - p[1]))[[0, 2]])
            if len(keep) > 2:
                high.append(shapely.Polygon(keep))
    area = shapely.union_all(high, grid_size=0.01).buffer(0.03, join_style="mitre").buffer(-0.03, join_style="mitre")
    closest = min(polygons(area, 1.0), key=lambda p: p.distance(here))
    return shapely.set_precision(shapely.Polygon(closest.simplify(0.06).exterior), GRID)


def way_out(exit_: Exit, pieces: list) -> None:
    """The mouth of a stairwell, from the outline pieces that lead out, and the parapets round the rest of it."""
    mouth = [p for p in pieces if p.kind == "mouth" and np.hypot(*((p.a + p.b) / 2 - exit_.at)) < 6.0]
    if not mouth:
        raise ValueError(f"no way out of the stair at {exit_.at}")
    out = np.sum([p.out * np.linalg.norm(p.b - p.a) for p in mouth], axis=0)
    out /= np.linalg.norm(out)
    across = np.array((-out[1], out[0]))
    ends = np.array([end for p in mouth for end in (p.a, p.b)])
    t = ends @ across
    exit_.mouth = (ends[t.argmin()], ends[t.argmax()], out)
    gap = shapely.union_all([shapely.LineString([p.a, p.b]).buffer(PARAPET_WIDTH + 0.12, cap_style="flat")
                             for p in mouth])
    ring = exit_.hole.buffer(PARAPET_WIDTH, join_style="mitre").difference(exit_.hole).difference(gap)
    exit_.parapets = [shapely.set_precision(p, GRID / 4) for p in polygons(ring, 0.06)]


def level_mouth(exit_: Exit, sheets: list[Sheet]) -> None:
    """Bring the floor at a way out exactly up to the street: the survey often stops a step short of it."""
    a, b, _ = exit_.mouth
    edge = shapely.LineString([a, b])
    for sheet in sheets:
        near = shapely.dwithin(edge, shapely.points(sheet.points[:, [0, 2]]), 0.45) & (sheet.points[:, 1] > -0.35)
        if near.any():
            sheet.points[near, 1] = 0.0
            sheet.index()


def frame(exit_: Exit) -> list[tuple]:
    """The entrance frame over a mouth as boxes: (centre of the base, size, yaw)."""
    a, b, out = exit_.mouth
    across = (b - a) / np.linalg.norm(b - a)
    yaw = float(np.arctan2(-across[1], across[0]))
    width = float(np.linalg.norm(b - a))
    middle = (a + b) / 2 - out * 0.1
    boxes = []
    for end in (-1, 1):
        x, z = middle + across * end * (width / 2 + 0.11)
        boxes.append(((float(x), 0.0, float(z)), (0.18, 2.95, 0.18), yaw))
    boxes.append(((float(middle[0]), 2.95, float(middle[1])), (width + 0.4, 0.3, 0.22), yaw))
    return boxes
