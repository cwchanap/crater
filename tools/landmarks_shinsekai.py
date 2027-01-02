"""The models made by hand in Shinsekai, put where monuments_shinsekai.py has planned them."""
import numpy as np

import landmarks_osaka
from drawing import Frame
from landmarks_osaka import BLACK, GOLD, RED, STONE, STONE_DARK, WHITE, bend
from landmarks_shibuya import Figure
from masonry import PANE_LIT, lathe, skin
from meshes import Mesh

STEEL, STEEL_DARK, FLOOR, GLASS = (176, 190, 204), (120, 136, 154), (216, 222, 226), (150, 184, 206)
NEON, NEON_RED = (120, 220, 255), (255, 96, 84)
# Tsutenkaku: half its width at heights (m), and the levels of its lattice
WIDTHS = ((0, 12.2), (8.5, 10.0), (14, 9.2), (30, 7.7), (50, 6.1), (66, 5.2), (76, 4.9))
LEVELS = (14, 21, 28, 35, 42, 48, 54, 60, 66, 71, 76)
GLOW = 0.3


def _width(y: float) -> float:
    return float(np.interp(y, *zip(*WIDTHS)))


def _on(side: int, a: float, y: float) -> tuple:
    """A point `a` m from the middle of one of the four faces."""
    w = _width(y)
    return ((a, y, w), (w, y, -a), (-a, y, -w), (-w, y, a))[side]


