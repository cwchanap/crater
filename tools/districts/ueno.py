"""Everything that is particular to the streets from Kanda through Akihabara and Okachimachi to Ueno (tools/ueno.py).

Coordinates are game metres (x east, z south). Boxes are (min_x, min_z, max_x, max_z).
"""
from common import GLASS, OFFICE, SHOP

ID, CODE, NAME, NAME_JA = "ueno", "UE", "Ueno", "上野"
BOX = (6060.0, -3030.0, 7060.0, 470.0)

# ---- names on the map

AREAS = [
    ("Nihombashi-Hongokucho", "日本橋本石町", 6340, 330, 220),
    ("Kanda", "神田", 6400, -120, 330),
    ("Imagawabashi", "今川橋", 6580, 130, 130),
    ("Kanda-Sudacho", "神田須田町", 6340, -610, 190),
    ("Akihabara", "秋葉原", 6480, -1050, 330),
    ("Suehirocho", "末広町", 6420, -1500, 200),
    ("Okachimachi", "御徒町", 6720, -1850, 295),
    ("Ameyoko", "アメ横", 6700, -2200, 170),
    ("Ueno", "上野", 6800, -2480, 255),
    ("Shinobazu Pond", "不忍池", 6340, -2420, 260),
    ("Ueno Park", "上野公園", 6640, -2830, 260),
]

# Key, names, what one looks at, where one stands and how high it is. The stations' own come with the railway.
LANDMARKS = [
    ("mansei", "mAAch ecute Manseibashi", "マーチエキュート神田万世橋", (6300, -824), (6359, -818), 7),
    ("denkigai", "Akihabara Electric Town", "秋葉原電気街", (6402, -1000), (6408, -913), 30),
    ("radio_kaikan", "Radio Kaikan", "秋葉原ラジオ会館", (6462, -885), (6486, -912), 45),
    ("udx", "Akihabara UDX", "秋葉原UDX", (6520, -1151), (6480, -1080), 105),
    ("matsuzakaya", "Matsuzakaya Ueno", "松坂屋上野店", (6590, -1941), (6543, -1970), 45),
    ("ameyoko", "Ameyoko", "アメ横商店街", (6701, -2370), (6700, -2388), 9),
    ("saigo", "Statue of Saigo Takamori", "西郷隆盛像", (6636, -2432), (6632, -2419), 8),
    ("bentendo", "Shinobazu Pond and Benten-do", "不忍池 弁天堂", (6395, -2456), (6424, -2463), 15),
    ("ueno_park", "Ueno Park Fountain", "上野公園 大噴水", (6741, -2984), (6741, -2941), 8),
    ("western_art", "National Museum of Western Art", "国立西洋美術館", (6800, -2818), (6770, -2790), 15),
]

# ---- buildings

# Heights (m) that the data lacks or has wrong: known ones of towers finished after the survey.
KNOWN_HEIGHT = {}
KNOWN_LOOK = {
    "秋葉原UDX": (GLASS, (128, 146, 158)),
    "秋葉原ダイビル": (GLASS, (112, 132, 150)),
    "ヨドバシカメラ マルチメディアAkiba": (SHOP, (214, 212, 206)),
    "松坂屋": (OFFICE, (206, 192, 168)),
    "アトレ秋葉原1": (SHOP, (222, 220, 214)),
    "上野マルイ": (SHOP, (226, 226, 224)),
    "東京文化会館": (OFFICE, (158, 150, 140)),
    "日本銀行": (OFFICE, (186, 180, 168)),
    "本館": (OFFICE, (204, 194, 172)),  # Mitsukoshi
    "三井本館": (OFFICE, (206, 200, 186)),
    "アメ横センタービル": (SHOP, (200, 186, 168)),
}
# The lane with a row of shops under the railway beside it, and between which z the row stands.
UNDER_TRACKS = ("アメ横通り", (-2345.0, -1995.0))
# Where small commercial buildings are full of shops: Electric Town, round Kanda Station, and between Ameyoko and
# Chuo-dori.
NIGHTLIFE = [(6300, -1360, 6545, -850), (6290, -420, 6490, -30), (6540, -2400, 6870, -1950)]

# ---- shop signs

PLACE_WORDS = ("上野|東上野|上野広小路|広小路|御徒町|仲御徒町|上野御徒町|秋葉原|外神田|内神田|神田|湯島|日本橋|末広町|岩本町|淡路町|小川町|"
               "室町|三越前|池之端|アメ横|アキバ|昭和通り|中央通り|千代田|台東|新日本橋|小伝馬町|須田町|鍛冶町")
# branch offices, notices, and what is for adults only
NOT_SIGNS = ("東京支店|東京営業", "採用|精算", "FANZA|ラムタラ|添い寝|Facial")
SIGNS = 2400
HOT = [
    ((6300, -1360, 6545, -850), 4.0),  # Electric Town
    ((6640, -2400, 6760, -1960), 4.0),  # Ameyoko
    ((6540, -2400, 6870, -1950), 2.5),  # the lanes round it
    ((6290, -420, 6490, -30), 2.5),  # round Kanda Station
]
# Streets whose buildings carry stacks of blade signs up to the roof, and the box they are limited to.
SIGN_STREETS = [
    (("中央通り",), (6340, -1360, 6500, -850)),
    (("アメ横通り", "上野御徒町中央通り", "上中通り", "仲町通り"), (6480, -2400, 6830, -1960)),
]

# ---- the walk (tools/ueno.py)

# From the Marunouchi North gates through the passage under the tracks and up the east side of Sotobori-dori to the
# north edge of the Tokyo Station tile, in that station's own axes (tokyo.py).
FROM_TOKYO = [(-140, -85), (-146, -137), (239, -137), (254, -207), (271, -384), (257, -522), (255, -528), (237, -554),
              (204, -592)]
# What it passes, in order: the stations by their numbers on the line, and the LANDMARKS.
ROUTE = ("jy02", "mansei", "denkigai", "radio_kaikan", "jy03", "udx", "matsuzakaya", "jy04", "ameyoko", "jy05", "saigo",
         "bentendo", "western_art", "ueno_park")
