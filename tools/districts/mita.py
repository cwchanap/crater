"""Everything that is particular to Mita, Tamachi and Shibaura (tools/minato.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from shapely import Polygon

from area import AREAS as PARTS
from districts.odaiba import CLIMBS, OVERHEAD  # noqa: F401  the Rainbow Bridge's ways start here

ID, CODE, NAME, NAME_JA = "mita", "MT", "Mita", "三田"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Mita", "三田", 3760, 4640, 260),
    ("Tamachi", "田町", 4270, 4760, 220),
    ("Shiba", "芝", 4560, 4380, 250),
    ("Shibaura", "芝浦", 4800, 5080, 280),
    ("Isarago", "伊皿子", 3500, 5320, 180),
    ("Hinode", "日の出", 5230, 4500, 170),
    ("Kaigan", "海岸", 5180, 5050, 230),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("keio", "Keio University's Old Library", "慶應義塾 図書館旧館", (3914, 4500), (3917, 4540), 16),
    ("mitsui_club", "Tsunamachi Mitsui Club", "綱町三井倶楽部", (3645, 4258), (3663, 4227), 10),
    ("kamezuka_park", "Kamezuka Park", "亀塚公園", (3611, 5148), (3639, 5176), 6),
    ("shibaura_canal", "Shibaura Canals", "芝浦運河", (4560, 5010), (4532, 4982), 6),
    ("hinode_pier", "Hinode Pier", "日の出桟橋", (5280, 4471), (5280, 4511), 8),
]

# ---- buildings

KNOWN_HEIGHT = {
    "住友不動産東京三田ガーデンタワー": 215.0, "msb Tamachi 田町ステーションタワーN": 180.0, "msb Tamachi 田町ステーションタワーS": 169.0,
    "田町タワー": 156.0, "東芝本社": 166.0, "BLUE FRONT SHIBAURA TOWER S": 229.0,
}
KNOWN_LOOK = {}
# What LOD1 extrudes too high, see PLATEAU_CLAMP in shinjuku.py: the arcade between the two towers of Seavans, and the
# steps of NEC's tower, which narrows twice on its way up like a rocket.
PLATEAU_CLAMP = [
    ((5070.0, 4484.0), 14.0, [((5033.0, 4524.0), 110.0), ((5103.0, 4440.0), 110.0)]),
    ((4295.0, 4504.0), 20.0, [
        (Polygon([(4262.6, 4488.0), (4331.0, 4497.0), (4328.0, 4519.8), (4259.6, 4510.8)]), 182.0),
        (Polygon([(4263.6, 4480.5), (4332.0, 4489.4), (4327.0, 4527.3), (4258.6, 4518.4)]), 113.0),
        (Polygon([(4265.8, 4463.2), (4334.3, 4472.2), (4324.8, 4544.6), (4256.3, 4535.6)]), 62.0),
    ]),
]
UNSURVEYED = [BOX]
HALLS = [BOX]
WATERS = ("ocean", "bay", "canal", "basin")

# ---- shop signs

PLACE_WORDS = "三田|田町|芝浦|芝|海岸|日の出|浜松町|高輪|泉岳寺|伊皿子|魚籃坂|港区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所",)
SIGNS = 1800
HOT = [((3980, 4560, 4360, 4900), 3.0)]
SIGN_STREETS = [(("第一京浜", "桜田通り", "日比谷通り", "なぎさ通り"), (3360, 4220, 4860, 5470))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

# from Hamamatsucho's gates, where the walk through Shimbashi ends
FROM = [
    (5151, 3735), (5148, 3730), (5135, 3727), (5113, 3724), (5106, 3726), (5104, 3723), (5045, 3715), (5044, 3706),
    (5046, 3694), (5042, 3690), (5021, 3688), (5018, 3709), (5016, 3711), (4990, 3708), (4964, 3704), (4959, 3706),
    (4933, 3916), (4935, 3923), (4935, 3929), (4931, 3934), (4925, 3997), (4919, 4039), (4916, 4049), (4908, 4049),
    (4905, 4058), (4897, 4058), (4883, 4071), (4873, 4072), (4870, 4092), (4869, 4119), (4934, 4127), (4939, 4129),
    (4940, 4179), (4934, 4181), (4934, 4194), (4940, 4199), (4942, 4212), (4945, 4219),
]
ROUTE = ("keio", "jy27")
WAY = ("Hamamatsucho → Tamachi", "Walking distance from Hamamatsucho", "jy28")
