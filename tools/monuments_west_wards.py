"""Footprints of the sights in Toshima and the western parts of Shinjuku, Shibuya and Shinagawa. See handmade.py."""
import numpy as np
import shapely as sh
from shapely.ops import substring

from area import AREAS
from common import lines, overture, polygons, primary_name
from districts.west_wards import WALKS
from handmade import Monument, Site, beside, mostly_on, rectangle
from monuments_asakusa import arcade
from monuments_kit import building, ground_floor
from monuments_shibuya import board
from monuments_ueno import street_arch
from precincts import torii

__all__ = ["ENTRANCES", "WALKS", "models"]

# Places that share a block with ordinary shops, homes and offices, or whose survey is a plain box.
ENTRANCES = {
    "rampo", "hareza", "toshima_hall", "gakushuin", "stamps", "taisho", "kumagai", "showa_retro", "waseda_shochiku", "big_box",
    "soseki", "la_kagu", "yarai_noh", "new_national_theatre", "opera_city", "jica", "koga", "tokai", "hanawa", "yamatane",
    "topmuseum", "shibuya_museum", "costume", "seisen", "toc", "gate_city", "thinkpark", "gotenyama", "shinagawa_hall", "kamijo",
    "hoshi", "shinagawa_history", "curian", "terrada", "incinerator", "hillside", "daikanyama_address", "log_road", "globe_tokyo",
    "mejiro_station", "otsuka_station", "sugamo_station", "ikebukuro_station", "shin_okubo", "oi_racecourse",
    "meguro_station", "gotanda_station", "osaki_station", "yodobashi_market",
}
# Stacks of waste plants, baths and heating plants, which the survey draws as houses as high as a tower: middle, height, radius.
CHIMNEYS = {
    "sunshine": [((1221, -4933), 210, 8.4), ((2010, -5392), 79, 2.4)],
    "zoshigaya": [((1052, -3742), 74, 3.3)],
    "daikanyama": [((557.3, 4112), 150, 5.4)],
    "ebisu": [((1287, 5450), 96, 3.2)],
    "meguro": [((1512, 7885), 60, 4.8)],
    "osaki": [((2609, 8873), 66, 4)],
    "tennozu": [((4476, 8303), 64, 2.9)],
    "yashio": [((4881, 8858), 87, 8.6)],
}
# The stops of the Toden Arakawa Line: the middle of the platforms on both sides of the tracks.
TRAM_STOPS = {
    "sunshine": [("向原", (2224, -4332)), ("都電雑司ヶ谷", (1576, -3794))],
    "zoshigaya": [("面影橋", (1244, -2553)), ("学習院下", (1087, -2924)), ("鬼子母神前", (1298, -3352))],
    "otsuka": [("大塚駅前", (2600, -4599)), ("巣鴨新田", (2463, -5050))],
    "sugamo": [("庚申塚", (2642, -5504)), ("新庚申塚", (2724, -5717))],
    "waseda": [("早稲田", (1685, -2419))],
}
# Half the gauge of 1372 mm, half a railhead, half the width of the bed of one track, and the longest platform (m).
GAUGE, RAIL, BED = 0.69, 0.05, 1.35
PLATFORM = 14.0
# The racecourse of Oi: its middle, the way of its straights, half their length, the outer radius of the bends, the width.
OVAL, WAY, STRAIGHT, BEND, TRACK = (3830, 10935), (0.867, -0.498), 193, 131, 25
DIRT, TURF, BLUE, CHALK, BALLAST, STEEL = (186, 158, 120), (92, 148, 88), (58, 112, 170), (236, 236, 230), (141, 132, 121), (196, 198, 200)


def models(site: Site, name: str) -> list[Monument]:
    """What stands in one of the walks."""
    made = [chimney(site, *stack) for stack in CHIMNEYS.get(name, ())]
    if name in TRAM_STOPS:
        made += tramway(site, name)
    return made + SIGHTS.get(name, lambda _: [])(site)


