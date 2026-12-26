"""The models made by hand in Shinjuku, built into the building chunks: JR's concourses under the tracks, as
monuments_shinjuku.py has planned them.

Everything is drawn in a `Frame` whose `s` runs along a wall or a row and whose `t` comes out of it, to whoever stands
before it on their right and towards them.
"""
import numpy as np

from common import PLAIN, SCREEN, SHOP, rng
from drawing import Frame
from landmarks import snap, uv1
from meshes import Mesh, linear

DECK_UNDER, DECK_TOP = 4.8, 6.0  # as in streets.py, which Blender does not load
# the walls of a passage: the bays reach up to here, under a band with the names
BAY_TOP = 3.72
# how deep a shop or a doorway is set back into its wall
RECESS = 0.3
# how far what lies flat on a wall stands off it: less and the tiles' quantised positions could not tell them apart
FLAT = 0.06

TILE, PIER, BAND, GREEN = (226, 228, 224), (188, 192, 196), (214, 214, 208), (0, 148, 76)
CONCRETE, PLINTH, DARK, STEEL = (158, 154, 146), (96, 94, 90), (36, 38, 44), (184, 188, 196)
YELLOW, WHITE, WARM, COOL = (250, 200, 20), (244, 244, 240), (255, 214, 160), (196, 228, 255)
GROUNDS = [(206, 30, 40), (236, 130, 20), (244, 196, 30), (24, 140, 90), (20, 130, 190), (40, 60, 160),
           (220, 50, 120), (232, 228, 214)]
# steps of a flight
STEPS = 16


def _frame(mesh: Mesh, a, u, key: str) -> Frame:
    return Frame(mesh, float(a[0]), float(a[1]), (float(u[0]), float(u[1])), key)


def panel(f: Frame, s0, s1, y0, y1, t: float, rgb, style: int = PLAIN, scale: float = 0.0, u0: float = 1.7,
          key: str = "", floor: float = 4.0) -> None:
    """An upright rectangle facing +t. uv0.x runs `scale` times the metres along it, so that the joints of the
    plain style become tiles or nothing; uv0.y is its height, as on every wall."""
    pts = [f.at(s0, y0, t), f.at(s1, y0, t), f.at(s1, y1, t), f.at(s0, y1, t)]
    # on a coarse grid: numbers that repeat are far smaller once compressed
    uv0 = [(round((u0 + s * scale) * 2) / 2, snap(y)) for s, y in ((s0, y0), (s1, y0), (s1, y1), (s0, y1))]
    f.mesh.face(pts, linear(rgb), uv0, [uv1(style, key, floor)] * 4)


def glow(f: Frame, s0, s1, y0, y1, t: float, rgb, strength: float = 1.0) -> None:
    f.face([(s0, y0, t), (s1, y0, t), (s1, y1, t), (s0, y1, t)], rgb, gain=strength)


def shape(f: Frame, points: list, t: float, rgb, strength: float = 0.0) -> None:
    """A flat figure of (s, y) points, counter-clockwise seen from the front."""
    f.face([(s, y, t) for s, y in points], rgb, gain=strength)


def _disc(s: float, y: float, r: float, sides: int = 8) -> list:
    return [(s + r * np.cos(a), y + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, sides, endpoint=False)]


def tiles(f: Frame, s0, s1, y0, y1, t: float, rgb=TILE) -> None:
    panel(f, s0, s1, y0, y1, t, rgb, scale=4.0)


def recess(f: Frame, s0, s1, top: float) -> None:
    """The sides and the head of an opening RECESS deep."""
    f.face([(s0, 0.0, -RECESS), (s0, 0.0, 0.0), (s0, top, 0.0), (s0, top, -RECESS)][::-1], PIER)
    f.face([(s1, 0.0, -RECESS), (s1, 0.0, 0.0), (s1, top, 0.0), (s1, top, -RECESS)], PIER)
    # the soffit, which gets downlights
    pts = [f.at(s0, top, -RECESS), f.at(s1, top, -RECESS), f.at(s1, top, 0.0), f.at(s0, top, 0.0)]
    f.mesh.face(pts, linear(BAND), None, [f.plain] * 4)


