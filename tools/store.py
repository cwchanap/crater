"""store.glb: the one shop every convenience store shares (docs/stores.md), in its local frame: +X right of someone
looking in, the front at z 0, the room at negative z. The layout comes from stores.py.

The game draws it unlit, so the light is painted into the vertex colours: tops bright, sides darker, everything a
little darker towards the floor, soft shade under shelves, round the fittings and in the corners. Every face is turned
towards where it is seen from and nothing is seen from behind, so only what can be seen is modelled."""
import math
from pathlib import Path

import numpy as np

from meshes import Mesh, export_glb, linear, material, reset_scene
from models import _join
from people import CROWD, _arm, _body, _hair, _head, _leg, _pelvis, _shoe, _strip
from stores import DEPTH, DOOR, FITTINGS, FLOOR, FRONT_HEIGHT, HEIGHT, WIDTH

UP, DOWN, LEFT, RIGHT = np.array((0, 1, 0)), np.array((0, -1, 0)), np.array((-1, 0, 0)), np.array((1, 0, 0))
FRONT, BACK = np.array((0, 0, 1)), np.array((0, 0, -1))  # FRONT looks out to the street
HALF = WIDTH / 2

TEAL, TEAL_DARK = (15, 143, 140), (10, 104, 104)
WHITE, IVORY, WALL = (246, 246, 242), (232, 231, 224), (233, 231, 222)
STEEL, ALU, GREY, DARK = (150, 157, 164), (196, 201, 204), (205, 206, 202), (46, 50, 56)
TILE, GROUT = (216, 213, 203), (160, 157, 148)
# what shines, by material glow_<name>: the game takes this colour from the material's emission and multiplies it with
# the painted light
GLOWS = {"panel": (255, 253, 243), "fridge": (226, 240, 248), "teal": (20, 158, 153), "warm": (255, 172, 82),
         "screen": (102, 180, 255)}

# the inner face of the front, and the planes of the header, of the fixed window and of the sliding doors behind it
INNER_Z, HEADER_Z, GLASS_Z, DOOR_Z = -0.12, -0.04, -0.075, -0.122
DOOR_TOP, RAIL_TOP = 2.34, 2.5
PANES = ((-HALF, DOOR[0]), (DOOR[1], HALF))
MULLIONS = (-HALF + 0.03, -2.9, -1.3, DOOR[0] - 0.03, DOOR[1] + 0.03, 3.3, HALF - 0.03)
# m: how deep the shelves at the near end of a gondola are
END = 0.17
# where the member of staff stands: (x, y, z)
CLERK = (3.88, FLOOR, -3.0)
# the posters in the window: (x, y, size, ground, band, picture)
WINDOW_POSTERS = ((3.92, 1.6, 0.8, (246, 236, 208), (196, 62, 52), "onigiri"),
                  (-2.1, 1.82, 0.66, (32, 150, 146), (44, 52, 60), "coffee"))


def _smooth(t: float) -> float:
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def _normal(pts) -> np.ndarray:
    """The unit normal of a polygon by Newell's method."""
    p = np.asarray(pts, float)
    q = np.roll(p, -1, axis=0)
    n = np.array([((p[:, i] - q[:, i]) * (p[:, j] + q[:, j])).sum() for i, j in ((1, 2), (2, 0), (0, 1))])
    return n / (np.linalg.norm(n) or 1.0)


def _daylight(p, n) -> float:
    """How much of the shop's light a face at p that looks along n gets."""
    if n[1] > 0.7:
        return 1.0
    if n[1] < -0.7:
        return 0.42
    side = 0.6 if abs(n[0]) > 0.7 else 0.9 if n[2] > 0 else 0.74
    return side * (0.68 + 0.32 * _smooth(p[1] / 1.1))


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
        n = _normal(pts)
        if np.dot(n, facing) < 0:
            pts, n = pts[::-1], -n
        mesh = self.mesh(into or (f"glow_{glow}" if glow else "paint"))
        base = np.ones(3) if glow else np.array(linear(rgb))
        mesh.pos += pts
        mesh.sizes.append(len(pts))
        for p in pts:
            f = light(p) if callable(light) else light if light is not None else 1.0 if glow else _daylight(p, n)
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