def chimney(site, at, height, radius):
    ground = sh.Point(at).buffer(radius, quad_segs=4)
    return building(site, "chimney", at, (0, 1), (radius, radius), height, ground=ground)


def surfaces(name: str, painted: list[tuple]) -> list[Monument]:
    """Level ground in several colours, a piece for each tile, in place of the city's own. The colours must not overlap."""
    out = []
    for box in AREAS[name].strip.values():
        tile = sh.box(*box)
        faces = [{"color": color, "rings": [np.round(ring.coords, 3).tolist()[:-1] for ring in (part.exterior, *part.interiors)]}
                 for shape, color in painted for part in polygons(shape.intersection(tile), 0.02)]
        ground = sh.union_all([shape for shape, _ in painted]).intersection(tile)
        if faces:
            middle = ground.representative_point()
            out.append(Monument("surface", middle.x, middle.y, {"faces": faces}, lawn=ground, clear=ground.buffer(1)))
    return out


def tramway(site: Site, name: str) -> list[Monument]:
    """The two tracks of the Toden Arakawa Line with its stops. They lie level with the street, as in the city."""
    tracks = [row["geom"] for row in overture("segment") if row["class"] == "tram"]
    if not tracks:
        return []
    way = sh.union_all(tracks)
    rails = sh.union_all([line.parallel_offset(GAUGE, side).buffer(RAIL, cap_style="flat")
                          for line in lines(sh.line_merge(way)) for side in ("left", "right")])
    bed = way.buffer(BED, cap_style="flat", quad_segs=2)
    ground = surfaces(name, [(bed.difference(rails), BALLAST), (rails.intersection(bed), STEEL)])
    # The survey has the roofs over some platforms as buildings on the tracks.
    ground[0].stands_for = [s["key"] for s in site.solids if s["y1"] < 8 and s["geom"].intersects(bed.buffer(1.5))]
    return [*ground,
            *(part for stop in TRAM_STOPS[name] for part in tram_stop(way, bed, *stop))]


def tram_stop(way, bed, words: str, at: tuple) -> list[Monument]:
    """A low roof with a bench and the name on either side of the tracks."""
    nearest = min(lines(way), key=sh.Point(at).distance)
    d = nearest.project(sh.Point(at))
    a, b = (np.array(nearest.interpolate(d + k).coords[0]) for k in (-4, 4))
    along = (b - a) / np.linalg.norm(b - a)
    across = np.array((-along[1], along[0]))
    out = []
    for side in (-1, 1):
        reach = sh.LineString([at, np.asarray(at) + across * side * 12]).intersection(bed)
        far = max((abs(float((np.array(p) - at) @ across)) for p in sh.get_coordinates(reach)), default=BED)
        middle = np.asarray(at) + across * side * (far + 1.3)
        facing = -across * side
        post = lambda s, t, half: rectangle(middle + along * s + across * side * t, along, half)
        wall = np.array([middle + along * 2.2 * k * side + facing * -0.72 for k in (-1, 1)])
        sign = {"t": words, "x": round(float(wall.mean(0)[0]), 2), "z": round(float(wall.mean(0)[1]), 2), "y": 1.75, "v": 0, "c": 7,
                "nx": round(float(facing[0]), 4), "nz": round(float(facing[1]), 4), "w": 2.6, "h": 0.6, "k": 3}
        out.append(Monument("tram_stop", *middle, {"middle": middle.round(2).tolist(), "facing": facing.round(4).tolist()},
                            solids=[(post(0, 0.85, (3, 0.08)), 2.4), (post(0, 0.5, (1.6, 0.2)), 0.5)], replaces=post(0, 0, (4, 1.2)), paved=post(0, 0, (PLATFORM / 2, 1.2)),
                            clear=post(0, 0, (PLATFORM / 2, 1.6)), roofs=[(post(0, 0, (3.4, 1.1)), 2.5)], signs=[sign],
                            lamps=[tuple(np.round(middle, 2).tolist())]))
    return out


