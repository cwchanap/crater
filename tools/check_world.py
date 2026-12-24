"""Assert that public/world/ honours the contracts in docs/design.md, docs/station.md and docs/stores.md. Exits non-zero
on any failure."""
import functools
import graphlib
import json
import math
import subprocess
import sys
from collections import defaultdict

import numpy as np
import shapely
from PIL import Image
from shapely.ops import substring

import check_station
import relief
import stores
from area import BOUNDS, OUT, ROOT, WORK
from common import PLAIN, lines
from crosswalks import StopLines
from grid import WalkGrid
from kerbs import KEEP, Area, inside
from meshes import Mesh
from places import BLOCKED
from scatter import lit_crossings, painted_crossings, split_crossings
from shinjuku import LANDMARKS, OPEN_LINES, WALKABLE
from streets import GRID, STREET_NAME, crosswalks, road_area, vehicle_roads
from roadgraph import CARS

GROUND_LAYERS = ["sidewalk", "road", "path", "park", "water", "concourse"]
GROUND_NODES = GROUND_LAYERS + ["marking", "rail_deck", "rail_track"]
# the vehicles' length, width without mirrors and height (m)
VEHICLES = {"car_taxi": (4.4, 1.7, 1.75), "car_sedan": (4.5, 1.75, 1.45), "car_kei": (3.4, 1.48, 1.75),
            "car_van": (4.7, 1.7, 2.0), "car_truck": (6.2, 2.0, 2.9), "car_bus": (10.5, 2.45, 3.0)}
# triangle budgets: props are instanced by the thousand, and most trees are drawn as their `_far` stand-ins
PROP_TRIANGLES = {"tree_a": 700, "tree_a_far": 120, "tree_b": 700, "tree_b_far": 120, "lamp": 300, "vending": 700,
                  "signal": 600, "signal_ped": 200, **dict.fromkeys(VEHICLES, 1400), "car_bus": 1800,
                  **{f"{name}_far": 140 for name in VEHICLES}}
PROP_NODES = sorted([*PROP_TRIANGLES, "person_a", "person_b", "person_c", "person_d"])
CHARACTER_NODES = ["body", "head", "arm_l", "arm_r", "leg_l", "leg_r"]
MAX_PERSON_TRIANGLES, MAX_CHARACTER_TRIANGLES = 900, 3000
MAX_CITY_BYTES, MAX_CITY_TRIANGLES = 8_500_000, 1_200_000
# store.glb (docs/stores.md): every near store draws all but the stand-in, every other store the stand-in
STORE_NODES = ["store", "store_clerk", "store_door_l", "store_door_r", "store_far", "store_glass"]
MAX_STORE_BYTES, MAX_STORE_TRIANGLES, MAX_STORE_FAR_TRIANGLES = 500_000, 12_000, 400
SHELVES = {"rice", "bakery", "drinks", "snacks", "noodles", "magazines"}
failures: list[str] = []


def check(ok: bool, message: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + message)
    if not ok:
        failures.append(message)


