"""Everything that is particular to Takanawa, Sengakuji and Shinagawa on both sides of its station (tools/minato.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from shapely import Polygon, box

from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "shinagawa", "SG", "Shinagawa", "品川"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Shinagawa", "品川", 3480, 6720, 220),
    ("Takanawa", "高輪", 3080, 6330, 250),
    ("Sengakuji", "泉岳寺", 3260, 5790, 190),
    ("Takanawa Gateway City", "高輪ゲートウェイシティ", 3560, 6050, 190),
    ("Konan", "港南", 3930, 6760, 250),
    ("Shibaura Central Park", "芝浦中央公園", 3930, 6180, 160),
    ("Shibaura", "芝浦", 4180, 5660, 200),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("sengakuji", "Sengakuji", "泉岳寺", (3288, 5797), (3315, 5799), 8),
    ("okido", "Takanawa Okido", "高輪大木戸跡", (3630, 5604), (3622, 5630), 4),
    ("gateway_city", "Takanawa Gateway City", "高輪ゲートウェイシティ", (3500, 6060), (3510, 6001), 60),
    ("prince_hotel", "Shinagawa Prince Hotel", "品川プリンスホテル", (3302, 6920), (3345, 6860), 138),
    ("intercity", "Shinagawa Intercity", "品川インターシティ", (3760, 7084), (3806, 7183), 141),
]

# ---- buildings

KNOWN_HEIGHT = {
    "TAKANAWA GATEWAY CITY RESIDENCE": 172.0, "THE LINKPILLAR 1": 161.0, "THE LINKPILLAR 2": 167.0, "プラウドタワー芝浦": 120.0,
    "ソニーシティ": 99.0, "品川イーストワンタワー": 152.0,
}
KNOWN_LOOK = {}
# What LOD1 extrudes too high, see PLATEAU_CLAMP in shinjuku.py.
PLATEAU_CLAMP = [
    # the halls of the meat market
    ((3902.0, 6990.0), 20.0, [((3833.0, 6976.0), 54.0)]),
    # the shop beside City Tower Shinagawa
    ((4288.0, 6532.0), 9.0, [((4300.0, 6541.0), 141.0)]),
    # the arcade of Shinagawa Intercity, with its halls
    ((3752.0, 7051.0), 20.0, [((3753.0, 6922.0), 144.0), ((3760.0, 7084.0), 141.0), ((3758.0, 7165.0), 141.0)]),
    # the low side of Shinagawa Season Terrace
    ((3843.0, 6381.0), 20.0, [((3860.0, 6368.0), 151.0)]),
    # what joins Shinagawa's Grand Commons
    ((3620.0, 7025.0), 20.0, [
        (Polygon([(3601, 6949), (3638, 6952), (3635, 6991), (3597, 6988)]), 147.0), (box(3575.0, 6992.0, 3643.0, 7064.0), 138.0)]),
    # Shinagawa Prince Hotel: the slab of its Main Tower, the Annex Tower behind it, and the restaurants round them
    ((3261.0, 6924.0), 16.0, [(box(3292.5, 6880.0, 3312.0, 6962.0), 138.0), (box(3224.0, 6904.0, 3246.0, 6958.0), 82.0)]),
    # Grand Prince Hotel Takanawa, of which nobody has measured the height
    ((3099.0, 6460.0), 12.0, [((3140.0, 6463.0), 54.0), (Polygon([(3049, 6425), (3128, 6433), (3125, 6452), (3046, 6444)]), 54.0)]),
]
UNSURVEYED = [BOX]
HALLS = [BOX]
# Sengakuji's main hall, which is one building with its priests' quarters, and its gate
NAMED_HALLS = [((3236.0, 5801.0), "泉岳寺", "temple", (3288.0, 5797.0)), ((3288.0, 5797.0), "泉岳寺 山門", "temple", (3320.0, 5797.0))]
WATERS = ("ocean", "bay", "canal", "basin")

# ---- shop signs

PLACE_WORDS = "品川|高輪ゲートウェイ|高輪台|高輪|泉岳寺|港南|北品川|御殿山|芝浦|白金|三田|田町|港区|品川区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所",)
SIGNS = 1500
HOT = [((3640, 6720, 3860, 6960), 3.0)]
SIGN_STREETS = [(("第一京浜", "桜田通り", "旧海岸通り", "レインボーロード"), (2668, 5470, 4360, 7450))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

# from Tamachi's gates, where the walk through Mita ends
FROM = [
    (4274, 4915), (4274, 4907), (4276, 4904), (4276, 4887), (4285, 4878), (4284, 4872), (4278, 4866), (4278, 4860),
    (4286, 4854), (4300, 4838), (4300, 4832), (4294, 4826), (4294, 4816), (4285, 4798), (4280, 4790), (4288, 4787),
    (4293, 4782), (4293, 4776), (4288, 4771), (4283, 4772), (4237, 4798), (4228, 4796), (4210, 4778), (4209, 4770),
    (4200, 4757), (4151, 4786), (4134, 4787), (4073, 4784), (4066, 4785), (4065, 4789), (3989, 4785), (3988, 4768),
    (3964, 4763), (3961, 4780), (3947, 4928), (3943, 4955), (3921, 4984), (3886, 5019), (3839, 5077), (3817, 5108),
    (3801, 5138), (3764, 5216), (3741, 5259), (3743, 5262), (3764, 5275), (3760, 5289), (3738, 5336), (3705, 5408),
    (3695, 5436), (3688, 5459), (3684, 5469),
]
# down the main road over the tiles of the way to Haneda, which begins at the same station
BY_THE_ROAD = [
    (3398, 6449), (3397, 6453), (3394, 6456), (3373, 6456), (3372, 6470), (3367, 6545), (3364, 6620), (3360, 6724), (3360, 6732),
    (3362, 6747), (3364, 6787), (3384, 6788), (3417, 6788), (3420, 6783), (3424, 6778),
]
ROUTE = ("okido", "sengakuji", "jy26", BY_THE_ROAD[0], BY_THE_ROAD, "jy25")
WAY = ("Tamachi → Shinagawa", "Walking distance from Tamachi", "jy27")
