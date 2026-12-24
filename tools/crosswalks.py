"""Signalled pedestrian crossings on the big roads: which crosswalks have lights, and whether each one belongs to a
junction or stops the cars by itself, in the middle of a block."""
import math

import shapely

from common import lines
from roadgraph import Way
from streets import Road, crosswalks

# nobody crosses two lanes or more of these without lights, mapped signal or not
ARTERIAL = ("trunk", "primary")
# cars stop this far before the middle of the paint and are clear of it this far beyond (as `trim_ends` has it); where
# it runs aslant, before its first point across the lanes and beyond its last
BEFORE, BEYOND = 3.9, 2.5
# nearer than this to a junction, a crosswalk is the junction's: a lane between them must hold a bus (10.5 m) behind a
# car left waiting in it, or with both lights alike the bus never gets in
MIN_LINK = 20.0
# crosswalks this close along a road are one crossing: the two sides of a side street too small for cars
WIDE = 25.0
# paint this near a centreline is on it: a mapped crosswalk (a scramble's diagonal) may end right on the line
NEAR = 1.0
# a lane's stop line may be drawn this far short of the crosswalk it is for
SHORT = 3.0
# cars that turn have not begun to this soon after their stop line (or half way round a tight corner), and a crosswalk
# here is still at it
AT_STOP = 10.0


class StopLines:
    """Which stop line held the cars that are somewhere on a lane. `lanes` as in world.json, `ways` their lines."""

    def __init__(self, lanes: list[dict], ways: list):
        self.lanes, self.ways = lanes, ways
        self.before = [[] for _ in lanes]
        for i, lane in enumerate(lanes):
            for j in lane["next"]:
                self.before[j].append(i)

    def behind(self, i: int, t: float, reach: float = 60.0) -> list:
        """(group, metres since its stop line) of the cars that go straight on to `t` metres along lane `i`; the group
        is None where no light within `reach` held them. Those that turn give way to whoever is walking, and are left
        out once they have begun to."""
        if self.lanes[i].get("turn") and t >= min(AT_STOP, self.ways[i].length / 2):
            return []
        if "group" in self.lanes[i] and self.ways[i].length - t < SHORT:
            return [(self.lanes[i]["group"], 0.0)]
        if t >= reach or not self.before[i]:
            return [(None, t)]
        return [(group, since + t) for k in self.before[i] if not self.lanes[k].get("turn")
                for group, since in self.behind(k, self.ways[k].length, reach - t)]


def signalled(ways: list[Way], roads: list[Road], road, scrambles: list, signals, reach: float) -> dict:
    """way -> [(stop line, clear)], metres along it, for its signalled crosswalks as painted and walked on the drawn
    `road`, but for the zebras of the `scrambles`; `signals` are the mapped ones."""
    paint = crosswalks(roads, road, scrambles)
    tree = shapely.STRtree(paint)
    out = {}
    for way in ways:
        line = shapely.LineString(way.pts)
        arterial = way.cls in ARTERIAL and way.lanes >= 2
        lanes = line.buffer(min(way.half_start, way.half_end) - 1.0, cap_style="flat")
        # (first, last) metres along the way of each stretch of paint across its lanes
        found = sorted(sorted(line.project(shapely.Point(c)) for c in (part.coords[0], part.coords[-1]))
                       for i in tree.query(line, predicate="dwithin", distance=NEAR)
                       if arterial or shapely.dwithin(signals, paint[i], reach)
                       for part in lines(lanes.intersection(paint[i])))
        spans = []
        for first, last in found:
            if spans and first - (spans[-1][1] - BEYOND) < WIDE:
                spans[-1] = (spans[-1][0], max(spans[-1][1], last + BEYOND))
            else:
                spans.append((first - BEFORE, last + BEYOND))
        if spans:
            out[way] = spans
    return out


def fold_into_junctions(cluster: dict, crossings: dict) -> tuple[set, dict]:
    """Cuts lanes back behind the crosswalks that are a junction's. Returns the junctions that have one, and the
    crossings left on their own."""
    held, alone = set(), {}
    for way, spans in crossings.items():
        if way.internal:
            held.add(cluster[way.tail])
            continue
        for stop, clear in spans:
            # metres of lane between it and the junction on either side; the nearer one has it
            behind = stop - way.start if way.tail in cluster else math.inf
            ahead = way.length - way.end - clear if way.head in cluster else math.inf
            if min(behind, ahead) >= MIN_LINK:
                alone.setdefault(way, []).append((stop, clear))
            elif ahead <= behind:
                held.add(cluster[way.head])
                way.end = max(way.end, min(way.length - stop, way.length - way.start - 4.0))
            else:
                held.add(cluster[way.tail])
                way.start = max(way.start, min(clear, way.length - way.end - 4.0))
    return held, alone
