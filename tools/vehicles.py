"""The traffic's vehicles in props.glb (docs/design.md, "Traffic"). They face +Z, their origin on the ground at the
middle of the body; the driver's left is +X and, as in Japan, the driver sits on the right. Original shapes, no badges.

TEXCOORD_0.x on painted parts: 0 = body colour, tinted per car, 1 = keeps its own colour. On glowing parts: 0 head
lamps and lit signs, 1 tail lamps, 2 left and 3 right indicators. Every `car_*` has a `_far` stand-in."""
from typing import NamedTuple

import numpy as np

from meshes import Mesh, linear
from models import _Lit, _join, paint


def _own(*rgb):
    return linear(rgb), 1


def _body(*rgb):
    return linear(rgb), 0


# paints: (linear colour, tag)
WHITE, INDIGO = _body(232, 234, 232), _body(48, 57, 112)
CREAM, TEAL = _body(228, 224, 206), _body(28, 124, 124)
GLASS, SHEEN = _own(28, 38, 52), _own(46, 63, 84)
TRIM, DARK, LINE = _own(58, 61, 68), _own(17, 18, 22), _own(66, 68, 74)
TYRE, RIM, RIM_SHADE, HUB, CHROME = _own(36, 36, 40), _own(194, 200, 208), _own(160, 166, 176), _own(92, 96, 106), _own(196, 202, 210)
PLATE_WHITE, PLATE_GREEN, PLATE_YELLOW = _own(222, 226, 220), _own(46, 124, 84), _own(234, 192, 38)
BOX, RAIL, ORANGE = _own(208, 212, 218), _own(148, 154, 164), _own(232, 130, 40)
# glowing colours
LAMP, TAIL, AMBER = (255, 242, 210), (222, 30, 26), (255, 146, 16)
ROOF_LAMP, VACANT, BOARD, CABIN = (255, 220, 128), (255, 60, 44), (255, 166, 48), (92, 92, 86)


def _mirrored(points) -> list:
    """The same face on the other side."""
    return [(-x, y, z) for x, y, z in reversed(points)]


def _across(z: float, x0: float, x1: float, y0: float, y1: float) -> list:
    """An upright rectangle on an end of the body, facing away from its middle."""
    quad = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]
    return quad if z > 0 else quad[::-1]


def _box_ring(x0: float, x1: float, z0: float, z1: float, y: float) -> list:
    """A level rectangle, counter-clockwise seen from above."""
    return [(x0, y, z0), (x0, y, z1), (x1, y, z1), (x1, y, z0)]


class _Vehicle:
    def __init__(self):
        self.mesh, self.lit = Mesh(uvs=True, colors=True), _Lit(uvs=True)

    def face(self, points, look) -> None:
        color, tag = look
        self.mesh.face(points, color, [(tag, 0.0)] * len(points))

    def pair(self, points, look) -> None:
        """A face on the +x side and its twin."""
        self.face(points, look)
        self.face(_mirrored(points), look)

    def glow(self, points, rgb, tag: int = 0) -> None:
        self.lit(rgb).face(points, uv0=[(tag, 0.0)] * len(points))

    def lamps(self, points, rgb, left: int = 0, right: int = 0) -> None:
        """A lamp on the +x side, which is the left, and its twin on the right."""
        self.glow(points, rgb, left)
        self.glow(_mirrored(points), rgb, right)

    def skin(self, base, top, look, caps=(True, True)) -> None:
        """Sides and ends between two rings, both counter-clockwise seen from the `top` end."""
        for i in range(len(base)):
            j = (i + 1) % len(base)
            self.face([base[i], base[j], top[j], top[i]], look)
        if caps[0]:
            self.face(base[::-1], look)
        if caps[1]:
            self.face(top, look)

    def box(self, x0, x1, y0, y1, z0, z1, look) -> None:
        self.skin(_box_ring(x0, x1, z0, z1, y0), _box_ring(x0, x1, z0, z1, y1), look)

    def twin_boxes(self, x0, x1, y0, y1, z0, z1, look) -> None:
        self.box(x0, x1, y0, y1, z0, z1, look)
        self.box(-x1, -x0, y0, y1, z0, z1, look)

    def object(self, name: str) -> None:
        self.mesh.uv1 = []
        _join(name, self.mesh.object(name, paint(), smooth=32), *self.lit.objects(name))


class _Hull:
    """The body below the glass: rings lofted from back to front, their lower edge stepping up over the wheels.

    `top` and `plan` are (z, height of the belt line) and (z, half width) from back to front."""

    def __init__(self, top, plan, sill: float, shoulder: float, axles, wheel: float, trim: float = 0.07):
        cy, reach = wheel * np.cos(np.pi / 12), wheel + 0.055
        low = [(plan[0][0], sill)]
        for axle in sorted(axles):
            low += [(axle + reach * np.cos(a), sill if a in (0, np.pi) else cy + reach * np.sin(a))
                    for a in np.radians(range(180, -1, -30))]
        low.append((plan[-1][0], sill))
        self.zs = sorted({round(float(z), 4) for z, _ in (*low, *top, *plan) if plan[0][0] <= z <= plan[-1][0]})
        sides = []
        for z in self.zs:
            bottom, belt, half = (np.interp(z, *zip(*line)) for line in (low, top, plan))
            edge = bottom + trim
            sides.append([(half - 0.035, bottom), (half - 0.005, edge),
                          (half, max(min(shoulder, belt - 0.05), edge + 0.02)), (half - 0.035, belt)])
        self.sides = np.array(sides)

    def side(self, z: float) -> np.ndarray:
        """The +x side at z: (x, y) of the sill, the top of its trim, the shoulder and the belt."""
        return np.array([[np.interp(z, self.zs, self.sides[:, i, k]) for k in (0, 1)] for i in range(4)])

    def flank(self, z: float, y: float) -> float:
        side = self.side(z)
        return float(np.interp(y, side[:, 1], side[:, 0]))

    def build(self, v: _Vehicle, trim, low, high, crown: float = 0.02) -> None:
        """`trim` runs along the sill and over the arches, `low` and `high` are the body below and above the shoulder."""
        rings = []
        for z, side in zip(self.zs, self.sides):
            right = [(x, y, z) for x, y in side]
            rings.append(right + [(0, side[3, 1] + crown, z)] + [(-x, y, z) for x, y, _ in reversed(right)])
        looks = (trim, low, high, high)
        for back, front in zip(rings, rings[1:]):
            for j in range(9):
                k = (j + 1) % 9
                v.face([back[j], back[k], front[k], front[j]], DARK if j == 8 else looks[min(j, 7 - j)])
        v.face(rings[0][::-1], high)
        v.face(rings[-1], high)

    def strip(self, za: float, zb: float, ya: float, yb: float, lift: float = 0.006) -> list:
        """Faces of a band lying on the +x side, for lines, handles, doors and lamps that wrap a corner."""
        zs = [za] + [z for z in self.zs if za < z < zb] + [zb]
        levels = self.side((za + zb) / 2)[:, 1]
        ys = [ya] + [y for y in levels if ya + 0.01 < y < yb - 0.01] + [yb]
        return [[(self.flank(z, y) + lift, y, z) for z, y in ((z1, y0), (z0, y0), (z0, y1), (z1, y1))]
                for z0, z1 in zip(zs, zs[1:]) for y0, y1 in zip(ys, ys[1:])]

    def seams(self, v: _Vehicle, zs, top: float) -> None:
        """Door cuts, from the sill's trim up to `top`."""
        for z in zs:
            for quad in self.strip(z - 0.007, z + 0.007, self.side(z)[1, 1], top):
                v.pair(quad, LINE)

    def bar(self, v: _Vehicle, z0: float, z1: float, y: float, look, height: float = 0.028) -> None:
        """A handle or rail standing a little proud of both sides."""
        for quad in self.strip(z0, z1, y, y + height, 0.012):
            v.pair(quad, look)


