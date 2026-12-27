"""Assert that public/world/ honours the contracts of docs/railway.md, and that the Yamanote Line can be ridden: a
platform at every door of every stop, nothing in a train's way, and every platform reached from the street through its
gates."""
import json
import subprocess

import numpy as np
import shapely

import railway_halls
import railway_track as rt
import tiling
from area import OUT, ROOT, WORK
from districts import RAIL_STATIONS
from grid import WalkGrid
from monuments_shinjuku import PAVEMENT
from railway_flights import PLATFORM
from scatter import BRUSH, CROWN
from sheetgrid import SheetGrid
from streets import deck_area, rail_lines, road_area, vehicle_roads
from train_spec import BOGIE, CARS, CAR_LENGTH, DOOR_WIDTH, DOORS, WIDTH

KEYS = {"line", "stations", "fares", "rail", "train", "tracks", "others", "sheets", "walks", "feet", "gates", "signs"}
KINDS = {"name", "departures", "platform", "gate", "way"}
TRAIN_NODES = ["cab", "cab_far", "car", "car_far", "dest", "dest_front", "door", "screen"]
MAX_TRAIN_BYTES = 700_000
# the most (m) between a car's side and the platform at any of its doors
MAX_GAP = 0.3
# m beyond the car's side that there is still floor to stand on
STEP_OFF = 0.8
# m over the rails that nothing comes under along the tracks
CLEARANCE = 4.5
# m from the middle of another line's track to its platform: no nearer than its trains need, no farther than one steps
BESIDE = (1.4, 2.6)
# the lowest a sign hangs over a platform (m)
UNDER_SIGN = 2.1


def car_middle(car: int) -> float:
    """m ahead of the middle of a train that the middle of its car is: car 0 leads."""
    return ((CARS - 1) / 2 - car) * CAR_LENGTH


def at_door(line: np.ndarray, stop: dict, car: int, z: float, off: float) -> np.ndarray:
    """The point `off` m out from the side that opens, `z` m along a car of a train standing at `stop`."""
    middle, way = rt.pose(line, stop["s"] + car_middle(car))
    out = rt.left(way) * -stop["doors"]
    return middle + way * z + out * (WIDTH / 2 + off)


def floors(data: dict) -> list:
    """What of each sheet is at the height of a platform."""
    found = []
    for sheet in data["sheets"]:
        points = np.reshape(sheet["points"], (-1, 3))
        corners = points[np.reshape(sheet["triangles"], (-1, 3))]
        flat = corners[np.all(np.abs(corners[:, :, 1] - PLATFORM) < 0.01, axis=1)]
        found.append(shapely.union_all(shapely.polygons(flat[:, :, [0, 2]]), grid_size=0.001))
    return found


def check_data(check, data: dict) -> None:
    names = [s["name"] for s in data["stations"]]
    check(set(data) == KEYS and len(names) == 4, f"railway.json has the contract's keys, stations {names}")
    check(len(data["fares"]) == len(names) and all(len(row) == len(names) for row in data["fares"])
          and all((data["fares"][i][j] == 0) == (i == j) for i in range(len(names)) for j in range(len(names))),
          "a fare between every two stations")
    for track in data["tracks"]:
        line = np.reshape(track["points"], (-1, 2))
        stops = [s["s"] for s in track["stops"]]
        order = [s["station"] for s in track["stops"]]
        check(stops == sorted(stops) and order in ([0, 1, 2, 3], [3, 2, 1, 0])
              and all(0 < s < rt.lengths(line)[-1] for s in stops),
              f"the {track['id']} track, {rt.lengths(line)[-1]:.0f} m, stops at {order} in turn")
    check(all(len(s["wallFloors"]) == len(s["walls"]) and all(len(w) == 2 * len(f) for w, f in
                                                              zip(s["walls"], s["wallFloors"]))
              for s in data["sheets"]), f"{len(data['sheets'])} sheets with a floor for every point of their walls")
    grounds = floors(data)
    off = sum(not grounds[w["sheet"]].buffer(0.02).covers(shapely.LineString(np.reshape(w["points"], (-1, 2))))
              for w in data["walks"])
    check(data["walks"] and not off, f"{len(data['walks'])} walks on the platforms, {off} off their floor")


