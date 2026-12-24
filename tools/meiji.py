"""Meiji Shrine and its approaches: torii of plain cypress, the barrel racks, and the halls, gates, corridors, lanterns
and camphor trees of the shrine, all unpainted wood and white plaster under green copper.

Each builder draws in the axes of its spec: `x`, `z` and `axis` (the direction of its s axis), t towards its front.
"""
import numpy as np

from common import rng
from drawing import Frame, Roof
from meshes import Mesh

# sRGB
TORII, TORII_END = (120, 92, 70), (58, 46, 40)
WOOD, WOOD_DARK, PLASTER = (170, 138, 102), (112, 88, 66), (212, 206, 190)
COPPER, COPPER_DARK = (104, 150, 132), (70, 110, 98)
STONE, STONE_DARK, GRAVEL = (160, 156, 148), (112, 108, 102), (186, 180, 166)
GOLD, BRONZE, SHADOW = (218, 178, 86), (84, 74, 56), (38, 30, 26)
CLOTH, LAMP = (236, 232, 222), (255, 196, 112)


def _frame(mesh: Mesh, spec: dict) -> Frame:
    """The axes of the model that `spec` places."""
    return Frame(mesh, spec["x"], spec["z"], spec["axis"], spec["model"])


def _disc(f: Frame, s: float, y: float, t: float, radius: float, color, front: bool = True, sides: int = 10) -> None:
    """An upright disc facing the front or the back."""
    ring = [(s + radius * np.cos(a), y + radius * np.sin(a), t) for a in np.arange(sides) * 2 * np.pi / sides]
    f.face(ring if front else ring[::-1], color, matte=True)


def torii(mesh: Mesh, spec: dict) -> None:
    """A myojin torii of bare timber, its axis along the lintel."""
    f = _frame(mesh, spec)
    height, span, length, thick = (spec[k] for k in ("height", "span", "length", "thick"))
    half = length / 2
    cap, lintel = thick * 0.62, thick * 0.5
    sweep = thick * 0.6

    def rise(s: float) -> float:
        """How far the lintels curve up towards their ends."""
        return sweep * max(abs(s) - span * 0.25, 0.0) ** 2 / (half - span * 0.25) ** 2

    cap_low = height - sweep - cap - 0.1
    lintel_low = cap_low - lintel
    for k in (1, -1):
        foot, top = k * span / 2, k * (span / 2 - thick * 0.18)
        f.tube((foot, 0.0, 0), (foot, 0.32, 0), thick * 0.82, thick * 0.74, STONE, 10)
        f.tube((foot, 0.32, 0), (foot - k * 0.01, 0.95, 0), thick * 0.55, thick * 0.55, TORII_END, 10)
        f.tube((foot - k * 0.01, 0.95, 0), (top, lintel_low + rise(top) + 0.1, 0), thick / 2, thick * 0.43, TORII, 10)
    # the tie beam runs through both posts, held by wedges, and a strut stands on its middle
    low, tall = lintel_low - thick * 1.55, thick * 0.6
    reach = span / 2 + thick * 1.25
    f.box(-reach, reach, low, low + tall, -thick * 0.2, thick * 0.2, TORII)
    for k in (1, -1):
        for side in (1, -1):
            s = k * (span / 2 - thick * 0.1) + side * thick * 0.58
            f.box(s - 0.14, s + 0.14, low + tall, low + tall + thick * 0.22, -thick * 0.26, thick * 0.26, TORII_END)
        f.box(k * reach - 0.05, k * reach + 0.05, low + 0.04, low + tall - 0.04, -thick * 0.23, thick * 0.23, TORII_END)
    f.box(-thick * 0.34, thick * 0.34, low + tall, lintel_low, -thick * 0.18, thick * 0.18, TORII)

    def bar(low_y: float, tall_y: float, deep: float, end: float, slant: float, color) -> None:
        sections = []
        for s in np.linspace(-end, end, 11):
            # the ends are cut on a slant: longer above than below
            foot = s - np.sign(s) * slant if abs(abs(s) - end) < 1e-6 else s
            sections.append([(foot, low_y + rise(foot), -deep / 2), (s, low_y + tall_y + rise(s), -deep / 2),
                             (s, low_y + tall_y + rise(s), deep / 2), (foot, low_y + rise(foot), deep / 2)])
        f.loft(sections, color)

    bar(lintel_low, lintel, thick * 0.66, half - thick * 0.55, thick * 0.18, TORII)
    bar(cap_low, cap, thick * 0.86, half, thick * 0.32, TORII)
    bar(cap_low + cap, 0.14, thick * 1.02, half + 0.08, 0.02, TORII_END)
    # three gilt chrysanthemum crests on each face
    for s in (-span * 0.34, 0.0, span * 0.34):
        for front in (True, False):
            t = thick * (0.43 if front else -0.43) + (0.03 if front else -0.03)
            _disc(f, s, cap_low + cap / 2 + rise(s), t, cap * 0.4, GOLD, front, 12)
            _disc(f, s, cap_low + cap / 2 + rise(s), t + (0.02 if front else -0.02), cap * 0.11, TORII_END, front, 6)


