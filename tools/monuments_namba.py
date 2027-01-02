"""Plan side of the models made by hand from Dotonbori to Namba Parks: where each stands and what it takes up. See handmade.py."""
import numpy as np
import shapely

from common import PLAIN, polygons
from handmade import Monument, Site, mapped, rectangle
from monuments_osaka import beside_wall, ginkgos, giant, house, lane_gate, lanes, pavements, rails, ring_of
from monuments_shibuya import blade, board, footprint, on_wall, outline, rebuilt, standing_at, wall

NORTH, EAST, SOUTH, WEST = (0, -1), (1, 0), (0, 1), (-1, 0)

# The stretches of the Dotonbori River between its bridges, and where lanterns hang along them
RIVER = [
    ([[-20204.2, -285.0], [-20328.0, -281.9], [-20349.6, -284.0], [-20350.2, -268.8], [-20335.6, -268.8], [-20234.7, -272.4], [-20204.4, -272.9]], []),
    ([[-20131.9, -274.9], [-20132.0, -287.6], [-20150.2, -286.8], [-20152.2, -288.2], [-20177.2, -287.1], [-20179.9, -285.7], [-20196.4, -285.3],
      [-20196.5, -273.0], [-20179.8, -273.3], [-20176.4, -271.6], [-20151.6, -272.0], [-20149.5, -274.5]], []),
    ([[-20091.6, -275.8], [-20032.5, -277.2], [-20034.6, -280.6], [-20035.3, -284.4], [-20034.7, -288.2], [-20033.7, -290.5], [-20091.7, -289.3]],
     [((-20089.0, -290.6), (-20041.0, -291.6)), ((-20089.0, -274.6), (-20041.0, -275.7))]),
    ([[-19849.3, -278.1], [-19849.3, -290.8], [-19951.9, -290.8], [-19955.0, -292.7], [-19974.6, -292.3], [-19977.3, -290.8], [-20014.0, -290.9],
      [-20012.7, -288.8], [-20011.9, -285.2], [-20012.4, -281.1], [-20013.8, -277.6], [-19977.8, -278.4], [-19974.4, -276.0], [-19954.4, -276.1],
      [-19951.5, -278.1]], [((-19948.0, -292.1), (-19856.0, -292.1)), ((-19948.0, -276.8), (-19856.0, -276.8)), ((-20007.0, -292.2), (-19982.0, -292.2))]),
    ([[-19756.1, -277.5], [-19752.2, -290.1], [-19784.4, -290.3], [-19787.6, -292.1], [-19811.8, -292.4], [-19814.3, -290.6], [-19839.7, -290.7],
      [-19839.7, -278.1], [-19814.3, -278.1], [-19811.7, -275.7], [-19787.2, -275.7], [-19784.5, -278.2]], [((-19836.0, -276.8), (-19818.0, -276.8))]),
    ([[-19592.6, -275.2], [-19592.5, -288.0], [-19746.2, -290.1], [-19746.4, -287.9], [-19749.9, -277.3]], []),
]

# Lanes under glass: what hangs at their ends, the line down the middle and the height of the top. The first goes on in Shinsaibashi
LANES = [
    ("心斎橋筋", [(-20023.5, -329.5), (-20020.9, -500.0)], 13.5),
    ("戎橋筋", [(-20024.5, -238.0), (-20023.6, -183.8), (-20018.7, -93.0)], 13.5),
    ("戎橋筋", [(-20016.3, -44.0), (-20013.8, 14.2), (-20008.9, 63.7), (-20001.6, 118.0)], 13.5),
    ("千日前", [(-19857.2, -238.0), (-19853.2, -143.3), (-19855.2, -137.2), (-19855.3, -93.0)], 13.0),
    ("千日前", [(-19849.2, -18.0), (-19846.5, 4.6), (-19842.8, 112.0)], 13.0),
    ("難波センター街", [(-20007.0, 13.8), (-19853.0, 5.5)], 12.0),
    ("道具屋筋", [(-19837.3, 207.0), (-19833.1, 248.0), (-19822.8, 277.0), (-19801.4, 359.0)], 11.5),
    ("黒門市場", [(-19497.0, -26.0), (-19498.9, 24.9), (-19502.3, 127.0)], 10.5),
    ("黒門市場", [(-19502.5, 136.0), (-19508.3, 310.0)], 10.5),
]

MIDOSUJI = [[(x, -238.0), (x, -108.0)] for x in (-20095.0, -20102.3, -20121.3, -20129.2)]