def check_model(check, info: dict) -> None:
    size = (OUT / "train.glb").stat().st_size
    check(size <= MAX_TRAIN_BYTES, f"train.glb is {size / 1e3:.0f} kB")
    check("EXT_meshopt_compression" in info["extensionsRequired"], "train.glb is meshopt-compressed")
    nodes = sorted(n["name"] for n in info["nodes"])
    check(nodes == TRAIN_NODES, f"train.glb has the nodes {nodes}")
    prims = [p for n in info["nodes"] for p in n["primitives"]]
    lit = {p["material"] for p in prims if p["material"].startswith("glow_")}
    check(bool(lit) and all("COLOR_0" in p["attributes"] for p in prims), f"vertex-coloured, lit by {sorted(lit)}")


def check_doors(check, data: dict) -> None:
    grounds = floors(data)
    for track in data["tracks"]:
        line = np.reshape(track["points"], (-1, 2))
        for stop in track["stops"]:
            ground = grounds[stop["sheet"]]
            shapely.prepare(ground)
            spots = [(car, z + dz) for car in range(CARS) for z in DOORS
                     for dz in (0.1 - DOOR_WIDTH / 2, 0.0, DOOR_WIDTH / 2 - 0.1)]
            sides = shapely.points([at_door(line, stop, car, z, 0.0) for car, z in spots])
            gaps = shapely.distance(ground, sides)
            under = int(shapely.contains(ground, sides).sum())
            beyond = shapely.points([at_door(line, stop, car, z, STEP_OFF) for car, z in spots])
            missing = int((~shapely.contains(ground, beyond)).sum())
            station = data["stations"][stop["station"]]["name"]
            check(gaps.max() <= MAX_GAP and not under and not missing,
                  f"{station} platform {stop['platform']}: {gaps.min():.2f} to {gaps.max():.2f} m to the platform at "
                  f"{CARS * len(DOORS)} doors, {under} under it, {missing} with no floor beyond")


def check_others(check, data: dict) -> None:
    """The platforms of the other lines have an edge along their own track."""
    grounds = floors(data)
    for other in data["others"]:
        ground = grounds[other["sheet"]]
        line = shapely.LineString(np.reshape(other["points"], (-1, 2)))
        gaps = shapely.distance(ground, shapely.line_interpolate_point(line, np.arange(8.0, line.length - 8.0, 4.0)))
        beside = float(np.mean(gaps < BESIDE[1]))
        check(gaps.min() > BESIDE[0] and beside > 0.8,
              f"platform {other['platform']} runs {line.length:.0f} m along its track, {gaps.min():.2f} m off at least and "
              f"{BESIDE[1]} m at most on {beside:.0%} of it")


def check_clear(check, data: dict) -> None:
    """Nothing of the city reaches into what the trains sweep, from just over the rails to CLEARANCE over them."""
    lines = [np.reshape(t["points"], (-1, 2)) for t in [*data["tracks"], *data["others"]]]
    boxes = []
    for line in lines:
        for k in range(0, len(line) - 1, 20):
            part = line[k:k + 21]
            boxes.append([*(part.min(axis=0) - 2.0), *(part.max(axis=0) + 2.0)])
    low, high = data["rail"] + 0.1, data["rail"] + CLEARANCE
    listed = WORK / "boxes.json"
    listed.write_text(json.dumps([[round(float(v), 2) for v in box] for box in boxes]))
    tiles = [str(OUT / "tiles" / f"{tiling.tile_name(tile)}.glb") for tile in tiling.tiles()]
    out = subprocess.run(["bun", str(ROOT / "tools" / "slice.mjs"), str(low), str(high), str(listed), *tiles],
                         check=True, capture_output=True, text=True).stdout
    triangles = np.reshape(json.loads(out), (-1, 3, 3))
    swept = shapely.union_all([rt.swept(line, BOGIE, rt.lengths(line)[-1] - BOGIE) for line in lines])
    swept = swept.buffer(-0.02)
    shapely.prepare(swept)
    plans = shapely.convex_hull(shapely.multipoints(triangles[:, :, [0, 2]].reshape(-1, 2),
                                                    indices=np.repeat(np.arange(len(triangles)), 3)))
    found = [t for t in triangles[shapely.intersects(swept, plans)] if _reaches(t, low, high, swept)]
    where = sorted({tuple(int(v) for v in np.round(t.mean(axis=0))) for t in found})
    check(not found, f"{len(triangles)} triangles beside the tracks, {len(found)} in a train's way {where[:8]}")


