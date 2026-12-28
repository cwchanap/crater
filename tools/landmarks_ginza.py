"""The models made by hand in Ginza, put where monuments_ginza.py has planned them."""
import numpy as np

import landmarks_shinjuku
from drawing import Frame
from landmarks_shibuya import edges
from landmarks_shibuya import roof as flat_roof
from masonry import PANE_LIT, dome, lathe, opening, stone_walls
from meshes import Mesh

GRANITE, GRANITE_DARK, COPPER, DIAL, HAND = (212, 204, 186), (182, 174, 156), (108, 150, 132), (250, 246, 232), (24, 26, 30)


def wako(mesh: Mesh, spec: dict) -> None:
    """Seven storeys of pale granite with arched windows at the top, and a clock with four faces on a round tower."""
    ring, top = spec["ring"], 28.0
    stone_walls(mesh, ring, top, GRANITE, GRANITE_DARK, [(6.6, 9.6, 0.8, False), (11.0, 13.8, 0.8, False), (15.2, 18.0, 0.8, False),
                                                      (19.6, 25.0, 1.0, True)], 3.4)
    flat_roof(mesh, ring, top, GRANITE_DARK)
    for front in edges(ring):
        # the shop windows and their bronze canopy
        if front.length > 3.0:
            front.shape(mesh, opening(front.length / 2, front.length / 2 - 0.6, 0.9, 4.4, False), 0.12, PANE_LIT, glow=0.7)
            front.box(mesh, 0.0, front.length, 4.7, 5.3, 0.0, 1.2, (96, 78, 52))
    n = np.asarray(spec["facing"])
    f = Frame(mesh, *spec["clock"], (n[1], -n[0]), "wako-clock")
    lathe(f, (0, 0), [(5.6, top), (5.6, top + 1.0), (4.4, top + 1.0), (4.4, top + 2.2)], GRANITE_DARK, 24)
    f.box(-3.1, 3.1, top + 2.2, top + 8.6, -3.1, 3.1, GRANITE, matte=True)
    f.box(-3.5, 3.5, top + 8.6, top + 9.2, -3.5, 3.5, GRANITE_DARK, matte=True)
    lathe(f, (0, 0), [(2.6, top + 9.2), (2.6, top + 10.2), *dome(2.6, top + 10.2, 1.9), (0.3, top + 12.3), (0.0, top + 14.4)], COPPER, 16)
    circle = lambda r: [(r * np.cos(k), top + 5.4 + r * np.sin(k)) for k in np.linspace(0, 2 * np.pi, 24, endpoint=False)]
    for u, v in ((1, 0), (0, 1), (-1, 0), (0, -1)):
        # one face of the tower: q runs to the right of whoever looks at it
        side = lambda q, y, out: (q * u + out * v, y, q * -v + out * u)
        f.face([side(q, y, 3.14) for q, y in circle(2.5)], GRANITE_DARK, matte=True)
        f.face([side(q, y, 3.18) for q, y in circle(2.25)], DIAL, gain=0.8)
        for hour in range(12):
            k = hour * np.pi / 6
            q, y = 1.9 * np.sin(k), top + 5.4 + 1.9 * np.cos(k)
            f.face([side(q + a, y + b, 3.21) for a, b in ((-0.09, -0.16), (0.09, -0.16), (0.09, 0.16), (-0.09, 0.16))], HAND, matte=True)
        for turn, long, wide in ((-np.pi / 3, 1.15, 0.13), (np.pi / 3, 1.75, 0.09)):
            s, c = np.sin(turn), np.cos(turn)
            hand = [(-wide, -0.25), (wide, -0.25), (wide, long), (-wide, long)]
            f.face([side(a * c + b * s, top + 5.4 - a * s + b * c, 3.23) for a, b in hand], HAND, matte=True)


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "wako": wako}
