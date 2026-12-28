"""Everything that is particular to Inaricho, Kappabashi and Asakusa (tools/ginza_streets.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "asakusa", "AS", "Asakusa", "浅草"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Higashi-Ueno", "東上野", 7240, -2410, 200),
    ("Inaricho", "稲荷町", 7520, -2400, 170),
    ("Kappabashi", "合羽橋", 7980, -2560, 230),
    ("Tawaramachi", "田原町", 8180, -2170, 170),
    ("Asakusa", "浅草", 8480, -2560, 250),
    ("Kaminarimon", "雷門", 8600, -2210, 200),
    ("Azumabashi", "吾妻橋", 9050, -2180, 150),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("kaminarimon", "Kaminarimon", "雷門", (8670, -2341), (8668, -2318), 12),
    ("nakamise", "Nakamise-dori", "仲見世通り", (8680, -2560), (8674, -2420), 5),
    ("sensoji", "Senso-ji", "浅草寺", (8695, -2750), (8692, -2690), 30),
    ("kappabashi", "Kappabashi Kitchen Street", "かっぱ橋道具街", (7951, -2284), (7915, -2245), 16),
    ("azumabashi", "Azuma Bridge", "吾妻橋", (9020, -2195), (8830, -2290), 34),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {}
# not by the river, where the parks' small buildings would be made as high as the houses beside them
UNSURVEYED = [(BOX[0], BOX[1], 8795.0, BOX[3])]
HALLS = [BOX]
# the main hall of Higashi Honganji, whose pin is on another building
NAMED_HALLS = [((8051.0, -2414.0), "東本願寺", "temple", None)]

# ---- shop signs

PLACE_WORDS = "浅草|浅草橋|雷門|仲見世|田原町|稲荷町|上野|東上野|吾妻橋|かっぱ橋|合羽橋|西浅草|花川戸|台東区|墨田区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所|クリニック|歯科",)
SIGNS = 1700
HOT = [((8310, -2780, 8810, -2280), 3.0)]
SIGN_STREETS = [(("雷門通り", "浅草通り", "国際通り", "合羽橋道具街通り"), (7060, -2860, 8900, -2030))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("kaminarimon", "nakamise", "sensoji")
WAY = ("Azuma Bridge → Senso-ji", "Walking distance from Azuma Bridge", "azumabashi")