def _reaches(triangle: np.ndarray, low: float, high: float, ground) -> bool:
    """Is the part of a triangle between the heights `low` and `high` over `ground`?"""
    corners = list(triangle)
    for limit, sign in ((low, 1.0), (high, -1.0)):
        cut = []
        for a, b in zip(corners, corners[1:] + corners[:1]):
            da, db = sign * (a[1] - limit), sign * (b[1] - limit)
            if da > 0:
                cut.append(a)
            if da * db < 0:
                cut.append(a + (b - a) * da / (da - db))
        corners = cut
        if not corners:
            return False
    return ground.intersects(shapely.MultiPoint([(p[0], p[2]) for p in corners]).convex_hull)


def check_reach(check, data: dict, solids) -> None:
    """From the street through a row of gates to the foot of every flight, and up it to every door of its trains."""
    # those of the underground station are checked with it, by walk.test.ts
    gates = [g for g in data["gates"] if not g.get("below")]
    rows = [shapely.LineString(np.reshape(g["line"], (2, 2))) for g in gates]
    street = WalkGrid(list(solids))
    shut = WalkGrid([*solids, *(row.buffer(0.5) for row in rows)])
    behind: dict = {}
    closed = []
    for gate, row in zip(gates, rows):
        middle, out = np.array(row.centroid.coords[0]), np.array(gate["out"])
        front, back = middle + out * 2.5, middle - out * 2.5
        inside = shut.component(*back)
        if street.component(*front) != street.main or street.component(*back) != street.main \
                or shut.component(*front) != shut.main or inside in (-1, shut.main):
            closed.append((gate["station"], tuple(np.round(middle, 1).tolist())))
        behind.setdefault(gate["station"], set()).add(inside)
    check(len(behind) == len(data["stations"]) and not closed,
          f"{len(rows)} rows of gates, each the way in from the street; not {closed}")

    grid = SheetGrid(data["sheets"])
    served = [[(np.reshape(t["points"], (-1, 2)), stop) for t in data["tracks"] for stop in t["stops"]
               if stop["sheet"] == k] for k in range(len(data["sheets"]))]
    stations = {face["sheet"]: face["station"] for face in [*data["others"], *(s for t in data["tracks"] for s in t["stops"])]}
    reached = np.zeros(len(grid.y), dtype=bool)
    astray, shut_off = [], []
    solids = list(solids)
    index = shapely.STRtree(solids)
    for ring in data["feet"]:
        corners = np.reshape(ring, (-1, 2))
        foot, up = (corners[0] + corners[3]) / 2, corners[1] - corners[0]
        up = up / np.linalg.norm(up)
        start = grid.nearest(*(foot + up * 0.6), y=0.4)
        where = tuple(np.round(foot, 1).tolist())
        way_in = shapely.LineString([foot - up, foot + up]).buffer(0.4, cap_style="flat")
        if any(solids[i].intersects(way_in) for i in index.query(way_in)):
            shut_off.append(where)
        if start < 0:
            astray.append(where)
            continue
        station = stations[int(grid.sheet[start])]
        if shut.component(*(foot - up * 0.7)) not in behind.get(station, ()):
            astray.append(where)
        reached |= np.isfinite(grid.search([start])[0])
    check(not shut_off, f"nothing stands in the way at the foot of a flight; not {shut_off}")
    check(not astray, f"{len(data['feet'])} flights start behind the gates of their station; not {astray}")
    lost = []
    for stops in served:
        for line, stop in stops:
            for car in range(CARS):
                node = grid.nearest(*at_door(line, stop, car, DOORS[1], 0.9), y=PLATFORM)
                if node < 0 or not reached[node]:
                    lost.append((stop["station"], stop["platform"], car))
    check(not lost, f"one can walk from the flights to every car of every stop; not {lost[:6]}")
    parts = [float(np.mean(reached[(grid.sheet == k) & (np.abs(grid.y - PLATFORM) < 0.01)])) for k in range(len(data["sheets"]))]
    check(set(stations) == set(range(len(parts))) and min(parts) > 0.98,
          f"one can walk all over the {len(parts)} platforms, {min(parts):.1%} of each at least")


def check_solid(check, solids) -> None:
    """Under the tracks of a station on an embankment one walks in its entrances and the streets, and nowhere else."""
    deck, streets = deck_area(rail_lines()), road_area(vehicle_roads()).buffer(PAVEMENT)
    for station in RAIL_STATIONS:
        if "solid" in station:
            ways = shapely.union_all([*railway_halls.rooms([station]), streets,
                                      *(f.footprint for f in railway_halls.flights_of(station))]).buffer(0.5)
            z0, z1 = station["solid"]
            under = shapely.clip_by_rect(deck, deck.bounds[0], z0, deck.bounds[2], z1)
            bare = under.difference(shapely.union(ways, shapely.union_all(solids))).area
            check(bare < 30.0, f"{bare:.0f} m2 of {under.area:.0f} under the tracks of {station['name']} are neither solid "
                               "nor an entrance or street")


