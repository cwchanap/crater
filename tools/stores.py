"""The stores one can walk into (docs/stores.md): where each kind of store_kinds.py goes, and what that changes in the city.

The frame of a store: origin on the ground in the middle of its front, on the wall line, +Z out to the street, +X to
the right of someone looking in from outside, so the room is z -depth..0. No bpy here.
"""
import math

import numpy as np
import shapely

from common import bounds_box, overture, primary_name, rng
from places import clean_name
from store_kinds import FRONT_WALL, KINDS, WALL, Kind

# m: places nearer than this to one another are the same shop
SAME = 25.0
# m: the ground before the door that has to be clear, and before the whole shopfront
APPROACH, FORECOURT = 2.5, 1.2
# what is built to start under this height stands in a room or in front of one
OVERHEAD = 3.42


class Frame:
    """The local frame of a store at (x, z), its front turned by `yaw` as three.js turns it."""

    def __init__(self, x: float, z: float, yaw: float):
        self.origin = np.array((x, z))
        self.n = np.array((math.sin(yaw), math.cos(yaw)))  # +Z, out of the front
        self.u = np.array((self.n[1], -self.n[0]))  # +X

    def point(self, x: float, z: float) -> np.ndarray:
        return self.origin + self.u * x + self.n * z

    def rect(self, x0: float, x1: float, z0: float, z1: float) -> shapely.Polygon:
        return shapely.Polygon([self.point(x, z) for x, z in ((x0, z0), (x0, z1), (x1, z1), (x1, z0))])


def _clusters(kind: Kind) -> list[list[dict]]:
    """The stores of a kind that the map knows, whatever it files them under, each as the places that name it."""
    rows = [r for r in overture("place") if r["confidence"] >= kind.confidence
            and kind.names.search(primary_name(r) or "") and not kind.others.search(primary_name(r))]
    clusters: list[list[dict]] = []
    for row in sorted(rows, key=lambda r: (-r["confidence"], r["id"])):
        here = row["geom"].centroid
        same = next((c for c in clusters if here.distance(c[0]["geom"].centroid) < SAME), None)
        if same is None:
            clusters.append([row])
        else:
            same.append(row)
    return clusters


class _Town:
    """What a site has to fit into."""

    def __init__(self, edges: list, solids: list, hand: list, obstacles: list, grid):
        self.edges, self.grid = edges, grid
        self.walls = shapely.STRtree([shapely.LineString([e["a"], e["a"] + e["u"] * e["len"]]) for e in edges])
        # whatever is built low enough to stand in a room or in front of one
        self.low = [s["geom"] for s in solids if s["y0"] < OVERHEAD] + hand
        self.built = shapely.STRtree(self.low)
        self.blocked = shapely.STRtree(obstacles)
        self.taken: list = []

    def options(self, p: np.ndarray, kind: Kind) -> list[tuple]:
        """(distance, edge, metres along it) of every front near `p`, the nearest first."""
        out = []
        for i in self.walls.query(shapely.Point(p), predicate="dwithin", distance=kind.reach):
            e = self.edges[i]
            half = kind.size[0] / 2 + WALL
            first, last = half, e["len"] - half
            if last < first or e["top"] < kind.lowest:
                continue
            for s in np.linspace(first, last, int((last - first) / 0.25) + 2):
                d = math.dist(p, e["a"] + e["u"] * s)
                if d <= kind.reach:
                    out.append((d, int(i), float(s)))
        return sorted(out)

    def fit(self, edge: dict, s: float, kind: Kind) -> dict | None:
        """The site with its front `s` along a wall, if the room is inside that building and people can get to it."""
        x, z = (round(float(v), 2) for v in edge["a"] + edge["u"] * s)
        yaw = round(math.atan2(*edge["n"]), 4)
        frame = Frame(x, z, yaw)
        (width, depth, _), door = kind.size, kind.door
        half = width / 2 + WALL
        room = frame.rect(-half, half, -depth - WALL, 0.0)
        # the edge lies on the footprint's own outline, give or take the rounding of the origin
        if not edge["foot"].buffer(0.02).contains(room) or not bounds_box(-3.0).contains(room):
            return None
        if any(self.low[i] is not edge["foot"] and self.low[i].intersection(room).area > 0.01
               for i in self.built.query(room, predicate="intersects")):
            return None
        before = shapely.union(frame.rect(-width / 2, width / 2, 0.05, FORECOURT),
                               frame.rect(door[0] - 0.3, door[1] + 0.3, 0.05, APPROACH))
        if len(self.blocked.query(before, predicate="intersects")):
            return None
        if self.grid.component(*frame.point(sum(door) / 2, 1.5)) != self.grid.main:
            return None
        space = frame.rect(-half, half, -depth - WALL, APPROACH)
        if any(space.intersects(other) for other in self.taken):
            return None
        self.taken.append(space)
        return {"kind": kind, "x": x, "z": z, "yaw": yaw, "frame": frame, "key": edge["key"], "top": edge["top"]}