def barrels(mesh: Mesh, spec: dict) -> None:
    """A rack of offered barrels, its front towards the path: straw-wrapped sake casks, or wine casks on their sides."""
    f = _frame(mesh, spec)
    half, wine = spec["length"] / 2, spec["kind"] == "wine"
    top = 3.2
    f.box(-half, half, 0.0, 0.28, -0.95, 0.95, STONE_DARK)
    f.box(-half + 0.1, half - 0.1, 0.28, top, -0.35, -0.2, WOOD_DARK)
    for s in np.linspace(-half + 0.08, half - 0.08, int(spec["length"] / 4.2) + 2):
        f.box(s - 0.08, s + 0.08, 0.28, top, 0.74, 0.92, TORII_END)
        f.box(s - 0.08, s + 0.08, 0.28, top, -0.92, -0.74, TORII_END)
    (_wine_casks if wine else _sake_casks)(f, half - 0.2)
    # a narrow roof over the whole rack
    f.box(-half, half, top, top + 0.16, -1.0, 0.99, TORII_END)
    Roof(f, -half + 0.2, half - 0.2, -0.75, 0.75, top + 0.2, top + 0.75, over=0.25, lift=0.0, hip=0.0, sweep=1.0,
         coarse=True).build(
        COPPER_DARK, TORII_END, WOOD_DARK, thick=0.08, ridge=(0.3, 0.2))


def _sake_casks(f: Frame, half: float) -> None:
    """Three rows of casks in white straw cloth, each with a brewer's mark that no real brewer has."""
    radius, tall, pitch = 0.48, 0.86, 0.94
    count = int(2 * half / 1.1)
    white, rope, straw = (232, 228, 214), (150, 118, 70), (196, 166, 108)
    inks = [(188, 40, 34), (32, 62, 132), (34, 28, 26), (198, 148, 38), (38, 108, 70)]
    g = rng("sake")
    angles = np.radians((-112.5, -67.5, -22.5, 22.5, 67.5, 112.5))
    for row in range(3):
        y = 0.28 + row * pitch
        if row:
            f.box(-half, half, y - 0.05, y, -0.2, 0.86, WOOD_DARK)
        for n in range(count):
            mid = -half + (n + 0.5) * 2 * half / count
            ring = [(mid + radius * np.sin(a), 0.5 + radius * np.cos(a)) for a in angles]
            for (s0, t0), (s1, t1) in zip(ring, ring[1:]):
                f.face([(s0, y, t0), (s1, y, t1), (s1, y + tall, t1), (s0, y + tall, t0)], white, matte=True)
            a, b = ring[2], ring[3]
            f.face([(a[0], y + 0.07, a[1] + 0.02), (b[0], y + 0.07, b[1] + 0.02), (b[0], y + 0.16, b[1] + 0.02),
                    (a[0], y + 0.16, a[1] + 0.02)], rope, matte=True)
            f.face([(s, y + tall, t) for s, t in ring[::-1]], straw, matte=True)
            ink, shape, t = g.choice(inks), g.randrange(5), 0.5 + radius * 1.06
            cy = y + tall / 2
            if shape == 0:
                _disc(f, mid, cy, t, 0.19, ink, sides=8)
            elif shape == 1:
                diamond = [(mid - 0.19, cy, t), (mid, cy - 0.2, t), (mid + 0.19, cy, t), (mid, cy + 0.2, t)]
                f.face(diamond, ink, matte=True)
            elif shape == 2:
                for s in (mid - 0.1, mid + 0.06):
                    f.face([(s, cy - 0.19, t), (s + 0.08, cy - 0.17, t), (s + 0.06, cy + 0.19, t),
                            (s - 0.01, cy + 0.18, t)], ink, matte=True)
            elif shape == 3:
                _disc(f, mid, cy, t, 0.21, ink, sides=8)
                _disc(f, mid, cy, t + 0.012, 0.1, white, sides=6)
            else:
                for y0, y1 in ((cy - 0.19, cy - 0.11), (cy - 0.04, cy + 0.2)):
                    f.face([(mid - 0.17, y0, t), (mid + 0.17, y0, t), (mid + 0.17, y1, t), (mid - 0.17, y1, t)], ink,
                           matte=True)


