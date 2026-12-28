"""Plan side of the sights made by hand in Roppongi: Mori Tower and the spider at its foot, Midtown Tower with 21_21 Design
Sight in its garden, and the tower of Azabudai Hills. See handmade.py."""
import numpy as np
import shapely
from shapely.affinity import scale

from common import GLASS
from handmade import Monument, Site, mapped, seen_from
from monuments_shibuya import WHITE, block, joint, outline, tower

# a point in each of the towers, and how high they are (m)
MORI, MIDTOWN, AZABUDAI = ((2602.0, 3278.0), 238.0), ((2783.0, 2649.0), 248.0), ((3630.0, 3235.0), 325.2)
SILVER, PALE, STEEL = (176, 190, 204), (196, 206, 214), (208, 212, 216)
# the outline of Azabudai's tower grows and shrinks with the height (m)
SWELL = ((0.0, 0.95), (45.0, 1.0), (150.0, 1.0), (225.0, 0.965), (278.0, 0.91), (308.0, 0.85), (325.2, 0.79))
# the spider's body stands over this point on the terrace, and how far its feet reach
SPIDER, REACH = (2636.0, 3216.0), 4.9
# the two plates of 21_21's roof: from where they meet, the far tip last
PLATES = (((2688.0, 2488.0), (2689.0, 2499.0), (2681.0, 2513.0), (2668.0, 2517.0)), ((2691.0, 2488.0), (2692.5, 2498.0), (2718.0, 2500.0), (2742.0, 2490.0)))


def mori_tower() -> Monument:
    where, top = MORI
    base = mapped(where)
    shaft = base.buffer(-14.0).buffer(5.5, quad_segs=3)
    blocks = [block(base, 0.0, 26.0, GLASS, SILVER, STEEL), joint(base.buffer(-4.0), 26.0, 30.0), block(shaft, 30.0, 104.0, GLASS, SILVER, STEEL, STEEL),
              block(shaft.buffer(-0.8), 104.0, 107.0, GLASS, (120, 130, 142)), block(shaft, 107.0, 206.0, GLASS, SILVER, STEEL, STEEL),
              joint(shaft, 206.0, 210.0), block(shaft.buffer(-1.6), 210.0, top, GLASS, PALE, WHITE, STEEL)]
    return tower("mori-tower", [(base, 26.0), (shaft, top)], blocks)


def spider() -> Monument:
    at = shapely.Point(SPIDER)
    turn = np.radians((20.0, 62.0, 112.0, 156.0, 204.0, 248.0, 298.0, 340.0))
    feet = [(round(float(np.sin(k)) * REACH, 2), round(float(np.cos(k)) * REACH, 2)) for k in turn]
    return Monument("spider", *SPIDER, {"middle": SPIDER, "facing": (0.51, -0.86), "feet": feet},
                    solids=[(shapely.Point(SPIDER[0] - s * 0.86 + t * 0.51, SPIDER[1] - s * 0.51 - t * 0.86).buffer(0.25, quad_segs=1), 3.0) for s, t in feet],
                    clear=at.buffer(REACH + 3.0), paved=at.buffer(REACH + 2.0))


def midtown_tower() -> Monument:
    where, top = MIDTOWN
    plan = mapped(where)
    shaft = plan.buffer(-1.4, join_style="mitre")
    blocks = [block(plan, 0.0, 24.0, GLASS, (152, 162, 172), WHITE), block(shaft, 24.0, 232.0, GLASS, PALE, WHITE, (226, 227, 224)),
              joint(shaft, 232.0, 235.0), block(shaft.buffer(-2.0, join_style="mitre"), 235.0, top, GLASS, PALE, WHITE, (226, 227, 224))]
    return tower("midtown-tower", [(plan, top)], blocks)


def design_sight() -> Monument:
    """Two sheets of folded steel that come down to the lawn; the galleries are under the ground."""
    whole = mapped((2700.0, 2497.0))
    middle = whole.representative_point()
    return Monument("design_sight", middle.x, middle.y, {"plates": PLATES}, solids=[(shapely.Polygon(plate).buffer(-0.3), 4.8) for plate in PLATES],
                    replaces=whole.buffer(1.0), clear=whole.buffer(3.0))


def azabudai_tower() -> Monument:
    """A tower like a bud: its four sides swell and close towards the top, highest in the middle of each."""
    where, top = AZABUDAI
    plan = shapely.Polygon(outline(mapped(where).segmentize(9.0), 0.0))
    middle = plan.centroid
    rings = [[[round(x, 2), round(z, 2)] for x, z in scale(plan, k, k, origin=middle).exterior.coords[:-1]] for _, k in SWELL]
    axis = seen_from(plan, (0.0, 1.0))[0]
    corner = np.asarray(shapely.minimum_rotated_rectangle(plan).exterior.coords[0]) - axis
    away = np.asarray(rings[0]) - np.asarray((middle.x, middle.y))
    turn = np.arctan2(away[:, 1], away[:, 0]) - np.arctan2(corner[1], corner[0])
    crown = [round(float(top - 9.0 * np.cos(2.0 * k) ** 2), 2) for k in turn]
    spec = {"key": "azabudai", "rings": rings, "heights": [y for y, _ in SWELL[:-1]], "crown": crown, "rgb": (204, 216, 224)}
    return Monument("bud_tower", middle.x, middle.y, spec, solids=[(plan, top)], replaces=plan.buffer(0.3))


def plan(_: Site) -> list[Monument]:
    return [mori_tower(), spider(), midtown_tower(), design_sight(), azabudai_tower()]
