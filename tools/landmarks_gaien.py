"""The models made by hand from Sendagaya to Yotsuya, put where monuments_gaien.py has planned them."""
import numpy as np

import landmarks_shinjuku
from drawing import Frame, Roof
from gymnasium import CONCRETE, CONCRETE_DARK, STEEL, STEEL_DARK
from landmarks_shibuya import Front
from landmarks_shibuya import roof as flat_roof
from masonry import PANE, PANE_LIT, dome, lathe, opening, skin, stone_walls
from meshes import Mesh

CEDAR, CEDAR_DARK, WHITE, SHADE, LEAVES = (188, 146, 98), (150, 110, 70), (232, 232, 228), (70, 70, 72), (92, 122, 74)
SEATS = [(214, 206, 190), (150, 132, 100), (112, 130, 96), (232, 228, 218), (164, 150, 124)]
TRACK, GRASS = (168, 74, 56), (82, 138, 66)
GRANITE, GRANITE_DARK = (204, 198, 184), (176, 170, 156)
COPPER, COPPER_DARK, GOLD, IRON = (112, 158, 138), (82, 122, 108), (222, 182, 82), (240, 240, 236)


def _world(mesh: Mesh, key: str) -> Frame:
    """A frame in which s is x and t is z."""
    return Frame(mesh, 0.0, 0.0, (1, 0), key)


def stadium(mesh: Mesh, spec: dict) -> None:
    """Three rings of eaves with cedar slats under them, a white roof that hangs far in, and the stands and the field that
    show from above."""
    f = _world(mesh, "stadium")
    outer, inner = np.asarray(spec["outer"]), np.asarray(spec["inner"])
    depth = float(np.linalg.norm(outer - inner, axis=1).mean())

    def ring(d: float, y: float) -> list:
        """The points at height y about `d` m in from the outline."""
        return [(x, y, z) for x, z in outer + (inner - outer) * d / depth]

    slats = [CEDAR, CEDAR_DARK]
    # the ground floor: glass and doors behind pillars
    skin(f, ring(6.0, 0.0), ring(6.0, 8.0), [PANE, PANE, PANE_LIT, PANE])
    for x, _, z in ring(2.6, 0.0)[::2]:
        f.tube((x, 0.0, z), (x, 8.0, z), 0.45, 0.45, WHITE, 6, matte=True, caps=False)
    foot = 8.0
    for out, top in ((1.6, 16.0), (0.8, 24.0), (0.0, 34.0)):
        # an eave: slats below, a white edge, plants on top; and the open gallery above it
        skin(f, ring(6.4, foot), ring(out, foot + 1.0), slats)
        skin(f, ring(out, foot + 1.0), ring(out, foot + 1.9), WHITE)
        skin(f, ring(out, foot + 1.9), ring(5.0, foot + 2.1), [LEAVES, WHITE, LEAVES])
        skin(f, ring(5.0, foot + 2.1), ring(5.0, foot + 3.2), WHITE)
        skin(f, ring(6.4, foot + 2.1), ring(6.4, top), [SHADE, SHADE, PANE_LIT, SHADE, SHADE, SHADE])
        for x, _, z in ring(5.6, 0.0)[::4]:
            f.tube((x, foot + 2.1, z), (x, top, z), 0.3, 0.3, WHITE, 5, matte=True, caps=False)
        foot = top
    skin(f, ring(7.0, 34.0), ring(-1.2, 37.0), slats)
    skin(f, ring(-1.2, 37.0), ring(-1.2, 38.0), WHITE)
    skin(f, ring(-1.2, 38.0), ring(depth * 0.5, 46.0), [WHITE, (222, 222, 220)])
    skin(f, ring(depth * 0.5, 46.0), ring(depth * 0.92, 47.4), [(206, 214, 218), (196, 206, 212)])
    # inside
    skin(f, ring(depth * 0.92, 45.0), ring(depth * 0.92, 47.4), WHITE, back=True)
    skin(f, ring(depth * 0.92, 45.0), ring(depth * 0.4, 37.0), slats)
    skin(f, ring(depth * 0.3, 34.0), ring(depth * 0.92, 2.0), SEATS)
    skin(f, ring(depth * 0.92, 0.3), ring(depth * 1.05, 0.3), TRACK)
    f.cap([(x, z) for x, _, z in ring(depth * 1.05, 0.0)], 0.3, GRASS, matte=True)


