"""The floor of a platform and its flights as a sheet of railway.json, as station.json has its floors (docs/station.md):
triangles that no two cover the same ground, and the walls round them with the floor each stands on."""
import mapbox_earcut as earcut
import numpy as np
import shapely

from common import lines, polygons, rings
from railway_flights import PLATFORM, Elevator, Flight

# m over the floor to the platform's roof
HEADROOM = 3.45


def floor(plan, flights: list[Flight], elevators: list[Elevator] | tuple = ()):
    """The platform without the wells of its flights and the shafts of its elevators: what of it is walked on."""
    wells = [f.rect(0.0, f.run, -f.width / 2 - 0.02, f.width / 2 + 0.02) for f in flights]
    wells += [e.footprint for e in elevators]
    pieces = polygons(plan.difference(shapely.union_all(wells)), 1.0)
    if len(pieces) != 1:
        raise ValueError(f"the flights cut a platform into {len(pieces)} pieces")
    return pieces[0]


def _triangles(polygon) -> tuple[np.ndarray, np.ndarray]:
    """(points, corners by index) of a polygon with holes."""
    loops = [np.asarray(r, np.float64) for r in rings(polygon)]
    points = np.concatenate(loops)
    ends = np.cumsum([len(r) for r in loops]).astype(np.uint32)
    return points, earcut.triangulate_float64(points, ends).reshape(-1, 3)


def sheet(ident: str, plan, flights: list[Flight], pillars: list, elevators: list[Elevator] | tuple = (),
          level: float = PLATFORM, headroom: float = HEADROOM) -> dict:
    """`pillars`: polygons on the platform that one walks round; `level`: how high it lies."""
    ground = floor(plan, flights, elevators)
    flat, corners = _triangles(ground)
    points = [[float(x), level, float(z)] for x, z in flat]
    triangles = [int(i) for i in corners.ravel()]
    for flight in flights:
        for tri in flight.triangles():
            triangles += range(len(points), len(points) + 3)
            points += [list(map(float, p)) for p in tri]
    walls, floors = [], []

    def wall(line, heights: list) -> None:
        walls.append([round(float(v), 2) for v in np.ravel(line)])
        floors.append([round(float(v), 2) for v in heights])

    # where a flight lands, the edge is open
    landings = shapely.union_all([f.top_edge.buffer(0.01, cap_style="flat") for f in flights])
    for ring in [ground.exterior, *ground.interiors]:
        for part in lines(shapely.LineString(ring.coords).difference(landings)):
            wall(part.coords, [level] * len(part.coords))
    for flight in flights:
        for line, heights in flight.side_walls():
            wall(line, heights)
    for pillar in pillars:
        wall(pillar.exterior.coords, [level] * len(pillar.exterior.coords))
    return {"id": ident, "points": [round(v, 3) for p in points for v in p], "triangles": triangles,
            "walls": walls, "wallFloors": floors, "headroom": headroom}
