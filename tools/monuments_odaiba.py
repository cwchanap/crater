"""Plan side of the models made by hand in Odaiba and on the way there: where each stands and what it takes up. See
handmade.py."""
import shapely

import rainbow
from handmade import Monument, Site, mapped
from monuments_shibuya import outline

# the ball of Fuji Television: a point under it, and between which heights it hangs (m)
BALL, BALL_FROM, BALL_TO = (6705.0, 6991.0), 81.5, 113.5
# the Statue of Liberty has the water at her back
LIBERTY, LIBERTY_FACING = (6450.5, 6893.5), (0.55, 0.835)
ROBOT, ROBOT_FACING = (6780.5, 7274.5), (0.03, 1.0)
FLAME, FLAME_FACING = (6642.0, 7306.0), (0.0, 1.0)
CHIMNEY, CHIMNEY_TOP = (4914.0, 6481.0), 130.0


def ball(site: Site) -> Monument:
    """The round observatory that hangs between the frames of Fuji Television."""
    plan = mapped(BALL)
    over = max((s for s in site.solids if s["y0"] == 0 and s["geom"].contains(shapely.Point(BALL))), key=lambda s: s["y1"])
    middle = plan.centroid
    spec = {"middle": [round(middle.x, 2), round(middle.y, 2)], "facing": (0.0, 1.0), "from": BALL_FROM, "to": BALL_TO}
    return Monument("ball", middle.x, middle.y, spec, stands_for=[over["key"]])


def standing(model: str, at: tuple, facing: tuple, reach: float, height: float) -> Monument:
    """A statue on a base `reach` m to either side, with paving round it."""
    base = shapely.Point(at).buffer(reach, quad_segs=2)
    return Monument(model, *at, {"middle": at, "facing": facing}, solids=[(base, height)], replaces=base.buffer(0.5), clear=base.buffer(5.0),
                    paved=base.buffer(6.0))


def chimney() -> Monument:
    """The waste incineration plant's chimney, seen from all round the bay."""
    plan = mapped(CHIMNEY).buffer(0.5)
    return Monument("chimney", *CHIMNEY, {"ring": outline(plan, 0.3), "height": CHIMNEY_TOP}, solids=[(plan, CHIMNEY_TOP)], replaces=plan.buffer(0.6))


def plan(site: Site) -> list[Monument]:
    return [*rainbow.plan(), ball(site), standing("liberty", LIBERTY, LIBERTY_FACING, 3.0, 5.0), standing("robot", ROBOT, ROBOT_FACING, 5.6, 8.0),
            standing("flame", FLAME, FLAME_FACING, 2.6, 9.0), chimney()]
