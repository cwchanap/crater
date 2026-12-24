"""The closed forests: one solid mass of treetops except along the paths, and single trees between the two."""
import numpy as np
import shapely

from common import bounds_box, near, overture, polygons, primary_name, rng
from districts import CLOSED_FORESTS, PATH_WIDTHS
from streets import HALF_WIDTH, PATH_HALF

# metres the treetops keep from the edge of a path, from buildings and from what else is named to prepare.py
CLEAR_OF_PATHS, CLEAR_OF_BUILDINGS = 9.0, 6.0
# their height for collision.json and the skyline
HEIGHT = 12.0


def closed_forests():
    """The mapped forests that CLOSED_FORESTS names by a point inside."""
    woods = [shapely.make_valid(r["geom"]) for r in overture("land") if r["class"] == "forest"]
    points = [shapely.Point(p) for p in CLOSED_FORESTS]
    return shapely.union_all([wood for wood in woods if any(wood.contains(p) for p in points)])


def shrine_grounds(forests):
    """Meiji Shrine's grounds: the closed forests, the approaches to it and what lies between them."""
    # the closed forests are all one shrine's, so their hull takes in nothing else
    approaches = [row["geom"] for row in overture("segment")
                  if row["class"] in ("footway", "pedestrian", "path") and (primary_name(row) or "").endswith("参道")]
    return shapely.union_all([forests, *approaches]).convex_hull


def paths_through(forests) -> list[tuple]:
    """(line, half width, is a shrine approach) of every way, of any class or level, that leads into them or along
    their edge."""
    around = forests.buffer(CLEAR_OF_PATHS + 6, quad_segs=2)
    shapely.prepare(around)
    out = []
    for row in overture("segment"):
        line = row["geom"]
        if row["subtype"] != "road" or line.geom_type != "LineString" or not around.intersects(line):
            continue
        cls, name = row["class"], primary_name(row)
        if name in PATH_WIDTHS:
            half = PATH_WIDTHS[name] / 2
        elif cls in HALF_WIDTH:
            half = 1.5 if row["subclass"] == "alley" else HALF_WIDTH[cls][0]
        else:
            half = PATH_HALF.get(cls, 1.3)
        out.append((line, half, name is not None and name.endswith("参道")))
    return out


def canopy(forests, paths: list, buildings, keep_out: list) -> list:
    """The ground the closed treetops cover, as polygons."""
    taken = [line.buffer(half + CLEAR_OF_PATHS, quad_segs=4) for line, half, _ in paths]
    buildings = near(buildings, forests, CLEAR_OF_BUILDINGS)
    area = forests.difference(shapely.union_all([*taken, buildings.buffer(CLEAR_OF_BUILDINGS), *keep_out]))
    # no slivers: nothing narrower than 6 m
    area = area.buffer(-3, quad_segs=3).buffer(3, quad_segs=3).intersection(bounds_box()).simplify(1.5)
    return polygons(area, 150)


def edge_trees(wood: list, paths: list, buildings, keep_out: list) -> list[float]:
    """[x, z, scale, ...] of the big trees that stand along both sides of the paths, in front of the canopy, close
    enough for their crowns to meet overhead. The shrine's approaches have them also where no forest is mapped."""
    g = rng("forest-edge")
    approaches = [line.buffer(half + 6) for line, half, approach in paths if approach]
    front = shapely.union_all([*(w.buffer(8) for w in wood), *approaches])
    # a wall further than this from where trees stand neither keeps one away nor makes it smaller
    buildings = near(buildings, front, 4.0)
    walked = shapely.union_all([line.buffer(half + 1.5, quad_segs=2) for line, half, _ in paths])
    taken = shapely.union_all([walked, buildings.buffer(2.5), *keep_out])
    shapely.prepare(front)
    shapely.prepare(taken)
    inside = bounds_box(-3.0)
    cells: dict = {}
    out = []
    for line, half, _ in paths:
        for side in (-1, 1):
            s = g.uniform(0.0, 5.0)
            while s < line.length:
                p = np.asarray(line.interpolate(s).coords[0])
                d = np.asarray(line.interpolate(min(s + 1, line.length)).coords[0]) - np.asarray(
                    line.interpolate(max(s - 1, 0)).coords[0])
                q = p + np.array((-d[1], d[0])) / (np.linalg.norm(d) or 1.0) * side * (half + g.uniform(2.0, 3.6))
                s += g.uniform(4.5, 7.0)
                point = shapely.Point(q)
                if not inside.contains(point) or not front.contains(point) or taken.contains(point):
                    continue
                i, j = int(q[0] // 5), int(q[1] // 5)
                beside = (c for a in (-1, 0, 1) for b in (-1, 0, 1) for c in cells.get((i + a, j + b), ()))
                if any(np.hypot(*(q - other)) < 4.2 for other in beside):
                    continue
                cells.setdefault((i, j), []).append(q)
                # as tall as the canopy, but not through a wall
                scale = min(g.uniform(1.3, 1.75), (buildings.distance(point) + 0.4) / 2.3)
                out += [round(float(q[0]), 1), round(float(q[1]), 1), round(float(scale), 2)]
    return out
