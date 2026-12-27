"""Plan side of the models made by hand from Anamori-inari to the airport: where each stands and what it takes up. See
handmade.py.

Terminal 3 has two floors one walks: the hall where one checks in, on the street, and over it the lane of shops built
like old Edo with the deck before the aircraft, which is a sheet of the railway's record like its platforms. The aircraft
and their airlines are made up.
"""
import numpy as np
import shapely

import keikyu
import railway_sheets
from common import bounds_box, overture, polygons, rings
from handmade import Monument, Site
from monuments_shinjuku import _sign
from railway_flights import Flight
from streets import DECK_UNDER

# The terminal's own axes: `s` along its front from its north corner, `d` in from the street towards the aircraft.
CORNER, ALONG, IN = np.array((6070.0, 16025.0)), np.array((0.5, 0.8660254)), np.array((0.8660254, -0.5))
LENGTH, DEPTH = 207.0, 150.0
# m into it that the hall reaches, and the roof over the floor above; the rest of that floor is the open deck
HALL_DEPTH, ROOFED = 62.0, 72.0
# the upper floor, the underside of its slab, and the roof's underside and top
UP, UNDER, CEILING, TOP = 12.0, 11.2, 19.6, 21.0
WALL = 1.5
# the middles of the doors in the front and of those out to the deck, and half their width
DOORS, DECK_DOORS, DOOR = (18.0, 78.0, 129.0, 189.0), (40.0, 103.0, 166.0), 4.0
# the rows of counters where one checks in: where along the hall, from where to where into it, and half their width
COUNTERS, COUNTER, COUNTER_HALF = (32.0, 52.0, 96.0, 112.0, 154.0, 174.0), (24.0, 42.0), 1.6
# the lane of old Edo: from where to where along, the fronts of its two rows of shops and how deep those are
EDO, EDO_FRONTS, SHOP_DEPTH = (24.0, 183.0), (15.0, 23.0), 6.0
SHOP_WIDTH = 5.3
SHOPS = ["江戸そば", "寿司", "天ぷら", "和菓子", "扇子", "手ぬぐい", "団子", "うなぎ", "お茶", "風鈴", "人形焼", "浮世絵", "酒処",
         "おでん", "漬物", "箸", "羊羹", "せんべい", "雑貨", "提灯"]
PILLARS = [(s, d) for s in (6.0, 46.0, 90.0, 118.0, 160.0, 201.0) for d in (6.0, 48.0)]
# the stands past the piers: how far in the aircraft's noses are, where along, and their colours: tail and stripe
NOSE = 206.0
STANDS = [(31.0, (196, 30, 44), (236, 236, 236)), (118.0, (20, 78, 158), (70, 160, 220)),
          (187.0, (12, 122, 96), (236, 190, 70)), (260.0, (92, 44, 130), (230, 110, 160)),
          (335.0, (232, 120, 30), (60, 60, 70))]
FLIGHTS = [("10:05", "台北 Taipei", "113"), ("10:20", "ソウル Seoul", "110"), ("10:35", "香港 Hong Kong", "108"),
           ("10:50", "シンガポール Singapore", "111"), ("11:10", "ロンドン London", "112"), ("11:30", "ホノルル Honolulu", "109"),
           ("11:55", "パリ Paris", "143"), ("12:15", "シドニー Sydney", "141")]
# the scenery over the runways: the far terminals' heights, and the control tower
FAR_TERMINALS, CONTROL_TOWER = {"第1旅客ターミナル": 32.0, "第2旅客ターミナル": 38.0}, (7546.0, 15341.0, 115.0)
SCENERY = shapely.box(6170.0, 14350.0, 8450.0, 17000.0)
# Anamori-inari's rows of gates: from where to where one walks through them, and how many there are
GATES_FROM, GATES_TO, GATES = (4462.0, 15508.0), (4452.0, 15480.0), 16
GREAT_TORII, TORII_FACING = (4692.0, 15904.0), (0.72, -0.69)


def at(s: float, d: float) -> np.ndarray:
    return CORNER + ALONG * s + IN * d


def block(s0: float, s1: float, d0: float, d1: float):
    return shapely.Polygon([at(s0, d0), at(s1, d0), at(s1, d1), at(s0, d1)])


