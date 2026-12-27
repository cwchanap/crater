"""Build the walk from Tokyo Station north through Kanda, Akihabara and Okachimachi to Ueno Park.

It comes out of the western city's own steps, run on the `ueno` area of area.py: streets, pavements, buildings and shop
signs from the map, and the sights made by hand (monuments_ueno.py). The railway is the one line to Shinagawa, whose
data tools/shinagawa.py writes; this draws the part of it that lies here.

    CRATER_AREA=ueno python tools/fetch_overture.py
    CRATER_AREA=ueno python tools/fetch_plateau.py
    CRATER_AREA=ueno python tools/ueno.py
"""
import json
import math
import subprocess

import numpy as np
import shapely
from shapely.ops import substring

import build_world
import buildings
import expressway
import guide
import handmade
import maps
import places
import railway
import railway_clear
import relief
import scatter
import shinagawa_rail as trains
import streets
import tiling
import tokyo
import walks
from area import BOUNDS, CHUNK, NAME, ROOT, WORK
from common import SHOP, bounds_box, lines, polygons, primary_name, rings, rng, write_atomic, write_json
from districts import district_modules, ueno
from footpath import Footpath
from grid import WalkGrid
from monuments import box_at
from prepare import WATER_HEIGHT, building_records, filled, parapet_ring, simplified, without_holes

DEST = ROOT / "data" / "ueno"
CREDIT = (
    "Kanda to Ueno: buildings from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) and shop names (CDLA-Permissive 2.0) via Overture Maps Foundation."
)
# m from the middle of a Yamanote track within which a mapped railway is that track, which trains.py draws
OURS = 2.6
# the ground before a row of ticket gates that is kept free
APPROACH = 11.0
# m to each side of the walking route without trees or lamps
CLEAR_WAY = 1.2
# m along the lane and back from its middle of a shop under the tracks
SHOP_WIDTH, SHOP_DEPTH = 9.0, 14.0
SHOP_TINTS = [(196, 186, 168), (210, 204, 192), (170, 150, 126), (186, 190, 192)]
# where the line goes on out of the walkable map, for the trains that start from Ueno
BEYOND = shapely.box(BOUNDS[0], BOUNDS[1] - 1000, BOUNDS[2] + 1000, -2000).difference(shapely.box(*BOUNDS))


def tile_id(tile: tuple[int, int]) -> str:
    return f"ueno_{tiling.tile_name(tile)}"


def other_rails(tracks: dict) -> list:
    """The surface railways beside the Yamanote Line."""
    ours = shapely.union_all([shapely.LineString(line).buffer(OURS) for line in tracks.values()])
    mapped = [line for _, line in streets.segments("rail", ("standard_gauge", "narrow_gauge", "light_rail"))]
    return [part for line in mapped for part in lines(line.difference(ours)) if part.length > 30]


def across_the_seam(window) -> list[tuple]:
    """What stands in this area of the Tokyo Station tile's own buildings, with its height: that tile draws them whole."""
    tile = json.loads((ROOT / "data" / "tokyo" / "tile.json").read_bytes())
    solid = [(shapely.Polygon(np.reshape(ring, (-1, 2))).buffer(0), height) for height, *ring in tile["polygons"]]
    return [(part, height) for geom, height in solid for part in polygons(geom.intersection(window), 1.0)]


def shops_under_tracks(deck, road, taken: list) -> list[dict]:
    """The row of small shops under the railway along Ameyoko, one after another, off the road and off what is `taken`."""
    name, (north, south) = ueno.UNDER_TRACKS
    lane = shapely.line_merge(shapely.union_all([line for row, line in streets.segments("road")
                                                 if primary_name(row) == name]))
    kept = shapely.union_all([road.buffer(1.0), *taken])
    out = []
    for lane_part in lines(lane.intersection(shapely.box(BOUNDS[0], north, BOUNDS[2], south))):
        for d in np.arange(0.0, lane_part.length, SHOP_WIDTH):
            front = substring(lane_part, d, d + SHOP_WIDTH - 0.15)
            room = front.buffer(SHOP_DEPTH, cap_style="flat").intersection(deck.buffer(-0.6)).difference(kept)
            for geom in polygons(room, 25.0)[:1]:
                x, z = geom.centroid.coords[0]
                key = f"under-tracks/{x:.0f}/{z:.0f}"
                out.append({"geom": geom, "y0": 0.0, "y1": streets.DECK_UNDER - 0.2, "style": SHOP,
                            "tint": rng(key).choice(SHOP_TINTS), "floor": 3.4, "name": None, "collide": True, "key": key,
                            "usage": "商業施設"})
    return out


