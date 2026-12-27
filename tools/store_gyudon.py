"""The beef bowl restaurant (docs/stores.md), laid out in store_kinds.py and built of the parts of store_kit.py and
store_food.py: a counter, two booths, and the kitchen behind its pass."""
import numpy as np

from store_food import condiments, disc, pot, served, stool, ticket_machine
from store_kinds import FLOOR, GYUDON
from store_kit import (ALU, BACK, DARK, DOWN, FRONT, GREY, LEFT, RIGHT, STEEL, UP, WHITE, Paint, Rack, Shop, Style, poster, smooth)

ORANGE, ORANGE_DARK, WOOD, LEATHER = (240, 116, 16), (176, 78, 8), (206, 152, 92), (128, 62, 30)
PASS = (-1.2, 3.4, 1.05, 1.95)  # the opening to the kitchen: from, to, and its height


class Gyudon(Shop):
    def furnish(self, p: Paint) -> None:
        fittings = self.kind.fittings
        self.lamps(p, (-2.4, 0.0, 2.4), (-1.6, -4.0, -6.0), long=0.5)
        for name, (x0, x1, z0, z1, top) in fittings.items():
            if name.startswith("stool"):
                stool(p, (x0 + x1) / 2, (z0 + z1) / 2, top, (48, 52, 60))
        self._counter(p)
        for n in (1, 2):
            self._booth(p, n)
        self._kitchen(p)
        x0, x1, z0, z1, top = fittings["machine"]
        ticket_machine(p, Rack(p, (x1, 0.0, z0), LEFT, BACK), x1 - x0, z1 - z0, top, ORANGE)
        poster(p, ((x0 + x1) / 2, 1.05, z1 + 0.004), FRONT, RIGHT, 0.66, (250, 240, 214), ORANGE_DARK, "bento")
        # the staff's door
        x = self.half - 0.01
        light = lambda q: 0.5 + 0.34 * smooth(q[1] / 1.0)
        p.x(x, -6.25, -5.3, FLOOR, 2.14, STEEL, LEFT)
        p.x(x - 0.006, -6.19, -5.36, FLOOR, 2.08, GREY, LEFT, light=light)
        p.x(x - 0.01, -5.98, -5.58, 1.36, 1.76, (150, 186, 200), LEFT, light=0.8)
        p.x(x - 0.01, -5.46, -5.4, 0.96, 1.08, DARK, LEFT)

    def _counter(self, p: Paint) -> None:
        x0, x1, z0, z1, top = self.kind.fittings["counter"]
        p.x(x0 + 0.34, z0, z1, FLOOR, 0.96, ORANGE, LEFT, light=lambda q: 0.42 + 0.42 * smooth(q[1] / 0.9))
        p.x(x0 + 0.334, z0, z1, 0.7, 0.76, WHITE, LEFT, light=0.8)
        p.x(x1 - 0.02, z0, z1, FLOOR, 0.96, (226, 220, 206), RIGHT)
        for z, way in ((z0, BACK), (z1, FRONT)):
            p.z(z, x0 + 0.34, x1 - 0.02, FLOOR, 0.96, ORANGE, way)
        p.box(x0, x1, 0.96, top, z0 - 0.02, z1 + 0.02, WOOD, "flrbtd")
        for z in (-2.27, -3.95, -5.63):
            condiments(p, 1.2, top, z)
        for z in (-3.1, -4.8):  # ginger in its box, and trays
            p.box(1.1, 1.26, top, top + 0.1, z - 0.07, z + 0.07, (52, 56, 62))
            p.y(top + 0.102, 1.12, 1.24, z - 0.05, z + 0.05, (222, 60, 72))

    def _booth(self, p: Paint, n: int) -> None:
        """A table with a bench on either side, backs to the neighbours."""
        fittings = self.kind.fittings
        x0, x1, z0, z1, top = fittings[f"table_{n}"]
        middle = (z0 + z1) / 2
        p.box(x0, x1, top - 0.045, top, z0, z1, WOOD, "fblrtd")
        p.box(-2.58, -2.46, FLOOR, top - 0.045, middle - 0.05, middle + 0.05, STEEL, "fblr")
        condiments(p, x0 + 0.12, top, middle)
        for side, way in (("a", FRONT), ("b", BACK)):
            a0, a1, b0, b1, high = fittings[f"bench_{n}{side}"]
            back, front = (b1, b0) if side == "a" else (b0, b1)  # the back is away from the table
            inner = back - way[2] * 0.12
            z = sorted((front, inner))
            p.box(a0, a1, FLOOR, 0.36, *z, (96, 46, 24), "fbr")
            p.box(a0, a1, 0.36, 0.46, *sorted((front - way[2] * 0.02, inner)), LEATHER, "fbrt")
            p.box(a0, a1, FLOOR, high, *sorted((inner, back)), LEATHER, "fbrt")
            p.z(inner - way[2] * 0.004, a0, a1, high - 0.09, high - 0.05, ORANGE, -way, light=0.8)

    def _kitchen(self, p: Paint) -> None:
        """The wall across the back with the pass in it, and what can be seen of the kitchen through that."""
        z, half, height = self.kind.fittings["kitchen"][3], self.half, self.height
        x0, x1, low, high = PASS
        light = lambda q: 0.9 * (0.66 + 0.34 * smooth(q[1] / 1.0))
        cream = self.style.wall
        for a, b, y0, y1 in ((-half, x0, FLOOR, height), (x0, x1, FLOOR, low), (x0, x1, high, height), (x1, half, FLOOR, height)):
            p.z(z, a, b, y0, y1, cream, light=light)
        band = self.style.band
        p.z(z + 0.008, -half, half, *band, ORANGE, light=0.9)
        p.z(z + 0.012, -half, half, band[0] + 0.095, band[0] + 0.125, WHITE, light=0.9)
        poster(p, (-2.35, 1.62, z + 0.004), FRONT, RIGHT, 0.86, (250, 240, 214), ORANGE_DARK, "bento")
        p.box(x0, x1, low - 0.05, low, z - 0.02, z + 0.12, (198, 203, 206), "flrtd")
        # the kitchen
        back = -self.depth + 0.04
        p.y(low - 0.05, x0, x1, back, z, (186, 192, 196), light=0.7)
        p.z(back, x0, x1, low - 0.05, high, (206, 211, 214), light=0.78)
        p.y(high, x0, x1, back, z, (150, 156, 160), DOWN, light=0.7)
        for x, way in ((x0, RIGHT), (x1, LEFT)):
            p.x(x, back, z, low - 0.05, high, (196, 201, 204), way, light=0.66)
        for x in (-0.4, 1.1, 2.6):
            p.y(high - 0.004, x - 0.4, x + 0.4, -7.5, -7.3, "panel", DOWN)
        for x, rad, tall in ((-0.7, 0.2, 0.26), (0.0, 0.24, 0.32), (0.8, 0.2, 0.22), (2.0, 0.24, 0.34)):
            pot(p, x, low - 0.05, -7.55, rad, tall, (128, 78, 42))
        p.box(1.25, 1.6, low - 0.05, 1.42, -7.8, -7.4, WHITE)  # the rice cooker
        p.box(2.5, 3.2, 1.62, 1.64, back, -7.65, STEEL, "ftd")
        for k in range(5):
            for n in range(3):
                p.box(2.55 + k * 0.13, 2.65 + k * 0.13, 1.64 + n * 0.05, 1.68 + n * 0.05, -7.88, -7.72, (31, 47, 94), "flrt")
        served(p, "gyudon", 0.3, low, z + 0.02)
        served(p, "negitama", 0.62, low, z + 0.02)

    def furnish_far(self, p: Paint) -> None:
        fittings = self.kind.fittings
        x0, x1, z0, z1, top = fittings["counter"]
        p.box(x0 + 0.34, x1, FLOOR, 0.96, z0, z1, ORANGE, "fl")
        p.box(x0, x1, 0.96, top, z0, z1, WOOD, "flt")
        for name, (a0, a1, b0, b1, high) in fittings.items():
            if name.startswith("bench"):
                p.box(a0, a1, FLOOR, high * 0.8, b0, b1, LEATHER, "frt")
            elif name.startswith("table"):
                p.box(a0, a1, high - 0.05, high, b0, b1, WOOD, "frt")
        z = fittings["kitchen"][3]
        p.z(z, -self.half, self.half, FLOOR, self.height, self.style.wall, light=0.88)
        x0, x1, low, high = PASS
        p.z(z + 0.01, x0, x1, low, high, (176, 182, 186), light=0.8)
        p.z(z + 0.014, x0, x1, low - 0.05, low, STEEL)
        p.z(z + 0.02, -self.half, self.half, *self.style.band, ORANGE, light=0.9)
        for x in (-0.55, 0.6, 1.75, 2.9):
            p.z(z + 0.024, x - 0.5, x + 0.5, 1.97, 2.43, (255, 248, 232))
        x0, x1, z0, z1, top = fittings["machine"]
        p.box(x0, x1, FLOOR, top, z0, z1, ORANGE, "fr")


SHOP = Gyudon(GYUDON, Style(accent=ORANGE, dark=ORANGE_DARK, glow="orange", wall=(242, 232, 212), ceiling=(246, 242, 232),
                            tiles=((210, 202, 186), (200, 191, 174)), frame=(66, 70, 76)))
