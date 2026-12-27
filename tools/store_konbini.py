"""The convenience store (docs/stores.md), laid out in store_kinds.py and built of the parts of store_kit.py."""
import math

import numpy as np

from store_kinds import FLOOR, KONBINI
from store_kit import (ALU, BACK, DARK, DOWN, END, FRONT, GREY, IVORY, LEFT, RIGHT, STEEL, UP, WALL, WHITE, Paint, Rack,
                       Shop, Style, bag, bar, bento, bottle, bun_bag, can, carton, cup, onigiri, poster, rail, sandwich,
                       smooth, stock, under_shelf)

DEPTH, HEIGHT = KONBINI.size[1:]
HALF = KONBINI.size[0] / 2
FITTINGS = KONBINI.fittings
TEAL, TEAL_DARK = (15, 143, 140), (10, 104, 104)
# the posters in the window: (x, y, size, ground, band, picture)
WINDOW_POSTERS = ((3.92, 1.6, 0.8, (246, 236, 208), (196, 62, 52), "onigiri"),
                  (-2.1, 1.82, 0.66, (32, 150, 146), (44, 52, 60), "coffee"))
# where the drinks' colours come from: src/goods.ts
GREEN_TEA, BARLEY, WATER, COLA = (127, 174, 61), (168, 106, 44), (168, 214, 236), (92, 38, 26)
ORANGE, SPORT, LEMON, BERRY = (240, 150, 44), (206, 228, 240), (240, 208, 70), (168, 60, 96)


# ---- on the counter

def _lump(p: Paint, x: float, y: float, z: float, rx: float, ry: float, rz: float, rgb) -> None:
    """A rough rounded thing: a piece of fried chicken."""
    ring = [(x + rx, y, z), (x, y, z + rz), (x - rx, y, z), (x, y, z - rz)]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        out = np.array(((a[0] + b[0]) / 2 - x, 0.0, (a[2] + b[2]) / 2 - z))
        p.face([a, b, (x + rx * 0.2, y + ry, z - rz * 0.15)], rgb, out / np.linalg.norm(out) + UP)


def _hot_food(p: Paint, z0: float, z1: float) -> None:
    """The warmer beside the till: fried chicken above, skewers below, open towards the customer."""
    x0, x1 = 2.98, 3.44
    p.box(x0, x1, 1.03, 1.11, z0, z1, DARK)
    p.x(x1 - 0.02, z0, z1, 1.11, 1.56, "warm", LEFT, light=under_shelf(1.11, 1.56, 0.7, 1.0))
    p.x(x1, z0, z1, 1.11, 1.56, DARK, RIGHT)
    for z in (z0, z1 - 0.025):
        p.box(x0, x1, 1.11, 1.56, z, z + 0.025, ALU, "fb")
        p.box(x0, x0 + 0.02, 1.11, 1.56, z, z + 0.025, ALU, "l")
    p.box(x0 - 0.01, x1 + 0.01, 1.56, 1.63, z0 - 0.01, z1 + 0.01, TEAL, "fblrtd")
    for y in (1.12, 1.34):
        p.y(y + 0.004, x0 + 0.01, x1 - 0.02, z0 + 0.03, z1 - 0.03, STEEL, light=0.8)
        p.x(x0 + 0.01, z0, z1, y - 0.012, y + 0.008, ALU, LEFT)
    for k in range(5):
        z = z0 + 0.11 + k * (z1 - z0 - 0.22) / 4
        _lump(p, 3.12 + k % 2 * 0.08, 1.35, z, 0.07, 0.085, 0.06, (201, 119, 44))
    for k in range(6):
        z = z0 + 0.09 + k * (z1 - z0 - 0.18) / 5
        p.y(1.15, 3.0, 3.3, z - 0.006, z + 0.006, (217, 184, 138))
        for i in range(3):
            x = 3.08 + i * 0.07
            p.box(x, x + 0.052, 1.14, 1.19, z - 0.028, z + 0.028, (168, 86, 42), "lfbt")


