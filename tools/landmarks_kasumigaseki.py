"""The models made by hand from the National Diet to Hibiya Park, put where monuments_kasumigaseki.py has planned them."""
import numpy as np

import landmarks_shinjuku
from drawing import Frame, Roof
from landmarks_shibuya import roof as flat_roof
from masonry import PANE, PANE_LIT, lathe, opening, stone_walls
from meshes import Mesh

GRANITE, GRANITE_DARK, GRANITE_LIGHT = (206, 198, 180), (178, 170, 152), (218, 212, 196)
BRICK, BRICK_DARK, TRIM, SLATE, SLATE_DARK = (158, 72, 54), (132, 58, 44), (222, 214, 198), (74, 82, 90), (54, 60, 68)
COPPER = (110, 152, 134)
STONE, STONE_DARK, WATER, SPRAY = (190, 186, 176), (150, 146, 138), (70, 118, 138), (214, 232, 240)


def diet(mesh: Mesh, spec: dict) -> None:
    stone_walls(mesh, spec["ring"], 20.9, GRANITE, GRANITE_DARK, [(1.8, 5.2, 0.9, False), (7.4, 13.0, 0.95, False), (15.0, 18.4, 0.9, False)], 4.4)
    flat_roof(mesh, spec["ring"], 20.9, GRANITE_DARK)
    f = Frame.of(mesh, spec, "diet")
    long, deep = spec["half"]
    # the raised pavilions in the middle of the two wings, one for each house
    for k in (-1, 1):
        f.box(k * long * 0.62 - 13.0, k * long * 0.62 + 13.0, 20.9, 25.5, -14.0, 26.0, GRANITE, matte=True)
        f.box(k * long * 0.62 - 13.5, k * long * 0.62 + 13.5, 25.5, 26.3, -14.5, 26.5, GRANITE_DARK, matte=True)
    # the middle and its porch with tall columns
    f.box(-17.0, 17.0, 0.0, 27.0, -20.0, deep - 9.0, GRANITE, matte=True)
    f.box(-17.6, 17.6, 26.2, 27.6, -20.6, deep - 8.4, GRANITE_DARK, matte=True)
    f.box(-12.5, 12.5, 0.0, 1.4, deep - 9.0, deep + 5.0, GRANITE_DARK, matte=True)
    f.box(-12.0, 12.0, 16.5, 20.5, deep - 9.0, deep - 0.5, GRANITE, matte=True)
    f.box(-12.5, 12.5, 20.5, 21.3, deep - 9.0, deep + 0.1, GRANITE_DARK, matte=True)
    for s in (-10.6, -3.8, 3.8, 10.6):
        f.box(s - 1.1, s + 1.1, 1.4, 16.5, deep - 3.0, deep - 0.8, GRANITE_LIGHT, matte=True)
    for s in (-7.2, 0.0, 7.2):
        f.face([(q, y, deep - 8.9) for q, y in opening(s, 1.9, 1.4, 12.6, False)], PANE_LIT, 0.35)
    # the tower: a square storey of columns, and a pyramid in steps
    middle = 14.0
    f.box(-13.0, 13.0, 27.0, 31.0, middle - 13.0, middle + 13.0, GRANITE, matte=True)
    f.box(-10.6, 10.6, 31.0, 43.0, middle - 10.6, middle + 10.6, GRANITE_DARK, matte=True)
    for s in np.linspace(-9.6, 9.6, 7):
        for k in (-1, 1):
            f.box(s - 0.7, s + 0.7, 31.0, 42.0, middle + k * 11.2 - 0.6, middle + k * 11.2 + 0.6, GRANITE_LIGHT, matte=True)
            f.box(k * 11.2 - 0.6, k * 11.2 + 0.6, 31.0, 42.0, middle + s - 0.7, middle + s + 0.7, GRANITE_LIGHT, matte=True)
    f.box(-12.2, 12.2, 42.0, 43.6, middle - 12.2, middle + 12.2, GRANITE, matte=True)
    for step in range(9):
        half = 10.8 - step * 1.02
        f.box(-half, half, 43.6 + step * 1.55, 43.6 + (step + 1) * 1.55, middle - half, middle + half, GRANITE if step % 2 else GRANITE_LIGHT,
              matte=True)
    f.box(-2.3, 2.3, 57.5, 61.8, middle - 2.3, middle + 2.3, PANE_LIT, gain=0.25)
    f.box(-2.8, 2.8, 61.8, 62.6, middle - 2.8, middle + 2.8, GRANITE_DARK, matte=True)
    lathe(f, (0.0, middle), [(2.4, 62.6), (1.2, 64.2), (0.0, 65.5)], GRANITE_DARK, 4)


