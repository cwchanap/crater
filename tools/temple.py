"""What temples and shrines are made of, for the models made by hand: halls, gates with eight legs, roofs round a storey,
paper lanterns and the guardians beside a gate. Colours are sRGB."""
import numpy as np
import shapely

from drawing import Frame, Roof
from landmarks_shibuya import Figure
from lettering import round_a_drum, word
from masonry import lathe, skin
from meshes import Mesh, linear

STONE, STONE_DARK, GOLD, WARM = (176, 172, 162), (140, 136, 128), (222, 182, 82), (255, 220, 160)
VERMILION, VERMILION_DARK, WHITE = (204, 66, 40), (160, 48, 32), (236, 232, 222)
TILES, TILES_DARK, TIMBER = (104, 110, 116), (78, 84, 90), (96, 62, 42)
GREEN, GREEN_DARK, GLASS = (96, 138, 112), (62, 98, 78), (58, 66, 72)
PAPER, PAPER_DARK, INK, IRON = (222, 44, 34), (190, 32, 26), (24, 22, 24), (42, 38, 36)


def hall(mesh: Mesh, spec: dict, key: str, wall, post, roof: tuple) -> None:
    """A hall on a stone platform: posts, white walls between them, doors with lamplight, and a sweeping roof."""
    f = Frame(mesh, *spec["middle"], spec["axis"], key)
    a, b = spec["half"]
    eave = spec["eave"]
    f.box(-a, a, 0.0, 0.7, -b, b, STONE, matte=True)
    f.box(-a + 1.2, a - 1.2, 0.7, eave, -b + 1.2, b - 1.2, wall, matte=True)
    for half, t in ((a, b), (b, a)):
        turned = half is b
        for s in np.arange(-half + 1.2, half - 1.0, 2.6):
            for k in (-1, 1):
                p = (k * (t - 1.2), s) if turned else (s, k * (t - 1.2))
                f.box(p[0] - 0.17, p[0] + 0.17, 0.7, eave, p[1] - 0.17, p[1] + 0.17, post, matte=True)
    f.box(-a + 1.0, a - 1.0, eave - 0.5, eave - 0.1, -b + 1.0, b - 1.0, post, matte=True)
    f.box(-1.6, 1.6, 1.0, 3.4, b - 1.22, b - 1.12, WARM, gain=0.35)
    f.box(-1.6, 1.6, 1.0, 3.4, -b + 1.12, -b + 1.22, WARM, gain=0.35)
    Roof(f, -a, a, -b, b, eave, spec.get("ridge") or eave + min(a, b) * 0.62, over=1.0).build(*roof, post, gold=GOLD)


def torii(f: Frame, color, dark, size: float = 1.0) -> None:
    """Two posts that lean towards each other under two beams, the upper one turned up at its ends."""
    for k in (-1, 1):
        f.tube((k * 2.6 * size, 0.0, 0.0), (k * 2.35 * size, 5.3 * size, 0.0), 0.3 * size, 0.26 * size, color, 12, matte=True)
    f.box(-3.1 * size, 3.1 * size, 4.05 * size, 4.4 * size, -0.14 * size, 0.14 * size, color, matte=True)
    sections = []
    for w in np.linspace(-1, 1, 7):
        s, rise = w * 3.9, 0.3 * w * w
        ring = [(s, 5.3 + rise, -0.24), (s, 5.95 + rise, -0.3), (s, 5.95 + rise, 0.3), (s, 5.3 + rise, 0.24)]
        sections.append([tuple(np.array(p) * size) for p in ring])
    f.loft(sections, color, matte=True)
    f.box(-0.3 * size, 0.3 * size, 4.4 * size, 5.3 * size, -0.1 * size, 0.1 * size, dark, matte=True)


