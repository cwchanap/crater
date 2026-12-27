"""Assert that station.glb and station.json honour docs/station.md and that a player can get about down there."""
import json
import math
import re

import numpy as np
import shapely

from area import BOUNDS, OUT
from common import polygons
from districts.shinjuku import STATION_GATES, STATION_LANDMARKS
from sheetgrid import SheetGrid
from station_exits import OPEN_ABOVE
from station_floor import Sheet

NODE = re.compile(r"^(station_(floor|steps|ceiling|wall|pillar|shopfront|shutter|gate)|stairwell)_\d+_\d+$")
MAX_BYTES, MAX_TRIANGLES = 1_500_000, 200_000
KEYS = {"sheets", "holes", "walks", "signs", "areas"}
STYLES = {"jr", "metro", "subnade", "exit", "entrance"}
# the steepest floor of a stair, the most a steeper triangle of it may climb, the room a walker's head needs, and a
# sign's lowest edge above the floor
MAX_SLOPE, MAX_CLIFF, HEADROOM, CLEARANCE = math.tan(math.radians(40)), 0.7, 2.0, 2.05
# the crack in a floor that the game steps over
HAIR = 0.15
# the shell is looked at from eyes this high, one spot every SPACING cells of the grid, along RAYS level-ish ways and up
EYE, SPACING, RAYS = 1.55, 6, 8
# the most of those rays that may find a way out, and the most spots with nothing overhead
LEAKS, BARE = 0.0015, 5
# how far the floor drawn may be from the one walked on (steps stand over it), the width of crack in it that nobody sees,
# and the m2 of wider ones that may be left
TREAD, HAIRLINE, SLITS = 0.5, 0.004, 0.2


def read() -> dict:
    return json.loads((OUT / "station.json").read_text())


def holes(station: dict) -> list:
    return [shapely.Polygon(np.reshape(h, (-1, 2))) for h in station["holes"]]


class Ceiling:
    """The ceilings of station.glb, looked up from below."""

    def __init__(self, nodes: list):
        found = [p["corners"] for n in nodes for p in n["primitives"] if p["material"] == "station_ceiling"]
        self.corners = np.concatenate(found).reshape(-1, 3, 3)
        self.tree = shapely.STRtree(shapely.polygons(self.corners[:, :, [0, 2]]))

    def above(self, x: float, z: float, floor: float) -> float:
        """The lowest ceiling over a floor at this point, infinite under open sky."""
        best = math.inf
        for i in self.tree.query(shapely.Point(x, z), predicate="intersects"):
            a, b, c = self.corners[i]
            (ux, uy, uz), (vx, vy, vz) = b - a, c - a
            det = ux * vz - vx * uz
            if abs(det) < 1e-6:
                continue
            s, t = ((x - a[0]) * vz - vx * (z - a[2])) / det, (ux * (z - a[2]) - (x - a[0]) * uz) / det
            y = a[1] + s * uy + t * vy
            if y > floor + 0.5:
                best = min(best, y)
        return best


def check_model(check, info: dict) -> None:
    size = (OUT / "station.glb").stat().st_size
    check(size <= MAX_BYTES, f"station.glb is {size / 1e6:.2f} MB")
    check("EXT_meshopt_compression" in info["extensionsRequired"], "station.glb is meshopt-compressed")
    nodes = info["nodes"]
    odd = [n["name"] for n in nodes if not NODE.match(n["name"])]
    check(not odd, f"{len(nodes)} station meshes, named by material and tile {odd[:5]}")
    prims = [(n["name"], p) for n in nodes for p in n["primitives"]]
    check(all(name.startswith(p["material"] + "_") for name, p in prims), "materials are named after their meshes")
    check(all(("COLOR_0" in p["attributes"]) == (p["material"] == "station_gate") for _, p in prims),
          "only the ticket gates are vertex-coloured")
    triangles = int(sum(p["triangles"] for _, p in prims))
    check(triangles <= MAX_TRIANGLES, f"station.glb has {triangles} triangles")
    top = max(p["attributes"]["POSITION"]["max"][1] for _, p in prims if p["material"] == "station_ceiling")
    check(top < -0.3, f"ceilings stay under the street (highest {top:.2f} m)")


