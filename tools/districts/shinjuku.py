"""Everything that is particular to Shinjuku.

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
import shapely

from common import APARTMENT, GLASS, HOUSE, OFFICE, PLAIN

ID, CODE, NAME, NAME_JA = "shinjuku", "SJ", "Shinjuku", "新宿"
BOX = (-1130.0, -1000.0, 860.0, 800.0)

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
    ("cocoon", "Mode Gakuen Cocoon Tower", "モード学園コクーンタワー", (-322, -177), (-474, -94.7), 204),
    ("tocho", "Tokyo Metropolitan Government Building", "東京都庁", (-795, 55), (-969.8, 87.0), 243),
    ("chuo_park", "Shinjuku Central Park", "新宿中央公園", (-975, 75), (-935, 45), 12),
    ("docomo", "NTT Docomo Yoyogi Building", "NTTドコモ代々木ビル", (237, 622), (372, 252), 272),
    ("gyoen", "Shinjuku Gyoen, Shinjuku Gate", "新宿御苑 新宿門", (757.2, 188), (754.7, 194.7), 6),
]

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
CONCOURSE = (-130.0, -270.0, 90.0, 230.0)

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
# Thin walls the survey draws across the foot of two Subnade stairs, shutters as far as one can tell: left out, so
# that the stairs are open.
STATION_OPEN = [(72.75, -383.4), (81.95, -380.9)]
# The one made-up piece, a stair out of the west end of the free passage (the real way leads to the west exit plaza,
# which the survey does not have): foot, heading (x, z) up the stair, width, and the name over the entrance.
WEST_STAIR = {"foot": (-81.5, -146.2), "heading": (-0.99, 0.14), "width": 6.0,
              "name": ("新宿駅 西口", "Shinjuku Station West Exit")}
# Ground floors cut through, like PASSAGE, for the ways out of Lumine Est.
STATION_CUTS = [shapely.box(50.0, -157.5, 63.0, -150.5), shapely.box(62.0, -118.5, 80.0, -111.0)]
# Openings that are rows of ticket gates, where the passage meets JR's ticketed area; all others are shutters.
STATION_GATES = [shapely.box(-58.0, -145.0, -18.0, -126.0), shapely.box(22.0, -145.0, 46.0, -134.0),
                 shapely.box(40.0, -95.0, 52.0, -70.0)]
# the place plate: (English, Japanese, level, plan box); the first that holds a point names it
STATION_AREAS = [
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
    "odakyu": ("小田急線", "Odakyu Line", "jr", [(-82.0, -146.3)]),
    "marunouchi": ("丸ノ内線", "Marunouchi Line", "metro", [(-40.0, -243.0), (20.0, -249.0)]),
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
]

# ---- shop signs

# Words that only say where a branch is, dropped from shop names.
PLACE_WORDS = "新宿|歌舞伎町|西新宿|東新宿|代々木|大久保|御苑|靖国通り"
# Mapped as shops but a private person, an office and a street, which no general pattern tells from one.
NOT_SIGNS = ("蓬田", "Canadian Solar", "^新宿通り$")
# shop signs at most, the stacks and boards included
SIGNS = 4500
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
]

# ---- convenience stores (stores.py)

# Shops under a chain's name that are none to walk into from the street: Metro's station kiosks, and a pub filed as one.
NOT_STORES = ("メトロス", "塚田農場")

# ---- check_world.py

# Straight lines that must be free for their whole length: (label, start, end)
OPEN_LINES = [("station passage", (-138, -137), (88, -137))]
# Places that must be walkable from the default spawn: (label, point)
WALKABLE = [("Ogado west", (-90, -400)), ("Ogado east", (30, -390)), ("south of the deck", (-60, 140))]
