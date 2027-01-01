"""Open-air lines the crowd can follow: footways, the sides of small streets, the pavements beside the big roads and
the crosswalks between them. `kerbs` keeps them off the drawn road but where they cross it."""
from collections import defaultdict

import numpy as np
import shapely
from shapely.ops import substring

from common import bounds_box, lines, overture, primary_name, rounded_line
from districts import PATH_WIDTHS
from kerbs import Kerbs
from roadgraph import at, heading, left_of, lengths
from streets import MAJOR, Road, segments

CLEARANCE = 0.45
# the ways that are for people on foot
FOOT = ("footway", "pedestrian", "path")
MIN_LENGTH = 20.0
# a stretch upstairs no longer than this is a bridge over a pond or a stream, and drawn on the ground like the rest
BRIDGE = 30.0
# streets without a pavement of their own: people keep to their sides, this far off the edge, closer beside a wall
SMALL = ("residential", "living_street", "unclassified")
BESIDE = (1.0, 0.65, 0.45)
# how far off the end of a crosswalk the line it leads to may be
STITCH = 7.0
# a piece shorter than this leads nowhere much: a crosswalk is tied to it and goes on along it only if there is nothing
# else
STUB = 8.0


def _upstairs(row: dict) -> list:
    """The stretches of a way above the ground, whole where they change from one level to another on the way."""
    up = [substring(row["geom"], *(r["between"] or (0.0, 1.0)), normalized=True)
          for r in row.get("level_rules") or [] if r["value"] > 0]
    return lines(shapely.line_merge(shapely.union_all(up))) if up else []


def _feet() -> list:
    # the widest are bridges and avenues that the map puts on other levels: walked as they are drawn
    feet = [r["geom"] for r in overture("segment") if r["class"] in FOOT and primary_name(r) in PATH_WIDTHS]
    for row, line in segments("road", FOOT):
        name = primary_name(row) or ""
        inside_station = "駅;" in name  # platforms and concourses, mapped as footways
        if inside_station or name in PATH_WIDTHS or row["subclass"] == "crosswalk":
            continue
        up = [part for part in _upstairs(row) if part.length > BRIDGE]
        feet += lines(line.difference(shapely.union_all(up).buffer(0.1))) if up else [line]
    return feet


def _sides(roads: list[Road], blocked) -> list:
    """A line down each side of the small streets, just off their edge; none where walls leave no room."""
    small = [r for r in roads if r.cls in SMALL]
    tree = shapely.STRtree([r.line for r in small])
    out = []
    # chained first, so that a pavement runs on past the side streets
    for chain in _join([r.line for r in small]):
        street = shapely.LineString(chain)
        along = lengths(chain)
        stations = np.unique(np.concatenate((np.arange(0, along[-1], 1.0), along)))
        centre = at(chain, stations)
        normal = left_of(heading(chain, stations))
        half = np.array([small[i].half for i in tree.nearest(shapely.points(centre))])
        for side in (1, -1):
            pavement = np.full_like(centre, np.nan)
            for gap in BESIDE:
                beside = centre + side * normal * (half + gap)[:, None]
                # not inside a bend, where the offset crosses back over the street
                free = (np.isnan(pavement[:, 0]) & ~shapely.contains_xy(blocked, *beside.T)
                        & (shapely.distance(street, shapely.points(beside)) > half))
                pavement[free] = beside[free]
            runs = np.split(pavement, np.flatnonzero(np.isnan(pavement[:, 0])))
            runs = [run[~np.isnan(run[:, 0])] for run in runs]
            out += [shapely.LineString(run).simplify(0.2) for run in runs if len(run) > 1]
    return out


def _sources(roads: list[Road], blocked) -> list:
    feet = _feet()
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
    return feet + _sides(roads, blocked)


def _stitch(crosswalks: list, pieces: list, kerbs: Kerbs) -> tuple[list, list]:
    """Ties each end of each crosswalk to the line beside it, splitting that line where they meet."""
    if not crosswalks:
        return [], pieces
    tree = shapely.STRtree(pieces)
    ends = shapely.STRtree(shapely.points([c for walk in crosswalks for c in (walk.coords[0], walk.coords[-1])]))
    splits = defaultdict(set)
    out = []
    for walk in crosswalks:
        pts = [np.asarray(c) for c in walk.coords]
        for end in (0, -1):
            p = shapely.Point(pts[end])
            if len(ends.query(p, predicate="dwithin", distance=0.5)) > 1:
                continue  # two crosswalks meet here
            for i in sorted(tree.query(p, predicate="dwithin", distance=STITCH),
                            key=lambda i: (pieces[i].length < STUB, pieces[i].distance(p), i)):
                length = pieces[i].length
                s = pieces[i].project(p)
                s = 0.0 if s < 1.0 else length if s > length - 1.0 else s
                q = np.asarray(pieces[i].interpolate(s).coords[0])
                link = shapely.LineString([pts[end], q])
                # not through a wall, nor back over the road
                if link.length > 1.0 and (kerbs.blocked.intersects(link) or kerbs.wider.intersects(link)):
                    continue
                if 0.0 < s < length:
                    splits[i].add(s)
                # a shorter end would mislead _join about the way the crosswalk runs
                if np.linalg.norm(q - pts[end]) > 0.5:
                    pts.insert(0 if end == 0 else len(pts), q)
                else:
                    pts[end] = q
                break
        out.append(shapely.LineString(pts))
    parts = []
    for i, piece in enumerate(pieces):
        stops = [0.0, *sorted(splits[i]), piece.length]
        parts += [substring(piece, a, b) for a, b in zip(stops, stops[1:]) if b - a > 0.05]
    return out, parts


