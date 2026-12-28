"""Plan side of Senso-ji, from the Kaminarimon up Nakamise to the main hall, the pagoda and Asakusa Shrine: where each part
stands and what it takes up. See handmade.py.

Every building here is measured on the map: its middle, the unit vector to the right of someone who looks at its front, half
its size along that and across it, and the height of its ridge.
"""
import numpy as np
import shapely

from common import polygons, rings
from handmade import Monument, Site, beside, mostly_on, rectangle
from monuments_shibuya import standing_at

# the gate on Kaminarimon-dori
THUNDER, THUNDER_AXIS, THUNDER_HALF = (8667.7, -2344.7), (0.9967, 0.0811), (8.7, 6.3)
# how far its cells reach to either side of the way through: from the middle, and to its front and back
CELL, CELL_DEEP = (2.45, 5.95), 3.2

# Nakamise's shops: the way the lane runs from south to north, and the rows on its west and its east side as their middle, half
# their length and half their depth
LANE = (0.0825, -0.9966)
WEST_ROWS = [((8663.6, -2372.0), (13.9, 2.1)), ((8666.2, -2405.6), (16.1, 2.0)), ((8669.2, -2440.4), (15.0, 2.1)),
             ((8672.0, -2472.5), (13.5, 2.2)), ((8675.2, -2510.7), (18.2, 2.2))]
EAST_ROWS = [((8676.0, -2370.3), (13.3, 2.0)), ((8679.0, -2402.0), (16.9, 2.0)), ((8682.2, -2439.0), (15.5, 2.1)),
             ((8684.8, -2470.7), (14.5, 2.1)), ((8688.3, -2509.8), (18.6, 1.9)), ((8691.6, -2552.8), (13.5, 2.0)),
             ((8693.5, -2576.3), (8.3, 2.1)), ((8695.4, -2599.5), (13.2, 2.1))]
# the shops' boards, and about how wide a shop is
GOODS = ["人形焼", "雷おこし", "手焼せんべい", "扇子", "江戸玩具", "揚げまんじゅう", "和装小物", "きびだんご", "お面", "浴衣", "招き猫", "かんざし",
         "芋ようかん", "手ぬぐい", "提灯", "草履", "民芸品", "あられ", "和傘", "だるま", "羽子板", "甘酒", "帯", "豆菓子", "風鈴", "箸", "抹茶",
         "和菓子", "おみやげ", "髪飾り"]
SHOP = 3.4

# the second gate, with the temple's treasures upstairs: its middle, and half the size of its roofs and of its columns
TREASURE, TREASURE_AXIS, TREASURE_HALF, TREASURE_COLUMNS = (8693.7, -2655.4), (0.9969, 0.0787), (15.7, 9.0), (10.0, 3.8)
# how far from its middle the cells of its guardians begin
NIO = 5.9

# the hall of Kannon: half the size of its roof and of the platform it stands on, and how far the steps come out in front
HALL, HALL_AXIS, HALL_HALF, PLATFORM, STEPS = (8702.2, -2744.4), (0.9953, 0.097), (24.2, 23.8), (21.0, 20.4), (9.6, 5.0)
BURNER = (8697.2, -2712.5)

# the pagoda, on top of the house round its court
PAGODA, PAGODA_AXIS, PAGODA_HALF, COURT_ROOF, SPIRE = (8637.6, -2674.2), (0.9958, 0.092), 9.1, 5.6, 53.3
# a point in that house, and the hall west of it: its middle, axis and half its size, and its ridge
COURT_AT, COURT_HALL, HALL_ROOF = (8630.0, -2650.0), ((8607.9, -2689.3), (0.9950, 0.0994), (19.8, 14.0)), 15.0

