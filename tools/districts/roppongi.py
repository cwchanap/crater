"""Everything that is particular to Roppongi, Akasaka's south and Azabudai (tools/minato.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS
from common import GLASS, OFFICE

ID, CODE, NAME, NAME_JA = "roppongi", "RP", "Roppongi", "六本木"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Roppongi", "六本木", 2960, 2930, 260),
    ("Roppongi Hills", "六本木ヒルズ", 2660, 3290, 230),
    ("Tokyo Midtown", "東京ミッドタウン", 2760, 2600, 200),
    ("Akasaka", "赤坂", 3190, 2260, 270),
    ("Hitotsugi", "一ツ木", 3010, 1960, 200),
    ("Roppongi-itchome", "六本木一丁目", 3560, 2790, 230),
    ("Azabudai", "麻布台", 3640, 3190, 260),
    ("Toranomon Hills", "虎ノ門ヒルズ", 3960, 2700, 200),
    ("Torii-zaka", "鳥居坂", 3120, 3340, 180),
]

# Key, names, what one looks at, where one stands and how high it is.
LANDMARKS = [
    ("roppongi_crossing", "Roppongi Crossing", "六本木交差点", (2878, 2962), (2859, 2994), 14),
    ("midtown", "Tokyo Midtown", "東京ミッドタウン", (2783, 2649), (2759, 2512), 90),
    ("roppongi_hills", "Roppongi Hills", "六本木ヒルズ", (2602, 3278), (2645, 3205), 90),
    ("keyakizaka", "Keyakizaka-dori", "けやき坂通り", (2850, 3412), (2691, 3412), 14),
    ("azabudai_hills", "Azabudai Hills", "麻布台ヒルズ", (3631, 3234), (3685, 3085), 120),
    ("suntory_hall", "Suntory Hall and Ark Hills", "サントリーホール", (3683, 2581), (3728, 2577), 12),
    ("okura", "The Okura Tokyo", "オークラ東京", (3961, 2568), (4060, 2559), 60),
    ("hikawa", "Akasaka Hikawa Shrine", "赤坂氷川神社", (3166, 2412), (3150, 2440), 6),
]

# ---- buildings

# PLATEAU has none of these, or only what stood there before
KNOWN_HEIGHT = {
    "城山トラストタワー": 159.0, "神谷町トラストタワー": 180.0, "サントリーホール": 24.0, "ガーデンプラザC": 23.0, "六本木ファーストビル": 83.0,
    "六本木ファーストプラザ": 12.0, "ミュージアムコーン": 26.0,
}
KNOWN_LOOK = {"サントリーホール": (OFFICE, (196, 182, 160))}
# the halls and offices round Midtown Tower, which the survey takes for the hotel on its top
REPAINT = [((2783.0, 2649.0), 68.0, 12000.0, GLASS, (150, 146, 138))]
# What LOD1 extrudes too high, see PLATEAU_CLAMP in shinjuku.py: the shops and halls at the foot of the towers of Roppongi
# Hills (with its hotel), Tokyo Midtown and Azabudai Hills, and EX Tower's neighbours.
PLATEAU_CLAMP = [
    ((2575.0, 3318.0), 24.0, [((2602.0, 3278.0), 238.0), ((2513.0, 3345.0), 84.0)]),
    ((2726.0, 2640.0), 25.0, [((2783.0, 2649.0), 248.0)]),
    ((3617.0, 3231.0), 30.0, [((3630.0, 3235.0), 325.0)]),
    ((3595.0, 3081.0), 22.0, [((3597.0, 3085.0), 237.0)]),
    ((2416.0, 3173.0), 26.0, [((2410.0, 3195.0), 100.0)]),
]
UNSURVEYED = [BOX]
HALLS = [BOX]
# halls that no pin on the map stands on (precincts.py)
NAMED_HALLS = [((3166.0, 2412.0), "赤坂氷川神社", "vermilion", None)]

# ---- shop signs

PLACE_WORDS = "六本木|赤坂|麻布台|西麻布|東麻布|麻布|虎ノ門|虎の門|神谷町|溜池山王|六本木一丁目|乃木坂|港区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|大使館",)
SIGNS = 2300
HOT = [((2840, 2700, 3140, 3200), 3.0), ((2860, 1960, 3260, 2230), 2.0)]
NIGHTLIFE = [(2860, 2700, 3130, 3170)]
SIGN_STREETS = [(("外苑東通り", "六本木通り", "芋洗坂"), (2700, 2700, 3200, 3260)), (("赤坂通り",), (2860, 1960, 3260, 2230))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("roppongi_crossing", "roppongi_hills", "keyakizaka")
WAY = ("Tokyo Midtown → Roppongi Hills", "Walking distance from Tokyo Midtown", "midtown")
