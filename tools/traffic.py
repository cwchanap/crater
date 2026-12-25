"""Car traffic (see "Traffic" in docs/design.md): lanes along the big roads, turn lanes across their junctions,
which of those touch, and the lights.

`roadgraph` works out where a car can go, `lanes` draws the lines, `crosswalks` picks the crossings with lights,
`kerbs` fits the walk lines to them.
"""
import itertools
import math
from collections import defaultdict
from dataclasses import dataclass, field

import numpy as np
import shapely
from shapely.ops import substring

import scramble
from common import bounds_box, overture, polygons
from crosswalks import fold_into_junctions, signalled
from lanes import TOUCH, at_the_edge, connect, lane_points, make_room, smooth, squeeze, thin, trim_ends, turn_curve
from roadgraph import CLASS_RANK, Way, at, axis_gap, heading, road_graph, unit
from streets import Road

# m/s on the lanes, and on the way across a junction when turning left or right
SPEED = {"trunk": 13.9, "primary": 12.5, "secondary": 11.1, "tertiary": 9.0}
TURN_SPEED = {-1: 5.0, 1: 6.0}
TURN_RANK = {0: 2, -1: 1, 1: 0}
# a mapped signal this close to a junction or a crosswalk puts it under lights
SIGNAL_REACH = 30.0
# crosswalks this close are one crossing (the two sides of a dual carriageway), and it goes green with a junction
# this near along the road
SITE, TIMED = 25.0, 150.0
# a green wave: each junction's lights start as much later as this speed needs to reach it
WAVE, CYCLE, GREEN = 11.0, 52.0, 20.0
# s of green, amber and all red before the other direction starts
AMBER, ALL_RED = 3.0, 3.0


@dataclass
class Junction:
    nodes: list
    groups: tuple = ()  # (group of phase 0, group of phase 1) where there are lights
    axis: np.ndarray | None = None
    reach: float = 0.0

    def group(self, u) -> int:
        return self.groups[0 if axis_gap(u, self.axis) <= math.pi / 4 else 1]


def _forward(u) -> np.ndarray:
    """The same way round for both directions of the avenue: eastwards, or southwards."""
    return u * (1 if (u[0] if abs(u[0]) > abs(u[1]) else u[1]) > 0 else -1)


def _wave(p, axis) -> float:
    return round(float(p @ axis) / WAVE % CYCLE, 1) % CYCLE


def _group(start: float, green: float = GREEN, cycle: float = CYCLE) -> list:
    """A light group as world.json has it: green from `start` s into the cycle for `green` s, then amber and red."""
    return [round(float(start) % cycle, 1), green, cycle]


def _scramble_groups(start: float) -> list:
    """The groups of a scramble's two directions, one after the other, and the walkers': theirs is green while any
    car may move, and they cross while it is red."""
    half = scramble.GREEN + AMBER + ALL_RED
    return [_group(start, scramble.GREEN, scramble.CYCLE), _group(start + half, scramble.GREEN, scramble.CYCLE),
            _group(start, half + scramble.GREEN + AMBER, scramble.CYCLE)]


def _one_direction(lit: tuple, lanes: list[dict], groups: list, junctions: list) -> tuple:
    """`lit`, a scramble's (first, second, walking group, direction of the first), with None for a direction that no
    car waits in. The other one then has the time of both, and its lights count for the whole junction."""
    *both, walking, axis = lit
    used = {lane.get("group") for lane in lanes} & set(both)
    if len(used) == 1:
        (only,) = used
        groups[only] = _group(groups[both[0]][0], 2 * scramble.GREEN + AMBER + ALL_RED, scramble.CYCLE)
        next(j for j in junctions if j.groups == tuple(both)).groups = (only, only)
    return (*(g if g in used else None for g in both), walking, axis)