def check_sheets(check, station: dict) -> list[Sheet]:
    sheets = []
    ids = [s["id"] for s in station["sheets"]]
    check(len(set(ids)) == len(ids) and set(station) == KEYS, f"station.json has {len(ids)} sheets and the contract's keys")
    for data in station["sheets"]:
        points = np.reshape(data["points"], (-1, 3))
        triangles = np.reshape(data["triangles"], (-1, 3))
        sheets.append(Sheet(points, [], triangles))
        a, b, c = (points[triangles[:, i]] for i in range(3))
        normals = np.cross(b - a, c - a)
        plan = normals[:, 1] / 2
        wide = np.abs(plan) > 0.05
        slope = np.hypot(normals[:, 0], normals[:, 2]) / np.maximum(normals[:, 1], 1e-9)
        # steeper than a stair is fine only over a short climb
        edges = np.linalg.norm(np.diff(points[triangles][:, [0, 1, 2, 0]][:, :, [0, 2]], axis=1), axis=2)
        cliffs = wide & (slope > MAX_SLOPE) & (slope * np.abs(plan) * 2 / edges.max(axis=1) > MAX_CLIFF)
        shapes = shapely.polygons(points[triangles][:, :, [0, 2]])
        twice = float(np.abs(plan).sum() - shapely.union_all(shapes).area)
        ok = (plan > -1e-3).all() and twice < 1.0 and not cliffs.any() and data["walls"] \
            and data["headroom"] >= HEADROOM
        if not ok:
            check(False, f"sheet {data['id']}: {int((plan <= -1e-3).sum())} triangles face down, {twice:.1f} m2 "
                         f"lies over itself, {int(cliffs.sum())} drops too high to step")
    check(True, "sheets looked through: single-valued in plan, facing up, walkable slopes")
    return sheets


def check_reach(check, station: dict, grid: SheetGrid, street, home: int) -> np.ndarray:
    """Every way out is a walk from the free passage to the city; returns the nodes reached."""
    start = grid.nearest(*STATION_LANDMARKS[0][3])
    reached = np.isfinite(grid.search([start])[0])
    shut, high = [], []
    for k, hole in enumerate(holes(station)):
        near = shapely.dwithin(shapely.points(grid.at), hole, 0.3)
        top = np.flatnonzero(near & reached & (grid.y > -0.2))
        where = tuple(np.round(hole.centroid.coords[0], 1).tolist())
        if not any(street.component(*grid.at[i]) == home for i in top):
            shut.append(where)
        if (grid.y[near] > 0.05).any():
            high.append(where)
    check(len(station["holes"]) >= 15 and not shut,
          f"{len(station['holes'])} ways out, not walkable from the free passage to the city: {shut}")
    check(not high, f"the floor at the top of a stair is level with the street {high}")
    return reached


def first_hits(corners: np.ndarray, tree: shapely.STRtree, o: np.ndarray, d: np.ndarray, far: np.ndarray) -> np.ndarray:
    """Which rays o + t d, 0 < t < far, meet a triangle. `tree` indexes the triangles' plan boxes. Most rays end
    nearby, so they are looked along in stages, the plan segment of each stage against the boxes."""
    hit = np.zeros(len(o), bool)
    for reach in (3.0, 10.0, 40.0, 200.0):
        left = np.flatnonzero(~hit)
        ends = o[left] + d[left] * np.minimum(far[left], reach)[:, None]
        ray, tri = tree.query(shapely.linestrings(np.stack((o[left], ends), axis=1)[:, :, [0, 2]]),
                              predicate="intersects")
        ray = left[ray]
        a, e1, e2 = corners[tri, 0], corners[tri, 1] - corners[tri, 0], corners[tri, 2] - corners[tri, 0]
        across = np.cross(d[ray], e2)
        from_a = o[ray] - a
        up = np.cross(from_a, e1)
        with np.errstate(divide="ignore", invalid="ignore"):
            det = np.einsum("ij,ij->i", e1, across)
            u = np.einsum("ij,ij->i", from_a, across) / det
            v = np.einsum("ij,ij->i", d[ray], up) / det
            t = np.einsum("ij,ij->i", e2, up) / det
        inside = (np.abs(det) > 1e-9) & (u > -1e-6) & (v > -1e-6) & (u + v < 1 + 1e-6)
        hit[ray[inside & (t > 1e-4) & (t < far[ray])]] = True
    return hit


def heights(corners: np.ndarray, at: np.ndarray) -> np.ndarray:
    """The height of each triangle's plane at the plan point that goes with it."""
    normals = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    off = at - corners[:, 0][:, [0, 2]]
    return corners[:, 0, 1] - (off * normals[:, [0, 2]]).sum(axis=1) / normals[:, 1]


