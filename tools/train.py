"""A line's train in train.glb (docs/railway.md), in a few thousand faces and with no badges: the Yamanote Line's E235, the
Keikyu Line's 1000 series, red with a white band along the windows, the silver ones of the two Chuo Lines with a band in the
colour of each, or those of the two lines under the streets, the Marunouchi Line's red and the Ginza Line's yellow.

A car's frame as in train_spec.py: origin on the rails' top in the middle of the car, +Z the way it goes, +X to its left.
Vertex-coloured: the outside in the material `paint`, the inside in `cabin`, so that the game can light it at night, and
what shines in materials glow_<name> that carry their colour as emission. Nodes: `car`, `cab`,
their outsides alone `car_far` and `cab_far`, one `door` leaf centred on x = z = 0, and the panels the game draws on:
`screen`, `dest` (on the sides) and `dest_front` (the cab only).
"""
import math
from dataclasses import dataclass

import numpy as np

from area import KEIKYU
from meshes import Mesh, export_glb, linear, material, reset_scene
from models import _join
from train_spec import (BODY, BOGIE, CAB, CAR_LENGTH, CEILING, DOOR_HEIGHT, DOOR_WIDTH, DOORS, FLOOR, GANGWAY, HEIGHT,
                        INNER, SEAT_FRONT, WIDTH, benches)

UP, DOWN, FRONT, BACK, LEFT, RIGHT = (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1), (-1, 0, 0), (1, 0, 0)

SILVER, STEEL, SHADE, ROOF_GREY = (196, 202, 208), (170, 176, 184), (118, 124, 132), (148, 152, 158)
GREEN, GREEN_LIGHT, BLACK, RUBBER = (108, 184, 48), (178, 222, 100), (16, 18, 22), (42, 44, 50)
UNDER, TYRE, BROWN = (50, 52, 58), (30, 30, 34), (112, 62, 46)
LINING, CEILING_WHITE, FLOORING, THRESHOLD = (228, 229, 226), (238, 238, 236), (122, 116, 110), (232, 190, 40)
SEAT_BASE, PARTITION = (150, 154, 158), (232, 234, 230)
STRAP, POLE, DESK = (224, 224, 218), (188, 192, 198), (64, 68, 76)
POSTERS = [(214, 62, 54), (240, 190, 40), (40, 118, 190), (46, 154, 110), (226, 100, 150), (236, 232, 222),
           (90, 74, 150), (240, 134, 44)]
# what shines, by material glow_<name>
GLOWS = {"lamp": (255, 250, 238), "window": (255, 232, 188), "head": (255, 244, 214), "tail": (232, 40, 32),
         "screen": (150, 200, 255), "dest": (190, 236, 120)}

OUTER = WIDTH / 2
HALF = BODY / 2
# heights over the rails: the body's lower edge, the floor, the ceiling, where the roof starts to round off
SKIRT, TOP, EDGE = 0.95, FLOOR + CEILING, 3.34
DOOR_TOP = FLOOR + DOOR_HEIGHT
WINDOW = (FLOOR + 0.84, FLOOR + 1.86)
# the white band along the windows
BAND = (WINDOW[0] - 0.09, WINDOW[1] + 0.07)
# half the width of the front between its rounded edges, and of the roof's flat top
FACE_HALF, ROOF_HALF = OUTER - 0.115, OUTER - 0.255


@dataclass(frozen=True)
class Look:
    """How the train of a line is painted. `side`, `face`: its outside, and its front below the windscreen; `seats`: every
    other one; `bands`: heights over the rails of the stripes along it, in the colour `stripe`, which goes across the front too if
    it is `crossed`. Without any it is green beside the doors. `roof`: its top, and the edges of that."""

    side: tuple
    face: tuple
    seats: tuple
    bands: tuple = ()
    stripe: tuple = GREEN
    crossed: bool = True
    roof: tuple = (ROOF_GREY, STEEL)


def _silver(stripe: tuple, seats: tuple) -> Look:
    return Look(SILVER, BLACK, seats, ((FLOOR + 0.46, FLOOR + 0.74), (3.0, 3.1)), stripe)


