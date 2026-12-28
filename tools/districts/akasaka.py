"""Everything that is particular to Akasaka-mitsuke, Hie Shrine and Nagatacho (tools/marunouchi_streets.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "akasaka", "AK", "Akasaka", "赤坂"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Kioicho", "紀尾井町", 3110, 1040, 230),
    ("Hirakawacho", "平河町", 3560, 1010, 230),
    ("Akasaka-mitsuke", "赤坂見附", 3270, 1360, 190),
    ("Moto-Akasaka", "元赤坂", 2960, 1290, 200),
    ("Akasaka", "赤坂", 3290, 1700, 260),
    ("Nagatacho", "永田町", 3650, 1500, 260),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("benkeibashi", "Benkei-bashi Bridge", "弁慶橋", (3232, 1236), (3228, 1268), 5),
    ("misuji", "Akasaka Misuji-dori", "赤坂みすじ通り", (3370, 1850), (3312, 1720), 6),
    ("hie", "Hie Shrine", "日枝神社", (3545, 1765), (3492, 1800), 9),
]

# ---- buildings

# PLATEAU has none of these: heights by their storeys
KNOWN_HEIGHT = {
    "首相官邸": 25.0, "衆議院第二議員会館": 52.0, "参議院議員会館": 52.0, "参議院第二別館(東棟)": 34.0, "参議院第二別館(南棟)": 34.0,
    "自由民主会館": 38.0, "合人社東京永田町ビル": 36.0, "北野アームス": 45.0, "参議院議長公邸": 9.0, "衆議院議長公邸": 9.0,
    "東京ガーデンテラス紀尾井町紀尾井レジデンス": 88.0, "赤坂プリンスクラッシックハウス": 12.0, "御門テラス": 20.0,
    "東京ガーデンテラス紀尾井町紀尾井タワー": 178.0, "マルエツプチ": 40.0,
}
KNOWN_LOOK = {}

# ---- shop signs

PLACE_WORDS = "赤坂|赤坂見附|元赤坂|永田町|平河町|紀尾井町|溜池山王|山王|溜池|一ツ木|港区|千代田|麹町|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所|議員",)
SIGNS = 1100
HOT = [((3140, 1380, 3450, 1960), 3.0)]
SIGN_STREETS = [(("一ツ木通り", "エスプラナード赤坂通り", "赤坂みすじ通り"), (3130, 1340, 3500, 2020))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("hie",)
WAY = ("Akasaka-mitsuke → Hie Shrine", "Walking distance from Akasaka-mitsuke", "misuji")
