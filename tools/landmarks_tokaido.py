"""The models made by hand along the old Tokaido, put where monuments_tokaido.py has planned them."""
import numpy as np

import landmarks_shinjuku
from common import rng
from drawing import Frame
from landmarks_shibuya import BRONZE, BRONZE_DARK, BRONZE_WORN, Figure
from meshes import Mesh

STONE, STONE_DARK, ROCK, ROCK_DARK, GREEN = (178, 172, 160), (134, 130, 122), (96, 88, 82), (70, 64, 62), (84, 112, 62)
VERMILION, GILT, DARK = (204, 58, 40), (214, 172, 74), (44, 40, 38)


def dragon_gate(mesh: Mesh, spec: dict) -> None:
    """The stone gate whose two posts have dragons wound round them, one going up and one coming down."""
    f, half = Frame(mesh, spec["x"], spec["z"], (0, -1), "dragon-gate"), spec["half"]
    for k in (-1, 1):
        f.box(k * half - 0.5, k * half + 0.5, 0.0, 0.35, -0.5, 0.5, STONE_DARK)
        f.tube((k * half, 0.35, 0), (k * half * 0.97, 4.6, 0), 0.32, 0.27, STONE, 12)
        turns = np.linspace(0, 1, 23)
        coil = [(k * half * (1 - 0.03 * t) + 0.36 * np.cos(k * t * 15), 0.7 + 3.3 * t, 0.36 * np.sin(k * t * 15)) for t in turns]
        for i, (a, b) in enumerate(zip(coil[:-1], coil[1:])):
            thick = 0.1 * np.sin(np.pi * (0.15 + 0.8 * turns[i])) + 0.04
            f.tube(a, b, thick, thick, STONE_DARK, 6, caps=False)
        head = coil[-1] if k > 0 else coil[0]
        f.blob((head[0], head[1], head[2] + 0.12), 0.24, STONE_DARK, f"dragon{k}", fine=False)
    f.box(-half - 0.4, half + 0.4, 3.75, 4.05, -0.16, 0.16, STONE)
    f.box(-0.5, 0.5, 4.05, 4.65, -0.12, 0.12, STONE_DARK)
    f.box(-half - 0.8, half + 0.8, 4.6, 4.9, -0.24, 0.24, STONE)
    f.box(-half - 1.0, half + 1.0, 4.9, 5.12, -0.3, 0.3, STONE_DARK)


def small_fuji(mesh: Mesh, spec: dict) -> None:
    """A mound of dark lava with a path of steps up to its top, as people who could not travel to Mount Fuji built."""
    f, radius, height = Frame(mesh, spec["x"], spec["z"], (1, 0), "small-fuji"), spec["radius"], spec["height"]
    g = rng("small-fuji", 0)
    sides, rows = 22, 7
    rings = []
    for r in range(rows + 1):
        t = r / rows
        wide = radius * (1 - t) ** 1.25 * 0.86 + 1.5
        rings.append([(wide * np.cos(a) * g.uniform(0.92, 1.08), height * t + (g.uniform(-0.2, 0.2) if 0 < r < rows else 0),
                       wide * np.sin(a) * g.uniform(0.92, 1.08)) for a in np.linspace(0, 2 * np.pi, sides, endpoint=False)])
    for r, (low, high) in enumerate(zip(rings[:-1], rings[1:])):
        for i in range(sides):
            j = (i + 1) % sides
            rgb = GREEN if g.random() < 0.45 - 0.05 * r else (ROCK if g.random() < 0.6 else ROCK_DARK)
            for tri in ((low[j], low[i], high[i]), (low[j], high[i], high[j])):
                f.face(tri, rgb, matte=True)
    f.face(rings[-1][::-1], STONE_DARK, matte=True)
    # the steps wind half round it, with a stone at each station
    for i in range(34):
        t = i / 33
        a = 0.35 - 2.6 * t
        wide = radius * (1 - t) ** 1.25 * 0.86 + 1.75
        s, d = wide * np.cos(a), wide * np.sin(a)
        f.box(s - 0.55, s + 0.55, max(0.0, height * t - 0.5), height * t + 0.12, d - 0.4, d + 0.4, STONE)
        if i % 4 == 3:
            f.box(s + 0.65, s + 0.9, height * t - 0.3, height * t + 0.9, d - 0.12, d + 0.12, STONE_DARK)
    f.box(-0.5, 0.5, height, height + 0.9, -0.3, 0.3, STONE)


