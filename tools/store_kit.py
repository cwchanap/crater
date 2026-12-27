"""What the models of the stores (docs/stores.md) are made of: paint that carries its light, goods for the shelves, runs
of shelving, and the shell every shop has in common: floor, walls, lamps, shopfront, doors and a member of staff.

All is in the store's own frame: +X right of someone looking in, the front at z 0, the room at negative z. The game draws
it unlit, so the light is painted into the vertex colours: tops bright, sides darker, everything a little darker towards
the floor, soft shade under shelves, round the fittings and in the corners. Every face is turned towards where it is seen
from and nothing is seen from behind, so only what can be seen is modelled."""
import math
from dataclasses import dataclass
from typing import Callable

import numpy as np

from common import rng
from meshes import Mesh, linear, material
from models import _join
from people import CROWD, _arm, _body, _hair, _head, _leg, _pelvis, _shoe, _strip
from store_kinds import FLOOR, FRONT_HEIGHT, Kind

UP, DOWN, LEFT, RIGHT = np.array((0, 1, 0)), np.array((0, -1, 0)), np.array((-1, 0, 0)), np.array((1, 0, 0))
FRONT, BACK = np.array((0, 0, 1)), np.array((0, 0, -1))  # FRONT looks out to the street

WHITE, IVORY, WALL = (246, 246, 242), (232, 231, 224), (233, 231, 222)
STEEL, ALU, GREY, DARK = (150, 157, 164), (196, 201, 204), (205, 206, 202), (46, 50, 56)
TILE, GROUT = (216, 213, 203), (160, 157, 148)
# what shines, by material glow_<name>: the game takes this colour from the material's emission and multiplies it with
# the painted light
GLOWS = {"panel": (255, 253, 243), "fridge": (226, 240, 248), "teal": (20, 158, 153), "warm": (255, 172, 82),
         "screen": (102, 180, 255), "yellow": (255, 206, 0), "red": (226, 34, 30), "pink": (229, 36, 123), "orange": (240, 116, 16),
         "lantern": (240, 78, 42)}

# the inner face of the front, and the planes of the header, of the fixed window and of the sliding doors behind it
INNER_Z, HEADER_Z, GLASS_Z, DOOR_Z = -0.12, -0.04, -0.075, -0.122
DOOR_TOP, RAIL_TOP = 2.34, 2.5
# m: how deep the shelves at the near end of a gondola are
END = 0.17


def smooth(t: float) -> float:
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def normal(pts) -> np.ndarray:
    """The unit normal of a polygon by Newell's method."""
    p = np.asarray(pts, float)
    q = np.roll(p, -1, axis=0)
    n = np.array([((p[:, i] - q[:, i]) * (p[:, j] + q[:, j])).sum() for i, j in ((1, 2), (2, 0), (0, 1))])
    return n / (np.linalg.norm(n) or 1.0)


def daylight(p, n) -> float:
    """How much of the shop's light a face at p that looks along n gets."""
    if n[1] > 0.7:
        return 1.0
    if n[1] < -0.7:
        return 0.42
    side = 0.6 if abs(n[0]) > 0.7 else 0.9 if n[2] > 0 else 0.74
    return side * (0.68 + 0.32 * smooth(p[1] / 1.1))


class Paint:
    """Meshes by material, filled with faces whose colours already carry the light."""

    def __init__(self):
        self.meshes: dict = {}

    def mesh(self, name: str) -> Mesh:
        return self.meshes.setdefault(name, Mesh(colors=True))

    def face(self, pts, rgb, facing, light=None, into: str | None = None) -> None:
        """A polygon of colour `rgb`, or one that shines if `rgb` names a glow, turned towards `facing`, in the material
        that goes with it unless `into` names another.

        `light` is a factor or a function of the corner; without it paint gets the shop's daylight, and what shines
        its full strength."""
        glow = rgb if isinstance(rgb, str) else None
        pts = [tuple(float(v) for v in p) for p in pts]
        n = normal(pts)
        if np.dot(n, facing) < 0:
            pts, n = pts[::-1], -n
        mesh = self.mesh(into or (f"glow_{glow}" if glow else "paint"))
        base = np.ones(3) if glow else np.array(linear(rgb))
        mesh.pos += pts
        mesh.sizes.append(len(pts))
        for p in pts:
            f = light(p) if callable(light) else light if light is not None else 1.0 if glow else daylight(p, n)
            mesh.col.append(tuple(np.clip(base * f, 0.0, 1.0)))

    def x(self, x, z0, z1, y0, y1, rgb, facing, **kw) -> None:
        """A rectangle across x, seen along it."""
        self.face([(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)], rgb, facing, **kw)

    def y(self, y, x0, x1, z0, z1, rgb, facing=UP, **kw) -> None:
        self.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], rgb, facing, **kw)

    def z(self, z, x0, x1, y0, y1, rgb, facing=FRONT, **kw) -> None:
        self.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], rgb, facing, **kw)

    def box(self, x0, x1, y0, y1, z0, z1, rgb, sides: str = "fblrt", **kw) -> None:
        """A box, with only the sides named: front (+z), back, left (-x), right, top and down."""
        if "f" in sides:
            self.z(z1, x0, x1, y0, y1, rgb, FRONT, **kw)
        if "b" in sides:
            self.z(z0, x0, x1, y0, y1, rgb, BACK, **kw)
        if "l" in sides:
            self.x(x0, z0, z1, y0, y1, rgb, LEFT, **kw)
        if "r" in sides:
            self.x(x1, z0, z1, y0, y1, rgb, RIGHT, **kw)
        if "t" in sides:
            self.y(y1, x0, x1, z0, z1, rgb, UP, **kw)
        if "d" in sides:
            self.y(y0, x0, x1, z0, z1, rgb, DOWN, **kw)

    def object(self, name: str, materials: dict) -> None:
        """One node with a primitive for each material used."""
        _join(name, *[m.object(name, materials[key]) for key, m in self.meshes.items()])


def store_materials() -> dict:
    """The materials of all the stores: the paint, what shines, and glass."""
    out = {"paint": material("paint", vertex_colored=True)}
    for name, rgb in GLOWS.items():
        out[f"glow_{name}"] = material(f"glow_{name}", rgb=rgb, vertex_colored=True, emissive=rgb)
    for mat in out.values():
        mat.use_backface_culling = True
    glass = material("glass", rgb=(206, 232, 238), vertex_colored=True)
    glass.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.13
    glass.surface_render_method = "BLENDED"
    out["glass"] = glass
    return out


# ---- goods on shelves