def _gaps(doors: tuple) -> list[tuple[float, float]]:
    """The stretches of a front between its doors."""
    ends = [0.0, *(e for door in doors for e in (door - DOOR, door + DOOR)), LENGTH]
    return list(zip(ends[::2], ends[1::2]))


HALL = block(WALL, LENGTH - WALL, 0.0, HALL_DEPTH)
STAIRS = [Flight("up", tuple(at(s, 54.0)), tuple(ALONG * k), 3.4, rise=UP, run=20.0, under=UNDER) for s, k in ((58.0, 1), (149.0, -1))]
# under the lit ceilings: the hall below has its a little under the deck, as railway_mesh draws it
ROOFS = [[round(y, 2), *np.round(np.asarray(ring.exterior.coords)[:-1], 2).ravel().tolist()]
         for y, ring in ((UNDER, HALL), (DECK_UNDER - 0.04, keikyu.hall_below()))]


def shop_rows() -> list:
    """The two rows of the lane, as blocks."""
    (s0, s1), (left, right) = EDO, EDO_FRONTS
    return [block(s0, s1, left - SHOP_DEPTH, left), block(s0, s1, right, right + SHOP_DEPTH)]


def upstairs() -> object:
    """The upper floor as one walks it."""
    inner = block(0.4, LENGTH - 0.4, 0.4, DEPTH - 0.4)
    glass = [block(s0, s1, ROOFED - 0.2, ROOFED + 0.2) for s0, s1 in _gaps(DECK_DOORS)]
    return inner.difference(shapely.union_all([*shop_rows(), *glass]))


def pillar(s: float, d: float):
    return block(s - 0.6, s + 0.6, d - 0.6, d + 0.6)


def with_upstairs(record: dict) -> dict:
    """The railway's record with the upper floor after its platforms, and the feet of the stairs up to it."""
    sheet = railway_sheets.sheet("terminal3", upstairs(), STAIRS, [pillar(s, d) for s, d in PILLARS], level=UP,
                                 headroom=round(CEILING - UP, 2))
    index = len(record["sheets"])
    (s0, s1), (left, right) = EDO, EDO_FRONTS
    strolls = [[(s, left + 2.4) for s in np.arange(s0 + 2, s1 - 1, 8.0)], [(s, right - 2.4) for s in np.arange(s1 - 2, s0 + 1, -8.0)],
               [(s, DEPTH - 3.0) for s in np.arange(6.0, LENGTH - 5, 8.0)], [(s, 92.0) for s in np.arange(LENGTH - 8, 7.0, -8.0)]]
    walks = [{"sheet": index, "points": np.round([at(s, d) for s, d in line], 2).ravel().tolist()} for line in strolls]
    feet = [np.round(np.asarray(f.feet.exterior.coords)[:-1], 2).ravel().tolist() for f in STAIRS]
    return {**record, "sheets": [*record["sheets"], sheet], "walks": [*record["walks"], *walks],
            "feet": [*record["feet"], *feet]}