def _lights(cluster, moves, where, signals, held, alone, found) -> tuple[list[Junction], list, dict, list]:
    """The junctions, the light groups, way -> [(stop line, clear, group)] for the crossings in mid block, and per
    scramble of `found` its (first, second, walking group, direction of the first).

    A junction where streets cross gets two groups, one per direction, if a signal is mapped near it, if the roads
    are big both ways or if it has a signalled crosswalk (`held`). A signalled crosswalk where no street crosses, in
    a junction or `alone` on a way, gets one group for all directions. A junction in a scramble is lit in any case."""
    junctions = [Junction([]) for _ in range(max(cluster.values(), default=-1) + 1)]
    for node, c in cluster.items():
        junctions[c].nodes.append(where[node])
    groups, inner = [], bounds_box(-15.0)
    approaches = defaultdict(set)
    for move in moves:
        approaches[cluster[move[0].head]].add(move[0])
    single = []  # crossings without a cross street: (way, stop line, clear, junction if in one)
    scrambled: list = [None] * len(found)
    for c, junction in enumerate(junctions):
        coming = sorted(approaches[c], key=lambda w: (-CLASS_RANK[w.cls], -w.half_end, w.chain))
        junction.reach = max((w.end for w in coming), default=0.0) + 8.0
        # on the very edge there is no kerb to stand a pole on
        if not coming or not all(inner.contains(shapely.Point(p)) for p in junction.nodes):
            continue
        axis = coming[0].u_in()
        here = [k for k, s in enumerate(found) if any(s.zone.contains(shapely.Point(p)) for p in junction.nodes)]
        if here:
            axis = _forward(axis)
            triple = _scramble_groups(_wave(np.mean(junction.nodes, axis=0), axis))
            junction.axis, junction.groups = axis, (len(groups), len(groups) + 1)
            scrambled[here[0]] = (len(groups), len(groups) + 1, len(groups) + 2, axis)
            groups += triple
            continue
        across = [w for w in coming if axis_gap(w.u_in(), axis) > math.pi / 4]
        if not across:
            if c in held:
                single.append((coming[0], coming[0].length, coming[0].length, junction))
            continue
        # two lanes or more in a direction, on both roads
        big = min(max(w.lanes for w in coming if w not in across), max(w.lanes for w in across)) >= 2
        if not (c in held or big
                or any(shapely.dwithin(signals, shapely.Point(p), SIGNAL_REACH) for p in junction.nodes)):
            continue
        axis = _forward(axis)
        offset = _wave(np.mean(junction.nodes, axis=0), axis)
        junction.axis, junction.groups = axis, (len(groups), len(groups) + 1)
        groups += [_group(offset), _group(offset + CYCLE / 2)]
    for way, spans in alone.items():
        single += [(way, stop, clear, None) for stop, clear in spans
                   if all(inner.contains(shapely.Point(at(way.pts, s))) for s in (stop, clear))]
    if None in scrambled:
        raise ValueError(f"no junction at scramble {scrambled.index(None)}")
    return junctions, groups, _crossing_groups(single, groups, junctions, cluster, moves), scrambled


def _crossing_groups(single: list, groups: list, junctions: list, cluster: dict, moves: list) -> dict:
    """One group for each crossing in `single`, added to `groups`."""
    after, before = defaultdict(list), defaultdict(list)  # straight on across a junction
    for approach, exit_, turn, _ in moves:
        if turn == 0:
            after[approach].append(exit_)
            before[exit_].append(approach)
    points = [np.mean(j.nodes, axis=0) if j else at(way.pts, (stop + clear) / 2) for way, stop, clear, j in single]
    headings = [way.u_in() if j else heading(way.pts, (stop + clear) / 2) for way, stop, clear, j in single]
    site = list(range(len(single)))

    def root(i: int) -> int:
        while site[i] != i:
            i = site[i]
        return i

    for i, k in itertools.combinations(range(len(single)), 2):
        if math.dist(points[i], points[k]) < SITE and axis_gap(headings[i], headings[k]) < math.pi / 4:
            site[root(k)] = root(i)
    sites = defaultdict(list)
    for i in range(len(single)):
        sites[root(i)].append(i)

    out = defaultdict(list)
    for first, members in sites.items():
        near = [_neighbour(*single[i][:3], after, before, junctions, cluster) for i in members]
        near = min(filter(None, near), default=None)
        axis = _forward(headings[first])
        g = len(groups)
        groups.append(_group(groups[near[1]][0] if near else _wave(points[first], axis)))
        for i in members:
            way, stop, clear, junction = single[i]
            if junction:
                junction.axis, junction.groups = axis, (g, g)
            else:
                out[way].append((stop, clear, g))
    return {way: sorted(spans) for way, spans in out.items()}


def _neighbour(way, stop, clear, after, before, junctions, cluster) -> tuple[float, int] | None:
    """(metres, group of this road there) of the nearest lit junction with a cross street, along the road."""
    found = []
    # ahead of the cars, then behind them
    for links, end, away, u in ((after, "head", way.length - clear, Way.u_in), (before, "tail", stop, Way.u_out)):
        queue, seen = [(away, way)], {way}
        for distance, w in queue:
            if distance > TIMED:
                continue
            node = getattr(w, end)
            junction = junctions[cluster[node]] if node in cluster else None
            if junction and len(set(junction.groups)) == 2:
                found.append((distance, junction.group(u(w))))
                continue
            for other in links[w]:
                if other not in seen:
                    seen.add(other)
                    queue.append((distance + other.length, other))
    return min(found, default=None)