def skirt(f: Frame, outer: tuple, inner: tuple, eave: float, top: float, lift: float, tiles, edge, wood) -> None:
    """A roof all round a storey: from eaves half as long and deep as `outer`, their corners turned up, to walls half as
    long and deep as `inner`."""
    steps, thick = 6, 0.3

    def ring(q: float) -> list:
        a, b = (o + (i - o) * q for o, i in zip(outer, inner))
        corners = ((-a, -b), (-a, b), (a, b), (a, -b))
        return [(p[0] + (r[0] - p[0]) * w, eave + (top - eave) * q**1.4 + lift * abs(2 * w - 1) ** 3 * (1 - q) ** 2, p[1] + (r[1] - p[1]) * w)
                for p, r in zip(corners, (*corners[1:], corners[0])) for w in np.arange(steps) / steps]

    levels = [ring(q) for q in (0.0, 0.5, 1.0)]
    for low, high in zip(levels, levels[1:]):
        skin(f, low, high, tiles)
    rim = levels[0]
    foot = [(s, y - thick, t) for s, y, t in rim]
    skin(f, foot, rim, wood)
    skin(f, [(s, eave - thick, t) for s, _, t in levels[-1]], foot, wood)
    for corner in range(4):
        f.beam([(s, y - 0.05, t) for s, y, t in (level[corner * steps] for level in levels)], 0.4, 0.28, edge, matte=True)


def lantern(f: Frame, at: tuple, foot: float, height: float, radius: float, words: tuple = ("", ""), paper=(PAPER, PAPER_DARK),
            ink=INK, folds: int = 9) -> None:
    """A paper lantern with black rings at both ends, and the words on its front and its back one character under another."""
    ring = height * 0.09
    y0, y1 = foot + ring, foot + height - ring

    def swell(y: float) -> float:
        return radius * (0.84 + 0.16 * np.sin(np.pi * np.clip((y - y0) / (y1 - y0), 0, 1)) ** 0.5)

    ys = np.linspace(y0, y1, folds + 1)
    for i, (a, b) in enumerate(zip(ys, ys[1:])):
        middle = (a + b) / 2
        lathe(f, at, [(swell(a), a), (swell(middle) + 0.02 * radius, middle), (swell(b), b)], paper[i % 2], 20, gain=0.18)
    waist, rim, end = radius * 0.7, radius * 0.86, radius * 0.78
    lathe(f, at, [(0.0, foot), (waist, foot), (end, foot + ring / 2), (rim, y0), (0.0, y0)], IRON, 20)
    lathe(f, at, [(0.0, y1), (rim, y1), (end, y1 + ring / 2), (waist, foot + height), (0.0, foot + height)], IRON, 20)
    lathe(f, at, [(end + 0.02, foot + ring * 0.4), (end + 0.05, foot + ring * 0.7)], GOLD, 20)
    for text, back in zip(words, (False, True)):
        if text:
            size = min((y1 - y0) * 0.86 / len(text), radius * 1.5)
            for bold, off, color in ((0.05, 1.03, WHITE), (0.018, 1.045, ink)):
                round_a_drum(f, at, lambda y, off=off: swell(y) * off, (y0 + y1) / 2, word(text, size, bold, upright=True), color, back)


