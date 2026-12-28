"""The models made by hand from Suidobashi to Ochanomizu, put where monuments_ochanomizu.py has planned them."""
import numpy as np

import landmarks_shinjuku
from drawing import Frame, Roof
from landmarks_shibuya import edges
from landmarks_shibuya import roof as flat_roof
from masonry import PANE, PANE_LIT, cross, dome, lathe, skin, stone_walls
from meshes import Mesh

CLOTH, CLOTH_SHADE, CABLE = (240, 240, 238), (226, 228, 230), (200, 204, 208)
PANEL, PANEL_DARK, BLUE = (214, 210, 200), (168, 164, 156), (40, 88, 160)
WHEEL_RED, STEEL, RAIL, CABINS = (206, 52, 56), (220, 222, 226), (236, 150, 40), [(236, 90, 80), (250, 200, 70), (80, 160, 210), (120, 190, 110)]
WHITEWASH, TRIM, COPPER, COPPER_DARK, GOLD = (232, 230, 222), (206, 202, 190), (98, 148, 126), (70, 112, 96), (222, 182, 82)
LACQUER, LACQUER_DARK, STONE, DOOR = (44, 42, 42), (30, 29, 30), (164, 158, 146), (120, 60, 44)


def tokyo_dome(mesh: Mesh, spec: dict) -> None:
    """The cloth roof swells from a slanted rim, with the cables that hold it down in a grid; a low ring of gates below."""
    f = Frame(mesh, 0.0, 0.0, (1, 0), "tokyo-dome")
    foot, height = spec["foot"], spec["height"]
    for number, front in enumerate(edges(foot)):
        front.quad(mesh, 0.0, front.length, 0.0, height, 0.0, PANEL)
        front.box(mesh, 0.0, front.length, 5.0, 5.8, 0.0, 1.4, BLUE)
        front.box(mesh, 0.0, front.length, height - 0.8, height, 0.0, 0.4, PANEL_DARK)
        count = int(front.length / 5.0)
        for i in range(count):
            s = (i + 0.5) * front.length / count
            lit = (i + number) % 3 == 0
            front.quad(mesh, s - 1.7, s + 1.7, 0.2, 4.2, 0.05, PANE_LIT if lit else PANE, glow=0.5 if lit else 0.0)
    flat_roof(mesh, foot, height, PANEL_DARK)
    rim = np.asarray(spec["rim"])
    middle = rim.mean(axis=0)

    def ring(k: float, y) -> list:
        """The rim drawn in to `k` of its size; the pillow has softer corners the further in."""
        xz = middle + (rim - middle) * k
        return [(x, y, z) for x, z in xz]

    # the walls lean out to the rim, which is higher to the south-west
    skin(f, ring(0.96, height), ring(1.0, 22.0), [PANEL, PANEL, PANEL_DARK])
    skin(f, ring(1.0, 22.0), ring(1.0, 23.6), CLOTH_SHADE)
    levels = [(k, 23.6 + 31.4 * (1 - k**2.4)) for k in np.linspace(1.0, 0.0, 11)]
    for n, ((k0, y0), (k1, y1)) in enumerate(zip(levels, levels[1:])):
        colors = [CLOTH, CLOTH, CLOTH, CABLE] if n % 2 else [CLOTH_SHADE, CLOTH, CLOTH_SHADE, CABLE]
        skin(f, ring(k0, y0), ring(max(k1, 0.004), y1), colors, gain=0.0)