def _at(quad, along_bottom: float, along_top: float, up: float) -> np.ndarray:
    a, b, c, d = map(np.array, quad)
    low, high = a + (b - a) * along_bottom, d + (c - d) * along_top
    return low + (high - low) * up


def _cells(quad, cuts, rows):
    """A face (bottom left, bottom right, top right, top left) cut into cells: (column, row, corners). `cuts` are
    the upright cuts as (fraction along the bottom, fraction along the top), `rows` the heights of the level ones."""
    for i, ((a0, a1), (b0, b1)) in enumerate(zip(cuts, cuts[1:])):
        for j, (low, high) in enumerate(zip(rows, rows[1:])):
            yield i, j, [tuple(_at(quad, *at)) for at in ((a0, a1, low), (b0, b1, low), (b0, b1, high), (a0, a1, high))]


def _patch(quad, u0: float, u1: float, t0: float, t1: float, lift: float = 0.007) -> list:
    """Part of a face, lifted off it."""
    a, b, c, d = map(np.array, quad)
    normal = np.cross(c - a, d - b)
    normal *= lift / np.linalg.norm(normal)
    return [tuple(_at(quad, u, u, t) + normal) for u, t in ((u0, t0), (u1, t0), (u1, t1), (u0, t1))]


class _Cabin(NamedTuple):
    """The glasshouse: z of its back and front at the belt and at the roof, their heights and half widths."""
    rear: float
    rear_top: float
    front_top: float
    front: float
    rear_y: float
    front_y: float
    top_y: float
    half: float
    top_half: float

    def side(self) -> list:
        """The +x side, from the front."""
        return [(self.half, self.front_y, self.front), (self.half, self.rear_y, self.rear),
                (self.top_half, self.top_y, self.rear_top), (self.top_half, self.top_y, self.front_top)]

    def screen(self) -> list:
        return [(-self.half, self.front_y, self.front), (self.half, self.front_y, self.front),
                (self.top_half, self.top_y, self.front_top), (-self.top_half, self.top_y, self.front_top)]

    def back(self) -> list:
        return [(self.half, self.rear_y, self.rear), (-self.half, self.rear_y, self.rear),
                (-self.top_half, self.top_y, self.rear_top), (self.top_half, self.top_y, self.rear_top)]

    def cut(self, at_belt: float, at_roof: float) -> tuple:
        """The side's upright cut through those two z."""
        return (self.front - at_belt) / (self.front - self.rear), (self.front_top - at_roof) / (self.front_top - self.rear_top)

    def roof(self, v: _Vehicle, look, crown: float) -> None:
        w, y = self.top_half, self.top_y

        def ring(z):
            return [(w, y, z), (w - 0.1, y + 0.8 * crown, z), (0, y + crown, z), (0.1 - w, y + 0.8 * crown, z), (-w, y, z)]

        back, front = ring(self.rear_top), ring(self.front_top)
        for i in range(4):
            v.face([back[i], back[i + 1], front[i + 1], front[i]], look)
        v.face(front, look)
        v.face(back[::-1], look)


def _glaze(v: _Vehicle, cab: _Cabin, columns, frame, crown: float = 0.045) -> None:
    """Windows, pillars and roof. `columns` run from the front of each side: (z at the belt, z at the roof, paint of
    a pillar or panel, or None for a window), each reaching back from the one before."""
    cuts = [(0.0, 0.0)] + [cab.cut(belt, roof) for belt, roof, _ in columns]
    for i, j, cell in _cells(cab.side(), cuts, (0, 0.08, 0.55, 0.91, 1)):
        v.pair(cell, frame if j in (0, 3) else columns[i][2] or (GLASS, SHEEN)[j - 1])
    for quad in (cab.screen(), cab.back()):
        for i, j, cell in _cells(quad, ((0, 0), (0.07, 0.085), (0.93, 0.915), (1, 1)), (0, 0.08, 0.55, 0.91, 1)):
            v.face(cell, (frame, GLASS, SHEEN, frame)[j] if i == 1 else frame)
    cab.roof(v, frame, crown)


def _wipers(v: _Vehicle, screen) -> None:
    for u in (0.16, 0.55):
        v.face(_patch(screen, u, u + 0.28, 0.09, 0.115, 0.01), DARK)


def _wheel(v: _Vehicle, x: float, z: float, radius: float, width: float) -> None:
    """A wheel on each side, its outer face at x: chamfered tyre, dished rim and hub cap. It stands on y = 0."""
    y = radius * np.cos(np.pi / 12)
    angles = -np.pi / 2 - (np.arange(12) + 0.5) * np.pi / 6

    def ring(at, r):
        return [(at, y + r * np.sin(t), z + r * np.cos(t)) for t in angles]

    rings = [ring(x - width, radius), ring(x - 0.035, radius), ring(x, radius - 0.04), ring(x - 0.022, radius * 0.64)]
    v.pair(rings[0][::-1], TYRE)
    for i in range(12):
        j = (i + 1) % 12
        for inner, outer in zip(rings, rings[1:]):
            v.pair([inner[i], inner[j], outer[j], outer[i]], TYRE)
        v.pair([rings[-1][i], rings[-1][j], (x - 0.008, y, z)], RIM if i % 4 < 2 else RIM_SHADE)
    v.pair(ring(x - 0.002, radius * 0.18)[::2], HUB)


def _wells(v: _Vehicle, x: float, axles, wheel: float, sill: float) -> None:
    """Dark walls behind the wheels, so the arches are not see-through."""
    reach = wheel + 0.055
    top = wheel * np.cos(np.pi / 12) + reach
    for z in axles:
        v.pair([(x, sill, z + reach), (x, sill, z - reach), (x, top, z - reach), (x, top, z + reach)], DARK)