def guardian(mesh: Mesh, x: float, z: float, base: float, facing, tall: float, flesh, robe, glow: float = 0.15) -> None:
    """A muscular guardian with one arm raised, his scarf flying round his shoulders, on a rock."""
    k = tall / 2.0
    Frame(mesh, x, z, (1, 0), "rock").blob((0, base + 0.05, 0), 0.62 * k, STONE_DARK, f"rock{x}", squash=0.45, fine=False)
    man = Figure(mesh, x, z, base + 0.2 * k, facing, glow)
    big = lambda path: [(np.array(p) * k, w * k, d * k) for p, w, d in path]  # noqa: E731
    for side in (-1, 1):
        man.limb(big([((side * 0.3, 0.0, 0.05), 0.08, 0.13), ((side * 0.24, 0.42, 0.04), 0.1, 0.11), ((side * 0.13, 0.8, 0.0), 0.15, 0.15)]), flesh)
    man.limb(big([((0, 0.62, 0), 0.32, 0.24), ((0, 0.9, 0), 0.23, 0.19)]), robe, 9)
    man.limb(big([((0, 0.88, 0), 0.2, 0.17), ((0, 1.15, 0.02), 0.27, 0.19), ((0, 1.36, 0), 0.3, 0.17), ((0, 1.46, 0), 0.1, 0.1)]), flesh, 9)
    man.ball(np.array((0, 1.6, 0.03)) * k, np.array((0.13, 0.16, 0.14)) * k, flesh, 5, 8)
    man.spike([tuple(np.array(p) * k) for p in ((-0.12, 1.68, 0.05), (0.12, 1.68, 0.05), (0.0, 1.68, -0.14))], tuple(np.array((0, 1.98, -0.04)) * k),
              INK)
    man.limb(big([((-0.3, 1.34, 0), 0.09, 0.09), ((-0.52, 1.5, 0.05), 0.08, 0.08), ((-0.5, 1.86, 0.1), 0.07, 0.07)]), flesh)
    man.limb(big([((0.3, 1.34, 0), 0.09, 0.09), ((0.5, 1.08, 0.06), 0.08, 0.08), ((0.46, 0.8, 0.2), 0.07, 0.07)]), flesh)
    scarf = [[np.array(((0.62 + i) * np.cos(q), 1.25 + (0.62 + i) * np.sin(q), j - 0.16)) * k
              for i, j in ((0.05, 0), (0, 0.05), (-0.05, 0), (0, -0.05))]
             for q in np.linspace(-0.5, np.pi + 0.5, 9)]
    man.skin(scarf, robe)


def eight_legged_gate(f: Frame, half: tuple, bay: float, eave: float, ridge: float, over: float, tiles: tuple = (TILES, TILES_DARK)) -> None:
    """A gate of four posts under its ridge and four before and behind them. One walks through between the two in the
    middle, `bay` to each side; the bays beside them are cells with a lattice in front."""
    a, b = half
    lintel = eave - 1.25
    for s in (-a, -bay, bay, a):
        for t in (-b, 0.0, b):
            f.tube((s, 0.0, t), (s, 0.3, t), 0.52, 0.46, STONE, 10, matte=True)
            f.tube((s, 0.3, t), (s, eave - 0.2, t), 0.3, 0.3, VERMILION, 10, matte=True, caps=False)
            f.tube((s, 0.3, t), (s, 0.62, t), 0.32, 0.32, GOLD, 10, matte=True, caps=False)
            f.box(s - 0.5, s + 0.5, eave - 0.75, eave - 0.45, t - 0.5, t + 0.5, VERMILION_DARK, matte=True)
    for k in (-1, 1):
        inner, outer = sorted((k * bay, k * a))
        f.box(inner, outer, 0.0, 0.75, -b, b, STONE_DARK, matte=True)
        # the walls of the cells: along the way through, at the ends of the gate and between front and back
        for s in (k * bay, k * a):
            f.box(s - 0.08, s + 0.08, 0.35, lintel, -b, b, VERMILION_DARK if s == k * bay else WHITE, matte=True)
        f.box(inner, outer, 0.35, lintel, -0.08, 0.08, VERMILION_DARK, matte=True)
        for t in (-b, b):
            f.box(inner, outer, 0.3, 0.95, t - 0.1, t + 0.1, VERMILION, matte=True)
            f.box(inner, outer, lintel - 0.75, lintel - 0.5, t - 0.1, t + 0.1, VERMILION, matte=True)
            for s in np.linspace(inner, outer, 9)[1:-1]:
                f.box(s - 0.045, s + 0.045, 0.95, lintel - 0.75, t - 0.045, t + 0.045, VERMILION, matte=True)
    for t in (-b, 0.0, b):
        f.box(-a - 0.5, a + 0.5, lintel, lintel + 0.42, t - 0.17, t + 0.17, VERMILION, matte=True)
        f.box(-a, a, lintel + 0.42, eave - 0.1, t - 0.07, t + 0.07, WHITE, matte=True)
    for s in (-a, -bay, bay, a):
        f.box(s - 0.17, s + 0.17, lintel, lintel + 0.42, -b - 0.5, b + 0.5, VERMILION, matte=True)
    f.box(-a - 0.4, a + 0.4, eave - 0.45, eave - 0.1, -b - 0.4, b + 0.4, VERMILION, matte=True)
    Roof(f, -a, a, -b, b, eave, ridge, over=over, lift=0.45, hip=0.0, sweep=1.25).build(*tiles, VERMILION_DARK, gold=GOLD, plaster=WHITE)