def _conflicts(lanes: list[dict], turns: list[int], meta: dict) -> None:
    """`cross` for turn lanes that touch, and `yield` for those that go first. Where junctions crowd each other, those
    of neighbouring ones touch too."""
    shapes = shapely.linestrings([p for i in turns for p in lanes[i]["pts"]],
                                 indices=[n for n, i in enumerate(turns) for _ in lanes[i]["pts"]])
    tree = shapely.STRtree(shapes)
    found = tree.query(shapes, predicate="dwithin", distance=TOUCH)
    for n, m in sorted(zip(*found.tolist())):
        i, k = turns[n], turns[m]
        source, priority = meta[i]
        other, theirs = meta[k]
        # not one and the other after it
        if i == k or source == other or lanes[i]["next"][0] == other or lanes[k]["next"][0] == source:
            continue
        lanes[i].setdefault("cross", []).append(k)
        if theirs > priority:
            lanes[i].setdefault("yield", []).append(k)


def _room(ways: list, cluster: dict, connections: dict) -> dict:
    """(way, lane) -> its line, with the ways cut back until no way across a junction sweeps over one."""
    for _ in range(4):
        shapes = {(way, i): lane_points(way, i) for way in ways if not way.internal for i in range(way.lanes)}
        curves = {}
        for (a, i, b, j), turn in connections.items():
            p, q = shapes[a, i], shapes[b, j]
            curves[a, i, b, j] = turn_curve(p[-1], unit(p[-1] - p[-2]), q[0], unit(q[1] - q[0]), turn)
        if not make_room(shapes, curves, cluster):
            break
    return shapes


@dataclass
class Network:
    lanes: list
    groups: list
    approaches: list = field(default_factory=list)  # for the signal poles: one per lit stop line
    roads: list = field(default_factory=list)       # carriageways with their junctions, for the crossings
    junctions: list = field(default_factory=list)
    zones: list = field(default_factory=list)       # (ground, group) of the crossings in mid block and at scrambles
    scrambles: list = field(default_factory=list)   # (Scramble, what _one_direction returns)
    dropped: list = field(default_factory=list)     # (name, class, metres) of one-way road length cars cannot use

    def pruned(self) -> list:
        """`dropped` added up by street, the longest first."""
        total = defaultdict(float)
        for name, cls, length in self.dropped:
            total[name, cls] += length
        return [(name, cls, length) for (name, cls), length in sorted(total.items(), key=lambda t: -t[1])]