def _bumper(v: _Vehicle, z: float, half: float, y0: float, y1: float, look, corner: float = 0.2, flat: float = 0.1):
    """A bar across one end that wraps round its corners; its face is at z."""
    back = z - np.sign(z) * corner
    plan = [(half, back), (half - flat, z), (flat - half, z), (-half, back)]
    if z < 0:
        plan.reverse()
    for (ax, az), (bx, bz) in zip(plan, plan[1:] + plan[:1]):
        v.face([(bx, y0, bz), (ax, y0, az), (ax, y1, az), (bx, y1, bz)], look)
    v.face([(x, y1, at) for x, at in reversed(plan)], look)
    v.face([(x, y0, at) for x, at in plan], look)


def _head_lamps(v: _Vehicle, hull: _Hull, x0: float, y0: float, y1: float, wrap: float = 0.1) -> None:
    """Head lamps that run round the front corners, in a dark surround."""
    end = hull.zs[-1]
    for lift, grow, rgb in ((0.003, 0.02, None), (0.006, 0.0, LAMP)):
        low, high = y0 - grow, y1 + grow
        front = [(x0 - 2 * grow, low, end + lift), (hull.flank(end, low) + lift, low, end + lift),
                 (hull.flank(end, high) + lift, high, end + lift), (x0 - 2 * grow, high, end + lift)]
        for quad in [front] + hull.strip(end - wrap - grow, end + lift, low, high, lift):
            if rgb:
                v.lamps(quad, rgb)
            else:
                v.pair(quad, DARK)


def _door_mirror(v: _Vehicle, x: float, y: float, z: float, look, width: float = 0.17, height: float = 0.12) -> None:
    """Mirrors on short arms that stand out from ±x, their glass to the rear, with an indicator in front."""
    near, far, deep = x + 0.04, x + 0.04 + width, 0.1
    back = [(near, y, z), (far, y + 0.01, z), (far, y + height, z), (near + 0.02, y + height, z)]
    front = [(near + 0.02, y + 0.02, z + deep), (far - 0.03, y + 0.03, z + deep),
             (far - 0.03, y + height - 0.025, z + deep), (near + 0.03, y + height - 0.02, z + deep)]
    for i in range(4):
        j = (i + 1) % 4
        v.pair([back[i], back[j], front[j], front[i]], look)
    v.pair(front, look)
    v.pair(back[::-1], GLASS)
    v.twin_boxes(x - 0.03, near + 0.01, y + 0.015, y + 0.045, z + 0.02, z + 0.07, TRIM)
    v.lamps(_across(z + deep + 0.004, far - 0.1, far - 0.04, y + 0.05, y + 0.075), AMBER, 2, 3)


def _taxi(v: _Vehicle) -> None:
    """Tokyo's tall cab: short bonnet, high flat roof, upright tail, a sliding door on the kerb side."""
    wheel, axles = 0.325, (-1.38, 1.36)
    hull = _Hull(top=[(-2.16, 1.05), (-2.12, 1.06), (1.3, 0.99), (1.75, 0.93), (2.16, 0.82)],
                 plan=[(-2.16, 0.775), (-2.07, 0.825), (-1.55, 0.85), (1.6, 0.85), (2.02, 0.815), (2.16, 0.7)],
                 sill=0.25, shoulder=0.78, axles=axles, wheel=wheel, trim=0.08)
    hull.build(v, TRIM, INDIGO, INDIGO)
    cab = _Cabin(-2.12, -1.9, 0.5, 1.3, 1.06, 0.99, 1.61, 0.78, 0.69)
    _glaze(v, cab, [(1.17, 0.42, INDIGO), (0.19, 0.15, None), (0.08, 0.05, TRIM), (-0.9, -0.9, None),
                    (-1.04, -1.04, INDIGO), (-1.76, -1.66, None), (cab.rear, cab.rear_top, INDIGO)], INDIGO)
    for z in axles:
        _wheel(v, 0.83, z, wheel, 0.2)
    _wells(v, 0.61, axles, wheel, 0.25)
    hull.seams(v, (1.12, 0.135, -0.97), 0.98)
    for z in (0.25, -0.07):
        hull.bar(v, z, z + 0.14, 0.88, CHROME)
    # the rail of the sliding door, on the left only
    for quad in hull.strip(-1.86, -0.97, 0.93, 0.955):
        v.face(quad, LINE)

    _head_lamps(v, hull, 0.42, 0.68, 0.765)
    v.lamps(_across(2.167, 0.33, 0.39, 0.66, 0.785), AMBER, 2, 3)
    v.face(_across(2.163, -0.29, 0.29, 0.52, 0.785), DARK)
    for y in (0.57, 0.645, 0.72):
        v.face(_across(2.166, -0.27, 0.27, y, y + 0.014), CHROME)
    _bumper(v, 2.2, 0.82, 0.27, 0.5, INDIGO, corner=0.18)
    v.face(_across(2.204, -0.5, 0.5, 0.29, 0.355), DARK)
    v.face(_across(2.204, -0.165, 0.165, 0.375, 0.485), PLATE_GREEN)

    v.lamps(_across(-2.166, 0.58, 0.72, 0.78, 1.02), TAIL, 1, 1)
    v.lamps(_across(-2.166, 0.58, 0.72, 0.68, 0.76), AMBER, 2, 3)
    v.glow(_patch(cab.back(), 0.4, 0.6, 0.93, 0.975), TAIL, 1)
    v.face(_patch(cab.back(), 0.3, 0.56, 0.11, 0.14, 0.01), DARK)
    v.face(_across(-2.163, -0.165, 0.165, 0.73, 0.84), PLATE_GREEN)
    v.face(_across(-2.163, -0.22, 0.22, 0.9, 0.93), CHROME)
    _bumper(v, -2.2, 0.85, 0.28, 0.57, INDIGO, corner=0.16, flat=0.07)
    v.face(_across(-2.204, -0.6, 0.6, 0.3, 0.37), DARK)

    _door_mirror(v, 0.78, 1.02, 1.05, INDIGO)
    _wipers(v, cab.screen())
    # "vacant", red behind the windscreen on the passenger's side
    v.glow(_patch(cab.screen(), 0.7, 0.85, 0.11, 0.2), VACANT)
    # the roof lamp
    v.box(-0.21, 0.21, 1.645, 1.675, -0.12, 0.12, TRIM)
    base, top = _box_ring(-0.18, 0.18, -0.1, 0.1, 1.675), _box_ring(-0.13, 0.13, -0.065, 0.065, 1.76)
    for i in range(4):
        v.glow([base[i], base[(i + 1) % 4], top[(i + 1) % 4], top[i]], ROOF_LAMP)
    v.glow(top, ROOF_LAMP)