def check_signs(check, data: dict, world: dict) -> None:
    signs = data["signs"]
    check(all(s["kind"] in KINDS and 0 <= s["station"] < len(data["stations"]) and s["w"] > 0 and s["h"] > 0
              and abs(np.hypot(s["nx"], s["nz"]) - 1) < 0.01 for s in signs), f"{len(signs)} signs of the line")
    grounds = floors(data)
    hung = shapely.union_all([shapely.LineString([b[:2], b[2:4]]).buffer(0.1) for b in world["boards"]
                              if b[4] > PLATFORM])
    over = [s for s in signs if any(g.intersects(shapely.Point(s["x"], s["z"])) and s["y"] > PLATFORM for g in grounds)]
    low = [s["kind"] for s in over if s["y"] - s["h"] / 2 - PLATFORM < UNDER_SIGN]
    bare = [s["kind"] for s in over if not hung.covers(shapely.Point(s["x"], s["z"]))]
    check(over and not low and not bare, f"{len(over)} hang over the platforms, high enough {low[:4]} and among "
                                         f"world.json's boards {bare[:4]}")
    for station, entry in enumerate(data["stations"]):
        kinds = {s["kind"] for s in signs if s["station"] == station}
        check({"name", "departures", "platform", "way"} <= kinds, f"{entry['name']} has {sorted(kinds)} signs")
        # whoever comes in is told the way to each platform and what leaves from it; JR's concourses have boards of their own
        served = {stop["platform"] for track in data["tracks"] for stop in track["stops"] if stop["station"] == station}
        told = {kind: {s["platform"] for s in signs if s["station"] == station and s["kind"] == kind and "platform" in s}
                for kind in ("departures", "way")}
        every = served | {other["platform"] for other in data["others"] if other["station"] == station}
        check(told["departures"] == served, f"{entry['name']}'s platforms {sorted(served)} all have departures")
        check(told["way"] in (every, set()), f"{entry['name']} shows the way up to {sorted(told['way'], key=int)} of its "
                                             f"platforms {sorted(every, key=int)}")
        numbered = {s["platform"] for s in signs if s["station"] == station and s["kind"] == "platform"}
        # one side of an island may be another line's: the board one reads with its track behind one is that line's
        wrong = []
        for sign in (s for s in signs if s["station"] == station and s["kind"] == "name"):
            faced = shapely.LineString([(sign["x"], sign["z"]), (sign["x"] + 16 * sign["nx"], sign["z"] + 16 * sign["nz"])])
            tracks = [(other.get("code"), shapely.LineString(np.reshape(other["points"], (-1, 2))))
                      for other in [*data["others"], *data["tracks"]]]
            met = [(line.intersection(faced).distance(shapely.Point(faced.coords[0])), code or "")
                   for code, line in tracks if line.intersects(faced)]
            if met and min(met)[1] != sign.get("code", ""):
                wrong.append((sign["x"], sign["z"], sign.get("code")))
        check(not wrong, f"{entry['name']}'s name boards are of the line they face; not {wrong[:4]}")
        check(numbered == every, f"{entry['name']}'s platforms {sorted(every, key=int)} all have their number hung over them")


def check_trees(check, data: dict, world: dict) -> None:
    """No treetop reaches over a platform: the faces of those on it would be in the leaves."""
    trees = np.reshape(world["props"]["tree"], (-1, 3))
    away = shapely.distance(shapely.union_all(floors(data)), shapely.points(trees[:, :2]))
    within = trees[away < CROWN * trees[:, 2] - BRUSH - 0.1]
    check(not len(within), f"{len(trees)} trees, {len(within)} with their crowns over a platform {within[:4].tolist()}")


def check_railway(check, info: dict, solids) -> None:
    """`info`: what inspect.mjs says of train.glb; `solids`: the polygons of collision.json."""
    data = json.loads((OUT / "railway.json").read_text())
    world = json.loads((OUT / "world.json").read_text())
    check_data(check, data)
    check_model(check, info)
    check_doors(check, data)
    check_others(check, data)
    check_clear(check, data)
    check_reach(check, data, solids)
    check_solid(check, solids)
    check_signs(check, data, world)
    check_trees(check, data, world)