def tram(at, along) -> Monument:
    """A car of the Arakawa Line waiting at its stop."""
    facing = (-along[1], along[0])
    return Monument("tram", *at, {"middle": at, "facing": facing}, solids=[(rectangle(at, along, (6.4, 1.15)), 3.6)])


def cottage(site, at, front, half, height, **look) -> Monument:
    """A small house with a pitched roof: its colours, storeys, and whether its walls are boarded."""
    house = building(site, "cottage", at, front, half, height)
    house.spec.update(look)
    return house


def ikebukuro(site):
    # The atrium of the theatre slopes down to West Gate Park. Its plan is cut out of the survey's single block.
    atrium = building(site, "atrium", (702.2, -4456.9), (0.377, -0.926), (27, 14), 30)
    middle = (766, -4446)
    ring = Monument("globe_ring", *middle, {"middle": middle, "facing": (0.69, -0.72)}, clear=sh.Point(middle).buffer(25))
    ring.paved = sh.Point(middle).buffer(24)
    ring.solids = [(sh.Point(beside(middle, (-0.72, -0.69), 19 * np.cos(a), 19 * np.sin(a))).buffer(0.28, quad_segs=2), 8)
                   for a in np.radians(np.arange(0, 360, 36) + 18)]
    ring.solids.append((rectangle(beside(middle, (-0.72, -0.69), 0, -24), (-0.72, -0.69), (10, 3.5)), 8))
    house = building(site, "myonichikan", (609.3, -4064.1), (0.064, 0.998), (27.6, 24.2), 7)
    ground_floor(house, sh.box(-27, -19, 27, -10), sh.box(-9, -23, 9, -8), sh.box(-27, -10, -17, 22), sh.box(17, -10, 27, 22))
    hall = building(site, "morris_hall", (317.5, -4496.3), (0.139, 0.99), (38.4, 9.1), 12)
    hall.solids = [(rectangle(beside(hall.spec["middle"], (0.99, -0.139), k * 20.4, 0), (0.99, -0.139), (18, 9.1)), 12) for k in (-1, 1)]
    passage = rectangle(hall.spec["middle"], (0.99, -0.139), (2.4, 10.5))
    hall.paved, hall.roofs = passage, [(passage, 4.6)]
    return [atrium, ring, house, hall]


def sunshine(site):
    tower = building(site, "sunshine60", (1596.4, -4372.1), (0.556, -0.831), (36.5, 21.4), 240)
    return [ground_floor(tower, sh.box(-37, -21.9, 37, 21.9))]


def zoshigaya(site):
    return [cottage(site, (1816.2, -3409.2), (-0.924, 0.384), (6.9, 6.5), 9.4, wall=(236, 236, 228), trim=(92, 122, 104), roof=(96, 104, 104),
                    storeys=2, boards=True)]


def otsuka(_):
    return [tram((2585, -4585), (0.62, -0.785))]


def waseda(site):
    auditorium = building(site, "okuma", (1907.6, -2101.6), (0.373, -0.928), (23.8, 18.6), 38)
    ground_floor(auditorium, sh.box(-23.8, -18.6, 15, 13), sh.box(14.5, 8.5, 23.5, 17.5),
                 *(sh.box(s - 0.5, 13, s + 0.5, 13.8) for s in (-21, -13.7, -7.1, -0.5, 6.5)))
    museum = building(site, "theatre_museum", (1721.1, -2215), (0.261, 0.965), (13.6, 9.8), 17)
    ground_floor(museum, sh.box(-13.6, -9.8, 13.6, 1), sh.box(-13.6, 0, -6.4, 9.8), sh.box(6.4, 0, 13.6, 9.8), sh.box(-5, 0, 5, 4.4))
    kusama = building(site, "kusama", (2347.6, -1478.8), (0.997, 0.08), (6.8, 7.1), 29)
    ground_floor(kusama, sh.box(-5, -5.3, 5, 5.3).buffer(1.8, quad_segs=4))
    return [auditorium, museum, kusama, tram((1664, -2427), (0.932, 0.363))]


