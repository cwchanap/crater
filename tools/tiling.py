"""The tiles the city is cut into: which tile and chunk a point belongs to, and shapes cut along the tiles' edges."""
import math
from functools import lru_cache

import numpy as np
import shapely

from area import BOUNDS, CHUNK, STRIP, TILE
from common import polygons


def _grid(size: float) -> dict[str, tuple]:
    """The squares of the whole bounds by their names: `i_j`, east and south from their corner."""
    x0, z0, x1, z1 = BOUNDS
    return {f"{i}_{j}": (x0 + i * size, z0 + j * size, x0 + (i + 1) * size, z0 + (j + 1) * size)
            for j in range(math.ceil((z1 - z0) / size)) for i in range(math.ceil((x1 - x0) / size))}


@lru_cache(maxsize=None)
def _boxes() -> dict[str, tuple]:
    return STRIP or _grid(TILE)


@lru_cache(maxsize=None)
def _chunks() -> dict[str, tuple]:
    """A strip's tiles are chunks themselves, but for those with room for more than one: they are cut into equal ones."""
    if not STRIP:
        return _grid(CHUNK)
    out = {}
    for name, (x0, z0, x1, z1) in STRIP.items():
        across, down = max(int((x1 - x0) // CHUNK), 1), max(int((z1 - z0) // CHUNK), 1)
        w, d = (x1 - x0) / across, (z1 - z0) / down
        out |= {f"{name}_{i}{j}" if across * down > 1 else name: (x0 + i * w, z0 + j * d, x0 + (i + 1) * w, z0 + (j + 1) * d)
                for j in range(down) for i in range(across)}
    return out


def _nearest(boxes: dict[str, tuple], x: float, z: float) -> str:
    """The box a point is in, the one to its south-east on an edge, or the nearest one for a point outside them all."""
    for name, (x0, z0, x1, z1) in boxes.items():
        if x0 <= x < x1 and z0 <= z < z1:
            return name
    away = lambda b: math.hypot(max(b[0] - x, 0.0, x - b[2]), max(b[1] - z, 0.0, z - b[3]))  # noqa: E731
    return min(boxes, key=lambda name: away(boxes[name]))


def tiles() -> list[str]:
    """The names of the tiles."""
    return list(_boxes())


def tile_of(x: float, z: float) -> str:
    """The tile a point is in; the nearest one for a point outside them all."""
    return _nearest(_boxes(), x, z)


def chunk_of(x: float, z: float) -> str:
    """The building chunk a point is in, one of its tile's."""
    return _nearest(_chunks(), x, z)


def tile_box(tile: str):
    return shapely.box(*_boxes()[tile])


def _edges(boxes: dict[str, tuple]) -> tuple[list, list]:
    """The x and the z along which boxes end, in order."""
    return tuple(sorted({v for box in boxes.values() for v in box[k::2]}) for k in (0, 1))


def seams() -> tuple[list, list]:
    """The x and the z of the lines between the chunks, along which the ground is cut."""
    xs, zs = _edges(_chunks())
    return xs[1:-1], zs[1:-1]


def cut(geom) -> list:
    """(tile, polygon) for every piece of `geom` between the tiles' edges."""
    return [(tile, piece) for tile in tiles() if (box := tile_box(tile)).intersects(geom)
            for piece in polygons(geom.intersection(box), 0.01)]


def crossed(ring: list) -> list:
    """A ring with a point added wherever it crosses a tile's edge, so that each of its sides lies in one tile."""
    out, edges = [], _edges(_boxes())
    for a, b in zip(ring, ring[1:] + ring[:1]):
        a, b = np.asarray(a, float), np.asarray(b, float)
        out.append(a.tolist())
        at = [(line - a[k]) / (b[k] - a[k]) for k in (0, 1) if a[k] != b[k]
              for line in edges[k] if min(a[k], b[k]) < line < max(a[k], b[k])]
        last = 0.0
        for t in sorted(at):
            # a side through a tile's corner crosses two edges at once
            if last + 1e-9 < t < 1:
                out.append((a + (b - a) * t).tolist())
                last = t
    return out
