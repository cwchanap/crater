"""The sights made by hand round Shiba Park, put where monuments_shiba.py has planned them."""
import numpy as np

from common import SHOP
from drawing import Frame, Roof
from landmarks_shibuya import parapet, shell
from landmarks_shibuya import roof as flat_roof
from masonry import lathe
from meshes import Mesh
from precincts_mesh import GOLD, LAMPLIGHT, STONE, STONE_DARK, STEP, WHITE, skirt

ORANGE, CREAM, GLOW = (236, 88, 34), (246, 238, 224), 0.42
PANES, STEEL = (128, 150, 172), (188, 186, 182)
# Tokyo Tower: half its width at heights (m), the levels of its lattice under and over the main deck, the arch between two
# feet as (m from the middle, height), and its seven bands of colour
WIDTHS = ((0, 42.0), (12, 37.0), (24, 32.6), (36, 28.8), (48, 25.0), (60, 20.9), (72, 17.4), (84, 15.3), (98, 13.4), (114, 11.6), (140, 9.9), (156, 9.1),
          (175, 7.6), (200, 6.0), (225, 4.7), (252, 3.2))
LEVELS = ((44, 55, 66, 76, 85, 94, 102, 110, 118, 126, 134, 142), (157, 166, 175, 184, 193, 202, 210, 218, 226, 234, 241, 247))
ARCH = ((35.0, 0.0), (29.6, 9.0), (23.8, 19.0), (16.6, 29.0), (8.6, 36.0), (0.0, 38.6))
TOP, BANDS = 333.0, 7

VERMILION, VERMILION_DARK, TILE, RIDGE = (186, 58, 40), (142, 42, 32), (92, 98, 106), (64, 69, 76)
SILVER, SILVER_DARK, PILLAR, DOOR = (134, 140, 146), (98, 104, 112), (206, 196, 176), (112, 78, 54)
BRONZE, CAP_RED, ROPE = (92, 116, 104), (196, 48, 44), (198, 180, 140)


def _width(y: float) -> float:
    return float(np.interp(y, *zip(*WIDTHS)))


def _on(side: int, a: float, y: float) -> tuple:
    """A point `a` m from the middle of one of the tower's four faces."""
    w = _width(y)
    return ((a, y, w), (w, y, -a), (-a, y, -w), (-w, y, a))[side]


def _band(y: float) -> tuple:
    return CREAM if min(int((TOP - y) * BANDS / TOP), BANDS - 1) % 2 else ORANGE


def _bar(f: Frame, a, b, r: float) -> None:
    f.tube(a, b, r, r, _band((a[1] + b[1]) / 2), 4, gain=GLOW, caps=False)


