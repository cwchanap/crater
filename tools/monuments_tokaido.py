"""Plan side of the models made by hand along the old Tokaido from Shinagawa to Suzugamori: where each stands and what it
takes up. See handmade.py."""
import numpy as np
import shapely

from handmade import Monument, Site
from monuments_shinjuku import _sign

# Shinagawa Shrine: its stone gate at the street, and the small Mount Fuji beside the steps with its stations
GATE, FUJI, FUJI_RADIUS, FUJI_HEIGHT = (3630.5, 7943.5), (3612.0, 7954.0), 10.5, 7.0
# the ends of the footbridge to Ebara Shrine over the Meguro River
BRIDGE, BRIDGE_HALF = ((3927.0, 8143.0), (3921.0, 8110.0)), 2.6
# Honsenji's bronze Jizo, one of the six at the old roads out of Edo; Ryoma at twenty; the stone where Suzugamori was
JIZO, RYOMA, STONE = (3939.0, 8931.5), (3491.5, 10226.0), (3255.0, 10879.0)
EAST, WEST = (1.0, 0.0), (-1.0, 0.0)
RIVERWARDS = (-0.94, -0.34)


def _square(at: tuple, half: float):
    return shapely.Point(at).buffer(half, cap_style="square")


def shrine_gate() -> Monument:
    x, z = GATE
    posts = [(shapely.Point(x, z + k * 2.6).buffer(0.5, quad_segs=2), 5.0) for k in (-1, 1)]
    signs = [_sign("品川神社", (x + 0.3, z), EAST, 4.55, 1.0, 0.62, 7)]
    return Monument("dragon_gate", x, z, {"x": x, "z": z, "half": 2.6}, solids=posts, clear=_square(GATE, 5.0), signs=signs)


def small_fuji() -> Monument:
    ground = shapely.Point(FUJI).buffer(FUJI_RADIUS - 1.0, quad_segs=4)
    x, z = FUJI
    return Monument("small_fuji", x, z, {"x": x, "z": z, "radius": FUJI_RADIUS, "height": FUJI_HEIGHT},
                    solids=[(ground, FUJI_HEIGHT)], replaces=ground.buffer(2.0), clear=ground.buffer(2.5))


def red_bridge() -> Monument:
    """The vermilion railings and posts of the footbridge; one walks on the street's own ground."""
    a, b = np.array(BRIDGE[0]), np.array(BRIDGE[1])
    line = shapely.LineString(BRIDGE)
    rails = [(line.parallel_offset(BRIDGE_HALF, side).buffer(0.14, cap_style="flat"), 1.2) for side in ("left", "right")]
    way = line.buffer(BRIDGE_HALF, cap_style="flat")
    x, z = (a + b) / 2
    return Monument("red_bridge", float(x), float(z), {"from": BRIDGE[0], "to": BRIDGE[1], "half": BRIDGE_HALF},
                    solids=rails, paved=way, clear=line.buffer(BRIDGE_HALF + 2.0),
                    walks=[[*BRIDGE[0], *BRIDGE[1]]])


def statues() -> list[Monument]:
    return [Monument("jizo", *JIZO, {"at": JIZO, "facing": EAST}, solids=[(_square(JIZO, 1.7), 5.0)], clear=_square(JIZO, 4.0),
                     replaces=_square(JIZO, 2.2)),
            Monument("ryoma", *RYOMA, {"at": RYOMA, "facing": RIVERWARDS}, solids=[(_square(RYOMA, 0.8), 3.8)],
                     clear=_square(RYOMA, 5.0)),
            Monument("old_stone", *STONE, {"at": STONE, "facing": WEST}, solids=[(_square(STONE, 1.3), 4.0)],
                     clear=_square(STONE, 4.0), signs=[_sign("鈴ヶ森刑場跡", (STONE[0] - 0.34, STONE[1]), WEST, 2.2, 0.62, 2.2, 7) | {"v": 1}])]


def plan(_: Site) -> list[Monument]:
    return [shrine_gate(), small_fuji(), red_bridge(), *statues()]
