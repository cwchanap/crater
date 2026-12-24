"""The graph cars drive on, from the mapped centrelines of the big roads: edges between connectors, the dead ends
dropped, the nodes of one intersection gathered into a junction, and the ways across each."""
import math
from collections import Counter, defaultdict
from dataclasses import dataclass

import numpy as np
import shapely
from shapely.ops import substring

from common import bounds_box, lines
from streets import MAJOR, Road, connector_points, lane_centres

# the roads that get lanes
CARS = MAJOR
# who goes first: the bigger road, then straight on before a left turn before a right turn
CLASS_RANK = {"trunk": 3, "primary": 2, "secondary": 1, "tertiary": 0}
# nodes joined by a stretch this short are one intersection, as long as it stays this compact
CLUSTER_EDGE, CLUSTER_SPAN = 34.0, 60.0
# where only the number of lanes changes is no intersection, and part of one only if it is this close
WIDENING_EDGE = 15.0
# m from a scramble's ground within which a U-turn bay counts as beside it
BAY_REACH = 20.0
# a tunnel or ramp that starts this close before the next road is bridged: the ground here is flat. Two
# carriageways that end side by side and closer than this turn round into each other instead
BRIDGE, TURNAROUND = 35.0, 16.0
# headings differ by more than this: a turn, or a U-turn (which no car makes), sooner when back into the same street
TURN, U_TURN, BACK = math.radians(35), math.radians(150), math.radians(105)


def unit(v) -> np.ndarray:
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) or 1.0)


def left_of(u) -> np.ndarray:
    """Unit vector to the left of heading `u`, or of each row of headings, seen from above (+z is south)."""
    return np.asarray(u)[..., ::-1] * (1, -1)


def angle(u, v) -> float:
    """Turn from heading `u` to heading `v`, positive to the left."""
    return math.atan2(float(v @ left_of(u)), float(u @ v))


def axis_gap(u, v) -> float:
    """Angle between two lines of travel, whichever way along them."""
    return math.acos(min(abs(float(u @ v)), 1.0))


def lengths(pts: np.ndarray) -> np.ndarray:
    """Distance along the polyline at each of its points."""
    return np.concatenate(([0.0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))))


def at(pts: np.ndarray, s) -> np.ndarray:
    along = lengths(pts)
    return np.stack((np.interp(s, along, pts[:, 0]), np.interp(s, along, pts[:, 1])), axis=-1)


def heading(pts: np.ndarray, s, reach: float = 1.0) -> np.ndarray:
    """The direction of the polyline `s` metres along it; a row for each if `s` is an array."""
    total = lengths(pts)[-1]
    step = at(pts, np.minimum(s + reach, total)) - at(pts, np.maximum(s - reach, 0.0))
    # vecdot rounds as `unit` does, for one row as for many
    size = np.sqrt(np.vecdot(step, step))[..., None]
    return step / np.where(size, size, 1.0)


@dataclass(eq=False)
class Edge:
    """A stretch of road between two nodes. Nodes are connector ids, or tuples for those made up here."""
    a: object
    b: object
    pts: np.ndarray
    road: Road
    part: object  # the mapped piece it was cut from: what "straight on" means where roads cross on two levels

    @property
    def lanes(self) -> list[float]:
        """Offsets to the driver's left of the lanes of one direction, the kerb lane first."""
        return sorted((c for c in lane_centres(self.road) if self.road.oneway or c > 0), reverse=True)


def _cut(edge_pts: np.ndarray, stops: list, road: Road, part) -> list[Edge]:
    """Edges between consecutive (distance, node) stops along a line."""
    line = shapely.LineString(edge_pts)
    return [Edge(a, b, np.asarray(substring(line, s0, s1).coords), road, part)
            for (s0, a), (s1, b) in zip(stops, stops[1:]) if s1 - s0 > 0.05]