@functools.cache
def inspect(name: str) -> dict:
    out = subprocess.run(["bun", str(ROOT / "tools" / "inspect.mjs"), str(OUT / name)],
                         check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def read_collision() -> tuple[list, np.ndarray]:
    """collision.json as heights and polygons."""
    rows = json.loads((OUT / "collision.json").read_text())["polygons"]
    return rows, np.array([shapely.Polygon(np.reshape(p[1:], (-1, 2))) for p in rows], dtype=object)


def read_stores() -> tuple[dict, list]:
    """world.json's stores and the frame of each site."""
    data = json.loads((OUT / "world.json").read_text())["stores"]
    return data, [stores.Frame(s["x"], s["z"], s["yaw"]) for s in data["sites"]]


def check_ground(nodes: dict) -> None:
    """Every point inside the bounds has a ground layer under it, except in the stairwells and under the floors of the
    stores, and pond water cannot be walked on."""
    layers = {n: shapely.polygons(np.reshape(nodes[n]["primitives"][0]["plan"], (-1, 3, 2))) for n in GROUND_LAYERS}
    triangles = np.concatenate(list(layers.values()))
    tree = shapely.STRtree(triangles)
    x0, z0, x1, z1 = BOUNDS
    wells = shapely.union_all(check_station.holes(check_station.read()))
    # the middle of a stairwell, well inside its rim
    inner = wells.buffer(-0.1, join_style="mitre")
    covered = sum(shapely.intersection(t, inner).area for t in triangles[tree.query(inner, predicate="intersects")])
    check(covered < 0.5, f"{covered:.2f} m2 of ground lies over the stairwells")
    floors = shapely.union_all([stores.floor(frame) for frame in read_stores()[1]])
    rooms = floors.buffer(-0.05, join_style="mitre")
    covered = sum(shapely.intersection(t, rooms).area for t in triangles[tree.query(rooms, predicate="intersects")])
    check(covered < 0.5, f"{covered:.2f} m2 of ground lies through the stores' floors")
    # the cut's outline is snapped like every vertex of the ground, under the floor that lies over it
    wells = shapely.union(wells, floors.buffer(0.04, join_style="mitre"))
    bare = 0.0
    for x in np.arange(x0, x1, 100.0):
        for z in np.arange(z0, z1, 100.0):
            tile = shapely.box(x, z, min(x + 100.0, x1), min(z + 100.0, z1))
            near = triangles[tree.query(tile, predicate="intersects")]
            # a much finer grid than the vertices: rounding on theirs would open slivers that are not in the mesh.
            # What still shows up thinner than a centimetre is that rounding too, along long edges, and is shaved off
            gaps = tile.difference(shapely.union_all([*near, wells], grid_size=GRID / 16))
            bare += gaps.buffer(-0.005, join_style="mitre").area
    check(bare < 1.0, f"{bare:.2f} m2 of the area outside stairwells and stores has no ground under it")
    blocked = shapely.union_all(read_collision()[1]).buffer(0.45)
    shapely.prepare(blocked)
    water = layers["water"][shapely.area(layers["water"]) > 0.5]
    open_water = int((~shapely.contains(blocked, shapely.centroid(water))).sum())
    check(len(water) > 0 and open_water == 0, f"{len(water)} pond triangles, {open_water} of them walkable")


def check_city() -> None:
    size = (OUT / "city.glb").stat().st_size
    check(size <= MAX_CITY_BYTES, f"city.glb is {size / 1e6:.2f} MB")
    info = inspect("city.glb")
    check("EXT_meshopt_compression" in info["extensionsRequired"], "city.glb is meshopt-compressed")
    nodes = {n["name"]: n for n in info["nodes"]}
    chunks = [n for name, n in nodes.items() if name.startswith("buildings_")]
    check(all(n in nodes for n in GROUND_NODES), "all ground and infrastructure nodes present")
    check(all(nodes[n]["primitives"][0]["material"] == n for n in GROUND_NODES if n in nodes),
          "ground materials are named after their nodes")
    check(len(chunks) > 30 and len(chunks) + len(GROUND_NODES) == len(nodes), f"{len(chunks)} building chunks")
    triangles = sum(p["triangles"] for n in info["nodes"] for p in n["primitives"])
    check(triangles <= MAX_CITY_TRIANGLES, f"{int(triangles)} triangles")
    check_ground(nodes)

    prims = [p for n in chunks for p in n["primitives"]]
    check(all(p["material"] == "building" for p in prims), "chunks use the material 'building'")
    wanted = {"POSITION", "TEXCOORD_0", "TEXCOORD_1", "COLOR_0"}
    check(all(set(p["attributes"]) == wanted for p in prims), "chunks carry uv0, uv1 and colour, and no normals")
    if failures:
        return
    float32 = 5126
    check(all(p["attributes"][k]["componentType"] == float32 for p in prims for k in ("TEXCOORD_0", "TEXCOORD_1")),
          "UVs are float32 (not quantised)")

    def extent(semantic: str, i: int) -> tuple[float, float]:
        return (min(p["attributes"][semantic]["min"][i] for p in prims),
                max(p["attributes"][semantic]["max"][i] for p in prims))

    height = extent("POSITION", 1)
    v0 = extent("TEXCOORD_0", 1)
    check(v0[0] >= 0 and 230 < v0[1] <= 300 and v0[1] <= height[1] + 0.1, f"uv0.y is metres above ground {v0}")
    u0 = extent("TEXCOORD_0", 0)
    # relief that turns a corner reaches a little before the start of its wall
    check(u0[0] > -1.5 and 20 < u0[1] < 2000, f"uv0.x is metres along a wall {u0}")
    floor = extent("TEXCOORD_1", 1)
    check(2.4 <= floor[0] and floor[1] <= 5.1, f"uv1.y is a floor height {floor}")
    styles = sorted({s for p in prims for s in p["styles"]})
    check(styles == list(range(8)), f"styles {styles}")
    seed = max(p["maxSeed"] for p in prims)
    check(seed < 0.99, f"largest seed {seed:.4f}")
    errors = max(p["wallVError"] for p in prims)
    check(errors <= 0.15, f"on walls uv0.y follows the vertex height (worst {errors:.3f} m)")
    # outward walls and roofs give the same positive volume along x, y and z (y runs a little high: roofs continue
    # under plant rooms and setbacks)
    vx, vy, vz = (sum(p["volume"][k] for p in prims) for k in range(3))
    check(min(vx, vy, vz) > 0 and max(vx, vy, vz) / min(vx, vy, vz) < 1.1,
          f"normals face outwards (volume by axis {vx / 1e6:.2f}, {vy / 1e6:.2f}, {vz / 1e6:.2f} Mm3)")
    flat = [n for n in GROUND_NODES if n != "rail_deck"]
    down = sum(nodes[n]["primitives"][0]["downward"] for n in flat)
    check(down == 0, f"{down} downward-facing triangles in the ground layers")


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
    lows = [min(p["attributes"]["POSITION"]["min"][1] for p in n["primitives"]) for n in nodes.values()]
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

    def heights(p, key):
        return [p["attributes"]["POSITION"][end][1] for end in ("min", "max")]

    spans = lit(vehicle, widths)
    check(set(spans) == {"0,0", "1,0", "2,0"}
          and spans["0,0"][1] < spans["1,0"][0] and spans["1,0"][1] < spans["2,0"][0], "signal lamps are tagged")
    spans, levels = lit(pedestrian, widths), lit(pedestrian, heights)
    check(set(spans) == {"3,0", "4,0"} and all(abs(x) < 0.2 for span in spans.values() for x in span)
          and levels["3,0"][1] < levels["4,0"][0], "pedestrian figures are tagged, red over green")


def check_images() -> None:
    x0, z0, x1, z1 = BOUNDS
    for name in ("glow.png", "minimap.png"):
        with Image.open(OUT / name) as image:
            width, height = image.size
        check(width == 1024 and abs(height - 1024 * (z1 - z0) / (x1 - x0)) <= 1, f"{name} is {width}x{height}")


def check_traffic() -> None:
    """The promises world.json makes about its traffic (see "Traffic" in docs/design.md)."""
    world = json.loads((OUT / "world.json").read_text())
    traffic, walks = world["traffic"], world["walks"]
    lanes, groups, signals = traffic["lanes"], traffic["groups"], traffic["signals"]
    size = len(json.dumps(traffic, separators=(",", ":")))
    check(size < 420_000, f"traffic is {size / 1000:.0f} KB")

    count = range(len(lanes))
    poles = np.reshape(world["props"]["signal"], (-1, 3))
    valid = (all(j in count for l in lanes for key in ("next", "cross", "yield") for j in l.get(key, ()))
             and all(l.get("group", 0) in range(len(groups)) for l in lanes)
             and all(0 <= offset < 52 and phase in (0, 1) for offset, phase in groups)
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
    check(ends and max(ends) < 0.1 and min(ends) > -25,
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
    check(km > 60 and hit == 0, f"{km:.1f} km of lanes, {hit} within 0.9 m of collision")

    def swing(i) -> float:
        """How far the heading turns on the way across turn lane `i`, positive to the left."""
        path = np.vstack((pts[before[i][0]][-2:], pts[i][1:], pts[lanes[i]["next"][0]][1:2]))
        steps = [unit(d) for d in np.diff(path, axis=0) if np.abs(d).max() > 0.001]
        return sum(math.atan2(float(v[0] * u[1] - v[1] * u[0]), float(u @ v)) for u, v in zip(steps, steps[1:]))

    swapped = sum(lanes[i]["turn"] * swing(i) >= 0 for i in turns if lanes[i]["turn"])
    check(swapped == 0, f"{swapped} turn lanes whose 'turn' is not the way their heading changes")

    used = len({lanes[i]["group"] for i in lit})
    check(used > 100, f"{used} light groups stop cars")
    # streets that cross at lights never have green together (at less of an angle they merge, and take turns)
    heading_in = {i: unit(pts[i][-1] - pts[i][-2]) for i in lit}
    together = 0
    for i in turns:
        for k in cross[i]:
            a, b = before[i][0], before[k][0]
            if a in heading_in and b in heading_in and abs(heading_in[a] @ heading_in[b]) < 0.5:
                (offset, phase), (other, theirs) = groups[lanes[a]["group"]], groups[lanes[b]["group"]]
                together += offset != other or phase == theirs
    check(together == 0, f"{together // 2} crossing pairs of streets at lights that are not one green, one red")

    flat = traffic["crossings"]
    spans = [flat[k:k + 4] for k in range(0, len(flat), 4)]
    long = [shapely.LineString(np.reshape(w, (-1, 2))).length for w in walks]
    check(len(flat) % 4 == 0 and all(w in range(len(walks)) and 0 <= a < b <= long[w] + 0.1 and b - a < 40
                                     and g in range(-1, len(groups)) for w, a, b, g in spans)
          and all(p[0] < q[0] or (p[0] == q[0] and p[2] < q[1]) for p, q in zip(spans, spans[1:])),
          f"{len(spans)} crossings of walks over carriageways, {sum(g >= 0 for *_, g in spans)} of them lit")

    # every place a walk meets a lane is a listed crossing, and its lights are those of the traffic there
    listed = defaultdict(list)
    for w, a, b, g in spans:
        listed[w].append((a, b, g))
    stops = [(pts[i][-1], heading_in[i], tuple(groups[lanes[i]["group"]])) for i in lit]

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
                astray += any(k is not None and groups[k] != groups[g]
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

    nodes = {n["name"]: n for n in inspect("city.glb")["nodes"]}
    triangles = shapely.polygons(np.reshape(nodes["road"]["primitives"][0]["plan"], (-1, 3, 2)))
    road = shapely.union_all(triangles, grid_size=GRID / 16)
    # walk coordinates are rounded to 0.1 m
    within = road.buffer(-0.1)
    tiles = Area(within)
    shapely.prepare(road)
    shapely.prepare(within)

    roads = vehicle_roads()

    # the crosswalks as they are painted, to the kerb as drawn
    paint = shapely.union_all([c.buffer(1.0, cap_style="flat")
                               for c in crosswalks(roads, road.buffer(KEEP, quad_segs=3), beyond=1.0)])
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
            for part in lines(substring(line, f, t).intersection(road)):
                if part.length > 0.3 and part.difference(paint).length > 0.3 and not mouth(part):
                    illegal += part.length
    check(ends == 0, f"{ends} walk ends on the road")
    check(unlisted < 1.0, f"{unlisted:.0f} m of walk on the road outside every listed crossing")
    check(illegal < 1.0, f"{illegal:.0f} m of listed crossing over road that is no crosswalk or small street's mouth")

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
    paint = crosswalks(roads, road)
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


def check_world() -> None:
    world = json.loads((OUT / "world.json").read_text())
    collision, obstacles = read_collision()
    x0, z0, x1, z1 = BOUNDS
    check(world["bounds"] == {"minX": x0, "maxX": x1, "minZ": z0, "maxZ": z1}, "bounds match area.py")
    keys = {"bounds", "attribution", "landmarks", "streets", "areas", "signs", "props", "walks", "traffic", "stores"}
    check(set(world) == keys and len(world["attribution"]) >= 2, "world.json has the contract's keys")

    check(all(len(p) >= 7 and len(p) % 2 == 1 and p[0] > 0 for p in collision), f"{len(collision)} collision polygons")
    check(all(o.is_valid and o.area > 0.05 for o in obstacles), "collision polygons are valid rings")
    union = shapely.union_all(obstacles)
    shapely.prepare(union)

    def blocked(points) -> int:
        return int(shapely.intersects(union, shapely.points(np.asarray(points, float).reshape(-1, 2))).sum())

    lines = [shapely.LineString(np.reshape(w, (-1, 2))) for w in world["walks"]]
    total = sum(line.length for line in lines)
    crossing = sum(line.intersection(union).length for line in lines)
    check(len(lines) > 300 and crossing < 0.5, f"{len(lines)} walks, {total / 1000:.1f} km, {crossing:.2f} m inside collision")
    for kind, values in world["props"].items():
        inside = blocked(np.asarray(values).reshape(-1, 3)[:, :2])
        check(len(values) % 3 == 0 and inside == 0, f"{len(values) // 3} {kind} props, {inside} inside collision")
    check(len(world["props"]["tree"]) // 3 < 4000 and len(world["props"]["lamp"]) // 3 < 2500, "tree and lamp caps")

    signs = world["signs"]
    check(2000 <= len(signs) <= 4600, f"{len(signs)} signs ({sum(s['v'] for s in signs)} blades)")
    check(all(s["t"] and len(s["t"]) <= 16 and s["c"] in range(8) and s["v"] in (0, 1) for s in signs), "sign fields")
    unfit = sorted({s["t"] for s in signs if BLOCKED.search(s["t"])})
    check(not unfit, f"{len(unfit)} sign names that should be blocked {unfit[:5]}")
    check(all(abs(math.hypot(s["nx"], s["nz"]) - 1) < 0.01 and 2 < s["y"] < 40 for s in signs), "sign normals and heights")
    # no board may run through a building; footprints are shrunk by the simplification tolerance of collision.json
    cores = shapely.buffer(obstacles, -0.4)
    tree = shapely.STRtree(cores)

    def buried(s) -> bool:
        across = np.array((s["nx"], s["nz"]) if s["v"] else (-s["nz"], s["nx"])) * s["w"] / 2
        board = shapely.LineString([(s["x"], s["z"]) - across, (s["x"], s["z"]) + across])
        return any(s["y"] - s["h"] / 2 < collision[i][0] for i in tree.query(board, predicate="intersects"))

    inside = sum(map(buried, signs))
    check(inside == 0, f"{inside} signs run through a building")

    grid = WalkGrid(obstacles)
    marks = world["landmarks"]
    check(marks[0]["id"] == LANDMARKS[0][0] and len(marks) >= 10, f"{len(marks)} landmarks, the default first")
    home = grid.component(*marks[0]["spawn"][:2])
    check(home == grid.main, "default spawn is on the main walkable area")
    carriageway = road_area([r for r in vehicle_roads() if r.cls in CARS])
    lanes = shapely.union_all([shapely.LineString(np.reshape(l["p"], (-1, 2))) for l in world["traffic"]["lanes"]])
    for mark in [m for m in marks if "sheet" not in m]:
        x, z, yaw = mark["spawn"]
        spot = shapely.Point(x, z)
        off = lanes.distance(spot) >= 2.5 and not carriageway.intersects(spot)
        check(off, f"spawn '{mark['id']}' is off the road")
        reach = grid.component(x, z) == home
        clear = blocked([(x, z)]) == 0
        facing = (-math.sin(yaw) * (mark["x"] - x) - math.cos(yaw) * (mark["z"] - z)) / math.hypot(mark["x"] - x, mark["z"] - z)
        check(reach and clear and facing > 0.95, f"spawn '{mark['id']}' reachable, clear and facing its landmark")
    for label, start, end in OPEN_LINES:
        line = shapely.LineString([start, end])
        check(not union.intersects(line.buffer(3)), f"{label} is open in a straight line")
    for label, point in WALKABLE:
        nearest = grid.nearest_main(*point)
        check(grid.component(*nearest) == home and math.dist(nearest, point) < 8, f"{label} is walkable")
    check_ped_signals(world, union)
    odd = [s["name"] for s in world["streets"] if ";" in s["name"] or not STREET_NAME.search(s["name"])]
    check(not odd, f"street names are names of streets {odd[:5]}")
    check(len(world["streets"]) > 20 and len(world["areas"]) >= 8, f"{len(world['streets'])} street lines")
    print("check_station")
    check_station.check_station(check, inspect("station.glb"), [m for m in marks if "sheet" in m], grid, home)


def check_stores() -> None:
    """The promises of docs/stores.md, at every site."""
    data, frames = read_stores()
    sites, spots = data["sites"], data["spots"]
    width, depth, height = data["size"]
    left, right = data["door"]
    check(data["size"] == [stores.WIDTH, stores.DEPTH, stores.HEIGHT] and -width / 2 < left < right < width / 2,
          f"rooms of {width} x {depth} x {height} m with a way in {right - left:.1f} m wide")
    kinds = sorted(s["kind"] for s in spots)
    check({s["id"] for s in spots if s["kind"] == "shelf"} == SHELVES and kinds == ["atm"] + ["shelf"] * 6 + ["till"]
          and all(set(s) == {"id", "kind", "x", "z", "w", "d"} and abs(s["x"]) + s["w"] / 2 < width / 2
                  and -depth < s["z"] - s["d"] / 2 and s["z"] + s["d"] / 2 < 0 for s in spots),
          f"{len(spots)} spots: the six shelves, the till and the cash machine")
    check(len(sites) >= 60 and all(set(s) == {"name", "x", "z", "yaw"} and s["name"] for s in sites),
          f"{len(sites)} convenience stores")

    rooms = [f.rect(-width / 2 - stores.WALL, width / 2 + stores.WALL, -depth - stores.WALL, 0.0) for f in frames]
    overlaps = sum(a.intersects(b) for i, a in enumerate(rooms) for b in rooms[i + 1:])
    check(overlaps == 0, f"{overlaps} pairs of stores overlap")

    collision, obstacles = read_collision()
    tree = shapely.STRtree(obstacles)
    grid = WalkGrid(obstacles)
    middle = (left + right) / 2
    # the ends of each strip of floor to use something from
    ends = [(s["x"] + k * s["w"] / 2, s["z"] + k * s["d"] / 2) for s in spots for k in (-1, 1)]
    # what has to stand in the way (walls and fittings), in a store's own frame, and what must not
    walls = [(-width / 2 - 0.07, -depth / 2), (width / 2 + 0.07, -depth / 2), (0.0, -depth - 0.07),
             ((left - width / 2) / 2, -0.07), ((right + width / 2) / 2, -0.07)]
    walls += [((x0 + x1) / 2, (z0 + z1) / 2) for x0, x1, z0, z1, _ in stores.FITTINGS.values()]
    cluttered, holed, cut_off, away = [], [], [], []
    for n, frame in enumerate(frames):
        near = shapely.union_all(obstacles[tree.query(frame.rect(-width, width, -depth - 2, 4), predicate="intersects")])
        room = frame.rect(-width / 2 + 0.07, width / 2 - 0.07, -depth + 0.07, -stores.FRONT_WALL - 0.02)
        fittings = shapely.union_all([frame.rect(*f[:4]) for f in stores.FITTINGS.values()]).buffer(0.03)
        doorway = frame.rect(left + 0.07, right - 0.07, -0.3, 1.0)
        if room.difference(fittings).intersection(near).area > 0.02 or doorway.intersects(near):
            cluttered.append(n)
        if not all(near.intersects(shapely.Point(frame.point(x, z))) for x, z in walls):
            holed.append(n)
        # where the player's middle can be, coming in from the pavement
        start = shapely.Point(frame.point(middle, 1.5))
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

    world = json.loads((OUT / "world.json").read_text())
    unsigned, covered = [], []
    lines = [shapely.LineString([np.array((s["x"], s["z"])) - a, np.array((s["x"], s["z"])) + a]) for s in world["signs"]
             for a in (np.array((s["nx"], s["nz"]) if s["v"] else (-s["nz"], s["nx"])) * s["w"] / 2,)]
    signs = shapely.STRtree(lines)
    props = np.concatenate([np.reshape(v, (-1, 3))[:, :2] for v in world["props"].values()])
    standing = shapely.STRtree(shapely.points(props))
    for n, (site, frame) in enumerate(zip(sites, frames)):
        front = frame.rect(-width / 2 + 0.1, width / 2 - 0.1, -0.1, 1.2)
        near = [world["signs"][i] for i in signs.query(front, predicate="intersects")]
        own = [s for s in near if s["t"] == site["name"] and s["y"] == stores.SIGN_Y and s["w"] == width
               and math.dist((s["x"], s["z"]), frame.point(0.0, 0.18)) < 0.05]
        low = [s for s in near if s not in own and s["y"] - s["h"] / 2 < stores.SIGN_Y + stores.SIGN_HEIGHT / 2]
        if len(own) != 1:
            unsigned.append(n)
        if low or len(standing.query(frame.rect(-width / 2, width / 2, -depth, 1.5), predicate="intersects")):
            covered.append(n)
    check(not unsigned, f"every store has its name over the door {unsigned[:5]}")
    check(not covered, f"no sign or prop is in front of a store {covered[:5]}")

    # the building is left open over the shopfront, and is there above it
    open_rays, shut_rays = [], []
    for frame in frames:
        dx, dz = (round(float(v), 4) for v in -frame.n)
        for x in (-width / 2 + 0.2, -2.0, 0.0, middle, width / 2 - 0.2):
            for y, out in ((0.3, open_rays), (1.6, open_rays), (stores.FRONT_HEIGHT - 0.1, open_rays),
                           (stores.FRONT_HEIGHT + 0.2, shut_rays)):
                px, pz = (round(float(v), 3) for v in frame.point(x, 0.6))
                out.append([px, y, pz, dx, dz, 1.2])
    rays = WORK / "rays.json"
    rays.write_text(json.dumps(open_rays + shut_rays))
    hit = json.loads(subprocess.run(["bun", str(ROOT / "tools" / "inspect.mjs"), str(OUT / "city.glb"), str(rays)],
                                    check=True, capture_output=True, text=True).stdout)
    through, solid = sum(hit[:len(open_rays)]), sum(hit[len(open_rays):])
    check(through == 0 and solid == len(shut_rays),
          f"city.glb is open over the shopfronts: {through} of {len(open_rays)} rays through them meet a building, "
          f"{solid} of {len(shut_rays)} above them do")

    size = (OUT / "store.glb").stat().st_size
    check(size <= MAX_STORE_BYTES, f"store.glb is {size / 1e3:.0f} KB")
    info = inspect("store.glb")
    check("EXT_meshopt_compression" in info["extensionsRequired"], "store.glb is meshopt-compressed")
    nodes = {n["name"]: n for n in info["nodes"]}
    check(sorted(nodes) == STORE_NODES, f"store.glb has nodes {sorted(nodes)}")
    if sorted(nodes) != STORE_NODES:
        return
    prims = [p for n in info["nodes"] for p in n["primitives"]]
    used = sorted({p["material"] for p in prims})
    check(all(m in ("paint", "glass") or m.startswith("glow_") for m in used)
          and all("COLOR_0" in p["attributes"] for p in prims), f"store.glb is vertex-coloured, with materials {used}")
    triangles = {name: int(sum(p["triangles"] for p in n["primitives"])) for name, n in nodes.items()}
    full = sum(t for name, t in triangles.items() if name != "store_far")
    check(full <= MAX_STORE_TRIANGLES and triangles["store_far"] <= MAX_STORE_FAR_TRIANGLES,
          f"a store is {full} triangles, {triangles['store_far']} from afar")

    def bounds(name: str) -> tuple[np.ndarray, np.ndarray]:
        attributes = [p["attributes"]["POSITION"] for p in nodes[name]["primitives"]]
        return np.min([a["min"] for a in attributes], axis=0), np.max([a["max"] for a in attributes], axis=0)

    outside = [name for name in STORE_NODES if (bounds(name)[0] < (-width / 2 - 0.02, 0.0, -depth - 0.01)).any()
               or (bounds(name)[1] > (width / 2 + 0.02, stores.FRONT_HEIGHT + 0.03, 0.01)).any()]
    check(not outside, f"the shop stays inside its room and shopfront {outside}")
    leaves = [(bounds(f"store_door_{side}"), a, b) for side, a, b in (("l", left, middle), ("r", middle, right))]
    check(all(a - 0.01 <= low[0] and high[0] <= b + 0.01 and high[0] - low[0] > (b - a) - 0.05 and high[1] > 2.0
              for (low, high), a, b in leaves), "the door's leaves close its two halves")
    low, high = bounds("store_clerk")
    x0, x1, z0, z1, _ = stores.FITTINGS["counter"]
    feet = nodes["store_clerk"]["translation"]
    check(x0 < low[0] and high[0] < x1 and z0 < low[2] and high[2] < z1 and abs(feet[1] - stores.FLOOR) < 0.01
          and 1.5 < high[1] - low[1] < 1.9, f"the clerk stands behind the counter, origin at the feet {feet}")


def main() -> None:
    for part in (check_city, check_relief, check_models, check_images, check_world, check_traffic, check_pavements,
                 check_stores):
        print(part.__name__)
        part()
    sizes = {p.name: p.stat().st_size for p in sorted(OUT.iterdir()) if not p.name.startswith(".")}
    print("sizes: " + ", ".join(f"{n} {s / 1e6:.2f} MB" for n, s in sizes.items()))
    if failures:
        sys.exit(f"{len(failures)} check(s) failed")
    print("all checks passed")


if __name__ == "__main__":
    main()
