"""Everything that is particular to Tameike and Toranomon (tools/ginza_streets.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "toranomon", "TR", "Toranomon", "虎ノ門"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Tameike", "溜池", 3740, 2090, 170),
    ("Kasumigaseki", "霞が関", 4200, 2070, 200),
    ("Akasaka 1-chome", "赤坂一丁目", 3990, 2350, 200),
    ("Toranomon", "虎ノ門", 4420, 2330, 230),
    ("Toranomon Hills", "虎ノ門ヒルズ", 4330, 2580, 180),
    ("Nishi-Shimbashi", "西新橋", 4680, 2480, 200),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("kasumigaseki_building", "Kasumigaseki Building", "霞が関ビル", (4180, 2070), (4270, 2150), 60),
    ("kotohira", "Kotohira-gu Shrine", "虎ノ門金刀比羅宮", (4300, 2259), (4318, 2247), 9),
    ("toranomon_hills", "Toranomon Hills", "虎ノ門ヒルズ", (4425, 2570), (4470, 2526), 60),
]

# ---- buildings

# younger than the survey
KNOWN_HEIGHT = {"中央合同庁舎第7号館東館": 155.0, "中央合同庁舎第7号館西館": 173.0, "日本消防会館": 45.0}
KNOWN_LOOK = {}
# What the survey has as one block as high as the tower on it: a point of it, how high its foot is, and the towers as a point of
# their outline on the map with their height.
PLATEAU_CLAMP = [
    ((4075, 2353), 18.0, [((4037, 2372), 99.0), ((4124, 2331), 180.0)]),
    ((4341, 2660), 14.0, [((4342, 2660), 221.5)]),
]

# ---- shop signs

PLACE_WORDS = "虎ノ門|虎の門|溜池|溜池山王|赤坂|霞が関|霞ヶ関|西新橋|新橋|内幸町|港区|千代田|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所|クリニック|歯科",)
SIGNS = 900
HOT = [((4360, 2200, 4780, 2600), 2.0)]
SIGN_STREETS = [(("外堀通り", "桜田通り", "愛宕通り"), (3700, 1950, 4780, 2720))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("kotohira", "toranomon_hills")
WAY = ("Tameike → Toranomon Hills", "Walking distance from the Kasumigaseki Building", "kasumigaseki_building")
