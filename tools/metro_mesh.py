"""The models of a line under the streets (metro.py): its tunnels, the rooms of its stations with their stairs and ticket
gates, and Yotsuya's cutting.

Under the street nothing depends on the sky, so what is there has the material `metro`, which the game draws in its own
light (src/metro.ts): uv0 runs along a surface and up it from the floor or across it, uv1.x says what it is, of the kinds
below, and uv1.y how strongly it is lit. What lies open to the sky is of the city's `building`.
"""
import math
from dataclasses import dataclass

import mapbox_earcut as earcut
import numpy as np
import shapely

import metro
import metro_stairs
import railway_platforms
import railway_track as rt
from common import LIT, ROOF, lines, polygons, rings
from landmarks import uv1
from meshes import Mesh, export_glb, linear, material, reset_scene
from metro_stairs import KERB, SIDE, SLAB, Stair, ground
from monuments_shinjuku import lanes
from train_spec import FLOOR

# what a surface is, as src/metro.ts has them
PLAIN, TILES, WALL, CEILING, GLOW, TUNNEL, BED, PILLAR = range(8)
WHITE, CREAM, GREY, DARK, STEEL = (232, 232, 228), (222, 214, 198), (150, 148, 144), (44, 46, 52), (178, 182, 190)
YELLOW, COPING, TREAD = (240, 196, 40), (214, 214, 208), (142, 142, 140)
CONCRETE, BALLAST, RAIL, INNER = (158, 154, 146), (92, 86, 80), (176, 172, 168), (128, 126, 122)
# how strongly a wall is lit stands for the band along it instead: src/metro.ts has the colour by the line's letter
BANDS = {"M": 1.0, "G": 2.0}
# m of a rail's middle from the track's, half its width, and from the rails down to the ground beside them
GAUGE, HEAD, BEDDING = 0.72, 0.05, 0.16
# m between two sections of the tunnels, and of the line in one mesh, whose positions are rounded to a 16000th of it
STEP, BLOCK = 5.0, 96.0
# m between two tracks up to which one wall stands between their tunnels, and that a ceiling reaches over the next
CLOSE, LAP = 2 * metro.TUBE + 0.8, 0.1
# m that what lies flat on a floor stands proud of it
PROUD = 0.02
# m over the street to the top of the parapet round the cutting
PARAPET = 1.1
# m apart the steps of a stair
TREADS = 0.3


