"""Build the surveyed omissions in the published western city, with its usual facades and collisions."""
import json
import subprocess

import numpy as np
import shapely as sh

import buildings
import relief
from area import OUT, ROOT, WORK
from build_world import Parts, building, building_material
from common import GLASS, PLAIN, overture, polygons, primary_name, rings, write_json
from landmarks import uv1
from meshes import export_glb, linear, reset_scene
from prepare import building_records
from streets import PATH_HALF, road_area, segments, vehicle_roads
from west import DEST

# Point inside the Overture Maps footprint, height in metres, use. Heights come from the matching PLATEAU 2020
# roof (indigo-lab, version in shinagawa.py) unless the building has its own mapped height. The Cocoon lecture
# hall shares its survey outline with the 204 m tower, but has its own 45.5 m height and footprint on the map.
OFFICE, SHOP, HOME, HOUSE = "業務施設", "商業施設", "共同住宅", "住宅"
HALL = (-284, -177)
CHURCH = (752, -913)
# Points inside the low buildings beside these two courtyards. Keep their entrances wide enough to walk through.
PASSAGES = {HALL: (-297, -203), CHURCH: (756, -908)}
LOTS = [
    # Shinjuku
    (-1061, -318, 87, OFFICE),  # Sumitomo Central Park Building
    (*HALL, 45.5, "文教厚生施設"),  # Mode Gakuen, beside the tower
    (-232, 291, 21.5, OFFICE), (-381, -346, 6.9, SHOP), (8, 699, 26.8, OFFICE),
    (833, 159, 41, OFFICE), (704, -895, 31.4, OFFICE), (734, -251, 35.8, OFFICE),
    (-715, -525, 30.3, OFFICE),  # Komo Building
    (-57, 681, 16.2, HOME), (708, -397, 18.4, OFFICE), (-647, -683, 7.1, HOME),
    (-244, -870, 13.6, SHOP), (-274, 450, 6.8, SHOP), (-316, 148, 14.6, SHOP), (-800, -514, 25.9, OFFICE),
    (*CHURCH, 13.2, "文教厚生施設"),  # Tokyo Central Church
    (395, 162, 6.9, SHOP), (593, -931, 9.3, HOUSE), (-568, -736, 7.9, HOUSE), (-693, -741, 8.2, HOUSE),
    (-565, -745, 9.1, HOUSE), (-257, 452, 13, HOME), (-606, -649, 7.4, HOUSE), (-695, -696, 8.7, HOUSE),
    (-585, -660, 7, HOUSE), (-23, 687, 9.5, HOUSE), (-864, -372, 7.5, HOUSE), (-688, -683, 6.6, HOUSE),
    (-545, -990, 8.4, HOUSE), (-685, -692, 6.4, HOUSE),
    # Shibuya
    (572, 3708, 31.8, HOME),  # Shuwa Aoyama Residence
    (655, 3308, 24.5, SHOP), (264, 2766, 33, HOME), (-950, 3545, 5.9, HOUSE),
    (-205, 3940, 11.9, "文教厚生施設"), (-451, 3663, 29.8, OFFICE), (-540, 3589, 10.5, SHOP),
    (-505, 3579, 10.3, SHOP), (-550, 3656, 8.8, SHOP), (-540, 3578, 10.8, SHOP), (636, 2926, 11, OFFICE),
    (259, 3508, 30.3, OFFICE),  # Shibuya 2-chome Building
    (-750, 3371, 14.2, HOME), (-128, 3963, 9.8, HOME), (-888, 3288, 7.8, HOUSE), (-640, 3287, 10.6, HOUSE),
    (-605, 3025, 11.1, HOUSE), (-1060, 3980, 13.7, HOME), (637, 3802, 8.9, HOUSE), (-631, 3498, 9.4, HOUSE),
    (695, 2913, 12.2, HOME), (-539, 3360, 27.5, OFFICE), (-524, 3585, 10.4, SHOP), (-701, 3635, 7.2, HOUSE),
    (-208, 3870, 18.2, HOME), (583, 2899, 12.3, HOME), (-530, 3587, 8, SHOP),
    (-688, 3264, 10.7, HOME), (-843, 3423, 11.5, HOUSE), (624, 3799, 11.1, HOUSE), (-561, 3647, 10.5, HOUSE),
]


