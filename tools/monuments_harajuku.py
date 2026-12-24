"""Plan side of the models made by hand in Harajuku: where each stands and what it takes up. See handmade.py.

Places and sizes come from the mapped outlines and streets wherever there is one.
"""
import numpy as np
import shapely

from common import near, overture, polygons, primary_name
from handmade import Monument, Site, between_walls

# half the width of the gravel of the main approach, m
APPROACH_HALF = 6.0
# outbuildings of the shrine smaller than this (m2) or narrower than this (m) are left out
SMALL_OUTBUILDING, NARROW_OUTBUILDING = 100.0, 4.0
# points that lie in the mapped buildings of Meiji Shrine: the halls, the south side of the court, its two side gates
HALLS, SOUTH_SIDE, SIDE_GATES = (-100.0, 1480.0), (-93.0, 1622.0), ((-125.0, 1600.0), (-65.0, 1594.0))
# the other buildings in these boxes belong to the shrine too
PRECINCT = (shapely.box(-210, 1440, 235, 1700), shapely.box(95, 1720, 180, 1785), shapely.box(0, 1750, 60, 1765),
            shapely.box(-40, 1870, 0, 1900), shapely.box(95, 2195, 145, 2220))
# and in this one stands the pavilion where hands are rinsed
TEMIZUYA = (-104.0, 1689.0)
# where the old station house stands again: open ground south of the new station, its front to the road
OLD_STATION = (190.8, 2224.0)
# a point in the building of Tokyu Plaza Omotesando, and the crossing that its mirrored entrance faces
OMOKADO, CROSSING = (496.0, 2364.0), (443.0, 2390.0)


def _axis(angle: float) -> np.ndarray:
    """The unit vector at `angle` from east towards south."""
    return np.array((np.cos(angle), np.sin(angle)))


def _turn(u: np.ndarray) -> np.ndarray:
    """A quarter turn clockwise seen from above: the t axis that belongs to the s axis `u`."""
    return np.array((-u[1], u[0]))


class Axes:
    """The axes of a model or a group of them: `s` to the right, `t` to the front."""

    def __init__(self, origin, u):
        self.o = np.asarray(origin, float)
        self.u = np.asarray(u, float) / np.linalg.norm(u)
        self.v = _turn(self.u)

    def world(self, s: float, t: float) -> np.ndarray:
        return self.o + self.u * s + self.v * t

    def rect(self, s0: float, s1: float, t0: float, t1: float):
        return shapely.Polygon([self.world(*p) for p in ((s0, t0), (s0, t1), (s1, t1), (s1, t0))])

    def local(self, geom):
        """`geom` in these axes, as x = s and y = t."""
        return shapely.transform(geom, lambda p: np.column_stack(((p - self.o) @ self.u, (p - self.o) @ self.v)))


def _piece(model: str, at, u, spec: dict, **more) -> Monument:
    """One model at the point `at`, its s axis along `u`."""
    x, z = float(at[0]), float(at[1])
    spec = {**spec, "model": model, "x": round(x, 2), "z": round(z, 2), "axis": [round(float(c), 5) for c in u]}
    return Monument(model, x, z, spec, **more)


def _box(geom) -> tuple[np.ndarray, np.ndarray, float, float]:
    """Centre, long axis, length and width of the rectangle round a mapped outline."""
    corners = np.asarray(shapely.oriented_envelope(geom).exterior.coords)[:4]
    a, b = corners[1] - corners[0], corners[2] - corners[1]
    if np.linalg.norm(b) > np.linalg.norm(a):
        a, b = b, a
    return corners.mean(axis=0), a / np.linalg.norm(a), float(np.linalg.norm(a)), float(np.linalg.norm(b))


def _mapped(name: str):
    """The outline mapped under `name`."""
    return next(r["geom"] for r in overture("building") if primary_name(r) == name)


def _street(name: str):
    """Every stretch of the street `name`, as one geometry. Its level is not asked: the main approach is mapped as
    lying below the forest."""
    return shapely.line_merge(shapely.union_all([r["geom"] for r in overture("segment") if primary_name(r) == name]))


