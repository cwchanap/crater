"""Everything that is particular to Hibiya, Yurakucho and Ginza (tools/marunouchi_streets.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "ginza", "GZ", "Ginza", "銀座"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Hibiya", "日比谷", 5290, 1720, 230),
    ("Yurakucho", "有楽町", 5600, 1640, 200),
    ("Ginza", "銀座", 5890, 1960, 330),
    ("Kyobashi", "京橋", 6240, 1600, 170),
    ("Uchisaiwaicho", "内幸町", 5230, 2110, 170),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("sukiyabashi", "Sukiyabashi Crossing", "数寄屋橋交差点", (5672, 1938), (5642, 1900), 6),
    ("wako", "Ginza Wako", "銀座 和光", (5832, 2036), (5812, 2092), 40),
    ("chuo_dori", "Ginza Chuo-dori", "銀座中央通り", (6010, 1850), (5890, 2010), 6),
]

# ---- buildings

# PLATEAU has none of these: heights by their storeys, and of the shops under the old expressway up to its deck
KNOWN_HEIGHT = {
    "東京橋ビル": 6.0, "新京橋ビル": 6.0, "西京橋ビル": 6.0, "紺屋ビル": 6.0, "北有楽ビル": 6.0, "中有楽ビル": 6.0, "南有楽ビル": 6.0, "西銀座": 9.0,
    "南数寄屋ビル": 6.0, "山下ビル": 6.0, "Apple Store": 32.0, "デイム銀座": 40.0, "銀座ソニーパーク": 32.0,
}
KNOWN_LOOK = {}

# ---- shop signs

PLACE_WORDS = "銀座|有楽町|日比谷|京橋|数寄屋橋|内幸町|丸の内|八重洲|東銀座|新橋|中央区|千代田|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所|クリニック|歯科",)
SIGNS = 1700
HOT = [((5620, 1700, 6200, 2220), 3.0), ((5380, 1600, 5720, 1980), 2.0)]
SIGN_STREETS = [(("中央通り", "並木通り", "晴海通り", "外堀通り"), (5560, 1600, 6200, 2220))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("wako", "chuo_dori")
WAY = ("Sukiyabashi → Ginza", "Walking distance from Sukiyabashi", "sukiyabashi")