class Rack:
    """A run of shelving as seen from the aisle: `a` metres along it, `h` above the floor, `d` behind its front."""

    def __init__(self, paint: Paint, origin, along, out):
        self.paint = paint
        self.origin, self.along, self.out = np.array(origin, float), np.array(along, float), np.array(out, float)

    def at(self, a: float, h: float, d: float = 0.0):
        return self.origin + self.along * a + UP * h - self.out * d

    def face(self, pts, rgb, facing=None, **kw) -> None:
        self.paint.face([self.at(*p) for p in pts], rgb, self.out if facing is None else facing, **kw)

    def quad(self, a0, a1, h0, h1, rgb, d: float = 0.0, **kw) -> None:
        self.face([(a0, h0, d), (a1, h0, d), (a1, h1, d), (a0, h1, d)], rgb, **kw)

    def flat(self, a0, a1, h, d0, d1, rgb, **kw) -> None:
        self.face([(a0, h, d0), (a1, h, d0), (a1, h, d1), (a0, h, d1)], rgb, UP, **kw)

    def box(self, a0, a1, h0, h1, d0, d1, rgb, top: bool = True) -> None:
        """The front, both ends and the top of a box."""
        self.quad(a0, a1, h0, h1, rgb, d0)
        for a, way in ((a0, -self.along), (a1, self.along)):
            self.face([(a, h0, d0), (a, h0, d1), (a, h1, d1), (a, h1, d0)], rgb, way)
        if top:
            self.flat(a0, a1, h1, d0, d1, rgb)

    def round(self, a: float, rad: float, bands: list, sides: int = 3) -> None:
        """The front half of something round standing at `a`: (colour, from, to, width at the foot, at the top)."""
        angles = np.linspace(-math.pi / 2, math.pi / 2, sides + 1)
        for rgb, low, high, wide, narrow in bands:
            for t0, t1 in zip(angles, angles[1:]):
                middle = (t0 + t1) / 2
                way = self.out * math.cos(middle) + self.along * math.sin(middle)
                self.face([(a + rad * wide * math.sin(t0), low, rad * (1 - wide * math.cos(t0))),
                           (a + rad * wide * math.sin(t1), low, rad * (1 - wide * math.cos(t1))),
                           (a + rad * narrow * math.sin(t1), high, rad * (1 - narrow * math.cos(t1))),
                           (a + rad * narrow * math.sin(t0), high, rad * (1 - narrow * math.cos(t0)))], rgb, way)


def bottle(liquid, label, tall: float = 0.33, rad: float = 0.062):
    def draw(r: Rack, a: float, h: float) -> None:
        r.round(a, rad, [(liquid, h, h + tall * 0.2, 1, 1), (label, h + tall * 0.2, h + tall * 0.6, 1.02, 1.02),
                         (liquid, h + tall * 0.6, h + tall * 0.88, 1, 0.42)])
        r.quad(a - rad * 0.4, a + rad * 0.4, h + tall * 0.88, h + tall, WHITE, rad * 0.6)
        r.flat(a - rad * 0.4, a + rad * 0.4, h + tall, rad * 0.6, rad * 1.4, WHITE)
    return draw, tall, rad * 2


def can(colour, band, tall: float = 0.17, rad: float = 0.052):
    def draw(r: Rack, a: float, h: float) -> None:
        r.round(a, rad, [(colour, h, h + tall * 0.35, 1, 1), (band, h + tall * 0.35, h + tall * 0.62, 1, 1),
                         (colour, h + tall * 0.62, h + tall * 0.92, 1, 1),
                         (ALU, h + tall * 0.92, h + tall, 1, 0.84)])
        lid = [(a + rad * 0.84 * math.sin(t), h + tall, rad - rad * 0.84 * math.cos(t))
               for t in np.linspace(-math.pi, math.pi, 7)[:-1]]
        r.face(lid, ALU, UP)
    return draw, tall, rad * 2


def carton(colour, band, tall: float = 0.3, wide: float = 0.12):
    def draw(r: Rack, a: float, h: float) -> None:
        w, shoulder = wide / 2, h + tall * 0.78
        r.box(a - w, a + w, h, shoulder, 0.0, wide, colour, top=False)
        r.quad(a - w, a + w, h + tall * 0.18, h + tall * 0.55, band, -0.002)
        r.face([(a - w, shoulder, 0), (a + w, shoulder, 0), (a + w, h + tall * 0.94, w), (a - w, h + tall * 0.94, w)],
               colour, r.out + UP)
        r.quad(a - w, a + w, h + tall * 0.94, h + tall, band, w)
    return draw, tall, wide


def onigiri(filling, size: float = 0.14):
    def draw(r: Rack, a: float, h: float) -> None:
        w, tip, thick = size / 2, h + size * 0.98, 0.055
        front = [(a - w, h, 0), (a + w, h, 0), (a + w * 0.13, tip, 0), (a - w * 0.13, tip, 0)]
        r.face(front, (248, 246, 238))
        for side in (-1, 1):
            r.face([(a + side * w, h, 0), (a + side * w, h, thick), (a + side * w * 0.13, tip, thick),
                    (a + side * w * 0.13, tip, 0)], (236, 233, 222), r.along * side + UP)
        r.quad(a - w * 0.55, a + w * 0.55, h, h + size * 0.34, (40, 52, 36), -0.003)
        r.quad(a - w * 0.34, a + w * 0.34, h + size * 0.4, h + size * 0.62, filling, -0.003)
    return draw, size, size


def bento(food, side, wide: float = 0.25, deep: float = 0.2):
    def draw(r: Rack, a: float, h: float) -> None:
        w, lid = wide / 2, h + 0.055
        r.box(a - w, a + w, h, lid, 0.0, deep, (43, 39, 35))
        r.quad(a - w * 0.5, a + w * 0.5, h + 0.008, h + 0.04, (246, 244, 236), -0.002)
        r.flat(a - w + 0.018, a - 0.008, lid + 0.003, 0.02, deep - 0.02, (244, 242, 232))
        r.flat(a + 0.004, a + w - 0.018, lid + 0.004, 0.02, deep * 0.62, food)
        r.flat(a + 0.004, a + w - 0.018, lid + 0.004, deep * 0.68, deep - 0.02, side)
    return draw, 0.055, wide


def sandwich(filling, size: float = 0.17):
    def draw(r: Rack, a: float, h: float) -> None:
        w, bread, crust = size / 2, (251, 246, 230), (214, 176, 116)
        r.face([(a - w, h, 0), (a + w, h, 0), (a - w, h + size, 0)], bread)
        r.face([(a - w, h + size * 0.52, -0.003), (a - w * 0.04, h, -0.003), (a + w * 0.5, h, -0.003),
                (a - w, h + size * 0.78, -0.003)], filling)
        r.face([(a - w, h + size, 0), (a + w, h, 0), (a + w, h, 0.07), (a - w, h + size, 0.07)], crust,
               r.along + UP)
        r.face([(a - w, h, 0), (a - w, h + size, 0), (a - w, h + size, 0.07), (a - w, h, 0.07)], bread, -r.along)
    return draw, size, size


def bun_bag(colour, size: float = 0.17):
    def draw(r: Rack, a: float, h: float) -> None:
        outline = [(-0.5, 0.14), (-0.33, 0), (0.33, 0), (0.5, 0.14), (0.47, 0.47), (0.24, 0.68), (-0.24, 0.68),
                   (-0.47, 0.47)]
        r.face([(a + x * size, h + y * size, 0.01) for x, y in outline], colour)
        r.face([(a - 0.47 * size, h + 0.47 * size, 0.01), (a - 0.24 * size, h + 0.68 * size, 0.01),
                (a + 0.24 * size, h + 0.68 * size, 0.01), (a + 0.47 * size, h + 0.47 * size, 0.01),
                (a + 0.3 * size, h + 0.55 * size, 0.1), (a - 0.3 * size, h + 0.55 * size, 0.1)], colour, UP)
        r.quad(a - 0.26 * size, a + 0.26 * size, h + 0.1 * size, h + 0.28 * size, WHITE, 0.006)
    return draw, size * 0.68, size


