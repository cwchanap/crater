"""Footprints of the sights whose silhouette is lost in the flat-roof survey."""
import numpy as np
import shapely as sh

from area import NAME
from districts.wards import LANDMARKS
from handmade import Monument, Site, beside, rectangle
from monuments_shibuya import board, outline, standing_at
from precincts import hall, name_post, torii

# Museums, theatres and civic buildings that share a block with ordinary shops and offices.
ENTRANCES = {
    "liberty_tower", "hitotsubashi", "momat", "asakura", "geidai", "horyuji", "ichiyo", "crafts", "stationery",
    "bags", "meijiza", "button", "chuo_hall", "ishikawajima", "tsukuda", "basho", "edo_museum", "mot",
    "air_raids", "sunamachi_culture", "sunamo", "gas_museum", "water_science", "small_worlds", "daigo", "wood",
    "kameido_station", "kokusai", "urban_dock", "toyosu_market", "planets", "tatsumi_pool", "aquatics",
    "ariake_arena", "coliseum", "ario", "topic", "koto_hall",
}


def entrance(site, key, _title, words, target, stand, height):
    """Centre the doors and nameboard on the surveyed wall in view from the arrival point."""
    ring = outline(standing_at(site, *target)["geom"], 0.1)
    ray = sh.LineString([stand, target])
    walls = [sh.LineString([a, b]) for a, b in zip(ring, ring[1:] + ring[:1])]
    wall = min((w for w in walls if w.intersects(ray)), key=sh.Point(stand).distance)
    hit = wall.project(wall.intersection(ray))
    wide = min(wall.length * 0.85, max(5, min(height * 0.65, 16)))
    along = np.clip(hit, wide / 2, wall.length - wide / 2) / wall.length
    edge = np.array(wall.coords)
    name = board(edge, along, 3.85, wide, min(1.8, wide * 1.4 / len(words)), words, 3, 0.55)
    middle = wall.interpolate(along, normalized=True)
    spec = {"middle": list(middle.coords[0]), "facing": [name["nx"], name["nz"]], "width": wide, "key": key}
    return Monument("entrance", middle.x, middle.y, spec, signs=[name])


def building(site, model, at, front, half, height, *, ground=None):
    """Replace the measured roof with a building aligned with the same street or quay."""
    facing = np.asarray(front) / np.linalg.norm(front)
    if ground is None:
        ground = rectangle(at, (facing[1], -facing[0]), half)
    replace = [s["key"] for s in site.solids if s["geom"].contains(sh.Point(at)) and s["geom"].area < 2 * ground.area]
    return Monument(model, *at, {"middle": at, "facing": facing.tolist(), "half": half, "height": height},
                    solids=[(ground, height)], stands_for=replace, replaces=ground.buffer(0.5), clear=ground.buffer(4))


def ground_floor(sight, *parts):
    """Fit the solid to the walls and columns in the model's local coordinates, keeping the survey cutout."""
    x, z = sight.spec["facing"]
    floor = sh.transform(sh.union_all(parts), lambda points: points @ [[z, -x], [x, z]] + sight.spec["middle"])
    sight.solids = [(part, sight.spec["height"]) for part in sh.get_parts(floor)]
    return sight


def open_gate(site, at, front, width=20, *, model="castle_gate", depth=5.8, height=13):
    """The survey has the upper storey, but the middle of the gate below it is open."""
    portal = building(site, model, at, front, (width, depth), height)
    face = np.array(portal.spec["facing"])
    along = np.array((face[1], -face[0]))
    portal.solids = [(rectangle(at + along * k * (width + 3) / 2, along, ((width - 3) / 2, depth)), height)
                     for k in (-1, 1)]
    portal.paved = rectangle(at, along, (3, depth + 2.2))
    portal.roofs = [(rectangle(at, along, (3, depth + 0.2)), 5.2)]
    return portal


