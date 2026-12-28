"""Plan side of the models made by hand in Aoyama and Jingu Gaien: where each stands and what it takes up. See handmade.py."""
import numpy as np
import shapely

from common import polygons
from handmade import Monument, Site, beside, rays, rectangle
from monuments_nogizaka import estate
from monuments_shibuya import board, footprint, standing_at

# The ginkgo avenue: the middle of its road from before the picture gallery to Aoyama-dori, m from there to the two rows on either
# side, m between the trees of a row, and how large they are at either end: the avenue looks longer when the far ones are lower.
AVENUE, ROWS, STEP, SIZES = [(1708.8, 1649.2), (1790.9, 1856.4), (1855.1, 2018.5)], (9.4, 18.6), 9.0, (2.0, 2.7)

# Jingu Stadium: home plate, the way from there over the pitcher to the scoreboard, the edge of the field, and where its lights stand
HOME, AHEAD = (1476.5, 1767.0), (0.38, -0.925)
FIELD = [(1443.2, 1672.4), (1469.9, 1654.7), (1493.7, 1647.0), (1513.4, 1647.6), (1531.4, 1653.7), (1546.6, 1664.2), (1561.0, 1684.5),
         (1570.4, 1726.6), (1485.0, 1786.0), (1460.5, 1775.5), (1444.3, 1699.4)]
LIGHTS = [(1481.0, 1611.0), (1586.0, 1658.0), (1400.0, 1704.0), (1413.0, 1765.0), (1573.0, 1777.0), (1520.0, 1810.0)]
# its stands are cut into this many pieces round the field, two of them with a way through below, HEAD m high; they are as high
# as this round the diamond and behind the outfield
PIECES, GATES, HEAD, DIAMOND, OUTFIELD = 90, (2, 42), 3.5, 13.0, 8.6
# m of the stands that is flat along their upper edge, as a share of their depth
WALKWAY = 0.93

# The rugby ground: the way from one goal to the other, the middle of the pitch, and its four stands, each as the middle of its foot
# at the pitch, the way it looks, half its length, its depth and height
RUGBY, PITCH = (0.372, 0.928), (1613.2, 1926.0)
STANDS = [((1574.5, 1938.8), (0.928, -0.372), 70.5, 21.0, 12.0), ((1652.4, 1913.4), (-0.928, 0.372), 68.5, 27.0, 9.0),
          ((1589.0, 1860.0), (0.372, 0.928), 34.0, 19.0, 6.4), ((1640.9, 1993.0), (-0.372, -0.928), 36.8, 19.0, 6.4)]
# its goal posts, along the pitch and across it from the middle
GOALS = [(s, t) for s in (-50.0, 50.0) for t in (-2.8, 2.8)]
RUGBY_BLOCKS = [(1560.0, 1950.0), (1660.0, 1880.0), (1644.0, 2002.0)]

# the two stone lanterns where Omotesando leaves Aoyama-dori, and the way they look: over the crossing
LANTERNS, OVER_THE_CROSSING = [(1081.0, 2732.4), (1062.8, 2757.8)], (0.857, 0.515)

# Prada: each corner of its glass with the height of the walls there, and the peak of the roof
PRADA, PEAK = [(1267.0, 2907.1, 27.0), (1257.0, 2898.3, 31.0), (1243.2, 2908.3, 29.0), (1246.2, 2918.3, 24.0),
               (1256.0, 2924.9, 26.0)], (1254.0, 2908.5, 33.3)

# Toyokawa Inari: its halls, each as the middle, the way it is long, half its length and depth, the height of its eaves and ridge.
# The first is the main one, which looks to Aoyama-dori over the court.
ALONG, OUT = (0.7579, 0.6523), (-0.6523, 0.7579)
HALLS = [((2926.4, 1500.6), ALONG, (7.6, 6.4), 5.6, 10.8), ((2914.6, 1489.8), ALONG, (6.2, 8.0), 4.8, 9.2),
         ((2910.9, 1508.6), (0.7956, -0.6059), (4.8, 5.4), 6.2, 10.6), ((2904.0, 1501.5), (0.7409, -0.6716), (3.3, 3.3), 3.6, 6.0),
         ((2945.1, 1509.1), ALONG, (2.6, 2.3), 3.2, 5.2),
         ((2956.5, 1512.2), (0.8146, -0.58), (6.6, 2.5), 3.0, 4.8)]