class Model:
    """The meshes of a station and its tunnels, in blocks along the line."""

    def __init__(self, station: metro.Station):
        self.station = station
        self.meshes: dict = {}
        self.day = False
        self.line = shapely.LineString(station.east)

    def st(self, x: float, z: float) -> tuple[float, float]:
        """Where a point is: m along the track `east` from the middle of the station, and to the right of it."""
        s = self.line.project(shapely.Point(x, z))
        p, q = rt.at(self.station.east, s - 0.5), rt.at(self.station.east, s + 0.5)
        away = np.array((x, z)) - (p + q) / 2
        return s - self.station.s0, float(away @ np.array((-(q - p)[1], (q - p)[0])))

    def block(self, x: float, z: float) -> int:
        return math.floor(self.st(x, z)[0] / BLOCK + 0.5)

    def face(self, pts: list, toward, kind: int, rgb, uv=None, light: float = 1.0, block: int | None = None) -> None:
        """A polygon that is seen from the point `toward`, in the `block` it lies in if none is given."""
        pts = [np.asarray(p, float) for p in pts]
        uv = uv or [(p[0], p[2]) for p in pts]
        normal = sum(np.cross(pts[i] - pts[0], pts[i + 1] - pts[0]) for i in range(1, len(pts) - 1))
        if np.linalg.norm(normal) < 1e-6:
            return
        if normal @ (np.asarray(toward, float) - pts[0]) < 0:
            pts, uv = pts[::-1], uv[::-1]
        if kind in (WALL, PILLAR):
            light = BANDS[self.station.line.about["code"]]
        if block is None:
            block = self.block(*np.mean(pts, axis=0)[[0, 2]])
        mesh = self.meshes.setdefault((self.day, block), Mesh(uvs=True, colors=True))
        corners = [tuple(map(float, p)) for p in pts]
        if self.day:
            style, across = (LIT, light) if kind == GLOW else (ROOF, 1.7)
            mesh.face(corners, linear(rgb), [(across, p[1]) for p in corners], [uv1(style, "metro", 4.0)] * len(pts))
        else:
            mesh.face(corners, linear(rgb), [(float(u), float(v)) for u, v in uv], [(float(kind), float(light))] * len(pts))

    def flat(self, area, y: float, kind: int, rgb, down: bool = False, light: float = 1.0) -> None:
        """A floor, or a ceiling, over a plan area. Each piece is all in one block, as light shows between two of them."""
        for part in polygons(area, 0.005):
            block = self.block(part.centroid.x, part.centroid.y)
            loops = [np.asarray(ring, np.float64) for ring in rings(part)]
            points = np.concatenate(loops)
            ends = np.cumsum([len(ring) for ring in loops]).astype(np.uint32)
            uv = [self.st(*p) for p in points]
            for tri in earcut.triangulate_float64(points, ends).reshape(-1, 3):
                at = points[tri].mean(axis=0)
                self.face([(points[i][0], y, points[i][1]) for i in tri], (at[0], y + (-1 if down else 1), at[1]), kind, rgb,
                          [uv[i] for i in tri], light, block)

    def wall(self, p, q, low, high, toward, kind: int, rgb, floor: float | None = None, u: float = 0.0, light: float = 1.0) -> None:
        """An upright face from `p` to `q`. `low`, `high`: its y, or that at either end; `toward`: a point (x, z) on the side
        it is seen from; `floor`: from where its pattern is measured up."""
        low, high = ((v, v) if np.isscalar(v) else v for v in (low, high))
        if max(high[0] - low[0], high[1] - low[1]) < 0.01:
            return
        length = float(np.hypot(q[0] - p[0], q[1] - p[1]))
        base = low[0] if floor is None else floor
        self.face([(p[0], low[0], p[1]), (q[0], low[1], q[1]), (q[0], high[1], q[1]), (p[0], high[0], p[1])],
                  (toward[0], (low[0] + high[0]) / 2, toward[1]), kind, rgb,
                  [(u, low[0] - base), (u + length, low[1] - base), (u + length, high[1] - base), (u, high[0] - base)], light)

    def box(self, ring, y0: float, y1: float, kind: int, rgb, floor: float | None = None, bottom: bool = False) -> None:
        """A body on a convex ring of (x, z)."""
        plan = shapely.Polygon(ring)
        middle = np.asarray(plan.centroid.coords[0])
        points = [np.asarray(p, float) for p in plan.exterior.coords]
        for p, q in zip(points, points[1:]):
            self.wall(p, q, y0, y1, (p + q) / 2 + ((p + q) / 2 - middle) * 50, kind, rgb, floor)
        self.flat(plan, y1, PLAIN, rgb)
        if bottom:
            self.flat(plan, y0, PLAIN, rgb, down=True)

    @property
    def bounds(self) -> list[int]:
        """min x, min z, max x, max z of all of it, in whole m."""
        points = np.concatenate([np.asarray(mesh.pos) for mesh in self.meshes.values()])[:, [0, 2]]
        return [*np.floor(points.min(axis=0)).astype(int).tolist(), *np.ceil(points.max(axis=0)).astype(int).tolist()]

    def export(self, path) -> None:
        reset_scene()
        looks = {day: material("building" if day else "metro", vertex_colored=True) for day in (False, True)}
        for (day, block), mesh in sorted(self.meshes.items()):
            # the names tell compress.mjs to round their positions and leave out their normals
            mesh.object(f"{'buildings' if day else 'station'}_{self.station.stop.code.lower()}_{block}".replace("-", "n"), looks[day])
        export_glb(path)


# ---- the tunnels

@dataclass(frozen=True)
class Section:
    """A short piece of a track: its ends, the way to its right there looking the way of `east`, how high the rails lie and
    m along it."""

    ends: tuple
    right: tuple
    rail: tuple
    u: tuple

    @property
    def middle(self) -> np.ndarray:
        return (self.ends[0] + self.ends[1]) / 2

    def beside(self, t: float) -> list[np.ndarray]:
        """Both ends, `t` m to the right."""
        return [end + right * t for end, right in zip(self.ends, self.right)]

    def strip(self, model: Model, t0: float, t1: float, rise: float, kind: int, rgb, down: bool = False, light: float = 1.0) -> None:
        """What lies along it from `t0` to `t1`, `rise` m over the rails."""
        (a, b), (d, c) = self.beside(t0), self.beside(t1)
        corners = [(*a, self.rail[0], self.u[0], t0), (*d, self.rail[0], self.u[0], t1),
                   (*c, self.rail[1], self.u[1], t1), (*b, self.rail[1], self.u[1], t0)]
        model.face([(x, y + rise, z) for x, z, y, _, _ in corners],
                   (self.middle[0], self.rail[0] + (-50 if down else 50), self.middle[1]), kind, rgb,
                   [(u, t) for *_, u, t in corners], light)

    def rails(self, model: Model) -> None:
        for track in (-GAUGE, GAUGE):
            self.strip(model, track - HEAD, track + HEAD, 0.0, PLAIN, RAIL, light=0.6)
            for k in (-1, 1):
                a, b = self.beside(track + k * HEAD)
                toward = self.middle + (self.right[0] + self.right[1]) / 2 * (track + k)
                model.wall(a, b, (self.rail[0] - BEDDING, self.rail[1] - BEDDING), self.rail, toward, PLAIN, RAIL, light=0.4)


