"""Everything that is particular to Shinjuku.

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
import shapely

from common import APARTMENT, GLASS, HOUSE, OFFICE, PLAIN

ID, CODE, NAME, NAME_JA = "shinjuku", "SJ", "Shinjuku", "新宿"
BOX = (-1130.0, -1000.0, 860.0, 800.0)

# ---- names on the map

# Local sights and station entrances take precedence over the surrounding census neighbourhood.
AREAS = [
    ("Kabukicho Ichibangai", "歌舞伎町一番街", 48, -428, 40),
    ("Golden Gai", "ゴールデン街", 377, -443, 55), ("Omoide Yokocho", "思い出横丁", -86, -337, 43),
    ("Hanazono Shrine", "花園神社", 440, -399, 46), ("Seibu-Shinjuku Station", "西武新宿駅", -36, -449, 28),
    ("Shinjuku East Exit", "新宿駅東口", 98, -134, 78), ("Shinjuku West Exit", "新宿駅西口", -103, -139, 70),
    ("Shinjuku South Exit", "新宿駅南口", -9, 73, 53), ("JR Shinjuku Station", "JR新宿駅", -5, -40, 106),
    ("Yoyogi Station", "代々木駅", 154, 768, 70), ("Minami-Shinjuku Station", "南新宿駅", -149, 698, 40),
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
    ("cocoon", "Mode Gakuen Cocoon Tower", "モード学園コクーンタワー", (-322, -177), (-474, -94.7), 204),
    ("tocho", "Tokyo Metropolitan Government Building", "東京都庁", (-795, 55), (-969.8, 87.0), 243),
    ("chuo_park", "Shinjuku Central Park", "新宿中央公園", (-975, 75), (-935, 45), 12),
    ("docomo", "NTT Docomo Yoyogi Building", "NTTドコモ代々木ビル", (237, 622), (372, 252), 272),
    ("yoyogi_station", "Yoyogi Station", "代々木駅", (147, 779), (139, 799), 8),
    ("gyoen", "Shinjuku Gyoen, Shinjuku Gate", "新宿御苑 新宿門", (757.2, 188), (754.7, 194.7), 6),
    ("west_exit", "Shinjuku Station West Exit", "新宿駅西口", (-94.6, -144.3), (-109.1, -142), 7),
    ("south_gate", "Shinjuku Station South Gate", "新宿駅南改札", (-15.5, 67.3), (-12.8, 77.8), 7),
    ("seibu_shinjuku", "Seibu-Shinjuku Station", "西武新宿駅", (-34.6, -435.8), (-32.8, -425.6), 7),
    ("toho", "Shinjuku Toho Building", "新宿東宝ビル", (137.1, -593.7), (98.6, -458.2), 136),
    ("park_tower", "Shinjuku Park Tower", "新宿パークタワー", (-860.4, 537.2), (-740, 513.8), 227),
    ("sumitomo", "Shinjuku Sumitomo Building", "新宿住友ビル", (-711.4, -143.5), (-566.4, -65.6), 210),
]

# Radians to look beside the signs, keeping the player clear of the lettering in third person.
VIEW_OFFSET = {"west_exit": 0.2, "south_gate": 0.24, "seibu_shinjuku": 0.22}

# Spawns below ground: (id, English, Japanese, where to stand, what to look at along the hall).
STATION_LANDMARKS = [
    ("free_passage", "East-West Free Passage", "東西自由通路", (-20.0, -148.0), (20.0, -155.0)),
    ("metro_promenade", "Metro Promenade", "メトロプロムナード", (2.0, -243.0), (40.0, -247.0)),
    ("subnade", "Shinjuku Subnade", "新宿サブナード", (96.0, -403.0), (135.0, -393.0)),
]

# ---- things modelled by hand

# The Ichibangai arch spans `street` where it crosses the line `cut`, near x = `near_x`.
GATE = {"street": "歌舞伎町一番街通り", "cut": ((-60, -428), (140, -428)), "near_x": 46.0, "sign": "歌舞伎町一番街"}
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
# PLATEAU footprints that LOD1 extrudes too high, a podium up to the top of what stands on it: (point inside, the
# height of the rest, towers on it). A tower is (outline, height); the outline is a polygon, or a point for the
# smallest mapped building around it.
PLATEAU_CLAMP = [((64.0, 170.0), 26.0, [])]  # Busta Shinjuku terminal, extruded to the height of the tower beside it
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
# Named buildings whose height (m) the data lacks or has wrong. One that PLATEAU does not know is added from the map.
KNOWN_HEIGHT = {
    "新宿オカダヤTFビル": 60.0,
    "ハナミチ東京 歌舞伎町": 15.5,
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
CONCOURSE = (-130.0, -270.0, 110.0, 230.0)

# ---- JR's concourses under the tracks (monuments_shinjuku.py)

# The passages behind the gates, read off the mapped footways: (centreline, width). The real floors are B1 in the north
# and 2F in the south; the game has them all at street level, under the deck. What of the deck's ground is neither one
# of these, nor a street, is solid.
JR_PASSAGES = [
    ([(-58, -115), (31, -122)], 14.0),  # north concourse
    ([(-45, -122), (-44, -86), (-43, -50)], 8.0),  # from it down to the central passage
    # the central passage, two arms, joined at their west ends
    ([(-55, -43), (2, -66), (41, -72)], 10.0),
    ([(-63, -21), (-49, -25), (0, -43), (36, -52)], 10.0),  # this one from Central West Gate
    ([(-55, -43), (-50, -24)], 8.0),
    ([(30, -121), (33, -83), (40, -76), (38, -20), (43, 5)], 9.0),  # the east side, north to south
    # the passage under platforms 7/8 on the way to 5/6; the real one has no way up to the south concourse
    ([(22, -45), (18, -25), (21, 10)], 7.0), ([(21, 10), (24.3, 52)], 10.0),
    ([(-33, 66), (-18, 63), (47, 46), (68, 42), (77, 40.3)], 11.0),  # south concourse, from the Odakyu gate to Southeast Gate
    # south of Koshu-kaido: the passage along it, the way down to New South Gate, and out to the west past it
    ([(-11, 143.2), (27, 140), (84, 130), (98, 127.6)], 9.0),
    ([(28, 140), (31, 174), (36, 212)], 8.0),
    ([(31, 162), (57, 157)], 7.0),  # to platforms 5 and 6
    ([(36, 206), (-18, 211.1)], 8.0),
    ([(-50.7, 26), (-36.4, 94.5)], 6.0),  # the lane from Central West Gate down to Koshu-kaido, beside the Odakyu building
    ([(-60, -266.2), (0, -267.6), (12, -263), (24, -256)], 6.0),  # the public underpass, Tsunohazu Chikado
]
# Where it widens, for a gate or a stair: boxes.
JR_HALLS = [
    (-46.0, -133.0, -17.0, -120.0),  # inside West Gate
    (22.0, -133.0, 36.0, -120.0),  # inside East Gate
    (38.0, -80.2, 58.0, -72.3),  # Central East Gate, beside Lumine Est
    (-32.0, 62.0, -3.0, 92.0),  # before South Gate, open to Koshu-kaido
    (21.0, 111.0, 29.0, 140.0),  # Koshu-kaido Gate, from the pavement
    (43.0, -70.5, 50.5, -57.3),  # the stair to platforms 1 and 2
    (71.6, 29.0, 78.0, 45.0),  # outside Southeast Gate, to the street
    # round the stairs that come up from the gates below ground: JR_LINKS
    (28.0, -127.0, 37.6, -113.0), (36.0, -84.0, 43.4, -74.0),
]
# Rows of ticket gates: (name, English name, one end, the other, the way (x, z) into the ticketed side).
JR_GATES = [
    ("西改札", "West Gate", (-46.0, -128.5), (-17.0, -128.5), (0, 1)),
    ("東改札", "East Gate", (22.0, -128.5), (36.0, -128.5), (0, 1)),
    ("中央東改札", "Central E. Gate", (47.0, -80.2), (47.0, -72.3), (-1, 0)),
    ("中央西改札", "Central W. Gate", (-58.3, -27.4), (-55.6, -18.0), (1, -0.29)),
    ("南改札", "South Gate", (-3.0, 64.4), (-28.0, 70.2), (0.23, -1)),
    ("小田急線のりかえ口", "Odakyu Transfer", (-30.6, 60.2), (-28.7, 68.4), (1, -0.23)),
    ("東南改札", "Southeast Gate", (69.4, 36.3), (71.4, 46.8), (-1, 0.19)),
    ("甲州街道改札", "Koshu-kaido Gate", (21.0, 127.0), (29.0, 127.0), (0, 1)),
    ("ミライナタワー改札", "Miraina Tower", (90.6, 124.4), (92.2, 133.0), (-1, 0.17)),
    ("新南改札", "New South Gate", (26.8, 171.2), (34.8, 170.8), (0, -1)),
]
# Stairs up to the platforms, from the mapped flights that start at a passage: (the two platforms, the foot (x, z), the
# way (x, z) up, width). The platforms run north and south, from 15/16 in the west to 1/2 in the east, and a flight comes
# up in the middle between the tracks on either side.
JR_STAIRS = [
    # off the north concourse
    ((15, 16), (-52.8, -108.5), (0, 1), 3.2), ((13, 14), (-37.0, -109.8), (0, 1), 3.2),
    ((11, 12), (-21.5, -110.9), (0.06, 1), 3.2), ((9, 10), (-6.2, -112.2), (0.08, 1), 3.2),
    ((7, 8), (9.7, -113.5), (0.12, 1), 4.4),
    # off the two arms of the central passage
    ((15, 16), (-52.0, -49.0), (0, -1), 3.2), ((13, 14), (-34.0, -56.3), (0, -1), 3.2),
    ((7, 8), (14.2, -72.4), (-0.1, -1), 3.2), ((1, 2), (46.6, -57.4), (0.19, 1), 3.2),
    ((15, 16), (-48.5, -20.4), (0, 1), 3.2), ((13, 14), (-31.0, -26.8), (0, 1), 3.2),
    ((11, 12), (-15.6, -32.5), (0.07, 1), 3.2), ((9, 10), (0.0, -38.5), (0.08, 1), 3.2),
    ((3, 4), (43.0, 4.0), (0.14, 1), 3.2),  # at the end of the east side
    # off the south concourse
    ((13, 14), (-23.0, 58.2), (0, -1), 3.2), ((11, 12), (-8.0, 55.1), (-0.11, -1), 3.2),
    ((9, 10), (6.7, 51.4), (-0.08, -1), 3.2), ((7, 8), (24.1, 44.8), (-0.08, -1), 3.2),
    ((3, 4), (51.0, 50.3), (0.2, 1), 3.2), ((1, 2), (66.4, 47.7), (0.2, 1), 3.0),
    # south of Koshu-kaido
    ((11, 12), (6.6, 137.4), (-0.21, -1), 2.6), ((9, 10), (18.9, 136.4), (-0.2, -1), 2.8),
    ((7, 8), (34.3, 134.9), (-0.16, -1), 3.0),
    ((5, 6), (55.0, 161.3), (0.19, 1), 3.2), ((3, 4), (68.7, 137.3), (0.2, 1), 3.2),
    ((1, 2), (85.7, 134.4), (0.2, 1), 3.0),
]
# Platform: (line and direction, the same in English, the line's colour).
CHUO, SAIKYO, SHONAN, YAMANOTE, SOBU, EXPRESS = (
    (241, 90, 34), (0, 172, 154), (226, 31, 38), (154, 205, 50), (255, 212, 0), (168, 32, 48))
JR_PLATFORMS = {
    1: ("埼京線 渋谷・大崎", "for Shibuya", SAIKYO), 2: ("湘南新宿 渋谷方面", "for Osaki", SHONAN),
    3: ("埼京線 池袋・大宮", "for Ikebukuro", SAIKYO), 4: ("湘南新宿 大宮方面", "for Omiya", SHONAN),
    5: ("成田エクスプレス", "Narita Express", EXPRESS), 6: ("特急列車", "Limited Express", EXPRESS),
    7: ("中央線 東京方面", "for Tokyo", CHUO), 8: ("中央線 東京方面", "for Tokyo", CHUO),
    9: ("特急あずさ 松本", "Azusa", CHUO), 10: ("特急かいじ 甲府", "Kaiji", CHUO),
    11: ("中央線 立川方面", "for Tachikawa", CHUO), 12: ("中央線 高尾方面", "for Takao", CHUO),
    13: ("総武線 代々木・千葉", "for Chiba", SOBU), 14: ("山手線 渋谷・品川", "for Shibuya", YAMANOTE),
    # the game's Yamanote Line ends at platform 15
    15: ("山手線 降車専用", "Arrivals only", YAMANOTE), 16: ("総武線 中野・三鷹", "for Mitaka", SOBU),
}
# Where the real toilets are, or near it: the wall next to each has one.
JR_TOILETS = [(21.0, -114.0), (-49.0, -92.0), (26.0, 15.0), (0.5, 138.0)]
# Boards hung across the passages: where, the way (x, z) the passage runs there, and what is ahead going that way and
# coming back, each as (exits, platforms).
JR_WAYS = [
    ((-30.0, -116.9), (1, -0.08), ("東口 East Exit ↑", "7-10番線 ↑"), ("西改札 West →", "15・16番線 ↑")),
    ((3.0, -119.5), (1, -0.08), ("東改札 East ←", "中央通路 →"), ("西改札 West ↑", "9-16番線 ↑")),
    ((-44.0, -92.0), (0, 1), ("中央通路 Central", "1-4・7-16番線 ↑"), ("西改札 West ↑", "北通路 North ↑")),
    ((-22.0, -57.0), (1, -0.4), ("中央東口 East ↑", "1-4・7・8番線 ↑"), ("小田急線 京王線 ↑", "13-16番線 ↑")),
    ((-12.0, -39.0), (1, -0.37), ("中央東口 East ↑", "1-4・7-10番線 ↑"), ("中央西改札 West ↑", "11-16番線 ↑")),
    ((31.7, -103.0), (0.07, 1), ("中央東口 East ←", "1-4番線 ↑"), ("東改札 East ↑", "北通路 North ←")),
    ((38.9, -52.0), (-0.03, 1), ("南口 South →", "3・4番線 ↑"), ("中央東口 East →", "1・2番線 →")),
    ((18.6, -18.0), (0.1, 1), ("南口 South ↑", "1-4・7-16番線 ↑"), ("中央通路 Central", "9-16番線 ↑")),
    ((23.0, 22.0), (0.07, 1), ("南口 東南口 ↑", "1-4・7-16番線 ↑"), ("中央通路 ↑", "中央東口 East ↑")),
    ((0.0, 58.3), (1, -0.26), ("東南口 SE ↑", "1-4・7-10番線 ↑"), ("南口 South ←", "11-16番線 ↑")),
    ((37.0, 48.6), (1, -0.26), ("東南口 SE ↑", "1-4番線 ↑"), ("南口 South ↑", "7-16番線 ↑")),
    ((11.0, 141.3), (1, -0.08), ("甲州街道 Koshu ←", "1-8番線 ↑"), ("ホーム Platforms", "11・12番線 ↑")),
    ((52.0, 135.6), (1, -0.17), ("ミライナタワー ↑", "1-4番線 ↑"), ("甲州街道 Koshu →", "5-16番線 ↑")),
    ((28.6, 146.5), (0.09, 1), ("新南口 South ↑", "5・6番線 ←"), ("甲州街道 Koshu ↑", "1-4・7-16番線 ↑")),
]
# Departure boards: (x, z) and the way (x, z) its front looks; the other side shows the same.
JR_DEPARTURES = [((-14.0, -118.1), (-1, 0.08)), ((-31.0, -52.6), (-1, 0.4)), ((17.0, 53.9), (-1, 0.26)),
                 ((42.0, 137.4), (-1, 0.17))]
# Lines the people in the concourses follow; one that crosses a row of gates goes through its nearest lane.
JR_WALKS = [
    [(-54.0, -115.5), (-20.0, -117.5), (27.0, -121.0)],
    [(-50.0, -119.5), (-10.0, -122.5), (26.0, -125.5)],
    [(-33.0, -148.0), (-31.0, -122.0), (-42.0, -116.0), (-44.0, -86.0), (-43.0, -52.0), (-30.0, -53.0), (2.0, -66.0),
     (38.0, -71.5)],
    [(31.0, -147.0), (29.0, -122.0), (32.0, -83.0), (36.0, -76.0), (38.0, -60.0), (37.5, -20.0), (40.0, -1.0)],
    [(56.0, -76.2), (41.0, -75.5), (36.0, -78.0), (32.0, -92.0), (30.0, -118.0)],
    [(-61.0, -21.5), (-50.0, -24.7), (-25.0, -34.0), (0.0, -43.5), (34.0, -52.0)],
    [(34.0, -50.0), (21.0, -44.0), (17.5, -25.0), (18.5, 10.0), (20.0, 30.0), (21.0, 47.0), (33.0, 49.5), (55.0, 44.0),
     (74.5, 40.0), (74.8, 36.0)],
    [(-22.0, 83.0), (-17.0, 63.0), (-5.0, 60.0), (10.0, 55.5), (44.0, 47.0), (58.0, 43.5), (74.0, 41.0), (75.4, 36.0)],
    [(-9.0, 82.0), (-10.0, 63.0), (-20.0, 64.5), (-33.0, 66.0)],
    [(25.0, 111.0), (25.0, 134.0), (30.0, 139.5), (74.0, 131.5), (96.0, 127.9)],
    [(-6.0, 142.8), (24.0, 141.0), (29.5, 152.0), (31.0, 174.0), (35.0, 201.0), (30.0, 206.5), (-16.0, 210.9)],
    [(28.5, 146.0), (31.5, 161.5), (55.0, 157.4)],
    [(-57.0, -266.3), (0.0, -267.6), (12.0, -262.7), (22.0, -256.8)],
]

# ---- the Yamanote Line (railway.py)

# What stands on the name boards towards the tracks of JR's other lines in Shinjuku: the station's number on the line,
# the line's colour, and its next stations to the north and to the south. By the number of the platform.
SAIKYO_BOARD = {"code": "JA11", "color": "#00ac9a", "north": "池袋 Ikebukuro", "south": "渋谷 Shibuya"}
SHONAN_BOARD = {**SAIKYO_BOARD, "code": "JS20", "color": "#e21f26"}
CHUO_BOARD = {"code": "JC05", "color": "#f15a22", "north": "中野 Nakano", "south": "四ツ谷 Yotsuya"}
SOBU_BOARD = {"code": "JB10", "color": "#ffd400", "north": "大久保 Ōkubo", "south": "代々木 Yoyogi"}
JR_BOARDS = {1: SAIKYO_BOARD, 2: SHONAN_BOARD, 3: SAIKYO_BOARD, 4: SHONAN_BOARD, 5: SHONAN_BOARD, 6: SHONAN_BOARD,
             **dict.fromkeys(range(7, 13), CHUO_BOARD), 13: SOBU_BOARD, 16: SOBU_BOARD}

# The islands of Shinjuku by their ref in the map, with a point on those where only other lines stop. JR numbers its
# platforms from the east there.
JR_ISLANDS = {"13;14": None, "15;16": None, "1;2": (80.0, 110.0), "3;4": (60.0, 110.0), "5;6": (80.0, 260.0),
              "7;8": (22.0, 0.0), "9;10": (5.0, 0.0), "11;12": (-10.0, 0.0)}
# Yoyogi's side of the Chuo-Sobu Line. Its platforms are numbered from the west.
YOYOGI_BOARD = {"code": "JB11", "color": "#ffd400", "north": "新宿 Shinjuku", "south": "千駄ヶ谷 Sendagaya"}

# The stations its trains stop at, north to south. A train's middle stops where its track passes "z". "platforms": for
# each track, the number of the platform it stops at and the ref of that outline in the map. "others": the sides of
# platforms where only JR's other lines stop: the ref of the outline, a point on it unless a train of ours stops there
# too, whether the track is on its east side, where the trains go (Japanese, English, the line's colour), and what the
# name boards say.
#
# "halls": the entrances under the deck, but for Shinjuku's, whose concourses are above. "ring" is the ground behind the
# gates and "gates" says which of its sides are rows of them; the others are walls, open where a flight has its foot.
# "flights" up from it are (track or ref of the platform, foot (x, z), way (x, z) up, width, how many escalators if it is
# no stair), "elevators" (track or ref, middle (x, z), way its door faces below, and on the platform). "ways" lead from
# the gates to the street: "open" are the sides without a wall, and over "front" stands the station's "name".
# "solid": from which z to which the ground under the tracks is solid but for all these and the streets.
RAIL_STATIONS = [
    {"id": "shinjuku", "code": "JY17", "name": "Shinjuku", "nameJa": "新宿", "z": -15.0,
     "platforms": {"inner": ("14", "13;14"), "outer": ("15", "15;16")},
     "others": [{"number": str(n), "ref": ref, "at": at, "east": n % 2 == 1, "bound": JR_PLATFORMS[n], "board": JR_BOARDS[n]}
                for ref, at in JR_ISLANDS.items() for n in map(int, ref.split(";")) if n in JR_BOARDS]},
    # from JR's floor map and, for the stairs of its south side, OpenStreetMap's
    {"id": "yoyogi", "code": "JY18", "name": "Yoyogi", "nameJa": "代々木", "z": 670.0,
     "platforms": {"inner": ("2", "2;3"), "outer": ("1", "1")},
     "others": [{"number": "3", "ref": "2;3", "east": True, "bound": ("総武線 新宿・中野方面", "for Shinjuku & Nakano", SOBU),
                 "board": YOYOGI_BOARD},
                {"number": "4", "ref": "4", "at": (160.0, 700.0), "east": False,
                 "bound": ("総武線 千駄ヶ谷・千葉方面", "for Sendagaya & Chiba", SOBU), "board": YOYOGI_BOARD}],
     "halls": [
         # the passage under all the platforms from the North Gate, which is in the building west of them
         {"ring": [(117.2, 656.0), (119.9, 667.3), (127.4, 665.4), (125.0, 655.3), (153.1, 648.5), (152.1, 644.5),
                   (121.4, 651.9)],
          "gates": {0: ("北口", "North Gate")},
          "flights": [("outer", (125.5, 650.9), (-0.204, -0.979), 2.2), ("outer", (126.4, 655.0), (0.212, 0.977), 2.0),
                      ("outer", (125.9, 665.8), (0.235, 0.972), 1.4, 1),
                      ("inner", (138.2, 647.8), (-0.204, -0.979), 2.6, 2), ("inner", (139.0, 651.9), (0.208, 0.978), 2.4),
                      ("4", (150.2, 644.9), (-0.22, -0.976), 1.4, 1), ("4", (151.4, 648.9), (0.212, 0.977), 2.0)],
          "ways": [{"ring": [(117.2, 656.0), (98.4, 660.8), (101.1, 671.8), (119.9, 667.3)], "open": (1, 3), "front": 1,
                    "name": "北口"}]},
         # from the West Gate at the square, under the station's building, to the East Gate's passage under the other lines
         {"ring": [(147.4, 768.8), (156.0, 776.0), (165.0, 770.0), (161.7, 755.1), (179.9, 750.7), (178.0, 742.9),
                   (170.2, 744.8), (170.6, 746.6), (157.4, 749.8), (149.2, 755.3), (145.6, 756.2)],
          "gates": {0: ("西口", "West Gate"), 4: ("東口", "East Gate")},
          "flights": [("outer", (147.4, 755.8), (-0.275, -0.961), 2.2), ("inner", (161.7, 748.7), (-0.267, -0.964), 2.4),
                      ("inner", (163.4, 754.7), (0.329, 0.944), 2.2), ("4", (171.7, 744.5), (-0.251, -0.968), 2.0)],
          "elevators": [("outer", (151.7, 765.3), (-0.235, -0.972), (-0.235, -0.972)),
                        ("inner", (162.9, 751.6), (-0.972, 0.235), (-0.972, 0.235)),
                        ("4", (173.5, 743.4), (0.235, 0.972), (-0.235, -0.972))],
          "ways": [{"ring": [(147.4, 768.8), (156.0, 776.0), (154.3, 781.0), (138.4, 785.5), (135.0, 780.5)],
                    "open": (0, 2, 3), "front": 2, "name": "西口"},
                   {"ring": [(179.9, 750.7), (182.9, 748.9), (205.8, 741.7), (204.6, 737.5), (181.5, 743.1), (178.0, 742.9)],
                    "open": (2, 5), "front": 2, "name": "東口"}]},
     ],
     "solid": (515.0, 808.0)},
]

# ---- the underground station (station.py)

# Stairs that reach the street, by the top of their last flight (x, z), with the Japanese and English name over the
# entrance. An exit comes up on open pavement, or inside Lumine Est where STATION_CUTS opens a way out.
SUBNADE = ("新宿サブナード", "Shinjuku Subnade")
SUBWAY = ("地下鉄 新宿駅", "Subway Shinjuku Station")
STATION_EXITS = [
    # Metro Promenade, up to Shinjuku-dori
    ((87.2, -238.5), SUBWAY), ((155.0, -256.5), SUBWAY), ((-143.1, -245.5), SUBWAY),
    # Subnade, up to Yasukuni-dori and the streets beside it
    ((-2.0, -381.0), SUBNADE), ((24.0, -394.0), SUBNADE), ((29.4, -428.0), SUBNADE),
    ((57.4, -386.6), SUBNADE), ((65.7, -417.8), SUBNADE), ((94.3, -377.0), SUBNADE),
    ((106.4, -406.7), SUBNADE), ((152.0, -394.7), SUBNADE), ((155.4, -283.3), SUBNADE),
    ((167.2, -280.3), SUBNADE), ((173.0, -355.0), SUBNADE), ((178.5, -330.7), SUBNADE),
    ((180.8, -385.8), SUBNADE), ((184.2, -315.0), SUBNADE), ((217.5, -342.7), SUBNADE),
    ((226.7, -372.8), SUBNADE), ((232.6, -336.4), SUBNADE), ((247.3, -365.0), SUBNADE),
    # north and west
    ((-34.9, -435.7), ("西武新宿駅", "Seibu-Shinjuku Station")),
    ((-111.1, -364.4), ("大江戸線 新宿西口駅", "Oedo Line Shinjuku-nishiguchi")),
    # the station's east side
    ((60.0, -153.0), ("JR 新宿駅 東口", "JR Shinjuku East Exit")),
    ((65.5, -114.1), ("JR 新宿駅 中央東口", "JR Central East Exit")),
    ((108.6, -131.0), ("新宿駅 東口", "Shinjuku Station East Exit")),
]
# Stairs that do not: they would come up inside a building, or the survey stops on a landing below the street. (x, z)
# of the top and the elevation of the floor they start from, where a shutter closes them.
STATION_CLOSED = [
    (146.8, -266.6, 30.1),  # climbs 3 m above the street the other exits give
    (103.3, -186.3, 33.6), (104.7, -164.4, 33.6),  # stop 2 m short: the concourse would be under a 1.9 m ceiling
    (52.2, -283.2, 30.0), (48.4, -190.6, 33.6), (73.4, -82.7, 33.6), (-17.8, -466.7, 24.1),  # inside buildings
    (-22.9, -528.7, 26.5), (-26.3, -455.3, 24.1), (-88.9, -243.8, 30.7), (-130.0, -465.5, 23.6),
]
# The tops of stairs whose rest the survey leaves out, as the boxes (x, z, x, z) they lie in: made level with the floor beside
# them. Down to the Marunouchi Line's platform, which has its stairs a little further on (PROMENADE in marunouchi.py).
STATION_LEVELLED = [(59.8, -253.9, 63.1, -251.5)]
# Thin walls the survey draws across the foot of two Subnade stairs, shutters as far as one can tell: left out, so
# that the stairs are open.
STATION_OPEN = [(72.75, -383.4), (81.95, -380.9)]
# What is made up where the survey ends. A stair up to the street, by its foot, the way (x, z) up, its width and the name
# over the entrance; "floor" is the plan of the floor laid between it and the surveyed one, if any, "sign" the board over the foot.
UP_TO_JR = ("のりば 1〜16番線", "Platforms 1–16", "jr")
STATION_STAIRS = [
    # out of the west end of the free passage: the real way leads to the west exit plaza
    {"foot": (-81.5, -146.2), "heading": (-0.99, 0.14), "width": 6.0,
     "name": ("新宿駅 西口", "Shinjuku Station West Exit")},
    # from behind JR's gates below ground up to its concourses, which the game has at street level
    {"foot": (-55.4, -125.7), "heading": (0, 1), "width": 4.0, "sign": UP_TO_JR,
     "floor": [(-49.2, -133.0), (-21.3, -136.5), (-21.3, -125.7), (-57.4, -125.7), (-57.4, -130.6), (-49.2, -130.6)],
     "name": ("西口・地下鉄 B1", "West Exit & Subways")},
    {"foot": (34.8, -127.6), "heading": (0, 1), "width": 4.0, "sign": UP_TO_JR,
     "floor": [(23.8, -138.1), (35.3, -139.6), (36.8, -139.0), (36.8, -127.6), (23.8, -127.6)],
     "name": ("東口・地下鉄 B1", "East Exit & Subways")},
    {"foot": (40.3, -88.0), "heading": (0, 1), "width": 4.0, "sign": UP_TO_JR,
     "floor": [(38.3, -94.6), (44.3, -94.6), (46.2, -77.7), (42.3, -77.7), (42.3, -88.0), (38.3, -88.0)],
     "name": ("中央東口 B1", "Central East Exit")},
]
# Ground floors cut through, like PASSAGE, for the ways out of Lumine Est and of Southeast Gate.
STATION_CUTS = [shapely.box(50.0, -157.5, 63.0, -150.5), shapely.box(62.0, -118.5, 80.0, -111.0),
                shapely.box(71.8, 30.0, 78.0, 45.0)]
# Openings with a row of ticket gates, where the passage meets JR's ticketed area: (name, English name, the way (x, z)
# into it, the ends of each opening between the pillars). All other openings are shutters.
STATION_GATES = [
    ("西改札", "West Gate", (0.12, 0.99),
     [((-49.2, -133.0), (-43.5, -133.8)), ((-43.4, -133.8), (-40.7, -134.1)), ((-39.9, -134.2), (-34.5, -134.9)),
      ((-33.3, -135.0), (-26.6, -135.9)), ((-25.8, -136.0), (-21.3, -136.5))]),
    ("東改札", "East Gate", (0.12, 0.99), [((23.8, -138.1), (35.3, -139.6))]),
    ("中央東改札", "Central E. Gate", (-0.99, 0.11), [((44.3, -94.5), (45.2, -86.7)), ((45.6, -83.4), (46.2, -77.7))]),
]
# the place plate: (English, Japanese, level, plan box); the first that holds a point names it
STATION_AREAS = [
    ("JR West Gate", "JR 西改札", "B1", (-58.0, -133.0, -21.0, -112.0)),
    ("JR East Gate", "JR 東改札", "B1", (23.0, -138.0, 37.0, -117.0)),
    ("JR Central East Gate", "JR 中央東改札", "B1", (38.0, -95.0, 44.5, -77.0)),
    ("East-West Free Passage", "東西自由通路", "B1", (-98.0, -183.0, 40.0, -126.0)),
    ("Shinjuku Station East Exit", "新宿駅 東口", "B1", (40.0, -183.0, 115.0, -126.0)),
    ("Central East Passage", "中央東口", "B1", (25.0, -126.0, 115.0, -75.0)),
    ("Metro Promenade", "メトロプロムナード", "B1", (-240.0, -283.0, 180.0, -183.0)),
    ("Shinjuku Subnade", "新宿サブナード", "B1", (-12.0, -470.0, 290.0, -270.0)),
    ("Seibu-Shinjuku Passage", "西武新宿駅連絡通路", "B1", (-90.0, -560.0, 0.0, -283.0)),
    ("Shinjuku-nishiguchi Passage", "新宿西口駅連絡通路", "B1", (-240.0, -550.0, -90.0, -283.0)),
]

# Where the signs send people: Japanese, English, the board's style, and the spots that count as being there.
STATION_PLACES = {
    "east": ("東口", "East Exit", "exit", [(60.0, -154.0), (108.6, -132.0)]),
    "central_east": ("中央東口", "Central East Exit", "exit", [(65.5, -114.5)]),
    "west": ("西口", "West Exit", "exit", [(-82.0, -146.3)]),
    "passage": ("東西自由通路", "East-West Passage", "jr", [(-20.0, -148.0), (15.0, -153.0)]),
    "jr": ("JR線", "JR Lines", "jr", [(-38.0, -143.0), (34.0, -139.5), (48.0, -87.0)]),
    "platforms": ("のりば 1〜16番線", "Platforms 1–16", "jr", [(-55.4, -124.0), (34.8, -126.0), (40.3, -86.5)]),
    "odakyu": ("小田急線", "Odakyu Line", "jr", [(-82.0, -146.3)]),
    "marunouchi": ("丸ノ内線", "Marunouchi Line", "metro", [(-69.5, -240.4), (62.5, -252.3)]),
    "oedo": ("大江戸線", "Oedo Line", "metro", [(-111.0, -362.0), (-116.0, -385.0)]),
    "subnade": ("新宿サブナード", "Subnade", "subnade", [(80.0, -397.0), (193.0, -362.0)]),
    "kabukicho": ("歌舞伎町", "Kabukicho", "subnade", [(29.4, -428.0), (65.7, -417.8), (106.4, -406.7), (152.0, -394.7)]),
    "seibu": ("西武新宿駅", "Seibu-Shinjuku Station", "subnade", [(-34.9, -436.5)]),
}
# Where signs hang: (x, z) in the middle of a hall, the direction (x, z) the hall runs, and what they point to, the
# most wanted first. The arrows follow from the way there.
STATION_SIGNS = [
    # the free passage
    ((-57.0, -144.0), (1.0, -0.17), ["west", "odakyu", "east", "jr"]),
    ((-30.0, -151.0), (1.0, -0.17), ["jr", "west", "east", "marunouchi"]),
    ((3.0, -154.0), (1.0, -0.17), ["east", "west", "central_east", "marunouchi"]),
    ((28.0, -157.0), (1.0, -0.17), ["east", "central_east", "jr", "west"]),
    # behind JR's gates
    ((-35.0, -130.5), (1.0, 0.0), ["platforms", "passage"]),
    ((30.0, -133.0), (0.0, 1.0), ["platforms", "passage", "east"]),
    ((43.6, -87.3), (-0.99, 0.11), ["platforms", "passage"]),
    ((43.8, -82.0), (-0.99, 0.11), ["platforms"]),
    # the east concourse
    ((49.0, -169.0), (0.1, 1.0), ["east", "central_east", "marunouchi", "west"]),
    ((50.0, -141.0), (0.1, 1.0), ["central_east", "west", "jr", "marunouchi"]),
    ((55.0, -112.0), (0.1, 1.0), ["central_east", "east", "jr", "west"]),
    ((52.0, -93.0), (0.1, 1.0), ["jr", "central_east", "passage"]),
    ((80.0, -171.0), (1.0, -0.1), ["east", "west", "marunouchi"]),
    ((90.0, -114.0), (1.0, -0.1), ["central_east", "east", "west"]),
    ((48.0, -201.0), (0.1, 1.0), ["marunouchi", "east", "passage", "west"]),
    ((51.0, -236.0), (0.1, 1.0), ["marunouchi", "subnade", "east", "west"]),
    # the Metro Promenade and the passages off it
    ((100.0, -252.0), (1.0, 0.1), ["subnade", "marunouchi", "east"]),
    ((5.0, -243.0), (1.0, -0.12), ["marunouchi", "oedo", "east", "subnade"]),
    ((-48.0, -237.0), (1.0, -0.12), ["marunouchi", "oedo", "east"]),
    ((-115.0, -243.0), (1.0, 0.0), ["oedo", "marunouchi", "east"]),
    ((-111.0, -290.0), (0.12, 1.0), ["oedo", "marunouchi", "east"]),
    ((-114.0, -370.0), (0.12, 1.0), ["oedo", "marunouchi"]),
    ((-169.0, -246.0), (1.0, 0.3), ["marunouchi", "east"]),
    # up to Yasukuni-dori and the Subnade
    ((160.0, -277.0), (0.45, -0.9), ["subnade", "kabukicho", "marunouchi", "east"]),
    ((182.0, -323.0), (0.45, -0.9), ["subnade", "kabukicho", "seibu", "marunouchi"]),
    ((196.0, -364.0), (0.96, 0.27), ["kabukicho", "seibu", "marunouchi"]),
    ((141.0, -385.0), (0.96, 0.27), ["kabukicho", "seibu", "marunouchi"]),
    ((81.0, -399.0), (0.96, 0.27), ["kabukicho", "seibu", "marunouchi", "east"]),
    ((41.0, -416.5), (0.96, 0.27), ["seibu", "kabukicho", "marunouchi"]),
    ((1.0, -418.0), (0.96, 0.27), ["seibu", "kabukicho", "marunouchi"]),
    ((-6.0, -470.0), (0.2, 1.0), ["kabukicho", "seibu", "marunouchi"]),
    ((232.0, -363.0), (0.95, 0.31), ["kabukicho", "marunouchi", "seibu"]),
]
# Lines the pedestrians underground follow: waypoints, joined by the way a walker would take.
STATION_WALKS = [
    [(-70.0, -146.0), (-20.0, -148.0), (20.0, -155.0), (49.0, -167.0)],
    [(-60.0, -140.0), (-20.0, -144.0), (30.0, -150.0), (52.0, -140.0), (55.0, -112.0), (52.0, -84.0)],
    [(-55.0, -148.0), (0.0, -158.0), (40.0, -164.0), (49.0, -183.0), (48.0, -205.0), (50.0, -240.0)],
    [(103.0, -172.0), (75.0, -171.0), (52.0, -166.0), (52.0, -125.0), (75.0, -112.0), (108.0, -116.0)],
    [(-165.0, -246.0), (-115.0, -243.0), (-60.0, -236.0), (0.0, -243.0), (50.0, -250.0), (100.0, -252.0),
     (150.0, -240.0)],
    [(-111.0, -255.0), (-111.0, -300.0), (-113.0, -355.0), (-118.0, -385.0)],
    [(52.0, -248.0), (100.0, -250.0), (150.0, -256.0), (160.0, -277.0), (182.0, -323.0), (195.0, -360.0)],
    [(259.0, -354.0), (213.0, -370.0), (174.0, -382.0), (135.0, -393.0), (96.0, -403.0), (73.0, -408.0),
     (19.0, -423.0), (1.0, -427.0)],
    [(255.0, -339.0), (213.0, -352.0), (174.0, -364.0), (135.0, -374.0), (96.0, -385.0), (69.0, -393.0),
     (19.0, -406.0), (1.0, -411.0)],
    [(-20.0, -520.0), (-5.0, -470.0), (3.0, -425.0), (-23.0, -436.6)],
    [(-200.0, -200.0), (-181.0, -203.5), (-167.0, -205.0), (-168.0, -246.0)],
    [(55.0, -197.0), (78.0, -198.0), (95.0, -212.0), (100.0, -248.0)],
    # through JR's gates
    [(-45.0, -148.0), (-37.0, -137.0), (-40.0, -129.0), (-55.4, -127.5), (-55.4, -116.0)],
    [(20.0, -152.0), (29.0, -141.5), (31.0, -133.0), (34.8, -129.0), (34.8, -120.0)],
    [(53.0, -96.0), (42.0, -91.5), (40.3, -89.5), (40.3, -80.5)],
]

# ---- shop signs

# Words that only say where a branch is, dropped from shop names.
PLACE_WORDS = "新宿|歌舞伎町|西新宿|東新宿|代々木|大久保|御苑|靖国通り"
# Mapped as shops but a private person, an office and a street, which no general pattern tells from one.
NOT_SIGNS = ("蓬田", "Canadian Solar", "^新宿通り$")
# shop signs at most, the stacks and boards included, some 330 of them in JR's concourses
SIGNS = 4830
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
SIGN_STREETS = [(("歌舞伎町一番街通り", "歌舞伎町さくら通り", "区役所通り", "セントラルロード"), (-20, -700, 330, -395))]
# Name boards, each on the long wall nearest to `near` that faces that way.
STATION_BOARDS = [{"text": "新宿駅 東口", "near": (62.0, -112.0), "facing": (1.0, 0.0)}]

# ---- the crowd

# Where the signs do not tell how busy it is: (box, 0..1), later boxes win.
BUSY = [
    ((-20, -640, 180, -395), 0.95),  # Kabukicho's main streets
    # the east side: the square before the exit and Shinjuku-dori
    ((60, -190, 150, -80), 0.95),
    ((120, -270, 260, -170), 0.9),
    ((250, -200, 410, -90), 0.85),
    # around the other exits and Yoyogi Station
    ((-230, -150, -90, 80), 0.55),
    ((-70, 120, 90, 270), 0.6),
    ((40, 430, 150, 560), 0.4),
    # JR's concourses, never empty
    ((-58, -132, 46, 62), 0.9),
    ((-32, 58, 0, 88), 0.9),
    ((-10, 121, 84, 215), 0.75),
]

# ---- stores one can walk into (stores.py)

# Shops under a chain's name that are none to walk into from the street: Metro's station kiosks, and a pub filed as one.
NOT_STORES = ("メトロス", "塚田農場")

# ---- check_world.py

# Straight lines that must be free for their whole length: (label, start, end)
OPEN_LINES = [
    ("station passage", (-138, -137), (88, -137)),
    ("JR north concourse", (-50, -117), (24, -122)),
    ("JR east side passage", (32.5, -100), (33, -86)),
    ("JR south concourse", (-24, 64.2), (40, 48.4)),
    ("JR south of Koshu-kaido", (31, 139.4), (60, 134.3)),
]
# Places that must be walkable from the default spawn: (label, point)
WALKABLE = [
    ("Ogado west", (-90, -400)), ("Ogado east", (30, -390)), ("south of the deck", (-60, 140)),
    ("JR north concourse", (-20, -118)), ("JR central passage", (-20, -55)), ("JR south concourse", (20, 52)),
    ("JR New South Gate", (31, 165)),
    ("before JR South Gate", (-15, 78)), ("before JR Central West Gate", (-61, -21.5)),
]