BASIN = (2927.6, 1520.2)
# the gate on the pavement, the way it is wide, how far the frames full of lanterns reach to either side, and the hill of foxes
GATE, FENCE, FRAMES = (2921.4, 1540.6), (0.811, -0.585), (4.6, 13.6)
FOX_HILL = (2940.5, 1519.5)


def ginkgo_avenue(site: Site) -> Monument:
    """Four rows of ginkgos, the trunks as wide as the trees are large."""
    line = shapely.LineString(AVENUE)
    crossing = shapely.union_all([r.line.buffer(r.half + 2.5, cap_style="flat") for r in site.roads if not line.buffer(9.0).contains(r.line)])
    taken = shapely.union_all([crossing, *(s["geom"].buffer(3.5) for s in site.solids if s["geom"].distance(line) < 40.0)])
    trees = []
    for s in np.arange(20.0, line.length - 20.0, STEP):
        p, q = (np.array(line.interpolate(d).coords[0]) for d in (s, s + 0.5))
        side = np.array((q[1] - p[1], p[0] - q[0])) / 0.5
        size = round(float(np.interp(s, (0, line.length), SIZES)), 2)
        for off in (*ROWS, *(-row for row in ROWS)):
            x, z = p + side * off
            if not taken.contains(shapely.Point(x, z)):
                trees.append((round(float(x), 1), round(float(z), 1), size))
    solids = [(shapely.Point(x, z).buffer(0.17 * size, quad_segs=1), 8.0) for x, z, size in trees]
    return Monument("", *AVENUE[1], {}, solids=solids, ginkgos=trees)


def stadium(site: Site) -> Monument:
    """Jingu Stadium: the stands round the field, higher round the diamond, and two ways through under them onto the grass."""
    solid = standing_at(site, 1590.0, 1700.0)
    outer, field = solid["geom"].convex_hull, shapely.Polygon(FIELD)
    middle = field.centroid.coords[0]
    rim, fence = np.array(rays(outer, PIECES, middle)), np.array(rays(field, PIECES, middle))
    # how far each piece is out from home plate, on the way to the scoreboard
    far = (fence - HOME) @ np.array(AHEAD)
    tops = np.interp(far, (66.0, 80.0), (DIAMOND, OUTFIELD))
    piece = lambda i: shapely.Polygon([fence[i], fence[(i + 1) % PIECES], rim[(i + 1) % PIECES], rim[i]])
    low, high = ([piece(i) for i in range(PIECES) if i not in GATES and (tops[i] > 10.0) == k] for k in (False, True))
    solids = [(part, top) for parts, top in ((low, OUTFIELD), (high, DIAMOND)) for part in polygons(shapely.union_all(parts), 1.0)]
    for at in LIGHTS:
        way = np.array(middle) - at
        solids.append((rectangle(at, way / np.linalg.norm(way), (2.4, 2.4)), 34.0))
    under = [s for s in site.solids if s["geom"].area < 250.0 and any(s["geom"].distance(shapely.Point(p)) < 4.0 for p in LIGHTS)]
    signs, roofs, lamps = [], [], []
    for i in GATES:
        roofs.append((piece(i), HEAD))
        signs.append(board((rim[i], rim[i + 1]), 0.5, HEAD + 0.6, 6.4, 1.2, "神宮球場", 7, 0.35))
        lamps += [((fence[i] + fence[i + 1]) / 2 * (1 - w) + (rim[i] + rim[i + 1]) / 2 * w).tolist() for w in (0.3, 0.8)]
    behind = int(np.argmin(far))
    signs.append(board((rim[behind], rim[behind + 1]), 0.5, 10.9, 6.6, 1.1, "明治神宮野球場", 7, 0.35))
    # the light of the six towers on the grass
    xs, zs = np.meshgrid(*(np.arange(a + 6.0, b, 15.0) for a, b in zip(field.bounds[:2], field.bounds[2:])))
    lamps += [(float(x), float(z)) for x, z in zip(xs.ravel(), zs.ravel()) if field.buffer(-5.0).contains(shapely.Point(x, z))]
    # people come in at one gate, walk round the track before the fence and leave by the other
    inside = [fence[k] + (np.array(middle) - fence[k]) * 0.05 for k in range(GATES[0] + 1, GATES[1] + 1)]
    ends = [(rim[i] + rim[i + 1]) / 2 + ((rim[i] + rim[i + 1]) / 2 - middle) * 0.04 for i in GATES]
    walk = np.round([ends[0], *inside, ends[1]], 1).ravel().tolist()
    board_at = shapely.LineString([HOME, np.array(HOME) + np.array(AHEAD) * 300.0]).intersection(outer.exterior)
    spec = {"rim": rim.round(2).tolist(), "fence": fence.round(2).tolist(), "tops": tops.round(2).tolist(), "gates": GATES, "head": HEAD,
            "walkway": WALKWAY, "field": FIELD, "home": HOME, "ahead": AHEAD, "lights": LIGHTS, "middle": [round(v, 2) for v in middle],
            "board": (np.array(board_at.coords[0]) - np.array(AHEAD) * 5.0).round(2).tolist()}
    return Monument("ballpark", *middle, spec, solids=solids, replaces=shapely.union_all([outer.buffer(1.0), *(footprint(s) for s in under)]),
                    lawn=field, clear=outer.buffer(3.0), roofs=roofs, signs=signs, lamps=lamps, walks=[walk], node="ballpark")


