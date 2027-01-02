"""Recognisable roof lines on the walks between the lines and down to the harbour."""
import numpy as np

import landmarks_west_wards
from drawing import Frame, Roof
from masonry import dome, hull, lathe, skin
from meshes import linear

STONE, SAND, WHITE = (162, 158, 151), (211, 195, 164), (233, 233, 226)
GLASS, PANE, LIGHT = (83, 133, 153), (49, 67, 82), (255, 215, 156)
GREEN, DARK, RED, GOLD = (100, 150, 133), (55, 81, 77), (179, 53, 36), (230, 171, 54)


def entrance(mesh, spec):
    """Street-level glass doors and a narrow lit canopy below the museum's name."""
    f = Frame.of(mesh, spec, spec["key"])
    w = spec["width"] / 2
    f.box(-w, w, 0.02, 3.4, -0.05, 0.31, PANE)
    for x in np.linspace(-w, w, 2 * max(1, round(w / 1.6)) + 1):
        f.box(x - 0.07, x + 0.07, 0, 3.4, 0.31, 0.43, WHITE)
    f.box(-w, w, 2.6, 2.72, 0.31, 0.43, STONE)
    f.box(-w, w, 3.25, 3.72, -0.05, 1.6, DARK)
    f.box(-w, w, 3.27, 3.4, 1.58, 1.63, LIGHT, 0.75)
    if spec["key"] == "meijiza":
        for x in range(-15, 16, 2):
            f.box(x - 0.65, x + 0.65, 7, 14, 0.35, 0.46, RED if x % 4 == 1 else WHITE)
            f.box(x - 0.82, x + 0.82, 14, 14.14, 0, 0.6, GOLD)
            for y in (8, 10, 12):
                f.box(x - 0.42, x + 0.42, y, y + 0.8, 0.46, 0.5, PANE)


def windows(f, width, edge, levels, step, *, depth=0.12):
    """A rhythm of paired glass panes and warm-lit windows on the front and back of a hall."""
    for side in (-1, 1):
        a, b = sorted((side * (edge - 0.1), side * (edge + depth)))
        for row, y in enumerate(levels):
            for i, x in enumerate(np.arange(-width + step / 2, width, step)):
                lit = (i + 3 * row) % 5 in (0, 2)
                f.box(x - step * 0.36, x + step * 0.36, y, y + 2.2, a, b, LIGHT if lit else PANE, 0.65 if lit else 0)


def castle_gate(mesh, spec):
    """Edo Castle's long white guardrooms spanning the opening between two stone abutments."""
    f = Frame.of(mesh, spec, "yaguramon")
    w, d = spec["half"]
    wood, tile = (61, 46, 40), (77, 83, 88)
    for k in (-1, 1):
        a, b = sorted((k * w, k * 3))
        hull(f, (0, a, b, -d, d), (5.4, a + 0.2, b - 0.2, -d + 0.7, d - 0.7), STONE)
        x = 3.3 * k
        f.box(x - 0.3, x + 0.3, 0, 5.5, -d - 0.1, d + 0.1, wood)
        for y in (0.6, 2.4, 4.2):
            f.box(x - 0.32, x + 0.32, y, y + 0.26, -d - 0.13, d + 0.13, PANE)
        for s in np.arange(-w + 2.6, w - 1, 4.4):
            for delta in np.arange(-0.9, 1, 0.3):
                f.box(s + delta, s + delta + 0.18, 6.7, 8.2, *sorted((k * 4.9, k * 5.1)), PANE)
    f.box(-w, w, 5.2, 5.9, -5.4, 5.4, wood)
    f.box(-w + 0.4, w - 0.4, 5.9, 9.1, -5, 5, WHITE)
    f.box(-4, 4, 5.2, 5.65, -6.1, 6.1, wood)
    Roof(f, -w, w, -5.1, 5.1, 9, 13, lift=0.4).build(tile, PANE, wood, plaster=WHITE)


def timber_gate(mesh, spec):
    """Gabled wooden gates, with a vermilion upper gallery at Kanda Myojin."""
    f = Frame.of(mesh, spec, "timber-gate")
    w, d = spec["half"]
    gallery = spec["height"] > 10
    wood = RED if gallery else (84, 59, 43)
    for side in (-1, 1):
        left, right = sorted((side * 3, side * w))
        f.box(left, right, 0, 0.4, -d, d, STONE)
        f.box(left, right, 0.4, 5.3, -d + 0.3, d - 0.3, wood)
        for t in (-d, d):
            for x in (left + 0.23, right - 0.23):
                f.box(x - 0.23, x + 0.23, 0.4, 5.5, t - 0.25, t + 0.25, wood)
            for y in (1, 3.8):
                f.box(left, right, y, y + 0.21, t - 0.26, t + 0.26, DARK)
    f.box(-w - 0.4, w + 0.4, 5.2, 5.9, -d, d, wood)
    if gallery:
        Roof(f, -w, w, -d, d, 5.8, 7.4).build(GREEN, DARK, wood)
        f.box(-w + 1, w - 1, 6.1, 9.4, 1 - d, d - 1, WHITE)
        for t in (-d, d):
            f.box(-w, w, 7.7, 7.9, t - 0.12, t + 0.12, wood)
            for x in np.linspace(-w + 1, w - 1, 7):
                f.box(x - 0.16, x + 0.16, 6.2, 9.4, t - 1.1, t + 1.1, wood)
    Roof(f, -w, w, -d, d, 9.2 if gallery else 5.8, spec["height"]).build(GREEN if gallery else DARK, PANE, wood)