def _materials() -> dict:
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


def rail(rack: Rack, a0: float, a1: float, h: float, blocks: int, seed: int = 0) -> None:
    """The price rail along the front edge of a shelf at height `h`, with a tag under each block of goods."""
    rack.quad(a0, a1, h - 0.045, h, WHITE, -0.004, light=0.9)
    share = (a1 - a0) / blocks
    for k in range(blocks):
        a = a0 + (k + 0.5) * share
        colour = ((250, 214, 60), (240, 240, 236), (240, 214, 60), (226, 70, 60))[(k * 3 + seed) % 4]
        rack.quad(a - 0.055, a + 0.055, h - 0.04, h - 0.008, colour, -0.006, light=0.95)
        rack.quad(a - 0.03, a + 0.035, h - 0.029, h - 0.019, DARK, -0.008)


def under_shelf(low: float, high: float, dim: float = 0.46, lit: float = 0.92):
    """Light for the back of a shelf from `low` to `high`: shaded under the one above."""
    return lambda p: lit + (dim - lit) * _smooth((p[1] - low) / (high - low))


# ---- the room

def _shade_at(x: float, z: float) -> float:
    """Light on the floor: less by the walls and round the foot of whatever stands on it."""
    near = min(x + HALF, HALF - x, z + DEPTH)
    for x0, x1, z0, z1, _ in FITTINGS.values():
        near = min(near, math.hypot(max(x0 - x, 0.0, x - x1), max(z0 - z, 0.0, z - z1)))
    return 0.42 + 0.46 * _smooth(near / 0.42)


def _floor(p: Paint) -> None:
    """Large tiles in a grid of grout, cut finer where a shadow falls across one."""
    def light(at):
        return _shade_at(at[0], at[2])

    p.y(FLOOR, -HALF, HALF, -DEPTH, 0.0, GROUT, light=0.75)
    tile = 0.9
    for i in range(int(math.ceil(WIDTH / tile))):
        x0, x1 = -HALF + i * tile, min(-HALF + (i + 1) * tile, HALF)
        for j in range(int(math.ceil(DEPTH / tile))):
            z0, z1 = max(-(j + 1) * tile, -DEPTH), -j * tile
            if any(a <= x0 and x1 <= b and c <= z0 and z1 <= d for a, b, c, d, _ in FITTINGS.values()):
                continue  # under a fitting
            shadowed = min(_shade_at(x, z) for x in (x0, (x0 + x1) / 2, x1) for z in (z0, (z0 + z1) / 2, z1)) < 0.86
            cuts = 2 if shadowed else 1
            xs, zs = np.linspace(x0 + 0.007, x1 - 0.007, cuts + 1), np.linspace(z0 + 0.007, z1 - 0.007, cuts + 1)
            colour = TILE if (i + j) % 2 else (210, 207, 197)
            for a, b in zip(xs, xs[1:]):
                for c, d in zip(zs, zs[1:]):
                    p.y(FLOOR + 0.001, a, b, c, d, colour, light=light)