def framed(f: Frame, s0, s1, y0, y1, g) -> None:
    """A backlit poster in a dark frame: a ground, a figure and a line standing for words."""
    ground, second = g.sample(GROUNDS, 2)
    ink = (34, 30, 40) if sum(ground) > 480 else (244, 240, 230)
    panel(f, s0 - 0.07, s1 + 0.07, y0 - 0.07, y1 + 0.07, FLAT, DARK)
    glow(f, s0, s1, y0, y1, 2 * FLAT, ground, 0.55)
    middle, size = (s0 + s1) / 2, min(s1 - s0, y1 - y0) * g.uniform(0.2, 0.3)
    y = y0 + (y1 - y0) * 0.62
    if g.random() < 0.5:
        shape(f, _disc(middle, y, size), 3 * FLAT, second, 0.6)
    else:
        shape(f, [(s0, y - size), (s1, y), (s1, y + size * 0.8), (s0, y - size * 0.2)], 3 * FLAT, second, 0.6)
    for base, share in ((0.2, 0.74), (0.08, 0.5)):
        half = (s1 - s0) * share / 2
        glow(f, middle - half, middle + half, y0 + (y1 - y0) * base, y0 + (y1 - y0) * (base + 0.07), 3 * FLAT, ink, 0.4)


def shop(f: Frame, s0, s1, g) -> None:
    """A stall: the painted shopfront set back, a coloured awning and a counter."""
    panel(f, s0, s1, 0.0, BAY_TOP, -RECESS, g.choice([(206, 190, 164), (184, 150, 120), (214, 214, 208),
                                                        (150, 120, 96)]), SHOP, 1.0, g.uniform(0.0, 40.0),
          f"jr-shop-{g.randrange(1 << 16)}", 3.4)
    recess(f, s0, s1, BAY_TOP)
    cloth = g.choice(GROUNDS)
    f.box(s0, s1, 2.86, 3.02, -RECESS, 0.0, cloth, matte=True)
    f.box(s0 + 0.3, s1 - 0.3, 0.0, 0.92, -RECESS, 0.0, (150, 112, 80))
    glow(f, s0 + 0.4, s1 - 0.4, 0.55, 0.82, FLAT, WARM, 0.8)


def poster(f: Frame, s0, s1, g) -> None:
    tiles(f, s0, s1, 0.0, BAY_TOP, 0.0)
    wide = s1 - s0
    count = 1 if wide < 2.8 else 2
    each = min((wide - 0.3 * (count + 1)) / count, 1.5)
    if each < 0.5:
        return
    gap = (wide - count * each) / (count + 1)
    for i in range(count):
        a = s0 + gap + i * (each + gap)
        framed(f, a, a + each, 0.95, 2.75, g)


def screen(f: Frame, s0, s1, g) -> None:
    """A run of digital signage."""
    tiles(f, s0, s1, 0.0, BAY_TOP, 0.0)
    a, b, y0, y1 = s0 + 0.25, s1 - 0.25, 1.1, 2.7
    panel(f, a - 0.08, b + 0.08, y0 - 0.08, y1 + 0.08, FLAT, DARK)
    pts = [f.at(a, y0, 2 * FLAT), f.at(b, y0, 2 * FLAT), f.at(b, y1, 2 * FLAT), f.at(a, y1, 2 * FLAT)]
    f.mesh.face(pts, linear((20, 20, 24)), [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)],
                [uv1(SCREEN, f"jr-{g.randrange(1 << 16)}", (b - a) / (y1 - y0))] * 4)