def _edges(roads: list[Road]) -> list[Edge]:
    """The car roads cut at every connector and ended where they leave the play area."""
    points = connector_points()
    inside, around = bounds_box(), bounds_box(40.0)  # lanes are cut exactly at the bounds once they are drawn
    edges = []
    for part, road in enumerate(r for r in roads if r.cls in CARS):
        line = road.line
        stops = sorted((line.project(points[c]), c) for c in road.connectors if line.distance(points[c]) < 0.5)
        if not stops or stops[0][0] > 1.0:
            stops.insert(0, (0.0, ("end", *np.round(line.coords[0]))))
        if stops[-1][0] < line.length - 1.0:
            stops.append((line.length, ("end", *np.round(line.coords[-1]))))
        for edge in _cut(np.asarray(line.coords), stops, road, part):
            for piece in lines(shapely.LineString(edge.pts).intersection(around)):
                if not piece.intersects(inside):
                    continue
                ends = [inside.contains(shapely.Point(p)) for p in (piece.coords[0], piece.coords[-1])]
                a = edge.a if ends[0] else ("edge", len(edges), 0)
                b = edge.b if ends[1] else ("edge", len(edges), 1)
                edges.append(Edge(a, b, np.asarray(piece.coords), road, part))
    # where a road stops dead right at the bounds, the rest of it lies wholly outside and was not loaded
    degree = Counter(n for e in edges for n in (e.a, e.b))
    for i, edge in enumerate(edges):
        for end, name in ((0, "a"), (-1, "b")):
            node = getattr(edge, name)
            p = shapely.Point(edge.pts[end])
            if node[0] != "edge" and degree[node] == 1 and (not inside.contains(p) or inside.exterior.distance(p) < 5):
                setattr(edge, name, ("edge", i, end))
            # run on a little past the edge, so that every lane offset from it still gets there
            if getattr(edge, name)[0] == "edge":
                far = edge.pts[end] + unit(edge.pts[end] - edge.pts[1 if end == 0 else -2]) * 40.0
                edge.pts = np.concatenate(([far], edge.pts) if end == 0 else (edge.pts, [far]))
    return edges


def _split_crossings(edges: list[Edge]) -> list[Edge]:
    """Roads that cross without a shared connector (two levels in reality) meet in a node of their own."""
    shapes = [shapely.LineString(e.pts) for e in edges]
    tree = shapely.STRtree(shapes)
    stops = defaultdict(list)
    count = 0
    for i, edge in enumerate(edges):
        for k in sorted(tree.query(shapes[i], predicate="crosses")):
            if k <= i or {edge.a, edge.b} & {edges[k].a, edges[k].b}:
                continue
            for p in shapely.get_parts(shapes[i].intersection(shapes[k])):
                for n in (i, k):
                    stops[n].append((shapes[n].project(p), ("cross", count)))
                count += 1
    out = []
    for i, edge in enumerate(edges):
        if i not in stops:
            out.append(edge)
            continue
        cuts = [(0.0, edge.a), *sorted(stops[i]), (shapes[i].length, edge.b)]
        out += _cut(edge.pts, cuts, edge.road, edge.part)
    return out


def _bridges(edges: list[Edge]) -> list[Edge]:
    """Edges across the short gap where a street dives into a tunnel just before the next road."""
    degree = Counter(n for e in edges for n in (e.a, e.b))
    where = {n: p for e in edges for n, p in ((e.a, e.pts[0]), (e.b, e.pts[-1]))}
    out = []
    for edge in edges:
        for node, other, end, before in ((edge.a, edge.b, 0, 1), (edge.b, edge.a, -1, -2)):
            if node[0] != "end" or degree[node] > 1:
                continue
            p, outward = where[node], unit(edge.pts[end] - edge.pts[before])
            near = [(float(np.linalg.norm(q - p)), str(n), n) for n, q in where.items()
                    if n not in (node, other) and unit(q - p) @ outward > 0.7]
            if near and min(near)[0] <= BRIDGE:
                target = min(near)[2]
                a, b = (target, node) if end == 0 else (node, target)
                out.append(Edge(a, b, np.array((where[a], where[b])), edge.road, edge.part))
    return out


def _turnarounds(edges: list[Edge], bridges: list[Edge]) -> list[Edge]:
    """A dual carriageway that stops dead (a tunnel too long to bridge) would lose its cars: let them turn round.

    The two dead ends are moved back so that the half circle between them stays on the road."""
    degree = Counter(n for e in edges + bridges for n in (e.a, e.b))
    ending = [e for e in edges if e.road.oneway and e.b[0] == "end" and degree[e.b] == 1]
    starting = [e for e in edges if e.road.oneway and e.a[0] == "end" and degree[e.a] == 1]
    out = []
    for a in ending:
        for b in list(starting):
            p, q = a.pts[-1], b.pts[0]
            forward, back = unit(p - a.pts[-2]), unit(q - b.pts[1])
            r = float(np.linalg.norm(p - q)) / 2
            room = r + 4.0
            if 2 * r > TURNAROUND or forward @ back < 0.8:
                continue
            first, second = shapely.LineString(a.pts), shapely.LineString(b.pts)
            if min(first.length, second.length) < 2 * room:
                continue
            a.pts = np.asarray(substring(first, 0, first.length - room).coords)
            b.pts = np.asarray(substring(second, room, second.length).coords)
            p, q = a.pts[-1], b.pts[0]
            centre, side = (p + q) / 2, (p - q) / 2
            bulge = forward * np.linalg.norm(side)
            arc = [centre + side * math.cos(t) + bulge * math.sin(t) for t in np.linspace(0, math.pi, 9)]
            out.append(Edge(a.b, b.a, np.array(arc), a.road, a.part))
            starting.remove(b)
            break
    return out


