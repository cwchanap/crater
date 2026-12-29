"""Assert that public/world/ honours the contracts in docs/design.md, docs/station.md, docs/stores.md and
docs/railway.md. Exits non-zero on any failure."""
import functools
import graphlib
import json
import math
import re
import subprocess
import sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import shapely
from PIL import Image
from shapely.ops import substring

import bikes
import check_railway
import check_station
import maps
import relief
import scramble
import metro_street
import stores
import tiling
from area import BOUNDS, CHUNK, OUT, ROOT, TILE, WORK
from common import PLAIN, lines as line_parts, write_json
from crosswalks import StopLines
from districts import DISTRICTS, OPEN_LINES, STATION_BOARDS, WALKABLE, district_of
from districts.shinjuku import CONCOURSE, JR_GATES, JR_STAIRS, PASSAGE
from monuments_shinjuku import PAVEMENT, halls
from grid import PLAYER_RADIUS, WalkGrid
from kerbs import KEEP, Area, inside
from meshes import Mesh
from places import BLOCKED
from railway_flights import Flight
from scatter import lit_crossings, painted_crossings, split_crossings
from store_kinds import DISHES, FLOOR, FRONT_HEIGHT, FRONT_WALL, KINDS, WALL, Kind
from streets import DECK_UNDER, GRID, RAIL_TOP, STREET_NAME, crosswalks, deck_area, park_area, rail_lines, road_area, vehicle_roads
from roadgraph import CARS

GROUND_LAYERS = ["sidewalk", "road", "path", "gravel", "park", "water", "concourse"]
GROUND_NODES = GROUND_LAYERS + ["marking", "rail_deck", "rail_track", "viaduct", "canopy"]
# the vehicles' length, width without mirrors and height (m)
VEHICLES = {"car_taxi": (4.4, 1.7, 1.75), "car_sedan": (4.5, 1.75, 1.45), "car_kei": (3.4, 1.48, 1.75),
            "car_van": (4.7, 1.7, 2.0), "car_truck": (6.2, 2.0, 2.9), "car_bus": (10.5, 2.45, 3.0)}
# triangle budgets: props are instanced by the thousand, and most trees are drawn as their `_far` stand-ins
PROP_TRIANGLES = {"tree_a": 700, "tree_a_far": 120, "tree_b": 700, "tree_b_far": 120, "lamp": 300, "vending": 700,
                  "signal": 600, "signal_ped": 200, **dict.fromkeys(VEHICLES, 1400), "car_bus": 1800,
                  **{f"{name}_far": 140 for name in VEHICLES},
                  "bike": 600, "bike_wheel": 250, "bike_crank": 100, "bike_far": 100, "bike_dock": 120, "bike_sign": 120}
PROP_NODES = sorted([*PROP_TRIANGLES, "person_a", "person_b", "person_c", "person_d"])
CHARACTER_NODES = ["body", "head", "arm_l", "arm_r", "leg_l", "leg_r"]
MAX_PERSON_TRIANGLES, MAX_CHARACTER_TRIANGLES = 900, 3000
MAX_TILE_BYTES, MAX_TILE_TRIANGLES = 1_400_000, 220_000
MAX_SKYLINE_BYTES, MAX_TOTAL_BYTES = 2_200_000, 45_000_000
MAX_MINIMAP_BYTES = 1_500_000
PROP_COUNTS = {"tree": (7000, 11000), "lamp": (5000, 9000), "vending": (500, 900)}
# the least each district has in its box, about two thirds of what is there, so that one which comes out half empty
# shows (its signs are held to the budget in its own file): km of lanes, walks, light groups, lamps, names of streets
AT_LEAST = {
    "shinjuku": (80, 1000, 100, 1950, 50),
    "harajuku": (35, 700, 40, 1650, 15),
    "shibuya": (40, 800, 55, 1350, 30),
}
# a spawn needs this much free of anything higher than VIEW_HEIGHT (m): for the camera behind, for the eye ahead
VIEW_BEHIND, VIEW_AHEAD, VIEW_HEIGHT = 3.5, 5.0, 2.5
# the paths through the parks are lit: at least this share of their length has a lamp within so many metres
PARK_LIT, PARK_REACH = 0.9, 16.0
# stores.glb (docs/stores.md): every near store draws all of its kind but the stand-in, every other store the stand-in
STORE_PARTS = ["", "_clerk", "_door_l", "_door_r", "_far", "_glass"]
MAX_STORES_BYTES, MAX_STORE_FAR_TRIANGLES = 1_200_000, 400
# there are many convenience stores close together, and one Don Quijote here and there
MAX_STORE_TRIANGLES = {"konbini": 12_000, "yen100": 16_000, "donki": 22_000, "gyudon": 5_000, "ramen": 6_000}
STORES_AT_LEAST = {"konbini": 130, "yen100": 8, "donki": 4, "gyudon": 30, "ramen": 60}
MAX_DISH_TRIANGLES = 300
# what a shop has one of, and what a restaurant has: the rest of the spots are as many as there is room for
SHOP_SPOTS, DINER_SPOTS = {"till": 1}, {"ticket": 1, "crew": 2}
failures: list[str] = []


def check(ok: bool, message: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + message)
    if not ok:
        failures.append(message)


