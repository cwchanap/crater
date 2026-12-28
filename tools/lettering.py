"""Characters as shapes, for words that are built with the model they stand on. Everything else has a sign (places.py)."""
from collections.abc import Callable
from functools import lru_cache
from pathlib import Path

import bpy
import numpy as np
import shapely
from shapely import affinity

from drawing import Frame

# comes with Blender; a character of it at size 1 is this wide
FONT, WIDE = "Noto Sans CJK Regular.woff2", 0.335
# m between the cuts along which a character is bent round a drum: across and up
STRIPS = (0.3, 0.6)


@lru_cache(maxsize=None)
def character(char: str, bold: float):
    """The shape of one character about its middle, as wide as 1, its strokes `bold` thicker to either side."""
    curve = bpy.data.curves.new("character", "FONT")
    curve.font = bpy.data.fonts.load(str(Path(bpy.utils.system_resource("DATAFILES")) / "fonts" / FONT), check_existing=True)
    curve.body, curve.offset, curve.resolution_u = char, bold * WIDE, 2
    text = bpy.data.objects.new("character", curve)
    mesh = text.to_mesh()
    mesh.calc_loop_triangles()
    points = np.array([v.co[:2] for v in mesh.vertices]) / WIDE
    shape = shapely.union_all([shapely.Polygon(points[list(t.vertices)]) for t in mesh.loop_triangles])
    text.to_mesh_clear()
    bpy.data.objects.remove(text)
    bpy.data.curves.remove(curve)
    x0, y0, x1, y1 = shape.bounds
    return shapely.simplify(affinity.translate(shape, -(x0 + x1) / 2, -(y0 + y1) / 2), 0.02)


def word(text: str, size: float, bold: float, upright: bool = False) -> list:
    """The characters of a word about its middle, `size` m each, from left to right or one under the other."""
    out = []
    for i, char in enumerate(text):
        off = (i - (len(text) - 1) / 2) * size * 1.06
        shape = affinity.scale(character(char, bold), size, size, origin=(0, 0))
        out.append(affinity.translate(shape, 0, -off) if upright else affinity.translate(shape, off, 0))
    return out


def lay(f: Frame, shapes: list, place: Callable, color, gain: float = 0.0) -> None:
    """Shapes of (right, up) drawn where `place` says that such a point is."""
    for shape in shapes:
        for tri in shapely.get_parts(shapely.constrained_delaunay_triangles(shape)):
            ring = np.asarray(shapely.geometry.polygon.orient(tri).exterior.coords)[:3]
            f.face([place(u, v) for u, v in ring], color, gain, matte=True)


def round_a_drum(f: Frame, middle: tuple, radius: Callable, y: float, shapes: list, color, back: bool = False) -> None:
    """A word laid on the front of an upright drum about `middle` (s, t), or on its back. `radius` is that of the drum at
    a height; the middle of the word is at height `y`."""
    k = -1 if back else 1
    wide = radius(y)

    def place(u: float, v: float) -> tuple[float, float, float]:
        r = radius(y + v)
        return (middle[0] + k * r * np.sin(u / wide), y + v, middle[1] + k * r * np.cos(u / wide))

    pieces = []
    for shape in shapes:
        x0, y0, x1, y1 = shape.bounds
        pieces += [piece for a in np.arange(x0, x1, STRIPS[0]) for b in np.arange(y0, y1, STRIPS[1])
                   for piece in shapely.get_parts(shape.intersection(shapely.box(a, b, a + STRIPS[0], b + STRIPS[1])))
                   if piece.geom_type == "Polygon"]
    lay(f, pieces, place, color)
