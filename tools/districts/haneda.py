"""Everything that is particular to the way from Otorii past Anamori-inari to the airport's Terminal 3 (tools/haneda.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
import shapely

from area import AREAS as PARTS
from common import GLASS, OFFICE

ID, CODE, NAME, NAME_JA = "haneda", "HN", "Haneda Airport", "羽田空港"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Otorii", "大鳥居", 3620, 15250, 300),
    ("Anamori-inari", "穴守稲荷", 4350, 15480, 400),
    ("Tenkubashi", "天空橋", 4900, 15740, 260),
    ("Tama River", "多摩川", 5400, 16150, 330),
    ("Haneda Airport Terminal 3", "羽田空港 第3ターミナル", 6160, 16080, 420),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("anamori", "Anamori Inari Shrine", "穴守稲荷神社", (4452, 15480), (4466, 15520), 6),
    ("heiwa_torii", "Haneda's Great Torii", "旧穴守稲荷 平和の大鳥居", (4692, 15904), (4705, 15889), 8),
    ("innovation_city", "Haneda Innovation City", "羽田イノベーションシティ", (4985, 15728), (4945, 15768), 30),
    ("terminal3", "Terminal 3 Departures", "第3ターミナル 出発ロビー", (6190, 16040), (6126, 16097), 14),
]

# ---- buildings

# Heights (m) that the data lacks or has wrong.
KNOWN_HEIGHT = {"羽田エアポートガーデン": 48.0}
KNOWN_LOOK = {"第3旅客ターミナル": (GLASS, (190, 200, 206))}
# Terminal 3, one footprint 42 m high for its halls and the piers before them. The deck that one stands on is half as high
# as the real one, and so are the piers, over which one sees the aircraft.
PLATEAU_CLAMP = [((6206.6, 16061.6), 6.5, [
    (shapely.Polygon([(5840.7, 15787.9), (6350.7, 16671.2), (6482.4, 16595.2), (5972.4, 15711.9)]), 21.0)])]

# The blocks of Haneda Innovation City, which the data has as flats: (point, radius, area below, style, tint).
REPAINT = [
    ((4949.0, 15718.0), 5.0, 12000, OFFICE, (222, 222, 216)),
    ((4954.0, 15629.0), 5.0, 12000, GLASS, (150, 172, 184)),
    ((5019.0, 15733.0), 5.0, 12000, OFFICE, (206, 196, 180)),
]

# ---- ground

# What the map calls these is empty lots, which grass has grown over.
WASTE_GROUND = ("construction", "brownfield")

# ---- shop signs

PLACE_WORDS = "羽田|大鳥居|穴守稲荷|天空橋|羽田空港|東糀谷|萩中|大田|糀谷"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate",)
SIGNS = 500
HOT = [((3500, 15150, 3750, 15400), 2.5), ((4100, 15400, 4550, 15650), 2.5)]

# ---- the walk (tools/haneda.py): the LANDMARKS it passes, in order

FROM = [(2662, 15060), (2729.8, 15127.8), (2735.2, 15127.2), (2750.8, 15136.2), (2764.8, 15151.8), (2764.2, 15169.8),
        (2779.8, 15174.2), (3110.2, 15207.2), (3416, 15246)]
ROUTE = ("anamori", "heiwa_torii", "innovation_city", "kk16", "terminal3")
WAY = ("Kojiya → Haneda Airport", "Walking distance from Kojiya", "kojiya")
