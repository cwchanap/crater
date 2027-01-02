"""The models made by hand from Shinsaibashi to Amerikamura, put where monuments_shinsaibashi.py has planned them."""
import numpy as np

import landmarks_osaka
from common import GLASS
from drawing import Frame
from landmarks_osaka import STONE, STONE_DARK, WOOD_DARK, bend
from landmarks_shibuya import Figure, Front, edges, parapet, roof, shell
from masonry import PANE, PANE_LIT, hull, stone_walls
from meshes import Mesh

BRICK, GRANITE, CARVED = (158, 112, 86), (196, 184, 162), (222, 206, 176)
COPPER, COPPER_DARK, FLAME = (118, 168, 146), (84, 132, 114), (255, 196, 84)
# larger than she is, to be seen from the street
TALL = 1.5


def _pointed(s: float, half: float, foot: float, top: float) -> list:
    """The outline of a window with a pointed head."""
    spring = top - half * 1.7
    side = [(half * np.cos(q) ** 0.8, spring + half * 1.7 * np.sin(q)) for q in np.linspace(0, np.pi / 2, 5)[:-1]]
    return [(s - half, foot), (s + half, foot), *((s + d, y) for d, y in side), (s, top), *((s - d, y) for d, y in side[::-1])]


def gothic_store(mesh: Mesh, spec: dict) -> None:
    ring, top, back, high = [tuple(p) for p in spec["ring"]], spec["top"], [tuple(p) for p in spec["back"]], spec["high"]
    stone_walls(mesh, ring, top, BRICK, GRANITE, [(0.6, 4.6, 1.5, False), (8.4, 11.0, 0.9, False), (12.4, 15.0, 0.9, False), (16.4, 19.0, 0.9, False), (20.4, 23.0, 0.9, False)], 4.4)
    roof(mesh, ring, top, (128, 124, 116), "daimaru")
    for edge in edges(ring):
        count = int((edge.length - 0.8) / 4.4)
        edge.box(mesh, 0.0, edge.length, 5.6, 6.6, 0.0, 0.45, GRANITE)
        edge.box(mesh, 0.0, edge.length, 24.0, 24.5, 0.0, 0.4, GRANITE)
        for i in range(count):
            # tall pointed windows under the roof, and slim pillars that end in pinnacles
            s = edge.length / 2 + (i - (count - 1) / 2) * 4.4
            edge.shape(mesh, _pointed(s, 1.3, 25.0, 29.4), 0.06, CARVED)
            edge.shape(mesh, _pointed(s, 1.0, 25.3, 29.0), 0.1, PANE_LIT if i % 3 else PANE, glow=0.4 if i % 3 else 0.0)
            edge.box(mesh, s + 1.9, s + 2.5, 6.6, top, 0.0, 0.35, GRANITE)
            edge.box(mesh, s + 1.95, s + 2.45, top, top + 2.0, -0.4, 0.3, CARVED)
            edge.quad(mesh, s + 1.95, s + 2.45, top, top + 2.0, -0.4, CARVED, back=True)
    parapet(mesh, ring, top, 1.2, GRANITE)
    shell(mesh, back, top, high, (206, 212, 216), GLASS, "daimaru-tower")
    roof(mesh, back, high, (128, 128, 128), "daimaru-tower")
    parapet(mesh, back, high, 1.0, (214, 214, 212))
    # the great door on Midosuji: three carved frames, one in the other, and a star over it
    f = Front(*spec["front"])
    m = f.length / 2
    f.box(mesh, m - 7.4, m + 7.4, 0.0, 24.0, 0.0, 0.5, GRANITE)
    for n, (half, head) in enumerate(((5.6, 17.0), (4.8, 16.0), (4.0, 15.0))):
        f.shape(mesh, _pointed(m, half, 0.0, head), 0.54 + 0.04 * n, (CARVED, GRANITE, CARVED)[n])
    f.shape(mesh, _pointed(m, 3.4, 5.4, 14.0), 0.68, PANE_LIT, glow=0.6)
    for s in np.linspace(-2.4, 2.4, 5):
        f.box(mesh, m + s - 0.08, m + s + 0.08, 5.4, 14.0 - abs(s) * 1.6, 0.68, 0.78, GRANITE)
    f.shape(mesh, [(m - 3.4, 0.2), (m + 3.4, 0.2), (m + 3.4, 4.2), (m - 3.4, 4.2)], 0.68, PANE_LIT, glow=0.8)
    f.box(mesh, m - 4.6, m + 4.6, 4.4, 5.0, 0.5, 2.4, (74, 60, 46))
    f.shape(mesh, [(m + r * np.sin(q), 19.4 + r * np.cos(q)) for q, r in ((-k * np.pi / 6, 1.7 if k % 2 == 0 else 0.8) for k in range(12))], 0.56, (236, 196, 96), glow=0.4)
    f.box(mesh, m - 7.8, m + 7.8, 24.0, 24.8, 0.0, 0.8, CARVED)