def kudan(site):
    middle = (4461, -377)
    angles = np.radians(np.arange(8) * 45 + 14 + 22.5)
    plan = sh.Polygon(middle + 53 * np.column_stack((np.cos(angles), np.sin(angles))))
    arena = building(site, "budokan", middle, (-0.242, 0.97), (49, 49), 42, ground=plan)
    arena.paved = plan.buffer(6)
    shrine, ground = hall((3854, -453), (0.967, -0.255), (14, 11), 8, 16, "yasukuni", "shrine", porch=True)
    shrine.replaces = ground.buffer(2)
    museum = building(site, "showakan", (4547, -560), (-0.87, 0.49), (11, 19), 41)
    ground_floor(museum, sh.box(-11, -19, 11, 8), sh.Point(0, 8).buffer(10.8, quad_segs=6),
                 *(sh.box(x - 0.1, 18, x + 0.1, 18.5) for x in range(-6, 7, 2)))
    ring = [(-36, -25), (-41, -6), (-27, 31), (-24, 42), (24, 42), (25, 31), (41, 0), (31, -30), (17, -41), (-14, -41)]
    outline = sh.Polygon((4756, -175) + np.array(ring) @ [[0.6, 0.8], [-0.8, 0.6]])
    science = building(site, "science", (4756, -175), (-0.80, 0.60), (24, 42), 30, ground=outline)
    science.spec["ring"] = ring
    ground_floor(science, sh.Polygon(ring), *(sh.box(x - 0.22, 42, x + 0.22, 42.7) for x in range(-21, 22, 3)))
    return [arena, shrine, torii((3894, -462), (0.967, -0.255), 9, 12), museum, science,
            open_gate(site, (3952.3, -480.4), (0.967, -0.255), 14, model="shinmon", depth=9),
            open_gate(site, (3915.4, -398), (0.33, 0.94), 4, model="timber_gate", depth=3.3, height=9),
            open_gate(site, (4411.7, -450.9), (-0.93, 0.37)),
            open_gate(site, (4707, -304), (-0.79, -0.61)),
            open_gate(site, (4664, 125.5), (-0.32, -0.95), 11)]


def exhibition(site):
    # PLATEAU merges the low exhibition halls and the four inverted pyramids into a single 66 m roof.
    for solid in site.solids:
        if solid["geom"].area > 40000 and solid["geom"].intersects(sh.Point(8460, 6680)):
            solid["y1"] = 23
    middle = (8460, 6680)
    tower = building(site, "big_sight", middle, (-0.5, -0.866), (40, 40), 58)
    # The approach from the station spans the bus terminal under the forecourt.
    tower.replaces = rectangle((8439, 6644), (-0.866, 0.5), (62, 118))
    tower.paved = tower.clear = tower.replaces
    return tower


def sports_hall(site, key, at, front, half, height):
    """Keep the surveyed ground floor, including its recessed entrances, below the wide-span roof."""
    ground = standing_at(site, *at)["geom"]
    hall = building(site, "sports_hall", at, front, half, height, ground=ground)
    x, z = hall.spec["facing"]
    ring = (np.array(ground.exterior.coords)[:-1] - at) @ [[z, x], [-x, z]]
    hall.spec.update(ring=ring.round(2).tolist(), key=key)
    return hall


def bridge():
    """Two halves of the same cantilever truss. The mapped carriageways and footway carry the player."""
    # Centre the truss between the two outside edges of the deck, including the pedestrian path.
    middle, along = np.array((11401.26, 8824.30)), np.array((0.74957, -0.66192))
    # Divide on a panel joint near the boundary. Each half streams with its own shore.
    start, end = (6, 16) if NAME == "wakasu" else (-16, 6)
    at = middle + along * (start + end) * 12
    return Monument("gate_bridge", *at, {"middle": middle.tolist(), "along": along.tolist(), "start": start, "end": end})


def kachidoki(site):
    """The two sidewalks pass through the four control towers on the Sumida."""
    middle, axis = (6726, 3077), (0.60, 0.80)
    bridge = Monument("kachidoki", *middle, {"middle": middle, "along": axis},
                      paved=rectangle(middle, axis, (126, 13.2)))
    for s in (-31.5, 31.5):
        for side in (-1, 1):
            across = side * np.array((-0.8, 0.6))
            start = middle + s * np.array(axis)
            at = start + 12.4 * across
            bridge.stands_for += [p["key"] for p in site.solids if p["geom"].contains(sh.Point(at))]
            for t, half in [(9.8, 0.3), (13.9, 0.8)]:
                bridge.solids.append((rectangle(start + t * across, axis, (3.1, half)), 10))
            bridge.roofs.append((rectangle(start + 11.6 * across, axis, (3.1, 1.5)), 4.4))
    return bridge


