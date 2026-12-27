"""The 100-yen shop (docs/stores.md), laid out in store_kinds.py and built of the parts of store_kit.py: white shelves with
pink price rails, boxes and baskets, tableware, stationery and things for the house."""
import math

from store_kinds import FLOOR, YEN100
from store_kit import (ALU, DARK, FRONT, GREY, IVORY, LEFT, RIGHT, STEEL, UP, WHITE, Paint, Rack, Shop, Style, cup, cutouts,
                       facings, mixed, products, smooth)

PINK, PINK_DARK = (229, 36, 123), (150, 24, 82)
BOXES = [(245, 245, 242), (217, 230, 234), (239, 217, 199), (207, 217, 192), (176, 196, 206), (226, 206, 176)]
HOUSE = [(255, 255, 255), (174, 216, 234), (199, 227, 192), (247, 214, 221), (233, 226, 208), (127, 183, 216), (241, 194, 125)]
PENS = [(226, 59, 59), (47, 111, 208), (43, 43, 43), (47, 158, 91), (244, 162, 31), (240, 122, 168), (255, 255, 255)]
PARTY = [(255, 212, 59), (63, 176, 230), (255, 125, 125), (126, 208, 126), (182, 123, 232), (255, 169, 77)]
SWEETS = [(226, 59, 59), (243, 182, 31), (123, 179, 66), (240, 122, 168), (47, 134, 201), (107, 58, 34)]

LOW, LOW_TOP = (0.14, 0.46, 0.78, 1.1), 1.42
TALL, TALL_TOP = (0.14, 0.5, 0.86, 1.22, 1.58, 1.9), 2.2


def _basket(colour, wide: float = 0.3, tall: float = 0.2):
    """An open storage basket with holes in its side."""
    def draw(r: Rack, a: float, h: float) -> None:
        w, shade = wide / 2, tuple(int(v * 0.74) for v in colour)
        r.face([(a - w * 0.9, h, 0.02), (a + w * 0.9, h, 0.02), (a + w, h + tall, 0.0), (a - w, h + tall, 0.0)], colour)
        r.flat(a - w, a + w, h + tall * 0.9, 0.012, 0.24, shade, light=0.6)
        for row in range(2):
            y = h + tall * (0.24 + row * 0.27)
            r.quad(a - w * 0.72, a + w * 0.72, y, y + tall * 0.12, shade, 0.004 if row else 0.01)
        r.quad(a - w, a + w, h + tall * 0.88, h + tall, colour, -0.008)
    return draw, tall, wide


def _bowl(outside, inside, tall: float = 0.08, rad: float = 0.075):
    """Bowls stacked three high, the uppermost open."""
    def draw(r: Rack, a: float, h: float) -> None:
        r.round(a, rad, [(outside, h + k * tall * 0.5, h + k * tall * 0.5 + tall, 0.5, 1.0) for k in range(3)])
        rim = h + 2 * tall
        r.face([(a + rad * math.sin(t), rim, rad - rad * math.cos(t)) for t in (k * math.pi / 4 for k in range(8))], inside, UP)
    return draw, tall * 2, rad * 2


def _plate(ground, ring, size: float = 0.19):
    """A plate on its edge, its pattern to the front."""
    def draw(r: Rack, a: float, h: float) -> None:
        for scale, rgb, lift in ((1.0, ground, 0.05), (0.72, ring, 0.047), (0.6, ground, 0.044)):
            r.face([(a + size / 2 * scale * math.sin(t), h + size / 2 + size / 2 * scale * math.cos(t), lift)
                    for t in (k * math.pi / 5 for k in range(10))], rgb)
    return draw, size, size


