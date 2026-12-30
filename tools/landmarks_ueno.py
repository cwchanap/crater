"""The models made by hand between Akihabara and Ueno Park, put where monuments_ueno.py has planned them."""
import numpy as np

import landmarks_shinjuku
from common import GLASS, PLAIN
from drawing import Frame, Roof
from landmarks_shibuya import BRONZE, BRONZE_DARK, BRONZE_WORN, Figure, Front, edges, roof, screen_block, shell
from meshes import Mesh

BRICK, BRICK_DARK, GRANITE = (150, 78, 60), (118, 58, 46), (176, 168, 156)
WINDOW, WARM = (34, 38, 44), (255, 214, 150)
VERMILION, PLASTER, COPPER, COPPER_DARK, GOLD = (190, 62, 44), (232, 226, 212), (104, 138, 124), (72, 98, 90), (214, 172, 74)
WOOD = (74, 44, 34)
RED, YELLOW, STEEL = (206, 40, 38), (250, 200, 50), (206, 208, 210)
STONE, STONE_DARK = (164, 158, 146), (132, 128, 120)
JET, FOAM = (226, 238, 244), (240, 246, 250)


def arch(front: Front, middle: float, half: float, spring: float, rise: float, sides: int = 9) -> list:
    """The outline (s, y) of an arched opening that starts at the ground."""
    turn = np.linspace(0, np.pi, sides)
    crown = [(middle + half * np.cos(t), spring + rise * np.sin(t)) for t in turn]
    return [(middle - half, 0.3), (middle + half, 0.3), *crown]


def brick_arcade(mesh: Mesh, spec: dict) -> None:
    """A brick wall as high as the railway behind it, with glazed arches between piers of brick and granite."""
    front = Front(spec["from"], spec["to"])
    length, top, plane = front.length, 6.4, 0.5
    front.box(mesh, 0.0, length, 0.0, top, -0.5, plane, BRICK)
    front.box(mesh, 0.0, length, top, top + 0.35, -0.5, plane + 0.25, GRANITE)
    front.box(mesh, 0.0, length, 0.0, 0.3, plane, plane + 0.2, GRANITE)
    count = round(length / 9.4)
    bay = length / count
    for i in range(count):
        middle = (i + 0.5) * bay
        front.shape(mesh, arch(front, middle, 3.35, 2.5, 2.75), plane + 0.03, BRICK_DARK)
        front.shape(mesh, arch(front, middle, 2.95, 2.5, 2.4), plane + 0.06, GRANITE)
        front.shape(mesh, arch(front, middle, 2.75, 2.5, 2.2), plane + 0.09, WARM, glow=0.35)
        # the glazing bars
        for s in (-1.4, 0.0, 1.4):
            front.quad(mesh, middle + s - 0.06, middle + s + 0.06, 0.3, 4.3 if s else 4.65, plane + 0.12, WINDOW)
        front.quad(mesh, middle - 2.75, middle + 2.75, 2.45, 2.6, plane + 0.12, WINDOW)
    for i in range(count + 1):
        s = min(max(i * bay, 0.55), length - 0.55)
        front.box(mesh, s - 0.55, s + 0.55, 0.0, top, plane, plane + 0.35, BRICK)
        for y in (0.3, 2.4, 5.6):
            front.box(mesh, s - 0.6, s + 0.6, y, y + 0.3, plane, plane + 0.4, GRANITE)