def shinmon(mesh, spec):
    """The broad wooden doors with gold crests on the approach to Yasukuni."""
    f = Frame.of(mesh, spec, "shinmon")
    w, d = spec["half"]
    timber, door = (105, 78, 53), (159, 117, 76)
    for k in (-1, 1):
        a, b = sorted((k * w, k * 3))
        f.box(a, b, 0, 0.5, -d, d, STONE)
        f.box(a, b, 0.5, 6.8, -d + 0.5, d - 0.5, door)
        for x in (3.4 * k, 8 * k, (w - 0.4) * k):
            f.box(x - 0.4, x + 0.4, 0, 7.1, -d, d, timber)
        for y in (0.9, 5.0, 6.1):
            f.box(a, b, y, y + 0.3, -d + 0.2, d - 0.2, timber)
        for t in (-d, d):
            x = k * 5.7
            f.tube((x, 3.1, t * 0.94), (x, 3.1, t), 0.7, 0.7, GOLD, 16)
            for angle in np.arange(16) * np.pi / 8:
                f.tube((x, 3.1, t), (x + np.cos(angle), 3.1 + np.sin(angle), t), 0.08, 0.17, GOLD, 5)
    f.box(-w, w, 5.2, 7.4, -d, d, timber)
    f.box(-w - 0.6, w + 0.6, 6.7, 7.1, -d - 0.6, d + 0.6, door)
    Roof(f, -w, w, -d, d, 7.3, 13).build(GREEN, DARK, timber, GOLD)


def stele(mesh, spec):
    f = Frame.of(mesh, spec, "masakado")
    for w, y, h, color in [(2, 0, 0.32, STONE), (1.6, 0.32, 0.6, PANE), (1.25, 0.6, 1.1, STONE)]:
        f.box(-w, w, y, h, -w, w, color)
    hull(f, (1.1, -0.85, 0.85, -0.4, 0.4), (3.5, -0.7, 0.7, -0.36, 0.36), (74, 76, 78))
    for x in (-1.3, 1.3):
        lathe(f, (x, 1.37), [(0.24, 0.6), (0.12, 0.8), (0.12, 1.34), (0.3, 1.45)], STONE, 8)
        f.box(x - 0.22, x + 0.22, 1.45, 1.85, 1.15, 1.59, LIGHT, 0.65)
        lathe(f, (x, 1.37), [(0.5, 1.85), (0.14, 2.1), (0, 2.25)], DARK, 8)


def showakan(mesh, spec):
    """Curved metal screen over a glazed entrance, just east of the moat."""
    f = Frame.of(mesh, spec, "showakan")
    f.box(-11, 11, 0, 40, -19, 8, STONE)
    lathe(f, (0, 8), [(10.8, 0), (10.8, 6)], PANE, 24)
    lathe(f, (0, 8), [(11, 6), (11, 40), (0, 40)], (145, 161, 168), 24)
    for h in range(7, 40, 4):
        lathe(f, (0, 8), [(11, h), (11.18, h), (11.18, h + 0.2), (11, h + 0.2)], STONE, 24)
    f.box(-6.3, 6.3, 4, 4.4, 15, 21, WHITE)
    for x in range(-6, 7, 2):
        f.box(x - 0.1, x + 0.1, 0, 4, 18, 18.5, WHITE)


def science(mesh, spec):
    """The museum has a white screen perforated by rows of five-pointed stars."""
    f = Frame.of(mesh, spec, "science")
    f.prism(spec["ring"], 0, 29, WHITE)
    f.box(-22, 22, 0.1, 5.5, 41.7, 42.2, PANE)
    f.box(-24, 24, 5.5, 6.2, 41, 46, STONE)
    for x in range(-21, 22, 3):
        f.box(x - 0.22, x + 0.22, 0, 5.6, 42, 42.7, STONE)
    angles = np.arange(5) * 2 * np.pi / 5
    for y in range(9, 29, 3):
        for x in range(-22, 23, 3):
            for angle in angles:
                pts = [(x + r * np.sin(a), y + r * np.cos(a), 42.12) for a, r in
                       [(angle + np.pi / 5, 0.5), (angle, 1.22), (angle - np.pi / 5, 0.5)]]
                f.face([*pts, (x, y, 42.12)], PANE, matte=True)


