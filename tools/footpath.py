"""The way on foot between two points: the cheapest path over a raster of the ground, which likes the lines that people
walk along and crosses a road only where it has to."""
import heapq
import math

import numpy as np
import shapely
from PIL import Image, ImageDraw

from area import BOUNDS
from common import bounds_box, polygons

# m between the raster's points, how near a wall the way may come, and how far from it that it likes to stay
CELL, TIGHT, ROOM = 0.5, 0.8, 1.3
# what a metre costs on a line people walk along, on a small street without pavements, elsewhere on the ground, on a main
# road away from its crossings, and close to a wall
WALKED, LANE, GROUND, ROAD, CLOSE = 1.0, 1.4, 3.5, 9.0, 12.0
# how far a corner may be cut when the way is straightened (m)
STRAIGHT = 0.25
# how many of the raster's points away from a wall that a way ends at
NEARBY = 6


class Footpath:
    def __init__(self, obstacles: list, road, walks: list, lanes: list = ()):
        x0, z0, x1, z1 = BOUNDS
        self.origin = np.array((x0, z0))
        size = (round((x1 - x0) / CELL), round((z1 - z0) / CELL))
        image = Image.new("F", size, GROUND)
        draw = ImageDraw.Draw(image)

        def cells(coords) -> list:
            return [tuple(p) for p in (np.asarray(coords) - self.origin) / CELL - 0.5]

        for part in polygons(road):
            draw.polygon(cells(part.exterior.coords), fill=ROAD)
            for hole in part.interiors:
                draw.polygon(cells(hole.coords), fill=GROUND)
        for part in lanes:
            if not part.interiors:
                draw.polygon(cells(part.exterior.coords), fill=LANE)
                continue
            # a street that runs in a circle leaves what it goes around as it is
            ring = Image.new("1", size)
            inked = ImageDraw.Draw(ring)
            inked.polygon(cells(part.exterior.coords), fill=1)
            for hole in part.interiors:
                inked.polygon(cells(hole.coords), fill=0)
            image.paste(LANE, mask=ring)
        for walk in walks:
            draw.line(cells(np.reshape(walk, (-1, 2))), fill=WALKED, width=3)
        for near, cost in ((ROOM, CLOSE), (TIGHT, math.inf)):
            for part in shapely.buffer(np.array(obstacles, dtype=object), near, quad_segs=2):
                draw.polygon(cells(part.exterior.coords), fill=cost)
        for part in polygons(shapely.box(*BOUNDS).difference(bounds_box())):
            draw.polygon(cells(part.exterior.coords), fill=math.inf)  # what a strip of tiles leaves out
        self.cost = np.asarray(image)

    def between(self, a, b) -> list:
        """The points of the way from `a` to `b`, both included."""
        rows, columns = self.cost.shape

        def cell(p) -> int:
            """The one that `p` lies in, or the nearest with room where `p` is close to a wall."""
            i, j = np.clip((np.asarray(p) - self.origin) // CELL, 0, (columns - 1, rows - 1)).astype(int)
            top, left = max(j - NEARBY, 0), max(i - NEARBY, 0)
            free = np.argwhere(np.isfinite(self.cost[top:j + NEARBY + 1, left:i + NEARBY + 1])) + (top, left)
            if len(free):
                j, i = min(free.tolist(), key=lambda at: math.dist(at, (j, i)))
            return int(j * columns + i)

        cost = self.cost.ravel()
        start, goal = cell(a), cell(b)
        steps = [(dj * columns + di, di, math.hypot(di, dj)) for dj in (-1, 0, 1) for di in (-1, 0, 1) if di or dj]
        gi, gj = goal % columns, goal // columns
        came, best, waiting = {}, {start: 0.0}, [(0.0, start)]
        done = set()
        while waiting:
            _, here = heapq.heappop(waiting)
            if here == goal:
                break
            if here in done:
                continue
            done.add(here)
            i = here % columns
            for step, di, length in steps:
                there = here + step
                if not (0 <= there < cost.size and 0 <= i + di < columns):
                    continue
                total = best[here] + length * float(cost[there])
                if total < best.get(there, math.inf):
                    best[there], came[there] = total, here
                    ahead = math.hypot(there % columns - gi, there // columns - gj)
                    heapq.heappush(waiting, (total + ahead * WALKED, there))
        else:
            raise ValueError(f"no way on foot from {a} to {b}")
        way = [goal]
        while way[-1] != start:
            way.append(came[way[-1]])
        middle = [self.origin + (np.array((k % columns, k // columns)) + 0.5) * CELL for k in reversed(way[1:-1])]
        return self._straightened([np.asarray(a, float), *middle, np.asarray(b, float)])

    def _straightened(self, points: list) -> list:
        return [list(p) for p in shapely.LineString(points).simplify(STRAIGHT).coords]