def ameyoko_arch(mesh: Mesh, spec: dict) -> None:
    """Two posts and a board across the lane that rises in the middle, edged with lamps."""
    f, half = Frame(mesh, spec["x"], spec["z"], spec["axis"], "ameyoko"), spec["half"]
    for k in (-1, 1):
        f.box(k * half - 0.3, k * half + 0.3, 0.0, 1.0, -0.3, 0.3, STONE_DARK)
        f.tube((k * half, 1.0, 0), (k * half, 8.4, 0), 0.2, 0.2, STEEL)
        f.tube((k * half, 8.4, 0), (k * half, 8.9, 0), 0.32, 0.0, YELLOW, gain=0.8)
    reach = half - 0.2
    top = lambda s: 8.5 + 0.9 * (1 - (s / reach) ** 2)
    line = np.linspace(-reach, reach, 9)
    board = [(-reach, 6.35), (reach, 6.35), *((s, top(s)) for s in line[::-1])]
    rim = [(s * 1.03, y + (0.22 if y > 7 else -0.22)) for s, y in board]
    for side in (1, -1):
        turned = lambda pts, t: [(s, y, side * t) for s, y in (pts if side > 0 else pts[::-1])]
        f.face(turned(rim, 0.2), RED, gain=0.35)
        f.face(turned(board, 0.26), (250, 246, 232), gain=0.4)
        # the lower board with the name in letters
        f.face(turned([(-half * 0.62, 5.25), (half * 0.62, 5.25), (half * 0.62, 6.2), (-half * 0.62, 6.2)], 0.24),
               (40, 64, 150))
        for s in np.linspace(-reach + 0.35, reach - 0.35, 11):
            f.box(s - 0.08, s + 0.08, 6.17, 6.33, *sorted((side * 0.2, side * 0.32)), WARM, gain=1.3)
    f.box(-half, half, 6.05, 6.2, -0.15, 0.15, STEEL)
    for (s0, y0), (s1, y1) in zip(rim[2:], rim[3:]):
        f.face([(s0, y0, 0.2), (s0, y0, -0.2), (s1, y1, -0.2), (s1, y1, 0.2)][::-1], RED, matte=True)


def saigo(mesh: Mesh, spec: dict) -> None:
    """A stout man in a short kimono with a sword in his sash, a dog on a lead beside him, on a stepped stone."""
    x, z, facing = spec["x"], spec["z"], spec["facing"]
    f = Frame(mesh, x, z, (facing[1], -facing[0]), "saigo")
    for half, y0, y1, rgb in ((spec["half"], 0.0, 0.5, STONE_DARK), (2.1, 0.5, 1.0, STONE), (1.55, 1.0, 3.5, STONE),
                              (1.75, 3.5, 3.85, STONE_DARK)):
        f.box(-half, half, y0, y1, -half, half, rgb, matte=True)
    f.box(-0.8, 0.8, 1.7, 2.7, 1.55, 1.6, BRONZE_DARK)
    base, k = 3.85, 2.0  # twice as large as life
    man = Figure(mesh, x, z, base, facing, 0.6)  # floodlit at night
    big = lambda path: [(np.array(p) * k, w * k, d * k) for p, w, d in path]
    for side in (-1, 1):
        ahead = 0.1 * side
        man.limb(big([((side * 0.13, 0.03, ahead - 0.02), 0.075, 0.1), ((side * 0.13, 0.2, ahead), 0.065, 0.07),
                      ((side * 0.14, 0.5, ahead * 0.6), 0.1, 0.1)]), BRONZE_WORN)
        man.ball(np.array((side * 0.13, 0.04, ahead + 0.08)) * k, np.array((0.07, 0.04, 0.14)) * k, BRONZE_DARK, 3, 6)
    # the kimono to the knees, the belly over the sash, the broad chest
    man.limb(big([((0, 0.42, 0), 0.3, 0.24), ((0, 0.75, 0), 0.27, 0.22), ((0, 0.92, 0.02), 0.28, 0.24),
                  ((0, 1.02, 0.02), 0.285, 0.25), ((0, 1.25, 0.0), 0.3, 0.22), ((0, 1.42, -0.01), 0.24, 0.16),
                  ((0, 1.5, 0), 0.1, 0.1)]), BRONZE, 10)
    man.limb(big([((0, 0.88, 0.015), 0.3, 0.26), ((0, 0.98, 0.015), 0.3, 0.262)]), BRONZE_DARK, 10)
    # head: heavy, with cropped hair
    man.ball(np.array((0, 1.64, 0.02)) * k, np.array((0.115, 0.145, 0.125)) * k, BRONZE_WORN, 6, 9)
    man.ball(np.array((0, 1.71, -0.01)) * k, np.array((0.12, 0.1, 0.125)) * k, BRONZE_DARK, 5, 9)
    man.ball(np.array((0, 1.62, 0.145)) * k, np.array((0.022, 0.03, 0.025)) * k, BRONZE_WORN, 3, 6)
    # his left hand on the sword, the right one holding the lead
    man.limb(big([((-0.29, 1.36, 0), 0.095, 0.1), ((-0.4, 1.12, 0.0), 0.12, 0.12), ((-0.33, 0.98, 0.14), 0.06, 0.06),
                  ((-0.27, 0.97, 0.22), 0.045, 0.045)]), BRONZE)
    man.limb(big([((0.29, 1.36, 0), 0.095, 0.1), ((0.4, 1.12, 0.02), 0.12, 0.12), ((0.42, 0.93, 0.16), 0.06, 0.06),
                  ((0.42, 0.88, 0.22), 0.045, 0.05)]), BRONZE)
    man.limb(big([((-0.24, 1.0, 0.3), 0.02, 0.025), ((-0.34, 0.8, -0.3), 0.02, 0.025)]), BRONZE_DARK, 5)
    # the dog at his right
    dx = 0.56
    dog = lambda p: tuple(np.array((dx, 0, 0.12)) + np.array(p))
    man.limb(big([(dog((0, 0.36, -0.27)), 0.07, 0.075), (dog((0, 0.38, 0.0)), 0.085, 0.09),
                  (dog((0, 0.42, 0.2)), 0.085, 0.1), (dog((0, 0.56, 0.3)), 0.055, 0.06)]), BRONZE_WORN)
    for sx, sz in ((-0.05, -0.24), (0.05, -0.24), (-0.05, 0.19), (0.05, 0.19)):
        man.limb(big([(dog((sx, 0.0, sz)), 0.025, 0.03), (dog((sx, 0.36, sz)), 0.04, 0.045)]), BRONZE_WORN, 5)
    man.ball(np.array(dog((0, 0.64, 0.33))) * k, np.array((0.065, 0.065, 0.08)) * k, BRONZE_WORN)
    man.limb(big([(dog((0, 0.62, 0.36)), 0.04, 0.04), (dog((0, 0.61, 0.46)), 0.025, 0.025)]), BRONZE_WORN, 5)
    for sx in (-1, 1):
        base_ring = [tuple(np.array(dog(p)) * k) for p in ((sx * 0.06, 0.68, 0.31), (sx * 0.02, 0.7, 0.31),
                                                           (sx * 0.04, 0.68, 0.35))]
        man.spike(base_ring, tuple(np.array(dog((sx * 0.05, 0.78, 0.31))) * k), BRONZE)
    man.limb(big([(dog((0, 0.42, -0.32)), 0.03, 0.03), (dog((0, 0.55, -0.38)), 0.03, 0.03),
                  (dog((0, 0.6, -0.28)), 0.015, 0.015)]), BRONZE_WORN, 5)
    man.limb(big([((0.42, 0.88, 0.24), 0.008, 0.008), (dog((0, 0.58, 0.29)), 0.008, 0.008)]), BRONZE_DARK, 4)