def budokan(mesh, spec):
    """The octagon in Kitanomaru Park, with two rings of eaves and the golden finial."""
    f = Frame.of(mesh, spec, "budokan")
    lathe(f, (0, 0), [(53, 0), (53, 6), (50, 6), (50, 18)], STONE, 8)
    for y, radius in ((2, 53.2), (9, 50.3), (14, 50.3)):
        lathe(f, (0, 0), [(radius, y), (radius, y + 2.2)], [PANE, GLASS], 8)
    for i in range(8):
        angle = i * np.pi / 4
        front = np.cos(angle) * f.v + np.sin(angle) * f.u
        side = Frame.of(mesh, {"middle": spec["middle"], "facing": front}, "budokan")
        for x in range(-18, 19, 4):
            side.box(x - 0.45, x + 0.45, 0, 18.5, 45.8, 49.35, WHITE, matte=True)
            side.box(x - 1.35, x + 1.35, 2, 4.5, 49.0, 49.2, LIGHT, 0.45)
    lathe(f, (0, 0), [(49, 6), (56, 5.5), (56, 6.3), (48, 8.6)], GREEN, 8)
    lathe(f, (0, 0), [(49, 17.5), (58, 17.2), (58, 18), (42, 21), (28, 25), (13, 32), (4, 36), (0, 36)], GREEN, 8)
    for angle in (np.arange(8) + 0.5) * np.pi / 4:
        f.beam([(r * np.cos(angle), y, r * np.sin(angle)) for r, y in [(58, 17.9), (42, 20.9), (28, 24.9), (13, 31.9), (4, 35.9)]],
               1.0, 0.7, DARK, matte=True)
    lathe(f, (0, 0), [(3, 36), (1, 37), (2.4, 38), (2.4, 40), (1, 41), (0, 43)], GOLD, 16)


def honkan(mesh, spec):
    """The Imperial Crown style of the Tokyo National Museum's main gallery."""
    f = Frame.of(mesh, spec, "honkan")
    f.box(-56, 56, 0, 16, -34, 34, SAND)
    windows(f, 54, 34, [3, 10], 4.5)
    for k in (-1, 1):
        x = k * 46
        f.box(x - 9, x + 9, 0, 19, 9, 35, SAND)
        Roof(f, x - 9, x + 9, 9, 35, 19, 23, over=2).build(GREEN, DARK, STONE, GOLD)
    Roof(f, -56, 56, -34, 34, 16, 25, over=2.3, lift=0.8).build(GREEN, DARK, STONE, GOLD)
    f.box(-12, 12, 0, 21, 29, 38, SAND)
    f.box(-9, 9, 1, 15, 37.9, 38.2, PANE)
    for s in range(-9, 10, 3):
        f.box(s - 0.48, s + 0.48, 0, 18, 38, 39, WHITE)
    Roof(f, -12, 12, 13, 38, 21, 29, over=2, lift=1).build(GREEN, DARK, STONE, GOLD)


def kabukiza(mesh, spec):
    """White plaster, tiled gables and vermilion pillars below the setback office tower."""
    f = Frame.of(mesh, spec, "kabukiza")
    f.box(-35, 35, 0, 144, -28, 4, GLASS)
    for y in range(29, 145, 4):
        f.box(-35.2, 35.2, y, y + 0.74, -28.2, 4.2, WHITE)
    for x in range(-34, 35, 4):
        f.box(x - 0.38, x + 0.38, 26, 144, -28.3, 4.4, WHITE)
    f.box(-36, 36, 0, 17, 3, 28, WHITE)
    f.box(-35, 35, 0, 8, 27.9, 28.2, PANE)
    windows(f, 34, 28, [11], 4)
    for x in range(-34, 35, 4):
        f.box(x - 0.4, x + 0.4, 0, 8.7, 28, 29, RED, matte=True)
        f.tube((x + 1.85, 5.4, 28.7), (x + 1.85, 7, 28.7), 0.57, 0.57, LIGHT, gain=0.8)
    for x in (-24, 0, 24):
        Roof(f, x - 12, x + 12, 4, 28, 17, 28 if x == 0 else 24, over=1.4).build(PANE, STONE, RED, GOLD, WHITE)
    Roof(f, -36, 36, 22, 29, 8, 10).build(PANE, STONE, RED)
    Roof(f, -9, 9, 8, 30, 9, 16, lift=1.3, hip=0.22).build(PANE, STONE, RED, GOLD, WHITE)


