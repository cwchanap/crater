"""Plan side of the models made by hand from Ichigaya to Iidabashi: where each stands and what it takes up. See
handmade.py."""
import numpy as np
import shapely

from handmade import Monument, Site
from monuments_shibuya import footprint, standing_at
from monuments_shinjuku import _sign

# the canal cafe's deck: its ends along the bank, and how far it reaches out over the moat to the right of that way
DECK, REACH = ((3820.0, -1108.5), (3840.0, -1096.8)), 8.0
# where its boats lie
BOATS = [(3806.0, -1094.0, 0.4), (3810.5, -1088.5, 0.7), (3816.0, -1086.0, 0.2), (3823.0, -1080.0, 1.0), (3799.0, -1084.0, 0.5),
         (3829.0, -1069.0, 1.9), (3808.0, -1062.0, 2.6), (3792.0, -1058.0, 0.9)]
# a point in the shrine's hall, its middle, the way it faces, and half its length and depth
SHRINE, HALL, HALL_FACING, HALL_HALF = (4191.0, -1110.0), (4192.0, -1106.0), (-0.1287, 0.9917), (9.0, 7.0)


def canal_cafe() -> Monument:
    a, b = np.asarray(DECK, float)
    u = (b - a) / np.linalg.norm(b - a)
    out = np.array((-u[1], u[0]))
    deck = shapely.Polygon([a, b, b + out * REACH, a + out * REACH])
    middle = (a + b) / 2 + out * REACH / 2
    return Monument("canal_cafe", *middle, {"x": round(float(middle[0]), 2), "z": round(float(middle[1]), 2), "axis": u.round(4).tolist(),
                                            "half": [round(float(np.linalg.norm(b - a)) / 2, 2), REACH / 2], "boats": BOATS},
                    solids=[(deck, 1.0)], clear=deck.buffer(2.0),
                    signs=[_sign("CANAL CAFE", middle + out * (REACH / 2 + 0.1), out, 0.55, 5.0, 0.5, 7)])


def daijingu(site: Site) -> Monument:
    """The hall of worship of Tokyo Daijingu under its copper roof."""
    solid = standing_at(site, *SHRINE)
    n = np.asarray(HALL_FACING)
    u = np.array((n[1], -n[0]))
    s, t = HALL_HALF
    hall = shapely.Polygon([np.asarray(HALL) + u * i * s + n * j * t for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    return Monument("daijingu", *HALL, {"x": HALL[0], "z": HALL[1], "axis": u.tolist(), "half": HALL_HALF},
                    solids=[(hall, 9.0)], replaces=footprint(solid), clear=hall.buffer(4.0))


def plan(site: Site) -> list[Monument]:
    return [canal_cafe(), daijingu(site)]