def pick(edges: list, solids: list, hand: list, obstacles: list, grid) -> list[dict]:
    """The sites, kind by kind, deterministic for the same data.

    `edges` are places.facades of the `solids`, `hand` the footprints of what is modelled by hand, `obstacles` all
    that stops people (as drawn, stairwells included) and `grid` the walkable ground.
    """
    town = _Town(edges, solids, hand, obstacles, grid)
    sites = []
    for kind in KINDS.values():
        for cluster in _clusters(kind):
            for row in cluster:
                name = clean_name(primary_name(row))
                here = np.array(row["geom"].centroid.coords[0])
                fits = (town.fit(edges[i], s, kind) for _, i, s in town.options(here, kind)) if name else ()
                site = next((f for f in fits if f), None)
                if site:
                    sites.append({**site, "name": name, "places": [r["id"] for r in cluster]})
                    break
    return sites


def place_ids(sites: list[dict]) -> set:
    """The places that are these stores, which get no second sign: those they were found by, and whatever else bears
    a chain's name beside them (its cash machine, say)."""
    ids = set().union(*(s["places"] for s in sites))
    for kind in KINDS.values():
        fronts = shapely.MultiPoint([s["frame"].origin for s in sites if s["kind"] is kind])
        ids |= {r["id"] for r in overture("place")
                if kind.names.search(primary_name(r) or "") and r["geom"].centroid.distance(fronts) < SAME}
    return ids


def sign(site: dict) -> dict:
    """The name over the opening, as one of the fixed signs of places.build_signs."""
    frame, kind = site["frame"], site["kind"]
    x, z = (round(float(v), 2) for v in frame.point(0.0, 0.18))
    colour, look = kind.look or (rng("store-sign", site["name"]).choice((1, 3, 4, 5, 7)), None)
    return {"t": site["name"], "x": x, "y": round(kind.sign_y, 2), "z": z, "nx": round(float(frame.n[0]), 3),
            "nz": round(float(frame.n[1]), 3), "w": kind.size[0], "h": kind.sign_height, "v": 0, "c": colour,
            **({} if look is None else {"k": look})}


def opening(site: dict) -> list:
    """The stretch of the building's wall that is left open: its ends, from left to right seen from outside, and the
    height up to which nothing hangs before it."""
    half = site["kind"].size[0] / 2
    return [*(np.round(site["frame"].point(x, 0.0), 3).tolist() for x in (-half, half)), site["kind"].clear]


def forecourt(site: dict) -> shapely.Polygon:
    """The pavement along the shopfront, where nothing is put."""
    half = site["kind"].size[0] / 2
    return site["frame"].rect(-half - 0.1, half + 0.1, 0.0, 1.6)


def floor(site: dict) -> shapely.Polygon:
    """Where the shop's own floor is the ground and the ground layers are cut: far enough inside the floor that the
    snapping of their vertices to streets.GRID cannot open a gap beside it."""
    width, depth, _ = site["kind"].size
    return site["frame"].rect(-width / 2 + 0.05, width / 2 - 0.05, -depth + 0.05, -0.05)


def notch(site: dict) -> shapely.Polygon:
    """What is cut out of collision.json's footprints, out past the front so that nothing is left in the way."""
    width, depth, _ = site["kind"].size
    return site["frame"].rect(-width / 2 - WALL, width / 2 + WALL, -depth - WALL, 0.6)


def footprints(site: dict) -> list[tuple]:
    """What goes back into the notch: the walls round the room and beside the door, as high as the building, and the
    fittings, each as (polygon, height)."""
    frame, kind = site["frame"], site["kind"]
    half, depth = kind.size[0] / 2, kind.size[1]
    walls = frame.rect(-half - WALL, half + WALL, -depth - WALL, 0.0)
    walls = walls.difference(frame.rect(-half, half, -depth, -FRONT_WALL)).difference(frame.rect(*kind.door, -0.5, 0.5))
    return [(walls, site["top"])] + [(frame.rect(x0, x1, z0, z1), h) for x0, x1, z0, z1, h in kind.fittings.values()]


def record(sites: list[dict]) -> dict:
    """world.json's `stores`."""
    return {"kinds": {kind.id: kind.record() for kind in KINDS.values()},
            "sites": [{"kind": s["kind"].id, **{key: s[key] for key in ("name", "x", "z", "yaw")}} for s in sites]}
