"""What lies round Minato City's shore where there is no tile, as one model that is always there: the water of the bay, the
ground on its other side and the high buildings that stand there.

It lies just over the game's bare soil, and under a tile that is loaded the ground hides the water. Past the southern and
the eastern edge of the download the water goes on as it is there.

    CRATER_AREA=odaiba python tools/sea.py
"""
import subprocess

import numpy as np
import pyarrow.parquet as pq
import shapely

from area import AREAS, ORIGIN, OVERTURE, ROOT, WORK
from build_world import building_material, facade_walls, look, on_grid
from buildings import FLOOR_HEIGHT, look_of
from common import SEA, plateau, polygons, project, rings, to_local
from meshes import Mesh, export_glb, material, reset_scene

DEST = ROOT / "data" / "minato" / "sea.glb"
# m: between the soil at -0.08 and the tiles' ground at 0 (src/scene.ts)
LEVEL = -0.04
# the edges of the download, how far past them it all goes on, and where it starts in the west and the north
EDGE_X, EDGE_Z, BEYOND, FROM = 7700.0, 7900.0, 2600.0, (4300.0, 1470.0)
WATERS = (*SEA, "river")
# m: the side of the squares the surfaces are cut into, as one large triangle loses depth precision near the camera
CELL = 150.0
SMALLEST, SIMPLIFY = 4000.0, 2.0
# the wards round the bay, m: how high a building there has to be to be seen from afar, how plain it is drawn, and the side
# of the squares that are a mesh each, so that only those in view are drawn
WARDS = ("13102_chuo-ku_2023", "13108_koto-ku_2023", "13109_shinagawa-ku_2023")
HIGH, PLAIN, BLOCK = 40.0, 3.0, 1500.0


def water():
    rows = [row["geometry"] for row in pq.read_table(OVERTURE / "water.parquet").to_pylist() if row["class"] in WATERS]
    wet = shapely.union_all(shapely.make_valid(to_local(shapely.from_wkb(rows)))).simplify(SIMPLIFY)
    wet = wet.intersection(shapely.box(*FROM, EDGE_X, EDGE_Z))
    south = [shapely.box(a, EDGE_Z, b, EDGE_Z + BEYOND) for a, b in _along(wet, 0)]
    east = [shapely.box(EDGE_X, a, EDGE_X + BEYOND, b) for a, b in _along(wet, 1)]
    corner = [shapely.box(EDGE_X, EDGE_Z, EDGE_X + BEYOND, EDGE_Z + BEYOND)]
    return shapely.union_all([*polygons(wet, SMALLEST), *south, *east, *corner])


def _along(wet, axis: int) -> list[tuple]:
    """From where to where there is water along the southern edge (axis 0) or the eastern one."""
    line = [(FROM[0], EDGE_Z - 1.0), (EDGE_X, EDGE_Z - 1.0)] if axis == 0 else [(EDGE_X - 1.0, FROM[1]), (EDGE_X - 1.0, EDGE_Z)]
    parts = shapely.get_parts(shapely.LineString(line).intersection(wet))
    return [tuple(sorted(np.asarray(part.coords)[[0, -1], axis])) for part in parts if part.length > 30.0]


def surface(geom) -> Mesh:
    shapely.prepare(geom)
    mesh = Mesh()
    x0, z0, x1, z1 = geom.bounds
    for x in np.arange(x0, x1, CELL):
        for z in np.arange(z0, z1, CELL):
            for piece in polygons(geom.intersection(shapely.box(x, z, x + CELL, z + CELL)), 1.0):
                mesh.flat([on_grid(ring) for ring in rings(piece)], LEVEL)
    return mesh


def towers(land) -> dict[str, Mesh]:
    """The high buildings on `land` by the names of their meshes."""
    shapely.prepare(land)
    x0, z0, x1, z1 = land.bounds
    per_degree = project(np.asarray([(ORIGIN[0] + 1.0, ORIGIN[1] - 1.0)]))[0]
    west, east = (ORIGIN[0] + x / per_degree[0] for x in (x0, x1))
    south, north = (ORIGIN[1] - z / per_degree[1] for z in (z1, z0))
    out: dict[str, Mesh] = {}
    for row in plateau((west, south, east, north), WARDS):
        if row["height"] < HIGH or not land.contains(row["geom"]):
            continue
        key, top = f"p-{row['id']}", round(row["height"], 1)
        style, tint = look_of(key, row["usage"], top, row["geom"])
        _, tint, roof_tint, facade, roof = look({"k": key, "t": tint, "s": style, "f": FLOOR_HEIGHT[style]})
        for part in polygons(row["geom"].simplify(PLAIN), 50.0):
            x, z = part.centroid.coords[0]
            mesh = out.setdefault(f"shore_{int(x // BLOCK)}_{int(z // BLOCK)}", Mesh(uvs=True, colors=True))
            ring = rings(part)[0]
            facade_walls(mesh, ring, 0.0, top, tint, facade)
            mesh.flat([ring], top, roof_tint, roof)
    return out


def main() -> None:
    sea = water()
    # what has its guide is built; the other areas are part of the shore until then
    built = shapely.union_all([shapely.box(*tile) for name, area in AREAS.items() if (area.overture.parent / f"{name}.json").exists()
                               for tile in area.strip.values()])
    land = shapely.box(*FROM, EDGE_X + BEYOND, EDGE_Z + BEYOND) - sea - built
    blocks = towers(land)
    reset_scene()
    surface(sea).object("sea", material("water"))
    surface(land).object("shore", material("sidewalk"))
    for name, mesh in blocks.items():
        mesh.object(name, building_material(), smooth=180)
    WORK.mkdir(parents=True, exist_ok=True)
    export_glb(WORK / "sea.glb")
    subprocess.run(["bun", "tools/compress.mjs", WORK / "sea.glb", DEST], cwd=ROOT, check=True)
    print(f"{sea.area / 1e6:.1f} km2 of water, {land.area / 1e6:.1f} km2 of land, {len(blocks)} blocks, {DEST.stat().st_size} bytes")


if __name__ == "__main__":
    main()
