"""One mapped part of Tokyo beside the western city, for the game and for Blender: streets, pavements, buildings and shop
signs from the map as in the west, the sights made by hand, and the game's railway as it runs through the area.

Whoever builds one (ueno.py, haneda.py) says what its railway is and which way its walk goes.
"""
import json
import math
import subprocess
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import shapely

import build_world
import buildings
import expressway
import guide
import handmade
import maps
import metro_street
import places
import relief
import scatter
import streets
import tiling
import walks
from area import BOUNDS, CHUNK, NAME, ROOT, WORK
from common import bounds_box, polygons, rings, write_atomic, write_json
from districts import DISTRICTS, district_modules
from footpath import Footpath
from grid import WalkGrid
from monuments import box_at
from prepare import WATER_HEIGHT, building_records, filled, parapet_ring, simplified, without_holes
from shinagawa_rail import draw_slab

# the ground before a row of ticket gates that is kept free
APPROACH = 11.0
# m to each side of the walking route without trees or lamps
CLEAR_WAY = 1.2


@dataclass
class Line:
    """The game's railway in the area."""

    gates: list  # the rows of ticket gates, as lines
    halls: object  # the floors behind them, and those of other buildings one walks through
    deck: object  # what the railway's deck has to carry of it
    tracks: list  # its tracks there
    rails: list  # those of the other lines beside it
    wells: list  # its stairwells through the deck
    # what needs room over it, for the signs to keep out of
    in_the_way: list
    # (the buildings, the deck, the road, ground to keep open) -> the buildings that leave it room, its models
    fit: Callable
    # where it goes on past the walkable map: its deck and its tracks
    beyond: dict = field(default_factory=lambda: {"deck": shapely.Polygon(), "tracks": []})
    # ground that is open over it, and what is solid there
    holes: object = field(default_factory=shapely.Polygon)
    # whether another guide has the boards that hang in its stations
    told: bool = False


@dataclass
class Area:
    dest: Path
    credit: str
    line: Line
    # (the landmarks of the stations, those of the sights, what is solid, the ground's layers, the walks) -> the route
    route: Callable
    stations: list
    # the guides of the tiles beside it that others have built: what reaches over from there is drawn there
    neighbours: list[Path] = field(default_factory=list)
    extra: dict = field(default_factory=dict)  # what else the guide says


def tile_id(tile: tuple[int, int]) -> str:
    return f"{NAME}_{tiling.tile_name(tile)}"


def across_the_seams(neighbours: list[Path], window) -> list[tuple]:
    """What stands in this area of the neighbours' own buildings, with its height."""
    solid = [(shapely.Polygon(np.reshape(ring, (-1, 2))).buffer(0), height) for guide_path in neighbours
             for height, *ring in json.loads(guide_path.read_bytes())["polygons"]]
    return [(part, height) for geom, height in solid if geom.intersects(window)
            for part in polygons(geom.intersection(window), 1.0)]


