"""Relief on the flat building walls: canopies, balconies, ledges, posts and the small things fixed to them.

It lines up with what src/facade.ts paints: a raised face gets the wall's own distance and height as uv0, so the shader
draws its pier, signboard or rail on it. collision.json knows nothing about relief, so nothing stands out more than THIN
below head height, and every piece keeps clear of the neighbouring buildings and of the signs.
"""
import math

import numpy as np
import shapely

from common import APARTMENT, GLASS, HOME, HOUSE, LIT, OFFICE, PLAIN, ROOF, SHOP, rng
from landmarks import snap, uv1
from meshes import Mesh, linear
from districts import BAR_ALLEYS, HOT, NIGHTLIFE
from streets import DECK_TOP, DECK_UNDER

THIN = 0.12
# a thin detail stands this far off its backing: compress.mjs rounds positions to steps of up to 3.1 cm
PROUD = 0.035
# the camera takes a face that looks down between these heights for a low ceiling (addCover in src/scene.ts)
CEILING = (3.96, 5.54)

CANOPIES = [(38, 40, 46), (212, 210, 202), (126, 130, 138), (112, 80, 54), (148, 36, 34), (40, 90, 68)]
AWNINGS = [(184, 42, 40), (34, 112, 76), (36, 60, 112), (228, 212, 176), (218, 112, 40), (124, 30, 52)]
TILES = [(74, 78, 88), (60, 62, 68), (86, 56, 40), (68, 108, 94)]
BILLBOARD = [(214, 40, 44), (24, 110, 190), (244, 186, 30), (30, 150, 96), (226, 60, 130), (232, 228, 214)]


def wall_runs(ring: list):
    """(a, b, u0, u1) for every edge of a ring. The wall distance restarts at sharp corners, so windows stay whole."""
    pts = np.asarray(ring)
    edges = np.roll(pts, -1, axis=0) - pts
    lengths = np.linalg.norm(edges, axis=1)
    units = edges / np.maximum(lengths, 1e-6)[:, None]
    u = 0.0
    for i in range(len(ring)):
        if i and units[i] @ units[i - 1] < 0.82:
            u = 0.0
        u1 = u + snap(float(lengths[i]))
        yield ring[i], ring[(i + 1) % len(ring)], u, u1
        u = u1