def lockers(f: Frame, s0, s1, g) -> None:
    """A bank of coin lockers, four high."""
    top = 2.2
    panel(f, s0, s1, 0.0, top, 0.0, g.choice([(150, 170, 196), (190, 192, 188), (206, 178, 120)]))
    across = max(int((s1 - s0) / 0.48), 1)
    for i in range(1, across):
        s = s0 + (s1 - s0) * i / across
        panel(f, s - 0.02, s + 0.02, 0.08, top - 0.04, FLAT, DARK)
    for y in (0.62, 1.16, 1.7):
        panel(f, s0 + 0.04, s1 - 0.04, y - 0.02, y + 0.02, 2 * FLAT, DARK)
    # the panel one pays at
    i = g.randrange(across)
    s = s0 + (s1 - s0) * (i + 0.5) / across
    glow(f, s - 0.14, s + 0.14, 1.22, 1.62, 2 * FLAT, COOL, 0.8)
    tiles(f, s0, s1, top, BAY_TOP, 0.0)


def vending(f: Frame, s0, s1, g) -> None:
    """Drink machines side by side."""
    tiles(f, s0, s1, 2.05, BAY_TOP, 0.0)
    panel(f, s0, s1, 0.0, 2.05, 0.0, DARK)
    count = max(int((s1 - s0) / 1.1), 1)
    each = (s1 - s0) / count
    for i in range(count):
        a, b = s0 + i * each + 0.04, s0 + (i + 1) * each - 0.04
        panel(f, a, b, 0.0, 2.05, FLAT, g.choice([(196, 30, 38), (232, 234, 238), (24, 60, 150), (40, 44, 52)]))
        glow(f, a + 0.1, b - 0.1, 0.95, 1.9, 2 * FLAT, COOL, 0.75)
        for y in (1.05, 1.5):
            panel(f, a + 0.14, b - 0.14, y, y + 0.3, 3 * FLAT, g.choice(GROUNDS))
        panel(f, a + 0.12, b - 0.12, 0.22, 0.5, 2 * FLAT, DARK)


def toilet(f: Frame, s0, s1, g) -> None:
    """Two doorways with their figures."""
    middle = (s0 + s1) / 2
    tiles(f, s0, middle - 1.45, 0.0, BAY_TOP, 0.0)
    tiles(f, middle + 1.45, s1, 0.0, BAY_TOP, 0.0)
    tiles(f, middle - 1.45, middle + 1.45, 2.4, BAY_TOP, 0.0)
    tiles(f, middle - 0.35, middle + 0.35, 0.0, 2.4, 0.0, PIER)
    for a, b, colour, skirt in ((middle - 1.45, middle - 0.35, (30, 90, 200), False),
                                (middle + 0.35, middle + 1.45, (214, 50, 80), True)):
        panel(f, a, b, 0.0, 2.4, -RECESS, (52, 54, 60))
        recess(f, a, b, 2.4)
        s = (s0 + s1) / 2 + (-1 if not skirt else 1) * 0.17
        shape(f, _disc(s, 1.95, 0.085), FLAT, colour, 0.8)
        low = [(s - 0.17, 1.36), (s + 0.17, 1.36), (s + 0.06, 1.82), (s - 0.06, 1.82)]
        high = [(s - 0.07, 1.36), (s + 0.07, 1.36), (s + 0.15, 1.82), (s - 0.15, 1.82)]
        shape(f, low if skirt else high, FLAT, colour, 0.8)