def honganji(mesh, spec):
    """Sandstone wings, twin towers and the ribbed dome facing the outer market."""
    f = Frame.of(mesh, spec, "honganji")
    f.box(-44, 44, 0, 12, -21, 21, SAND)
    windows(f, 42, 21, [3, 8], 4)
    f.box(-17, 17, 0, 20, -19, 21.5, SAND)
    f.box(-14, 14, 2, 14, 21.4, 21.7, PANE)
    for x in range(-14, 15, 4):
        f.box(x - 0.55, x + 0.55, 0, 16, 21.5, 22.5, SAND)
    for s in (-24, 24):
        f.box(s - 4, s + 4, 0, 18, 12, 22, SAND)
        lathe(f, (s, 17), dome(4.3, 18, 4), GREEN)
        f.tube((s, 22, 17), (s, 25, 17), 0.4, 0.05, GOLD)
    profile = dome(17, 20, 11, power=0.75)
    lathe(f, (0, 3), profile, GREEN, 32)
    for angle in np.arange(24) * np.pi / 12:
        f.beam([(r * np.cos(angle), y, 3 + r * np.sin(angle)) for r, y in profile], 0.45, 0.4, DARK, matte=True)
    lathe(f, (0, 3), [(2, 31), (1.5, 32), (0.1, 35)], GOLD)


def sports_hall(mesh, spec):
    """Glazed concourses beneath the four different roof profiles along the bay."""
    f = Frame.of(mesh, spec, spec["key"])
    w, d = spec["half"]
    y, key = spec["height"], spec["key"]
    f.prism(spec["ring"], 0, 6, STONE)
    f.prism(spec["ring"], 6, 12, GLASS)
    f.prism(spec["ring"], 12, 14, WHITE)
    for a, b in zip(spec["ring"], spec["ring"][1:] + spec["ring"][:1]):
        n = int(np.linalg.norm(np.subtract(b, a)) / 5)
        for x, z in np.linspace(a, b, n, endpoint=False):
            f.box(x - 0.27, x + 0.27, 6, 12, z - 0.27, z + 0.27, WHITE)
    if key == "coliseum":
        # A circular bowl under two sliding roof panels.
        lathe(f, (0, 0), [(61, 14), (70, 22), (70, 28), (65, 30), (0, 30)], (203, 210, 206), 32)
        lathe(f, (0, 0), [(70.2, 23), (70.2, 27)], PANE, 32)
        for side in (-1, 1):
            a, b = sorted((side * 1, side * 48))
            hull(f, (30, a, b, -50, 50), (y, a, b, -38, 38), WHITE)
            for z in range(-50, 51, 10):
                f.tube((0, 16, z), (side * 54, 32, z), 0.45, 0.45, STONE, 5)
        return
    if key == "aquatics":
        hull(f, (14, -w + 9, w - 9, -d + 16, d - 16), (28, -w, w, -d, d), PANE)
        for size, level in ((0, 28), (4, 31), (9, 34)):
            f.box(-w - size, w + size, level, level + 3, -d - size, d + size, WHITE)
            f.box(-w - size, w + size, level - 1, level, -d - size, d + size, STONE)
        return
    # Ariake's shallow inverted arc and the barrel vault of the former Tatsumi swimming hall.
    curved_up = key == "ariake_arena"
    ribs = (156, 169, 176) if curved_up else (81, 139, 160)
    height = lambda q: y - 10 * (1 - q * q if curved_up else q * q)
    for span, low, high, shade in [(d, 14, -3, PANE), (d + 5, None, 0, WHITE)]:
        sections = []
        for q in np.linspace(-1, 1, 21):
            x, top = q * w, height(q) + high
            base = low or top - 3
            sections.append([(x, base, -span), (x, top, -span), (x, top, span), (x, base, span)])
        f.loft(sections, shade)
    for side in (-1, 1):
        for x in np.linspace(-w, w, 31):
            f.box(x - 0.4, x + 0.4, 14, height(x / w) - 3, d * side - 0.5, d * side + 0.5, ribs)


def big_sight(mesh, spec):
    """The four inverted pyramids of Tokyo Big Sight, set on a low glass entrance hall."""
    f = Frame.of(mesh, spec, "big-sight")
    f.box(-40, 40, 0, 14, -40, 40, GLASS)
    for y in (5, 10, 14):
        f.box(-40.4, 40.4, y, y + 0.6, -40.4, 40.4, WHITE)
    for s in (-26, 26):
        for t in (-26, 26):
            f.box(s - 8, s + 8, 14, 25, t - 8, t + 8, STONE)
            hull(f, (22, s - 8, s + 8, t - 8, t + 8), (54, s - 25, s + 25, t - 25, t + 25), (186, 181, 171))
            for edge in (-1, 1):
                for unit in np.linspace(-1, 1, 11):
                    for x, z in ((unit, edge), (edge, unit)):
                        f.tube((s + 8 * x, 22, t + 8 * z), (s + 25 * x, 54, t + 25 * z), 0.16, 0.23, WHITE, 5)
            for y in (30, 38, 46):
                r = 8.3 + 17 * (y - 22) / 32
                f.box(s - r, s + r, y, y + 0.35, t - r, t + r, PANE)
            f.box(s - 25, s + 25, 54, 57, t - 25, t + 25, PANE)
            f.box(s - 25.2, s + 25.2, 57, 58, t - 25.2, t + 25.2, WHITE)