LOOKS = {
    "JY": Look(SILVER, BLACK, ((86, 146, 62), (68, 122, 50))),
    "KK": Look((190, 24, 40), (190, 24, 40), ((178, 40, 52), (150, 30, 44)), (BAND,), (240, 238, 230)),
    "JC": _silver((241, 90, 34), ((196, 92, 52), (168, 74, 42))),
    "JB": _silver((255, 212, 0), ((70, 116, 170), (54, 96, 146))),
    # scarlet all round, with a white wave along the roof's edge in reality: a white line here
    "M": Look((214, 24, 34), (214, 24, 34), ((176, 40, 52), (148, 30, 44)), ((3.12, 3.2),), (240, 238, 230)),
    # lemon yellow under a brown roof, as the first trains under Tokyo were, with seats like the bricks that Ginza was built of
    "G": Look((246, 196, 34), (246, 196, 34), ((182, 96, 66), (158, 80, 56)), ((3.2, EDGE),), BROWN, False, (BROWN, BROWN)),
}
# where along a side its destination board is, over a window
BOARD = 0.0 if len(DOORS) % 2 == 0 else -DOORS[-1] / 2
# the lower edge of the luggage racks, and of the rail the straps hang from
RACK, STRAP_RAIL = FLOOR + 1.9, FLOOR + 1.98


class _Model:
    """One node: faces gathered by material. `saloon`: what lies wholly within the car's saloon is its inside."""

    def __init__(self, look: Look, saloon: bool = False):
        self.look = look
        self.meshes: dict = {}
        self.saloon = saloon

    def mesh(self, name: str) -> Mesh:
        uvs = name in ("glow_screen", "glow_dest")
        return self.meshes.setdefault(name, Mesh(uvs=uvs, colors=True))

    def face(self, pts, rgb, facing, glow: str | None = None) -> None:
        """A polygon turned towards `facing`, of paint, or shining in the material glow_<glow>."""
        pts = [tuple(float(v) for v in p) for p in pts]
        normal = np.cross(np.subtract(pts[1], pts[0]), np.subtract(pts[-1], pts[0]))
        if np.dot(normal, facing) < 0:
            pts = pts[::-1]
        name = "cabin" if self.saloon and _within(pts) else "paint"
        self.mesh(f"glow_{glow}" if glow else name).face(pts, (1.0, 1.0, 1.0) if glow else linear(rgb))

    def x(self, x, z0, z1, y0, y1, rgb, facing, **kw) -> None:
        """A rectangle across x, seen along it."""
        self.face([(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)], rgb, facing, **kw)

    def y(self, y, x0, x1, z0, z1, rgb, facing=UP, **kw) -> None:
        self.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], rgb, facing, **kw)

    def z(self, z, x0, x1, y0, y1, rgb, facing=FRONT, **kw) -> None:
        self.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], rgb, facing, **kw)

    def box(self, x0, x1, y0, y1, z0, z1, rgb, sides: str = "fblrtd", **kw) -> None:
        """A box with only the sides named: front (+z), back, left (-x), right, top and down."""
        x0, x1 = sorted((x0, x1))
        z0, z1 = sorted((z0, z1))
        for name, draw in (("f", lambda: self.z(z1, x0, x1, y0, y1, rgb, FRONT, **kw)),
                           ("b", lambda: self.z(z0, x0, x1, y0, y1, rgb, BACK, **kw)),
                           ("l", lambda: self.x(x0, z0, z1, y0, y1, rgb, LEFT, **kw)),
                           ("r", lambda: self.x(x1, z0, z1, y0, y1, rgb, RIGHT, **kw)),
                           ("t", lambda: self.y(y1, x0, x1, z0, z1, rgb, UP, **kw)),
                           ("d", lambda: self.y(y0, x0, x1, z0, z1, rgb, DOWN, **kw))):
            if name in sides:
                draw()

    def panel(self, name: str, pts, facing) -> None:
        """A panel the game draws on, its corners given as the viewer sees them: top left, top right, bottom right,
        bottom left. UVs run 0..1 across it and down it."""
        uv = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
        pts = [tuple(map(float, p)) for p in pts]
        normal = np.cross(np.subtract(pts[1], pts[0]), np.subtract(pts[-1], pts[0]))
        if np.dot(normal, facing) < 0:
            pts, uv = pts[::-1], uv[::-1]
        self.mesh(f"glow_{name}").face(pts, (1.0, 1.0, 1.0), uv)

    def object(self, name: str, materials: dict) -> None:
        """One node with a primitive for each material used."""
        for mesh in self.meshes.values():
            mesh.uv1 = []  # TEXCOORD_0 alone, and only on the panels
        _join(name, *[m.object(name, materials[key]) for key, m in self.meshes.items()])


