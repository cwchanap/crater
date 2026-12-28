"""The models of monuments_shimbashi.py, and those of the railway that runs through."""
import numpy as np

import landmarks_shinjuku
from drawing import Frame
from masonry import hull, lathe
from meshes import Mesh

BLACK, IRON, STEEL, RED, BRASS = (40, 41, 45), (62, 64, 69), (150, 152, 156), (176, 44, 36), (206, 168, 84)
BALLAST, SLEEPER, FENCE, PANE = (126, 120, 112), (84, 68, 56), (168, 172, 174), (42, 50, 60)
COPPER, COPPER_DARK, PATINA, FACE, LAMP = (182, 112, 70), (118, 74, 52), (98, 138, 120), (244, 226, 176), (255, 204, 120)

# half the distance between the rails, and the wheels: how far along the engine and how large (m)
GAUGE = 0.62
WHEELS = ((2.95, 0.43), (1.45, 0.76), (-0.1, 0.76), (-1.65, 0.76), (-3.35, 0.43), (-4.55, 0.43))


def _wheel(f: Frame, s: float, r: float, t: float, k: int) -> None:
    turn = np.arange(12) * np.pi / 6
    f.tube((s, 0.42 + r, t - 0.07), (s, 0.42 + r, t + 0.07), r, r, IRON, 12, matte=True)
    hub = [(s + r * 0.8 * np.cos(a), 0.42 + r + r * 0.8 * np.sin(a), t + k * 0.075) for a in turn]
    f.face(hub if k > 0 else hub[::-1], (30, 31, 34), matte=True)
    for a in turn[::2]:
        f.beam([(s, 0.42 + r - 0.03, t + k * 0.1), (s + r * 0.78 * np.cos(a), 0.42 + r - 0.03 + r * 0.78 * np.sin(a), t + k * 0.1)], 0.05, 0.07, IRON, matte=True)


