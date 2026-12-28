"""Plan side of the models made by hand in Toranomon: where each stands and what it takes up. See handmade.py."""
import numpy as np
import shapely

from common import GLASS, PLAIN, SHOP, polygons
from handmade import Monument, Site, beside, mostly_on, rectangle
from monuments_shibuya import WHITE, block, board, footprint, joint, outline, standing_at, tower, wall

SILVER, GLASS_BLUE, STONE = (206, 210, 212), (186, 204, 222), (196, 192, 184)

KASUMIGASEKI, KASUMIGASEKI_TOP = (4217.0, 2080.0), 147.0
# the corner that a way cuts off the tower of the ministries, where a slab and a stub as high as the tower would be left
CUT_OFF = [(4321.55, 2086.42), (4352.0, 2099.82), (4345.0, 2116.0), (4312.0, 2104.0)]

# Kotohira-gu: its hall and the one behind it, the hall for dances and the stall for charms, each as the middle, the way it is long,
# half its length and depth, and the height of its eaves
FRONT, SIDE = (-0.594, -0.804), (0.74, -0.673)
HALLS = [((4300.6, 2259.4), FRONT, (8.0, 5.6), 5.0), ((4289.2, 2267.6), FRONT, (6.2, 5.6), 4.4), ((4334.2, 2247.1), SIDE, (4.1, 4.1), 3.4),
         ((4341.4, 2252.8), (0.44, -0.898), (2.8, 2.6), 2.6)]
# the bronze torii on Sakurada-dori, and the way from there through the ground floor of the shrine's own tower of offices
TORII, APPROACH = (4353.6, 2270.6), (0.8937, 0.4487)
KOTOHIRA_TOWER, KOTOHIRA_TOP, PASSAGE, PASSAGE_HIGH = (4330.0, 2272.0), 111.2, 9.0, 6.4

# Toranomon Hills. The survey has each tower as one block with the shops at its foot; what the map knows of the towers themselves:
MORI, MORI_FOOT, MORI_TOP = (4402.0, 2573.0), 17.0, 247.0
MORI_TOWER = [(4413.7, 2531.2), (4408.2, 2535.9), (4403.8, 2546.6), (4392.2, 2574.6), (4391.6, 2579.9), (4392.9, 2584.3), (4396.9, 2588.7),
              (4409.8, 2599.1), (4427.3, 2611.2), (4448.9, 2623.9), (4456.4, 2618.5), (4472.2, 2577.9), (4472.2, 2573.7), (4470.3, 2569.8),
              (4467.7, 2566.8), (4454.9, 2556.7), (4441.1, 2546.9), (4425.6, 2537.5)]
# the one over the station: its middle, the way of the avenue that it stands across, half its length and depth
STATION, STATION_FOOT, STATION_TOP = (4199.0, 2496.0), 33.0, 265.75
STATION_MIDDLE, STATION_AXIS, STATION_HALF = (4200.0, 2496.0), (0.917, 0.3989), (35.0, 23.0)
BUSINESS, BUSINESS_FOOT, BUSINESS_TOP = (4477.0, 2468.0), 19.0, 185.4
BUSINESS_MIDDLE, BUSINESS_AXIS, BUSINESS_HALF = (4470.0, 2462.0), (0.3714, -0.9285), (32.0, 26.0)


def kasumigaseki(site: Site) -> Monument:
    """Japan's first skyscraper, of 1968: a slab behind a close grid of aluminium."""
    solid = standing_at(site, *KASUMIGASEKI)
    geom = shapely.Polygon(outline(solid["geom"], 1.5))
    # the hall on the ground floor stands back under the offices
    hall, dark = geom.buffer(-2.0, join_style="mitre"), (120, 134, 148)
    blocks = [block(hall, 0.0, 9.0, GLASS, (150, 160, 166)), block(geom, 9.0, 140.0, GLASS, dark, SILVER, SILVER),
              block(geom, 140.0, KASUMIGASEKI_TOP, PLAIN, SILVER)]
    return tower("kasumigaseki", [(hall, KASUMIGASEKI_TOP)], blocks, footprint(solid))


def shrine(site: Site) -> Monument:
    halls = [{"middle": middle, "axis": axis, "half": half, "eave": eave} for middle, axis, half, eave in HALLS]
    grounds = [rectangle(hall["middle"], hall["axis"], hall["half"]) for hall in halls]
    ground = shapely.union_all(grounds)
    taken = ground.buffer(4.0, join_style="mitre")
    side = np.array((-APPROACH[1], APPROACH[0]))
    legs = [np.asarray(TORII) + side * k * 2.6 for k in (-1, 1)]
    court = shapely.union_all([ground, shapely.LineString([(4309.0, 2253.5), (4324.0, 2256.5), TORII]).buffer(6.0)]).convex_hull
    lanterns = [beside(HALLS[0][0], FRONT, s, t) for t in (10.0, 14.5) for s in (-5.0, 5.0)]
    solids = [(ring, 5.0) for ring in grounds] + [(shapely.Point(p).buffer(0.45, quad_segs=2), 5.0) for p in legs]
    solids += [(shapely.Point(p).buffer(0.5, quad_segs=1), 2.4) for p in lanterns]
    return Monument("kotohira", *HALLS[0][0], {"halls": halls, "torii": TORII, "across": side.round(4).tolist(), "lanterns": lanterns,
                                               "front": FRONT}, solids=solids,
                    replaces=shapely.union(taken, mostly_on(site, taken)), paved=court, clear=court, lamps=lanterns)