def inspect_all(names: list[str]) -> list[dict]:
    """What inspect.mjs says of each file, all decoded in one process."""
    out = subprocess.run(["bun", str(ROOT / "tools" / "inspect.mjs"), *(str(OUT / n) for n in names)],
                         check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def inspect(name: str) -> dict:
    return inspect_all([name])[0]


@functools.cache
def inspect_tiles() -> list[dict]:
    return inspect_all([f"tiles/{tile}.glb" for tile in tiling.tiles()])


def read_collision() -> tuple[list, np.ndarray]:
    """collision.json as heights and polygons."""
    rows = json.loads((OUT / "collision.json").read_text())["polygons"]
    return rows, np.array([shapely.Polygon(np.reshape(p[1:], (-1, 2))) for p in rows], dtype=object)


def read_stores() -> list[dict]:
    """The sites of world.json's stores as stores.py has them: with their frame and their Kind."""
    data = json.loads((OUT / "world.json").read_text())["stores"]
    return [s | {"frame": stores.Frame(s["x"], s["z"], s["yaw"]), "kind": KINDS[s["kind"]]} for s in data["sites"]]


def check_ground(layers: dict) -> None:
    """Every point inside the bounds has a ground layer under it, in whichever tile, except in the stairwells and under
    the floors of the stores, and pond water cannot be walked on. `layers` are the triangles of each ground layer, of
    all tiles together."""
    triangles = np.concatenate(list(layers.values()))
    tree = shapely.STRtree(triangles)
    x0, z0, x1, z1 = BOUNDS
    # the Marunouchi Line's stairs are open in it too
    wells = shapely.union_all([*check_station.holes(check_station.read()), metro_street.holes()])
    # the middle of a stairwell, well inside its rim
    inner = wells.buffer(-0.1, join_style="mitre")
    covered = sum(shapely.intersection(t, inner).area for t in triangles[tree.query(inner, predicate="intersects")])
    check(covered < 0.5, f"{covered:.2f} m2 of ground lies over the stairwells")
    floors = shapely.union_all([stores.floor(site) for site in read_stores()])
    rooms = floors.buffer(-0.05, join_style="mitre")
    covered = sum(shapely.intersection(t, rooms).area for t in triangles[tree.query(rooms, predicate="intersects")])
    check(covered < 0.5, f"{covered:.2f} m2 of ground lies through the stores' floors")
    # the cut's outline is snapped like every vertex of the ground, under the floor that lies over it
    wells = shapely.union(wells, floors.buffer(0.04, join_style="mitre"))
    squares = [shapely.box(x, z, min(x + 100.0, x1), min(z + 100.0, z1))
               for x in np.arange(x0, x1, 100.0) for z in np.arange(z0, z1, 100.0)]

    def bare_area(square) -> float:
        near = triangles[tree.query(square, predicate="intersects")]
        # a much finer grid than the vertices: rounding on theirs would open slivers that are not in the mesh.
        # What still shows up thinner than a centimetre is that rounding too, along long edges, and is shaved off
        gaps = square.difference(shapely.union_all([*near, wells], grid_size=GRID / 16))
        return gaps.buffer(-0.005, join_style="mitre").area

    with ThreadPoolExecutor() as pool:  # shapely lets the other threads run while it computes
        bare = sum(pool.map(bare_area, squares))
    check(bare < 1.0, f"{bare:.2f} m2 of the area outside stairwells and stores has no ground under it")
    blocked = shapely.union_all(read_collision()[1]).buffer(0.45)
    shapely.prepare(blocked)
    water = layers["water"][shapely.area(layers["water"]) > 0.5]
    open_water = int((~shapely.contains(blocked, shapely.centroid(water))).sum())
    check(len(water) > 0 and open_water == 0, f"{len(water)} pond triangles, {open_water} of them walkable")


def check_tiles() -> None:
    names = tiling.tiles()
    world = json.loads((OUT / "world.json").read_text())
    check(world["tiles"] == {"size": TILE, "names": names}, f"world.json lists the {len(names)} tiles")
    files = sorted(p.name for p in (OUT / "tiles").iterdir())
    one_each = files == sorted(f"{n}.glb" for n in names)
    check(one_each and not (OUT / "city.glb").exists(), "a file per tile, no city.glb")
    paths = [f"tiles/{n}.glb" for n in names]
    infos, skyline = inspect_tiles(), inspect("skyline.glb")
    sizes = [(OUT / p).stat().st_size for p in paths]
    check(max(sizes) <= MAX_TILE_BYTES, f"the largest tile is {max(sizes) / 1e6:.2f} MB, all {sum(sizes) / 1e6:.1f} MB")
    triangles = [int(sum(p["triangles"] for n in i["nodes"] for p in n["primitives"])) for i in infos]
    check(max(triangles) <= MAX_TILE_TRIANGLES,
          f"the largest tile has {max(triangles)} triangles, all {sum(triangles)}")
    check(all("EXT_meshopt_compression" in i["extensionsRequired"] for i in [*infos, skyline]),
          "tiles and skyline are meshopt-compressed")

    nodes = [(tile, n) for tile, info in zip(tiling.tiles(), infos) for n in info["nodes"]]
    split = round(TILE / CHUNK)
    chunks, odd = [], []
    for tile, node in nodes:
        if match := re.fullmatch(r"buildings_(\d+)_(\d+)", node["name"]):
            chunks.append((tile, node))
            if f"{int(match[1]) // split}_{int(match[2]) // split}" != tile:
                odd.append(node["name"])
        elif node["name"] not in GROUND_NODES:
            odd.append(node["name"])
    check(not odd, f"{len(chunks)} building chunks in their own tiles, no other nodes {odd[:5]}")
    ground = [n for _, n in nodes if n["name"] in GROUND_NODES]
    missing = [name for name in GROUND_NODES if name not in {n["name"] for n in ground}]
    check(not missing, f"all ground and infrastructure nodes present, missing {missing}")
    named = all(n["primitives"][0]["material"] == n["name"] for n in ground)
    check(named, "ground materials are named after their nodes")
    check_ground({name: shapely.polygons(np.reshape(
        [v for n in ground if n["name"] == name for v in n["primitives"][0]["plan"]], (-1, 3, 2)))
        for name in GROUND_LAYERS})
    flat = [n for n in ground if n["name"] not in ("rail_deck", "viaduct", "canopy")]
    down = sum(n["primitives"][0]["downward"] for n in flat)
    check(down == 0, f"{down} downward-facing triangles in the ground layers")

    check_buildings([n for _, n in chunks], "tiles")
    prims = [p for _, n in chunks for p in n["primitives"]]
    styles = sorted({s for p in prims for s in p["styles"]})
    check(set(range(9)) <= set(styles) <= set(range(10)), f"styles {styles}: all of 0 to 8, and 9, the homes, once the city is built again")

    size = (OUT / "skyline.glb").stat().st_size
    check(size <= MAX_SKYLINE_BYTES, f"skyline.glb is {size / 1e6:.2f} MB")
    standing = {n["name"] for n in skyline["nodes"]}
    high = {f"skyline_{tile}" for tile, n in chunks
            if n["primitives"][0]["attributes"]["POSITION"]["max"][1] > 30}
    check(high <= standing <= {f"skyline_{n}" for n in names},
          f"{len(standing)} skyline nodes, one for each of the {len(high)} tiles with high buildings and more")
    check_buildings(skyline["nodes"], "skyline")


def check_buildings(nodes: list, label: str) -> None:
    """The attributes of the facade shader, and walls that face outwards."""
    prims = [p for n in nodes for p in n["primitives"]]
    check(all(p["material"] == "building" for p in prims), f"{label}: material 'building'")
    wanted = {"POSITION", "TEXCOORD_0", "TEXCOORD_1", "COLOR_0"}
    check(all(set(p["attributes"]) == wanted for p in prims), f"{label}: uv0, uv1 and colour, and no normals")
    if not all(set(p["attributes"]) == wanted for p in prims):
        return
    float32 = 5126
    check(all(p["attributes"][k]["componentType"] == float32 for p in prims for k in ("TEXCOORD_0", "TEXCOORD_1")),
          f"{label}: UVs are float32 (not quantised)")

    def extent(semantic: str, i: int) -> tuple[float, float]:
        return (min(p["attributes"][semantic]["min"][i] for p in prims),
                max(p["attributes"][semantic]["max"][i] for p in prims))

    height = extent("POSITION", 1)
    v0 = extent("TEXCOORD_0", 1)
    check(v0[0] >= 0 and 230 < v0[1] <= 300 and v0[1] <= height[1] + 0.1, f"{label}: uv0.y is metres above ground {v0}")
    u0 = extent("TEXCOORD_0", 0)
    # relief that turns a corner reaches a little before the start of its wall
    check(u0[0] > -1.5 and 20 < u0[1] < 2000, f"{label}: uv0.x is metres along a wall {u0}")
    floor = min(p["floors"][0] for p in prims), max(p["floors"][1] for p in prims)
    check(2.4 <= floor[0] and floor[1] <= 5.1, f"{label}: uv1.y is a floor height {floor}")
    shapes = [v for p in prims for v in p["screens"]]
    check(all(0.3 < v < 20 for v in shapes), f"{label}: on big screens uv1.y is their width over their height "
          f"({min(shapes, default=0):.2f}..{max(shapes, default=0):.2f})")
    styles = sorted({s for p in prims for s in p["styles"]})
    check(set(styles) <= set(range(10)), f"{label}: styles {styles}")
    seed = max(p["maxSeed"] for p in prims)
    check(seed < 0.99, f"{label}: largest seed {seed:.4f}")
    errors = max(p["wallVError"] for p in prims)
    check(errors <= 0.15, f"{label}: on walls uv0.y follows the vertex height (worst {errors:.3f} m)")
    # outward walls and roofs give the same positive volume along x, y and z (y runs a little high: roofs continue
    # under plant rooms and setbacks)
    vx, vy, vz = (sum(p["volume"][k] for p in prims) for k in range(3))
    check(min(vx, vy, vz) > 0 and max(vx, vy, vz) / min(vx, vy, vz) < 1.1,
          f"{label}: normals face outwards (volume by axis {vx / 1e6:.2f}, {vy / 1e6:.2f}, {vz / 1e6:.2f} Mm3)")


def volume(mesh: Mesh) -> list:
    """The volume inside a mesh by each axis (divergence theorem): all equal and positive if its faces look outwards."""
    total, start = np.zeros(3), 0
    for size in mesh.sizes:
        p = np.asarray(mesh.pos[start:start + size])
        start += size
        for b, c in zip(p[1:-1], p[2:]):
            total += np.cross(b - p[0], c - p[0]) / 2 * (p[0] + b + c) / 3
    return total.round(4).tolist()


def check_relief() -> None:
    """Relief is a sliver of the city's volume, so its winding is checked apart, on closed pieces of its own."""
    wall, paint = relief.Wall((0, 0), (4, 0), 0.0, 4.0), relief.skin(PLAIN, "check")
    profiles = {"box": [(0, 3), (0.5, 3), (0.5, 4), (0, 4)],
                "eave": [(0, 3.75), (0.6, 3.5), (0.6, 3.625), (0.3, 3.75), (0.3, 3.8125), (0, 4.0)]}
    for name, profile in profiles.items():
        mesh = Mesh()
        relief.sweep(mesh, wall, 1.0, 3.0, profile, None, paint, closed=True)
        x, y, z = volume(mesh)
        check(0 < x == y == z, f"relief {name} faces outwards ({x}, {y}, {z} m3)")
    mesh = Mesh()
    relief.lantern(mesh, (2.0, 2.0), 3.3, "check")
    x, y, z = volume(mesh)
    check(0 < x == y == z, f"lantern faces outwards ({x} m3)")


def check_models() -> None:
    for name, wanted in (("props.glb", PROP_NODES), ("character.glb", CHARACTER_NODES)):
        info = inspect(name)
        nodes = {n["name"]: n for n in info["nodes"]}
        check(sorted(nodes) == sorted(wanted), f"{name} has nodes {sorted(nodes)}")
        check(all("COLOR_0" in p["attributes"] for n in info["nodes"] for p in n["primitives"]), f"{name} is vertex-coloured")
    nodes = {n["name"]: n for n in inspect("props.glb")["nodes"]}
    check_people({name: n for name, n in nodes.items() if name.startswith("person_")})
    triangles = {name: int(sum(p["triangles"] for p in nodes[name]["primitives"])) for name in PROP_TRIANGLES}
    check(all(triangles[name] <= budget for name, budget in PROP_TRIANGLES.items()), f"prop triangles {triangles}")
    flags = {key.split(",")[0] for p in nodes["vending"]["primitives"] if p["material"] == "paint"
             for key in p.get("tags", {})}
    check(flags == {"0", "1"}, "the vending machine's shell is flagged apart for tinting")
    # these two turn round their middles
    lows = [min(p["attributes"]["POSITION"]["min"][1] for p in n["primitives"]) for name, n in nodes.items()
            if name not in ("bike", "bike_wheel", "bike_crank")]
    check(max(abs(v) for v in lows) < 0.05, "prop origins are at their base")
    glowing = sorted({p["material"] for n in nodes.values() for p in n["primitives"] if p["material"].startswith("glow_")})
    check(len(glowing) >= 3, f"glow materials {glowing}")
    check_vehicles(nodes)
    check_signals(nodes["signal"], nodes["signal_ped"])
    character = inspect("character.glb")["nodes"]
    joints = {n["name"]: n["translation"][1] for n in character}
    # crowd.ts swings the pedestrians' limbs about these heights
    at = [joints[n] for n in ("arm_l", "arm_r", "leg_l", "leg_r")]
    check(np.allclose(at, (1.39, 1.39, 0.9, 0.9)) and joints["head"] > joints["body"] > 0.8,
          "character joints are pivots")
    triangles = int(sum(p["triangles"] for n in character for p in n["primitives"]))
    check(triangles <= MAX_CHARACTER_TRIANGLES, f"the character has {triangles} triangles")


def check_people(people: dict) -> None:
    """TEXCOORD_0 = (limb, clothing) exactly: limb 0 body, 1 arm_l (+x), 2 arm_r, 3 leg_l, 4 leg_r."""
    allowed = {f"{limb},{cloth}" for limb, cloths in enumerate(("012", "01", "01", "012", "012")) for cloth in cloths}
    most = int(max(sum(p["triangles"] for p in n["primitives"]) for n in people.values()))
    check(most <= MAX_PERSON_TRIANGLES, f"pedestrians have at most {most} triangles")
    tags = [p.get("tags", {}) for n in people.values() for p in n["primitives"]]
    check(all(t and set(t) <= allowed for t in tags), "pedestrians are tagged with whole (limb, clothing) values")
    check(all({k[0] for k in t} == set("01234") and {"0,1", "1,1", "2,1", "3,2", "4,2"} <= set(t) for t in tags),
          "every pedestrian has all limbs, a top and trousers")
    sides = {"1": 1, "2": -1, "3": 1, "4": -1}
    check(all(min(sides[k[0]] * x for x in span) > 0 for t in tags for k, span in t.items() if k[0] in sides),
          "left limbs are on +x, right limbs on -x")


def check_vehicles(nodes: dict) -> None:
    """Sizes, TEXCOORD_0 tags and where the lamps are (see "Traffic" in docs/design.md)."""
    wrong: dict[str, list] = {rule: [] for rule in ("size", "origin", "tags", "lamps", "indicators")}
    for name, (length, width, height) in VEHICLES.items():
        for node, full in ((name, True), (f"{name}_far", False)):
            prims = nodes[node]["primitives"]
            low = np.min([p["attributes"]["POSITION"]["min"] for p in prims], axis=0)
            high = np.max([p["attributes"]["POSITION"]["max"] for p in prims], axis=0)
            w, h, d = high - low
            # mirrors stand out from a full model's sides
            widest = width + (0.5 if full else 0.05)
            if not (abs(d - length) < 0.05 and abs(h - height) < 0.05 and width - 0.02 < w < widest):
                wrong["size"].append(node)
            if max(abs(low[0] + high[0]), abs(low[2] + high[2])) > 0.02:
                wrong["origin"].append(node)
            glow = [p for p in prims if p["material"].startswith("glow_")]
            painted = {key for p in prims if p not in glow for key in p.get("tags", {})}
            lit = {key for p in glow for key in p.get("tags", {})}
            if painted != {"0,0", "1,0"} or lit != {f"{tag},0" for tag in range(4 if full else 2)}:
                wrong["tags"].append(node)
                continue
            x, z = ({key: [p[field][key] for p in glow if key in p["tags"]] for key in lit}
                    for field in ("tags", "depths"))
            # tail lamps all at the back; the head lamps have a material of their own, all at the front, on both sides
            heads = any(near > 0.4 * length and a * b < 0 for (near, _), (a, b) in zip(z["0,0"], x["0,0"]))
            if not (max(far for _, far in z["1,0"]) < 0 and heads):
                wrong["lamps"].append(node)
            # the driver's left is +x, and there are indicators front and rear
            for key, side in (("2,0", 1), ("3,0", -1)) if full else ():
                if not (min(side * v for span in x[key] for v in span) > 0
                        and min(near for near, _ in z[key]) < 0 < max(far for _, far in z[key])):
                    wrong["indicators"].append(node)
    check(not wrong["size"], f"vehicles and their stand-ins are their real sizes {wrong['size']}")
    check(not wrong["origin"], f"vehicle origins are at the middle of the body {wrong['origin']}")
    check(not wrong["tags"], f"vehicles are tagged with whole values {wrong['tags']}")
    check(not wrong["lamps"], f"head lamps are at the front and tail lamps at the back {wrong['lamps']}")
    check(not wrong["indicators"], f"left indicators are on +x, right ones on -x, front and rear {wrong['indicators']}")


def check_signals(vehicle: dict, pedestrian: dict) -> None:
    """Glowing parts: 0 green, 1 amber, 2 red from the driver's left; 3 and 4 the figures, walking under standing."""
    def lit(node: dict, span) -> dict:
        """tag -> (min, max) of `span(part, tag)` over all glowing parts with that tag."""
        found: dict[str, list] = {}
        for p in node["primitives"]:
            for key in p.get("tags", {}) if p["material"].startswith("glow_") else ():
                found.setdefault(key, []).extend(span(p, key))
        return {key: (min(values), max(values)) for key, values in found.items()}

    def widths(p, key):
        return p["tags"][key]

    def heights(p, _):
        return [p["attributes"]["POSITION"][end][1] for end in ("min", "max")]

    spans = lit(vehicle, widths)
    check(set(spans) == {"0,0", "1,0", "2,0"}
          and spans["0,0"][1] < spans["1,0"][0] and spans["1,0"][1] < spans["2,0"][0], "signal lamps are tagged")
    spans, levels = lit(pedestrian, widths), lit(pedestrian, heights)
    check(set(spans) == {"3,0", "4,0"} and all(abs(x) < 0.2 for span in spans.values() for x in span)
          and levels["3,0"][1] < levels["4,0"][0], "pedestrian figures are tagged, red over green")


def check_images() -> None:
    width, height, px = maps.image_size()
    for name in ("glow.png", "minimap.png"):
        with Image.open(OUT / name) as image:
            found = image.size
        check(found == (width, height), f"{name} is {found[0]}x{found[1]}, {px} px a metre")
    with Image.open(OUT / "minimap.png") as image:
        colours = len(image.getpalette()) // 3 if image.mode == "P" else 0
    size = (OUT / "minimap.png").stat().st_size
    check(0 < colours <= 64 and size <= MAX_MINIMAP_BYTES, f"minimap.png has {colours} colours, {size / 1e6:.2f} MB")


def check_concourse() -> None:
    """Under the deck round the station one walks in the passages, on the street and its pavements, and nowhere else: no
    bare hall is left there. Every gate leads in from the street, and nothing else does."""
    deck = deck_area(rail_lines())
    solids = read_collision()[1]
    rows = [shapely.LineString([a, b]) for _, _, a, b, _ in JR_GATES]
    stairs = [Flight("", foot, way, width).footprint for _, foot, way, width in JR_STAIRS]
    ways = shapely.union_all([halls(), PASSAGE, road_area(vehicle_roads()).buffer(PAVEMENT), *stairs]).buffer(0.5)
    bare = deck.intersection(shapely.box(*CONCOURSE)).difference(shapely.union(ways, shapely.union_all(solids))).area
    check(bare < 30.0, f"{bare:.0f} m2 under the station deck are neither solid nor a passage or street")
    boards = json.loads((OUT / "world.json").read_text())["boards"]
    hung = shapely.union_all([shapely.LineString([b[:2], b[2:4]]).buffer(0.1) for b in boards])
    # (check_railway looks at what hangs over the platforms, higher up; the end of the deck over a flight is one as well)
    check(all(2.6 < b[4] < 4.0 for b in boards if b[4] < RAIL_TOP and b[4] != DECK_UNDER) and all(hung.covers(row) for row in rows),
          f"{len(boards)} boards for the camera to duck under, one over every gate row")
    grid = WalkGrid([*solids, *(row.buffer(0.5) for row in rows)])
    for (_, name, _, _, into), row in zip(JR_GATES, rows):
        middle, step = np.array(row.centroid.coords[0]), 2.5 * np.array(into) / np.linalg.norm(into)
        street, inside = middle - step, middle + step
        check(grid.component(*street) == grid.main and grid.component(*inside) not in (-1, grid.main),
              f"{name} is the way in from the street")
        # and one gets through the row itself, which stood shut above
        strip = row.buffer(3.0, cap_style="flat")
        near = [solid.buffer(PLAYER_RADIUS) for solid in solids if solid.intersects(strip.buffer(1.0))]
        free = shapely.get_parts(strip.difference(shapely.union_all(near)))
        check(shapely.covers(free, shapely.MultiPoint([street, inside])).any(), f"one can walk through {name}")


def moving(group: list) -> np.ndarray:
    """Whether traffic may move on a light group (green or amber), each tenth of a second of the longest cycle."""
    start, green, cycle = group
    return (np.arange(0.05, 104.0, 0.1) - start) % cycle < green + 3.0


@functools.cache
def scrambles() -> list:
    return scramble.scrambles(road_area(vehicle_roads()))


def check_scrambles(world: dict, spans: list) -> set[int]:
    """At a scramble all cars stand while people cross every way. Returns the light groups of the people there."""
    traffic, walks = world["traffic"], world["walks"]
    groups, walking = traffic["groups"], set()
    poles = shapely.points(np.reshape(world["props"]["signal"], (-1, 3))[:, :2])
    for number, found in enumerate(scrambles()):
        over = [(line, g) for w, a, b, g in spans for line in (shapely.LineString(np.reshape(walks[w], (-1, 2))),)
                if found.ground.intersection(substring(line, a, b)).length > 2]
        obeyed = {g for _, g in over}
        # all the lanes under its lights, wherever they end
        ends = [(l["group"], shapely.Point(l["p"][-2:])) for l in traffic["lanes"]
                if "group" in l and groups[l["group"]][2] == scramble.CYCLE]
        ends = [(g, p) for g, p in ends if found.zone.distance(p) < 40.0]
        stopped = [g for g, _ in ends]
        zebras = scramble.painted([found])
        short = [shapely.union_all(zebras).distance(p) for _, p in ends] or [math.inf]
        # nearer than a metre, the stop line would lie on the zebra
        check(1.0 < min(short) and max(short) < 6.0,
              f"scramble {number}: the lanes wait right behind its zebras, {min(short):.1f} to {max(short):.1f} m short")
        check(len(obeyed) == 1 and min(obeyed) >= 0 and not obeyed & set(stopped),
              f"scramble {number}: the walks over its carriageways obey one light of their own {sorted(obeyed)}")
        # one walk may cross the ground in several stretches
        side_by_side = [sum(line.intersection(zebra).length > 0.7 * math.dist(a, b) for line in {line for line, _ in over})
                        for (a, b), zebra in zip(found.sides + found.diagonals, zebras)]
        check(min(side_by_side) >= 2, f"scramble {number}: {side_by_side} walk lines along its zebras")
        for walk in obeyed - {-1}:
            people = ~moving(groups[walk])
            both = sum(bool((moving(groups[g]) & people).any()) for g in stopped)
            check(len(set(stopped)) in (1, 2) and both == 0 and people.sum() / 10 > 30,
                  f"scramble {number}: {len(stopped)} lanes wait, {both} may move while people cross for "
                  f"{people.sum() / 10:.0f} s")
            idle = ~people & ~np.any([moving(groups[g]) for g in set(stopped)], axis=0)
            check(idle.sum() / 10 < 10, f"scramble {number}: nobody may go for {idle.sum() / 10:.0f} s of its cycle")
        # a pole for a direction without cars would go green against those that do come
        shown = {g for g, p in zip(traffic["signals"], poles) if g >= 0 and groups[g][2] == scramble.CYCLE
                 and found.zone.distance(p) < 40.0}
        check(shown == set(stopped), f"scramble {number}: its poles show the lights that lanes wait at {sorted(shown)}")
        walking |= obeyed
    return walking


def check_traffic() -> None:
    """The promises world.json makes about its traffic (see "Traffic" in docs/design.md)."""
    world = json.loads((OUT / "world.json").read_text())
    traffic, walks = world["traffic"], world["walks"]
    lanes, groups, signals = traffic["lanes"], traffic["groups"], traffic["signals"]
    size = len(json.dumps(traffic, separators=(",", ":")))
    check(size < 800_000, f"traffic is {size / 1000:.0f} KB")

    count = range(len(lanes))
    poles = np.reshape(world["props"]["signal"], (-1, 3))
    valid = (all(j in count for l in lanes for key in ("next", "cross", "yield") for j in l.get(key, ()))
             and all(l.get("group", 0) in range(len(groups)) for l in lanes)
             and all(c in (52, 104) and 0 <= start < c and 0 < green < c - 3 for start, green, c in groups)
             and len(signals) == len(poles) and all(g in range(-1, len(groups)) for g in signals)
             and all(len(l["p"]) >= 4 and len(l["p"]) % 2 == 0 and 3 < l["v"] < 20 for l in lanes))
    check(valid, f"{len(lanes)} lanes, {len(groups)} light groups, {len(poles)} poles; all indices are valid")
    if not valid:
        return
    pts = [np.reshape(l["p"], (-1, 2)) for l in lanes]
    lines = np.array([shapely.LineString(p) for p in pts], dtype=object)
    before = [[] for _ in lanes]
    for i in count:
        for j in lanes[i]["next"]:
            before[j].append(i)
    turns = [i for i in count if "turn" in lanes[i]]
    check(all(len(before[i]) == 1 and len(lanes[i]["next"]) == 1 and lanes[i]["turn"] in (-1, 0, 1)
              and "group" not in lanes[i] for i in turns)
          and all("turn" in lanes[j] and "cross" not in lanes[i] for i in count if "turn" not in lanes[i]
                  for j in lanes[i]["next"]),
          f"{len(turns)} turn lanes join one lane to one lane, and lanes join only through them")

    def unit(v):
        return v / (np.linalg.norm(v) or 1.0)

    joins = [(i, j) for i in count for j in lanes[i]["next"]]
    gap = max(float(np.abs(pts[i][-1] - pts[j][0]).max()) for i, j in joins)
    kink = max(math.degrees(math.acos(min(1.0, float(unit(pts[i][-1] - pts[i][-2]) @ unit(pts[j][1] - pts[j][0])))))
               for i, j in joins)
    check(gap < 0.02 and kink < 25, f"{len(joins)} joins: gap {gap:.2f} m, heading jumps at most {kink:.0f} degrees")

    x0, z0, x1, z1 = BOUNDS

    def depth(p) -> float:
        """How far inside the play area a point is."""
        return min(p[0] - x0, x1 - p[0], p[1] - z0, z1 - p[1])

    ends = [depth(pts[i][0]) for i in count if not before[i]] + [depth(pts[i][-1]) for i in count if not lanes[i]["next"]]
    # a road that runs along the edge has lanes just inside it, and others begin well beyond it: only an end that could
    # be seen matters
    check(ends and max(ends) < 3 and min(ends) > -100,
          f"lanes begin and end at the edge of the play area ({len(ends)} ends, {sum(d > 0.1 for d in ends)} inside)")

    def reached(starts, links) -> int:
        seen = set(starts)
        stack = list(seen)
        while stack:
            for j in links[stack.pop()]:
                if j not in seen:
                    seen.add(j)
                    stack.append(j)
        return len(seen)

    entries = [i for i in count if not before[i]]
    exits = [i for i in count if not lanes[i]["next"]]
    into, out = reached(entries, [l["next"] for l in lanes]), reached(exits, before)
    check(into == out == len(lanes), f"of {len(lanes)} lanes {into} can be reached from the edge and {out} lead back to it")

    cross = [set(l.get("cross", ())) for l in lanes]
    give = [set(l.get("yield", ())) for l in lanes]
    check(all(i in cross[j] and before[i] != before[j] and "turn" in lanes[j] for i in count for j in cross[i]),
          f"{sum(map(len, cross)) // 2} crossing pairs, symmetric and from different lanes")
    check(all(give[i] <= cross[i] for i in count) and all((j in give[i]) != (i in give[j]) for i in count for j in cross[i]),
          "of every crossing pair one gives way")
    try:
        list(graphlib.TopologicalSorter(dict(enumerate(give))).static_order())
        check(True, "giving way is never circular")
    except graphlib.CycleError:
        check(False, "giving way is never circular")
    tree = shapely.STRtree(lines[turns])
    near = tree.query(lines[turns], predicate="dwithin", distance=2.5)
    missed = sum(before[turns[a]] != before[turns[b]] and turns[b] not in cross[turns[a]] for a, b in near.T) // 2
    check(missed == 0, f"{missed} pairs of turn lanes touch without being marked")

    facing = [(x, z, np.array((math.sin(yaw), math.cos(yaw))), g) for (x, z, yaw), g in zip(poles, signals)]
    lit = [i for i in count if "group" in lanes[i]]
    # poles stand by the approach, not by each of its lanes: the far lanes of a wide one are a little further off
    blind = [i for i in lit if not any(
        g == lanes[i]["group"] and f @ unit(pts[i][-1] - pts[i][-2]) < -0.8 and math.dist((x, z), pts[i][-1]) < 28
        for x, z, f, g in facing)]
    check(not blind, f"{len(lit)} lanes stop at lights, {len(blind)} without a signal facing them")

    obstacles = shapely.union_all(read_collision()[1])
    shapely.prepare(obstacles)
    hit = int(shapely.dwithin(obstacles, lines, 0.9).sum())
    km = sum(line.length for line in lines) / 1000
    check(hit == 0, f"{km:.1f} km of lanes, {hit} within 0.9 m of collision")

    def swing(i) -> float:
        """How far the heading turns on the way across turn lane `i`, positive to the left."""
        path = np.vstack((pts[before[i][0]][-2:], pts[i][1:], pts[lanes[i]["next"][0]][1:2]))
        steps = [unit(d) for d in np.diff(path, axis=0) if np.abs(d).max() > 0.001]
        return sum(math.atan2(float(v[0] * u[1] - v[1] * u[0]), float(u @ v)) for u, v in zip(steps, steps[1:]))

    swapped = sum(lanes[i]["turn"] * swing(i) >= 0 for i in turns if lanes[i]["turn"])
    check(swapped == 0, f"{swapped} turn lanes whose 'turn' is not the way their heading changes")

    # streets that cross at lights never have green together (at less of an angle they merge, and take turns)
    heading_in = {i: unit(pts[i][-1] - pts[i][-2]) for i in lit}
    together = 0
    for i in turns:
        for k in cross[i]:
            a, b = before[i][0], before[k][0]
            if a in heading_in and b in heading_in and abs(heading_in[a] @ heading_in[b]) < 0.5:
                together += bool((moving(groups[lanes[a]["group"]]) & moving(groups[lanes[b]["group"]])).any())
    check(together == 0, f"{together // 2} crossing pairs of streets at lights that have green together")

    flat = traffic["crossings"]
    spans = [flat[k:k + 4] for k in range(0, len(flat), 4)]
    walking = check_scrambles(world, spans)
    long = [shapely.LineString(np.reshape(w, (-1, 2))).length for w in walks]
    check(len(flat) % 4 == 0 and all(w in range(len(walks)) and 0 <= a < b <= long[w] + 0.1
                                     and b - a < (60 if g in walking else 40)
                                     and g in range(-1, len(groups)) for w, a, b, g in spans)
          and all(p[0] < q[0] or (p[0] == q[0] and p[2] < q[1]) for p, q in zip(spans, spans[1:])),
          f"{len(spans)} crossings of walks over carriageways, {sum(g >= 0 for *_, g in spans)} of them lit")

    # every place a walk meets a lane is a listed crossing, and its lights are those of the traffic there
    listed = defaultdict(list)
    for w, a, b, g in spans:
        listed[w].append((a, b, g))
    stops = [(pts[i][-1], heading_in[i], tuple(groups[lanes[i]["group"]])) for i in lit]

    @functools.cache
    def clash(cars: int, people: int) -> bool:
        """Whether cars that obey one light group may move while those of the other are held for people."""
        return bool((moving(groups[cars]) & ~moving(groups[people])).any())

    def roads_at(i, t) -> list:
        """Headings of the roads crossed at `t` metres along lane `i`: across a junction, the one left and the one
        come to."""
        if "turn" in lanes[i]:
            a, b = before[i][0], lanes[i]["next"][0]
            return [unit(pts[a][-1] - pts[a][-2]), unit(pts[b][1] - pts[b][0])]
        p, q = (np.array(lines[i].interpolate(d).coords[0]) for d in (max(t - 0.5, 0.0), t + 0.5))
        return [unit(q - p)]

    near_lanes = shapely.STRtree(lines)
    unlisted, wrong, dark = 0, 0, 0
    for w, line in enumerate(walks):
        walk = shapely.LineString(np.reshape(line, (-1, 2)))
        for i in near_lanes.query(walk, predicate="intersects"):
            for p in shapely.get_coordinates(shapely.segmentize(walk.intersection(lines[i]), 1.0)):
                s, t = walk.project(shapely.Point(p)), lines[i].project(shapely.Point(p))
                found = [g for a, b, g in listed[w] if a - 0.5 <= s <= b + 0.5]
                if not found:
                    unlisted += 1
                elif found[0] in walking:
                    cars = lanes[before[i][0] if "turn" in lanes[i] else i].get("group")
                    wrong += cars is not None and clash(cars, found[0])
                elif found[0] >= 0:
                    # a stop line of the road crossed, this side of the junction or the other, shows the same light
                    wrong += not any(timing == tuple(groups[found[0]]) and math.dist(end, p) < 60
                                     and any(abs(u @ v) > 0.8 for u in roads_at(i, t)) for end, v, timing in stops)
                else:
                    # on a lit stop line, or just over it, where the crosswalk is
                    dark += (("group" in lanes[i] and lines[i].length - t < 1)
                             or ("turn" in lanes[i] and "group" in lanes[before[i][0]] and t < 6))
    check(unlisted == 0, f"{unlisted} places where a walk meets a lane outside every listed crossing")
    check(wrong == 0, f"{wrong} places where walkers obey other lights than the cars they cross")
    check(dark == 0, f"{dark} places where a walk crosses a lit stop line without lights")
    # the stop line right behind the cars, not just any near by, shows red while walkers have green
    held = StopLines(lanes, lines)
    astray = 0
    for w, a, b, g in spans:
        stretch = substring(shapely.LineString(np.reshape(walks[w], (-1, 2))), a, b)
        for i in near_lanes.query(stretch, predicate="intersects") if g >= 0 else ():
            for p in shapely.get_coordinates(stretch.intersection(lines[i])):
                astray += any(k is not None and clash(k, g)
                              for k, _ in held.behind(int(i), lines[i].project(shapely.Point(p))))
    check(astray == 0, f"{astray} places where cars come over a lit crossing from a stop line with other lights")

    sides = []
    shapes = shapely.STRtree(lines)
    for road in vehicle_roads():
        if road.oneway or road.cls not in CARS:
            continue
        for s in np.arange(15.0, road.line.length - 15.0, 10.0):
            a, centre, b = (np.array(road.line.interpolate(s + d).coords[0]) for d in (-1.0, 0.0, 1.0))
            for i in shapes.query(shapely.Point(centre), predicate="dwithin", distance=road.half):
                at = lines[i].project(shapely.Point(centre))
                p, q = (np.array(lines[i].interpolate(at + d).coords[0]) for d in (0.0, 1.0))
                u = unit(q - p)
                if "turn" not in lanes[i] and abs(u @ unit(b - a)) > 0.97:
                    sides.append(float((p - centre) @ np.array((u[1], -u[0]))) > 0)
    check(len(sides) > 100 and sum(sides) > 0.99 * len(sides),
          f"cars drive on the left ({sum(sides)} of {len(sides)} samples on two-way roads)")


def check_pavements() -> None:
    """Nobody walks on the drawn road, but over a crosswalk or the mouth of a small street that the pavement runs on
    across (see "Walks" in docs/design.md)."""
    world = json.loads((OUT / "world.json").read_text())
    walks = [np.reshape(w, (-1, 2)) for w in world["walks"]]
    flat = world["traffic"]["crossings"]
    listed = defaultdict(list)
    for w, a, b, _ in (flat[k:k + 4] for k in range(0, len(flat), 4)):
        listed[w].append((a, b))

    plan = [v for info in inspect_tiles() for n in info["nodes"] if n["name"] == "road" for v in n["primitives"][0]["plan"]]
    road = shapely.union_all(shapely.polygons(np.reshape(plan, (-1, 3, 2))), grid_size=GRID / 16)
    # walk coordinates are rounded to 0.1 m
    within = road.buffer(-0.1)
    tiles = Area(within)
    shapely.prepare(road)
    shapely.prepare(within)

    roads = vehicle_roads()

    # the crosswalks as they are painted, to the kerb as drawn
    zebras = crosswalks(roads, road.buffer(KEEP, quad_segs=3), scrambles(), beyond=1.0)
    paint = shapely.union_all([*scramble.painted(scrambles()), *(c.buffer(1.0, cap_style="flat") for c in zebras)])
    shapely.prepare(paint)
    small = np.array([r.line for r in roads if r.cls not in CARS], dtype=object)
    by_line = shapely.STRtree(small)
    carriageways = shapely.union_all([r.line.buffer(r.half - 0.2) for r in roads if r.cls in CARS])
    shapely.prepare(carriageways)

    def mouth(part) -> bool:
        """Whether the walk goes briefly and about squarely over a small street."""
        chord = np.subtract(part.coords[-1], part.coords[0])
        if part.length > 10.5 or carriageways.intersects(part):
            return False
        for i in by_line.query(part, predicate="dwithin", distance=0.2):  # rounding, at the very end of a street
            s = small[i].project(part.centroid)
            v = np.subtract(small[i].interpolate(s + 1).coords[0], small[i].interpolate(max(s - 1, 0)).coords[0])
            if abs(chord @ v) < 0.65 * np.linalg.norm(chord) * np.linalg.norm(v):
                return True
        return False

    unlisted = illegal = 0.0
    ends = 0
    for w, pts in enumerate(walks):
        line = shapely.LineString(pts)
        ends += sum(within.contains(shapely.Point(p)) for p in (pts[0], pts[-1]))
        for a, b in inside(pts, tiles):
            if not any(f - 0.3 <= a and b <= t + 0.3 for f, t in listed[w]):
                unlisted += b - a
        for f, t in listed[w]:
            for part in line_parts(substring(line, f, t).intersection(road)):
                if part.length > 0.3 and part.difference(paint).length > 0.3 and not mouth(part):
                    illegal += part.length
    check(ends == 0, f"{ends} walk ends on the road")
    check(unlisted < 1.0, f"{unlisted:.0f} m of walk on the road outside every listed crossing")
    check(illegal < 1.0, f"{illegal:.0f} m of listed crossing over road that is no crosswalk or small street's mouth")

    tree = shapely.STRtree([shapely.LineString(w) for w in walks])

    def used(zebra) -> bool:
        """Whether a walk runs along most of it."""
        points = shapely.line_interpolate_point(zebra, np.arange(0.25, zebra.length, 0.5))
        return len(np.unique(tree.query(points, predicate="dwithin", distance=1.0)[0])) > 0.7 * len(points)

    people = sum(map(used, zebras))
    check(people > 0.65 * len(zebras), f"people walk over {people} of {len(zebras)} crosswalks")

    # cars that wait at a red leave the paint that people walk on free: the stripes reach 1.8 m to either side
    walked = shapely.union_all([substring(shapely.LineString(walks[w]), f, t).intersection(paint)
                                for w, spans in listed.items() for f, t in spans])
    stops = shapely.points([lane["p"][-2:] for lane in world["traffic"]["lanes"] if "group" in lane])
    on_paint = int(shapely.dwithin(walked, stops, 1.8).sum())
    check(on_paint == 0, f"{on_paint} lit stop lines on a walked, painted crossing")

    lamps = shapely.points(np.reshape(world["props"]["lamp"], (-1, 3))[:, :2])
    in_the_way = int(shapely.dwithin(shapely.union_all([shapely.LineString(w) for w in walks]), lamps, 0.5).sum())
    # a few are mapped where they are
    check(in_the_way < 0.02 * len(lamps), f"{in_the_way} of {len(lamps)} lamps in the way of people")


def check_ped_signals(world: dict, obstacles) -> None:
    """Pedestrian signals are on the pavement and face whoever waits across the road."""
    posts = np.reshape(world["props"]["signal_ped"], (-1, 3))
    shown, traffic = world["traffic"]["pedSignals"], world["traffic"]
    check(len(shown) == len(posts) and all(g in range(len(traffic["groups"])) for g in shown),
          f"{len(posts)} pedestrian signals, each with a light group")
    roads = vehicle_roads()
    road = road_area(roads)
    shapely.prepare(road)
    points = shapely.points(posts[:, :2])
    on_road = int(shapely.dwithin(road, points, 0.2).sum())
    near = int(shapely.dwithin(obstacles, points, 0.2).sum())
    check(on_road == 0 and near == 0, f"{on_road} of them on the road, {near} against something solid")
    timing = [tuple(traffic["groups"][g]) for g in shown]
    facing = [(math.sin(yaw), math.cos(yaw)) for yaw in posts[:, 2]]
    tree = shapely.STRtree(points)
    odd = sum(np.dot(facing[i], facing[k]) > 0.8 and timing[i] != timing[k]
              for i, k in tree.query(points, predicate="dwithin", distance=8.0).T) // 2
    check(odd == 0, f"{odd} pairs of them side by side say different things")

    def faced(end, far, lights: set) -> bool:
        """Whether someone at `far` has a post by `end` that looks their way."""
        u = (far - end) / np.linalg.norm(far - end)
        return any(t in lights and math.dist(p[:2], end) < 10.0 and u @ f > 0.8 for p, f, t in zip(posts, facing, timing))

    walked = [(a, b, {g}) for a, b, g in lit_crossings(world["walks"], traffic["crossings"], road)]
    paint = crosswalks(roads, road, scrambles())
    for what, found, least in (("lit crossings of the walk lines", walked, 0.9),
                               ("painted crosswalks at lit stop lines", painted_crossings(paint, road, traffic), 0.8)):
        served = 0
        for a, b, groups in found:
            # one light must hold all its cars, or no signal can speak for it
            lights = {None if g is None else tuple(traffic["groups"][g]) for g in groups}
            served += len(lights) == 1 and faced(a, b, lights) and faced(b, a, lights)
        check(len(found) > 100 and served > least * len(found),
              f"{served} of {len(found)} {what} ({100 * served / max(len(found), 1):.1f} %) have a pedestrian signal "
              "facing each end")
    timings = {tuple(g) for g in traffic["groups"]}
    misled = sum(faced(end, beyond, timings - {near}) and not faced(median, kerb, {near})
                 for kerb, median, near, beyond, end in split_crossings(world["walks"], traffic))
    check(misled == 0, f"{misled} places where only the light of the far half of a road shows")


def check_districts(world: dict) -> None:
    """Every district has its share: totals for the whole map would still be met with one of them empty."""

    def district(x: float, z: float) -> str:
        return district_of(x, z).ID

    def middle(line: list) -> str:
        """The district of a flat [x, z, x, z, ...] line."""
        pts = np.reshape(line, (-1, 2))
        return district(*pts[len(pts) // 2])

    traffic = world["traffic"]
    km: Counter = Counter()
    for lane in traffic["lanes"]:
        km[middle(lane["p"])] += shapely.LineString(np.reshape(lane["p"], (-1, 2))).length / 1000
    walks = Counter(middle(walk) for walk in world["walks"])
    groups = {(district(*lane["p"][-2:]), lane["group"]) for lane in traffic["lanes"] if "group" in lane}
    lights = Counter(d for d, _ in groups)
    lamps = Counter(district(x, z) for x, z in np.reshape(world["props"]["lamp"], (-1, 3))[:, :2])
    named = {(district(x, z), s["name"]) for s in world["streets"] for x, z in zip(s["points"][::2], s["points"][1::2])}
    names = Counter(d for d, _ in named)
    for d in DISTRICTS:
        found = (round(km[d.ID]), walks[d.ID], lights[d.ID], lamps[d.ID], names[d.ID])
        check(all(n >= least for n, least in zip(found, AT_LEAST[d.ID])),
              "{}: {} km of lanes, {} walks, {} light groups, {} lamps, {} street names".format(d.ID, *found))


def check_park_lamps(world: dict) -> None:
    """The paths through the parks are lit: the walk lines on the gravel of the shrine's grounds, and those on paths
    within the mapped green."""
    lines = [shapely.LineString(np.reshape(w, (-1, 2))) for w in world["walks"]]
    # a point every 2 m of walk
    points = np.array([line.interpolate(s) for line in lines for s in np.arange(1.0, line.length, 2.0)])

    def on(layer: str) -> np.ndarray:
        """Which of the points are on this ground, as the tiles have it."""
        plan = [v for info in inspect_tiles() for n in info["nodes"] if n["name"] == layer
                for v in n["primitives"][0]["plan"]]
        ground = shapely.STRtree(shapely.polygons(np.reshape(plan, (-1, 3, 2))))
        return np.isin(np.arange(len(points)), ground.query(points, predicate="intersects")[0])

    parks = park_area()
    shapely.prepare(parks)
    points = points[on("gravel") | (on("path") & shapely.contains(parks, points))]
    lamps = shapely.STRtree(shapely.points(np.reshape(world["props"]["lamp"], (-1, 3))[:, :2]))
    lit = len(np.unique(lamps.query(points, predicate="dwithin", distance=PARK_REACH)[0]))
    km = len(points) * 2 / 1000
    check(km > 15 and lit >= PARK_LIT * len(points),
          f"{100 * lit / max(len(points), 1):.0f} % of {km:.1f} km of paths through parks have a lamp within "
          f"{PARK_REACH:.0f} m")


def check_area_names(world: dict) -> None:
    """Whoever arrives at a landmark that is named like an area is told they are in it."""

    def area_at(x: float, z: float) -> str | None:
        """As in locate(): a local sight, then the first mapped outline that contains the point."""
        depth, sight = min(((math.hypot(x - a["x"], z - a["z"]) / a["r"], a)
                            for a in world["areas"] if "rings" not in a), key=lambda found: found[0])
        if depth < 1 and district_of(sight["x"], sight["z"]) == district_of(x, z):
            return sight["nameJa"]
        return next((a["nameJa"] for a in world["areas"] for ring in a.get("rings", [])
                     if shapely.contains_xy(shapely.Polygon(np.reshape(ring, (-1, 2))), x, z)),
                    sight["nameJa"] if depth < 1 else None)

    named = {area["nameJa"] for area in world["areas"]}
    marks = [m for m in world["landmarks"] if m["nameJa"] in named]
    astray = [m["id"] for m in marks if area_at(*m["spawn"][:2]) != m["nameJa"]]
    check(bool(marks) and not astray,
          f"{len(marks)} landmarks named like an area, {len(astray)} of them arrive outside it {astray}")


def check_world() -> None:
    world = json.loads((OUT / "world.json").read_text())
    collision, obstacles = read_collision()
    x0, z0, x1, z1 = BOUNDS
    check(world["bounds"] == {"minX": x0, "maxX": x1, "minZ": z0, "maxZ": z1}, "bounds match area.py")
    keys = {"bounds", "attribution", "tiles", "districts", "landmarks", "streets", "areas", "signs", "props", "walks",
            "boards", "busy", "traffic", "stores", "bikes"}
    check(set(world) == keys and len(world["attribution"]) >= 2, "world.json has the contract's keys")

    check(all(len(p) >= 7 and len(p) % 2 == 1 and p[0] > 0 for p in collision), f"{len(collision)} collision polygons")
    # twice the area over the outline is how thick a wall is, and half of what a post is: the thinnest posts have 18 cm
    thick = [2 * o.area / o.length for o in obstacles]
    check(all(o.is_valid for o in obstacles) and min(thick) > 0.07, f"collision polygons are valid rings, the thinnest {min(thick):.3f} m")
    union = shapely.union_all(obstacles)
    shapely.prepare(union)

    def blocked(points) -> int:
        return int(shapely.intersects(union, shapely.points(np.asarray(points, float).reshape(-1, 2))).sum())

    lines = [shapely.LineString(np.reshape(w, (-1, 2))) for w in world["walks"]]
    total = sum(line.length for line in lines)
    walk, hit = shapely.STRtree(obstacles).query(lines, predicate="intersects")
    crossing = float(shapely.length(shapely.intersection(np.array(lines, dtype=object)[walk], obstacles[hit])).sum())
    doubled = sum(int((np.diff(np.reshape(w, (-1, 2)), axis=0) == 0).all(axis=1).sum()) for w in world["walks"])
    check(crossing < 0.5 and doubled == 0,
          f"{len(lines)} walks, {total / 1000:.1f} km, {crossing:.2f} m inside collision, {doubled} points doubled")
    busy = np.asarray(world["busy"])
    spread = len(busy) == len(lines) and 0 <= busy.min() and 0.9 < busy.max() <= 1 and np.median(busy) < 0.4
    check(spread, f"'busy' for {len(busy)} walks, median {np.median(busy):.2f}, {int((busy > 0.8).sum())} above 0.8")
    for kind, values in world["props"].items():
        inside = blocked(np.asarray(values).reshape(-1, 3)[:, :2])
        check(len(values) % 3 == 0 and inside == 0, f"{len(values) // 3} {kind} props, {inside} inside collision")
    counts = {kind: len(world["props"][kind]) // 3 for kind in PROP_COUNTS}
    check(all(low <= counts[kind] <= high for kind, (low, high) in PROP_COUNTS.items()), f"prop counts {counts}")

    signs = world["signs"]
    hung = Counter(district_of(s["x"], s["z"]).ID for s in signs)
    check(all(0.95 * d.SIGNS <= hung[d.ID] <= d.SIGNS for d in DISTRICTS),
          f"{len(signs)} signs ({sum(s['v'] for s in signs)} blades): {dict(hung)}")
    check(all(s["t"] and len(s["t"]) <= 16 and s["c"] in range(8) and s["v"] in (0, 1)
              and s.get("k", 0) in range(8) for s in signs), "sign fields")
    # a station's name, and that of a street on the arch over its end, are no shop's
    places = {board["text"] for board in STATION_BOARDS} | {area["nameJa"] for area in world["areas"]}
    unfit = sorted({s["t"] for s in signs if s["t"] not in places and BLOCKED.search(s["t"])})
    check(not unfit, f"{len(unfit)} sign names that should be blocked {unfit[:5]}")
    check(all(abs(math.hypot(s["nx"], s["nz"]) - 1) < 0.01 and 2 < s["y"] < 40 for s in signs), "sign normals and heights")
    # no board may run through a building; footprints are shrunk by the simplification tolerance of collision.json
    cores = shapely.buffer(obstacles, -0.4)
    cored = shapely.STRtree(cores)

    def buried(s) -> bool:
        across = np.array((s["nx"], s["nz"]) if s["v"] else (-s["nz"], s["nx"])) * s["w"] / 2
        board = shapely.LineString([(s["x"], s["z"]) - across, (s["x"], s["z"]) + across])
        return any(s["y"] - s["h"] / 2 < collision[i][0] for i in cored.query(board, predicate="intersects"))

    inside = sum(map(buried, signs))
    check(inside == 0, f"{inside} signs run through a building")

    districts = world["districts"]
    boxes = shapely.union_all([shapely.box(*d["box"]) for d in districts])
    check([d["id"] for d in districts] == [d.ID for d in DISTRICTS] and boxes.covers(shapely.box(*BOUNDS))
          and all(set(d) == {"id", "code", "name", "nameJa", "box"} for d in districts)
          and all(a["box"][1] < b["box"][1] for a, b in zip(districts, districts[1:])),
          f"{len(districts)} districts cover the bounds, north to south")

    grid = WalkGrid(obstacles)
    standing = shapely.STRtree(obstacles)
    marks = world["landmarks"]
    check(marks[0]["id"] == DISTRICTS[0].LANDMARKS[0][0] and len(marks) >= 10, f"{len(marks)} landmarks, the default first")
    lost = [m["id"] for m in marks if m["district"] not in {d["id"] for d in districts}]
    check(not lost, f"every landmark has a district {lost}")
    above = {m["district"] for m in marks if "sheet" not in m}
    check(above == {d["id"] for d in districts}, f"spawns above ground in {sorted(above)}")
    home = grid.component(*marks[0]["spawn"][:2])
    check(home == grid.main, "default spawn is on the main walkable area")
    carriageway = road_area([r for r in vehicle_roads() if r.cls in CARS])
    lanes = shapely.union_all([shapely.LineString(np.reshape(l["p"], (-1, 2))) for l in world["traffic"]["lanes"]])
    for mark in [m for m in marks if "sheet" not in m]:
        x, z, yaw = mark["spawn"]
        spot = shapely.Point(x, z)
        off = lanes.distance(spot) >= 2.5 and not carriageway.intersects(spot)
        check(off, f"spawn '{mark['id']}' is off the road")
        clear = blocked([(x, z)]) == 0
        distance = math.hypot(mark["x"] - x, mark["z"] - z)
        facing = (-math.sin(yaw) * (mark["x"] - x) - math.cos(yaw) * (mark["z"] - z)) / distance
        check(clear and facing > 0.95, f"spawn '{mark['id']}' is clear and faces its landmark")
        ux, uz = -math.sin(yaw), -math.cos(yaw)
        ahead = min(VIEW_AHEAD, distance)
        view = shapely.LineString([(x - ux * VIEW_BEHIND, z - uz * VIEW_BEHIND), (x + ux * ahead, z + uz * ahead)])
        hidden = any(collision[i][0] > VIEW_HEIGHT for i in standing.query(view, predicate="intersects"))
        check(not hidden, f"spawn '{mark['id']}' has a clear view")
    cut_off = [m["id"] for m in marks if "sheet" not in m and grid.component(*m["spawn"][:2]) != home]
    check(not cut_off, f"one can walk from the default spawn to every landmark above ground, not to {cut_off}")
    for label, start, end in OPEN_LINES:
        line = shapely.LineString([start, end])
        check(not union.intersects(line.buffer(3)), f"{label} is open in a straight line")
    for label, point in WALKABLE:
        nearest = grid.nearest_main(*point)
        check(grid.component(*nearest) == home and math.dist(nearest, point) < 8, f"{label} is walkable")
    check_ped_signals(world, union)
    check_park_lamps(world)
    check_area_names(world)
    odd = [s["name"] for s in world["streets"] if ";" in s["name"] or not STREET_NAME.search(s["name"])]
    check(not odd, f"street names are names of streets {odd[:5]}")
    check(len(world["areas"]) >= 8, f"{len(world['areas'])} areas")
    check_districts(world)
    print("check_station")
    check_station.check_station(check, inspect("station.glb"), [m for m in marks if "sheet" in m], grid, home)


def check_stores() -> None:
    """The promises of docs/stores.md, at every site."""
    data = json.loads((OUT / "world.json").read_text())["stores"]
    sites = read_stores()
    check(data["kinds"] == json.loads(json.dumps({name: kind.record() for name, kind in KINDS.items()})),
          f"world.json has the kinds of store_kinds.py: {', '.join(data['kinds'])}")
    for name, kind in KINDS.items():
        check_kind(kind, sum(site["kind"] is kind for site in sites))
    check(all(set(s) == {"kind", "name", "x", "z", "yaw"} and s["name"] for s in data["sites"]), "every store has a name")

    rooms = []
    for site in sites:
        (width, depth, _), wall = site["kind"].size, WALL
        rooms.append(site["frame"].rect(-width / 2 - wall, width / 2 + wall, -depth - wall, 0.0))
    overlaps = sum(a.intersects(b) for i, a in enumerate(rooms) for b in rooms[i + 1:])
    check(overlaps == 0, f"{overlaps} pairs of stores overlap")
    check_rooms(sites)
    check_fronts(sites)
    check_store_models()


def check_kind(kind: Kind, count: int) -> None:
    width, depth, height = kind.size
    left, right = kind.door
    check(count >= STORES_AT_LEAST[kind.id] and -width / 2 < left < right < width / 2,
          f"{count} of {kind.id}: rooms of {width} x {depth} x {height} m with a way in {right - left:.1f} m wide")
    spots = kind.record()["spots"]
    kinds = [s["kind"] for s in spots]
    once, many = (DINER_SPOTS, {"seat"}) if "ticket" in kinds else (SHOP_SPOTS, {"shelf", "atm"})
    check(len({s["id"] for s in spots}) == len(spots) and set(kinds) <= set(once) | many
          and all(kinds.count(k) == n for k, n in once.items()) and many & set(kinds)
          and all(abs(s["x"]) + s["w"] / 2 < width / 2 and -depth < s["z"] - s["d"] / 2 and s["z"] + s["d"] / 2 < 0
                  for s in spots), f"{kind.id} has {len(spots)} spots: {', '.join(s['id'] for s in spots)}")
    seats = [s for s in spots if s["kind"] == "seat"]
    if seats:
        # each is on top of a fitting, with a dish on another within the reach of an arm, straight ahead
        def tops(x: float, z: float) -> list[float]:
            return [top for x0, x1, z0, z1, top in kind.fittings.values() if x0 <= x <= x1 and z0 <= z <= z1]

        astray = []
        for s in seats:
            seat, turn = s["seat"], math.radians(s["seat"]["yaw"])
            x, y, z = seat["dish"]
            ahead = (x - seat["x"]) * -math.sin(turn) + (z - seat["z"]) * -math.cos(turn)
            if not (tops(seat["x"], seat["z"]) and min(tops(x, z), default=0.0) >= y - 0.01 and 0.4 < ahead < 0.7
                    and math.dist((x, z), (seat["x"], seat["z"])) - ahead < 0.01 and 0.2 < y - seat["y"] < 0.45):
                astray.append(s["id"])
        check(not astray, f"{kind.id} has {len(seats)} seats, each with its dish before it {astray}")


def check_rooms(sites: list[dict]) -> None:
    """Every store can be walked into and round, and its walls and fittings are solid."""
    _, obstacles = read_collision()
    tree = shapely.STRtree(obstacles)
    grid = WalkGrid(obstacles)
    cluttered, holed, cut_off, away = [], [], [], []
    for n, site in enumerate(sites):
        frame, kind = site["frame"], site["kind"]
        width, depth, _ = kind.size
        left, right = kind.door
        # what has to stand in the way (walls and fittings), in a store's own frame, and what must not
        walls = [(-width / 2 - 0.07, -depth / 2), (width / 2 + 0.07, -depth / 2), (0.0, -depth - 0.07),
                 ((left - width / 2) / 2, -0.07), ((right + width / 2) / 2, -0.07)]
        walls += [((x0 + x1) / 2, (z0 + z1) / 2) for x0, x1, z0, z1, _ in kind.fittings.values()]
        # the ends of each strip of floor to use something from
        ends = [(x + k * w / 2, z + k * d / 2) for _, _, x, z, w, d, *_ in kind.spots for k in (-1, 1)]
        near = shapely.union_all(obstacles[tree.query(frame.rect(-width, width, -depth - 2, 4), predicate="intersects")])
        room = frame.rect(-width / 2 + 0.07, width / 2 - 0.07, -depth + 0.07, -FRONT_WALL - 0.02)
        fittings = shapely.union_all([frame.rect(*f[:4]) for f in kind.fittings.values()]).buffer(0.03)
        doorway = frame.rect(left + 0.07, right - 0.07, -0.3, 1.0)
        if room.difference(fittings).intersection(near).area > 0.02 or doorway.intersects(near):
            cluttered.append(n)
        if not all(near.intersects(shapely.Point(frame.point(x, z))) for x, z in walls):
            holed.append(n)
        # where the player's middle can be, coming in from the pavement
        start = shapely.Point(frame.point((left + right) / 2, 1.5))
        free = frame.rect(-width / 2, width / 2, -depth, 2.0).difference(near.buffer(0.35))
        part = next((p for p in shapely.get_parts(free) if p.distance(start) < 0.01), None)
        if part is None or any(part.distance(shapely.Point(frame.point(*end))) > 0.01 for end in ends):
            cut_off.append(n)
        if grid.component(*start.coords[0]) != grid.main:
            away.append(n)
    check(not cluttered, f"rooms and doorways are clear but for the fittings {cluttered[:5]}")
    check(not holed, f"walls and fittings are solid {holed[:5]}")
    check(not cut_off, f"every spot can be walked to through the door {cut_off[:5]}")
    check(not away, f"every door opens on the main walkable area {away[:5]}")


def check_fronts(sites: list[dict]) -> None:
    """Every store has its name over an open front, with the building above it and nothing before it."""
    world = json.loads((OUT / "world.json").read_text())
    unsigned, covered = [], []
    lines = [shapely.LineString([np.array((s["x"], s["z"])) - a, np.array((s["x"], s["z"])) + a]) for s in world["signs"]
             for a in (np.array((s["nx"], s["nz"]) if s["v"] else (-s["nz"], s["nx"])) * s["w"] / 2,)]
    signs = shapely.STRtree(lines)
    props = np.concatenate([np.reshape(v, (-1, 3))[:, :2] for v in world["props"].values()])
    standing = shapely.STRtree(shapely.points(props))
    open_rays, shut_rays = [], []
    for n, site in enumerate(sites):
        frame, kind = site["frame"], site["kind"]
        width, depth, _ = kind.size
        front = frame.rect(-width / 2 + 0.1, width / 2 - 0.1, -0.1, 1.2)
        near = [world["signs"][i] for i in signs.query(front, predicate="intersects")]
        own = [s for s in near if s["t"] == site["name"] and abs(s["y"] - kind.sign_y) < 0.006 and s["w"] == width
               and math.dist((s["x"], s["z"]), frame.point(0.0, 0.18)) < 0.05]
        low = [s for s in near if s not in own and s["y"] - s["h"] / 2 < kind.sign_y + kind.sign_height / 2]
        if len(own) != 1:
            unsigned.append(n)
        if low or len(standing.query(frame.rect(-width / 2, width / 2, -depth, 1.5), predicate="intersects")):
            covered.append(n)
        dx, dz = (round(float(v), 4) for v in -frame.n)
        for x in (-width / 2 + 0.2, -2.0, 0.0, sum(kind.door) / 2, width / 2 - 0.2):
            for y, out in ((0.3, open_rays), (1.6, open_rays), (FRONT_HEIGHT - 0.1, open_rays),
                           (FRONT_HEIGHT + 0.2, shut_rays)):
                px, pz = (round(float(v), 3) for v in frame.point(x, 0.6))
                out.append([px, y, pz, dx, dz, 1.2])
    check(not unsigned, f"every store has its name over the door {unsigned[:5]}")
    check(not covered, f"no sign or prop is in front of a store {covered[:5]}")

    # the building is left open over the shopfront, and is there above it
    rays = WORK / "rays.json"
    write_json(rays, open_rays + shut_rays)
    tiles = [str(OUT / "tiles" / f"{tile}.glb") for tile in tiling.tiles()]
    hit = json.loads(subprocess.run(["bun", str(ROOT / "tools" / "rays.mjs"), str(rays), *tiles],
                                    check=True, capture_output=True, text=True).stdout)
    through, solid = sum(hit[:len(open_rays)]), sum(hit[len(open_rays):])
    check(through == 0 and solid == len(shut_rays),
          f"the buildings are open over the shopfronts: {through} of {len(open_rays)} rays through them meet a building, "
          f"{solid} of {len(shut_rays)} above them do")


def check_store_models() -> None:
    size = (OUT / "stores.glb").stat().st_size
    check(size <= MAX_STORES_BYTES, f"stores.glb is {size / 1e3:.0f} KB")
    info = inspect("stores.glb")
    check("EXT_meshopt_compression" in info["extensionsRequired"], "stores.glb is meshopt-compressed")
    nodes = {n["name"]: n for n in info["nodes"]}
    dishes = [f"dish_{name}{part}" for name in DISHES for part in ("", "_food")]
    complete = sorted(nodes) == sorted([name + part for name in KINDS for part in STORE_PARTS] + dishes)
    check(complete, f"stores.glb has {len(nodes)} nodes, {len(STORE_PARTS)} for each kind and 2 for each of {len(DISHES)} dishes")
    if not complete:
        return
    prims = [p for n in info["nodes"] for p in n["primitives"]]
    used = sorted({p["material"] for p in prims})
    check(all(m in ("paint", "glass") or m.startswith("glow_") for m in used)
          and all("COLOR_0" in p["attributes"] for p in prims), f"stores.glb is vertex-coloured, with materials {used}")
    largest = max(sum(p["triangles"] for p in nodes[f"dish_{name}{part}"]["primitives"]) for name in DISHES for part in ("", "_food"))
    check(largest <= MAX_DISH_TRIANGLES, f"a dish is at most {int(largest)} triangles, and as many again for what is in it")
    for kind in KINDS.values():
        check_store_model(kind, {part: nodes[kind.id + part] for part in STORE_PARTS})


def check_store_model(kind: Kind, nodes: dict[str, dict]) -> None:
    triangles = {part: int(sum(p["triangles"] for p in node["primitives"])) for part, node in nodes.items()}
    full = sum(t for part, t in triangles.items() if part != "_far")
    check(full <= MAX_STORE_TRIANGLES[kind.id] and triangles["_far"] <= MAX_STORE_FAR_TRIANGLES,
          f"{kind.id} is {full} triangles, {triangles['_far']} from afar")

    def bounds(part: str) -> tuple[np.ndarray, np.ndarray]:
        attributes = [p["attributes"]["POSITION"] for p in nodes[part]["primitives"]]
        return np.min([a["min"] for a in attributes], axis=0), np.max([a["max"] for a in attributes], axis=0)

    width, depth, height = kind.size
    left, right = kind.door
    middle = (left + right) / 2
    top = max(height, FRONT_HEIGHT) + 0.03
    outside = [part for part in nodes if (bounds(part)[0] < (-width / 2 - 0.02, 0.0, -depth - 0.01)).any()
               or (bounds(part)[1] > (width / 2 + 0.02, top, 0.01)).any()]
    check(not outside, f"{kind.id} stays inside its room and shopfront {outside}")
    leaves = [(bounds(f"_door_{side}"), a, b) for side, a, b in (("l", left, middle), ("r", middle, right))]
    check(all(a - 0.01 <= low[0] and high[0] <= b + 0.01 and high[0] - low[0] > (b - a) - 0.05 and high[1] > 2.0
              for (low, high), a, b in leaves), f"the door's leaves close the two halves of {kind.id}'s doorway")
    low, high = bounds("_clerk")
    # a shop's till and the space behind it are one fitting, while the staff's side of a restaurant is open to walk into
    x0, x1, z0, z1, _ = kind.fittings["counter"]
    within = x0 < low[0] and high[0] < x1 and z0 < low[2] and high[2] < z1
    clear = low[0] > x1 - 0.1 and not any(f[0] < high[0] and low[0] < f[1] and f[2] < high[2] and low[2] < f[3]
                                          for name, f in kind.fittings.items() if name != "counter")
    feet = nodes["_clerk"]["translation"]
    check((within or clear) and abs(feet[1] - FLOOR) < 0.01 and 1.5 < high[1] - low[1] < 1.9,
          f"the clerk of {kind.id} stands behind the counter, origin at the feet {feet}")


def check_bikes() -> None:
    """The promises of docs/bikes.md, at every station."""
    world = json.loads((OUT / "world.json").read_text())
    stations = world["bikes"]
    services = [s["service"] for s in stations]
    check(services.count("docomo") >= 45 and services.count("hello") >= 15 and set(services) == {"docomo", "hello"}
          and all(set(s) == {"service", "name", "x", "z", "yaw", "docks", "bikes"} and s["name"] for s in stations),
          f"{len(stations)} bike stations")
    check(all(bikes.FEWEST <= s["docks"] <= bikes.MOST and 1 <= s["bikes"] < s["docks"] for s in stations),
          "each has a bike to take and a place to bring one back to")

    frames = [stores.Frame(s["x"], s["z"], s["yaw"]) for s in stations]
    racks = [bikes.outline(f, s["docks"]) for f, s in zip(frames, stations)]
    rows, obstacles = read_collision()
    tree = shapely.STRtree(obstacles)
    grid = WalkGrid(obstacles)
    walks = shapely.STRtree([shapely.LineString(np.reshape(w, (-1, 2))) for w in world["walks"]])
    lanes = shapely.STRtree([shapely.LineString(np.reshape(lane["p"], (-1, 2))) for lane in world["traffic"]["lanes"]])
    props = np.concatenate([np.reshape(v, (-1, 3))[:, :2] for v in world["props"].values()])
    standing = shapely.STRtree(shapely.points(props))
    crowded, open_, in_the_way, away = [], [], [], []
    for n, (frame, rack, s) in enumerate(zip(frames, racks, stations)):
        half = bikes.width(s["docks"]) / 2
        # the rack itself is among the obstacles, its corners rounded to decimetres
        inner = rack.buffer(-0.15)
        own = [i for i in tree.query(rack, predicate="intersects") if obstacles[i].contains(inner)]
        front = frame.rect(-half, half, 0.05, 1.5)
        others = [i for i in tree.query(shapely.union(inner, front), predicate="intersects") if i not in own]
        if not any(rows[i][0] == bikes.HEIGHT for i in own):
            open_.append(n)
        if others or len(standing.query(shapely.union(rack, front), predicate="intersects")):
            crowded.append(n)
        if len(walks.query(rack, predicate="dwithin", distance=0.5)) or len(lanes.query(rack, predicate="dwithin", distance=1.3)):
            in_the_way.append(n)
        if grid.component(*frame.point(0.0, 1.0)) != grid.main:
            away.append(n)
    check(not open_, f"the bikes are solid {open_[:5]}")
    check(not crowded, f"nothing else stands among or before the bikes {crowded[:5]}")
    check(not in_the_way, f"no station is in the way of people or cars {in_the_way[:5]}")
    check(not away, f"every station can be walked to {away[:5]}")


def check_line() -> None:
    check_railway.check_railway(check, inspect("train.glb"), read_collision()[1])


def main() -> None:
    for part in (check_tiles, check_relief, check_models, check_images, check_concourse, check_world, check_traffic,
                 check_pavements, check_stores, check_bikes, check_line):
        print(part.__name__)
        part()
    files = [p for p in sorted(OUT.rglob("*")) if p.is_file() and not p.name.startswith(".")]
    sizes = Counter()
    for p in files:
        sizes[p.relative_to(OUT).parts[0]] += p.stat().st_size
    total = sum(sizes.values())
    check(total <= MAX_TOTAL_BYTES, f"{total / 1e6:.1f} MB in all")
    print("sizes: " + ", ".join(f"{n} {s / 1e6:.2f} MB" for n, s in sizes.items()))
    if failures:
        sys.exit(f"{len(failures)} check(s) failed")
    print("all checks passed")


if __name__ == "__main__":
    main()
