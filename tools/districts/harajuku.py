"""Everything that is particular to Yoyogi, Meiji Shrine, Harajuku and Omotesando.

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from common import APARTMENT, GLASS, HOUSE, PLAIN, SHOP

ID, CODE, NAME, NAME_JA = "harajuku", "HR", "Harajuku & Yoyogi", "原宿・代々木"
BOX = (-1130.0, 800.0, 860.0, 2700.0)

# ---- names on the map

AREAS = [
    ("Yoyogi 2-chome", "代々木二丁目", -480, 930, 260), ("Sendagaya", "千駄ヶ谷", 560, 1230, 420),
    ("Sangubashi", "参宮橋", -720, 1280, 300), ("Meiji Shrine", "明治神宮", -40, 1560, 470),
    ("Yoyogi Park", "代々木公園", -430, 2090, 400), ("Harajuku Station", "原宿駅", 195, 2170, 125),
    ("Takeshita Street", "竹下通り", 370, 2085, 150), ("Harajuku", "原宿", 330, 2230, 190),
    ("Jingumae", "神宮前", 640, 2100, 420), ("Ura-Harajuku", "裏原宿", 700, 2260, 130),
    ("Omotesando", "表参道", 690, 2510, 280), ("Jingumae Crossing", "神宮前交差点", 445, 2385, 60),
    ("Yoyogi National Gymnasium", "国立代々木競技場", -40, 2530, 200), ("Yoyogi-Uehara", "代々木上原", -1010, 2050, 300),
    ("Tomigaya", "富ヶ谷", -830, 2570, 300),
]

LANDMARKS = [
    ("meiji_shrine", "Meiji Shrine", "明治神宮", (-93, 1600), (-79, 1662), 14),
    ("meiji_torii", "Meiji Shrine, South Torii", "明治神宮 南参道鳥居", (122, 2196), (127, 2222), 12),
    ("harajuku_station", "Harajuku Station", "原宿駅", (191, 2229), (220.8, 2231), 14),
    ("takeshita", "Takeshita Street", "竹下通り", (249, 2046), (240, 2043.7), 9),
    ("omotesando", "Omotesando", "表参道", (680, 2506), (504, 2404), 12),
    ("cat_street", "Cat Street", "キャットストリート", (500, 2585), (548, 2514), 8),
    ("yoyogi_park", "Yoyogi Park", "代々木公園", (-440, 2130), (-350, 2292), 6),
    ("gymnasium", "Yoyogi National Gymnasium", "国立代々木競技場", (-31, 2480), (92, 2566), 40),
]

# ---- buildings

# Named buildings whose height (m) the data lacks or has wrong. One that PLATEAU does not know is added from the map.
KNOWN_HEIGHT = {
    "WITH HARAJUKU": 40.0,
    "原宿駅": 12.0,
    "明治神宮ミュージアム": 9.0,
    "日本共産党本部ビル": 33.0,
    "東急プラザ原宿": 45.0,
    "Brillia Tower 代々木公園CLASSY": 67.0,
    # guesses from the storeys the neighbours have
    "東京都渋谷合同庁舎": 24.0,
    "jing": 15.0,
    # measured with the trees over them
    "フォレスト テラス 明治神宮": 9.0,
    "崇敬会本部": 9.0,
    "桃林荘": 7.0,
    "宝物殿": 11.0,
    "四阿": 3.5,
    "北詰所": 4.0,
    "原宿駅竹下口": 7.0,
    "原宿駅臨時口（明治神宮口）": 5.0,
}
KNOWN_LOOK = {
    "WITH HARAJUKU": (SHOP, (178, 160, 138)),
    "明治神宮ミュージアム": (HOUSE, (150, 126, 104)),
    "原宿駅": (GLASS, (186, 190, 190)),
    "ラフォーレ原宿": (SHOP, (226, 222, 214)),
    "東急プラザ表参道「オモカド」": (GLASS, (140, 144, 142)),  # calm, so its mouth stands out
    "東急プラザ原宿": (GLASS, (170, 178, 180)),
    "表参道ヒルズ": (GLASS, (188, 182, 170)),
    "コープオリンピア": (APARTMENT, (206, 200, 188)),
}
# The shrine's buildings out in the forest: without windows, so that they stay as dark at night as the trees.
SHRINE_BUILDINGS = [(161, 1868), (172, 1869), (192, 1726), (195, 1902), (-229, 1110)]
# Buildings the data has no name for, found by where they are: (point, radius, largest area m2, style, tint).
REPAINT = [
    *[(point, 3.0, 4000.0, PLAIN, (150, 140, 124)) for point in SHRINE_BUILDINGS],
    ((658.0, 2480.0), 5.0, 900.0, GLASS, (188, 182, 170)),  # Omotesando Hills' west end, mapped under another name
    ((199.0, 2176.0), 3.0, 600.0, GLASS, (186, 190, 190)),  # Harajuku Station
    ((202.0, 2158.0), 3.0, 300.0, GLASS, (186, 190, 190)),
    ((-40.0, 2520.0), 160.0, 500.0, PLAIN, (188, 184, 174)),  # the low concrete annexes round the gymnasiums
    ((72.0, 2629.0), 5.0, 1500.0, PLAIN, (188, 184, 174)),
]
# Where small commercial buildings are full of shops: Takeshita Street, the lanes behind it, Omotesando, Cat Street.
NIGHTLIFE = [(228, 2025, 570, 2215), (300, 2215, 470, 2360), (470, 2210, 860, 2450), (330, 2430, 640, 2690)]

# Ways far wider than the map's line says (m): the gravel avenues of Meiji Shrine and the bridges on them.
PATH_WIDTHS = {"南参道": 12.0, "神橋": 12.0, "正参道": 12.0, "北参道": 10.0, "神宮橋": 12.0}

# Forests closed to visitors, by a point in each: treetops as one mass, except along the paths through them.
CLOSED_FORESTS = [(0.0, 1280.0), (-440.0, 1350.0), (-113.0, 1085.0)]

# ---- shop signs

PLACE_WORDS = "原宿|竹下通り|表参道|神宮前|明治通り|千駄ヶ谷|代々木上原|代々木公園|代々木八幡|富ヶ谷"
# Mapped as shops but offices, companies, buildings or names a shop window would not show, which no general pattern
# tells from a shop.
NOT_SIGNS = (
    "^harajuku$", "^omote ?sando$",
    "サイエンス社", "クロスジャパン", "ドクタータッフィジャパン", "ダマスク・ローズ・ジャパン", "韓世ジャパン",
    "バイセラジャパン", "日本ベルックス", "日本パーティサービス", "東京スタッフ", "福産起業", "^Retty$", "ヘアジニアス", "淡水研究室",
    "アイ・デザイン", "粟辻デザイン", "三和エフエムデザイン", "プロダクトクリエイティブデザイン", "コルギ",
    "エスポワール表参道ビル", "^Tokyu Plaza$", "フェイスインターナショナル", "CANNABIS", "EROSTIKA", "Sex Pot", "King&Prince",
    "^エヌケイ$", "^ワイエス$",
)
SIGNS = 1500
HOT = [
    ((228, 2025, 570, 2215), 3.5),  # Takeshita Street
    ((400, 2200, 860, 2640), 1.8),  # Omotesando and the lanes behind it
    ((330, 2420, 640, 2690), 1.8),  # Cat Street
]
SIGN_STREETS = [(("竹下通り",), (228, 2025, 570, 2215))]
STATION_BOARDS = [{"text": "原宿駅", "near": (206.0, 2200.0), "facing": (1.0, 0.0)}]

# ---- the crowd

# Where the signs do not tell how busy it is: (box, 0..1), later boxes win.
BUSY = [
    ((-130, 1560, 170, 2250), 0.25),  # the way to Meiji Shrine
    ((150, 2150, 260, 2290), 0.6),  # before Harajuku Station
    # Takeshita Street
    ((225, 2025, 310, 2075), 1.0),
    ((300, 2045, 400, 2105), 1.0),
    ((390, 2075, 475, 2150), 0.95),
    ((460, 2125, 565, 2200), 0.85),
    # Omotesando, quieter towards Harajuku Station
    ((260, 2290, 380, 2350), 0.5),
    ((350, 2325, 460, 2400), 0.55),
    ((430, 2355, 540, 2440), 0.65),
    ((520, 2400, 630, 2485), 0.65),
    ((610, 2450, 720, 2535), 0.6),
    ((700, 2500, 790, 2580), 0.55),
]

# ---- stores one can walk into (stores.py)

# A second entry for the shop north of Yoyogi-Hachiman Station, some way from the first.
NOT_STORES = ("M5-16",)

# ---- check_world.py

OPEN_LINES = [("Meiji Shrine's south approach", (118, 2170), (112, 2010)),
              ("Takeshita Street", (244, 2045), (296, 2058))]
WALKABLE = [("Meiji Shrine's north entrance", (150, 1215)), ("Yoyogi Park's lawn", (-300, 2230)),
            ("under the tracks at Harajuku", (190, 2290))]

# ---- the Yamanote Line (railway.py), see RAIL_STATIONS in shinjuku.py

RAIL_STATIONS = [
    # the Takeshita Gate, facing east across the road to Takeshita-dori
    {"id": "harajuku", "code": "JY19", "name": "Harajuku", "nameJa": "原宿", "z": 2080.0,
     "platforms": {"inner": ("1", "1"), "outer": ("2", "2")},
     "halls": [{
         "gates": {0: ("竹下口改札", "Takeshita Gate")},
         "ring": [(215.5, 2045.8), (211.9, 2063.4), (186.5, 2058.2), (190.1, 2040.6)],
         "flights": [("outer", (188.9, 2055.0), (0.2, -0.98), 2.4), ("inner", (198.0, 2055.0), (0.19, -0.98), 2.4)],
     }]},
]