def red_bridge(mesh: Mesh, spec: dict) -> None:
    a, b = np.array(spec["from"]), np.array(spec["to"])
    length, half = float(np.linalg.norm(b - a)), spec["half"]
    f = Frame(mesh, *((a + b) / 2), (b - a) / length, "red-bridge")
    count = round(length / 3.3)
    for k in (-half, half):
        for i in range(count + 1):
            s = -length / 2 + i * length / count
            tall = 1.75 if i in (0, count) else 1.3
            f.tube((s, 0, k), (s, tall, k), 0.12, 0.12, VERMILION)
            f.tube((s, tall, k), (s, tall + 0.1, k), 0.15, 0.13, GILT)
            f.tube((s, tall + 0.1, k), (s, tall + 0.34, k), 0.13, 0.02, GILT)
        for y, thick in ((0.3, 0.05), (0.72, 0.05), (1.15, 0.08)):
            f.tube((-length / 2, y, k), (length / 2, y, k), thick, thick, VERMILION, 6)


def jizo(mesh: Mesh, spec: dict) -> None:
    """The great bronze Jizo, seated with a staff and a jewel on a lotus, on a tall plinth."""
    (x, z), facing = spec["at"], spec["facing"]
    f = Frame(mesh, x, z, (facing[1], -facing[0]), "jizo")
    for half, y0, y1, rgb in ((1.7, 0.0, 0.5, STONE_DARK), (1.35, 0.5, 1.7, STONE), (1.5, 1.7, 1.95, STONE_DARK)):
        f.box(-half, half, y0, y1, -half, half, rgb, matte=True)
    man = Figure(mesh, x, z, 1.95, facing, 0.35)
    man.limb([((0, 0.0, 0), 1.0, 0.95), ((0, 0.22, 0), 1.25, 1.15), ((0, 0.4, 0), 1.15, 1.05)], BRONZE_DARK, 12)
    # folded legs under the robe, the body, the round shaven head
    man.ball((0, 0.62, 0.14), (1.08, 0.34, 0.86), BRONZE, 5, 12)
    man.limb([((0, 0.6, -0.12), 0.72, 0.55), ((0, 1.1, -0.1), 0.6, 0.44), ((0, 1.65, -0.08), 0.62, 0.36), ((0, 1.9, -0.06), 0.28, 0.24),
              ((0, 2.02, -0.04), 0.2, 0.18)], BRONZE, 10)
    man.ball((0, 2.36, 0.0), (0.33, 0.41, 0.36), BRONZE_WORN, 7, 11)
    man.ball((0, 2.52, 0.33), (0.035, 0.035, 0.03), GILT, 3, 6)
    for k in (-1, 1):
        man.ball((k * 0.34, 2.3, -0.02), (0.05, 0.2, 0.08), BRONZE_WORN, 4, 6)
        man.limb([((k * 0.55, 1.62, -0.05), 0.17, 0.2), ((k * 0.72, 1.12, 0.12), 0.17, 0.18), ((k * 0.42, 0.98, 0.5), 0.12, 0.12)], BRONZE)
    man.ball((0.34, 1.12, 0.62), (0.14, 0.16, 0.14), BRONZE_WORN, 4, 7)
    man.limb([((-0.45, 0.35, 0.68), 0.035, 0.035), ((-0.45, 2.45, 0.6), 0.035, 0.035)], BRONZE_DARK, 6)
    man.limb([((-0.45, 2.42, 0.6), 0.13, 0.03), ((-0.45, 2.7, 0.6), 0.13, 0.03)], GILT, 8)