def undrawn(nodes: list, sheets: list[Sheet]) -> list:
    """The parts of the walkable floor, wider than a hairline, with no floor or step of station.glb drawn there."""
    corners = np.concatenate([p["corners"] for n in nodes for p in n["primitives"]
                              if p["material"] in ("station_floor", "station_steps")]).reshape(-1, 3, 3)
    normals = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    corners = corners[np.abs(normals[:, 1]) > 0.1 * np.linalg.norm(normals, axis=1)]  # a riser holds nobody up
    shapes = shapely.polygons(corners[:, :, [0, 2]])
    tree = shapely.STRtree(shapes)
    out = []
    for sheet in sheets:
        walked, drawn = tree.query(sheet.tree.geometries, predicate="intersects")
        common = shapely.intersection(sheet.tree.geometries[walked], shapes[drawn])
        middle = shapely.get_coordinates(shapely.centroid(common))
        near = np.abs(heights(sheet.corners[walked], middle) - heights(corners[drawn], middle)) < TREAD
        bare = sheet.shape.difference(shapely.union_all(common[near], grid_size=0.001))
        out += polygons(bare.buffer(-HAIRLINE, join_style="mitre"))
    return out


def check_shell(check, station: dict, nodes: list, grid: SheetGrid, sheets: list[Sheet]) -> None:
    """The station is closed round a player: what is seen from a standing spot is the station, or the sky through a
    stairwell, and underfoot there is a floor or a step, in the stairwells too."""
    corners = np.concatenate([p["corners"] for n in nodes for p in n["primitives"] if "corners" in p]).reshape(-1, 3, 3)
    low, high = corners[:, :, [0, 2]].min(axis=1) - 1e-3, corners[:, :, [0, 2]].max(axis=1) + 1e-3
    tree = shapely.STRtree(shapely.box(*low.T, *high.T))
    wells = shapely.union_all(holes(station))
    shapely.prepare(wells)

    cell = np.floor((grid.at - BOUNDS[:2]) / grid.cell).astype(int)
    pick = (cell % SPACING == 0).all(axis=1) & (grid.y < OPEN_ABOVE) & ~shapely.contains_xy(wells, *grid.at.T)
    eyes = np.column_stack((grid.at[pick, 0], grid.y[pick] + EYE, grid.at[pick, 1]))
    turns = np.arange(RAYS) * 2 * np.pi / RAYS + 0.1
    rises = np.resize((-0.08, 0.3, 0.05, 0.8), RAYS)
    ways = np.vstack((np.column_stack((np.cos(turns), rises, np.sin(turns))), (0.001, 1.0, 0.001)))
    ways /= np.linalg.norm(ways, axis=1)[:, None]
    o, d = np.repeat(eyes, len(ways), axis=0), np.tile(ways, (len(eyes), 1))
    with np.errstate(divide="ignore"):
        street = np.where(d[:, 1] > 0, -o[:, 1] / d[:, 1], np.inf)  # how far until a rising ray is out of the ground
    far = np.minimum(street, 200.0)
    hit = first_hits(corners, tree, o, d, far)
    ends = o + d * far[:, None]
    out = ~hit & ~((street <= 200.0) & shapely.contains_xy(wells, ends[:, 0], ends[:, 2]))
    bare = int(out[len(ways) - 1::len(ways)].sum())
    check(out.mean() <= LEAKS, f"{len(o)} rays from {len(eyes)} standing spots, {out.mean():.2%} leave the station "
                               f"other than by a stairwell")
    check(bare <= BARE, f"{bare} of those spots have nothing overhead")
    gaps = sorted(undrawn(nodes, sheets), key=lambda g: -g.area)
    check(sum(g.area for g in gaps) < SLITS, f"{sum(g.area for g in gaps):.2f} m2 of the floor walked on is not drawn "
                                             f"{[np.round(g.centroid.coords[0], 1).tolist() for g in gaps[:5]]}")


def check_walks(check, station: dict, sheets: list[Sheet], ceiling: Ceiling) -> None:
    walls = [shapely.STRtree([shapely.LineString(np.reshape(w, (-1, 2))) for w in s["walls"]]) for s in station["sheets"]]
    off, low, close, total = 0, 0, 0, 0.0
    for walk in station["walks"]:
        line = shapely.LineString(np.reshape(walk["points"], (-1, 2)))
        total += line.length
        for d in np.arange(0.0, line.length, 0.5):
            x, z = line.interpolate(d).coords[0]
            floor = sheets[walk["sheet"]].height(x, z)
            if floor is None:
                off += sheets[walk["sheet"]].shape.distance(shapely.Point(x, z)) > HAIR
                continue
            low += ceiling.above(x, z, floor) - floor < HEADROOM - 0.01
            close += len(walls[walk["sheet"]].query(shapely.Point(x, z), predicate="dwithin", distance=0.3)) > 0
    check(total > 500 and off == 0 and close == 0, f"{len(station['walks'])} walks underground, {total:.0f} m, "
                                                   f"{off} points off the floor, {close} against a wall")
    check(low == 0, f"{low} points of the walks under less than {HEADROOM} m of headroom")