def _bun_steamer(p: Paint, z0: float, z1: float) -> None:
    """A glass-sided cabinet of steamed buns."""
    x0, x1 = 3.02, 3.42
    p.box(x0, x1, 1.03, 1.1, z0, z1, ALU)
    p.x(x1 - 0.02, z0, z1, 1.1, 1.52, "warm", LEFT, light=under_shelf(1.1, 1.52, 0.75, 1.0))
    p.x(x1, z0, z1, 1.1, 1.52, ALU, RIGHT)
    for z in (z0, z1 - 0.02):
        p.box(x0, x1, 1.1, 1.52, z, z + 0.02, ALU, "fb")
        p.box(x0, x0 + 0.02, 1.1, 1.52, z, z + 0.02, ALU, "l")
    p.box(x0, x1, 1.52, 1.58, z0, z1, IVORY, "fblrtd")
    for y in (1.11, 1.32):
        p.y(y + 0.003, x0 + 0.01, x1 - 0.02, z0 + 0.02, z1 - 0.02, STEEL, light=0.85)
        for k in range(3):
            z = z0 + 0.11 + k * (z1 - z0 - 0.22) / 2
            x = 3.19
            ring, top = ([(x + r * math.cos(t), up, z + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 7)[:-1]]
                         for r, up in ((0.075, y + 0.012), (0.043, y + 0.09)))
            for i in range(6):
                j = (i + 1) % 6
                out = np.array(((ring[i][0] + ring[j][0]) / 2 - x, 0.0, (ring[i][2] + ring[j][2]) / 2 - z))
                p.face([ring[i], ring[j], top[j], top[i]], (247, 242, 231), out / np.linalg.norm(out) + UP * 0.6)
            p.face(top, (250, 246, 236), UP)


def _coffee(p: Paint, z: float) -> None:
    """The coffee machine at the far end of the counter, and its cups."""
    p.box(3.02, 3.42, 1.03, 1.62, z - 0.19, z + 0.19, (44, 46, 52))
    p.x(3.016, z - 0.16, z + 0.16, 1.34, 1.56, ALU, LEFT)
    p.x(3.013, z - 0.11, z + 0.11, 1.43, 1.53, "screen", LEFT)
    for dz, colour in ((-0.07, (200, 52, 46)), (0.0, (240, 236, 220)), (0.07, (107, 66, 38))):
        p.x(3.012, z + dz - 0.022, z + dz + 0.022, 1.36, 1.39, colour, LEFT)
    p.x(3.016, z - 0.09, z + 0.09, 1.08, 1.29, DARK, LEFT, light=0.5)
    p.box(2.99, 3.06, 1.09, 1.18, z - 0.04, z + 0.04, WHITE)
    for x, dz, tall in ((3.05, -0.3, 0.26), (3.2, -0.34, 0.2)):
        p.box(x - 0.045, x + 0.045, 1.03, 1.03 + tall, z + dz - 0.045, z + dz + 0.045, WHITE)
        for y in np.arange(1.07, 1.03 + tall - 0.02, 0.035):
            p.x(x - 0.047, z + dz - 0.045, z + dz + 0.045, y, y + 0.007, STEEL, LEFT)