def _within(pts: list) -> bool:
    """Is all of a face inside a car's saloon or gangways?"""
    return all(abs(x) <= INNER + 1e-6 and FLOOR - 1e-6 <= y <= TOP + 1e-6 and abs(z) <= CAR_LENGTH / 2 + 1e-6
               for x, y, z in pts)


def _wall(m: _Model, x: float, facing, z0: float, z1: float, y0: float, y1: float, rgb, holes: list) -> None:
    """The rectangle from z0 to z1 and y0 to y1 across x, without those of the `holes` (z0, z1, y0, y1) that reach into it."""
    start = z0
    for a, b, low, high in sorted(holes):
        if high <= y0 or low >= y1:
            continue
        m.x(x, start, a, y0, y1, rgb, facing)
        if low > y0:
            m.x(x, a, b, y0, low, rgb, facing)
        if high < y1:
            m.x(x, a, b, high, y1, rgb, facing)
        start = b
    m.x(x, start, z1, y0, y1, rgb, facing)


def _reveal(m: _Model, side: int, a: float, b: float, low: float, high: float, rgb, sill: bool = True) -> None:
    """The four faces between the skin and the lining round an opening."""
    x0, x1 = sorted((side * INNER, side * OUTER))
    m.z(a, x0, x1, low, high, rgb, FRONT)
    m.z(b, x0, x1, low, high, rgb, BACK)
    m.y(high, x0, x1, a, b, rgb, DOWN)
    if sill:
        m.y(low, x0, x1, a, b, rgb, UP)


def _openings(front: float) -> tuple[list, list]:
    """(doorways, windows) along a side whose saloon reaches to `front`: the (z0, z1) of each."""
    doors = [(z - DOOR_WIDTH / 2, z + DOOR_WIDTH / 2) for z in DOORS]
    windows = []
    for z0, z1 in benches():
        # clear of the green beside the doorways
        a, b = z0 + 0.33, min(z1 - 0.33, front - 0.14)
        if b - a > 0.6:
            windows.append((round(a, 3), round(b, 3)))
    return doors, windows


def _side(m: _Model, side: int, front: float) -> None:
    """One side of a car, outside and in: the doorways open, and large windows without glass."""
    outward, inward = (RIGHT, LEFT) if side > 0 else (LEFT, RIGHT)
    doors, windows = _openings(front)
    holes = [(a, b, FLOOR, DOOR_TOP) for a, b in doors] + [(a, b, *WINDOW) for a, b in windows]
    _wall(m, side * OUTER, outward, -HALF, HALF, SKIRT, EDGE, m.look.side, holes)
    for band in m.look.bands:
        _wall(m, side * (OUTER + 0.004), outward, -HALF, HALF, *band, m.look.stripe, holes)
    _wall(m, side * INNER, inward, -HALF, front, FLOOR, TOP, LINING, holes)
    for a, b in doors:
        _reveal(m, side, a, b, FLOOR, DOOR_TOP, STEEL, sill=False)
        # the sill one steps over, edged yellow
        m.y(FLOOR, *sorted((side * INNER, side * OUTER)), a, b, THRESHOLD)
        # the E235's green beside each doorway, with the dots that fade out of it
        for z, k in () if m.look.bands else ((a, -1), (b, 1)):
            m.x(side * (OUTER + 0.004), z, z + k * 0.22, SKIRT, EDGE, GREEN, outward)
            for i in range(8):
                y, size = SKIRT + 0.18 + i * 0.3, 0.1 * (1 - i / 10)
                m.x(side * (OUTER + 0.004), z + k * 0.25, z + k * (0.25 + size), y, y + size, GREEN_LIGHT, outward)
    for a, b in windows:
        _reveal(m, side, a, b, *WINDOW, RUBBER)
        if b - a > 2.0:
            middle = (a + b) / 2
            m.box(side * (INNER + 0.02), side * (OUTER - 0.02), *WINDOW, middle - 0.03, middle + 0.03, SHADE, "fblr")
    # a dark band over the windows and a green line under the roof
    m.x(side * (OUTER + 0.003), -HALF, HALF, 3.14, 3.2, SHADE, outward)