def nagasaki(site):
    return [cottage(site, (-1304.3, -3802.6), (-0.999, 0.044), (6.5, 9.7), 8.6, wall=(203, 184, 154), trim=(104, 74, 52), roof=(74, 76, 80),
                    storeys=2, boards=False)]


def ochiai(site):
    return [cottage(site, (60.9, -3427.4), (-0.068, 0.998), (5.8, 4.5), 6.4, wall=(226, 214, 190), trim=(98, 70, 50), roof=(150, 74, 56),
                    storeys=1, boards=True),
            cottage(site, (-622.3, -3426.8), (0.052, -0.999), (5.1, 3.3), 7, wall=(226, 230, 224), trim=(78, 104, 92), roof=(128, 66, 54),
                    storeys=1, boards=True),
            cottage(site, (-1468.2, -2869.1), (0.444, 0.896), (5.6, 5.2), 6.2, wall=(206, 190, 158), trim=(84, 62, 46), roof=(82, 86, 92),
                    storeys=1, boards=False)]


def ushigome(site):
    front = np.array((-0.187, 0.982))
    shrine = building(site, "akagi", (3219.7, -1650.6), front, (7.6, 13.1), 10)
    ground_floor(shrine, sh.box(-7.6, -13.1, 7.6, 13.1), sh.box(-3.4, 13, 3.4, 14.4))
    factory = building(site, "letterpress", (2823.5, -681.5), (0.998, -0.05), (7.5, 12.5), 13)
    at = np.array(factory.spec["middle"]) + np.array(factory.spec["facing"]) * 12.6
    edge = at + np.outer([-6, 6], [-0.05, -0.998])
    factory.signs = [board(edge, 0.5, 4.3, 6.4, 0.9, "市谷の杜 本と活字館", 7, 0.2)]
    return [shrine, torii(np.array((3219.7, -1650.6)) + front * 21, front, 5, 6.4, "vermilion"), factory,
            Monument("mast", 2381, -374, {"middle": (2381, -374), "facing": (0, 1)})]


def akebonobashi(site):
    return [building(site, "ogasawara", (1536.2, -934.7), (-0.285, -0.958), (17, 17.9), 9.5)]


def uehara(site):
    mosque = building(site, "camii", (-2166.1, 2422.4), (0.062, -0.998), (16.2, 11), 24)
    return [ground_floor(mosque, sh.box(-16.2, -11, 16.2, 9), *(sh.Point(x, 10.4).buffer(0.34, quad_segs=2) for x in range(0, 16, 3)),
                         sh.Point(-3.5, 10).buffer(1.5, quad_segs=3))]


def daikanyama(site):
    shops = [("t_site", at, half, top) for at, half, top in
             (((-104.2, 4528.7), (9.1, 20.6), 13), ((-85.1, 4545), (10.6, 17.6), 11), ((-60.3, 4559.3), (9.1, 20.5), 13))]
    return [building(site, model, at, (-0.733, 0.68), half, top) for model, at, half, top in shops] + [
        cottage(site, (33, 4712.7), (0.82, 0.573), (13.5, 20), 9.4, wall=(208, 194, 166), trim=(92, 66, 46), roof=(78, 82, 88), storeys=2,
                boards=False)]


def ebisu(site):
    castle = building(site, "chateau", (1269.5, 5336.2), (-0.734, -0.68), (16.9, 9.5), 20)
    ground_floor(castle, sh.box(-16.9, -9.5, 16.9, 9.5), sh.box(-17.3, -9.9, -10.9, 9.9), sh.box(10.9, -9.9, 17.3, 9.9))
    # The glass vault over the plaza is a block in the survey. One walks under it.
    middle, along = (1201.5, 5267), (0.707, 0.707)
    ground = rectangle(middle, along, (22.5, 16.2))
    feet = [(rectangle(beside(middle, along, k * 21.9, 0), along, (0.5, 16.4)), 5) for k in (-1, 1)]
    vault = Monument("vault", *middle, {"middle": middle, "facing": (-along[1], along[0]), "half": (22.5, 16.2), "height": 27},
                     solids=feet, replaces=ground, paved=ground, clear=ground, roofs=[(rectangle(middle, along, (16, 16)), 14)])
    return [castle, vault]


