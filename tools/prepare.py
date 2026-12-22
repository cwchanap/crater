"""Turn the raw downloads into data/work/city.json (for Blender) and the non-mesh files of public/world/."""
import time

import numpy as np
import shapely

import buildings
import guide
import maps
import places
import scatter
import streets
import walks
from area import BOUNDS, OUT, WORK
from common import polygons, rings, write_atomic, write_json
from grid import WalkGrid

TILE = 200.0
SIMPLIFY = 0.3
PARAPET = 0.35


def log(message: str) -> None:
    print(f"[prepare {time.monotonic() - START:5.1f}s] {message}", flush=True)


def simplified(solids: list[dict]) -> list[dict]:
    """Drop near-collinear vertices once, so the mesh, collision and signs agree."""
    out = []
    for solid in solids:
        geom = shapely.simplify(solid["geom"], SIMPLIFY, preserve_topology=True)
        for j, part in enumerate(polygons(shapely.make_valid(geom), 6.0)):
            out.append({**solid, "geom": part, "key": solid["key"] if j == 0 else f"{solid['key']}/s{j}"})
    return out


def parapet_ring(geom):
    """The inner edge of a roof parapet, or None where the outline is too fiddly for one."""
    inner = geom.buffer(-PARAPET, join_style="mitre", mitre_limit=2.0)
    if inner.geom_type != "Polygon" or inner.is_empty or len(inner.interiors) != len(geom.interiors):
        return None
    return rings(inner)


def building_records(solids: list[dict]) -> list[dict]:
    out = []
    for s in solids:
        tall = s["y1"] - s["y0"]
        roofed = 6.0 <= tall < 140 and s["geom"].area > 30 and s["style"] != buildings.PLAIN
        out.append({"r": rings(s["geom"]), "i": parapet_ring(s["geom"]) if roofed else None,
                    "y0": round(s["y0"], 2), "y1": round(s["y1"], 2), "s": s["style"], "t": s["tint"],
                    "f": s["floor"], "k": s["key"], "name": s["name"]})
    return out


def tiled(geom) -> list:
    """A ground layer cut into tiles (kind to triangulation and culling), as ring lists."""
    x0, z0, x1, z1 = BOUNDS
    parts = polygons(geom, 0.3)
    tree = shapely.STRtree(parts)
    out = []
    for x in np.arange(x0, x1, TILE):
        for z in np.arange(z0, z1, TILE):
            tile = (x, z, min(x + TILE, x1), min(z + TILE, z1))
            for i in tree.query(shapely.box(*tile), predicate="intersects"):
                for piece in polygons(shapely.clip_by_rect(parts[i], *tile), 0.3):
                    out.append(rings(piece))
    return out


def box_at(x: float, z: float, size: float):
    return shapely.box(x - size / 2, z - size / 2, x + size / 2, z + size / 2)


def gate_posts(gate: dict, size: float) -> list:
    sx, sz = -gate["uz"], gate["ux"]
    half = gate["width"] / 2
    return [box_at(gate["x"] + sx * k * half, gate["z"] + sz * k * half, size) for k in (1, -1)]


def docomo_model(hand: dict) -> dict:
    """Nested setbacks of the Docomo tower, lowest first."""
    steps = [{"r": rings(shapely.simplify(hand["outline"], 0.5)), "y1": hand["base"]}]
    for part in sorted(hand["parts"], key=lambda p: p["height"] or 0):
        if part["height"]:
            steps += [{"r": rings(p), "y1": part["height"]} for p in polygons(shapely.simplify(part["geom"], 0.4), 4.0)]
    return {"steps": steps}


def cocoon_model(hand: dict) -> dict:
    """Centre, half axes and direction of the elliptical tower."""
    body = shapely.union_all([p["geom"] for p in hand["parts"]])
    box = np.asarray(shapely.oriented_envelope(body).exterior.coords)[:4]
    a, b = box[1] - box[0], box[2] - box[1]
    if np.linalg.norm(b) > np.linalg.norm(a):
        a, b = b, a
    centre = box.mean(axis=0)
    return {"x": float(centre[0]), "z": float(centre[1]), "ax": float(np.linalg.norm(a) / 2),
            "az": float(np.linalg.norm(b) / 2), "angle": float(np.arctan2(a[1], a[0])), "height": 204.0}