# halls and houses under tiled roofs: middle, axis, half their size, ridge, and whether they are vermilion
HOUSES = [
    ((8645.0, -2780.2), (0.9951, 0.0986), (15.1, 9.9), 14.2, True),  # Yogo-do
    ((8666.9, -2636.3), (0.9962, 0.0872), (7.6, 6.9), 9.2, False),  # Fudo-do
    ((8669.1, -2623.8), (0.9960, 0.0897), (11.0, 5.8), 7.7, False),
    ((8620.0, -2754.6), (0.9949, 0.1014), (4.8, 4.5), 8.4, True),  # Yakushi-do
    ((8609.5, -2811.5), (0.9669, 0.2551), (6.3, 7.8), 10.6, True),  # Zenizuka Jizo-do
    ((8706.0, -2681.3), (0.9956, 0.0941), (4.8, 7.5), 5.6, True),  # where charms and fortunes are sold
    ((8686.0, -2683.2), (0.9956, 0.0941), (4.8, 7.5), 5.6, True),
    ((8688.6, -2703.0), (0.9956, 0.0941), (4.3, 6.5), 5.4, True),
    ((8763.5, -2772.2), (0.9959, 0.0902), (9.7, 7.0), 10.7, True),  # Asakusa Shrine, the hall of worship and the main one
    ((8765.0, -2791.4), (0.9959, 0.0902), (8.0, 6.3), 10.7, True),
    ((8776.0, -2732.5), (0.9914, 0.1308), (4.4, 5.7), 7.7, False),  # its stage and where its portable shrines are kept
    ((8793.8, -2759.0), (0.9861, 0.1659), (5.9, 5.7), 8.4, False),
    ((8793.4, -2806.4), (0.9895, 0.1442), (5.0, 3.7), 7.0, True),  # Hikan Inari
    ((8578.7, -2763.8), (0.9784, 0.2066), (8.6, 10.4), 10.8, False),
    ((8794.3, -2591.9), (0.9779, 0.2089), (6.5, 7.5), 8.8, True),  # Benten-do
]
# the open pavilion where one washes one's hands
WATER, WATER_AXIS, WATER_HALF = (8707.4, -2701.9), (0.9960, 0.0896), (5.0, 7.2)
# the gate to the east, seen from there, and the shrine's torii
EAST_GATE, EAST_GATE_AXIS, EAST_GATE_HALF = (8776.0, -2707.6), (0.1920, -0.9814), (6.3, 5.2)
TORII, TORII_AXIS = (8757.5, -2737.0), (0.9959, 0.0902)

# Denbo-in and the other houses of the temple keep the outlines they have on the map, with walls and roofs like the rest: those
# lower than this within the grounds
LOW = 18.0
GROUNDS = shapely.Polygon([(8532, -2541), (8659, -2541), (8664, -2612), (8706, -2612), (8748, -2640), (8790, -2668), (8806, -2752), (8800, -2826),
                           (8590, -2826), (8603, -2740), (8660, -2722), (8655, -2700), (8590, -2640), (8535, -2632)])
# what is paved: the court before the main hall and round it, the way in from the lane and that to the shrine and the east gate
COURT = shapely.Polygon([(8661, -2790), (8661, -2716), (8664, -2670), (8682, -2645), (8668, -2612), (8668, -2604), (8712, -2606), (8712, -2640),
                         (8741, -2650), (8740, -2712), (8778, -2716), (8776, -2800), (8735, -2800)])


def _plate(middle, axis, s: float, t: float, y: float, w: float, h: float, text: str, colour: int, look: int, back: bool = False) -> dict:
    """A sign on a model, `s` along its axis and `t` before it."""
    k = -1 if back else 1
    x, z = beside(middle, axis, s, t)
    return {"t": text, "x": x, "z": z, "y": round(y, 2), "nx": round(-axis[1] * k, 4), "nz": round(axis[0] * k, 4), "w": round(w, 2),
            "h": round(h, 2), "v": 0, "c": colour, "k": look}


def thunder_gate() -> Monument:
    """The Kaminarimon, the gods of wind and thunder beside its way through and the great lantern over it."""
    ground = rectangle(THUNDER, THUNDER_AXIS, THUNDER_HALF)
    cells = [rectangle(beside(THUNDER, THUNDER_AXIS, k * sum(CELL) / 2, 0), THUNDER_AXIS, ((CELL[1] - CELL[0]) / 2, CELL_DEEP)) for k in (-1, 1)]
    lantern = [*beside(THUNDER, THUNDER_AXIS, -1.7, 0), *beside(THUNDER, THUNDER_AXIS, 1.7, 0), 2.1]
    return Monument("thunder_gate", *THUNDER, {"at": THUNDER, "axis": THUNDER_AXIS}, solids=[(cell, 7.0) for cell in cells],
                    replaces=ground.buffer(1.0), paved=ground.buffer(2.0), clear=ground.buffer(4.0), boards=[lantern], roofs=[(ground, 5.9)],
                    lamps=[beside(THUNDER, THUNDER_AXIS, s, t) for s, t in ((0, 5), (0, -5))])


def shops() -> list[Monument]:
    """The rows of little shops along Nakamise, one model each."""
    out = []
    for side, rows in ((1, WEST_ROWS), (-1, EAST_ROWS)):
        # to the right of someone who looks at the shops from the lane
        axis = (LANE[0] * side, LANE[1] * side)
        for middle, (along, across) in rows:
            number = len(out)
            count = round(2 * along / SHOP)
            pitch = 2 * along / count
            signs = [_plate(middle, axis, (i + 0.5) * pitch - along, across + 0.14, 3.42, pitch * 0.8, 0.56,
                            GOODS[(number * 11 + i * 7) % len(GOODS)], (number + i * 3) % 7, 3 if (number + i) % 3 else (i % 2) * 2)
                     for i in range(count)]
            out.append(Monument("shop_row", *middle, {"at": middle, "axis": axis, "half": (along, across), "count": count, "number": number},
                                solids=[(rectangle(middle, axis, (along, across - 0.2)), 6.3)],
                                # the map has the roofs, which reach far out over the lane
                                replaces=rectangle(beside(middle, axis, 0, 1.4), axis, (along + 2.0, across + 2.4)),
                                clear=rectangle(middle, axis, (along, across + 3.0)),
                                signs=signs, lamps=[beside(middle, axis, s, across + 1.5) for s in np.arange(-along + 4, along, 8)]))
    return out


