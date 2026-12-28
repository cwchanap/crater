"""Everything that is particular to Shimbashi, Shiodome, Hama-rikyu and Hamamatsucho (tools/minato.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS
from common import OFFICE

ID, CODE, NAME, NAME_JA = "shimbashi", "SM", "Shimbashi", "新橋"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Shimbashi", "新橋", 5080, 2620, 260),
    ("Shiodome", "汐留", 5490, 2830, 230),
    ("Italian Quarter", "汐留イタリア街", 5160, 3240, 130),
    ("Hama-rikyu Gardens", "浜離宮恩賜庭園", 5620, 3320, 280),
    ("Hamamatsucho", "浜松町", 5010, 3560, 240),
    ("Kyu-Shiba-rikyu Gardens", "旧芝離宮恩賜庭園", 5255, 3885, 110),
    ("Takeshiba", "竹芝", 5570, 3960, 200),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("sl_square", "SL Square", "新橋SL広場", (5152, 2551), (5163, 2531), 4),
    ("shiodome", "Shiodome Sio-Site", "汐留シオサイト", (5590, 2847), (5590, 2936), 100),
    ("nittele_clock", "Nittele Really Big Clock", "日テレ大時計", (5374, 2876), (5385, 2899), 12),
    ("italia_gai", "Shiodome Italian Quarter", "汐留イタリア街", (5160, 3240), (5175, 3227), 10),
    ("hama_rikyu", "Hama-rikyu Gardens", "浜離宮恩賜庭園", (5620, 3370), (5662, 3412), 6),
    ("kyu_shiba_rikyu", "Kyu-Shiba-rikyu Gardens", "旧芝離宮恩賜庭園", (5255, 3885), (5315, 3885), 6),
    ("takeshiba_pier", "Takeshiba Pier", "竹芝桟橋", (5689, 4060), (5686, 4020), 10),
]

# ---- buildings

KNOWN_HEIGHT = {"東新橋ビル": 6.0, "西新橋ビル": 6.0, "西土橋ビル": 6.0, "東土橋ビル": 6.0, "電通ホール": 24.0}
KNOWN_LOOK = {}
# the Italian quarter, in the colours of its houses
_OCHRE, _TERRACOTTA, _CREAM, _ROSE = (214, 172, 108), (190, 112, 82), (230, 212, 176), (208, 154, 130)
REPAINT = [((x, z), 3.0, 4000.0, OFFICE, tint) for tint, places in (
    (_OCHRE, ((5151.0, 3263.0), (5124.0, 3215.0), (5143.0, 3188.0), (5113.0, 3176.0), (5209.0, 3174.0))),
    (_TERRACOTTA, ((5118.0, 3224.0), (5148.0, 3182.0), (5207.0, 3249.0), (5144.0, 3171.0))),
    (_CREAM, ((5139.0, 3195.0), (5132.0, 3189.0), (5152.0, 3176.0), (5094.0, 3200.0), (5192.0, 3299.0), (5114.0, 3303.0))),
    (_ROSE, ((5109.0, 3211.0), (5157.0, 3168.0), (5204.0, 3221.0))),
) for x, z in places]
# What LOD1 extrudes too high, see PLATEAU_CLAMP in shinjuku.py: New Pier Hall beside its hotel.
PLATEAU_CLAMP = [((5693.0, 3834.0), 24.0, [((5672.0, 3852.0), 94.0)])]
UNSURVEYED = [BOX]
HALLS = [BOX]
# a hall that no pin on the map stands on (precincts.py)
NAMED_HALLS = [((5081.0, 2573.0), "烏森神社", "shrine", (5086.0, 2596.0))]
WATERS = ("ocean", "bay", "canal", "basin")

# ---- shop signs

PLACE_WORDS = "新橋|東新橋|西新橋|汐留|浜松町|芝大門|大門|海岸|竹芝|日の出|銀座|虎ノ門|港区|中央区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所",)
SIGNS = 2100
HOT = [((4860, 2420, 5230, 2860), 3.0), ((4860, 3520, 5110, 3860), 2.0)]
NIGHTLIFE = [(4900, 2500, 5190, 2800)]
SIGN_STREETS = [(("烏森通り", "外堀通り", "第一京浜", "日比谷通り"), (4780, 2220, 5300, 3000)),
                (("第一京浜", "大門通り", "芝神明商店街"), (4860, 3300, 5120, 3900))]

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

# from Yurakucho's gates through Ginza, where the walk from Tokyo Station ends (tools/shinagawa.py)
FROM = [
    (5719.8, 1619.3), (5713, 1620), (5700, 1607), (5698, 1607), (5690, 1615), (5679, 1624), (5677, 1624), (5654, 1644), (5625, 1672),
    (5607, 1673), (5593, 1669), (5588, 1671), (5585, 1686), (5584, 1693), (5576, 1701), (5575, 1710), (5572, 1711),
    (5572, 1713), (5554, 1733), (5506, 1783), (5498, 1782), (5495, 1784), (5494, 1787), (5484, 1798), (5480, 1805),
    (5489, 1816), (5482, 1824), (5475, 1836), (5456, 1856), (5456, 1858), (5446, 1871), (5413, 1921), (5395, 1955),
    (5390, 1962), (5387, 1968), (5387, 1974), (5382, 1979), (5382, 1982), (5379, 1986), (5371, 2007), (5368, 2010),
    (5368, 2014), (5359, 2033), (5358, 2038), (5356, 2040), (5355, 2045), (5353, 2047), (5352, 2052), (5328, 2103),
    (5324, 2109), (5318, 2125), (5313, 2131), (5313, 2134), (5305, 2150), (5307, 2155), (5302, 2156), (5294, 2173),
    (5296, 2175), (5296, 2209), (5303, 2217),
]
ROUTE = ("jy29", "sl_square", "shiodome", "hama_rikyu", "jy28")
WAY = ("Yurakucho → Hamamatsucho", "Walking distance from Yurakucho", "jy30")