def _shell(m: _Model, front: float) -> None:
    """Sides, roof, floor and ceiling of a car whose saloon reaches to `front`."""
    for side in (-1, 1):
        _side(m, side, front)
        x = side * OUTER
        shoulder = (side * ROOF_HALF, HEIGHT - 0.06)
        m.face([(x, EDGE, -HALF), (x, EDGE, HALF), (*shoulder, HALF), (*shoulder, -HALF)], m.look.roof[1],
               (side, 1, 0))
    m.y(HEIGHT - 0.06, -ROOF_HALF, ROOF_HALF, -HALF, HALF, m.look.roof[0])
    # the air conditioners on the roof
    m.box(-0.8, 0.8, HEIGHT - 0.06, HEIGHT, -2.4, 2.4, SHADE, "fblrt")
    m.y(FLOOR, -INNER, INNER, -HALF, front, FLOORING)
    m.y(TOP, -INNER, INNER, -HALF, front, CEILING_WHITE, DOWN)
    # under the floor: the skirt's underside and what hangs from the car
    m.y(SKIRT, -OUTER, OUTER, -HALF, HALF, UNDER, DOWN)
    for z0, z1, low in ((-4.6, -1.0, 0.46), (-0.4, 2.0, 0.54), (2.6, 4.8, 0.42)):
        m.box(-1.3, 1.3, low, SKIRT, z0 * BOGIE / 7, z1 * BOGIE / 7, UNDER, "fblrd")
    for z in (-BOGIE, BOGIE):
        _bogie(m, z)


def _bogie(m: _Model, z: float) -> None:
    m.box(-1.05, 1.05, 0.34, 0.72, z - 1.5, z + 1.5, UNDER)
    for dz in (-1.05, 1.05):
        for side in (-1, 1):
            turns = np.linspace(0, 2 * math.pi, 11)[:-1]
            ring = [(0.43 + 0.43 * math.sin(a), z + dz + 0.43 * math.cos(a)) for a in turns]
            x, inner = side * 0.66, side * 0.54
            m.face([(x, y, zz) for y, zz in ring], TYRE, (side, 0, 0))
            for (y0, z0), (y1, z1) in zip(ring, ring[1:] + ring[:1]):
                m.face([(x, y0, z0), (x, y1, z1), (inner, y1, z1), (inner, y0, z0)], STEEL,
                       (0, y0 + y1 - 0.86, z0 + z1 - 2 * (z + dz)))