def _wine_casks(f: Frame, half: float) -> None:
    """Three rows of oak casks lying with a head to the path."""
    radius, pitch = 0.46, 0.96
    count = int(2 * half / 1.1)
    oak, belly, hoop, label = (178, 132, 84), (134, 92, 56), (64, 56, 50), (230, 222, 196)
    g = rng("wine")
    angles = np.arange(6) * np.pi / 3
    for row in range(3):
        y = 0.28 + radius + row * pitch
        for n in range(count):
            mid = -half + (n + 0.5) * 2 * half / count

            def ring(r: float, t: float) -> list:
                return [(mid + r * np.cos(a), y + r * np.sin(a), t) for a in angles]

            head, rim, waist = ring(radius * 0.86, 0.86), ring(radius, 0.8), ring(radius * 1.07, 0.35)
            f.face(head, oak, matte=True)
            for i in range(6):
                j = (i + 1) % 6
                f.face([rim[i], rim[j], head[j], head[i]], hoop, matte=True)
                if i < 3:  # the upper half is all that shows of the belly
                    f.face([waist[i], waist[j], rim[j], rim[i]], belly, matte=True)
            ink = g.choice([label, label, (150, 36, 40), (40, 56, 110), (180, 140, 50)])
            _disc(f, mid, y - 0.04, 0.88, 0.17, ink, sides=6)


# ---- the shrine


def _post(f: Frame, s: float, t: float, y0: float, y1: float, radius: float = 0.18, sides: int = 8) -> None:
    """A round post of bare wood."""
    f.tube((s, y0, t), (s, y1, t), radius, radius * 0.94, WOOD, sides, caps=False)


def _lantern(f: Frame, s: float, y: float, t: float, size: float = 0.5) -> None:
    """A bronze lantern hanging from an eave, its paper aglow."""
    half = size * 0.34
    f.tube((s, y - size * 0.36, t), (s, y + size * 0.3, t), half, half, LAMP, 4, gain=1.5, caps=False)
    f.tube((s, y + size * 0.3, t), (s, y + size * 0.62, t), half * 1.8, 0.0, BRONZE, 4)
    f.tube((s, y - size * 0.5, t), (s, y - size * 0.36, t), half * 0.7, half * 1.15, BRONZE, 4, caps=False)


def _bays(start: float, end: float, pitch: float) -> np.ndarray:
    """Positions from `start` to `end` that divide the way into equal bays of about `pitch`."""
    return np.linspace(start, end, max(round((end - start) / pitch), 1) + 1)


def _plaster_wall(f: Frame, s0: float, s1: float, t: float, facing: int, y0: float, y1: float, window=None) -> None:
    """A wall of plaster panels in a timber frame at depth t, its face towards `facing` (1 or -1 along t). `window`
    (bottom, top) opens a lattice window in every bay."""
    back = t - facing * 0.14
    f.box(s0, s1, y0, y1, min(t, back), max(t, back), PLASTER)
    # the layers stand further apart than positions are rounded to in the tiles, 3 cm at most
    face = t + facing * 0.04
    posts = _bays(s0, s1, 2.7)

    def panel(a: float, b: float, low: float, high: float, color, out: float) -> None:
        z = face + facing * out
        pts = [(a, low, z), (b, low, z), (b, high, z), (a, high, z)]
        f.face(pts if facing > 0 else pts[::-1], color, matte=True)

    panel(s0, s1, y0, y0 + 0.5, WOOD_DARK, 0.0)
    panel(s0, s1, y1 - 0.34, y1, WOOD, 0.01)
    for s in posts:
        panel(s - 0.14, s + 0.14, y0, y1, WOOD, 0.06)
    if window:
        low, high = window
        for a, b in zip(posts, posts[1:]):
            left, right = a + 0.4, b - 0.4
            if right - left < 0.5:
                continue
            panel(left - 0.08, right + 0.08, low - 0.1, high + 0.1, WOOD, 0.0)
            panel(left, right, low, high, SHADOW, 0.04)
            for s in _bays(left, right, 0.6)[1:-1]:
                panel(s - 0.035, s + 0.035, low, high, WOOD_DARK, 0.08)


def corridor(mesh: Mesh, spec: dict) -> None:
    """A roofed corridor: a latticed wall at the back, open posts towards the court (`court` is that side of t). The
    lattice shows on the side of the wall away from the court, or towards it when `inside`. A `far` corridor, that
    nobody comes near, is a plain closed body under the same roof."""
    f = _frame(mesh, spec)
    half, deep, court = spec["w"] / 2, spec["d"] / 2, spec["court"]
    eave, reach = 4.3, spec["reach"]
    roof = Roof(f, -half - reach[0], half + reach[1], -deep, deep, eave + 0.3, eave + 0.3 + deep * 0.62, over=0.9,
                lift=0.3, hip=0.0, sweep=1.35, coarse=True)
    if spec.get("far"):
        f.box(-half, half, 0.0, eave, -deep + 0.2, deep - 0.2, PLASTER)
        roof.build(COPPER, COPPER_DARK, WOOD_DARK, plaster=PLASTER, thick=0.26)
        return
    f.box(-half, half, 0.0, 0.3, -deep, deep, STONE)
    facing = court if spec.get("inside") else -court
    _plaster_wall(f, -half + 0.14, half - 0.14, -court * (deep - 0.22), facing, 0.3, eave, window=(1.35, 2.8))
    front = court * (deep - 0.3)
    posts = _bays(-half + 0.2, half - 0.2, 2.7)
    for n, s in enumerate(posts):
        _post(f, s, front, 0.3, eave - 0.3, 0.19, 4)
        if n % 5 == 1:
            _lantern(f, s + 1.2 if s + 1.2 < half else s - 1.2, 3.35, front + court * 0.35, 0.42)
    # up into the roof, or the sky would show between the two
    f.box(-half, half, eave - 0.34, eave + 0.25, front - 0.14, front + 0.14, WOOD)
    f.box(-half + 0.2, half - 0.2, 0.86, 0.98, front - 0.06, front + 0.06, WOOD)
    f.cap([(-half, -deep), (half, -deep), (half, deep), (-half, deep)], eave + 0.02, WOOD_DARK, down=True)
    for end, closed in ((-1, spec["ends"][0]), (1, spec["ends"][1])):
        if closed:
            f.box(end * half - 0.16, end * half + 0.16, 0.3, eave, -deep + 0.1, deep - 0.1, PLASTER)
            for t in (-deep + 0.1, 0.0, deep - 0.1):
                f.box(end * half - 0.2, end * half + 0.2, 0.3, eave, t - 0.14, t + 0.14, WOOD)
    roof.build(COPPER, COPPER_DARK, WOOD_DARK, plaster=PLASTER, thick=0.26)


