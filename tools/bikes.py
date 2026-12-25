"""The rental bike stations (docs/bikes.md): where they go and how big they are.

The frame of a station: origin on the ground in the middle of its front, where one stands to take a bike, +Z away from
the bikes, +X to the right of someone looking at them, so the bikes stand at z -DEPTH..0 with their front wheels at the
back. It turns as that of a store does. No bpy here: prepare.py and check_world.py read the same measures as
bicycles.py, which models it.
"""
import math
import unicodedata

import numpy as np
import shapely

from common import bounds_box, overture, primary_name, rng
from stores import Frame

# m between two bikes side by side, how deep they stand, and what the sign takes beside the first of them
PITCH, DEPTH, SIGN = 0.62, 1.75, 0.6
# the fewest and the most bikes a station has room for, whatever its real size
FEWEST, MOST = 3, 12
# collision height: stops people and bikes, but not the camera
HEIGHT = 1.0
# the services the game has, by their id in the map's tags
SERVICES = {"docomo-cycle": "docomo", "hellocycling": "hello"}
# m: how far from its place on the map a station may stand, and how far apart two of them do
REACH, APART = 30.0, 0.8
# m: what a bike less is worth, in how much nearer its place the station is
WORTH = 1.5
# m: the free ground before the bikes, and round the rest
FRONT, ROUND = 1.6, 0.25
# m: the station's back is this near a wall, or a kerb
BEHIND = 0.3
STEP = 1.0
# how many places are looked at before giving up
TRIES = 12


def width(docks: int) -> float:
    return docks * PITCH + SIGN


def outline(frame: Frame, docks: int) -> shapely.Polygon:
    """The ground the bikes and the sign take up."""
    half = width(docks) / 2
    return frame.rect(-half, half, -DEPTH, 0.0)


def room(frame: Frame, docks: int) -> shapely.Polygon:
    """The ground that is to stay free of everything else: that, and what is before it."""
    half = width(docks) / 2 + ROUND
    return frame.rect(-half, half, -DEPTH - ROUND, FRONT)


def _mapped() -> list[dict]:
    """The stations on the map, those that several services share in one place one after the other."""
    out = []
    for row in overture("infrastructure"):
        if row["class"] != "bicycle_rental":
            continue
        tags = dict(row["source_tags"] or ())
        service = SERVICES.get(tags.get("gbfs:system_id"))
        name = unicodedata.normalize("NFKC", primary_name(row) or "").strip()
        if service and name:
            docks = min(max(int(tags.get("capacity", FEWEST)), FEWEST), MOST)
            out.append({"id": row["id"], "service": service, "name": name, "docks": docks, "at": row["geom"].centroid})
    # the big ones choose first
    return sorted(out, key=lambda s: (-s["docks"], s["id"]))


def _turns(p, walls, edges: list, kerbs, lines: list) -> list[float]:
    """The ways a station near `p` may face: out from the walls there, and square to the streets."""
    turns = [math.atan2(*edges[i]["n"]) for i in walls.query(p, predicate="dwithin", distance=REACH)]
    for i in kerbs.query(p, predicate="dwithin", distance=REACH):
        line = lines[i]
        s = line.project(p)
        a, b = line.interpolate(max(s - 1.0, 0.0)), line.interpolate(min(s + 1.0, line.length))
        across = math.atan2(b.y - a.y, -(b.x - a.x))
        turns += [across, across + math.pi]
    # those within some 4 degrees of one another are the same
    return sorted({round(t % (2 * math.pi) / 0.07) % 90 * 0.07 for t in turns})


