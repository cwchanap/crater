"""An entrance to a station under the rail deck: a row of ticket gates, the walls round the ground behind it, and the
flights up from there (docs/railway.md). Gates are JR's, as in Shinjuku's concourses."""
import numpy as np
import shapely

from common import polygons, rings
from handmade import Monument
from monuments_shinjuku import gate
from railway_flights import Flight
from streets import DECK_UNDER

# half the thickness of the walls round the ground behind the gates
WALL = 0.12
# m that nothing else stands within of them
ROOM = 0.8


def gate_row(hall: dict) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(one end, the other, the way out) of a hall's gates: along the first side of its ring."""
    ring = shapely.Polygon(hall["ring"])
    a, b = np.asarray(hall["ring"][0], float), np.asarray(hall["ring"][1], float)
    u = (b - a) / np.linalg.norm(b - a)
    out = np.array((-u[1], u[0]))
    if ring.contains(shapely.Point((a + b) / 2 + out * 0.5)):
        out = -out
    return a, b, out


def _flight_monument(flight: Flight, platforms: list, colour: tuple) -> Monument:
    x, z = flight.footprint.centroid.coords[0]
    spec = {**flight.record(), "platforms": [[int(p), list(colour)] for p in platforms]}
    board = [*(round(float(v), 2) for t in (-flight.width / 2, flight.width / 2) for v in flight.at(0.0, t)), 2.82]
    return Monument("rail_flight", float(x), float(z), spec, solids=flight.solids(), boards=[board, flight.lip])


def _name_board(text: str, at, normal, width: float) -> dict:
    """The station's name over its gates, as in world.json."""
    return {"t": text, "x": round(float(at[0]), 2), "z": round(float(at[1]), 2), "y": 4.4,
            "nx": round(float(normal[0]), 4), "nz": round(float(normal[1]), 4), "w": width, "h": 0.62, "v": 0, "c": 3,
            "k": 1}


def monuments(station: str, hall: dict, flights: list[Flight], platforms: dict, colour: tuple) -> list[Monument]:
    """`station`: its name in Japanese; `platforms`: the numbers either side of the platform that a flight listed
    under each track leads to."""
    ring = shapely.Polygon(hall["ring"])
    a, b, out = gate_row(hall)
    ends = [*hall["ring"][1:], hall["ring"][0]]
    walls = [[*p, *q] for p, q in zip(ends, ends[1:])]
    solids = [(shapely.LineString([w[:2], w[2:]]).buffer(WALL, cap_style="square", join_style="mitre"), DECK_UNDER)
              for w in walls]
    wells = shapely.union_all([f.footprint for f in flights])
    x, z = ring.centroid.coords[0]
    open_above = shapely.union_all([f.well for f in flights])
    spec = {"walls": walls, "ring": [list(map(float, p)) for p in hall["ring"]],
            "ceiling": [rings(p) for p in polygons(ring.difference(open_above), 1.0)]}
    name_board = _name_board(f"JR {station}駅", (a + b) / 2 + out * 0.15, out, 3.4)
    room = Monument("rail_hall", x, z, spec, solids=solids, clear=ring.buffer(ROOM), floor=ring,
                    paved=ring.difference(wells), signs=[name_board])
    # its name is lettered by the game, from the sign in railway.json
    row = gate(*hall["gate"], tuple(a), tuple(b), tuple(-out), named=False)
    return [room, row, *(_flight_monument(f, platforms[f.track], colour) for f in flights)]