# houses along the river and Dotonbori that carry posters and giants: a point in each
STATION, RUNNER_HOUSE, WEST_HOUSE, CRAB_HOUSE, SCREEN_HOUSE = (-20046.0, -262.0), (-20057.0, -262.0), (-20068.5, -262.0), (-20005.0, -260.0), (-19985.0, -260.0)
SOUTH_CORNER, GATE_HOUSE, CLOWN_HOUSE, THEATRE = (-20010.0, -230.0), (-19985.0, -215.0), (-19912.0, -220.0), (-20060.0, -210.0)
GYOZA_HOUSE, SUSHI_HOUSE, SKEWER_HOUSE, NOODLE_HOUSE = (-19928.0, -262.0), (-19896.5, -260.0), (-19861.5, -260.0), (-19864.5, -238.0)
WHEEL_HOUSE, WHEEL_TOP = (-19893.0, -310.0), 37.0

# Hozenji: its hall, the mossy Fudo, and the lane of old restaurants beside it
HALL, FUDO = (-19903.2, -152.2), (-19917.4, -159.2)
STATION_FRONT, STATION_TOP = (-20040.0, 200.0), 34.0
HOTEL = (-20153.0, 70.0)
COMEDY, COMEDY_TOP = (-19820.0, 165.0), 24.0
# Namba Parks: its garden in steps, the canyon through it, and the height and depth of each step
PARKS, PARKS_TOWER, CANYON_HALF, STEP, BACK = (-19930.0, 590.0), (-20015.0, 509.0), 5.0, 4.6, 5.6
CANYON = [(-19999.0, 398.0), (-19991.0, 430.0), (-19972.0, 470.0), (-19979.0, 505.0), (-19963.0, 545.0), (-19972.0, 585.0), (-19950.0, 625.0), (-19958.0, 668.0)]
LION = (-20456.5, 569.0)