def sections(model: Model, line: np.ndarray, rails, s0: float, s1: float) -> list[Section]:
    """A track from `s0` to `s1` along the station's axis. `rails`: the height of its rails at points of it."""
    station = model.station
    ends = [rt.along(line, station.at(s)) for s in (s0, s1)]
    marks = [rt.along(line, station.at(s)) for s in _breaks(station) if s0 < s < s1]
    low, high = sorted(ends)
    along = np.unique(np.concatenate([np.linspace(low, high, max(int((high - low) / STEP), 1) + 1), marks]).round(3))
    if ends[0] > ends[1]:
        along = along[::-1]
    points = rt.at(line, along)
    ahead = (rt.at(line, along + 0.5) - rt.at(line, along - 0.5)) * (1 if ends[0] < ends[1] else -1)
    right = np.column_stack((-ahead[:, 1], ahead[:, 0])) / np.linalg.norm(ahead, axis=1)[:, None]
    y = rails(points)
    u = np.concatenate(([0.0], np.cumsum(np.hypot(*np.diff(points, axis=0).T))))
    return [Section(*(tuple(of[i:i + 2]) for of in (points, right, y, u))) for i in range(len(points) - 1)]


def _breaks(station: metro.Station) -> list[float]:
    """Where along a station its tunnel changes."""
    a, b = station.half
    return [-a, b, *((metro.HALL[1], metro.CUTTING_END) if station.stop.kind == "open" else ())]


def _open_side(model: Model, p, right, side: int, rail: float, alone: bool) -> str:
    """What is beside a track there: "platform", the "track" of the other way in the same room, or a "wall"."""
    station = model.station
    at = shapely.Point(p + right * side * (station.line.edge + 0.4))
    for floor in station.floors:
        if floor.faces and abs(floor.level - rail - FLOOR) < 0.4 and floor.plan.contains(at):
            return "platform"
    s = model.st(*p)[0]
    if not alone and station.shared and -station.half[0] < s < station.half[1]:
        return "track"
    return "wall"


def _tunnel(model: Model, line: np.ndarray, rails, s0: float, s1: float, other: str | None = None) -> None:
    """One track of the line and the tunnel round it. `rails`: the height of its rails at points of it; `other`: the track that
    goes the other way."""
    station = model.station
    for section in sections(model, line, rails, s0, s1):
        m, n, rail = section.middle, (section.right[0] + section.right[1]) / 2, section.rail
        s, _ = model.st(*m)
        cut = station.stop.kind == "open" and metro.HALL[1] < s < metro.CUTTING_END
        model.day = cut
        halves = []
        for side in (-1, 1):
            beside = _open_side(model, m, n, side, rail[0], other is None)
            half = metro.TUBE
            # one wall stands between the two where they run side by side, but not where one runs over the other
            if other and abs(station.line.heights(other, m[None])[0] - rail[0]) < metro.ROOF:
                there = station.line.tracks[other]
                near = rt.at(there, rt.along(there, m)) - m
                away = float(np.linalg.norm(near))
                if (near @ n) * side > 1.0 and (beside == "track" or away < CLOSE):
                    half = away / 2
            if beside == "platform":
                half = station.line.edge
            elif beside == "wall" and not cut:
                a, b = section.beside(side * half)
                model.wall(a, b, (rail[0] - BEDDING, rail[1] - BEDDING), (rail[0] + metro.ROOF, rail[1] + metro.ROOF), m, TUNNEL,
                           INNER, u=section.u[0])
            halves.append(half)
        section.strip(model, -halves[0], halves[1], -BEDDING, BED, BALLAST)
        if not cut:
            inside = -station.half[0] < s < station.half[1]
            # a little over the ceiling of a platform beside it, so that no gap is left along a curve
            section.strip(model, -halves[0] - LAP, halves[1] + LAP, metro.ROOF + 0.01, CEILING if inside else TUNNEL,
                          WHITE if inside else INNER, down=True, light=0.55 if inside else 0.0)
        section.rails(model)
    model.day = False


def end_wall(model: Model, s: float, t0: float, t1: float, low: float, high: float, toward: float, kind: int, rgb) -> None:
    """A wall across the line at `s`, seen from `toward`."""
    model.wall(model.station.at(s, t0), model.station.at(s, t1), low, high, model.station.at(toward, (t0 + t1) / 2), kind, rgb)


# ---- the stations

