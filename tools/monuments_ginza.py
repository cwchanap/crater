"""Plan side of the models made by hand in Ginza: where each stands and what it takes up. See handmade.py."""
import numpy as np
import shapely

from common import overture, primary_name
from handmade import Monument, Site
from monuments_shibuya import outline

WAKO = "和光"
# the middle of the clock tower, over the corner that is rounded towards the crossing
CLOCK, CROSSING = (5834.5, 2043.5), (5858.0, 2080.0)


def wako() -> Monument:
    """The Wako building, whose clock looks over the crossing of Ginza 4-chome."""
    plan = next(row["geom"] for row in overture("building") if primary_name(row) == WAKO)
    way = np.subtract(CROSSING, CLOCK) / np.linalg.norm(np.subtract(CROSSING, CLOCK))
    return Monument("wako", *CLOCK, {"ring": outline(plan, 0.2), "clock": CLOCK, "facing": way.round(4).tolist()}, solids=[(plan, 28.0)],
                    replaces=shapely.union(plan.buffer(1.0), shapely.box(5813, 2018, 5850, 2050).intersection(plan.buffer(3.0))),
                    clear=plan.buffer(3.0))


def plan(_: Site) -> list[Monument]:
    return [wako()]