def treasure_gate() -> Monument:
    """The Hozomon: two storeys, three ways through between two guardians, three lanterns, and straw sandals behind."""
    ground = rectangle(TREASURE, TREASURE_AXIS, TREASURE_HALF)
    wide, deep = TREASURE_COLUMNS
    cells = [rectangle(beside(TREASURE, TREASURE_AXIS, k * (NIO + wide) / 2, 0), TREASURE_AXIS, ((wide - NIO) / 2 + 0.4, deep + 0.4))
             for k in (-1, 1)]
    posts = [shapely.Point(beside(TREASURE, TREASURE_AXIS, s, t)).buffer(0.42, quad_segs=2) for s in (-2, 2) for t in (-deep, 0, deep)]
    lanterns = [[*beside(TREASURE, TREASURE_AXIS, s - r, 0), *beside(TREASURE, TREASURE_AXIS, s + r, 0), low]
                for s, r, low in ((0, 1.4, 2.7), (-4, 0.9, 3.3), (4, 0.9, 3.3))]
    return Monument("treasure_gate", *TREASURE, {"at": TREASURE, "axis": TREASURE_AXIS, "columns": TREASURE_COLUMNS, "roof": TREASURE_HALF},
                    solids=[*((cell, 14.0) for cell in cells), *((post, 6.0) for post in posts)], replaces=ground.buffer(1.0),
                    paved=ground.buffer(3.0), clear=ground.buffer(5.0), boards=lanterns, roofs=[(ground, 6.2)],
                    lamps=[beside(TREASURE, TREASURE_AXIS, s, t) for s in (-4, 4) for t in (-7, 7)])


def main_hall() -> Monument:
    """The hall of Kannon on its platform, with the steps and the canopy before it."""
    ground = rectangle(HALL, HALL_AXIS, HALL_HALF)
    platform = rectangle(HALL, HALL_AXIS, PLATFORM)
    wide, deep = STEPS
    front = PLATFORM[1] + deep
    steps = rectangle(beside(HALL, HALL_AXIS, 0.0, front - deep / 2), HALL_AXIS, (wide, deep / 2))
    # the outer posts of the canopy stand on the ground beside the steps
    posts = [shapely.Point(beside(HALL, HALL_AXIS, s, front - 0.6)).buffer(0.5, quad_segs=2) for s in (-wide - 0.4, wide + 0.4)]
    return Monument("main_hall", *HALL, {"at": HALL, "axis": HALL_AXIS, "platform": PLATFORM, "steps": STEPS, "roof": HALL_HALF},
                    solids=[(platform, 12.0), (steps, 2.6), *((post, 8.0) for post in posts)], replaces=ground.union(steps).buffer(6.0),
                    paved=ground.buffer(3.0), clear=ground.buffer(5.0), roofs=[(ground, 10.6)],
                    lamps=[beside(HALL, HALL_AXIS, s, PLATFORM[1] + 7) for s in (-15, -5, 5, 15)])


def under_eaves(house) -> tuple[float, object]:
    """How far the walls of a house stand in from the edge of its roof, as deep as its shape allows, and the ground they enclose."""
    for eaves in (0.9, 0.6, 0.3):
        inside = house.buffer(-eaves, join_style="mitre")
        # no side has gone, no room come apart
        if inside.geom_type == "Polygon" and shapely.count_coordinates(inside) == shapely.count_coordinates(house):
            return eaves, inside
    return 0.1, house


def _tiled(house, top: float, **more) -> Monument:
    """One on its own outline, under a roof of tiles."""
    eaves, inside = under_eaves(house)
    spec = {"ring": rings(house)[0], "holes": rings(house)[1:], "top": top, "eaves": eaves}
    return Monument("tiled_house", house.centroid.x, house.centroid.y, spec, solids=[(inside, top)], **more)