class Konbini(Shop):
    def furnish(self, p: Paint) -> None:
        self.lamps(p, (-3.2, -1.1, 1.0, 3.1), (-1.15, -3.6, -6.05))
        # an air conditioner between the lamps
        p.y(HEIGHT - 0.006, 1.6, 2.4, -2.8, -2.0, IVORY, DOWN, light=0.85)
        for z in (-2.66, -2.54, -2.42, -2.3, -2.18):
            p.y(HEIGHT - 0.01, 1.7, 2.3, z - 0.02, z + 0.02, STEEL, DOWN, light=0.6)
        self._fridges(p)
        self._chilled_case(p)
        self._gondolas(p)
        self._magazines(p)
        self._till(p)
        self._staff_room(p)
        self.atm(p)
        self.baskets(p)
        self._bins(p)
        # posters in the window to the street, hung above what is to be seen behind, and on the walls
        for x, y, size, ground, band, what in WINDOW_POSTERS:
            poster(p, (x, y, -0.09), FRONT, RIGHT, size, ground, band, what)
            p.z(-0.094, x - size / 2, x + size / 2, y - 0.66 * size, y + 0.66 * size, IVORY, BACK, light=0.8)
        poster(p, (HALF - 0.012, 1.68, -1.4), LEFT, FRONT, 0.8, (246, 226, 190), (196, 62, 52), "bento")
        poster(p, (-HALF + 0.012, 1.68, -0.98), RIGHT, BACK, 0.8, (178, 214, 236), (56, 108, 178), "icecream")

    def _fridges(self, p: Paint) -> None:
        """Eight glass doors of drinks along the back wall."""
        _, x1, _, front, _ = FITTINGS["fridges"]
        x0, front = -4.4, front - 0.02
        back = -DEPTH + 0.12
        shelves = (0.32, 0.8, 1.28, 1.76, 2.2)
        for low, high in zip(shelves, shelves[1:]):
            p.z(back, x0, x1, low, high, "fridge", light=under_shelf(low, high, 0.62, 1.0))
        r = Rack(p, (x0, 0, front - 0.05), RIGHT, FRONT)
        tea = bottle(GREEN_TEA, WHITE)
        mugi = bottle(BARLEY, (244, 241, 232))
        water = bottle(WATER, (47, 127, 192))
        cola = bottle(COLA, (212, 58, 52))
        orange = bottle(ORANGE, (250, 236, 200))
        sport = bottle(SPORT, (60, 120, 200))
        lemon = bottle(LEMON, (80, 140, 70))
        berry = bottle(BERRY, (240, 220, 228))
        milk = carton((246, 248, 250), (58, 120, 200))
        latte = carton((226, 206, 176), (120, 78, 48))
        juice = carton((248, 196, 70), (70, 140, 70))
        cans = [can((44, 35, 32), (201, 163, 90)), can((230, 226, 214), (120, 74, 44)), can((200, 52, 46), WHITE),
                can((48, 96, 170), (232, 232, 230)), can((214, 168, 60), (246, 240, 220)), can((70, 146, 96), WHITE),
                can((132, 70, 144), (240, 224, 244)), can((228, 108, 44), (250, 236, 210))]
        big = 0.4  # the tall bottles stand at the bottom
        columns = [
            (bottle(WATER, (47, 127, 192), big, 0.072), tea, mugi, cans[0]),
            (bottle(BARLEY, WHITE, big, 0.072), tea, tea, cans[1]),
            (bottle(GREEN_TEA, WHITE, big, 0.072), water, water, cans[2]),
            (bottle(COLA, (212, 58, 52), big, 0.072), mugi, sport, cans[3]),
            (orange, cola, lemon, cans[4]),
            (bottle(WATER, (47, 127, 192), big, 0.072), orange, berry, cans[5]),
            (milk, latte, cola, cans[6]),
            (juice, milk, sport, cans[7]),
        ]
        for k, column in enumerate(columns):
            a = k * 0.8
            for n, (low, product) in enumerate(zip(shelves, column)):
                draw, tall, wide = product
                count = 5 if wide < 0.11 else 4
                for i in range(count):
                    draw(r, a + 0.06 + (i + 0.5) * 0.68 / count, low + 0.012)
                # the rest of the row, behind
                colour = (GREEN_TEA, BARLEY, COLA, SPORT, ORANGE, LEMON, BERRY, WATER)[(k + n * 3) % 8]
                r.quad(a + 0.08, a + 0.72, low, low + min(tall * 0.8, 0.3), colour, 0.24, light=0.5)
        for n, low in enumerate(shelves[:-1]):
            r.flat(0.0, x1 - x0, low + 0.012, -0.03, 0.55, GREY)
            rail(r, 0.0, x1 - x0, low + 0.012, 8, n)
        # the cabinet: ends, plinth with its vents, frames and handles of the doors, the light box
        p.x(x0, -DEPTH, front, FLOOR, 2.46, GREY, RIGHT)
        p.box(x1 - 0.001, x1 + 0.001, FLOOR, 2.46, -DEPTH, front, IVORY, "r")
        p.z(front, x0, x1, FLOOR, 0.29, GREY)
        for y in (0.08, 0.13, 0.18):
            p.z(front + 0.003, x0 + 0.1, x1 - 0.1, y, y + 0.022, DARK)
        for y0, y1 in ((0.29, 0.325), (2.19, 2.22)):
            p.z(front + 0.012, x0, x1, y0, y1, STEEL)
        for k in range(9):
            x = x0 + k * 0.8
            p.box(x - 0.022, x + 0.022, 0.29, 2.22, front - 0.04, front + 0.02, ALU, "flr")
            if k < 8:
                p.box(x + 0.055, x + 0.08, 1.02, 1.5, front + 0.02, front + 0.05, DARK, "flr")
        self.light_box(p, FRONT, front + 0.02, x0, x1, 2.22, 2.46, 0.5)

    def _chilled_case(self, p: Paint) -> None:
        """The open case along the left wall: rice balls and bento at the back, sandwiches and bread to the front."""
        wall, front, z0, z1, _ = FITTINGS["chilled_case"]
        levels = ((0.44, -3.75), (0.86, -3.87), (1.24, -3.94), (1.62, -4.0))  # height and the x of each front edge
        for (low, _), (high, _) in zip(levels, (*levels[1:], (2.0, 0))):
            p.x(wall + 0.08, z0, z1, low, high, "fridge", RIGHT, light=under_shelf(low, high, 0.6, 1.0))
        goods = (
            ([bento((201, 132, 56), (127, 181, 84)), bento((217, 88, 74), (242, 198, 65))],
             [bun_bag((240, 220, 140)), bun_bag((198, 123, 52)), bun_bag((217, 170, 100))]),
            ([bento((141, 123, 102), (240, 236, 220)), bento((232, 131, 90), (127, 181, 84))],
             [sandwich((242, 198, 65)), sandwich((127, 181, 84)), sandwich((232, 131, 90))]),
            ([onigiri((232, 131, 90)), onigiri((63, 127, 196)), onigiri((200, 52, 78)), onigiri((127, 174, 61))],
             [sandwich((217, 88, 74)), sandwich((242, 198, 65)), sandwich((127, 181, 84))]),
            ([onigiri((240, 180, 40)), onigiri((232, 131, 90)), onigiri((63, 127, 196))],
             [bun_bag((217, 170, 100)), bun_bag((240, 220, 140)), bar((246, 236, 214), (200, 80, 60), 0.14, 0.13)]),
        )
        for n, ((h, edge), (rice, bread)) in enumerate(zip(levels, goods)):
            r = Rack(p, (edge - 0.045, 0, z0), FRONT, RIGHT)
            stock(r, 0.04, 2.2, h + 0.012, rice)
            stock(r, 2.22, z1 - z0 - 0.04, h + 0.012, bread)
            # the rest of the rows, behind
            for k, colour in enumerate(((70, 60, 52), (196, 170, 128), (168, 186, 150), (200, 160, 110))):
                r.quad(0.08 + k * 1.17, 1.14 + k * 1.17, h, h + 0.06 + 0.03 * ((n + k) % 2), colour, 0.19, light=0.8)
            r.flat(0.0, z1 - z0, h + 0.012, -0.045, edge - wall - 0.12, GREY, light=0.92)
            shelf = Rack(p, (edge, 0, z0), FRONT, RIGHT)
            rail(shelf, 0.0, z1 - z0, h + 0.012, 9, n)
        for k in range(1, 4):
            z = z0 + k * (z1 - z0) / 4
            p.x(wall + 0.085, z - 0.025, z + 0.025, 0.44, 2.0, IVORY, RIGHT, light=0.85)
        # base, canopy and ends
        p.x(front, z0, z1, FLOOR, 0.44, IVORY, RIGHT)
        p.x(front + 0.003, z0, z1, 0.25, 0.33, TEAL, RIGHT)
        p.x(front + 0.003, z0, z1, FLOOR, 0.1, DARK, RIGHT)
        p.y(0.452, -3.76, front, z0, z1, STEEL, light=0.8)
        self.light_box(p, RIGHT, -3.86, z0, z1, 2.0, 2.28, 0.64)
        p.y(1.995, wall, -3.9, z0, z1, "panel", DOWN, light=0.75)
        outline = [(wall, FLOOR), (front, FLOOR), (front, 0.55), (-3.98, 1.4), (-3.9, 2.28), (wall, 2.28)]
        for z, way, inward in ((z0, BACK, 0.02), (z1, FRONT, -0.02)):
            p.face([(x, y, z) for x, y in outline], IVORY, way)
            p.face([(x, y, z + inward) for x, y in outline], IVORY, -way, light=0.8)
            stripe = z + 0.003 * way[2]
            p.face([(wall, 0.25, stripe), (front, 0.25, stripe), (front, 0.33, stripe), (wall, 0.33, stripe)], TEAL, way)

    def _gondolas(self, p: Paint) -> None:
        """The two double-sided runs of shelves in the middle of the floor."""
        crisps, cheese = bag((240, 180, 41), (200, 52, 46)), bag((242, 120, 60), (250, 236, 190))
        crackers, nori = bag((140, 74, 38), (240, 220, 176)), bag((60, 110, 70), (240, 240, 220))
        gummies, sours = bag((138, 79, 176), (243, 216, 245), 0.14, 0.21), bag((220, 80, 120), WHITE, 0.14, 0.21)
        choc, matcha = bar((90, 42, 28), (217, 178, 90)), bar((95, 138, 58), (233, 223, 184))
        milk_choc, biscuits = bar((196, 52, 60), (250, 240, 220)), bar((58, 100, 170), (246, 214, 90), 0.14, 0.17, 0.08)
        pudding = cup((245, 212, 103), (122, 61, 20), 0.11, 0.065)
        soy, sea = cup((246, 244, 238), (200, 52, 46), 0.17, 0.082), cup((246, 244, 238), (47, 127, 192), 0.17, 0.082)
        udon, miso = cup((224, 118, 46), (246, 244, 238), 0.13, 0.092), cup((200, 160, 60), (90, 50, 30), 0.13, 0.092)
        tissues = bar((169, 213, 230), WHITE, 0.15, 0.09, 0.1)
        soap, paste = bottle((120, 196, 190), WHITE, 0.27, 0.05), bar((230, 232, 236), (60, 120, 200), 0.07, 0.22, 0.05)
        batteries = bar((230, 190, 40), DARK, 0.09, 0.14, 0.03)
        stocks = {
            # per side (left, right), from the deck up
            "snacks": (([crisps, cheese, nori], [choc, matcha, biscuits, milk_choc], [gummies, pudding, sours]),
                       ([crackers, crisps, nori, cheese], [biscuits, milk_choc, choc, matcha], [sours, gummies, pudding])),
            "noodles": (([soy, sea], [udon, miso], [tissues, paste, batteries]),
                        ([sea, udon, soy], [miso, soy, sea], [soap, tissues, paste])),
        }
        ends = {"snacks": ([bag((196, 52, 60), (250, 236, 190)), crisps], [pudding, choc]),
                "noodles": ([soy, udon], [can((48, 96, 170), WHITE), can((200, 52, 46), WHITE)])}
        for name, sides in stocks.items():
            x0, x1, z0, z1, top = FITTINGS[name]
            mid, long = (x0 + x1) / 2, z1 - z0
            for side, levels in zip((-1, 1), sides):
                for n, (h, deep, products) in enumerate(zip((0.17, 0.57, 0.96), (0.415, 0.38, 0.35), levels)):
                    out = np.array((side, 0, 0))
                    r = Rack(p, (mid + side * (deep - 0.035), 0, z0 + 0.02), FRONT, out)
                    stock(r, 0.02, long - END - 0.04, h + 0.012, products)
                    r.flat(0.0, long - END - 0.02, h + 0.012, -0.035, deep - 0.055, IVORY, light=0.9)
                    rail(Rack(p, (mid + side * deep, 0, z0 + 0.02), FRONT, out), 0.0, long - END - 0.02, h + 0.012,
                         len(products) * 2, n + side)
                    # the spine behind, shaded under the shelf above
                    high = (0.57, 0.96, top)[n]
                    p.x(mid + side * 0.02, z0 + 0.02, z1 - END, h, high, IVORY, out,
                        light=under_shelf(h, high, 0.4, 0.85))
            p.box(mid - 0.035, mid + 0.035, top - 0.03, top, z0, z1 - END, IVORY)
            # the far end is closed, the one towards the door has two little shelves of its own
            p.z(z0, x0, x1, FLOOR, top - 0.06, IVORY, BACK)
            p.z(z0 - 0.003, x0 + 0.05, x1 - 0.05, top - 0.3, top - 0.1, TEAL, BACK)
            p.z(z0 - 0.005, x0 + 0.14, x1 - 0.14, top - 0.22, top - 0.18, WHITE, BACK)
            p.x(x0, z0, z1, FLOOR, 0.17, GREY, LEFT)
            p.x(x1, z0, z1, FLOOR, 0.17, GREY, RIGHT)
            self.end_cap(p, x0, x1, z1, top, *ends[name])

    def _magazines(self, p: Paint) -> None:
        """The rack under the window: covers leaning back in two tiers, and its back to the street."""
        x0, x1, z0, z1, top = FITTINGS["magazines"]
        wall = z1 - 0.03
        p.z(wall, x0, x1, 0.34, top, GREY, BACK)
        p.z(z1, x0, x1, FLOOR, 0.72, IVORY, FRONT)
        p.z(z1 + 0.002, x0, x1, 0.56, 0.66, TEAL, FRONT)
        p.z(z1 - 0.004, x0, x1, 0.72, top, GREY, FRONT, light=0.8)
        p.box(x0, x1, FLOOR, 0.33, z0, wall, IVORY, "btlr")
        p.z(z0 - 0.002, x0, x1, 0.12, 0.2, TEAL, BACK)
        for x in (x0, x1):
            p.x(x, z0 + 0.04, z1, 0.33, top, IVORY, LEFT if x == x0 else RIGHT)
            p.x(x, z0 + 0.04, z1, 0.33, top, IVORY, RIGHT if x == x0 else LEFT)
        p.y(top, x0, x1, wall, z1, ALU)
        covers = [((232, 194, 44), (200, 52, 46)), ((63, 154, 134), (246, 244, 238)), ((45, 79, 143), (240, 220, 176)),
                  ((200, 52, 46), (250, 236, 200)), ((246, 244, 238), (63, 127, 196)), ((236, 130, 160), (250, 246, 240))]
        count = 19
        pitch = (x1 - x0) / count
        for i in range(count):
            x = x0 + i * pitch + 0.016
            main, second = covers[((i // 3) * 5 + 3) % len(covers)]
            p.z(z1, x, x + pitch - 0.032, 0.74, 1.06, second, FRONT)
            p.z(z1 + 0.002, x + 0.02, x + pitch - 0.052, 0.8, 0.95, main, FRONT)
        tiers = ((0.34, z0 + 0.03, 0.66, z0 + 0.17), (0.69, z0 + 0.19, 1.02, wall - 0.01))  # from the lower, front one
        for tier, (low, near, high, far) in enumerate(tiers):
            lean = np.array((far - near, high - low))

            def at(x, t, lift=0.0):
                return x, low + lean[1] * t + lift * 0.4, near + lean[0] * t - lift

            for i in range(count):
                x = x0 + i * pitch + 0.014
                x_end = x + pitch - 0.028
                main, second = covers[((i // 3) * 5 + tier * 2) % len(covers)]
                facing = (0, 0.4, -0.9)
                p.face([at(x, 0), at(x_end, 0), at(x_end, 0.96), at(x, 0.96)], main, facing, light=0.92)
                p.face([at(x + 0.01, 0.72, 0.003), at(x_end - 0.01, 0.72, 0.003), at(x_end - 0.01, 0.9, 0.003),
                        at(x + 0.01, 0.9, 0.003)], second, facing, light=0.95)
                p.face([at(x + 0.03, 0.14, 0.003), at(x_end - 0.035, 0.14, 0.003), at(x_end - 0.015, 0.56, 0.003),
                        at(x + 0.05, 0.6, 0.003)], (236, 204, 176) if i % 3 == 1 else (214, 224, 232), facing, light=0.9)
            p.box(x0, x1, low - 0.035, low - 0.005, near - 0.035, near + 0.02, WHITE, "bt")

    def _till(self, p: Paint) -> None:
        """The counter in the shop's teal, what stands on it, and what is behind the staff."""
        x0, _, z0, z1, _ = FITTINGS["counter"]
        self.counter(p, 0.5, (-3.0,))
        for k in range(1, 4):
            z = z0 + k * (z1 - z0) / 4
            p.x(x0 - 0.006, z - 0.008, z + 0.008, 0.13, 0.98, TEAL_DARK, LEFT)
        # the tall things stand at the far end, so that nothing hides the staff from someone coming in at the door
        _coffee(p, -5.3)
        _bun_steamer(p, -5.0, -4.4)
        _hot_food(p, -4.3, -3.55)
        # behind the staff: cupboards, a shelf of small packs three high and a light box over it
        wall = HALF - 0.33
        p.x(wall, z0, -2.0, FLOOR, 0.9, IVORY, LEFT)
        for k in range(7):
            p.x(wall - 0.003, z0 + 0.04 + k * 0.54, z0 + 0.54 + k * 0.54, 0.12, 0.82, GREY, LEFT)
            p.x(wall - 0.006, z0 + 0.44 + k * 0.54, z0 + 0.48 + k * 0.54, 0.6, 0.72, STEEL, LEFT)
        p.y(0.9, wall - 0.02, HALF, z0, -2.0, ALU)
        p.z(-2.0, wall, HALF, FLOOR, 2.16, IVORY)
        r = Rack(p, (wall + 0.04, 0, z0 + 0.02), FRONT, LEFT)
        colours = [(200, 52, 46), (63, 127, 196), (246, 244, 236), (232, 194, 44), (63, 154, 134), (58, 60, 70),
                   (236, 130, 60), (138, 79, 176)]
        long = -2.0 - z0 - 0.06
        for n, h in enumerate((1.16, 1.5, 1.84)):
            p.x(HALF - 0.02, z0, -2.0, h - 0.02, h + 0.32, GREY, LEFT, light=under_shelf(h, h + 0.3, 0.45, 0.85))
            r.flat(0.0, long, h, -0.04, 0.26, IVORY, light=0.9)
            r.quad(0.0, long, h - 0.035, h, ALU, -0.04)
            count = 26
            for i in range(count):
                a = (i + 0.5) * long / count
                colour = colours[(i // 3 + n * 3) % len(colours)]
                r.quad(a - 0.047, a + 0.047, h, h + 0.17 + 0.03 * ((i // 3 + n) % 2), colour)
                r.quad(a - 0.047, a + 0.047, h + 0.07, h + 0.1, WHITE, -0.002)
        self.light_box(p, LEFT, wall - 0.03, z0, -2.0, 2.18, 2.45, 0.34)

    def _staff_room(self, p: Paint) -> None:
        """The back room that fills the corner: its door, and two ovens on a shelf behind the counter."""
        x0, x1, _, z1, _ = FITTINGS["staff_room"]
        wall = lambda q: 0.8 * (0.66 + 0.34 * smooth(q[1] / 1.0))
        p.x(x0, -DEPTH, z1, FLOOR, HEIGHT, WALL, LEFT, light=wall)
        p.z(z1, x0, x1, FLOOR, HEIGHT, WALL, light=wall)
        p.x(x0 - 0.006, -7.02, -6.1, FLOOR, 2.14, STEEL, LEFT)
        p.x(x0 - 0.012, -6.96, -6.16, FLOOR, 2.08, GREY, LEFT)
        p.x(x0 - 0.016, -6.76, -6.36, 1.38, 1.76, (130, 170, 184), LEFT, light=0.8)
        p.x(x0 - 0.016, -6.26, -6.2, 0.96, 1.08, DARK, LEFT)
        for y0, y1, colour in ((2.46, 2.68, TEAL), (2.555, 2.585, WHITE)):
            p.x(x0 - 0.02, -DEPTH, z1 + 0.02, y0, y1, colour, LEFT, light=0.8)
            p.z(z1 + 0.02, x0 - 0.02, x1, y0, y1, colour, light=0.9)
        p.box(3.55, x1, FLOOR, 0.95, z1, z1 + 0.28, IVORY, "flrt")
        for x in (3.62, 4.08):
            p.box(x, x + 0.36, 0.95, 1.2, z1, z1 + 0.27, DARK, "flrt")
            p.z(z1 + 0.273, x + 0.03, x + 0.25, 0.98, 1.17, (92, 112, 128), light=0.8)
            p.z(z1 + 0.273, x + 0.29, x + 0.32, 1.02, 1.13, "screen")

    def _bins(self, p: Paint) -> None:
        """For bottles and for the rest, by the window."""
        x0, x1, z0, z1, top = FITTINGS["bins"]
        middle = (z0 + z1) / 2
        for a, b, colour in ((z0 + 0.01, middle - 0.01, (60, 120, 190)), (middle + 0.01, z1 - 0.01, (90, 150, 80))):
            p.box(-HALF + 0.03, x1 - 0.03, FLOOR, top - 0.06, a, b, IVORY, "frbt")
            p.box(-HALF + 0.03, x1 - 0.02, top - 0.06, top, a, b, colour, "frbt")
            c = (a + b) / 2
            p.face([(x1 - 0.026, 0.72 + 0.07 * math.sin(t), c + 0.07 * math.cos(t))
                    for t in np.linspace(0, 2 * math.pi, 7)[:-1]], DARK, RIGHT, light=0.4)

    def furnish_far(self, p: Paint) -> None:
        drinks = (GREEN_TEA, BARLEY, (90, 150, 210), (200, 56, 50), ORANGE, (96, 170, 220), (236, 236, 232), LEMON)
        p.z(-6.72, -4.4, 2.0, FLOOR, 2.22, "fridge", light=0.8)
        for n, y in enumerate((0.34, 0.82, 1.3, 1.78)):
            for k in range(8):
                p.z(-6.71, -4.33 + k * 0.8, -3.67 + k * 0.8, y, y + 0.28, drinks[(k + n * 3) % 8])
        p.z(-6.7, -4.4, 2.0, 2.22, 2.46, "teal")
        p.x(-3.9, -6.2, -1.5, 0.44, 2.0, "fridge", RIGHT, light=0.8)
        p.x(-3.7, -6.2, -1.5, FLOOR, 0.44, IVORY, RIGHT)
        p.x(-3.86, -6.2, -1.5, 2.0, 2.28, "teal", RIGHT)
        for n, y in enumerate((0.46, 0.88, 1.26, 1.64)):
            for k, colour in enumerate(((217, 120, 74), (240, 236, 220), (242, 198, 65), (250, 244, 226))):
                p.x(-3.88, -6.16 + k * 1.15, -5.1 + k * 1.15, y, y + 0.16 + 0.04 * (n % 2), colour, RIGHT)
        p.z(-1.5, -HALF, -3.82, FLOOR, 2.28, IVORY)
        for name, colours in (("snacks", ((240, 180, 41), (90, 42, 28), (138, 79, 176))),
                              ("noodles", ((200, 52, 46), (224, 118, 46), (169, 213, 230)))):
            x0, x1, z0, z1, top = FITTINGS[name]
            p.box(x0 + 0.06, x1 - 0.06, FLOOR, top, z0, z1, IVORY, "flrt")
            for side, way in ((x0, LEFT), (x1, RIGHT)):
                for n, y in enumerate((0.2, 0.6, 0.99)):
                    for k in range(2):
                        p.x(side + 0.02 * way[0], z0 + k * 1.7 + 0.04, z0 + k * 1.7 + 1.66, y, y + 0.25,
                            colours[(n + k) % 3], way)
            p.z(z1 + 0.004, x0 + 0.1, x1 - 0.1, top - 0.3, top - 0.1, TEAL)
        x0, _, z0, z1, _ = FITTINGS["counter"]
        p.box(x0, x0 + 0.5, FLOOR, 1.03, z0, z1, TEAL, "flt")
        p.x(x0 - 0.01, z0, z1, 0.75, 0.83, WHITE, LEFT)
        p.box(3.02, 3.42, 1.03, 1.55, -4.5, -3.75, DARK, "flt")
        p.x(3.01, -4.45, -3.8, 1.12, 1.5, "warm", LEFT)
        for n, y in enumerate((1.16, 1.5, 1.84)):
            for k, colour in enumerate(((200, 52, 46), (63, 127, 196), (232, 194, 44))):
                p.x(4.2, z0 + k * 1.25, z0 + k * 1.25 + 1.2, y, y + 0.18, colour, LEFT)
        p.x(4.14, z0, -2.0, 2.18, 2.45, "teal", LEFT)
        p.x(x0, -DEPTH, z0, FLOOR, HEIGHT, WALL, LEFT, light=0.7)
        p.z(z0, x0, HALF, FLOOR, HEIGHT, WALL, light=0.75)
        x0, x1, z0, z1, top = FITTINGS["magazines"]
        p.z(z1, x0, x1, FLOOR, top, IVORY)
        p.z(z1 + 0.003, x0, x1, 0.56, 0.66, TEAL)
        for k, colour in enumerate(((200, 60, 52), (60, 100, 170), (80, 150, 136), (212, 170, 50), (226, 130, 156),
                                    (70, 130, 190))):
            p.z(z1 + 0.004, x0 + 0.08 + k * 0.65, x0 + 0.62 + k * 0.65, 0.74, 1.06, colour)
        x0, _, z0, z1, top = FITTINGS["atm"]
        p.box(x0 + 0.1, HALF - 0.02, FLOOR, top, z0, z1, (214, 219, 222), "flbt")
        p.x(x0 + 0.09, z0 + 0.1, z1 - 0.1, 1.5, 1.7, "teal", LEFT)
        for x, y, size, ground, band, _ in WINDOW_POSTERS:
            p.z(-0.08, x - size / 2, x + size / 2, y - 0.34 * size, y + 0.66 * size, ground)
            p.z(-0.08, x - size / 2, x + size / 2, y - 0.66 * size, y - 0.34 * size, band)


SHOP = Konbini(KONBINI, Style(TEAL, TEAL_DARK, "teal"))
