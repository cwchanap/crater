"""Car traffic (see "Traffic" in docs/design.md): lanes along the big roads, turn lanes across their junctions,
which of those touch, and the lights.

`roadgraph` works out where a car can go, `lanes` draws the lines, `kerbs` fits the walk lines to them.
"""
import math
from collections import defaultdict
from dataclasses import dataclass, field

import numpy as np
import shapely

from common import bounds_box, overture
from lanes import TOUCH, at_the_edge, connect, lane_points, make_room, smooth, squeeze, thin, trim_ends, turn_curve
from roadgraph import CLASS_RANK, at, axis_gap, heading, road_graph, unit
from streets import Road

# m/s on the lanes, and on the way across a junction when turning left or right
SPEED = {"trunk": 13.9, "primary": 12.5, "secondary": 11.1, "tertiary": 9.0}
TURN_SPEED = {-1: 5.0, 1: 6.0}
TURN_RANK = {0: 2, -1: 1, 1: 0}
# a mapped signal this close to a junction puts it under lights
SIGNAL_REACH = 30.0
# a green wave: each junction's lights start as much later as this speed needs to reach it
WAVE, CYCLE = 11.0, 52.0


@dataclass
class Junction:
    nodes: list
    groups: tuple = ()  # (group of phase 0, group of phase 1) where there are lights
    axis: np.ndarray | None = None
    reach: float = 0.0

    def group(self, u) -> int:
        return self.groups[0 if axis_gap(u, self.axis) <= math.pi / 4 else 1]


def _lights(ways, cluster, moves, where) -> tuple[list[Junction], list]:
    """Junctions near a mapped signal where streets cross get two groups, one per direction."""
    junctions = [Junction([]) for _ in range(max(cluster.values(), default=-1) + 1)]
    for node, c in cluster.items():
        junctions[c].nodes.append(where[node])
    signals = shapely.MultiPoint([r["geom"].centroid for r in overture("infrastructure")
                                  if r["class"] == "traffic_signals"])
    shapely.prepare(signals)
    groups, inner = [], bounds_box(-15.0)
    approaches = defaultdict(set)
    for move in moves:
        approaches[cluster[move[0].head]].add(move[0])
    for c, junction in enumerate(junctions):
        coming = sorted(approaches[c], key=lambda w: (-CLASS_RANK[w.cls], -w.half_end, w.chain))
        junction.reach = max((w.end for w in coming), default=0.0) + 8.0
        # on the very edge there is no kerb to stand a pole on
        if not coming or not all(inner.contains(shapely.Point(p)) for p in junction.nodes) or not any(
                shapely.dwithin(signals, shapely.Point(p), SIGNAL_REACH) for p in junction.nodes):
            continue
        axis = coming[0].u_in()
        if all(axis_gap(w.u_in(), axis) <= math.pi / 4 for w in coming):
            continue
        # the same way round for both directions of the avenue: eastwards, or southwards
        axis = axis * (1 if (axis[0] if abs(axis[0]) > abs(axis[1]) else axis[1]) > 0 else -1)
        offset = round(float(np.mean(junction.nodes, axis=0) @ axis) / WAVE % CYCLE, 1)
        junction.axis, junction.groups = axis, (len(groups), len(groups) + 1)
        groups += [[offset, 0], [offset, 1]]
    return junctions, groups


def _conflicts(lanes: list[dict], turns: list[int], meta: dict) -> None:
    """`cross` for turn lanes of one junction that touch, and `yield` for those that go first."""
    shapes = shapely.linestrings([p for i in turns for p in lanes[i]["pts"]],
                                 indices=[n for n, i in enumerate(turns) for _ in lanes[i]["pts"]])
    tree = shapely.STRtree(shapes)
    found = tree.query(shapes, predicate="dwithin", distance=TOUCH)
    for n, m in sorted(zip(*found.tolist())):
        i, k = turns[n], turns[m]
        source, junction, priority = meta[i]
        other, at_junction, theirs = meta[k]
        if i == k or source == other or junction != at_junction:
            continue
        lanes[i].setdefault("cross", []).append(k)
        if theirs > priority:
            lanes[i].setdefault("yield", []).append(k)


@dataclass
class Network:
    lanes: list
    groups: list
    approaches: list = field(default_factory=list)  # for the signal poles: one per lit stop line
    roads: list = field(default_factory=list)       # carriageways with their junctions, for the crossings
    junctions: list = field(default_factory=list)
    dropped: list = field(default_factory=list)     # (name, class, metres) of one-way road length cars cannot use

    def pruned(self) -> list:
        """`dropped` added up by street, the longest first."""
        total = defaultdict(float)
        for name, cls, length in self.dropped:
            total[name, cls] += length
        return [(name, cls, length) for (name, cls), length in sorted(total.items(), key=lambda t: -t[1])]


def build(roads: list[Road]) -> Network:
    """The whole network of lanes; `lanes[i]["pts"]` is turned into the contract's "p" by `records`."""
    edges, ways, cluster, moves, arcs, where = road_graph(roads)
    for way in ways:
        smooth(way)
    squeeze(ways)
    trim_ends(ways, cluster, roads)
    junctions, groups = _lights(ways, cluster, moves, where)
    network = Network([], groups, junctions=junctions)

    lanes, box = network.lanes, bounds_box()
    connections = connect(moves)
    for _ in range(4):
        shapes = {(way, i): lane_points(way, i) for way in ways if not way.internal for i in range(way.lanes)}
        curves = {}
        for (a, i, b, j), turn in connections.items():
            p, q = shapes[a, i], shapes[b, j]
            curves[a, i, b, j] = turn_curve(p[-1], unit(p[-1] - p[-2]), q[0], unit(q[1] - q[0]), turn)
        if not make_room(shapes, curves, cluster):
            break

    index = {}
    for (way, i), pts in shapes.items():
        junction = junctions[cluster[way.head]] if way.head in cluster else None
        if way.tail[0] == "edge" or way.head[0] == "edge":
            pts = at_the_edge(pts, box, way.tail[0] == "edge")
        index[way, i] = len(lanes)
        lanes.append({"pts": pts, "v": SPEED[way.cls], "next": []})
        if junction and junction.groups:
            lanes[-1]["group"] = junction.group(way.u_in())
            if i == 0:
                stop = way.length - way.end
                u, (x, z) = heading(way.pts, stop), at(way.pts, stop)
                network.approaches.append({"x": float(x), "z": float(z), "ux": float(u[0]), "uz": float(u[1]),
                                           "half": way.half_end, "group": lanes[-1]["group"]})

    turns, meta = [], {}
    order = sorted(connections, key=lambda c: (index[c[0], c[1]], index[c[2], c[3]]))
    for a, i, b, j in order:
        turn, source, target = connections[a, i, b, j], index[a, i], index[b, j]
        # the drawn lanes may have been cut at the edge of the area, so aim at those
        p, q = lanes[source]["pts"], lanes[target]["pts"]
        curve = thin(turn_curve(p[-1], unit(p[-1] - p[-2]), q[0], unit(q[1] - q[0]), turn))
        n = len(lanes)
        lanes[source]["next"].append(n)
        speed = TURN_SPEED.get(turn, min(lanes[source]["v"], lanes[target]["v"]))
        lanes.append({"pts": curve, "v": speed, "next": [target], "turn": turn})
        turns.append(n)
        meta[n] = (source, cluster[a.head], (CLASS_RANK[a.cls], TURN_RANK[turn], i == j, -n))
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