def main() -> None:
    solids, hand = buildings.load_solids()
    roads = streets.vehicle_roads()
    log(f"{len(solids)} solids, {len(roads)} road pieces")

    corridors = [(r.line, max(2.2, r.half - 0.6)) for r in roads if r.cls != "service"]
    corridors += [(line, 2.5) for _, line in streets.segments("road", ("pedestrian",))]
    solids = buildings.carve_streets(solids, corridors)
    rails = streets.rail_lines()
    deck = streets.deck_area(rails)
    solids = buildings.place_on_deck(solids, deck)
    solids = simplified(buildings.cut_passage(solids))
    log(f"{len(solids)} solids after streets, deck and passage")

    cocoon = cocoon_model(hand["cocoon"])
    docomo = docomo_model(hand["docomo"])
    angle = np.linspace(0, 2 * np.pi, 16, endpoint=False)
    c, s = np.cos(cocoon["angle"]), np.sin(cocoon["angle"])
    cocoon_plan = shapely.Polygon([(cocoon["x"] + c * cocoon["ax"] * u - s * cocoon["az"] * v,
                                    cocoon["z"] + s * cocoon["ax"] * u + c * cocoon["az"] * v)
                                   for u, v in zip(np.cos(angle), np.sin(angle))])
    monuments = [cocoon_plan, shapely.simplify(hand["docomo"]["outline"], 0.5)]
    footprint = shapely.union(buildings.ground_union(solids), shapely.union_all(monuments))

    road = streets.road_area(roads)
    layers = streets.ground_layers(road, deck, footprint, buildings.PASSAGE)
    log("ground layers")
    paint = streets.markings(roads, layers["road"])
    gate = guide.ichibangai_gate(layers["road"], footprint)
    gate_blocks = gate_posts(gate, 0.6)
    keep_clear = shapely.union_all([buildings.PASSAGE, *gate_blocks])
    pillars = streets.columns(deck, layers["road"], footprint, keep_clear)
    log(f"{len(paint)} markings, {len(pillars)} deck columns")

    ground_solids = [sol for sol in solids if sol["collide"]]
    collision = [(sol["geom"], sol["y1"]) for sol in ground_solids]
    collision += [(cocoon_plan, cocoon["height"]), (monuments[1], 272.0)]
    collision += [(box_at(x, z, 0.8), streets.DECK_UNDER) for x, z in pillars]
    collision += [(post, 7.0) for post in gate_blocks]
    obstacles = [g for g, _ in collision]

    # the shrine gate needs open ground, so it is placed with a first grid and then added to the obstacles
    torii = guide.shrine_torii(WalkGrid(obstacles))
    collision += [(post, 5.0) for post in gate_posts(torii, 0.5)]
    obstacles = [g for g, _ in collision]
    obstacle_union = shapely.union(footprint, shapely.union_all(obstacles[len(ground_solids):]))

    walk_lines = walks.build_walks(roads, obstacles + polygons(layers["water"], 1.0))
    log(f"{len(walk_lines)} walk lines")
    street_lines = guide.street_lines(roads)
    edges = places.facades(solids, footprint, street_lines)
    gate_signs = []
    gate_sign = {"t": "歌舞伎町一番街", "y": 6.55, "w": round(gate["width"] * 0.72, 2), "h": 1.15, "v": 0, "c": 7}
    for k in (1, -1):  # readable from both sides of the arch
        nx, nz = -gate["ux"] * k, -gate["uz"] * k
        gate_signs.append({**gate_sign, "x": round(gate["x"] + nx * 0.36, 2), "z": round(gate["z"] + nz * 0.36, 2),
                           "nx": nx, "nz": nz})
    signs = places.build_signs(edges, footprint, gate_signs + [places.station_board(edges)])
    log(f"{len(edges)} street-facing walls, {len(signs)} signs")

    grid = WalkGrid(obstacles)
    marks = guide.landmarks(grid, obstacles, layers["road"], gate, torii)
    obstacle_union = shapely.union(obstacle_union, guide.view_clearance(marks, gate))
    park = layers["park"]
    paths = shapely.union(layers["path"], shapely.union_all([shapely.LineString(np.reshape(w, (-1, 2))).buffer(0.6)
                                                             for w in walk_lines]))
    surfaces = shapely.union_all([layers["road"], layers["water"], layers["path"], buildings.PASSAGE])
    props = {
        "tree": scatter.trees(shapely.union(obstacle_union, deck), roads, surfaces, park, paths),
        "lamp": scatter.lamps(obstacle_union, roads, layers["road"]),
        "vending": scatter.vending(obstacle_union, edges, layers["road"]),
        "signal": scatter.signals(obstacle_union, roads, layers["road"]),
    }
    log("props: " + ", ".join(f"{k} {len(v) // 3}" for k, v in props.items()))

    world = {
        "bounds": {"minX": BOUNDS[0], "maxX": BOUNDS[2], "minZ": BOUNDS[1], "maxZ": BOUNDS[3]},
        "attribution": guide.ATTRIBUTION,
        "landmarks": marks,
        "streets": streets.street_names(roads),
        "areas": guide.areas(),
        "signs": signs,
        "props": props,
        "walks": walk_lines,
    }

    write_json(WORK / "city.json", {
        "buildings": building_records(solids),
        "layers": {name: tiled(geom) for name, geom in layers.items()},
        "kerbs": [ring for poly in polygons(layers["road"], 0.3) for ring in rings(poly)],
        "markings": paint,
        "deck": [{"r": rings(p), "i": parapet_ring(p)} for p in polygons(deck)],
        "columns": pillars,
        "tracks": streets.tracks(rails, deck),
        "cocoon": cocoon,
        "docomo": docomo,
        "gate": gate,
        "torii": torii,
    })
    write_json(OUT / "collision.json", {"polygons": [
        [round(float(h), 1), *np.round(np.asarray(g.exterior.coords)[:-1], 1).ravel().tolist()]
        for g, h in ((g.simplify(0.35), h) for g, h in collision)]})
    write_json(OUT / "world.json", world)
    write_atomic(OUT / "glow.png", maps.glow(props["lamp"], signs, edges, layers["concourse"], buildings.in_nightlife))
    write_atomic(OUT / "minimap.png", maps.minimap(layers, deck, solids))
    log("done")


if __name__ == "__main__":
    START = time.monotonic()
    main()