def steps(model: Model, stair: Stair) -> None:
    low, run, half = stair.low, stair.run, stair.width / 2
    count = round(run / TREADS)
    rise = stair.rise / count
    for i in range(count):
        s0, s1, y = run * i / count, run * (i + 1) / count, low + rise * i
        a, b, c, d = (stair.at(s, t) for s, t in ((s0, -half), (s0, half), (s1, half), (s1, -half)))
        lit = 0.85
        model.wall(a, b, y, y + rise, stair.at(s0 - 5), PLAIN, GREY, light=0.6)
        model.face([(p[0], y + rise, p[1]) for p in (a, b, c, d)], (a[0], y + 9, a[1]), PLAIN, TREAD, light=lit)
        e, f = stair.at(s0 + 0.05, -half), stair.at(s0 + 0.05, half)
        model.face([(p[0], y + rise + 0.008, p[1]) for p in (a, b, f, e)], (a[0], y + 9, a[1]), PLAIN, YELLOW, light=lit)


def _stair(model: Model, stair: Stair, upper: float | None = None) -> None:
    """The stairs between their walls. `upper`: the ceiling over their head, if there is one."""
    low, high, run, half = stair.low, stair.high, stair.run, stair.width / 2
    steps(model, stair)
    climb = lambda s: low + stair.rise * min(max(s, 0.0), run) / run  # noqa: E731
    under, opens = run - stair.well, run - stair.open
    # how high the walls on either side go: to the ceiling of the lower floor, that under the upper one, and out of its opening
    top = high if stair.kind in ("street", "hall") else upper if stair.kind == "shaft" and upper else high + PARAPET
    spans = [(0.0, under, stair.roof), (under, opens, high - SLAB), (opens, run, top)]
    for k in (-1, 1):
        for s0, s1, ceiling in spans:
            if s1 - s0 > 0.01:
                a, b = stair.at(s0, k * half), stair.at(s1, k * half)
                model.wall(a, b, (climb(s0), climb(s1)), ceiling, stair.at((s0 + s1) / 2), WALL, CREAM, floor=climb(s0), u=s0)
        # the handrail
        a, b = stair.at(0.1, k * (half - 0.09)), stair.at(run, k * (half - 0.09))
        for toward, shift in ((stair.at(run / 2), 0.0), (stair.at(run / 2, k * 9), 0.02 * k)):
            side = (stair.at(0, 1) - stair.at(0, 0)) * shift
            model.wall(a + side, b + side, (low + 0.86, high + 0.8), (low + 0.93, high + 0.87), toward, PLAIN, STEEL)
    if under > 0.01:
        model.flat(stair.rect(0.0, under), stair.roof, CEILING, WHITE, down=True)
        model.wall(stair.at(under, -half), stair.at(under, half), stair.roof, high - SLAB, stair.at(-5), PLAIN, WHITE)
    if opens - under > 0.01:
        model.flat(stair.rect(under, opens), high - SLAB, CEILING, WHITE, down=True)
    if stair.kind == "shaft":
        model.flat(stair.rect(opens, run), top, CEILING, WHITE, down=True)
    # over the opening's lower end, up to the parapet on the upper floor
    model.wall(stair.at(opens, -half), stair.at(opens, half), high - SLAB, top, stair.at(run), WALL, CREAM)


def _body(model: Model, stair: Stair, room) -> None:
    """What of a stair is seen from the lower floor, where it stands in the room."""
    half, low, roof = stair.width / 2, stair.low, stair.roof
    ends = [s for s in np.arange(0.0, stair.run + 0.1, stair.run / 8)]
    for k in (-1, 1):
        for s0, s1 in zip(ends, ends[1:]):
            a, b = stair.at(s0, k * (half + SIDE)), stair.at(s1, k * (half + SIDE))
            if room.contains(shapely.Point((a + b) / 2 + (stair.at(0, k) - stair.at(0)) * 0.2)):
                model.wall(a, b, low, roof, stair.at((s0 + s1) / 2, k * 9), WALL, CREAM, u=s0)
        a, b = stair.at(0, k * half), stair.at(0, k * (half + SIDE))
        model.wall(a, b, low, roof, stair.at(-5), PLAIN, STEEL)
    a, b = stair.at(stair.run, -half - SIDE), stair.at(stair.run, half + SIDE)
    if room.contains(shapely.Point(stair.at(stair.run + 0.2))):
        model.wall(a, b, low, roof, stair.at(stair.run + 5), WALL, CREAM)