def surroundings(area: Area):
    """The city as Blender and the game need it: (city.json's record, the guide of the area)."""
    district, line, window = DISTRICTS[0], area.line, bounds_box()
    halls = line.halls.intersection(window)
    fronts = [gate.buffer(APPROACH, cap_style="flat") for gate in line.gates]
    open_ground = shapely.union_all([halls, *fronts])

    roads = streets.vehicle_roads()
    road = streets.road_area(roads).difference(halls.buffer(0.3))
    deck = shapely.union(streets.deck_area(line.rails), line.deck).intersection(window)
    highways = expressway.centre_lines()
    flyover = expressway.deck(highways)

    solids, _ = buildings.load_solids()
    corridors = [(r.line, max(2.2, r.half - 0.6)) for r in roads if r.cls != "service"]
    corridors += [(shape, 2.5) for _, shape in streets.segments("road", ("pedestrian",))]
    solids = buildings.carve_streets([s for s in solids if window.contains(s["geom"].centroid)], corridors)
    solids = [{**s, "geom": part} for s in solids for part in polygons(s["geom"].intersection(window), 6.0)]
    theirs = across_the_seams(area.neighbours, window)
    their_side = shapely.union_all([g for g, _ in theirs])
    solids = [s for s in solids if s["geom"].intersection(their_side).area < 0.5 * s["geom"].area]
    solids = expressway.cut_under(buildings.place_on_deck(solids, deck), flyover)
    solids = simplified(buildings.cut_passage(solids, open_ground))
    solids, own = line.fit(solids, deck, road, open_ground)
    site = handmade.Site(solids, roads, deck, open_ground)
    sights = [m for module in district_modules("monuments") for m in module.plan(site)] + metro_street.plan()
    solids = handmade.make_way(solids, sights)
    made = own + sights
    made_solids = [solid for m in made for solid in m.solids]
    footprint = shapely.union(buildings.ground_union(solids), shapely.union_all([their_side, *(g for g, _ in made_solids)]))
    print(f"{len(solids)} solids, {len(own)} models of the railway, {len(sights)} sights")

    # nobody wades to the gates
    dry = shapely.union_all(fronts).intersection(streets.water_area())
    paved = shapely.union_all([dry, *(m.paved for m in made if m.paved is not None)])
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
    under = metro_street.holes()
    obstacles = [*(g for g, _ in [*collision, *theirs]), *polygons(under)]
    blocked = shapely.union_all([footprint, *obstacles, *kept_clear])
    walk_lines = walks.build_walks(roads, obstacles, layers["road"], [])
    walk_lines += [walk for m in made for walk in m.walks]
    edges = places.facades(solids, footprint, guide.street_lines(roads))

    in_the_way = [(shapely.Polygon(s["geom"].exterior), s["y0"], s["y1"] + 0.9) for s in solids]
    in_the_way += [(g, 0.0, h) for g, h in collision[len(ground_solids):] if h > WATER_HEIGHT]
    in_the_way += line.in_the_way
    in_the_way += [(slab, streets.DECK_UNDER, streets.DECK_TOP + 1.1) for slab in polygons(deck)]
    in_the_way += [(part, expressway.UNDER - 0.5, expressway.TOP + expressway.PARAPET) for part in polygons(flyover)]
    signs, stacked, facing = places.build_signs(edges, in_the_way, [sign for m in made for sign in m.signs])
    signs = [s for s in signs if window.contains(shapely.Point(s["x"], s["z"]))]
    print(f"{len(walk_lines)} walk lines, {len(signs)} signs, stacks on {stacked} of {facing} buildings")

    footprints = [(s["geom"], s["y1"]) for s in ground_solids] + made_solids + theirs
    write_atomic(area.dest / f"{NAME}-map.png", maps.minimap(layers, shapely.union(deck, flyover), footprints, halls))

    grid = WalkGrid(obstacles)
    marks = area.stations + sight_marks(grid)
    along = [np.asarray(r.line.coords) for r in roads if r.name in getattr(district, "WALK_ALONG", ())]
    route = area.route(marks, Footpath(obstacles, layers["road"], [*walk_lines, *along]))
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

    ground = streets.partition(layers, CHUNK, shapely.union(line.holes, under))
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
        "tracks": streets.tracks([*line.rails, *line.tracks], deck),
        "beyond": line.beyond,
        "monuments": [m.record for m in made if m.model],
        "shafts": [],
        "wells": [rings(well)[0] for well in line.wells],
        "canopy": [],
    }
    tiles = {tile_id(tile): tiling.tile_box(tile).bounds for tile in tiling.tiles()}
    record = {
        "district": {"id": district.ID, "code": district.CODE, "name": district.NAME, "nameJa": district.NAME_JA,
                     "box": BOUNDS, "route": route},
        "attribution": area.credit,
        "tiles": tiles,
        "landmarks": marks,
        "areas": guide.areas(),
        "streets": named,
        **props,
        "walks": walk_lines,
        "signs": signs,
        "boards": [board for m in (sights if line.told else made) for board in m.boards],
        **area.extra,
        "polygons": [[round(float(h), 1), *np.round(np.asarray(part.exterior.coords)[:-1], 1).ravel().tolist()]
                     for g, h in collision
                     for part in polygons(shapely.set_precision(g.simplify(0.35), 0.1), 0.05)],
    }
    lit = props["lamp"] + [v for x, z in under_lamps for v in (x, z, 0.0)] + metro_street.lamps()
    screens = [screen for m in made for screen in m.spec.get("screens", ())]
    write_atomic(area.dest / f"{NAME}-glow.png", maps.glow(lit, signs, screens, edges, empty, buildings.in_nightlife, []))
    write_json(area.dest / f"{NAME}.json", record)
    return city, {"signs": signs, "props": props, "walks": walk_lines, "streets": named}


def sight_marks(grid: WalkGrid) -> list[dict]:
    """The sights of the district, each seen from ground that one can walk to."""
    out = []
    for key, name, name_ja, target, stand, height in DISTRICTS[0].LANDMARKS:
        x, z = stand if grid.component(*stand) == grid.main else grid.nearest_main(*stand)
        if math.dist((x, z), stand) > 3:
            print(f"{key}: moved from {stand} to {x:.1f}, {z:.1f}")
        yaw = math.atan2(x - target[0], z - target[1])
        out.append({"id": key, "district": DISTRICTS[0].ID, "name": name, "nameJa": name_ja, "x": target[0], "z": target[1],
                    "height": height, "spawn": [round(float(x), 1), round(float(z), 1), round(yaw, 3)]})
    return out


def build(area: Area) -> None:
    """Writes the guide, the maps and the tiles' models."""
    city, guide_record = surroundings(area)
    parts = build_world.Parts()
    town = relief.Town(city, guide_record)
    for record in city["buildings"]:
        build_world.building(parts.chunk(*np.mean(record["r"][0], axis=0)), record, town)
    build_world.monuments(parts.chunk, city, -math.inf)
    build_world.build_ground(parts, city)
    build_world.build_rail(parts, city)
    draw_slab(parts.at(BOUNDS[2], BOUNDS[1], build_world.DECK), city["beyond"]["deck"])
    build_world.build_tracks(streets.tracks(city["beyond"]["tracks"], city["beyond"]["deck"]),
                             lambda x, z: parts.at(x, z, "rail_track"))
    build_world.build_viaduct(parts, city)
    parts.export(WORK / "tiles")
    for tile in tiling.tiles():
        source, target = WORK / "tiles" / f"{tiling.tile_name(tile)}.glb", area.dest / f"{tile_id(tile)}.glb"
        subprocess.run(["bun", "tools/compress.mjs", source, target], cwd=ROOT, check=True)