def _sedan(v: _Vehicle) -> None:
    wheel, axles = 0.32, (-1.36, 1.4)
    hull = _Hull(top=[(-2.21, 0.93), (-2.08, 0.99), (-1.65, 1.0), (0.98, 0.93), (1.7, 0.84), (2.21, 0.68)],
                 plan=[(-2.21, 0.76), (-2.06, 0.84), (-1.5, 0.875), (1.5, 0.875), (2.02, 0.84), (2.21, 0.7)],
                 sill=0.22, shoulder=0.7, axles=axles, wheel=wheel)
    hull.build(v, TRIM, WHITE, WHITE)
    cab = _Cabin(-1.65, -0.93, 0.2, 0.98, 1.0, 0.93, 1.4, 0.8, 0.64)
    _glaze(v, cab, [(0.84, 0.12, WHITE), (-0.14, -0.2, None), (-0.24, -0.29, TRIM), (-1.16, -0.82, None),
                    (cab.rear, cab.rear_top, WHITE)], WHITE, crown=0.05)
    for z in axles:
        _wheel(v, 0.855, z, wheel, 0.2)
    _wells(v, 0.635, axles, wheel, 0.22)
    hull.seams(v, (0.98, -0.19, -1.1), 0.93)
    for z in (-0.04, -0.98):
        hull.bar(v, z, z + 0.14, 0.82, CHROME)

    _head_lamps(v, hull, 0.42, 0.555, 0.64)
    v.face(_across(2.213, -0.33, 0.33, 0.45, 0.645), DARK)
    v.face(_across(2.216, -0.31, 0.31, 0.545, 0.565), CHROME)
    v.lamps(_across(2.216, 0.46, 0.64, 0.47, 0.515), AMBER, 2, 3)
    _bumper(v, 2.25, 0.85, 0.23, 0.44, WHITE, corner=0.22, flat=0.12)
    v.face(_across(2.254, -0.5, 0.5, 0.245, 0.305), DARK)
    v.face(_across(2.254, -0.165, 0.165, 0.32, 0.425), PLATE_WHITE)

    v.lamps(_across(-2.216, 0.37, 0.73, 0.77, 0.885), TAIL, 1, 1)
    v.lamps(_across(-2.216, 0.55, 0.73, 0.71, 0.755), AMBER, 2, 3)
    v.face(_across(-2.213, -0.72, 0.72, 0.9, 0.912), LINE)
    v.face(_across(-2.213, -0.165, 0.165, 0.69, 0.8), PLATE_WHITE)
    _bumper(v, -2.25, 0.87, 0.25, 0.58, WHITE, corner=0.22, flat=0.12)
    v.face(_across(-2.254, -0.55, 0.55, 0.27, 0.35), DARK)
    v.glow(_patch(cab.back(), 0.4, 0.6, 0.1, 0.14), TAIL, 1)

    _door_mirror(v, 0.8, 0.95, 0.78, WHITE)
    _wipers(v, cab.screen())


def _kei(v: _Vehicle) -> None:
    """A tall kei wagon: the wheels at the corners, a stub of a bonnet and as much room as the class allows."""
    wheel, axles = 0.28, (-1.13, 1.15)
    hull = _Hull(top=[(-1.66, 1.0), (1.15, 0.99), (1.4, 0.95), (1.66, 0.83)],
                 plan=[(-1.66, 0.66), (-1.56, 0.725), (-1.3, 0.74), (1.34, 0.74), (1.56, 0.705), (1.66, 0.62)],
                 sill=0.25, shoulder=0.76, axles=axles, wheel=wheel, trim=0.06)
    hull.build(v, TRIM, WHITE, WHITE)
    cab = _Cabin(-1.65, -1.58, 0.66, 1.16, 1.0, 0.99, 1.72, 0.7, 0.65)
    _glaze(v, cab, [(1.05, 0.57, WHITE), (0.2, 0.18, None), (0.1, 0.09, TRIM), (-0.7, -0.7, None), (-0.8, -0.8, TRIM),
                    (-1.45, -1.42, None), (cab.rear, cab.rear_top, WHITE)], WHITE)
    for z in axles:
        _wheel(v, 0.725, z, wheel, 0.16)
    _wells(v, 0.545, axles, wheel, 0.25)
    hull.seams(v, (1.03, 0.15, -0.74), 0.98)
    for z in (0.23, -0.05):
        hull.bar(v, z, z + 0.13, 0.86, CHROME)
    hull.bar(v, -1.45, -0.74, 0.9, LINE, 0.022)

    _head_lamps(v, hull, 0.38, 0.675, 0.765, wrap=0.08)
    v.face(_across(1.663, -0.3, 0.3, 0.685, 0.765), DARK)
    v.face(_across(1.666, -0.3, 0.3, 0.72, 0.737), CHROME)
    v.lamps(_across(1.666, 0.42, 0.56, 0.595, 0.64), AMBER, 2, 3)
    _bumper(v, 1.7, 0.73, 0.27, 0.56, WHITE, corner=0.16, flat=0.09)
    v.face(_across(1.704, -0.4, 0.4, 0.29, 0.39), DARK)
    v.face(_across(1.704, -0.165, 0.165, 0.42, 0.525), PLATE_YELLOW)

    v.lamps(_across(-1.666, 0.5, 0.615, 0.72, 0.97), TAIL, 1, 1)
    v.lamps(_across(-1.666, 0.5, 0.615, 0.62, 0.7), AMBER, 2, 3)
    v.face(_across(-1.663, -0.165, 0.165, 0.62, 0.73), PLATE_YELLOW)
    v.face(_across(-1.663, -0.18, 0.18, 0.87, 0.9), CHROME)
    _bumper(v, -1.7, 0.742, 0.27, 0.53, WHITE, corner=0.16, flat=0.09)
    v.face(_across(-1.704, -0.45, 0.45, 0.29, 0.36), DARK)
    v.glow(_patch(cab.back(), 0.4, 0.6, 0.93, 0.975), TAIL, 1)
    v.face(_patch(cab.back(), 0.3, 0.58, 0.11, 0.14, 0.01), DARK)

    _door_mirror(v, 0.69, 1.02, 0.95, WHITE, 0.14, 0.13)
    _wipers(v, cab.screen())


