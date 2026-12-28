"""Plan side of the models made by hand from the National Diet to Hibiya Park: where each stands and what it takes up. See
handmade.py."""
import numpy as np
import shapely

from common import overture, primary_name
from handmade import Monument, Site
from monuments_shibuya import outline

DIET, JUSTICE = "国会議事堂", "法務省旧本館"
# the way the front of each looks: over the avenue to the palace, and over Sakurada-dori
DIET_FACING, JUSTICE_FACING = (0.9754, -0.2203), (-0.8824, -0.4705)
# the middle of the great fountain and how far out its basin reaches
FOUNTAIN, BASIN = (5089.6, 1830.3), 15.0


def _mapped(name: str):
    """The outline of a building as the map has it, its courts filled."""
    return shapely.Polygon(next(row["geom"] for row in overture("building") if primary_name(row) == name).exterior)


def _facing(name: str, facing: tuple) -> tuple:
    """(the outline, the middle of the rectangle round it, half its length and depth as seen from its front)."""
    plan = _mapped(name)
    middle = np.asarray(shapely.minimum_rotated_rectangle(plan).centroid.coords[0])
    n = np.asarray(facing)
    away = np.asarray(plan.exterior.coords) - middle
    half = np.abs(away @ np.array((n[1], -n[0]))).max(), np.abs(away @ n).max()
    return plan, middle.round(2).tolist(), [round(float(v), 2) for v in half]


def diet() -> Monument:
    """The National Diet Building: granite wings of three storeys and a stepped pyramid over the middle."""
    plan, middle, half = _facing(DIET, DIET_FACING)
    return Monument("diet", *middle, {"ring": outline(plan, 1.5), "middle": middle, "half": half, "facing": DIET_FACING},
                    solids=[(plan, 21.0)], replaces=plan.buffer(2.0), clear=plan.buffer(4.0), node="diet")


def justice() -> Monument:
    """The red brick building of the Ministry of Justice."""
    plan, middle, half = _facing(JUSTICE, JUSTICE_FACING)
    attic = max(getattr(plan.buffer(-2.2, join_style="mitre"), "geoms", [plan.buffer(-2.2, join_style="mitre")]), key=lambda part: part.area)
    return Monument("justice", *middle, {"ring": outline(plan, 0.8), "attic": outline(attic, 0.8), "middle": middle, "half": half,
                                         "facing": JUSTICE_FACING},
                    solids=[(plan, 14.0)], replaces=plan.buffer(2.0), clear=plan.buffer(4.0))


def fountain() -> Monument:
    """The great fountain of Hibiya Park, three bowls one over the other."""
    basin = shapely.Point(FOUNTAIN).buffer(BASIN)
    return Monument("hibiya_fountain", *FOUNTAIN, {"middle": FOUNTAIN, "radius": BASIN}, solids=[(basin, 1.0)], paved=basin.buffer(14.0),
                    clear=basin.buffer(12.0))


def plan(_: Site) -> list[Monument]:
    return [diet(), justice(), fountain()]
