"""Plan side of the models made by hand in Nihombashi: where each stands and what it takes up. See handmade.py."""
import numpy as np
import shapely

import expressway
from common import GLASS, SHOP, polygons
from handmade import Monument, Site, beside, rectangle
from monuments_shibuya import WHITE, blade, block, board, footprint, joint, outline, rebuilt, standing_at, tower, wall

# The bridge from bank to bank, down the middle of its road, and half its width
BRIDGE, BRIDGE_HALF = ((6696.2, 631.5), (6685.3, 681.4)), 13.6
# half the pedestals of the kirin and of the lions, along the bridge and across it
KIRIN_HALF, LION_HALF = (2.6, 0.75), (0.8, 0.8)
# sheds on the squares at its foot that would stand in the picture as houses
SHEDS = [(6650, 692, 6664, 706), (6703, 696, 6711, 703)]

MITSUKOSHI, MITSUKOSHI_TOP, MITSUKOSHI_FRONT = (6590.0, 485.0), 31.0, (0.94, -0.34)
TAKASHIMAYA, TAKASHIMAYA_TOP, TAKASHIMAYA_FRONT = (6610.0, 1030.0), 33.0, (-0.89, -0.46)
# Both have bridges to their other houses over the street behind, and Takashimaya a roof of glass over the one beside it, the Galleria.
# The map has them as houses that reach down to the street, which cuts them in two: a point in either half of each
STORE_BRIDGES = [((6637.8, 513.7), (6640.6, 519.4)), ((6665.0, 1036.0), (6671.5, 1040.0))]
# how far their floors are below the top
STORE_BRIDGE_DOWN = 13.0, 4.0
GALLERIA, GALLERIA_LOW, GALLERIA_HIGH = ((6621.2, 985.6), (6622.0, 995.0)), 34.6, 38.0
# the office of 1930 that the new quarter by the bridge grows around
OLD_OFFICE, OLD_OFFICE_TOP = (6750.0, 696.0), 34.0
EXCHANGE, EXCHANGE_TOP = (7079.0, 814.0), 38.0
# the tower of the stock exchange, and the drum in the corner of its lower part that looks up the river
EXCHANGE_TOWER, EXCHANGE_AXIS, EXCHANGE_HALF, EXCHANGE_HIGH = (7058.0, 798.0), (0.8787, 0.4774), (22.0, 20.0), 78.3
DRUM, DRUM_RADIUS = (7112.5, 843.5), 16.3

# Tokyo Midtown Nihonbashi, finished in 2026 and so younger than the survey: the block of the tower, that by the river, and the tower
MIDTOWN = [(6688.4, 725.2), (6678.5, 737.4), (6661.1, 772.5), (6768.1, 827.5), (6780.7, 829.0), (6817.0, 847.3), (6880.0, 722.1), (6877.8, 718.9),
           (6773.3, 721.9), (6769.1, 727.2), (6758.9, 722.3), (6709.7, 723.9), (6706.3, 732.6)]
RIVERSIDE = [(6779.0, 704.0), (6873.0, 703.0), (6871.5, 676.0), (6778.0, 685.0)]
MIDTOWN_AXIS, MIDTOWN_MIDDLE, MIDTOWN_HALF, MIDTOWN_TOP = (0.8895, 0.4570), (6779.0, 777.0), (38.0, 25.0), 284.0


def _over_the_bridge(middle, axis) -> list:
    """Where the outer sides of the expressway pass over the middle of the bridge, each as (x, z, the way it faces)."""
    slab = expressway.deck(expressway.centre_lines())
    along = lambda t, k: shapely.LineString([beside(middle, axis, 0.0, t), beside(middle, axis, k * 60.0, t)]).intersection(slab)
    out = []
    for k in (-1, 1):
        ends = [max(shapely.get_coordinates(along(t, k)), key=lambda p: np.linalg.norm(p - middle)) for t in (-2.0, 2.0)]
        u = (ends[1] - ends[0]) / np.linalg.norm(ends[1] - ends[0])
        n = np.array((-u[1], u[0]))
        n = n if n @ np.asarray(axis) * k > 0 else -n
        out.append([*np.round((ends[0] + ends[1]) / 2, 2).tolist(), *np.round(n, 4).tolist()])
    return out


