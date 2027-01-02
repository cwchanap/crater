"""Plan side of the models made by hand from Shinsaibashi to Amerikamura: where each stands and what it takes up. See handmade.py."""
import numpy as np
import shapely

from handmade import Monument, Site
from monuments_osaka import beside_wall, ginkgos, lanes, pavements
from monuments_shibuya import board, outline, standing_at, wall

NORTH, EAST, SOUTH, WEST = (0, -1), (1, 0), (0, 1), (-1, 0)

LANES = [
    ("心斎橋筋", [(-20020.9, -500.0), (-20019.4, -597.4), (-20018.4, -690.0)], 13.5),
    ("心斎橋筋", [(-20018.3, -697.0), (-20017.3, -860.0), (-20016.2, -926.0)], 13.5),
]
MIDOSUJI = [[(x, -985.0), (x, -512.0)] for x in (-20095.0, -20102.3, -20121.3, -20129.2)]
# Daimaru: points in its tower and in the front that was kept, and the height of that front
STORE, STORE_FRONT, STORE_LOW = (-20050.0, -740.0), (-20085.0, -730.0), 31.0
# Triangle Park between its three streets, and the steps along its west side
PARK = [(-20336.0, -631.5), (-20322.0, -613.5), (-20337.6, -612.6)]
LIBERTY = (-20358.5, -693.0)
# the lamps in the shape of men along Amerikamura's streets
LAMP_MEN = [(-20331.5, -637.0), (-20323.5, -626.5), (-20316.0, -617.0), (-20339.5, -606.5), (-20299.0, -611.3), (-20282.0, -611.3), (-20262.0, -611.3), (-20241.0, -611.3),
            (-20337.0, -655.0), (-20337.6, -680.0)]


def store(site: Site) -> Monument:
    """Daimaru: Vories' front of 1933, brick over stone with pointed tracery, and the new house that rises behind it."""
    tower = standing_at(site, *STORE)
    whole = shapely.union_all([tower["geom"], standing_at(site, *STORE_FRONT)["geom"]]).buffer(1.0, join_style="mitre").buffer(-1.0, join_style="mitre")
    x0, z0, x1, z1 = whole.bounds
    ring = outline(shapely.box(x0, z0, x1, z1), 0.5)
    back = [list(p) for p in shapely.box(x0 + 9.0, z0 + 4.0, x1 - 3.0, z1 - 4.0, ccw=False).exterior.coords[:-1]]
    west = wall(ring, WEST)
    door, along = (west[0] + west[1]) / 2, (west[1] - west[0]) / np.linalg.norm(west[1] - west[0])
    signs = [board(west, 0.5, 20.0, 12.0, 2.6, "大丸", 7, 0.9), board(wall(ring, EAST), 0.5, 7.2, 12.0, 1.6, "心斎橋 大丸", 7, 0.9)]
    return Monument("gothic_store", (x0 + x1) / 2, (z0 + z1) / 2, {"ring": ring, "top": STORE_LOW, "back": back, "high": tower["y1"], "front": [p.tolist() for p in west]},
                    solids=[(shapely.Polygon(ring), STORE_LOW), (beside_wall(door - along * 7.4, door + along * 7.4, 0.5), 24.0)], replaces=shapely.box(x0, z0, x1, z1).buffer(0.1), signs=signs)


def park() -> list[Monument]:
    """Triangle Park, where Amerikamura sits on the steps, and its lamps."""
    shape = shapely.Polygon(PARK)
    a, _, c = np.asarray(PARK)
    u = (c - a) / np.linalg.norm(c - a)
    n = np.array((u[1], -u[0]))
    b, d = a + u * 5.0, c - u * 1.5
    steps = shapely.Polygon([b + n * 0.3, d + n * 0.3, d + n * 2.7, b + n * 2.7])
    made = [Monument("triangle_park", *shape.centroid.coords[0], {"from": b.round(2).tolist(), "to": d.round(2).tolist(), "facing": n.round(4).tolist()},
                     solids=[(steps, 1.3)], paved=shape.buffer(1.5), clear=shape.buffer(1.0), lamps=[(-20332.0, -620.0), (-20327.0, -615.0)])]
    for i, (x, z) in enumerate(LAMP_MEN):
        turn = i * 1.3
        made.append(Monument("lamp_man", x, z, {"at": (x, z), "facing": [round(float(np.sin(turn)), 4), round(float(np.cos(turn)), 4)], "look": i},
                             solids=[(shapely.Point(x, z).buffer(0.5, quad_segs=1), 4.0)], clear=shapely.Point(x, z).buffer(1.2), lamps=[(x, z)]))
    return made


def plan(site: Site) -> list[Monument]:
    roof = standing_at(site, *LIBERTY)["y1"]
    return [*lanes(site, LANES), *pavements(site), store(site), *park(), Monument("liberty", *LIBERTY, {"at": LIBERTY, "roof": roof, "facing": (0.5, 0.866)}),
            ginkgos(site, MIDOSUJI)]