def miraikan(mesh, spec):
    """A glass curtain wall under a projecting silver roof, and the globe in the atrium."""
    f = Frame.of(mesh, spec, "miraikan")
    f.box(-62, 62, 0, 41, -37, 25, (186, 196, 204))
    f.box(-60, 60, 0, 39, 24, 34, GLASS)
    for s in range(-60, 61, 5):
        f.box(s - 0.2, s + 0.2, 0, 41, 33.8, 34.4, WHITE)
    for y in range(3, 39, 4):
        f.box(-60, 60, y, y + 0.2, 34.1, 34.5, PANE)
    f.box(-65, 65, 40, 43, -39, 42, WHITE)
    f.box(-61, 61, 8, 9.4, 34, 39, WHITE)
    f.tube((20, 28, 36), (20, 41, 36), 0.2, 0.2, STONE)
    f.blob((20, 23, 36), 6.5, (76, 152, 210), "earth", squash=1, jitter=0)


def marina(mesh, spec):
    """Day boats alongside a floating pontoon, all on the water side of the quay."""
    f = Frame(mesh, *spec["middle"], spec["along"], "marina")
    f.box(-26, 26, 0, 0.6, 6, 7.5, SAND)
    for i, color in enumerate((PANE, RED, GLASS, PANE, GREEN, RED, PANE)):
        x = (i - 3) * 7
        ring = [(0, -6), (-1.9, -2), (-1.8, 5), (1.8, 5), (1.9, -2)]
        rim = [(x + s, 1.55, t) for s, t in ring]
        skin(f, [(x + s * 0.76, 0, t * 0.88) for s, t in ring], rim, WHITE)
        skin(f, rim, [(u, 1.72, t) for u, _, t in rim], color)
        f.cap([(x + s, t) for s, t in ring], 1.72, SAND)
        f.box(x - 1.4, x + 1.4, 1.72, 2.7, -2, 2.5, WHITE)
        f.box(x - 1.2, x + 1.2, 2.7, 3.45, -1.6, 1.5, PANE)
        f.box(x - 1.4, x + 1.4, 3.45, 3.66, -1.9, 1.8, WHITE)
        if i % 3 != 1:
            top = (x, 11 + i % 3, -0.7)
            f.tube((x, 3.6, -0.7), top, 0.12, 0.075, WHITE)
            for end in (-5.8, 4.9):
                f.tube((x, 1.7, end), top, 0.035, 0.035, PANE, 4)


def meiji_maru(mesh, spec):
    """The training ship on dry land at Etchujima. The bow points downriver."""
    f = Frame.of(mesh, spec, "meiji_maru")
    deck = [(-36, 0), (-28, 3.3), (-22, 4.2), (25, 4.2), (33, 3), (36, 1.5),
            (36, -1.5), (33, -3), (25, -4.2), (-22, -4.2), (-28, -3.3)]
    waterline = [(x * 0.96, 2.7, z * 0.95) for x, z in deck]
    rim = [(x, 6, z) for x, z in deck]
    skin(f, [(x * 0.83, 0, z * 0.36) for x, z in deck], waterline, (136, 45, 38))
    skin(f, waterline, rim, WHITE)
    skin(f, rim, [(x, 6.18, z) for x, z in deck], PANE)
    f.cap(deck, 6.18, SAND)
    for side in (-1, 1):
        for x in range(-21, 25, 2):
            f.tube((x, 3.8, side * 4), (x, 3.8, side * 4.2), 0.23, 0.23, PANE)
            f.tube((x, 6.18, side * 4.1), (x, 7, side * 4.1), 0.05, 0.05, WHITE, 4)
        f.tube((-22, 7, side * 4.1), (25, 7, side * 4.1), 0.08, 0.08, SAND)
    f.box(-10, 16, 6.18, 8.4, -3, 3, WHITE)
    windows(f, 9, 3, [6.18], 2)
    f.box(-10.3, 16.3, 8.4, 8.62, -3.35, 3.35, SAND)
    f.tube((-5, 8.6, 0), (-4.6, 13.8, 0), 1.12, 1.12, GOLD)
    f.tube((-4.6, 13.8, 0), (-4.5, 15, 0), 1.14, 1.14, PANE)
    f.tube((-30, 6, 0), (-43, 10, 0), 0.31, 0.15, SAND)
    last = (-43, 10, 0)
    for x, top in [(-18, 24), (3, 26), (23, 22)]:
        tip = (x, top, 0)
        f.tube((x, 6, 0), tip, 0.39, 0.13, SAND)
        f.tube(last, tip, 0.04, 0.04, PANE, 4)
        for y, span in [(top - 3, 4), (top - 6, 5.5), (top - 10, 7)]:
            f.tube((x, y, -span), (x, y, span), 0.13, 0.13, SAND)
        for step in (-5, 0, 5):
            for edge in (-4, 4):
                f.tube((x, top - 6, 0), (x + step, 6.1, edge), 0.045, 0.045, PANE, 4)
        last = tip
    f.tube(last, (35, 6, 0), 0.04, 0.04, PANE, 4)


