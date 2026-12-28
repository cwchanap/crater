"""Everything that is particular to Nogizaka, Minami-Aoyama and Nishi-Azabu (tools/minato.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "nogizaka", "NZ", "Nogizaka", "乃木坂"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Nogizaka", "乃木坂", 2450, 2440, 180),
    ("Aoyama Cemetery", "青山霊園", 1920, 2740, 300),
    ("Minami-Aoyama", "南青山", 1480, 2740, 260),
    ("Kotto-dori", "骨董通り", 1230, 3180, 160),
    ("Nishi-Azabu", "西麻布", 2060, 3250, 240),
    ("Akasaka 8-chome", "赤坂八丁目", 2500, 2130, 170),
    ("Moto-Akasaka", "元赤坂", 2230, 1420, 300),
]

# Key, names, what one looks at, where one stands and how high it is.
LANDMARKS = [
    ("nogi_shrine", "Nogi Shrine", "乃木神社", (2434, 2389), (2419, 2404), 8),
    ("national_art_center", "The National Art Center, Tokyo", "国立新美術館", (2325, 2795), (2338, 2842), 22),
    ("aoyama_cemetery", "Aoyama Cemetery", "青山霊園", (1990, 2950), (2010, 3006), 6),
    ("nezu_museum", "Nezu Museum", "根津美術館", (1500, 3075), (1509, 3021), 8),
    ("nishi_azabu", "Nishi-Azabu Crossing", "西麻布交差点", (2075, 3355), (2090, 3324), 8),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {}
UNSURVEYED = [BOX]
HALLS = [BOX]
# halls that no pin on the map stands on (precincts.py)
NAMED_HALLS = [((2434.0, 2389.0), "乃木神社", "shrine", None)]

# ---- the ground

# the Akasaka Estate of the Imperial family
ESTATES = [("residential", 2400.0, 1500.0)]
WASTE_GROUND = ("cemetery",)

# ---- shop signs

PLACE_WORDS = "乃木坂|南青山|北青山|青山|表参道|西麻布|麻布|六本木|赤坂|元赤坂|外苑前|外苑|信濃町|霞町|港区|渋谷区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|大使館|霊園",)
SIGNS = 1500
HOT = [((1960, 3260, 2330, 3470), 2.0), ((1110, 3070, 1420, 3300), 2.0)]
SIGN_STREETS = [(("六本木通り", "外苑西通り"), (1860, 3000, 2360, 3470)), (("骨董通り",), (1110, 3050, 1700, 3470))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("national_art_center", "aoyama_cemetery", "nezu_museum")
WAY = ("Nogizaka → Nezu Museum", "Walking distance from Nogi Shrine", "nogi_shrine")