def rugby_ground(site: Site) -> Monument:
    """Chichibunomiya, the home of Japanese rugby: four low stands round a pitch, open at the corners."""
    ground = lambda foot, way, half, deep: rectangle(np.array(foot) - np.array(way) * deep / 2, (way[1], -way[0]), (half, deep / 2))
    solids = [(ground(foot, way, half, deep), high) for foot, way, half, deep, high in STANDS]
    goals = [beside(PITCH, RUGBY, *post) for post in GOALS]
    old = shapely.union_all([footprint(standing_at(site, *p)) for p in RUGBY_BLOCKS])
    pitch = rectangle(PITCH, RUGBY, (66.0, 38.0))
    stands = [{"foot": foot, "way": way, "half": half, "deep": deep, "top": high} for foot, way, half, deep, high in STANDS]
    name = beside(STANDS[0][0], (STANDS[0][1][1], -STANDS[0][1][0]), 0.0, -21.0)
    axis = np.array((-STANDS[0][1][1], STANDS[0][1][0]))
    signs = [board((np.array(name) - axis * 12.0, np.array(name) + axis * 12.0), 0.5, 8.0, 17.0, 1.6, "秩父宮ラグビー場", 7, 0.3)]
    return Monument("rugby", *PITCH, {"stands": stands, "pitch": PITCH, "along": RUGBY, "goals": GOALS},
                    solids=[*solids, *((shapely.Point(post).buffer(0.3, quad_segs=2), 13.0) for post in goals)],
                    replaces=shapely.union_all([old, *(g for g, _ in solids)]), lawn=pitch, clear=pitch, signs=signs, node="rugby")


def lanterns() -> Monument:
    way = OVER_THE_CROSSING
    grounds = [rectangle(p, (way[1], -way[0]), (1.75, 1.75)) for p in LANTERNS]
    return Monument("omotesando", *LANTERNS[0], {"at": LANTERNS, "way": way}, solids=[(g, 7.4) for g in grounds],
                    clear=shapely.union_all(grounds).buffer(2.5), lamps=[tuple(p) for p in LANTERNS])


def prada(site: Site) -> Monument:
    solid = standing_at(site, *PEAK[:2])
    geom = shapely.Polygon([p[:2] for p in PRADA])
    # the frame of its doors stands before the glass
    a, way = np.array(PRADA[0][:2]), np.subtract(PRADA[1][:2], PRADA[0][:2])
    doors = shapely.LineString([a + way / np.linalg.norm(way) * s for s in (1.6, 5.6)]).buffer(0.5, cap_style="flat")
    return Monument("prada", *PEAK[:2], {"corners": PRADA, "peak": PEAK}, solids=[(geom, 28.0), (doors, 3.2)], replaces=footprint(solid),
                    clear=footprint(solid).buffer(6.0))


