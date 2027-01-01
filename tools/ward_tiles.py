"""The land between the railway walks and out to the ward limits. Rectangles are in game metres, north up.
Keep the joins with the older sections exact, including the steps around Asakusa and the two station maps.
"""
from math import ceil

# Names, reach of the badge, half-width of any missing deck, and centreline in game metres.
# A crossing can span several tabs. Use one deck where the surveys leave water between
# the carriageways and sidewalks, including across the joins at Asakusa and Odaiba.
BRIDGES = [
    ("Imozaka Footbridge", "芋坂跨線橋", 6, None, [(6565, -4042), (6577, -4031), (6529, -3974)]),
    ("Sakura Bridge", "桜橋", 11, None, [(9518, -3074), (9558, -3063), (9581, -3054), (9600, -3041),
                                       (9616, -3028), (9635, -3005), (9653, -2976), (9663, -2985)]),
    ("Sakura Bridge", "桜橋", 11, None, [(9545, -3112), (9568, -3075), (9601, -3047), (9636, -3027), (9683, -3016)]),
    ("Komagata Bridge", "駒形橋", 18, 13.8, [(8695.9, -2065.5), (8833.1, -1982.4)]),
    ("Kuramae Bridge", "蔵前橋", 19, None, [(8485, -1172), (8327, -1246)]),
    ("Kurihara Bridge", "栗原橋", 10, None, [(10722, -1627), (10685, -1625)]),
    ("Kinshi Bridge", "錦糸橋", 10, None, [(10721, -903), (10763, -906)]),
    ("Emergency Footbridge", "小原橋緊急仮橋", 4, None, [(12050, -1444), (12057, -1420)]),
    ("Nakagawa Ohashi", "中川大橋", 12, None, [(13335, 268), (13238, 250)]),
    ("Kiyosu Bridge", "清洲橋", 19, 13.6, [(8342, 892), (8184, 792)]),
    ("Tsukuda Bridge", "佃大橋", 20, 14, [(7209, 2377), (7363, 2549)]),
    ("Aioi Bridge", "相生橋", 20, 17, [(7860, 2618), (8048, 2444.6)]),
    ("Kachidoki Bridge", "勝鬨橋", 17, None, [(6636, 2957), (6814, 3192)]),
    ("Hachiman Bridge", "八幡橋", 4.5, None, [(9039, 2008), (9062, 2012)]),
    ("Kiba Park Bridge", "木場公園大橋", 9, None, [(9793, 1620), (9785, 1440)]),
    ("Asashio Ohashi", "朝潮大橋", 18, 15, [(7760, 2987), (7863, 3107)]),
    ("Asashio Bridge", "朝潮橋", 8, None, [(7579, 3229), (7633, 3297)]),
    ("Seigetsu Bridge", "晴月橋", 9, None, [(7454, 3448), (7390, 3377)]),
    ("Sakura Footbridge", "桜小橋", 5, None, [(7216, 3515), (7283, 3594)]),
    # The narrower footbridge takes priority at the turn from Reimei.
    ("Triton Bridge", "トリトンブリッジ", 6, None, [(7149, 3583), (7160, 3573), (7220, 3646)]),
    ("Reimei Bridge", "れいめい橋", 19, 18.5, [(7130.5, 3588), (7193.5, 3664)]),
    ("Asashio Footbridge", "朝潮小橋", 6, None, [(6691, 4181), (6779, 4108), (6671, 3977), (6741, 3918)]),
    ("Nozomi Bridge", "のぞみ橋", 16, 15, [(7405, 6302), (7347, 6374), (7258, 6520)]),
    ("Akebono Bridge", "あけぼの橋", 15, 12.5, [(11124, 4885), (10834, 4919)]),
    ("Akebono Bridge", "あけぼの橋", 15, 13, [(10861, 4841), (11054, 4819)]),
    ("Chubo Bridge", "中防大橋", 21, None, [(8829, 10259), (8958, 10451)]),
    ("Tokyo Gate Bridge", "東京ゲートブリッジ", 20, None, [(12016, 8116), (11780, 8458), (11720, 8538), (11106, 9084),
                                                  (10910, 9225), (10640, 9406)]),
]

# Small extensions of existing walks on Minato's western edge. They share their neighbours' maps and Places tabs.
EDGES = {
    "aoyama": [(1110, 1720, 1360, 1970), (860, 2220, 1110, 2470), (860, 3220, 1110, 3470)],
    "azabu": [(1360, 3720, 1860, 3970)],
    "shirokane": [(1610, 4970, 1860, 5220), (1360, 5220, 1610, 5470), (2110, 6220, 2360, 6450)],
    "shinagawa": [(2360, 6450, 2668, 6700), (2668, 6950, 2918, 7200)],
}