def footprints(world, walls):
    """Keep the existing pedestrian network, carriageways, signs and street furniture clear."""
    rows = overture("building")
    source = sh.STRtree([r["geom"] for r in rows])
    props = np.concatenate([np.reshape(v, (-1, 3))[:, :2] for v in world["props"].values()])
    existing = sh.STRtree(walls)
    keep = [
        (existing, 0.45),
        (sh.STRtree([sh.LineString(np.reshape(w, (-1, 2))) for w in world["walks"]]), 1.1),
        (sh.STRtree(sh.points(props)), 1.6),
        (sh.STRtree([relief._sign_plan(s) for s in world["signs"]]), 0.8),
        (sh.STRtree(polygons(road_area(vehicle_roads()))), 0.5),
        (sh.STRtree([line.buffer(PATH_HALF[row["class"]]) for row, line in segments("road", PATH_HALF)]), 0.4),
    ]
    for x, z, height, use in LOTS:
        i, = source.query(sh.Point(x, z), predicate="within")
        row = rows[i]
        original = row["geom"]
        lot = original
        for tree, room in keep:
            for j in tree.query(original, predicate="dwithin", distance=room):
                near = tree.geometries[j].intersection(original.envelope.buffer(4))
                lot = lot.difference(near.buffer(room, quad_segs=2))
        part = max(polygons(lot), key=lambda g: g.area)
        if (x, z) == (-647, -683):
            # The way into the I'm Nishi-Shinjuku bike rack runs between this house and its neighbours.
            part = part.buffer(-0.75, join_style="mitre")
        if (x, z) in PASSAGES:
            neighbour, = existing.query(sh.Point(PASSAGES[x, z]), predicate="within")
            part = part.difference(walls[neighbour].buffer(2.4, join_style="mitre"))
        plan = sh.set_precision(part.simplify(0.12), 0.1)
        if plan.area < original.area * 0.6 or plan.interiors:
            raise ValueError(f"Review the footprint at {x}, {z} against this city")
        yield buildings._solid(plan, 0, height, row["id"], use, primary_name(row))


def cocoon_hall(mesh, record):
    """The low oval hall next to Cocoon Tower. Glazed base, curved shell in pale triangular panels."""
    ring = np.array(record["r"][0])
    centre = np.array(sh.Polygon(ring).centroid.coords[0])
    glass = uv1(GLASS, "hall", 3.5)
    panel = uv1(PLAIN, "shell", 4)
    # The outline at the foot of the glass is also the collision ring.
    lower = ring
    y = 0
    for j, (top, scale) in enumerate([(7, 1), (12, 1), (18, 0.98), (24, 0.94), (30, 0.86),
                                      (35, 0.76), (39, 0.62), (42, 0.46), (44, 0.32), (record["y1"], 0.12)]):
        upper = centre + (ring - centre) * scale
        for i, a in enumerate(lower):
            b, c, d = lower[i - 1], upper[i - 1], upper[i]
            p, q = (b[0], y, b[1]), (a[0], y, a[1])
            r, s = (d[0], top, d[1]), (c[0], top, c[1])
            if j == 0:
                length = float(np.linalg.norm(b - a))
                mesh.face([p, q, r, s], linear((55, 73, 96)), [(0, 0), (length, 0), (length, top), (0, top)], [glass] * 4)
            else:
                tone = 206 + 4 * ((i + j) % 3)
                mesh.face([p, q, r], linear((tone, tone + 2, tone + 6)), uv1=[panel] * 3)
                mesh.face([r, s, p], linear((224, 226, 230)), uv1=[panel] * 3)
        lower, y = upper, top
    mesh.flat([lower], y, linear((224, 226, 230)), panel)


def roof_parts(parts, walls, collision):
    """These mapped heights are the tops of small rooftop structures, not the height of the whole building."""
    names = {"伊勢丹 新宿店本館", "伊勢丹 新宿店メンズ館", "伊勢丹会館", "新宿サンパーク三平本館"}
    index = sh.STRtree(walls)
    roofs = {}
    for row in overture("building"):
        if primary_name(row) in names:
            p = row["geom"].representative_point()
            i, = index.query(p, predicate="within")
            roofs[row["id"]] = parts.chunk(p.x, p.y), walls[i].buffer(-0.45), collision[i][0]
    for part in overture("building_part"):
        if part["building_id"] not in roofs or not part["height"]:
            continue
        mesh, roof, base = roofs[part["building_id"]]
        bottom, top = max(base, part["min_height"] or 0), part["height"]
        if top <= bottom:
            continue
        for poly in polygons(sh.make_valid(part["geom"]).intersection(roof), 0.5):
            mesh.prism(rings(poly)[0], bottom - 0.1, top, linear((178, 175, 168)), uv1(PLAIN, part["building_id"], 4))


def main():
    world = json.loads((OUT / "world.json").read_text())
    collision = json.loads((OUT / "collision.json").read_text())["polygons"]
    walls = [sh.Polygon(np.reshape(p[1:], (-1, 2))) for p in collision]
    blocks = building_records(list(footprints(world, walls)), [])
    neighbours = [{"r": [list(g.exterior.coords)], "y0": 0, "y1": p[0], "open": []} for p, g in zip(collision, walls)]
    town = relief.Town({"buildings": blocks + neighbours, "deck": []}, world)
    reset_scene()
    parts = Parts()
    for (x, z, _, _), block in zip(LOTS, blocks):
        if (x, z) == HALL:
            cocoon_hall(parts.chunk(x, z), block)
        else:
            building(parts.chunk(x, z), block, town)
    roof_parts(parts, walls, collision)
    for meshes in parts.tiles.values():
        for name, mesh in meshes.items():
            mesh.object(name, building_material(), smooth=180)
    model = WORK / "west.glb"
    export_glb(model)
    subprocess.run(["bun", ROOT / "tools" / "compress.mjs", model, DEST / "buildings.glb"], check=True)
    write_json(DEST / "footprints.json", [[b["y1"], *np.ravel(b["r"][0]).tolist()] for b in blocks])


if __name__ == "__main__":
    main()