def pagoda(site: Site) -> list[Monument]:
    """The five storeys on the roof of the house round the pagoda's court, and the hall beside that, which the map has as one."""
    whole = standing_at(site, *COURT_AT)["geom"]
    hall = rectangle(*COURT_HALL)
    court = polygons(whole.difference(hall.buffer(0.3, join_style="mitre")).simplify(1.2), 100.0)[0]
    # the pagoda stands on it, not in its yard
    court = court.union(rectangle(PAGODA, PAGODA_AXIS, (14, 14)))
    court = shapely.Polygon(court.buffer(1.5, join_style="mitre").buffer(-1.5, join_style="mitre").exterior).simplify(1.2)
    eaves, inside = under_eaves(court)
    spec = {"at": PAGODA, "axis": PAGODA_AXIS, "half": PAGODA_HALF, "foot": COURT_ROOF, "top": SPIRE, "ring": rings(court)[0], "eaves": eaves}
    gone = shapely.union_all([whole, court, hall]).buffer(1.0)
    return [Monument("pagoda", *PAGODA, spec, solids=[(inside, COURT_ROOF)], replaces=gone, clear=gone), _tiled(hall, HALL_ROOF)]


def halls() -> list[Monument]:
    """The smaller halls."""
    out = []
    for middle, axis, half, ridge, red in HOUSES:
        ground = rectangle(middle, axis, half)
        spec = {"middle": middle, "axis": axis, "half": (half[0] - 1.0, half[1] - 1.0), "eave": round(ridge * 0.52, 2), "ridge": ridge, "red": red}
        out.append(Monument("temple_house", *middle, spec, solids=[(rectangle(middle, axis, (half[0] - 1.0, half[1] - 1.0)), ridge * 0.6)],
                            replaces=ground.buffer(1.2), clear=ground.buffer(2.0)))
    return out


def houses(site: Site, taken) -> list[Monument]:
    """Denbo-in and the temple's other houses on their own outlines, but for those whose place is `taken`."""
    out = []
    for solid in site.solids:
        shape = solid["geom"]
        if solid["y0"] or solid["y1"] >= LOW or not GROUNDS.contains(shape.centroid) or shape.intersection(taken).area > shape.area / 2:
            continue
        for part in polygons(shape.simplify(0.8), 6.0):
            gone = part.buffer(0.4)
            # what is left round a hall that is smaller than the map has it is no house
            narrow = part.buffer(-1.3).is_empty
            out.append(Monument("", part.centroid.x, part.centroid.y, {}, replaces=gone) if narrow else _tiled(part, solid["y1"], replaces=gone))
    return out


def small_things() -> list[Monument]:
    """What stands about the court: the incense burner, the water pavilion, the east gate and the shrine's torii."""
    burner = shapely.Point(BURNER).buffer(1.3, quad_segs=2)
    water = rectangle(WATER, WATER_AXIS, WATER_HALF)
    basin = rectangle(WATER, WATER_AXIS, (1.4, 3.4))
    posts = [shapely.Point(beside(WATER, WATER_AXIS, i * 3.6, j * 5.6)).buffer(0.25, quad_segs=1) for i in (-1, 1) for j in (-1, 0, 1)]
    gate = rectangle(EAST_GATE, EAST_GATE_AXIS, EAST_GATE_HALF)
    cells = [rectangle(beside(EAST_GATE, EAST_GATE_AXIS, k * 2.85, 0), EAST_GATE_AXIS, (1.2, 2.5)) for k in (-1, 1)]
    legs = [beside(TORII, TORII_AXIS, k * 2.6, 0) for k in (-1, 1)]
    return [
        Monument("burner", *BURNER, {"at": BURNER, "axis": HALL_AXIS}, solids=[(burner, 2.0)], clear=burner.buffer(8.0)),
        Monument("water_pavilion", *WATER, {"at": WATER, "axis": WATER_AXIS, "half": (3.9, 6.0)}, solids=[(basin, 1.2), *((p, 4.0) for p in posts)],
                 replaces=water.buffer(1.0), paved=water, clear=water.buffer(2.0), roofs=[(water, 4.0)]),
        Monument("east_gate", *EAST_GATE, {"at": EAST_GATE, "axis": EAST_GATE_AXIS}, solids=[(cell, 6.0) for cell in cells],
                 replaces=gate.buffer(1.0), paved=gate.buffer(2.0), clear=gate.buffer(3.0), roofs=[(gate, 4.9)]),
        Monument("stone_torii", *TORII, {"at": TORII, "axis": TORII_AXIS},
                 solids=[(shapely.Point(leg).buffer(0.35, quad_segs=2), 6.0) for leg in legs], clear=shapely.LineString(legs).buffer(4.0)),
    ]


def plan(site: Site) -> list[Monument]:
    hall = main_hall()
    hall.paved = shapely.union(hall.paved, COURT)
    made = [thunder_gate(), *shops(), treasure_gate(), hall, *pagoda(site), *halls(), *small_things()]
    taken = shapely.union_all([monument.replaces for monument in made if monument.replaces])
    return [*made, Monument("", *HALL, {}, replaces=mostly_on(site, taken)), *houses(site, taken)]