class Yen100(Shop):
    def furnish(self, p: Paint) -> None:
        fittings = self.kind.fittings
        self.lamps(p, (-3.46, -1.22, 1.3, 3.5), (-1.6, -4.4, -7.2), long=0.16, wide=0.8)
        wall, front, z0, z1, _ = fittings["storage"]
        baskets = products([[_basket((246, 246, 243)), _basket((176, 206, 214)), _basket((240, 208, 190))],
                            [_basket((214, 196, 166), 0.26, 0.22), _basket((246, 246, 243), 0.26, 0.22)]])
        self.run(p, RIGHT, front, z0, z1, TALL, TALL_TOP, front - wall,
                 mixed(baskets, facings(BOXES, "files", (0.22, 0.32)), baskets, facings(HOUSE, "zip bags", (0.16, 0.22)),
                       facings(BOXES, "cases", (0.2, 0.28)), facings(BOXES, "large", (0.32, 0.42))), "far")
        x0, x1, _, front, _ = fittings["household"]
        self.run(p, FRONT, front, x0, x1, TALL, TALL_TOP, 0.45,
                 mixed(facings(HOUSE, "bin bags", (0.2, 0.28)), cutouts("bottle", HOUSE, "soap", 0.1, 0.27), facings(HOUSE, "sponges", (0.12, 0.18)),
                       cutouts("pouch", HOUSE, "cloths", 0.17, 0.28), facings(HOUSE, "pegs", (0.14, 0.2)), facings(BOXES, "paper", (0.24, 0.34))), "far")
        china = products([
            [_bowl((52, 84, 130), WHITE), _bowl((236, 232, 220), (250, 250, 246)), _bowl((150, 78, 54), (236, 220, 196)), _bowl((70, 96, 84), WHITE)],
            [cup((244, 241, 232), (236, 233, 224), 0.1, 0.045), cup((52, 84, 130), (44, 72, 112), 0.1, 0.045), cup((186, 90, 66), (160, 76, 56), 0.1, 0.045)],
            [_plate((248, 247, 242), (52, 84, 130)), _plate((226, 218, 200), (150, 78, 54)), _plate((248, 247, 242), (120, 160, 120))],
            [cup((180, 210, 220), (206, 228, 236), 0.13, 0.04), _bowl((248, 247, 242), WHITE), cup((226, 206, 176), (214, 190, 156), 0.1, 0.045)]])
        lunch, party = facings(HOUSE, "lunch boxes", (0.16, 0.24)), facings(PARTY, "party", (0.14, 0.22))
        self.gondola(p, "tableware", LOW, LOW_TOP, (facings(HOUSE, "kitchen", (0.13, 0.2)), china), lunch)
        pens = mixed(facings(PENS, "notebooks", (0.15, 0.2)), cutouts("tube", PENS, "pens", 0.07, 0.22), facings(PENS, "tape", (0.08, 0.12)),
                     cutouts("tube", PENS, "markers", 0.07, 0.22))
        self.gondola(p, "stationery", LOW, LOW_TOP, (china, pens), party)
        front, wall, z0, z1, _ = fittings["sweets"]
        self.run(p, LEFT, front, z0, z1, TALL, TALL_TOP, wall - front,
                 mixed(facings(SWEETS, "biscuits", (0.18, 0.26)), cutouts("pouch", SWEETS, "sweets", 0.17, 0.27)), "far")
        self._till(p)
        self._staff_room(p)
        self._window_display(p)
        self.baskets(p)
        # the boards on the gondolas stand on two posts
        for name in ("tableware", "stationery"):
            x0, x1, _, z1, _ = fittings[name]
            for x in ((x0 + x1) / 2 - 0.3, (x0 + x1) / 2 + 0.3):
                p.box(x - 0.01, x + 0.01, LOW_TOP, 1.49, z1 - 0.17, z1 - 0.155, ALU, "fblr")
            p.box((x0 + x1) / 2 - 0.4, (x0 + x1) / 2 + 0.4, 1.49, 1.99, z1 - 0.168, z1 - 0.153, WHITE, "blrt")

    def _till(self, p: Paint) -> None:
        x0, wall, z0, z1, _ = self.kind.fittings["counter"]
        self.counter(p, 0.7, (-2.8, -4.5), front=(244, 243, 238))
        p.x(x0 - 0.006, z0, z1, 0.55, 0.72, PINK, LEFT)
        # paper and tape to wrap the crockery in, and a table for the packing
        p.box(x0 + 0.14, x0 + 0.44, 1.03, 1.12, -3.9, -3.4, (226, 218, 200))
        p.box(wall - 0.4, wall, FLOOR, 0.92, z0, z1 - 0.5, IVORY, "flt")
        for k in range(5):
            z = z0 + 0.14 + k * 0.56
            p.box(wall - 0.36, wall - 0.04, 0.92, 1.12 + 0.07 * (k % 2), z, z + 0.4, BOXES[k])

    def _staff_room(self, p: Paint) -> None:
        """The storeroom in the back corner, with its door."""
        x0, x1, _, z1, _ = self.kind.fittings["staff_room"]
        light = lambda q: 0.86 * (0.66 + 0.34 * smooth(q[1] / 1.0))
        p.z(z1, x0, x1, FLOOR, self.height, self.style.wall, light=light)
        p.x(x0, -self.depth, z1, FLOOR, self.height, self.style.wall, LEFT, light=light)
        p.z(z1 + 0.006, 2.5, 3.42, FLOOR, 2.14, STEEL)
        p.z(z1 + 0.012, 2.56, 3.36, FLOOR, 2.08, GREY)
        p.z(z1 + 0.016, 2.76, 3.16, 1.38, 1.76, (130, 170, 184), light=0.8)
        p.z(z1 + 0.016, 3.24, 3.3, 0.96, 1.08, DARK)
        low, high = self.style.band
        p.z(z1 + 0.02, x0 - 0.02, x1, low, high, PINK, light=0.9)
        p.x(x0 - 0.02, -self.depth, z1 + 0.02, low, high, PINK, LEFT, light=0.8)

    def _window_display(self, p: Paint) -> None:
        """A low table in the window, with a bit of everything on it."""
        x0, x1, z0, z1, _ = self.kind.fittings["window"]
        p.box(x0, x1, FLOOR, 0.6, z0, z1, WHITE)
        for z, way in ((z1 + 0.003, FRONT), (z0 - 0.003, -FRONT)):
            p.z(z, x0, x1, 0.46, 0.56, PINK, way)
        for k in range(9):
            x = x0 + 0.08 + k * 0.29
            p.box(x, x + 0.2, 0.6, 0.74 + 0.08 * (k % 3), z0 + 0.07, z1 - 0.07, (PARTY + HOUSE)[k])

    def furnish_far(self, p: Paint) -> None:
        fittings, body = self.kind.fittings, self.style.body
        _, front, z0, z1, top = fittings["storage"]
        p.x(front, z0, z1, FLOOR, top, body, RIGHT)
        self.far_run(p, RIGHT, front, z0, z1, TALL, BOXES)
        x0, x1, _, front, top = fittings["household"]
        p.z(front, x0, x1, FLOOR, top, body)
        self.far_run(p, FRONT, front, x0, x1, TALL, HOUSE)
        for name, left, right in (("tableware", HOUSE, BOXES), ("stationery", BOXES, PENS)):
            x0, x1, z0, z1, top = fittings[name]
            p.box(x0, x1, FLOOR, LOW_TOP, z0, z1, body, "flrt")
            self.far_run(p, LEFT, x0, z0, z1, LOW, left)
            self.far_run(p, RIGHT, x1, z0, z1, LOW, right)
            self.far_run(p, FRONT, z1, x0, x1, LOW, PARTY)
        front, _, z0, z1, top = fittings["sweets"]
        p.x(front, z0, z1, FLOOR, top, body, LEFT)
        self.far_run(p, LEFT, front, z0, z1, TALL, SWEETS)
        x0, _, z0, z1, _ = fittings["counter"]
        p.box(x0, x0 + 0.7, FLOOR, 1.03, z0, z1, WHITE, "flt")
        p.x(x0 - 0.01, z0, z1, 0.55, 0.72, PINK, LEFT)
        x0, x1, _, z1, _ = fittings["staff_room"]
        p.z(z1, x0, x1, FLOOR, self.height, self.style.wall, light=0.8)
        x0, x1, z0, z1, _ = fittings["window"]
        p.box(x0, x1, FLOOR, 0.62, z0, z1, WHITE, "ft")
        p.z(z1 + 0.003, x0, x1, 0.46, 0.56, PINK)


SHOP = Yen100(YEN100, Style(PINK, PINK_DARK, "pink", band=(2.32, 2.62), wall=(246, 245, 240), ceiling=(250, 250, 247),
                            tiles=((226, 224, 217), (220, 218, 210)), rail=PINK, body=(244, 244, 240)))