def metro_gym(mesh: Mesh, spec: dict) -> None:
    f = _world(mesh, "metro-gym")
    rim = np.asarray(spec["rim"])
    a, b = np.asarray(spec["ridge"], float)
    middle, half = (a + b) / 2, float(np.linalg.norm(b - a)) / 2
    along = (b - a) / (2 * half)
    w = np.clip((rim - middle) @ along / half, -1, 1)
    ridge = middle + along * (w * half)[:, None]
    height = 14.0 + 14.0 * (1 - w**2)
    inside = middle + (rim - middle) * 0.94

    def level(q: float) -> list:
        """The shell from its rim at 0 to the ridge at 1."""
        xz = rim + (ridge - rim) * q
        return [(x, 7.5 + (h - 7.5) * np.sin(q * np.pi / 2), z) for (x, z), h in zip(xz, height)]

    ground = lambda points, y: [(x, y, z) for x, z in points]
    skin(f, ground(inside, 0.0), ground(inside, 3.4), CONCRETE_DARK)
    skin(f, ground(inside, 3.4), ground(inside, 6.6), [PANE, PANE_LIT, PANE])
    skin(f, ground(inside, 6.6), ground(rim, 6.6), CONCRETE)
    skin(f, ground(rim, 6.6), ground(rim, 7.5), CONCRETE)
    levels = [level(q) for q in np.linspace(0, 1, 8)]
    for low, high in zip(levels, levels[1:]):
        skin(f, low, high, [STEEL, STEEL_DARK])
    line = [tuple(middle + along * half * s) for s in np.linspace(-1, 1, 11)]
    f.beam([(x, 14.0 + 14.0 * (1 - s**2) - 0.2, z) for s, (x, z) in zip(np.linspace(-1, 1, 11), line)], 1.6, 0.9, CONCRETE, matte=True)


def picture_gallery(mesh: Mesh, spec: dict) -> None:
    stone_walls(mesh, spec["ring"], 16.0, GRANITE, GRANITE_DARK, [(11.0, 13.4, 0.7, False)], 9.0)
    flat_roof(mesh, spec["ring"], 16.0, GRANITE_DARK)
    front = Front(*spec["front"])
    middle, half = front.length / 2, min(front.length / 2, 11.0)
    # the porch: a taller block with three arches at the top of its steps
    front.box(mesh, middle - half, middle + half, 0.0, 19.0, -6.0, 0.9, GRANITE)
    front.box(mesh, middle - half - 0.4, middle + half + 0.4, 18.0, 19.4, -6.0, 1.4, GRANITE_DARK)
    for k in (-1, 0, 1):
        s = middle + k * half * 0.6
        front.shape(mesh, opening(s, 2.3, 1.2, 11.6, True), 0.95, GRANITE_DARK)
        front.shape(mesh, opening(s, 1.9, 1.2, 11.2, True), 1.0, PANE_LIT if k == 0 else PANE, glow=0.4 if k == 0 else 0.0)
    for step in range(4):
        front.box(mesh, middle - half, middle + half, 0.3 * step, 0.3 * (step + 1), 0.0, 4.0 - 0.7 * step, GRANITE_DARK)
    f = Frame(mesh, *spec["dome"], front.u, "gallery-dome")
    f.box(-11.0, 11.0, 16.0, 20.5, -11.0, 11.0, GRANITE, matte=True)
    f.box(-11.5, 11.5, 20.5, 21.1, -11.5, 11.5, GRANITE_DARK, matte=True)
    lathe(f, (0, 0), [(9.4, 21.1), (9.4, 24.0), (9.9, 24.0), (9.9, 24.6)], GRANITE, 24)
    lathe(f, (0, 0), dome(9.4, 24.6, 7.0), [COPPER, COPPER_DARK], 24)
    lathe(f, (0, 0), [(1.4, 31.2), (1.4, 32.4), (0.0, 33.4)], GRANITE_DARK, 8)