def ryoma(mesh: Mesh, spec: dict) -> None:
    """Sakamoto Ryoma at twenty, in a kimono and a pleated hakama, his hand on his sword, looking for the black ships."""
    (x, z), facing = spec["at"], spec["facing"]
    f = Frame(mesh, x, z, (facing[1], -facing[0]), "ryoma")
    f.box(-0.8, 0.8, 0.0, 0.35, -0.8, 0.8, STONE_DARK, matte=True)
    f.box(-0.62, 0.62, 0.35, 1.45, -0.62, 0.62, STONE, matte=True)
    f.box(-0.42, 0.42, 0.75, 1.15, 0.62, 0.65, BRONZE_DARK)
    man, k = Figure(mesh, x, z, 1.45, np.asarray(facing, float) / np.linalg.norm(facing), 0.35), 1.15
    big = lambda path: [(np.array(p) * k, w * k, d * k) for p, w, d in path]
    for side in (-1, 1):
        man.ball(np.array((side * 0.13, 0.04, 0.08 + side * 0.05)) * k, np.array((0.07, 0.05, 0.14)) * k, BRONZE_DARK, 3, 6)
        man.limb(big([((side * 0.15, 0.05, side * 0.05), 0.17, 0.19), ((side * 0.12, 0.5, side * 0.03), 0.15, 0.17),
                      ((side * 0.07, 0.95, 0), 0.13, 0.14)]), BRONZE, 8)
    man.limb(big([((0, 0.92, 0), 0.19, 0.15), ((0, 1.2, 0.0), 0.21, 0.15), ((0, 1.4, 0), 0.2, 0.13), ((0, 1.5, 0), 0.08, 0.08)]), BRONZE, 10)
    man.limb(big([((0, 0.94, 0), 0.2, 0.16), ((0, 1.02, 0), 0.2, 0.16)]), BRONZE_DARK, 10)
    man.ball(np.array((0, 1.62, 0.02)) * k, np.array((0.09, 0.12, 0.1)) * k, BRONZE_WORN, 6, 9)
    man.ball(np.array((0, 1.68, -0.02)) * k, np.array((0.1, 0.09, 0.105)) * k, BRONZE_DARK, 5, 9)
    man.ball(np.array((0, 1.74, -0.1)) * k, np.array((0.04, 0.04, 0.07)) * k, BRONZE_DARK, 3, 6)
    man.limb(big([((0.21, 1.38, 0), 0.07, 0.08), ((0.32, 1.12, 0.02), 0.09, 0.1), ((0.24, 0.98, 0.14), 0.05, 0.05)]), BRONZE)
    man.limb(big([((-0.21, 1.38, 0), 0.07, 0.08), ((-0.3, 1.12, 0.0), 0.09, 0.1), ((-0.3, 0.88, 0.08), 0.045, 0.05)]), BRONZE)
    man.limb(big([((0.2, 1.06, 0.3), 0.018, 0.022), ((0.26, 0.82, -0.45), 0.018, 0.022)]), BRONZE_DARK, 5)


def old_stone(mesh: Mesh, spec: dict) -> None:
    """The tall stone at the old execution ground, on two steps."""
    (x, z), facing = spec["at"], spec["facing"]
    f = Frame(mesh, x, z, (facing[1], -facing[0]), "old-stone")
    f.box(-1.3, 1.3, 0.0, 0.35, -1.0, 1.0, STONE_DARK, matte=True)
    f.box(-0.8, 0.8, 0.35, 0.8, -0.65, 0.65, STONE, matte=True)
    f.box(-0.45, 0.45, 0.8, 3.7, -0.3, 0.3, STONE_DARK, matte=True)
    f.box(-0.5, 0.5, 3.7, 3.85, -0.35, 0.35, STONE, matte=True)


# with the gates of the station, which are Shinjuku's
BUILDERS: dict = {
    **landmarks_shinjuku.BUILDERS,
    "dragon_gate": dragon_gate, "small_fuji": small_fuji, "red_bridge": red_bridge, "jizo": jizo, "ryoma": ryoma,
    "old_stone": old_stone,
}