def _walls(p: Paint) -> None:
    """The three walls and the ceiling, with shade in the corners, and the lamps."""
    def light(base: float, a: float, b: float, along: int):
        def at(q):
            corner = min(q[along] - a, b - q[along])
            return (base * (0.66 + 0.34 * _smooth(corner / 0.9)) * (0.7 + 0.3 * _smooth(q[1] / 1.0))
                    * (0.86 + 0.14 * _smooth((HEIGHT - q[1]) / 0.35)))
        return at

    rows = (FLOOR, 0.5, 1.1, 2.45, HEIGHT)
    zs = (-DEPTH, -DEPTH + 0.35, -DEPTH + 1.0, -3.7, -1.2, -0.4, 0.0)
    xs = (-HALF, -HALF + 0.35, -HALF + 1.0, -1.0, 2.0, HALF - 1.0, HALF - 0.35, HALF)
    for y0, y1 in zip(rows, rows[1:]):
        for z0, z1 in zip(zs, zs[1:]):
            p.x(-HALF, z0, z1, y0, y1, WALL, RIGHT, light=light(0.98, -DEPTH, 0.9, 2))
            p.x(HALF, z0, z1, y0, y1, WALL, LEFT, light=light(0.92, -DEPTH, 0.9, 2))
        for x0, x1 in zip(xs, xs[1:]):
            p.z(-DEPTH, x0, x1, y0, y1, WALL, light=light(1.04, -HALF, HALF, 0))
    # the teal band round the top of the walls, with its white line
    for y0, y1, colour, proud in ((2.46, 2.68, TEAL, 0.008), (2.555, 2.585, WHITE, 0.012)):
        p.x(-HALF + proud, -DEPTH, -0.13, y0, y1, colour, RIGHT, light=0.82)
        p.x(HALF - proud, -DEPTH, -0.13, y0, y1, colour, LEFT, light=0.8)
        p.z(-DEPTH + proud, -HALF, HALF, y0, y1, colour, light=0.9)

    def ceiling(q):
        edge = min(q[0] + HALF, HALF - q[0], q[2] + DEPTH, -q[2] + 0.5)
        return 0.8 + 0.18 * _smooth(edge / 1.3)

    for x0, x1 in zip(xs, xs[1:]):
        for z0, z1 in zip(zs, (*zs[1:-1], INNER_Z)):
            p.y(HEIGHT, x0, x1, z0, z1, (242, 242, 236), DOWN, light=ceiling)
    for z in (-1.15, -3.6, -6.05):
        for x in (-3.2, -1.1, 1.0, 3.1):
            p.y(HEIGHT - 0.004, x - 0.75, x + 0.75, z - 0.19, z + 0.19, GREY, DOWN, light=0.66)
            p.y(HEIGHT - 0.008, x - 0.68, x + 0.68, z - 0.12, z + 0.12, "panel", DOWN)
    # an air conditioner between the lamps
    p.y(HEIGHT - 0.006, 1.6, 2.4, -2.8, -2.0, IVORY, DOWN, light=0.85)
    for z in (-2.66, -2.54, -2.42, -2.3, -2.18):
        p.y(HEIGHT - 0.01, 1.7, 2.3, z - 0.02, z + 0.02, STEEL, DOWN, light=0.6)


def _light_box(p: Paint, facing, at: float, a0: float, a1: float, y0: float, y1: float, back: float) -> None:
    """A teal box lit from inside over a run of shelves, its front at `at` and `back` behind it."""
    if facing is FRONT:
        p.z(at, a0, a1, y0, y1, "teal")
        p.z(at + 0.004, a0 + 0.04, a1 - 0.04, y0 + 0.08, y1 - 0.11, "panel")
        p.y(y0, a0, a1, at - back, at, TEAL_DARK, DOWN, light=0.7)
        p.y(y1, a0, a1, at - back, at, TEAL_DARK, UP, light=0.7)
    else:
        way = -1 if facing is LEFT else 1
        p.x(at, a0, a1, y0, y1, "teal", facing)
        p.x(at + 0.004 * way, a0 + 0.04, a1 - 0.04, y0 + 0.08, y1 - 0.11, "panel", facing)
        x0, x1 = sorted((at, at - back * way))
        p.y(y0, x0, x1, a0, a1, TEAL_DARK, DOWN, light=0.7)
        p.y(y1, x0, x1, a0, a1, TEAL_DARK, UP, light=0.7)
        for z, end in ((a0, BACK), (a1, FRONT)):
            p.z(z, x0, x1, y0, y1, TEAL, end)