def tickets(f: Frame, s0, s1, g) -> None:
    """Ticket machines with the fare map over them."""
    panel(f, s0, s1, 0.0, 2.05, 0.0, STEEL)
    count = max(int((s1 - s0) / 0.8), 2)
    each = (s1 - s0) / count
    for i in range(count):
        a = s0 + i * each
        panel(f, a + 0.02, a + 0.06, 0.1, 1.95, FLAT, DARK)
        glow(f, a + 0.16, a + each - 0.12, 1.08, 1.52, FLAT, (130, 200, 255), 0.9)
        panel(f, a + 0.2, a + each - 0.16, 0.72, 0.9, FLAT, DARK)
        glow(f, a + 0.16, a + each - 0.12, 1.66, 1.78, FLAT, (255, 190, 60), 0.9)
    tiles(f, s0, s1, 2.05, BAY_TOP, 0.0)
    # the map: the lines spreading from here, their stations as dots
    a, b, y0, y1 = s0 + 0.15, s1 - 0.15, 2.22, 3.55
    glow(f, a, b, y0, y1, FLAT, (246, 244, 236), 0.6)
    home = (a + (b - a) * 0.45, y0 + (y1 - y0) * 0.5)
    ends = [(a + 0.1, y0 + 0.3), (a + 0.15, y1 - 0.12), (b - 0.1, y1 - 0.2), (b - 0.15, y0 + 0.12),
            (a + (b - a) * 0.6, y0 + 0.08), (a + (b - a) * 0.4, y1 - 0.06)]
    for end, colour in zip(ends, [(241, 90, 34), (154, 205, 50), (255, 190, 0), (0, 172, 154), (226, 31, 38),
                                  (40, 80, 200)]):
        d = np.subtract(end, home)
        side = np.array((-d[1], d[0])) / np.linalg.norm(d) * 0.022
        shape(f, [tuple(home - side), tuple(end - side), tuple(end + side), tuple(home + side)], 2 * FLAT, colour, 0.5)
        for share in (0.45, 0.75, 1.0):
            s, y = home + d * share
            glow(f, s - 0.035, s + 0.035, y - 0.035, y + 0.035, 3 * FLAT, DARK, 0.1)
    f.box(s0, s1, 0.92, 0.98, -0.02, 0.1, DARK)


BAYS = {"shop": shop, "poster": poster, "screen": screen, "lockers": lockers, "vending": vending, "toilet": toilet,
        "tickets": tickets}