def _on(line, point) -> tuple[np.ndarray, np.ndarray]:
    """The point of a line nearest to `point`, and the direction of the line there."""
    part = min(shapely.get_parts(line), key=lambda p: p.distance(shapely.Point(point)))
    s = part.project(shapely.Point(point))
    a, b = part.interpolate(max(s - 3.0, 0.0)), part.interpolate(min(s + 3.0, part.length))
    u = np.array((b.x - a.x, b.y - a.y))
    return np.array(part.interpolate(s).coords[0]), u / np.linalg.norm(u)


def _solid_at(site: Site, point):
    """The building that stands at `point`."""
    return next(s for s in site.solids if s["geom"].contains(shapely.Point(point)))


# ---- torii and barrels


def _torii(at, u, height: float, span: float, length: float, thick: float) -> Monument:
    """A torii at `at` across the way, its posts `span` apart and its top lintel `length` long."""
    axes = Axes(at, u)
    half = thick * 0.75
    posts = [(axes.rect(k * span / 2 - half, k * span / 2 + half, -half, half), height - 1.5) for k in (1, -1)]
    spec = {"height": height, "span": span, "length": round(length, 2), "thick": thick}
    return _piece("meiji_torii", at, axes.u, spec, solids=posts,
                  clear=axes.rect(-length / 2 - 2, length / 2 + 2, -9, 9))


def approaches() -> list[Monument]:
    """The three torii between the station and the court, and the two racks of barrels."""
    out = []
    # the great torii is mapped as it stands, across the main approach
    centre, u, length, _ = _box(_mapped("大鳥居"))
    out.append(_torii(centre, u, 12.0, 9.1, length, 1.2))
    south = _street("南参道")
    at, along = _on(south, (122.0, 2196.0))
    out.append(_torii(at, _turn(along) * np.sign(-_turn(along)[0]), 10.0, 7.6, 14.0, 1.0))
    main = _street("正参道")
    at, along = _on(main, (-86.0, 1699.0))
    out.append(_torii(at, _turn(along) * np.sign(_turn(along)[0]), 9.0, 7.0, 12.6, 0.9))
    out[0].paved = main.buffer(APPROACH_HALF, quad_segs=2)
    racks = []
    for name, kind in (("奉献酒樽", "sake"), ("奉献葡萄酒樽", "wine")):
        centre, long, length, _ = _box(_mapped(name))
        normal = _turn(long)
        if normal @ (_on(south, centre)[0] - centre) < 0:
            normal = -normal
        axes = Axes(centre, -_turn(normal))
        rack = axes.rect(-length / 2, length / 2, -1.0, 1.0)
        out.append(_piece("meiji_barrels", centre, axes.u, {"length": round(length, 2), "kind": kind},
                          solids=[(rack, 3.4)], clear=rack.buffer(3.0)))
        racks.append(rack)
    # gravel from rack to rack
    out[-1].paved = shapely.union_all(racks).convex_hull
    return out


# ---- the shrine


def _shrine_axes(halls, south_side) -> Axes:
    """The axes the shrine is built on, t towards the south, with the middle of its south gate as origin."""
    edges = np.concatenate([np.diff(np.asarray(g.exterior.coords), axis=0) for g in (halls, south_side)])
    angle = np.arctan2(edges[:, 1], edges[:, 0])
    # the direction most of the walls run in, or square to
    theta = float(np.angle(np.sum((edges**2).sum(axis=1) * np.exp(4j * angle)))) / 4
    rough = Axes(south_side.centroid.coords[0], _axis(theta))
    s0, _, s1, _ = rough.local(south_side).bounds
    middle = (s0 + s1) / 2
    _, t0, _, t1 = rough.local(south_side).intersection(shapely.box(middle - 8, -60, middle + 8, 60)).bounds
    return Axes(rough.world(middle, (t0 + t1) / 2), rough.u)


def _extent(local, s0: float, s1: float, t0: float = -300.0, t1: float = 100.0) -> tuple:
    """The bounds of the part of `local` that lies in the box [s0, s1] x [t0, t1]."""
    return local.intersection(shapely.box(s0, t0, s1, t1)).bounds