def _tail(edges, arc):
    return edges[arc[0]].a if arc[1] else edges[arc[0]].b


def _head(edges, arc):
    return edges[arc[0]].b if arc[1] else edges[arc[0]].a


def _points(edges, arc) -> np.ndarray:
    return edges[arc[0]].pts if arc[1] else edges[arc[0]].pts[::-1]


def _prune(edges: list[Edge], arcs: set) -> set:
    """Drop directed edges that lead nowhere or that nothing leads to, until none is left."""
    arcs = set(arcs)
    leaving, arriving = defaultdict(set), defaultdict(set)
    for arc in arcs:
        leaving[_tail(edges, arc)].add(arc)
        arriving[_head(edges, arc)].add(arc)

    def follows(x, y) -> bool:
        node = _head(edges, x)
        if x[0] == y[0] or (node[0] == "cross" and edges[x[0]].part != edges[y[0]].part):
            return False
        a, b = _points(edges, x), _points(edges, y)
        return abs(angle(unit(a[-1] - a[-2]), unit(b[1] - b[0]))) < U_TURN

    while True:
        dead = {arc for arc in arcs
                if (_head(edges, arc)[0] != "edge" and not any(follows(arc, o) for o in leaving[_head(edges, arc)]))
                or (_tail(edges, arc)[0] != "edge" and not any(follows(o, arc) for o in arriving[_tail(edges, arc)]))}
        if not dead:
            return arcs
        arcs -= dead
        for arc in dead:
            leaving[_tail(edges, arc)].discard(arc)
            arriving[_head(edges, arc)].discard(arc)


@dataclass(eq=False)
class Way:
    """One driving direction of the road between two junctions (or the edge of the play area)."""
    chain: int
    arcs: list
    tail: object
    head: object
    pts: np.ndarray
    breaks: list  # (distance where an edge begins, distance where it ends, lane offsets)
    cls: str
    half_start: float
    half_end: float
    start: float = 0.0  # how much is cut off at the tail, for the junction
    end: float = 0.0    # and at the head, where the stop line is
    internal: bool = False

    @property
    def length(self) -> float:
        return float(lengths(self.pts)[-1])

    @property
    def lanes(self) -> int:
        return len(self.breaks[0][2])

    @property
    def is_link(self) -> bool:
        return self.half_end == 3.0

    # headings a little way off the junction: a centreline often kinks right at the node
    def u_in(self) -> np.ndarray:
        near, far = min(6.0, self.length / 3), min(25.0, self.length)
        return unit(at(self.pts, self.length - near) - at(self.pts, self.length - far))

    def u_out(self) -> np.ndarray:
        near, far = min(6.0, self.length / 3), min(25.0, self.length)
        return unit(at(self.pts, far) - at(self.pts, near))


def _way(edges, chain: int, arcs: list) -> Way:
    pts, breaks, s = [_points(edges, arcs[0])], [], 0.0
    pts += [_points(edges, a)[1:] for a in arcs[1:]]
    for arc in arcs:
        length = float(lengths(_points(edges, arc))[-1])
        breaks.append((s, s + length, edges[arc[0]].lanes))
        s += length
    first, last = edges[arcs[0][0]], edges[arcs[-1][0]]
    return Way(chain, arcs, _tail(edges, arcs[0]), _head(edges, arcs[-1]), np.concatenate(pts), breaks,
               max((edges[a[0]].road.cls for a in arcs), key=CLASS_RANK.get), first.road.half, last.road.half)


def _ways(edges: list[Edge], arcs: set) -> tuple[list[Way], set, set]:
    """The directed stretches between junction nodes, those nodes, and which of them only change the number of lanes."""
    incident = defaultdict(list)
    for i in sorted({a[0] for a in arcs}):
        incident[edges[i].a].append(i)
        incident[edges[i].b].append(i)
    widenings = {n for n, es in incident.items()
                 if len(es) == 2 and n[0] != "cross" and len(edges[es[0]].lanes) != len(edges[es[1]].lanes)}
    # three arms, a crossing without connector, or a change in the number of lanes
    junction = {n for n, es in incident.items() if len(es) > 2 or n[0] == "cross"} | widenings
    ways, seen, chain = [], set(), 0
    for node in sorted(incident, key=str):
        if node not in junction and node[0] != "edge":
            continue
        for i in incident[node]:
            if i in seen:
                continue
            path, here = [], node
            while True:
                seen.add(i)
                path.append((i, edges[i].a == here))
                here = edges[i].b if edges[i].a == here else edges[i].a
                if here in junction or len(incident[here]) != 2:
                    break
                i = next(e for e in incident[here] if e != i)
            for order in (path, [(e, not forward) for e, forward in reversed(path)]):
                if all(a in arcs for a in order):
                    ways.append(_way(edges, chain, order))
            chain += 1
    return ways, junction, widenings