def jr_walls(mesh: Mesh, spec: dict) -> None:
    for wall in spec["walls"]:
        a, b = np.array(wall["a"]), np.array(wall["b"])
        length = float(np.linalg.norm(b - a))
        f = _frame(mesh, a, (b - a) / length, "jr-wall")
        if not wall["hall"]:
            cuts = np.linspace(0.0, length, int(length // 12.0) + 2)
            for s0, s1 in zip(cuts, cuts[1:]):
                panel(f, s0, s1, 0.0, DECK_UNDER, 0.0, CONCRETE, scale=1.0, u0=0.0)
                panel(f, s0, s1, 0.0, 0.45, FLAT, PLINTH)
            for s0, s1, kind, seed in wall["bays"]:
                if kind == "poster":
                    middle, g = (s0 + s1) / 2, rng("jr-bay", seed)
                    framed(f, middle - 0.55, middle + 0.55, 1.1, 2.7, g)
            continue
        # the band is cut where what is below it is: an edge that meets corners halfway shows specks of light along it
        cuts = sorted({0.0, length, *(s for bay in wall["bays"] for s in bay[:2])})
        for s0, s1 in zip(cuts, cuts[1:]):
            panel(f, s0, s1, BAY_TOP, DECK_UNDER, 0.0, BAND)
            panel(f, s0, s1, BAY_TOP + 0.02, BAY_TOP + 0.12, FLAT, GREEN)
        last = 0.0
        for s0, s1, kind, seed in wall["bays"]:
            panel(f, last, s0, 0.0, BAY_TOP, 0.0, PIER)
            BAYS[kind](f, s0, s1, rng("jr-bay", seed))
            last = s1
        panel(f, last, length, 0.0, BAY_TOP, 0.0, PIER)


def arrow(f: Frame, s: float, y: float, t: float, size: float) -> None:
    """A green arrow pointing up: go through."""
    half = size / 2
    shape(f, [(s - size * 0.16, y - half), (s + size * 0.16, y - half), (s + size * 0.16, y),
              (s - size * 0.16, y)], t, (40, 230, 110), 1.2)
    shape(f, [(s - half, y), (s + half, y), (s, y + half)], t, (40, 230, 110), 1.2)


def jr_gate(mesh: Mesh, spec: dict) -> None:
    """A row of ticket gates, every lane open, and the staffed window at its end. `s` runs along the row and `t` into
    the ticketed side."""
    a, u, into = np.array(spec["a"]), np.array(spec["u"]), np.array(spec["in"])
    # the frame's t is left of s, which may be either side of this row
    flip = 1.0 if np.dot((-u[1], u[0]), into) > 0 else -1.0
    f = _frame(mesh, a, u, "jr-gate")

    def box(s0, s1, y0, y1, t0, t1, rgb, gain: float = 0.0) -> None:
        f.box(s0, s1, y0, y1, min(t0 * flip, t1 * flip), max(t0 * flip, t1 * flip), rgb, gain)

    def facing_out(t: float, turn: float) -> tuple[Frame, float]:
        """A frame on the plane `t` of the row that looks out of it (turn -1) or into it (1), and its s of 0."""
        n = into * turn
        right = np.array((n[1], -n[0]))
        return _frame(mesh, a + into * t, right, "jr-gate"), 1.0 if np.dot(right, u) > 0 else -1.0

    for s in spec["machines"]:
        box(s - 0.21, s + 0.21, 0.0, 1.04, -0.7, 0.85, STEEL)
        box(s - 0.225, s + 0.225, 0.0, 1.05, -0.86, -0.7, DARK)
        # the reader one touches, on either side, and the arrow on the end one walks towards
        for t0, t1 in ((-0.66, -0.36), (0.45, 0.75)):
            low, high = sorted((t0 * flip, t1 * flip))
            f.face([(s - 0.14, 1.09, low), (s - 0.14, 1.09, high), (s + 0.14, 1.09, high), (s + 0.14, 1.09, low)],
                   (60, 150, 255), gain=0.9)
        for turn in (-1.0, 1.0):
            front, k = facing_out(turn * (0.85 + FLAT), turn)
            arrow(front, s * k, 0.66, 0.0, 0.26)
    length = spec["length"]
    box(0.0, length, 3.88, 4.0, -0.09, 0.09, DARK)
    for s in np.arange(0.6, length, 4.0):
        box(s - 0.03, s + 0.03, 4.0, DECK_UNDER, -0.03, 0.03, DARK)
    box(length / 2 - 2.0, length / 2 + 2.0, spec["low"], 3.88, -0.08, 0.08, (24, 60, 44))
    # a green arrow over every lane
    for s0, s1 in zip(spec["machines"], spec["machines"][1:]):
        s = (s0 + s1) / 2
        if abs(s - length / 2) < 2.2:
            continue
        front, k = facing_out(-0.14, -1.0)
        panel(front, s * k - 0.22, s * k + 0.22, 3.34, 3.86, 0.0, DARK)
        arrow(front, s * k, 3.6, FLAT, 0.34)
    s0, s1 = spec["office"]
    box(s0, s1, 0.0, 2.6, -1.0, 1.0, (232, 232, 228))
    box(s0 - 0.08, s1 + 0.08, 2.6, 2.7, -1.08, 1.08, GREEN)
    box(s0, s1, 1.0, 1.06, -1.08, -1.0, DARK)
    for turn in (-1.0, 1.0):
        front, k = facing_out(turn * (1.0 + FLAT), turn)
        low, high = sorted((s0 * k, s1 * k))
        glow(front, low + 0.2, high - 0.2, 1.12, 2.05, 0.0, WARM, 0.8)
        # the clerk behind it
        middle = (low + high) / 2
        shape(front, [(middle - 0.3, 1.12), (middle + 0.3, 1.12), (middle + 0.2, 1.55), (middle - 0.2, 1.55)], FLAT,
              (40, 56, 96))
        shape(front, _disc(middle, 1.73, 0.15), FLAT, (222, 180, 150))


SEGMENTS = {"0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg", "7": "abc",
            "8": "abcdefg", "9": "abcdfg"}


def number(f: Frame, text: str, s: float, y: float, height: float, t: float, rgb) -> None:
    """Block digits, centred on (s, y)."""
    w, h, k = height * 0.52, height, height * 0.14
    strokes = {"a": (0, w, h - k, h), "b": (w - k, w, h / 2, h - k), "c": (w - k, w, k, h / 2), "d": (0, w, 0, k),
               "e": (0, k, k, h / 2), "f": (0, k, h / 2, h - k), "g": (k, w - k, h / 2 - k / 2, h / 2 + k / 2)}
    left = s - (len(text) * w + (len(text) - 1) * k) / 2
    for i, digit in enumerate(text):
        x = left + i * (w + k)
        if digit == "1":
            x -= (w - k) / 2  # a 1 is all on the right of its cell
        for name in SEGMENTS[digit]:
            x0, x1, y0, y1 = strokes[name]
            glow(f, x + x0, x + x1, y - h / 2 + y0, y - h / 2 + y1, t, rgb, 0.9)


def jr_stair(mesh: Mesh, spec: dict) -> None:
    """A flight up to a platform: steps between tiled walls, a lit shaft where it goes through the deck, a shut gate at
    its foot and the board that says where it leads. `s` runs across it, to the right of someone at its foot, and `t`
    down the flight towards them."""
    foot, u = np.array(spec["foot"]), np.array(spec["u"])
    half, run = spec["width"] / 2, spec["run"]
    f = _frame(mesh, foot, (-u[1], u[0]), "jr-stair")
    opens, top = run * spec["from"] / DECK_TOP, spec["top"]
    ceiling = top - 0.4
    rise, tread = DECK_TOP / STEPS, run / STEPS
    for i in range(STEPS):
        near, far, y = -i * tread, -(i + 1) * tread, (i + 1) * rise
        panel(f, -half, half, y - rise, y - 0.07, near, (178, 178, 174))
        panel(f, -half, half, y - 0.07, y, near, YELLOW)
        f.face([(-half, y, near), (half, y, near), (half, y, far), (-half, y, far)], (132, 134, 138))
    for side in (-1.0, 1.0):
        s = side * half

        def wall(t0: float, t1: float, y0: float, y1: float, rgb, strength: float = 0.0) -> None:
            """Faces the middle of the flight."""
            pts = [(s, y0, t0), (s, y0, t1), (s, y1, t1), (s, y1, t0)]
            f.face(pts if side < 0 else pts[::-1], rgb, gain=strength)

        # seen from the flight, +t is to the right on the left wall and to the left on the right one
        wall(0.0, -run, 0.0, DECK_UNDER, TILE)
        wall(-opens, -run, DECK_UNDER, ceiling, WHITE, 0.9)
        inner = s - side * 0.1
        rail = [(inner, 1.0, -0.2), (inner, 1.0 + DECK_TOP, -run), (inner, 1.08 + DECK_TOP, -run), (inner, 1.08, -0.2)]
        f.both(rail, STEEL)
    # the shaft's two ends: over the near edge of the hole, and behind the head of the flight with the way out
    f.face([(-half, DECK_UNDER, -opens), (half, DECK_UNDER, -opens), (half, ceiling, -opens),
            (-half, ceiling, -opens)][::-1], WHITE, gain=0.9)
    f.face([(-half, DECK_TOP, -run + FLAT), (half, DECK_TOP, -run + FLAT), (half, ceiling, -run + FLAT),
            (-half, ceiling, -run + FLAT)], (214, 236, 255), gain=2.0)
    f.face([(-half, ceiling, -run), (half, ceiling, -run), (half, ceiling, -opens), (-half, ceiling, -opens)], WHITE,
           gain=3.0)
    # the stair's roof over the deck, from outside
    outer = half + 0.1
    f.face([(-outer, DECK_TOP, -opens + 0.1), (outer, DECK_TOP, -opens + 0.1), (outer, top, -opens + 0.1),
            (-outer, top, -opens + 0.1)], CONCRETE)
    f.face([(outer, DECK_TOP, -run - 0.1), (-outer, DECK_TOP, -run - 0.1), (-outer, top, -run - 0.1),
            (outer, top, -run - 0.1)], CONCRETE)
    for side in (-1.0, 1.0):
        pts = [(side * outer, DECK_TOP, -opens + 0.1), (side * outer, DECK_TOP, -run - 0.1),
               (side * outer, top, -run - 0.1), (side * outer, top, -opens + 0.1)]
        f.face(pts if side > 0 else pts[::-1], CONCRETE)
    f.face([(-outer, top, -opens + 0.1), (outer, top, -opens + 0.1), (outer, top, -run - 0.1),
            (-outer, top, -run - 0.1)], (120, 122, 128), matte=True)

    # a jamb on either side: the wall it stands in may run askew, a little before or behind the foot. It stands back
    # behind the ends of the board, which only a narrow stair's reach
    beside = 0.26 if half > 1.85 else -0.05
    for s0 in (-half - 0.12, half):
        for y0, y1, front in ((0.0, 2.8, 0.26), (2.8, 3.76, beside), (3.76, DECK_UNDER, 0.26)):
            f.box(s0, s0 + 0.12, y0, y1, -0.42, front, PIER)
    # the fascia over the opening, level with the walls' band
    panel(f, -half, half, BAY_TOP, DECK_UNDER, 0.0, BAND)
    panel(f, -half, half, BAY_TOP + 0.02, BAY_TOP + 0.12, FLAT, GREEN)

    # the shut gate
    for s in np.linspace(-half + 0.1, half - 0.1, int(spec["width"] / 0.5) + 1):
        f.box(s - 0.025, s + 0.025, 0.0, 1.05, -0.18, -0.12, STEEL)
    for y in (0.3, 1.02):
        f.box(-half, half, y, y + 0.06, -0.18, -0.12, STEEL)
    panel(f, -0.55, 0.55, 0.55, 0.9, -0.1, YELLOW)
    panel(f, -0.45, 0.45, 0.68, 0.77, -0.1 + FLAT, (200, 30, 30))

    # the board: a square in the line's colour with its number, for each platform
    f.box(-1.75, 1.85, 2.82, 3.74, -0.04, 0.06, (28, 30, 36))
    for (platform, colour), y in zip(spec["platforms"], (3.52, 3.04)):
        glow(f, -1.66, -1.08, y - 0.21, y + 0.21, 0.06 + FLAT, tuple(colour), 0.7)
        number(f, str(platform), -1.37, y, 0.3, 0.06 + 2 * FLAT, WHITE)


def jr_way(mesh: Mesh, spec: dict) -> None:
    """What the two boards across a passage hang on."""
    u = np.array(spec["u"])
    f = _frame(mesh, (spec["x"], spec["z"]), (-u[1], u[0]), "jr-way")
    f.box(-1.66, 1.66, spec["low"], 4.46, -0.015, 0.015, DARK)
    for s in (-1.3, 1.3):
        f.box(s - 0.03, s + 0.03, 4.46, DECK_UNDER, -0.03, 0.03, DARK)


def jr_departures(mesh: Mesh, spec: dict) -> None:
    n = np.array(spec["n"])
    f = _frame(mesh, (spec["x"], spec["z"]), (n[1], -n[0]), "jr-departures")
    f.box(-1.75, 1.75, spec["low"], 4.34, -0.12, 0.12, (20, 22, 28))
    for s in (-1.4, 1.4):
        f.box(s - 0.03, s + 0.03, 4.34, DECK_UNDER, -0.03, 0.03, DARK)


BUILDERS: dict = {"jr_walls": jr_walls, "jr_gate": jr_gate, "jr_stair": jr_stair, "jr_way": jr_way,
                  "jr_departures": jr_departures}
