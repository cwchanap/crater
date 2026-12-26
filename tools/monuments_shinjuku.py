"""Plan side of what is made by hand in Shinjuku. See handmade.py.

JR's concourses under the tracks: of the deck's ground round the station, what is no passage (districts/shinjuku.py),
no street and no building is solid. Across the passages stand rows of ticket gates, from their walls stairs climb to
the platforms, and boards hang over them. The walls are planned bay by bay, so that the names over the stalls are where
the stalls are built.
"""
import numpy as np
import shapely

from common import polygons, rings, rng
from districts.shinjuku import (CONCOURSE, JR_DEPARTURES, JR_GATES, JR_HALLS, JR_OPEN_STAIRS, JR_PASSAGES,
                                JR_PLATFORMS, JR_STAIRS, JR_TOILETS, JR_WALKS, JR_WAYS, PASSAGE)
from handmade import Monument, Site
from railway_flights import RUN, Flight
from streets import DECK_TOP, DECK_UNDER, road_area

# m kept open beside the carriageways, for the pavements
PAVEMENT = 4.5
# no solid is narrower
THIN = 1.5
# a stair climbs from the floor to the platforms over this many metres
STAIR_RUN = 10.0
# the shaft over a stair opens where the steps have reached this height, and is roofed at that one
SHAFT_FROM, SHAFT_TOP = 2.0, 9.0
# bays along a wall (m): their width, the piers between them, and what is left at the corners
BAY, PIER, CORNER = 3.9, 0.35, 0.4
# ticket machines and their like stand this close to a row of gates
BY_GATE = 9.0
# a lane between two ticket machines is no narrower, so that the walker and the walk grid get through
LANE, MACHINE, MACHINE_LENGTH = 1.45, 0.45, 1.7
OFFICE_WIDTH, OFFICE_DEPTH, OFFICE_HEIGHT = 2.2, 2.0, 2.7
MACHINE_HEIGHT = 1.05
# m from the floor to the lower edge of what hangs over a gate row and the departure boards, and of the signs overhead
BOARD_LOW, WAY_LOW = 2.82, 3.46
# looks of the boards, as in src/signs.ts: lettering on a lit ground, and glowing on black
LIGHTBOX, GLOWING = 1, 5
# what a bay holds: the more often it is named, the more often it is there
BAYS = ("shop", "shop", "shop", "poster", "poster", "screen", "lockers", "vending")
# a wall this close before a stair well has no shop or doorway in it (m)
SETBACK = 0.35
# the walls of one monument, so that each goes to the tile and chunk it is in (m)
CELL = 60.0


def _unit(v) -> np.ndarray:
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def _left(u: np.ndarray) -> np.ndarray:
    """Out of a wall that runs along `u`, for the rings of common.rings."""
    return np.array((-u[1], u[0]))


def _xz(p) -> list:
    return [round(float(p[0]), 2), round(float(p[1]), 2)]


def halls():
    """The floor of the passages."""
    passages = [shapely.LineString(line).buffer(width / 2, cap_style="flat", join_style="mitre")
                for line, width in JR_PASSAGES]
    return shapely.union_all([*passages, *(shapely.box(*b) for b in JR_HALLS)])


def stair(platforms: tuple, foot: tuple, way: tuple, width: float) -> dict:
    """A flight up to two platforms: the well it takes out of the wall, and the shaft over it in the deck."""
    u, half = _unit(way), width / 2
    return {"platforms": platforms, "foot": np.asarray(foot, float), "u": u, "width": width,
            "well": _rect(foot, u, 0.0, STAIR_RUN, half),
            "shaft": _rect(foot, u, STAIR_RUN * SHAFT_FROM / DECK_TOP, STAIR_RUN, half),
            # what is left out of the walls: they may pass a little before the foot, or run askew to it
            "mouth": _rect(foot, u, -0.6, STAIR_RUN, half - 0.02)}


