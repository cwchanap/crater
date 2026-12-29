"""The ways up in the air besides the railways and the expressways, which are level: the guideway of the Yurikamome, the
beams of the monorail, and the expressway and the road that climb to the Rainbow Bridge (rainbow.py).

All of them come from the map, with heights of our own: the flat city has the railway at 6 m and the expressways at 13.6 m,
so the Yurikamome runs under the expressways and the monorail over the railway. Every area plans them whole, so that they
meet on its seams, and draws what lies in it, on piers that find room there (skyway_mesh.py).
"""
from dataclasses import dataclass
from functools import lru_cache
from itertools import pairwise

import numpy as np
import pyarrow.parquet as pq
import shapely

import expressway
from area import MINATO, OVERTURE
from buildings import station
from common import bounds_box, lines, polygons, primary_name, to_local
from handmade import Monument
from monuments_shibuya import board, outline, wall

# m between two points of a way as it is planned, the most between two of its model, and the length of a piece
STEP, SIDE, PIECE = 4.0, 48.0, 48.0
# m that the corners of the map's lines are rounded over, and the bends between two slopes
ROUND, EASE = 16.0, 36.0
# m from one pier to the next, and how far one may be shifted for want of room below
SPAN, SHIFT = 32.0, 14.0
# m under a way: lower than that it stands on a bank of its own; and m over its sides that a train needs
CLEAR, TRAIN = 4.4, 3.4
GUIDEWAY, MONORAIL, EXPRESSWAY = 7.5, 8.6, expressway.TOP
# m: over the tracks of the railway south of Hamamatsucho the monorail is higher, and comes down between these points
MONORAIL_OVER_RAILS, COMES_DOWN = 12.8, ((5083.0, 4246.0), (4930.0, 4490.0))
# the stations on them by their names on the map, and as the boards have them below that
STATIONS = {"汐留": "SHIODOME", "竹芝": "TAKESHIBA", "日の出": "HINODE", "芝浦ふ頭": "SHIBAURA-FUTO",
            "お台場海浜公園": "ODAIBA-KAIHINKOEN", "台場": "DAIBA", "青海": "AOMI", "天王洲アイル": "TENNOZU ISLE"}
# m: half the length of a station that nobody has surveyed, how far it goes past the sides of the way, how high it is over the
# trains, how much of any station has to be over them, and from one to the next of the frames that carry one
HALL, BESIDE, UPPER, OVER, FRAME = 30.0, 3.4, 5.5, 3.0, 8.0


@dataclass(frozen=True)
class Kind:
    """Half its width, how thick it is and how high its sides are."""

    half: float
    deep: float
    side: float


KINDS = {"guideway": Kind(4.1, 1.3, 1.0), "beams": Kind(2.7, 1.5, 0.0), "road": Kind(4.2, 1.4, 1.0),
         "expressway": Kind(9.6, 1.4, 1.1)}


@dataclass(eq=False)
class Way:
    kind: str
    points: np.ndarray  # x, z and the height of its floor
    own_piers: int = 0  # the point from which on it has piers of its own

    @property
    def shape(self) -> Kind:
        return KINDS[self.kind]

    @property
    def run(self) -> np.ndarray:
        """m from its start to every point."""
        return np.concatenate(([0.0], np.cumsum(np.hypot(*np.diff(self.points[:, :2], axis=0).T))))

    @property
    def within(self) -> np.ndarray:
        """Which of its points are in the area: one on a seam is in the area to the east or south of it."""
        return shapely.contains_xy(bounds_box(), self.points[:, 0] + 1e-6, self.points[:, 1] + 1e-6)

    def plan(self, start: int = 0, end: int | None = None):
        line = shapely.LineString(self.points[start:None if end is None else end + 1, :2])
        return line.buffer(self.shape.half, cap_style="flat", quad_segs=2)


