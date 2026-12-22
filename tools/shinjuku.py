"""Everything that is particular to Shinjuku. Moving to another district means rewriting this file and area.py.

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
import shapely

from common import APARTMENT, GLASS, HOUSE, OFFICE, PLAIN

# ---- names on the map

# name, Japanese name, x, z, radius
AREAS = [
    ("Kabukicho", "歌舞伎町", 170, -555, 210), ("Golden Gai", "ゴールデン街", 378, -430, 60),
    ("Omoide Yokocho", "思い出横丁", -82, -340, 55), ("Seibu-Shinjuku", "西武新宿", -30, -610, 90),
    ("Shinjuku East Exit", "新宿駅東口", 130, -170, 150), ("Shinjuku West Exit", "新宿駅西口", -190, -30, 170),
    ("Shinjuku South Exit", "新宿駅南口", 0, 200, 180), ("Nishi-Shinjuku", "西新宿", -580, 0, 420),
    ("Shinjuku Central Park", "新宿中央公園", -1000, 60, 220), ("Shinjuku 3-chome", "新宿三丁目", 410, -110, 220),
    ("Shinjuku 2-chome", "新宿二丁目", 700, -130, 190), ("Shinjuku Gyoen", "新宿御苑", 640, 400, 330),
    ("Yoyogi", "代々木", 80, 470, 280), ("Kita-Shinjuku", "北新宿", -600, -720, 380),
    ("Hyakunincho", "百人町", 60, -870, 200),
]

# Fast-travel targets, the first is the default spawn: id, name, Japanese name, what to look at, where to stand,
# height of the subject (the game pitches the camera up by it). The Kabukicho gate is placed from the map data.
LANDMARKS = [
    ("kabukicho_gate", "Kabukicho Ichibangai Gate", "歌舞伎町一番街", None, None, 8),
    ("golden_gai", "Golden Gai", "ゴールデン街", (380, -415), (342.5, -430.5), 10),
    ("omoide_yokocho", "Omoide Yokocho", "思い出横丁", (-90.8, -341), (-93.8, -366), 8),
    ("east_exit", "Shinjuku Station East Exit", "新宿駅東口", (60, -112), (120, -90), 35),
    ("kabukicho_tower", "Tokyu Kabukicho Tower", "東急歌舞伎町タワー", (13, -652), (-11.5, -485.4), 225),
    ("hanazono", "Hanazono Shrine", "花園神社", (446.3, -389.3), (456.9, -386.6), 12),
    ("isetan", "Isetan Shinjuku", "伊勢丹新宿店", (372, -142), (411, -97), 40),
    ("cocoon", "Mode Gakuen Cocoon Tower", "モード学園コクーンタワー", (-322, -177), (-476.2, -111.4), 204),
    ("tocho", "Tokyo Metropolitan Government Building", "東京都庁", (-795, 55), (-969.8, 87.0), 243),
    ("chuo_park", "Shinjuku Central Park", "新宿中央公園", (-975, 75), (-935, 45), 12),
    ("docomo", "NTT Docomo Yoyogi Building", "NTTドコモ代々木ビル", (237, 622), (372, 252), 272),
    ("gyoen", "Shinjuku Gyoen, Shinjuku Gate", "新宿御苑 新宿門", (757.2, 188), (760.3, 179.6), 6),
]

# ---- things modelled by hand

# The Ichibangai arch spans `street` where it crosses the line `cut`, near x = `near_x`.
GATE = {"street": "歌舞伎町一番街通り", "cut": ((-60, -428), (140, -428)), "near_x": 46.0, "sign": "歌舞伎町一番街"}
# Name board on the long east-facing wall nearest to `near`.
STATION_BOARD = {"text": "新宿駅 東口", "near": (62.0, -112.0)}
# Hanazono Shrine (shrine.py) replaces the mapped hall that contains (x, z). `front` points from the hall to the
# approach; the torii stands `torii` metres that way.
SHRINE = {"x": 424.0, "z": -395.0, "front": (0.968, 0.25), "torii": 23.0}
# The Shinjuku Gate of the Gyoen: (ux, uz) points into the park.
GYOEN_GATE = {"x": 757.2, "z": 188.0, "ux": -0.35, "uz": 0.937}

# ---- buildings

# Body height (m) of an outline around its parts, where the recorded height would extrude a podium to tower height.
PODIUM = {
    "京王プラザホテル": 30.0,
    "新宿東宝ビル": 40.0,
    "東急歌舞伎町タワー": 38.0,
    "セントラルパークタワー・ラ・トゥール新宿": 20.0,
    "プラティーヌ新宿新都心": 20.0,
    "新宿ピカデリー": 47.0,
}
# Modelled in landmarks.py, so no solids are made for them; heights of their tips (m).
HAND_MODELLED = {"モード学園コクーンタワー": "cocoon", "ドコモ代々木タワー": "docomo"}
HAND_HEIGHT = {"cocoon": 204.0, "docomo": 272.0}
# Buildings that get an extra on the roof: the crown of white fins, the antennae.
CROWNED = "東急歌舞伎町タワー"
MASTED = "東京都庁舎 第一本庁舎"
# PLATEAU LOD1 footprints that are still too tall: (point inside, corrected height).
PLATEAU_CLAMP = [((64.0, 170.0), 26.0)]  # Busta Shinjuku terminal, extruded to the height of the tower beside it
# Towers that have no parts but stand on a clamped footprint.
EXTRA_TOWERS = ("JR新宿ミライナタワー",)
# Low buildings in the shrine precinct: (point, radius, area below, style, tint). Sheds are vermilion, halls plaster.
REPAINT = [
    ((423.0, -400.0), 22.0, 40.0, PLAIN, (168, 82, 62)),
    ((423.0, -400.0), 22.0, 400.0, HOUSE, (222, 214, 198)),
]
# Towers people know by colour: name -> (style, tint)
KNOWN_LOOK = {
    "東京都庁舎 第一本庁舎": (OFFICE, (172, 166, 156)),
    "東京都庁舎 第二本庁舎": (OFFICE, (172, 166, 156)),
    "新宿住友ビルディング": (OFFICE, (152, 134, 122)),
    "新宿三井ビル": (GLASS, (70, 74, 84)),
    "新宿センタービル": (OFFICE, (206, 204, 198)),
    "新宿野村ビル": (OFFICE, (202, 200, 194)),
    "損保ジャパン本社ビル": (OFFICE, (226, 224, 216)),
    "新宿パークタワー": (GLASS, (158, 156, 154)),
    "京王プラザホテル": (APARTMENT, (208, 198, 182)),
    "東急歌舞伎町タワー": (GLASS, (172, 198, 220)),
    "JR新宿ミライナタワー": (GLASS, (140, 162, 182)),
    "伊勢丹 新宿店本館": (OFFICE, (188, 178, 160)),
}
# Districts where small commercial buildings are full of shops.
NIGHTLIFE = [(-40, -700, 440, -395), (130, -330, 720, 60), (-290, -110, -130, 140), (-100, -400, -60, -280)]
# Alleys of tiny bars, where every low building is small mixed-use (style 5): Golden Gai and Omoide Yokocho.
BAR_ALLEYS = [
    shapely.Polygon([(367.8, -496.0), (339.2, -417.8), (337.6, -412.7), (393.0, -391.0), (420.0, -467.7),
                     (377.8, -484.6), (387.7, -506.5), (370.0, -495.0)]),
    shapely.box(-107.0, -383.0, -72.0, -295.0),
]

# ---- the station

# The free passage under the station: ground floors are cut away here.
PASSAGE = shapely.box(-140.0, -151.0, 90.0, -131.0)
PASSAGE_HEADROOM = 5.0
# Station area whose floor under the rail deck is a concourse.
CONCOURSE = (-130.0, -270.0, 90.0, 230.0)

# ---- shop signs

# Words that only say where a branch is, dropped from shop names.
PLACE_WORDS = "新宿|歌舞伎町|西新宿|東新宿|代々木|大久保|御苑|靖国通り"
# Mapped as shops but a private person and an office, which no general pattern tells from one.
NOT_SIGNS = ("蓬田", "Canadian Solar")
# Where signs crowd the walls: (box, weight)
HOT = [
    ((-20, -700, 330, -395), 3.0),  # Kabukicho
    ((330, -520, 430, -385), 3.5),  # Golden Gai
    ((200, -300, 720, 60), 2.5),  # Shinjuku 3-chome
    ((60, -330, 320, -40), 2.5),  # east exit and Shinjuku-dori
    ((-300, -120, -120, 160), 3.0),  # west exit camera shops
    ((-105, -400, -60, -285), 4.0),  # Omoide Yokocho
]
# Streets whose buildings carry stacks of blade signs up to the roof, and the box they are limited to.
SIGN_STREETS = ("歌舞伎町一番街通り", "歌舞伎町さくら通り", "区役所通り", "セントラルロード")
SIGN_STREETS_BOX = (-20, -700, 330, -395)

# ---- check_world.py

# Straight lines that must be free for their whole length: (label, start, end)
OPEN_LINES = [("station passage", (-138, -141), (88, -141))]
# Places that must be walkable from the default spawn: (label, point)
WALKABLE = [("Ogado west", (-90, -400)), ("Ogado east", (30, -390)), ("south of the deck", (-60, 140))]
