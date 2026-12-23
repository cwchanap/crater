"""Where can one walk underground? A raster of every sheet's floor, clear of its walls, joined where sheets meet.

It reads sheets as station.json writes them and moves between them by the game's rule (src/places.ts): a wall stops
only those on a floor near its own, and a step that leaves the triangles of one sheet, clear of that sheet's walls, lands
on whichever other sheet has floor within a step of that height, clear of that one's. It is only as fine as its cells:
test/walk.test.ts walks the same files with the game's own code.
"""
import heapq

import numpy as np

from area import BOUNDS

CELL = 0.3
# the game's numbers: the step a player takes, and how near a wall's floor one's own is for the wall to be in the way
STEP, WALL_REACH = 0.6, 1.0
NEIGHBOURS = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]


class SheetGrid:
    """Cells (nodes) a disc of `radius` can stand on: `sheet`, `at` (x, z) and `y` per node, and their links.

    Cells closer than `comfort` to a wall cost more to cross, which keeps routes off the walls.
    """

    def __init__(self, sheets: list[dict], radius: float = 0.4, comfort: float = 0.0, cell: float = CELL):
        self.cell = cell
        self.ids, floors, offsets, walls, parts = [], [], [], [], []
        total = 0
        for k, sheet in enumerate(sheets):
            points = np.reshape(sheet["points"], (-1, 3))
            origin = np.floor((points[:, [0, 2]].min(axis=0) - BOUNDS[:2]) / cell).astype(int) - 2
            size = np.ceil((np.ptp(points[:, [0, 2]], axis=0)) / cell).astype(int) + 5
            height = _raster((points[:, [0, 2]] - BOUNDS[:2]) / cell - origin - 0.5, points[:, 1],
                             np.reshape(sheet["triangles"], (-1, 3)), size)
            walls.append([((np.reshape(w, (-1, 2)) - BOUNDS[:2]) / cell - 0.5, np.asarray(f))
                          for w, f in zip(sheet["walls"], sheet["wallFloors"])])
            gap = _wall_distance(walls[k], origin, height, (radius + comfort) / cell) * cell
            free = ~np.isnan(height) & (gap >= radius)
            ids = np.full(free.shape, -1)
            ids[free] = total + np.arange(free.sum())
            total += int(free.sum())
            row, column = np.nonzero(free)
            at = (np.column_stack((column, row)) + origin + 0.5) * cell + BOUNDS[:2]
            crowded = 1.0 + 2.0 * np.clip((radius + comfort - gap[free]) / max(comfort, 1e-9), 0, 1)
            parts.append((np.full(len(row), k), at, height[free], crowded))
            self.ids.append(ids)
            floors.append(height)
            offsets.append(origin)
        self.origins = offsets
        self.sheet, self.at, self.y, self.crowded = (np.concatenate([p[i] for p in parts]) for i in range(4))
        self._link(floors, offsets, walls, radius / cell)

    def _link(self, floors: list, offsets: list, walls: list, radius: float) -> None:
        """`walls` and `radius` are in cells."""
        sources, targets, lengths = [], [], []

        def add(a, b, dy_ok, length):
            keep = (a >= 0) & (b >= 0) & dy_ok
            sources.append(a[keep])
            targets.append(b[keep])
            lengths.append(np.full(keep.sum(), length))

        for k, ids in enumerate(self.ids):
            row, column = np.nonzero(ids >= 0)
            here = ids[row, column]
            # per other sheet, its cells that this one's walls leave room to stand on
            clear: dict = {}
            for di, dj in NEIGHBOURS:
                length = self.cell * float(np.hypot(di, dj))
                i, j = column + di + offsets[k][0], row + dj + offsets[k][1]
                for t, other in enumerate(self.ids):
                    r, c = j - offsets[t][1], i - offsets[t][0]
                    inside = (r >= 0) & (r < other.shape[0]) & (c >= 0) & (c < other.shape[1])
                    r, c = np.where(inside, r, 0), np.where(inside, c, 0)
                    there = np.where(inside, other[r, c], -1)
                    if t != k and (there >= 0).any():
                        # another sheet is only reached by stepping off this one's floor, where its walls leave room
                        if t not in clear:
                            clear[t] = _wall_distance(walls[k], offsets[t], floors[t], radius + 1) >= radius
                        on = np.abs(floors[k][row + dj, column + di] - self.y[here]) < STEP
                        there = np.where(clear[t][r, c] & ~on, there, -1)
                    add(here, there, np.abs(self.y[there] - self.y[here]) < STEP, length)
        source = np.concatenate(sources)
        order = np.argsort(source, kind="stable")
        self.first = np.searchsorted(source[order], np.arange(len(self.y) + 1)).tolist()
        self.targets = np.concatenate(targets)[order].tolist()
        self.lengths = np.concatenate(lengths)[order].tolist()

    def nearest(self, x: float, z: float, y: float | None = None, within: float = 3.0) -> int:
        """The node closest to a plan point (and, given `y`, to that height); -1 if none is within reach."""
        d = np.hypot(*(self.at - (x, z)).T)
        if y is not None:
            d = np.where(np.abs(self.y - y) < 1.5, d, np.inf)
        best = int(np.argmin(d))
        return best if d[best] <= within else -1

    def search(self, sources: list[int], goal=None) -> tuple[np.ndarray, list]:
        """Dijkstra from `sources`: distance to every node and the node before it on the way back."""
        distance = [np.inf] * len(self.y)
        before = [-1] * len(self.y)
        queue = [(0.0, s) for s in sources]
        for s in sources:
            distance[s] = 0.0
        crowded, first, targets, lengths = self.crowded.tolist(), self.first, self.targets, self.lengths
        while queue:
            d, node = heapq.heappop(queue)
            if d > distance[node]:
                continue
            if node == goal:
                break
            for e in range(first[node], first[node + 1]):
                other = targets[e]
                reach = d + lengths[e] * crowded[other]
                if reach < distance[other]:
                    distance[other] = reach
                    before[other] = node
                    heapq.heappush(queue, (reach, other))
        return np.asarray(distance), before

    def follow(self, before: list, node: int) -> list[int]:
        """The nodes from `node` back to the source of a search."""
        out = [node]
        while before[out[-1]] >= 0:
            out.append(before[out[-1]])
        return out


