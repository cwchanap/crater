"""Everything that is particular to the way from Shinagawa along the old Tokaido to Suzugamori (tools/haneda.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS
from districts import shinagawa

ID, CODE, NAME, NAME_JA = "tokaido", "OT", "Old Tokaido", "旧東海道"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Takanawa", "高輪", 3260, 6750, 300),
    ("Kita-Shinagawa", "北品川", 3600, 7700, 420),
    ("Shimbamba", "新馬場", 3780, 8250, 330),
    ("Aomono-yokocho", "青物横丁", 3920, 8900, 360),
    ("Samezu", "鮫洲", 3760, 9550, 360),
    ("Tachiaigawa", "立会川", 3480, 10150, 330),
    ("Suzugamori", "鈴ヶ森", 3230, 10900, 420),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("yatsuyama", "Yatsuyama Bridge", "八ツ山橋", (3463, 7230), (3500, 7284), 12),
    ("kita_shinagawa", "Old Tokaido at Shinagawa-juku", "旧東海道 品川宿", (3767, 7778), (3739, 7748), 12),
    ("shinagawa_shrine", "Shinagawa Shrine", "品川神社", (3613, 7950), (3640, 7951), 9),
    ("ebara_bridge", "Ebara Shrine and its Red Bridge", "荏原神社 鎮守橋", (3921, 8110), (3927, 8152), 9),
    ("honsenji", "Honsenji's Great Jizo", "品川寺 江戸六地蔵", (3939, 8932), (3949, 8935), 6),
    ("ryoma", "Statue of Sakamoto Ryoma", "坂本龍馬像", (3491, 10224), (3483, 10224), 4),
    ("suzugamori", "Suzugamori", "鈴ヶ森刑場跡", (3255, 10879), (3245, 10882), 6),
]

# ---- buildings

# the hotels and towers beside Shinagawa Station, which stand on both sides of the seam to its district
KNOWN_HEIGHT = shinagawa.KNOWN_HEIGHT
PLATEAU_CLAMP = [clamp for clamp in shinagawa.PLATEAU_CLAMP if 3168.0 < clamp[0][0] < 3668.0]

# ---- ground

# the canals of Shinagawa go on beside the old Tokaido
WATERS = shinagawa.WATERS

# ---- streets

# The old highway has the traffic of a bigger street, but it is as narrow as it ever was: the class to draw it as.
NARROW_STREETS = {"旧東海道": "unclassified"}

# ---- shop signs

PLACE_WORDS = "品川|北品川|南品川|東品川|高輪|新馬場|青物横丁|鮫洲|立会川|東大井|南大井|大森海岸|勝島|大井町"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用",)
SIGNS = 1100
HOT = [((3480, 7480, 4060, 8950), 2.0), ((3420, 10000, 3560, 10300), 2.5)]
SIGN_STREETS = [(("旧東海道", "立会川駅前商店街"), (3418, 7450, 4168, 10700))]

# ---- the walk (tools/haneda.py): the LANDMARKS it passes, in order, from the first station, and points that keep it on
# the old Tokaido between them

FROM: list = []
ROUTE = ("yatsuyama", (3498, 7365), "kita_shinagawa", "shinagawa_shrine", "ebara_bridge", (3966, 8200), (3947, 8600), "honsenji",
         (3938, 9200), (3795, 9600), (3662, 10000), "ryoma", (3509, 10400), (3312, 10800), "suzugamori")
# the street whose middle is as good to walk on as a pavement
WALK_ALONG = ("旧東海道",)
WAY = ("Shinagawa → Suzugamori", "Walking distance from Shinagawa", "kk01")
