"""The walk-in convenience stores (docs/stores.md): the layout of the one shop they all share, and where it goes.

The frame of a store: origin on the ground in the middle of its front, on the wall line, +Z out to the street, +X to
the right of someone looking in from outside, so the room is z -DEPTH..0. No bpy here: prepare.py and check_world.py
read the same layout as store.py, which models it.
"""
import math
import re

import numpy as np
import shapely

from common import bounds_box, overture, primary_name, rng
from places import MIN_CONFIDENCE, clean_name
from districts import NOT_STORES

# ---- the layout

WIDTH, DEPTH, HEIGHT = 9.0, 7.5, 2.9  # of the room inside
# the way in, on z = 0
DOOR = (0.3, 2.1)
# the building's wall is left open this high over the shopfront
FRONT_HEIGHT = 3.0
# how much building there is round the room, and the thickness of what is left of the front beside the door
WALL, FRONT_WALL = 0.15, 0.14
FLOOR = 0.03  # over the street, where the pavement is at 0.02
# what stands in the room: footprint (x0, x1, z0, z1) and height. Aisles between them are 1.1 m or wider.
FITTINGS = {
    "fridges": (-4.5, 2.0, -7.5, -6.7, 2.45),
    "chilled_case": (-4.5, -3.7, -6.2, -1.5, 2.25),
    "snacks": (-2.525, -1.675, -5.3, -1.9, 1.35),
    "noodles": (-0.325, 0.525, -5.3, -1.9, 1.35),
    "magazines": (-4.0, 0.0, -0.55, -0.14, 1.1),
    "bins": (-4.5, -4.05, -1.35, -0.65, 1.0),
    "counter": (2.9, 4.5, -5.8, -1.6, 1.05),  # with the staff's space behind it
    "staff_room": (2.9, 4.5, -7.5, -5.8, 2.9),
    "atm": (3.75, 4.5, -0.85, -0.14, 1.75),
    "baskets": (2.35, 2.75, -0.55, -0.14, 0.6),
}
# where one stands to use something: id, kind, the middle (x, z) of that strip of floor and its size along x and z
SPOTS = [("rice", "shelf", -3.2, -4.9, 0.0, 1.4), ("bakery", "shelf", -3.2, -2.6, 0.0, 1.8),
         ("drinks", "shelf", -0.8, -6.2, 4.4, 0.0), ("snacks", "shelf", -1.15, -3.6, 0.0, 2.6),
         ("noodles", "shelf", 1.05, -3.6, 0.0, 2.6), ("magazines", "shelf", -2.2, -1.0, 2.8, 0.0),
         ("till", "till", 2.45, -3.0, 0.0, 1.6), ("atm", "atm", 3.3, -0.6, 0.0, 0.0)]
# the name's board over the opening, from the top of the shopfront and as wide
SIGN_Y, SIGN_HEIGHT = 3.42, 0.82

# ---- choosing the sites

CHAINS = re.compile("セブン[-‐－]?イレブン|7[-‐ ]?eleven|ファミリーマート|ファミマ|family ?mart|ローソン|lawson|ミニストップ|"
                    "デイリ[-－ー]?ヤマザキ|newdays|生活彩家|ampm", re.IGNORECASE)
# what bears a chain's name without being a shop one can walk into from the street: cash machines, lockers, money
# changers, chemists, and shops inside station gates or under the ground
NOT_SHOPS = re.compile("|".join(("ATM|銀行|ロッカー|両替|薬局|駅店|改札|地下", *NOT_STORES)), re.IGNORECASE)
# m: places nearer than this to one another are the same shop
SAME = 25.0
# m: how far from where the map has the shop its front may be
REACH = 18.0
# the building's height that leaves room for the front and the name above it
LOWEST = SIGN_Y + SIGN_HEIGHT / 2 + 0.3
# m: the ground before the door that has to be clear, and before the whole shopfront
APPROACH, FORECOURT = 2.5, 1.2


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


def _clusters() -> list[list[dict]]:
    """The convenience stores the map knows, whatever it files them under, each as the places that name it."""
    rows = [r for r in overture("place") if r["confidence"] >= MIN_CONFIDENCE
            and CHAINS.search(primary_name(r) or "") and not NOT_SHOPS.search(primary_name(r))]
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
        self.low = [s["geom"] for s in solids if s["y0"] < SIGN_Y] + hand
        self.built = shapely.STRtree(self.low)
        self.blocked = shapely.STRtree(obstacles)
        self.taken: list = []

    def options(self, p: np.ndarray) -> list[tuple]:
        """(distance, edge, metres along it) of every front near `p`, the nearest first."""
        out = []
        for i in self.walls.query(shapely.Point(p), predicate="dwithin", distance=REACH):
            e = self.edges[i]
            first, last = WIDTH / 2 + WALL, e["len"] - WIDTH / 2 - WALL
            if last < first or e["top"] < LOWEST:
                continue
            for s in np.linspace(first, last, int((last - first) / 0.25) + 2):
                d = math.dist(p, e["a"] + e["u"] * s)
                if d <= REACH:
                    out.append((d, int(i), float(s)))
        return sorted(out)

    def fit(self, edge: dict, s: float) -> dict | None:
        """The site with its front `s` along a wall, if the room is inside that building and people can get to it."""
        x, z = (round(float(v), 2) for v in edge["a"] + edge["u"] * s)
        yaw = round(math.atan2(*edge["n"]), 4)
        frame = Frame(x, z, yaw)
        half = WIDTH / 2 + WALL
        room = frame.rect(-half, half, -DEPTH - WALL, 0.0)
        # the edge lies on the footprint's own outline, give or take the rounding of the origin
        if not edge["foot"].buffer(0.02).contains(room) or not bounds_box(-3.0).contains(room):
            return None
        if any(self.low[i] is not edge["foot"] and self.low[i].intersection(room).area > 0.01
               for i in self.built.query(room, predicate="intersects")):
            return None
        before = shapely.union(frame.rect(-WIDTH / 2, WIDTH / 2, 0.05, FORECOURT),
                               frame.rect(DOOR[0] - 0.3, DOOR[1] + 0.3, 0.05, APPROACH))
        if len(self.blocked.query(before, predicate="intersects")):
            return None
        if self.grid.component(*frame.point(sum(DOOR) / 2, 1.5)) != self.grid.main:
            return None
        space = frame.rect(-half, half, -DEPTH - WALL, APPROACH)
        if any(space.intersects(other) for other in self.taken):
            return None
        self.taken.append(space)
        return {"x": x, "z": z, "yaw": yaw, "frame": frame, "key": edge["key"], "top": edge["top"]}