def pick(edges: list, roads: list, blocked, grid) -> tuple[list[dict], list[str]]:
    """The stations, each as near its place on the map as there is room for it, and the names of those with none.

    `edges` are places.facades, `roads` the lines of the streets, `blocked` all the ground nothing may stand on (walks
    included, which stay open) and `grid` the walkable ground."""
    walls = shapely.STRtree([shapely.LineString([e["a"], e["a"] + e["u"] * e["len"]]) for e in edges])
    kerbs = shapely.STRtree(roads)
    inside = bounds_box(-3.0)
    steps = np.arange(-REACH, REACH + STEP, STEP)
    offsets = np.stack(np.meshgrid(steps, steps), -1).reshape(-1, 2)
    offsets = offsets[np.hypot(*offsets.T) <= REACH]
    # from the middle of the free ground a station needs to its origin, and to the nearest edge of that ground
    middle = (FRONT - DEPTH - ROUND) / 2
    least = min(width(FEWEST) / 2 + ROUND, (FRONT + DEPTH + ROUND) / 2)
    found, homeless, taken, racks = [], [], [], []

    def rects(centers: np.ndarray, turn: float, docks: int) -> np.ndarray:
        """The free ground stations of this size need, around `centers`."""
        n = np.array((math.sin(turn), math.cos(turn)))
        u = np.array((n[1], -n[0])) * (width(docks) / 2 + ROUND)
        n *= (FRONT + DEPTH + ROUND) / 2
        return shapely.polygons(np.stack([centers - u - n, centers - u + n, centers + u + n, centers + u - n], axis=1))

    def nearest(ground, p, most: int, turns: list[float]) -> tuple[np.ndarray, float, int] | None:
        """Where the free ground nearest to `p` is, which way to face there, and for how many bikes."""
        centers = np.array((p.x, p.y)) + offsets
        roomy = shapely.distance(ground, shapely.points(centers)) >= least
        centers, away = centers[roomy], np.hypot(*offsets[roomy].T)
        best, score = None, math.inf
        for turn in turns:
            at, off = centers, away
            for docks in range(FEWEST, most + 1):
                # what is free for this many bikes; only that can have room for more
                free = ~shapely.intersects(ground, rects(at, turn, docks))
                at, off = at[free], off[free]
                if not len(at):
                    break
                k = int(np.argmin(off))
                if off[k] + WORTH * (most - docks) < score - 1e-6:
                    score = float(off[k] + WORTH * (most - docks))
                    best = at[k] - middle * np.array((math.sin(turn), math.cos(turn))), turn, docks
                if off[k] >= score:
                    break
        return best

    for station in _mapped():
        p = station["at"]
        around = REACH + 12.0
        near = shapely.clip_by_rect(blocked, p.x - around, p.y - around, p.x + around, p.y + around)
        ground = shapely.union_all([near.buffer(0), *(t for t in taken if t.distance(p) < around)])
        turns = _turns(p, walls, edges, kerbs, roads)
        for _ in range(TRIES):
            shapely.prepare(ground)
            best = nearest(ground, p, station["docks"], turns)
            if best is None:
                homeless.append(station["name"])
                break
            at, turn, docks = best
            frame = _against(at, turn, docks, ground)
            rack = outline(frame, docks)
            if inside.contains(rack) and grid.ways_out(*frame.point(0.0, 1.0), [*racks, rack]):
                racks.append(rack)
                taken.append(room(frame, docks).buffer(APART))
                found.append({**station, "docks": docks, "frame": frame, "yaw": round(turn, 4),
                              # some are out, so there is always one to take and a place to bring one back to
                              "bikes": round(1 + (docks - 2) * rng("bikes", station["id"]).uniform(0.3, 1.0))})
                break
            # a yard that the bikes would close off, or the edge of the city: not here
            ground = shapely.union(ground, rack)
        else:
            homeless.append(station["name"])
    return found, homeless


def _against(at: np.ndarray, turn: float, docks: int, ground) -> Frame:
    """The frame of a station moved back until there is a wall or a kerb BEHIND it, if one is near."""
    frame = Frame(*np.round(at, 2), turn)
    half = width(docks) / 2 + ROUND
    for back in np.arange(0.0, 1.2, 0.1):
        if ground.intersects(frame.rect(-half, half, -DEPTH - BEHIND - back - 0.1, FRONT - back)):
            return Frame(*np.round(frame.point(0.0, -back), 2), turn)
    return frame


def record(stations: list[dict]) -> list[dict]:
    """world.json's `bikes`."""
    return [{"service": s["service"], "name": s["name"], "x": round(float(s["frame"].origin[0]), 2),
             "z": round(float(s["frame"].origin[1]), 2), "yaw": s["yaw"], "docks": s["docks"], "bikes": s["bikes"]}
            for s in stations]