def _bench(m: _Model, side: int, z0: float, z1: float) -> None:
    """A bench along the side with its back to the windows, a panel and a pole at either end."""
    inward = LEFT if side > 0 else RIGHT
    count = max(int((z1 - z0) / 0.46 + 0.01), 1)
    each = (z1 - z0) / count
    for i in range(count):
        a, b = z0 + i * each + 0.012, z0 + (i + 1) * each - 0.012
        rgb = m.look.seats[i % 2]
        m.box(side * INNER, side * SEAT_FRONT, FLOOR + 0.3, FLOOR + 0.45, a, b, rgb, "fbtdl" if side > 0 else "fbtdr")
        m.box(side * INNER, side * (INNER - 0.12), FLOOR + 0.45, FLOOR + 0.8, a, b, rgb, "fbtlr")
    m.x(side * (SEAT_FRONT + 0.1), z0, z1, FLOOR, FLOOR + 0.3, SEAT_BASE, inward)
    for z in (z0 - 0.025, z1 + 0.025):
        m.box(side * INNER, side * (SEAT_FRONT - 0.02), FLOOR, FLOOR + 1.15, z - 0.02, z + 0.02, PARTITION)
        m.box(side * INNER, side * (INNER - 0.1), FLOOR + 1.15, RACK, z - 0.02, z + 0.02, PARTITION)
        m.box(side * (SEAT_FRONT - 0.03), side * (SEAT_FRONT + 0.008), FLOOR, TOP, z - 0.018, z + 0.018, POLE, "fblr")
    # the luggage rack: two bars and their brackets
    for x in (INNER - 0.3, INNER - 0.16):
        m.box(side * x, side * (x + 0.035), RACK, RACK + 0.025, z0, z1, POLE, "fblrtd")
    for i in range(int((z1 - z0) / 1.2) + 2):
        z = z0 + (z1 - z0) * i / (int((z1 - z0) / 1.2) + 1)
        m.box(side * INNER, side * (INNER - 0.32), RACK - 0.015, RACK, z - 0.012, z + 0.012, POLE, "fblrtd")
    # the straps: a band and a ring to hold, from their rail
    x = side * (SEAT_FRONT - 0.12)
    m.box(x - 0.016, x + 0.016, STRAP_RAIL, STRAP_RAIL + 0.03, z0, z1, POLE, "lrtd")
    for i in range(int((z1 - z0) / 0.5)):
        z = z0 + 0.3 + i * 0.5
        m.box(x - 0.012, x + 0.012, STRAP_RAIL - 0.2, STRAP_RAIL, z - 0.02, z + 0.02, STRAP, "fblr")
        low, high = STRAP_RAIL - 0.33, STRAP_RAIL - 0.2
        for y0, y1, za, zb in ((high - 0.02, high, -0.065, 0.065), (low, low + 0.022, -0.065, 0.065),
                               (low, high, -0.07, -0.048), (low, high, 0.048, 0.07)):
            m.box(x - 0.016, x + 0.016, y0, y1, z + za, z + zb, STRAP, "fblrtd")


def _boards(m: _Model, front: float) -> None:
    """Posters: over the windows, and hung across under the ceiling."""
    colour = 0
    doors, windows = _openings(front)
    for side in (-1, 1):
        inward = LEFT if side > 0 else RIGHT
        for a, b in windows:
            for i in range(max(int((b - a) / 1.0), 1)):
                z = a + i * 1.05
                colour = (colour + 3) % len(POSTERS)
                m.x(side * (INNER - 0.006), z, min(z + 0.9, b), FLOOR + 2.02, TOP - 0.04, POSTERS[colour], inward)
                m.x(side * (INNER - 0.008), z + 0.08, min(z + 0.6, b), FLOOR + 2.1, FLOOR + 2.15, LINING, inward)
    for z in [(a + b) / 2 for a, b in zip(DOORS, DOORS[1:])]:
        colour = (colour + 1) % len(POSTERS)
        for x in (-0.42, 0.42):
            m.box(x - 0.36, x + 0.36, TOP - 0.3, TOP - 0.05, z - 0.006, z + 0.006, POSTERS[colour], "fb")
            for k, facing in ((0.007, FRONT), (-0.007, BACK)):
                m.z(z + k, x - 0.28, x + 0.18, TOP - 0.16, TOP - 0.11, CEILING_WHITE, facing)


def _lights(m: _Model, front: float) -> None:
    for x in (-0.66, 0.66):
        m.y(TOP - 0.008, x - 0.08, x + 0.08, -HALF + 0.2, front - 0.2, None, DOWN, glow="lamp")


def _end(m: _Model, end: int) -> None:
    """The end wall of a car and its half of the gangway to the next one."""
    z, outer = end * HALF, end * CAR_LENGTH / 2
    inward, outward = (BACK, FRONT) if end > 0 else (FRONT, BACK)
    top = FLOOR + 1.98
    for x0, x1 in ((-INNER, -GANGWAY), (GANGWAY, INNER)):
        m.z(z - end * 0.04, x0, x1, FLOOR, TOP, LINING, inward)
    m.z(z - end * 0.04, -GANGWAY, GANGWAY, top, TOP, LINING, inward)
    for x0, x1 in ((-OUTER, -GANGWAY - 0.1), (GANGWAY + 0.1, OUTER)):
        m.z(z, x0, x1, SKIRT, EDGE, SHADE, outward)
    m.z(z, -GANGWAY - 0.1, GANGWAY + 0.1, top + 0.1, EDGE, SHADE, outward)
    m.z(z, -ROOF_HALF, ROOF_HALF, EDGE, HEIGHT - 0.06, SHADE, outward)
    # the gangway: floor, ceiling and bellows
    m.y(FLOOR, -GANGWAY, GANGWAY, z - end * 0.04, outer, SHADE)
    m.y(top, -GANGWAY, GANGWAY, z - end * 0.04, outer, LINING, DOWN)
    for side in (-1, 1):
        x = side * GANGWAY
        m.x(x, z - end * 0.04, outer, FLOOR, top, LINING, LEFT if side > 0 else RIGHT)
        m.x(x + side * 0.1, z, outer, SKIRT, top + 0.1, RUBBER, RIGHT if side > 0 else LEFT)
    m.y(top + 0.1, -GANGWAY - 0.1, GANGWAY + 0.1, z, outer, RUBBER)


