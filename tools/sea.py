"""What lies round the shore of Tokyo Bay where there is no tile, as one model that is always there: the water of the bay, the
ground on its other side and the high buildings that stand there.

It lies just over the game's bare soil, and under a tile that is loaded the ground hides the water. The distant shore follows
the same census blocks as the waterfront walks.

    CRATER_AREA=odaiba python tools/sea.py
"""
import json
import subprocess

import numpy as np
import shapely
from PIL import Image, ImageDraw

from area import ROOT, WORK
from build_world import building_material, facade_walls, look, on_grid
from buildings import FLOOR_HEIGHT, look_of
from common import polygons, rings, write_atomic
from districts.odaiba import BAY
from maps import _png
from prepare import WATER_HEIGHT
from meshes import Mesh, export_glb, material, reset_scene
from ward_sources import bay, buildings

DEST = ROOT / "data" / "minato" / "sea.glb"
# m: between the soil at -0.08 and the tiles' ground at 0 (src/scene.ts)
LEVEL = -0.04
# The distant shore reaches beyond both ends of the Gate Bridge.
EXTENT = shapely.box(4300, 1470, 16000, 13200)
# m: the side of the squares the surfaces are cut into, as one large triangle loses depth precision near the camera
CELL = 150.0
SMALLEST, SIMPLIFY = 4000.0, 2.0
# the wards round the bay, m: how high a building there has to be to be seen from afar, how plain it is drawn, and the side
# of the squares that are a mesh each, so that only those in view are drawn
HIGH, PLAIN, BLOCK = 40.0, 3.0, 1500.0


def coastline():
    """Use the actual in-game channels and docks within the city and the census coastline beyond it."""
    water, built = [], []
    for path in sorted((ROOT / "data").glob("*/*.json")):
        if path.stem in ("street", "osm", "line", "neighbourhoods", "guide", "footprints"):
            continue
        guide = json.loads(path.read_bytes())
        if "district" not in guide or not EXTENT.intersects(shapely.box(*guide["district"]["box"])):
            continue
        built.extend(shapely.box(*tile) for tile in guide.get("tiles", {"single": guide["district"]["box"]}).values())
        water.extend(shapely.Polygon(np.reshape(row[1:], (-1, 2))) for row in guide["polygons"] if row[0] == WATER_HEIGHT)
    # On a long, low bridge the depth offset of the water material can hide the asphalt.
    # Inside the tiles only the mapped water has the openings for roads and footways.
    city = shapely.union_all(built)
    water.append(bay().intersection(EXTENT).difference(city))
    wet = shapely.union_all(shapely.make_valid(water), grid_size=0.1).intersection(EXTENT)
    sea = shapely.union_all(polygons(wet, SMALLEST)).simplify(SIMPLIFY)
    return sea, EXTENT - sea - city


def surface(geom) -> Mesh:
    shapely.prepare(geom)
    mesh = Mesh()
    x0, z0, x1, z1 = geom.bounds
    for x in np.arange(x0, x1, CELL):
        for z in np.arange(z0, z1, CELL):
            for piece in polygons(geom.intersection(shapely.box(x, z, x + CELL, z + CELL)), 1.0):
                mesh.flat([on_grid(ring) for ring in rings(piece)], LEVEL)
    return mesh


def bay_map(sea):
    """A light underlay for the open water between the playable sheets, eight metres to the pixel."""
    x, z, east, south = BAY
    image = Image.new("RGBA", (round((east - x) / 8), round((south - z) / 8)))
    draw = ImageDraw.Draw(image)
    scale = np.array(image.size) / (east - x, south - z)
    for part in polygons(sea.intersection(shapely.box(*BAY))):
        for i, ring in enumerate(rings(part)):
            draw.polygon(((np.asarray(ring) - (x, z)) * scale).ravel().tolist(), (34, 66, 108, 255) if not i else 0)
    return _png(image)


def towers(land) -> dict[str, Mesh]:
    """The high buildings on `land` by the names of their meshes."""
    shapely.prepare(land)
    out: dict[str, Mesh] = {}
    for row in buildings(land, HIGH):
        if not land.contains(row["geom"]):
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
    sea, land = coastline()
    write_atomic(DEST.with_name("sea-map.png"), bay_map(sea))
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