def _eight(radius: float) -> list:
    turn = np.pi / 8 + np.arange(8) * np.pi / 4
    return [(radius * np.cos(t), radius * np.sin(t)) for t in turn]


def _eight_sided_roof(f: Frame, eave: float, wide: float, top: float, narrow: float) -> None:
    """A sweeping copper roof with ribs down its eight corners and a red soffit."""
    steps = 5
    rows = []
    for q in np.linspace(0, 1, steps):
        radius = narrow + (wide - narrow) * (1 - q) ** 1.5
        rows.append([(s, eave + (top - eave) * q, t) for s, t in _eight(radius)])
    for low, high in zip(rows, rows[1:]):
        for i in range(8):
            j = (i + 1) % 8
            f.face([low[j], low[i], high[i], high[j]], COPPER, matte=True)
            f.tube(low[i], high[i], 0.16, 0.13, COPPER_DARK, 5, matte=True, caps=False)
    for i in range(8):
        a, b = rows[0][i], rows[0][(i + 1) % 8]
        under = [(s, y - 0.3, t) for s, y, t in (a, b)]
        f.face([under[1], under[0], a, b], WOOD, matte=True)
    f.cap(_eight(wide), eave - 0.3, VERMILION, matte=True, down=True)


def bentendo(mesh: Mesh, spec: dict) -> None:
    """Vermilion pillars and white walls under two eight-sided roofs, and a hall of worship under a hipped gable."""
    f = Frame(mesh, spec["x"], spec["z"], spec["axis"], "bentendo")
    r = spec["r"]
    f.prism(_eight(r + 0.9), 0.0, 0.9, STONE, matte=True)
    f.prism(_eight(r - 1.4), 0.9, 5.0, PLASTER)
    f.prism(_eight(r - 2.6), 6.4, 9.4, PLASTER)
    ring, drum = _eight(r - 0.2), _eight(r - 2.4)
    for i in range(8):
        (s0, t0), (s1, t1) = ring[i], ring[(i + 1) % 8]
        for w in (0.0, 1 / 3, 2 / 3):
            s, t = s0 + (s1 - s0) * w, t0 + (t1 - t0) * w
            f.tube((s, 0.9, t), (s, 4.9, t), 0.17, 0.17, VERMILION)
        for y in (1.7, 4.3):
            f.beam([(s0, y, t0), (s1, y, t1)], 0.14, 0.22, VERMILION)
        # doors between the pillars, set in the white wall
        (a0, b0), (a1, b1) = _eight(r - 1.36)[i], _eight(r - 1.36)[(i + 1) % 8]
        f.beam([(a0 + (a1 - a0) * 0.28, 0.9, b0 + (b1 - b0) * 0.28), (a0 + (a1 - a0) * 0.72, 0.9, b0 + (b1 - b0) * 0.72)],
               0.12, 2.9, VERMILION if i % 2 else (150, 46, 34))
        (s0, t0), (s1, t1) = drum[i], drum[(i + 1) % 8]
        f.tube((s0, 6.4, t0), (s0, 9.4, t0), 0.16, 0.16, VERMILION)
        for y in (7.6, 9.0):
            f.beam([(s0, y, t0), (s1, y, t1)], 0.14, 0.2, VERMILION)
    _eight_sided_roof(f, 4.9, r + 1.9, 7.2, r - 2.7)
    _eight_sided_roof(f, 9.3, r, 13.2, 0.35)
    f.tube((0, 13.1, 0), (0, 13.7, 0), 0.5, 0.35, GOLD)
    f.blob((0, 14.1, 0), 0.5, GOLD, "bentendo", squash=1.1, jitter=0.0)
    f.tube((0, 14.5, 0), (0, 15.3, 0), 0.18, 0.0, GOLD)
    # the hall before it
    hall = spec["hall"]
    f = Frame(mesh, hall["x"], hall["z"], spec["axis"], "bentendo-hall")
    a, b = hall["wide"] / 2, hall["long"] / 2
    f.box(-a, a, 0.0, 0.7, -b, b, STONE, matte=True)
    f.box(-a + 1.5, a - 1.5, 0.7, 4.9, -b + 1.5, b - 1.5, PLASTER)
    for s in np.linspace(-a + 0.4, a - 0.4, 4):
        for t in np.linspace(-b + 0.4, b - 0.4, 6):
            if abs(s) > a - 0.5 or abs(t) > b - 0.5:
                f.tube((s, 0.7, t), (s, 4.9, t), 0.16, 0.16, VERMILION)
    for y in (1.5, 4.4):
        corners = [(-a + 0.4, y, -b + 0.4), (a - 0.4, y, -b + 0.4), (a - 0.4, y, b - 0.4), (-a + 0.4, y, b - 0.4)]
        for p, q in zip(corners[1 if y < 2 else 0:], [*corners[2 if y < 2 else 1:], corners[0]]):
            f.beam([p, q], 0.14, 0.22, VERMILION)
    for t in np.linspace(-b + 3.0, b - 3.0, 4):
        for s in (a - 1.46, -a + 1.46):
            f.box(s - 0.06, s + 0.06, 0.7, 3.7, t - 1.0, t + 1.0, (150, 46, 34))
    Roof(f, -a, a, -b, b, 4.9, 9.2, over=1.3, lift=0.6).build(COPPER, COPPER_DARK, WOOD, gold=GOLD, plaster=PLASTER)