def _cab(m: _Model) -> None:
    """The front end: the driver's desk behind a partition with windows, and the black face with its screen."""
    z = HALF
    # the partition: a door in the middle and a window on either side of it, open so that one sees ahead
    for x0, x1, low, high in ((-INNER, -0.34, FLOOR + 0.95, FLOOR + 1.9), (0.34, INNER, FLOOR + 0.95, FLOOR + 1.9),
                              (-0.34, 0.34, FLOOR + 1.0, FLOOR + 1.85)):
        # white towards the saloon, dark towards the windscreen, so that from outside it reads as glass
        for face, facing, rgb in ((CAB, BACK, LINING), (CAB + 0.05, FRONT, DESK)):
            m.z(face, x0, x1, FLOOR, low, rgb, facing)
            m.z(face, x0, x1, high, TOP, rgb, facing)
            m.z(face, x0, x0 + 0.08, low, high, rgb, facing)
            m.z(face, x1 - 0.08, x1, low, high, rgb, facing)
    m.z(CAB - 0.01, -0.3, 0.3, FLOOR, FLOOR + 0.98, PARTITION, BACK)
    m.y(FLOOR, -INNER, INNER, CAB, z - 0.06, SHADE)
    m.y(TOP, -INNER, INNER, CAB, z - 0.06, DESK, DOWN)
    for side in (-1, 1):
        m.x(side * INNER, CAB, z - 0.06, FLOOR, TOP, DESK, LEFT if side > 0 else RIGHT)
    m.box(-1.2, 1.2, FLOOR, FLOOR + 0.82, z - 0.65, z - 0.06, DESK)
    for x, rgb in ((-0.7, (60, 130, 90)), (-0.3, (70, 110, 180)), (0.45, (90, 90, 96))):
        m.box(x, x + 0.26, FLOOR + 0.82, FLOOR + 0.94, z - 0.61, z - 0.55, rgb)
    # the face: black round its windscreen, with the colour of the body about it
    low, high, wide = FLOOR + 0.82, FLOOR + 2.02, 1.12
    for face, facing, rgb, below in ((z, FRONT, BLACK, m.look.face), (z - 0.06, BACK, DESK, DESK)):
        m.z(face, -FACE_HALF, FACE_HALF, SKIRT, low, below, facing)
        m.z(face, -FACE_HALF, FACE_HALF, high, EDGE, rgb, facing)
        for side in (-1, 1):
            m.z(face, side * wide, side * FACE_HALF, low, high, rgb, facing)
        # its rounded corners
        for sx in (-1, 1):
            for y, k in ((low, 1), (high, -1)):
                corner = [(sx * wide, y, face), (sx * (wide - 0.24), y, face), (sx * wide, y + k * 0.24, face)]
                m.face(corner, rgb, facing)
    for side in (-1, 1):
        m.z(z, side * FACE_HALF, side * OUTER, SKIRT, EDGE, m.look.side)
        m.z(z + 0.004, side * 0.92, side * 1.2, SKIRT + 0.3, SKIRT + 0.44, None, FRONT, glow="head")
        m.z(z + 0.004, side * 0.62, side * 0.84, SKIRT + 0.3, SKIRT + 0.44, None, FRONT, glow="tail")
    m.face([(-OUTER, EDGE, z), (OUTER, EDGE, z), (ROOF_HALF, HEIGHT - 0.06, z), (-ROOF_HALF, HEIGHT - 0.06, z)], BLACK, FRONT)
    if m.look.bands and m.look.crossed:
        m.z(z + 0.003, -OUTER, OUTER, BAND[0] - 0.2, BAND[0], m.look.stripe)
    elif not m.look.bands:
        # the green along the bottom of the face, and its dots
        m.z(z + 0.003, -FACE_HALF, FACE_HALF, SKIRT, SKIRT + 0.16, GREEN)
        for i in range(22):
            x = -1.32 + i * 0.122
            m.z(z + 0.003, x, x + 0.05, SKIRT + 0.19, SKIRT + 0.24, GREEN_LIGHT)
    m.box(-1.2, 1.2, 0.5, SKIRT, z - 0.35, z - 0.05, UNDER, "fblrd")