def surroundings():
    """The city as Blender and the game need it: (city.json's record, the guide of the area)."""
    window = bounds_box()
    axis, rows, _, tracks, mapped = trains.alignment()
    line, own_deck = trains.plan(axis, rows, tracks, mapped)
    here = [m for m in line.monuments if window.contains(shapely.Point(m.x, m.z))]
    gates = [g for g in line.data["gates"] if window.contains(shapely.Point(g["line"][:2]))]
    halls = line.halls.intersection(window)
    fronts = [shapely.LineString(np.reshape(g["line"], (2, 2))).buffer(APPROACH, cap_style="flat") for g in gates]
    open_ground = shapely.union_all([halls, *fronts])

    roads = streets.vehicle_roads()
    road = streets.road_area(roads).difference(halls.buffer(0.3))
    rails = other_rails(tracks)
    deck = shapely.union(streets.deck_area(rails), own_deck).intersection(window)
    highways = expressway.centre_lines()
    flyover = expressway.deck(highways)

    solids, _ = buildings.load_solids()
    corridors = [(r.line, max(2.2, r.half - 0.6)) for r in roads if r.cls != "service"]
    corridors += [(shape, 2.5) for _, shape in streets.segments("road", ("pedestrian",))]
    solids = buildings.carve_streets([s for s in solids if window.contains(s["geom"].centroid)], corridors)
    solids = [{**s, "geom": part} for s in solids for part in polygons(s["geom"].intersection(window), 6.0)]
    theirs = across_the_seam(window)
    tokyo_side = shapely.union_all([g for g, _ in theirs])
    solids = [s for s in solids if s["geom"].intersection(tokyo_side).area < 0.5 * s["geom"].area]
    solids = expressway.cut_under(buildings.place_on_deck(solids, deck), flyover)
    solids = simplified(buildings.cut_passage(solids, open_ground))
    solids, lifted = railway_clear.clear(solids, line.envelope)
    solids += shops_under_tracks(deck, road, [open_ground.buffer(1.0), *(s["geom"] for s in solids if s["y0"] == 0)])
    site = handmade.Site(solids, roads, deck, open_ground)
    sights = [m for module in district_modules("monuments") for m in module.plan(site)]
    solids = handmade.make_way(solids, sights)
    made = here + sights + railway.lifted_columns(line, lifted, deck, platforms=False)[0]
    made_solids = [solid for m in made for solid in m.solids]
    footprint = shapely.union(buildings.ground_union(solids), shapely.union_all([tokyo_side, *(g for g, _ in made_solids)]))
    print(f"{len(solids)} solids, {len(lifted)} lifted over the railway, {len(sights)} sights")

    paved = shapely.union_all([m.paved for m in made if m.paved is not None])
    empty = shapely.Polygon()
    layers = streets.ground_layers(road, empty, footprint, halls, paved, empty)
    paint = streets.markings(roads, layers["road"], [])
    kept_clear = [m.clear for m in made if m.clear is not None]
    keep_clear = shapely.union_all([open_ground, *kept_clear])
    pillars = streets.columns(deck, layers["road"], footprint, keep_clear)
    taken = expressway.occupied(flyover, roads, [], [], footprint, deck, [keep_clear])
    legs, beams = expressway.piers(highways, flyover, taken)
    under_lamps = expressway.lamps(highways)

    ground_solids = [s for s in solids if s["collide"]]
    collision = [(filled(s["geom"]), s["y1"]) for s in ground_solids]
    collision += [(filled(g), h) for g, h in made_solids]
    collision += [(box_at(x, z, 0.8), streets.DECK_UNDER) for x, z in pillars]
    collision += [(shapely.Point(x, z).buffer(r, quad_segs=2), expressway.UNDER) for x, z, r in legs]
    collision += [(piece, WATER_HEIGHT) for pond in polygons(layers["water"], 1.0)
                  for piece in without_holes(pond.simplify(0.35))]
    obstacles = [g for g, _ in [*collision, *theirs]]
    blocked = shapely.union_all([footprint, *obstacles, *kept_clear])
    walk_lines = walks.build_walks(roads, obstacles, layers["road"], [])
    walk_lines += [walk for m in made for walk in m.walks]
    edges = places.facades(solids, footprint, guide.street_lines(roads))

    in_the_way = [(shapely.Polygon(s["geom"].exterior), s["y0"], s["y1"] + 0.9) for s in solids]
    in_the_way += [(g, 0.0, h) for g, h in collision[len(ground_solids):] if h > WATER_HEIGHT]
    in_the_way += [(part, streets.RAIL_TOP, railway_clear.CLEAR) for part in polygons(line.envelope.intersection(window))]
    in_the_way += [(slab, streets.DECK_UNDER, streets.DECK_TOP + 1.1) for slab in polygons(deck)]
    in_the_way += [(part, expressway.UNDER - 0.5, expressway.TOP + expressway.PARAPET) for part in polygons(flyover)]
    signs, stacked, facing = places.build_signs(edges, in_the_way, [sign for m in made for sign in m.signs])
    signs = [s for s in signs if window.contains(shapely.Point(s["x"], s["z"]))]
    print(f"{len(walk_lines)} walk lines, {len(signs)} signs, stacks on {stacked} of {facing} buildings")

    footprints = [(s["geom"], s["y1"]) for s in ground_solids] + made_solids + theirs
    write_atomic(DEST / "ueno-map.png", maps.minimap(layers, shapely.union(deck, flyover), footprints, halls))

    grid = WalkGrid(obstacles)
    marks = [trains.place(line, i, ueno.ID) for i in range(len(gates))] + sight_marks(grid)
    route = walking_route(marks, trains.place(line, len(gates), "tokyo"), obstacles, layers, walk_lines)
    view = shapely.union(blocked, guide.view_clearance(marks))
    yellow_line = shapely.LineString(np.reshape(route["points"], (-1, 2)))
    shaded = shapely.union_all([view, flyover, yellow_line.buffer(CLEAR_WAY)])
    walked = [shapely.LineString(np.reshape(w, (-1, 2))) for w in walk_lines]
    surfaces = shapely.union_all([layers["road"], layers["water"], layers["path"], halls])
    paths = shapely.union(layers["path"], shapely.union_all(shapely.buffer(walked, 0.6)))
    props = {
        "tree": scatter.trees(shapely.union(shaded, deck), roads, surfaces, layers["park"], paths, in_the_way,
                              places.sign_plans(signs)),
        "lamp": scatter.lamps(shaded, roads, layers["road"], streets.park_area(), layers["path"], walked),
    }
    named = streets.street_names(roads)
    print("props: " + ", ".join(f"{k} {len(v) // 3}" for k, v in props.items()))

    ground = streets.partition(layers, CHUNK, empty)
    city = {
        "buildings": building_records(solids, []),
        "layers": {name: [rings(face) for face in faces] for name, faces in ground.items()},
        "kerbs": [ring for poly in polygons(shapely.union_all(ground["road"], grid_size=streets.GRID))
                  for ring in rings(poly)],
        "markings": paint,
        "deck": [{"r": rings(p), "i": parapet_ring(p)} for p in polygons(deck)],
        "columns": pillars,
        "viaduct": {"decks": [{"r": rings(p), "i": parapet_ring(p)} for p in polygons(flyover)],
                    "legs": legs, "beams": beams, "lamps": under_lamps},
        "tracks": streets.tracks([*rails, *(shapely.LineString(t).intersection(window) for t in tracks.values())], deck),
        "beyond": {"deck": own_deck.intersection(BEYOND),
                   "tracks": [trains.scenic_line(t).intersection(BEYOND) for t in tracks.values()]},
        "monuments": [m.record for m in made],
        "shafts": [],
        "wells": [rings(well)[0] for well in line.wells if window.contains(well)],
        "canopy": [],
    }
    tiles = {tile_id(tile): tiling.tile_box(tile).bounds for tile in tiling.tiles()}
    record = {
        "district": {"id": ueno.ID, "code": ueno.CODE, "name": ueno.NAME, "nameJa": ueno.NAME_JA, "box": BOUNDS,
                     "route": route},
        "attribution": CREDIT,
        "tiles": tiles,
        "landmarks": marks,
        "areas": guide.areas(),
        "streets": named,
        **props,
        "walks": walk_lines,
        "signs": signs,
        # the railway's own come with the line (tools/shinagawa.py)
        "boards": [board for m in sights for board in m.boards],
        "polygons": [[round(float(h), 1), *np.round(np.asarray(part.exterior.coords)[:-1], 1).ravel().tolist()]
                     for g, h in collision
                     for part in polygons(shapely.set_precision(g.simplify(0.35), 0.1), 0.05)],
    }
    lit = props["lamp"] + [v for x, z in under_lamps for v in (x, z, 0.0)]
    screens = [screen for m in made for screen in m.spec.get("screens", ())]
    write_atomic(DEST / "ueno-glow.png", maps.glow(lit, signs, screens, edges, empty, buildings.in_nightlife, []))
    write_json(DEST / "ueno.json", record)
    return city, {"signs": signs, "props": props, "walks": walk_lines, "streets": named}


