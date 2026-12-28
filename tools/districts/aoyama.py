"""Everything that is particular to Omotesando, Aoyama and Jingu Gaien (tools/ginza_streets.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "aoyama", "AY", "Aoyama", "青山"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Omotesando", "表参道", 985, 2640, 220),
    ("Minami-Aoyama", "南青山", 1250, 2850, 260),
    ("Kita-Aoyama", "北青山", 1420, 2290, 260),
    ("Jingu Gaien", "神宮外苑", 1700, 1600, 300),
    ("Aoyama-itchome", "青山一丁目", 2130, 2030, 200),
    ("Moto-Akasaka", "元赤坂", 2620, 1700, 260),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("omotesando_crossing", "Omotesando Crossing", "表参道交差点", (1072, 2745), (1098, 2776), 7),
    ("ginkgo", "Ginkgo Avenue", "神宮外苑いちょう並木", (1791, 1857), (1842.0, 1985.5), 14),
    ("jingu_stadium", "Meiji Jingu Stadium", "明治神宮野球場", (1520, 1712), (1614, 1693), 12),
    ("toyokawa_inari", "Toyokawa Inari", "豊川稲荷東京別院", (2926, 1500), (2920.6, 1536.0), 9),
]

# ---- buildings

# built since the survey of 2023, or where it has only what stood there before
KNOWN_HEIGHT = {
    "表参道 Grid Tower": 150.0,
    "北青山三丁目アパート": 70.0,
    "ののあおやま民活棟": 99.9,
    "theARGYLEaoyama": 94.6,
}
KNOWN_LOOK = {}
UNSURVEYED = [BOX]
HALLS = [BOX]

# ---- the ground

# the south of the Akasaka Estate, whose north is in Nogizaka
ESTATES = [("residential", 2400.0, 1500.0)]

# ---- shop signs

PLACE_WORDS = "青山|北青山|南青山|表参道|外苑前|神宮前|原宿|青山一丁目|赤坂|元赤坂|外苑|港区|渋谷区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所|クリニック|歯科",)
SIGNS = 1500
HOT = [((900, 2500, 1350, 3000), 3.0)]
SIGN_STREETS = [(("青山通り", "表参道", "外苑西通り", "みゆき通り"), (860, 1900, 2200, 3100))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("ginkgo",)
WAY = ("Omotesando → Jingu Gaien", "Walking distance from Omotesando Crossing", "omotesando_crossing")