def bridge() -> Monument:
    """Nihombashi itself: stone parapets, kirin on both sides of its middle and lions at its four corners."""
    a, b = np.asarray(BRIDGE)
    length = float(np.linalg.norm(b - a))
    axis, middle = (b - a) / length, (a + b) / 2
    half = length / 2
    corners = [(i * half, k * BRIDGE_HALF) for i in (-1, 1) for k in (-1, 1)]
    solids = [(rectangle(beside(middle, axis, 0.0, k * BRIDGE_HALF), axis, (half, 0.3)), 1.2) for k in (-1, 1)]
    solids += [(rectangle(beside(middle, axis, 0.0, k * BRIDGE_HALF), axis, KIRIN_HALF), 6.0) for k in (-1, 1)]
    solids += [(rectangle(beside(middle, axis, s, t), axis, LION_HALF), 5.0) for s, t in corners]
    deck = rectangle(middle, axis, (half + 4.0, BRIDGE_HALF + 0.5))
    lamps = [beside(middle, axis, 0.0, k * BRIDGE_HALF) for k in (-1, 1)] + [beside(middle, axis, s, t) for s, t in corners]
    return Monument("lion_bridge", *middle, {"at": middle.round(2).tolist(), "axis": axis.round(5).tolist(), "half": [round(half, 2), BRIDGE_HALF],
                                             "plates": _over_the_bridge(middle, axis)},
                    solids=solids, replaces=shapely.union_all([shapely.box(*shed) for shed in SHEDS]), paved=deck, clear=deck, lamps=lamps)


def _mitsukoshi_signs(ring: list) -> list:
    front, back, side = wall(ring, MITSUKOSHI_FRONT), wall(ring, (-0.94, 0.33)), wall(ring, (0.36, 0.93))
    return [board(front, 0.5, 5.3, 9.0, 1.2, "日本橋 三越本店", 7, 3.5), blade(front, 0.1, 9.0, 11.0, "三越", 0, 1.8),
            blade(front, 0.9, 9.0, 11.0, "三越", 0, 1.8), board(side, 0.25, 5.4, 8.0, 1.2, "MITSUKOSHI", 7), board(back, 0.5, 5.4, 8.0, 1.2, "三越", 0)]


def _takashimaya_signs(ring: list) -> list:
    front, side = wall(ring, TAKASHIMAYA_FRONT), wall(ring, (0.47, -0.88))
    return [board(front, 0.5, 7.7, 11.0, 1.4, "Takashimaya", 0, 0.4), blade(front, 0.06, 10.0, 11.0, "高島屋", 0, 1.7),
            blade(front, 0.94, 10.0, 11.0, "高島屋", 0, 1.7), board(side, 0.3, 7.7, 9.0, 1.3, "日本橋 高島屋", 0, 0.4)]


def department_stores(site: Site) -> list[Monument]:
    lions = [[s, 2.6] for s in (-5.6, 5.6)]
    # half the width of the way in, which stands out from the wall, and how far
    ways_in = (6.4, 0.9), (5.2, 0.7)
    mitsukoshi = rebuilt(site, "mitsukoshi", MITSUKOSHI, MITSUKOSHI_TOP, _mitsukoshi_signs, facing=MITSUKOSHI_FRONT, lions=lions)
    takashimaya = rebuilt(site, "takashimaya", TAKASHIMAYA, TAKASHIMAYA_TOP, _takashimaya_signs, facing=TAKASHIMAYA_FRONT)
    for store, (half, out) in zip((mitsukoshi, takashimaya), ways_in):
        a, b = wall(store.spec["ring"], store.spec["facing"])
        u = (b - a) / np.linalg.norm(b - a)
        store.solids.append((rectangle(beside((a + b) / 2, u, 0.0, out / 2), u, (half, out / 2)), 7.3))
        # no tree before the way in
        store.clear = rectangle(beside((a + b) / 2, u, 0.0, 7.0), u, (9.0, 7.0))
        store.solids += [(rectangle(beside((a + b) / 2, u, s, t), u, (0.75, 1.75)), 2.4) for s, t in store.spec.get("lions", ())]
    return [mitsukoshi, takashimaya]


def _over_the_street(site: Site, halves: tuple):
    """What spans a street: (its whole outline into the walls on both sides, what of it the map has on the ground, its top)."""
    left = [standing_at(site, *at) for at in halves]
    ground = shapely.union_all([footprint(solid) for solid in left])
    return ground.minimum_rotated_rectangle.buffer(0.5, join_style="mitre"), ground, left[0]["y1"]


def store_bridges(site: Site) -> list[Monument]:
    """Two over each other, from wall to wall."""
    out = []
    for halves in STORE_BRIDGES:
        whole, ground, top = _over_the_street(site, halves)
        spec = {"ring": outline(whole), "floors": [round(top - down, 2) for down in STORE_BRIDGE_DOWN]}
        out.append(Monument("store_bridge", whole.centroid.x, whole.centroid.y, spec, replaces=ground, overhead=whole))
    return out