def tokyo_tower(mesh: Mesh, spec: dict) -> None:
    f = Frame.of(mesh, spec, "tokyo-tower")
    ring = spec["ring"]
    shell(mesh, ring, 0.0, spec["town"], (206, 196, 182), SHOP, "foot-town", 4.2)
    flat_roof(mesh, ring, spec["town"], (150, 146, 140))
    parapet(mesh, ring, spec["town"], 1.0, (226, 220, 210))
    foot, thick = spec["foot"], lambda y: float(np.interp(y, (0, 60, 150, 250), (1.15, 0.8, 0.5, 0.28)))
    corners = [*np.arange(0, 44, 11), *LEVELS[0], *LEVELS[1]]
    for side in range(4):
        # the chords at the corners, all the way up
        for y0, y1 in zip(corners, corners[1:]):
            _bar(f, _on(side, _width(y0), y0), _on(side, _width(y1), y1), thick(y0))
        # the feet: an arch from one to the next, laced to the chords
        for k in (-1, 1):
            for (a0, y0), (a1, y1) in zip(ARCH, ARCH[1:]):
                _bar(f, _on(side, k * a0, y0), _on(side, k * a1, y1), 0.7)
            for (a0, y0), (a1, y1) in zip(ARCH[1:], ARCH[2:]):
                outer = lambda y: _on(side, k * _width(y), y)
                _bar(f, _on(side, k * a0, y0), outer(y0), 0.4)
                _bar(f, _on(side, k * a0, y0), outer((y0 + y1) / 2 + 2.0), 0.4)
        _bar(f, _on(side, -_width(44), 44), _on(side, _width(44), 44), 0.8)
        for a, b in (((-_width(44), 44), (0.0, 38.6)), ((0.0, 38.6), (_width(44), 44))):
            _bar(f, _on(side, *a), _on(side, *b), 0.45)
        for levels in LEVELS:
            for y0, y1 in zip(levels, levels[1:]):
                w0, w1 = _width(y0), _width(y1)
                for k in (-1, 1):
                    _bar(f, _on(side, k * w0, y0), _on(side, -k * w1, y1), 0.42 * thick(y0) + 0.12)
                _bar(f, _on(side, -w1, y1), _on(side, w1, y1), 0.5 * thick(y0) + 0.1)
    for s in (-spec["feet"], spec["feet"]):
        for t in (-spec["feet"], spec["feet"]):
            f.box(s - foot, s + foot, 0.0, 2.8, t - foot, t + foot, STONE, matte=True)
            f.box(s - foot - 0.15, s + foot + 0.15, 2.8, 3.1, t - foot - 0.15, t + foot + 0.15, STEP, matte=True)
    # the lift shaft, the main deck of two storeys, the top deck and the mast
    f.box(-2.6, 2.6, spec["town"], 142.0, -2.6, 2.6, STEEL, matte=True)
    f.box(-1.2, 1.2, 157.0, 246.0, -1.2, 1.2, STEEL, matte=True)
    octagon = lambda half, cut: [(-half, -half + cut), (-half, half - cut), (-half + cut, half), (half - cut, half), (half, half - cut), (half, -half + cut),
                                 (half - cut, -half), (-half + cut, -half)]
    for y0, y1, half, colour, gain in ((139.5, 142.0, 12.0, CREAM, 0.2), (142.0, 144.6, 14.8, CREAM, 0.3), (144.6, 148.0, 14.5, PANES, 0.8), (148.0, 150.0, 14.8, CREAM, 0.3),
                                       (150.0, 153.6, 14.5, PANES, 0.8), (153.6, 155.4, 14.8, CREAM, 0.3), (155.4, 157.0, 12.4, STEEL, 0.0)):
        f.prism(octagon(half, half * 0.3), y0, y1, colour, gain, matte=True)
    for y0, y1, half, colour, gain in ((246.0, 248.0, 5.4, CREAM, 0.3), (248.0, 251.0, 5.2, PANES, 0.8), (251.0, 252.6, 5.6, CREAM, 0.3), (252.6, 254.4, 3.4, STEEL, 0.0)):
        f.prism(octagon(half, half * 0.4), y0, y1, colour, gain, matte=True)
    mast = ((254.4, 1.9), (270.0, 1.7), (285.4, 1.5), (300.0, 1.25), (315.0, 0.7), (333.0, 0.25))
    for (y0, r0), (y1, r1) in zip(mast, mast[1:]):
        f.tube((0, y0, 0), (0, y1, 0), r0, r1, _band((y0 + y1) / 2), 6, gain=GLOW, caps=y1 == 333.0)
    for y in (262.0, 268.0, 274.0, 290.0, 295.0):
        f.box(-2.3, 2.3, y, y + 2.6, -2.3, 2.3, _band(y), gain=GLOW)