def _signs() -> list:
    out = []
    for door in DOORS:
        out.append(_sign("羽田空港 第3ターミナル", at(door, -0.35), -IN, 5.6, 9.0, 0.9, 4))
        out.append(_sign("Haneda Airport Terminal 3", at(door, -0.35), -IN, 4.7, 9.0, 0.6, 4))
    for number, s in enumerate(COUNTERS):
        out.append(_sign("ABCDEF"[number], at(s, COUNTER[0] - 0.4), -IN, 4.3, 1.6, 1.4, 4))
        for k in (-1, 1):
            out.append(_sign("チェックイン Check-in", at(s + k * (COUNTER_HALF + 0.15), sum(COUNTER) / 2), ALONG * k, 3.7, 8.0, 0.6, 4))
    back = HALL_DEPTH - 0.45
    out.append(_sign("出発 Departures", at(103.5, back), -IN, 9.0, 18.0, 1.1, 4))
    for row, (time, city, gate) in enumerate(FLIGHTS):
        y = 8.0 - row * 0.62
        out += [_sign(time, at(96.0, back), -IN, y, 2.4, 0.5, 2), _sign(city, at(103.0, back), -IN, y, 10.0, 0.5, 7),
                _sign(gate, at(110.6, back), -IN, y, 2.0, 0.5, 2)]
    for s in (30.0, 177.0):
        out += [_sign("保安検査場 Security", at(s, back), -IN, 6.4, 12.0, 0.9, 3), _sign("搭乗券をお持ちの方のみ", at(s, back), -IN, 5.4, 10.0, 0.6, 7)]
    for flight in STAIRS:
        u = np.asarray(flight.way)
        out.append(_sign("↑ 江戸小路・展望デッキ", flight.at(0.0) - u * 0.12, -u, 4.0, 5.2, 0.55, 5))
        out.append(_sign("Edo Lane & Observation Deck", flight.at(0.0) - u * 0.12, -u, 3.45, 5.2, 0.4, 5))
    # upstairs
    (s0, s1), (left, right) = EDO, EDO_FRONTS
    count = int((s1 - s0) / SHOP_WIDTH)
    for i in range(count):
        s = s0 + (i + 0.5) * (s1 - s0) / count
        for row, (d, way) in enumerate(((left, IN), (right, -IN))):
            out.append(_sign(SHOPS[(i * 2 + row * 7) % len(SHOPS)], at(s, d) + way * 1.32, way, UP + 3.72, 2.6, 0.62, 7 if i % 3 else 6))
    for s, k in ((s0 - 1.0, -1), (s1 + 1.0, 1)):
        out.append(_sign("江戸小路", at(s, sum(EDO_FRONTS) / 2) + ALONG * k * 0.3, ALONG * k, UP + 5.3, 5.0, 1.0, 6))
    for s in DECK_DOORS:
        out.append(_sign("展望デッキ Observation Deck", at(s, ROOFED - 0.35), -IN, UP + 3.6, 7.0, 0.7, 5))
    return out


def terminal() -> Monument:
    front = [(block(s0, s1, 0.0, 0.5), UNDER) for s0, s1 in _gaps(DOORS)]
    sides = [(block(a, b, 0.0, HALL_DEPTH), UNDER) for a, b in ((0.0, WALL), (LENGTH - WALL, LENGTH))]
    counters = [(block(s - COUNTER_HALF, s + COUNTER_HALF, *COUNTER), 1.3) for s in COUNTERS]
    posts = [(pillar(s, d), UNDER) for s, d in PILLARS]
    behind = (block(0.0, LENGTH, HALL_DEPTH, DEPTH), UP - 0.5)
    stairs = [solid for flight in STAIRS for solid in flight.solids()]
    lanes = [[(s, d) for s in np.arange(a, b, 6.0)] for a, b, d in ((6, 200, 12.0), (8, 202, 19.0), (14, 56, 47.0), (152, 200, 47.0))]
    lanes += [[(s, d) for d in np.arange(2.0, 46.0, 6.0)] for s in (42.0, 78.0, 129.0, 164.0)]
    spec = {"corner": CORNER.tolist(), "along": ALONG.tolist(), "length": LENGTH, "depth": DEPTH, "hall": HALL_DEPTH,
            "roofed": ROOFED, "up": UP, "under": UNDER, "ceiling": CEILING, "top": TOP, "wall": WALL,
            "fronts": _gaps(DOORS), "deck_fronts": _gaps(DECK_DOORS), "doors": DOORS, "deck_doors": DECK_DOORS, "door": DOOR,
            "counters": [list(COUNTERS), list(COUNTER), COUNTER_HALF], "pillars": PILLARS,
            "stairs": [[58.0, 1], [149.0, -1]], "stair": [54.0, 3.4, 20.0],
            "edo": [*EDO, *EDO_FRONTS, SHOP_DEPTH, SHOP_WIDTH]}
    whole = block(0.0, LENGTH, 0.0, DEPTH)
    middle = at(LENGTH / 2, DEPTH / 2)
    return Monument("terminal3", float(middle[0]), float(middle[1]), spec, floor=HALL,
                    solids=[*front, *sides, *counters, *posts, behind, *stairs],
                    replaces=whole.buffer(2.0, join_style="mitre"), clear=block(-2.0, LENGTH + 2, -6.0, DEPTH),
                    walks=[np.round([at(s, d) for s, d in lane], 2).ravel().tolist() for lane in lanes], signs=_signs())