def parapet(model: Model, stair: Stair) -> None:
    """Round the opening in the upper floor."""
    half, y0, y1, s0 = stair.width / 2, stair.high, stair.high + PARAPET, stair.run - stair.open
    for k in (-1, 1):
        a, b = stair.at(s0 - SIDE, k * (half + SIDE)), stair.at(stair.run, k * (half + SIDE))
        model.wall(a, b, y0, y1, stair.at(stair.run, k * 9), WALL, CREAM)
        model.wall(stair.at(stair.run, k * half), b, y0, y1, stair.at(stair.run + 9), PLAIN, STEEL)
    a, b = stair.at(s0 - SIDE, -half - SIDE), stair.at(s0 - SIDE, half + SIDE)
    model.wall(a, b, y0, y1, stair.at(-9), WALL, CREAM)
    for piece in stair.parapets:
        model.flat(piece, y1, PLAIN, STEEL)


def _inside(plan, p: np.ndarray, q: np.ndarray) -> np.ndarray:
    """A point of a floor just inside the side of its outline from `p` to `q`."""
    m, side = (p + q) / 2, np.array((-(q - p)[1], (q - p)[0])) / np.linalg.norm(q - p) * 0.1
    return m + side if plan.contains(shapely.Point(m + side)) else m - side


def paving(model: Model, floor: metro.Floor, lit) -> None:
    """What one walks on on a platform, with the marks along its edges. `lit`: where the lamps light it, and not the sky."""
    walked = ground(floor.plan, floor.up, floor.down)
    marks = railway_platforms.markings(walked, [model.station.side_line(face) for face in floor.faces])
    for model.day, here in ((False, lit), (True, floor.plan.difference(lit))):
        model.flat(walked.intersection(here), floor.level, TILES, (206, 202, 192), light=0.95)
        for area, rgb in ((marks["edge"], COPING), (marks["line"], YELLOW)):
            for part in area:
                model.flat(part.intersection(here), floor.level + PROUD, PLAIN, rgb)


def _platform(model: Model, floor: metro.Floor) -> None:
    station, level = model.station, floor.level
    plan = floor.plan
    # under a roof the lamps light it, by day too
    paving(model, floor, plan if floor.roof is not None else station.band(-station.half[0] - 1.0, ROOFED[1], -20.0, 20.0))
    tracks = [station.side_line(face) for face in floor.faces]
    model.day = floor.roof is None
    near = shapely.union_all([shapely.LineString(line).buffer(station.line.edge + 0.5) for line in tracks])
    # those of a platform right under the street climb from its outline
    street = [stair for stair in floor.up if stair.kind == "street"]
    for part in metro_stairs.borders(plan, street, []):
        points = [np.asarray(p, float) for p in shapely.segmentize(part, 12.0).coords]
        for p, q in zip(points, points[1:]):
            m, inside = (p + q) / 2, _inside(plan, p, q)
            if near.contains(shapely.Point(m)) and abs((q - p) @ station.way(model.st(*m)[0])) > 0.7 * np.linalg.norm(q - p):
                model.wall(p, q, level - FLOOR - BEDDING, level, m * 2 - inside, PLAIN, DARK, light=0.5)
            elif floor.roof is not None:
                model.wall(p, q, level, floor.roof, inside, WALL, WHITE, u=model.st(*p)[0])
    if floor.roof is not None:
        wells = shapely.union_all([stair.rect(0.0, stair.run, SIDE) for stair in floor.up])
        model.flat(plan.difference(wells), floor.roof, CEILING, WHITE, down=True)
    for stair in floor.up:
        model.day = False  # also at Yotsuya, whose stairs are under the hall
        if stair.kind != "street":
            _body(model, stair, plan)
        _stair(model, stair, stair.high + 2.5 if stair.kind == "shaft" else None)
    model.day = floor.roof is None
    for column in floor.standing if len(floor.faces) > 1 else ():
        model.box(column.exterior.coords[:-1], level, floor.roof or level + CANOPY, PILLAR, CREAM, bottom=False)
    model.day = False


def _concourse(model: Model, floor: metro.Floor) -> None:
    level = floor.level
    walked = ground(floor.plan, floor.up, floor.down)
    model.flat(walked, level, TILES, (214, 206, 190))
    wells = shapely.union_all([stair.rect(0.0, stair.run) for stair in floor.up])
    model.flat(floor.plan.difference(wells), floor.roof, CEILING, WHITE, down=True)
    for line in metro_stairs.borders(floor.plan, floor.up, []):
        points = [np.asarray(p, float) for p in line.coords]
        for p, q in zip(points, points[1:]):
            model.wall(p, q, level, floor.roof, _inside(floor.plan, p, q), WALL, CREAM)
    for stair in floor.down:
        parapet(model, stair)
    for stair in floor.up:
        _stair(model, stair)


