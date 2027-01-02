"""Everything that is particular to Shinsaibashi, Amerikamura and Horie (tools/osaka.py).

Coordinates are game metres (x east, z south) from Osaka's own origin (area.py). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS
from common import GLASS, OFFICE, SHOP
from districts.osaka import NOT_SIGNS  # noqa: F401

ID, CODE, NAME, NAME_JA = "shinsaibashi", "SI", "Shinsaibashi", "心斎橋"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Shinsaibashi", "心斎橋", -20010, -820, 220),
    ("Amerikamura", "アメリカ村", -20270, -600, 200),
    ("Nishi-Shinsaibashi", "西心斎橋", -20260, -860, 180),
    ("Higashi-Shinsaibashi", "東心斎橋", -19780, -760, 220),
    ("Horie", "堀江", -20450, -640, 130),
    ("Shimanouchi", "島之内", -19420, -700, 200),
]

# Key, names, what one looks at, where one stands and how high it is.
LANDMARKS = [
    ("daimaru", "Daimaru Shinsaibashi", "大丸心斎橋店", (-20088, -735), (-20124, -735), 34),
    ("suji", "Shinsaibashi-suji", "心斎橋筋商店街", (-20019, -640), (-20018, -692), 13),
    ("shinsaibashi_parco", "Shinsaibashi PARCO", "心斎橋PARCO", (-20087, -825), (-20134, -825), 84),
    ("triangle", "Triangle Park", "三角公園", (-20333, -622), (-20320, -621), 6),
    ("big_step", "BIG STEP", "心斎橋ビッグステップ", (-20245, -613), (-20245, -602), 30),
    ("liberty", "Statue of Liberty of Amerikamura", "アメリカ村の自由の女神", (-20358, -693), (-20288, -691), 62),
    ("midosuji", "Midosuji", "御堂筋", (-20112, -780), (-20096, -556), 20),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {
    "心斎橋PARCO": (GLASS, (150, 156, 164)),
    "心斎橋ビッグステップ": (SHOP, (206, 196, 180)),
    "ホテル日航大阪": (OFFICE, (222, 220, 214)),
    "大丸 心斎橋店 南館": (OFFICE, (212, 204, 190)),
}
UNSURVEYED = [BOX]
HALLS = [BOX]
# the bars of Higashi-Shinsaibashi and round Triangle Park
NIGHTLIFE = [(-19960, -700, -19600, -500), (-20400, -700, -20140, -500)]

# ---- shop signs

PLACE_WORDS = "心斎橋|西心斎橋|東心斎橋|アメリカ村|アメ村|堀江|南船場|難波|なんば|大阪|中央区|西区|島之内|長堀|四ツ橋"
SIGNS = 1500
HOT = [
    ((-20045, -1000, -19990, -500), 3.0),  # Shinsaibashi-suji
    ((-20400, -720, -20190, -500), 3.0),  # Amerikamura
    ((-19960, -700, -19600, -500), 2.5),
]
SIGN_STREETS = [(("心斎橋筋商店街", "周防町通", "三角公園南筋", "御津通り"), (-20400, -960, -19600, -500))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("suji", "daimaru", "big_step", "triangle", "liberty")
WAY = ("Midosuji → Amerikamura", "Walking distance from Midosuji", "midosuji")