def inari() -> Monument:
    """Toyokawa Inari: a temple whose hall for the fox goddess stands behind a stone torii and frames full of red lanterns."""
    halls = [{"middle": middle, "axis": axis, "half": half, "eave": eave, "ridge": ridge} for middle, axis, half, eave, ridge in HALLS]
    grounds = [rectangle(hall["middle"], hall["axis"], hall["half"]) for hall in halls]
    basin = rectangle(BASIN, ALONG, (1.9, 1.4))
    # the trough, and the posts of the roof over it
    trough = [(rectangle(BASIN, ALONG, (1.2, 0.55)), 0.8), *((rectangle(beside(BASIN, ALONG, s, t), ALONG, (0.15, 0.15)), 2.7)
                                                             for s in (-1.6, 1.6) for t in (-1.1, 1.1))]
    frames = [rectangle(beside(GATE, FENCE, k * sum(FRAMES) / 2, 0.0), FENCE, ((FRAMES[1] - FRAMES[0]) / 2 + 0.2, 0.5)) for k in (-1, 1)]
    legs = [shapely.Point(beside(GATE, FENCE, k * 2.9, 0.0)).buffer(0.5, quad_segs=2) for k in (-1, 1)]
    steps = np.array(beside(HALLS[0][0], ALONG, 0.0, 9.6))
    # banners down both sides of the way from the gate to the steps, and foxes at its two ends
    way = steps - np.array(GATE)
    side = np.array((-way[1], way[0])) / np.linalg.norm(way)
    banners = [np.round(np.array(GATE) + way * w + side * k * 3.4, 2).tolist() for w in np.linspace(0.16, 0.86, 6) for k in (-1, 1)]
    foxes = [np.round(p + side * k * out, 2).tolist() for p, out in ((np.array(GATE) + way * 0.05, 4.3), (steps, 3.6)) for k in (-1, 1)]
    hill = shapely.Point(FOX_HILL).buffer(3.5, quad_segs=3)
    court = shapely.union_all([*grounds[:3], *frames, hill, basin]).convex_hull
    ground = shapely.union_all(grounds)
    # the steps of the porch and the posts of its roof
    middle, axis, (_, deep), *_ = HALLS[0]
    porch = [(rectangle(beside(middle, axis, 0.0, deep + 0.7), axis, (2.6, 0.7)), 0.7),
             *((rectangle(beside(middle, axis, s, deep + 2.5), axis, (0.2, 0.2)), 4.1) for s in (-2.8, 2.8))]
    solids = [(g, eave) for g, (*_, eave, _) in zip(grounds, HALLS)] + [*porch, *trough, (hill, 1.2)]
    solids += [(g, 4.4) for g in frames] + [(g, 5.5) for g in legs] + [(shapely.Point(p).buffer(0.5, quad_segs=1), 1.8) for p in foxes]
    spec = {"halls": halls, "basin": BASIN, "along": ALONG, "out": OUT, "gate": GATE, "fence": FENCE, "frames": FRAMES, "banners": banners,
            "foxes": foxes, "way": (way / np.linalg.norm(way)).round(4).tolist(), "hill": FOX_HILL}
    walks = [np.round([np.array(GATE) - way * 0.12, GATE, steps, beside(HALLS[2][0], HALLS[2][1], 0.0, 8.0)], 1).ravel().tolist()]
    lamps = [beside(GATE, FENCE, k * d, 1.5) for k in (-1, 1) for d in (5.0, 9.0, 13.0)] + [steps.round(2).tolist(), FOX_HILL]
    # nothing of the map's stands in the way to the hall, nor a tree before the gate
    open_way = shapely.LineString([np.array(GATE) - way * 0.3, steps]).buffer(3.4)
    replaces = shapely.union_all([ground.buffer(3.0, join_style="mitre"), basin.buffer(2.5), open_way])
    return Monument("inari", *HALLS[0][0], spec, solids=solids, replaces=replaces, paved=court,
                    clear=shapely.union(court, open_way), lamps=lamps, walks=walks)


def plan(site: Site) -> list[Monument]:
    return [*estate(site), ginkgo_avenue(site), stadium(site), rugby_ground(site), lanterns(), prada(site), inari()]
