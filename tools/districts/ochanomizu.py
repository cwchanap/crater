"""Everything that is particular to the way from Iidabashi past Tokyo Dome to Ochanomizu (tools/chuo_line.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "ochanomizu", "OC", "Ochanomizu", "御茶ノ水"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Korakuen", "後楽園", 4680, -1720, 260),
    ("Suidobashi", "水道橋", 4900, -1330, 220),
    ("Hongo", "本郷", 5250, -1420, 200),
    ("Sarugakucho", "猿楽町", 5250, -1130, 180),
    ("Ochanomizu", "御茶ノ水", 5780, -1050, 230),
    ("Kanda-Surugadai", "神田駿河台", 5750, -880, 180),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("tokyo_dome", "Tokyo Dome", "東京ドーム", (4653, -1722), (4706, -1582), 56),
    ("dome_city", "Tokyo Dome City", "東京ドームシティ", (4811, -1818), (4775, -1722), 82),
    ("hijiribashi", "Hijiri-bashi Bridge", "聖橋", (5960, -1062), (5892, -1097), 6),
    ("yushima_seido", "Yushima Seido", "湯島聖堂", (5998, -1095), (5940, -1140), 12),
    ("nikolai", "Holy Resurrection Cathedral", "ニコライ堂", (5872, -892), (5897, -918), 35),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {}

# ---- shop signs

PLACE_WORDS = "後楽|後楽園|水道橋|神田三崎町|三崎町|本郷|猿楽町|駿河台|御茶ノ水|お茶の水|御茶の水|神田|淡路町|小川町|湯島|外神田|文京|千代田"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate",)
SIGNS = 900
HOT = [((4560, -1400, 5000, -1250), 3.0), ((5600, -1120, 5900, -780), 3.0)]
SIGN_STREETS = [(("明大通り", "お茶の水仲通り", "白山通り"), (4560, -1420, 5960, -780))]

# ---- the walk (tools/chuo_line.py): the LANDMARKS it passes, in order

FROM = [(4190, -1083), (4207, -1100), (4209, -1124), (4213, -1128), (4213, -1135), (4222, -1146), (4218, -1151), (4209, -1157), (4210, -1157), (4210, -1163), (4228, -1187), (4234, -1193), (4239, -1194), (4246, -1188), (4262, -1199), (4263, -1201), (4263, -1203), (4256, -1211), (4258, -1213), (4261, -1233), (4262, -1233), (4263, -1243), (4265, -1246), (4271, -1278), (4272, -1279), (4278, -1278), (4283, -1283), (4284, -1287), (4286, -1287), (4310, -1284)]
ROUTE = ("tokyo_dome", "dome_city", "jb17", "jc03", "hijiribashi", "yushima_seido", "nikolai")
WAY = ("Iidabashi → Ochanomizu", "Walking distance from Iidabashi", "daijingu")