def build(roads: list[Road], road, scrambles: list) -> Network:
    """The whole network of lanes on the drawn `road` with its `scrambles`; `lanes[i]["pts"]` is turned into the
    contract's "p" by `records`."""
    edges, ways, cluster, moves, arcs, where = road_graph(roads, scrambles)
    for way in ways:
        smooth(way)
    squeeze(ways)
    trim_ends(ways, cluster, roads, scrambles)
    connections = connect(moves)
    _room(ways, cluster, connections)  # first: crosswalks are judged by where the lanes end
    signals = shapely.MultiPoint([r["geom"].centroid for r in overture("infrastructure")
                                  if r["class"] == "traffic_signals"])
    shapely.prepare(signals)
    held, alone = fold_into_junctions(cluster, signalled(ways, roads, road, scrambles, signals, SIGNAL_REACH))
    junctions, groups, crossings, scrambled = _lights(cluster, moves, where, signals, held, alone, scrambles)
    network = Network([], groups, junctions=junctions, scrambles=list(zip(scrambles, scrambled)))
    network.zones = [(s.ground, walking) for s, (_, _, walking, _) in network.scrambles]

    lanes, box = network.lanes, bounds_box()
    shapes = _room(ways, cluster, connections)  # again: a junction with a crosswalk has grown

    def stop_line(way, s: float, group: int) -> None:
        u, (x, z) = heading(way.pts, s), at(way.pts, s)
        network.approaches.append({"x": float(x), "z": float(z), "ux": float(u[0]), "uz": float(u[1]),
                                   "half": way.half_end, "group": group})

    # the lane that leads away from a way's tail and the one that ends at its head: two where a crossing cuts it
    first, last = {}, {}
    scrambled = {first_group for _, (first_group, _, _, _) in network.scrambles}
    for (way, i), pts in shapes.items():
        junction = junctions[cluster[way.head]] if way.head in cluster else None
        if way.tail[0] == "edge" or way.head[0] == "edge":
            pts = at_the_edge(pts, box, way.tail[0] == "edge")
        first[way, i] = len(lanes)
        line, done, v = shapely.LineString(pts), 0.0, SPEED[way.cls]
        for stop, clear, group in crossings.get(way, ()):
            near, far = (line.project(shapely.Point(at(way.pts, s))) for s in (stop, clear))
            n = len(lanes)
            lanes.append({"pts": np.asarray(substring(line, done, near).coords), "v": v, "next": [n + 1],
                          "group": group})
            lanes.append({"pts": np.asarray(substring(line, near, far).coords), "v": v, "next": [n + 2], "turn": 0})
            done = far
            if i == 0:
                stop_line(way, stop, group)
        if done:
            pts = np.asarray(substring(line, done, line.length).coords)
        last[way, i] = len(lanes)
        lanes.append({"pts": pts, "v": v, "next": []})
        if junction and junction.groups:
            # a scramble holds cars far back, where their road may not yet have turned in: there it counts where they wait
            waiting = heading(way.pts, way.length - way.end) if junction.groups[0] in scrambled else way.u_in()
            lanes[-1]["group"] = junction.group(waiting)
            if i == 0:
                stop_line(way, way.length - way.end, lanes[-1]["group"])
    network.scrambles = [(s, _one_direction(lit, lanes, groups, junctions)) for s, lit in network.scrambles]
    for way, spans in crossings.items():
        for stop, clear, group in spans:
            ground = substring(shapely.LineString(way.pts), stop, clear).buffer(way.half_end + 1.0, cap_style="flat")
            network.zones.append((ground, group))

    turns, meta = [], {}
    order = sorted(connections, key=lambda c: (last[c[0], c[1]], first[c[2], c[3]]))
    for a, i, b, j in order:
        turn, source, target = connections[a, i, b, j], last[a, i], first[b, j]
        # the drawn lanes may have been cut at the edge of the area, so aim at those
        p, q = lanes[source]["pts"], lanes[target]["pts"]
        curve = thin(turn_curve(p[-1], unit(p[-1] - p[-2]), q[0], unit(q[1] - q[0]), turn))
        n = len(lanes)
        lanes[source]["next"].append(n)
        speed = TURN_SPEED.get(turn, min(lanes[source]["v"], lanes[target]["v"]))
        lanes.append({"pts": curve, "v": speed, "next": [target], "turn": turn})
        turns.append(n)
        meta[n] = (source, (CLASS_RANK[a.cls], TURN_RANK[turn], i == j, -n))
    _conflicts(lanes, turns, meta)

    # carriageways in use, and which junction (if lit) each end belongs to
    chains = defaultdict(list)
    for way in ways:
        chains[way.chain].append(way)
    for both in chains.values():
        way = both[0]
        ends = []
        for node, u in ((way.tail, way.u_out()), (way.head, way.u_in())):
            if node in cluster and junctions[cluster[node]].groups:
                ends.append((junctions[cluster[node]], junctions[cluster[node]].group(u)))
        for arc in way.arcs:
            edge = edges[arc[0]]
            network.roads.append((shapely.LineString(edge.pts), edge.road.half, ends))

    used = {a[0] for w in ways for a in w.arcs}
    for i, edge in enumerate(edges):
        length = shapely.LineString(edge.pts).intersection(box).length
        directions = [True] if edge.road.oneway else [True, False]
        missing = sum((i, forward) not in arcs for forward in directions) if i in used else len(directions)
        if missing:
            network.dropped.append((edge.road.name, edge.road.cls, length * missing))
    return network


# m from the middle of a lane to the nearest wall: half a bus, and what collision.json rounds away
ROOM = 1.4


def clear_lanes(solids: list[dict], network: Network) -> list[dict]:
    """Cut back every wall on the ground that a lane would run through or brush."""
    lanes = [shapely.LineString(lane["pts"]) for lane in network.lanes]
    tree = shapely.STRtree(lanes)
    out = []
    for solid in solids:
        near = tree.query(solid["geom"], predicate="dwithin", distance=ROOM) if solid["collide"] else []
        if not len(near):
            out.append(solid)
            continue
        rest = solid["geom"].difference(shapely.union_all([lanes[i].buffer(ROOM, quad_segs=3) for i in near]))
        out += [{**solid, "geom": g, "key": f"{solid['key']}/l{j}"} for j, g in enumerate(polygons(rest, 6.0))]
    return out


def records(network: Network) -> list[dict]:
    """The lanes as world.json wants them."""
    out = []
    for lane in network.lanes:
        pts = lane["pts"]
        if "turn" not in lane:
            pts = np.asarray(shapely.LineString(pts).simplify(0.05).coords)
        pts = np.round(pts, 2)
        pts = pts[np.concatenate(([True], np.any(np.diff(pts, axis=0) != 0, axis=1)))]
        out.append({"p": pts.ravel().tolist(), **{k: v for k, v in lane.items() if k != "pts"}})
    return out