def tsutenkaku(mesh: Mesh, spec: dict) -> None:
    """A lattice of pale steel on four feet, two floors between them, and a deck of five storeys under a round crown."""
    f = Frame(mesh, *spec["at"], spec["axis"], "tsutenkaku")
    bar = lambda a, b, r, color=STEEL: f.tube(a, b, r, r, color, 4, gain=GLOW, caps=False)
    feet = spec["feet"]
    for s in (-feet, feet):
        for t in (-feet, feet):
            f.box(s - 2.0, s + 2.0, 0.0, 1.0, t - 2.0, t + 2.0, STONE, matte=True)
            lean = lambda d, y: [(s * d + k, y, t * d + m) for k, m in ((-1.7, -1.7), (-1.7, 1.7), (1.7, 1.7), (1.7, -1.7))]
            skin(f, lean(1.0, 1.0), lean(0.86, 8.6), STEEL, gain=GLOW)
            for k in (-1.72, 1.72):
                f.box(s - 1.2, s + 1.2, 1.6, 2.0, t + k - 0.03, t + k + 0.03, NEON, gain=0.9)
    # the floors over the street, with a painted ceiling
    f.box(-9.9, 9.9, 8.6, 9.6, -9.9, 9.9, FLOOR, gain=0.16)
    f.face([(-9.0, 8.58, -9.0), (9.0, 8.58, -9.0), (9.0, 8.58, 9.0), (-9.0, 8.58, 9.0)], (40, 90, 140), 0.5)
    disc = lambda r, y, n=20, s=0.0, t=0.0: [(s + r * np.cos(q), y, t + r * np.sin(q)) for q in np.linspace(0, 2 * np.pi, n, endpoint=False)]
    for n, (r, color) in enumerate(((7.6, (238, 196, 90)), (6.6, (200, 70, 60)), (5.0, (246, 226, 176)), (3.0, (60, 140, 110)), (1.4, (238, 196, 90)))):
        f.face(disc(r, 8.55 - 0.03 * n), color, 0.55)
    for q in np.arange(8) * np.pi / 4:
        f.face(disc(0.7, 8.38, 8, 5.8 * np.cos(q), 5.8 * np.sin(q)), WHITE, 0.6)
    f.box(-9.4, 9.4, 9.6, 12.8, -9.4, 9.4, GLASS, gain=0.35)
    for p in np.linspace(-9.4, 9.4, 9):
        for k in (-9.45, 9.45):
            f.box(p - 0.1, p + 0.1, 9.6, 12.8, k - 0.1, k + 0.1, STEEL_DARK, matte=True)
            f.box(k - 0.1, k + 0.1, 9.6, 12.8, p - 0.1, p + 0.1, STEEL_DARK, matte=True)
    f.box(-9.9, 9.9, 12.8, 14.0, -9.9, 9.9, FLOOR, gain=0.16)
    # the shaft of the lifts from the street into the tower
    lathe(f, (feet, 0.0), [(2.3, 0.0), (2.3, 8.6)], GLASS, 14, gain=0.3)
    for y in (0.2, 3.0, 5.8):
        lathe(f, (feet, 0.0), [(2.36, y), (2.36, y + 0.25)], STEEL_DARK, 14)
    f.box(feet - 2.42, feet - 2.2, 0.1, 2.5, -0.9, 0.9, PANE_LIT, gain=0.8)
    f.box(-2.5, 2.5, 14.0, 78.0, -2.5, 2.5, GLASS, gain=0.22)
    # the lattice, neon along its corners
    for side in range(4):
        for y0, y1 in zip(LEVELS, LEVELS[1:]):
            w0, w1, y = _width(y0), _width(y1), (y0 + y1) / 2
            bar(_on(side, w0, y0), _on(side, w1, y1), 0.42)
            for k in (-1, 1):
                bar(_on(side, k * w0, y0), _on(side, 0.0, y), 0.16, STEEL_DARK)
                bar(_on(side, 0.0, y), _on(side, k * w1, y1), 0.16, STEEL_DARK)
            bar(_on(side, -w1, y1), _on(side, w1, y1), 0.22)
            x, h, t = (np.asarray(_on(side, w0, y0)) * (1.05, 1.0, 1.05))
            x1, h1, t1 = (np.asarray(_on(side, w1, y1)) * (1.05, 1.0, 1.05))
            f.tube((x, h, t), (x1, h1, t1), 0.1, 0.1, NEON, 4, gain=1.3, caps=False)
    # a clock on the east side, under its name
    for side in (1, 3):
        w = _width(33.0) + 0.5
        out = 1 if side == 1 else -1
        ring = lambda r, d: [(out * (w + d), 31.0 + r * np.sin(q), -out * r * np.cos(q)) for q in np.linspace(0, 2 * np.pi, 20, endpoint=False)]
        f.face(ring(2.6, 0.0), STEEL_DARK, matte=True)
        f.face(ring(2.6, -0.05)[::-1], STEEL_DARK, matte=True)
        f.face(ring(2.3, 0.05), (244, 246, 250), 0.9)
        for q, long in ((0.5, 1.3), (1.9, 1.9)):
            tip = (out * (w + 0.12), 31.0 + long * np.sin(q), -out * long * np.cos(q))
            f.tube((out * (w + 0.12), 31.0, 0.0), tip, 0.1, 0.07, BLACK, 4, matte=True)
    # the deck: it opens like a flower on the tower
    eight = lambda r, y: [(r * np.cos(q), y, r * np.sin(q)) for q in -np.arange(8) * np.pi / 4 - np.pi / 8]
    profile = ((5.2, 75.0), (8.6, 79.5), (8.6, 80.6), (8.3, 80.6), (8.3, 83.2), (8.7, 83.2), (8.7, 84.4), (8.4, 84.4), (8.4, 87.2), (8.9, 87.2), (8.9, 88.6), (6.4, 90.6))
    for n, ((r0, y0), (r1, y1)) in enumerate(zip(profile, profile[1:])):
        glass = n in (3, 7)
        skin(f, eight(r0, y0), eight(r1, y1), PANE_LIT if glass else FLOOR, gain=0.75 if glass else 0.28)
    f.face(eight(5.2, 75.0)[::-1], STEEL_DARK, matte=True)
    f.face(eight(6.4, 90.6), FLOOR, matte=True)
    for r, y, color in ((8.75, 80.0, NEON_RED), (8.85, 83.8, NEON), (9.05, 87.9, NEON_RED)):
        skin(f, eight(r, y), eight(r, y + 0.22), color, gain=1.4)
    # the open deck on top, the round crown that tells the weather, and the mast
    for q in np.arange(16) * np.pi / 8:
        f.tube((6.2 * np.cos(q), 90.5, 6.2 * np.sin(q)), (6.2 * np.cos(q), 92.0, 6.2 * np.sin(q)), 0.06, 0.06, STEEL, 4, matte=True, caps=False)
    lathe(f, (0, 0), [(6.25, 91.85), (6.25, 92.0), (6.15, 92.0)], STEEL, 16)
    lathe(f, (0, 0), [(4.2, 90.6), (4.2, 94.6), (4.7, 94.8), (4.7, 95.4), (4.5, 95.4)], FLOOR, 16, gain=0.28)
    lathe(f, (0, 0), [(4.5, 95.4), (4.5, 97.0)], (255, 246, 214), 16, gain=1.3)
    lathe(f, (0, 0), [(4.5, 97.0), (4.7, 97.0), (4.7, 97.5), (3.2, 97.7)], FLOOR, 16)
    lathe(f, (0, 0), [(3.2, 97.7), (3.2, 99.2)], NEON, 16, gain=1.3)
    lathe(f, (0, 0), [(3.2, 99.2), (3.4, 99.2), (3.4, 99.6), (1.0, 101.4), (0.5, 101.6), (0.4, 105.0), (0.1, spec["top"])], STEEL, 16, gain=GLOW)