def bag(colour, label, wide: float = 0.19, tall: float = 0.27):
    """A pillow bag: crimped flat at both ends, fat in the middle."""
    def draw(r: Rack, a: float, h: float) -> None:
        w, mid = wide / 2, h + tall * 0.46
        r.quad(a - w, a + w, h, h + 0.028, label, 0.045)
        r.face([(a - w, h + 0.028, 0.045), (a + w, h + 0.028, 0.045), (a + w * 0.94, mid, 0), (a - w * 0.94, mid, 0)],
               colour)
        r.face([(a - w * 0.94, mid, 0), (a + w * 0.94, mid, 0), (a + w, h + tall - 0.028, 0.05),
                (a - w, h + tall - 0.028, 0.05)], colour)
        r.quad(a - w, a + w, h + tall - 0.028, h + tall, label, 0.05)
        r.face([(a - w * 0.62, mid - tall * 0.12, -0.004), (a + w * 0.62, mid - tall * 0.12, -0.004),
                (a + w * 0.62, mid + tall * 0.1, -0.004), (a - w * 0.62, mid + tall * 0.1, -0.004)], label)
    return draw, tall, wide


def bar(colour, label, wide: float = 0.1, tall: float = 0.2, deep: float = 0.05):
    def draw(r: Rack, a: float, h: float) -> None:
        r.box(a - wide / 2, a + wide / 2, h, h + tall, 0.0, deep, colour)
        r.quad(a - wide * 0.34, a + wide * 0.34, h + tall * 0.3, h + tall * 0.66, label, -0.002)
    return draw, tall, wide


def cup(colour, lid, tall: float = 0.14, rad: float = 0.072):
    def draw(r: Rack, a: float, h: float) -> None:
        r.round(a, rad, [(colour, h, h + tall * 0.7, 0.78, 0.94), (lid, h + tall * 0.7, h + tall, 0.94, 1.04)])
        top = [(a + rad * 1.04 * math.sin(t), h + tall, rad - rad * 1.04 * math.cos(t))
               for t in np.linspace(-math.pi, math.pi, 7)[:-1]]
        r.face(top, lid, UP)
    return draw, tall, rad * 2


def stock(rack: Rack, a0: float, a1: float, h: float, products: list, gap: float = 0.028) -> None:
    """Neat facings from a0 to a1: a block of each product side by side, more of it dimly behind."""
    share = (a1 - a0) / len(products)
    for k, (draw, tall, wide) in enumerate(products):
        count = max(int((share - gap) / (wide + gap * 0.5)), 1)
        pitch = (share - gap) / count
        start = a0 + k * share + gap / 2
        for i in range(count):
            draw(rack, start + (i + 0.5) * pitch, h)


def rail(rack: Rack, a0: float, a1: float, h: float, blocks: int, seed: int = 0, ground=WHITE) -> None:
    """The price rail along the front edge of a shelf at height `h`, with a tag under each block of goods."""
    rack.quad(a0, a1, h - 0.045, h, ground, -0.004, light=0.9)
    share = (a1 - a0) / blocks
    for k in range(blocks):
        a = a0 + (k + 0.5) * share
        colour = ((250, 214, 60), (240, 240, 236), (240, 214, 60), (226, 70, 60))[(k * 3 + seed) % 4]
        rack.quad(a - 0.055, a + 0.055, h - 0.04, h - 0.008, colour, -0.006, light=0.95)
        rack.quad(a - 0.03, a + 0.035, h - 0.029, h - 0.019, DARK, -0.008)


def under_shelf(low: float, high: float, dim: float = 0.46, lit: float = 0.92):
    """Light for the back of a shelf from `low` to `high`: shaded under the one above."""
    return lambda p: lit + (dim - lit) * smooth((p[1] - low) / (high - low))


def facings(palette: list, seed: str, wide=(0.12, 0.22), tall=(0.55, 0.92)) -> Callable:
    """Rows of plain boxed goods in the colours of `palette`, a few facings of each side by side, for `Shop.run`: only
    their fronts, tops and labels, so that a long shelf of them costs little."""
    def fill(r: Rack, level: int, a0: float, a1: float, h: float, room: float) -> None:
        g = rng("facings", seed, level)
        a = a0
        while a1 - a > wide[0]:
            each = g.uniform(*wide)
            many = min(g.randint(2, 4), int((a1 - a) / each))
            if many < 1:
                break
            colour, label = palette[g.randrange(len(palette))], palette[g.randrange(len(palette))]
            top, style = h + room * g.uniform(*tall), g.randrange(3)
            back = g.uniform(0.0, 0.03)
            for i in range(many):
                x0, x1 = a + i * each + 0.005, a + (i + 1) * each - 0.005
                r.quad(x0, x1, h, top, colour, back)
                r.flat(x0, x1, top, back, 0.2, colour)
                low, high = ((0.3, 0.7), (0.62, 0.86), (0.12, 0.4))[style]
                inset = (0.0, each * 0.14, each * 0.2)[style]
                r.quad(x0 + inset, x1 - inset, h + (top - h) * low, h + (top - h) * high,
                       label if label != colour else WHITE, back - 0.003)
            a += many * each
    return fill


# outlines of goods 1 wide and 1 tall, standing on the shelf, and where their label is: (from, to, half its width)
OUTLINES = {
    "bottle": (((-0.5, 0.0), (0.5, 0.0), (0.5, 0.62), (0.18, 0.82), (0.18, 1.0), (-0.18, 1.0), (-0.18, 0.82),
                (-0.5, 0.62)), (0.2, 0.52, 0.5)),
    "tube": (((-0.34, 0.0), (0.34, 0.0), (0.36, 0.16), (0.5, 1.0), (-0.5, 1.0), (-0.36, 0.16)), (0.35, 0.75, 0.3)),
    "pouch": (((-0.5, 0.0), (0.5, 0.0), (0.44, 0.5), (0.5, 1.0), (-0.5, 1.0), (-0.44, 0.5)), (0.25, 0.68, 0.3)),
}


def cutouts(shape: str, palette: list, seed: str, wide: float, tall: float) -> Callable:
    """Rows of flat goods with an outline of OUTLINES for `Shop.run`: a few of each colour side by side."""
    outline, (low, high, half) = OUTLINES[shape]

    def fill(r: Rack, level: int, a0: float, a1: float, h: float, room: float) -> None:
        g = rng("cutouts", seed, level)
        count, size = int((a1 - a0) / (wide * 1.08)), min(tall, room)
        pitch = (a1 - a0) / max(count, 1)
        colour, label = WHITE, DARK
        for i in range(count):
            if i % 4 == 0:
                colour, label = palette[g.randrange(len(palette))], palette[g.randrange(len(palette))]
            a = a0 + (i + 0.5) * pitch
            r.face([(a + x * wide, h + y * size, 0.03) for x, y in outline], colour)
            r.quad(a - half * wide, a + half * wide, h + size * low, h + size * high,
                   label if label != colour else WHITE, 0.027)
        # more of the same, dimly behind
        r.quad(a0, a1, h, h + size * 0.6, colour, 0.16, light=0.4)
    return fill


