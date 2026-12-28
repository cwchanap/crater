"""Everything that is particular to Odaiba, the Rainbow Bridge and the quays of Shibaura and Konan (tools/minato.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS
from common import OFFICE

ID, CODE, NAME, NAME_JA = "odaiba", "OD", "Odaiba", "お台場"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Odaiba", "お台場", 6720, 6930, 300),
    ("Odaiba Marine Park", "お台場海浜公園", 6700, 6570, 200),
    ("Daiba Battery No. 3", "第三台場", 6476, 6265, 130),
    ("Rainbow Bridge", "レインボーブリッジ", 5880, 5990, 400),
    ("Shibaura Pier", "芝浦ふ頭", 5310, 5640, 170),
    ("Shibaura Island", "芝浦アイランド", 4640, 5600, 170),
    ("Konan 4-chome", "港南四丁目", 4560, 6720, 260),
    ("Shinagawa Pier", "品川ふ頭", 5110, 6820, 330),
    ("Tennozu Isle", "天王洲アイル", 4580, 7340, 130),
    ("Aomi", "青海", 7120, 7230, 230),
]

# Key, names, what one looks at, where one stands and how high it is.
LANDMARKS = [
    ("promenade", "Rainbow Promenade", "レインボープロムナード", (5290, 5756), (5209, 5718), 48),
    ("rainbow_bridge", "Rainbow Bridge", "レインボーブリッジ", (5721, 5949), (5400, 5665), 60),
    ("fuji_tv", "Fuji Television", "フジテレビ", (6705, 6991), (6550, 6795), 112),
    ("statue_of_liberty", "Statue of Liberty", "自由の女神像", (6453, 6892), (6460, 6909), 10),
    ("decks", "Decks Tokyo Beach", "デックス東京ビーチ", (6818, 6762), (6764, 6712), 14),
    ("daiba_park", "Daiba Park, Battery No. 3", "台場公園（第三台場）", (6476, 6265), (6600, 6190), 5),
]

# ---- buildings

KNOWN_HEIGHT = {"シティサーキット東京ベイ": 12.0}
# Fuji Television's aluminium
_ALUMINIUM = (198, 203, 209)
KNOWN_LOOK = {"FCGビル": (OFFICE, _ALUMINIUM)}
REPAINT = [((6660.0, 6984.0), 3.0, 600.0, OFFICE, _ALUMINIUM)]
# What LOD1 extrudes too high, see PLATEAU_CLAMP in shinjuku.py: the houses at the foot of Cape Tower, Bloom Tower and the
# tower by the park.
PLATEAU_CLAMP = [((4507.0, 5832.0), 9.0, [((4517.0, 5836.0), 161.0)]), ((4659.0, 5570.0), 9.0, [((4647.0, 5556.0), 167.0)]),
                 ((6859.0, 6088.0), 9.0, [((6858.0, 6088.0), 106.0)])]
UNSURVEYED = [BOX]
WATERS = ("ocean", "bay", "canal", "basin")

# ---- the Rainbow Bridge (tools/rainbow.py) and the bay

# the open water, over which one sees far
BAY = (5250.0, 4100.0, 7100.0, 7200.0)

# the course of its road, and how far to either side of that what the map calls a bridge is up in the air: rainbow.py
# has it. The road is on the ground before the first point and after the last.
OVERHEAD = [([(5177, 5303), (5182, 5671), (5183, 5815), (5176, 5878), (5149, 5931), (5102, 5968), (5045, 5982), (4987, 5971), (4947, 5944),
              (4920, 5905), (4907, 5859), (4912, 5811), (4933, 5769), (4967, 5736), (5011, 5716), (5058, 5712), (5121, 5723), (5209, 5751),
              (6025, 6068), (6169, 6116), (6245, 6122), (6316, 6111), (6391, 6085), (6615, 5988), (6661, 5975), (6717, 5970), (6780, 5975),
              (6844, 5998), (6896, 6035), (6938, 6083)], 34.0)]
# where the expressway is not level
CLIMBS = [(5100.0, 5080.0, 6860.0, 6200.0)]

# ---- shop signs

PLACE_WORDS = "お台場|台場|東京テレポート|青海|有明|芝浦ふ頭|芝浦|海岸|港南|天王洲アイル|天王洲|品川|港区|江東区|品川区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所",)
SIGNS = 900
HOT = [((6480, 6620, 7000, 7120), 3.0)]
SIGN_STREETS = []

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

# from Tamachi's gates over the tiles of Mita
FROM = [
    (4274, 4915), (4274, 4926), (4276, 4929), (4276, 4970), (4274, 4977), (4288, 5006), (4323, 5068), (4337, 5086),
    (4353, 5099), (4355, 5100), (4359, 5100), (4366, 5106), (4392, 5157), (4392, 5162), (4393, 5164), (4401, 5174),
    (4425, 5221), (4428, 5222), (4437, 5216), (4440, 5219), (4458, 5253), (4464, 5255), (4468, 5259), (4477, 5275),
    (4479, 5274), (4530, 5247), (4536, 5247), (4549, 5241), (4551, 5241), (4555, 5238), (4571, 5237), (4572, 5236),
    (4671, 5237), (4677, 5241), (4703, 5241), (4710, 5236), (4840, 5235), (4841, 5234), (4902, 5234), (4907, 5235),
    (4916, 5244), (4918, 5249), (4923, 5249), (4928, 5255), (4939, 5255), (4942, 5259), (4953, 5259), (4954, 5260),
    (4957, 5256), (4965, 5235), (4969, 5234), (4971, 5231), (4971, 5223), (4974, 5221), (4974, 5215), (4981, 5208),
    (4985, 5212), (5013, 5212), (5020, 5206), (5034, 5206), (5041, 5211), (5155, 5211), (5164, 5202), (5192, 5202),
    (5199, 5215), (5199, 5229), (5201, 5231), (5274, 5231), (5280, 5235), (5281, 5437), (5282, 5448), (5283, 5449),
    (5283, 5460), (5289, 5466), (5290, 5466),
]
# over_the_bridge: rainbow.py has the way from the foot of the stairs to that of the ramp
ROUTE = ("promenade", "over_the_bridge", "daiba_park", "decks", "fuji_tv", "statue_of_liberty")
WAY = ("Tamachi → Odaiba", "Walking distance from Tamachi", "jy27")