def fountain(mesh: Mesh, spec: dict) -> None:
    """A stone kerb round the basin, a tall jet in the middle and rows of low ones along it."""
    f = Frame(mesh, spec["x"], spec["z"], spec["axis"], "fountain")
    for edge in edges(spec["ring"]):
        edge.box(mesh, 0.0, edge.length, 0.0, 0.42, -0.45, 0.0, STONE)
        edge.quad(mesh, 0.0, edge.length, 0.0, 0.42, -0.45, STONE, back=True)
    half = spec["half"]

    def jet(s: float, t: float, height: float, streams: int) -> None:
        """Streams that rise together and fall apart into a ring of foam."""
        reach, thick = 0.4 * height, 0.025 * height + 0.03
        for turn in np.arange(streams) * 2 * np.pi / streams:
            path = [(s + np.cos(turn) * reach * w, 4 * height * w * (1.15 - w) / 1.3225, t + np.sin(turn) * reach * w)
                    for w in (0.0, 0.2, 0.45, 0.7, 0.92, 1.15)]
            for a, b in zip(path, path[1:]):
                f.tube(a, b, thick, thick, JET, 4, gain=0.45, caps=False)
        f.tube((s, 0.03, t), (s, 0.12, t), reach * 1.3, reach * 1.1, FOAM, 10, gain=0.3)

    jet(0.0, 0.0, 9.0, 14)
    for i, s in enumerate(np.linspace(-half + 4.0, half - 4.0, 8)):
        for t in (-4.5, 4.5):
            jet(s, t, 2.6 if i % 2 else 3.6, 7)