def _car(look: Look, cab: bool) -> _Model:
    """A car, a middle one or the one that leads."""
    m = _Model(look, saloon=True)
    front = CAB if cab else HALF
    _shell(m, front)
    for z0, z1 in benches():
        if z1 < front:
            for side in (-1, 1):
                _bench(m, side, z0, z1)
    _boards(m, front)
    _lights(m, front)
    _end(m, -1)
    if cab:
        _cab(m)
    else:
        _end(m, 1)
    return m


def _screens(look: Look) -> _Model:
    """Over every doorway, inside."""
    m = _Model(look)
    for side in (-1, 1):
        x, inward = side * (INNER - 0.012), LEFT if side > 0 else RIGHT
        for z in DOORS:
            # as seen from the aisle: the viewer's left is +z on the left side of the car and -z on the right
            a, b = z + side * 0.44, z - side * 0.44
            y0, y1 = DOOR_TOP + 0.06, DOOR_TOP + 0.3
            m.panel("screen", [(x, y1, a), (x, y1, b), (x, y0, b), (x, y0, a)], inward)
    return m


def _destinations(look: Look) -> tuple[_Model, _Model]:
    """The destination boards over a window in the middle of either side, and on the cab's face."""
    sides, front = _Model(look), _Model(look)
    for side in (-1, 1):
        x, outward = side * (OUTER + 0.008), RIGHT if side > 0 else LEFT
        a, b = BOARD + side * 0.6, BOARD - side * 0.6
        sides.panel("dest", [(x, 3.31, a), (x, 3.31, b), (x, 3.07, b), (x, 3.07, a)], outward)
    z = HALF + 0.008
    front.panel("dest", [(-0.7, 3.4, z), (0.7, 3.4, z), (0.7, 3.2, z), (-0.7, 3.2, z)], FRONT)
    return sides, front


def _far(look: Look, cab: bool) -> _Model:
    """The outside alone, for a train seen from afar: doors drawn on and the windows lit."""
    m = _Model(look)
    for side in (-1, 1):
        x, outward = side * OUTER, RIGHT if side > 0 else LEFT
        m.x(x, -HALF, HALF, SKIRT, EDGE, look.side, outward)
        for band in look.bands:
            m.x(side * (OUTER + 0.015), -HALF, HALF, *band, look.stripe, outward)
        m.face([(x, EDGE, -HALF), (x, EDGE, HALF), (side * ROOF_HALF, HEIGHT, HALF), (side * ROOF_HALF, HEIGHT, -HALF)],
               look.roof[1], (side, 1, 0))
        doors, windows = _openings(HALF)
        for a, b in windows:
            m.x(side * (OUTER + 0.02), a, b, *WINDOW, None, outward, glow="window")
        for a, b in doors:
            m.x(side * (OUTER + 0.02), a, b, FLOOR, DOOR_TOP, STEEL if look.side == SILVER else look.side, outward)
            for band in look.bands if look.side == SILVER else ():
                m.x(side * (OUTER + 0.022), a, b, *band, look.stripe, outward)
            for p, q in () if look.bands else ((a - 0.22, a), (b, b + 0.22)):
                m.x(side * (OUTER + 0.025), p, q, SKIRT, EDGE, GREEN, outward)
            for p, q in ((a + 0.1, a + 0.55), (b - 0.55, b - 0.1)):
                m.x(side * (OUTER + 0.04), p, q, WINDOW[0], WINDOW[1], None, outward, glow="window")
    m.y(HEIGHT, -ROOF_HALF, ROOF_HALF, -HALF, HALF, look.roof[0])
    for z in (-HALF, HALF):
        facing = FRONT if z > 0 else BACK
        black = cab and z > 0
        m.z(z, -OUTER, OUTER, SKIRT, BAND[0], look.face if black else SHADE, facing)
        m.z(z, -OUTER, OUTER, BAND[0], EDGE, BLACK if black else SHADE, facing)
        m.face([(-OUTER, EDGE, z), (OUTER, EDGE, z), (ROOF_HALF, HEIGHT, z), (-ROOF_HALF, HEIGHT, z)], BLACK if black else SHADE,
               facing)
    for z in (-BOGIE, BOGIE):
        m.box(-1.05, 1.05, 0.05, SKIRT, z - 1.5, z + 1.5, UNDER, "fblr")
    m.box(-1.2, 1.2, 0.46, SKIRT, -4.6 * BOGIE / 7, 4.8 * BOGIE / 7, UNDER, "fblr")
    if cab:
        for side in (-1, 1):
            m.z(HALF + 0.01, side * 0.92, side * 1.2, SKIRT + 0.3, SKIRT + 0.44, None, FRONT, glow="head")
        if look.bands and look.crossed:
            m.z(HALF + 0.01, -OUTER, OUTER, BAND[0] - 0.2, BAND[0], look.stripe)
        elif not look.bands:
            m.z(HALF + 0.01, -FACE_HALF, FACE_HALF, SKIRT, SKIRT + 0.16, GREEN)
    return m