# where the drinks' colours come from: src/goods.ts
GREEN_TEA, BARLEY, WATER, COLA = (127, 174, 61), (168, 106, 44), (168, 214, 236), (92, 38, 26)
ORANGE, SPORT, LEMON, BERRY = (240, 150, 44), (206, 228, 240), (240, 208, 70), (168, 60, 96)


def _fridges(p: Paint) -> None:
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
    _light_box(p, FRONT, front + 0.02, x0, x1, 2.22, 2.46, 0.5)


def _chilled_case(p: Paint) -> None:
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
    _light_box(p, RIGHT, -3.86, z0, z1, 2.0, 2.28, 0.64)
    p.y(1.995, wall, -3.9, z0, z1, "panel", DOWN, light=0.75)
    outline = [(wall, FLOOR), (front, FLOOR), (front, 0.55), (-3.98, 1.4), (-3.9, 2.28), (wall, 2.28)]
    for z, way, inward in ((z0, BACK, 0.02), (z1, FRONT, -0.02)):
        p.face([(x, y, z) for x, y in outline], IVORY, way)
        p.face([(x, y, z + inward) for x, y in outline], IVORY, -way, light=0.8)
        p.face([(wall, 0.25, z), (front, 0.25, z), (front, 0.33, z), (wall, 0.33, z)] if way is FRONT else
               [(wall, 0.25, z - 0.001), (front, 0.25, z - 0.001), (front, 0.33, z - 0.001), (wall, 0.33, z - 0.001)],
               TEAL, way)


def _gondolas(p: Paint) -> None:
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
        _end_cap(p, x0, x1, z1, top, *ends[name])


def _end_cap(p: Paint, x0: float, x1: float, z1: float, top: float, low: list, high: list) -> None:
    """The near end of a gondola: a teal header over two shelves of offers."""
    back = z1 - END
    p.z(back, x0, x1, 0.17, top - 0.03, IVORY, FRONT, light=under_shelf(0.2, top, 0.55, 0.9))
    p.z(z1, x0, x1, FLOOR, 0.19, GREY)
    for x, way in ((x0, LEFT), (x1, RIGHT)):
        p.box(min(x, x - way[0] * 0.025), max(x, x - way[0] * 0.025), 0.19, top - 0.03, back, z1, IVORY, "fblrt")
    p.box(x0, x1, top - 0.24, top - 0.03, z1 - 0.03, z1, TEAL, "fblrtd")
    p.z(z1 + 0.003, x0 + 0.12, x1 - 0.12, top - 0.17, top - 0.11, WHITE)
    for n, (h, products) in enumerate(((0.19, low), (0.66, high))):
        r = Rack(p, (x0 + 0.03, 0, z1 - 0.035), RIGHT, FRONT)
        stock(r, 0.02, x1 - x0 - 0.08, h + 0.012, products)
        r.flat(0.0, x1 - x0 - 0.06, h + 0.012, -0.035, END - 0.035, IVORY, light=0.9)
        rail(Rack(p, (x0 + 0.03, 0, z1), RIGHT, FRONT), 0.0, x1 - x0 - 0.06, h + 0.012, 2, n)


def _magazines(p: Paint) -> None:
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


def _till_machine(p: Paint, z: float) -> None:
    """The register: a drawer, the staff's screen and a small one for the customer, and the card reader."""
    p.box(3.04, 3.44, 1.03, 1.13, z - 0.2, z + 0.2, DARK)
    p.box(3.2, 3.25, 1.13, 1.27, z - 0.03, z + 0.03, DARK, "fblr")
    p.box(3.2, 3.27, 1.24, 1.47, z - 0.17, z + 0.17, DARK)
    p.x(3.272, z - 0.15, z + 0.15, 1.26, 1.45, "screen", RIGHT)
    p.x(3.198, z - 0.1, z + 0.1, 1.31, 1.4, "screen", LEFT)
    p.box(2.95, 3.07, 1.03, 1.1, z + 0.27, z + 0.39, (60, 66, 74))
    p.y(1.102, 2.97, 3.05, z + 0.29, z + 0.33, "screen")
    p.box(2.92, 3.16, 1.03, 1.045, z - 0.52, z - 0.3, (60, 120, 190))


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