def soya(mesh, spec):
    """Red hull and white superstructure of the icebreaker moored beside the museum."""
    f = Frame.of(mesh, spec, "soya")
    hull = [(-41, 0), (-26, 7), (32, 7), (40, 4), (40, -4), (32, -7), (-26, -7)]
    rim = [(x, 5.5, t) for x, t in hull]
    skin(f, [(x * 0.93, 0, t * 0.88) for x, t in hull], rim, (221, 65, 32))
    f.cap(hull, 5.5, SAND)
    f.box(-17, 29, 5.5, 10, -6, 6, WHITE)
    f.box(-13, 3, 10, 14, -6.5, 6.5, WHITE)
    windows(f, 11, 6, [6.6], 2)
    f.box(-13.2, 3.2, 11, 13, -6.6, 6.6, PANE)
    f.tube((10, 10, 0), (11, 17, 0), 2.2, 2, RED)
    f.tube((11, 17, 0), (11.3, 19, 0), 2, 2, PANE)
    for x in (-23, 26):
        f.tube((x, 5.5, 0), (x, 24, 0), 0.55, 0.24, WHITE)
        f.tube((x, 21, -5), (x, 21, 5), 0.16, 0.16, WHITE)
        for k in (-1, 1):
            f.tube((x, 22, 0), (x + k * 10, 7, 0), 0.045, 0.045, PANE, 4)


def tropical(mesh, spec):
    """Three ribbed glass domes on the edge of Yumenoshima Park."""
    f = Frame.of(mesh, spec, "tropical")
    f.box(-55, 55, 0, 4, -18, 18, STONE)
    for x, r in [(-36, 17), (0, 19), (36, 17)]:
        profile = dome(r, 4, r * 1.1, steps=8)
        lathe(f, (x, 0), profile, [(85, 144, 152), (118, 162, 160)], 24)
        for angle in (np.arange(24) + 0.5) * np.pi / 12:
            f.beam([(x + s * np.cos(angle), y, s * np.sin(angle)) for s, y in profile], 0.32, 0.28, WHITE)
        for radius, y in profile[2:-1:2]:
            lathe(f, (x, 0), [(radius + 0.2, y), (radius + 0.15, y + 0.35)], WHITE, 24)


def wind(mesh, spec):
    f = Frame.of(mesh, spec, "wakasu")
    f.tube((0, 0, 0), (0, 60, 0), 2.2, 1.35, WHITE, 16)
    f.box(-2, 2, 58, 62, -7, 2, WHITE)
    f.tube((0, 60, 2), (0, 60, 6), 2.4, 0.3, STONE)
    for theta in np.radians([71, 191, 311]):
        blade = [(d * np.cos(theta) - w * np.sin(theta), 60 + d * np.sin(theta) + w * np.cos(theta), 3.5)
                 for d, w in [(1, -0.9), (12, -1.4), (39, 0.2), (38, 0.9), (9, 2.4), (1, 0.8)]]
        f.both(blade, WHITE)


def track(mesh, spec):
    """Six lanes around the grass pitch at Taito Riverside, all on the same plane."""
    f = Frame(mesh, *spec["middle"], spec["along"], "track")

    def oval(radius):
        return [f.at(k * (24 + radius * np.cos(a)), 0, k * radius * np.sin(a))[::2]
                for k in (1, -1) for a in np.linspace(-np.pi / 2, np.pi / 2, 25)]

    r = 34
    for i in range(7):
        mesh.flat([oval(r), oval(r - 0.1)], 0, linear(WHITE), f.matte)
        r -= 0.1
        if i != 6:
            mesh.flat([oval(r), oval(r - 1.1)], 0, linear((172, 79, 57)), f.matte)
            r -= 1.1
    mesh.flat([oval(r)], 0, linear((82, 152, 90)), f.matte)