def tokyo_tower_lattice(mesh: Mesh, spec: dict) -> None:
    """The thinner bars, which are not seen from afar."""
    f = Frame.of(mesh, spec, "tokyo-tower")
    for side in range(4):
        for levels in LEVELS:
            for y0, y1 in zip(levels, levels[1:]):
                y = (y0 + y1) / 2
                for k in (-1, 1):
                    _bar(f, _on(side, 0.0, y0), _on(side, k * _width(y), y), 0.16)
                    _bar(f, _on(side, k * _width(y), y), _on(side, 0.0, y1), 0.16)
                _bar(f, _on(side, -_width(y), y), _on(side, _width(y), y), 0.14)
        for k in (-1, 1):
            for (a0, y0), (a1, y1) in zip(ARCH[:-1], ARCH[1:]):
                y = (y0 + y1) / 2
                a = (a0 + a1) / 2
                _bar(f, _on(side, k * a, y), _on(side, k * _width(y), y), 0.2)
                _bar(f, _on(side, k * a0, y0), _on(side, k * _width(y), y), 0.2)
                _bar(f, _on(side, k * a, y), _on(side, k * _width(y0), y0), 0.2)


def daiden(mesh: Mesh, spec: dict) -> None:
    """Zojoji's main hall: a white front of tall pillars on a stone platform, under one great roof."""
    f = Frame.of(mesh, spec, "daiden")
    a, b = spec["half"]
    floor, eave = 2.4, 12.6
    f.box(-a, a, 0.0, floor - 0.3, -b, b, STONE, matte=True)
    f.box(-a - 0.3, a + 0.3, floor - 0.3, floor, -b - 0.3, b + 0.3, STEP, matte=True)
    for i in range(8):
        f.box(-10.6, 10.6, 0.0, floor * (8 - i) / 8, b + 0.62 * i, b + 0.62 * (i + 1), STEP, matte=True)
    for k in (-1, 1):
        f.box(k * 10.8 - 0.4, k * 10.8 + 0.4, 0.0, floor + 0.5, b, b + 5.2, STONE_DARK, matte=True)
    # the balustrade round the platform, open at the steps
    for s0, s1, t0, t1 in ((-a, -10.8, b - 0.5, b - 0.2), (10.8, a, b - 0.5, b - 0.2), (-a, a, -b + 0.2, -b + 0.5), (-a + 0.2, -a + 0.5, -b, b), (a - 0.5, a - 0.2, -b, b)):
        f.box(s0, s1, floor + 0.75, floor + 0.95, t0, t1, STEP, matte=True)
        f.box(s0, s1, floor + 0.05, floor + 0.55, t0 + 0.08, t1 - 0.08, STONE, matte=True)
        for q in np.linspace(0.0, 1.0, round(max(s1 - s0, t1 - t0) / 4.0) + 1):
            s, t = s0 + 0.15 + (s1 - s0 - 0.3) * q, t0 + 0.15 + (t1 - t0 - 0.3) * q
            f.box(s - 0.2, s + 0.2, floor, floor + 1.05, t - 0.2, t + 0.2, STEP, matte=True)
    s1, t1 = a - 4.2, b - 4.2
    f.box(-s1, s1, floor, eave, -t1, t1, WHITE, matte=True)
    for half, out, turned in ((s1, t1, False), (t1, s1, True)):
        bays = 9
        for k in (-1, 1):
            def piece(m0, m1, y0, y1, deep, colour, gain=0.0) -> None:
                n0, n1 = sorted((k * (out - 0.02), k * (out + deep)))
                f.box(*((n0, n1, y0, y1, m0, m1) if turned else (m0, m1, y0, y1, n0, n1)), colour, gain, matte=not gain)

            for i in range(bays + 1):
                m = -half + 2 * half * i / bays
                piece(m - 0.42, m + 0.42, floor, eave - 1.6, 0.5, PILLAR)
                piece(m - 0.95, m + 0.95, eave - 1.6, eave - 0.9, 0.9, PILLAR)
                piece(m - 1.5, m + 1.5, eave - 0.9, eave - 0.2, 1.4, DOOR)
            for i in range(bays):
                m0, m1 = (-half + 2 * half * (i + j) / bays for j in (0, 1))
                if not turned and k == 1 and 1 < i < 7:
                    piece(m0 + 0.6, m1 - 0.6, floor + 0.2, 7.4, 0.08, LAMPLIGHT, 0.35)
                    for m in np.linspace(m0 + 0.6, m1 - 0.6, 5):
                        piece(m - 0.08, m + 0.08, floor + 0.1, 7.5, 0.16, DOOR)
                    piece(m0 + 0.5, m1 - 0.5, 4.8, 5.0, 0.18, DOOR)
                elif i % 2:
                    piece(m0 + 0.7, m1 - 0.7, floor + 0.3, 7.0, 0.08, DOOR)
            piece(-half - 0.4, half + 0.4, 7.7, 8.4, 0.35, PILLAR)
            piece(-half - 0.4, half + 0.4, eave - 2.2, eave - 1.6, 0.35, DOOR)
    # its ridge runs along the front
    great = Roof(f, -a + 1.0, a - 1.0, -b + 3.6, b - 3.6, eave, 26.4, over=2.6, lift=1.5, hip=0.52, sweep=1.55)
    great.build(SILVER, SILVER_DARK, PILLAR, gold=GOLD, plaster=WHITE, thick=0.7, ridge=(1.4, 1.3))
    _tablet(f, 0.0, 9.6, t1 + 0.9, 2.2, 1.3)