def steam_engine(mesh: Mesh, spec: dict) -> None:
    """A tank engine of class C11, 12.65 m long; its smokebox looks to +s."""
    f = Frame.of(mesh, spec, "c11")
    length, width = spec["yard"]
    f.box(-length, length, 0.0, 0.18, -width, width, (150, 146, 138), matte=True)
    f.box(-length + 0.6, length - 0.6, 0.18, 0.26, -1.7, 1.7, BALLAST, matte=True)
    for s in np.arange(-length + 0.9, length - 0.7, 0.72):
        f.box(s - 0.11, s + 0.11, 0.26, 0.32, -1.15, 1.15, SLEEPER, matte=True)
    for t in (-GAUGE, GAUGE):
        f.box(-length + 0.7, length - 0.7, 0.32, 0.43, t - 0.05, t + 0.05, STEEL, matte=True)
    # frame, buffer beams, running boards and tanks
    f.box(-5.9, 5.6, 0.95, 1.25, -0.62, 0.62, BLACK, matte=True)
    for s in (-6.0, 5.75):
        f.box(s - 0.1, s + 0.1, 0.85, 1.35, -1.3, 1.3, RED, matte=True)
        f.tube((s, 1.05, 0.0), (s + 0.42 * np.sign(s), 1.05, 0.0), 0.14, 0.18, STEEL, 6, matte=True)
    for k in (-1, 1):
        flip = lambda a, b: (min(k * a, k * b), max(k * a, k * b))
        f.box(-3.0, 5.6, 1.95, 2.02, *flip(0.6, 1.38), BLACK, matte=True)
        f.box(-2.4, 1.6, 2.02, 3.1, *flip(0.72, 1.36), BLACK, matte=True)
        f.box(-2.4, 1.6, 3.04, 3.1, *flip(1.3, 1.4), IRON, matte=True)
        for s, r in WHEELS:
            _wheel(f, s, r, k * (GAUGE + 0.02), k)
        # cylinder, piston rod and side rods
        f.tube((3.2, 1.15, k * 1.08), (4.35, 1.15, k * 1.08), 0.33, 0.33, BLACK, 10, matte=True)
        f.tube((3.25, 1.62, k * 1.02), (4.3, 1.62, k * 1.02), 0.18, 0.18, IRON, 8, matte=True)
        f.beam([(1.45, 0.98, k * 0.9), (-1.65, 0.98, k * 0.9)], 0.07, 0.13, STEEL, matte=True)
        f.beam([(3.25, 1.09, k * 0.98), (-0.1, 0.99, k * 0.98)], 0.06, 0.12, STEEL, matte=True)
        # deflector plates and hand rail
        f.box(3.9, 5.2, 2.02, 3.35, *flip(1.24, 1.29), BLACK, matte=True)
        f.beam([(4.4, 2.98, k * 0.78), (1.6, 2.98, k * 0.78)], 0.04, 0.04, STEEL, matte=True)
    # boiler, smokebox and its door
    f.tube((-2.4, 2.62, 0.0), (3.7, 2.62, 0.0), 0.7, 0.7, BLACK, 14, matte=True, caps=False)
    f.tube((3.7, 2.62, 0.0), (5.05, 2.62, 0.0), 0.74, 0.74, IRON, 14, matte=True)
    f.tube((5.05, 2.62, 0.0), (5.16, 2.62, 0.0), 0.62, 0.5, BLACK, 14, matte=True)
    f.tube((5.14, 2.62, 0.0), (5.24, 2.62, 0.0), 0.09, 0.09, STEEL, 6, matte=True)
    f.box(5.17, 5.2, 2.16, 2.34, -0.4, 0.4, BRASS, matte=True)
    # chimney, domes, headlamp
    lathe(f, (4.35, 0.0), [(0.24, 3.28), (0.21, 3.8), (0.27, 3.9)], BLACK, 10)
    lathe(f, (2.3, 0.0), [(0.42, 3.2), (0.42, 3.62), (0.3, 3.8), (0.02, 3.86)], BLACK, 10)
    lathe(f, (0.3, 0.0), [(0.42, 3.2), (0.42, 3.66), (0.3, 3.84), (0.02, 3.9)], BLACK, 10)
    f.tube((4.75, 3.62, 0.0), (5.12, 3.62, 0.0), 0.2, 0.22, BLACK, 10, matte=True)
    f.tube((5.12, 3.62, 0.0), (5.14, 3.62, 0.0), 0.18, 0.18, (255, 244, 214), 10, gain=0.8)
    # cab and coal bunker
    f.box(-4.7, -2.4, 1.95, 3.1, -1.34, 1.34, BLACK, matte=True)
    f.box(-4.7, -2.4, 3.1, 3.72, -1.3, 1.3, PANE, matte=True)
    for s in (-4.66, -3.55, -2.44):
        for k in (-1, 1):
            f.box(s - 0.08, s + 0.08, 3.1, 3.72, k * 1.31 - 0.04, k * 1.31 + 0.04, BLACK, matte=True)
    hull(f, (3.72, -4.95, -2.2, -1.42, 1.42), (3.95, -4.85, -2.3, -0.9, 0.9), BLACK)
    f.box(-5.95, -4.7, 1.35, 2.95, -1.3, 1.3, BLACK, matte=True)
    hull(f, (2.95, -5.85, -4.8, -1.2, 1.2), (3.25, -5.6, -5.0, -0.8, 0.8), (26, 26, 28))
    # a low fence round it
    for s in np.linspace(-length + 0.15, length - 0.15, 9):
        for t in (-width + 0.15, width - 0.15):
            f.box(s - 0.04, s + 0.04, 0.18, 1.05, t - 0.04, t + 0.04, FENCE, matte=True)
    for y in (0.6, 1.0):
        for t in (-width + 0.15, width - 0.15):
            f.beam([(-length + 0.15, y, t), (length - 0.15, y, t)], 0.05, 0.05, FENCE, matte=True)
        for s in (-length + 0.15, length - 0.15):
            f.beam([(s, y, -width + 0.15), (s, y, width - 0.15)], 0.05, 0.05, FENCE, matte=True)