def pick(edges: list, solids: list, hand: list, obstacles: list, grid) -> list[dict]:
    """The sites, deterministic for the same data.

    `edges` are places.facades of the `solids`, `hand` the footprints of what is modelled by hand, `obstacles` all
    that stops people (as drawn, stairwells included) and `grid` the walkable ground.
    """
    town = _Town(edges, solids, hand, obstacles, grid)
    sites = []
    for cluster in _clusters():
        for row in cluster:
            name = clean_name(primary_name(row))
            here = np.array(row["geom"].centroid.coords[0])
            fits = (town.fit(edges[i], s) for _, i, s in town.options(here)) if name else ()
            site = next((f for f in fits if f), None)
            if site:
                sites.append({**site, "name": name, "places": [r["id"] for r in cluster]})
                break
    return sites


def place_ids(sites: list[dict]) -> set:
    """The places that are these stores, which get no second sign: those they were found by, and whatever else bears
    a chain's name beside them (its cash machine, say)."""
    fronts = shapely.MultiPoint([s["frame"].origin for s in sites])
    near = {r["id"] for r in overture("place")
            if CHAINS.search(primary_name(r) or "") and r["geom"].centroid.distance(fronts) < SAME}
    return near.union(*(s["places"] for s in sites))


def sign(site: dict) -> dict:
    """The name over the opening, as one of the fixed signs of places.build_signs."""
    frame = site["frame"]
    x, z = (round(float(v), 2) for v in frame.point(0.0, 0.18))
    return {"t": site["name"], "x": x, "y": SIGN_Y, "z": z, "nx": round(float(frame.n[0]), 3),
            "nz": round(float(frame.n[1]), 3), "w": WIDTH, "h": SIGN_HEIGHT, "v": 0,
            "c": rng("store-sign", site["name"]).choice((1, 3, 4, 5, 7))}


def opening(site: dict) -> list:
    """The stretch of the building's wall that is left open, from left to right seen from outside."""
    return [np.round(site["frame"].point(x, 0.0), 3).tolist() for x in (-WIDTH / 2, WIDTH / 2)]


def forecourt(site: dict) -> shapely.Polygon:
    """The pavement along the shopfront, where nothing is put."""
    return site["frame"].rect(-WIDTH / 2 - 0.1, WIDTH / 2 + 0.1, 0.0, 1.6)


def floor(frame: Frame) -> shapely.Polygon:
    """Where the shop's own floor is the ground and the ground layers are cut: far enough inside the floor that the
    snapping of their vertices to streets.GRID cannot open a gap beside it."""
    return frame.rect(-WIDTH / 2 + 0.05, WIDTH / 2 - 0.05, -DEPTH + 0.05, -0.05)


def notch(site: dict) -> shapely.Polygon:
    """What is cut out of collision.json's footprints, out past the front so that nothing is left in the way."""
    return site["frame"].rect(-WIDTH / 2 - WALL, WIDTH / 2 + WALL, -DEPTH - WALL, 0.6)


def footprints(site: dict) -> list[tuple]:
    """What goes back into the notch: the walls round the room and beside the door, as high as the building, and the
    fittings, each as (polygon, height)."""
    frame, half = site["frame"], WIDTH / 2
    walls = frame.rect(-half - WALL, half + WALL, -DEPTH - WALL, 0.0)
    walls = walls.difference(frame.rect(-half, half, -DEPTH, -FRONT_WALL)).difference(frame.rect(*DOOR, -0.5, 0.5))
    return [(walls, site["top"])] + [(frame.rect(x0, x1, z0, z1), h) for x0, x1, z0, z1, h in FITTINGS.values()]


def record(sites: list[dict]) -> dict:
    """world.json's `stores`."""
    return {"size": [WIDTH, DEPTH, HEIGHT], "door": list(DOOR),
            "spots": [dict(zip(("id", "kind", "x", "z", "w", "d"), spot)) for spot in SPOTS],
            "sites": [{key: s[key] for key in ("name", "x", "z", "yaw")} for s in sites]}
