"""Plan side of the models made by hand from the National Diet to Hibiya Park: where each stands and what it takes up. See
handmade.py."""
import numpy as np
import shapely

from common import rings
from handmade import Monument, Site, mapped, seen_from
from monuments_harajuku import Axes
from monuments_shibuya import footprint, outline, standing_at

DIET, JUSTICE = "国会議事堂", "法務省旧本館"
# the way the front of each looks: over the avenue to the palace, and over Sakurada-dori
DIET_FACING, JUSTICE_FACING = (0.9754, -0.2203), (-0.8824, -0.4705)
# the middle of the great fountain and how far out its basin reaches
FOUNTAIN, BASIN = (5089.6, 1830.3), 15.0


def diet() -> Monument:
    """The National Diet Building: granite wings of three storeys and a stepped pyramid over the middle."""
    plan = mapped(DIET)
    middle, half = seen_from(plan, DIET_FACING)
    return Monument("diet", *middle, {"ring": outline(plan, 1.5), "middle": middle, "half": half, "facing": DIET_FACING},
                    solids=[(plan, 21.0)], replaces=plan.buffer(2.0), clear=plan.buffer(4.0), node="diet")


def justice() -> Monument:
    """The red brick building of the Ministry of Justice."""
    plan = mapped(JUSTICE)
    middle, half = seen_from(plan, JUSTICE_FACING)
    attic = max(getattr(plan.buffer(-2.2, join_style="mitre"), "geoms", [plan.buffer(-2.2, join_style="mitre")]), key=lambda part: part.area)
    return Monument("justice", *middle, {"ring": outline(plan, 0.8), "attic": outline(attic, 0.8), "middle": middle, "half": half,
                                         "facing": JUSTICE_FACING},
                    solids=[(plan, 14.0)], replaces=plan.buffer(2.0), clear=plan.buffer(4.0))


def fountain() -> Monument:
    """The great fountain of Hibiya Park, three bowls one over the other."""
    basin = shapely.Point(FOUNTAIN).buffer(BASIN)
    return Monument("hibiya_fountain", *FOUNTAIN, {"middle": FOUNTAIN, "radius": BASIN}, solids=[(basin, 1.0)], paved=basin.buffer(14.0),
                    clear=basin.buffer(12.0))


def public_hall(site: Site) -> Monument:
    block = standing_at(site, 4980, 2051)
    base = block["geom"]
    origin, axis = (4982.8, 2044.9), (-0.436, 0.899)
    axes = Axes(origin, axis)
    piers = [(s, 0.45, 17.7, 18.8, 24.1) for s in np.linspace(-28.7, 7.8, 11)]
    spec = {"ring": rings(base)[0], "origin": origin, "axis": axis, "piers": piers}
    front = [(axes.rect(s - half, s + half, a, b), top) for s, half, a, b, top in piers]
    return Monument("hibiya_hall", *base.centroid.coords[0], spec,
                    solids=[(base, block["y1"]), *front], replaces=footprint(block))


def plan(site: Site) -> list[Monument]:
    return [diet(), justice(), fountain(), public_hall(site)]