def triangle_park(mesh: Mesh, spec: dict) -> None:
    """Three steps to sit on, with trees behind and a bin for the cups."""
    a, b = np.asarray(spec["from"]), np.asarray(spec["to"])
    length = float(np.linalg.norm(b - a))
    n = spec["facing"]
    f = Frame(mesh, *((a + b) / 2), (n[1], -n[0]), "triangle-park")
    for i in range(3):
        f.box(-length / 2, length / 2, 0.0, 0.42 * (3 - i), 0.3 + 0.8 * i, 0.3 + 0.8 * (i + 1), (STONE, STONE_DARK)[i % 2], matte=True)
    for k, s in enumerate(np.linspace(-length / 2 + 1.2, length / 2 - 1.2, 4)):
        f.tube((s, 1.2, 0.7), (s, 4.8, 0.7), 0.16, 0.11, WOOD_DARK, 6, matte=True, caps=False)
        f.blob((s, 5.2, 0.7), 1.7, (86, 128, 62), f"park{k}", fine=False)


def liberty(mesh: Mesh, spec: dict) -> None:
    """The small Statue of Liberty on a roof in Amerikamura."""
    f = Frame.of(mesh, {"middle": spec["at"], "facing": spec["facing"]}, "liberty")
    y = spec["roof"]
    hull(f, (y, -2.9, 2.9, -2.9, 2.9), (y + 3.4, -2.3, 2.3, -2.3, 2.3), STONE)
    f.box(-2.5, 2.5, y + 3.4, y + 3.8, -2.5, 2.5, STONE_DARK, matte=True)
    lady = Figure(mesh, *spec["at"], y + 3.8, spec["facing"], 0.2)
    lady.axes = lady.axes * TALL
    lady.limb([((0, 0, 0), 1.35, 1.15), ((0, 2.5, 0.05), 1.1, 0.95), ((0, 4.6, 0), 0.95, 0.75), ((0, 6.0, 0), 1.0, 0.65), ((0, 6.5, 0), 0.35, 0.32)], COPPER, 12)
    for k in np.linspace(-0.9, 0.9, 6):
        bend(lady, [((k, 0.1, 1.05 - 0.3 * abs(k)), 0.12), ((k * 0.75, 4.2, 0.75 - 0.2 * abs(k)), 0.09)], COPPER_DARK, 5)
    lady.ball((0, 7.1, 0.05), (0.5, 0.62, 0.52), COPPER, 7, 11)
    lady.ball((0, 7.05, 0.56), (0.08, 0.12, 0.1), COPPER, 4, 6)
    lady.limb([((0, 7.4, 0.02), 0.58, 0.58), ((0, 7.62, 0.0), 0.58, 0.58)], COPPER_DARK, 12)
    for q in np.linspace(-0.45 * np.pi, 0.45 * np.pi, 7):
        way = np.array((np.sin(q), 0.0, np.cos(q) * 0.9))
        foot = way * 0.5 + (0, 7.52, 0)
        side = np.cross(way, (0, 1, 0)) * 0.1
        lady.spike([foot - side - (0, 0.07, 0), foot + side - (0, 0.07, 0), foot + side + (0, 0.07, 0), foot - side + (0, 0.07, 0)], foot + way * 0.95 + (0, 0.5, 0), COPPER)
    # the torch is in her right hand, the tablet in her left
    bend(lady, [((0.8, 5.9, 0), 0.38), ((1.2, 7.2, 0.1), 0.3), ((1.25, 8.7, 0.15), 0.22)], COPPER, 8)
    bend(lady, [((1.25, 8.6, 0.15), 0.1), ((1.25, 9.3, 0.15), 0.14), ((1.25, 9.5, 0.15), 0.38)], COPPER_DARK, 8)
    fire = Figure(mesh, *spec["at"], y + 3.8, spec["facing"], 1.2)
    fire.axes = fire.axes * TALL
    fire.limb([((1.25, 9.5, 0.15), 0.28, 0.28), ((1.25, 9.9, 0.15), 0.34, 0.34), ((1.25, 10.6, 0.15), 0.05, 0.05)], FLAME, 8)
    bend(lady, [((-0.85, 5.8, 0), 0.38), ((-1.15, 4.7, 0.4), 0.3), ((-0.7, 4.5, 0.95), 0.2)], COPPER, 8)
    lady.limb([((-0.85, 4.2, 0.95), 0.42, 0.09), ((-0.95, 5.5, 0.85), 0.42, 0.09)], COPPER_DARK, 4)


BUILDERS: dict = {**landmarks_osaka.BUILDERS, "gothic_store": gothic_store, "triangle_park": triangle_park, "liberty": liberty}