def _tablet(f: Frame, s: float, y: float, t: float, w: float, h: float) -> None:
    """The framed board with a temple's name over its doors."""
    f.box(s - w / 2 - 0.15, s + w / 2 + 0.15, y - h / 2 - 0.15, y + h / 2 + 0.15, t, t + 0.18, GOLD, matte=True)
    f.box(s - w / 2, s + w / 2, y - h / 2, y + h / 2, t + 0.1, t + 0.24, (38, 34, 32), matte=True)


def bell_tower(mesh: Mesh, spec: dict) -> None:
    """The great bell of 1673 under a roof of its own."""
    f = Frame.of(mesh, spec, "bell-tower")
    half = spec["half"][0] - 1.7
    f.prism([(-half, -half), (-half, half), (half, half), (half, -half)], 0.0, 1.3, STONE, matte=True)
    for i in (-1, 1):
        for j in (-1, 1):
            f.tube((i * (half - 0.7), 1.3, j * (half - 0.7)), (i * (half - 1.15), 5.6, j * (half - 1.15)), 0.3, 0.26, DOOR, 8, matte=True)
    for y in (2.4, 5.2):
        r = half - 0.75 if y < 3 else half - 1.0
        for k in (-1, 1):
            f.box(-r, r, y, y + 0.3, k * r - 0.12, k * r + 0.12, DOOR, matte=True)
            f.box(k * r - 0.12, k * r + 0.12, y, y + 0.3, -r, r, DOOR, matte=True)
    lathe(f, (0, 0), [(0.92, 1.9), (0.95, 2.2), (0.86, 3.3), (0.78, 4.3), (0.5, 4.8), (0.0, 4.95)], BRONZE, 16)
    f.box(-0.12, 0.12, 4.8, 5.3, -0.12, 0.12, BRONZE, matte=True)
    f.tube((-0.4, 3.0, half - 0.4), (-0.4, 3.0, 1.1), 0.14, 0.14, DOOR, 8, matte=True)
    # both hang from one beam, the log that strikes the bell on two ropes
    f.box(-0.55, 0.2, 5.2, 5.5, 1.1 - half, half - 1.1, DOOR, matte=True)
    for t in (1.5, half - 1.3):
        f.box(-0.42, -0.38, 3.1, 5.2, t - 0.02, t + 0.02, ROPE, matte=True)
    Roof(f, -half + 0.4, half - 0.4, -half + 0.4, half - 0.4, 5.6, 8.6, over=1.5, lift=0.5, hip=0.5).build(TILE, RIDGE, DOOR, plaster=WHITE)


