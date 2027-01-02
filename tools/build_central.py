"""Build the reviewed lots in the central wards using the same footprints as collision and the minimap."""
import json
import subprocess
from collections import defaultdict

import numpy as np
import shapely as sh

import buildings
import relief
from area import ROOT, WORK
from build_world import building, building_material, facade_walls
from central import DEST, sections
from common import ROOF
from landmarks import uv1
from meshes import Mesh, export_glb, linear, reset_scene
from prepare import building_records


def main():
    lots = json.loads((DEST / "footprints.json").read_text(encoding="utf-8"))
    solids = []
    for lot in lots:
        height, *ring = lot["shape"]
        plan = sh.Polygon(np.reshape(ring, (-1, 2)))
        solids.append(buildings._solid(plan, 0, height, lot["id"], lot.get("use")))
    blocks = building_records(solids, [])
    tiles = sections()
    neighbours = [{"r": [np.reshape(p[1:], (-1, 2))], "y0": 0, "y1": p[0], "open": []}
                  for tile in tiles for p in tile["polygons"]]

    def collect(name):
        return [x for tile in tiles for x in tile[name]]

    town = relief.Town({"buildings": blocks + neighbours, "deck": []}, {
        "signs": collect("signs"), "props": {k: collect(k) for k in ("tree", "lamp")},
        "walks": collect("walks"), "streets": collect("streets"),
    })
    reset_scene()
    chunks = defaultdict(lambda: Mesh(uvs=True, colors=True))
    for lot, solid, block in zip(lots, solids, blocks):
        centre = solid["geom"].centroid
        mesh = chunks[int(centre.x // 500), int(centre.y // 500)]
        if "wall" in lot:
            # Finish the other half of a cut building with the original tile's colour, UVs and parapet height.
            r, g, b, style, floor, top = lot["wall"]
            facade_walls(mesh, block["r"][0], 0, top, (r / 255, g / 255, b / 255), (style, floor))
            mesh.flat(block["r"], top, linear((110, 117, 123)), uv1(ROOF, lot["id"], floor))
        else:
            building(mesh, block, town)
    material = building_material()
    for (x, z), chunk in chunks.items():
        chunk.object(f"buildings_{x}_{z}", material, smooth=180)
    model = WORK / "central.glb"
    export_glb(model)
    subprocess.run(["bun", ROOT / "tools" / "compress.mjs", model, DEST / "buildings.glb"], check=True)


if __name__ == "__main__":
    main()
