"""The rental bikes and what they stand in, for props.glb (docs/bikes.md).

A bike faces +Z with its origin on the ground halfway between the wheels. Its frame, wheels and cranks are models of
their own, so that the game can turn them under the player; `bike_far` is all of it in a few faces. The game colours
the parts painted with `tint` for the service whose bike it is.
"""
import numpy as np

import bikes
from meshes import Mesh, linear
from models import _bridge, _disc, _flag, _join, _sweep, paint

# where the wheels and cranks go, as src/bikes.ts puts them: (y, z)
WHEEL, REAR, FRONT, CRANK = 0.26, (0.26, -0.52), (0.26, 0.56), (0.28, -0.06)

TINT, SHADE = (0.95, 0.95, 0.95), (0.6, 0.6, 0.6)
STEEL, DARK, RUBBER, PALE = linear((168, 174, 180)), linear((44, 47, 52)), linear((26, 27, 30)), linear((226, 230, 232))
GREY, LAMP = linear((112, 118, 126)), linear((252, 250, 236))


def _mirrored(points):
    return [(-x, y, z) for x, y, z in points]


def _both(mesh: Mesh, corners, color) -> None:
    """A thin sheet, seen from both sides."""
    mesh.face(corners, color)
    mesh.face(corners[::-1], color)


def _pair(name: str, tinted: Mesh, kept: Mesh, smooth: float | None = 50) -> None:
    """One node of a part the game colours and one it leaves as it is."""
    _flag(tinted, 0.0)
    _flag(kept, 1.0)
    _join(name, *(m.object(name, paint(), smooth=smooth) for m in (tinted, kept) if not m.empty))


def _meshes() -> tuple[Mesh, Mesh]:
    return Mesh(uvs=True, colors=True), Mesh(uvs=True, colors=True)


def _mudguard(mesh: Mesh, hub, start: float, end: float) -> None:
    """A strip over a wheel, from one angle to another (degrees up from straight ahead)."""
    arc = [(hub[0] + 0.295 * np.sin(t), hub[1] + 0.295 * np.cos(t)) for t in np.radians(np.linspace(start, end, 6))]
    for (y0, z0), (y1, z1) in zip(arc, arc[1:]):
        _both(mesh, [(-0.032, y0, z0), (0.032, y0, z0), (0.032, y1, z1), (-0.032, y1, z1)], TINT)


def _basket(mesh: Mesh) -> None:
    low = [(x, 0.69, z) for x, z in ((-0.14, 0.5), (-0.14, 0.76), (0.14, 0.76), (0.14, 0.5))]
    top = [(x, 0.94, z) for x, z in ((-0.19, 0.46), (-0.19, 0.85), (0.19, 0.85), (0.19, 0.46))]
    _both(mesh, low, DARK)
    for i in range(4):
        j = (i + 1) % 4
        _both(mesh, [low[i], low[j], top[j], top[i]], DARK)
        mesh.tube(top[i], top[j], 0.012, 0.012, 4, GREY, caps=False)


