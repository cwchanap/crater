"""One mapped part of Tokyo beside the western city, for the game and for Blender: streets, pavements, buildings and shop
signs from the map as in the west, the sights made by hand, and the game's railway as it runs through the area.

Whoever builds one (ueno.py, haneda.py) says what its railway is and which way its walk goes.
"""
import json
import math
import subprocess
from collections.abc import Callable
from dataclasses import KW_ONLY, dataclass, field
from pathlib import Path

import numpy as np
import shapely

import build_world
import buildings
import canopy
import expressway
import forest
import guide
import handmade
import maps
import metro_street
import places
import precincts
import relief
import scatter
import skyways
import streets
import tiling
import walks
from area import BOUNDS, NAME, ROOT, WORK
from common import bounds_box, polygons, rings, write_atomic, write_json
from districts import DISTRICTS, district_modules
from footpath import Footpath
from grid import WalkGrid
from monuments import box_at
from prepare import WATER_HEIGHT, building_records, filled, parapet_ring, simplified, without_holes
from shinagawa_rail import draw_slab

# the ground before a row of ticket gates that is kept free
APPROACH = 11.0
# m over the underside of a roof that signs keep out of
ROOF_ROOM = 1.6
# m to each side of the walking route without trees or lamps
CLEAR_WAY = 1.2
# m: a tree under a way that is lower than this would grow through it
TREETOPS = 14.0
# m along the streets that a court of gravel leaves to the pavement, and from the wall of a closed estate to its trees
PAVEMENT, BEHIND_THE_WALL = 2.6, 3.0
# m to each side of a line that people follow in a precinct without graves
AISLE = 1.2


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
    _: KW_ONLY
    # the guides of the tiles beside it that others have built: what reaches over from there is drawn there
    neighbours: list[Path] = field(default_factory=list)
    extra: dict = field(default_factory=dict)  # what else the guide says
    # points on ground that no street joins to the rest, but some other way does
    shores: list = field(default_factory=list)


def tile_id(tile: str) -> str:
    return f"{NAME}_{tile}"


def across_the_seams(neighbours: list[Path], window) -> list[tuple]:
    """What stands in this area of the neighbours' own buildings, with its height."""
    solid = [(shapely.Polygon(np.reshape(ring, (-1, 2))).buffer(0), height) for guide_path in neighbours
             for height, *ring in json.loads(guide_path.read_bytes())["polygons"]]
    return [(part, height) for geom, height in solid if geom.intersects(window)
            for part in polygons(geom.intersection(window), 1.0)]