def mixed(*fills: Callable) -> Callable:
    """Another of `fills` on every shelf, from the lowest up."""
    return lambda r, level, *where: fills[level % len(fills)](r, level, *where)


def products(rows: list) -> Callable:
    """Goods with shapes of their own for `Shop.run`: for each shelf from the lowest up, what stands on it."""
    def fill(r: Rack, level: int, a0: float, a1: float, h: float, _room: float) -> None:
        stock(r, a0, a1, h, rows[level % len(rows)])
    return fill


# ---- what stands about

def cartons(p: Paint, x0: float, x1: float, y: float, highest: float, z0: float, z1: float, palette: list,
            seed: str) -> None:
    """Boxes of stock piled in a row from z0 to z1, up to `highest` over `y`."""
    g, z = rng("cartons", seed), z0
    while z1 - z > 0.25:
        long, tall = min(g.uniform(0.32, 0.62), z1 - z), highest * g.uniform(0.55, 1.0)
        colour = palette[g.randrange(len(palette))]
        p.box(x0, x1, y, y + tall, z + 0.01, z + long - 0.01, colour)
        for x, way in ((x0, LEFT), (x1, RIGHT)):  # the tape round it
            p.x(x + way[0] * 0.003, z + 0.01, z + long - 0.01, y + tall * 0.44, y + tall * 0.56, WHITE, way, light=0.7)
        z += long


def drum(p: Paint, x: float, z: float, bands: list, sides: int = 8) -> None:
    """Something round that stands or hangs at (x, z): (colour, from, to, radius below, above)."""
    angles = np.linspace(0, 2 * math.pi, sides + 1)
    for rgb, low, high, below, above in bands:
        for t0, t1 in zip(angles, angles[1:]):
            way = np.array((math.cos((t0 + t1) / 2), 0.0, math.sin((t0 + t1) / 2)))
            p.face([(x + r * math.cos(t), y, z + r * math.sin(t))
                    for r, y, t in ((below, low, t0), (below, low, t1), (above, high, t1), (above, high, t0))], rgb, way)


def _towel(head: Mesh) -> None:
    """The rolled white towel that cooks tie round the head, as people.py measures it."""
    p = Paint()
    drum(p, 0.0, 0.0, [((248, 247, 242), 1.6, 1.622, 0.128, 0.138), ((248, 247, 242), 1.622, 1.65, 0.138, 0.124)], 10)
    towel = p.mesh("paint")
    head.pos += towel.pos
    head.sizes += towel.sizes
    head.col += towel.col


def till_machine(p: Paint, z: float, front: float) -> None:
    """The register on a counter whose front is at x `front`: a drawer, the staff's screen and a small one for the
    customer, and the card reader."""
    x = front + 0.3
    p.box(x - 0.16, x + 0.24, 1.03, 1.13, z - 0.2, z + 0.2, DARK)
    p.box(x, x + 0.05, 1.13, 1.27, z - 0.03, z + 0.03, DARK, "fblr")
    p.box(x, x + 0.07, 1.24, 1.47, z - 0.17, z + 0.17, DARK)
    p.x(x + 0.072, z - 0.15, z + 0.15, 1.26, 1.45, "screen", RIGHT)
    p.x(x - 0.002, z - 0.1, z + 0.1, 1.31, 1.4, "screen", LEFT)
    p.box(x - 0.25, x - 0.13, 1.03, 1.1, z + 0.27, z + 0.39, (60, 66, 74))
    p.y(1.102, x - 0.23, x - 0.15, z + 0.29, z + 0.33, "screen")
    p.box(x - 0.28, x - 0.04, 1.03, 1.045, z - 0.52, z - 0.3, (60, 120, 190))


def poster(p: Paint, at, facing, along, size: float, ground, band, what: str) -> None:
    """A poster without words: a picture of something to buy, a band and a price burst. 1 m wide at size 1."""
    centre, along, facing = np.array(at, float), np.array(along, float), np.array(facing, float)

    def shape(corners, rgb, layer: int = 1):
        p.face([centre + (along * x + UP * y) * size + facing * layer * 0.0025 for x, y in corners], rgb, facing,
               light=1.0)

    def disc(x, y, rx, ry, rgb, layer: int = 1, sides: int = 8):
        shape([(x + rx * math.cos(t), y + ry * math.sin(t)) for t in np.linspace(0, 2 * math.pi, sides + 1)[:-1]],
              rgb, layer)

    def rect(x0, x1, y0, y1, rgb, layer: int = 1):
        shape([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], rgb, layer)

    rect(-0.5, 0.5, -0.66, 0.66, ground, 0)
    rect(-0.5, 0.5, -0.66, -0.34, band)
    for y, half in ((-0.45, 0.34), (-0.57, 0.24)):
        rect(-half, half, y, y + 0.055, WHITE, 2)
    if what == "onigiri":
        shape([(-0.33, -0.22), (0.33, -0.22), (0.39, -0.13), (0.07, 0.36), (-0.07, 0.36), (-0.39, -0.13)], WHITE, 2)
        rect(-0.17, 0.17, -0.24, 0.04, (38, 50, 34), 3)
        disc(0.0, 0.17, 0.07, 0.06, (224, 96, 70), 3)
    elif what == "coffee":
        shape([(-0.2, -0.27), (0.2, -0.27), (0.27, 0.16), (-0.27, 0.16)], WHITE, 2)
        rect(-0.245, 0.245, -0.14, 0.04, (128, 82, 48), 3)
        rect(-0.3, 0.3, 0.16, 0.22, (70, 48, 36), 3)
        for x in (-0.1, 0.07):
            shape([(x, 0.27), (x + 0.05, 0.27), (x + 0.11, 0.36), (x + 0.06, 0.36)], WHITE, 2)
            shape([(x + 0.06, 0.36), (x + 0.11, 0.36), (x + 0.05, 0.45), (x, 0.45)], WHITE, 2)
    elif what == "icecream":
        shape([(-0.2, 0.0), (0.0, -0.3), (0.2, 0.0)], (214, 160, 92), 2)
        disc(0.0, 0.08, 0.25, 0.14, (250, 236, 200), 3)
        disc(0.02, 0.25, 0.19, 0.13, (238, 128, 150), 4)
    else:  # a bento
        rect(-0.38, 0.38, -0.2, 0.3, (48, 36, 30), 2)
        rect(-0.34, -0.02, -0.16, 0.26, (248, 246, 236), 3)
        disc(-0.18, 0.05, 0.045, 0.045, (200, 52, 70), 4)
        rect(0.02, 0.34, 0.06, 0.26, (204, 128, 54), 3)
        rect(0.02, 0.17, -0.16, 0.02, (118, 172, 74), 3)
        rect(0.2, 0.34, -0.16, 0.02, (244, 200, 70), 3)
    # the price burst in a corner
    shape([(0.31 + r * math.cos(t), 0.47 + r * math.sin(t))
           for k, t in enumerate(np.linspace(0, 2 * math.pi, 17)[:-1]) for r in ((0.17 if k % 2 else 0.125),)],
          (250, 208, 52), 4)
    rect(0.24, 0.38, 0.45, 0.49, (196, 48, 44), 5)