def meiji_shrine(site: Site) -> list[Monument]:
    """The gates and corridors round the court, the halls behind it, the camphor trees and lanterns."""
    mapped = [_solid_at(site, p)["geom"] for p in (HALLS, SOUTH_SIDE, *SIDE_GATES)]
    halls, south_side = mapped[:2]
    axes = _shrine_axes(halls, south_side)
    local = axes.local(halls)
    south = axes.local(south_side)
    gates = [axes.local(g).bounds for g in mapped[2:]]  # west, east

    west, _, east, outer = south.bounds
    court_west = _extent(south, west, 0, -16, -10)[2]
    court_east = _extent(south, 0, east, -16, -10)[0]
    court_south = _extent(south, 18, 24)[1]
    court_north = _extent(local, 18, 24, -62, 0)[3]
    gate_s0, gate_t0, gate_s1, gate_t1 = _extent(south, -8, 8)
    _, wing_t0, _, wing_t1 = _extent(south, 9, 15)
    wing = 17.0
    front = _extent(local, -9, 9)[3]  # of the worship hall
    hall_s0, _, hall_s1, _ = _extent(local, -16, 16, front - 0.6, front - 0.4)
    # along the middle line: the worship hall, the inner court behind it, then the sanctuary
    spine = sorted(shapely.get_parts(local.intersection(shapely.LineString([(0.3, -200), (0.3, 0)]))),
                   key=lambda p: -p.bounds[3])
    back, sanctuary = spine[0].bounds[1], spine[1].bounds[1]
    t_axis = axes.u, axes.v

    def rect_piece(model: str, s0, s1, t0, t1, spec: dict, along_t: bool = False, **more) -> Monument:
        """A model over the rectangle [s0, s1] x [t0, t1] of the shrine, its own s along the shrine's t if asked."""
        w, d = (t1 - t0, s1 - s0) if along_t else (s1 - s0, t1 - t0)
        return _piece(model, axes.world((s0 + s1) / 2, (t0 + t1) / 2), t_axis[along_t],
                      {"w": round(w, 2), "d": round(d, 2), **spec}, **more)

    def corridor(s0, s1, t0, t1, court: int, ends=(False, False), reach=(0.0, 0.0), along_t: bool = False,
                 inside: bool = False, far: bool = False) -> Monument:
        spec = {"court": court, "ends": ends, "reach": reach, "inside": inside, "far": far}
        return rect_piece("meiji_corridor", s0, s1, t0, t1, spec, along_t, solids=[(axes.rect(s0, s1, t0, t1), 6.0)])

    out = []
    # the south side of the court: the great gate, its two wings and the corridors to the corners
    passage = 5.6
    out.append(rect_piece("meiji_south_gate", gate_s0, gate_s1, gate_t0, gate_t1, {"passage": passage}))
    middle = (gate_s0 + gate_s1) / 2
    for s0, s1 in ((gate_s0, middle - passage / 2), (middle + passage / 2, gate_s1)):
        out[-1].solids.append((axes.rect(s0, s1, gate_t0 + 0.5, gate_t1 - 0.5), 11.0))
    for side in (-1, 1):
        inner, far = sorted((side * gate_s1, side * wing), key=abs)
        out.append(corridor(*sorted((inner, far)), wing_t0, wing_t1, -1))
        edge = court_west if side < 0 else court_east
        out.append(corridor(*sorted((side * wing, edge)), court_south, outer, -1,
                            reach=(3.6, 0.0) if side < 0 else (0.0, 3.6)))
    # the two sides: from the corner to the side gate, and from the side gate to the halls
    for (gs0, gt0, gs1, gt1), s0, s1, court in ((gates[0], west, court_west, -1), (gates[1], court_east, east, 1)):
        out.append(corridor(s0, s1, gt1, outer, court, (True, True), along_t=True, inside=True))
        out.append(corridor(s0, s1, court_north - 0.5, gt0, court, (False, True), along_t=True, inside=True))
        out.append(rect_piece("meiji_side_gate", gs0, gs1, gt0, gt1, {"passage": 4.6}, along_t=True))
        middle = (gt0 + gt1) / 2
        out[-1].solids += [(axes.rect(gs0, gs1, a, b), 8.0) for a, b in ((gt0, middle - 2.3), (middle + 2.3, gt1))]

    # the halls across the north side of the court, and behind them
    out.append(rect_piece("meiji_haiden", hall_s0, hall_s1, back, front, {}))
    for side in (-1, 1):
        inner, far = side * (hall_s1 - 0.2), court_west - 2 if side < 0 else court_east + 2
        out.append(corridor(*sorted((inner, far)), court_north - 10, court_north, 1, inside=True))
    out.append(rect_piece("meiji_honden", -7.6, 7.6, sanctuary, sanctuary + 15.0, {"eave": 6.6, "ridge": 12.4}))
    # the inner buildings, as the mapped plan lays them out
    for s0, s1, t0, t1, eave, ridge in ((-9.5, 10.5, -97, -84, 5.0, 9.6), (-44, -26, -84, -49, 4.6, 9.4),
                                        (-38, -12, -104, -84, 4.4, 8.4), (13, 39, -96, -82, 4.4, 8.0),
                                        (25.5, 43.8, -70, -57.5, 4.6, 8.4)):
        out.append(rect_piece("meiji_hall", s0, s1, t0, t1, {"eave": eave, "ridge": ridge},
                              solids=[(axes.rect(s0, s1, t0, t1), ridge)]))
    out.append(corridor(-33, 33.6, -143.8, -136.2, 1, far=True))
    for s0, s1 in ((-33, -27), (27.3, 33.6)):
        out.append(corridor(s0, s1, -136.2, -105, 1, along_t=True, far=True))

    # in the court: the two camphor trees on the left as one faces the hall, and lanterns
    trunks = [(court_west + 7.6, court_north + 21.0), (court_west + 15.0, court_north + 18.5)]
    centre = np.mean(trunks, axis=0)
    out.append(_piece("meiji_camphors", axes.world(*centre), axes.u,
                      {"trunks": [np.round(np.subtract(p, centre), 2).tolist() for p in trunks]},
                      solids=[(axes.rect(s - 1.55, s + 1.55, t - 1.55, t + 1.55), 5.0) for s, t in trunks]))
    for s, t in ((-8.6, front + 3.0), (8.6, front + 3.0), (-9.6, gate_t1 + 3.0), (9.6, gate_t1 + 3.0)):
        out.append(_piece("meiji_standing_lantern", axes.world(s, t), axes.u, {},
                          solids=[(axes.rect(s - 0.6, s + 0.6, t - 0.6, t + 0.6), 3.2)]))

    # the halls and everything behind them are closed to the player; the court and the plaza in front are gravel
    out[0].solids.append((shapely.Polygon(halls.exterior), 11.0))
    out[0].solids += [(part, 5.0) for part in shapely.get_parts(south_side.difference(
        axes.rect(-wing, wing, gate_t0 - 1, gate_t1 + 1)))]
    built = shapely.union_all(mapped)
    court = axes.rect(court_west, court_east, court_north - 5, court_south)
    way = axes.rect(-passage / 2, passage / 2, court_south - 6, gate_t1 + 8)
    plaza = shapely.box(-115.0, 1640.0, -58.0, 1700.0)
    others, gone = _outbuildings(site, mapped)
    out[0].replaces = shapely.union_all([built.buffer(0.4, join_style="mitre"), *gone])
    out[0].paved = shapely.union_all([court, way, plaza])
    out[0].clear = shapely.union_all([built.buffer(5.0), court, way, plaza.buffer(2.0)])
    return out + others


