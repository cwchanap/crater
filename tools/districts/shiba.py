"""Everything that is particular to Shiba Park with Tokyo Tower and Zojoji, and Atago (tools/minato.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "shiba", "SH", "Shiba Park", "芝公園"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Shiba Park", "芝公園", 4270, 3730, 280),
    ("Tokyo Tower", "東京タワー", 4060, 3490, 150),
    ("Kamiyacho", "神谷町", 4030, 3060, 170),
    ("Atago", "愛宕", 4360, 2890, 170),
    ("Onarimon", "御成門", 4600, 3210, 170),
    ("Shiba-Daimon", "芝大門", 4740, 3640, 170),
    ("Nishi-Shimbashi", "西新橋", 4650, 2850, 170),
    ("Akabanebashi", "赤羽橋", 4030, 3930, 150),
]

# Key, names, what one looks at, where one stands and how high it is.
LANDMARKS = [
    ("tokyo_tower", "Tokyo Tower", "東京タワー", (4060, 3490), (4125, 3600), 200),
    ("zojoji", "Zojoji", "増上寺", (4360, 3618), (4411, 3599), 14),
    ("sangedatsumon", "Sangedatsumon Gate", "三解脱門", (4475, 3632), (4525, 3667), 14),
    ("daimon", "Daimon Gate", "芝大門", (4708, 3660), (4739, 3654), 8),
    ("atago_shrine", "Atago Shrine", "愛宕神社", (4396, 2814), (4427, 2819), 6),
    ("shiba_park", "Shiba Park", "芝公園", (4060, 3490), (4093, 3679), 200),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {}
# What LOD1 extrudes too high, see PLATEAU_CLAMP in shinjuku.py: Zojoji's offices, which are one footprint with its main
# hall, and Mita Kokusai Building with its neighbour.
PLATEAU_CLAMP = [((4322.0, 3653.0), 14.0, []), ((3976.0, 4113.0), 12.0, [((3968.0, 4144.0), 132.0), ((3998.0, 4041.0), 46.0)])]
UNSURVEYED = [BOX]
HALLS = [BOX]
# halls that no pin on the map stands on (precincts.py)
NAMED_HALLS = [((4338.0, 2800.0), "愛宕神社", "vermilion", (4396.0, 2814.0))]

# ---- shop signs

PLACE_WORDS = "芝公園|芝大門|大門|浜松町|御成門|神谷町|愛宕|西新橋|新橋|虎ノ門|虎の門|東麻布|赤羽橋|芝|三田|東京タワー|港区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|大使館",)
SIGNS = 1300
HOT = [((4640, 3520, 4860, 3800), 2.0), ((4640, 2720, 4860, 3000), 2.0)]
SIGN_STREETS = [(("日比谷通り", "大門通り", "桜田通り"), (3860, 2720, 4860, 4220))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("sangedatsumon", "zojoji", "tokyo_tower")
WAY = ("Daimon → Tokyo Tower", "Walking distance from Daimon", "daimon")