def riverside(site: Site) -> list[Monument]:
    """The houses at Ebisu Bridge with the runner and the posters over the water, and those on Dotonbori with the giants."""
    made = [
        house(site, "ebisu-station", STATION, (196, 120, 96), posters=lambda r: [on_wall(wall(r, NORTH), 0.5, 8.0, 21.0, 11.0, 0.3)],
              signs=lambda r: [board(wall(r, NORTH), 0.5, 9.5, 7.0, 1.5, "道頓堀", 0)]),
        house(site, "west-house", WEST_HOUSE, (206, 204, 198),
              posters=lambda r: [on_wall(wall(r, NORTH), 0.5, 10.5, 15.5, 13.0, 0.3)],
              signs=lambda r: [board(wall(r, NORTH), 0.5, 10.0, 10.0, 3.4, "たこ焼", 1), blade(wall(r, SOUTH), 0.1, 6.0, 12.0, "お好み焼", 0)]),
        house(site, "crab-house", CRAB_HOUSE, (222, 210, 190), screens=lambda r: [on_wall(wall(r, NORTH), 0.5, 11.5, 20.0, 15.0), on_wall(wall(r, WEST), 0.5, 8.0, 18.0, 13.0)],
              signs=lambda r: [board(wall(r, SOUTH), 0.5, 15.2, 12.0, 2.4, "かに料理", 0), board(wall(r, NORTH), 0.5, 16.0, 11.5, 2.6, "戎橋", 5),
                               board(wall(r, WEST), 0.5, 14.0, 8.0, 2.4, "道頓堀", 2), blade(wall(r, SOUTH), 0.95, 6.0, 14.0, "かに", 0)]),
        house(site, "screen-house", SCREEN_HOUSE, (190, 196, 204), screens=lambda r: [on_wall(wall(r, NORTH), 0.3, 11.0, 18.0, 14.0)],
              posters=lambda r: [on_wall(wall(r, NORTH), 0.76, 11.0, 18.0, 14.0, 0.3), on_wall(wall(r, SOUTH), 0.3, 11.0, 16.0, 12.0, 0.3)],
              signs=lambda r: [board(wall(r, SOUTH), 0.75, 20.0, 11.0, 2.4, "道頓堀ビール", 2), blade(wall(r, SOUTH), 0.55, 6.0, 16.0, "串カツ", 0),
                               blade(wall(r, SOUTH), 0.95, 6.0, 18.0, "ラーメン", 1)]),
        house(site, "south-corner", SOUTH_CORNER, (214, 206, 196), screens=lambda r: [on_wall(wall(r, NORTH), 0.3, 9.5, 20.0, 12.0)],
              posters=lambda r: [on_wall(wall(r, WEST), 0.5, 10.0, 18.0, 13.0, 0.3)],
              signs=lambda r: [board(wall(r, NORTH), 0.3, 16.0, 9.0, 2.2, "大阪名物", 0), blade(wall(r, NORTH), 0.96, 7.0, 20.0, "ドラッグストア", 3)]),
        house(site, "gate-house", GATE_HOUSE, (232, 230, 226), signs=lambda r: [board(wall(r, NORTH), 0.72, 12.2, 9.0, 2.6, "たこ焼", 0)]),
        house(site, "clown-house", CLOWN_HOUSE, (210, 190, 168), posters=lambda r: [on_wall(wall(r, NORTH), 0.2, 11.0, 14.0, 13.0, 0.3)],
              signs=lambda r: [board(wall(r, NORTH), 0.6, 14.0, 17.0, 3.6, "くいだおれの街", 0), board(wall(r, NORTH), 0.6, 19.0, 15.0, 2.2, "大阪みやげ", 2),
                               blade(wall(r, NORTH), 0.97, 6.0, 20.0, "道頓堀名物", 1)]),
        house(site, "gyoza-house", GYOZA_HOUSE, (200, 60, 46), signs=lambda r: [board(wall(r, SOUTH), 0.5, 12.6, 7.6, 2.4, "餃子", 2), blade(wall(r, SOUTH), 0.04, 14.5, 14.0, "中華料理", 0),
                                                                                  board(wall(r, NORTH), 0.5, 9.0, 7.6, 7.0, "餃子", 0)]),
        house(site, "sushi-house", SUSHI_HOUSE, (226, 214, 190), signs=lambda r: [board(wall(r, SOUTH), 0.5, 11.6, 3.0, 2.0, "寿司", 7)]),
        house(site, "skewer-house", SKEWER_HOUSE, (226, 176, 60), signs=lambda r: [board(wall(r, SOUTH), 0.5, 13.4, 4.9, 1.9, "串カツ", 0), board(wall(r, NORTH), 0.5, 8.0, 4.6, 9.0, "串カツ", 0)]),
        house(site, "noodle-house", NOODLE_HOUSE, (196, 44, 36), top=6.0, signs=lambda r: [board(wall(r, NORTH), 0.5, 4.5, 7.0, 1.3, "ラーメン", 2)]),
    ]
    runs = ring_of(site, RUNNER_HOUSE)
    sign = on_wall(wall(runs, NORTH), 0.5, 10.0, 7.5, 20.5, 0.7)
    made.append(house(site, "runner-house", RUNNER_HOUSE, (168, 172, 180), signs=lambda r: [board(wall(r, NORTH), 0.5, 29.0, 9.4, 2.6, "OSAKA", 0, 0.5),
                                                                                       blade(wall(r, SOUTH), 0.9, 6.0, 16.0, "居酒屋", 0)]))
    made.append(Monument("runner", sign["x"], sign["z"], sign))
    of = lambda at: ring_of(site, at)
    made += [giant(of(CRAB_HOUSE), SOUTH, "crab", 0.5, 8.4, 1.15), giant(of(GATE_HOUSE), NORTH, "octopus", 0.72, 8.2, 1.0),
             giant(of(GYOZA_HOUSE), SOUTH, "gyoza", 0.5, 6.8, 1.0), giant(of(SUSHI_HOUSE), SOUTH, "sushi", 0.5, 7.2, 1.05),
             giant(of(SKEWER_HOUSE), SOUTH, "cook", 0.5, 6.4, 1.1), giant(of(NOODLE_HOUSE), NORTH, "dragon", 0.5, 6.6, 1.0)]
    a, b = wall(of(CLOWN_HOUSE), NORTH)
    x, z = a + (b - a) * 0.42 + np.array((0.0, -1.3))
    made.append(Monument("drummer", float(x), float(z), {"at": [round(float(x), 2), round(float(z), 2)], "facing": NORTH},
                         solids=[(shapely.Point(x, z).buffer(0.75, quad_segs=2), 2.6)], clear=shapely.Point(x, z).buffer(2.0)))
    return made