def hall(mesh: Mesh, spec: dict) -> None:
    """A shrine building seen from afar: plaster walls in a timber frame under a hipped and gabled copper roof."""
    f = _frame(mesh, spec)
    half, deep, eave = spec["w"] / 2, spec["d"] / 2, spec["eave"]
    f.box(-half, half, 0.0, eave - 0.05, -deep, deep, PLASTER)
    for y0, y1, color in ((0.0, 0.6, STONE_DARK), (eave - 0.6, eave - 0.05, WOOD)):
        f.box(-half - 0.06, half + 0.06, y0, y1, -deep - 0.06, deep + 0.06, color)
    for side in (1, -1):
        posts = _bays(-half + 0.3, half - 0.3, 6.0)
        z = side * (deep + 0.08)

        def panel(a: float, b: float, low: float, high: float, color) -> None:
            pts = [(a, low, z), (b, low, z), (b, high, z), (a, high, z)]
            f.face(pts if side > 0 else pts[::-1], color, matte=True)

        for s in posts:
            panel(s - 0.2, s + 0.2, 0.6, eave - 0.6, WOOD)
        for a, b in zip(posts, posts[1:]):
            panel(a + 0.9, b - 0.9, 1.4, min(2.9, eave - 1.0), SHADOW)
    over = min(2.0, 0.4 + 0.08 * min(spec["w"], spec["d"]))
    Roof(f, -half, half, -deep, deep, eave + 0.1, spec["ridge"], over=over, lift=0.25 + over * 0.3, hip=0.5,
         coarse=True).build(COPPER, COPPER_DARK, WOOD_DARK, plaster=PLASTER)


def honden(mesh: Mesh, spec: dict) -> None:
    """The main sanctuary: a hall with crossed finials and billets along its ridge."""
    hall(mesh, spec)
    f = _frame(mesh, spec)
    half, ridge = spec["w"] / 2, spec["ridge"]
    for s in np.linspace(-half * 0.55, half * 0.55, 5):
        f.tube((s, ridge + 0.62, -0.9), (s, ridge + 0.62, 0.9), 0.24, 0.24, GOLD, 8)
    for end in (1, -1):
        s = end * half * 0.82
        for side in (1, -1):
            f.beam([(s + side * 0.15, ridge, -side * 0.9), (s + side * 0.15, ridge + 2.3, side * 1.1)], 0.2, 0.26, GOLD)