def _counter(p: Paint) -> None:
    """The counter in the shop's teal, what stands on it, and what is behind the staff."""
    x0, _, z0, z1, _ = FITTINGS["counter"]
    front = x0 + 0.5
    p.x(x0 + 0.04, z0, z1, FLOOR, 0.13, DARK, LEFT)
    p.x(x0, z0, z1, 0.13, 0.98, TEAL, LEFT, light=lambda q: 0.5 + 0.4 * _smooth(q[1] / 0.9))
    p.x(x0 - 0.004, z0, z1, 0.75, 0.83, WHITE, LEFT, light=0.85)
    for k in range(1, 4):
        z = z0 + k * (z1 - z0) / 4
        p.x(x0 - 0.006, z - 0.008, z + 0.008, 0.13, 0.98, TEAL_DARK, LEFT)
    p.z(z1, x0, front, FLOOR, 0.98, TEAL, FRONT)
    p.x(front, z0, z1, FLOOR, 0.98, GREY, RIGHT)
    p.box(x0 - 0.06, front + 0.02, 0.98, 1.03, z0, z1 + 0.04, (246, 244, 236), "flrtdb")
    # the tall things stand at the far end, so that nothing hides the staff from someone coming in at the door
    _coffee(p, -5.3)
    _bun_steamer(p, -5.0, -4.4)
    _hot_food(p, -4.3, -3.55)
    _till_machine(p, -3.0)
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
    _light_box(p, LEFT, wall - 0.03, z0, -2.0, 2.18, 2.45, 0.34)


def _staff_room(p: Paint) -> None:
    """The back room that fills the corner: its door, and two ovens on a shelf behind the counter."""
    x0, x1, _, z1, _ = FITTINGS["staff_room"]
    wall = lambda q: 0.8 * (0.66 + 0.34 * _smooth(q[1] / 1.0))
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


def _atm(p: Paint) -> None:
    x0, _, z0, z1, top = FITTINGS["atm"]
    face, x1 = x0 + 0.1, HALF - 0.02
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


def _baskets_and_bins(p: Paint) -> None:
    x0, x1, z0, z1, _ = FITTINGS["baskets"]
    for k in range(5):
        y = FLOOR + 0.02 + k * 0.095
        colour = TEAL if k % 2 == 0 else (86, 96, 104)
        a0, a1, b0, b1 = x0 + 0.02, x1 - 0.02, z0 + 0.03, z1 - 0.03
        p.box(a0, a1, y, y + 0.08, b0, b1, colour, "fblr")
        p.box(a0 - 0.012, a1 + 0.012, y + 0.075, y + 0.1, b0 - 0.012, b1 + 0.012, colour, "fblr")
    p.box(x0 + 0.06, x1 - 0.06, 0.52, 0.545, (z0 + z1) / 2 - 0.02, (z0 + z1) / 2 + 0.02, DARK, "fblrt")
    x0, x1, z0, z1, top = FITTINGS["bins"]
    middle = (z0 + z1) / 2
    for a, b, colour in ((z0 + 0.01, middle - 0.01, (60, 120, 190)), (middle + 0.01, z1 - 0.01, (90, 150, 80))):
        p.box(-HALF + 0.03, x1 - 0.03, FLOOR, top - 0.06, a, b, IVORY, "frbt")
        p.box(-HALF + 0.03, x1 - 0.02, top - 0.06, top, a, b, colour, "frbt")
        c = (a + b) / 2
        p.face([(x1 - 0.026, 0.72 + 0.07 * math.sin(t), c + 0.07 * math.cos(t))
                for t in np.linspace(0, 2 * math.pi, 7)[:-1]], DARK, RIGHT, light=0.4)


