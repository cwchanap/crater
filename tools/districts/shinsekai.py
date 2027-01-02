"""Everything that is particular to Den Den Town, Shinsekai and the foot of Tsutenkaku (tools/osaka.py).

Coordinates are game metres (x east, z south) from Osaka's own origin (area.py). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS
from common import PLAIN, SHOP
from districts.osaka import NOT_SIGNS  # noqa: F401

ID, CODE, NAME, NAME_JA = "shinsekai", "SS", "Shinsekai", "新世界"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Den Den Town", "でんでんタウン", -19630, 850, 200),
    ("Nipponbashi-higashi", "日本橋東", -19420, 980, 170),
    ("Ebisucho", "恵美須町", -19690, 1290, 190),
    ("Ebisu-higashi", "恵美須東", -19480, 1500, 150),
    ("Shinsekai", "新世界", -19600, 1640, 220),
    ("Jan-Jan Yokocho", "ジャンジャン横丁", -19580, 1850, 130),
    ("Tennoji Zoo", "天王寺動物園", -19370, 1850, 200),
]

# Key, names, what one looks at, where one stands and how high it is.
LANDMARKS = [
    ("tsutenkaku", "Tsutenkaku", "通天閣", (-19565, 1549), (-19598, 1660), 104),
    ("billiken", "Billiken", "ビリケンさん", (-19575, 1546), (-19568, 1548), 4),
    ("hondori", "Tsutenkaku Hondori", "通天閣本通商店街", (-19583, 1525), (-19606, 1441), 40),
    ("shinsekai_street", "Streets of Shinsekai", "新世界本通", (-19578, 1617), (-19579, 1603), 13),
    ("janjan", "Jan-Jan Yokocho", "ジャンジャン横丁", (-19566, 1785), (-19560, 1767), 7),
    ("zoo_gate", "Tennoji Zoo Shinsekai Gate", "天王寺動物園 新世界ゲート", (-19468, 1740), (-19486, 1739), 9),
    ("denden", "Nipponbashi Den Den Town", "日本橋でんでんタウン", (-19619, 850), (-19606, 938), 30),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {"スパワールド": (PLAIN, (214, 196, 166)), "ジョーシン": (SHOP, (236, 236, 236))}
UNSURVEYED = [BOX]
HALLS = [BOX]
NIGHTLIFE = [(-19670, 1560, -19480, 1930), (-19660, 1380, -19560, 1530)]

# ---- shop signs

PLACE_WORDS = "難波|なんば|日本橋|恵美須|恵美須町|恵比寿町|新世界|通天閣|動物園前|新今宮|天王寺|大阪|浪速区|西成|今宮"
SIGNS = 1900
HOT = [
    ((-19660, 1570, -19490, 1790), 4.5),  # round the tower
    ((-19625, 1760, -19550, 1930), 3.0),  # Jan-Jan Yokocho
    ((-19660, 1370, -19560, 1535), 2.5),
    ((-19720, 750, -19550, 1230), 2.5),  # Den Den Town
]
SIGN_STREETS = [
    (("堺筋",), (-19680, 750, -19540, 1230)),
    (("通天閣南本通", "新世界本通 東仲の町", "新世界本通 東栄町", "公園本通", "通天閣本通", "新世界本通線"), (-19690, 1360, -19490, 1790)),
]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("hondori", "tsutenkaku", "shinsekai_street", "janjan", "zoo_gate")
WAY = ("Den Den Town → Shinsekai", "Walking distance from Den Den Town", "denden")
