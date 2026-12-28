"""Plan side of the sights made by hand in Mita: Keio's old library and the Mitsui Club. See handmade.py."""
import shapely

from common import rings
from handmade import Monument, Site
from monuments_shibuya import footprint, standing_at

# a point in each of the houses, and which way its front looks
LIBRARY, LIBRARY_FACING = (3912.0, 4500.0), (-0.087, 0.996)
CLUB, CLUB_FACING = (3645.0, 4258.0), (0.061, -0.998)
# the stair tower at the library's corner, and how far it reaches (m)
TURRET, TURRET_REACH = (3932.2, 4508.4), 3.4


def library(site: Site) -> Monument:
    """Keio's library of 1912: red brick with bands of white stone, steep slate roofs and a turret with eight sides."""
    solid = standing_at(site, *LIBRARY)
    turret = shapely.Point(TURRET).buffer(TURRET_REACH, quad_segs=2)
    hall = max(shapely.get_parts(shapely.simplify(solid["geom"].difference(turret.buffer(1.0)), 0.5)), key=lambda part: part.area)
    middle = hall.centroid
    spec = {"middle": [round(middle.x, 2), round(middle.y, 2)], "facing": LIBRARY_FACING, "ring": rings(hall)[0], "turret": [*TURRET, TURRET_REACH], "eaves": 11.5}
    return Monument("library", middle.x, middle.y, spec, solids=[(solid["geom"].union(turret), 18.0)], replaces=footprint(solid).union(turret.buffer(0.3)),
                    clear=solid["geom"].buffer(3.0))


def club(site: Site) -> Monument:
    """The Mitsui Club of 1913, a white palace with a dome."""
    solid = standing_at(site, *CLUB)
    walls = shapely.simplify(solid["geom"], 0.4)
    middle = walls.centroid
    spec = {"middle": [round(middle.x, 2), round(middle.y, 2)], "facing": CLUB_FACING, "rings": rings(walls), "height": 13.4, "dome": 5.2, "tone": "white"}
    return Monument("villa", middle.x, middle.y, spec, solids=[(solid["geom"], 13.4)], replaces=footprint(solid), clear=walls.buffer(3.0))


def plan(site: Site) -> list[Monument]:
    return [library(site), club(site)]