def across(points: np.ndarray) -> np.ndarray:
    """The unit vectors to the right of someone on a way through the points."""
    ahead = np.gradient(points[:, :2], axis=0)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    return np.column_stack((-ahead[:, 1], ahead[:, 0]))


@lru_cache(maxsize=None)
def _mapped(subtype: str, *classes: str) -> list[tuple[dict, object]]:
    """The lines of the whole map, not only of the area."""
    rows = [r for r in pq.read_table(OVERTURE / "segment.parquet").to_pylist() if r["subtype"] == subtype and r["class"] in classes]
    return list(zip(rows, to_local(shapely.from_wkb([r["geometry"] for r in rows]))))


def _eased(values: np.ndarray, reach: float) -> np.ndarray:
    """The running mean over `reach` metres to either side, less towards the ends, which stay where they are."""
    n = len(values)
    total = np.concatenate((np.zeros((1, values.shape[1])), np.cumsum(values, axis=0)))
    i = np.arange(n)
    w = np.minimum(np.minimum(i, n - 1 - i), int(reach / STEP))
    return (total[i + w + 1] - total[i - w]) / (2 * w + 1)[:, None]


def even(line) -> np.ndarray:
    """A line as points STEP apart, with its corners rounded."""
    count = max(2, round(line.length / STEP))
    return _eased(shapely.get_coordinates(line.interpolate(np.linspace(0.0, line.length, count + 1))), ROUND)


def between(a, b) -> np.ndarray:
    """The middle of two tracks that run side by side: what is beside a point of one is looked for near where that of the
    point before was, as a loop crosses itself."""
    if a.interpolate(0.0).distance(b.interpolate(0.0)) > a.interpolate(0.0).distance(b.interpolate(b.length)):
        b = b.reverse()
    out, at = [], b.project(a.interpolate(0.0)) if a.interpolate(0.0).distance(b) < 60 else 0.0
    for s in np.arange(0.0, a.length, STEP):
        p = a.interpolate(s)
        near = np.arange(max(at - 12.0, 0.0), min(at + 24.0, b.length), 0.5)
        points = b.interpolate(near)
        at = float(near[np.argmin(shapely.distance(points, p))])
        q = b.interpolate(at)
        out.append(((p.x + q.x) / 2, (p.y + q.y) / 2))
    return even(shapely.LineString(out))


def nearest(points: np.ndarray, at: tuple) -> int:
    return int(np.argmin(np.hypot(*(points[:, :2] - at).T)))