def _frame() -> None:
    m, k = _meshes()
    # the low main tube one steps over, the seat tube, and the stays to the rear wheel
    _sweep(m, [(0, 0.66, 0.42), (0, 0.5, 0.35), (0, 0.36, 0.17), (0, 0.29, -0.04)], [0.032, 0.036, 0.038, 0.036], TINT, 6)
    m.tube((0, 0.27, -0.05), (0, 0.66, -0.2), 0.03, 0.03, 6, TINT)
    m.tube((0, 0.55, 0.455), (0, 0.8, 0.385), 0.034, 0.034, 6, TINT)
    for x in (-0.055, 0.055):
        m.tube((x, 0.28, -0.07), (x, *REAR), 0.014, 0.012, 4, TINT, caps=False)
        m.tube((x * 0.5, 0.62, -0.19), (x, *REAR), 0.013, 0.011, 4, TINT, caps=False)
        _sweep(m, [(x * 0.8, 0.57, 0.45), (x, 0.44, 0.49), (x, *FRONT)], [0.018, 0.017, 0.013], TINT, 4)
    _mudguard(m, REAR, 25, 200)
    _mudguard(m, FRONT, 40, 165)
    # the chain's cover, on the right
    m.box((-0.075, 0.24, -0.27), (0.02, 0.09, 0.5), SHADE, bottom=True)
    # the battery behind the seat tube, and the lock with its panel over the rear wheel
    battery = [(-0.045, 0.045), (0.045, 0.045), (0.045, -0.045), (-0.045, -0.045)]
    _bridge(k, [(x, 0.36, -0.15 + z) for x, z in battery], [(x, 0.66, -0.265 + z) for x, z in battery], DARK)
    k.box((0, 0.565, -0.56), (0.15, 0.07, 0.24), PALE, bottom=True)
    k.box((0, 0.635, -0.52), (0.09, 0.012, 0.12), DARK)
    k.box((0, 0.46, -0.735), (0.06, 0.05, 0.03), linear((196, 32, 30)), bottom=True)
    # saddle and handlebar
    k.tube((0, 0.66, -0.2), (0, 0.84, -0.27), 0.017, 0.017, 6, STEEL, caps=False)
    nose, seat = [(-0.022, 0.0), (0.022, 0.0), (0.09, -0.19), (0.075, -0.27), (-0.075, -0.27), (-0.09, -0.19)], []
    seat = [(x, z - 0.12) for x, z in nose]
    _bridge(k, [(x * 0.7, 0.835, z) for x, z in seat], [(x, 0.89, z) for x, z in seat], DARK)
    k.tube((0, 0.8, 0.385), (0, 1.0, 0.33), 0.018, 0.016, 6, STEEL, caps=False)
    bar = [(-0.17, 1.02, 0.29), (-0.08, 1.0, 0.33), (0.08, 1.0, 0.33), (0.17, 1.02, 0.29)]
    k.tube((-0.27, 1.02, 0.17), bar[0], 0.02, 0.018, 6, RUBBER)
    _sweep(k, bar, [0.013] * 4, STEEL, 5, (True, True))
    k.tube(bar[-1], (0.27, 1.02, 0.17), 0.018, 0.02, 6, RUBBER)
    _basket(k)
    k.box((0, 0.6, 0.53), (0.07, 0.07, 0.07), LAMP, bottom=True)
    _pair("bike", m, k)


def _wheel() -> None:
    """One wheel round its hub."""
    m, k = _meshes()
    sides = 16
    turn = np.linspace(0, 2 * np.pi, sides, endpoint=False)

    def ring(radius: float, x: float):
        return [(x, radius * np.sin(t), radius * np.cos(t)) for t in turn]

    tyre = [ring(WHEEL, 0.0), ring(WHEEL - 0.022, 0.02), ring(WHEEL - 0.045, 0.0), ring(WHEEL - 0.022, -0.02)]
    for a, b, color in zip(tyre, tyre[1:] + tyre[:1], (RUBBER, STEEL, STEEL, RUBBER)):
        for i in range(sides):
            j = (i + 1) % sides
            k.face([a[i], b[i], b[j], a[j]], color)
    for t in np.linspace(0, 2 * np.pi, 8, endpoint=False):
        x = 0.012 if round(t / (np.pi / 4)) % 2 else -0.012
        k.tube((x, 0, 0), (0, 0.22 * np.sin(t), 0.22 * np.cos(t)), 0.004, 0.004, 3, STEEL, caps=False)
    k.tube((-0.05, 0, 0), (0.05, 0, 0), 0.028, 0.028, 6, STEEL)
    _pair("bike_wheel", m, k, 40)


def _crank() -> None:
    """The cranks round their axle, the left pedal ahead."""
    m, k = _meshes()
    k.tube((-0.09, 0, 0), (0.09, 0, 0), 0.018, 0.018, 6, STEEL)
    for side in (1, -1):
        k.tube((side * 0.09, 0, 0), (side * 0.095, 0, side * 0.16), 0.012, 0.01, 4, STEEL)
        k.box((side * 0.145, -0.012, side * 0.16), (0.09, 0.024, 0.075), DARK, bottom=True)
    _pair("bike_crank", m, k, None)