def billiken(mesh: Mesh, spec: dict) -> None:
    """The god of things as they ought to be: he sits with his feet out, and whoever rubs their soles is lucky."""
    f = Frame.of(mesh, {"middle": spec["at"], "facing": spec["facing"]}, "billiken")
    f.box(-1.15, 1.15, 0.0, 0.25, -1.1, 1.1, STONE_DARK, matte=True)
    f.box(-0.95, 0.95, 0.25, spec["base"] - 0.12, -0.9, 1.0, RED, matte=True)
    f.box(-1.05, 1.05, spec["base"] - 0.12, spec["base"], -1.0, 1.08, GOLD, matte=True)
    god = Figure(mesh, *spec["at"], spec["base"], spec["facing"], 0.3)
    god.axes = god.axes * spec["size"]
    god.ball((0, 0.42, -0.12), (0.42, 0.45, 0.36), GOLD, 7, 12)
    god.ball((0, 0.42, 0.12), (0.3, 0.3, 0.2), (246, 208, 110), 5, 9)
    god.limb([((0, 0.78, -0.1), 0.27, 0.25), ((0, 0.95, -0.08), 0.33, 0.3), ((0, 1.2, -0.08), 0.29, 0.28), ((0, 1.42, -0.1), 0.17, 0.17), ((0, 1.62, -0.12), 0.04, 0.04)], GOLD, 12)
    for k in (-1, 1):
        bend(god, [((k * 0.24, 0.14, 0.0), 0.16), ((k * 0.25, 0.15, 0.42), 0.13), ((k * 0.24, 0.17, 0.52), 0.11)], GOLD, 8)
        god.ball((k * 0.24, 0.2, 0.55), (0.13, 0.19, 0.07), (246, 208, 110), 5, 9)
        bend(god, [((k * 0.36, 0.72, -0.08), 0.1), ((k * 0.5, 0.4, 0.0), 0.085), ((k * 0.42, 0.14, 0.12), 0.07)], GOLD, 7)
        god.ball((k * 0.34, 1.02, -0.08), (0.07, 0.16, 0.09), GOLD, 4, 7)
        bend(god, [((k * 0.06, 1.08, 0.23), 0.022), ((k * 0.14, 1.13, 0.21), 0.026), ((k * 0.23, 1.11, 0.15), 0.015)], BLACK, 5)
    god.ball((0, 1.0, 0.23), (0.045, 0.06, 0.05), GOLD, 4, 6)
    bend(god, [((-0.17, 0.95, 0.19), 0.015), ((0, 0.87, 0.23), 0.025), ((0.17, 0.95, 0.19), 0.015)], (150, 90, 40), 5)


BUILDERS: dict = {**landmarks_osaka.BUILDERS, "tsutenkaku": tsutenkaku, "billiken": billiken}