def gates(model: Model, row: metro.Row, level: float, roof: float, plan=None) -> None:
    """The ticket gates, the staffed window at their end, the board over them and the walls beside them."""
    a, b, out = row.a, row.b, row.out
    u = (b - a) / np.linalg.norm(b - a)
    machines, _, (room, length) = lanes(a, b)

    def box(s0: float, s1: float, half: float, y0: float, y1: float, kind: int, rgb, shift: float = 0.0) -> None:
        ring = [a + u * s + out * (t + shift) for s, t in ((s0, -half), (s1, -half), (s1, half), (s0, half))]
        model.box(ring, level + y0, level + y1, kind, rgb, bottom=y0 > 0)

    for s in machines:
        box(s - 0.2, s + 0.2, 0.84, 0.0, 1.0, PLAIN, STEEL)
        for k in (-1, 1):
            box(s - 0.13, s + 0.13, 0.16, 1.0, 1.03, GLOW, (60, 150, 255), k * 0.55)
            box(s - 0.12, s + 0.12, 0.01, 0.5, 0.74, GLOW, (60, 220, 130), k * 0.85)
    box(room, length, 1.0, 0.0, 1.0, PLAIN, WHITE)
    box(room + 0.06, length - 0.06, 0.92, 1.0, 2.1, GLOW, (222, 236, 240))
    box(room, length, 1.0, 2.1, roof - level, PLAIN, WHITE)
    if not row.below:  # Shinjuku's passages are too low for one
        box(0.0, length, 0.05, row.over + 0.08, row.over + 0.66, PLAIN, DARK)
        box(0.0, length, 0.06, row.over, row.over + 0.08, GLOW, model.station.line.rgb)
    if plan is not None:
        beside = shapely.LineString([a - u * 40, b + u * 40]).buffer(0.12, cap_style="flat")
        lane = shapely.LineString([a, b]).buffer(0.5, cap_style="flat")
        for piece in polygons(beside.intersection(plan).difference(lane), 0.01):
            model.box(piece.exterior.coords[:-1], level, roof, WALL, CREAM)


# m over Yotsuya's platforms to the underside of their roofs, and how far along them those go
CANOPY, ROOFED = 3.1, (-48.0, 34.0)


def _cutting(model: Model) -> None:
    """The retaining walls of Yotsuya's platforms under the sky, the fronts of the tunnels at both ends, and the roofs."""
    station = model.station
    near, far = station.trench
    rail = station.stop.rail
    s = np.append(np.arange(metro.HALL[1], metro.CUTTING_END, 6.0), metro.CUTTING_END)
    model.day = True
    edge = lambda t, v, more=0.0: station.at(v, t(v) + more)  # noqa: E731
    for t, k in ((near, -1), (far, 1)):
        for s0, s1 in zip(s, s[1:]):
            p, q = edge(t, s0), edge(t, s1)
            top, inside = rail + FLOOR + CANOPY, station.at((s0 + s1) / 2, 2.0)
            model.day = s1 > ROOFED[1]
            model.wall(p, q, rail - BEDDING, rail + FLOOR, inside, PLAIN, CONCRETE, light=0.5)
            model.wall(p, q, rail + FLOOR, top, inside, WALL, WHITE, u=s0)
            model.day = True
            model.wall(p, q, top, PARAPET, inside, PLAIN, CONCRETE)
            a, b = edge(t, s0, k * metro.RIM), edge(t, s1, k * metro.RIM)
            model.wall(a, b, 0.0, PARAPET, station.at((s0 + s1) / 2, k * 60), PLAIN, CONCRETE)
            model.flat(shapely.Polygon([p, q, b, a]), PARAPET, PLAIN, COPING)
    # and those under the hall
    model.day = False
    end, rims = -station.half[0], (station.floors[0].far, station.floors[1].near)
    for t, rim in zip((near, far), rims):
        for s0, s1 in zip(under := np.linspace(end, metro.HALL[1], 4), under[1:]):
            model.wall(edge(t, s0), edge(t, s1), rail + FLOOR, PROUD, station.at((s0 + s1) / 2, 2.0), WALL, WHITE, u=s0)
        # the wall at the end, on either side of the stairs up through it
        stair = next(up for floor in station.floors for up in floor.up if (t is near) == (floor.faces[0].track == "east"))
        way = sorted(model.st(*stair.at(abs(model.st(*stair.foot)[0] - end), k * stair.width / 2))[1] for k in (-1, 1))
        for t0, t1 in zip(sorted((t(end), rim(end))), way):
            end_wall(model, end, t0, t1, rail + FLOOR, PROUD, 0.0, WALL, WHITE)
    model.day = True
    # past the ends of the platforms the ground is ballast from wall to wall
    model.flat(station.band(station.half[1], metro.CUTTING_END, near, far), rail - BEDDING - 0.02, PLAIN, BALLAST)
    roof = rail + metro.ROOF
    for at, toward, top in ((metro.HALL[1], 10.0, 0.0), (metro.CUTTING_END, 0.0, PARAPET)):
        end_wall(model, at, near(at), far(at), roof, top, toward, PLAIN, CONCRETE)
    # beside and between the mouths of the tunnels
    at, apart = metro.CUTTING_END, station.apart(metro.CUTTING_END)
    sides = [near(at), -metro.TUBE, apart + metro.TUBE, far(at)]
    for t0, t1 in ((sides[0], sides[1]), (sides[2], sides[3])):
        end_wall(model, at, t0, t1, rail - BEDDING, roof, 0.0, PLAIN, CONCRETE)
    p, q = (edge(t, at, k * metro.RIM) for t, k in ((near, -1), (far, 1)))
    model.wall(p, q, 0.0, PARAPET, station.at(at + 9), PLAIN, CONCRETE)
    for side, floor, inner in zip((-1, 1), station.floors, rims):
        cover = station.band(*ROOFED, inner, lambda v, inner=inner, side=side: inner(v) + side * (metro.SIDE_PLATFORM - 0.1))
        y = floor.level + CANOPY
        model.flat(cover, y + 0.16, PLAIN, (112, 116, 122))
        model.day = False
        model.flat(cover, y, CEILING, WHITE, down=True)
        model.day = True
        points = [np.asarray(p) for p in cover.exterior.coords]
        middle = np.asarray(cover.centroid.coords[0])
        for p, q in zip(points, points[1:]):
            model.wall(p, q, y, y + 0.16, (p + q) / 2 * 2 - middle, PLAIN, station.line.rgb)
    model.day = False