def _outbuildings(site: Site, taken: list) -> tuple[list[Monument], list]:
    """The shrine's other buildings, which would otherwise be office blocks: a copper-roofed hall on each larger one.
    The small and narrow ones are mostly trees that were measured as buildings, and go: returns the halls and the
    ground of those."""
    out, gone = [], []
    taken = shapely.union_all(taken)
    for solid in site.solids:
        geom = solid["geom"]
        if not solid["collide"] or geom.intersects(taken) or not any(box.contains(geom.centroid) for box in PRECINCT):
            continue
        pavilion = geom.distance(shapely.Point(TEMIZUYA)) < 3
        centre, long, length, width = _box(geom)
        if (geom.area < SMALL_OUTBUILDING or width < NARROW_OUTBUILDING) and not pavilion:
            gone.append(geom.buffer(0.3))
            continue
        axes = Axes(centre, long * (np.sign(long[0]) or 1.0))
        if pavilion:
            model, spec = "meiji_temizuya", {}
        else:
            eave = float(np.clip(solid["y1"] * 0.45, 3.4, 6.2))
            ridge = eave + float(np.clip(width * 0.28, 2.0, 6.5))
            model, spec = "meiji_hall", {"eave": round(eave, 2), "ridge": round(ridge, 2)}
        plan = axes.rect(-length / 2, length / 2, -width / 2, width / 2)
        out.append(_piece(model, centre, axes.u, {"w": round(length, 2), "d": round(width, 2), **spec},
                          solids=[(plan, spec.get("ridge", 5.0))], replaces=geom.buffer(0.3), clear=plan.buffer(2.0)))
    return out, gone


