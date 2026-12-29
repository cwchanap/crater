"""Plan side of the models made by hand between Akihabara and Ueno Park: where each stands and what it takes up. See
handmade.py.

Akihabara's fronts are Shibuya's buildings of screens and posters again; the advertisements on them are made up.
"""
import numpy as np
import shapely

from common import PLAIN, SHOP, near, overture, polygons, primary_name, rings
from handmade import Monument, Site, between_walls
from monuments_harajuku import Axes
from monuments_shibuya import blade, board, footprint, on_wall, outline, screen_block, standing_at, wall

# a point in Radio Kaikan
RADIO_KAIKAN = (6460.0, -875.0)
# Buildings of Electric Town that show screens and posters to Chuo-dori: a point in each, the way it faces, its colour
# and what its signs say
WEST, EAST = (-1.0, 0.0), (1.0, 0.0)
FRONTS = [
    ((6424, -892), WEST, (196, 66, 58), ("ゲームセンター", "フィギュア", "カードショップ")),
    ((6370, -886), EAST, (222, 222, 220), ("パソコン", "免税 DUTY FREE", "電子部品")),
    ((6430, -1012), WEST, (228, 224, 214), ("アニメ", "コミック", "ホビー")),
    ((6374, -968), EAST, (62, 96, 160), ("カメラ", "家電", "中古パソコン")),
    ((6375, -989), EAST, (232, 196, 70), ("メイド喫茶", "カラオケ", "ラーメン")),
    ((6445, -1091), WEST, (208, 210, 214), ("AKIHABARA", "模型", "トレカ")),
    ((6445, -1117), WEST, (150, 70, 130), ("ゲーム", "ガチャ", "レトロゲーム")),
]
# the river side of the railway viaduct at Manseibashi, whose brick arches are of 1912
ARCADE_FROM, ARCADE_TO = (6243.0, -867.4), (6340.5, -793.6)
AMEYOKO, ARCH_AT = "アメ横通り", (6701.0, -2378.0)
# Saigo on his stone, the way he looks, and half the width of the stone's lowest step
SAIGO, SAIGO_FACING, STEP = (6636.0, -2432.0), (-0.3162, 0.9487), 2.6
# points in Benten-do's octagon and in the hall before it, the corners of which are where these ends of its long sides are
OCTAGON, HALL = (6382.5, -2454.0), ((6391.4, -2448.4), (6401.6, -2450.9), (6398.8, -2465.6), (6388.8, -2463.1))
FOUNTAIN = "大噴水"
# a point in the main building of the National Museum of Western Art
MUSEUM = (6800.0, -2818.0)


def front(number: int, site: Site, at: tuple, facing: tuple, rgb: tuple, words: tuple) -> Monument:
    """A building of Electric Town: a screen over a poster or beside one, whichever fits its wall."""
    solid = standing_at(site, *at)
    ring, top = outline(solid["geom"]), solid["y1"]
    edge = wall(ring, facing)
    wide = float(np.linalg.norm(edge[1] - edge[0]))
    across = min(wide - 2.4, 15.0)
    low = 10.0
    room = top - low - 2.0
    screens, posters = [], []
    if number % 2:
        posters.append(on_wall(edge, 0.5, across, low, min(room * 0.55, across * 1.5), 0.3))
        above = low + posters[0]["h"] + 1.4
        screens.append(on_wall(edge, 0.5, across, above, min(across * 0.6, top - above - 1.0)))
    else:
        screens.append(on_wall(edge, 0.5, across, low, min(across * 0.6, room * 0.45)))
        above = low + screens[0]["h"] + 1.4
        posters.append(on_wall(edge, 0.5, across, above, min(top - above - 1.0, across * 1.5), 0.3))
    signs = [board(edge, 0.5, 5.4, min(wide - 1.0, 12.0), 2.0, words[0], (number * 3) % 7),
             blade(edge, 0.02, 9.0, min(room, 12.0), words[1], (number * 3 + 2) % 7),
             blade(edge, 0.98, 8.0, min(room, 11.0), words[2], (number * 3 + 4) % 7)]
    bands = [(8.4, SHOP, rgb, 3.4), (top, PLAIN, rgb, 4.0)]
    return screen_block(f"akihabara-{number}", solid, bands, screens, posters, signs)