def haiden(mesh: Mesh, spec: dict) -> None:
    """The worship hall facing the court: a platform with steps, an open front hung with a crested curtain and one
    great sweeping roof with a gable over the steps."""
    f = _frame(mesh, spec)
    half, deep = spec["w"] / 2, spec["d"] / 2
    floor, beam = 0.9, 5.2
    front = deep - 1.2  # where the platform ends and the steps begin
    steps = 6.0
    f.box(-half, half, 0.0, floor, -deep, front, STONE)
    for n in range(3):
        f.box(-steps, steps, 0.0, floor - 0.3 * n, front + 0.4 * n, front + 0.4 * (n + 1), STONE if n % 2 else GRAVEL)
    for side in (1, -1):
        f.box(side * steps - 0.18, side * steps + 0.18, 0.0, floor + 0.55, front, deep, STONE_DARK)
        # the railing along the edge of the platform, beside the steps
        a, b = side * (steps + 0.2), side * (half - 0.15)
        for s in _bays(min(a, b), max(a, b), 2.0):
            f.box(s - 0.08, s + 0.08, floor, floor + 0.95, front - 0.26, front - 0.1, WOOD)
            f.box(s - 0.1, s + 0.1, floor + 0.95, floor + 1.1, front - 0.28, front - 0.08, GOLD)
        for y in (floor + 0.42, floor + 0.8):
            f.box(min(a, b), max(a, b), y, y + 0.09, front - 0.23, front - 0.13, WOOD)
    # the front row of columns and the hall behind them, its doors open on a lamplit dark
    row = front - 0.9
    for side in (1, -1):
        for s in (2.9, 6.3, 9.4, half - 0.4):
            _post(f, side * s, row, floor, beam, 0.3, 6)
            f.box(side * s - 0.42, side * s + 0.42, beam - 0.3, beam, row - 0.42, row + 0.42, WOOD_DARK)
    f.box(-half, half, beam, beam + 0.6, row - 0.24, row + 0.24, WOOD)
    inner = row - 4.5
    _plaster_wall(f, -half + 0.3, -steps, inner, 1, floor, beam, window=(2.0, 3.8))
    _plaster_wall(f, steps, half - 0.3, inner, 1, floor, beam, window=(2.0, 3.8))
    f.box(-steps, steps, floor, beam, inner - 1.6, inner - 1.5, SHADOW)
    for s in (-steps, -steps / 3, steps / 3, steps):
        f.box(s - 0.2, s + 0.2, floor, beam, inner - 0.2, inner + 0.2, WOOD)
    f.box(-steps, steps, 3.9, 4.5, inner - 0.12, inner + 0.12, WOOD)
    for s in (-4.0, 0.0, 4.0):
        f.face([(s - 1.5, 2.9, inner - 0.1), (s + 1.5, 2.9, inner - 0.1), (s + 1.5, 3.9, inner - 0.1),
                (s - 1.5, 3.9, inner - 0.1)], (164, 138, 76), matte=True)
        _lantern(f, s, 4.3, inner + 0.6, 0.55)
    _disc(f, 0.0, 2.3, inner - 1.45, 0.55, GOLD, sides=20)
    f.cap([(-half, -deep), (half, -deep), (half, front), (-half, front)], beam + 0.55, WOOD_DARK, down=True)
    # the offering box
    f.box(-1.5, 1.5, floor, floor + 0.85, row - 0.2, row + 0.55, WOOD_DARK)
    for s in np.linspace(-1.3, 1.3, 9):
        f.box(s - 0.05, s + 0.05, floor + 0.85, floor + 0.92, row - 0.15, row + 0.5, TORII_END)
    # white curtain under the front beam, gathered between the columns, with gilt crests
    edges = [-half + 0.4, -9.4, -6.3, -2.9, 2.9, 6.3, 9.4, half - 0.4]
    for a, b in zip(edges, edges[1:]):
        drop = [(s, beam - 0.55 - 0.45 * np.sin(np.pi * k / 6), row + 0.3) for k, s in enumerate(np.linspace(a, b, 7))]
        for (s0, y0, z), (s1, y1, _) in zip(drop, drop[1:]):
            f.both([(s0, y0, z), (s1, y1, z), (s1, beam, z), (s0, beam, z)], CLOTH)
        _disc(f, (a + b) / 2, beam - 0.42, row + 0.33, 0.3, (132, 98, 158), sides=16)
    for side in (1, -1):
        turned = Frame(mesh, *f.at(side * (half - 0.15), 0, (row - deep) / 2)[0::2], f.v * -side, spec["model"])
        length = (row + deep) / 2
        _plaster_wall(turned, -length + 0.1, length - 0.1, 0.0, 1, floor, beam, window=(2.0, 3.8))
    _plaster_wall(f, -half + 0.3, half - 0.3, -deep + 0.15, -1, floor, beam)
    # the wall above the beams, up to the eaves
    f.box(-half + 0.2, half - 0.2, beam + 0.6, 6.4, -deep + 0.2, row, PLASTER)
    for s in _bays(-half + 0.4, half - 0.4, 3.1):
        f.box(s - 0.3, s + 0.3, beam + 0.6, 6.4, row - 0.05, row + 0.3, WOOD_DARK)
    main = Roof(f, -half, half, -deep, row + 0.3, 6.5, 13.6, over=3.0, lift=1.5, hip=0.5, sweep=1.6)
    main.build(COPPER, COPPER_DARK, WOOD_DARK, gold=GOLD, plaster=PLASTER)
    _gable(f, 0.0, deep + 0.6, row - 6.5, 5.6, 7.5, 11.4)
    # the porch roof over the head of the steps
    for side in (1, -1):
        _post(f, side * (steps + 0.35), front + 0.5, floor + 0.5, 4.7, 0.26)
    f.box(-steps - 0.8, steps + 0.8, 4.4, 4.72, front + 0.3, front + 0.7, WOOD)
    low, high = 4.75, 6.5
    porch = [(-steps - 1.6, low, deep + 1.6), (steps + 1.6, low, deep + 1.6), (steps + 1.0, high, row + 2.0),
             (-steps - 1.0, high, row + 2.0)]
    f.face(porch, COPPER, matte=True)
    f.face([(s, y - 0.25, t) for s, y, t in porch][::-1], WOOD_DARK, matte=True)
    for i in range(4):
        (s0, y0, t0), (s1, y1, t1) = porch[i], porch[(i + 1) % 4]
        f.face([(s0, y0 - 0.25, t0), (s1, y1 - 0.25, t1), (s1, y1, t1), (s0, y0, t0)], COPPER_DARK, matte=True)