def _join(parts: list, turners: int = 0) -> list:
    """Chain lines end to end, always continuing with the straightest neighbour.

    The first `turners` of them are chained first, and may turn a corner into whatever they meet: people who cross a
    road walk on along the pavement, and share it where another line has it already."""
    coords = [np.asarray(p.coords) for p in parts]
    key = lambda p: (round(float(p[0])), round(float(p[1])))
    ends = defaultdict(list)
    for i, c in enumerate(coords):
        ends[key(c[0])].append((i, False))
        ends[key(c[-1])].append((i, True))

    def beside(p) -> list:
        """The ends in the cell of `p`, and those right by it over the edge of the cell."""
        x, z = key(p)
        near = [e for dx in (-1, 0, 1) for dz in (-1, 0, 1) if dx or dz for e in ends.get((x + dx, z + dz), ())]
        return ends.get((x, z), []) + [(i, at_end) for i, at_end in near
                                       if np.linalg.norm(coords[i][-1 if at_end else 0] - p) <= 0.5]

    used = [False] * len(coords)

    def extend(chain, last):
        while True:
            tail, heading = chain[-1], chain[-1] - chain[-2]
            turns = last < turners
            best, best_rank = None, ()
            for i, at_end in beside(tail):
                stub = i >= turners and parts[i].length < STUB
                if used[i] and (not turns or stub or i < turners):
                    continue
                c = coords[i][::-1] if at_end else coords[i]
                step = c[1] - c[0]
                cos = float(heading @ step) / (np.linalg.norm(heading) * np.linalg.norm(step) + 1e-9)
                rank = (not (turns and stub), not used[i], cos)
                if cos > (-0.5 if turns else 0.0) and rank > best_rank:
                    best, best_rank = (i, c), rank
            if best is None:
                return chain, last
            last = best[0]
            chain += list(best[1][1:])
            if used[last]:
                return chain, last
            used[last] = True

    chains = []
    for i in sorted(range(len(coords)), key=lambda i: (i >= turners, -parts[i].length)):
        if used[i]:
            continue
        used[i] = True
        chain, _ = extend(list(coords[i]), i)
        chain, _ = extend(chain[::-1], i)
        chains.append(np.array(chain))
    return chains


def build_walks(roads: list[Road], obstacles: list, road, scrambles: list) -> list[list[float]]:
    """Flat [x, z, x, z, ...] polylines that stay clear of every obstacle polygon, and off the drawn `road` polygon
    but where they cross it; the lines over the `scrambles` are not among them."""
    blocked = [shapely.buffer(o, CLEARANCE, quad_segs=2) for o in obstacles]
    tree = shapely.STRtree(blocked)
    inside = bounds_box(-3.0)

    def clear(line, shortest=1.0) -> list:
        hits = tree.query(line, predicate="intersects")
        if len(hits):
            line = line.difference(shapely.union_all([blocked[i] for i in hits]))
        # clipped: an intersection would also split a line where it crosses itself, as at the end of a crosswalk that
        # is tied to a pavement just behind it
        line = shapely.clip_by_rect(line, *inside.bounds)
        return [p for p in lines(line if inside.covers(line) else line.intersection(inside)) if p.length > shortest]

    kerbs = Kerbs(road, roads, shapely.union_all(blocked), scrambles)
    pieces = [q for line in _sources(roads, kerbs.blocked) for p in clear(line) for r in kerbs.off_crosswalks(p)
              for q in kerbs.keep_off(r)]
    # the joints between the halves of a crosswalk start at half a metre
    crosswalks = [p for line in kerbs.crosswalks for p in clear(line, 0.5)]
    crosswalks, pieces = _stitch(crosswalks, pieces, kerbs)
    out = []
    for chain in _join(crosswalks + pieces, len(crosswalks)):
        line = shapely.LineString(chain).simplify(0.2)
        # joining and simplifying can shave a corner by a few centimetres, so clip once more
        for part in clear(line):
            for walk in kerbs.cut(part):
                if walk.length >= MIN_LENGTH:
                    out.append(rounded_line(walk.coords))
    return out