def _poster(p: Paint, at, facing, along, size: float, ground, band, what: str) -> None:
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


def _shopfront(p: Paint) -> None:
    """The frame of the window and doors, the lit header over them, and what stands or hangs just inside."""
    for x in MULLIONS:
        p.box(x - 0.03, x + 0.03, FLOOR, DOOR_TOP, -0.105, -0.05, ALU, "fblr")
    for a, b in PANES:
        p.box(a, b, FLOOR, 0.14, -0.105, -0.05, (96, 104, 110), "fbt")
    p.box(-HALF, HALF, DOOR_TOP, RAIL_TOP, -0.105, -0.05, ALU, "fd")
    p.z(-0.105, -HALF, HALF, DOOR_TOP, RAIL_TOP, ALU, BACK)
    # the header: teal, lit, with a white stripe; its soffit closes the slot up to the building's wall
    p.z(HEADER_Z, -HALF, HALF, RAIL_TOP, FRONT_HEIGHT + 0.02, "teal")
    p.z(HEADER_Z + 0.004, -HALF, HALF, 2.66, 2.8, "panel")
    p.z(HEADER_Z + 0.004, -HALF, HALF, 2.55, 2.59, "panel")
    p.y(FRONT_HEIGHT, -HALF, HALF, HEADER_Z, 0.0, TEAL_DARK, DOWN, light=0.8)
    p.y(RAIL_TOP, -HALF, HALF, -0.05, HEADER_Z, ALU, DOWN)
    for side, way in ((-HALF, RIGHT), (HALF, LEFT)):
        p.x(side, -0.13, 0.0, FLOOR, FRONT_HEIGHT, ALU, way)
    p.z(INNER_Z, -HALF, HALF, RAIL_TOP - 0.05, HEIGHT, IVORY, BACK, light=0.85)
    # the door's track and its sensor
    p.box(DOOR[0] + 0.05, DOOR[1] - 0.05, DOOR_TOP, 2.46, -0.15, -0.105, STEEL, "bdlr")
    middle = sum(DOOR) / 2
    p.box(middle - 0.09, middle + 0.09, 2.36, 2.41, -0.17, -0.15, DARK, "bdlr")
    # the mat inside the door
    p.y(FLOOR + 0.004, DOOR[0] + 0.02, DOOR[1] - 0.02, -1.05, -0.18, TEAL_DARK, light=0.55)
    p.y(FLOOR + 0.006, DOOR[0] + 0.1, DOOR[1] - 0.1, -0.97, -0.26, (62, 72, 78), light=0.8)
    # a teal band over the window on the inside, as round the other walls
    p.z(INNER_Z - 0.004, -HALF, HALF, 2.52, 2.68, TEAL, BACK, light=0.85)
    p.z(INNER_Z - 0.008, -HALF, HALF, 2.585, 2.615, WHITE, BACK, light=0.85)
    # posters in the window to the street, hung above what is to be seen behind, and on the walls
    for x, y, size, ground, band, what in WINDOW_POSTERS:
        _poster(p, (x, y, -0.09), FRONT, RIGHT, size, ground, band, what)
        p.z(-0.094, x - size / 2, x + size / 2, y - 0.66 * size, y + 0.66 * size, IVORY, BACK, light=0.8)
    _poster(p, (HALF - 0.012, 1.68, -1.4), LEFT, FRONT, 0.8, (246, 226, 190), (196, 62, 52), "bento")
    _poster(p, (-HALF + 0.012, 1.68, -0.98), RIGHT, BACK, 0.8, (178, 214, 236), (56, 108, 178), "icecream")