def _van(v: _Vehicle) -> None:
    """A one-box delivery van: a snub nose, glass for the cab and the side door, then blank panels."""
    wheel, axles = 0.33, (-1.35, 1.5)
    hull = _Hull(top=[(-2.31, 1.12), (2.02, 1.12), (2.31, 0.98)],
                 plan=[(-2.31, 0.805), (-2.22, 0.845), (-2.0, 0.85), (2.05, 0.85), (2.24, 0.815), (2.31, 0.745)],
                 sill=0.3, shoulder=0.92, axles=axles, wheel=wheel, trim=0.1)
    hull.build(v, TRIM, WHITE, WHITE)
    cab = _Cabin(-2.3, -2.27, 1.52, 2.03, 1.12, 1.12, 1.93, 0.81, 0.765)
    _glaze(v, cab, [(1.9, 1.4, WHITE), (1.02, 0.99, None), (0.9, 0.88, TRIM), (-0.04, -0.04, None),
                    (cab.rear, cab.rear_top, WHITE)], WHITE, crown=0.065)
    # pressed ribs along the load space
    side = cab.side()
    for up in (0.24, 0.5, 0.76):
        v.pair(_patch(side, cab.cut(-0.2, -0.2)[0], cab.cut(-2.12, -2.12)[0], up, up + 0.04, 0.008), RAIL)
    for z in axles:
        _wheel(v, 0.83, z, wheel, 0.2)
    _wells(v, 0.61, axles, wheel, 0.3)
    hull.seams(v, (1.95, 0.96, -0.09), 1.11)
    for z in (1.04, 0.74):
        hull.bar(v, z, z + 0.15, 0.99, TRIM)
    hull.bar(v, -1.92, -0.09, 1.065, LINE, 0.022)

    _head_lamps(v, hull, 0.5, 0.775, 0.9)
    v.face(_across(2.313, -0.42, 0.42, 0.66, 0.9), DARK)
    for y in (0.72, 0.8):
        v.face(_across(2.316, -0.4, 0.4, y, y + 0.022), CHROME)
    v.lamps(_across(2.316, 0.52, 0.72, 0.675, 0.735), AMBER, 2, 3)
    _bumper(v, 2.35, 0.853, 0.28, 0.61, TRIM, corner=0.12, flat=0.07)
    v.face(_across(2.354, -0.46, 0.46, 0.3, 0.37), DARK)
    v.face(_across(2.354, -0.165, 0.165, 0.43, 0.535), PLATE_WHITE)

    v.lamps(_across(-2.316, 0.63, 0.75, 0.78, 1.09), TAIL, 1, 1)
    v.lamps(_across(-2.316, 0.63, 0.75, 0.66, 0.76), AMBER, 2, 3)
    v.face(_across(-2.313, -0.007, 0.007, 0.42, 1.12), LINE)
    v.face(_patch(cab.back(), 0.492, 0.508, 0.0, 1.0, 0.009), LINE)
    v.face(_across(-2.313, 0.06, 0.2, 0.99, 1.02), TRIM)
    v.face(_across(-2.314, -0.42, -0.09, 0.7, 0.81), PLATE_WHITE)
    _bumper(v, -2.35, 0.855, 0.28, 0.56, TRIM, corner=0.12, flat=0.07)
    v.glow(_patch(cab.back(), 0.4, 0.6, 0.93, 0.97), TAIL, 1)

    _door_mirror(v, 0.82, 1.15, 1.83, TRIM, 0.16, 0.2)
    _wipers(v, cab.screen())


def _truck(v: _Vehicle) -> None:
    """A two-tonne cab-over with an aluminium box. The cab takes the tint, and a stripe along the box."""
    wheel = 0.4
    hull = _Hull(top=[(1.42, 1.4), (3.06, 1.4)], plan=[(1.42, 0.94), (2.88, 0.95), (3.06, 0.86)],
                 sill=0.52, shoulder=1.12, axles=(2.05,), wheel=wheel, trim=0.1)
    hull.build(v, TRIM, WHITE, WHITE)
    cab = _Cabin(1.43, 1.43, 2.86, 3.05, 1.4, 1.4, 2.22, 0.915, 0.875)
    _glaze(v, cab, [(2.92, 2.72, WHITE), (1.9, 1.9, None), (cab.rear, cab.rear_top, WHITE)], WHITE, crown=0.07)
    _wheel(v, 0.94, 2.05, wheel, 0.24)
    _wheel(v, 0.97, -1.3, wheel, 0.42)
    _wells(v, 0.68, (2.05,), wheel, 0.52)
    hull.seams(v, (1.62, 2.84), 1.39)
    hull.bar(v, 1.72, 1.9, 1.25, TRIM)

    v.face(_across(3.063, -0.62, 0.62, 0.86, 1.2), DARK)
    for y in (0.91, 1.0, 1.09):
        v.face(_across(3.066, -0.6, 0.6, y, y + 0.03), CHROME)
    v.lamps(_across(3.065, 0.67, 0.83, 0.86, 0.98), AMBER, 2, 3)
    _bumper(v, 3.1, 0.96, 0.42, 0.74, TRIM)
    v.pair(_across(3.102, 0.56, 0.84, 0.5, 0.68), DARK)
    v.lamps(_across(3.104, 0.6, 0.82, 0.53, 0.65), LAMP)
    v.face(_across(3.104, -0.165, 0.165, 0.5, 0.61), PLATE_GREEN)
    _wipers(v, cab.screen())
    # mirrors held out on their frames
    v.twin_boxes(0.88, 1.09, 2.0, 2.03, 2.96, 2.99, TRIM)
    v.twin_boxes(1.06, 1.09, 1.9, 2.0, 2.96, 2.99, TRIM)
    v.twin_boxes(1.03, 1.16, 1.52, 1.91, 2.94, 3.02, TRIM)
    v.pair(_across(3.024, 1.06, 1.13, 1.56, 1.62), CHROME)
    v.lamps(_across(3.025, 1.05, 1.14, 1.82, 1.87), AMBER, 2, 3)
    # wind deflector on the roof of the cab
    v.skin([(0.86, 2.27, 1.46), (0.8, 2.7, 1.46), (-0.8, 2.7, 1.46), (-0.86, 2.27, 1.46)],
           [(0.8, 2.27, 2.62), (0.76, 2.31, 2.62), (-0.76, 2.31, 2.62), (-0.8, 2.27, 2.62)], WHITE)

    # the box: aluminium, framed, with two doors and their locking bars at the back
    v.box(-1.0, 1.0, 1.02, 2.9, -3.07, 1.28, BOX)
    for z0, z1, y0, y1, look in ((-3.07, 1.28, 2.82, 2.9, RAIL), (-3.07, 1.28, 1.02, 1.11, RAIL),
                                 (-3.07, -2.98, 1.11, 2.82, RAIL), (1.19, 1.28, 1.11, 2.82, RAIL),
                                 (-2.98, 1.19, 1.45, 1.66, WHITE), (-2.98, 1.19, 1.71, 1.75, WHITE)):
        v.pair([(1.004, y0, z1), (1.004, y0, z0), (1.004, y1, z0), (1.004, y1, z1)], look)
    for x0, x1, y0, y1 in ((-1.0, 1.0, 2.82, 2.9), (-1.0, 1.0, 1.02, 1.11), (-1.0, -0.91, 1.11, 2.82),
                           (0.91, 1.0, 1.11, 2.82), (-0.008, 0.008, 1.11, 2.82)):
        v.face(_across(-3.073, x0, x1, y0, y1), RAIL)
    for x in (0.2, 0.62):
        v.pair(_across(-3.076, x, x + 0.03, 1.12, 2.8), CHROME)
        v.pair(_across(-3.079, x - 0.05, x + 0.08, 1.5, 1.55), TRIM)
    v.lamps(_across(-3.076, 0.9, 0.97, 2.83, 2.88), TAIL, 1, 1)
    v.glow(_across(1.284, 0.88, 0.96, 2.83, 2.87), AMBER, 2)
    v.glow(_across(1.284, -0.96, -0.88, 2.83, 2.87), AMBER, 3)

    # underneath: chassis, lamp bar, fenders, mud flaps, side guards and the fuel tank
    v.box(-0.42, 0.42, 0.62, 1.02, -2.95, 1.45, DARK)
    v.box(-0.96, 0.96, 0.64, 0.86, -3.096, -3.0, TRIM)
    v.lamps(_across(-3.1, 0.68, 0.92, 0.68, 0.82), TAIL, 1, 1)
    v.lamps(_across(-3.1, 0.52, 0.65, 0.68, 0.82), AMBER, 2, 3)
    v.face(_across(-3.1, -0.165, 0.165, 0.69, 0.8), PLATE_GREEN)
    v.twin_boxes(0.55, 1.0, 0.86, 0.91, -1.8, -0.8, TRIM)
    v.twin_boxes(0.56, 1.0, 0.3, 0.9, -1.86, -1.83, DARK)
    for y in (0.52, 0.76):
        v.twin_boxes(0.96, 0.99, y, y + 0.08, -0.78, 1.42, RAIL)
    v.twin_boxes(0.93, 0.96, 0.52, 0.84, -0.55, -0.5, TRIM)
    v.twin_boxes(0.93, 0.96, 0.52, 0.84, 1.1, 1.15, TRIM)
    rings = [[(-0.7 + 0.22 * np.cos(t), 0.72 + 0.22 * np.sin(t), z) for t in np.arange(8) * np.pi / 4 + np.pi / 8]
             for z in (-0.45, 0.55)]
    v.skin(*rings, RAIL)


