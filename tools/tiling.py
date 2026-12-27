"""The grid the city is cut on: which tile and chunk a point belongs to, and shapes cut along the tiles' edges."""
import math
from functools import lru_cache

import numpy as np
import shapely

from area import BOUNDS, CHUNK, TILE
from area import ROWS as BUILT
from common import polygons

COLUMNS = math.ceil((BOUNDS[2] - BOUNDS[0]) / TILE)
ROWS = math.ceil((BOUNDS[3] - BOUNDS[1]) / TILE)


def _cell(x: float, z: float, size: float, columns: int, rows: int) -> tuple[int, int]:
    i, j = int((x - BOUNDS[0]) // size), int((z - BOUNDS[1]) // size)
    return min(max(i, 0), columns - 1), min(max(j, 0), rows - 1)


def tile_of(x: float, z: float) -> tuple[int, int]:
    """The tile a point is in; the nearest one for a point outside them all."""
    x, z = _inside(x, z)
    return _cell(x, z, TILE, COLUMNS, ROWS)


def _inside(x: float, z: float) -> tuple[float, float]:
    """The point, or the nearest one in a tile that is built."""
    if BUILT is None:
        return x, z
    spots = []
    for z0, (x0, x1) in BUILT.items():
        spots.append((min(max(x, x0), x1 - 0.01), min(max(z, z0), z0 + TILE - 0.01)))
    return min(spots, key=lambda p: math.dist(p, (x, z)))


def chunk_of(x: float, z: float) -> tuple[int, int]:
    """The building chunk a point is in, one of its tile's."""
    x, z = _inside(x, z)
    split = round(TILE / CHUNK)
    return _cell(x, z, CHUNK, COLUMNS * split, ROWS * split)


@lru_cache(maxsize=None)
def tiles() -> list[tuple[int, int]]:
    every = [(i, j) for j in range(ROWS) for i in range(COLUMNS)]
    if BUILT is None:
        return every
    middles = {tile: tile_box(tile).centroid for tile in every}
    return [tile for tile, p in middles.items() for x0, x1 in [BUILT.get(int(p.y - TILE / 2), (0, 0))] if x0 < p.x < x1]


def tile_name(tile: tuple[int, int]) -> str:
    return f"{tile[0]}_{tile[1]}"


def tile_box(tile: tuple[int, int]):
    x, z = BOUNDS[0] + tile[0] * TILE, BOUNDS[1] + tile[1] * TILE
    return shapely.box(x, z, x + TILE, z + TILE)


def cut(geom) -> list:
    """(tile, polygon) for every piece of `geom` between the tiles' edges."""
    x0, z0, x1, z1 = geom.bounds
    (i0, j0), (i1, j1) = tile_of(x0, z0), tile_of(x1, z1)
    built = set(tiles())
    return [((i, j), piece) for j in range(j0, j1 + 1) for i in range(i0, i1 + 1) if (i, j) in built
            for piece in polygons(geom.intersection(tile_box((i, j))), 0.01)]


def crossed(ring: list) -> list:
    """A ring with a point added wherever it crosses a tile's edge, so that each of its sides lies in one tile."""
    out = []
    for a, b in zip(ring, ring[1:] + ring[:1]):
        a, b = np.asarray(a, float), np.asarray(b, float)
        out.append(a.tolist())
        at = [(line - a[k]) / (b[k] - a[k]) for k in (0, 1) if a[k] != b[k]
              for line in np.arange(BOUNDS[k], max(a[k], b[k]), TILE) if line > min(a[k], b[k])]
        last = 0.0
        for t in sorted(at):
            # a side through a tile's corner crosses two edges at once
            if last + 1e-9 < t < 1:
                out.append((a + (b - a) * t).tolist())
                last = t
    return out
