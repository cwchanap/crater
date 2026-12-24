"""Lane geometry for the car traffic: a lane per painted lane of each stretch of road, where it stops short of a
junction, and the curves across."""
import itertools
import math
from collections import defaultdict
from dataclasses import replace

import numpy as np
import shapely
from shapely.ops import substring

from common import lines
from roadgraph import CLASS_RANK, TURN, Way, angle, at, axis_gap, heading, left_of, lengths, unit
from scramble import side_lines
from streets import Road, crossing_lines

# the radius a left and a right turn aim for
RADIUS = {-1: 9.0, 1: 16.0}
# turn lanes closer than this cannot both be in use
TOUCH = 2.6
# the shortest lane kept between the edge of the play area and a junction right beside it
ROOM = 8.0
# a lane is never cut back further than this from a junction
MAX_TRIM = 55.0


def squeeze(ways: list[Way]) -> None:
    """Carriageways mapped closer than they are wide would put two lanes on top of each other: drop one of them.

    Lanes are taken from the kerb inwards, the bigger road first, so both sides of an avenue keep what fits."""
    todo = [(way, k) for way in ways if not way.internal for k in range(way.lanes)]
    todo.sort(key=lambda t: (t[0].is_link, t[1], -CLASS_RANK[t[0].cls], -round(t[0].length), t[0].chain))
    shapes = np.array([shapely.LineString(lane_points(way, k)) for way, k in todo], dtype=object)
    tree = shapely.STRtree(shapes)
    kept = np.zeros(len(todo), bool)
    for n, (way, k) in enumerate(todo):
        length = shapes[n].length
        s = np.arange(12.0, length - 12.0, 2.0)  # not at the ends, where streets fork, merge and cross
        covered = np.zeros(len(s), bool)
        points = shapely.line_interpolate_point(shapes[n], s)
        ahead = shapely.line_interpolate_point(shapes[n], s + 1.0)
        for m in tree.query(shapes[n], predicate="dwithin", distance=TOUCH):
            if not kept[m] or todo[m][0].chain == way.chain or not len(s):
                continue
            near = np.flatnonzero(shapely.distance(points, shapes[m]) < TOUCH)
            for i in near:
                t = shapes[m].project(points[i])
                a, b = shapes[m].interpolate(max(t - 1, 0)), shapes[m].interpolate(min(t + 1, shapes[m].length))
                v = unit((b.x - a.x, b.y - a.y))
                covered[i] |= abs(float(v @ unit((ahead[i].x - points[i].x, ahead[i].y - points[i].y)))) > 0.9
        kept[n] = covered.sum() * 2.0 <= min(10.0, 0.4 * length)
        # nor may it cut through a lane at a shallow angle, where two carriageways run into each other
        for m in tree.query(shapes[n], predicate="intersects"):
            if kept[n] and kept[m] and m != n and todo[m][0].chain != way.chain:
                for x in shapely.get_coordinates(shapely.intersection(shapes[n], shapes[m])):
                    s0, s1 = (shapes[i].project(shapely.Point(x)) for i in (n, m))
                    inside = 8.0 < s0 < length - 8.0 and 8.0 < s1 < shapes[m].length - 8.0
                    u, v = (heading(np.asarray(shapes[i].coords), d) for i, d in ((n, s0), (m, s1)))
                    if inside and abs(float(u @ v)) > 0.85:
                        kept[n] = False
    keep = defaultdict(set)
    for (way, k), ok in zip(todo, kept):
        if ok:
            keep[way].add(k)
    for way in ways:
        if not way.internal:
            chosen = sorted(keep[way] or {0})
            way.breaks = [(s0, s1, [offsets[k] for k in chosen]) for s0, s1, offsets in way.breaks]