def _outline(half: float, back: float, front: float, corner: float, y: float) -> list:
    """The bus's plan at height y, its corners cut, counter-clockwise from above: front left corner, left side,
    rear left corner, back, rear right corner, right side, front right corner, front."""
    near = half - corner
    plan = [(near, front), (half, front - corner), (half, back + corner), (near, back), (-near, back),
            (-half, back + corner), (-half, front - corner), (-near, front)]
    return [(x, y, z) for x, z in plan]


# the bus's glasshouse: heights, half width and ends below and above, and the cut at its corners
BELT, EAVES, ROOF = 1.18, 2.7, 2.87
BUS_LOW, BUS_HIGH = (1.19, -5.205, 5.205, 0.15), (1.17, -5.15, 5.13, 0.15)


def _bus_faces() -> list:
    """The eight faces of the glasshouse in the order of `_outline`."""
    low, high = _outline(*BUS_LOW, BELT), _outline(*BUS_HIGH, EAVES)
    return [[low[i], low[(i + 1) % 8], high[(i + 1) % 8], high[i]] for i in range(8)]


def _bus_roof(v: _Vehicle) -> None:
    half, back, front, corner = BUS_HIGH
    v.skin(_outline(half, back, front, corner, EAVES), _outline(half - 0.16, back + 0.16, front - 0.16, corner, ROOF),
           CREAM, (False, True))


def _bus(v: _Vehicle) -> None:
    """A low city bus, two doors on the kerb side, the saloon softly lit."""
    wheel, axles = 0.48, (-2.35, 3.05)
    hull = _Hull(top=[(-5.21, BELT), (5.21, BELT)],
                 plan=[(-5.21, 1.14), (-5.06, 1.225), (5.06, 1.225), (5.21, 1.14)],
                 sill=0.32, shoulder=0.76, axles=axles, wheel=wheel)
    hull.build(v, TRIM, TEAL, CREAM)
    faces = _bus_faces()
    _bus_roof(v)

    # windows: the z each column reaches back to, and what it is
    pillar, glass, door = 0.09, "window", "door"
    front, back = BUS_LOW[2] - BUS_LOW[3], BUS_LOW[1] + BUS_LOW[3]
    rear_bays = [(-1.7, glass), (-2.96, glass), (-4.22, glass)]
    left = [(3.92, door), (2.76, glass), (1.66, glass), (0.66, glass), (-0.46, door)] + rear_bays
    right = [(3.86, glass), (2.76, glass), (1.66, glass), (0.56, glass), (-0.54, glass)] + rear_bays
    for face, bays, mirrored in ((faces[1], left, False), (faces[5], right, True)):
        kinds, ends = ["pillar"], [front - pillar]
        for z, kind in bays:
            kinds += [kind, "pillar"]
            ends += [z + pillar, z]
        kinds[-1], ends[-1] = "rear", back
        cuts = [0.0] + [(front - z) / (front - back) for z in ends]
        # the right side is walked from the back
        if mirrored:
            kinds, cuts = kinds[::-1], [1 - u for u in reversed(cuts)]
        for i, j, cell in _cells(face, [(u, u) for u in cuts], (0, 0.07, 0.5, 0.9, 1)):
            if kinds[i] == "rear" or j == 3 or (j == 0 and kinds[i] != door):
                v.face(cell, CREAM)
            elif kinds[i] == "pillar":
                v.face(cell, TRIM)
            elif j == 2:
                v.glow(cell, CABIN)
            else:
                v.face(cell, GLASS)
            if kinds[i] == door and j == 1:
                width = cuts[i + 1] - cuts[i]
                mid = cuts[i] + width / 2
                v.face(_patch(face, mid - 0.06 * width, mid + 0.06 * width, 0.0, 0.9), TRIM)
    # the windscreen wraps round the front corners
    for face in (faces[0], faces[6]):
        for _, j, cell in _cells(face, ((0, 0), (1, 1)), (0, 0.05, 0.72, 0.97, 1)):
            v.face(cell, (CREAM, GLASS, TRIM, CREAM)[j])
    for face in (faces[2], faces[4]):
        v.face(face, CREAM)
    for i, j, cell in _cells(faces[7], ((0, 0), (0.02, 0.02), (0.493, 0.493), (0.507, 0.507), (0.98, 0.98), (1, 1)),
                             (0, 0.05, 0.72, 0.76, 0.97, 1)):
        v.face(cell, GLASS if j == 1 and i in (1, 3) else CREAM if j == 4 else TRIM)
    v.glow(_patch(faces[7], 0.12, 0.88, 0.79, 0.93), BOARD)
    for i, j, cell in _cells(faces[3], ((0, 0), (0.07, 0.07), (0.93, 0.93), (1, 1)), (0, 0.2, 0.68, 1)):
        v.face(cell, GLASS if i == j == 1 else CREAM)
    v.glow(_patch(faces[3], 0.3, 0.7, 0.75, 0.9), BOARD)
    v.lamps(_patch(faces[3], 0.02, 0.06, 0.74, 0.92), TAIL, 1, 1)
    # the route on the kerb side, above the windows
    v.glow(_patch(faces[1], (front - 3.8) / (front - back), (front - 2.85) / (front - back), 0.905, 0.985), BOARD)

    # doors below the belt, and the pinstripe between them
    for za, zb in ((-0.46, 0.66), (3.92, front - pillar)):
        for quad in hull.strip(za, zb, 0.36, BELT):
            v.face(quad, TRIM)
        mid = (za + zb) / 2
        for z0, z1 in ((za + 0.07, mid - 0.04), (mid + 0.04, zb - 0.07)):
            for quad in hull.strip(z0, z1, 0.45, 1.14, 0.011):
                v.face(quad, GLASS)
    for quad in hull.strip(-5.06, 5.06, 1.115, 1.165):
        v.face(_mirrored(quad), ORANGE)
    for za, zb in ((-5.06, -0.46), (0.66, 3.92), (front - pillar, 5.06)):
        for quad in hull.strip(za, zb, 1.115, 1.165):
            v.face(quad, ORANGE)
    hull.bar(v, 1.25, 1.45, 0.88, TRIM, 0.08)
    for quad in hull.strip(1.29, 1.41, 0.9, 0.94, 0.016):
        v.lamps(quad, AMBER, 2, 3)

    _wheel(v, 1.2, axles[1], wheel, 0.28)
    _wheel(v, 1.2, axles[0], wheel, 0.46)
    _wells(v, 0.72, axles, wheel, 0.32)

    v.face(_across(5.214, -1.0, 1.0, 0.92, BELT), GLASS)
    v.face(_across(5.217, -0.007, 0.007, 0.92, BELT), TRIM)
    v.pair(_across(5.214, 0.66, 1.04, 0.58, 0.76), DARK)
    v.lamps(_across(5.217, 0.72, 1.0, 0.61, 0.73), LAMP)
    v.lamps(_across(5.217, 1.05, 1.12, 0.59, 0.75), AMBER, 2, 3)
    _bumper(v, 5.25, 1.233, 0.3, 0.54, TRIM, corner=0.18, flat=0.09)
    v.face(_across(5.254, -0.165, 0.165, 0.37, 0.485), PLATE_GREEN)
    for u in (0.1, 0.55):
        v.face(_patch(faces[7], u, u + 0.33, 0.07, 0.095, 0.01), DARK)

    v.face(_across(-5.213, -0.72, 0.72, 0.64, 1.04), DARK)
    for y in (0.7, 0.8, 0.9):
        v.face(_across(-5.216, -0.7, 0.7, y, y + 0.03), RAIL)
    v.lamps(_across(-5.216, 0.9, 1.07, 0.78, 1.12), TAIL, 1, 1)
    v.lamps(_across(-5.216, 0.9, 1.07, 0.63, 0.75), AMBER, 2, 3)
    _bumper(v, -5.25, 1.233, 0.3, 0.56, TRIM, corner=0.18, flat=0.09)
    v.face(_across(-5.254, -0.165, 0.165, 0.37, 0.485), PLATE_GREEN)

    # air conditioning and a hatch on the roof, and mirrors that hang from the front corners
    v.skin(_box_ring(-0.9, 0.9, -3.0, -0.4, ROOF), _box_ring(-0.8, 0.8, -2.85, -0.55, 3.03), CHROME, (False, True))
    for z in (-2.3, -1.3):
        v.face([(-0.6, 3.033, z - 0.3), (-0.6, 3.033, z + 0.3), (0.6, 3.033, z + 0.3), (0.6, 3.033, z - 0.3)], RAIL)
    v.box(-0.55, 0.55, ROOF, 2.93, 1.6, 2.7, CREAM)
    v.twin_boxes(1.1, 1.4, 2.5, 2.54, 5.1, 5.14, TRIM)
    v.twin_boxes(1.36, 1.4, 2.28, 2.5, 5.1, 5.14, TRIM)
    v.twin_boxes(1.29, 1.45, 1.86, 2.3, 5.09, 5.21, TRIM)
    v.lamps(_across(5.214, 1.32, 1.42, 2.2, 2.25), AMBER, 2, 3)