def temple_court(mesh: Mesh, spec: dict) -> None:
    """The great incense burner before the hall and the stone lanterns down the way to the gate."""
    facing = spec["facing"]
    f = Frame.of(mesh, {"middle": spec["burner"], "facing": facing}, "burner")
    lathe(f, (0, 0), [(0.75, 0.0), (0.7, 0.5), (0.5, 0.55), (1.05, 1.0), (1.2, 1.5), (1.15, 1.75), (1.0, 1.75), (0.95, 1.6)], (74, 76, 74), 14)
    f.cap([(0.95 * np.cos(k), 0.95 * np.sin(k)) for k in np.linspace(0, 2 * np.pi, 14, endpoint=False)], 1.62, (176, 170, 160), matte=True)
    for at in spec["lanterns"]:
        g = Frame.of(mesh, {"middle": at, "facing": facing}, "lantern")
        lathe(g, (0, 0), [(0.5, 0.0), (0.46, 0.3), (0.2, 0.4), (0.17, 1.3), (0.42, 1.45), (0.42, 1.55)], STONE, 6)
        g.box(-0.24, 0.24, 1.55, 1.95, -0.24, 0.24, LAMPLIGHT, gain=0.5)
        lathe(g, (0, 0), [(0.62, 1.92), (0.6, 2.02), (0.16, 2.35), (0.1, 2.4), (0.12, 2.5), (0.0, 2.66)], STONE_DARK, 6)