def aircraft() -> list[Monument]:
    out = []
    for s, tail, stripe in STANDS:
        x, z = at(s + 9.0, NOSE + 28.0)
        spec = {"nose": at(s + 9.0, NOSE).round(2).tolist(), "way": (-IN).tolist(), "tail": tail, "stripe": stripe}
        out.append(Monument("aircraft", float(x), float(z), spec))
    return out


def airfield() -> Monument:
    """The ground past the edge of the map, with the runways and the terminals on their other side."""
    outside = SCENERY.difference(bounds_box())
    ways = overture("infrastructure")
    runways = shapely.union_all([r["geom"].buffer(30.0, cap_style="flat") for r in ways if r["class"] == "runway"])
    taxiways = shapely.union_all([r["geom"].buffer(13.0) for r in ways if r["class"] == "taxiway" and r["geom"].geom_type == "LineString"])
    aprons = shapely.union_all([shapely.make_valid(r["geom"]) for r in ways if r["class"] == "apron"])
    stripes = shapely.union_all([shapely.segmentize(r["geom"], 60.0).buffer(0.9, cap_style="flat") for r in ways if r["class"] == "runway"])
    taken = shapely.Polygon()
    ground = {}
    for name, area in (("stripe", stripes), ("runway", runways), ("taxiway", taxiways), ("apron", aprons), ("grass", SCENERY)):
        part = area.intersection(outside).difference(taken).simplify(0.5)
        ground[name] = [rings(p) for p in polygons(part, 20.0)]
        taken = shapely.union(taken, area)
    far = [{"ring": rings(shapely.Polygon(r["geom"].simplify(4.0).exterior))[0], "top": FAR_TERMINALS[name]}
           for r in overture("building") if (name := (r.get("names") or {}).get("primary")) in FAR_TERMINALS and r["geom"].area > 5e4]
    x, z = at(LENGTH / 2, DEPTH)
    return Monument("airfield", float(x), float(z), {"ground": ground, "far": far, "tower": CONTROL_TOWER},
                    node="airfield")


def no_way() -> Monument:
    """The aprons and taxiways on the map, where nobody walks."""
    ways = overture("infrastructure")
    field = shapely.union_all([shapely.make_valid(r["geom"]) for r in ways if r["class"] == "apron"])
    field = field.intersection(bounds_box()).difference(block(-2.0, LENGTH + 2, -2.0, DEPTH + 1.0))
    x, z = at(LENGTH / 2, DEPTH + 60)
    return Monument("fence", float(x), float(z), {}, solids=[(part, 0.5) for part in polygons(field, 20.0)], clear=field)


def torii_row() -> Monument:
    a, b = np.array(GATES_FROM), np.array(GATES_TO)
    way = (b - a) / np.linalg.norm(b - a)
    side = np.array((-way[1], way[0]))
    places = [a + (b - a) * k / (GATES - 1) for k in range(GATES)]
    solids = [(shapely.Point(p + side * k * 1.35).buffer(0.2, quad_segs=1), 3.4) for p in places for k in (-1, 1)]
    lane = shapely.LineString([a - way * 4, b + way * 4])
    middle = (a + b) / 2
    return Monument("torii_row", float(middle[0]), float(middle[1]), {"at": np.round(places, 2).tolist(), "way": way.tolist()},
                    solids=solids, replaces=lane.buffer(3.0), paved=lane.buffer(1.7, cap_style="flat"), clear=lane.buffer(3.5),
                    walks=[np.round([a - way * 3.5, middle, b + way * 3.5], 2).ravel().tolist()])


def great_torii() -> Monument:
    x, z = GREAT_TORII
    way = np.array(TORII_FACING) / np.linalg.norm(TORII_FACING)
    side = np.array((-way[1], way[0]))
    posts = [shapely.Point(np.array(GREAT_TORII) + side * k * 3.4).buffer(0.55, quad_segs=2) for k in (-1, 1)]
    return Monument("great_torii", x, z, {"x": x, "z": z, "way": way.round(4).tolist()}, solids=[(p, 7.6) for p in posts],
                    replaces=shapely.Point(x, z).buffer(6.0), clear=shapely.Point(x, z).buffer(8.0))


def plan(_: Site) -> list[Monument]:
    return [terminal(), airfield(), no_way(), *aircraft(), torii_row(), great_torii()]
