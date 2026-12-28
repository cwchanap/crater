"""Plan side of the sight made by hand in Shirokane, the Teien Art Museum. See handmade.py."""
import shapely

from common import rings
from handmade import Monument, Site
from monuments_shibuya import footprint, standing_at

# points in the parts of the old palace of Prince Asaka, round its court
PALACE, PALACE_FACING = ((1700.0, 5910.0), (1712.0, 5880.0), (1688.0, 5882.0)), (0.09, 0.996)


def plan(site: Site) -> list[Monument]:
    parts = {solid["key"]: solid for solid in (standing_at(site, *at) for at in PALACE)}.values()
    whole = max(shapely.get_parts(shapely.union_all([solid["geom"].buffer(0.3, join_style="mitre") for solid in parts])), key=lambda part: part.area)
    walls = shapely.simplify(whole.buffer(-0.25, join_style="mitre"), 0.4)
    middle = walls.centroid
    spec = {"middle": [round(middle.x, 2), round(middle.y, 2)], "facing": PALACE_FACING, "rings": rings(walls), "height": 11.8, "dome": 0.0, "tone": "cream"}
    return [Monument("villa", middle.x, middle.y, spec, solids=[(walls, 11.8)], replaces=shapely.union_all([footprint(solid) for solid in parts]), clear=walls.buffer(3.0))]