def galleria(site: Site) -> Monument:
    whole, ground, _ = _over_the_street(site, GALLERIA)
    a, b, c = shapely.get_coordinates(whole)[:3]
    long, wide = sorted((b - a, c - b), key=np.linalg.norm, reverse=True)
    half = np.linalg.norm(long) / 2, np.linalg.norm(wide) / 2
    middle, axis = np.array((whole.centroid.x, whole.centroid.y)), long / np.linalg.norm(long)
    # its low side is over the wall of the store
    away = np.subtract(beside(middle, axis, 0.0, 1.0), middle) @ np.subtract(TAKASHIMAYA, middle)
    axis = axis if away < 0 else -axis
    spec = {"at": middle.round(2).tolist(), "axis": axis.round(5).tolist(), "half": np.round(half, 2).tolist(), "low": GALLERIA_LOW, "high": GALLERIA_HIGH}
    return Monument("glass_roof", *middle, spec, replaces=ground, clear=whole, roofs=[(whole, GALLERIA_LOW)], overhead=whole)


def stock_exchange(site: Site) -> Monument:
    """The low granite block with its drum at the corner by the river, and the tower of offices behind."""
    signs = lambda ring: [board(wall(ring, (0.89, -0.45)), 0.35, 9.0, 13.0, 1.6, "TOKYO STOCK EXCHANGE", 7, 0.3),
                          board(wall(ring, (-0.47, 0.88)), 0.5, 9.0, 11.0, 1.6, "東京証券取引所", 7, 0.3)]
    beyond = rectangle(beside(DRUM, EXCHANGE_AXIS, 40.0, 0.0), EXCHANGE_AXIS, (40.0, 60.0))
    made = rebuilt(site, "stock_exchange", EXCHANGE, EXCHANGE_TOP, signs, beyond, drum=[*DRUM, DRUM_RADIUS],
                   tower=outline(rectangle(EXCHANGE_TOWER, EXCHANGE_AXIS, EXCHANGE_HALF)), high=EXCHANGE_HIGH)
    made.solids += [(shapely.Point(DRUM).buffer(DRUM_RADIUS + 0.5, quad_segs=6), EXCHANGE_TOP)]
    return made


def midtown(site: Site) -> list[Monument]:
    """The new quarter south of the bridge: terraces of shops, the low house on the river and the tower of 284 m."""
    whole, by_the_river = shapely.Polygon(MIDTOWN), shapely.Polygon(RIVERSIDE)
    shops = max(polygons(whole.buffer(-1.0, join_style="mitre")), key=lambda p: p.area)
    slab = rectangle(MIDTOWN_MIDDLE, MIDTOWN_AXIS, MIDTOWN_HALF)
    upper = rectangle(MIDTOWN_MIDDLE, MIDTOWN_AXIS, (MIDTOWN_HALF[0] - 4.0, MIDTOWN_HALF[1]))
    stone, glass = (206, 200, 188), (196, 212, 230)
    ring = lambda inset: shops.buffer(-inset, join_style="mitre")
    blocks = [block(ring(0.0), 0.0, 14.0, SHOP, stone, WHITE), block(ring(4.0), 14.0, 26.0, GLASS, glass, WHITE),
              block(ring(9.0), 26.0, 38.0, GLASS, glass, WHITE),
              joint(slab, 38.0, 43.0), block(slab, 43.0, 176.0, GLASS, glass, WHITE, WHITE), joint(slab, 176.0, 181.0),
              block(upper, 181.0, 268.0, GLASS, glass, WHITE, WHITE),
              block(upper.buffer(-3.0, join_style="mitre"), 268.0, MIDTOWN_TOP, GLASS, glass, WHITE)]
    signs = [board(wall([list(p) for p in shops.exterior.coords[:-1]][::-1], (-0.89, -0.45)), 0.5, 9.4, 14.0, 1.5, "TOKYO MIDTOWN NIHONBASHI", 7,
                   0.7)]
    main = tower("midtown-nihonbashi", [(shops, 38.0), (slab, MIDTOWN_TOP)], blocks)
    main.signs = signs
    low = tower("midtown-riverside", [(by_the_river, 21.0)], [block(by_the_river, 0.0, 21.0, SHOP, stone, WHITE)])
    return [main, low, rebuilt(site, "old_office", OLD_OFFICE, OLD_OFFICE_TOP)]


def plan(site: Site) -> list[Monument]:
    return [bridge(), *department_stores(site), *store_bridges(site), galleria(site), stock_exchange(site), *midtown(site)]