def solid_ground(deck, open_ground, buildings, wells) -> list:
    """The solid polygons under the deck round the station: all of it that is neither open nor built on, the stair wells
    with it, without pieces too thin to be walls. A hole in the deck is filled as if it were part of it."""
    whole = shapely.union_all([shapely.Polygon(p.exterior) for p in polygons(deck)])
    under = whole.intersection(shapely.box(*CONCOURSE))
    free = open_ground.difference(wells)
    ground = under.difference(shapely.union(free, buildings))
    ground = ground.intersection(ground.buffer(-THIN / 2, join_style="mitre").buffer(THIN / 2, join_style="mitre"))
    ground = shapely.union(ground, wells)
    # the blocks may not shut anything in, between themselves and the buildings round the station
    around = under.buffer(20.0)
    ways = around.difference(shapely.union(ground, buildings).buffer(0.4))
    shut = [p for p in polygons(ways, 0.5) if not p.buffer(0.1).intersects(around.boundary) and p.distance(ground) < 0.6]
    ground = shapely.union_all([ground, *(p.buffer(0.45, join_style="mitre").difference(buildings) for p in shut)])
    # collision.json simplifies by this much: done here, what is drawn is close to what is solid
    ground = shapely.set_precision(ground.simplify(0.35), 0.1)
    return [part for part in polygons(ground, 4.0)]


def bays(length: float) -> list[tuple[float, float]]:
    """Where the bays of a wall `length` metres long start and end; none on a wall too short for one."""
    inner = length - 2 * CORNER
    if inner < 1.2:
        return []
    count = max(1, round((inner + PIER) / (BAY + PIER)))
    step = (inner + PIER) / count
    return [(round(CORNER + i * step, 2), round(CORNER + i * step + step - PIER, 2)) for i in range(count)]


def wall_pieces(solids: list, hall, mouths, hidden) -> list[dict]:
    """The faces of the solids that can be seen: {"a", "b", "hall"}, `hall` for one that looks on to a passage.

    `mouths` are the stair wells, open at the foot, and `hidden` the buildings, against which nothing is drawn."""
    near_hall = hall.buffer(0.7)
    gone = shapely.union(mouths, hidden.buffer(0.15))
    shapely.prepare(near_hall)
    out = []
    for poly in solids:
        # round a hole the ring runs the other way, so that left of an edge is always out of the solid
        edges = [edge for ring in rings(poly) for edge in zip(ring, ring[1:] + ring[:1])]
        for a, b in edges:
            edge = shapely.LineString([a, b]).difference(gone)
            u = _unit(np.subtract(b, a))
            for part, in_hall in ((edge.intersection(near_hall), True), (edge.difference(near_hall), False)):
                for piece in getattr(part, "geoms", [part]):
                    if piece.length < 0.25:
                        continue
                    p, q = np.asarray(piece.coords[0]), np.asarray(piece.coords[-1])
                    if (q - p) @ u < 0:
                        p, q = q, p
                    out.append({"a": _xz(p), "b": _xz(q), "hall": in_hall})
    return out