def palace(mesh: Mesh, spec: dict) -> None:
    """Granite walls with two rows of windows under green copper roofs, a porch of columns, and a globe between suits of
    armour over it."""
    stone_walls(mesh, spec["ring"], 21.0, GRANITE, GRANITE_DARK, [(2.2, 8.2, 1.1, True), (11.4, 16.6, 1.0, True)], 4.6)
    flat_roof(mesh, spec["ring"], 21.0, COPPER_DARK)
    n = np.asarray(spec["facing"])
    f = Frame(mesh, *spec["front"], (n[1], -n[0]), "palace")
    # the frame's own right is the west; t runs out into the court
    for s0, s1, t0, t1, ridge in ((-43.0, 43.0, -13.0, -2.0, 25.5), (-44.0, 44.0, -52.0, -41.0, 25.5), (45.0, 57.0, -10.0, 23.0, 25.5),
                                  (-57.0, -45.0, -10.0, 23.0, 25.5)):
        Roof(f, s0, s1, t0, t1, 21.0, ridge, over=0.0, lift=0.0, hip=0.7, sweep=0.8, coarse=True).build(COPPER, COPPER_DARK, GRANITE_DARK)
    # the raised middle and its porch
    f.box(-11.0, 11.0, 0.0, 24.0, -10.0, 1.4, GRANITE, matte=True)
    f.box(-11.6, 11.6, 23.2, 24.4, -10.4, 2.0, GRANITE_DARK, matte=True)
    f.box(-7.0, 7.0, 7.6, 8.8, 1.0, 7.4, GRANITE, matte=True)
    f.box(-7.6, 7.6, 0.0, 0.7, 1.0, 9.0, GRANITE_DARK, matte=True)
    for s in (-6.2, -2.4, 2.4, 6.2):
        f.tube((s, 0.7, 6.6), (s, 7.6, 6.6), 0.5, 0.42, GRANITE, 10, matte=True)
    for s in (-9.0, -5.4, 5.4, 9.0):
        f.tube((s, 9.6, 2.0), (s, 20.2, 2.0), 0.55, 0.45, GRANITE, 8, matte=True)
    for k in (-1, 0, 1):
        door = opening(k * 3.4, 1.2, 0.8, 6.4, True)
        f.face([(s, y, 1.45) for s, y in door], PANE_LIT, 0.4)
        window = opening(k * 3.4, 1.2, 11.0, 18.0, True)
        f.face([(s, y, 1.45) for s, y in window], PANE)
    f.face([(-8.0, 24.4, 1.9), (8.0, 24.4, 1.9), (0.0, 28.6, 1.9)], GRANITE, matte=True)
    f.face([(8.0, 24.4, 0.9), (-8.0, 24.4, 0.9), (0.0, 28.6, 0.9)], GRANITE, matte=True)
    f.box(-3.0, 3.0, 25.2, 26.4, 1.9, 2.1, GOLD)
    for k in (-1, 1):
        # a suit of armour, and at the end of the wing a copper globe with stars
        lathe(f, (k * 9.6, 0.4), [(0.9, 24.4), (0.6, 26.0), (1.0, 27.0), (0.45, 27.6), (0.6, 28.3), (0.0, 29.0)], COPPER_DARK, 8)
        lathe(f, (k * 30.0, -7.0), [(1.5, 24.8), (1.0, 26.0), *[(2.1 * np.sin(a), 28.0 - 2.1 * np.cos(a)) for a in np.linspace(0.5, np.pi, 7)]],
              [COPPER, GOLD, COPPER_DARK], 12)


def palace_gate(mesh: Mesh, spec: dict) -> None:
    """White iron bars with gilt tips between stone posts, higher at the double gate in the middle."""
    a, b = np.asarray(spec["from"], float), np.asarray(spec["to"], float)
    length = float(np.linalg.norm(b - a))
    f = Frame(mesh, *((a + b) / 2), (b - a) / length, "palace-gate")
    half, gate = length / 2, 6.5
    posts = [k * s for k in (-1, 1) for s in (gate, *np.linspace(gate + 11.0, half - 0.5, 6))]
    for s in posts:
        tall = 6.2 if abs(s) == gate else 3.9
        f.box(s - 0.55, s + 0.55, 0.0, tall, -0.55, 0.55, GRANITE, matte=True)
        f.box(s - 0.75, s + 0.75, tall, tall + 0.35, -0.75, 0.75, GRANITE_DARK, matte=True)
        lathe(f, (s, 0.0), [(0.16, tall + 0.35), (0.42, tall + 0.8), (0.0, tall + 1.3)], GOLD if abs(s) == gate else GRANITE_DARK, 8)
    f.box(-half, half, 0.0, 0.5, -0.3, 0.3, GRANITE_DARK, matte=True)
    for y in (0.75, 2.75):
        f.box(-half, half, y, y + 0.1, -0.05, 0.05, IRON)
    for s in np.arange(-half + 0.4, half, 0.45):
        inside = abs(s) < gate - 0.5
        top = 5.4 - 1.6 * abs(s) / gate if inside else 3.2
        f.tube((s, 0.5, 0.0), (s, top, 0.0), 0.045, 0.045, IRON, 4, caps=False)
        f.tube((s, top, 0.0), (s, top + 0.3, 0.0), 0.08, 0.0, GOLD, 4, caps=False)
    for k in (-1, 1):
        lathe(f, (k * 3.0, 0.12), [(0.0, 2.6), (0.7, 3.1), (0.0, 3.6)], GOLD, 8)


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "stadium": stadium, "metro_gym": metro_gym, "picture_gallery": picture_gallery,
                  "palace": palace, "palace_gate": palace_gate}