def _far_hull(v: _Vehicle, stations, sill: float, look, skirt=None) -> None:
    """The body of a stand-in: (z, half width, belt height) from back to front; `skirt` = (height, paint) below."""
    levels = [sill] + ([skirt[0]] if skirt else [])

    def ring(z, half, belt):
        right = [(half, y, z) for y in levels + [belt]]
        return right + [(-x, y, z) for x, y, _ in reversed(right)]

    rings = [ring(*s) for s in stations]
    for back, front in zip(rings, rings[1:]):
        n = len(back)
        for j in range(n - 1):
            low = skirt and (j == 0 or j == n - 2)
            v.face([back[j], back[j + 1], front[j + 1], front[j]], skirt[1] if low else look)
    v.face(rings[0][::-1], look)
    v.face(rings[-1], look)


def _far_glaze(v: _Vehicle, cab: _Cabin, look, crown: float, split=None) -> None:
    """Glass all round, painted behind `split` = (z at the belt, z at the roof), under a painted roof."""
    cuts = [(0, 0)] + ([cab.cut(*split)] if split else []) + [(1, 1)]
    for i, _, cell in _cells(cab.side(), cuts, (0, 1)):
        v.pair(cell, look if i else GLASS)
    v.face(cab.screen(), GLASS)
    v.face(cab.back(), GLASS)
    w, y = cab.top_half, cab.top_y
    back = [(w, y, cab.rear_top), (0, y + crown, cab.rear_top), (-w, y, cab.rear_top)]
    front = [(x, at, cab.front_top) for x, at, _ in back]
    for i in range(2):
        v.face([back[i], back[i + 1], front[i + 1], front[i]], look)
    v.face(front, look)
    v.face(back[::-1], look)


def _far_wheel(v: _Vehicle, x: float, z: float, radius: float, width: float, sill: float) -> None:
    """The outer face of a wheel and the tread seen from the ends."""
    angles = -np.pi / 2 - (np.arange(6) + 0.5) * np.pi / 3
    y, half = radius * np.cos(np.pi / 6), radius / 2
    v.pair([(x, y + radius * np.sin(t), z + radius * np.cos(t)) for t in angles], TYRE)
    v.pair([(x - width, 0, z + half), (x, 0, z + half), (x, sill, z + half), (x - width, sill, z + half)], TYRE)
    v.pair([(x, 0, z - half), (x - width, 0, z - half), (x - width, sill, z - half), (x, sill, z - half)], TYRE)


def _far_lamps(v: _Vehicle, end: float, head, tail) -> None:
    """`head` and `tail` are (x0, x1, y0, y1) on the front and the back."""
    v.lamps(_across(end + 0.005, *head), LAMP)
    v.lamps(_across(-end - 0.005, *tail), TAIL, 1, 1)


def _taxi_far(v: _Vehicle) -> None:
    _far_hull(v, [(-2.2, 0.77, 1.04), (-2.05, 0.85, 1.06), (1.3, 0.85, 0.99), (1.95, 0.83, 0.9), (2.2, 0.72, 0.8)],
              0.27, INDIGO)
    _far_glaze(v, _Cabin(-2.12, -1.9, 0.5, 1.3, 1.06, 0.99, 1.61, 0.78, 0.69), INDIGO, 0.045, (-1.74, -1.64))
    for z in (-1.38, 1.36):
        _far_wheel(v, 0.858, z, 0.325, 0.2, 0.27)
    _far_lamps(v, 2.2, (0.4, 0.68, 0.66, 0.78), (0.56, 0.72, 0.76, 1.0))
    base, top = _box_ring(-0.19, 0.19, -0.11, 0.11, 1.65), _box_ring(-0.13, 0.13, -0.065, 0.065, 1.76)
    for i in range(4):
        v.glow([base[i], base[(i + 1) % 4], top[(i + 1) % 4], top[i]], ROOF_LAMP)
    v.glow(top, ROOF_LAMP)


