"""Everything that is particular to the way along the old moat from Yotsuya past Ichigaya to Iidabashi
(tools/chuo_line.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "iidabashi", "ID", "Iidabashi", "飯田橋"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Ichigaya", "市ヶ谷", 3180, -130, 260),
    ("Kudan-kita", "九段北", 3520, -330, 200),
    ("Ichigaya-Tamachi", "市谷田町", 3420, -640, 180),
    ("Kagurazaka", "神楽坂", 3780, -1200, 200),
    ("Fujimi", "富士見", 3820, -900, 180),
    ("Iidabashi", "飯田橋", 4080, -1300, 230),
]

# Key, names, what one looks at, where one stands and how high it is.
LANDMARKS = [
    ("ichigaya", "Ichigaya Moat", "市ヶ谷 外濠", (3290, -262), (3195, -263), 4),
    ("canal_cafe", "Iidabashi Moat and Canal Cafe", "飯田濠 カナルカフェ", (3835, -1099), (3863, -1088), 4),
    ("kagurazaka", "Kagurazaka", "神楽坂", (3800, -1200), (3870, -1145), 10),
    ("daijingu", "Tokyo Daijingu Shrine", "東京大神宮", (4193, -1109), (4190, -1080), 12),
]

# ---- buildings

KNOWN_HEIGHT = {}
KNOWN_LOOK = {}

# ---- shop signs

PLACE_WORDS = "市ヶ谷|市ケ谷|市谷|市谷田町|九段|九段北|九段南|富士見|神楽坂|神楽河岸|飯田橋|揚場町|後楽|千代田|新宿|五番町|四番町"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate",)
SIGNS = 900
HOT = [((3560, -1420, 3920, -1080), 4.0), ((3950, -1420, 4250, -1150), 2.0), ((3180, -170, 3460, -30), 2.0)]
SIGN_STREETS = [(("神楽坂通り", "早稲田通り", "神楽坂仲通り", "本多横丁"), (3560, -1450, 3920, -1080))]

# ---- the walk (tools/chuo_line.py): the LANDMARKS it passes, in order

FROM = [(2725, 456), (2730, 457), (2735, 462), (2746, 463), (2746, 464), (2754, 463), (2759, 457), (2761, 439), (2767, 427), (2768, 426), (2774, 427), (2777, 424), (2780, 417), (2780, 412), (2773, 409), (2774, 402), (2775, 402), (2775, 396), (2776, 396), (2776, 390), (2777, 390), (2777, 384), (2778, 384), (2779, 351), (2780, 351), (2787, 328), (2805, 294), (2817, 250), (2829, 221), (2835, 185), (2836, 185), (2838, 154), (2839, 154), (2847, 118), (2855, 109), (2861, 106), (2876, 100), (2876, 99), (2883, 98), (2886, 96), (2908, 90), (2967, 59), (2997, 26), (3004, 14), (3006, 13), (3013, 3), (3013, -2), (3040, -30)]
ROUTE = ("jb15", "ichigaya", "canal_cafe", "jb16", "kagurazaka", "daijingu")
WAY = ("Yotsuya → Iidabashi", "Walking distance from Yotsuya", "jc04")