def big_wheel(mesh: Mesh, spec: dict) -> None:
    x, hub, z = spec["hub"]
    way = np.asarray(spec["through"])
    # s runs across the wheel, t the way one rides through it
    f, r = Frame(mesh, x, z, (way[1], -way[0]), "big-wheel"), spec["radius"]
    turn = np.linspace(0, 2 * np.pi, 41)
    rim = lambda radius, t: [(radius * np.cos(a), hub + radius * np.sin(a), t) for a in turn]
    for radius, thick in ((r, 0.45), (r - 2.6, 0.35)):
        for t in (-1.3, 1.3):
            path = rim(radius, t)
            for p, q in zip(path, path[1:]):
                f.tube(p, q, thick, thick, WHEEL_RED, 5, matte=True, caps=False)
    for i, a in enumerate(turn[:-1]):
        out = np.array((np.cos(a), np.sin(a)))
        for t in (-1.3, 1.3):
            f.tube((*(out * (r - 2.6) + (0, hub)), t), (*(out * r + (0, hub)), -t if i % 2 else t), 0.14, 0.14, STEEL, 4, caps=False)
        cabin = out * (r + 2.0) + (0, hub)
        f.box(cabin[0] - 1.0, cabin[0] + 1.0, cabin[1] - 1.1, cabin[1] + 1.1, -1.0, 1.0, CABINS[i % len(CABINS)], matte=True)
        f.box(cabin[0] - 1.02, cabin[0] + 1.02, cabin[1] - 0.1, cabin[1] + 0.8, -0.8, 0.8, PANE_LIT if i % 3 == 0 else PANE,
              gain=0.5 if i % 3 == 0 else 0.0)
    # it turns on rollers at the ends of four legs
    for k in (-1, 1):
        for t in (-1, 1):
            grip = np.array((k * (r - 2.6) * 0.94, hub - (r - 2.6) * 0.34))
            f.tube((k * 15.0, 24.0, t * 9.0), (*grip, t * 1.8), 0.8, 0.5, STEEL, 8, matte=True)
            f.tube((k * 9.0, 24.0, t * 5.0), (k * 12.0, hub - (r - 2.6) * 0.88, t * 1.8), 0.6, 0.45, STEEL, 8, matte=True)
    _coaster(mesh, spec["coaster"], spec["roofs"])


def _coaster(mesh: Mesh, points: list, roofs: list) -> None:
    """Two rails on a spine round a closed way, on masts where there is a roof below."""
    f = Frame(mesh, 0.0, 0.0, (1, 0), "coaster")
    p = np.asarray(points, float)
    way = []
    for i in range(len(p)):
        a, b, c, d = (p[(i + k) % len(p)] for k in (-1, 0, 1, 2))
        for w in np.linspace(0, 1, 6, endpoint=False):
            way.append(0.5 * (2 * b + (c - a) * w + (2 * a - 5 * b + 4 * c - d) * w**2 + (3 * b - a - 3 * c + d) * w**3))
    for i, here in enumerate(way):
        there = way[(i + 1) % len(way)]
        ahead = there - here
        side = np.array((-ahead[2], 0.0, ahead[0])) / np.hypot(ahead[0], ahead[2]) * 0.75
        f.tube(here - (0, 0.9, 0), there - (0, 0.9, 0), 0.4, 0.4, RAIL, 5, matte=True, caps=False)
        for k in (-1, 1):
            f.tube(here + side * k, there + side * k, 0.1, 0.1, STEEL, 4, caps=False)
        f.tube(here - side, here + side, 0.1, 0.1, STEEL, 4, caps=False)
    for (x, y, z), roof in zip(points, roofs):
        if roof:
            f.tube((x, roof - 0.5, z), (x, y - 1.0, z), 0.55, 0.4, STEEL, 7, matte=True, caps=False)