def bends(points: np.ndarray, by: float) -> list[int]:
    """Which points a line needs to stay within `by` metres of its course, up and down too, which shapely leaves out."""
    keep, todo = {0, len(points) - 1}, [(0, len(points) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        ahead, rest = points[b] - points[a], points[a + 1:b] - points[a]
        off = np.linalg.norm(rest - np.outer(rest @ ahead / max(ahead @ ahead, 1e-9), ahead), axis=1)
        i = a + 1 + int(np.argmax(off))
        if off[i - a - 1] > by:
            keep.add(i)
            todo += [(a, i), (i, b)]
    return sorted(keep)


def with_heights(points: np.ndarray, marks: list) -> np.ndarray:
    """`marks`: (index of a point, height) from the first point to the last, straight between them and eased."""
    run = np.concatenate(([0.0], np.cumsum(np.hypot(*np.diff(points[:, :2], axis=0).T))))
    heights = np.interp(run, [run[i] for i, _ in marks], [y for _, y in marks])
    return np.column_stack((points[:, :2], _eased(heights[:, None], EASE)))


def _tracks(kind: str, name: str) -> list:
    """The two tracks of a line, without its sidings."""
    found = [geom for row, geom in _mapped("rail", kind) if name in (primary_name(row) or "")]
    return sorted(found, key=lambda line: -line.length)[:2]


@lru_cache(maxsize=None)
def yurikamome() -> np.ndarray:
    """The middle of its guideway from Shimbashi, x and z."""
    points = between(*_tracks("light_rail", "ゆりかもめ"))
    return points if points[0, 1] < points[-1, 1] and points[0, 0] < 5500 else points[::-1]


@lru_cache(maxsize=None)
def monorail() -> np.ndarray:
    points = between(*_tracks("monorail", "東京モノレール"))
    return points if points[0, 1] < points[-1, 1] else points[::-1]


@lru_cache(maxsize=None)
def ways() -> list[Way]:
    if not MINATO:
        return []
    import rainbow

    beams = monorail()
    high = [(0, MONORAIL_OVER_RAILS), *((nearest(beams, at), y) for at, y in zip(COMES_DOWN, (MONORAIL_OVER_RAILS, MONORAIL))),
            (len(beams) - 1, MONORAIL)]
    return [Way("beams", with_heights(beams, high)), *rainbow.approaches()]


def _spans(way: Way, length: int = 6) -> list[tuple]:
    """A way in short lengths: (plan, underside, top)."""
    last = len(way.points) - 1
    out = []
    for i in range(0, last, length):
        heights = way.points[i:min(i + length, last) + 1, 2]
        out.append((way.plan(i, min(i + length, last)), float(heights.min()) - way.shape.deep, float(heights.max()) + way.shape.side))
    return out


def _legs(way: Way, others: list[tuple]) -> list[dict]:
    """Its piers in the area: the pillars (x, z, radius), the ends of the beam on them, and the height of what they carry.
    They keep clear of `others`, (plan, underside, top, way or None), that are lower than the way: of the way itself only
    where it passes over itself. The first is half a span from where the way comes in, as only the area next to this one
    knows where its last one stands."""
    run, right, shape, within = way.run, across(way.points), way.shape, way.within
    tree = shapely.STRtree([plan for plan, *_ in others])
    out, last = [], -SPAN / 2
    for i in range(max(way.own_piers, 1), len(run) - 1):
        under = way.points[i, 2] - shape.deep
        if not within[i]:
            last = run[i] - SPAN / 2
        if run[i] - last < SPAN or under < CLEAR:
            continue
        p, side = way.points[i, :2], right[i] * shape.half
        near = [others[j] for j in tree.query(shapely.Point(p).buffer(shape.half + 8.0))]
        below = [plan for plan, low, top, owner in near if (top if owner is way else low) < under]
        found = expressway.pier(p - side, p + side, right[i], shapely.geometrycollections(below))
        if found is None:
            if run[i] - last > SPAN + SHIFT:
                last = run[i] - SPAN / 2
            continue
        out.append({"at": i, "legs": np.round(found[0], 2).tolist(), "beam": np.round(found[1], 2).ravel().tolist(),
                    "under": round(float(under), 2)})
        last = run[i]
    return out


def _low(way: Way) -> list[tuple[int, int]]:
    """From which point to which it is too low to go under, and stands on a bank."""
    low = np.flatnonzero(way.points[:, 2] - way.shape.deep < CLEAR)
    if not len(low):
        return []
    return [(int(part[0]), int(part[-1])) for part in np.split(low, np.flatnonzero(np.diff(low) > 1) + 1)]


def _pieces(way: Way) -> list[tuple[int, int]]:
    """From which point to which it runs through the area, no longer than PIECE at a time. Where it leaves, the next area
    goes on."""
    within = way.within
    cuts = {0, len(within) - 1, *np.searchsorted(way.run, np.arange(PIECE, way.run[-1], PIECE)).tolist(),
            *(np.flatnonzero(within[1:] != within[:-1]) + 1).tolist()}
    return [(a, b) for a, b in pairwise(sorted(cuts)) if within[a]]


def models(taken, flyover, houses: list[dict]) -> list[Monument]:
    """What of them lies in the area, on piers that stand clear of `taken`, of the level expressway's deck and of each other,
    with the names on the stations, which are among the `houses`, and frames under those that have no walls beside the way."""
    if not ways():
        return []
    out = []
    others = [(plan, 0.0, 0.0, None) for plan in polygons(taken)]
    others += [(plan, expressway.UNDER, expressway.TOP, None) for plan in polygons(flyover)]
    others += [(*span, way) for way in ways() for span in _spans(way)]
    for way in ways():
        run, right, low = way.run, across(way.points), _low(way)
        legs, frames = _legs(way, others), _frames(way, houses)
        for a, b in _pieces(way):
            x, z = way.points[(a + b) // 2, :2]
            here = [{k: v for k, v in leg.items() if k != "at"} for leg in legs if a <= leg["at"] < b]
            kept = sorted({a + i for i in bends(way.points[a:b + 1], 0.06)} | {i for part in low for i in part if a < i < b})
            row = lambda i: [*np.round(way.points[i], 3).tolist(), *np.round(right[i], 4).tolist()]
            banks = [[kept.index(max(i, a)), kept.index(min(j, b))] for i, j in low if max(i, a) < min(j, b)]
            shape = way.shape
            spec = {"kind": way.kind, "half": shape.half, "deep": shape.deep, "side": shape.side, "path": [row(i) for i in kept],
                    "piers": here, "banks": banks, "ends": [bool(a == 0), bool(b == len(run) - 1)],
                    "frames": [[*row(i), under] for i, under in frames if a <= i < b]}
            solids = [(shapely.Point(px, pz).buffer(r, quad_segs=2), pier["under"]) for pier in here for px, pz, r in pier["legs"]]
            for i, j in low:
                solids += [(way.plan(k, min(k + 3, j, b)), round(float(way.points[k:min(k + 3, j, b) + 1, 2].max()) + max(shape.side, 0.5), 1))
                           for k in range(max(i, a), min(j, b), 3)]
            out.append(Monument("skyway", float(x), float(z), spec, solids=solids))
    for at, boards in names(houses):
        min(out, key=lambda piece: np.hypot(piece.x - at[0], piece.z - at[1])).signs += boards
    return out


def decks(under: float = np.inf) -> list[tuple]:
    """(plan, underside, top) of what is over the area, lower than `under`."""
    window = bounds_box(20.0)
    return [(plan, max(low, 0.0), top) for way in ways() for plan, low, top in _spans(way) if low < under and window.intersects(plan)]


def _stations() -> list[tuple[str, Way, int]]:
    """The name of every station in the area, its way and the point of that where it is."""
    if not ways():
        return []
    out = []
    for row in pq.read_table(OVERTURE / "infrastructure.parquet").to_pylist():
        if row["class"] == "railway_station" and (name := primary_name(row)) in STATIONS:
            at = to_local(shapely.from_wkb(row["geometry"])).centroid
            way = min((way for way in ways() if way.kind in ("guideway", "beams")), key=lambda way: way.plan().distance(at))
            if bounds_box().contains(at):
                out.append((name, way, nearest(way.points, (at.x, at.y))))
    return out


def _ceiling(way: Way, i: int) -> float:
    return float(way.points[i, 2]) + way.shape.side + TRAIN


def _over(solids: list[dict], way: Way, i: int) -> list[dict]:
    """The buildings that are the station at a point of a way."""
    at = shapely.Point(way.points[i, :2])
    return [solid for solid in solids if solid["y1"] > _ceiling(way, i) + OVER and solid["geom"].distance(at) < way.shape.half + BESIDE]


def _frames(way: Way, houses: list[dict]) -> list[tuple[int, float]]:
    """(point of the way, height of what it carries) of the frames on its sides, under the stations with no walls beside it."""
    out = []
    for _, own, i in _stations():
        over = _over(houses, own, i)
        if own is way and all(house["y0"] > way.points[i, 2] for house in over):
            under = shapely.contains_xy(shapely.union_all([house["geom"] for house in over]), way.points[:, :2])
            out += [(int(k), min(house["y0"] for house in over)) for k in np.flatnonzero(under)[::round(FRAME / STEP)]]
    return out


def _halls(solids: list[dict]) -> list[dict]:
    """The stations that are not among the buildings: walls on both sides of the way, and what is over the trains."""
    out = []
    for name, way, i in _stations():
        if _over(solids, way, i):
            continue
        a, b = (int(np.searchsorted(way.run, way.run[i] + s)) for s in (-HALL, HALL))
        hall = shapely.LineString(way.points[a:b + 1, :2]).buffer(way.shape.half + BESIDE, cap_style="flat", join_style="mitre")
        out.append(station(hall, float(way.points[i, 2]) - way.shape.deep - 0.2, _ceiling(way, i) + UPPER, name))
    return out


def names(solids: list[dict]) -> list[tuple[np.ndarray, list]]:
    """Where each station is, and the boards with its name on both its sides."""
    out = []
    for name, way, i in _stations():
        over = [solid["geom"] for solid in _over(solids, way, i)]
        if not over:
            raise ValueError(f"there is no building for the station {name}")
        ring = outline(max(polygons(shapely.union_all(over).buffer(1.0).buffer(-1.0)), key=lambda part: part.area))
        edges = [wall(ring, tuple(side * across(way.points)[i])) for side in (1, -1)]
        out.append((way.points[i, :2], [board(edge, 0.5, _ceiling(way, i) + 1.0, 16.0, 1.6, f"{name}駅 {STATIONS[name]}", 5, 0.3) | {"k": 3}
                                        for edge in edges]))
    return out


def make_way(solids: list[dict]) -> list[dict]:
    """The buildings with room for the ways that go through them. What is over the trains stays: they are the stations."""
    spans = decks()
    tree = shapely.STRtree([plan for plan, _, _ in spans])
    out = []
    for solid in [*solids, *_halls(solids)]:
        geom = solid["geom"]
        through = [spans[i] for i in tree.query(geom, predicate="intersects")]
        through = [span for span in through if solid["y0"] < span[2] + TRAIN and solid["y1"] > span[1] - 0.3]
        if not through:
            out.append(solid)
            continue
        gap = shapely.union_all([plan for plan, _, _ in through]).buffer(0.4, join_style="mitre")
        ceiling = max(top for _, _, top in through) + TRAIN
        if solid["y1"] > ceiling + OVER and gap.intersection(geom).area > geom.area / 3:
            solid = station(geom, solid["y0"], solid["y1"], solid["key"])
        out += [{**solid, "geom": part, "key": f"{solid['key']}/w{j}"} for j, part in enumerate(polygons(geom.difference(gap), 6.0))]
        if solid["y1"] > ceiling + 1.0:
            out += [{**solid, "geom": part, "y0": ceiling, "collide": False, "key": f"{solid['key']}/r{j}"}
                    for j, part in enumerate(polygons(geom.intersection(gap), 6.0))]
    return out


def expressway_lines(box) -> list:
    """The two carriageways of the expressway in a box, from west to east."""
    rows = [geom for row, geom in _mapped("road", "motorway") if row["subclass"] != "link"
            and any("is_bridge" in f["values"] for f in row["road_flags"] or [])]
    found = [part for geom in rows for part in lines(geom.intersection(box))]
    chains = sorted(lines(shapely.line_merge(shapely.union_all(found))), key=lambda line: -line.length)[:2]
    return [line if line.coords[0][0] < line.coords[-1][0] else line.reverse() for line in chains]


def bridge_roads(near: tuple) -> list:
    """The two carriageways of the road over the bridge that passes `near`, from west to east."""
    found = [geom for row, geom in _mapped("road", "tertiary") if any("is_bridge" in f["values"] for f in row["road_flags"] or [])
             and geom.distance(shapely.Point(near)) < 30]
    found = sorted(found, key=lambda line: -line.length)[:2]
    return [line if line.coords[0][0] < line.coords[-1][0] else line.reverse() for line in found]