def radio_kaikan(site: Site) -> Monument:
    """The white building of small shops between the station and Chuo-dori, its name in tall yellow boards."""
    solid = standing_at(site, *RADIO_KAIKAN)
    ring, top = outline(solid["geom"], 1.0), solid["y1"]
    east, west = wall(ring, EAST), wall(ring, WEST)
    north = wall(ring, (0, -1))
    bands = [(9.0, SHOP, (236, 206, 60), 3.4), (top, PLAIN, (234, 234, 230), 4.4)]
    screens = [on_wall(east, 0.72, 12.0, 14.0, 8.0)]
    posters = [on_wall(east, 0.28, 11.0, 12.0, 15.0, 0.3), on_wall(east, 0.72, 11.0, 24.0, 13.0, 0.3),
               on_wall(west, 0.35, 12.0, 14.0, 16.0, 0.3), on_wall(north, 0.5, 12.0, 17.0, 16.0, 0.3)]
    signs = [board(edge, 0.5, top - 6.0, 20.0, 3.6, "秋葉原ラジオ会館", 2, 0.3) for edge in (east, west)]
    signs += [board(edge, 0.5, 6.2, 14.0, 2.0, "ラジオ会館", 2) for edge in (east, west)]
    signs += [blade(east, 0.5, 11.0, 24.0, "世界のラジオ会館", 2, 1.8), board(north, 0.5, 11.0, 17.0, 3.2, "秋葉原ラジオ会館", 2, 0.3),
              blade(north, 0.04, 11.0, 24.0, "秋葉原", 0, 1.8)]
    return screen_block("radio-kaikan", solid, bands, screens, posters, signs)


def arcade(_: Site) -> Monument:
    """The red brick arches of the old Manseibashi Station along the Kanda River."""
    middle = np.mean((ARCADE_FROM, ARCADE_TO), axis=0)
    line = shapely.LineString((ARCADE_FROM, ARCADE_TO))
    return Monument("brick_arcade", *middle, {"from": ARCADE_TO, "to": ARCADE_FROM},
                    solids=[(line.buffer(0.5, cap_style="flat"), 6.6)], clear=line.buffer(1.5))


def street_arch(site: Site, street: str, at: tuple, name: tuple[str, int], under: tuple[str, int]) -> Monument:
    """An arch over a shopping lane, as wide as the lane is between its walls: what its board and the line below say,
    each with its colour."""
    lanes = [r["geom"] for r in overture("segment") if primary_name(r) == street]
    lane = min(lanes, key=lambda line: line.distance(shapely.Point(at)))
    start = lane.project(shapely.Point(at))
    a, b = (np.array(lane.interpolate(start + d).coords[0]) for d in (-3.0, 3.0))
    u = (b - a) / np.linalg.norm(b - a)
    walls = shapely.union_all(near([s["geom"] for s in site.solids if s["y0"] == 0], lane, 9.0))
    centre, reach = between_walls(walls, np.array(lane.interpolate(start).coords[0]), u, 6.5)
    half = round(min(sum(reach) / 2 - 0.45, 5.5), 2)
    side = np.array((-u[1], u[0]))
    posts = [shapely.Point(centre + side * k * half).buffer(0.45, quad_segs=1) for k in (1, -1)]
    signs = []
    for n in (u, -u):
        x, z = centre + n * 0.42
        place = {"x": round(float(x), 2), "z": round(float(z), 2), "nx": round(float(n[0]), 4),
                 "nz": round(float(n[1]), 4), "v": 0}
        signs += [{"t": name[0], **place, "y": 7.35, "w": round(1.5 * half, 2), "h": 1.6, "c": name[1]},
                  {"t": under[0], **place, "y": 5.75, "w": round(1.0 * half, 2), "h": 0.75, "c": under[1]}]
    spec = {"x": round(float(centre[0]), 2), "z": round(float(centre[1]), 2), "axis": side.round(4).tolist(),
            "half": half}
    return Monument("ameyoko_arch", *centre, spec, solids=[(post, 9.0) for post in posts],
                    clear=shapely.Point(centre).buffer(half + 2.0), signs=signs)


def saigo(_: Site) -> Monument:
    """Saigo Takamori out walking his dog, at the south end of the park."""
    x, z = SAIGO
    f = np.array(SAIGO_FACING)
    s = np.array((-f[1], f[0]))
    ground = shapely.Polygon([np.array(SAIGO) + (s * a + f * b) * STEP for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1))])
    return Monument("saigo", x, z, {"x": x, "z": z, "facing": SAIGO_FACING, "half": STEP}, solids=[(ground, 7.6)],
                    clear=ground.buffer(6.0))


