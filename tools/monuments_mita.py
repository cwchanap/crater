"""Plan side of the sights made by hand in Mita: Keio's old library and the Mitsui Club. See handmade.py."""
import numpy as np
import shapely

from common import rings
from handmade import Monument, Site, rectangle
from monuments_shibuya import footprint, standing_at

# a point in each of the houses, and which way its front looks
LIBRARY, LIBRARY_FACING = (3912.0, 4500.0), (-0.087, 0.996)
CLUB, CLUB_FACING = (3645.0, 4258.0), (0.061, -0.998)
# the stair tower at the library's corner, and how far it reaches (m)
TURRET, TURRET_REACH = (3932.2, 4508.4), 3.4
# the gable with its door: half its width, how far it stands out before the front, and how deep it is (m)
GABLE = (4.6, 1.4, 7.4)


def library(site: Site) -> Monument:
    """Keio's library of 1912: red brick with bands of white stone, steep slate roofs and a turret with eight sides."""
    solid = standing_at(site, *LIBRARY)
    turret = shapely.Point(TURRET).buffer(TURRET_REACH, quad_segs=2)
    hall = max(shapely.get_parts(shapely.simplify(solid["geom"].difference(turret.buffer(1.0)), 0.5)), key=lambda part: part.area)
    middle, front = np.round(hall.centroid.coords[0], 2), np.asarray(LIBRARY_FACING)
    right = np.array((front[1], -front[0]))
    # to the right of the middle, and before it, as one who faces the front sees it
    away = (np.asarray(hall.exterior.coords) - middle) @ np.stack((right, front), 1)
    half, out, deep = GABLE
    gable = [round(float(v), 2) for v in ((away[:, 0].min() + away[:, 0].max()) / 2 - 1.0, away[:, 1].max() + out)]
    porch = rectangle(middle + right * gable[0] + front * (gable[1] - deep / 2), right, (half, deep / 2))
    whole = shapely.union_all([solid["geom"], turret, porch])
    spec = {"middle": middle.tolist(), "facing": LIBRARY_FACING, "ring": rings(hall)[0], "turret": [*TURRET, TURRET_REACH], "eaves": 11.5,
            "gable": [*gable, half, deep]}
    return Monument("library", *middle, spec, solids=[(whole, 18.0)], replaces=footprint(solid).union(turret.buffer(0.3)), clear=whole.buffer(3.0))


def club(site: Site) -> Monument:
    """The Mitsui Club of 1913, a white palace with a dome."""
    solid = standing_at(site, *CLUB)
    walls = shapely.simplify(solid["geom"], 0.4)
    middle = walls.centroid
    spec = {"middle": [round(middle.x, 2), round(middle.y, 2)], "facing": CLUB_FACING, "rings": rings(walls), "height": 13.4, "dome": 5.2, "tone": "white"}
    return Monument("villa", middle.x, middle.y, spec, solids=[(solid["geom"], 13.4)], replaces=footprint(solid), clear=walls.buffer(3.0))


def plan(site: Site) -> list[Monument]:
    return [library(site), club(site)]
