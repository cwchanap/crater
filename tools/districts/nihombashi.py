"""Everything that is particular to Nihombashi (tools/ginza_streets.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "nihombashi", "NB", "Nihombashi", "日本橋"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Muromachi", "室町", 6640, 480, 260),
    ("Honcho", "本町", 6900, 560, 170),
    ("Nihombashi", "日本橋", 6660, 910, 230),
    ("Kabutocho", "兜町", 7080, 850, 170),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("nihombashi_bridge", "Nihombashi Bridge", "日本橋の橋", (6685, 650), (6700, 710), 6),
    ("mitsukoshi", "Mitsukoshi Nihombashi", "日本橋三越本店", (6652, 487), (6676, 502), 18),
    ("takashimaya", "Takashimaya Nihombashi", "日本橋高島屋", (6549, 996), (6526, 1006), 14),
    ("kabutocho", "Tokyo Stock Exchange", "東京証券取引所", (7112, 843), (7146, 862), 18),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {}
HALLS = [BOX]

# ---- shop signs

PLACE_WORDS = "日本橋|三越前|室町|本町|兜町|茅場町|八重洲|京橋|江戸橋|小舟町|人形町|中央区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所|クリニック|歯科",)
SIGNS = 900
HOT = [((6520, 700, 6800, 1220), 2.0)]
SIGN_STREETS = [(("中央通り", "永代通り", "昭和通り"), (6520, 470, 7270, 1220))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("nihombashi_bridge", "takashimaya")
WAY = ("Mitsukoshi → Takashimaya", "Walking distance from Mitsukoshi", "mitsukoshi")