class Wall:
    """One wall of a footprint: `s` runs along it in metres, `out` away from it."""

    def __init__(self, a, b, u0: float, u1: float):
        self.a = np.asarray(a, float)
        d = np.asarray(b, float) - self.a
        self.length = float(np.linalg.norm(d))
        self.u = d / max(self.length, 1e-6)
        self.n = np.array((-self.u[1], self.u[0]))
        self.u0 = u0
        self.scale = (u1 - u0) / max(self.length, 1e-6)
        self.walk = math.inf  # distance to where people walk in front of it

    def at(self, s: float, out: float = 0.0):
        return self.a + self.u * s + self.n * out

    def uv(self, p) -> float:
        """The painted wall distance in front of which the point p stands."""
        return self.u0 + float((p - self.a) @ self.u) * self.scale

    def painted(self, width: float, start: float, end: float):
        """(s0, s1) of each stretch the shader paints at u in [k * width + start, k * width + end]."""
        if self.scale <= 0:
            return
        last = int((self.u0 + self.length * self.scale - end) // width)
        for k in range(math.ceil((self.u0 - start) / width), last + 1):
            yield (k * width + start - self.u0) / self.scale, (k * width + end - self.u0) / self.scale


class _Layer:
    """Things relief must not run into, given as (polygon, bottom, top)."""

    def __init__(self, things: list):
        self.geoms = [g for g, _, _ in things]
        self.heights = [(lo, hi) for _, lo, hi in things]
        self.tree = shapely.STRtree(self.geoms)

    def touches(self, plan, y0: float, y1: float) -> bool:
        return any(y0 < self.heights[i][1] and self.heights[i][0] < y1 and plan.intersection(self.geoms[i]).area > 1e-4
                   for i in self.tree.query(plan, predicate="intersects"))

    def spans(self, wall: Wall, near: float, far: float, y0: float, y1: float, margin: float) -> list:
        """The stretches of a wall that something stands in front of, between `near` and `far` out from it, or that are
        within `margin` of one: that may stand just past an end."""
        start, end = -margin, wall.length + margin
        strip = shapely.Polygon([wall.at(start, near), wall.at(end, near), wall.at(end, far), wall.at(start, far)])
        out = []
        for i in self.tree.query(strip, predicate="intersects"):
            lo, hi = self.heights[i]
            if y0 < hi and lo < y1:
                part = strip.intersection(self.geoms[i])
                if part.area > 1e-4:
                    s = (shapely.get_coordinates(part) - wall.a) @ wall.u
                    out.append((float(s.min()) - margin, float(s.max()) + margin))
        return out


def _sign_plan(sign: dict):
    """The ground plan of a sign, as src/signs.ts draws it."""
    n = np.array((sign["nx"], sign["nz"]))
    c = np.array((sign["x"], sign["z"]))
    if sign["v"]:
        ends, half = [c - n * sign["w"] / 2, c + n * sign["w"] / 2], 0.1
    else:
        t = np.array((-n[1], n[0])) * sign["w"] / 2
        ends, half = [c + n * 0.08 - t, c + n * 0.08 + t], 0.06
    return shapely.LineString(ends).buffer(half, cap_style="flat")


def _shopfront(ends: list):
    """The ground before an opening of a store, `ends` from left to right seen from outside."""
    p, q = np.asarray(ends)
    u = (q - p) / np.linalg.norm(q - p)
    n = np.array((-u[1], u[0]))
    return shapely.Polygon([p - u * 0.05 - n * 0.2, q + u * 0.05 - n * 0.2, q + u * 0.05 + n * 0.7,
                            p - u * 0.05 + n * 0.7])


class Town:
    """What relief has to keep clear of, and where people walk."""

    def __init__(self, city: dict, world: dict):
        solids = [(shapely.Polygon(r["r"][0], r["r"][1:]), r["y0"], r["y1"] + 0.9) for r in city["buildings"]]
        solids += [(shapely.Polygon(d["r"][0], d["r"][1:]), DECK_UNDER, DECK_TOP + 1.1) for d in city["deck"]]
        self.solids = _Layer(solids)
        self.signs = _Layer([(_sign_plan(s), s["y"] - s["h"] / 2, s["y"] + s["h"] / 2) for s in world["signs"]])
        props = {kind: np.reshape(world["props"][kind], (-1, 3)) for kind in ("lamp", "tree")}
        poles = [(shapely.Point(x, z).buffer(0.15), 0.0, 6.5) for x, z, _ in props["lamp"]]
        poles += [(shapely.Point(x, z).buffer(0.2 * scale), 0.0, 4.0 * scale) for x, z, scale in props["tree"]]
        self.poles = _Layer(poles)
        # a store's front and name stay bare, canopies included
        self.shops = _Layer([(_shopfront(ends), 0.0, clear)
                             for r in city["buildings"] for *ends, clear in r["open"]])
        lines = world["walks"] + [s["points"] for s in world["streets"]]
        self.walks = shapely.STRtree([shapely.LineString(np.reshape(w, (-1, 2))) for w in lines])
        self.alleys = shapely.union_all(BAR_ALLEYS)
        self.busy = shapely.union_all([shapely.box(*box) for box in [b for b, _ in HOT] + NIGHTLIFE])

    def walls(self, ring: list) -> list[Wall]:
        walls = [Wall(*run) for run in wall_runs(ring)]
        probes = shapely.points([w.at(w.length / 2, 2.0) for w in walls])
        (which, _), distance = self.walks.query_nearest(probes, all_matches=False, return_distance=True)
        for i, d in zip(which, distance):
            walls[i].walk = float(d)
        return walls

    def free(self, wall: Wall, y0: float, y1: float, out: float) -> list:
        """The stretches (s0, s1) of a wall where relief `out` deep between the heights y0 and y1 fits."""
        # a neighbour or the far side of an alley stays well clear of anything that stands out far enough to notice
        reach = out * 2 + 0.3 if out > THIN else out + 0.05
        blocked = self.solids.spans(wall, 0.03, reach, y0, y1, 0.05)
        # the deeper the relief, the more of a sign it hides from a viewer off to the side
        blocked += self.signs.spans(wall, 0.0, out + 0.01, y0, y1, max(0.08, out))
        blocked += self.poles.spans(wall, 0.0, out + 0.01, y0, y1, 0.05)
        blocked += self.shops.spans(wall, 0.0, out + 0.01, y0, y1, 0.0)
        free, s = [], 0.0
        for lo, hi in sorted(blocked):
            if lo > s:
                free.append((s, min(lo, wall.length)))
            s = max(s, hi)
        if s < wall.length:
            free.append((s, wall.length))
        return [(a, b) for a, b in free if b > a]

    def fits(self, wall: Wall, s0: float, s1: float, y0: float, y1: float, out: float) -> bool:
        return any(a <= s0 + 1e-3 and s1 <= b + 1e-3 for a, b in self.free(wall, y0, y1, out))

    def covered(self, wall: Wall, s0: float, s1: float, y0: float, y1: float) -> bool:
        """True if a flat sign hangs in front of the stretch: a board behind it would peek out as a crooked frame."""
        return any(a < s1 and s0 < b for a, b in self.signs.spans(wall, 0.0, 0.35, y0, y1, 0.0))


def skin(style: int, key: str, u: float | None = None) -> tuple:
    """How a relief face is painted: TEXCOORD_1, and a fixed TEXCOORD_0.x where the wall distance does not matter.

    Lit trim takes its glow from it. Plain and roof faces get the middle of a plain panel, which also packs smaller."""
    return uv1(style, key, 4.0), 1.75 if u is None and style in (PLAIN, ROOF) else u


def _face(mesh: Mesh, wall: Wall, pts: list, tint, paint: tuple) -> None:
    """One polygon of ((x, z), y) points."""
    facade, u = paint
    mesh.face([(float(p[0]), y, float(p[1])) for p, y in pts], tint,
              [(u if u is not None else round(wall.uv(p) * 16) / 16, y) for p, y in pts], [facade] * len(pts))


def sweep(mesh: Mesh, wall: Wall, s0: float, s1: float, profile: list, tint, face: tuple, under: tuple | None = None,
          mitres=(None, None), closed: bool = False) -> None:
    """Run a cross-section along a wall from s0 to s1.

    `profile` lists (out, height) from the wall and back to it, counter-clockwise with `out` drawn to the right; the
    side against the wall is left open unless `closed`. A mitre vector carries an end round a corner, None cuts it off
    with a cap. Faces that look down are painted with `under`.
    """
    def point(end: int, out: float):
        s = (s0, s1)[end]
        return wall.at(s, out) if mitres[end] is None else wall.at(s) + mitres[end] * out

    for (o0, y0), (o1, y1) in zip(profile, profile[1:] + profile[:closed]):
        if o1 > o0 and max(y0, y1) <= 0.0:
            continue  # flat on the ground
        pts = [(point(0, o0), y0), (point(1, o0), y0), (point(1, o1), y1), (point(0, o1), y1)]
        _face(mesh, wall, pts, tint, under if under and o1 > o0 else face)
    for end, cap in ((0, profile), (1, profile[::-1])):
        if mitres[end] is None:
            _face(mesh, wall, [(point(end, o), y) for o, y in cap], tint, face)


def block(mesh: Mesh, wall: Wall, s0: float, s1: float, out: float, y0: float, y1: float, tint, face: tuple,
          under: tuple | None = None, back: float | None = None) -> None:
    """A box standing out from a wall, or one free of it (on a roof) that runs from `back` to `out`."""
    free = back is not None
    sweep(mesh, wall, s0, s1, [(back or 0, y0), (out, y0), (out, y1), (back or 0, y1)], tint, face, under, closed=free)


def post(mesh: Mesh, wall: Wall, s0: float, s1: float, out: float, y0: float, y1: float, tint, face: tuple,
         back: float = 0.0) -> None:
    """A thin upright: a front and two sides, its ends left to the ground, the roof or to what is above."""
    for (sa, oa), (sb, ob) in (((s0, back), (s0, out)), ((s0, out), (s1, out)), ((s1, out), (s1, back))):
        a, b = wall.at(sa, oa), wall.at(sb, ob)
        _face(mesh, wall, [(a, y0), (b, y0), (b, y1), (a, y1)], tint, face)


def shades(profile: list) -> bool:
    """True if a side of the cross-section looks down where the camera would take it for a low ceiling."""
    return any(o1 > o0 and min(y0, y1) > CEILING[0] and max(y0, y1) < CEILING[1]
               for (o0, y0), (o1, y1) in zip(profile, profile[1:]))


def _mitre(town: Town, before: Wall, after: Wall, y0: float, y1: float, out: float):
    """The way out from the corner between two walls, or None where it is too sharp to turn or something is there."""
    d = float(before.n @ after.n)
    if d <= -0.3 or min(before.length, after.length) < 2 * out:
        return None
    way = (before.n + after.n) / (1 + d)
    corner = after.a
    wedge = shapely.Polygon([corner, corner + before.n * out, corner + way * out, corner + after.n * out])
    layers = (town.signs, town.solids, town.poles, town.shops)
    taken = wedge.area > 1e-4 and any(layer.touches(wedge, y0, y1) for layer in layers)
    return None if taken else way


def band(mesh: Mesh, town: Town, walls: list, near: float, profile: list, tint, face: tuple,
         under: tuple | None = None, shortest: float = 0.0) -> list:
    """A moulding along the walls within `near` of where people walk: it turns corners and breaks where neighbours or
    signs are in the way. Returns the pieces as (wall, s0, s1)."""
    if shades(profile):
        return []
    out = max(o for o, _ in profile)
    low, high = min(y for _, y in profile), max(y for _, y in profile)
    spans = [[(a, b) for a, b in town.free(w, low, high, out) if b - a > 0.8]
             if w.walk < near and w.length >= shortest else [] for w in walls]
    pieces = []
    for i, wall in enumerate(walls):
        j = (i + 1) % len(walls)
        for s0, s1 in spans[i]:
            start = end = None
            if s0 < 0.01 and spans[i - 1] and spans[i - 1][-1][1] > walls[i - 1].length - 0.01:
                start = _mitre(town, walls[i - 1], wall, low, high, out)
            if s1 > wall.length - 0.01 and spans[j] and spans[j][0][0] < 0.01:
                end = _mitre(town, wall, walls[j], low, high, out)
            sweep(mesh, wall, s0, s1, profile, tint, face, under, (start, end))
            pieces.append((wall, s0, s1))
    return pieces


def _fract(v):
    return v - np.floor(v)


def _hash11(p: float) -> float:
    """hash11 of src/shading.ts, in the same single precision."""
    p = _fract(np.float32(p) * np.float32(0.1031))
    p *= p + np.float32(33.33)
    p *= p + p
    return float(_fract(p))


def _hash21(x: float, y: float) -> float:
    """hash21 of src/shading.ts."""
    p = _fract(np.array((x, y, x), np.float32) * np.float32(0.1031))
    p += np.dot(p, p[[1, 2, 0]] + np.float32(33.33))
    return float(_fract((p[0] + p[1]) * p[2]))


def lantern(mesh: Mesh, centre, y: float, key: str) -> None:
    """A red paper lantern, its middle at height y, between black caps; the upper cap reaches 0.28 above it."""
    red, dark = linear((226, 58, 30)), linear((30, 22, 20))
    plain = uv1(PLAIN, key, 4.0)
    lit = uv1(LIT, key, 4.0)
    # radius and height of each ring, then the colour and glow of the band above it
    rings = ((0.07, -0.2), (0.085, -0.15), (0.14, -0.08), (0.14, 0.08), (0.085, 0.15), (0.015, 0.28))
    bands = ((dark, 0.0), (red, 0.7), (red, 1.5), (red, 0.7), (dark, 0.0))
    angles = np.arange(6) * np.pi / 3
    loops = [[(float(centre[0] + r * np.cos(t)), y + h, float(centre[1] - r * np.sin(t))) for t in angles]
             for r, h in rings]
    for (low, high), (colour, gain) in zip(zip(loops, loops[1:]), bands):
        for i in range(6):
            pts = [low[i], low[(i + 1) % 6], high[(i + 1) % 6], high[i]]
            mesh.face(pts, colour, [(gain or 1.75, p[1]) for p in pts], [lit if gain else plain] * 4)
    for loop in (loops[-1], loops[0][::-1]):
        mesh.face(loop, dark, [(1.75, p[1]) for p in loop], [plain] * 6)


def _shop_street(mesh: Mesh, town: Town, walls: list, key: str, seed: float, busy: bool, tint, facade, g) -> None:
    """A canopy or awning, and under it the pilasters and signboards the shader paints, pushed out of the wall."""
    depth = g.choice((0.5, 0.625, 0.75, 0.875))
    kind = g.choice(("flat", "flat", "awning", "awning", "lit"))
    if kind == "awning":
        colour = linear(g.choice(AWNINGS))
        # the lip stays above the shop names that facade.ts paints up to 3.625
        profile = [(0, 3.875), (depth, 3.6875), (depth, 3.9375), (0, 4.3125)]
        pieces = band(mesh, town, walls, 7 if busy else 3, profile, colour, skin(PLAIN, key), skin(LIT, key, 0.16))
        if g.random() < 0.5:  # a striped valance
            cream = linear((240, 232, 210))
            for wall, s0, s1 in pieces:
                for s in np.arange(s0 + 0.15, s1 - 0.5, 0.8):
                    out = [wall.at(s, depth + PROUD), wall.at(s + 0.4, depth + PROUD)]
                    _face(mesh, wall, [(out[0], 3.6875), (out[1], 3.6875), (out[1], 3.9375), (out[0], 3.9375)], cream,
                          skin(PLAIN, key))
    else:
        colour = linear(g.choice(CANOPIES))
        profile = [(0, 3.75), (depth, 3.75), (depth, 4.0), (0, 4.0)]
        pieces = band(mesh, town, walls, 7 if busy else 3, profile, colour, skin(PLAIN, key), skin(ROOF, key))
        if kind == "lit":
            glow = linear(g.choice(((255, 226, 180), (255, 150, 110), (150, 210, 255))))
            for wall, s0, s1 in pieces:
                a, b = wall.at(s0 + 0.1, depth + PROUD), wall.at(s1 - 0.1, depth + PROUD)
                _face(mesh, wall, [(a, 3.8125), (b, 3.8125), (b, 3.9375), (a, 3.9375)], glow, skin(LIT, key, 0.9))
    if not busy:
        return
    # the same split as facade.ts: about a third of the frontage is bars and counters, the rest shops
    width = 3.2 + 2.4 * _hash11(seed * 3.7)

    def bars(wall: Wall, s: float) -> bool:
        return _hash21(wall.uv(wall.at(s)) // 7.2, seed * 19.0) < 0.36

    for wall in walls:
        if wall.walk >= 3:
            continue
        for s0, s1 in wall.painted(width, 0.0, 0.24):
            if not bars(wall, (s0 + s1) / 2) and town.fits(wall, s0, s1, 0.0, 3.75, 0.1):
                post(mesh, wall, s0, s1, 0.1, 0.0, 3.75, tint, facade)
        for s0, s1 in wall.painted(width, 0.3, width - 0.06):
            if not bars(wall, s0) and not bars(wall, s1):
                _board(mesh, town, wall, s0, s1, 3.0, 3.6875, key, tint, facade)
        _bar_front(mesh, town, wall, key, tint, facade, lambda s, wall=wall: bars(wall, s))


def _board(mesh: Mesh, town: Town, wall: Wall, s0: float, s1: float, y0: float, y1: float, key: str, tint,
           facade) -> None:
    """A painted signboard as a shallow box, where it fits. Its top is left open: the canopy hides it."""
    if not town.fits(wall, s0, s1, y0, y1, 0.08) or town.covered(wall, s0, s1, y0, y1):
        return
    post(mesh, wall, s0, s1, 0.08, y0, y1, tint, facade)
    under = [(wall.at(s0), y0), (wall.at(s1), y0), (wall.at(s1, 0.08), y0), (wall.at(s0, 0.08), y0)]
    _face(mesh, wall, under, tint, skin(ROOF, key))


def _bar_front(mesh: Mesh, town: Town, wall: Wall, key: str, tint, facade, painted) -> None:
    """The timber posts and name boards of the eatery fronts, where `painted` says the shader draws one."""
    for s0, s1 in wall.painted(3.6, -0.11, 0.11):
        if painted((s0 + s1) / 2) and town.fits(wall, s0, s1, 0.0, 3.75, 0.1):
            post(mesh, wall, s0, s1, 0.1, 0.0, 3.75, tint, facade)
    for s0, s1 in wall.painted(3.6, 0.3, 3.3):
        if painted(s0) and painted(s1):
            _board(mesh, town, wall, s0, s1, 3.0, 3.5, key, tint, facade)


def _house_street(mesh: Mesh, town: Town, walls: list, key: str, alley: bool, busy: bool, tint, facade, g) -> None:
    """A tiled lean-to eave (small houses elsewhere may have a thin flat one) over the eatery front."""
    # only a ledge in the alleys: a deeper eave hides the blade signs further along
    depth = THIN if alley else g.choice((0.5, 0.625, 0.75))
    colour = linear(g.choice(TILES))
    matte = skin(ROOF, key)
    if alley:
        step = depth * 0.5
        profile = [(0, 3.75), (depth, 3.5), (depth, 3.625), (step, 3.75), (step, 3.8125), (0, 4.0)]
    else:
        profile = [(0, 3.8125), (depth, 3.75), (depth, 3.875), (0, 4.0)]
    pieces = band(mesh, town, walls, 7 if busy else 3, profile, colour, matte)
    for wall in walls:
        if wall.walk < (8 if alley else 4 if busy else 0):
            _bar_front(mesh, town, wall, key, tint, facade, lambda s: True)
    if not alley:
        return
    for wall, s0, s1 in pieces:
        if wall.walk >= 8 or g.random() > 0.5:
            continue
        # a lantern a few metres short of a sign on its side of the alley hangs across the lettering
        signed = town.signs.spans(wall, 0.0, 0.5, 3.0, 5.0, 5.0)
        # on the timber posts of _bar_front, between the name boards
        for a, b in wall.painted(3.6, -0.11, 0.11):
            s = (a + b) / 2
            if s0 + 0.2 < s < s1 - 0.2 and not any(lo < s < hi for lo, hi in signed):
                lantern(mesh, wall.at(s, 0.22), 3.3, key)


def _small_things(mesh: Mesh, town: Town, walls: list, key: str, style: int, top: float, floor: float, g) -> None:
    """Air conditioners on brackets and drain pipes on the walls of small buildings."""
    plain, matte = skin(PLAIN, key), skin(ROOF, key)
    white, dark = linear((204, 204, 196)), linear((52, 54, 58))
    base = 4.0 if style == SHOP else 0.0
    levels = [snap(base + k * floor + 0.25) for k in range(1, 5)]
    # clear of the canopy below, and above the camera's ceiling band
    levels = [y for y in levels if CEILING[1] < y and y + 0.7 < top]
    for wall in walls:
        if wall.walk >= 5 or wall.length < 1.6:
            continue
        if style == HOUSE and g.random() < 0.4:
            for s0, s1 in list(wall.painted(6.8, 0.0, 0.09))[:1]:
                if town.fits(wall, s0, s1, 0.0, top, 0.09):
                    post(mesh, wall, s0, s1, 0.09, 0.0, snap(top), dark, plain)
        for _ in range(g.randint(0, 1) if levels else 0):
            y, s = g.choice(levels), g.uniform(0.2, wall.length - 1.0)
            if not town.fits(wall, s, s + 0.8, y - 0.125, y + 0.5, 0.28 + PROUD):
                continue
            block(mesh, wall, s, s + 0.8, 0.28, y, y + 0.5, white, plain, matte)
            for at, turn in ((s + 0.1, 1), (s + 0.7, -1)):
                for way in (turn, -turn):  # a flat bracket, seen from both sides
                    tri = [(wall.at(at), y - 0.25), (wall.at(at, 0.26), y), (wall.at(at), y)]
                    _face(mesh, wall, tri[::way], dark, plain)
            angles = np.arange(8) * np.pi / 4
            fan = [(wall.at(s + 0.5 + 0.18 * np.cos(t), 0.28 + PROUD), y + 0.25 + 0.18 * float(np.sin(t)))
                   for t in angles]
            _face(mesh, wall, fan, dark, plain)


def _rooftop_edge(mesh: Mesh, walls: list, rec: dict, g) -> None:
    """What shows above a low roof from the street: a lit billboard on a frame, or a railing."""
    key, y = rec["k"], snap(rec["y1"] + (0.9 if rec["i"] else 0.0))
    plain, dark = skin(PLAIN, key), linear((58, 60, 66))
    street = [w for w in walls if w.walk < 16 and w.length > 3.5]
    if not street:
        return
    if rec["s"] == SHOP and 8 < rec["y1"] < 22 and g.random() < 0.18:
        wall = max(street, key=lambda w: w.length)
        width = min(wall.length - 0.6, g.uniform(4.0, 7.0))
        s0 = (wall.length - width) / 2
        for s in (s0 + 0.3, s0 + width - 0.45):
            block(mesh, wall, s, s + 0.15, -0.35, y, y + 0.75, dark, plain, back=-0.5)
        block(mesh, wall, s0, s0 + width, -0.3, y + 0.75, y + 2.75, dark, plain, skin(ROOF, key), back=-0.45)
        parts = g.randint(2, 3)
        for i in range(parts):
            a, b = s0 + 0.15 + (width - 0.3) * i / parts, s0 + 0.15 + (width - 0.3) * (i + 1) / parts
            out = -0.3 + PROUD
            face = [(wall.at(a, out), y + 0.875), (wall.at(b, out), y + 0.875), (wall.at(b, out), y + 2.625),
                    (wall.at(a, out), y + 2.625)]
            _face(mesh, wall, face, linear(g.choice(BILLBOARD)), skin(LIT, key, 0.55))
    elif not rec["i"] and rec["y1"] > 5 and g.random() < 0.2:
        for wall in street:
            block(mesh, wall, 0.05, wall.length - 0.05, -0.05, y + 0.875, y + 0.9375, dark, skin(ROOF, key), back=-0.11)
            for s in np.linspace(0.05, wall.length - 0.11, int(wall.length / 1.5) + 2):
                post(mesh, wall, s, s + 0.06, -0.05, y, y + 0.875, dark, plain, back=-0.11)


def _balconies(mesh: Mesh, town: Town, walls: list, rec: dict, busy: bool, tint, facade, g) -> None:
    """Balconies where the shader paints slab and rail, on the long walls of blocks of flats."""
    floor, top = facade[0][1], rec["y1"]
    if top > 60:
        return
    shortest = max(4.5, max(w.length for w in walls) * 0.5)
    depth = g.choice((0.5, 0.625, 0.75))
    for k in range(1, 7):
        y = k * floor
        if y + 1.25 > top:
            break
        profile = [(0, y), (depth, y), (depth, y + 1.25), (0, y + 1.25)]
        band(mesh, town, walls, 8 if busy else 5, profile, tint, facade, skin(ROOF, rec["k"]), shortest)


def _office(mesh: Mesh, town: Town, walls: list, rec: dict, busy: bool, tint, facade, g) -> None:
    """Piers and a fascia around the lobby, and on some buildings fins or sunshades above it."""
    key, top = rec["k"], rec["y1"]
    plain, matte = skin(PLAIN, key), skin(ROOF, key)
    stone = tuple(c * 0.8 for c in tint)
    fascia = 8 if busy else 3
    for wall in walls:
        if busy and wall.walk < 5:
            for s0, s1 in wall.painted(7.2, 0.0, 0.875):
                if town.fits(wall, s0, s1, 0.0, 3.875, THIN):
                    post(mesh, wall, s0, s1, THIN, 0.0, 3.875, tint, facade)
    if top > 7:
        profile = [(0, 3.875), (0.25, 4.125), (0.25, 4.75), (0, 4.75)]
        band(mesh, town, walls, fascia, profile, stone, plain, matte)
    look = g.random()
    if look < 0.12 and 12 < top < 70:  # fins that stand on the fascia
        high = snap(min(top - 0.5, 36.0))
        for wall in walls:
            if wall.walk < fascia:
                for s0, s1 in wall.painted(3.6, 0.0, 0.25):
                    if town.fits(wall, s0, s1, 4.75, high, 0.25):
                        post(mesh, wall, s0, s1, 0.25, 4.75, high, stone, plain)
    elif look < 0.2:
        for k in range(1, 5):
            y = snap(4.6 + k * rec["f"])
            if y + 0.5 > top:
                break
            band(mesh, town, walls, 6, [(0, y), (0.375, y), (0.375, y + 0.125), (0, y + 0.125)], stone, plain, matte)


def decorate(mesh: Mesh, town: Town, rec: dict, tint) -> None:
    """All the relief of one building standing on the ground."""
    style, key, top = rec["s"], rec["k"], rec["y1"]
    if rec["y0"] > 0 or style == PLAIN or top < 3.75:
        return
    g = rng("relief", key)
    walls = town.walls(rec["r"][0])
    facade = (uv1(style, key, rec["f"]), None)
    seed = facade[0][0] - style
    matte = skin(ROOF, key)
    middle = shapely.Polygon(rec["r"][0]).representative_point()
    busy = town.busy.contains(middle)
    if style == SHOP:
        _shop_street(mesh, town, walls, key, seed, busy, tint, facade, g)
        if busy and g.random() < 0.15:
            for k in range(1, 6):
                y = snap(4.0 + k * rec["f"])
                if y + 1.0 > top:
                    break
                profile = [(0, y - 0.125), (0.25, y - 0.125), (0.25, y + 0.125), (0, y + 0.125)]
                band(mesh, town, walls, 6, profile, tint, matte)
    elif style in (HOUSE, HOME):
        alley = town.alleys.contains(middle)
        if style == HOUSE:
            _house_street(mesh, town, walls, key, alley, busy, tint, facade, g)
        rim = snap(top + (0.9 if rec["i"] else 0.0))
        if rim >= 4.625 and (alley or (busy or style == HOME) and g.random() < 0.4):
            profile = [(0, rim - 0.125), (0.3, rim - 0.25), (0.3, rim - 0.125), (0, rim + 0.125)]
            band(mesh, town, walls, 10 if alley else 5, profile, linear(g.choice(TILES)), matte)
    elif style == APARTMENT:
        _balconies(mesh, town, walls, rec, busy, tint, facade, g)
    elif style in (OFFICE, GLASS):
        _office(mesh, town, walls, rec, busy, tint, facade, g)
    if (busy and style in (SHOP, HOUSE) or style == HOME) and top <= 14:
        _small_things(mesh, town, walls, key, style, top, rec["f"], g)
    if style not in (HOUSE, HOME) and 4.625 <= top <= 32:
        rim = snap(top + (0.9 if rec["i"] else 0.0))
        coping = tuple(min(c * 1.15, 1.0) for c in tint)
        profile = [(0, rim - 0.375), (0.22, rim - 0.25), (0.22, rim), (0, rim)]
        band(mesh, town, walls, 6 if busy else 3, profile, coping, matte)
    if busy and style in (SHOP, HOUSE) and top <= 22:
        _rooftop_edge(mesh, walls, rec, g)
