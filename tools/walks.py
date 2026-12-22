"""Open-air lines the crowd can follow: footways, small streets and the pavements beside the big roads."""
from collections import defaultdict

import numpy as np
import shapely

from common import bounds_box, lines, primary_name
from streets import MAJOR, Road, segments

CLEARANCE = 0.45
MIN_LENGTH = 20.0


def _sources(roads: list[Road]) -> list:
    feet = []
    for row, line in segments("road", ("footway", "pedestrian", "path", "residential", "living_street", "unclassified")):
        inside_station = "駅;" in (primary_name(row) or "")  # platforms and concourses, mapped as footways
        if not inside_station and not any(r["value"] > 0 for r in row.get("level_rules") or []):
            feet.append(line)
    sidewalks = shapely.union_all(feet).buffer(7.0, quad_segs=2)
    carriageways = shapely.union_all([r.line.buffer(r.half - 0.3, cap_style="flat") for r in roads if r.cls in MAJOR])
    taken = shapely.union(sidewalks, carriageways)
    shapely.prepare(taken)
    for road in roads:
        if road.cls not in MAJOR:
            continue
        sides = (road.half + 2.0,) if road.oneway else (road.half + 2.0, -road.half - 2.0)
        for offset in sides:
            # one-way carriageways keep left, so their pavement is on the left of the line (negative z-up side)
            line = road.line.offset_curve(-offset if road.oneway else offset)
            feet += [p for p in lines(line.difference(taken)) if p.length > MIN_LENGTH]
    return feet


def _join(parts: list) -> list:
    """Chain lines end to end, always continuing with the straightest neighbour."""
    coords = [np.asarray(p.coords) for p in parts]
    key = lambda p: (round(float(p[0])), round(float(p[1])))
    ends = defaultdict(list)
    for i, c in enumerate(coords):
        ends[key(c[0])].append((i, False))
        ends[key(c[-1])].append((i, True))
    used = [False] * len(coords)

    def extend(chain):
        while True:
            tail, heading = chain[-1], chain[-1] - chain[-2]
            best, best_cos = None, 0.0
            for i, at_end in ends[key(tail)]:
                if used[i]:
                    continue
                c = coords[i][::-1] if at_end else coords[i]
                step = c[1] - c[0]
                cos = float(heading @ step) / (np.linalg.norm(heading) * np.linalg.norm(step) + 1e-9)
                if cos > best_cos:
                    best, best_cos = (i, c), cos
            if best is None:
                return chain
            used[best[0]] = True
            chain += list(best[1][1:])

    chains = []
    for i in sorted(range(len(coords)), key=lambda i: -parts[i].length):
        if used[i]:
            continue
        used[i] = True
        chain = extend(list(coords[i]))
        chain = extend(chain[::-1])
        chains.append(np.array(chain))
    return chains


def build_walks(roads: list[Road], obstacles: list) -> list[list[float]]:
    """Flat [x, z, x, z, ...] polylines that stay clear of every obstacle polygon."""
    blocked = [shapely.buffer(o, CLEARANCE, quad_segs=2) for o in obstacles]
    tree = shapely.STRtree(blocked)
    inside = bounds_box(-3.0)

    def clear(line) -> list:
        hits = tree.query(line, predicate="intersects")
        if len(hits):
            line = line.difference(shapely.union_all([blocked[i] for i in hits]))
        return [p for p in lines(line.intersection(inside)) if p.length > 1.0]

    pieces = [p for line in _sources(roads) for p in clear(line)]
    out = []
    for chain in _join(pieces):
        line = shapely.LineString(chain).simplify(0.3)
        # joining and simplifying can shave a corner by a few centimetres, so clip once more
        for part in clear(line):
            if part.length >= MIN_LENGTH:
                out.append(np.round(part.coords, 1).ravel().tolist())
    return out