def jizo(mesh: Mesh, spec: dict) -> None:
    """A row of small stone figures with red caps and bibs, each with a pinwheel."""
    for number, (a, b) in enumerate(spec["rows"]):
        a, b = np.asarray(a), np.asarray(b)
        length = float(np.linalg.norm(b - a))
        f = Frame.of(mesh, {"middle": ((a + b) / 2).tolist(), "facing": spec["facing"]}, f"jizo-{number}")
        f.box(-length / 2, length / 2, 0.0, 0.35, -0.5, 0.5, STONE_DARK, matte=True)
        count = int(length / 0.8)
        for i in range(count):
            s = (i - (count - 1) / 2) * 0.8
            lathe(f, (s, 0.0), [(0.17, 0.35), (0.16, 0.62), (0.1, 0.72), (0.13, 0.82), (0.1, 0.93)], STEP, 6)
            lathe(f, (s, 0.0), [(0.15, 0.87), (0.12, 0.97), (0.0, 1.0)], CAP_RED, 6)
            f.face([(s - 0.12, 0.52, 0.175), (s + 0.12, 0.52, 0.175), (s + 0.09, 0.71, 0.14), (s - 0.09, 0.71, 0.14)], CAP_RED, matte=True)
            if i % 2:
                colour = ((60, 140, 200), (236, 180, 40), (230, 90, 130), (90, 170, 90))[i // 2 % 4]
                f.both([(s + 0.3, 0.72, 0.1), (s + 0.42, 0.6, 0.1), (s + 0.54, 0.72, 0.1), (s + 0.42, 0.84, 0.1)], colour)
                f.box(s + 0.41, s + 0.43, 0.35, 0.72, 0.08, 0.1, WHITE, matte=True)


def sangedatsumon(mesh: Mesh, spec: dict) -> None:
    """Zojoji's outer gate: three ways through between red pillars, a hall over them, and a stair in a house at either end."""
    f = Frame.of(mesh, spec, "sangedatsumon")
    half, deep = 9.6, 4.2
    f.box(-half - 1.0, half + 1.0, 0.0, 0.1, -deep - 1.0, deep + 1.0, STONE, matte=True)
    posts = [s * half for s in (-1.0, -0.59, -0.2, 0.2, 0.59, 1.0)]
    for s in posts:
        for t in (-deep, 0.0, deep):
            f.tube((s, 0.1, t), (s, 7.0, t), 0.42, 0.4, VERMILION, 10, matte=True, caps=False)
            f.tube((s, 0.05, t), (s, 0.4, t), 0.62, 0.55, STONE_DARK, 10, matte=True)
    # the closed bays at the ends, the beams over the ways, and the doors that stand open
    for k in (-1, 1):
        f.box(*sorted((k * posts[-2], k * half)), 0.1, 6.9, -deep + 0.1, deep - 0.1, WHITE, matte=True)
        for t in (-deep, deep):
            for y in (2.6, 4.9):
                f.box(*sorted((k * posts[-2], k * half)), y, y + 0.35, t - 0.2, t + 0.2, VERMILION, matte=True)
    for s in (posts[1], posts[2], posts[3], posts[4]):
        f.box(s - 0.1, s + 0.1, 0.3, 4.7, -3.6, -0.5, VERMILION_DARK, matte=True)
    for t in (-deep, 0.0, deep):
        for y, high, thick in ((4.9, 0.55, 0.3), (6.3, 0.7, 0.34)):
            f.box(-half - 0.5, half + 0.5, y, y + high, t - thick / 2, t + thick / 2, VERMILION, matte=True)
    f.box(-half, half, 6.9, 7.3, -deep, deep, VERMILION_DARK, matte=True)
    _brackets(f, half, deep, 7.0)
    skirt(f, half, deep, 7.9, TILE, RIDGE, VERMILION, reach=3.9, rise=1.9, lift=0.7)
    # the upper storey with its gallery
    f.box(-half - 1.1, half + 1.1, 9.5, 9.8, -deep - 1.1, deep + 1.1, VERMILION_DARK, matte=True)
    for y in (10.2, 10.7):
        for k in (-1, 1):
            f.box(-half - 1.0, half + 1.0, y, y + 0.12, k * (deep + 1.0) - 0.06, k * (deep + 1.0) + 0.06, VERMILION, matte=True)
            f.box(k * (half + 1.0) - 0.06, k * (half + 1.0) + 0.06, y, y + 0.12, -deep - 1.0, deep + 1.0, VERMILION, matte=True)
    for s, t in [*((s, k * (deep + 1.0)) for s in np.linspace(-half - 1.0, half + 1.0, 8) for k in (-1, 1)), (-half - 1.0, 0.0), (half + 1.0, 0.0)]:
        f.box(s - 0.08, s + 0.08, 9.8, 10.95, t - 0.08, t + 0.08, VERMILION, matte=True)
    s1, t1 = half - 0.4, deep - 0.4
    f.box(-s1, s1, 9.8, 14.4, -t1, t1, WHITE, matte=True)
    for s in posts:
        for k in (-1, 1):
            f.box(s * s1 / half - 0.28, s * s1 / half + 0.28, 9.8, 13.6, k * t1 - 0.2, k * t1 + 0.2, VERMILION, matte=True)
    for i, (s0, s2) in enumerate(zip(posts, posts[1:])):
        for k in (-1, 1):
            f.box(s0 * s1 / half + 0.5, s2 * s1 / half - 0.5, 10.1, 12.6, *sorted((k * t1, k * (t1 + 0.08))), VERMILION_DARK if i in (1, 2, 3) else (92, 120, 96), matte=True)
    for k in (-1, 1):
        for t in (-t1, 0.0, t1):
            f.box(*sorted((k * s1, k * (s1 + 0.2))), 9.8, 13.6, t - 0.28, t + 0.28, VERMILION, matte=True)
    f.box(-s1 - 0.3, s1 + 0.3, 13.0, 13.5, -t1 - 0.25, t1 + 0.25, VERMILION, matte=True)
    _brackets(f, s1, t1, 13.6)
    Roof(f, -s1, s1, -t1, t1, 14.6, 21.0, over=3.9, lift=1.3, hip=0.55, sweep=1.5).build(TILE, RIDGE, VERMILION, gold=GOLD, plaster=WHITE, thick=0.45, ridge=(0.9, 0.9))
    _tablet(f, 0.0, 12.0, t1 + 1.2, 1.7, 1.1)
    # the houses over the stairs, joined to the gate by a wall
    for k in (-1, 1):
        s = k * 20.6
        f.box(s - 4.6, s + 4.6, 0.0, 5.4, -3.2, 3.2, WHITE, matte=True)
        for q in np.linspace(-4.6, 4.6, 4):
            for t in (-3.2, 3.2):
                f.box(s + q - 0.18, s + q + 0.18, 0.0, 5.2, t - 0.16, t + 0.16, VERMILION, matte=True)
        for t in (-3.2, 3.2):
            f.box(s - 4.7, s + 4.7, 4.7, 5.2, t - 0.2, t + 0.2, VERMILION, matte=True)
        Roof(f, s - 4.6, s + 4.6, -3.2, 3.2, 5.4, 8.6, over=1.5, lift=0.5, hip=0.45).build(TILE, RIDGE, VERMILION, plaster=WHITE)
        f.box(*sorted((k * (half + 0.4), k * 16.0)), 0.0, 3.0, -0.35, 0.35, WHITE, matte=True)
        f.box(*sorted((k * (half + 0.4), k * 16.0)), 3.0, 3.35, -0.8, 0.8, TILE, matte=True)


def _brackets(f: Frame, half: float, deep: float, y: float) -> None:
    """The blocks that carry the eaves, in two steps outwards."""
    for out, low, high in ((0.5, 0.0, 0.5), (1.3, 0.45, 0.95)):
        for s in np.linspace(-half, half, 12):
            for k in (-1, 1):
                f.box(s - 0.22, s + 0.22, y + low, y + high, *sorted((k * (deep - 0.2), k * (deep + out))), VERMILION, matte=True)
        for t in np.linspace(-deep, deep, 5):
            for k in (-1, 1):
                f.box(*sorted((k * (half - 0.2), k * (half + out))), y + low, y + high, t - 0.22, t + 0.22, VERMILION, matte=True)


def daimon(mesh: Mesh, spec: dict) -> None:
    f = Frame.of(mesh, spec, "daimon")
    half = spec["half"]
    for k in (-1, 1):
        for t, r in ((0.0, 0.5), (-1.3, 0.26), (1.3, 0.26)):
            f.tube((k * half, 0.0, t), (k * half, 6.4 if t == 0 else 4.6, t), r, r * 0.95, VERMILION, 10, matte=True)
        for y in (2.2, 4.0):
            f.box(k * half - 0.12, k * half + 0.12, y, y + 0.35, -1.5, 1.5, VERMILION, matte=True)
    f.box(-half - 1.1, half + 1.1, 5.2, 5.8, -0.3, 0.3, VERMILION, matte=True)
    f.box(-half - 1.5, half + 1.5, 6.3, 6.95, -0.42, 0.42, VERMILION, matte=True)
    f.box(-half, half, 5.8, 6.3, -0.12, 0.12, WHITE, matte=True)
    for s in np.linspace(-half, half, 9):
        f.box(s - 0.16, s + 0.16, 6.9, 7.3, -1.5, 1.5, VERMILION, matte=True)
    Roof(f, -half - 0.8, half + 0.8, -1.2, 1.2, 7.3, 9.6, over=1.2, lift=0.5, hip=0.0).build(TILE, RIDGE, VERMILION, gold=GOLD, plaster=WHITE)
    _tablet(f, 0.0, 6.0, 0.45, 1.5, 0.95)


BUILDERS: dict = {"tokyo_tower": tokyo_tower, "tokyo_tower_lattice": tokyo_tower_lattice, "daiden": daiden, "bell_tower": bell_tower,
                  "temple_court": temple_court, "jizo": jizo, "sangedatsumon": sangedatsumon, "daimon": daimon}