def lanes(a, b) -> tuple[list, list, tuple]:
    """A row of gates from `a` to `b`: how far along it the machines and the lanes' middles are, and where the staffed
    office at its far end starts and ends."""
    length = float(np.linalg.norm(np.subtract(b, a)))
    room = length - OFFICE_WIDTH
    count = int((room - MACHINE) // (LANE + MACHINE))
    lane = (room - MACHINE) / count - MACHINE
    machines = [MACHINE / 2 + k * (lane + MACHINE) for k in range(count + 1)]
    middles = [MACHINE + lane / 2 + k * (lane + MACHINE) for k in range(count)]
    return machines, middles, (room, length)


def _rect(a, u: np.ndarray, s0: float, s1: float, half: float):
    """The plan rectangle from `s0` to `s1` along a line from `a`, `half` to either side."""
    a, side = np.asarray(a, float), _left(u) * half
    return shapely.Polygon([a + u * s0 - side, a + u * s1 - side, a + u * s1 + side, a + u * s0 + side])


def through_gates(line: list, gates: list) -> list:
    """A walk line with every crossing of a row of gates led through the middle of its nearest lane."""
    out = [np.asarray(line[0], float)]
    for p, q in zip(line, line[1:]):
        p, q = np.asarray(p, float), np.asarray(q, float)
        hits = []
        for _, _, a, b, into in gates:
            cross = shapely.LineString([p, q]).intersection(shapely.LineString([a, b]))
            if cross.is_empty:
                continue
            a = np.asarray(a, float)
            u = _unit(np.subtract(b, a))
            s = (np.array((cross.x, cross.y)) - a) @ u
            middle = a + u * min(lanes(a, b)[1], key=lambda m: abs(m - s))
            n = _left(u)
            n = n if n @ (q - p) > 0 else -n
            hits.append((np.linalg.norm(middle - p), [middle - n * 1.6, middle + n * 1.6]))
        for _, points in sorted(hits, key=lambda h: h[0]):
            out += points
        out.append(q)
    return [float(round(v, 2)) for point in out for v in point]


def _sign(text: str, p, n, y: float, w: float, h: float, colour: int, look: int = LIGHTBOX) -> dict:
    n = _unit(n)
    return {"t": text, "x": round(float(p[0]), 2), "z": round(float(p[1]), 2), "y": round(y, 2),
            "nx": round(float(n[0]), 4), "nz": round(float(n[1]), 4), "w": round(w, 2), "h": round(h, 2), "v": 0,
            "c": colour, "k": look}


def _by_gate(middle: np.ndarray, n: np.ndarray) -> bool:
    """On the street side of a row of gates and near it, where one buys a ticket. `n` is out of the wall: one that has
    its back to the gates belongs to another passage."""
    for _, _, a, b, into in JR_GATES:
        to = np.add(a, b) / 2 - middle
        if shapely.LineString([a, b]).distance(shapely.Point(middle)) < BY_GATE and to @ np.asarray(into, float) > 0 \
                and to @ n > -4.0:
            return True
    return False


def _toilets(pieces: list[dict], wells) -> set[tuple]:
    """The bays nearest to the real toilets, by their middles, of those with room for one."""
    rooms = []
    for piece in pieces:
        a, b = np.asarray(piece["a"]), np.asarray(piece["b"])
        u = _unit(b - a)
        for s0, s1 in bays(float(np.linalg.norm(b - a))) if piece["hall"] else []:
            middle = a + u * (s0 + s1) / 2
            front = shapely.LineString([a + u * s0, a + u * s1])
            if s1 - s0 > 3.0 and front.distance(wells) >= SETBACK and not _by_gate(middle, _left(u)):
                rooms.append(tuple(_xz(middle)))
    return {min(rooms, key=lambda m: np.linalg.norm(np.subtract(m, at))) for at in JR_TOILETS} if rooms else set()


def furnish(pieces: list[dict], wells) -> list[dict]:
    """The bays of the walls, and the names over them: fills in "bays" as (start, end, kind, seed) and returns the
    signs. Neighbours differ, and toilets and ticket machines stand where the real ones and the gates are. What is set
    back into the wall has no room before one of the `wells`."""
    shapely.prepare(wells)
    toilets = _toilets(pieces, wells)
    signs, tickets = [], []
    previous = None
    for piece in pieces:
        a, b = np.asarray(piece["a"]), np.asarray(piece["b"])
        length = float(np.linalg.norm(b - a))
        u = (b - a) / length
        n = _left(u)
        g = rng("jr-wall", *piece["a"], *piece["b"])
        piece["bays"] = []
        for s0, s1 in bays(length):
            middle = a + u * (s0 + s1) / 2
            wide = s1 - s0
            if piece["hall"]:
                shallow = shapely.LineString([a + u * s0, a + u * s1]).distance(wells) < SETBACK
                kind = g.choice([k for k in BAYS if k != previous and not (shallow and k == "shop")])
                if _by_gate(middle, n) and wide > 2.4 and all(np.linalg.norm(middle - t) > 6 for t in tickets):
                    kind = "tickets"
                    tickets.append(middle)
                elif tuple(_xz(middle)) in toilets:
                    kind = "toilet"
                if wide < 2.0:
                    kind = "poster"
            else:
                # the outside is bare concrete, with a poster now and then
                kind = "poster" if g.random() < 0.3 else "bare"
            previous = kind
            piece["bays"].append([s0, s1, kind, g.randrange(1 << 16)])
            # a shop has its name on its own front
            name, colour = {"toilet": ("お手洗 Toilets", 5), "lockers": ("コインロッカー", 5),
                            "tickets": ("きっぷうりば Tickets", 3)}.get(kind, (None, 0))
            if name:
                signs.append(_sign(name, middle, n, 4.22, min(wide, 3.0), 0.5, colour))
    return signs


def _walls(deck, buildings, road, keep_open, stairs: list, flights: list) -> list[Monument]:
    """`stairs`: the shut ones; `flights`: those that are open, whose footprints stop nobody: their own walls do."""
    hall = halls()
    taken = shapely.union_all([f.footprint for f in flights])
    wells = shapely.union_all([taken, *(s["well"] for s in stairs)])
    open_ground = shapely.union_all([hall, PASSAGE, keep_open, road.buffer(PAVEMENT, quad_segs=2)])
    solids = solid_ground(deck, open_ground, buildings, wells)
    mouths = shapely.union_all([*(s["mouth"] for s in stairs),
                                *(f.rect(-0.6, RUN, -f.width / 2 + 0.02, f.width / 2 - 0.02) for f in flights)])
    pieces = wall_pieces(solids, shapely.union(hall, PASSAGE), mouths, buildings)
    signs = furnish(pieces, wells)
    cells: dict = {}
    for piece in pieces:
        x, z = np.add(piece["a"], piece["b"]) / 2
        cells.setdefault((int(x // CELL), int(z // CELL)), []).append(piece)
    out = []
    for (i, j), walls in sorted(cells.items()):
        out.append(Monument("jr_walls", (i + 0.5) * CELL, (j + 0.5) * CELL, {"walls": walls}))
    out[0].signs = signs
    # nor may a wall that runs askew to a foot stand before it, where none is drawn
    ways_in = shapely.union_all([taken, *(f.rect(-0.6, 0.0) for f in flights)])
    stops = shapely.union_all(solids).difference(ways_in.buffer(0.01, join_style="mitre"))
    out[0].solids = [(part, DECK_UNDER) for part in polygons(stops, 0.5)]
    out[0].clear = shapely.union(hall, wells)
    out[0].floor = hall.intersection(deck)
    out[0].walks = [through_gates(line, JR_GATES) for line in JR_WALKS]
    return out


def _board(at, u: np.ndarray, s0: float, s1: float, low: float) -> list:
    """One hung `low` over the floor from `s0` to `s1` along a line from `at`, as in world.json."""
    return [*_xz(np.asarray(at, float) + u * s0), *_xz(np.asarray(at, float) + u * s1), low]


def gate(name: str, english: str, a: tuple, b: tuple, into: tuple, named: bool = True) -> Monument:
    """A row of ticket gates from `a` to `b` with its name over it, `into` the ticketed side. One not `named` leaves
    its board blank, for the railway's own sign."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    u = _unit(b - a)
    n = _left(u)
    n = n if n @ np.asarray(into) > 0 else -n
    machines, _, office = lanes(a, b)
    solids = []
    for s in machines:
        solids.append((_rect(a + u * s, n, -MACHINE_LENGTH / 2, MACHINE_LENGTH / 2, MACHINE / 2), MACHINE_HEIGHT))
    solids.append((_rect(a, u, office[0], office[1], OFFICE_DEPTH / 2), OFFICE_HEIGHT))
    middle = (a + b) / 2
    signs = []
    for k in (-1, 1) if named else ():  # the name faces both ways
        signs.append(_sign(name, middle + n * k * 0.1, n * k, 3.55, 3.6, 0.6, 3))
        signs.append(_sign(english, middle + n * k * 0.1, n * k, 3.04, 2.8, 0.34, 3))
    office_middle = a + u * (office[0] + office[1]) / 2 - n * (OFFICE_DEPTH / 2)
    signs.append(_sign("精算・ご案内", office_middle, -n, 2.45, 1.9, 0.3, 7))
    length = float(np.linalg.norm(b - a))
    spec = {"a": _xz(a), "low": BOARD_LOW, "u": [round(float(v), 4) for v in u], "in": [round(float(v), 4) for v in n],
            "length": round(length, 2), "machines": [round(s, 2) for s in machines],
            "office": [round(float(v), 2) for v in office]}
    return Monument("jr_gate", float(middle[0]), float(middle[1]), spec, solids=solids, signs=signs,
                    boards=[_board(a, u, 0.0, length, BOARD_LOW)])


def _line_boards(foot: np.ndarray, u: np.ndarray, platforms: tuple) -> list:
    """The lines and directions on the board over the foot of a flight."""
    n = -u  # towards whoever stands at the foot
    right = _left(u)  # theirs
    signs = []
    board = foot + n * 0.08
    for platform, y in zip(platforms, (3.52, 3.04)):
        line, english, _ = JR_PLATFORMS[platform]
        signs.append(_sign(line, board + right * -0.12, n, y, 1.75, 0.42, 7))
        signs.append(_sign(english, board + right * 1.27, n, y, 0.95, 0.42, 7))
    return signs


def _open_stair(platforms: tuple, flight: Flight) -> Monument:
    spec = {**flight.record(), "platforms": [[p, list(JR_PLATFORMS[p][2])] for p in platforms]}
    x, z = flight.footprint.centroid.coords[0]
    return Monument("rail_flight", float(x), float(z), spec, solids=flight.solids(),
                    signs=_line_boards(np.asarray(flight.foot, float), flight.u, platforms),
                    boards=[_board(flight.foot, _left(flight.u), -1.75, 1.85, BOARD_LOW), flight.lip])


def _stair(flight: dict) -> Monument:
    foot, u, width = flight["foot"], flight["u"], flight["width"]
    signs = _line_boards(foot, u, flight["platforms"])
    spec = {"foot": _xz(foot), "u": [round(float(v), 4) for v in u], "width": width, "run": STAIR_RUN,
            "from": SHAFT_FROM, "top": SHAFT_TOP,
            "platforms": [[p, list(JR_PLATFORMS[p][2])] for p in flight["platforms"]]}
    x, z = flight["well"].centroid.coords[0]
    # square corners: round ones would leave the roofs round them with triangles a hair wide and as long as a platform
    replaces = flight["shaft"].buffer(0.3, join_style="mitre")
    return Monument("jr_stair", float(x), float(z), spec, replaces=replaces, shaft=flight["shaft"], signs=signs)


def _way(at: tuple, way: tuple, ahead: tuple, back: tuple) -> Monument:
    """The two boards hung across a passage: exits above, platforms below, one face for each way along it."""
    at, u = np.asarray(at, float), _unit(way)
    signs = []
    for n, (exits, platforms) in ((-u, ahead), (u, back)):
        signs.append(_sign(exits, at, n, 4.2, 3.2, 0.44, 2))
        signs.append(_sign(platforms, at, n, 3.72, 3.2, 0.44, 7))
    spec = {"x": float(at[0]), "z": float(at[1]), "low": WAY_LOW, "u": [round(float(v), 4) for v in u]}
    return Monument("jr_way", float(at[0]), float(at[1]), spec, signs=signs,
                    boards=[_board(at, _left(u), -1.66, 1.66, WAY_LOW)])


# what the departure boards show, three lines each
TIMES = ["快速 東京 10:24", "山手線 渋谷 10:25", "総武線 千葉 10:27", "特急 甲府 10:30", "埼京線 大宮 10:31",
         "中央線 高尾 10:33", "湘南新宿 大宮 10:34", "総武線 三鷹 10:36", "快速 立川 10:38"]


def _departures(number: int, at: tuple, facing: tuple) -> Monument:
    at, n = np.asarray(at, float), _unit(facing)
    signs = []
    for k in (-1, 1):
        face = at + n * k * 0.14
        signs.append(_sign("発車案内 Departures", face, n * k, 4.12, 3.2, 0.3, 7))
        for row in range(3):
            text = TIMES[(number * 3 + row + (k > 0)) % len(TIMES)]
            signs.append(_sign(text, face, n * k, 3.76 - row * 0.3, 3.2, 0.27, 1 if row % 2 else 2, GLOWING))
    spec = {"x": float(at[0]), "z": float(at[1]), "low": BOARD_LOW, "n": [round(float(v), 4) for v in n]}
    return Monument("jr_departures", float(at[0]), float(at[1]), spec, signs=signs,
                    boards=[_board(at, _left(n), -1.75, 1.75, BOARD_LOW)])


def plan(site: Site) -> list[Monument]:
    buildings = shapely.union_all([s["geom"] for s in site.solids if s["y0"] == 0 and s["collide"]])
    stairs = [stair(*row) for row in JR_STAIRS]
    flights = [(platforms, Flight("", foot, way, width)) for platforms, foot, way, width in JR_OPEN_STAIRS]
    out = _walls(site.deck, buildings, road_area(site.roads), site.keep_open, stairs, [f for _, f in flights])
    out += [gate(*row) for row in JR_GATES]
    out += [_stair(flight) for flight in stairs]
    out += [_open_stair(platforms, flight) for platforms, flight in flights]
    out += [_way(*row) for row in JR_WAYS]
    out += [_departures(i, *row) for i, row in enumerate(JR_DEPARTURES)]
    return out
