"""The sights made by hand in Roppongi, put where monuments_roppongi.py has planned them."""
import numpy as np

from common import GLASS
from drawing import Frame
from landmarks import uv1
from landmarks_shibuya import tower
from masonry import lathe
from meshes import Mesh, linear
from relief import wall_runs

BRONZE, BRONZE_LIGHT, EGG, CAGE = (52, 46, 42), (78, 70, 62), (226, 224, 216), (120, 112, 100)
STEEL, STEEL_DARK, CONCRETE, PANE = (168, 172, 176), (120, 124, 130), (186, 184, 178), (96, 116, 132)


def bud_tower(mesh: Mesh, spec: dict) -> None:
    """Glass walls through rings of one count of points, each above the last, and a crown of its own height at every point."""
    rings, heights, paint, rgb = spec["rings"], spec["heights"], uv1(GLASS, spec["key"], 4.6), linear(spec["rgb"])
    runs = list(wall_runs(rings[0]))
    count = len(runs)
    level = lambda k, i: spec["crown"][i] if k == len(heights) else heights[k]
    for k in range(len(rings) - 1):
        for i, (_, _, u0, u1) in enumerate(runs):
            j = (i + 1) % count
            (ax, az), (bx, bz), (cx, cz), (dx, dz) = rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]
            ya, yb, yc, yd = level(k, i), level(k, j), level(k + 1, j), level(k + 1, i)
            mesh.face([(ax, ya, az), (bx, yb, bz), (cx, yc, cz), (dx, yd, dz)], rgb, [(u0, ya), (u1, yb), (u1, yc), (u0, yd)], [paint] * 4)
    f = Frame(mesh, 0.0, 0.0, (1.0, 0.0), spec["key"])
    top = [(x, y - 4.0, z) for (x, z), y in zip(rings[-1], spec["crown"])]
    # within the crown, and the roof behind it
    for i in range(count):
        j = (i + 1) % count
        (ax, az), (bx, bz) = rings[-1][i], rings[-1][j]
        f.face([(ax, spec["crown"][i], az), (bx, spec["crown"][j], bz), top[j], top[i]], STEEL, matte=True)
    low = min(spec["crown"]) - 4.0
    f.cap([(x, z) for x, z in rings[-1]], low, STEEL_DARK, matte=True)


def spider(mesh: Mesh, spec: dict) -> None:
    """Louise Bourgeois' Maman: ten metres of bronze on eight thin legs, with a basket of marble eggs under her body."""
    f = Frame.of(mesh, spec, "maman")
    f.blob((0.0, 7.6, -1.0), 1.05, BRONZE, "abdomen", squash=0.85, jitter=0.1)
    f.blob((0.0, 7.2, 0.45), 0.62, BRONZE_LIGHT, "head", squash=0.8, jitter=0.12)
    for s, t in spec["feet"]:
        out = np.array((s, t)) / np.hypot(s, t)
        path = [(out[0] * 0.5, 7.3, 0.1 + out[1] * 0.6), (out[0] * 1.75, 9.1, out[1] * 1.75), (out[0] * 3.5, 6.3, out[1] * 3.5), (out[0] * 4.3, 2.9, out[1] * 4.3), (s, 0.0, t)]
        for (a, b), r0, r1 in zip(zip(path, path[1:]), (0.24, 0.2, 0.15, 0.1), (0.2, 0.15, 0.1, 0.03)):
            f.tube(a, b, r0, r1, BRONZE, 6, matte=True, caps=False)
        for joint, r in zip(path[1:4], (0.27, 0.23, 0.17)):
            f.blob(joint, r, BRONZE_LIGHT, "joint", squash=1.0, fine=False)
    # the basket from the top down, which turns it inside out: one sees the eggs in it, and its far side behind them
    lathe(f, (0.0, -0.55), [(0.5, 6.75), (0.78, 6.3), (0.82, 5.9), (0.6, 5.35), (0.12, 5.05)], CAGE, 8)
    for k in range(5):
        f.blob((0.42 * np.cos(k * 1.26), 5.62 + 0.24 * (k % 2), -0.55 + 0.42 * np.sin(k * 1.26)), 0.3, EGG, f"egg-{k}", squash=1.0, jitter=0.03, fine=False)


def design_sight(mesh: Mesh, spec: dict) -> None:
    """Each plate falls from 4.8 m where the two meet to the ground at its tip, on walls of concrete and glass."""
    f = Frame(mesh, 0.0, 0.0, (1.0, 0.0), "design-sight")
    for plate in spec["plates"]:
        ring = np.asarray(plate, float)
        near, tip = (ring[0] + ring[1]) / 2, ring[-1]
        way = (tip - near) / np.linalg.norm(tip - near)
        reach = (ring - near) @ way
        high = 4.9 - 4.55 * np.clip(reach / reach.max(), 0.0, 1.0) ** 1.4
        top = [(x, y, z) for (x, z), y in zip(ring, high)]
        turned = np.cross(np.subtract(top[1], top[0]), np.subtract(top[2], top[0]))[1] < 0
        order = list(range(len(top)))[::-1] if turned else list(range(len(top)))
        f.face([top[i] for i in order], STEEL, matte=True)
        f.face([(top[i][0], top[i][1] - 0.28, top[i][2]) for i in order[::-1]], STEEL_DARK, matte=True)
        # the walls stand in from the edge, where the plate is higher, and end inside it; but where the two plates meet they are
        # in one plane with the edge, and end under it
        inner = near + (ring - near) * 0.93
        ends = high[:2].mean() * 0.07 + high * 0.93 - np.where(np.arange(len(ring)) < 2, 0.28, 0.14)
        for i, j in zip(order, order[1:] + order[:1]):
            (ax, ay, az), (bx, by, bz) = top[i], top[j]
            f.face([(ax, ay - 0.28, az), (bx, by - 0.28, bz), (bx, by, bz), (ax, ay, az)], STEEL_DARK, matte=True)
            (px, pz), (qx, qz) = inner[i], inner[j]
            glass = {i, j} == {1, 2}
            f.face([(px, 0.0, pz), (qx, 0.0, qz), (qx, ends[j], qz), (px, ends[i], pz)], PANE if glass else CONCRETE, 0.25 if glass else 0.0, matte=not glass)


BUILDERS: dict = {"tower": tower, "bud_tower": bud_tower, "spider": spider, "design_sight": design_sight}
