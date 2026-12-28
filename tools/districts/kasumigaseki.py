"""Everything that is particular to the National Diet, the ministries and Hibiya Park (tools/marunouchi_streets.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from area import AREAS as PARTS

ID, CODE, NAME, NAME_JA = "kasumigaseki", "KS", "Kasumigaseki", "霞が関"
BOX = PARTS[ID].bounds

# ---- names on the map

AREAS = [
    ("Nagatacho", "永田町", 3990, 1640, 260),
    ("Kasumigaseki", "霞が関", 4560, 1800, 330),
    ("Hibiya Park", "日比谷公園", 5010, 1760, 260),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("diet", "National Diet Building", "国会議事堂", (4028, 1566), (4160, 1515), 65),
    ("justice", "Former Ministry of Justice", "法務省旧本館", (4780, 1516), (4700, 1540), 22),
    ("fountain", "Hibiya Park Fountain", "日比谷公園 大噴水", (5090, 1830), (5062, 1842), 8),
]

# ---- buildings

# PLATEAU has none of these: heights by their storeys
KNOWN_HEIGHT = {
    "内閣総理大臣公邸": 12.0, "衆議院第一議員会館": 52.0, "経済産業省総合庁舎 本館": 78.0, "経済産業省総合庁舎 別館": 46.0,
    "中央合同庁舎第1号館": 36.0, "中央合同庁舎第1号館 南別棟": 20.0, "中央合同庁舎第1号館 別館": 36.0, "中央合同庁舎第1号館 北別館": 36.0,
    "中央合同庁舎第5号館 本館": 111.0, "中央合同庁舎第6号館A棟": 100.0, "中央合同庁舎第6号館B棟": 38.0, "中央合同庁舎第6号館C棟": 24.0,
    "中央合同庁舎第2号館": 100.0, "中央合同庁舎第3号館": 47.0, "中央合同庁舎第4号館": 50.0, "中央合同庁舎第8号館": 66.0, "内閣府庁舎": 27.0,
    "外務省中央庁舎": 34.0, "外務省北庁舎": 34.0, "外務省南庁舎": 34.0, "外務省新庁舎": 34.0, "財務省本庁舎": 25.0, "旧文部省庁舎": 27.0,
    "衆議院第二別館": 40.0, "国会記者会館": 16.0, "衆議院分館": 20.0,
}
KNOWN_LOOK = {}

# ---- shop signs

PLACE_WORDS = "霞が関|霞ヶ関|霞ケ関|永田町|日比谷|日比谷公園|虎ノ門|内幸町|国会|千代田|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所|議員|政党|課$|局$|省$|庁$",)
SIGNS = 350
HOT = []
SIGN_STREETS = []

# ---- the walk (tools/strip.py): the LANDMARKS it passes, in order

FROM = []
ROUTE = ("justice", "fountain")
WAY = ("Nagatacho → Hibiya Park", "Walking distance from the National Diet", "diet")