def _sedan_far(v: _Vehicle) -> None:
    _far_hull(v, [(-2.25, 0.78, 0.95), (-2.08, 0.875, 1.0), (0.98, 0.875, 0.93), (1.9, 0.86, 0.8), (2.25, 0.72, 0.66)],
              0.24, WHITE)
    _far_glaze(v, _Cabin(-1.65, -0.93, 0.2, 0.98, 1.0, 0.93, 1.4, 0.8, 0.64), WHITE, 0.05, (-1.16, -0.82))
    for z in (-1.36, 1.4):
        _far_wheel(v, 0.883, z, 0.32, 0.2, 0.24)
    _far_lamps(v, 2.25, (0.42, 0.68, 0.53, 0.65), (0.37, 0.74, 0.76, 0.89))


def _kei_far(v: _Vehicle) -> None:
    _far_hull(v, [(-1.7, 0.68, 1.0), (-1.56, 0.74, 1.0), (1.15, 0.74, 0.99), (1.55, 0.72, 0.9), (1.7, 0.63, 0.81)],
              0.27, WHITE)
    _far_glaze(v, _Cabin(-1.65, -1.58, 0.66, 1.16, 1.0, 0.99, 1.72, 0.7, 0.65), WHITE, 0.045, (-1.45, -1.42))
    for z in (-1.13, 1.15):
        _far_wheel(v, 0.748, z, 0.28, 0.16, 0.27)
    _far_lamps(v, 1.7, (0.38, 0.6, 0.66, 0.78), (0.49, 0.62, 0.72, 0.97))


def _van_far(v: _Vehicle) -> None:
    _far_hull(v, [(-2.35, 0.81, 1.12), (-2.2, 0.85, 1.12), (2.02, 0.85, 1.12), (2.35, 0.75, 0.96)], 0.32, WHITE)
    _far_glaze(v, _Cabin(-2.3, -2.27, 1.52, 2.03, 1.12, 1.12, 1.93, 0.81, 0.765), WHITE, 0.065, (-0.04, -0.04))
    for z in (-1.35, 1.5):
        _far_wheel(v, 0.858, z, 0.33, 0.2, 0.32)
    _far_lamps(v, 2.35, (0.48, 0.74, 0.76, 0.91), (0.63, 0.76, 0.78, 1.09))
    for end, half in ((2.353, 0.75), (-2.353, 0.81)):
        v.face(_across(end, -half, half, 0.3, 0.61), TRIM)


def _truck_far(v: _Vehicle) -> None:
    _far_hull(v, [(1.42, 0.95, 1.4), (2.9, 0.95, 1.4), (3.1, 0.88, 1.4)], 0.46, WHITE)
    _far_glaze(v, _Cabin(1.43, 1.43, 2.86, 3.05, 1.4, 1.4, 2.22, 0.915, 0.875), WHITE, 0.07, (1.9, 1.9))
    v.skin([(0.86, 2.27, 1.46), (0.8, 2.7, 1.46), (-0.8, 2.7, 1.46), (-0.86, 2.27, 1.46)],
           [(0.8, 2.27, 2.62), (0.76, 2.31, 2.62), (-0.76, 2.31, 2.62), (-0.8, 2.27, 2.62)], WHITE, (False, False))
    v.box(-1.0, 1.0, 1.02, 2.9, -3.07, 1.28, BOX)
    v.pair([(1.006, 1.45, 1.19), (1.006, 1.45, -2.98), (1.006, 1.66, -2.98), (1.006, 1.66, 1.19)], WHITE)
    v.face(_across(3.103, -0.86, 0.86, 0.46, 0.74), TRIM)
    v.face(_across(-3.095, -0.96, 0.96, 0.64, 0.86), TRIM)
    v.box(-0.42, 0.42, 0.62, 1.02, -2.95, 1.45, DARK)
    _far_wheel(v, 0.958, 2.05, 0.4, 0.24, 0.55)
    _far_wheel(v, 1.006, -1.3, 0.4, 0.42, 0.9)
    _far_lamps(v, 3.1, (0.6, 0.82, 0.53, 0.65), (0.68, 0.92, 0.68, 0.82))


def _bus_far(v: _Vehicle) -> None:
    _far_hull(v, [(-5.25, 1.225, BELT), (5.25, 1.225, BELT)], 0.34, CREAM, (0.76, TEAL))
    v.face(_across(5.253, -1.0, 1.0, 0.92, BELT), GLASS)
    for end in (5.253, -5.253):
        v.face(_across(end, -1.22, 1.22, 0.34, 0.55), TRIM)
    faces = _bus_faces()
    for i in (1, 5):
        for _, j, cell in _cells(faces[i], ((0, 0), (1, 1)), (0.07, 0.5, 0.9)):
            if j:
                v.glow(cell, CABIN)
            else:
                v.face(cell, GLASS)
        for _, _, cell in _cells(faces[i], ((0, 0), (1, 1)), (0.9, 1)):
            v.face(cell, CREAM)
    for i in (0, 6, 7):
        v.face(faces[i], GLASS)
    for i in (2, 3, 4):
        v.face(faces[i], CREAM)
    v.glow(_patch(faces[7], 0.12, 0.88, 0.79, 0.93, 0.02), BOARD)
    v.face(_patch(faces[3], 0.07, 0.93, 0.2, 0.68, 0.02), GLASS)
    _bus_roof(v)
    v.skin(_box_ring(-0.9, 0.9, -3.0, -0.4, ROOF), _box_ring(-0.8, 0.8, -2.85, -0.55, 3.033), CHROME, (False, True))
    _far_wheel(v, 1.233, 3.05, 0.48, 0.28, 0.34)
    _far_wheel(v, 1.233, -2.35, 0.48, 0.3, 0.34)
    _far_lamps(v, 5.25, (0.72, 1.0, 0.61, 0.73), (0.9, 1.07, 0.78, 1.12))


def build_vehicles() -> None:
    """The traffic's nodes of props.glb, each with its stand-in."""
    for name, full, far in (("car_taxi", _taxi, _taxi_far), ("car_sedan", _sedan, _sedan_far),
                            ("car_kei", _kei, _kei_far), ("car_van", _van, _van_far),
                            ("car_truck", _truck, _truck_far), ("car_bus", _bus, _bus_far)):
        for node, build in ((name, full), (f"{name}_far", far)):
            vehicle = _Vehicle()
            build(vehicle)
            vehicle.object(node)