# ---- the gymnasiums

# points in the mapped roofs of the two Yoyogi National Gymnasiums
FIRST_GYM, SECOND_GYM = (-31.0, 2480.0), (-169.0, 2613.0)
# how far inside the rim the stands begin, m
STANDS = 4.5


def _ribs(points: np.ndarray, count: int) -> np.ndarray:
    """`count` points evenly along a polyline."""
    along = np.concatenate(([0.0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))))
    at = np.linspace(0.0, along[-1], count)
    return np.column_stack([np.interp(at, along, points[:, k]) for k in (0, 1)])


def _inside(rim: np.ndarray, depth: np.ndarray) -> np.ndarray:
    """The foot of the stands: every rib `depth` to the right of a rim that runs clockwise seen from above."""
    d = np.gradient(rim, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    return rim + np.column_stack((-d[:, 1], d[:, 0])) * depth[:, None]


def _crescent(ring: np.ndarray) -> np.ndarray:
    """The rim of the half of the first gymnasium that lies at -t: from the tip of its tail, at -s, to the notch at
    the far mast. `ring` is the mapped outline in the roof's axes."""
    if np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1]) < 0:
        ring = ring[::-1]  # the outline is to run clockwise seen from above, which is a positive area in (s, t)
    ring = np.roll(ring, -int(np.argmin(np.where(ring[:, 1] < 0, ring[:, 0], np.inf))), axis=0)
    end = next(i for i, (s, t) in enumerate(ring) if s > 30 and t > -1.0)
    return np.asarray(shapely.LineString(ring[: end + 1]).simplify(1.5).coords)


