"""Plan side of the models made by hand from Suidobashi to Ochanomizu: where each stands and what it takes up. See
handmade.py."""
import numpy as np
import shapely

from handmade import Monument, Site, rays
from monuments_shibuya import board, footprint, outline, standing_at, wall
from monuments_shinjuku import _sign

# points in Tokyo Dome and in the lower ring at its foot
DOME, RING, DOME_POINTS, RING_HEIGHT = (4650.0, -1720.0), (4750.0, -1700.0), 96, 12.0
# where the way from Suidobashi comes to it, under its name
PLAZA = (4716.0, -1605.0)
# The big wheel over the LaQua building: its hub, which is empty, its radius, and the way one rides through it
HUB, WHEEL, THROUGH = (4811.0, 54.5, -1818.0), 28.0, (0.42, 0.9075)
# the roller coaster's rails, as (x, height, z): up along the west side of the building, back through the wheel
COASTER = [(4796, 41, -1797), (4770, 50, -1818), (4738, 66, -1843), (4704, 80, -1870), (4693, 81, -1886), (4704, 79, -1897),
           (4722, 62, -1896), (4742, 44, -1892), (4764, 50, -1890), (4783, 62, -1876), (4799, 60, -1848), (4811, 54.5, -1818),
           (4821, 46, -1795), (4824, 40, -1780), (4817, 38, -1776), (4807, 39, -1786)]
# a point in the cathedral, the middle of its dome, and the way from its porch to its apse
CATHEDRAL, CROSSING, EAST = (5877.0, -890.0), (5876.0, -891.0), (0.9397, 0.342)
# points in the halls of Yushima Seido and in the gate before them; the great hall's middle, the way it faces and half its
# length and depth; the gate's
SEIDO, SEIDO_GATE, SEIDO_FACING = (5966.0, -1203.0), (5948.0, -1170.0), (-0.5736, 0.8192)
HALL, HALL_HALF, GATE, GATE_HALF = (5966.0, -1201.0), (12.0, 7.0), (5947.5, -1171.5), (9.0, 3.6)


def tokyo_dome(site: Site) -> Monument:
    """The stadium under a white roof that the air inside holds up."""
    plan = shapely.Polygon(standing_at(site, *DOME)["geom"].exterior)
    ring = standing_at(site, *RING)
    middle = plan.centroid.coords[0]
    whole = shapely.union(plan, ring["geom"]).buffer(1.0).buffer(-1.0)
    foot = outline(max(getattr(whole, "geoms", [whole]), key=lambda part: part.area), 1.0)
    front = wall(foot, (0.3, 0.95), near=PLAZA)
    return Monument("tokyo_dome", *middle, {"rim": rays(plan.buffer(-6).buffer(6), DOME_POINTS, middle), "foot": foot, "height": RING_HEIGHT},
                    solids=[(plan, 50.0), (shapely.Polygon(foot), RING_HEIGHT)],
                    replaces=shapely.union(footprint({"geom": plan}), footprint(ring)), clear=shapely.Polygon(foot).buffer(4.0),
                    signs=[board(front, 0.5, 8.6, 16.0, 2.2, "TOKYO DOME", 7, 0.3)],
                    node="dome")


def big_wheel(site: Site) -> Monument:
    """The wheel without a hub and the roller coaster through it, on the roofs beside the dome."""
    x, _, z = HUB
    roofs = [[round(float(v), 1) for v in (s["y1"], *shapely.bounds(s["geom"]))] for s in site.solids
             if s["y0"] == 0 and s["geom"].distance(shapely.Point(x, z)) < 160]
    heights = [max((s["y1"] for s in site.solids if s["y0"] == 0 and s["geom"].contains(shapely.Point(px, pz))), default=0.0)
               for px, _, pz in COASTER] if roofs else []
    return Monument("big_wheel", x, z, {"hub": HUB, "radius": WHEEL, "through": THROUGH, "coaster": COASTER, "roofs": heights}, node="wheel")


def nikolai(site: Site) -> Monument:
    """The Holy Resurrection Cathedral: white walls, a green dome over the crossing and a belfry over the porch."""
    solid = standing_at(site, *CATHEDRAL)
    return Monument("nikolai", *CROSSING, {"ring": outline(solid["geom"], 0.4), "middle": CROSSING, "axis": EAST},
                    solids=[(solid["geom"], 14.0)], replaces=footprint(solid), clear=solid["geom"].buffer(3.0))


def seido(site: Site) -> Monument:
    """Yushima Seido, the hall of Confucius: black walls under green copper round a court, and the gate before it."""
    halls, gate = standing_at(site, *SEIDO), standing_at(site, *SEIDO_GATE)
    n = np.asarray(SEIDO_FACING)
    u = np.array((n[1], -n[0]))
    at = lambda middle, i, j: np.asarray(middle) + u * i + n * j
    block = lambda middle, half: shapely.Polygon([at(middle, i * half[0], j * half[1]) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    great, front = block(HALL, HALL_HALF), block(GATE, GATE_HALF)
    ground = shapely.union(halls["geom"], gate["geom"])
    wings = [shapely.minimum_rotated_rectangle(part) for part in getattr(halls["geom"].difference(great.buffer(1.0)), "geoms", []) if part.area > 60]
    boxes = []
    for wing in wings:
        a, b, c = np.asarray(wing.exterior.coords)[:3]
        boxes.append({"middle": np.round(wing.centroid.coords[0], 2).tolist(),
                      "half": [round(float(np.linalg.norm(b - a)) / 2, 2), round(float(np.linalg.norm(c - b)) / 2, 2)],
                      "axis": ((b - a) / np.linalg.norm(b - a)).round(4).tolist()})
    return Monument("seido", *HALL, {"hall": {"middle": HALL, "half": HALL_HALF}, "gate": {"middle": GATE, "half": GATE_HALF},
                                     "axis": u.round(4).tolist(), "wings": boxes},
                    solids=[(great, 13.0), (front, 8.0), *((wing, 5.0) for wing in wings)], replaces=footprint({"geom": ground}),
                    clear=ground.buffer(3.0), signs=[_sign("大成殿", at(HALL, 0, HALL_HALF[1] + 0.3), n, 6.4, 3.0, 1.0, 6),
                                                     _sign("杏壇門", at(GATE, 0, GATE_HALF[1] + 0.3), n, 4.6, 2.4, 0.8, 6)])


def plan(site: Site) -> list[Monument]:
    return [tokyo_dome(site), big_wheel(site), nikolai(site), seido(site)]