def _door(look: Look) -> _Model:
    """One leaf of a doorway, centred on x = z = 0, in the colours of the sides, its window open."""
    m = _Model(look)
    half, t = DOOR_WIDTH / 4, 0.022
    low, high = FLOOR + 0.86, FLOOR + 1.82
    for x, facing in ((t, RIGHT), (-t, LEFT)):
        holes = [(-half + 0.07, half - 0.07, low, high)]
        _wall(m, x, facing, -half, half, FLOOR, DOOR_TOP, look.side, holes)
    for x, facing in ((t + 0.003, RIGHT), (-t - 0.003, LEFT)):
        for band in look.bands:
            if band[0] < DOOR_TOP:
                _wall(m, x, facing, -half, half, *band, look.stripe, [(-half + 0.07, half - 0.07, low, high)])
        if look.bands:
            continue
        # which side of the car the leaf goes on is the game's business: green and dots on both faces
        m.x(x, -half + 0.03, half - 0.03, FLOOR + 0.05, FLOOR + 0.52, GREEN, facing)
        for row in range(3):
            y, size = FLOOR + 0.57 + row * 0.085, 0.05 - row * 0.012
            for i in range(5):
                z = -half + 0.06 + i * 0.12
                m.x(x, z, z + size, y, y + size, GREEN_LIGHT, facing)
    for z, facing in ((-half + 0.07, FRONT), (half - 0.07, BACK)):
        m.z(z, -t, t, low, high, RUBBER, facing)
    m.y(low, -t, t, -half + 0.07, half - 0.07, RUBBER)
    m.y(high, -t, t, -half + 0.07, half - 0.07, RUBBER, DOWN)
    # its edges, rubber where the two leaves meet
    for z, facing in ((-half, BACK), (half, FRONT)):
        m.z(z, -t, t, FLOOR, DOOR_TOP, RUBBER, facing)
    return m


def _materials() -> dict:
    out = {name: material(name, vertex_colored=True, roughness=0.6) for name in ("paint", "cabin")}
    for name, rgb in GLOWS.items():
        out[f"glow_{name}"] = material(f"glow_{name}", rgb=rgb, vertex_colored=True, emissive=rgb)
    for mat in out.values():
        mat.use_backface_culling = True
    return out


def build_train(path, line: str = "KK" if KEIKYU else "JY") -> None:
    """train.glb, uncompressed: the train of the line whose stations' numbers have those letters."""
    look = LOOKS[line]
    reset_scene()
    materials = _materials()
    for name, cab in (("car", False), ("cab", True)):
        _car(look, cab).object(name, materials)
        _far(look, cab).object(f"{name}_far", materials)
    _door(look).object("door", materials)
    _screens(look).object("screen", materials)
    sides, front = _destinations(look)
    sides.object("dest", materials)
    front.object("dest_front", materials)
    export_glb(path)