def first_gymnasium(site: Site) -> Monument:
    """The First Gymnasium, its axis, masts and two crescents taken from the mapped outline."""
    outline = _solid_at(site, FIRST_GYM)["geom"]
    ring = np.asarray(outline.exterior.coords)[:-1]
    # the tips of the two tails give the long axis
    hull = np.asarray(outline.convex_hull.exterior.coords)[:-1]
    span = np.linalg.norm(hull[:, None] - hull[None], axis=2)
    a, b = (hull[i] for i in np.unravel_index(span.argmax(), span.shape))
    tips = [ring[np.linalg.norm(ring - end, axis=1) < 9].mean(axis=0) for end in sorted((a, b), key=lambda p: p[0])]
    axes = Axes((tips[0] + tips[1]) / 2, tips[1] - tips[0])
    local = np.column_stack(((ring - axes.o) @ axes.u, (ring - axes.o) @ axes.v))
    halves, notches = [], []
    for turn in (1, -1):
        rim = _crescent(local * turn)
        notches.append(rim[-1, 0])
        rim = _ribs(rim, 32)
        foot = _inside(rim, np.clip(np.abs(rim[:, 1]) - 1.2, 0.2, STANDS))
        halves.append({"rim": rim.round(2).tolist(), "foot": foot.round(2).tolist()})
    mast = round(float(min(notches) - 1.2), 2)  # the masts stand in the notches of the outline, about 126 m apart
    for half in halves:
        half["glass"] = [[round(half["rim"][0][0] + 7.0, 2), 1.4], [-mast, 2.6]]
    foot = [turn * np.asarray(half["foot"]) for turn, half in zip((1, -1), halves)]
    plan = shapely.make_valid(shapely.Polygon([axes.world(*p) for p in np.concatenate(foot)]))
    ends = [axes.rect(*sorted((turn * half["rim"][0][0], turn * (half["rim"][0][0] + 7.0))), -3.4, 3.4)
            for turn, half in zip((1, -1), halves)]  # the anchor blocks of the two main cables
    # the lobbies between the glass walls and the stands, and the masts
    lobbies = [shapely.MultiPoint([axes.world(turn * s, turn * t) for s, t in half["glass"]]
                                  + [axes.world(*p) for p in (own[0], other[-1])]).convex_hull
               for turn, half, own, other in zip((1, -1), halves, foot, foot[::-1])]
    masts = [axes.rect(s - 4.0, s + 4.0, -3.0, 3.0) for s in (-mast, mast)]
    solids = [(part, 12.0) for part in polygons(shapely.union_all([plan, *ends, *lobbies, *masts]), 4.0)]
    return _piece("yoyogi_first", axes.o, axes.u, {"halves": halves, "mast": mast}, solids=solids,
                  replaces=outline.buffer(0.4), clear=outline.buffer(6.0))


def second_gymnasium(site: Site) -> Monument:
    """The Second Gymnasium, round its mast and out to the tip of its tail, from the mapped outline."""
    outline = _solid_at(site, SECOND_GYM)["geom"]
    ring = np.asarray(shapely.orient_polygons(outline, exterior_cw=False).exterior.coords)[:-1]
    centre = np.array(outline.centroid.coords[0])
    # the tail's tip is the corner farthest from the middle
    tip = int(np.argmax(np.linalg.norm(ring - centre, axis=1)))
    axes = Axes(centre, ring[tip] - centre)
    ring = np.roll(np.column_stack(((ring - axes.o) @ axes.u, (ring - axes.o) @ axes.v)), -tip, axis=0)
    # once round the rim, clockwise seen from above, from the tip to the notch where the outline turns back to it
    if ring[5, 1] < ring[0, 1]:
        ring = np.roll(ring[::-1], 1, axis=0)
    far = int(np.argmin(ring[:, 0]))
    notch = next(i for i in range(far, len(ring)) if ring[i, 0] > 24.0 and abs(ring[i, 1]) < 9.0)
    rim = _ribs(np.asarray(shapely.LineString(ring[: notch + 1]).simplify(0.8).coords), 28)
    foot = _inside(rim, np.clip(np.linspace(0.0, 30.0, len(rim)), 0.3, STANDS - 1.0))
    plan = shapely.make_valid(shapely.Polygon([axes.world(*p) for p in foot]))
    tip_s, tip_t = rim[0]
    block = axes.rect(tip_s - 3.0, tip_s + 1.0, tip_t - 2.2, tip_t + 2.2)  # that the main cable is anchored in
    # where the stands run out in a point, the glass wall goes on to it by itself
    wall = shapely.LineString([axes.world(*foot[0]), axes.world(*foot[-1])]).buffer(0.4)
    solids = [(part, 9.0) for part in polygons(shapely.union_all([plan, block, wall]), 4.0)]
    return _piece("yoyogi_second", axes.o, axes.u,
                  {"rim": rim.round(2).tolist(), "foot": foot.round(2).tolist(), "mast": [5.0, 0.0]},
                  solids=solids, replaces=outline.buffer(0.4), clear=outline.buffer(5.0))


# ---- the town


