"""Turn the raw downloads into data/work/city.json (for Blender) and the non-mesh files of public/world/."""
import time

import numpy as np
import shapely

import bikes
import buildings
import busy
import expressway
import forest
import guide
import handmade
import kerbs
import maps
import metro_street
import monuments
import places
import railway
import railway_clear
import scatter
import scramble
import station
import stores
import streets
import traffic
import walks
import tiling
from area import BOUNDS, OUT, TILE, WORK
from common import PARAPET_HEIGHT, PLAIN, polygons, rings, write_atomic, write_json
from grid import WalkGrid
from districts import district_modules
from districts.shinjuku import GATE, PASSAGE, STATION_CUTS

SIMPLIFY = 0.3
PARAPET = 0.35
# m: what else a footprint may lose with its corners in collision.json
COARSE = 0.35
# collision height of pond water: stops people, but not the camera
WATER_HEIGHT = 0.1
# of the frame over a stairwell's entrance
FRAME_HEIGHT = 3.2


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


def building_records(solids: list[dict], sites: list[dict]) -> list[dict]:
    openings = {}
    for site in sites:
        openings.setdefault(site["key"], []).append(stores.opening(site))
    out = []
    for s in solids:
        tall = s["y1"] - s["y0"]
        roofed = 6.0 <= tall < 140 and s["geom"].area > 30 and s["style"] != PLAIN
        out.append({"r": rings(s["geom"]), "i": parapet_ring(s["geom"]) if roofed else None,
                    "y0": round(s["y0"], 2), "y1": round(s["y1"], 2), "s": s["style"], "t": s["tint"],
                    "f": s["floor"], "k": s.get("look", s["key"]), "name": s["name"], "open": openings.get(s["key"], [])})
    return out


def filled(geom):
    """A building without its courtyards: collision.json lists outer rings only, so nobody and nothing gets in."""
    return shapely.Polygon(geom.exterior)


def without_holes(geom) -> list:
    """A polygon cut into pieces that have no holes, because collision.json lists outer rings only."""
    if not geom.interiors:
        return [geom]
    x = shapely.Polygon(geom.interiors[0]).representative_point().x
    x0, z0, x1, z1 = geom.bounds
    halves = (shapely.box(x0, z0, x, z1), shapely.box(x, z0, x1, z1))
    return [piece for half in halves for part in polygons(geom.intersection(half), 1.0) for piece in without_holes(part)]


def collision_rows(collision: list, fences: list, sites: list[dict]) -> list[list]:
    """collision.json's polygons: the footprints, simplified, with the shops' rooms cut out of them, then what stands
    in the rooms and the stairwells' parapets. Thin walls and posts need centimetres, the rest decimetres."""
    notches = shapely.union_all([stores.notch(site) for site in sites])
    shapely.prepare(notches)
    rows = []
    for geom, height in collision:
        if geom.buffer(-COARSE).is_empty and not notches.intersects(geom):
            # a post or a wall would go with its corners
            rows.append((geom, height, 2))
            continue
        geom = geom.simplify(COARSE)
        if notches.intersects(geom):
            # snapped to the centimetres that are written, so that rounding cannot make a ring touch itself
            left = shapely.set_precision(geom.difference(notches), 0.01)
            rows += [(piece, height, 2) for part in polygons(left, 0.1) for piece in without_holes(part)]
        else:
            # this too, unlike rounding the vertices, leaves every ring valid
            rows += [(part, height, 1) for part in polygons(shapely.set_precision(geom, 0.1), 0.05)]
    rows += [(geom, height, 1) for geom, height in fences]
    rows += [(geom, height, 2) for site in sites for geom, height in stores.footprints(site)]
    return [[round(float(h), d), *np.round(np.asarray(g.exterior.coords)[:-1], d).ravel().tolist()]
            for g, h, d in rows]