def railing(f: Frame, half: tuple, foot: float, height: float, pitch: float, gap: float = 0.0) -> None:
    """A vermilion railing round a floor half as long and deep as `half`, open at the front for `gap` m to either side."""
    a, b = half
    sides = [((-a, -b), (-a, b)), ((-a, b), (a, b)), ((a, b), (a, -b)), ((a, -b), (-a, -b))]
    if gap:
        sides[1:2] = [((-a, b), (-gap, b)), ((gap, b), (a, b))]
    for (s0, t0), (s1, t1) in sides:
        length = float(np.hypot(s1 - s0, t1 - t0))
        for y in (height * 0.45, height * 0.9):
            f.beam([(s0, foot + y, t0), (s1, foot + y, t1)], 0.1, 0.1, VERMILION, matte=True)
        for w in np.linspace(0, 1, max(int(length / pitch), 1) + 1)[:-1]:
            s, t = s0 + (s1 - s0) * w, t0 + (t1 - t0) * w
            f.box(s - 0.08, s + 0.08, foot, foot + height, t - 0.08, t + 0.08, VERMILION, matte=True)


def storey(f: Frame, half: tuple, y0: float, y1: float, bays: tuple, front: int = 0, fine: bool = True) -> None:
    """White walls between vermilion posts, as many bays along and across as `bays` says. The `front` bays in the middle of
    its front are doors with lamplight behind them, the others have green bars before their windows."""
    a, b = half
    f.box(-a, a, y0, y1, -b, b, WHITE, matte=True)
    size = 0.3 if fine else 0.22
    for turned, (across, out), count in ((False, (a, b), bays[0]), (True, (b, a), bays[1])):
        lines = np.linspace(-across, across, count + 1)
        for k in (-1, 1):
            # (along this wall, up, out of it) to the frame's own
            put = lambda p, y, q, k=k, turned=turned: (k * q, y, -k * p) if turned else (k * p, y, k * q)  # noqa: E731

            def slab(p0, p1, low, high, q0, q1, color, gain=0.0, put=put) -> None:
                (s0, _, t0), (s1, _, t1) = put(p0, 0, q0), put(p1, 0, q1)
                f.box(min(s0, s1), max(s0, s1), low, high, min(t0, t1), max(t0, t1), color, gain, matte=True)

            for p in lines:
                slab(p - size, p + size, y0, y1, out - 0.1, out + 0.18, VERMILION)
            slab(-across, across, y1 - 0.45, y1 - 0.1, out - 0.1, out + 0.14, VERMILION)
            slab(-across, across, y0, y0 + 0.3, out - 0.1, out + 0.14, VERMILION)
            for i, (p0, p1) in enumerate(zip(lines, lines[1:])):
                door = not turned and k > 0 and abs(i - (count - 1) / 2) < front / 2
                low, high = (y0 + 0.3, y1 - 0.9) if door else (y0 + (y1 - y0) * 0.34, y1 - 0.9)
                p0, p1 = p0 + size + 0.25, p1 - size - 0.25
                quad = [put(p0, low, out + 0.03), put(p1, low, out + 0.03), put(p1, high, out + 0.03), put(p0, high, out + 0.03)]
                f.face(quad, WARM if door else GREEN, 0.45 if door else 0.0, matte=True)
                bars = (3 if door else 5) if fine else 1
                for p in np.linspace(p0, p1, bars + 2)[1:-1]:
                    slab(p - 0.05, p + 0.05, low, high, out, out + 0.09, VERMILION_DARK if door else GREEN_DARK)