# m over the street to the underside of the roof over an entrance, and to its top
COVER = (3.3, 3.62)


def _entrance(model: Model, stair: Stair) -> None:
    """What stands in the street over stairs: a parapet round them and a flat roof with a band in the colour of the line."""
    s0, half = stair.run - stair.open, stair.width / 2
    model.day = True
    for part in (stair.rect(s0 - KERB, s0, KERB), *(stair.strip(s0, stair.run, k * half, k * (half + KERB)) for k in (-1, 1))):
        ring = part.exterior.coords[:-1]
        model.box(ring, 0.0, PARAPET - 0.06, PLAIN, CONCRETE)
        model.box(ring, PARAPET - 0.06, PARAPET, PLAIN, STEEL)
    for s in (s0 - KERB / 2, stair.run - 0.1):
        for k in (-1, 1):
            t = k * (half + KERB / 2)
            model.box(stair.strip(s - 0.08, s + 0.08, t - 0.08, t + 0.08).exterior.coords[:-1], PARAPET, COVER[0], PLAIN, STEEL)
    low, high = COVER
    model.box(stair.rect(s0 - 0.7, stair.run + 0.7, 0.6).exterior.coords[:-1], low, high, PLAIN, WHITE, bottom=True)
    band = stair.rect(s0 - 0.72, stair.run + 0.72, 0.62)
    model.box(band.exterior.coords[:-1], low + 0.1, low + 0.22, GLOW, model.station.line.rgb)
    for k in (-1, 1):
        model.flat(stair.strip(s0, stair.run + 0.3, k * 0.8 - 0.1, k * 0.8 + 0.1), low - 0.01, GLOW, WHITE, down=True)
    model.day = False


# m over the street to the ceiling of Yotsuya's hall and to the top of its walls
HALL_CEILING, HALL_TOP = 3.6, 4.5


def _hall(model: Model) -> None:
    """Yotsuya's gates and the hall behind them, over the end of its platforms."""
    station = model.station
    row, stairs = station.rows[0], [stair for floor in station.floors for stair in floor.up]
    model.flat(station.hall.difference(shapely.union_all([stair.opening for stair in stairs])), PROUD, TILES, (214, 206, 190))
    model.flat(station.hall, HALL_CEILING, CEILING, WHITE, down=True)
    middle = np.asarray(station.hall.centroid.coords[0])
    door = shapely.LineString([row.a, row.b]).buffer(0.02)
    outline = shapely.LineString(station.hall.exterior.coords)
    for part in lines(outline.difference(door)):
        for p, q in zip(part.coords, part.coords[1:]):
            model.wall(p, q, 0.0, HALL_CEILING, middle, WALL, CREAM)
    for stair in stairs:
        parapet(model, stair)
    gates(model, row, 0.0, HALL_CEILING)
    model.day = True
    outer = station.hall.buffer(metro.WALLS, join_style="mitre")
    front = shapely.LineString([row.a, row.b]).buffer(metro.WALLS * 2, cap_style="flat")
    for p, q in zip(outer.exterior.coords, outer.exterior.coords[1:]):
        beyond = (np.asarray(p) + q) / 2 * 2 - middle
        whole = shapely.LineString([p, q])
        for part in lines(whole.difference(front)):
            model.wall(*part.coords, 0.0, HALL_TOP, beyond, PLAIN, CREAM)
        for part in lines(whole.intersection(front)):
            model.wall(*part.coords, HALL_CEILING - 0.3, HALL_TOP, beyond, PLAIN, CREAM)
        a, b = np.asarray(p), np.asarray(q)
        away = (beyond - (a + b) / 2) / np.linalg.norm(beyond - (a + b) / 2) * 0.03
        model.wall(a + away, b + away, HALL_TOP - 0.42, HALL_TOP - 0.14, beyond, GLOW, station.line.rgb)
    for end in (row.a, row.b):
        # the thickness of the wall beside the gates
        model.wall(end, end + row.out * metro.WALLS, 0.0, HALL_CEILING, (row.a + row.b) / 2, PLAIN, CREAM)
    model.flat(front.intersection(outer).difference(station.hall), HALL_CEILING - 0.3, PLAIN, WHITE, down=True)
    model.flat(outer, HALL_TOP, PLAIN, (150, 152, 152))
    model.day = False


