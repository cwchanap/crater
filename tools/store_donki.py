"""Don Quijote's ground floor (docs/stores.md), laid out in store_kinds.py and built of the parts of store_kit.py: shelves
to the ceiling with stock piled on top, yellow and red price rails, lanterns, and bins of bargains by the door."""
import math

import numpy as np

from common import rng
from store_kinds import DONKI, FLOOR
from store_kit import (ALU, BACK, DARK, DOWN, FRONT, LEFT, RIGHT, UP, WHITE, Paint, Rack, Shop, Style, cartons, cutouts,
                       drum, facings, mixed, under_shelf)

RED, YELLOW, BLACK = (216, 30, 38), (255, 212, 0), (24, 24, 28)
SWEETS = [(226, 59, 59), (243, 182, 31), (123, 179, 66), (142, 79, 181), (240, 122, 168), (47, 134, 201), (244, 234, 208),
          (107, 58, 34), (63, 143, 78)]
COSMETICS = [(246, 183, 203), (255, 255, 255), (217, 199, 240), (191, 227, 238), (232, 83, 127), (40, 40, 44), (243, 217, 160)]
GADGETS = [(32, 36, 43), (255, 255, 255), (58, 123, 213), (226, 59, 59), (185, 193, 200), (53, 192, 165)]
TOYS = [(255, 212, 59), (63, 176, 230), (255, 125, 125), (126, 208, 126), (255, 255, 255), (182, 123, 232), (255, 169, 77)]
DRINKS = [(127, 174, 61), (168, 106, 44), (191, 224, 238), (212, 58, 52), (72, 38, 26), (242, 198, 65), (47, 127, 192)]
CARTONS = [(201, 162, 107), (185, 143, 88), (201, 162, 107), (226, 59, 59), (255, 212, 0), (47, 134, 201)]
SUITCASES = [(47, 111, 208), (216, 58, 62), (36, 40, 48), (240, 178, 60), (120, 196, 190), (236, 150, 176)]

LEVELS, TOP = (0.14, 0.5, 0.86, 1.22, 1.58), 1.95


def _pyjamas(p: Paint, x: float, z: float, colour, belly) -> None:
    """Animal pyjamas on a hanger, seen from +x: ears, a hood, sleeves and legs."""
    def shape(pts, rgb, lift: float = 0.0):
        p.face([(x + lift, y, z + a) for a, y in pts], rgb, RIGHT, light=0.95)

    shape([(-0.2, 0.92), (-0.03, 0.92), (0.0, 1.12), (0.03, 0.92), (0.2, 0.92), (0.19, 1.62), (-0.19, 1.62)], colour)
    for s in (-1, 1):
        shape([(s * 0.17, 1.62), (s * 0.33, 1.2), (s * 0.24, 1.16), (s * 0.15, 1.42)], colour, 0.004)
        shape([(s * 0.03, 1.86), (s * 0.12, 1.98), (s * 0.14, 1.82)], colour, 0.004)
    shape([(0.13 * math.cos(t), 1.74 + 0.13 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 9)[:-1]], colour, 0.008)
    shape([(0.1 * math.cos(t), 1.36 + 0.17 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 9)[:-1]], belly, 0.012)
    for s in (-1, 1):
        shape([(s * 0.05 - 0.015, 1.75), (s * 0.05 + 0.015, 1.75), (s * 0.05 + 0.015, 1.79), (s * 0.05 - 0.015, 1.79)], BLACK, 0.014)


def _suitcase(r: Rack, a: float, h: float, tall: float, colour) -> None:
    wide, deep = tall * 0.68, 0.3
    dark = tuple(int(v * 0.72) for v in colour)
    r.box(a - wide / 2, a + wide / 2, h + 0.05, h + tall, 0.0, deep, colour)
    for k in range(4):
        x = a - wide * 0.34 + k * wide * 0.226
        r.quad(x - 0.012, x + 0.012, h + 0.1, h + tall - 0.05, dark, -0.003)
    for s in (-1, 1):
        r.quad(a + s * wide * 0.36 - 0.025, a + s * wide * 0.36 + 0.025, h, h + 0.05, BLACK, 0.03)
        r.quad(a + s * wide * 0.2 - 0.008, a + s * wide * 0.2 + 0.008, h + tall, h + tall + 0.12, ALU, 0.12)
    r.quad(a - wide * 0.22, a + wide * 0.22, h + tall + 0.1, h + tall + 0.13, BLACK, 0.12)