def _clusters(ways: list[Way], junction: set, widenings: set, where: dict) -> dict:
    """node -> junction number: nodes joined by short stretches, without chaining separate intersections."""
    members = {n: [n] for n in junction}
    for way in sorted(ways, key=lambda w: (w.length, w.chain)):
        a, b = way.tail, way.head
        reach = WIDENING_EDGE if a in widenings or b in widenings else CLUSTER_EDGE
        if a not in junction or b not in junction or way.length > reach or members[a] is members[b]:
            continue
        joined = members[a] + members[b]
        if max(np.linalg.norm(where[p] - where[q]) for p in joined for q in joined) <= CLUSTER_SPAN:
            for n in joined:
                members[n] = joined
    groups = list({id(m): m for m in members.values()}.values())
    groups.sort(key=lambda m: tuple(np.round(min((where[n] for n in m), key=tuple), 1)))
    return {n: i for i, m in enumerate(groups) for n in m}


def _movements(edges, ways: list[Way], cluster: dict) -> tuple[list[tuple], set]:
    """(approach, exit, turn, angle) for every way across a junction, along its inner stretches, and the chains of the
    stretches so taken."""
    for way in ways:
        way.internal = (way.tail in cluster and cluster.get(way.head) == cluster[way.tail]
                        and way.length <= CLUSTER_SPAN)
    leaving = defaultdict(list)
    for way in ways:
        leaving[way.tail].append(way)

    def follows(x: Way, y: Way) -> bool:
        if x.chain == y.chain:
            return False
        return x.head[0] != "cross" or edges[x.arcs[-1][0]].part == edges[y.arcs[0][0]].part

    out, taken = [], set()
    for approach in ways:
        if approach.internal or approach.head not in cluster:
            continue
        queue, came, found = [approach], {approach: None}, {}
        for way in queue:
            for after in leaving[way.head]:
                if not follows(way, after):
                    continue
                if not after.internal:
                    turn = angle(approach.u_in(), after.u_out())
                    name = edges[approach.arcs[-1][0]].road.name
                    same = name is not None and name == edges[after.arcs[0][0]].road.name
                    # a short link that curls round (a U-turn bay) is judged by where it set out
                    bay = approach.is_link and approach.length < 80.0
                    total = angle(approach.u_out(), after.u_out()) if bay else turn
                    if abs(turn) < (BACK if same else U_TURN) and abs(total) < U_TURN:
                        found[after] = turn
                        inner = way
                        while inner is not approach:
                            taken.add(inner.chain)
                            inner = came[inner]
                elif after not in came:
                    came[after] = way
                    queue.append(after)
        out += [(approach, exit_, 0 if abs(a) <= TURN else (-1 if a > 0 else 1), a) for exit_, a in found.items()]
    return out, taken


def _on_top(way: Way, ways: list[Way]) -> bool:
    """Whether `way` lies all along on the carriageway of a wider one between the same two nodes, as the map draws some
    slip roads: cars on both would drive through each other."""
    return any((other.tail, other.head) == (way.tail, way.head) and other.half_end > way.half_end
               and shapely.LineString(other.pts).buffer(other.half_end).contains(shapely.LineString(way.pts))
               for other in ways)


def road_graph(roads: list[Road], scrambles: list):
    """Edges, ways, junctions and movements once every dead end is gone, and the directed edges that remain.

    Beside one of the `scrambles`, a stretch inside a junction that no car takes, a U-turn bay between two carriageways,
    is gone too: it would take the forks at its ends into that junction, and the stop lines far behind the zebras."""
    beside = shapely.union_all([s.zone for s in scrambles]).buffer(BAY_REACH)
    edges = _split_crossings(_edges(roads))
    bridges = _bridges(edges)
    edges += bridges + _turnarounds(edges, bridges)
    arcs = {(i, True) for i in range(len(edges))} | {(i, False) for i, e in enumerate(edges) if not e.road.oneway}
    where = {n: p for e in edges for n, p in ((e.a, e.pts[0]), (e.b, e.pts[-1]))}
    while True:
        arcs = _prune(edges, arcs)
        ways, junction, widenings = _ways(edges, arcs)
        cluster = _clusters(ways, junction, widenings, where)
        moves, taken = _movements(edges, ways, cluster)
        fed = {m[1] for m in moves}
        leads = {m[0] for m in moves}
        bays = {w for w in ways if w.internal and w.chain not in taken and beside.intersects(shapely.LineString(w.pts))}
        dead = [w for w in ways if w in bays or _on_top(w, ways) or not w.internal
                and ((w.tail[0] != "edge" and w not in fed) or (w.head[0] != "edge" and w not in leads))]
        if not dead:
            return edges, ways, cluster, moves, arcs, where
        arcs -= {a for w in dead for a in w.arcs}