def _window(p: Paint) -> None:
    """The fixed panes, with a faint slant of reflected sky."""
    for a, b in PANES:
        p.face([(a, 0.14, GLASS_Z), (b, 0.14, GLASS_Z), (b, DOOR_TOP, GLASS_Z), (a, DOOR_TOP, GLASS_Z)],
               (206, 232, 238), FRONT, light=1.0, into="glass")
        x = a + (b - a) * 0.3
        for x0, wide in ((x, 0.34), (x + 0.48, 0.12)):
            p.face([(x0, 0.14, GLASS_Z + 0.002), (x0 + wide, 0.14, GLASS_Z + 0.002),
                    (x0 + wide + 0.9, DOOR_TOP, GLASS_Z + 0.002), (x0 + 0.9, DOOR_TOP, GLASS_Z + 0.002)],
                   WHITE, FRONT, light=1.0, into="glass")


def _door(x0: float, x1: float, meeting: float, materials: dict, name: str) -> None:
    """One sliding leaf at its closed place; `meeting` is the edge where it meets the other."""
    p = Paint()
    y0, y1, z0, z1 = FLOOR + 0.012, DOOR_TOP, DOOR_Z - 0.012, DOOR_Z + 0.012
    x0, x1 = x0 + 0.004, x1 - 0.004
    for a, b, low, high in ((x0, x0 + 0.05, y0, y1), (x1 - 0.05, x1, y0, y1), (x0 + 0.05, x1 - 0.05, y0, y0 + 0.12),
                            (x0 + 0.05, x1 - 0.05, y1 - 0.06, y1)):
        p.box(a, b, low, high, z0, z1, ALU, "fblr")
    for z, way in ((z1, FRONT), (z0, BACK)):
        step = 0.001 * way[2]
        p.z(z + step, x0 + 0.05, x1 - 0.05, 1.0, 1.1, TEAL, way, light=0.95)
        p.z(z + step * 2, x0 + 0.05, x1 - 0.05, 1.035, 1.055, WHITE, way, light=1.0)
        hand = x1 - 0.16 if meeting > (x0 + x1) / 2 else x0 + 0.07
        p.z(z + step, hand, hand + 0.09, 1.17, 1.29, DARK, way)
        p.z(z + step * 2, hand + 0.02, hand + 0.07, 1.2, 1.26, "screen", way)
    p.z(DOOR_Z, x0 + 0.05, x1 - 0.05, y0 + 0.12, y1 - 0.06, (206, 232, 238), light=1.0, into="glass")
    p.object(name, materials)


# ---- the clerk

def _clerk(materials: dict) -> None:
    """A person in the shop's teal, built of the parts of people.py, facing +Z with the feet at the origin."""
    d = CROWD
    teal, collar, trousers = linear(TEAL), linear((244, 244, 240)), linear((44, 48, 60))
    skin, hair = linear((230, 186, 158)), linear((40, 28, 24))
    body = Mesh(colors=True)
    _pelvis(body, d, trousers)
    torso = _body(body, d.torso, [(.895, .160, .110, .112), (1.04, .148, .100, .100), (1.17, .164, .110, .106),
                                  (1.28, .188, .120, .114), (1.375, .204, .104, .110), (1.425, .176, .086, .098),
                                  (1.462, .064, .056, .062)], teal, square=2.8)
    _strip(body, torso, [(1.36, -.012, .012), (1.425, -.050, .050), (1.458, -.038, .038)], collar, .008)
    _strip(body, torso, [(y, -.006, .006) for y in (.94, 1.04, 1.17, 1.28, 1.36)], linear((8, 96, 96)), .007)
    _strip(body, torso, [(y, .050, .122) for y in (1.25, 1.292)], collar, .012)
    head = Mesh(colors=True)
    _head(head, d, skin, (40, 28, 24), lip=(188, 96, 92))
    _hair(head, d, hair, ((0, 1.636), (32, 1.628), (80, 1.56), (125, 1.49), (180, 1.45)), volume=.022, sweep=.3)
    head.pos = [(x * 1.1, 1.44 + (y - 1.452) * 1.1, z * 1.1) for x, y, z in head.pos]  # as big as the crowd's
    arm = _arm(d, teal, collar, skin)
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
            light = 0.66 + 0.34 * max(float(_normal(pts) @ (0.25, 0.66, 0.7)), 0.0)
            whole.pos += pts
            whole.sizes.append(n)
            whole.col += [tuple(np.array(one) * light) for one in col]
    node = whole.object("store_clerk", materials["paint"])
    # behind the counter, facing the customer
    node.location, node.rotation_euler = (CLERK[0], -CLERK[2], CLERK[1]), (0.0, 0.0, -math.pi / 2)