def hachiman():
    """The promenade crosses at ground level here. Leave the central four metres open under the arches."""
    middle, axis = (9052, 2010.25), (0.982, 0.19)
    bridge = Monument("hachiman", *middle, {"middle": middle, "along": axis},
                      clear=rectangle(middle, axis, (9, 3)))
    for t in (-1.25, 1.25):
        for end in (-1, 1):
            bridge.solids.append((rectangle(beside(middle, axis, end * 8, t), axis, (0.25, 0.3)), 1.25))
            bridge.solids.append((rectangle(beside(middle, axis, end * 5, t), axis, (3, 0.12)), 1.1))
    return bridge


def triton_bridge(site):
    """Both covered landings turn towards Reimei Bridge. The survey joins the far one to the shopping centre."""
    a, b = np.array((7160, 3573)), np.array((7220, 3646))
    axis = (b - a) / np.linalg.norm(b - a)
    across = np.array((-axis[1], axis[0]))
    middle = (a + b) / 2
    deck = sh.LineString([(7149, 3583), a, b, (7212.7, 3652.2)]).buffer(2.9, join_style="mitre")
    rails = [(rectangle(middle + t * across, axis, (42, 0.13)), 1.15) for t in (-2.6, 2.6)]
    return Monument("triton_bridge", *middle, {"middle": middle.tolist(), "along": axis.tolist()},
                    stands_for=[standing_at(site, 7161, 3572)["key"]], replaces=deck, paved=deck,
                    clear=deck.buffer(1), solids=rails, roofs=[(rectangle(middle, axis, (45, 3)), 4.4)])


def plan(site: Site) -> list[Monument]:
    doors = [entrance(site, *place) for place in LANDMARKS if place[0] in ENTRANCES]
    return doors + models(site)


