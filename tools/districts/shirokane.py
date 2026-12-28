"""Everything that is particular to Shirokane, Shirokanedai and the old forest beside them (tools/minato.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "shirokane", "SK", "Shirokane", "白金"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Shirokane", "白金", 2560, 5060, 280),
    ("Shirokanedai", "白金台", 2260, 5830, 230),
    ("Platinum Street", "プラチナ通り", 2020, 5620, 140),
    ("Institute for Nature Study", "自然教育園", 1700, 5650, 230),
    ("Kami-Osaki", "上大崎", 1620, 6130, 170),
    ("Takanawa", "高輪", 3080, 5400, 240),
    ("Takanawadai", "高輪台", 2690, 6260, 190),
]

# Key, names, what one looks at, where one stands and how high it is.
LANDMARKS = [
    ("teien_museum", "Tokyo Metropolitan Teien Art Museum", "東京都庭園美術館", (1700, 5905), (1700, 5945), 8),
    ("platinum_street", "Platinum Street", "プラチナ通り", (2050, 5700), (1986, 5624), 8),
    ("medical_science", "The Institute of Medical Science", "東京大学医科学研究所", (2190, 5560), (2190, 5620), 18),
    ("happo_en", "Happo-en", "八芳園", (2650, 5720), (2673, 5726), 6),
    ("meiji_gakuin", "Meiji Gakuin University", "明治学院大学", (2778, 5815), (2758, 5781), 20),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {}
# What LOD1 extrudes too high, see PLATEAU_CLAMP in shinjuku.py: the houses at the foot of Takanawa The Residence, and the
# passages between the halls of Meiji Gakuin.
PLATEAU_CLAMP = [
    ((2854.0, 5981.0), 18.0, [((2831.0, 5967.0), 149.0)]),
    ((2789.0, 5765.0), 6.0, [((2786.0, 5810.0), 45.0), ((2789.0, 5686.0), 24.0), ((2718.0, 5754.0), 24.0), ((2750.0, 5806.0), 20.0)]),
]
UNSURVEYED = [BOX]
HALLS = [BOX]
# halls that no pin on the map stands on, or that are higher than those (precincts.py)
NAMED_HALLS = [((2393.0, 5849.0), "瑞聖寺", "temple", None)]
CLOSED_FORESTS = [(1650, 5650)]

# ---- shop signs

PLACE_WORDS = "白金台|白金高輪|白金|高輪台|高輪|目黒|恵比寿|上大崎|広尾|三田|五反田|港区|品川区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|大使館",)
SIGNS = 1500
HOT = [((1960, 5480, 2280, 5900), 2.0), ((2300, 5000, 2900, 5180), 2.0)]
SIGN_STREETS = [(("プラチナ通り", "目黒通り", "北里通り", "桜田通り"), (1860, 4970, 3360, 6450))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("medical_science", "platinum_street", "teien_museum")
WAY = ("Meiji Gakuin → Teien Art Museum", "Walking distance from Meiji Gakuin", "meiji_gakuin")