def _gable(f: Frame, s: float, front: float, back: float, half: float, low: float, top: float) -> None:
    """A small gable breaking forward out of a roof slope, its face at t = `front`."""
    feet = (s - half, low, front), (s + half, low, front)
    apex, rear = (s, top, front), (s, top, back)
    inset = front - 0.45
    f.face([(s - half + 0.6, low + 0.15, inset), (s + half - 0.6, low + 0.15, inset), (s, top - 0.45, inset)], PLASTER,
           matte=True)
    _disc(f, s, low + (top - low) * 0.4, inset + 0.04, 0.55, GOLD, sides=16)
    for k, foot in zip((-1, 1), feet):
        heel = (foot[0], low, back)
        slope = [foot, apex, rear, heel] if k < 0 else [heel, rear, apex, foot]
        f.face(slope, COPPER, matte=True)
        f.both([(foot[0], low - 0.35, front), (s, top - 0.35, front), apex, foot], WOOD_DARK)
    f.beam([(s, top - 0.1, front + 0.15), (s, top - 0.1, back)], 0.45, 0.35, COPPER_DARK, matte=True)


def south_gate(mesh: Mesh, spec: dict) -> None:
    """The two-storeyed gate into the court: round columns, three bays with the middle one open, a railed gallery and
    a great copper roof. The passage runs along t."""
    f = _frame(mesh, spec)
    half, deep, clear = spec["w"] / 2, spec["d"] / 2, spec["passage"] / 2
    outer, row = half - 0.6, deep - 1.0
    under = 5.0
    for s in (-outer, -clear - 0.35, clear + 0.35, outer):
        for t in (-row, 0.0, row):
            f.tube((s, 0.0, t), (s, 0.22, t), 0.48, 0.45, STONE, 10)
            _post(f, s, t, 0.22, under, 0.36)
            f.box(s - 0.55, s + 0.55, under - 0.32, under, t - 0.55, t + 0.55, WOOD_DARK)
    for side in (1, -1):
        a, b = side * (clear + 0.35), side * outer
        a, b = min(a, b), max(a, b)
        for facing in (1, -1):
            _plaster_wall(f, a, b, facing * 0.12, facing, 0.2, under - 0.32)
            # a wooden fence closes each side bay
            t = facing * (row + 0.15)
            for y in (0.45, 1.25):
                f.box(a, b, y, y + 0.12, t - 0.06, t + 0.06, WOOD)
            for s in _bays(a + 0.2, b - 0.2, 0.65):
                f.box(s - 0.05, s + 0.05, 0.0, 1.45, t - 0.05, t + 0.05, WOOD)
        turned = Frame(mesh, *f.at(side * (outer - 0.05), 0, 0)[0::2], f.v * -side, spec["model"])
        _plaster_wall(turned, -row + 0.3, row - 0.3, 0.0, 1, 0.2, under - 0.32)
        # the leaves of the great door stand open, each with a gilt crest
        s = side * (clear + 0.12)
        f.box(s - 0.08, s + 0.08, 0.05, 4.4, -row + 0.4, -0.3, WOOD_DARK)
        ring = [(s - side * 0.1, 2.7 + 0.55 * np.sin(a), -row / 2 + 0.1 + 0.55 * np.cos(a))
                for a in np.arange(16) * np.pi / 8]
        f.face(ring if side > 0 else ring[::-1], GOLD, matte=True)
        _lantern(f, side * 1.7, 4.15, row + 0.2, 0.62)
    # tie beams, the gallery's floor and its railing
    for t in (-row, row):
        f.box(-outer - 0.5, outer + 0.5, under, under + 0.5, t - 0.22, t + 0.22, WOOD)
    for s in (-outer, outer):
        f.box(s - 0.22, s + 0.22, under, under + 0.5, -row, row, WOOD)
    f.box(-clear - 0.3, clear + 0.3, under, under + 0.5, -0.22, 0.22, WOOD)
    wide, far = half + 0.45, deep + 0.3
    f.box(-wide, wide, under + 0.5, under + 0.78, -far, far, WOOD)
    f.cap([(-wide, -far), (wide, -far), (wide, far), (-wide, far)], under + 0.49, WOOD_DARK, down=True)
    deck = under + 0.78
    corners = [(-wide + 0.12, -far + 0.12), (-wide + 0.12, far - 0.12), (wide - 0.12, far - 0.12),
               (wide - 0.12, -far + 0.12)]
    for (s0, t0), (s1, t1) in zip(corners, corners[1:] + corners[:1]):
        count = max(round(np.hypot(s1 - s0, t1 - t0) / 2.4), 1)
        for k in range(count):
            s, t = s0 + (s1 - s0) * k / count, t0 + (t1 - t0) * k / count
            f.box(s - 0.08, s + 0.08, deck, deck + 0.95, t - 0.08, t + 0.08, WOOD)
            f.box(s - 0.11, s + 0.11, deck + 0.95, deck + 1.12, t - 0.11, t + 0.11, GOLD)
        for y in (deck + 0.42, deck + 0.78):
            f.beam([(s0, y, t0), (s1, y, t1)], 0.1, 0.09, WOOD)
    # the upper storey
    wide, far, top = outer - 0.45, row - 0.7, 9.0
    for facing in (1, -1):
        _plaster_wall(f, -wide, wide, facing * far, facing, deck, top, window=(deck + 0.7, top - 1.0))
        turned = Frame(mesh, *f.at(facing * wide, 0, 0)[0::2], f.v * -facing, spec["model"])
        _plaster_wall(turned, -far + 0.2, far - 0.2, 0.0, 1, deck, top, window=(deck + 0.7, top - 1.0))
    for s in _bays(-wide, wide, 1.75):
        for t in (-far, far):
            f.box(s - 0.28, s + 0.28, top - 0.3, top + 0.05, t - 0.45, t + 0.45, WOOD_DARK)
    Roof(f, -wide, wide, -far, far, top + 0.2, 14.0, over=2.7, lift=1.3, hip=0.5, sweep=1.6).build(
        COPPER, COPPER_DARK, WOOD_DARK, gold=GOLD, plaster=PLASTER)