def main() -> None:
    under = station.build()
    station.write(under)
    log(f"station: {len(under.sheets)} sheets, {len(under.exits)} ways out")
    holes = shapely.union_all(under.holes)
    aprons = shapely.union_all(under.aprons)
    line = railway.plan()
    cut = shapely.union_all([PASSAGE, *STATION_CUTS, line.halls])
    solids, hand = buildings.load_solids()
    roads = streets.vehicle_roads()
    road = streets.road_area(roads).difference(metro_street.closed())
    scrambles = scramble.scrambles(road)
    network = traffic.build(roads, road, scrambles)
    log(f"{len(solids)} solids, {len(roads)} road pieces, {len(network.lanes)} lanes")

    corridors = [(r.line, max(2.2, r.half - 0.6)) for r in roads if r.cls != "service"]
    corridors += [(line, 2.5) for _, line in streets.segments("road", ("pedestrian",))]
    solids = buildings.carve_streets(solids, corridors)
    rails = streets.rail_lines()
    # the rail deck carries the platforms and entrances of the Yamanote Line too
    deck = shapely.union(streets.deck_area(rails), line.deck)
    solids = buildings.place_on_deck(solids, deck)
    highways = expressway.centre_lines()
    flyover = expressway.deck(highways)
    solids = expressway.cut_under(solids, flyover)
    solids = simplified(buildings.cut_passage(solids, shapely.union_all([cut, aprons, holes.buffer(0.5, join_style="mitre")])))
    solids = traffic.clear_lanes(solids, network)
    solids, lifted = railway_clear.clear(solids, line.envelope)
    log(f"{len(solids)} solids after streets, deck and passage, {len(lifted)} lifted over the railway")
    site = handmade.Site(solids, roads, deck, shapely.union_all([cut, aprons, holes]))
    made = [m for module in district_modules("monuments") for m in module.plan(site)]
    made += metro_street.plan() + line.monuments + railway.solid_ground(line, site) + railway.structures(line, lifted, deck)
    write_json(OUT / "railway.json", line.data)
    solids = handmade.make_way(solids, made)
    made_solids = [solid for m in made for solid in m.solids]

    cocoon, cocoon_plan = monuments.cocoon(hand["cocoon"])
    docomo, docomo_plan = monuments.docomo(hand["docomo"])
    shrine, torii, shrine_solids, shrine_eaves = monuments.shrine(hand["shrine"]["outline"])
    towers = [(cocoon_plan, cocoon["height"]), (docomo_plan, docomo["height"])]
    standing = towers + shrine_solids[:1] + made_solids
    footprint = shapely.union(buildings.ground_union(solids), shapely.union_all([g for g, _ in standing]))

    paved = shapely.union_all([m.paved for m in made if m.paved is not None])
    forests = forest.closed_forests()
    grounds = forest.shrine_grounds(forests)
    # the ground of the railway's entrances is lit at night, as the concourses are
    layers = streets.ground_layers(road, deck, footprint, cut, paved, grounds)
    paint = streets.markings(roads, layers["road"], scrambles) + scramble.zebras(scrambles, layers["road"])
    gate = guide.ichibangai_gate(footprint)
    gate_blocks = monuments.gate_posts(gate, 1.0)
    keep_clear = shapely.union_all([cut, holes.buffer(1.0), aprons, *gate_blocks])
    kept_clear = [m.clear for m in made if m.clear is not None]
    pillars = streets.columns(deck, layers["road"], footprint, shapely.union_all([keep_clear, *kept_clear]))
    gyoen_gate, gyoen_solids = monuments.gyoen_gate(footprint)
    log(f"{len(paint)} markings, {len(pillars)} deck columns")

    paint += scramble.stop_lines(network.scrambles, network.lanes)
    taken = expressway.occupied(flyover, roads, scrambles, network.lanes, footprint, deck, [keep_clear, *kept_clear])
    legs, beams = expressway.piers(highways, flyover, taken)
    under_lamps = expressway.lamps(highways)
    log(f"expressways: {flyover.area:.0f} m2 of deck, {len(legs)} pillars, {len(under_lamps)} lamps")

    ways = forest.paths_through(forests)
    # what else the treetops, and the trunks in front of them, keep clear of
    others = [deck, flyover, layers["road"], layers["water"], paved, *kept_clear]
    wood = forest.canopy(forests, ways, footprint, [area.buffer(4) for area in others])
    # the crowns at a platform's height would be in the faces of those on it
    wood_trees = forest.edge_trees(wood, ways, footprint,
                                   [*(area.buffer(1) for area in others), line.envelope.buffer(4.5)])
    log(f"closed forests: {sum(w.area for w in wood) / 1e4:.1f} ha of canopy, {len(wood_trees) // 3} trees along it")

    ground_solids = [sol for sol in solids if sol["collide"]]
    collision = [(filled(sol["geom"]), sol["y1"]) for sol in ground_solids]
    collision += [(filled(g), h) for g, h in towers + shrine_solids + gyoen_solids + made_solids]
    collision += [(monuments.box_at(x, z, 0.8), streets.DECK_UNDER) for x, z in pillars]
    collision += [(shapely.Point(x, z).buffer(r, quad_segs=2), expressway.UNDER) for x, z, r in legs]
    collision += [(post, 7.0) for post in gate_blocks]
    collision += [(piece, forest.HEIGHT) for w in wood for piece in without_holes(w.simplify(COARSE))]
    collision += [(piece, WATER_HEIGHT) for pond in polygons(layers["water"], 1.0)
                  for piece in without_holes(pond.simplify(COARSE))]
    # nobody walks or plants anything on a stairwell; its parapets are thin, and go into collision.json as they are
    fences = [(p, PARAPET_HEIGHT) for p in under.parapets]
    obstacles = [g for g, _ in collision + fences] + under.holes + polygons(metro_street.holes())
    obstacle_union = shapely.union_all([footprint, *obstacles, shrine_eaves, holes.buffer(1.0, join_style="mitre"),
                                        aprons, *kept_clear])

    walk_lines = walks.build_walks(roads, obstacles, layers["road"], scrambles)
    walk_lines += scramble.walk_lines(scrambles, walk_lines, obstacles, layers["road"])
    walk_lines += [line for m in made for line in m.walks]
    log(f"{len(walk_lines)} walk lines")
    lanes = traffic.records(network)
    log(f"{len(lanes)} lanes, {len(network.groups)} light groups; one-way road no car can use: "
        + ", ".join(f"{name or cls} {length:.0f} m" for name, cls, length in network.pruned()))
    street_lines = guide.street_lines(roads)
    edges = places.facades(solids, footprint, street_lines)
    gate_signs = []
    gate_sign = {"t": GATE["sign"], **gate["board"], "v": 0, "c": 7}
    for k in (1, -1):  # readable from both sides of the gate
        nx, nz = -gate["ux"] * k, -gate["uz"] * k
        gate_signs.append({**gate_sign, "x": round(gate["x"] + nx * 0.36, 2), "z": round(gate["z"] + nz * 0.36, 2),
                           "nx": nx, "nz": nz})
    # walkable ground, for the landmarks and the shops' doors
    grid = WalkGrid(obstacles)
    towers_and_halls = [g for g, _ in standing]
    sites = stores.pick(edges, solids, towers_and_halls, obstacles + [aprons], grid)
    log("stores: " + ", ".join(f"{sum(s['kind'] is kind for s in sites)} {kind.id}" for kind in stores.KINDS.values()))
    ground = streets.partition(layers, shapely.union_all([holes, metro_street.holes(), *(stores.floor(s) for s in sites)]))
    log("ground layers")
    # everything a sign could stick into: courtyards count as filled, as in collision.json; roofs may carry a parapet
    in_the_way = [(shapely.Polygon(s["geom"].exterior), s["y0"], s["y1"] + 0.9) for s in solids]
    in_the_way += [(g, 0.0, h) for g, h in collision[len(ground_solids):] if h > WATER_HEIGHT]
    in_the_way += [(hole, 0.0, FRAME_HEIGHT) for hole in under.holes]
    in_the_way += [(part, streets.RAIL_TOP, railway_clear.CLEAR) for part in polygons(line.envelope)]
    in_the_way += [(part, 0.0, streets.DECK_UNDER) for part in polygons(line.halls)]
    in_the_way += [(slab, streets.DECK_UNDER, streets.DECK_TOP + 1.1) for slab in polygons(deck)]
    in_the_way += [(part, expressway.UNDER - 0.5, expressway.TOP + expressway.PARAPET) for part in polygons(flyover)]
    # the gate's sign panel spans from post to post
    in_the_way.append((shapely.LineString([post.centroid for post in gate_blocks]).buffer(0.6), 5.5, 11.5))
    forecourts = [stores.forecourt(site) for site in sites]
    in_the_way += [(g, 0.0, site["kind"].clear) for g, site in zip(forecourts, sites)]
    fixed = gate_signs + [sign for m in made for sign in m.signs] + places.station_boards(edges)
    fixed += [stores.sign(site) for site in sites]
    signs, stacked, facing = places.build_signs(edges, in_the_way, fixed, stores.place_ids(sites))
    log(f"{len(edges)} street-facing walls, {len(signs)} signs, stacks on {stacked} of {facing} buildings "
        "along the sign streets")

    marks = guide.landmarks(grid, layers["road"], gate)
    # a signal that faces the walker matters more than the view: for those only the ground right at each spawn stays clear
    ped_clear = shapely.union_all([obstacle_union, guide.view_clearance(marks, None, 1.5), *forecourts])
    obstacle_union = shapely.union_all([obstacle_union, guide.view_clearance(marks, gate), *forecourts])
    marks += guide.station_landmarks(under.sheets)
    park = layers["park"]
    paved_ground = shapely.union(layers["path"], layers["gravel"])
    walked = [shapely.LineString(np.reshape(w, (-1, 2))) for w in walk_lines]
    paths = shapely.union(paved_ground, shapely.union_all(shapely.buffer(walked, 0.6)))
    surfaces = shapely.union_all([layers["road"], layers["water"], paved_ground, cut])
    corner_poles = scramble.corners(scrambles, [(a, b, axis) for _, (a, b, _, axis) in network.scrambles])
    poles, pole_groups = scatter.signals(obstacle_union, roads, layers["road"], network.approaches, corner_poles)
    crossings = kerbs.crossings(network, walk_lines, layers["road"])
    boards = places.sign_plans(signs)
    # at a scramble the posts stand beside the zebras, not where everybody steps off them
    ped_clear = shapely.union_all([ped_clear, *scramble.painted(scrambles, beyond=4.0)])
    ped_poles, ped_groups, ped_skipped = scatter.ped_signals(
        footprint, ped_clear, layers["road"], {"lanes": lanes, "groups": network.groups, "crossings": crossings}, walk_lines,
        streets.crosswalks(roads, layers["road"], scrambles), poles, boards)
    # everything else steers round their posts, and tree crowns round their heads
    ped_points = shapely.points(np.reshape(ped_poles, (-1, 3))[:, :2])
    ped_ground = shapely.union_all(shapely.buffer(ped_points, 0.8))
    heads = [(p.buffer(0.3), scatter.PED_LOW, scatter.PED_TOP) for p in ped_points]
    clear = shapely.union(obstacle_union, ped_ground)
    # the rental bikes stand beside the pavement, out of everybody's way
    pole_ground = shapely.buffer(shapely.points(np.reshape(poles, (-1, 3))[:, :2]), 0.6)
    in_use = shapely.union_all([clear, surfaces, deck, *pole_ground, *shapely.buffer(walked, 0.7)])
    stations, homeless = bikes.pick(edges, street_lines, in_use, grid)
    log(f"{len(stations)} bike stations; no room for {len(homeless)}: {', '.join(homeless)}")
    collision += [(bikes.outline(s["frame"], s["docks"]), bikes.HEIGHT) for s in stations]
    clear = shapely.union_all([clear, *(bikes.room(s["frame"], s["docks"]) for s in stations)])
    shaded = shapely.union(clear, flyover)  # nothing grows, and no lamp stands, up into a deck
    # the parks whole, with their paths; the shrine's approaches are gaps in the green that is mapped there
    parks = shapely.union(streets.park_area(), grounds)
    props = {
        "tree": scatter.trees(shapely.union(shaded, deck), roads, surfaces, park.difference(forests), paths, in_the_way,
                              boards + heads) + wood_trees,
        "lamp": scatter.lamps(shaded, roads, layers["road"], parks, paved_ground, walked),
        "vending": scatter.vending(clear, edges, layers["road"]),
        "signal": poles,
        "signal_ped": ped_poles,
    }
    log("props: " + ", ".join(f"{k} {len(v) // 3}" for k, v in props.items()))
    log(f"pedestrian signals: none at {ped_skipped} ends of crossings")

    world = {
        "bounds": {"minX": BOUNDS[0], "maxX": BOUNDS[2], "minZ": BOUNDS[1], "maxZ": BOUNDS[3]},
        "attribution": guide.ATTRIBUTION,
        "tiles": {"size": TILE, "names": tiling.tiles()},
        "districts": guide.districts(),
        "landmarks": marks,
        "streets": streets.street_names(roads),
        "areas": guide.areas(),
        "signs": signs,
        "boards": [board for m in made for board in m.boards],
        "props": props,
        "stores": stores.record(sites),
        "bikes": bikes.record(stations),
        "walks": walk_lines,
        "busy": busy.busy(walk_lines, signs, edges),
        "traffic": {"lanes": lanes, "groups": network.groups, "signals": pole_groups, "pedSignals": ped_groups,
                    "crossings": crossings},
    }

    write_json(WORK / "city.json", {
        "buildings": building_records(solids, sites),
        "layers": {name: [rings(face) for face in faces] for name, faces in ground.items()},
        "kerbs": [ring for poly in polygons(shapely.union_all(ground["road"], grid_size=streets.GRID))
                  for ring in rings(poly)],
        "markings": paint,
        "deck": [{"r": rings(p), "i": parapet_ring(p)} for p in polygons(deck)],
        "columns": pillars,
        "viaduct": {"decks": [{"r": rings(p), "i": parapet_ring(p)} for p in polygons(flyover)],
                    "legs": legs, "beams": beams, "lamps": under_lamps},
        "tracks": streets.tracks(rails, deck),
        "cocoon": cocoon,
        "docomo": docomo,
        "gate": gate,
        "torii": torii,
        "shrine": shrine,
        "gyoen_gate": gyoen_gate,
        "monuments": [m.record for m in made if m.model],
        "wells": [rings(well)[0] for well in line.wells],
        "canopy": [rings(w) for w in wood],
    })
    write_json(OUT / "collision.json", {"polygons": collision_rows(collision, fences, sites)})
    write_json(OUT / "world.json", world)
    screens = [screen for m in made for screen in m.spec.get("screens", ())]
    lit = props["lamp"] + [v for x, z in under_lamps for v in (x, z, 0.0)] + metro_street.lamps()
    write_atomic(OUT / "glow.png", maps.glow(lit, signs, screens, edges, layers["concourse"], buildings.in_nightlife, sites))
    footprints = [(sol["geom"], sol["y1"]) for sol in ground_solids] + standing
    floors = shapely.union_all([m.floor for m in made if m.floor is not None])
    write_atomic(OUT / "minimap.png", maps.minimap(layers, shapely.union(deck, flyover), footprints, floors))
    log("done")


if __name__ == "__main__":
    START = time.monotonic()
    main()
