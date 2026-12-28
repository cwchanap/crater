"""Everything that is particular to Azabu-Juban, the hills of the embassies and Hiroo (tools/minato.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "azabu", "AZ", "Azabu-Juban", "麻布十番"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Azabu-Juban", "麻布十番", 3090, 3750, 230),
    ("Moto-Azabu", "元麻布", 2720, 3900, 240),
    ("Minami-Azabu", "南麻布", 2740, 4500, 330),
    ("Arisugawa Park", "有栖川宮記念公園", 2300, 4190, 150),
    ("Hiroo", "広尾", 1960, 4330, 170),
    ("Nishi-Azabu", "西麻布", 2120, 3640, 250),
    ("Ninohashi", "二の橋", 3280, 4150, 130),
    ("Higashi-Azabu", "東麻布", 3650, 3730, 200),
]

# Key, names, what one looks at, where one stands and how high it is.
LANDMARKS = [
    ("azabu_juban", "Azabu-Juban Shopping Street", "麻布十番商店街", (3150, 3785), (3075, 3750), 8),
    ("patio_juban", "Patio Juban", "パティオ十番", (3123, 3855), (3148, 3867), 5),
    ("zenpukuji", "Zenpukuji", "善福寺", (2921, 4043), (2966, 4060), 10),
    ("azabu_hikawa", "Azabu Hikawa Shrine", "麻布氷川神社", (2763, 4117), (2752, 4101), 6),
    ("arisugawa_park", "Arisugawa-no-miya Memorial Park", "有栖川宮記念公園", (2290, 4180), (2290, 4240), 8),
    ("hiroo", "Hiroo Crossing", "広尾橋交差点", (1970, 4320), (1962, 4364), 8),
]

# ---- buildings

KNOWN_HEIGHT = {"白金ザ・スカイ（東棟）": 156.0, "白金ザ・スカイ（西棟）": 66.0}
KNOWN_LOOK = {}
# What LOD1 extrudes too high, see PLATEAU_CLAMP in shinjuku.py.
PLATEAU_CLAMP = [
    # the passages between the flats in Hiroo 5-chome
    ((1973.0, 4556.0), 8.0, [((1976.0, 4525.0), 51.0), ((1971.0, 4616.0), 40.0), ((1988.0, 4612.0), 40.0)]),
    # a house of 29 m2 that was measured with the new flats beside it: the smaller one on the map takes its place
    ((3054.0, 4080.0), 10.0, []),
    # the houses that made way for the towers of Shirokane The Sky, and were measured with them: now the shops at their feet
    *((spot, 10.0, []) for spot in (
        (3030.0, 4832.0), (3037.0, 4833.0), (3044.0, 4834.0), (3048.0, 4836.0), (3054.0, 4837.0), (3064.0, 4839.0),
        (3081.0, 4842.0), (3101.0, 4846.0), (3109.0, 4848.0), (3119.0, 4848.0), (3130.0, 4851.0), (3144.0, 4852.0),
        (3155.0, 4854.0), (3163.0, 4855.0), (3023.0, 4876.0), (3046.0, 4880.0), (3156.0, 4892.0))),
]
UNSURVEYED = [BOX]
HALLS = [BOX]
# halls that no pin on the map stands on, or that are higher than those (precincts.py)
NAMED_HALLS = [((2925.0, 4042.0), "善福寺", "temple", (2966.0, 4060.0))]

# ---- shop signs

PLACE_WORDS = "麻布十番|元麻布|南麻布|西麻布|東麻布|麻布|広尾|白金|三田|六本木|天現寺|古川橋|港区|渋谷区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|大使館",)
SIGNS = 2000
HOT = [((2860, 3580, 3330, 3870), 3.0), ((1860, 4200, 2060, 4420), 2.0)]
SIGN_STREETS = [(("大黒坂", "環状三号線", "麻布十番大通り", "雑式通り", "パティオ通り"), (2850, 3550, 3340, 3870))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("patio_juban", "zenpukuji", "azabu_hikawa", "arisugawa_park", "hiroo")
WAY = ("Azabu-Juban → Hiroo", "Walking distance from Azabu-Juban", "azabu_juban")
