"""Everything that is particular to Dotonbori, Sennichimae and Namba Station (tools/osaka.py).

Coordinates are game metres (x east, z south) from Osaka's own origin (area.py). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS
from common import GLASS, OFFICE, PLAIN, SHOP
from districts.osaka import NOT_SIGNS  # noqa: F401

ID, CODE, NAME, NAME_JA = "namba", "NM", "Namba", "難波"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Soemoncho", "宗右衛門町", -19780, -365, 200),
    ("Dotonbori", "道頓堀", -19960, -262, 260),
    ("Hozenji Yokocho", "法善寺横丁", -19900, -170, 120),
    ("Sennichimae", "千日前", -19790, -110, 190),
    ("Nippombashi", "日本橋", -19560, -60, 170),
    ("Kuromon Market", "黒門市場", -19470, 120, 190),
    ("Namba", "難波", -20080, 60, 240),
    ("Ura-Namba", "裏なんば", -19740, 60, 160),
    ("Motomachi", "元町", -20380, 330, 200),
    ("Nambanaka", "難波中", -20020, 690, 200),
]

# Key, names, what one looks at, where one stands and how high it is.
LANDMARKS = [
    ("ebisubashi", "Ebisu Bridge and the Runner", "戎橋", (-20057, -269), (-20027, -284), 30),
    ("dotonbori", "Dotonbori", "道頓堀", (-20005, -253), (-20018, -247), 12),
    ("wheel", "Dotonbori Wheel", "道頓堀大観覧車", (-19893, -299), (-19893, -272), 76),
    ("hozenji", "Hozen-ji and its Lane", "法善寺", (-19917, -159), (-19914.5, -166), 7),
    ("arch_theatre", "Shochikuza", "大阪松竹座", (-20060, -238), (-20059, -247), 43),
    ("gabled_hotel", "Hotel Royal Classic Osaka", "ホテルロイヤルクラシック大阪", (-20137, 70), (-20096, 70), 96),
    ("nankai", "Nankai Building", "南海ビルディング", (-20062, 180), (-20070, 150), 35),
    ("kagetsu", "Namba Grand Kagetsu", "なんばグランド花月", (-19830, 158), (-19845, 136), 24),
    ("doguyasuji", "Doguyasuji Kitchen Street", "千日前道具屋筋", (-19830, 260), (-19836.5, 196), 11),
    ("kuromon", "Kuromon Market", "黒門市場", (-19500, 60), (-19497, -32), 11),
    ("parks", "Namba Parks", "なんばパークス", (-19975, 480), (-19995, 412), 37),
    ("yasaka", "Namba Yasaka Shrine", "難波八阪神社", (-20452, 569), (-20438, 569), 12),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {
    "なんばスカイオ": (GLASS, (120, 146, 164)),
    "パークスタワー": (GLASS, (136, 150, 158)),
    "なんばマルイ": (SHOP, (232, 232, 230)),
    "ZERO GATE": (SHOP, (214, 216, 220)),
    "国立文楽劇場": (PLAIN, (196, 190, 180)),
    "高島屋東別館": (OFFICE, (214, 200, 172)),
    "御堂筋グラントビル": (GLASS, (140, 152, 160)),
}
UNSURVEYED = [BOX]
HALLS = [BOX]
# the lanes of bars north of the river, behind Dotonbori, and those of Ura-Namba and Hozenji
NIGHTLIFE = [(-20090, -420, -19600, -292), (-20030, -256, -19600, -95), (-19990, -80, -19600, 120)]

# ---- shop signs

PLACE_WORDS = "難波|なんば|ナンバ|心斎橋|道頓堀|日本橋|千日前|宗右衛門町|元町|大阪|浪速区|中央区|ミナミ|戎橋|法善寺|黒門"
SIGNS = 2600
HOT = [
    ((-20095, -258, -19745, -236), 6.0),  # Dotonbori
    ((-20040, -420, -19740, -292), 3.5),  # Soemoncho
    ((-20030, -236, -19740, 130), 2.8),
    ((-19745, -100, -19590, 130), 2.2),
]
SIGN_STREETS = [
    (("道頓堀通り", "宗右衛門町通り", "戎橋筋商店街", "千日前商店街", "相合橋筋"), (-20100, -420, -19580, -80)),
    (("難波本通", "なんば南海通", "千日前中央通", "ミナミ千日前商店街"), (-20095, -60, -19580, 150)),
]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("dotonbori", "hozenji", "nankai", "parks")
WAY = ("Ebisu Bridge → Namba Parks", "Walking distance from Ebisu Bridge", "ebisubashi")