def _far() -> None:
    m, k = _meshes()
    for y, z in (REAR, FRONT):
        _both(k, [(0, y + v, z + u) for u, v in _disc(WHEEL, 8)], GREY)
    bands = [((0.29, -0.06), (0.62, 0.43), 0.045), ((0.29, -0.06), (0.62, -0.19), 0.04), ((0.27, 0.55), (0.75, 0.4), 0.03),
             ((0.27, -0.52), (0.56, -0.2), 0.02)]
    for (y0, z0), (y1, z1), half in bands:
        away = np.array((z1 - z0, y0 - y1)) / np.hypot(y1 - y0, z1 - z0) * half
        _both(m, [(0, y0 - away[0], z0 - away[1]), (0, y0 + away[0], z0 + away[1]), (0, y1 + away[0], z1 + away[1]),
                  (0, y1 - away[0], z1 - away[1])], TINT)
    m.box((0, 0.53, -0.56), (0.07, 0.05, 0.45), TINT)
    k.box((0, 0.84, -0.27), (0.14, 0.05, 0.25), DARK)
    k.box((0, 0.69, 0.65), (0.33, 0.25, 0.34), DARK, bottom=True)
    k.box((0, 0.99, 0.24), (0.54, 0.035, 0.05), DARK)
    _pair("bike_far", m, k, None)


def _dock() -> None:
    """What holds one bike by its front wheel, its origin on the ground in the middle of the front of its place."""
    m, k = _meshes()
    back = -bikes.DEPTH
    k.box((0, 0, back + 0.32), (0.2, 0.035, 0.62), GREY)
    for x in (-0.06, 0.06):
        _sweep(k, [(x, 0.03, back + 0.58), (x, 0.34, back + 0.5), (x, 0.36, back + 0.2), (x, 0.03, back + 0.1)], [0.014] * 4,
               STEEL, 4)
    # the lit head of the lock, in the service's colour
    m.box((0, 0.035, back + 0.03), (0.17, 0.5, 0.09), TINT)
    k.box((0, 0.44, back + 0.078), (0.11, 0.06, 0.01), PALE)
    _pair("bike_dock", m, k, None)


def _sign() -> None:
    """The board with the service's name, written on by the game between y 1.5 and 2.05 of its front."""
    m, k = _meshes()
    k.box((0, 0, 0), (0.44, 0.05, 0.3), GREY)
    for x in (-0.19, 0.19):
        k.tube((x, 0.05, 0), (x, 2.1, 0), 0.02, 0.02, 6, STEEL)
    m.box((0, 1.5, 0), (0.5, 0.55, 0.06), TINT, bottom=True)
    k.box((0, 0.85, 0), (0.42, 0.6, 0.035), PALE, bottom=True)
    # how it works, too small to read: lines, and a map
    for i, wide in enumerate((0.3, 0.24, 0.28)):
        y = 1.36 - i * 0.055
        k.face([(-0.16, y, 0.02), (-0.16 + wide, y, 0.02), (-0.16 + wide, y + 0.022, 0.02), (-0.16, y + 0.022, 0.02)], GREY)
    k.face([(-0.16, 0.92, 0.02), (0.16, 0.92, 0.02), (0.16, 1.18, 0.02), (-0.16, 1.18, 0.02)], linear((176, 206, 178)))
    k.face([(-0.16, 1.02, 0.022), (0.16, 1.07, 0.022), (0.16, 1.1, 0.022), (-0.16, 1.05, 0.022)], PALE)
    k.face([(0.0, 0.92, 0.022), (0.03, 0.92, 0.022), (-0.03, 1.18, 0.022), (-0.06, 1.18, 0.022)], PALE)
    _pair("bike_sign", m, k, None)


def build_bikes() -> None:
    _frame()
    _wheel()
    _crank()
    _far()
    _dock()
    _sign()