def bentendo(site: Site) -> Monument:
    """The eight-sided hall on the island in Shinobazu Pond and the hall of worship before it."""
    octagon = standing_at(site, *OCTAGON)
    hall = shapely.Polygon(HALL)
    middle = octagon["geom"].centroid
    axis = np.subtract(HALL[1], HALL[0])
    long, wide = np.linalg.norm(np.subtract(HALL[2], HALL[1])), np.linalg.norm(axis)
    spec = {"x": round(middle.x, 2), "z": round(middle.y, 2), "r": round(float(np.sqrt(octagon["geom"].area / 2.83)), 2),
            "axis": (axis / wide).round(4).tolist(),
            "hall": {"x": round(hall.centroid.x, 2), "z": round(hall.centroid.y, 2), "wide": round(float(wide), 2),
                     "long": round(float(long), 2)}}
    ground = shapely.union(octagon["geom"], hall)
    return Monument("bentendo", middle.x, middle.y, spec, solids=[(part, 9.0) for part in polygons(ground)],
                    replaces=ground.buffer(1.2), clear=ground.buffer(4.0))


def fountain(_: Site) -> Monument:
    """The jets in the long basin before the National Museum."""
    basin = next(r["geom"] for r in overture("water") if FOUNTAIN_BOX.contains(r["geom"]))
    corners = np.array(basin.minimum_rotated_rectangle.exterior.coords)
    sides = sorted((corners[1] - corners[0], corners[2] - corners[1]), key=np.linalg.norm)
    long = sides[1]
    spec = {"ring": rings(basin.simplify(0.4))[0], "x": round(basin.centroid.x, 2), "z": round(basin.centroid.y, 2),
            "axis": (long / np.linalg.norm(long)).round(4).tolist(), "half": round(float(np.linalg.norm(long)) / 2, 2)}
    return Monument("fountain", basin.centroid.x, basin.centroid.y, spec, clear=basin.buffer(3.0))


def museum(site: Site) -> Monument:
    """Le Corbusier's main building of the National Museum of Western Art: a closed box of pebbled panels on pillars."""
    solid = standing_at(site, *MUSEUM)
    ring, top = outline(solid["geom"], 1.0), solid["y1"]
    geom = shapely.Polygon(ring)
    inner = max(polygons(geom.buffer(-5.0, join_style="mitre")), key=lambda p: p.area)
    pillars = []
    edge = geom.buffer(-0.9, join_style="mitre").exterior
    for d in np.arange(0.0, edge.length, 6.35):
        p = edge.interpolate(d)
        pillars.append([round(p.x, 2), round(p.y, 2)])
    spec = {"ring": ring, "inner": rings(inner)[0], "top": top, "pillars": pillars}
    solids = [(inner, top)] + [(shapely.Point(p).buffer(0.35, quad_segs=1), 4.0) for p in pillars]
    return Monument("museum", geom.centroid.x, geom.centroid.y, spec, solids=solids, replaces=footprint(solid),
                    paved=geom, clear=geom.buffer(1.0))


# Points inside the worship halls and the Karamon Gate, separate from the neighbouring buildings.
HALLS = {"myojin": (6098, -1337), "toshogu": (6341, -2817), "karamon": (6362.4, -2813.2), "kiyomizu": (6603, -2518)}


def sanctuary(site: Site, key: str) -> Monument:
    solid = standing_at(site, *HALLS[key])
    plan = solid["geom"]
    # The stone platform, like the old block, occupies the actual outline down to the ground.
    return Monument("sanctuary", *plan.centroid.coords[0], {"key": key, "ring": rings(plan)[0]},
                    solids=[(plan, solid["y1"])], replaces=footprint(solid))


def bunka_kaikan(site: Site) -> Monument:
    block = standing_at(site, 6750, -2690)
    base = block["geom"]
    origin, axis = (6774.55, -2730.15), (-0.872, -0.489)
    axes = Axes(origin, axis)
    columns = [(s, 0.25, -0.24, 0.58, 10) for s in range(-42, 43, 6)]
    doors = [(s, 2.62, 0.12, 0.68, 4.2) for s in range(-15, 16, 6)]
    spec = {"ring": rings(base)[0], "origin": origin, "axis": axis, "columns": columns, "doors": doors}
    front = [(axes.rect(s - half, s + half, a, b), top) for s, half, a, b, top in columns + doors]
    return Monument("bunka_kaikan", *base.centroid.coords[0], spec,
                    solids=[(base, block["y1"]), *front], replaces=footprint(block))


FOUNTAIN_BOX = shapely.box(6700, -3029, 6790, -2930)


def plan(site: Site) -> list[Monument]:
    fronts = [front(n, site, *what) for n, what in enumerate(FRONTS)]
    return [radio_kaikan(site), *fronts, arcade(site), street_arch(site, AMEYOKO, ARCH_AT, ("アメヤ横丁", 0), ("AMEYOKO", 2)), saigo(site), bentendo(site), fountain(site),
            museum(site), bunka_kaikan(site), *(sanctuary(site, key) for key in HALLS)]
