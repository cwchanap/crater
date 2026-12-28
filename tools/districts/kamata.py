"""Everything that is particular to the way from Omorikaigan through Kamata to Kojiya (tools/haneda.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "kamata", "KM", "Kamata", "蒲田"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Omorikaigan", "大森海岸", 3150, 11650, 330),
    ("Heiwajima", "平和島", 3150, 12300, 360),
    ("Omorimachi", "大森町", 2880, 13000, 360),
    ("Umeyashiki", "梅屋敷", 2450, 13600, 360),
    ("Kamata", "蒲田", 2100, 14300, 420),
    ("Kojiya", "糀谷", 2650, 15070, 330),
    ("Otorii", "大鳥居", 3350, 15250, 260),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("mihara", "Mihara-dori, the Old Tokaido", "美原通り 旧東海道", (3197, 12566), (3214, 12509), 10),
    ("umeyashiki", "Plum Mall Umeyashiki", "ぷらもーる梅屋敷", (2300, 13560), (2345, 13580), 8),
    ("asuto", "Asuto Arcade", "あすと商店街", (1990, 14262), (2035, 14285), 9),
    ("kojiya", "Kojiya Shopping Street", "糀谷商店街", (2690, 15150), (2662, 15060), 9),
]

# ---- ground

# What the map calls these is empty lots, which grass has grown over.
WASTE_GROUND = ("construction", "brownfield")
WATERS = ("canal",)

# ---- shop signs

PLACE_WORDS = "蒲田|京急蒲田|京浜蒲田|大森|大森町|大森東|大森西|平和島|梅屋敷|糀谷|西糀谷|南蒲田|東蒲田|大鳥居|大田区"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用",)
SIGNS = 1100
HOT = [((1918, 13950, 2300, 14500), 3.0), ((2168, 13450, 2600, 13750), 2.5), ((2550, 14950, 2800, 15250), 2.5)]
SIGN_STREETS = [(("梅屋敷 梅交会商店街 (ぷらもーる梅屋敷)", "あすと 京急鎌田商店街", "糀谷商店街", "京浜蒲田駅前通り", "キネマ通り"),
                 (1918, 13400, 2900, 15400))]
# The arcade with a roof over it, and between which x it stands
ARCADE = ("あすと 京急鎌田商店街", (1925.0, 2060.0))

# ---- the walk (tools/haneda.py): the LANDMARKS it passes, in order

FROM = [(3245, 10882), (3241, 10928), (3233, 10965), (3229, 11010), (3221, 11200), (3215, 11380), (3215, 11453)]
ROUTE = ("mihara", (3158, 12680), (3105, 12800), "umeyashiki", "asuto", "kk11", "kojiya")
WALK_ALONG = ("旧東海道", "美原通り")
WAY = ("Suzugamori → Kojiya", "Walking distance from Suzugamori", "suzugamori")
