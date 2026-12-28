"""Plan side of the models made by hand in Asakusa: where each stands and what it takes up. See handmade.py. The temple has
its own (monuments_sensoji.py)."""
import numpy as np
import shapely

import monuments_sensoji
import streets
from handmade import Monument, Site, beside, mostly_on, rectangle
from monuments_shibuya import blade, board, footprint, outline, rebuilt, standing_at, wall

# Pavements that are covered along a street of shops are low, long and thin buildings on the map: the most they are high and
# wide, the least they are long, and how near to the road
COVERED_TOP, COVERED_WIDE, COVERED_LONG, COVERED_NEAR = 7.3, 3.6, 19.0, 3.2
# m between their posts, how far in from the edge those stand, and the thickness of the roof
POST_EVERY, POST_IN, SLAB = 5.0, 0.35, 0.35
# west of here they are those of the kitchen street
KITCHEN_WEST = 8100.0
KITCHEN_GREEN, RED = (72, 112, 92), (178, 70, 54)

# The arcades: what their boards say, the line down their middle, half the width of the lane between its houses, and their top
ARCADES = [
    ("新仲見世", [(8391.0, -2487.0), (8423.9, -2481.4), (8521.7, -2447.8)], 3.7, 13.4),
    ("新仲見世", [(8534.5, -2443.7), (8662.9, -2424.5)], 3.5, 13.0),
    ("新仲見世", [(8686.3, -2420.3), (8783.6, -2405.8)], 3.5, 12.3),
    ("観音通り", [(8724.2, -2321.5), (8731.3, -2408.0)], 4.1, 11.6),
    ("すし屋通り", [(8364.3, -2376.6), (8376.0, -2458.5)], 4.1, 9.6),
    ("西参道", [(8465.2, -2722.4), (8561.8, -2739.7)], 3.9, 11.5),
]
RISE = 1.9  # m from their eaves to the top

# the tourist centre across from the Kaminarimon: middle, axis, half its size and its top
CENTRE, CENTRE_AXIS, CENTRE_HALF, CENTRE_TOP = (8682.5, -2291.5), (0.9894, 0.1453), (9.0, 7.0), 40.0
KAMIYA, KAMIYA_TOP = (8770.9, -2324.0), 21.4
EKIMISE, EKIMISE_TOP = (8845.6, -2436.0), 38.0
# the chef over the kitchen street's shop on the corner, and the crossing that he looks at
CHEF, CHEF_ROOF, CHEF_LOOKS = (7951.6, -2284.4), 25.8, (-0.7071, 0.7071)
# across the river: the beer hall with the flame, its axis to the right of someone on the bridge, and the tower like a glass of beer
HALL, HALL_AXIS, HALL_HALF, HALL_TOP = (9024.9, -2200.6), (-0.5792, 0.8152), (18.7, 12.1), 29.0
TOWER, TOWER_TOP = (9059.9, -2230.6), 95.1
# Azuma-bashi over the river, from bank to bank, and half its width
BRIDGE, BRIDGE_HALF = ((8839.0, -2273.8), (8960.5, -2188.8)), 10.2
# the Skytree, eight hundred metres beyond the end of the map
SKYTREE = (9963.0, -2230.0)


def covered_pavements(site: Site) -> list[Monument]:
    """The roofs over the pavements, on posts along the kerb."""
    road = streets.road_area(site.roads)
    shapely.prepare(road)
    out = []
    for solid in site.solids:
        shape = solid["geom"]
        long = shape.length / 2
        if solid["y0"] or solid["y1"] > COVERED_TOP or long < COVERED_LONG or shape.area / long > COVERED_WIDE or shape.distance(road) > COVERED_NEAR:
            continue
        ring = shape.buffer(-POST_IN, join_style="mitre")
        ring = max(getattr(ring, "geoms", [ring]), key=lambda g: g.area).exterior
        points = [ring.interpolate(d) for d in np.arange(0.5, ring.length, POST_EVERY)]
        kerb = float(np.median([p.distance(road) for p in points]))
        posts = [[round(p.x, 2), round(p.y, 2)] for p in points if p.distance(road) < kerb]
        under = round(solid["y1"] - SLAB, 2)
        middle = shape.centroid
        spec = {"ring": outline(shape, 0.3), "under": under, "top": solid["y1"], "posts": posts,
                "color": KITCHEN_GREEN if middle.x < KITCHEN_WEST else RED}
        out.append(Monument("covered_pavement", middle.x, middle.y, spec, solids=[(shapely.Point(p).buffer(0.2, quad_segs=1), under) for p in posts],
                            replaces=shape.buffer(0.3, join_style="mitre"), clear=shape, roofs=[(shape, under)], lamps=posts[::3]))
    return out