def suitengu(mesh, spec):
    """The wooden sanctuary stands on a raised concrete court above the street."""
    f = Frame.of(mesh, spec, "suitengu")
    cedar = (160, 99, 54)
    f.box(-32, 32, 0, 4, -13, 13, STONE)
    f.box(-32, 32, 4, 4.6, -13, 13, WHITE)
    for side in (-1, 1):
        x = side * 22
        f.box(x - 9, x + 9, 4.6, 12, -13, 5, WHITE)
        f.box(x - 9, x + 9, 6, 9, 5, 5.2, PANE)
        for s in range(x - 9, x + 10, 3):
            f.box(s - 0.22, s + 0.22, 4.6, 12, 5, 5.4, cedar)
        Roof(f, x - 9, x + 9, -13, 5, 12, 14).build(GREEN, DARK, cedar)
    f.box(-12, 12, 4.6, 13.5, -11, 6, cedar)
    f.box(-11, 11, 5.5, 11.5, 6, 6.2, PANE)
    for x in range(-10, 11, 4):
        f.box(x - 0.36, x + 0.36, 4.6, 13.5, 6, 8, cedar)
        f.box(x + 0.9, x + 1.1, 5.5, 11.5, 6.2, 6.3, GOLD)
    for y in (11, 12, 13):
        f.box(-13, 13, y, y + 0.42, 6.2, 8.3, cedar)
    Roof(f, -12, 12, -11, 8, 13.5, 21, over=2.2).build(GREEN, DARK, cedar, GOLD)
    for i in range(12):
        f.box(-4.5, 4.5, 0, 4.6 * (12 - i) / 12, 13 + 0.34 * i, 13.34 + 0.34 * i, SAND)


def lock_gate(mesh, spec):
    """Ribbed steel sluice and the two concrete piers supporting the hoist."""
    f = Frame.of(mesh, spec, "lock_gate")
    w, d = spec["half"]
    h = spec["height"]
    span = w * 0.66
    steel = (95, 147, 161)
    f.box(-span, span, 0, 5, -0.6, 0.6, steel)
    for y in (0.3, 1.5, 2.7, 3.9, 4.9):
        f.box(-span, span, y - 0.12, y + 0.12, -0.95, 0.95, DARK)
    for side in (-1, 1):
        x = side * (w + span) / 2
        half = (w - span) / 2
        f.box(x - half, x + half, 0, h, -d, d, STONE)
        f.box(x - half * 0.65, x + half * 0.65, 0, h - 1, -d - 0.1, d + 0.1, WHITE)
    if h > 6:
        f.box(-w, w, h - 5, h, -d, d, WHITE)
        f.box(-w - 0.25, w + 0.25, h, h + 0.35, -d - 0.3, d + 0.3, steel)
        windows(f, w - 0.8, d, [h - 2.6], 2.7)
        for x in (-span + 0.5, span - 0.5):
            f.tube((x, 5, 0), (x, h - 5, 0), 0.12, 0.12, PANE)


def hachiman(mesh, spec):
    """Red bowstring girders on the little iron footbridge over the greenway."""
    f = Frame(mesh, *spec["middle"], spec["along"], "hachiman")
    for t in (-1.25, 1.25):
        arch = [(x, 2.9 - 0.043 * x * x, t) for x in range(-8, 9, 2)]
        f.beam(arch, 0.21, 0.22, RED)
        # The promenade passes between the two central uprights.
        for start, end in ((-8, -2), (2, 8)):
            f.box(start, end, 0, 0.22, t - 0.12, t + 0.12, RED)
            f.box(start, end, 1, 1.1, t - 0.1, t + 0.1, DARK)
        for x, y, _ in arch[1:-1]:
            if x == 0:
                continue
            f.tube((x, 0, t), (x, y, t), 0.08, 0.08, RED, 6)
            if abs(x) > 2:
                f.tube((x - np.sign(x) * 2, 0, t), (x, y, t), 0.05, 0.05, RED, 6)
        for x in (-8, 8):
            f.box(x - 0.25, x + 0.25, 0, 1.25, t - 0.3, t + 0.3, STONE)


def triton_bridge(mesh, spec):
    """A shallow barrel roof with lights along the footway to Harumi."""
    f = Frame(mesh, *spec["middle"], spec["along"], "triton")
    for t in (-2.6, 2.6):
        f.box(-42, 42, 0, 0.26, t - 0.13, t + 0.13, STONE)
        f.box(-42, 42, 0.26, 1.06, t - 0.05, t + 0.05, GLASS)
        f.box(-42, 42, 1.06, 1.15, t - 0.1, t + 0.1, WHITE)
        f.box(-45, 45, 4.4, 4.7, t - 0.2, t + 0.2, WHITE)
        for x in range(-42, 43, 6):
            f.box(x - 0.1, x + 0.1, 0, 4.5, t - 0.1, t + 0.1, WHITE)
        for x in range(-39, 40, 6):
            f.box(x - 1.8, x + 1.8, 4.37, 4.42, t - 0.12, t + 0.12, LIGHT, 0.9)
    f.beam([(0, 5.35 - 0.1 * t * t, t) for t in np.linspace(-3, 3, 9)], 90, 0.16, PANE)