def check_signs(check, station: dict, sheets: list[Sheet], ceiling: Ceiling) -> None:
    signs = station["signs"]
    walls = [shapely.union_all([shapely.LineString(np.reshape(w, (-1, 2))) for w in s["walls"]])
             for s in station["sheets"]]
    check(60 <= len(signs) <= 150, f"{len(signs)} signs underground and at the entrances")
    check(all(s["ja"] and s["en"] and s["style"] in STYLES and s.get("arrow") in (None, "left", "right", "up")
              and 2.2 <= s["w"] <= 7.0 and 0.45 <= s["h"] <= 0.6
              and abs(math.hypot(s["nx"], s["nz"]) - 1) < 0.01 for s in signs), "station sign fields")
    bad = []
    for s in signs:
        x, z, bottom = s["x"], s["z"], s["y"] - s["h"] / 2
        if s["style"] == "entrance":
            if bottom < CLEARANCE:
                bad.append((s["ja"], x, z, "low"))
            continue
        across = np.array((-s["nz"], s["nx"])) * s["w"] / 2
        ends = [(x - across[0], z - across[1]), (x, z), (x + across[0], z + across[1])]
        # the floor it hangs over: the highest one under it
        under = [(f, k) for k, sheet in enumerate(sheets) if (f := sheet.height(x, z)) is not None and f < bottom]
        if not under:
            bad.append((s["ja"], x, z, "no floor"))
            continue
        floor, k = max(under)
        if not CLEARANCE <= bottom - floor < 2.3:
            bad.append((s["ja"], x, z, f"{bottom - floor:.2f} m up"))
        if any(ceiling.above(px, pz, floor) < s["y"] + s["h"] / 2 - 0.01 for px, pz in ends):
            bad.append((s["ja"], x, z, "in the ceiling"))
        if walls[k].distance(shapely.LineString([ends[0], ends[2]])) < 0.03:
            bad.append((s["ja"], x, z, "in a wall"))
    ways = [s for s in signs if "のりば" in s["ja"] and s.get("arrow")]
    lost = []
    for _, name, into, openings in STATION_GATES:
        gate = shapely.LineString([p for opening in openings for p in opening])
        behind = [s for s in ways if np.dot(into, np.subtract((s["x"], s["z"]), gate.coords[0])) > 0]
        if not any(gate.distance(shapely.Point(s["x"], s["z"])) < 8 for s in behind):
            lost.append(name)
    check(not lost, f"behind every row of gates a sign shows whoever comes in the way to the platforms; not {lost}")
    check(not bad, f"signs hang clear of floor, ceiling and walls: {len(bad)} do not {bad[:5]}")


def check_spawns(check, marks: list, grid: SheetGrid, reached: np.ndarray) -> None:
    for mark in marks:
        x, z, yaw = mark["spawn"]
        on = np.flatnonzero((grid.sheet == mark["sheet"]) & (np.hypot(*(grid.at - (x, z)).T) < 0.4))
        facing = (-math.sin(yaw) * (mark["x"] - x) - math.cos(yaw) * (mark["z"] - z)) / math.hypot(mark["x"] - x,
                                                                                                  mark["z"] - z)
        check(len(on) > 0 and reached[on].all() and facing > 0.95,
              f"spawn '{mark['id']}' stands on its sheet, joined to the station and facing its hall")


def check_station(check, info: dict, marks: list, street, home: int) -> None:
    """`check` reports, `info` is what inspect.mjs says of station.glb, `street` the walk grid above, `marks` the
    landmarks below ground and `home` the main walkable area."""
    station = read()
    check_model(check, info)
    sheets = check_sheets(check, station)
    grid = SheetGrid(station["sheets"], 0.4)
    reached = check_reach(check, station, grid, street, home)
    halls = shapely.union_all([shapely.Polygon(np.reshape(a["ring"], (-1, 2))) for a in station["areas"]])
    nameless = grid.at[~shapely.contains_xy(halls, *grid.at.T)]
    check(not len(nameless), f"{len(nameless)} standing spots are in no named area {nameless[:3].tolist()}")
    check_shell(check, station, info["nodes"], grid, sheets)
    ceiling = Ceiling(info["nodes"])
    check_walks(check, station, sheets, ceiling)
    check_signs(check, station, sheets, ceiling)
    check_spawns(check, marks, grid, reached)