def takeshita_arches(site: Site) -> list[Monument]:
    """An arch of balloons over each end of Takeshita Street, its front to the way one comes in."""
    line = _street("竹下通り")
    walls = shapely.union_all(near([s["geom"] for s in site.solids], line, 12.0))
    out = []
    for along, end in ((22.0, -1.0), (line.length - 15.0, 1.0)):
        a, at, b = (np.array(line.interpolate(along + d).coords[0]) for d in (-3.0, 0.0, 3.0))
        way = (b - a) / np.linalg.norm(b - a)
        at, reach = between_walls(walls, at, way, 12.0)
        half = round(sum(reach) / 2 - 0.45, 2)
        front = end * way
        axes = Axes(at, (front[1], -front[0]))
        signs = []
        for n in (axes.v, -axes.v):
            x, z = (round(float(c), 2) for c in at + n * 0.22)
            for text, y, w, h, c in (("TAKESHITA STREET", 5.0, round(2 * half - 1.0, 2), 0.9, 6),
                                     ("竹下通り", 6.15, 3.0, 0.8, 1)):
                signs.append({"t": text, "x": x, "y": y, "z": z, "nx": round(float(n[0]), 3),
                              "nz": round(float(n[1]), 3), "w": w, "h": h, "v": 0, "c": c})
        posts = [(axes.rect(k * half - 0.3, k * half + 0.3, -0.3, 0.3), 6.4) for k in (-1.0, 1.0)]
        out.append(_piece("takeshita_arch", at, axes.u, {"half": half}, solids=posts,
                          clear=axes.rect(-half - 0.5, half + 0.5, -2.5, 2.5), signs=signs))
    return out


def old_station() -> Monument:
    """The half-timbered station house of 1924, facing east over the road."""
    axes = Axes(OLD_STATION, (0.0, -1.0))
    w, d = 16.0, 7.6
    body = axes.rect(-w / 2, w / 2, -d / 2, d / 2)
    x, z = (round(float(c), 2) for c in axes.world(0.0, d / 2 + 0.14))
    board = {"t": "原宿駅", "x": x, "y": 3.45, "z": z, "nx": 1.0, "nz": 0.0, "w": 2.8, "h": 0.65, "v": 0, "c": 7}
    return _piece("harajuku_old_station", OLD_STATION, axes.u, {"w": w, "d": d}, solids=[(body, 7.0)],
                  clear=body.buffer(2.0), signs=[board])


def omokado(site: Site) -> Monument:
    """The mouth of mirrors in the wall of Tokyu Plaza that faces the crossing, and the trees on its roof."""
    solid = max((s for s in site.solids if s["geom"].distance(shapely.Point(OMOKADO)) < 1.0),
                key=lambda s: s["geom"].area)
    ring = np.asarray(shapely.geometry.polygon.orient(solid["geom"], 1.0).exterior.coords)
    to_crossing = np.subtract(CROSSING, OMOKADO) / np.linalg.norm(np.subtract(CROSSING, OMOKADO))

    def facing(edge) -> float:
        """How long the wall is, as seen from the crossing."""
        a, b = edge
        return float(np.array((b[1] - a[1], a[0] - b[0])) @ to_crossing)

    a, b = max(zip(ring[:-1], ring[1:]), key=facing)
    along = (b - a) / np.linalg.norm(b - a)
    outward = np.array((along[1], -along[0]))
    axes = Axes((a + b) / 2, (outward[1], -outward[0]))
    garden = solid["geom"].buffer(-2.5)
    edge = max(polygons(garden), key=lambda p: p.area).exterior
    trees = [axes.local(edge.interpolate(k)).coords[0] for k in np.arange(0.0, edge.length, 13.0)]
    spec = {"w": round(min(float(np.linalg.norm(b - a)) - 2.0, 11.0), 2), "roof": solid["y1"],
            "trees": [[round(float(c), 2) for c in p] for p in trees]}
    return _piece("omokado_mouth", axes.o, axes.u, spec, clear=axes.rect(-6.0, 6.0, 0.0, 4.0))


def plan(site: Site) -> list[Monument]:
    """Every model of Harajuku."""
    return [*approaches(), *meiji_shrine(site), first_gymnasium(site), second_gymnasium(site), *takeshita_arches(site),
            old_station(), omokado(site)]
