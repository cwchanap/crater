"""Where can the player stand and walk? A raster of the collision polygons with connected components."""
import numpy as np
import shapely
from PIL import Image, ImageDraw

from area import BOUNDS

PLAYER_RADIUS = 0.4
CELL = 0.4


class WalkGrid:
    """Free cells of a player-sized disc, labelled by connected component (-1 where blocked)."""

    def __init__(self, obstacles: list):
        x0, z0, x1, z1 = BOUNDS
        self.x0, self.z0 = x0, z0
        width, height = int((x1 - x0) / CELL), int((z1 - z0) / CELL)
        image = Image.new("L", (width, height), 0)
        draw = ImageDraw.Draw(image)
        for poly in shapely.buffer(np.array(obstacles, dtype=object), PLAYER_RADIUS, quad_segs=2):
            pts = (np.asarray(poly.exterior.coords) - (x0, z0)) / CELL - 0.5
            draw.polygon([tuple(p) for p in pts], fill=1)
        self.labels = _label(np.asarray(image) == 0)
        ids, counts = np.unique(self.labels[self.labels >= 0], return_counts=True)
        self.main = int(ids[counts.argmax()])

    def component(self, x: float, z: float) -> int:
        i, j = int((x - self.x0) / CELL), int((z - self.z0) / CELL)
        if 0 <= j < self.labels.shape[0] and 0 <= i < self.labels.shape[1]:
            return int(self.labels[j, i])
        return -1

    def nearest_main(self, x: float, z: float, home: tuple = ()) -> tuple[float, float]:
        """Closest point that is connected to the rest of the city, or is on one of the components `home`."""
        i, j = int((x - self.x0) / CELL), int((z - self.z0) / CELL)
        for radius in (8, 40, 200, 1000):
            top, left = max(j - radius, 0), max(i - radius, 0)
            window = self.labels[top:j + radius + 1, left:i + radius + 1]
            rows, cols = np.nonzero(np.isin(window, (self.main, *home)))
            if len(rows):
                best = np.argmin((rows + top - j) ** 2 + (cols + left - i) ** 2)
                return (self.x0 + (cols[best] + left + 0.5) * CELL, self.z0 + (rows[best] + top + 0.5) * CELL)
        raise ValueError(f"no free ground near {x}, {z}")


    def ways_out(self, x: float, z: float, blocks: list, reach: float = 24.0) -> bool:
        """Whether one can still get `reach` metres away from (x, z) on the main ground once `blocks` stand there. The
        border of the grid is no way out."""
        r = int(reach / CELL)
        i, j = int((x - self.x0) / CELL), int((z - self.z0) / CELL)
        rows, cols = self.labels.shape
        if not (0 <= j < rows and 0 <= i < cols):
            return False
        top, left = max(j - r, 0), max(i - r, 0)
        free = self.labels[top:j + r + 1, left:i + r + 1] == self.main
        image = Image.new("L", free.shape[::-1], 0)
        draw = ImageDraw.Draw(image)
        for poly in blocks:
            around = np.asarray(poly.buffer(PLAYER_RADIUS + CELL / 2, quad_segs=2).exterior.coords)
            draw.polygon([tuple(p) for p in (around - (self.x0, self.z0)) / CELL - 0.5 - (left, top)], fill=1)
        labels = _label(free & (np.asarray(image) == 0))
        here = labels[j - top, i - left]
        # the sides that are `reach` away, not those cut short by the border
        edges = [edge for edge, whole in ((labels[0], j >= r), (labels[-1], j + r < rows),
                                          (labels[:, 0], i >= r), (labels[:, -1], i + r < cols)) if whole]
        return bool(here >= 0 and any((edge == here).any() for edge in edges))


def _label(free: np.ndarray) -> np.ndarray:
    """4-connected components, computed on horizontal runs with union-find."""
    edges = np.diff(np.pad(free.astype(np.int8), ((0, 0), (1, 1))), axis=1)
    rows, starts = np.nonzero(edges == 1)
    ends = np.nonzero(edges == -1)[1]
    parent = list(range(len(rows)))

    def find(k):
        while parent[k] != k:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k

    first = np.searchsorted(rows, np.arange(free.shape[0] + 1)).tolist()
    s, e = starts.tolist(), ends.tolist()
    for row in range(1, free.shape[0]):
        a, a_end, b, b_end = first[row - 1], first[row], first[row], first[row + 1]
        while a < a_end and b < b_end:
            if s[a] < e[b] and s[b] < e[a]:
                parent[find(a)] = find(b)
            if e[a] < e[b]:
                a += 1
            else:
                b += 1
    labels = np.full(free.shape, -1, np.int32)
    for k, (row, a, b) in enumerate(zip(rows.tolist(), s, e)):
        labels[row, a:b] = find(k)
    return labels