def outlines(solids: list) -> list:
    """What one bumps into as the game has it, from (ground, height): [height, x, z, x, z, ...] with fewer corners, to 0.1 m."""
    # a post would lose half of itself with one of its corners
    simple = [(ground if ground.area < 1.0 else ground.simplify(0.35), height) for ground, height in solids]
    return [[round(float(height), 1), *np.round(np.asarray(part.exterior.coords)[:-1], 1).ravel().tolist()]
            for ground, height in simple for part in polygons(shapely.set_precision(ground, 0.1), 0.05)]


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
    # of a house on a seam both sides have what lies on their own
    solids = buildings.carve_streets([s for s in solids if window.intersects(s["geom"])], corridors)
    # an alley and a lane have bars too, but take nothing away from what stands at them
    lanes = [(r.line, r.half) for r in roads if r.cls == "service"]
    lanes += [(shape, 1.3) for _, shape in streets.segments("road", ("footway", "path"))]
    # a house on a seam keeps the look that both sides give it, as neither knows all the ways around it
    buildings.close_bars([s for s in solids if window.contains(s["geom"])], corridors + lanes, streets.park_area())
    over_the_seam = shapely.union_all([s["geom"] for s in solids if not window.contains(s["geom"])]).difference(window)
    solids = [{**s, "geom": part} for s in solids for part in polygons(s["geom"].intersection(window), 6.0)]
    theirs = across_the_seams(area.neighbours, window)
    their_side = shapely.union_all([g for g, _ in theirs])
    solids = [s for s in solids if s["geom"].intersection(their_side).area < 0.5 * s["geom"].area]
    # a cut turns the whole outline round, and the windows with it: only what reaches over there
    solids = [{**s, "geom": part} for s in solids for part in
              (polygons(s["geom"].difference(their_side), 6.0) if s["geom"].intersects(their_side) else [s["geom"]])]
    solids = skyways.make_way(expressway.cut_under(buildings.place_on_deck(solids, deck), flyover))
    solids = simplified(buildings.cut_passage(solids, open_ground))
    solids, own = line.fit(solids, deck, road, open_ground)
    site = handmade.Site(solids, roads, deck, open_ground)
    sights = [m for module in district_modules("monuments") for m in module.plan(site)] + metro_street.plan(window)
    solids = handmade.make_way(solids, sights)
    holy = precincts.plan(handmade.Site(solids, roads, deck, open_ground))
    solids = handmade.make_way(solids, holy)
    sights += holy
    made = own + sights
    made_solids = [solid for m in made for solid in m.solids]
    footprint = shapely.union(buildings.ground_union(solids), shapely.union_all([their_side, *(g for g, _ in made_solids)]))
    print(f"{len(solids)} solids, {len(own)} models of the railway, {len(sights)} sights")

    # nobody wades to the gates
    dry = shapely.union_all(fronts).intersection(streets.water_area())
    paved = shapely.union_all([dry, *(m.paved for m in made if m.paved is not None)])
    empty = shapely.Polygon()
    gravel = shapely.union_all([streets.beaches(), precincts.bare_ground(), *(m.gravel for m in made if m.gravel is not None)])
    gravel = gravel.difference(shapely.union(road.buffer(PAVEMENT), paved))
    layers = streets.ground_layers(road, empty, footprint, halls, shapely.union(paved, gravel), gravel)
    lawns = shapely.union_all([m.lawn for m in made if m.lawn is not None])
    if not lawns.is_empty:
        layers = {name: shapely.union(ground, lawns) if name == "park" else ground.difference(lawns) for name, ground in layers.items()}
    paint = streets.markings(roads, layers["road"], [])
    kept_clear = [m.clear for m in made if m.clear is not None]
    keep_clear = shapely.union_all([open_ground, *kept_clear])
    pillars = streets.columns(deck, layers["road"], footprint, keep_clear)
    taken = expressway.occupied(flyover, roads, [], [], footprint, deck, [keep_clear])
    # the other ways up in the air (skyways.py) run under the expressway and over it, on piers of their own
    air = skyways.decks()
    lowest = shapely.union_all([part for part, under, _ in air if under < expressway.UNDER])
    legs, beams = expressway.piers(highways, flyover, shapely.union(taken, lowest))
    pillars_there = shapely.union_all([shapely.Point(x, z).buffer(r + 0.5, quad_segs=2) for x, z, r in legs])
    raised = skyways.models(shapely.union(taken, pillars_there), flyover, solids)
    made += raised
    raised_solids = [solid for m in raised for solid in m.solids]
    under_lamps = expressway.lamps(highways)
    stands = shapely.MultiPoint([stand for *_, stand, _ in district.LANDMARKS]).buffer(3.0)
    followed = shapely.union_all([shapely.LineString(np.reshape(walk, (-1, 2))).buffer(AISLE) for m in made for walk in m.walks])
    keep_off = [stands, followed, *kept_clear, layers["water"], *(solid for solid, _ in raised_solids)]
    graves = precincts.graves(footprint, layers["road"], keep_off)
    made += graves
    raised_solids += [solid for m in graves for solid in m.solids]

    forests = shapely.union(forest.closed_forests(), streets.estates().buffer(-BEHIND_THE_WALL))
    ways = forest.paths_through(forests)
    # what else the treetops, and the trunks in front of them, keep clear of
    low_ways = shapely.union_all([flyover, *(part for part, under, _ in air if under < TREETOPS)])
    others = [deck, low_ways, layers["road"], layers["water"], paved, *kept_clear]
    # nobody walks inside the wall of an estate, but its trees do stand there
    houses = shapely.union(footprint.difference(streets.estates()), buildings.ground_union(solids))
    wood = forest.canopy(forests, ways, houses, [area.buffer(4) for area in others])
    wood_trees = forest.edge_trees(wood, ways, houses, [area.buffer(1) for area in others])

    ground_solids = [s for s in solids if s["collide"]]
    collision = [(filled(s["geom"]), s["y1"]) for s in ground_solids]
    collision += [(filled(g), h) for g, h in [*made_solids, *raised_solids]]
    collision += [(box_at(x, z, 0.8), streets.DECK_UNDER) for x, z in pillars]
    collision += [(shapely.Point(x, z).buffer(r, quad_segs=2), expressway.UNDER) for x, z, r in legs]
    collision += [(piece, forest.HEIGHT) for w in wood for piece in without_holes(w.simplify(0.35))]
    water = [piece for pond in polygons(layers["water"], 1.0) for piece in without_holes(pond.simplify(0.35))]
    collision += [(piece, WATER_HEIGHT) for piece in water]
    under = metro_street.holes(window)
    obstacles = [*(g for g, _ in [*collision, *theirs]), *polygons(under)]
    blocked = shapely.union_all([footprint, *obstacles, *kept_clear])
    walk_lines = walks.build_walks(roads, obstacles, layers["road"], [])
    # A shrine approach can reach the bank. Leave room for the rounded shoreline in the collision guide.
    shore = shapely.STRtree(water)
    walk_lines += [walk for m in made for walk in m.walks
                   if not shore.query(shapely.LineString(np.reshape(walk, (-1, 2))), "dwithin", distance=0.5).size]
    edges = places.facades(solids, shapely.union(footprint, over_the_seam), guide.street_lines(roads))

    in_the_way = [(shapely.Polygon(s["geom"].exterior), s["y0"], s["y1"] + 0.9) for s in solids]
    in_the_way += [(g, 0.0, h) for g, h in collision[len(ground_solids):] if h > WATER_HEIGHT]
    in_the_way += line.in_the_way
    in_the_way += [(g, y - 0.4, y + ROOF_ROOM) for m in sights for g, y in m.roofs]
    in_the_way += [(slab, streets.DECK_UNDER, streets.DECK_TOP + 1.1) for slab in polygons(deck)]
    in_the_way += [(part, expressway.UNDER - 0.5, expressway.TOP + expressway.PARAPET) for part in polygons(flyover)]
    in_the_way += air
    signs, stacked, facing = places.build_signs(edges, in_the_way, [sign for m in made for sign in m.signs])
    signs = [s for s in signs if window.contains(shapely.Point(s["x"], s["z"]))]
    print(f"{len(walk_lines)} walk lines, {len(signs)} signs, stacks on {stacked} of {facing} buildings")

    footprints = [(s["geom"], s["y1"]) for s in ground_solids] + made_solids + theirs
    overhead = shapely.union_all([deck, flyover, *(part for part, _, _ in air), *(m.overhead for m in made if m.overhead is not None)])
    write_atomic(area.dest / f"{NAME}-map.png", maps.minimap(layers, overhead.intersection(window), footprints, halls))

    grid = WalkGrid(obstacles)
    marks = area.stations + sight_marks(grid, area.shores)
    along = [np.asarray(r.line.coords) for r in roads if r.name in getattr(district, "WALK_ALONG", ())]
    route = area.route(marks, Footpath(obstacles, layers["road"], [*walk_lines, *along], streets.lanes(roads)))
    view = shapely.union(blocked, guide.view_clearance(marks))
    yellow_line = shapely.LineString(np.reshape(route["points"], (-1, 2)))
    shaded = shapely.union_all([view, low_ways, yellow_line.buffer(CLEAR_WAY)])
    walked = [shapely.LineString(np.reshape(w, (-1, 2))) for w in walk_lines]
    surfaces = shapely.union_all([layers["road"], layers["water"], layers["path"], halls])
    paths = shapely.union(layers["path"], shapely.union_all(shapely.buffer(walked, 0.6)))
    ginkgos = [tree for m in sights for tree in m.ginkgos]
    planted = shapely.union_all([shapely.Point(x, z).buffer(scatter.CROWN * scale) for x, z, scale in ginkgos])
    props = {
        "tree": scatter.trees(shapely.union_all([shaded, deck, planted]), roads, surfaces, layers["park"].difference(forests), paths,
                              in_the_way, places.sign_plans(signs)) + wood_trees,
        "lamp": scatter.lamps(shaded, roads, layers["road"], streets.park_area(), layers["path"], walked),
        **({"ginkgo": [v for tree in ginkgos for v in tree]} if ginkgos else {}),
    }
    named = streets.street_names(roads)
    print("props: " + ", ".join(f"{k} {len(v) // 3}" for k, v in props.items()))

    ground = streets.partition(layers, shapely.union_all([line.holes, under, lawns]) if not lawns.is_empty else shapely.union(line.holes, under))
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
        "canopy": [rings(w) for w in wood],
    }
    tiles = {tile_id(tile): tiling.tile_box(tile).bounds for tile in tiling.tiles()}
    roofs = [[y, *np.ravel(rings(shape)[0]).tolist()] for m in sights for shape, y in m.roofs]
    record = {
        "district": {"id": district.ID, "code": district.CODE, "name": district.NAME, "nameJa": district.NAME_JA,
                     "box": BOUNDS, "route": route, **({"bay": district.BAY} if hasattr(district, "BAY") else {})},
        "attribution": area.credit,
        "tiles": tiles,
        "landmarks": marks,
        "areas": guide.areas(),
        "streets": named,
        **props,
        "walks": walk_lines,
        "signs": signs,
        "boards": [board for m in (sights if line.told else made) for board in m.boards],
        **({"roofs": roofs} if roofs else {}),
        **area.extra,
        "polygons": outlines(collision),
    }
    under_lamps = [*under_lamps, *(lamp for m in sights for lamp in m.lamps)]
    lit = props["lamp"] + [v for x, z in under_lamps for v in (x, z, 0.0)] + metro_street.lamps(window)
    screens = [screen for m in made for screen in m.spec.get("screens", ())]
    write_atomic(area.dest / f"{NAME}-glow.png", maps.glow(lit, signs, screens, edges, empty, buildings.in_nightlife, []))
    write_json(area.dest / f"{NAME}.json", record)
    return city, {"signs": signs, "props": props, "walks": walk_lines, "streets": named}