def theatre(site: Site) -> Monument:
    """The Shochikuza: a front of 1923 like a triumphal arch, and the tower of its stage behind."""
    solid = standing_at(site, *THEATRE)
    ring = outline(solid["geom"], 0.8)
    a, b = wall(ring, NORTH)
    front = a + (b - a) * 0.5
    signs = [board((a, b), 0.5, 18.9, 9.0, 1.3, "道頓堀 劇場", 7, 0.9)]
    signs += [blade((a, b), k, 6.0, 9.0, "歌舞伎", 0, 1.1) for k in (0.03, 0.97)]
    return Monument("arch_theatre", *front, {"ring": ring, "front": [a.tolist(), b.tolist()], "low": 22.0, "top": solid["y1"]},
                    solids=[(shapely.Polygon(ring), solid["y1"]), (beside_wall(a, b, 0.7), 4.5)], replaces=footprint(solid), signs=signs)


def wheel_tower(site: Site) -> Monument:
    """The discount store with a long ferris wheel on its front."""
    solid = standing_at(site, *WHEEL_HOUSE)
    ring = outline(solid["geom"])
    a, b = wall(ring, SOUTH)
    middle = (a + b) / 2
    signs = [board(wall(ring, NORTH), 0.5, 26.0, 22.0, 4.0, "驚安の殿堂", 2), board((a, b), 0.14, 24.0, 7.0, 2.6, "激安", 0), board((a, b), 0.86, 24.0, 7.0, 2.6, "大観覧車", 2),
             board(wall(ring, EAST), 0.5, 24.0, 15.0, 3.6, "驚安の殿堂", 2)]
    signs += [blade((a, b), k, 5.0, 16.0, "道頓堀", 0, 1.6) for k in (0.02, 0.98)]
    return Monument("wheel_tower", *middle, {"ring": ring, "front": [a.tolist(), b.tolist()], "top": WHEEL_TOP, "wheel": [11.0, 76.5]},
                    solids=[(shapely.Polygon(ring), WHEEL_TOP)], replaces=footprint(solid), signs=signs)


def hozenji(site: Site) -> list[Monument]:
    """The temple among the bars: a small hall, the Fudo that thirty years of water have covered in moss, and the gates of its lane."""
    hall, fudo = rectangle(HALL, (1, 0), (4.2, 6.0)), rectangle(FUDO, (1, 0), (2.6, 2.0))
    ground = shapely.box(-19908.0, -162.2, -19888.0, -139.0)
    lanterns = [(-19911.0, -161.5), (-19890.0, -161.5)]
    return [
        Monument("small_hall", *HALL, {"middle": HALL, "facing": EAST, "half": [6.0, 4.2], "eave": 3.9, "ridge": 7.0, "lanterns": [255, 92, 60]},
                 solids=[(hall, 7.0)], replaces=hall.buffer(1.2), paved=ground, clear=hall.buffer(3.0),
                 signs=[{"t": "法善寺", "x": HALL[0] + 4.15, "z": HALL[1], "y": 3.35, "nx": 1.0, "nz": 0.0, "w": 2.6, "h": 0.7, "v": 0, "c": 7, "k": 6}],
                 lamps=[(HALL[0] + 6.0, HALL[1] + k) for k in (-4.0, 0.0, 4.0)]),
        Monument("fudo", *FUDO, {"middle": FUDO, "facing": NORTH}, solids=[(rectangle((FUDO[0], FUDO[1] + 0.5), (1, 0), (2.4, 1.4)), 4.0)],
                 replaces=fudo.buffer(0.6), clear=fudo.buffer(2.5), lamps=[(FUDO[0] + k, FUDO[1] - 2.2) for k in (-1.5, 1.5)]),
        Monument("lantern_row", *np.mean(lanterns, axis=0), {"from": lanterns[0], "to": lanterns[1]}, clear=shapely.LineString(lanterns).buffer(1.5),
                 solids=[(rectangle(p, (1, 0), (0.15, 0.15)), 3.4) for p in lanterns], lamps=[(-19906.0, -162.0), (-19896.0, -162.0)]),
        lane_gate(site, (-19934.0, -186.5), (1, 0), "法善寺横丁"), lane_gate(site, (-19861.5, -187.3), (1, 0), "法善寺横丁"),
    ]


def station_front(site: Site) -> Monument:
    """The Nankai Building: the department store of 1932 that closes Midosuji, with its row of tall arches."""
    signs = lambda r: [board(wall(r, NORTH), 0.5, STATION_TOP + 1.5, 26.0, 3.0, "難波駅", 7, -0.4), board(wall(r, NORTH), 0.28, 5.4, 12.0, 1.5, "NAMBA STATION", 5, 0.7),
                       board(wall(r, NORTH), 0.72, 5.4, 12.0, 1.5, "百貨店", 0, 0.7)]
    return rebuilt(site, "station_front", STATION_FRONT, STATION_TOP, signs)