def great_clock(mesh: Mesh, spec: dict) -> None:
    """A house of a clock on bird's legs: a round face between two turrets, with pipes, balconies, wheels and small doors."""
    f = Frame.of(mesh, spec, "great-clock")
    for s in (-7.2, -3.4, 3.4, 7.2):
        hull(f, (0.0, s - 0.75, s + 0.75, -0.9, 1.3), (0.5, s - 0.4, s + 0.4, -0.5, 0.7), COPPER_DARK)
        f.tube((s, 0.4, 0.0), (s * 0.94, 3.2, 0.0), 0.3, 0.5, COPPER_DARK, 8, matte=True)
    hull(f, (2.9, -7.4, 7.4, -1.2, 1.2), (3.6, -8.2, 8.2, -1.5, 1.6), COPPER_DARK)
    f.box(-7.8, 7.8, 3.6, 7.6, -1.3, 1.1, COPPER, matte=True)
    # the drum with the face
    f.tube((0.0, 6.6, -1.4), (0.0, 6.6, 1.7), 3.3, 3.3, COPPER, 20, matte=True)
    f.tube((0.0, 6.6, 1.7), (0.0, 6.6, 1.95), 3.3, 2.9, BRASS, 20, matte=True, caps=False)
    turn = np.arange(20) * np.pi / 10
    f.face([(2.75 * np.cos(a), 6.6 + 2.75 * np.sin(a), 1.8) for a in turn], FACE, gain=0.75)
    for n in range(12):
        a = n * np.pi / 6
        r0, r1 = (2.05, 2.55) if n % 3 == 0 else (2.3, 2.55)
        f.beam([(r0 * np.sin(a), 6.56 + r0 * np.cos(a), 1.84), (r1 * np.sin(a), 6.56 + r1 * np.cos(a), 1.84)], 0.08, 0.12, COPPER_DARK, matte=True)
    for a, r in ((np.radians(-55), 1.45), (np.radians(60), 2.15)):
        f.beam([(0.0, 6.52, 1.9), (r * np.sin(a), 6.52 + r * np.cos(a), 1.9)], 0.08, 0.17, BLACK, matte=True)
    f.tube((0.0, 6.6, 1.85), (0.0, 6.6, 2.05), 0.22, 0.16, BRASS, 8, matte=True)
    # the roof over it, with its bell
    hull(f, (9.6, -2.6, 2.6, -1.5, 1.8), (10.9, -0.8, 0.8, -0.7, 0.8), PATINA)
    f.box(-0.6, 0.6, 10.9, 11.4, -0.5, 0.5, COPPER_DARK, matte=True)
    lathe(f, (0.0, 0.0), [(0.9, 11.4), (0.6, 11.9), (0.08, 12.5), (0.02, 13.2)], PATINA, 10)
    for k in (-1, 1):
        # turrets at the ends, each with a door, a lamp and a round roof
        lathe(f, (k * 6.4, 0.0), [(1.75, 3.6), (1.75, 8.6), (2.05, 8.7), (2.05, 9.0)], COPPER, 12)
        lathe(f, (k * 6.4, 0.0), [(2.05, 9.0), (1.7, 9.9), (0.9, 10.7), (0.12, 11.1), (0.03, 12.0)], PATINA, 12)
        f.box(k * 6.4 - 0.45, k * 6.4 + 0.45, 4.6, 6.1, 1.6, 1.82, COPPER_DARK, matte=True)
        f.box(k * 6.4 - 0.3, k * 6.4 + 0.3, 6.9, 7.7, 1.62, 1.8, LAMP, 0.8)
        f.box(k * 6.4 - 1.3, k * 6.4 + 1.3, 4.35, 4.5, 1.2, 2.5, COPPER_DARK, matte=True)
        for s in np.linspace(-1.2, 1.2, 5):
            f.box(k * 6.4 + s - 0.03, k * 6.4 + s + 0.03, 4.5, 5.2, 2.4, 2.46, BRASS, matte=True)
        f.box(k * 6.4 - 1.25, k * 6.4 + 1.25, 5.2, 5.28, 2.38, 2.48, BRASS, matte=True)
        # pipes and a wheel between turret and face
        f.tube((k * 4.1, 7.6, -0.4), (k * 4.1, 10.4, -0.4), 0.28, 0.28, COPPER_DARK, 8, matte=True)
        f.tube((k * 4.1, 10.4, -0.4), (k * 4.1, 10.9, -0.4), 0.42, 0.3, PATINA, 8, matte=True)
        f.tube((k * 4.35, 5.4, 1.1), (k * 4.35, 5.4, 1.45), 0.95, 0.95, BRASS, 14, matte=True)
        f.tube((k * 4.35, 5.4, 1.45), (k * 4.35, 5.4, 1.6), 0.3, 0.3, COPPER_DARK, 8, matte=True)
        for a in np.arange(8) * np.pi / 4:
            f.box(k * 4.35 + 1.02 * np.cos(a) - 0.12, k * 4.35 + 1.02 * np.cos(a) + 0.12, 5.4 + 1.02 * np.sin(a) - 0.12, 5.4 + 1.02 * np.sin(a) + 0.12, 1.12, 1.42, BRASS,
                  matte=True)


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "steam_engine": steam_engine, "great_clock": great_clock}