def kotohira_tower(site: Site) -> list[Monument]:
    """The offices over the way to the shrine, whose ground floor is open along it, and the pillars that carry them there."""
    solid = standing_at(site, *KOTOHIRA_TOWER)
    whole = shapely.Polygon(outline(solid["geom"], 1.0))
    a, b = wall(outline(whole), (0.45, -0.89))
    middle, u = (a + b) / 2, (b - a) / np.linalg.norm(b - a)
    strip = rectangle(middle, u, (40.0, PASSAGE))
    way, core = whole.intersection(strip), max(polygons(whole.difference(strip)), key=lambda g: g.area)
    half = float(np.linalg.norm(b - a)) / 2
    posts = [beside(middle, u, s, -1.0) for s in np.linspace(-half + 1.2, half - 1.2, 5)]
    glass = (172, 188, 200)
    made = tower("kotohira-tower", [(whole, KOTOHIRA_TOP)], [block(core, 0.0, PASSAGE_HIGH, SHOP, STONE),
                                                             block(whole, PASSAGE_HIGH, KOTOHIRA_TOP, GLASS, glass, STONE, STONE)], footprint(solid))
    made.solids = [(core, KOTOHIRA_TOP)]
    made.roofs, made.lamps, made.clear = [(way, PASSAGE_HIGH)], posts, way
    return [made, Monument("pillars", *middle, {"posts": posts, "top": PASSAGE_HIGH},
                           solids=[(shapely.Point(p).buffer(0.6, quad_segs=2), PASSAGE_HIGH) for p in posts])]


def hills(site: Site) -> list[Monument]:
    """The towers of Toranomon Hills on their shops, each in its own shape."""
    out = []
    solid, high = standing_at(site, *MORI), shapely.Polygon(MORI_TOWER)
    foot = shapely.Polygon(outline(solid["geom"], 1.5))
    mori = tower("toranomon-mori", [(foot, MORI_FOOT), (high, MORI_TOP)], [
        block(foot, 0.0, MORI_FOOT, SHOP, STONE, WHITE), block(high, MORI_FOOT, 226.0, GLASS, GLASS_BLUE, WHITE, WHITE), joint(high, 226.0, 230.0),
        block(high, 230.0, MORI_TOP, GLASS, GLASS_BLUE, WHITE, WHITE)], footprint(solid))
    mori.signs = [board(wall(outline(foot), (0.38, -0.93)), 0.5, 10.6, 13.0, 1.6, "TORANOMON HILLS", 7, 0.7)]
    out.append(mori)
    solid = standing_at(site, *BUSINESS)
    foot = shapely.Polygon(outline(solid["geom"], 1.5))
    high = rectangle(BUSINESS_MIDDLE, BUSINESS_AXIS, BUSINESS_HALF)
    out.append(tower("toranomon-business", [(foot, BUSINESS_FOOT), (high, BUSINESS_TOP)], [
        block(foot, 0.0, BUSINESS_FOOT, SHOP, STONE, WHITE), joint(high, BUSINESS_FOOT, 23.0),
        block(high, 23.0, BUSINESS_TOP, GLASS, (176, 194, 208), WHITE, SILVER)], footprint(solid)))
    solid = standing_at(site, *STATION)
    foot = shapely.Polygon(outline(solid["geom"], 1.5))
    high = rectangle(STATION_MIDDLE, STATION_AXIS, STATION_HALF)
    spec = {"ring": outline(foot, 0.0), "foot": STATION_FOOT, "at": STATION_MIDDLE, "axis": STATION_AXIS, "half": STATION_HALF, "top": STATION_TOP}
    signs = [board(wall(outline(foot), (0.91, 0.41)), 0.5, 7.0, 15.0, 1.6, "虎ノ門ヒルズ駅", 7, 0.7)]
    out.append(Monument("station_tower", *STATION_MIDDLE, spec, solids=[(foot, STATION_FOOT), (high, STATION_TOP)], replaces=footprint(solid),
                        signs=signs))
    return out


def plan(site: Site) -> list[Monument]:
    cut_off = Monument("", *CUT_OFF[0], {}, replaces=shapely.Polygon(CUT_OFF))
    return [cut_off, kasumigaseki(site), shrine(site), *kotohira_tower(site), *hills(site)]
