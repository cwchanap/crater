"""Everything that is particular to the way from Sendagaya past the National Stadium to Yotsuya (tools/chuo_line.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "gaien", "GE", "Jingu Gaien", "神宮外苑"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Sendagaya", "千駄ヶ谷", 960, 1100, 200),
    ("Jingu Gaien", "神宮外苑", 1420, 1250, 300),
    ("Shinanomachi", "信濃町", 1800, 1080, 250),
    ("Minami-motomachi", "南元町", 2180, 980, 200),
    ("Moto-Akasaka", "元赤坂", 2560, 950, 230),
    ("Wakaba", "若葉", 2440, 620, 170),
    ("Yotsuya", "四谷", 2745, 490, 240),
    ("Honshiocho", "四谷本塩町", 2700, 60, 200),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("metro_gym", "Tokyo Metropolitan Gymnasium", "東京体育館", (1087, 1135), (1000, 1060), 24),
    ("stadium", "Japan National Stadium", "国立競技場", (1270, 1300), (1160, 1105), 47),
    ("picture_gallery", "Meiji Memorial Picture Gallery", "聖徳記念絵画館", (1548, 1249), (1548, 1330), 32),
    ("akasaka_palace", "Akasaka Palace", "迎賓館赤坂離宮", (2555, 1050), (2530, 860), 23),
    ("st_ignatius", "St. Ignatius Church", "聖イグナチオ教会", (2781, 538), (2745, 500), 20),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {}

# ---- shop signs

PLACE_WORDS = "千駄ヶ谷|千駄ケ谷|神宮前|神宮外苑|外苑|信濃町|南元町|元赤坂|若葉|四谷|四ツ谷|四ッ谷|本塩町|麹町|新宿|港区|左門町"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate",)
SIGNS = 700
HOT = [((880, 1040, 1080, 1250), 2.0), ((2480, 330, 2700, 560), 3.0)]
SIGN_STREETS = [(("新宿通り", "しんみち通り"), (2360, 220, 2860, 720))]

# ---- the walk (tools/chuo_line.py): the LANDMARKS it passes, in order

# from Yoyogi Station through the western city's streets
FROM = [(139, 799), (142, 800), (146, 797), (226, 876), (233, 884), (234, 889), (251, 907), (252, 917), (271, 936), (278, 936), (316, 973), (334, 994), (334, 1003), (346, 1016), (351, 1018), (357, 1026), (377, 1026), (387, 1035), (396, 1039), (404, 1044), (409, 1044), (416, 1041), (420, 1045), (424, 1055), (428, 1055), (473, 1020), (502, 1003), (520, 997), (542, 992), (770, 978), (773, 980), (805, 980), (815, 981), (833, 985), (857, 994), (862, 994), (869, 997)]
ROUTE = ("jb12", "metro_gym", "stadium", "picture_gallery", "jb13", "akasaka_palace", "st_ignatius", "jc04")
WAY = ("Yoyogi → Yotsuya", "Walking distance from Yoyogi Station", "yoyogi_station")