BANDS = {
    # Chiyoda, inside the ring of the four lines. The east end of Higashi-Kanda is on the Kuramae walk.
    "kudan": [(3060, -530, 3310, -280), (4310, -1280, 4810, -1030), (4060, -1030, 4810, -780), (3810, -780, 4810, -280),
              (3560, -280, 4810, -30), (3360, -30, 4810, 220), (3860, 220, 4600, 380), (4600, 220, 4810, 470)],
    "jimbocho": [(5560, -1530, 6060, -1280), (4810, -1030, 5560, -780),
                 (4810, -780, 6060, 470)],
    # Taito, round Ueno Park and north and south of Senso-ji.
    "yanaka": [(5310, -4780, 6060, -4280), (5560, -4280, 7310, -3030), (5560, -3030, 6060, -2530),
               (5810, -2530, 6060, -2030), (7060, -3030, 7310, -2530)],
    "minowa": [(7310, -4780, 9560, -4280), (7310, -4280, 10060, -3030), (7310, -3030, 7810, -2530),
               (7810, -3030, 8560, -2780), (8060, -2780, 8310, -2530), (8560, -3030, 8810, -2860),
               (8810, -3030, 9810, -2530), (9110, -2530, 9310, -2280)],
    "kuramae": [(7060, -2280, 7810, -2030), (7060, -2030, 8810, -1530), (7060, -1530, 8560, -1030),
                (7060, -1030, 8310, -530), (8810, -2030, 8910, -1910)],  # east landing of Komagata Bridge
    # Chuo, from the Kanda River to Harumi. The bridges of the Sumida and the canals lead on into Koto.
    "ningyocho": [(7060, -530, 8060, -30), (7060, -30, 8060, 470), (7020, 470, 8060, 720),
                  (7270, 720, 8060, 1220), (6770, 970, 7270, 1220)],
    "tsukiji": [(6520, 1220, 8060, 1470), (6610, 1470, 8060, 1720), (6360, 1720, 8060, 1970),
                (6360, 1970, 7360, 2220), (5610, 2220, 7360, 2720), (5860, 2720, 6860, 3220),
                (5860, 3220, 6110, 3720)],
    "tsukishima": [(7360, 1970, 8060, 2720), (6860, 2720, 8060, 3220), (6110, 3220, 8060, 3720),
                   (5860, 3720, 8060, 4220), (5860, 4220, 6860, 4970), (6860, 4220, 7360, 4720)],
    # Koto, the old canal towns and the east bank of the Sumida.
    "kiyosumi": [(8060, -280, 9060, -30), (8060, -30, 9810, 1470), (9810, -530, 10560, 1470)],
    "kameido": [(10560, -2030, 11810, -1530), (10560, -1530, 13060, -1030), (10560, -1030, 13560, -280)],
    "ojima": [(10560, -280, 13560, 1470)],
    "monzennakacho": [(8060, 1470, 10860, 2720)],
    "sunamachi": [(10860, 1470, 13560, 2720), (11360, 2720, 13360, 4220), (12360, 4220, 13360, 4720)],
    "toyosu": [(8060, 2720, 9360, 4220), (7360, 4220, 9360, 4720), (6860, 4720, 9360, 5470),
               (6610, 4970, 6860, 5470)],
    "tatsumi": [(9360, 2720, 11360, 3720), (9360, 3720, 10860, 5970)],
    "ariake": [(7360, 5470, 9360, 7470), (7360, 7470, 9110, 8470)],
    "aomi": [(6360, 7470, 7360, 8470), (6610, 8470, 8360, 9470), (6860, 9470, 8110, 9970)],
    "shinkiba": [(10860, 3720, 11360, 4220), (10860, 4220, 12360, 4720), (10860, 4720, 12860, 6470)],
    "wakasu": [(10860, 6470, 12860, 8220), (11360, 8220, 12860, 8720)],
    "uminomori": [(8360, 8470, 10860, 8720), (8360, 8720, 11610, 9470), (8110, 9470, 11610, 10720),
                  (8110, 10720, 10860, 11220)],
}


def _cuts(a, b):
    # Even coordinates put every tile edge on a minimap pixel.
    count = ceil((b - a) / 560)
    return [a + 2 * round((b - a) * i / (2 * count)) for i in range(count + 1)]


def tiles(rectangles):
    """Split a band into tiles of roughly half a kilometre without thin strips at the ends."""
    for x0, z0, x1, z1 in rectangles:
        xs, zs = _cuts(x0, x1), _cuts(z0, z1)
        for z, south in zip(zs, zs[1:]):
            for x, east in zip(xs, xs[1:]):
                yield x, z, east, south
