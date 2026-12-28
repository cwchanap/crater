"""Plan side of the sights made by hand in Shimbashi and Shiodome: the steam engine on the square that is named after it, and
the great clock at the foot of Nippon Television. See handmade.py."""
import numpy as np
import shapely

from handmade import Monument, Site
from monuments_shibuya import board

# the middle of the engine, the way one looks who stands before its left side, and half its length and width with the fence (m)
ENGINE, ENGINE_FACING, YARD = (5152.0, 2551.0), (-0.31, 0.951), (8.6, 3.2)
CLOCK, CLOCK_FACING, CLOCK_HALF = (5374.1, 2875.6), (0.832, 0.554), (8.6, 1.9)


def _around(middle: tuple, facing: tuple, half: tuple):
    v = np.asarray(facing) / np.linalg.norm(facing)
    u = np.array((v[1], -v[0]))
    return shapely.Polygon([np.asarray(middle) + u * i * half[0] + v * j * half[1] for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def engine() -> Monument:
    """C11 292 on a piece of track of its own, where everybody in Shimbashi meets."""
    yard = _around(ENGINE, ENGINE_FACING, YARD)
    v = np.asarray(ENGINE_FACING)
    u = np.array((v[1], -v[0]))
    # the number on the side of its cab, seen from the square and from the station
    plates = []
    for k in (-1, 1):
        at = np.asarray(ENGINE) + v * k * 1.36 - u * 3.55
        side = (at - u * k, at + u * k)
        plates.append(board(side, 0.5, 2.42, 1.1, 0.3, "C11 292", 0, 0.04))
    return Monument("steam_engine", *ENGINE, {"middle": ENGINE, "facing": ENGINE_FACING, "yard": YARD}, solids=[(yard, 4.0)], replaces=yard.buffer(1.0),
                    clear=yard.buffer(5.0), paved=yard.buffer(4.0), signs=plates)


def clock() -> Monument:
    """The copper clockwork, as high as a house, that stands before the television station."""
    foot = _around(CLOCK, CLOCK_FACING, CLOCK_HALF)
    before = _around(np.asarray(CLOCK) + np.asarray(CLOCK_FACING) * 6.0, CLOCK_FACING, (CLOCK_HALF[0], 5.0))
    return Monument("great_clock", *CLOCK, {"middle": CLOCK, "facing": CLOCK_FACING}, solids=[(foot, 12.0)], replaces=foot.buffer(0.5), clear=foot.union(before),
                    paved=before)


def plan(_: Site) -> list[Monument]:
    return [engine(), clock()]