def _raster(plan: np.ndarray, heights: np.ndarray, triangles: np.ndarray, size) -> np.ndarray:
    """Floor height at every cell centre, NaN where there is no floor. `plan` is in cells."""
    out = np.full((size[1], size[0]), np.nan)
    for p, y in zip(plan[triangles], heights[triangles]):
        lo = np.maximum(np.ceil(p.min(axis=0) - 1e-6).astype(int), 0)
        hi = np.minimum(np.floor(p.max(axis=0) + 1e-6).astype(int), (size[0] - 1, size[1] - 1))
        if (hi < lo).any():
            continue
        x, z = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        u, v = p[1] - p[0], p[2] - p[0]
        det = u[0] * v[1] - v[0] * u[1]
        if abs(det) < 1e-12:
            continue
        s = ((x - p[0, 0]) * v[1] - v[0] * (z - p[0, 1])) / det
        t = (u[0] * (z - p[0, 1]) - (x - p[0, 0]) * u[1]) / det
        inside = (s >= -1e-6) & (t >= -1e-6) & (s + t <= 1 + 1e-6)
        out[z[inside], x[inside]] = (y[0] + s * (y[1] - y[0]) + t * (y[2] - y[0]))[inside]
    return out


def _wall_distance(walls: list, origin: np.ndarray, level: np.ndarray, reach: float) -> np.ndarray:
    """Distance from every cell centre of a raster at `origin` to the nearest wall in the way at the cell's `level`,
    capped at `reach`. `walls` are (points, floor height at each); distances are in cells."""
    size = level.shape[::-1]
    out = np.full(level.shape, float(reach))
    for line, floors in walls:
        line = line - origin
        for a, b, low, high in zip(line[:-1], line[1:], floors[:-1], floors[1:]):
            lo = np.maximum(np.floor(np.minimum(a, b) - reach).astype(int), 0)
            hi = np.minimum(np.ceil(np.maximum(a, b) + reach).astype(int), (size[0] - 1, size[1] - 1))
            if (hi < lo).any():
                continue
            x, z = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
            d = b - a
            t = np.clip(((x - a[0]) * d[0] + (z - a[1]) * d[1]) / max(d @ d, 1e-12), 0, 1)
            gap = np.hypot(x - a[0] - t * d[0], z - a[1] - t * d[1])
            window, here = (grid[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1] for grid in (out, level))
            np.minimum(window, gap, out=window, where=np.abs(here - low - t * (high - low)) <= WALL_REACH)
    return out