def museum(mesh: Mesh, spec: dict) -> None:
    """The closed upper floors, clad in panels of green pebbles, over a glazed hall that stands back behind pillars."""
    ring, top = spec["ring"], spec["top"]
    shell(mesh, spec["inner"], 0.0, 4.0, (120, 132, 136), GLASS, "museum", 4.0)
    shell(mesh, ring, 4.0, top, (150, 152, 138), PLAIN, "museum", 3.4)
    mesh_ring = Frame(mesh, 0.0, 0.0, (1, 0), "museum")
    mesh_ring.cap(ring, 4.0, (196, 192, 182), matte=True, down=True)
    roof(mesh, ring, top, (150, 148, 142), "museum")
    for edge in edges(ring):
        edge.box(mesh, 0.0, edge.length, 4.0, 4.5, 0.0, 0.12, (188, 184, 174))
        edge.box(mesh, 0.0, edge.length, top, top + 0.5, -0.4, 0.12, (188, 184, 174))
    for x, z in spec["pillars"]:
        mesh_ring.tube((x, 0.0, z), (x, 4.0, z), 0.28, 0.28, (190, 186, 178), 10)


def bunka_kaikan(mesh: Mesh, spec: dict) -> None:
    """Tokyo Bunka Kaikan. The flared concrete canopy shelters the glazed foyer opposite the art museum."""
    ring = spec["ring"]
    concrete, shade, soffit = (198, 195, 182), (99, 103, 103), (81, 129, 149)
    shell(mesh, ring, 0, 1, BRICK_DARK, PLAIN, "bunka")
    shell(mesh, ring, 1, 10, (76, 97, 112), GLASS, "bunka", 4.5)
    roof(mesh, ring, 10, shade)
    f = Frame(mesh, *spec["origin"], spec["axis"], "bunka")
    # Deep shade over the entrance, with a blue lining and an upturned edge.
    for low, high, colour in [(9.7, 10.2, soffit), (10.2, 12.2, concrete), (12.2, 12.6, shade)]:
        sections = []
        for s in (-46, -38, -28, 0, 28, 38, 46):
            y = (abs(s) / 46) ** 5 * 2.0
            sections.append([(s, y + low, -83), (s, y + high, -83), (s, y + high, 7.4), (s, y + low, 7.4)])
        f.loft(sections, colour, matte=True)
    for s, half, a, b, top in spec["columns"]:
        f.box(s - half, s + half, 0, top, a, b, concrete, matte=True)
        f.box(s - 0.1, s + 0.1, 9.55, 9.8, 0, 7.12, shade, matte=True)
    for y in (4.4, 8.9):
        f.box(-43, 43, y, y + 0.38, 0.02, 0.35, shade, matte=True)
    for s, half, a, b, top in spec["doors"]:
        f.box(s - half, s + half, 0, top, a, b, BRICK, matte=True)
        for dx in (-1.2, 1.2):
            f.box(s + dx - 1.07, s + dx + 1.07, 0.52, 3.62, 0.67, 0.76, WINDOW, matte=True)
    f.box(-19, 19, 4.5, 5.05, 0, 4.6, BRICK_DARK, matte=True)
    # The two halls rise above the foyer, with a taller stage house over the large hall.
    for a, b, t0, t1, top in [(-39, 11, -76, -9, 20), (13, 39, -68, -11, 17), (-34, 5, -74, -46, 26.8)]:
        f.box(a, b, 12.5, top, t0, t1, concrete)
        f.box(a - 0.5, b + 0.5, top - 0.55, top, t0 - 0.5, t1 + 0.5, shade, matte=True)
        for s in np.arange(a + 1.8, b - 1.1, 3.1):
            f.box(s - 0.74, s + 0.74, top - 2.45, top - 1.1, t1, t1 + 0.16, WINDOW, matte=True)


