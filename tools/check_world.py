"""Assert that public/world/ honours the contract in docs/design.md. Exits non-zero on any failure."""
import json
import math
import subprocess
import sys

import numpy as np
import shapely
from PIL import Image

import relief
from area import BOUNDS, OUT, ROOT
from common import PLAIN
from grid import WalkGrid
from meshes import Mesh
from places import BLOCKED
from shinjuku import LANDMARKS, OPEN_LINES, WALKABLE
from streets import GRID, STREET_NAME

GROUND_LAYERS = ["sidewalk", "road", "path", "park", "water", "concourse"]
GROUND_NODES = GROUND_LAYERS + ["marking", "rail_deck", "rail_track"]
# triangle budgets: props are instanced by the thousand, and most trees are drawn as their `_far` stand-ins
PROP_TRIANGLES = {"tree_a": 700, "tree_a_far": 120, "tree_b": 700, "tree_b_far": 120, "lamp": 300, "vending": 700,
                  "signal": 600}
PROP_NODES = sorted([*PROP_TRIANGLES, "person_a", "person_b", "person_c", "person_d"])
CHARACTER_NODES = ["body", "head", "arm_l", "arm_r", "leg_l", "leg_r"]
MAX_PERSON_TRIANGLES, MAX_CHARACTER_TRIANGLES = 900, 3000
MAX_CITY_BYTES, MAX_CITY_TRIANGLES = 8_500_000, 1_200_000
failures: list[str] = []


def check(ok: bool, message: str) -> None:
    print(("  ok   " if ok else "  FAIL ") + message)
    if not ok:
        failures.append(message)


def inspect(name: str) -> dict:
    out = subprocess.run(["node", str(ROOT / "tools" / "inspect.mjs"), str(OUT / name)],
                         check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def read_collision() -> tuple[list, np.ndarray]:
    """collision.json as heights and polygons."""
    rows = json.loads((OUT / "collision.json").read_text())["polygons"]
    return rows, np.array([shapely.Polygon(np.reshape(p[1:], (-1, 2))) for p in rows], dtype=object)


def check_ground(nodes: dict) -> None:
    """Every point inside the bounds has a ground layer under it, and pond water cannot be walked on."""
    layers = {n: shapely.polygons(np.reshape(nodes[n]["primitives"][0]["plan"], (-1, 3, 2))) for n in GROUND_LAYERS}
    triangles = np.concatenate(list(layers.values()))
    tree = shapely.STRtree(triangles)
    x0, z0, x1, z1 = BOUNDS
    bare = 0.0
    for x in np.arange(x0, x1, 100.0):
        for z in np.arange(z0, z1, 100.0):
            tile = shapely.box(x, z, min(x + 100.0, x1), min(z + 100.0, z1))
            near = triangles[tree.query(tile, predicate="intersects")]
            # a much finer grid than the vertices: rounding on theirs would open slivers that are not in the mesh
            bare += tile.difference(shapely.union_all(near, grid_size=GRID / 16)).area
    check(bare < 1.0, f"{bare:.2f} m2 of the area inside the bounds has no ground under it")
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


def check_images() -> None:
    x0, z0, x1, z1 = BOUNDS
    for name in ("glow.png", "minimap.png"):
        with Image.open(OUT / name) as image:
            width, height = image.size
        check(width == 1024 and abs(height - 1024 * (z1 - z0) / (x1 - x0)) <= 1, f"{name} is {width}x{height}")


def check_world() -> None:
    world = json.loads((OUT / "world.json").read_text())
    collision, obstacles = read_collision()
    x0, z0, x1, z1 = BOUNDS
    check(world["bounds"] == {"minX": x0, "maxX": x1, "minZ": z0, "maxZ": z1}, "bounds match area.py")
    keys = {"bounds", "attribution", "landmarks", "streets", "areas", "signs", "props", "walks"}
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
    for mark in marks:
        x, z, yaw = mark["spawn"]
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
    odd = [s["name"] for s in world["streets"] if ";" in s["name"] or not STREET_NAME.search(s["name"])]
    check(not odd, f"street names are names of streets {odd[:5]}")
    check(len(world["streets"]) > 20 and len(world["areas"]) >= 8, f"{len(world['streets'])} street lines")


def main() -> None:
    for part in (check_city, check_relief, check_models, check_images, check_world):
        print(part.__name__)
        part()
    sizes = {p.name: p.stat().st_size for p in sorted(OUT.iterdir()) if not p.name.startswith(".")}
    print("sizes: " + ", ".join(f"{n} {s / 1e6:.2f} MB" for n, s in sizes.items()))
    if failures:
        sys.exit(f"{len(failures)} check(s) failed")
    print("all checks passed")


if __name__ == "__main__":
    main()