def justice(mesh: Mesh, spec: dict) -> None:
    ring = spec["ring"]
    stone_walls(mesh, ring, 14.0, BRICK, TRIM, [(1.6, 4.4, 0.75, False), (5.9, 8.9, 0.75, True), (10.3, 12.6, 0.7, False)], 3.7)
    flat_roof(mesh, ring, 14.0, SLATE_DARK)
    f = Frame.of(mesh, spec, "justice")
    world = Frame(mesh, 0.0, 0.0, (1, 0), "justice-roof")
    world.prism(spec["attic"], 14.0, 17.4, SLATE, matte=True)
    long, deep = spec["half"]
    # steep slate roofs over the middle and the ends of the wings
    for s, wide, foot, ridge in ((0.0, 9.5, 16.0, 25.0), (-long + 8.5, 8.0, 14.6, 22.0), (long - 8.5, 8.0, 14.6, 22.0)):
        near = deep - 0.8 if s else deep - 9.0
        f.box(s - wide, s + wide, 0.0, foot, near - 15.0, near, BRICK, matte=True)
        for y in (5.0, 9.6):
            f.box(s - wide - 0.1, s + wide + 0.1, y, y + 0.35, near - 15.1, near + 0.1, TRIM, matte=True)
        for q in (-0.55, 0.0, 0.55):
            for low, high in ((1.4, 4.4), (6.0, 9.0), (10.6, 13.2)):
                f.face([(a, y, near + 0.12) for a, y in opening(s + q * wide, 0.8, low, high, True)], PANE_LIT if q else PANE, 0.3 if q else 0.0)
        Roof(f, s - wide, s + wide, near - 15.0, near, foot, ridge, over=0.5, lift=0.0, hip=0.85, sweep=0.75, coarse=True).build(
            SLATE, COPPER, TRIM)
    for s in np.arange(-long + 22.0, long - 20.0, 9.0):
        if abs(s) > 12.0:
            f.box(s - 0.7, s + 0.7, 17.0, 20.6, -1.0, 0.6, BRICK_DARK, matte=True)


def hibiya_fountain(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, *spec["middle"], (1, 0), "hibiya-fountain")
    r = spec["radius"]
    lathe(f, (0, 0), [(r, 0.0), (r, 0.75), (r - 0.9, 0.75), (r - 0.9, 0.42)], [STONE, STONE_DARK], 32)
    ring = [(np.cos(k) * (r - 0.8), np.sin(k) * (r - 0.8)) for k in np.linspace(0, 2 * np.pi, 32, endpoint=False)]
    f.cap(ring, 0.45, WATER, gain=0.12)
    lathe(f, (0, 0), [(2.6, 0.4), (1.5, 1.6), (4.6, 2.1), (4.8, 2.4), (4.5, 2.4), (4.4, 2.2)], STONE, 24)
    lathe(f, (0, 0), [(1.1, 2.0), (0.8, 3.4), (2.4, 3.8), (2.5, 4.1), (2.3, 4.1), (2.2, 3.95)], STONE, 20)
    for radius, y in ((4.5, 2.32), (2.3, 4.02)):
        f.cap([(np.cos(k) * radius, np.sin(k) * radius) for k in np.linspace(0, 2 * np.pi, 20, endpoint=False)], y, WATER, gain=0.15)
    # the high jet, the veils off the bowls and the ring of jets that arch inwards
    f.tube((0, 4.0, 0), (0, 8.4, 0), 0.28, 0.06, SPRAY, 6, gain=0.3, caps=False)
    lathe(f, (0, 0), [(5.4, 0.45), (5.2, 1.5), (4.8, 2.35)], SPRAY, 20, gain=0.18)
    lathe(f, (0, 0), [(3.0, 2.35), (2.8, 3.3), (2.5, 4.05)], SPRAY, 16, gain=0.2)
    for k in np.linspace(0, 2 * np.pi, 16, endpoint=False):
        u, v = np.cos(k), np.sin(k)
        path = [(u * d, 0.45 + 3.0 * (1 - ((d - 9.0) / 3.4) ** 2), v * d) for d in (12.4, 11.2, 9.8, 8.4, 7.0, 5.6)]
        for a, b in zip(path, path[1:]):
            f.tube(a, b, 0.07, 0.07, SPRAY, 4, gain=0.3, caps=False)


