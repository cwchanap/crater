"""The entrances to a station under the rail deck: rows of ticket gates, the walls round the ground behind them, the ways
out from there to the street, the flights up from it, and the solid ground between them (docs/railway.md). Gates are
JR's, as in Shinjuku's concourses."""
import numpy as np
import shapely

from area import KEIKYU
from common import polygons, rings
from handmade import Monument
from monuments_shinjuku import PAVEMENT, gate, in_cells, solid_ground, stops, wall_pieces
from railway_flights import THICK, Elevator, Flight
from streets import DECK_UNDER

# half the thickness of the walls round the ground behind the gates
WALL = 0.12
# m that nothing else stands within of them
ROOM = 0.8


def side(ring: list, k: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(one end, the other, the way out) of the `k`th side of a ring."""
    a, b = np.asarray(ring[k], float), np.asarray(ring[(k + 1) % len(ring)], float)
    u = (b - a) / np.linalg.norm(b - a)
    out = np.array((-u[1], u[0]))
    if shapely.Polygon(ring).contains(shapely.Point((a + b) / 2 + out * 0.5)):
        out = -out
    return a, b, out


def gate_rows(hall: dict) -> list[tuple]:
    """(name, English name, one end, the other, the way out) of each of a hall's rows of gates."""
    return [(*name, *side(hall["ring"], k)) for k, name in hall["gates"].items()]


def flights_of(station: dict) -> list[Flight]:
    return [Flight(*flight) for hall in station.get("halls", ()) for flight in hall["flights"]]


def elevators_of(station: dict) -> list[Elevator]:
    return [Elevator(*elevator) for hall in station.get("halls", ()) for elevator in hall.get("elevators", ())]


def rooms(stations: list) -> tuple:
    """(the ground behind the gates, the ways between them and the street) of all the entrances."""
    halls = [hall for station in stations for hall in station.get("halls", ())]
    return (shapely.union_all([shapely.Polygon(hall["ring"]) for hall in halls]),
            shapely.union_all([shapely.Polygon(way["ring"]) for hall in halls for way in hall.get("ways", ())]))


def _flight_monument(flight: Flight, platforms: list) -> Monument:
    x, z = flight.footprint.centroid.coords[0]
    spec = {**flight.record(), "platforms": [[int(p), list(colour)] for p, colour in platforms]}
    board = [*(round(float(v), 2) for t in (-flight.board, flight.board) for v in flight.at(flight.board_at, t)), 2.82]
    return Monument("rail_flight", float(x), float(z), spec, solids=flight.solids(), boards=[board, flight.lip])


def _name_board(text: str, at, normal, width: float) -> dict:
    """The station's name over an entrance, as in world.json."""
    return {"t": text, "x": round(float(at[0]), 2), "z": round(float(at[1]), 2), "y": 4.4,
            "nx": round(float(normal[0]), 4), "nz": round(float(normal[1]), 4), "w": width, "h": 0.62, "v": 0, "c": 5 if KEIKYU else 3,
            "k": 1}


def _walls(ring: list, opened, flights: list[Flight]) -> list:
    """The lines [x, z, x, z] of the walls along the sides of a ring that are not `opened`, but for the feet of flights."""
    # a wall is as much longer than its line at either end as it is thick; it ends flush with a flight's own walls
    ends = [f.width / 2 + THICK + WALL - 0.02 for f in flights]
    feet = shapely.union_all([f.rect(-0.6, f.run, -t, t) for f, t in zip(flights, ends)])
    out = []
    for k, (p, q) in enumerate(zip(ring, [*ring[1:], ring[0]])):
        line = shapely.LineString([p, q])
        if k in opened:
            continue
        for part in shapely.get_parts(line.difference(feet)) if line.intersects(feet) else [line]:
            if part.length > 2 * WALL:
                out.append([float(v) for v in np.ravel(part.coords)])
    return out


def _room(ring: list, opened, flights: list[Flight], signs: list) -> Monument:
    """The walls, the floor and the lit ceiling of the ground in a ring; the flights' stairwells are open."""
    plan = shapely.Polygon(ring)
    walls = _walls(ring, opened, flights)
    solids = [(shapely.LineString([w[:2], w[2:]]).buffer(WALL, cap_style="square", join_style="mitre"), DECK_UNDER)
              for w in walls]
    x, z = plan.centroid.coords[0]
    open_above = shapely.union_all([f.well for f in flights])
    spec = {"walls": walls, "ring": [list(map(float, p)) for p in ring],
            "ceiling": [rings(p) for p in polygons(plan.difference(open_above), 1.0)]}
    paved = plan.difference(shapely.union_all([f.footprint for f in flights]))
    return Monument("rail_hall", x, z, spec, solids=solids, clear=plan.buffer(ROOM), floor=plan, paved=paved, signs=signs)


def monuments(station: str, hall: dict, platforms: dict) -> list[Monument]:
    """`station`: its name as it stands over an entrance; `platforms`: the (number, colour) of either side of the
    platform that a flight listed under each track leads to."""
    flights = [Flight(*flight) for flight in hall["flights"]]
    ways, rows = hall.get("ways", ()), gate_rows(hall)
    # the name is where one comes in from the street
    names = [] if ways else [_name_board(station, (a + b) / 2 + out * 0.15, out, 3.4) for *_, a, b, out in rows]
    made = [_room(hall["ring"], hall["gates"], flights, names)]
    for way in ways:
        a, b, out = side(way["ring"], way["front"])
        board = _name_board(f"{station} {way['name']}", (a + b) / 2 + out * 0.15, out, 4.4)
        made.append(_room(way["ring"], way["open"], [], [board]))
    # their names are lettered by the game, from the signs in railway.json
    made += [gate(ja, en, tuple(a), tuple(b), tuple(-out), named=False) for ja, en, a, b, out in rows]
    made += [_flight_monument(f, platforms[f.track]) for f in flights]
    for elevator in (Elevator(*e) for e in hall.get("elevators", ())):
        made.append(Monument("rail_elevator", *elevator.at, elevator.record(), solids=[(elevator.footprint, DECK_UNDER)]))
    return made


def solid(stations: list, deck, buildings, road) -> list[Monument]:
    """The ground under the tracks of the stations that stand on an embankment: solid from side to side but for the
    entrances and the streets through it."""
    out = []
    for station in stations:
        if "solid" not in station:
            continue
        flights = flights_of(station)
        z0, z1 = station["solid"]
        within = shapely.box(*shapely.clip_by_rect(deck, deck.bounds[0], z0, deck.bounds[2], z1).bounds)
        # without the rest of the city
        near = within.buffer(10.0).bounds
        built, street = shapely.clip_by_rect(buildings, *near), shapely.clip_by_rect(road, *near)
        inside = shapely.union_all(rooms([station]))
        wells = shapely.union_all([f.footprint for f in flights])
        ground = solid_ground(deck, shapely.union(inside, street.buffer(PAVEMENT, quad_segs=2)), built, wells, within)
        mouths = shapely.union_all([f.rect(-0.6, f.run) for f in flights])
        pieces = wall_pieces(ground, shapely.Polygon(), mouths, shapely.union(built, inside))
        made = in_cells([{**piece, "bays": []} for piece in pieces])
        made[0].solids = stops(ground, flights)
        out += made
    return out
