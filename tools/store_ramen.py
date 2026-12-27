"""The ramen shop (docs/stores.md), laid out in store_kinds.py and built of the parts of store_kit.py and store_food.py:
dark timber, one long counter under red lanterns, and the cook behind it."""
import math

import numpy as np

from store_food import condiments, disc, hood, pot, served, stool, ticket_machine
from store_kinds import FLOOR, RAMEN
from store_kit import (BACK, DARK, DOOR_TOP, FRONT, GREY, HEADER_Z, LEFT, RAIL_TOP, RIGHT, STEEL, WHITE, Paint, Rack, Shop, Style,
                       drum, smooth)

TIMBER, TIMBER_DARK, WOOD, WOOD_LIGHT = (92, 58, 36), (62, 40, 26), (168, 112, 58), (204, 146, 82)
BRICK, SOUP = (178, 56, 38), (226, 190, 122)
BOWLS = [(184, 38, 28), (31, 63, 110), (240, 236, 226)]
SILL = 0.78  # the panelling under the window


class Ramen(Shop):
    def furnish(self, p: Paint) -> None:
        fittings = self.kind.fittings
        self._panelling(p)
        self._counter(p)
        for name, (x0, x1, z0, z1, top) in fittings.items():
            if name.startswith("stool"):
                stool(p, (x0 + x1) / 2, (z0 + z1) / 2, top, BRICK)
        self._kitchen(p)
        x0, x1, z0, z1, top = fittings["machine"]
        ticket_machine(p, Rack(p, (x1, 0.0, z0), FRONT, RIGHT), z1 - z0, x1 - x0, top, BRICK)
        self._water(p)
        self._boxes(p)
        self._front(p)
        for z in np.linspace(-2.2, -6.4, 4):  # lanterns over the counter
            self._lantern(p, 0.1, z, 2.06, 0.15)

    def _lantern(self, p: Paint, x: float, z: float, y: float, rad: float) -> None:
        drum(p, x, z, [(DARK, y - 0.03, y, rad * 0.6, rad * 0.6), ("lantern", y, y + 0.07, rad * 0.66, rad), ("lantern", y + 0.07, y + 0.23, rad, rad),
                       ("lantern", y + 0.23, y + 0.3, rad, rad * 0.66), (DARK, y + 0.3, y + 0.33, rad * 0.6, rad * 0.6)], 8)
        disc(p, x, y + 0.33, z, rad * 0.6, DARK)
        p.box(x - 0.006, x + 0.006, y + 0.33, self.height, z - 0.006, z + 0.006, DARK, "fblr")

    def _panelling(self, p: Paint) -> None:
        """Boards round the foot of the walls, and a rail over them."""
        half, depth = self.half, self.depth
        light = lambda q: 0.5 + 0.36 * smooth(q[1] / 1.0)
        for k in range(16):
            z0 = -depth + k * 0.5
            shade = TIMBER if k % 2 else (100, 64, 40)
            p.x(-half + 0.012, z0, min(z0 + 0.485, -0.14), FLOOR, 1.12, shade, RIGHT, light=light)
        for k in range(10):
            x0 = -half + k * 0.5
            p.z(-depth + 0.012, x0, x0 + 0.485, FLOOR, 1.12, TIMBER if k % 2 else (100, 64, 40), light=light)
        # the staff's door
        z = -depth + 0.02
        p.z(z, 0.72, 1.62, FLOOR, 2.1, TIMBER_DARK)
        p.z(z + 0.006, 0.78, 1.56, FLOOR, 2.04, WOOD, light=light)
        p.z(z + 0.01, 0.96, 1.38, 1.3, 1.8, (196, 184, 156), light=0.8)
        p.z(z + 0.01, 1.44, 1.5, 0.96, 1.08, STEEL)

    def _counter(self, p: Paint) -> None:
        """A red front, the top one eats at, and a raised ledge over which the bowls are handed."""
        x0, x1, z0, z1, top = self.kind.fittings["counter"]
        p.x(-0.02, z0, z1, FLOOR, 0.98, BRICK, LEFT, light=lambda q: 0.42 + 0.42 * smooth(q[1] / 0.9))
        for z in np.arange(z0 + 0.5, z1, 0.55):
            p.x(-0.026, z - 0.015, z + 0.015, FLOOR, 0.98, TIMBER_DARK, LEFT)
        p.x(x1 - 0.02, z0, z1, FLOOR, top - 0.04, STEEL, RIGHT)
        for z, way in ((z0, BACK), (z1, FRONT)):
            p.z(z, -0.02, x1 - 0.02, FLOOR, top - 0.04, TIMBER, way)
        p.box(x0, 0.2, 0.98, 1.03, z0 - 0.02, z1 + 0.02, WOOD, "flbtd")
        p.x(0.17, z0, z1, 1.03, top - 0.04, TIMBER, LEFT, light=0.62)
        p.box(0.12, x1, top - 0.04, top, z0 - 0.02, z1 + 0.02, WOOD_LIGHT, "flrbtd")
        for z in (-2.55, -4.15, -5.75):
            condiments(p, 0.06, 1.03, z)
        for z in (-3.35, -4.95, -6.55):  # tumblers and a jug
            for k in range(3):
                drum(p, 0.09, z + k * 0.08, [((206, 226, 232), 1.03, 1.13, 0.026, 0.032)], 6)
                disc(p, 0.09, 1.13, z + k * 0.08, 0.032, (232, 244, 248), 6)
        served(p, "tonkotsu", 0.32, top, -5.0)

    def _kitchen(self, p: Paint) -> None:
        x0, x1, z0, z1, top = self.kind.fittings["stove"]
        # steel up the wall behind it
        p.x(x1 - 0.02, z0, z1, 0.9, 2.5, (176, 182, 186), LEFT, light=lambda q: 0.62 + 0.24 * smooth(q[1] / 2.2))
        p.x(x0, z0, z1, FLOOR, top, (170, 176, 181), LEFT, light=lambda q: 0.42 + 0.4 * smooth(q[1] / 0.9))
        for z in np.arange(z0 + 0.8, z1 - 0.2, 0.8):
            p.x(x0 - 0.004, z - 0.008, z + 0.008, 0.12, 0.84, (108, 114, 120), LEFT)
        for z, way in ((z0, BACK), (z1, FRONT)):
            p.z(z, x0, x1, FLOOR, top, GREY, way)
        p.box(x0 - 0.03, x1, top - 0.04, top, z0 - 0.01, z1 + 0.01, (198, 203, 206), "flbt")
        for z, rad, tall in ((-1.6, 0.27, 0.46), (-2.3, 0.27, 0.46), (-3.1, 0.24, 0.3), (-5.2, 0.2, 0.22)):
            pot(p, 2.15, top, z, rad, tall, SOUP)
        for k in range(4):  # the noodle strainers
            z = -3.9 + k * 0.17
            drum(p, 2.12, z, [((150, 156, 160), top, top + 0.16, 0.05, 0.066)], 6)
            disc(p, 2.12, top + 0.15, z, 0.06, (240, 214, 140), 6)
            p.box(1.88, 2.08, top + 0.14, top + 0.16, z - 0.01, z + 0.01, DARK, "flbt")
        hood(p, 1.66, 2.5, 2.02, 2.52, -4.2, -1.2, LEFT)
        # shelves of bowls
        for h in (1.5, 1.85):
            p.box(2.18, 2.5, h - 0.02, h, z0 + 0.1, -4.5, (150, 156, 162), "flbtd")
            for k in range(9):
                z, colour = z0 + 0.3 + k * 0.29, BOWLS[(k // 3 + int(h * 2)) % 3]
                for n in range(3 if k % 4 else 2):
                    drum(p, 2.34, z, [(colour, h + n * 0.04, h + n * 0.04 + 0.075, 0.06, 0.11)], 7)
                    top_y = h + n * 0.04 + 0.075
                disc(p, 2.34, top_y, z, 0.11, (222, 216, 204), 7, light=0.85)

    def _water(self, p: Paint) -> None:
        """The water one takes oneself."""
        x0, x1, z0, z1, top = self.kind.fittings["water"]
        p.box(x0, x1, FLOOR, 0.95, z0, z1, WOOD, "fbrt")
        p.box(x0 + 0.04, x1 - 0.05, 0.95, top, z0 + 0.06, z1 - 0.06, (214, 219, 222), "fbrt")
        p.x(x1 - 0.045, z0 + 0.1, z1 - 0.1, 1.2, 1.3, "screen", RIGHT)
        p.box(x1 - 0.05, x1 - 0.02, 1.06, 1.12, (z0 + z1) / 2 - 0.02, (z0 + z1) / 2 + 0.02, DARK)

    def _boxes(self, p: Paint) -> None:
        """The flat crates the noodles come in, piled in the window."""
        x0, x1, z0, z1, top = self.kind.fittings["noodle_boxes"]
        for k, (a, b, count) in enumerate(((x0, x0 + 0.62, 5), (x0 + 0.66, x0 + 1.28, 7), (x0 + 1.32, x1, 6))):
            tall = (top - FLOOR) / 7
            for n in range(count):
                y = FLOOR + n * tall
                colour = (216, 168, 60) if (n + k) % 3 else (232, 190, 88)
                p.box(a + 0.01, b - 0.01, y, y + tall - 0.012, z0 + 0.02, z1, colour, "fblr" + ("t" if n == count - 1 else ""))
                for z, way in ((z1 + 0.003, FRONT), (z0 + 0.017, BACK)):
                    p.z(z, (a + b) / 2 - 0.09, (a + b) / 2 + 0.09, y + tall * 0.4, y + tall * 0.66, TIMBER_DARK, way)

    def _front(self, p: Paint) -> None:
        """Panelling under the window, bars before it, and a red lantern."""
        for a, b in self.panes:
            p.box(a, b, FLOOR, SILL, -0.105, -0.045, TIMBER, "fb")
            p.box(a, b, SILL, SILL + 0.05, -0.115, -0.03, TIMBER_DARK, "fbt")
            for x in np.arange(a + 0.24, b - 0.1, 0.24):
                p.box(x - 0.014, x + 0.014, SILL + 0.05, DOOR_TOP, -0.066, -0.036, TIMBER_DARK, "fblr")
        self._lantern(p, 2.1, -0.36, 1.5, 0.17)
        # the pole of the curtain
        a, b = self.door
        p.box(a, b, 2.335, 2.36, -0.045, -0.02, WOOD_LIGHT, "fbd")

    def header(self, p: Paint) -> None:
        """Two rails along the timber over the door."""
        for y in (RAIL_TOP + 0.05, 2.9):
            p.z(HEADER_Z + 0.004, -self.half, self.half, y, y + 0.05, WOOD)

    def door_band(self, p: Paint, z: float, way, x0: float, x1: float) -> None:
        """Lattice in place of a stripe."""
        for y in (0.55, 1.0, 1.45, 1.9):
            p.z(z, x0, x1, y, y + 0.03, TIMBER_DARK, way)
        for x in np.linspace(x0, x1, 5)[1:-1]:
            p.z(z, x - 0.01, x + 0.01, FLOOR + 0.13, DOOR_TOP - 0.06, TIMBER_DARK, way)

    def furnish_far(self, p: Paint) -> None:
        fittings = self.kind.fittings
        x0, x1, z0, z1, top = fittings["counter"]
        p.box(-0.02, x1, FLOOR, 1.0, z0, z1, BRICK, "fl")
        p.box(x0, x1, 1.0, top, z0, z1, WOOD, "flt")
        p.x(-self.half + 0.02, -self.depth, -0.14, FLOOR, 1.12, TIMBER, RIGHT)
        p.z(-self.depth + 0.02, -self.half, self.half, FLOOR, 1.12, TIMBER)
        x0, _, z0, z1, top = fittings["stove"]
        p.box(x0, self.half, FLOOR, top, z0, z1, STEEL, "flt")
        p.x(self.half - 0.01, z0, z1, top, 2.5, (150, 156, 160), LEFT)
        p.box(1.66, 2.5, 2.02, 2.52, -4.2, -1.2, (180, 186, 191), "fl")
        x0, x1, z0, z1, top = fittings["machine"]
        p.box(x0, x1, FLOOR, top, z0, z1, BRICK, "fr")
        x0, x1, _, z1, top = fittings["noodle_boxes"]
        p.z(z1, x0, x1, FLOOR, top * 0.85, (216, 168, 60))
        for z in np.linspace(-2.2, -6.4, 4):
            p.box(-0.04, 0.24, 2.06, 2.36, z - 0.14, z + 0.14, "lantern", "fl")
        for a, b in self.panes:
            p.z(-0.045, a, b, FLOOR, SILL, TIMBER)
            for x in np.arange(a + 0.24, b - 0.1, 0.24):
                p.z(-0.04, x - 0.014, x + 0.014, SILL, DOOR_TOP, TIMBER_DARK)
        a, b = self.door
        p.z(-0.03, a + 0.04, b - 0.04, 1.93, 2.33, (31, 63, 110))


SHOP = Ramen(RAMEN, Style(accent=BRICK, dark=TIMBER_DARK, glow=TIMBER_DARK, band=(1.12, 1.18), stripe=TIMBER, wall=(212, 164, 106),
                          ceiling=(84, 62, 46), tiles=((142, 138, 130), (130, 126, 118)), frame=TIMBER_DARK, shirt=(38, 41, 48),
                          headband=True, lit_ceiling=False))