def nikolai(mesh: Mesh, spec: dict) -> None:
    stone_walls(mesh, spec["ring"], 12.0, WHITEWASH, TRIM, [(3.0, 8.6, 0.8, True)], 3.6)
    flat_roof(mesh, spec["ring"], 12.0, COPPER_DARK)
    f = Frame(mesh, *spec["middle"], spec["axis"], "nikolai")
    # the arms of the cross, the drum with its windows, and the dome
    for half_s, half_t in ((13.0, 5.4), (5.4, 11.0)):
        f.box(-half_s, half_s, 12.0, 14.6, -half_t, half_t, WHITEWASH, matte=True)
        Roof(f, -half_s, half_s, -half_t, half_t, 14.6, 18.2, over=0.3, lift=0.0, hip=0, sweep=1.0, coarse=True).build(
            COPPER, COPPER_DARK, TRIM, plaster=WHITEWASH)
    lathe(f, (0, 0), [(8.2, 13.0), (8.2, 21.4), (8.8, 21.4), (8.8, 22.2)], WHITEWASH, 16)
    for k in range(16):
        a = 2 * np.pi * k / 16
        out, side = np.array((np.cos(a), np.sin(a))), np.array((-np.sin(a), np.cos(a)))
        at = lambda i, y, d=8.16: (*(out * d + side * i)[:1], y, (out * d + side * i)[1])
        f.face([at(0.6, 16.6), at(-0.6, 16.6), at(-0.6, 20.0), at(0.0, 20.7), at(0.6, 20.0)], PANE_LIT if k % 3 == 0 else PANE,
               0.4 if k % 3 == 0 else 0.0)
    lathe(f, (0, 0), dome(8.6, 22.2, 8.4, 7), [COPPER, COPPER_DARK], 16)
    lathe(f, (0, 0), [(1.3, 30.4), (1.3, 32.2), (1.6, 32.2), (0.9, 33.6), (0.0, 34.0)], TRIM, 8)
    cross(f, (0, 0), 33.8, 2.6, GOLD)
    # the belfry over the porch
    s = -15.5
    f.box(s - 3.2, s + 3.2, 0.0, 21.0, -3.2, 3.2, WHITEWASH, matte=True)
    for y in (12.0, 20.4):
        f.box(s - 3.6, s + 3.6, y, y + 0.6, -3.6, 3.6, TRIM, matte=True)
    for t0, t1, s0, s1 in ((-1.2, 1.2, s - 3.26, s - 3.2), (-1.2, 1.2, s + 3.2, s + 3.26), (-3.26, -3.2, s - 1.2, s + 1.2), (3.2, 3.26, s - 1.2, s + 1.2)):
        f.box(s0, s1, 14.4, 18.8, t0, t1, PANE, matte=True)
    f.box(s - 3.3, s - 3.2, 0.6, 5.0, -1.5, 1.5, DOOR, matte=True)
    lathe(f, (s, 0.0), [(4.4, 21.0), (2.4, 24.6), (0.9, 27.0), (0.9, 28.4), (1.3, 28.9), (0.0, 30.6)], [COPPER, COPPER_DARK], 8)
    cross(f, (s, 0.0), 30.3, 2.0, GOLD)


def seido(mesh: Mesh, spec: dict) -> None:
    def house(part: dict, axis, key: str, walls: float, ridge: float, doors: int) -> None:
        f, (a, b) = Frame(mesh, *part["middle"], axis, key), part["half"]
        f.box(-a, a, 0.0, 0.8, -b, b, STONE, matte=True)
        f.box(-a + 0.8, a - 0.8, 0.8, walls, -b + 0.8, b - 0.8, LACQUER, matte=True)
        for s in np.linspace(-a + 0.5, a - 0.5, 2 * doors + 2):
            for t in (-b + 0.5, b - 0.5):
                f.tube((s, 0.8, t), (s, walls, t), 0.2, 0.2, LACQUER_DARK, 8, matte=True, caps=False)
        for i in range(doors):
            s = (i - (doors - 1) / 2) * (2 * a / (doors + 1))
            f.box(s - 1.1, s + 1.1, 0.8, 4.2, b - 0.78, b - 0.7, DOOR, matte=True)
        Roof(f, -a, a, -b, b, walls, ridge, over=1.5, lift=0.7).build(COPPER, COPPER_DARK, LACQUER_DARK, gold=GOLD, plaster=LACQUER)

    house(spec["hall"], spec["axis"], "taiseiden", 7.6, 14.2, 5)
    house(spec["gate"], spec["axis"], "kyodanmon", 5.4, 9.4, 3)
    for i, wing in enumerate(spec["wings"]):
        house(wing, wing["axis"], f"seido-wing{i}", 4.0, 6.4, 3)


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "tokyo_dome": tokyo_dome, "big_wheel": big_wheel, "nikolai": nikolai, "seido": seido}