def models(site: Site) -> list[Monument]:
    if NAME == "kudan":
        return kudan(site)
    if NAME == "jimbocho":
        mound = building(site, "stele", (5622, 314), (0.98, 0.19), (2, 2), 3.7)
        mound.gravel = mound.clear
        # The two gates at Otemon stand at right angles. Follow the path round the corner inside the walls.
        return [mound, open_gate(site, (5183.6, 39.8), (0.13, -0.99)),
                open_gate(site, (4840, 125), (-0.40, -0.92), 4, model="timber_gate", depth=3.1, height=9),
                open_gate(site, (5414.3, 456.8), (0.97, 0.23), 5, model="timber_gate", depth=3.6, height=9),
                open_gate(site, (5398.2, 432), (-0.24, 0.97), 19),
                open_gate(site, (6059.7, -1280.5), (-0.54, 0.84), 5.5, model="timber_gate", depth=3.6, height=12)]
    if NAME == "yanaka":
        gallery = building(site, "honkan", (6867, -3202), (-0.515, 0.857), (56, 34), 30)
        return [ground_floor(gallery, sh.box(-56, -34, 56, 34), sh.box(-12, 29, 12, 38),
                             *(sh.box(x - 9, 9, x + 9, 35) for x in (-46, 46)),
                             *(sh.box(x - 0.48, 38, x + 0.48, 39) for x in range(-9, 10, 3)))]
    if NAME == "minowa":
        middle, axis = (9470, -3119), (-0.54, 0.842)
        delta = np.array(axis) / np.linalg.norm(axis) * 24
        oval = sh.LineString([middle - delta, middle + delta]).buffer(34, quad_segs=12)
        return [Monument("track", *middle, {"middle": middle, "along": axis}, lawn=oval, clear=oval.buffer(1))]
    if NAME == "ningyocho":
        front = (-0.83, 0.558)
        shrine = building(site, "suitengu", (7657, 721), front, (32, 13), 22)
        shrine.replaces = rectangle((7657, 721), (0.558, 0.83), (35, 16))
        shrine.solids.append((rectangle((7657, 721) + 15 * np.array(front), (0.558, 0.83), (4.5, 2.1)), 4.6))
        shrine.signs = [name_post("水天宮", (7644, 736), front)]
        return [shrine, torii((7642, 731), front, 6.5, 8)]
    if NAME == "tsukiji":
        theatre = building(site, "kabukiza", (6099, 2266), (-1, 1), (36, 28), 146)
        ground_floor(theatre, sh.box(-35, -28, 35, 4), sh.box(-36, 3, 36, 28),
                     *(sh.box(x - 0.4, 28, x + 0.4, 29) for x in range(-34, 35, 4)))
        temple = building(site, "honganji", (6501, 2602), (-1, -1), (44, 21), 34)
        ground_floor(temple, sh.box(-44, -21, 44, 21), sh.box(-17, -19, 17, 21.5),
                     *(sh.box(x - 4, 12, x + 4, 22) for x in (-24, 24)),
                     *(sh.box(x - 0.55, 21.5, x + 0.55, 22.5) for x in range(-14, 15, 4)))
        return [kachidoki(site), theatre, temple]
    if NAME == "tsukishima":
        return [triton_bridge(site)]
    if NAME == "kiyosumi":
        house, ground = hall((8780, 1113), (0.14, -0.99), (6.5, 6), 4, 8, "ryotei", "temple")
        house.replaces = ground.buffer(2)
        return [house]
    if NAME == "ojima":
        # A high lift gate at the Arakawa end of the chamber, a lower gate at the Old Nakagawa end.
        face = (-0.855, -0.518)
        gate = building(site, "lock_gate", (13283.3, 772.3), face, (11.4, 4.8), 18)
        side = np.array(gate.spec["middle"]) + np.outer([-11, 11], [-0.518, 0.855])
        gate.signs = [board(side, 0.5, 13.65, 9.5, 1.45, "荒川ロックゲート", 3, 4.95)]
        gates = [gate, building(site, "lock_gate", (13205, 726), face, (7, 4), 6)]
        for lock in gates:
            w, d = lock.spec["half"]
            ground_floor(lock, sh.box(-w, -0.95, w, 0.95), sh.box(-w, -d, -0.66 * w, d), sh.box(0.66 * w, -d, w, d))
        return gates
    if NAME == "monzennakacho":
        # The roof survey treats the preserved three-master as a 25 m tall block.
        centre = (8119.35, 2511.69)
        ship = building(site, "meiji_maru", centre, (0.728, -0.686), (36, 4.2), 7,
                        ground=standing_at(site, *centre)["geom"])
        side = np.array(centre) + np.outer([23, -23], [0.686, 0.728])
        ship.signs = [board(side, 0.1, 4.4, 4.5, 1.15, "明治丸", 3, 4.3)]
        return [ship, hachiman()]
    if NAME == "sunamachi":
        # Both Tokyo Bay Marina and the water off Yumenoshima Park are on this sheet.
        return [Monument("marina", *at, {"middle": at, "along": (1, -0.09)})
                for at in [(11682, 3093), (11660, 4189)]]
    if NAME == "toyosu":
        return [sports_hall(site, "ariake_arena", (8481, 5179), (-0.579, -0.816), (73, 103), 36)]
    if NAME == "tatsumi":
        return [sports_hall(site, "aquatics", (10364, 4298), (0.118, 0.993), (67, 123), 37),
                sports_hall(site, "tatsumi_pool", (10701, 4705), (-0.992, 0.123), (51, 75), 38)]
    if NAME == "ariake":
        return [exhibition(site), sports_hall(site, "coliseum", (8105, 5952), (0.324, 0.946), (72, 78), 42)]
    if NAME == "aomi":
        ship = Monument("soya", 6619, 7858, {"middle": (6619, 7858), "facing": (0.55, 0.83)})
        museum = building(site, "miraikan", (6891, 7848), (-0.56, -0.83), (62, 37), 44)
        return [ground_floor(museum, sh.box(-62, -37, 62, 25), sh.box(-60, 24, 60, 34.2)), ship]
    if NAME == "shinkiba":
        return [building(site, "tropical", (11670, 4293), (0.12, 0.99), (55, 18), 24)]
    if NAME == "wakasu":
        base = sh.Point(12065, 7676).buffer(2.2, quad_segs=4)
        return [building(site, "wind", (12065, 7676), (0.87, 0.49), (2, 2), 60, ground=base), bridge()]
    if NAME == "uminomori":
        tower = building(site, "finish", (10531, 9102), (0.56, 0.83), (6, 5), 17)
        return [bridge(), ground_floor(tower, sh.box(-6, -5, 6, 5), sh.box(-1, -5.6, 1, -5))]
    return []