# ---- what every shop has

@dataclass(frozen=True)
class Style:
    """The colours of a shop: its own one as paint, in the shade, and as the glow of its lit boards."""
    accent: tuple
    dark: tuple
    glow: str | tuple  # or as paint, where the front is not lit
    band: tuple = (2.46, 2.68)  # round the top of the walls, from and to
    stripe: tuple | str = WHITE
    wall: tuple = WALL
    ceiling: tuple = (242, 242, 236)
    tiles: tuple = (TILE, (210, 207, 197))
    rail: tuple = WHITE  # the price rails
    body: tuple = IVORY  # the shelving
    frame: tuple = ALU  # of the window and the doors
    shirt: tuple | None = None  # the staff's, unless it is of the shop's colour
    headband: bool = False
    lit_ceiling: bool = True  # lamp panels in it, as seen from afar


class Shop:
    """The parts that every kind of shop has, cut to its room and in its colours."""

    def __init__(self, kind: Kind, style: Style):
        self.kind, self.style = kind, style
        self.width, self.depth, self.height = kind.size
        self.half = self.width / 2
        self.door = kind.door
        self.clerk_at = (kind.clerk[0], FLOOR, kind.clerk[1])

    def shade_at(self, x: float, z: float) -> float:
        """Light on the floor: less by the walls and round the foot of whatever stands on it."""
        near = min(x + self.half, self.half - x, z + self.depth)
        for x0, x1, z0, z1, _ in self.kind.fittings.values():
            near = min(near, math.hypot(max(x0 - x, 0.0, x - x1), max(z0 - z, 0.0, z - z1)))
        return 0.42 + 0.46 * smooth(near / 0.42)

    def floor(self, p: Paint) -> None:
        """Large tiles in a grid of grout, cut finer where a shadow falls across one."""
        def light(at):
            return self.shade_at(at[0], at[2])

        half, depth = self.half, self.depth
        p.y(FLOOR, -half, half, -depth, 0.0, GROUT, light=0.75)
        tile = 0.9
        for i in range(int(math.ceil(self.width / tile - 1e-6))):
            x0, x1 = -half + i * tile, min(-half + (i + 1) * tile, half)
            for j in range(int(math.ceil(depth / tile - 1e-6))):
                z0, z1 = max(-(j + 1) * tile, -depth), -j * tile
                if any(a <= x0 and x1 <= b and c <= z0 and z1 <= d for a, b, c, d, _ in self.kind.fittings.values()):
                    continue  # under a fitting
                shadowed = min(self.shade_at(x, z) for x in (x0, (x0 + x1) / 2, x1) for z in (z0, (z0 + z1) / 2, z1)) < 0.86
                cuts = 2 if shadowed else 1
                xs, zs = np.linspace(x0 + 0.007, x1 - 0.007, cuts + 1), np.linspace(z0 + 0.007, z1 - 0.007, cuts + 1)
                colour = self.style.tiles[0 if (i + j) % 2 else 1]
                for a, b in zip(xs, xs[1:]):
                    for c, d in zip(zs, zs[1:]):
                        p.y(FLOOR + 0.001, a, b, c, d, colour, light=light)

    def walls(self, p: Paint) -> None:
        """The three walls, with shade in the corners and a band of the shop's colour, and the ceiling."""
        half, depth, height, style = self.half, self.depth, self.height, self.style

        def light(base: float, a: float, b: float, along: int):
            def at(q):
                corner = min(q[along] - a, b - q[along])
                return (base * (0.66 + 0.34 * smooth(corner / 0.9)) * (0.7 + 0.3 * smooth(q[1] / 1.0))
                        * (0.86 + 0.14 * smooth((height - q[1]) / 0.35)))
            return at

        rows = (FLOOR, 0.5, 1.1, 2.45, height)
        zs = (-depth, -depth + 0.35, -depth + 1.0, -depth / 2, -1.2, -0.4, 0.0)
        xs = (-half, -half + 0.35, -half + 1.0, -half / 3, half / 3, half - 1.0, half - 0.35, half)
        for y0, y1 in zip(rows, rows[1:]):
            for z0, z1 in zip(zs, zs[1:]):
                p.x(-half, z0, z1, y0, y1, style.wall, RIGHT, light=light(0.98, -depth, 0.9, 2))
                p.x(half, z0, z1, y0, y1, style.wall, LEFT, light=light(0.92, -depth, 0.9, 2))
            for x0, x1 in zip(xs, xs[1:]):
                p.z(-depth, x0, x1, y0, y1, style.wall, light=light(1.04, -half, half, 0))
        low, high = style.band
        for y0, y1, colour, proud in ((low, high, style.accent, 0.008), (low + 0.095, low + 0.125, style.stripe, 0.012)):
            p.x(-half + proud, -depth, -0.13, y0, y1, colour, RIGHT, light=0.82)
            p.x(half - proud, -depth, -0.13, y0, y1, colour, LEFT, light=0.8)
            p.z(-depth + proud, -half, half, y0, y1, colour, light=0.9)

        def ceiling(q):
            edge = min(q[0] + half, half - q[0], q[2] + depth, -q[2] + 0.5)
            return 0.8 + 0.18 * smooth(edge / 1.3)

        for x0, x1 in zip(xs, xs[1:]):
            for z0, z1 in zip(zs, (*zs[1:-1], INNER_Z)):
                p.y(height, x0, x1, z0, z1, style.ceiling, DOWN, light=ceiling)

    def lamps(self, p: Paint, xs, zs, long: float = 0.75, wide: float = 0.19) -> None:
        """Lamp panels in the ceiling, `long` and `wide` from their middle."""
        for z in zs:
            for x in xs:
                p.y(self.height - 0.004, x - long, x + long, z - wide, z + wide, GREY, DOWN, light=0.66)
                p.y(self.height - 0.008, x - long + 0.07, x + long - 0.07, z - wide + 0.07, z + wide - 0.07, "panel", DOWN)

    def light_box(self, p: Paint, facing, at: float, a0: float, a1: float, y0: float, y1: float, back: float) -> None:
        """A box in the shop's colour, lit from inside, over a run of shelves, its front at `at` and `back` behind it."""
        accent, dark, glow = self.style.accent, self.style.dark, self.style.glow
        if facing is FRONT:
            p.z(at, a0, a1, y0, y1, glow)
            p.z(at + 0.004, a0 + 0.04, a1 - 0.04, y0 + 0.08, y1 - 0.11, "panel")
            p.y(y0, a0, a1, at - back, at, dark, DOWN, light=0.7)
            p.y(y1, a0, a1, at - back, at, dark, UP, light=0.7)
        else:
            way = -1 if facing is LEFT else 1
            p.x(at, a0, a1, y0, y1, glow, facing)
            p.x(at + 0.004 * way, a0 + 0.04, a1 - 0.04, y0 + 0.08, y1 - 0.11, "panel", facing)
            x0, x1 = sorted((at, at - back * way))
            p.y(y0, x0, x1, a0, a1, dark, DOWN, light=0.7)
            p.y(y1, x0, x1, a0, a1, dark, UP, light=0.7)
            for z, end in ((a0, BACK), (a1, FRONT)):
                p.z(z, x0, x1, y0, y1, accent, end)

    def run(self, p: Paint, facing, at: float, a0: float, a1: float, levels, top: float, deep: float, fill: Callable,
            ends: str = "both") -> None:
        """Shelves seen from one side: their front at `at`, from a0 to a1 along it, a board at each of `levels` and one
        at `top`, filled by `fill`(rack, level, from, to, height, room above). `ends` says which are closed: both, near
        (a0), far (a1) or none."""
        style, long = self.style, a1 - a0
        along = RIGHT if facing is FRONT else FRONT
        origin = (a0, 0.0, at) if facing is FRONT else (at, 0.0, a0)
        front, goods = Rack(p, origin, along, facing), Rack(p, np.array(origin) - facing * 0.03, along, facing)
        front.quad(0.0, long, FLOOR, levels[0], style.body)
        front.quad(0.0, long, FLOOR, FLOOR + 0.07, DARK, -0.002)
        for n, (h, high) in enumerate(zip(levels, (*levels[1:], top))):
            front.quad(0.0, long, h, high, style.body, deep - 0.02, light=under_shelf(h, high, 0.4, 0.85))
            front.flat(0.0, long, h, 0.0, deep, style.body, light=0.88)
            rail(front, 0.0, long, h, max(int(long / 0.55), 1), n, style.rail)
            fill(goods, n, 0.03, long - 0.03, h + 0.002, high - h - 0.05)
        front.quad(0.0, long, top - 0.04, top, style.rail, -0.004, light=0.95)
        front.flat(0.0, long, top, 0.0, deep, style.body)
        for a, way, name in ((0.0, -along, "near"), (long, along, "far")):
            if ends in ("both", name):
                front.face([(a, FLOOR, 0), (a, FLOOR, deep), (a, top, deep), (a, top, 0)], style.body, way)

    def gondola(self, p: Paint, name: str, levels, top: float, sides: tuple, cap: Callable) -> None:
        """A run of shelves for either side of a fitting in the middle of the floor, and one across the end towards the
        door."""
        x0, x1, z0, z1, _ = self.kind.fittings[name]
        middle, near = (x0 + x1) / 2, z1 - 0.3
        for facing, at, fill in ((LEFT, x0, sides[0]), (RIGHT, x1, sides[1])):
            self.run(p, facing, at, z0, near, levels, top, (x1 - x0) / 2, fill, "near")
        # the two halves meet in the middle, and the end stands before them
        self.run(p, FRONT, z1, x0, x1, levels, top, z1 - near, cap)
        p.z(near, x0, middle, FLOOR, top, self.style.body, BACK)

    def end_cap(self, p: Paint, x0: float, x1: float, z1: float, top: float, low: list, high: list) -> None:
        """The near end of a low gondola: a header in the shop's colour over two shelves of offers."""
        accent = self.style.accent
        back = z1 - END
        p.z(back, x0, x1, 0.17, top - 0.03, IVORY, FRONT, light=under_shelf(0.2, top, 0.55, 0.9))
        p.z(z1, x0, x1, FLOOR, 0.19, GREY)
        for x, way in ((x0, LEFT), (x1, RIGHT)):
            p.box(min(x, x - way[0] * 0.025), max(x, x - way[0] * 0.025), 0.19, top - 0.03, back, z1, IVORY, "fblrt")
        p.box(x0, x1, top - 0.24, top - 0.03, z1 - 0.03, z1, accent, "fblrtd")
        p.z(z1 + 0.003, x0 + 0.12, x1 - 0.12, top - 0.17, top - 0.11, WHITE)
        for n, (h, goods) in enumerate(((0.19, low), (0.66, high))):
            r = Rack(p, (x0 + 0.03, 0, z1 - 0.035), RIGHT, FRONT)
            stock(r, 0.02, x1 - x0 - 0.08, h + 0.012, goods)
            r.flat(0.0, x1 - x0 - 0.06, h + 0.012, -0.035, END - 0.035, IVORY, light=0.9)
            rail(Rack(p, (x0 + 0.03, 0, z1), RIGHT, FRONT), 0.0, x1 - x0 - 0.06, h + 0.012, 2, n)

    def counter(self, p: Paint, deep: float, till_z: tuple, front=None) -> None:
        """The counter with its tills; what is behind the staff is the shop's own affair. `front` is its colour."""
        x0, _, z0, z1, _ = self.kind.fittings["counter"]
        front, back = front or self.style.accent, x0 + deep
        p.x(x0 + 0.04, z0, z1, FLOOR, 0.13, DARK, LEFT)
        p.x(x0, z0, z1, 0.13, 0.98, front, LEFT, light=lambda q: 0.5 + 0.4 * smooth(q[1] / 0.9))
        p.x(x0 - 0.004, z0, z1, 0.75, 0.83, self.style.stripe, LEFT, light=0.85)
        for z, way in ((z0, BACK), (z1, FRONT)):
            p.z(z, x0, back, FLOOR, 0.98, front, way)
        p.x(back, z0, z1, FLOOR, 0.98, GREY, RIGHT)
        p.box(x0 - 0.06, back + 0.02, 0.98, 1.03, z0 - 0.04, z1 + 0.04, (246, 244, 236), "flrtdb")
        for z in till_z:
            till_machine(p, z, x0)

    def atm(self, p: Paint) -> None:
        x0, _, z0, z1, top = self.kind.fittings["atm"]
        face, x1 = x0 + 0.1, self.half - 0.02
        case = (214, 219, 222)
        p.box(face, x1, FLOOR, top, z0 + 0.04, z1 - 0.02, case, "fblrt")
        for z in (z0 + 0.04, z1 - 0.06):  # privacy wings
            p.box(x0, face, 0.9, 1.5, z, z + 0.04, (170, 196, 204), "fblt")
        p.x(face - 0.004, z0 + 0.1, z1 - 0.08, 1.5, 1.7, "teal", LEFT)
        p.x(face - 0.008, z0 + 0.18, z1 - 0.16, 1.57, 1.63, "panel", LEFT)
        p.x(face - 0.004, z0 + 0.14, z1 - 0.12, 1.1, 1.44, DARK, LEFT)
        p.x(face - 0.008, z0 + 0.18, z1 - 0.16, 1.14, 1.4, "screen", LEFT)
        p.face([(x0 + 0.02, 0.92, z0 + 0.14), (x0 + 0.02, 0.92, z1 - 0.12), (face, 1.04, z1 - 0.12),
                (face, 1.04, z0 + 0.14)], (90, 96, 106), (-0.7, 0.7, 0))
        p.box(x0 + 0.02, face, 0.86, 0.92, z0 + 0.14, z1 - 0.12, STEEL, "fbld")
        p.x(face - 0.004, z0 + 0.18, z0 + 0.34, 0.72, 0.76, DARK, LEFT)
        p.x(face - 0.004, z0 + 0.4, z0 + 0.52, 0.66, 0.74, "warm", LEFT)

    def baskets(self, p: Paint) -> None:
        """A stack of shopping baskets by the door."""
        x0, x1, z0, z1, _ = self.kind.fittings["baskets"]
        for k in range(5):
            y = FLOOR + 0.02 + k * 0.095
            colour = self.style.accent if k % 2 == 0 else (86, 96, 104)
            a0, a1, b0, b1 = x0 + 0.02, x1 - 0.02, z0 + 0.03, z1 - 0.03
            p.box(a0, a1, y, y + 0.08, b0, b1, colour, "fblr")
            p.box(a0 - 0.012, a1 + 0.012, y + 0.075, y + 0.1, b0 - 0.012, b1 + 0.012, colour, "fblr")
        p.box(x0 + 0.06, x1 - 0.06, 0.52, 0.545, (z0 + z1) / 2 - 0.02, (z0 + z1) / 2 + 0.02, DARK, "fblrt")

    def cords(self, p: Paint) -> None:
        """What the boards over the aisles hang from the ceiling by."""
        for _, x, y, z, yaw, wide, tall, *_ in self.kind.labels:
            if y < 2.3 or z < 0.3 - self.depth:
                continue
            u = np.array((math.cos(math.radians(yaw)), -math.sin(math.radians(yaw))))
            foot = y + tall / 2
            for k in (-0.4, 0.4):
                at, back = np.array((x, z)) + u * wide * k, (-0.004 * u[1], 0.004 * u[0])
                for way in (1, -1):
                    (x0, z0), (x1, z1) = at - u * 0.008 - np.array(back) * way, at + u * 0.008 - np.array(back) * way
                    p.face([(x0, foot, z0), (x1, foot, z1), (x1, self.height, z1), (x0, self.height, z0)], DARK,
                           np.array((u[1], 0.0, u[0])) * way)

    # -- the front

    @property
    def panes(self) -> tuple:
        """The fixed window on either side of the door."""
        return (-self.half, self.door[0]), (self.door[1], self.half)

    @property
    def mullions(self) -> list[float]:
        """The posts of the window, about 1.5 m apart, and beside the door."""
        out = []
        for a, b in self.panes:
            out += np.linspace(a + 0.03, b - 0.03, max(round((b - a) / 1.5), 1) + 1).tolist()
        return out

    def shopfront(self, p: Paint) -> None:
        """The frame of the window and doors, the lit header over them, and the mat inside."""
        half, door, style = self.half, self.door, self.style
        for x in self.mullions:
            p.box(x - 0.03, x + 0.03, FLOOR, DOOR_TOP, -0.105, -0.05, style.frame, "fblr")
        for a, b in self.panes:
            p.box(a, b, FLOOR, 0.14, -0.105, -0.05, (96, 104, 110), "fbt")
        p.box(-half, half, DOOR_TOP, RAIL_TOP, -0.105, -0.05, style.frame, "fd")
        p.z(-0.105, -half, half, DOOR_TOP, RAIL_TOP, style.frame, BACK)
        # the header: lit in the shop's colour, with a stripe; its soffit closes the slot up to the building's wall
        p.z(HEADER_Z, -half, half, RAIL_TOP, FRONT_HEIGHT + 0.02, style.glow)
        self.header(p)
        p.y(FRONT_HEIGHT, -half, half, HEADER_Z, 0.0, style.dark, DOWN, light=0.8)
        p.y(RAIL_TOP, -half, half, -0.05, HEADER_Z, style.frame, DOWN)
        for side, way in ((-half, RIGHT), (half, LEFT)):
            p.x(side, -0.13, 0.0, FLOOR, FRONT_HEIGHT, style.frame, way)
        p.z(INNER_Z, -half, half, RAIL_TOP - 0.05, self.height, style.wall, BACK, light=0.85)
        # the door's track and its sensor
        p.box(door[0] + 0.05, door[1] - 0.05, DOOR_TOP, 2.46, -0.15, -0.105, STEEL, "bdlr")
        middle = sum(door) / 2
        p.box(middle - 0.09, middle + 0.09, 2.36, 2.41, -0.17, -0.15, DARK, "bdlr")
        # the mat inside the door
        p.y(FLOOR + 0.004, door[0] + 0.02, door[1] - 0.02, -1.05, -0.18, style.dark, light=0.55)
        p.y(FLOOR + 0.006, door[0] + 0.1, door[1] - 0.1, -0.97, -0.26, (62, 72, 78), light=0.8)
        # the band over the window on the inside, as round the other walls
        p.z(INNER_Z - 0.004, -half, half, 2.52, 2.68, style.accent, BACK, light=0.85)
        p.z(INNER_Z - 0.008, -half, half, 2.585, 2.615, style.stripe, BACK, light=0.85)

    def header(self, p: Paint) -> None:
        """The stripes on the lit header."""
        for y0, y1 in ((2.66, 2.8), (2.55, 2.59)):
            p.z(HEADER_Z + 0.004, -self.half, self.half, y0, y1, "panel")

    def window(self, p: Paint) -> None:
        """The fixed panes, with a faint slant of reflected sky."""
        for a, b in self.panes:
            p.face([(a, 0.14, GLASS_Z), (b, 0.14, GLASS_Z), (b, DOOR_TOP, GLASS_Z), (a, DOOR_TOP, GLASS_Z)],
                   (206, 232, 238), FRONT, light=1.0, into="glass")
            x = a + (b - a) * 0.3
            for x0, wide in ((x, 0.34), (x + 0.48, 0.12)):
                lean = min(0.9, b - x0 - wide - 0.02)
                if lean < 0.3:
                    continue
                p.face([(x0, 0.14, GLASS_Z + 0.002), (x0 + wide, 0.14, GLASS_Z + 0.002),
                        (x0 + wide + lean, DOOR_TOP, GLASS_Z + 0.002), (x0 + lean, DOOR_TOP, GLASS_Z + 0.002)],
                       WHITE, FRONT, light=1.0, into="glass")

    def leaf(self, x0: float, x1: float, meeting: float, materials: dict, name: str) -> None:
        """One sliding leaf at its closed place; `meeting` is the edge where it meets the other."""
        p, frame = Paint(), self.style.frame
        y0, y1, z0, z1 = FLOOR + 0.012, DOOR_TOP, DOOR_Z - 0.012, DOOR_Z + 0.012
        x0, x1 = x0 + 0.004, x1 - 0.004
        for a, b, low, high in ((x0, x0 + 0.05, y0, y1), (x1 - 0.05, x1, y0, y1), (x0 + 0.05, x1 - 0.05, y0, y0 + 0.12),
                                (x0 + 0.05, x1 - 0.05, y1 - 0.06, y1)):
            p.box(a, b, low, high, z0, z1, frame, "fblr")
        for z, way in ((z1, FRONT), (z0, BACK)):
            step = 0.001 * way[2]
            self.door_band(p, z + step, way, x0 + 0.05, x1 - 0.05)
            hand = x1 - 0.16 if meeting > (x0 + x1) / 2 else x0 + 0.07
            p.z(z + step, hand, hand + 0.09, 1.17, 1.29, DARK, way)
            p.z(z + step * 2, hand + 0.02, hand + 0.07, 1.2, 1.26, "screen", way)
        p.z(DOOR_Z, x0 + 0.05, x1 - 0.05, y0 + 0.12, y1 - 0.06, (206, 232, 238), light=1.0, into="glass")
        p.object(name, materials)

    def door_band(self, p: Paint, z: float, way, x0: float, x1: float) -> None:
        """What is across the glass of a leaf, on the side towards `way`, so that nobody walks into it."""
        p.z(z, x0, x1, 1.0, 1.1, self.style.accent, way, light=0.95)
        p.z(z + 0.001 * way[2], x0, x1, 1.035, 1.055, self.style.stripe, way, light=1.0)

    # -- the staff

    def clerk(self, materials: dict) -> None:
        """A person in the shop's colour, built of the parts of people.py, facing +Z with the feet at the origin."""
        d = CROWD
        shirt, collar, trousers = linear(self.style.shirt or self.style.accent), linear((244, 244, 240)), linear((44, 48, 60))
        skin, hair = linear((230, 186, 158)), linear((40, 28, 24))
        body = Mesh(colors=True)
        _pelvis(body, d, trousers)
        torso = _body(body, d.torso, [(.895, .160, .110, .112), (1.04, .148, .100, .100), (1.17, .164, .110, .106),
                                      (1.28, .188, .120, .114), (1.375, .204, .104, .110), (1.425, .176, .086, .098),
                                      (1.462, .064, .056, .062)], shirt, square=2.8)
        _strip(body, torso, [(1.36, -.012, .012), (1.425, -.050, .050), (1.458, -.038, .038)], collar, .008)
        _strip(body, torso, [(y, -.006, .006) for y in (.94, 1.04, 1.17, 1.28, 1.36)], linear(self.style.dark), .007)
        _strip(body, torso, [(y, .050, .122) for y in (1.25, 1.292)], collar, .012)
        head = Mesh(colors=True)
        _head(head, d, skin, (40, 28, 24), lip=(188, 96, 92))
        _hair(head, d, hair, ((0, 1.636), (32, 1.628), (80, 1.56), (125, 1.49), (180, 1.45)), volume=.022, sweep=.3)
        if self.style.headband:
            _towel(head)
        head.pos = [(x * 1.1, 1.44 + (y - 1.452) * 1.1, z * 1.1) for x, y, z in head.pos]  # as big as the crowd's
        arm = _arm(d, shirt, collar, skin)
        # the arms reach a little forward, towards the counter
        s, c = math.sin(-0.3), math.cos(-0.3)
        arm.pos = [(x, 1.39 + (y - 1.39) * c - z * s, (y - 1.39) * s + z * c) for x, y, z in arm.pos]
        leg = _leg(d, trousers)
        _shoe(leg, d, linear((40, 34, 32)), linear((30, 28, 28)))
        whole = Mesh(colors=True)
        for part, mirror in ((body, False), (head, False), (arm, False), (arm, True), (leg, False), (leg, True)):
            start = 0
            for n in part.sizes:
                pts, col = part.pos[start:start + n], part.col[start:start + n]
                start += n
                if mirror:
                    pts, col = [(-x, y, z) for x, y, z in pts[::-1]], col[::-1]
                light = 0.66 + 0.34 * max(float(normal(pts) @ (0.25, 0.66, 0.7)), 0.0)
                whole.pos += pts
                whole.sizes.append(n)
                whole.col += [tuple(np.array(one) * light) for one in col]
        node = whole.object(f"{self.kind.id}_clerk", materials["paint"])
        # behind the counter, facing the customer
        x, y, z = self.clerk_at
        node.location, node.rotation_euler = (x, -z, y), (0.0, 0.0, -math.pi / 2)

    # -- the shop's own

    def furnish(self, p: Paint) -> None:
        """What stands in the room."""
        raise NotImplementedError

    def furnish_far(self, p: Paint) -> None:
        """The same in a few boxes and stripes, as seen from 45 m on."""
        raise NotImplementedError

    def far(self, materials: dict) -> None:
        """A stand-in of the same shop in a few hundred triangles: the lit room, its colours and its front."""
        p, half, depth, style = Paint(), self.half, self.depth, self.style
        p.y(FLOOR + 0.001, -half, half, -depth, 0.0, style.tiles[0], light=0.86)
        p.y(self.height, -half, half, -depth, INNER_Z, style.ceiling, DOWN, light=0.92)
        p.z(-depth, -half, half, FLOOR, self.height, style.wall, light=0.92)
        p.x(-half, -depth, 0.0, FLOOR, self.height, style.wall, RIGHT, light=0.88)
        p.x(half, -depth, 0.0, FLOOR, self.height, style.wall, LEFT, light=0.84)
        p.z(-depth + 0.02, -half, half, *style.band, style.accent, light=0.9)
        p.x(-half + 0.02, -depth, -0.13, *style.band, style.accent, RIGHT, light=0.82)
        p.x(half - 0.02, -depth, -0.13, *style.band, style.accent, LEFT, light=0.8)
        for z in (-depth * 0.15, -depth * 0.48, -depth * 0.81) if style.lit_ceiling else ():
            p.y(self.height - 0.01, 0.6 - half, half - 0.7, z - 0.14, z + 0.14, "panel", DOWN)
        self.furnish_far(p)
        # the member of staff
        x, _, z = self.clerk_at
        p.box(x - 0.1, x + 0.1, 0.9, 1.45, z - 0.2, z + 0.2, style.shirt or style.accent, "flbt")
        p.box(x - 0.1, x + 0.1, 1.5, 1.74, z - 0.11, z + 0.11, (214, 170, 144), "flbt")
        # the front
        for x in (*self.mullions, sum(self.door) / 2):
            p.z(-0.05, x - 0.035, x + 0.035, FLOOR, DOOR_TOP, style.frame)
        for a, b in self.panes:
            p.z(-0.05, a, b, FLOOR, 0.14, (96, 104, 110))
        p.z(-0.05, -half, half, DOOR_TOP, RAIL_TOP, style.frame)
        p.z(HEADER_Z, -half, half, RAIL_TOP, FRONT_HEIGHT + 0.02, style.glow)
        self.header(p)
        for a, b in ((self.door[0], sum(self.door) / 2), (sum(self.door) / 2, self.door[1])):
            self.door_band(p, -0.045, FRONT, a, b)
        p.object(f"{self.kind.id}_far", materials)

    def far_run(self, p: Paint, facing, at: float, a0: float, a1: float, levels, colours: list) -> None:
        """A run of shelves from afar: a strip or two of colour on each."""
        for n, y in enumerate(levels):
            half = (a0 + a1) / 2
            for k, (b0, b1) in enumerate(((a0, half), (half, a1))):
                colour = colours[(n * 3 + k * 2) % len(colours)]
                if facing is FRONT:
                    p.z(at + 0.01, b0 + 0.03, b1 - 0.03, y, y + 0.26, colour)
                else:
                    p.x(at + 0.01 * facing[0], b0 + 0.03, b1 - 0.03, y, y + 0.26, colour, facing)

    def build(self, materials: dict) -> None:
        """All the nodes of docs/stores.md for this kind."""
        name = self.kind.id
        room = Paint()
        self.floor(room)
        self.walls(room)
        self.furnish(room)
        self.cords(room)
        self.shopfront(room)
        room.object(name, materials)
        window = Paint()
        self.window(window)
        window.object(f"{name}_glass", materials)
        middle = sum(self.door) / 2
        self.leaf(self.door[0], middle, middle, materials, f"{name}_door_l")
        self.leaf(middle, self.door[1], middle, materials, f"{name}_door_r")
        self.clerk(materials)
        self.far(materials)
