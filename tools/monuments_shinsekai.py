"""Plan side of the models made by hand in Shinsekai: where each stands and what it takes up. See handmade.py."""
import numpy as np
import shapely

from handmade import Monument, Site, beside, mapped, rectangle
from monuments_osaka import arch, giant, house, lanes, pavements, ring_of
from monuments_shibuya import blade, board, on_wall, wall

NORTH, EAST, SOUTH, WEST = (0, -1), (1, 0), (0, 1), (-1, 0)

# Tsutenkaku: its middle, the way its east side is, and the metres from there to the middle of its feet
TOWER, TOWER_AXIS, FEET, TOWER_TOP = (-19565.1, 1549.0), (0.9636, 0.2673), 10.4, 108.0
LANES = [
    ("新世界市場", [(-19661.0, 1535.0), (-19630.0, 1421.0)], 8.5),
    ("ジャンジャン横丁", [(-19564.3, 1779.0), (-19591.2, 1874.5)], 7.6),
    ("ジャンジャン横丁", [(-19592.0, 1878.0), (-19602.0, 1912.0)], 7.6),
]
# houses on the two streets south of the tower: a point in each
COOK_HOUSE, GAME_HOUSE, SHOW_HOUSE, SKEWER_HOUSE, CORNER_HOUSE = (-19578.0, 1617.0), (-19572.0, 1640.0), (-19610.0, 1625.0), (-19595.0, 1684.0), (-19605.0, 1470.0)
ZOO_GATE, JANJAN = (-19468.0, 1740.3), (-19563.6, 1776.0)


def tsutenkaku() -> list[Monument]:
    """The tower of 1956 on four feet, with a street between them, and Billiken under it."""
    at = lambda s, t: beside(TOWER, TOWER_AXIS, s, t)
    u, v = np.asarray(TOWER_AXIS), np.array((-TOWER_AXIS[1], TOWER_AXIS[0]))
    foot = [(rectangle(at(s * FEET, t * FEET), TOWER_AXIS, (2.0, 2.0)), 9.0) for s in (-1, 1) for t in (-1, 1)]
    ground = rectangle(TOWER, TOWER_AXIS, (13.0, 13.0))
    lift, luck = shapely.Point(at(FEET, 0.0)).buffer(2.4, quad_segs=4), rectangle(at(-FEET, 0.0), TOWER_AXIS, (1.15, 1.15))
    signs = []
    for n, name, colour in ((v, "通天閣", 4), (-v, "通天閣", 4), (u, "大阪", 0), (-u, "大阪", 0)):
        x, z = np.asarray(TOWER) + n * 8.2
        signs.append({"t": name, "x": round(float(x), 2), "z": round(float(z), 2), "y": 51.0, "nx": round(float(n[0]), 4), "nz": round(float(n[1]), 4),
                      "w": 6.4, "h": 26.0 if len(name) > 2 else 20.0, "v": 1, "c": colour, "k": 4})
        x, z = np.asarray(TOWER) + n * 10.5
        signs.append({"t": "TSUTENKAKU", "x": round(float(x), 2), "z": round(float(z), 2), "y": 11.2, "nx": round(float(n[0]), 4), "nz": round(float(n[1]), 4),
                      "w": 12.0, "h": 1.7, "v": 0, "c": 5, "k": 4})
    return [
        Monument("tsutenkaku", *TOWER, {"at": TOWER, "axis": TOWER_AXIS, "feet": FEET, "top": TOWER_TOP}, solids=[*foot, (lift, 9.0)],
                 replaces=mapped("通天閣").buffer(1.5), clear=ground, overhead=ground, roofs=[(rectangle(TOWER, TOWER_AXIS, (10.0, 10.0)), 8.4)],
                 lamps=[at(s, t) for s in (-7, 7) for t in (-7, 7)], signs=signs, node="tsutenkaku"),
        Monument("billiken", *at(-FEET, 0.0), {"at": at(-FEET, 0.0), "facing": TOWER_AXIS, "base": 1.3, "size": 1.5}, solids=[(luck, 4.0)],
                 signs=[{"t": "ビリケン", "x": at(-FEET + 1.12, 0)[0], "z": at(-FEET + 1.12, 0)[1], "y": 0.75, "nx": TOWER_AXIS[0], "nz": TOWER_AXIS[1], "w": 1.5,
                         "h": 0.42, "v": 0, "c": 2, "k": 6}]),
    ]


def streets(site: Site) -> list[Monument]:
    """The loud fronts on the way to the tower."""
    of = lambda at: ring_of(site, at)
    return [
        house(site, "cook-house", COOK_HOUSE, (238, 190, 60), top=14.0,
              signs=lambda r: [board(wall(r, NORTH), 0.5, 12.0, 7.4, 1.8, "串カツ", 0), board(wall(r, WEST), 0.5, 5.2, 11.0, 2.6, "元祖串カツ", 0), blade(wall(r, WEST), 0.04, 8.2, 7.0, "新世界", 1)]),
        house(site, "game-house", GAME_HOUSE, (214, 92, 70), top=14.0, posters=lambda r: [on_wall(wall(r, WEST), k, 7.0, 5.4, 7.0, 0.3) for k in (0.2, 0.82)],
              signs=lambda r: [board(wall(r, WEST), 0.51, 9.6, 8.6, 3.0, "スマートボール", 2), board(wall(r, WEST), 0.51, 5.4, 8.6, 2.4, "射的 弓道", 5),
                               board(wall(r, SOUTH), 0.5, 6.0, 18.0, 3.0, "新世界 娯楽場", 0)]),
        house(site, "show-house", SHOW_HOUSE, (226, 222, 212), top=13.0, posters=lambda r: [on_wall(wall(r, EAST), 0.2, 6.0, 5.0, 6.6, 0.3)],
              signs=lambda r: [board(wall(r, EAST), 0.62, 9.0, 13.0, 3.0, "ようこそ新世界へ", 0), board(wall(r, EAST), 0.62, 5.2, 13.0, 2.4, "どて焼 ふぐ 寿司", 2)]),
        house(site, "skewer-house", SKEWER_HOUSE, (46, 44, 50), top=15.0, signs=lambda r: [board(wall(r, WEST), 0.5, 13.0, 7.4, 1.8, "名物串カツ", 1)]),
        giant(of(COOK_HOUSE), NORTH, "cook", 0.5, 5.8, 1.1), giant(of(SKEWER_HOUSE), WEST, "skewers", 0.5, 6.6, 0.9),
    ]


def plan(site: Site) -> list[Monument]:
    return [*tsutenkaku(), *lanes(site, LANES), *pavements(site, (70, 96, 150)), *streets(site),
            arch(ZOO_GATE, (1.0, 0.08), 5.2, "天王寺動物園", "新世界ゲート", (3, 2)), arch(JANJAN, (0.27, -0.96), 2.3, "ジャンジャン横丁", "JAN JAN YOKOCHO")]
