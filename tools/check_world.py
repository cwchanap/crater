"""Assert that public/world/ honours the contract in docs/design.md. Exits non-zero on any failure."""
import json
import math
import subprocess
import sys

import numpy as np
import shapely
from PIL import Image

from area import BOUNDS, OUT, ROOT
from grid import WalkGrid

GROUND_NODES = ["sidewalk", "road", "marking", "path", "park", "water", "rail_deck", "rail_track", "concourse"]
PROP_NODES = ["tree_a", "tree_b", "lamp", "vending", "signal", "person_a", "person_b", "person_c", "person_d"]
CHARACTER_NODES = ["body", "head", "arm_l", "arm_r", "leg_l", "leg_r"]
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

    prims = [p for n in chunks for p in n["primitives"]]
    check(all(p["material"] == "building" for p in prims), "chunks use the material 'building'")
    wanted = {"POSITION", "NORMAL", "TEXCOORD_0", "TEXCOORD_1", "COLOR_0"}
    check(all(wanted <= set(p["attributes"]) for p in prims), "chunks carry uv0, uv1 and colour")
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
    check(u0[0] >= 0 and 20 < u0[1] < 2000, f"uv0.x is metres along a wall {u0}")
    floor = extent("TEXCOORD_1", 1)
    check(2.4 <= floor[0] and floor[1] <= 5.1, f"uv1.y is a floor height {floor}")
    styles = sorted({s for p in prims for s in p["styles"]})
    check(styles == list(range(7)), f"styles {styles}")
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


def check_models() -> None:
    for name, wanted in (("props.glb", PROP_NODES), ("character.glb", CHARACTER_NODES)):
        info = inspect(name)
        nodes = {n["name"]: n for n in info["nodes"]}
        check(sorted(nodes) == sorted(wanted), f"{name} has nodes {sorted(nodes)}")
        check(all("COLOR_0" in p["attributes"] for n in info["nodes"] for p in n["primitives"]), f"{name} is vertex-coloured")
    nodes = {n["name"]: n for n in inspect("props.glb")["nodes"]}
    lows = [min(p["attributes"]["POSITION"]["min"][1] for p in n["primitives"]) for n in nodes.values()]
    check(max(abs(v) for v in lows) < 0.05, "prop origins are at their base")
    glowing = sorted({p["material"] for n in nodes.values() for p in n["primitives"] if p["material"].startswith("glow_")})
    check(len(glowing) >= 3, f"glow materials {glowing}")
    joints = {n["name"]: n["translation"][1] for n in inspect("character.glb")["nodes"]}
    check(joints["head"] > joints["body"] >= joints["leg_l"] > 0.5 and joints["arm_l"] > 1.2, "character joints are pivots")


def check_images() -> None:
    x0, z0, x1, z1 = BOUNDS
    for name in ("glow.png", "minimap.png"):
        with Image.open(OUT / name) as image:
            width, height = image.size
        check(width == 1024 and abs(height - 1024 * (z1 - z0) / (x1 - x0)) <= 1, f"{name} is {width}x{height}")


def check_world() -> None:
    world = json.loads((OUT / "world.json").read_text())
    collision = json.loads((OUT / "collision.json").read_text())["polygons"]
    x0, z0, x1, z1 = BOUNDS
    check(world["bounds"] == {"minX": x0, "maxX": x1, "minZ": z0, "maxZ": z1}, "bounds match area.py")
    keys = {"bounds", "attribution", "landmarks", "streets", "areas", "signs", "props", "walks"}
    check(set(world) == keys and len(world["attribution"]) >= 2, "world.json has the contract's keys")

    obstacles = [shapely.Polygon(np.reshape(p[1:], (-1, 2))) for p in collision]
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
    check(2000 <= len(signs) <= 3600, f"{len(signs)} signs ({sum(s['v'] for s in signs)} blades)")
    check(all(s["t"] and len(s["t"]) <= 16 and s["c"] in range(8) and s["v"] in (0, 1) for s in signs), "sign fields")
    check(all(abs(math.hypot(s["nx"], s["nz"]) - 1) < 0.01 and 2 < s["y"] < 40 for s in signs), "sign normals and heights")
    # a flat sign's back, and a blade's outer end, must be where a person could see them
    faces = [(s["x"] + s["nx"] * (s["w"] / 2 if s["v"] else 0.1), s["z"] + s["nz"] * (s["w"] / 2 if s["v"] else 0.1))
             for s in signs]
    buried = blocked(faces)
    check(buried <= len(signs) * 0.01, f"{buried} signs buried in a building")

    grid = WalkGrid(obstacles)
    marks = world["landmarks"]
    check(marks[0]["id"] == "kabukicho_gate" and len(marks) >= 10, f"{len(marks)} landmarks, gate first")
    home = grid.component(*marks[0]["spawn"][:2])
    check(home == grid.main, "default spawn is on the main walkable area")
    for mark in marks:
        x, z, yaw = mark["spawn"]
        reach = grid.component(x, z) == home
        clear = blocked([(x, z)]) == 0
        facing = (-math.sin(yaw) * (mark["x"] - x) - math.cos(yaw) * (mark["z"] - z)) / math.hypot(mark["x"] - x, mark["z"] - z)
        check(reach and clear and facing > 0.95, f"spawn '{mark['id']}' reachable, clear and facing its landmark")
    for label, start, end in (("station passage", (-138, -141), (88, -141)),):
        line = shapely.LineString([start, end])
        check(not union.intersects(line.buffer(3)), f"{label} is open in a straight line")
    for label, point in (("Ogado west", (-90, -400)), ("Ogado east", (30, -390)), ("south of the deck", (-60, 140))):
        check(grid.component(*grid.nearest_main(*point)) == home and
              math.dist(grid.nearest_main(*point), point) < 8, f"{label} is walkable")
    check(len(world["streets"]) > 20 and len(world["areas"]) >= 8, f"{len(world['streets'])} street lines")


def main() -> None:
    for part in (check_city, check_models, check_images, check_world):
        print(part.__name__)
        part()
    sizes = {p.name: p.stat().st_size for p in sorted(OUT.iterdir()) if not p.name.startswith(".")}
    print("sizes: " + ", ".join(f"{n} {s / 1e6:.2f} MB" for n, s in sizes.items()))
    if failures:
        sys.exit(f"{len(failures)} check(s) failed")
    print("all checks passed")


if __name__ == "__main__":
    main()