def side_gate(mesh: Mesh, spec: dict) -> None:
    """A smaller gate in the corridor, open to walk through along t."""
    f = _frame(mesh, spec)
    half, deep, clear = spec["w"] / 2, spec["d"] / 2, spec["passage"] / 2
    under = 4.5
    for side in (1, -1):
        for s in (side * (clear + 0.3), side * (half - 0.35)):
            for t in (-deep + 0.4, deep - 0.4):
                _post(f, s, t, 0.0, under, 0.3)
        a, b = side * (clear + 0.35), side * (half - 0.35)
        for facing in (1, -1):
            _plaster_wall(f, min(a, b), max(a, b), facing * 0.1, facing, 0.0, under - 0.5)
        s = side * (clear + 0.12)
        f.box(s - 0.07, s + 0.07, 0.05, 3.6, -deep + 0.6, -0.3, WOOD_DARK)
    for t in (-deep + 0.4, deep - 0.4):
        f.box(-half + 0.1, half - 0.1, under - 0.4, under + 0.1, t - 0.2, t + 0.2, WOOD)
    f.cap([(-half, -deep), (half, -deep), (half, deep), (-half, deep)], under + 0.12, WOOD_DARK, down=True)
    _lantern(f, 0.0, 3.8, 0.0, 0.55)
    Roof(f, -half + 0.3, half - 0.3, -deep + 0.3, deep - 0.3, under + 0.35, under + 3.6, over=1.3, lift=0.7,
         hip=0.5, coarse=True).build(COPPER, COPPER_DARK, WOOD_DARK, gold=GOLD, plaster=PLASTER)


def standing_lantern(mesh: Mesh, spec: dict) -> None:
    """A great bronze lantern on a stone foot."""
    f = _frame(mesh, spec)
    f.tube((0, 0.0, 0), (0, 0.35, 0), 0.68, 0.62, STONE, 6)
    f.tube((0, 0.35, 0), (0, 0.55, 0), 0.46, 0.34, BRONZE, 6)
    f.tube((0, 0.55, 0), (0, 1.75, 0), 0.19, 0.17, BRONZE, 6, caps=False)
    f.tube((0, 1.75, 0), (0, 2.0, 0), 0.24, 0.52, BRONZE, 6)
    f.tube((0, 2.0, 0), (0, 2.55, 0), 0.3, 0.3, LAMP, 6, gain=1.6, caps=False)
    for k in range(4):
        a = (k + 0.5) * np.pi / 2
        s, t = 0.34 * np.cos(a), 0.34 * np.sin(a)
        f.tube((s, 2.0, t), (s, 2.55, t), 0.045, 0.045, BRONZE, 4, caps=False)
    f.tube((0, 2.55, 0), (0, 2.68, 0), 0.62, 0.66, BRONZE, 6)
    f.tube((0, 2.68, 0), (0, 3.05, 0), 0.66, 0.12, COPPER_DARK, 6)
    f.blob((0, 3.18, 0), 0.15, BRONZE, "jewel", squash=1.3, jitter=0.0, fine=False)