def sight_marks(grid: WalkGrid) -> list[dict]:
    """The sights of districts/ueno.py, each seen from ground that one can walk to."""
    out = []
    for key, name, name_ja, target, stand, height in ueno.LANDMARKS:
        x, z = stand if grid.component(*stand) == grid.main else grid.nearest_main(*stand)
        if math.dist((x, z), stand) > 3:
            print(f"{key}: moved from {stand} to {x:.1f}, {z:.1f}")
        yaw = math.atan2(x - target[0], z - target[1])
        out.append({"id": key, "district": ueno.ID, "name": name, "nameJa": name_ja, "x": target[0], "z": target[1],
                    "height": height, "spawn": [round(float(x), 1), round(float(z), 1), round(yaw, 3)]})
    return out


def walking_route(marks: list, start: dict, obstacles: list, layers: dict, walk_lines: list) -> dict:
    """The way on foot from Tokyo Station past every landmark, in the order of ueno.ROUTE, along the pavements."""
    by_id = {m["id"]: m for m in marks}
    path = Footpath(obstacles, layers["road"], walk_lines)
    # the first leg crosses the Tokyo Station tile, which has its own streets
    points = [start["spawn"][:2], *(tokyo.point(u, v) for u, v in ueno.FROM_TOKYO)]
    stops = [{"id": start["id"], "label": "1", "metres": 0}]
    for number, key in enumerate(ueno.ROUTE, 2):
        points += path.between(points[-1], by_id[key]["spawn"][:2])[1:]
        walked = shapely.LineString(np.round(points, 1)).length
        stops.append({"id": key, "label": str(number), "metres": round(walked)})
    return {"name": "Tokyo Station → Ueno Park", "caption": "Walking distance from Tokyo Station",
            "points": np.round(points, 1).ravel().tolist(), "stops": stops}


def build(city: dict, guide_record: dict) -> None:
    """The tiles' models."""
    parts = build_world.Parts()
    town = relief.Town(city, guide_record)
    for record in city["buildings"]:
        build_world.building(parts.chunk(*np.mean(record["r"][0], axis=0)), record, town)
    build_world.monuments(parts.chunk, city)
    build_world.build_ground(parts, city)
    build_world.build_rail(parts, city)
    trains.draw_slab(parts.at(BOUNDS[2], BOUNDS[1], "rail_deck"), city["beyond"]["deck"])
    build_world.build_tracks(streets.tracks(city["beyond"]["tracks"], city["beyond"]["deck"]),
                             lambda x, z: parts.at(x, z, "rail_track"))
    build_world.build_viaduct(parts, city)
    parts.export(WORK / "tiles")
    for tile in tiling.tiles():
        source, target = WORK / "tiles" / f"{tiling.tile_name(tile)}.glb", DEST / f"{tile_id(tile)}.glb"
        subprocess.run(["bun", "tools/compress.mjs", source, target], cwd=ROOT, check=True)


if __name__ == "__main__":
    if NAME != ueno.ID:
        raise SystemExit("Set CRATER_AREA=ueno")
    build(*surroundings())