def togoshi(site):
    street = min((row for row in overture("segment") if primary_name(row) and row["class"] not in ("footway", "steps")),
                 key=lambda row: row["geom"].distance(sh.Point(1540, 8307)))
    return [street_arch(site, primary_name(street), at, ("戸越銀座", 2), ("TOGOSHI GINZA", 0)) for at in ((1527, 8304), (1580, 8318))]


def koyama(site):
    """The glass roof over the PALM arcade, half a kilometre in parts for the tiles they stand in."""
    line = sh.LineString([(324.1, 7786.9), (413.9, 7877.9), (733, 8178)])
    parts, cuts = [], np.linspace(0, line.length, 7)
    for a, b in zip(cuts, cuts[1:]):
        part = substring(line, a, b)
        parts.append(arcade(site, "武蔵小山 PALM", [tuple(p) for p in np.round(part.coords, 2).tolist()], 3.9, 12.0))
    parts.append(arcade(site, "武蔵小山 PALM", [(322.1, 7790.5), (284.5, 7843.6)], 3.4, 11.4))
    return parts


def oimachi(site):
    stone = building(site, "monument_stone", (2688, 10734), (0.45, -0.89), (2, 2), 3.7)
    tomb = building(site, "monument_stone", (1810, 9948), (-0.75, 0.66), (2, 2), 3.7)
    return [stone, tomb, torii((1804, 9953.3), (-0.75, 0.66), 2.6, 3.6)]


def tennozu(site):
    """The dirt track of Oi Racecourse with the rail round its infield."""
    straight = sh.LineString([beside(OVAL, WAY, k * STRAIGHT, 0) for k in (-1, 1)])
    outer, inner = (straight.buffer(r, quad_segs=10) for r in (BEND, BEND - TRACK))
    rail = [np.round(p.coords[0], 2).tolist() for p in (inner.exterior.interpolate(d) for d in np.arange(0, inner.length, 8))]
    made = surfaces("tennozu", [(outer.difference(inner), DIRT)])
    for part in made:
        part.replaces = part.lawn
    for box in AREAS["tennozu"].strip.values():
        runs = [(a, b) for a, b in zip(rail, rail[1:] + rail[:1]) if sh.box(*box).contains(sh.Point(a))]
        if runs:
            made.append(Monument("rail", *runs[0][0], {"runs": runs}, solids=[(sh.LineString(run).buffer(0.08, cap_style="flat"), 1.1) for run in runs]))
    return made


def yashio(_):
    """The blue pitch of the hockey stadium."""
    middle, along = (4803, 10800), (-0.06, 0.998)
    field, edge = rectangle(middle, along, (45.7, 27.5)), rectangle(middle, along, (51, 32))
    marks = [rectangle(beside(middle, along, s, 0), along, (0.06, 27.4)) for s in (-45.6, -22.9, 0, 22.9, 45.6)]
    marks += [rectangle(beside(middle, along, 0, t), along, (45.6, 0.06)) for t in (-27.4, 27.4)]
    for k in (-1, 1):
        goal = sh.Point(beside(middle, along, k * 45.7, 0))
        marks.append(goal.buffer(14.6, quad_segs=8).exterior.buffer(0.06).intersection(field))
    chalk = sh.union_all(marks)
    return surfaces("yashio", [(edge.difference(field), TURF), (field.difference(chalk), BLUE), (chalk, CHALK)])


SIGHTS = {sight.__name__: sight for sight in (ikebukuro, sunshine, zoshigaya, otsuka, waseda, nagasaki, ochiai, ushigome, akebonobashi,
                                              uehara, daikanyama, ebisu, togoshi, koyama, oimachi, tennozu, yashio)}