def sight_marks(grid: WalkGrid, shores: list) -> list[dict]:
    """The sights of the district, each seen from ground that one can walk to."""
    out, home = [], tuple(grid.component(*p) for p in shores)
    if -1 in home:
        raise ValueError("something stands on one of the points where one comes ashore")
    for key, name, name_ja, target, stand, height in DISTRICTS[0].LANDMARKS:
        x, z = stand if grid.component(*stand) in (grid.main, *home) else grid.nearest_main(*stand, home)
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
    beyond = city["beyond"]
    if not beyond["deck"].is_empty:
        draw_slab(parts.at(*beyond["deck"].centroid.coords[0], build_world.DECK), beyond["deck"])
        build_world.build_tracks(streets.tracks(beyond["tracks"], beyond["deck"]), lambda x, z: parts.at(x, z, "rail_track"))
    build_world.build_viaduct(parts, city)
    for outline in city["canopy"]:
        canopy.build(lambda x, z: parts.at(x, z, "canopy"), outline)
    parts.export(WORK / "tiles")
    for tile in tiling.tiles():
        source, target = WORK / "tiles" / f"{tile}.glb", area.dest / f"{tile_id(tile)}.glb"
        subprocess.run(["bun", "tools/compress.mjs", source, target], cwd=ROOT, check=True)