def smooth(way: Way) -> None:
    """Round the corners of a mapped centreline, so that neither heading nor lanes jump."""
    pts = way.pts[np.concatenate(([True], np.linalg.norm(np.diff(way.pts, axis=0), axis=1) > 0.05))]
    out = [pts[0]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        bend = abs(angle(unit(b - a), unit(c - b)))
        if bend < math.radians(8):
            out.append(b)
            continue
        r = min(7.0, 0.45 * np.linalg.norm(b - a), 0.45 * np.linalg.norm(c - b))
        p, q = b - unit(b - a) * r, b + unit(c - b) * r
        steps = max(2, math.ceil(max(2 * r / 1.4, bend / math.radians(12))))
        out += [(1 - t) ** 2 * p + 2 * t * (1 - t) * b + t ** 2 * q for t in np.linspace(0, 1, steps + 1)]
    out.append(pts[-1])
    old = way.length
    way.pts = np.array(out)
    # rounding shortens the line a little
    scale = way.length / old
    way.breaks = [(s0 * scale, s1 * scale, offsets) for s0, s1, offsets in way.breaks]


def lane_points(way: Way, index: int) -> np.ndarray:
    """One lane of a way between its trims, easing from one road width to the next."""
    knots, values = [], []
    for s0, s1, offsets in way.breaks:
        ease = min(6.0, (s1 - s0) / 2)
        knots += [s0 + ease, s1 - ease]
        values += [offsets[index]] * 2
    total = way.length
    lo, hi = way.start, total - way.end
    along = lengths(way.pts)
    s = np.unique(np.concatenate(([lo, hi], along[(along > lo) & (along < hi)],
                                  [k for k in knots if lo < k < hi and np.ptp(values) > 0.01])))
    s = s[np.concatenate(([True], np.diff(s) > 0.02))]
    centre = at(way.pts, s)
    seg = np.array([unit(d) for d in np.diff(centre, axis=0)])
    seg = np.concatenate((seg[:1], seg, seg[-1:]))
    out = []
    for p, u, v, offset in zip(centre, seg[:-1], seg[1:], np.interp(s, knots, values)):
        n = unit(left_of(u) + left_of(v))
        out.append(p + n * offset / max(float(n @ left_of(u)), 0.5))
    # on the inside of a tight bend the offset line folds back on itself: skip those points
    keep = [out[0]]
    for i in range(1, len(out)):
        if (out[i] - keep[-1]) @ seg[i] > 0.05 or i == len(out) - 1:
            keep.append(out[i])
    if len(keep) > 2 and (keep[-1] - keep[-2]) @ seg[-1] <= 0:
        del keep[-2]
    return np.array(keep)


def trim_ends(ways: list[Way], cluster: dict, roads: list[Road], scrambles: list) -> None:
    """Where each way stops short of its junctions: clear of the crossing streets, and behind the crosswalk."""
    sides = side_lines(scrambles)
    paint = shapely.union_all([*crossing_lines(roads, shapely.STRtree([r.line for r in roads]), scrambles), *sides])
    shapely.prepare(paint)
    # a scramble's zebras hold the cars back however far out they are
    zebras = shapely.union_all(sides)
    arms = defaultdict(list)  # junction -> (heading at the junction, carriageway)
    for way in ways:
        for node, is_tail in ((way.tail, True), (way.head, False)):
            if node not in cluster:
                continue
            line = shapely.LineString(way.pts)
            near = (0.0, 45.0) if is_tail else (max(way.length - 45.0, 0.0), way.length)
            half = way.half_start if is_tail else way.half_end
            arms[cluster[node]].append((way.u_out() if is_tail else way.u_in(),
                                        substring(line, *near).buffer(half, quad_segs=3)))
    for way in ways:
        if way.internal:
            continue
        for node, is_tail in ((way.tail, True), (way.head, False)):
            if node not in cluster:
                continue
            pts = way.pts if is_tail else way.pts[::-1]  # distances from the junction
            line = shapely.LineString(pts)
            u = heading(pts, min(4.0, way.length), 4.0)
            across = [area for v, area in arms[cluster[node]] if axis_gap(u, v) > TURN]
            if across:
                across = shapely.union_all(across)
                half = max(abs(o) for o in way.breaks[0 if is_tail else -1][2]) + 1.0
                clear = 30.0
                for s in np.arange(0.0, min(30.0, way.length), 0.5):
                    side = left_of(heading(pts, s)) * half
                    p = at(pts, s)
                    oneway_or_right = -side if way.lanes > 1 else np.zeros(2)
                    if not across.intersects(shapely.LineString([p + oneway_or_right, p + side])):
                        clear = s + 1.0
                        break
                clear = max(clear, 4.0)
            else:
                clear = 6.0  # only the number of lanes changes, or two roads fork
            hits = shapely.get_parts(line.intersection(paint))
            found = [line.project(p) for p in hits if p.geom_type == "Point"]
            found = [s for s in found if s < clear + 14.0]
            # where one lies aslant, an outer lane reaches it sooner than the middle of the road does
            full = replace(way, start=0.0, end=0.0)
            lanes = shapely.union_all([shapely.LineString(lane_points(full, k)) for k in range(way.lanes)])
            reached = shapely.get_coordinates(lanes.intersection(zebras))
            found += [s for s in (line.project(shapely.Point(p)) for p in reached) if s < 45.0]
            if found:
                clear = max(clear, max(found) + (2.5 if is_tail else 3.9))
            if is_tail:
                way.start = clear
            else:
                way.end = clear
    # traffic leaves a junction no nearer to it than oncoming traffic waits
    for way in ways:
        other = next((w for w in ways if w.chain == way.chain and w is not way), None) if way.tail in cluster else None
        if other and other.head == way.tail:
            way.start = max(way.start, other.end)
    _part(ways, cluster)
    for way in ways:
        spare = max(way.length - 4.0, 0.0)
        if way.start + way.end > spare:
            scale = spare / (way.start + way.end)
            way.start, way.end = way.start * scale, way.end * scale


def _part(ways: list[Way], cluster: dict) -> None:
    """Where two roads fork or merge at a junction, cut both back until their lanes are clear of each other."""
    ends = defaultdict(list)  # junction -> (way, at its tail, heading away, lane points, their distance from it)
    for way in ways:
        for node, is_tail in ((way.tail, True), (way.head, False)):
            if way.internal or node not in cluster:
                continue
            points, along = [], []
            for k in range(way.lanes):
                lane = shapely.LineString(lane_points(replace(way, start=0.0, end=0.0), k))
                s = np.arange(0.0, min(MAX_TRIM + 5.0, lane.length), 0.5)
                points.append(shapely.get_coordinates(shapely.line_interpolate_point(
                    lane, s if is_tail else lane.length - s)))
                along.append(s)
            u = way.u_out() if is_tail else -way.u_in()
            ends[cluster[node]].append((way, is_tail, u, np.concatenate(points), np.concatenate(along)))
    for found in ends.values():
        for (a, at_a, u, p, s), (b, at_b, v, q, t) in itertools.combinations(found, 2):
            if a.chain == b.chain or angle(u, v) > math.radians(50) or angle(u, v) < -math.radians(50):
                continue
            cut_a, cut_b = a.start if at_a else a.end, b.start if at_b else b.end
            gap = np.linalg.norm(p[:, None] - q[None], axis=2)
            while max(cut_a, cut_b) <= MAX_TRIM:
                here = np.where((s >= cut_a - 0.25)[:, None] & (t >= cut_b - 0.25)[None], gap, np.inf)
                i, j = np.unravel_index(np.argmin(here), here.shape)
                if here[i, j] >= TOUCH + 0.1:
                    setattr(a, "start" if at_a else "end", cut_a)
                    setattr(b, "start" if at_b else "end", cut_b)
                    break
                if a.is_link != b.is_link and max(cut_a, cut_b) < MAX_TRIM / 2:
                    first = a.is_link
                else:
                    first = s[i] - cut_a <= t[j] - cut_b
                if first:
                    cut_a = float(s[i]) + 0.5
                else:
                    cut_b = float(t[j]) + 0.5


def make_room(shapes: dict, curves: dict, cluster: dict) -> bool:
    """Cut lanes further back where a way across sweeps over them (cars would be standing in it), or where one has
    no room to turn. True if anything moved."""
    standing = defaultdict(list)  # junction -> (way, lane, at its tail, line)
    for (way, i), pts in shapes.items():
        for node, is_tail in ((way.tail, True), (way.head, False)):
            if node in cluster:
                standing[cluster[node]].append((way, i, is_tail, shapely.LineString(pts)))
    wanted = defaultdict(float)  # (way, at its tail) -> metres more to cut off
    for (a, i, b, j), curve in curves.items():
        across = shapely.LineString(curve)
        if np.linalg.norm(curve[-1] - curve[0]) < 9.0 and abs(angle(a.u_in(), b.u_out())) > math.radians(70):
            wanted[b, True] = max(wanted[b, True], 3.0)
        for way, k, is_tail, line in standing[cluster[a.head]]:
            if (way, k) in ((a, i), (b, j)) or not across.dwithin(line, 2.0):
                continue
            hit = [line.project(shapely.Point(p)) for part in lines(line.intersection(across.buffer(2.0)))
                   for p in part.coords]
            deep = max(hit, default=0.0) if is_tail else line.length - min(hit, default=line.length)
            if deep < 30.0:
                wanted[way, is_tail] = max(wanted[way, is_tail], deep + 0.5)
    moved = False
    for (way, is_tail), more in wanted.items():
        cut, other = (way.start, way.end) if is_tail else (way.end, way.start)
        new = min(cut + more, MAX_TRIM, way.length - 4.0 - other)
        if new > cut + 0.1:
            setattr(way, "start" if is_tail else "end", new)
            moved = True
    return moved


def _spread(n: int, m: int) -> set:
    """Pairs joining n lanes side by side to m, leaving none out and crossing none."""
    pairs = {(i, int(i * (m - 1) / max(n - 1, 1) + 0.5)) for i in range(n)}
    return pairs | {(int(j * (n - 1) / max(m - 1, 1) + 0.5), j) for j in range(m)}


def connect(moves: list[tuple]) -> dict:
    """(approach, its lane, exit, its lane) -> turn."""
    by_approach, by_exit = defaultdict(list), defaultdict(list)
    for move in moves:
        by_approach[move[0]].append(move)
        by_exit[move[1]].append(move)
    out = {}
    for approach, options in by_approach.items():
        n = approach.lanes
        options.sort(key=lambda m: -m[3])  # leftmost first
        straight = [(m[1], j) for m in options if m[2] == 0 for j in range(m[1].lanes)]
        lefts = [m[1] for m in options if m[2] < 0]
        rights = [m[1] for m in options if m[2] > 0]
        pairs = [(i, *straight[k], 0) for i, k in _spread(n, len(straight))] if straight else []
        pairs += [(0, exit_, 0, -1) for exit_ in lefts]
        pairs += [(n - 1, exit_, exit_.lanes - 1, 1) for exit_ in rights]
        # lanes with nowhere to go (no road ahead) share the turn on their side
        for i in set(range(n)) - {p[0] for p in pairs}:
            if lefts and (i < n / 2 or not rights):
                pairs.append((i, lefts[0], min(i, lefts[0].lanes - 1), -1))
            else:
                pairs.append((i, rights[0], max(rights[0].lanes - n + i, 0), 1))
        for i, exit_, j, turn in pairs:
            out[approach, i, exit_, j] = turn
    # every lane of an exit needs a way in
    fed = {(key[2], key[3]) for key in out}
    for exit_, options in by_exit.items():
        for j in range(exit_.lanes):
            if (exit_, j) not in fed:
                approach, _, turn, _ = min(options, key=lambda m: (abs(m[2]), m[2], abs(m[3])))
                n = approach.lanes
                i = {-1: 0, 1: n - 1}.get(turn, int(j * (n - 1) / max(exit_.lanes - 1, 1) + 0.5))
                out[approach, i, exit_, j] = turn
    return out


def thin(pts: np.ndarray) -> np.ndarray:
    """Fewer points where a curve is nearly straight: one every 4 m, or every 4 degrees of heading."""
    keep = [0]
    for i in range(1, len(pts) - 1):
        k = keep[-1]
        if (np.linalg.norm(pts[i + 1] - pts[k]) > 4.0
                or abs(angle(unit(pts[k + 1] - pts[k]), unit(pts[i + 1] - pts[i]))) > math.radians(4)):
            keep.append(i)
    return pts[[*keep, len(pts) - 1]]


def turn_curve(p0, u0, p1, u1, turn: int) -> np.ndarray:
    """The way across from p0 heading u0 to p1 heading u1: straight legs and one bend near the corner."""
    chord = float(np.linalg.norm(p1 - p0))
    det = u0[0] * u1[1] - u0[1] * u1[0]
    if turn and abs(det) > 0.2:
        d = p1 - p0
        a = (d[0] * u1[1] - d[1] * u1[0]) / det  # distance ahead of p0 to where the two headings meet
        b = (u0[0] * d[1] - u0[1] * d[0]) / det  # and from there to p1
        if a > 4.0 and b > 4.0:
            corner = p0 + u0 * a
            # the tangent length of a turn with the wanted radius
            r = min(a, b, RADIUS[turn] * math.tan(abs(angle(u0, u1)) / 2))
            q0, q1 = corner - u0 * r, corner + u1 * r
            steps = max(3, math.ceil(2 * r / 1.3), math.ceil(abs(angle(u0, u1)) / math.radians(12)))
            bend = [(1 - t) ** 2 * q0 + 2 * t * (1 - t) * corner + t ** 2 * q1 for t in np.linspace(0, 1, steps + 1)]
            legs = ([p0] if a - r > 0.3 else []), ([p1] if b - r > 0.3 else [])
            out = np.array(legs[0] + bend + legs[1])
            out[0], out[-1] = p0, p1
            return out
    # no corner to aim at (or straight on): an S between the two headings
    h = chord * 0.4
    c0, c1 = p0 + u0 * h, p1 - u1 * h
    steps = max(2, math.ceil(chord / 1.3), math.ceil(abs(angle(u0, u1)) / math.radians(10)))
    out = np.array([(1 - t) ** 3 * p0 + 3 * t * (1 - t) ** 2 * c0 + 3 * t * t * (1 - t) * c1 + t ** 3 * p1
                    for t in np.linspace(0, 1, steps + 1)])
    off = np.abs((out - p0) @ left_of(unit(p1 - p0)))
    return out[[0, -1]] if off.max() < 0.05 else out


def at_the_edge(pts: np.ndarray, box, entry: bool) -> np.ndarray:
    """A lane cut where it enters or leaves the play area; beside a junction on the very edge it keeps a few metres."""
    line = shapely.LineString(pts)
    inside = max(lines(line.intersection(box)), key=lambda p: p.length, default=None)
    if inside is not None and inside.length >= ROOM:
        return np.asarray(inside.coords)
    if line.length <= ROOM:
        return pts
    return np.asarray(substring(line, *((line.length - ROOM, line.length) if entry else (0.0, ROOM))).coords)