def sanctuary(mesh: Mesh, spec: dict) -> None:
    """Local s runs along the facade and positive t faces the approach."""
    key, ring = spec["key"], spec["ring"]
    shell(mesh, ring, 0, 0.88, STONE_DARK, PLAIN, key)
    roof(mesh, ring, 0.88, STONE, key)
    black = (53, 46, 43)
    gold_leaf = (236, 182, 67)
    gilded = key in {"toshogu", "karamon"}
    panel, post = (gold_leaf, GOLD) if gilded else (PLASTER, VERMILION)
    copper, ridge = ((68, 75, 76), (40, 48, 51)) if gilded else (COPPER, COPPER_DARK)

    def hall(s0, s1, t0, t1, eave, peak, bays, porch=False):
        f.box(s0, s1, 0.84, eave, t0, t1, panel, matte=True)
        f.box(s0 - 0.22, s1 + 0.22, 0.84, 1.26, t0 - 0.22, t1 + 0.22, WOOD, matte=True)
        for y, tint in ((eave - 1.05, post), (eave - 0.55, black), (eave - 0.31, GOLD)):
            f.box(s0 - 0.38, s1 + 0.38, y, y + 0.22, t0 - 0.38, t1 + 0.38, tint, matte=True)
        for t, sign in ((t1, 1), (t0, -1)):
            plane = t + sign * 0.08
            for s in np.linspace(s0, s1, bays + 1):
                f.tube((s, 1.1, plane), (s, eave, plane), 0.2, 0.2, post, matte=True)
                f.box(s - 0.4, s + 0.4, eave - 0.72, eave - 0.37, plane - 0.48, plane + 0.48, post, matte=True)
                f.box(s - 0.24, s + 0.24, 1.2, 1.6, plane - 0.24, plane + 0.24, black, matte=True)
            width = (s1 - s0) / bays
            for i in range(bays):
                a = s0 + width * i + 0.38
                b = a + width - 0.76
                f.box(a, b, 1.28, eave - 1.27, plane - 0.04, plane + 0.04, black if gilded else WOOD, matte=True)
                for s in np.linspace(a + 0.13, b - 0.13, 7):
                    f.box(s - 0.047, s + 0.047, 1.3, eave - 1.26, plane - 0.1, plane + 0.1, post, matte=True)
                for y in (1.55, 2.62, eave - 1.58):
                    f.box(a, b, y, y + 0.12, plane - 0.105, plane + 0.105, GOLD if gilded else post, matte=True)
        Roof(f, s0, s1, t0, t1, eave, peak, over=1.62, lift=0.62).build(copper, ridge, WOOD, gold=GOLD, plaster=panel)
        if not porch:
            return
        middle = (s0 + s1) / 2
        for s in (middle - 3.2, middle + 3.2):
            f.tube((s, 0.88, t1 + 2.05), (s, eave - 0.76, t1 + 2.05), 0.23, 0.23, post, matte=True)
            for y in (1.22, eave - 1.33):
                f.box(s - 0.26, s + 0.26, y, y + 0.2, t1 + 1.79, t1 + 2.31, GOLD, matte=True)
        f.box(middle - 3.9, middle + 3.9, eave - 1.07, eave - 0.66, t1 + 1.78, t1 + 2.31, post, matte=True)
        Roof(f, middle - 3.65, middle + 3.65, t1 - 4.9, t1 + 2.7, eave - 0.74, eave + 2.22, over=0.63,
             hip=0.14).build(copper, ridge, post, gold=GOLD, plaster=panel)
        f.box(middle - 0.63, middle + 0.63, eave - 1.47, eave, t1 + 2.31, t1 + 2.44, GOLD, matte=True)
        f.box(middle - 0.5, middle + 0.5, eave - 1.36, eave - 0.1, t1 + 2.44, t1 + 2.5, black, matte=True)

    if key == "myojin":
        # Kanda Myojin. The large copper roof over the worship hall steps down towards the courtyard.
        f = Frame(mesh, 6096, -1340.1, (0.827, 0.562), key)
        # The platform steps inward at the west end of the rear hall. Leave room for the post bases.
        hall(-21.6, 16.4, -18.8, -3, 7.4, 14.1, 9)
        hall(-17.3, 22.4, -3.2, 10.4, 8.3, 15.0, 9)
        hall(-10, 16, 10.2, 19.8, 6.5, 11.8, 7, True)
    elif key == "toshogu":
        # The gold-leaf front of the shrine faces east. The inner sanctuary is behind it.
        f = Frame(mesh, 6341, -2817.5, (0.066, -0.998), key)
        hall(-8.3, 3.5, -13.5, 0.6, 5.3, 9.1, 3)
        hall(-13, 7.7, 0, 11.6, 5.8, 10.2, 5, True)
    elif key == "karamon":
        # Toshogu's closed Karamon gate. Dark cornices and gilded fittings on both faces.
        f = Frame(mesh, 6362.4, -2813.2, (0.058, -0.998), key)
        f.box(-2.42, 2.42, 0.85, 3.78, -1.65, 1.65, gold_leaf, matte=True)
        for side in (-1, 1):
            t = side * 1.7
            for s in (-2.3, -1.45, 0, 1.45, 2.3):
                f.tube((s, 0.85, t), (s, 3.92, t), 0.11, 0.11, black, matte=True)
                for y in (1.04, 3.4):
                    f.tube((s, y, t), (s, y + 0.24, t), 0.14, 0.14, GOLD, matte=True)
            for y in (0.96, 1.38, 2.98, 3.24):
                f.box(-2.52, 2.52, y, y + 0.08, t - 0.1, t + 0.1, black, matte=True)
            for s in (-0.75, 0.75):
                f.tube((s, 2.38, t), (s, 2.38, t + side * 0.18), 0.34, 0.27, WOOD, 12, matte=True)
                f.tube((s, 2.38, t), (s, 2.38, t + side * 0.19), 0.24, 0.2, gold_leaf, 12, matte=True)
        for y, tint in ((3.48, black), (3.62, GOLD), (3.76, post)):
            f.box(-2.83, 2.83, y, y + 0.14, -2.13, 2.13, tint, matte=True)
        Roof(f, -2.65, 2.65, -2.0, 2.0, 3.91, 5.43, over=0.84, lift=0.35).build(copper, ridge, black, gold=GOLD, plaster=panel)
        Roof(f, -1.75, 1.75, -2.54, 2.54, 3.91, 5.24, over=0.45, hip=0, lift=0.18).build(copper, ridge, black, gold=GOLD, plaster=panel)
    else:
        # Kiyomizu Kannon-do and its projecting wooden stage look west across the pond.
        f = Frame(mesh, 6602.5, -2519.8, (0.13, 0.992), key)
        hall(-19.3, -5.3, -7.4, 5.4, 5, 8.5, 5)
        hall(-5.5, 3.4, -3.1, 0.2, 4.1, 5.7, 3)
        hall(3.2, 20.4, -9.9, 5.4, 6.1, 10.8, 5)
        f.box(4.3, 19.8, 1.03, 1.4, 5.4, 10.6, WOOD, matte=True)
        Roof(f, 4.6, 19.5, 3.1, 9.8, 5, 6.9, over=1.15).build(copper, ridge, WOOD)
        for s in np.linspace(4.6, 19.5, 13):
            f.box(s - 0.08, s + 0.08, 1.3, 2.5, 10.2, 10.36, post, matte=True)
        for y in (1.69, 2.26):
            f.box(4.4, 19.7, y, y + 0.12, 10.16, 10.4, post, matte=True)
        for s in np.linspace(4.6, 19.5, 5):
            f.tube((s, 1.35, 9.3), (s, 5, 9.3), 0.18, 0.18, post, matte=True)


# With the gates and stairs of the JR stations, which are Shinjuku's.
BUILDERS: dict = {
    **landmarks_shinjuku.BUILDERS,
    "screen_block": screen_block, "brick_arcade": brick_arcade, "ameyoko_arch": ameyoko_arch, "saigo": saigo,
    "sanctuary": sanctuary, "bentendo": bentendo, "fountain": fountain, "museum": museum, "bunka_kaikan": bunka_kaikan,
}
