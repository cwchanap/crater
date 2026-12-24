"""Turn the raw downloads into data/work/city.json (for Blender) and the non-mesh files of public/world/."""
import time

import numpy as np
import shapely

import buildings
import busy
import guide
import kerbs
import maps
import monuments
import places
import scatter
import station
import stores
import streets
import traffic
import walks
import tiling
from area import BOUNDS, CHUNK, OUT, TILE, WORK
from common import PARAPET_HEIGHT, PLAIN, polygons, rings, write_atomic, write_json
from grid import WalkGrid
from districts.shinjuku import GATE, PASSAGE, STATION_CUTS

SIMPLIFY = 0.3
PARAPET = 0.35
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
                    "f": s["floor"], "k": s["key"], "name": s["name"], "open": openings.get(s["key"], [])})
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
    in the rooms and the stairwells' parapets. The thin walls of the shops need centimetres, the rest decimetres."""
    notches = shapely.union_all([stores.notch(site) for site in sites])
    shapely.prepare(notches)
    rows = []
    for geom, height in collision:
        geom = geom.simplify(0.35)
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
    cut = shapely.union_all([PASSAGE, *STATION_CUTS])
    solids, hand = buildings.load_solids()
    roads = streets.vehicle_roads()
    road = streets.road_area(roads)
    network = traffic.build(roads, road)
    log(f"{len(solids)} solids, {len(roads)} road pieces, {len(network.lanes)} lanes")

    corridors = [(r.line, max(2.2, r.half - 0.6)) for r in roads if r.cls != "service"]
    corridors += [(line, 2.5) for _, line in streets.segments("road", ("pedestrian",))]
    solids = buildings.carve_streets(solids, corridors)
    rails = streets.rail_lines()
    deck = streets.deck_area(rails)
    solids = buildings.place_on_deck(solids, deck)
    solids = simplified(buildings.cut_passage(solids, shapely.union_all([cut, aprons, holes.buffer(0.5, join_style="mitre")])))
    solids = traffic.clear_lanes(solids, network)
    log(f"{len(solids)} solids after streets, deck and passage")

    cocoon, cocoon_plan = monuments.cocoon(hand["cocoon"])
    docomo, docomo_plan = monuments.docomo(hand["docomo"])
    shrine, torii, shrine_solids, shrine_eaves = monuments.shrine(hand["shrine"]["outline"])
    towers = [(cocoon_plan, cocoon["height"]), (docomo_plan, docomo["height"])]
    standing = towers + shrine_solids[:1]
    footprint = shapely.union(buildings.ground_union(solids), shapely.union_all([g for g, _ in standing]))

    layers = streets.ground_layers(road, deck, footprint, cut)
    paint = streets.markings(roads, layers["road"])
    gate = guide.ichibangai_gate(footprint)
    gate_blocks = monuments.gate_posts(gate, 1.0)
    keep_clear = shapely.union_all([cut, holes.buffer(1.0), aprons, *gate_blocks])
    pillars = streets.columns(deck, layers["road"], footprint, keep_clear)
    gyoen_gate, gyoen_solids = monuments.gyoen_gate(footprint)
    log(f"{len(paint)} markings, {len(pillars)} deck columns")


    ground_solids = [sol for sol in solids if sol["collide"]]
    collision = [(filled(sol["geom"]), sol["y1"]) for sol in ground_solids]
    collision += [(filled(g), h) for g, h in towers + shrine_solids + gyoen_solids]
    collision += [(monuments.box_at(x, z, 0.8), streets.DECK_UNDER) for x, z in pillars]
    collision += [(post, 7.0) for post in gate_blocks]
    collision += [(piece, WATER_HEIGHT) for pond in polygons(layers["water"], 1.0)
                  for piece in without_holes(pond.simplify(0.35))]
    # nobody walks or plants anything on a stairwell; its parapets are thin, and go into collision.json as they are
    fences = [(p, PARAPET_HEIGHT) for p in under.parapets]
    obstacles = [g for g, _ in collision + fences] + under.holes
    obstacle_union = shapely.union_all([footprint, *obstacles, shrine_eaves, holes.buffer(1.0, join_style="mitre"),
                                        aprons])

    walk_lines = walks.build_walks(roads, obstacles, layers["road"])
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
    log(f"{len(sites)} convenience stores")
    ground = streets.partition(layers, CHUNK, shapely.union_all([holes, *(stores.floor(s["frame"]) for s in sites)]))
    log("ground layers")
    # everything a sign could stick into: courtyards count as filled, as in collision.json; roofs may carry a parapet
    in_the_way = [(shapely.Polygon(s["geom"].exterior), s["y0"], s["y1"] + 0.9) for s in solids]
    in_the_way += [(g, 0.0, h) for g, h in collision[len(ground_solids):] if h > WATER_HEIGHT]
    in_the_way += [(hole, 0.0, FRAME_HEIGHT) for hole in under.holes]
    in_the_way += [(slab, streets.DECK_UNDER, streets.DECK_TOP + 1.1) for slab in polygons(deck)]
    # the gate's sign panel spans from post to post
    in_the_way.append((shapely.LineString([post.centroid for post in gate_blocks]).buffer(0.6), 5.5, 11.5))
    forecourts = [stores.forecourt(site) for site in sites]
    in_the_way += [(g, 0.0, stores.SIGN_Y + 1.0) for g in forecourts]
    fixed = gate_signs + places.station_boards(edges)
    fixed += [stores.sign(site) for site in sites]
    signs, stacked, facing = places.build_signs(edges, in_the_way, fixed, stores.place_ids(sites))
    log(f"{len(edges)} street-facing walls, {len(signs)} signs, stacks on {stacked} of {facing} buildings "
        "along the sign streets")

    marks = guide.landmarks(grid, layers["road"], gate)
    # a signal that faces the walker matters more than the view: for those only the ground right at each spawn stays clear
    ped_clear = shapely.union_all([obstacle_union, guide.view_clearance(marks, None, 1.5), *forecourts])
    obstacle_union = shapely.union_all([obstacle_union, guide.view_clearance(marks, gate), *forecourts])
    marks += guide.station_landmarks(under.sheets)
    walked = [shapely.LineString(np.reshape(w, (-1, 2))) for w in walk_lines]
    paths = shapely.union(layers["path"], shapely.union_all(shapely.buffer(walked, 0.6)))
    surfaces = shapely.union_all([layers["road"], layers["water"], layers["path"], cut])
    poles, pole_groups = scatter.signals(obstacle_union, roads, layers["road"], network.approaches)
    crossings = kerbs.crossings(network, walk_lines, layers["road"])
    boards = places.sign_plans(signs)
    ped_poles, ped_groups, ped_skipped = scatter.ped_signals(
        footprint, ped_clear, layers["road"], {"lanes": lanes, "groups": network.groups, "crossings": crossings}, walk_lines,
        streets.crosswalks(roads, layers["road"]), poles, boards)
    # everything else steers round their posts, and tree crowns round their heads
    ped_points = shapely.points(np.reshape(ped_poles, (-1, 3))[:, :2])
    ped_ground = shapely.union_all(shapely.buffer(ped_points, 0.8))
    heads = [(p.buffer(0.3), scatter.PED_LOW, scatter.PED_TOP) for p in ped_points]
    clear = shapely.union(obstacle_union, ped_ground)
    props = {
        "tree": scatter.trees(shapely.union(clear, deck), roads, surfaces, layers["park"], paths, in_the_way,
                              boards + heads),
        "lamp": scatter.lamps(clear, roads, layers["road"], streets.park_area(), layers["path"], walked),
        "vending": scatter.vending(clear, edges, layers["road"]),
        "signal": poles,
        "signal_ped": ped_poles,
    }
    log("props: " + ", ".join(f"{k} {len(v) // 3}" for k, v in props.items()))
    log(f"pedestrian signals: none at {ped_skipped} ends of crossings")

    world = {
        "bounds": {"minX": BOUNDS[0], "maxX": BOUNDS[2], "minZ": BOUNDS[1], "maxZ": BOUNDS[3]},
        "attribution": guide.ATTRIBUTION,
        "tiles": {"size": TILE, "names": [tiling.tile_name(tile) for tile in tiling.tiles()]},
        "districts": guide.districts(),
        "landmarks": marks,
        "streets": streets.street_names(roads),
        "areas": guide.areas(),
        "signs": signs,
        "props": props,
        "stores": stores.record(sites),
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
        "tracks": streets.tracks(rails, deck),
        "cocoon": cocoon,
        "docomo": docomo,
        "gate": gate,
        "torii": torii,
        "shrine": shrine,
        "gyoen_gate": gyoen_gate,
    })
    write_json(OUT / "collision.json", {"polygons": collision_rows(collision, fences, sites)})
    write_json(OUT / "world.json", world)
    write_atomic(OUT / "glow.png", maps.glow(props["lamp"], signs, edges, layers["concourse"], buildings.in_nightlife, sites))
    footprints = [(sol["geom"], sol["y1"]) for sol in ground_solids] + standing
    write_atomic(OUT / "minimap.png", maps.minimap(layers, deck, footprints))
    log("done")


if __name__ == "__main__":
    START = time.monotonic()
    main()