def gabled_hotel(site: Site) -> Monument:
    """Kengo Kuma's hotel over the curved gables of the old kabuki theatre."""
    solid = standing_at(site, *HOTEL)
    ring, top = outline(solid["geom"], 0.8), solid["y1"]
    shape = shapely.Polygon(ring)
    east = wall(ring, EAST)
    back = shape.buffer(-2.5, join_style="mitre")
    blocks = [{"ring": ring, "y0": 0.0, "y1": 22.0, "style": PLAIN, "rgb": (238, 236, 230), "rim": None, "fins": None},
              {"ring": outline(back, 0.8), "y0": 22.0, "y1": top, "style": PLAIN, "rgb": (226, 228, 230), "rim": (244, 244, 242), "fins": (246, 246, 244)}]
    x, z = np.mean(east, axis=0)
    return Monument("gabled_hotel", float(x), float(z), {"key": "gabled-hotel", "blocks": blocks, "front": [p.tolist() for p in east]}, solids=[(shape, top)],
                    replaces=footprint(solid))


def terraces(site: Site) -> Monument:
    """Namba Parks: eight floors of garden that step back from a canyon through the middle."""
    whole = mapped(PARKS).difference(standing_at(site, *PARKS_TOWER)["geom"].buffer(0.5, join_style="mitre"))
    canyon = shapely.LineString(CANYON).buffer(CANYON_HALF, join_style="round", quad_segs=3, cap_style="flat")
    steps, ground = [], shapely.Polygon(max(polygons(whole), key=lambda p: p.area).exterior)
    for k in range(8):
        shape = ground.buffer(-BACK * k, join_style="mitre").difference(shapely.LineString(CANYON).buffer(CANYON_HALF + 1.9 * k, quad_segs=3))
        for part in polygons(shape.buffer(-1.5, join_style="mitre").buffer(1.5, join_style="mitre"), 90.0):
            if not part.interiors:
                steps.append({"ring": outline(part, 0.9), "y0": round(k * STEP, 2), "y1": round((k + 1) * STEP, 2)})
    x, z = PARKS
    solids = [(shapely.Polygon(s["ring"]), s["y1"]) for s in steps]
    line = [v for p in CANYON for v in p]
    return Monument("terraces", x, z, {"steps": steps}, solids=solids, replaces=mapped(PARKS).difference(standing_at(site, *PARKS_TOWER)["geom"].buffer(0.05)).buffer(0.02),
                    paved=canyon, clear=canyon.buffer(1.0), walks=[line], lamps=[(x, z) for x, z in CANYON[1:-1]], node="namba-parks")


def lion(site: Site) -> Monument:
    """The stage of Namba Yasaka Shrine, a lion's head twelve metres high whose mouth swallows bad luck."""
    ground = rectangle(LION, (0, 1), (5.6, 5.0))
    return Monument("lion", *LION, {"middle": LION, "facing": EAST}, solids=[(ground, 12.0)], replaces=ground.buffer(1.0), clear=rectangle((LION[0] + 6, LION[1]), (1, 0), (12.0, 7.0)),
                    lamps=[(LION[0] + 8.0, LION[1] + k) for k in (-4.0, 4.0)])


def comedy(site: Site) -> Monument:
    """The comedy theatre on Sennichimae, all posters."""
    return house(site, "comedy", COMEDY, (236, 196, 70), top=COMEDY_TOP, posters=lambda r: [on_wall(wall(r, way), k, 7.5, 9.0, 9.0, 0.3) for way in (WEST, NORTH) for k in (0.22, 0.5, 0.78)],
                 signs=lambda r: [sign for way in (WEST, NORTH) for sign in (board(wall(r, way), 0.5, 19.0, 22.0, 2.8, "なんばグランド花月", 0), board(wall(r, way), 0.5, 5.2, 18.0, 1.8, "笑いの殿堂", 2))])


def plan(site: Site) -> list[Monument]:
    return [*(rails(ring, strings) for ring, strings in RIVER), *lanes(site, LANES), *pavements(site), *riverside(site), theatre(site), wheel_tower(site),
            *hozenji(site), station_front(site), gabled_hotel(site), terraces(site), lion(site), comedy(site), ginkgos(site, MIDOSUJI)]