def arcade(site: Site, name: str, line: list, half: float, top: float) -> Monument:
    """A vault of milky glass over a lane between its houses, with the lane's name at both ends."""
    way = shapely.LineString(line)
    under = way.buffer(half, cap_style="flat", join_style="mitre")
    eave = top - RISE
    signs = []
    for at, further in ((line[0], line[1]), (line[-1], line[-2])):
        n = np.subtract(at, further) / np.linalg.norm(np.subtract(at, further))
        x, z = np.asarray(at) + n * 0.3
        signs.append({"t": name, "x": round(float(x), 2), "z": round(float(z), 2), "y": round(eave - 0.3, 2), "nx": round(float(n[0]), 4),
                      "nz": round(float(n[1]), 4), "w": round(half * 1.7, 2), "h": 1.5, "v": 0, "c": 0, "k": 3})
    lamps = [(round(p.x, 2), round(p.y, 2)) for p in (way.interpolate(d) for d in np.arange(5.0, way.length, 10.0))]
    return Monument("arcade", way.centroid.x, way.centroid.y, {"line": line, "half": half, "eave": eave, "top": top},
                    replaces=shapely.union(under, mostly_on(site, under)), clear=under, signs=signs, roofs=[(under, eave - 0.6)], lamps=lamps)


def tourist_centre(site: Site) -> Monument:
    """Kengo Kuma's stack of eight wooden houses."""
    ground = rectangle(CENTRE, CENTRE_AXIS, CENTRE_HALF)
    solid = standing_at(site, *CENTRE)
    at = lambda s, t: beside(CENTRE, CENTRE_AXIS, s, t)
    front = (np.array(at(6.0, -7.9)), np.array(at(-6.0, -7.9)))
    signs = [board(front, 0.5, 4.3, 8.4, 0.9, "浅草文化観光センター", 7, 0.0)]
    return Monument("tourist_centre", *CENTRE, {"at": CENTRE, "axis": CENTRE_AXIS, "half": CENTRE_HALF, "top": CENTRE_TOP},
                    solids=[(ground, CENTRE_TOP)], replaces=shapely.union(footprint(solid), ground.buffer(0.8)), signs=signs)


def _bar_signs(ring: list) -> list:
    """Of the oldest bar in Japan."""
    south, east = wall(ring, (0, 1)), wall(ring, (1, 0.2))
    return [board(edge, 0.5, 4.6, 7.0, 1.3, "神谷バー", 7) for edge in (south, east)] + [blade(east, 0.96, 6.5, 8.0, "電気ブラン", 1)]


def _station_signs(ring: list) -> list:
    fronts = [wall(ring, facing) for facing in ((-1, 0), (-0.57, 0.82), (-0.82, -0.57))]
    return [sign for edge in fronts for sign in (board(edge, 0.5, 29.8, 12.0, 2.4, "EKIMISE", 7, 0.7),
                                                 board(edge, 0.5, 5.2, 11.0, 1.5, "東武鉄道 浅草駅", 5, 0.7))]


def across_the_river(site: Site) -> list[Monument]:
    """The black hall with its golden flame, and the tower beside it."""
    ground = rectangle(HALL, HALL_AXIS, HALL_HALF)
    foot = rectangle(HALL, HALL_AXIS, (HALL_HALF[0] - 3.2, HALL_HALF[1] - 2.6))
    tower = standing_at(site, *TOWER)
    ring = outline(tower["geom"], 2.5)
    return [
        Monument("beer_hall", *HALL, {"at": HALL, "axis": HALL_AXIS, "half": HALL_HALF, "top": HALL_TOP}, solids=[(foot, HALL_TOP)],
                 replaces=ground.buffer(1.5), clear=ground, lamps=[beside(HALL, HALL_AXIS, s, 14.0) for s in (-14, -5, 5, 14)]),
        Monument("beer_tower", *TOWER, {"ring": ring, "top": TOWER_TOP}, solids=[(shapely.Polygon(ring), TOWER_TOP)],
                 replaces=footprint(tower).buffer(1.0)),
    ]


def bridge() -> Monument:
    """The red railings and the lamps of Azuma-bashi, and a deck as wide as they are apart."""
    a, b = np.asarray(BRIDGE)
    length = float(np.linalg.norm(b - a))
    axis = (b - a) / length
    middle = (a + b) / 2
    edges = [[beside(middle, axis, s, k * BRIDGE_HALF) for s in (-length / 2, length / 2)] for k in (-1, 1)]
    lamps = [beside(middle, axis, s, k * (BRIDGE_HALF - 0.1)) for k in (-1, 1) for s in np.arange(-length / 2 + 8, length / 2, 22)]
    deck = rectangle(middle, axis, (length / 2 + 4.0, BRIDGE_HALF + 0.4))
    return Monument("red_bridge", *middle, {"edges": edges, "lamps": lamps},
                    solids=[(shapely.LineString(edge).buffer(0.3, cap_style="flat"), 1.3) for edge in edges], paved=deck, clear=deck, lamps=lamps)


def chef() -> Monument:
    """The cook over the entrance to the kitchen street."""
    return Monument("chef", *CHEF, {"at": CHEF, "roof": CHEF_ROOF, "facing": CHEF_LOOKS})


def plan(site: Site) -> list[Monument]:
    return [*monuments_sensoji.plan(site), *covered_pavements(site), *(arcade(site, *what) for what in ARCADES), tourist_centre(site),
            rebuilt(site, "old_bar", KAMIYA, KAMIYA_TOP, _bar_signs), rebuilt(site, "department_store", EKIMISE, EKIMISE_TOP, _station_signs),
            *across_the_river(site), bridge(), chef(), Monument("skytree", *SKYTREE, {"at": SKYTREE}, node="skytree")]
