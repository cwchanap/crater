"""Everything that is particular to Shibuya.

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
import shapely

from common import GLASS, OFFICE, SHOP

ID, CODE, NAME, NAME_JA = "shibuya", "SB", "Shibuya", "渋谷"
BOX = (-1130.0, 2700.0, 860.0, 4000.0)

# ---- names on the map

SCRAMBLE = (5, 3383)
SHINSEN_EXIT = (-615, 3641)
HACHIKO = (14, 3436)
AREAS = [
    ("Scramble Crossing", "渋谷スクランブル交差点", *SCRAMBLE, 32),
    ("Hachiko Square", "ハチ公前広場", 22, 3430, 25),
    ("Shibuya Station", "渋谷駅", 104, 3505, 89),
    ("Shibuya Station Hachiko Gate", "渋谷駅ハチ公改札", 61, 3435, 21),
    ("Nonbei Yokocho", "のんべい横丁", 95, 3325, 30),
]
# The pin belongs in the junction. The arrival view looks across it at Q-FRONT.
LANDMARK_PINS = {"scramble": SCRAMBLE}
# Radians to look beside the statue and the gate sign so the player does not hide them.
VIEW_OFFSET = {"hachiko": 0.29, "hachiko_gate": 0.18}

LANDMARKS = [
    ("scramble", "Shibuya Scramble Crossing", "渋谷スクランブル交差点", (-12, 3345), (24, 3406), 40),
    ("hachiko", "Hachiko", "忠犬ハチ公像", HACHIKO, (17.6, 3433.1), 2.7),
    ("shibuya109", "Shibuya 109", "SHIBUYA109", (-150, 3374), (-81, 3388), 40),
    ("center_gai", "Center-gai", "渋谷センター街", (-30.4, 3350.9), (-20.6, 3362), 9),
    ("scramble_square", "Shibuya Scramble Square", "渋谷スクランブルスクエア", (156, 3510), (-8, 3414), 230),
    ("miyashita", "Miyashita Park", "MIYASHITA PARK", (118, 3108), (172.5, 3135), 18),
    ("nonbei", "Nonbei Yokocho", "のんべい横丁", (94.6, 3325), (94.6, 3306), 8),
    ("koen_dori", "Koen-dori", "公園通り", (-63.3, 3135.5), (1, 3186), 25),
    ("shinsen_station", "Shinsen Station", "神泉駅", SHINSEN_EXIT, (-618, 3647.5), 13),
    ("hachiko_gate", "Shibuya Station Hachiko Gate", "渋谷駅ハチ公改札", (60.2, 3435.4), (44.8, 3438), 8),
    ("hikarie", "Shibuya Hikarie", "渋谷ヒカリエ", (294.7, 3426.7), (152.8, 3410.9), 183),
    ("stream", "Shibuya Stream", "渋谷ストリーム", (239.7, 3640.2), (293.5, 3559.8), 171),
    ("sakura_stage", "Shibuya Sakura Stage", "渋谷サクラステージ", (118.9, 3658.7), (23.8, 3581.1), 180),
    ("parco", "Shibuya PARCO", "渋谷パルコ", (-159.2, 3107), (-78.7, 3112.1), 87),
    ("tower_records", "Tower Records Shibuya", "タワーレコード渋谷店", (53.3, 3118.1), (22.9, 3141.3), 40),
]

# ---- buildings

# Named buildings whose height (m) the data lacks or has wrong. One that PLATEAU does not know is added from the map.
# Where neither has a height, it is a guess from the storeys the neighbours have.
KNOWN_HEIGHT = {
    "NHK放送センター情報棟": 40.0,
    "渋谷アクシュ（SHIBUYA AXSH）": 120.0,
    "関電不動産渋谷ビル": 45.0,
    "ミヤマスタワー": 45.0,
    "ピアース渋谷West": 15.0,
    "PINESTIGE松濤": 14.0,
    "ホテル・ディキシー・イン": 18.0,
    "BluRock": 12.0,
    "にぎわいSTAGE": 6.0,
}
# What LOD1 extrudes too high, see PLATEAU_CLAMP in shinjuku.py.
PLATEAU_CLAMP = [
    # the Broadcasting Center: studios around one high block
    ((-398.0, 2751.0), 26.0, [((-403.0, 2678.0), 102.0)]),
    # Mark City, one footprint for the hotel (East), the offices (West, their mapped part) and the low hall between
    ((-165.0, 3523.0), 35.0, [((-92.0, 3490.0), 98.0),
                              (shapely.Polygon([(-283, 3568), (-169, 3518), (-157, 3552), (-274, 3594)]), 96.0)]),
    # Sakura Stage's SHIBUYA Tower
    ((143.0, 3685.0), 30.0, [((119.0, 3659.0), 179.0)]),
    # Hikarie: the offices stand back from the shops and the theatre below them
    ((282.0, 3432.0), 90.0, [(shapely.Polygon([(232, 3433), (296, 3409), (310, 3446), (246, 3470)]), 182.5)]),
    # Cross Tower
    ((438.0, 3490.0), 16.0, [((438.0, 3465.0), 115.0)]),
]
KNOWN_LOOK = {
    "渋谷ヒカリエ": (GLASS, (176, 184, 190)),
    "セルリアンタワー": (OFFICE, (76, 90, 114)),
    "Shibuya Sakura Stage SAKURA Tower": (OFFICE, (190, 184, 176)),  # the low buildings round the tower
    "渋谷ストリーム": (OFFICE, (228, 230, 228)),
    "渋谷アクシュ（SHIBUYA AXSH）": (GLASS, (150, 164, 176)),
    "渋谷マークシティEAST": (OFFICE, (198, 186, 170)),  # the hotel
    "渋谷クロスタワー": (OFFICE, (186, 178, 166)),
    "渋谷Parco": (SHOP, (84, 86, 90)),
    "旧西武渋谷店A館": (OFFICE, (218, 212, 200)),
    "旧西武渋谷店B館": (OFFICE, (218, 212, 200)),
    "国連大学": (OFFICE, (178, 166, 152)),
    "MIYASHITA PARK": (GLASS, (120, 128, 126)),
}
# Buildings the data has no name for, found by where they are: (point inside, reach in m, footprints smaller than
# this in m2, style, tint).
REPAINT = [
    ((-165, 3523), 3.0, 12000, OFFICE, (198, 186, 170)),  # Mark City's low hall between the hotel and the offices
    # the two low boxes beside Hachiko, which must not pass for eating stalls
    ((34, 3430), 3.0, 250, GLASS, (204, 206, 204)),
    ((11, 3447), 3.0, 60, GLASS, (204, 206, 204)),
]
# Where small commercial buildings are full of shops: Center-gai and Udagawacho, Dogenzaka, the lanes west of the
# station, Nonbei Yokocho.
NIGHTLIFE = [(-330, 3120, 45, 3400), (-430, 3380, -20, 3560), (-220, 3560, -20, 3660), (60, 3280, 160, 3370)]
BAR_ALLEYS = [shapely.box(80.0, 3300.0, 101.0, 3354.0)]
# Junctions where every car stops together and people walk all ways at once. The map has only some of their zebras,
# so all of them are listed, from about one kerb to the other: along the arms (`sides`) and over the middle. `bare`
# widens the ground without lane lines.
SCRAMBLES = [
    {  # the Scramble
        "at": SCRAMBLE,
        "sides": [((4.7, 3364.9), (19.4, 3367.9)), ((23.5, 3382.0), (23.5, 3393.5)), ((-19.0, 3396.5), (11.0, 3401.0)),
                  ((-24.0, 3374.5), (-24.5, 3387.0))],
        "diagonals": [((16.5, 3375.5), (-18.0, 3393.0)), ((-1.0, 3376.5), (14.0, 3396.0))],
        "bare": [(-20.0, 3413.0), (3.0, 3417.0)],  # the two roads from the south join only here
    },
    {  # by Miyashita Park
        "at": (29.0, 3280.0),
        "sides": [((20.2, 3262.4), (39.0, 3262.6)), ((12.4, 3284.8), (13.8, 3273.4)), ((18.7, 3291.1), (37.9, 3294.8))],
        "diagonals": [((18.4, 3289.9), (39.0, 3267.8)), ((20.0, 3270.3), (38.2, 3292.2))],
    },
    {  # Jinnan
        "at": (-112.0, 3067.0),
        "sides": [((-118.2, 3053.3), (-102.7, 3053.2)), ((-117.6, 3073.0), (-120.6, 3059.3)),
                  ((-114.0, 3076.6), (-95.9, 3077.7)), ((-98.6, 3060.0), (-95.9, 3077.7))],
        "diagonals": [((-101.6, 3057.5), (-117.6, 3073.0)), ((-119.0, 3058.0), (-95.9, 3077.7))],
    },
]

# ---- ground

# The Keio Inokashira line comes out of its tunnel for a few hundred metres at either end: too little for a deck.
NO_RAIL = [(-1130.0, 3480.0, -100.0, 3670.0)]
# Hachiko's square is paved through: the map's small planting beds would read as a lawn.
NO_LAWN = [(-5.0, 3396.0, 52.0, 3452.0)]
# The paved promenade under the zelkovas beside NHK, which the map gives as a line.
PATH_WIDTHS = {"ケヤキ並木": 12.0}

# ---- shop signs

PLACE_WORDS = "渋谷|道玄坂|宇田川町?|神南|公園通り|宮益坂|桜丘|南青山|青山|井の頭通り|センター街"
# Mapped as shops but offices, companies, buildings, schools or adult places, which no general pattern tells from a
# shop.
NOT_SIGNS = (
    # the district's name alone, and names mapped in Chinese for visitors
    "^shibuya$", "[涩涉]谷",
    "女豹", "ホテラバ", "^完全個室$", "映画美学校", "松濤美術館入口", "ATCF", "Cafe Company", "godard ltd",
    "イー・ケイ・コム", "エムディ化粧品販売", "協栄販売", "協栄調査工事", "東京工事管理", "映像企画イデア",
    "サンチケット販売", "ヤマト運輸", "ザス・インターナショナル", "ディップインターナショナル",
    "モリ・インターナショナル", "グローバルプロデュース", "クリエイトグループ", "日本電託", "スターリジャパン",
    "マナテックジャパン", "サルーテジャポン", "レッドロブスタージャパン", "マックスマーラジャパン", "ウノアエレジャパン",
    "東京サラブレッドクラブ", "^万葉会館$", "^山陽会館$", "白鳥会", "^渋谷マークシティ$", "^渋谷フクラス$", "^渋谷プライム$",
    "^Shibuya Stream$", "^Shibuya BEAM", "^Shibuya City$", "^Shibuya Humax", "^中古ブランド品$", "ブランド買取専門店",
    "パーソナルカラー", "癒し処", "ノナカ アンナ ホール", "渋谷ホール＆スタジオ",
)
SIGNS = 2601
HOT = [
    ((-330, 3180, 40, 3400), 3.5),  # Center-gai and Udagawacho
    ((-430, 3380, -20, 3560), 2.5),  # Dogenzaka and Maruyamacho
    ((-220, 3560, -20, 3660), 3.0),  # the lanes west of the station
    ((60, 3280, 160, 3370), 3.5),  # Nonbei Yokocho
    ((-160, 2990, 60, 3200), 1.8),  # Koen-dori
]
# Streets whose buildings carry stacks of blade signs up to the roof, and the box they are limited to.
SIGN_STREETS = [(("渋谷センター街", "道玄坂", "文化村通り", "井ノ頭通り", "宇田川通り", "道玄坂小路"), (-330, 3180, 40, 3480))]
STATION_BOARDS = [
    {"text": "渋谷駅", "near": (52.0, 3420.0), "facing": (-1.0, 0.0)},
    {"text": "神泉駅", "near": SHINSEN_EXIT, "facing": (0.0, 1.0)},
]

# ---- the crowd

# Where the signs do not tell how busy it is: (box, 0..1), later boxes win.
BUSY = [
    ((40, 3380, 250, 3520), 0.6),  # around the station
    ((-160, 3290, -15, 3375), 1.0),  # Center-gai
    ((-45, 3345, 60, 3440), 1.0),  # the Scramble and Hachiko Square
]

# ---- stores one can walk into (stores.py)

# A shop for the staff inside an office tower.
NOT_STORES = ("Abema",)

# ---- check_world.py

OPEN_LINES = [("Shibuya's street under the tracks", (48, 3389), (108, 3389))]
WALKABLE = [("Dogenzaka's top", (-370, 3560)), ("Hikarie", (226, 3440)), ("south of Tamagawa-dori", (10, 3690))]

# ---- the Yamanote Line (railway.py), see RAIL_STATIONS in shinjuku.py

RAIL_STATIONS = [
    # the Hachiko Gate, facing west to the square and the Scramble Crossing
    {"id": "shibuya", "code": "JY20", "name": "Shibuya", "nameJa": "渋谷", "z": 3540.0,
     "platforms": {"inner": ("2", "1;2"), "outer": ("1", "1;2")},
     "halls": [{
         "gates": {0: ("ハチ公改札", "Hachiko Gate")},
         "ring": [(58.6, 3424.4), (61.9, 3446.3), (86.6, 3442.5), (83.3, 3420.7)],
         "flights": [("inner", (69.0, 3427.0), (0.16, 0.987), 4.0)],
     }]},
]