# ---- from 45 m

def _far(materials: dict) -> None:
    """A stand-in of the same shop in a few hundred triangles: the lit room, its colours and its front."""
    p = Paint()
    p.y(FLOOR + 0.001, -HALF, HALF, -DEPTH, 0.0, TILE, light=0.86)
    p.y(HEIGHT, -HALF, HALF, -DEPTH, INNER_Z, IVORY, DOWN, light=0.92)
    for z in (-1.15, -3.6, -6.05):
        p.y(HEIGHT - 0.01, -3.9, 3.8, z - 0.14, z + 0.14, "panel", DOWN)
    p.z(-DEPTH, 2.0, HALF, FLOOR, HEIGHT, WALL, light=0.92)
    p.x(-HALF, -DEPTH, 0.0, FLOOR, HEIGHT, WALL, RIGHT, light=0.88)
    p.x(HALF, -DEPTH, 0.0, FLOOR, HEIGHT, WALL, LEFT, light=0.84)
    p.z(-DEPTH + 0.02, -HALF, HALF, 2.46, 2.68, TEAL, light=0.9)
    p.x(-HALF + 0.02, -DEPTH, -0.13, 2.46, 2.68, TEAL, RIGHT, light=0.82)
    p.x(HALF - 0.02, -DEPTH, -0.13, 2.46, 2.68, TEAL, LEFT, light=0.8)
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
    # the clerk
    p.box(CLERK[0] - 0.1, CLERK[0] + 0.1, 0.9, 1.45, CLERK[2] - 0.2, CLERK[2] + 0.2, TEAL, "flbt")
    p.box(CLERK[0] - 0.1, CLERK[0] + 0.1, 1.5, 1.74, CLERK[2] - 0.11, CLERK[2] + 0.11, (214, 170, 144), "flbt")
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
    # the front
    for x in (*MULLIONS, sum(DOOR) / 2):
        p.z(-0.05, x - 0.035, x + 0.035, FLOOR, DOOR_TOP, ALU)
    for a, b in PANES:
        p.z(-0.05, a, b, FLOOR, 0.14, (96, 104, 110))
    p.z(-0.05, -HALF, HALF, DOOR_TOP, RAIL_TOP, ALU)
    p.z(HEADER_Z, -HALF, HALF, RAIL_TOP, FRONT_HEIGHT + 0.02, "teal")
    p.z(HEADER_Z + 0.004, -HALF, HALF, 2.66, 2.8, "panel")
    p.z(HEADER_Z + 0.004, -HALF, HALF, 2.55, 2.59, "panel")
    for a, b in ((DOOR[0], sum(DOOR) / 2), (sum(DOOR) / 2, DOOR[1])):
        p.z(-0.045, a, b, 1.0, 1.1, TEAL)
    p.object("store_far", materials)


def build_store(path: Path) -> None:
    """store.glb with the nodes of docs/stores.md."""
    reset_scene()
    materials = _materials()
    room = Paint()
    _floor(room)
    _walls(room)
    _fridges(room)
    _chilled_case(room)
    _gondolas(room)
    _magazines(room)
    _counter(room)
    _staff_room(room)
    _atm(room)
    _baskets_and_bins(room)
    _shopfront(room)
    room.object("store", materials)
    window = Paint()
    _window(window)
    window.object("store_glass", materials)
    middle = sum(DOOR) / 2
    _door(DOOR[0], middle, middle, materials, "store_door_l")
    _door(middle, DOOR[1], middle, materials, "store_door_r")
    _clerk(materials)
    _far(materials)
    export_glb(path, normals=False)