def tiled(f: Frame, ring: list, holes: list, top: float, wood, eaves: float, eave: float = 0.6) -> None:
    """A house of white walls under tiles that rise from all sides of any outline of (s, t) to a flat middle. The walls stand in
    from it by `eaves` m, and are `eave` of the house's height, or high enough to stand under where it is a low one."""
    shape = shapely.geometry.polygon.orient(shapely.Polygon(ring, holes), -1.0)
    foot = max(top * eave, min(top - 0.8, 2.6))
    outlines = [list(r.coords)[:-1] for r in (shape.exterior, *shape.interiors)]
    # as long a slope as the house has room for
    deep = next((d for d in (*np.arange(6.0, 0.8, -0.5), 0.6, 0.3) if _still(outlines, d)), 0.1)
    walls = [moved(line, -eaves) for line in outlines]
    for line, wall in zip(outlines, walls):
        inner, low = moved(line, -deep), [(s, foot - 0.3, t) for s, t in line]
        rim = [(s, foot, t) for s, t in line]
        skin(f, [(s, 0.0, t) for s, t in wall], [(s, foot, t) for s, t in wall], WHITE)
        skin(f, rim, [(s, top, t) for s, t in inner], TILES)
        skin(f, low, rim, wood)
        skin(f, [(s, foot - 0.3, t) for s, t in wall], low, wood)
        for (s0, t0), (s1, t1) in zip(wall, wall[1:] + wall[:1]):
            length = float(np.hypot(s1 - s0, t1 - t0))
            along, out = np.array((s1 - s0, t1 - t0)) / length, np.array((t0 - t1, s1 - s0)) / length
            corner = lambda d, y, o, a=(s0, t0), u=along, n=out: (a[0] + u[0] * d + n[0] * o, y, a[1] + u[1] * d + n[1] * o)  # noqa: E731
            f.face([corner(0, 0, 0.04), corner(length, 0, 0.04), corner(length, 0.9, 0.04), corner(0, 0.9, 0.04)], wood, matte=True)
            f.face([corner(0, foot - 0.8, 0.04), corner(length, foot - 0.8, 0.04), corner(length, foot - 0.3, 0.04), corner(0, foot - 0.3, 0.04)],
                   wood, matte=True)
            count = round(length / 3.2) or int(length > 1.5)
            for i in range(count):
                d0, d1 = (i + 0.06) * length / count, (i + 0.94) * length / count
                f.face([corner(d0, 0.9, 0.04), corner(d0 + 0.22, 0.9, 0.04), corner(d0 + 0.22, foot - 0.8, 0.04), corner(d0, foot - 0.8, 0.04)], wood,
                       matte=True)
                if d1 - d0 > 1.6:
                    lit = i % 3 == 1
                    f.face([corner(d0 + 0.6, 1.1, 0.05), corner(d1 - 0.3, 1.1, 0.05), corner(d1 - 0.3, min(foot - 1.0, 2.6), 0.05),
                            corner(d0 + 0.6, min(foot - 1.0, 2.6), 0.05)], WARM if lit else GLASS, 0.3 if lit else 0.0, matte=True)
    flat = [moved(line, -deep) for line in outlines]
    f.mesh.flat([[f.at(s, 0, t)[0::2] for s, t in line] for line in flat], top, linear(TILES_DARK), f.matte)


def moved(ring: list, by: float) -> list:
    """A ring of (s, t) round a floor seen from above, or the other way round for a court in it, moved out by `by` m with its
    corners kept; in if it is less than 0."""
    pts = np.asarray(ring, float)
    ahead = np.roll(pts, -1, axis=0) - pts
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    out = np.column_stack((-ahead[:, 1], ahead[:, 0]))
    before = np.roll(out, 1, axis=0)
    # along the bisector, further the sharper the corner
    way = (out + before) / (1 + np.sum(out * before, axis=1))[:, None]
    return [tuple(p) for p in pts + way * by]


def _still(rings: list, by: float) -> bool:
    """Whether every side of these rings still runs the same way once they have moved in by `by` m, and none meets another."""
    inner = [moved(ring, -by) for ring in rings]
    for ring, small in zip(rings, inner):
        a, b = (np.roll(np.asarray(r, float), -1, axis=0) - np.asarray(r, float) for r in (ring, small))
        if np.any(np.sum(a * b, axis=1) <= 0):
            return False
    shape = shapely.Polygon(inner[0], inner[1:])
    return shape.is_valid
