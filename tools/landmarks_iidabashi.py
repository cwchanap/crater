"""The models made by hand from Ichigaya to Iidabashi, put where monuments_iidabashi.py has planned them."""
import numpy as np

import landmarks_shinjuku
from drawing import Frame, Roof
from meshes import Mesh

PLANK, PLANK_DARK, RAIL, WARM = (150, 116, 82), (112, 84, 58), (236, 234, 226), (255, 214, 150)
PARASOL, HULLS = [(240, 236, 224), (186, 58, 48)], [(238, 238, 232), (90, 140, 176), (206, 92, 62)]
COPPER, COPPER_DARK, TIMBER, PLASTER, GOLD, STONE = (104, 138, 124), (72, 98, 90), (96, 64, 44), (232, 226, 212), (214, 172, 74), (164, 158, 146)


def canal_cafe(mesh: Mesh, spec: dict) -> None:
    """A deck of planks over the moat with tables under parasols and strings of lamps, and rowing boats."""
    f, (a, b) = Frame(mesh, spec["x"], spec["z"], spec["axis"], "canal-cafe"), spec["half"]
    f.box(-a, a, 0.2, 0.8, -b, b, PLANK, matte=True)
    for t in np.arange(-b + 1.0, b, 1.0):
        f.box(-a, a, 0.8, 0.81, t - 0.04, t + 0.04, PLANK_DARK, matte=True)
    corners = [(-a, -b), (-a, b), (a, b), (a, -b)]
    for p, q in zip(corners, corners[1:]):
        count = round(np.hypot(q[0] - p[0], q[1] - p[1]) / 2.0)
        for i in range(count + 1):
            s, t = np.add(p, np.subtract(q, p) * i / count)
            f.tube((s, 0.8, t), (s, 1.85, t), 0.05, 0.05, RAIL, 5, caps=False)
        for y in (1.3, 1.85):
            f.tube((p[0], y, p[1]), (q[0], y, q[1]), 0.04, 0.04, RAIL, 4, caps=False)
    for i, s in enumerate(np.arange(-a + 2.5, a - 1.5, 3.6)):
        for t in (-b / 2, b / 2):
            f.tube((s, 0.8, t), (s, 3.2, t), 0.05, 0.05, RAIL, 5, caps=False)
            f.tube((s, 2.95, t), (s, 3.6, t), 1.5, 0.05, PARASOL[(i + (t > 0)) % 2], 8, matte=True)
            f.tube((s, 1.5, t), (s, 1.56, t), 0.55, 0.55, PLANK_DARK, 8, matte=True)
            for k in (-1, 1):
                f.box(s + k * 0.95 - 0.22, s + k * 0.95 + 0.22, 0.8, 1.25, t - 0.22, t + 0.22, PLANK_DARK, matte=True)
    for t in (-b, 0.0, b):
        for s in np.arange(-a, a + 0.1, 1.25):
            f.box(s - 0.07, s + 0.07, 3.9 - 0.25 * np.cos(s), 4.04 - 0.25 * np.cos(s), t - 0.07, t + 0.07, WARM, gain=1.6)
        for s in (-a, a):
            f.tube((s, 0.8, t), (s, 4.2, t), 0.06, 0.06, RAIL, 5, caps=False)
    for i, (x, z, turn) in enumerate(spec["boats"]):
        _boat(Frame(mesh, x, z, (np.cos(turn), np.sin(turn)), f"boat{i}"), HULLS[i % len(HULLS)])


def _boat(f: Frame, rgb: tuple) -> None:
    """A rowing boat, 3.6 m long."""
    line = [(-1.7, 0.45), (-0.6, 0.65), (0.6, 0.62), (1.4, 0.32), (1.85, 0.0)]
    hull = [*line, *((s, -t) for s, t in line[-2::-1])]
    f.prism(hull, 0.02, 0.42, rgb)
    f.cap([(s * 0.86, t * 0.8) for s, t in hull], 0.43, PLANK_DARK, matte=True)
    for s in (-0.9, 0.3):
        f.box(s - 0.14, s + 0.14, 0.43, 0.5, -0.5, 0.5, PLANK, matte=True)


def daijingu(mesh: Mesh, spec: dict) -> None:
    """Timber pillars and white walls under a copper roof with a smaller one over the steps, and a rope across the front."""
    f, (a, b) = Frame(mesh, spec["x"], spec["z"], spec["axis"], "daijingu"), spec["half"]
    f.box(-a, a, 0.0, 1.0, -b, b, STONE, matte=True)
    f.box(-a + 1.0, a - 1.0, 1.0, 5.4, -b + 1.0, b - 2.6, PLASTER)
    for s in np.linspace(-a + 0.5, a - 0.5, 7):
        for t in (-b + 0.5, b - 2.4, b - 0.5):
            f.tube((s, 1.0, t), (s, 5.6, t), 0.17, 0.17, TIMBER, 8, matte=True, caps=False)
    for y in (1.9, 5.0):
        f.beam([(-a + 0.5, y, b - 2.4), (a - 0.5, y, b - 2.4)], 0.2, 0.3, TIMBER, matte=True)
    f.beam([(-a + 0.5, 5.2, b - 0.5), (a - 0.5, 5.2, b - 0.5)], 0.24, 0.36, TIMBER, matte=True)
    f.box(-3.0, 3.0, 1.1, 4.7, b - 2.5, b - 2.42, WARM, gain=0.35)
    for i in range(4):
        f.box(-3.4, 3.4, 0.0, 1.0 - 0.25 * i, b, b + 0.4 * (i + 1), STONE, matte=True)
    # the rope, thick in the middle, with paper streamers, and the box for coins
    turns = np.linspace(-2.8, 2.8, 9)
    for p, q in zip(turns, turns[1:]):
        r = [0.1 + 0.16 * np.cos(v * 0.5) for v in (p, q)]
        f.tube((p, 4.5 + 0.03 * p * p, b - 0.2), (q, 4.5 + 0.03 * q * q, b - 0.2), *r, (206, 184, 128), 7, matte=True)
    for s in (-1.6, 0.0, 1.6):
        f.both([(s - 0.16, 3.6, b - 0.15), (s + 0.16, 3.6, b - 0.15), (s + 0.16, 4.35, b - 0.15), (s - 0.16, 4.35, b - 0.15)], (244, 244, 240))
    f.box(-1.2, 1.2, 1.0, 1.8, b - 1.6, b - 0.9, TIMBER, matte=True)
    Roof(f, -a, a, -b, b, 5.6, 11.2, over=1.6, lift=0.5).build(COPPER, COPPER_DARK, TIMBER, gold=GOLD, plaster=PLASTER)


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "canal_cafe": canal_cafe, "daijingu": daijingu}