def build(station: metro.Station) -> Model:
    """All of the line that is drawn with a station: half of the way to the ones beside it."""
    model, line, stop, (a, b) = Model(station), station.line, station.stop, station.half
    k, every = station.index, line.middles
    s0 = -station.s0 if k == 0 else (every[k - 1] - station.s0) / 2
    s1 = rt.lengths(station.east)[-1] - station.s0 if k == len(every) - 1 else (every[k + 1] - station.s0) / 2
    for track, other in (("east", "west"), ("west", "east")):
        for part in station.drawn(s0, s1):
            _tunnel(model, line.tracks[track], lambda points, track=track: line.heights(track, points), *part, other)
    for floor in station.floors:
        for face in floor.faces:
            if face.track is None:
                rails = lambda points, floor=floor: np.full(len(points), floor.level - FLOOR)  # noqa: E731
                _tunnel(model, station.side_line(face), rails, -a - metro.PAST, b + metro.PAST)
                for end in (-a - metro.PAST, b + metro.PAST) if stop.beside.neighbours else ():
                    t = face.t(end)
                    end_wall(model, end, t - metro.TUBE - 0.3, t + metro.TUBE + 0.3, floor.level - 2, floor.roof, 0.0, TUNNEL, DARK)
    if station.shared:
        # between the mouths of the tunnels, where the room of both tracks ends
        for s in (-a, b)[:1 if stop.kind == "open" else 2]:
            if station.apart(s) > 2 * metro.TUBE:
                low, high = stop.rail - BEDDING, stop.rail + metro.ROOF + 0.01
                end_wall(model, s, metro.TUBE, station.apart(s) - metro.TUBE, low, high, 0.0, TUNNEL, INNER)
        for s in np.arange(-a + 4.0, b - 3.0, 6.0) if stop.kind != "open" else ():
            post = shapely.Point(station.at(s, station.apart(s) / 2)).buffer(0.2, quad_segs=2)
            model.box(post.exterior.coords[:-1], stop.rail - BEDDING, stop.rail + metro.ROOF, PLAIN, GREY)
    for floor in station.floors if stop.kind != "raised" else ():  # that has a module of its own, metro_viaduct.py
        (_platform if floor.faces else _concourse)(model, floor)
    for stair in station.entrances:
        _entrance(model, stair)
    if stop.kind == "open":
        _cutting(model)
        _hall(model)
    for row in station.rows:
        if row.floor is not None:
            floor = station.floors[row.floor]
            gates(model, row, floor.level, floor.roof, None if floor.faces else floor.plan)
        elif row.below:
            _landing(model, row)
    return model


def _landing(model: Model, row: metro.Row) -> None:
    """The gates of Shinjuku, in the wall of a passage of the station that was there before, and the way behind them."""
    station = model.station
    door = station.stop.doors[station.rows.index(row)]
    stair, level = station.floors[0].up[station.rows.index(row)], door.level
    gates(model, row, level, level + 2.9)
    room = metro.landing(door)
    opening = shapely.LineString([row.a, row.b]).buffer(metro.SILL + 0.1)
    model.flat(room, level + 2.5, CEILING, WHITE, down=True)
    model.flat(room, level, TILES, (214, 206, 190))
    middle = np.asarray(room.centroid.coords[0])
    # between that ceiling and the lower one of the passage
    front = [end + row.out * metro.SILL for end in (row.a, row.b)]
    for side in (middle, 2 * front[0] - middle):
        model.wall(*front, level + door.ceiling, level + 2.6, side, PLAIN, WHITE)
    for p, q in zip(room.exterior.coords, room.exterior.coords[1:]):
        for part in lines(shapely.LineString([p, q]).difference(shapely.union(opening, stair.edge(stair.run).buffer(0.1, cap_style="flat")))):
            model.wall(*(np.asarray(c, float) for c in part.coords), level, level + 2.5, middle, WALL, CREAM)