def hibiya_hall(mesh: Mesh, spec: dict) -> None:
    """The Public Hall and Shisei Kaikan at the south of the park share a brown brick exterior and clock tower."""
    brick, trim, gold = (142, 91, 62), (112, 74, 57), (222, 191, 131)
    ring = spec["ring"]
    stone_walls(mesh, ring, 23.0, brick, trim, [(1.4, 5.7, 1.0, True), (7.0, 10.5, 0.8, False),
                                               (12.0, 19.9, 1.0, True)], 3.8)
    flat_roof(mesh, ring, 23.0, SLATE_DARK)
    f = Frame(mesh, 4982.8, 2044.9, (-0.436, 0.899), "hibiya_hall")
    # Raised auditorium and the bank of vertical piers facing the park.
    f.box(-28, 7, 23, 28, -15, 15, brick)
    f.box(-28.6, 7.6, 27.6, 28.4, -15.6, 15.6, trim, matte=True)
    for x in np.linspace(-28.7, 7.8, 11):
        f.box(x - 0.45, x + 0.45, 0, 24.1, 17.7, 18.8, brick)
        f.box(x - 0.53, x + 0.53, 23.8, 24.4, 17.7, 18.9, GRANITE_DARK, matte=True)
    f.box(-21, 0, 5.8, 6.4, 17.8, 21, trim, matte=True)
    # Setbacks of the square tower. A dial on each of its four sides.
    for width, bottom, top, colour in [(7, 23, 30, brick), (6.1, 30, 39, trim), (6.5, 39, 40, brick),
                                        (5.7, 40, 41, trim), (4.8, 41, 42.9, COPPER)]:
        f.box(21 - width, 21 + width, bottom, top, -width, width, colour, matte=True)
    for a in np.arange(4) * np.pi / 2:
        x, _, z = f.at(21, 0, 0)
        side = Frame(mesh, x, z, f.u * np.cos(a) + f.v * np.sin(a), "clock")
        for s in (-5.4, -4.1, 4.1, 5.4):
            side.box(s - 0.35, s + 0.35, 28.8, 40.5, 5.8, 6.44, brick, matte=True)
        for radius, depth, colour in [(2.9, 6.2, gold), (2.55, 6.27, PANE)]:
            side.face([(radius * np.cos(t), 35.1 + radius * np.sin(t), depth)
                       for t in np.arange(24) * np.pi / 12], colour, matte=True)
        for t in np.arange(12) * np.pi / 6:
            s, y = 2.2 * np.sin(t), 35.1 + 2.2 * np.cos(t)
            side.box(s - 0.1, s + 0.1, y - 0.14, y + 0.14, 6.28, 6.37, gold, gain=0.5)
        side.beam([(-1.2, 35.8, 6.4), (0, 35.1, 6.4), (1.55, 36.25, 6.4)], 0.17, 0.18, gold, gain=0.55)


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "diet": diet, "justice": justice, "hibiya_fountain": hibiya_fountain,
                  "hibiya_hall": hibiya_hall}