def camphors(mesh: Mesh, spec: dict) -> None:
    """The two wedded camphor trees: stout trunks in low fences, one straw rope from one to the other and their crowns
    grown into one."""
    f = _frame(mesh, spec)
    bark, leaves = (110, 92, 70), [(62, 100, 52), (78, 116, 56), (52, 88, 50)]
    g = rng("camphor")
    for n, (s, t) in enumerate(spec["trunks"]):
        lean = -0.5 if n == 0 else 0.5
        f.tube((s, 0.0, t), (s, 0.8, t), 1.15, 0.8, bark, 9, matte=True)
        f.tube((s, 0.8, t), (s + lean * 0.5, 5.0, t), 0.8, 0.6, bark, 9, matte=True)
        fork = (s + lean * 0.5, 5.0, t)
        middle = (s + lean * 2.2, 10.8, t)
        crown = [(0.0, 0.3, 0.0, 5.4)]
        for k in range(6):
            a = k * 2 * np.pi / 6 + n * 0.7 + g.uniform(-0.2, 0.2)
            out = g.uniform(4.0, 5.0)
            crown.append((out * np.cos(a), g.uniform(-1.7, 0.7), out * np.sin(a) * 0.9, g.uniform(3.1, 3.9)))
        crown.append((g.uniform(-1.0, 1.0), g.uniform(2.8, 3.4), g.uniform(-1.0, 1.0), 3.9))
        for k, (ds, dy, dt, radius) in enumerate(crown):
            centre = (middle[0] + ds, middle[1] + dy, middle[2] + dt)
            f.blob(centre, radius, leaves[(k + n) % 3], f"camphor/{n}/{k}", squash=0.74, jitter=0.2,
                   fine=k % 2 == 1 or k == 0)
            if 0 < k < 7 and k % 2:
                f.tube(fork, (centre[0], centre[1] - 0.6, centre[2]), 0.34, 0.14, bark, 6, matte=True)
        # a low fence round the roots
        for a, b in (((-1.5, -1.5), (-1.5, 1.5)), ((-1.5, 1.5), (1.5, 1.5)), ((1.5, 1.5), (1.5, -1.5)),
                     ((1.5, -1.5), (-1.5, -1.5))):
            f.beam([(s + a[0], 0.72, t + a[1]), (s + b[0], 0.72, t + b[1])], 0.09, 0.09, WOOD)
            for k in range(3):
                w = k / 3
                x, z = s + a[0] + (b[0] - a[0]) * w, t + a[1] + (b[1] - a[1]) * w
                f.box(x - 0.06, x + 0.06, 0.0, 0.95, z - 0.06, z + 0.06, WOOD)
    # the sacred rope from trunk to trunk, hung with folded white paper
    (s0, t0), (s1, t1) = spec["trunks"]
    rope = [(s0 + (s1 - s0) * w, 3.5 - 0.7 * 4 * w * (1 - w), t0 + (t1 - t0) * w) for w in np.linspace(0, 1, 9)]
    for a, b in zip(rope, rope[1:]):
        f.tube(a, b, 0.14, 0.14, (206, 180, 122), 6, matte=True, caps=False)
    for s, y, t in rope[2:-2]:
        for k, (ds, dy) in enumerate(((0.0, 0.0), (0.12, -0.24), (0.0, -0.48))):
            top = y - 0.1 + dy
            f.both([(s + ds - 0.09, top - 0.25, t), (s + ds + 0.09, top - 0.25, t), (s + ds + 0.09, top, t),
                    (s + ds - 0.09, top, t)], CLOTH)
    for s, t in spec["trunks"]:
        ring = [(s + 0.82 * np.cos(a), t + 0.82 * np.sin(a)) for a in np.arange(10) * np.pi / 5]
        f.prism(ring, 3.35, 3.65, (206, 180, 122), matte=True)


def temizuya(mesh: Mesh, spec: dict) -> None:
    """The pavilion where hands are rinsed: four posts, a copper roof and a long stone basin."""
    f = _frame(mesh, spec)
    half, deep = spec["w"] / 2, spec["d"] / 2
    for s in (-half + 0.4, half - 0.4):
        for t in (-deep + 0.4, deep - 0.4):
            f.box(s - 0.35, s + 0.35, 0.0, 0.3, t - 0.35, t + 0.35, STONE)
            _post(f, s, t, 0.3, 3.9, 0.22)
    for t in (-deep + 0.4, deep - 0.4):
        f.box(-half + 0.2, half - 0.2, 3.6, 3.95, t - 0.15, t + 0.15, WOOD)
    long, wide = half * 0.5, min(deep * 0.35, 1.0)
    f.box(-long, long, 0.0, 0.95, -wide, wide, STONE)
    f.cap([(-long + 0.18, -wide + 0.18), (long - 0.18, -wide + 0.18), (long - 0.18, wide - 0.18),
           (-long + 0.18, wide - 0.18)], 0.97, (44, 70, 76), matte=True)
    f.cap([(-half, -deep), (half, -deep), (half, deep), (-half, deep)], 4.0, WOOD_DARK, down=True)
    Roof(f, -half, half, -deep, deep, 4.2, 6.4, over=0.9, lift=0.5, hip=0.45, coarse=True).build(
        COPPER, COPPER_DARK, WOOD_DARK, gold=GOLD, plaster=WOOD, thick=0.24)


BUILDERS = {f"meiji_{build.__name__}": build for build in (
    torii, barrels, corridor, hall, honden, haiden, south_gate, side_gate, standing_lantern, camphors, temizuya)}