class Donki(Shop):
    def furnish(self, p: Paint) -> None:
        fittings = self.kind.fittings
        self.lamps(p, (-4.9, -2.65, 0.15, 3.1, 5.0), (-1.4, -4.4, -7.4, -9.9), long=0.62, wide=0.16)
        self._party(p)
        cute = [cutouts("tube", COSMETICS, "tubes", 0.085, 0.21), cutouts("bottle", COSMETICS, "lotions", 0.09, 0.25)]
        boxes, snacks = facings(COSMETICS, "cosmetics", (0.1, 0.17)), facings(SWEETS, "sweets", (0.16, 0.26))
        bags, toys = cutouts("pouch", SWEETS, "bags", 0.21, 0.28), facings(TOYS, "toys", (0.18, 0.3))
        gear, small = facings(GADGETS, "gadgets", (0.14, 0.22)), facings(GADGETS, "cables", (0.1, 0.14))
        self.gondola(p, "party", LEVELS, TOP, (toys, mixed(boxes, cute[0], boxes, cute[1], boxes)), snacks)
        self.gondola(p, "sweets", LEVELS, TOP, (mixed(cute[1], boxes, cute[0], boxes, cute[1]), mixed(snacks, bags, snacks, bags, snacks)), toys)
        self.gondola(p, "gadgets", LEVELS, TOP, (mixed(snacks, toys, snacks, gear, snacks), mixed(gear, small, gear, small, gear)), snacks)
        for name in ("party", "sweets", "gadgets"):
            x0, x1, z0, z1, _ = fittings[name]
            cartons(p, x0 + 0.06, x1 - 0.06, TOP, 0.55, z0 + 0.05, z1 - 0.4, CARTONS, name)
        x0, x1, _, front, _ = fittings["drinks"]
        self.run(p, FRONT, front, x0, x1, LEVELS, TOP, 0.45,
                 mixed(facings(DRINKS, "crates", (0.24, 0.34)), cutouts("bottle", DRINKS, "tall", 0.1, 0.3),
                       facings(DRINKS, "cans", (0.1, 0.13), (0.5, 0.52)), cutouts("bottle", DRINKS, "small", 0.09, 0.27), snacks), "none")
        self._travel(p)
        for name in ("bargains_l", "bargains_r"):
            self._bargains(p, name)
        self._till(p)
        self.atm(p)
        self.baskets(p)
        for name in ("window_l", "window_r"):
            self._window_stock(p, name)
        # paper lanterns along the main aisle and over the window
        for x, z in ((-0.55, -1.5), (0.85, -1.5), (-0.55, -5.4), (0.85, -5.4), (-0.55, -8.4), (0.85, -8.4), (3.1, -3.2), (-3.0, -1.2)):
            drum(p, x, z, [(BLACK, 2.5, 2.55, 0.09, 0.1), ("red", 2.55, 2.72, 0.13, 0.17), ("red", 2.72, 2.89, 0.17, 0.13),
                           (BLACK, 2.89, 2.94, 0.1, 0.09)])
            p.box(x - 0.006, x + 0.006, 2.94, self.height, z - 0.006, z + 0.006, BLACK, "fblr")
            p.y(2.5, x - 0.07, x + 0.07, z - 0.07, z + 0.07, "yellow", DOWN)

    def _party(self, p: Paint) -> None:
        """Along the left wall: animal pyjamas on a rail towards the door, party goods on shelves behind them."""
        wall, front, z0, z1, top = self.kind.fittings["party_wall"]
        hung = z1 - 3.0
        self.run(p, RIGHT, front, z0, hung, LEVELS, TOP, front - wall,
                 mixed(facings(TOYS, "games", (0.24, 0.36)), facings(TOYS, "masks", (0.14, 0.2)), cutouts("pouch", TOYS, "favours", 0.17, 0.27)), "near")
        cartons(p, wall + 0.02, front - 0.04, TOP, top - TOP, z0 + 0.05, hung, CARTONS, "wall")
        p.x(wall + 0.03, hung, z1, FLOOR, 2.2, BLACK, RIGHT, light=0.8)
        self.run(p, RIGHT, front, hung, z1, (0.14,), 0.62, front - wall, facings(TOYS, "slippers", (0.24, 0.34)), "none")
        p.box(front - 0.2, front - 0.17, 2.04, 2.07, hung, z1, ALU, "lrtd")
        coats = [((255, 206, 60), WHITE), ((126, 196, 236), WHITE), ((240, 150, 178), (252, 226, 234)), ((120, 180, 96), (226, 236, 180)),
                 ((44, 46, 54), WHITE), ((236, 128, 50), (250, 236, 210))]
        for k in range(8):
            colour, belly = coats[k % len(coats)]
            z = hung + 0.24 + k * (z1 - hung - 0.48) / 7
            _pyjamas(p, front - 0.14 - 0.05 * (k % 2), z, colour, belly)

    def _travel(self, p: Paint) -> None:
        """Suitcases in two sizes on the right wall, with pillows and folding bags over them."""
        front, wall, z0, z1, top = self.kind.fittings["travel"]
        deep, levels = wall - front, (0.14, 0.92, 1.5)
        soft = cutouts("pouch", TOYS, "pillows", 0.26, 0.4)

        def fill(r: Rack, level: int, a0: float, a1: float, h: float, room: float) -> None:
            if level == 2:
                soft(r, level, a0, a1, h, room)
                return
            tall, count = ((0.6, 7), (0.42, 9))[level]
            for i in range(count):
                _suitcase(r, a0 + (i + 0.5) * (a1 - a0) / count, h, tall, SUITCASES[(i + level * 2) % len(SUITCASES)])

        self.run(p, LEFT, front, z0, z1, levels, top - 0.15, deep, fill, "far")

    def _bargains(self, p: Paint, name: str) -> None:
        """A bin on the floor, heaped with small packs, and the post its price stands on."""
        x0, x1, z0, z1, _ = self.kind.fittings[name]
        g = rng("bargains", name)
        p.box(x0, x1, FLOOR, 0.6, z0, z1, YELLOW, "fblr")
        for z, way in ((z1 + 0.003, FRONT), (z0 - 0.003, BACK)):
            p.z(z, x0, x1, 0.2, 0.32, BLACK, way)
        for x, way in ((x0 - 0.003, LEFT), (x1 + 0.003, RIGHT)):
            p.x(x, z0, z1, 0.2, 0.32, BLACK, way)
        p.y(0.55, x0, x1, z0, z1, DARK, light=0.4)
        for _ in range(26):
            wide, long = g.uniform(0.13, 0.21), g.uniform(0.11, 0.17)
            x, z = g.uniform(x0 + 0.03, x1 - wide - 0.03), g.uniform(z0 + 0.03, z1 - long - 0.03)
            heap = 1.0 - max(abs(x + wide / 2 - (x0 + x1) / 2) / (x1 - x0), abs(z + long / 2 - (z0 + z1) / 2) / (z1 - z0))
            top = 0.56 + heap * 0.14 + g.uniform(0.0, 0.06)
            colour = SWEETS[g.randrange(len(SWEETS))]
            p.box(x, x + wide, 0.55, top, z, z + long, colour)
            p.y(top + 0.002, x + wide * 0.25, x + wide * 0.75, z + long * 0.3, z + long * 0.7, WHITE)
        middle = (x0 + x1) / 2
        p.box(middle - 0.012, middle + 0.012, 0.55, 1.2, -2.72, -2.7, DARK, "fblr")
        p.box(middle - 0.42, middle + 0.42, 1.14, 1.7, -2.7, -2.685, BLACK, "fblrt")

    def _till(self, p: Paint) -> None:
        x0, wall, z0, z1, _ = self.kind.fittings["counter"]
        self.counter(p, 0.8, (-2.9, -5.2))
        p.box(x0 + 0.1, x0 + 0.5, 1.03, 1.2, -4.35, -3.75, YELLOW)  # sweets at the till
        for k in range(5):
            p.y(1.203, x0 + 0.13, x0 + 0.47, -4.32 + k * 0.11, -4.23 + k * 0.11, SWEETS[k])
        behind = wall - 0.3
        p.z(z1, behind, wall, FLOOR, TOP, self.style.body, FRONT)
        p.z(z0, x0 + 0.8, wall, FLOOR, 1.05, self.style.body, BACK)
        self.run(p, LEFT, behind, z0, z1, (0.14, 0.9, 1.26, 1.62), TOP, 0.3,
                 mixed(facings(CARTONS, "stock", (0.3, 0.5)), facings(GADGETS, "games behind", (0.14, 0.2)), facings(COSMETICS, "scent", (0.09, 0.13)),
                       facings(GADGETS, "watches", (0.12, 0.17))))

    def _window_stock(self, p: Paint, name: str) -> None:
        """Boxes stacked under the window, seen from the street and from inside."""
        x0, x1, z0, z1, top = self.kind.fittings[name]
        g, count = rng("window", name), round((x1 - x0) / 0.62)
        wide = (x1 - x0) / count
        for i in range(count):
            rows = g.randint(2, 3)
            for n in range(rows):
                y, tall, colour = FLOOR + n * (top - 0.1) / 3, (top - 0.1) / 3 - 0.01, SWEETS[g.randrange(len(SWEETS))]
                a, b = x0 + i * wide + 0.01, x0 + (i + 1) * wide - 0.01
                p.box(a, b, y, y + tall, z0, z1, colour, "fblrt" if n == rows - 1 else "fblr")
                for z, way in ((z1 + 0.003, FRONT), (z0 - 0.003, BACK)):
                    p.z(z, a + wide * 0.2, b - wide * 0.2, y + tall * 0.3, y + tall * 0.7, YELLOW if n % 2 else WHITE, way)

    def header(self, p: Paint) -> None:
        """Black and red under the yellow name board."""
        p.z(-0.036, -self.half, self.half, 2.5, 2.58, BLACK)
        p.z(-0.036, -self.half, self.half, 2.92, 3.02, "red")

    def furnish_far(self, p: Paint) -> None:
        fittings = self.kind.fittings
        for name, left, right in (("party", TOYS, COSMETICS), ("sweets", COSMETICS, SWEETS), ("gadgets", SWEETS, GADGETS)):
            x0, x1, z0, z1, top = fittings[name]
            p.box(x0, x1, FLOOR, TOP, z0, z1, self.style.body, "flr")
            p.box(x0 + 0.06, x1 - 0.06, TOP, top - 0.15, z0, z1 - 0.4, CARTONS[0], "flr")
            self.far_run(p, LEFT, x0, z0, z1, LEVELS[1:], left)
            self.far_run(p, RIGHT, x1, z0, z1, LEVELS[1:], right)
            self.far_run(p, FRONT, z1, x0, x1, LEVELS, SWEETS)
        x0, x1, _, front, _ = fittings["drinks"]
        p.z(front, x0, x1, FLOOR, TOP, self.style.body)
        self.far_run(p, FRONT, front, x0, x1, LEVELS, DRINKS)
        _, front, z0, z1, top = fittings["party_wall"]
        p.x(front, z0, z1, FLOOR, top - 0.1, self.style.body, RIGHT)
        self.far_run(p, RIGHT, front, z0, z1, LEVELS, TOYS)
        x0, x1, z0, z1, _ = fittings["counter"]
        p.box(x0, x0 + 0.8, FLOOR, 1.03, z0, z1, RED, "flt")
        p.x(x1 - 0.3, z0, z1, 0.9, TOP, self.style.body, LEFT)
        for name in ("bargains_l", "bargains_r"):
            x0, x1, z0, z1, top = fittings[name]
            p.box(x0, x1, FLOOR, top, z0, z1, YELLOW, "flrt")
        for name in ("window_l", "window_r"):
            x0, x1, _, z1, _ = fittings[name]
            for k in range(4):
                a = x0 + k * (x1 - x0) / 4
                p.z(z1, a + 0.02, a + (x1 - x0) / 4 - 0.02, FLOOR, 0.72 + 0.36 * (k % 2), SWEETS[k])
        for _, x, y, _, _, wide, tall, ground, _ in [label for label in self.kind.labels if label[3] > -0.1]:
            p.z(-0.03, x - wide / 2, x + wide / 2, y - tall / 2, y + tall / 2, tuple(int(ground[i:i + 2], 16) for i in (1, 3, 5)))


SHOP = Donki(DONKI, Style(RED, BLACK, "yellow", band=(2.72, 2.98), stripe=YELLOW, wall=(236, 226, 200), ceiling=(66, 67, 73),
                          tiles=((206, 202, 190), (199, 195, 183)), rail=YELLOW, body=(74, 76, 84), frame=(40, 42, 47)))