def kachidoki(mesh, spec):
    """Two low steel arches, the central drawbridge and its stone control towers."""
    f = Frame(mesh, *spec["middle"], spec["along"], "kachidoki")
    steel = (91, 154, 167)
    for side in (-1, 1):
        for t in (-12.4, 12.4):
            x = side * 31.5
            for offset, half in [(9.8, 0.3), (13.9, 0.8)]:
                z = np.sign(t) * offset
                f.box(x - 3.1, x + 3.1, 0, 4.4, z - half, z + half, SAND)
            f.box(x - 3.1, x + 3.1, 4.4, 6, t - 2.9, t + 2.9, SAND)
            f.box(x - 3, x + 3, 6, 8, t - 2.2, t + 2.2, PANE)
            f.box(x - 3.4, x + 3.4, 8, 8.8, t - 2.7, t + 2.7, STONE)
            f.box(x - 2.6, x + 2.6, 8.8, 9.7, t - 2, t + 2, SAND)
            for dx in (-2.9, 0, 2.9):
                f.box(x + dx - 0.18, x + dx + 0.18, 6, 8, t - 2.3, t + 2.3, SAND)
        for t in (-9.5, 9.5):
            arch = [(side * (76 + x), 13 - 12 * (x / 44) ** 2, t) for x in range(-44, 45, 4)]
            f.beam(arch, 0.85, 1.1, steel)
            for x, y, _ in arch:
                f.tube((x, 0, t), (x, y, t), 0.15, 0.15, steel, 5)
            for (x, y, _), (a, b, _) in zip(arch, arch[1:]):
                if min(y, b) > 7:
                    f.tube((x, y, t), (a, b, -t), 0.2, 0.2, steel, 5)
                    if t > 0:
                        f.box(x - 0.21, x + 0.21, y - 0.24, y + 0.32, -9.5, 9.5, steel)


def gate_bridge(mesh, spec):
    """The upper and lower chords, diagonals and transverse bracing of the Tokyo Gate Bridge."""
    f = Frame(mesh, *spec["middle"], spec["along"], "gate-bridge")
    # The walked surface is 22.4 m across. Keep both chords outside the sidewalks.
    sides = (-12, 12)
    for panel in range(spec["start"], spec["end"]):
        s, end = panel * 24, (panel + 1) * 24
        low, high = np.interp([abs(panel), abs(panel + 1)], [0, 3, 9, 16], [9, 9, 43, 5])
        for t in sides:
            f.box(s, end, 0, 1.2, t - 0.8, t + 0.8, WHITE)
            f.beam([(s, low, t), (end, high, t)], 1.6, 1.6, WHITE)
            f.tube((s, 0, t), (s, low, t), 0.66, 0.66, WHITE, 6)
            if panel == 15:  # No next panel to supply the last upright at Wakasu.
                f.tube((end, 0, t), (end, high, t), 0.66, 0.66, WHITE, 6)
            diagonal = [(s, low, t), (end, 0, t)] if panel % 2 else [(s, 0, t), (end, high, t)]
            f.tube(*diagonal, 0.67, 0.67, WHITE, 6)
        if low > 6:
            f.box(s - 0.6, s + 0.6, low, low + 1, *sides, WHITE)
        if min(low, high) > 8:
            for t in sides:
                f.tube((s, low, t), (end, high, -t), 0.33, 0.33, STONE, 5)


def finish(mesh, spec):
    f = Frame.of(mesh, spec, "finish")
    f.box(-6, 6, 0, 17, -5, 5, WHITE)
    for y in (4, 8, 12):
        f.box(-6.2, 6.2, y, y + 3, -5.2, 5.2, GLASS)
        f.box(-6.6, 6.6, y + 3, y + 3.4, -5.6, 5.6, WHITE)
    f.box(-7, 7, 16.5, 17.3, -6, 6, PANE)
    f.box(-1, 1, 0, 17.5, -5.6, -5.3, (47, 111, 140))


BUILDERS = {model.__name__: model for model in
            (entrance, castle_gate, timber_gate, shinmon, stele, showakan, science, budokan, honkan, kabukiza, honganji, sports_hall,
             big_sight, miraikan,
             marina, meiji_maru, soya, tropical, wind, track, suitengu, lock_gate, hachiman, triton_bridge, kachidoki, gate_bridge, finish)} | landmarks_west_wards.BUILDERS
