"""The walks between the lines, east to the Arakawa and out to the islands of Tokyo Bay. Those in the west are in west_wards.py.

Each walk lists its code, names, sign, number of stops on the yellow line, then its places in walking order
and lastly the side trips. A place has the same fields as LANDMARKS in the railway districts.
"""
from area import BOUNDS as BOX, NAME as ID
from districts import west_wards

# Carry the road deck up to the footpath along Tokyo Gate Bridge.
PATH_WIDTHS = {"東京ゲートブリッジ": 13.0}
NARROW_STREETS = west_wards.NARROW_STREETS

WALKS = {
    "kudan": ("KD", "Kudan", "九段", "Yasukuni → Kitanomaru", 5, [
        ("yasukuni", "Yasukuni Shrine", "靖国神社", (3854, -453), (3914, -469.5), 14),
        ("showakan", "Showa Memorial Museum", "昭和館", (4547, -560), (4515, -552), 38),
        ("tayasu", "Tayasu Gate", "田安門", (4412, -451), (4388, -442), 13),
        ("budokan", "Nippon Budokan", "日本武道館", (4461, -377), (4415, -310), 42),
        ("science_museum", "Science Museum", "科学技術館", (4756, -175), (4699, -130), 29),
        ("shimizu_gate", "Shimizu Gate", "清水門", (4707, -304), (4685, -320), 13),
        ("inui_gate", "Inui Gate", "乾門", (4664, 126), (4652, 104), 13),
    ]),
    "jimbocho": ("JB", "Jimbocho", "神保町", "Book Town → Hirakawa Gate", 5, [
        ("liberty_tower", "Meiji University Liberty Tower", "明治大学リバティタワー", (5516, -831), (5535, -759), 100),
        ("book_town", "Kanda Book Town", "神田古書店街", (5253, -650), (5287, -658), 7),
        ("hitotsubashi", "National Institute of Informatics", "国立情報学研究所", (5182, -277), (5137, -278), 68),
        ("momat", "National Museum of Modern Art", "東京国立近代美術館", (4891, -57), (4904, -12), 22),
        ("hirakawa", "Hirakawa Gate", "平川門", (5184, 40), (5199, 12), 13),
        ("ninomaru", "Ninomaru Garden", "二の丸庭園", (5192, 239), (5163, 250), 5),
        ("masakado", "Masakado’s Mound", "将門塚", (5622, 314), (5631, 316), 4),
        ("kitahanebashi", "Kitahanebashi Gate", "北桔橋門", (4840, 125), (4829, 101), 9),
        ("otemon", "Ote Gate", "大手門", (5414, 457), (5447, 464.4), 9),
    ]),
    "yanaka": ("YN", "Yanaka", "谷中", "Yanaka → Ueno Park", 5, [
        ("asakura", "Asakura Museum of Sculpture", "朝倉彫塑館", (6161, -4090), (6134, -4091), 11),
        ("tennoji", "Tennoji Temple", "天王寺", (6394, -4075), (6373, -4051), 12),
        ("yanaka_cemetery", "Yanaka Cemetery", "谷中霊園", (6387, -3867), (6355, -3899), 5),
        ("geidai", "University Art Museum", "東京藝術大学大学美術館", (6458, -3239), (6465, -3202), 20),
        ("tokyo_national_museum", "Tokyo National Museum", "東京国立博物館", (6867, -3202), (6817, -3085), 29),
        ("bathhouse", "SCAI The Bathhouse", "スカイザバスハウス", (6328, -3522), (6305, -3495), 8),
        ("calligraphy", "Calligraphy Museum", "書道博物館", (6875, -3845), (6872, -3834), 9),
        ("horyuji", "Gallery of Horyuji Treasures", "法隆寺宝物館", (6654, -3182), (6663, -3133), 13),
    ]),
    "minowa": ("MW", "Minowa", "三ノ輪", "Minowa → Senzoku", 5, [
        ("minowa_station", "Minowa Crossing", "三ノ輪交差点", (8302, -4382), (8319, -4401), 5),
        ("ichiyo", "Ichiyo Memorial Museum", "一葉記念館", (8346, -3945), (8326, -3931), 13),
        ("yoshiwara", "Yoshiwara Shrine", "吉原神社", (8391, -3647), (8406, -3633), 7),
        ("otori", "Otori Shrine", "鷲神社", (8254, -3616), (8236, -3606), 9),
        ("crafts", "Edo Shitamachi Crafts Museum", "江戸下町伝統工芸館", (8435, -2928), (8448, -2927), 14),
        ("imado", "Imado Shrine", "今戸神社", (9316, -3254), (9311, -3224), 10),
        ("iriya", "Iriya Kishimojin", "入谷鬼子母神", (7433, -3315), (7460, -3331), 13),
        ("riverside_track", "Taito Riverside Stadium", "台東リバーサイドスポーツセンター陸上競技場", (9470, -3120), (9442, -3078), 7),
    ]),
    "kuramae": ("KR", "Kuramae", "蔵前", "Asakusabashi → Kuramae", 5, [
        ("stationery", "Stationery Museum", "文具資料館", (7985, -748), (8000, -728), 10),
        ("asakusabashi", "Asakusabashi Station", "浅草橋駅", (7758, -820), (7777, -800), 11),
        ("ichogaoka", "Ichogaoka Hachiman Shrine", "銀杏岡八幡神社", (7704, -898), (7721, -884), 10),
        ("torigoe", "Torigoe Shrine", "鳥越神社", (7693, -1335), (7696, -1305), 12),
        ("kuramae_shrine", "Kuramae Shrine", "蔵前神社", (8253, -1622), (8245, -1608), 10),
        ("bags", "World Bags & Luggage Museum", "世界のカバン博物館", (8572, -2004), (8551, -1992), 24),
    ]),
    "ningyocho": ("NG", "Ningyocho", "人形町", "Hamacho → Suitengu", 5, [
        ("hamacho", "Hamacho Park", "浜町公園", (7988, 200), (7945, 224), 5),
        ("meijiza", "Meijiza Theatre", "明治座", (7823, 237), (7789, 257), 38),
        ("amazake", "Amazake Yokocho", "甘酒横丁", (7542, 503), (7515, 521), 6),
        ("koami", "Koami Shrine", "小網神社", (7228, 647), (7248, 659), 9),
        ("suitengu", "Suitengu Shrine", "水天宮", (7659, 719), (7630, 742), 24),
        ("button", "Button Museum", "ボタンの博物館", (7899, -132), (7909, -131), 13),
        ("kayabacho", "Kayabacho Crossing", "茅場町交差点", (7136, 1084), (7158, 1092), 5),
    ]),
    "tsukiji": ("TJ", "Tsukiji", "築地", "Kabukiza → Kachidoki Bridge", 5, [
        ("kabukiza", "Kabukiza Theatre", "歌舞伎座", (6099, 2266), (6051, 2314), 32),
        ("honganji", "Tsukiji Honganji", "築地本願寺", (6503, 2602), (6464, 2547), 34),
        ("outer_market", "Tsukiji Outer Market", "築地場外市場", (6328, 2738), (6334, 2732), 7),
        ("namiyoke", "Namiyoke Shrine", "波除神社", (6425, 2942), (6404, 2919), 11),
        ("kachidoki_bridge", "Kachidoki Bridge", "勝鬨橋", (6726, 3077), (6630, 2964), 14),
        ("st_lukes", "St. Luke’s Tower", "聖路加タワー", (7065, 2553), (7075, 2630), 140),
        ("chuo_hall", "Chuo City Office", "中央区役所", (6476, 2134), (6491, 2173), 29),
        ("hatchobori", "Hatchobori Station", "八丁堀駅", (6974, 1704), (6950, 1699), 6),
    ]),
    "tsukishima": ("TS", "Tsukishima", "月島", "Tsukuda → Kachidoki", 5, [
        ("ishikawajima", "Ishikawajima Museum", "石川島資料館", (7578, 2229), (7548, 2213), 15),
        ("tsukuda", "Tsukuda Machikado Museum", "佃まちかど展示館", (7388, 2463), (7400, 2450), 6),
        ("tsukishima_station", "Tsukishima Station", "月島駅", (7592, 2866), (7574, 2849), 5),
        ("monja", "Monja Street", "月島もんじゃストリート", (7243, 2999), (7284, 2963), 6),
        ("kachidoki", "Kachidoki View Tower", "勝どきビュータワー", (6887, 3370), (6925, 3434), 110),
        ("triton", "Harumi Triton Square", "晴海トリトンスクエア", (7532, 3607), (7600, 3610), 106),
        ("toyomi", "Toyomi Sports Park", "豊海運動公園", (6458, 4115), (6438, 4134), 6),
    ]),
    "kiyosumi": ("KY", "Kiyosumi", "清澄", "Basho → Kiba Park", 5, [
        ("basho", "Basho Memorial Museum", "芭蕉記念館", (8462, 429), (8482, 441), 11),
        ("kiyosumi_station", "Kiyosumi-shirakawa Station", "清澄白河駅", (8886, 882), (8905, 874), 6),
        ("kiyosumi_garden", "Kiyosumi Gardens", "清澄庭園", (8780, 1113), (8759, 1045), 8),
        ("edo_museum", "Fukagawa Edo Museum", "深川江戸資料館", (9046, 993), (9052, 1027), 17),
        ("mot", "Museum of Contemporary Art Tokyo", "東京都現代美術館", (9750, 1139), (9650, 1201), 24),
        ("saru_e", "Sarue Shrine", "猿江神社", (10283, 463), (10284, 486), 10),
    ]),
    "kameido": ("KA", "Kameido", "亀戸", "Tenjin → Kameido Station", 5, [
        ("kameido_tenjin", "Kameido Tenjin Shrine", "亀戸天神社", (10895, -1457), (10895, -1417), 14),
        ("katori", "Kameido Katori Shrine", "亀戸香取神社", (11300, -1602), (11316, -1577), 11),
        ("kameido_umeyashiki", "Kameido Umeyashiki", "亀戸梅屋敷", (11308, -1288), (11324, -1280), 9),
        ("suijin", "Kameido Suijingu Shrine", "亀戸水神宮", (11843, -1245), (11861, -1242), 10),
        ("kameido_station", "Kameido Station", "亀戸駅", (11397, -885), (11397, -912), 17),
        ("kameido_park", "Kameido Central Park", "亀戸中央公園", (12311, -1166), (12269, -1162), 6),
        ("komatsugawa", "Ojima Komatsugawa Park", "大島小松川公園", (13186, -294), (13155, -310), 6),
    ]),
    "ojima": ("OJ", "Ojima", "大島", "Ojima → Kitasuna", 6, [
        ("ojima_station", "Ojima Station", "大島駅", (12167, 26), (12147, 17), 6),
        ("ojima_green", "Ojima Greenway", "大島緑道公園", (11499, 85), (11482, 50), 6),
        ("yokojikken", "Yokojikken Canal Park", "横十間川親水公園", (10859, 953), (10853, 936), 5),
        ("air_raids", "Center of the Tokyo Raids and War Damage", "東京大空襲・戦災資料センター", (11009, 916), (10996, 921), 13),
        ("ario", "Ario Kitasuna", "アリオ北砂", (11324, 828), (11246, 870), 24),
        ("sunamachi_culture", "Sunamachi Cultural Center", "砂町文化センター", (11887, 1064), (11894, 1101), 18),
        ("nakagawa", "Nakagawa River Station", "旧中川・川の駅", (13241, 281), (13209, 297), 8),
        ("arakawa_lock", "Arakawa Lock Gate", "荒川ロックゲート", (13282, 772), (13238, 761), 18),
    ]),
    "monzennakacho": ("MN", "Monzen-nakacho", "門前仲町", "Fukagawa → Hachiman Bridge", 5, [
        ("monzen", "Monzen-nakacho Station", "門前仲町駅", (8550, 1965), (8576, 1961), 5),
        ("fukagawa_park", "Fukagawa Park", "深川公園", (8762, 1903), (8744, 1928), 6),
        ("fukagawa_fudo", "Fukagawa Fudodo", "深川不動堂", (8841, 1886), (8827, 1929), 23),
        ("tomioka", "Tomioka Hachimangu", "富岡八幡宮", (8970, 2016), (8950, 2054), 16),
        ("hachiman_bridge", "Hachiman Bridge", "八幡橋", (9052, 2010), (9037, 2005), 5),
        ("kiba", "Kiba Park", "木場公園", (9785, 1565), (9757, 1610), 6),
        ("koto_hall", "Koto City Office", "江東区役所", (10541, 1920), (10493, 1954), 36),
        ("meiji_maru", "Meiji Maru", "明治丸", (8118, 2510), (8159, 2475), 25),
    ]),
    "sunamachi": ("SN", "Sunamachi", "砂町", "Minami-suna → Arakawa", 5, [
        ("minamisuna", "Minami-sunamachi Station", "南砂町駅", (11877, 2403), (11854, 2384), 6),
        ("topic", "Topyrec Plaza", "トピレックプラザ", (12262, 2010), (12264, 1938), 32),
        ("funairigawa", "Funairigawa Park", "舟入川公園", (12658, 1912), (12640, 1941), 5),
        ("motohachiman", "Moto-Hachiman Crossing", "元八幡交差点", (12387, 2241), (12417, 2240), 9),
        ("arakawa_bank", "Arakawa Sunamachi Riverside Park", "荒川・砂町水辺公園", (12915, 2741), (12953, 2693), 5),
        ("sunamo", "Minami-suna SUNAMO", "南砂町ショッピングセンターSUNAMO", (12179, 2757), (12117, 2714), 25),
        ("bay_marina", "Tokyo Bay Marina", "東京湾マリーナ", (11682, 3093), (11661, 3129), 10),
    ]),
    "toyosu": ("TO", "Toyosu", "豊洲", "Urban Dock → Toyosu Market", 6, [
        ("urban_dock", "Urban Dock LaLaport Toyosu", "アーバンドックららぽーと豊洲", (8298, 3760), (8286, 3836), 26),
        ("toyosu_park", "Toyosu Park", "豊洲公園", (8342, 4043), (8316, 4015), 6),
        ("gas_museum", "Gas Science Museum", "がすてなーに ガスの科学館", (8291, 4251), (8253, 4197), 15),
        ("planets", "teamLab Planets", "チームラボプラネッツ", (8067, 4507), (8099, 4553), 12),
        ("shijo", "Shijo-mae Station", "市場前駅", (7712, 4907), (7734, 4866), 14),
        ("toyosu_market", "Toyosu Market", "豊洲市場", (7568, 5115), (7574, 5176), 27),
        ("ariake_arena", "Ariake Arena", "有明アリーナ", (8488, 5167), (8513, 5049), 35),
    ]),
    "tatsumi": ("TM", "Tatsumi", "辰巳", "Tatsumi Forest → Aquatics Centre", 4, [
        ("tatsumi_station", "Tatsumi Station", "辰巳駅", (9967, 4940), (9994, 4931), 6),
        ("greenway", "Tatsumi Forest Greenway", "辰巳の森緑道公園", (10416, 4864), (10367, 4879), 6),
        ("tatsumi_pool", "Tatsumi Ice Arena", "東京辰巳アイスアリーナ", (10711, 4699), (10621, 4734), 24),
        ("aquatics", "Tokyo Aquatics Centre", "東京アクアティクスセンター", (10356, 4286), (10413, 4446), 37),
        ("shinonome", "Shinonome Canal Court", "東雲キャナルコート", (9448, 4718), (9483, 4673), 115),
        ("shiomi", "Shiomi Station", "潮見駅", (10550, 3447), (10513, 3421), 15),
    ]),
    "ariake": ("AR", "Ariake", "有明", "Coliseum → Tokyo Big Sight", 5, [
        ("coliseum", "Ariake Coliseum", "有明コロシアム", (8100, 5941), (8157, 6032), 42),
        ("kokusai", "Kokusai-tenjijo Station", "国際展示場駅", (8250, 6164), (8301, 6180), 15),
        ("sona", "Sona Area Tokyo", "そなエリア東京", (8473, 6084), (8505, 6113), 14),
        ("big_sight", "Tokyo Big Sight", "東京ビッグサイト", (8460, 6680), (8396, 6570), 58),
        ("water_science", "Tokyo Water Science Museum", "水の科学館", (7687, 6566), (7711, 6600), 25),
        ("small_worlds", "Small Worlds Miniature Museum", "スモールワールズ", (7946, 5787), (7902, 5813), 25),
    ]),
    "aomi": ("AO", "Aomi", "青海", "Cruise Terminal → Telecom Center", 4, [
        ("cruise_terminal", "Tokyo International Cruise Terminal Station", "東京国際クルーズターミナル駅", (6562, 7611), (6589, 7630), 14),
        ("soya", "Antarctic Ship Soya", "南極観測船 宗谷", (6619, 7858), (6652, 7873), 14),
        ("miraikan", "Miraikan", "日本科学未来館", (6891, 7848), (6850, 7758), 43),
        ("telecom", "Telecom Center", "テレコムセンター", (7187, 8091), (7131, 7998), 99),
        ("aomi_pier", "Aomi Minami Pier Park", "青海南ふ頭公園", (7136, 8292), (7107, 8319), 6),
        ("akatsuki", "Akatsuki Pier Park", "暁ふ頭公園", (8069, 9124), (8047, 9103), 5),
    ]),
    "shinkiba": ("KB", "Shin-kiba", "新木場", "Yumenoshima → Shin-kiba", 5, [
        ("daigo", "Daigo Fukuryu Maru Exhibition Hall", "第五福竜丸展示館", (11377, 4329), (11372, 4365), 19),
        ("tropical", "Yumenoshima Tropical Greenhouse", "夢の島熱帯植物館", (11654, 4289), (11665, 4342), 24),
        ("yumenoshima", "Yumenoshima Park", "夢の島公園", (11537, 4470), (11501, 4448), 6),
        ("shinkiba_station", "Shin-kiba Station", "新木場駅", (11463, 4865), (11452, 4922), 18),
        ("wood", "Wood and Plywood Museum", "木材・合板博物館", (11871, 4911), (11886, 4952), 38),
        ("shinkiba_park", "Shin-kiba Park", "新木場公園", (11127, 5317), (11152, 5352), 6),
    ]),
    "wakasu": ("WK", "Wakasu", "若洲", "Wakasu Park → Gate Bridge", 4, [
        ("wakasu_wind", "Wakasu Wind Turbine", "若洲風力発電施設", (12065, 7676), (12132, 7713), 66),
        ("wakasu_park", "Wakasu Park", "若洲公園", (12028, 7817), (12069, 7823), 6),
        ("wakasu_camp", "Wakasu Campsite", "若洲キャンプ場", (11951, 8023), (11993, 8035), 5),
        ("gate_bridge", "Tokyo Gate Bridge", "東京ゲートブリッジ", (11563, 8681), (11700, 8560), 43),
        ("wakasu_links", "Wakasu Golf Links", "若洲ゴルフリンクス", (12327, 7639), (12259, 7624), 6),
        ("wakasu_yacht", "Wakasu Yacht Training Center", "若洲ヨット訓練所", (12436, 6578), (12418, 6548), 8),
    ]),
    "uminomori": ("UM", "Umi-no-Mori", "海の森", "Sea Forest Park → Waterway", 3, [
        ("sea_forest", "Sea Forest Park", "海の森公園", (9868, 9152), (9803, 9188), 6),
        ("rowing", "Sea Forest Waterway Boathouse", "海の森水上競技場 艇庫棟", (10576, 9023), (10550, 8973), 13),
        ("finish_tower", "Waterway Finish Tower", "フィニッシュタワー", (10531, 9102), (10551, 9080), 17),
        ("breakwater", "Central Breakwater", "中央防波堤", (8781, 9876), (8811, 9867), 8),
        ("chubo", "Chubo Bridge", "中防大橋", (8880, 10350), (8813, 10260), 7),
    ]),
}
WALKS |= west_wards.WALKS

CODE, NAME, NAME_JA, TITLE, COUNT, LANDMARKS = WALKS.get(ID, ("", ID, ID, "", 0, []))
# The lock itself is on the Edogawa bank just beyond Koto's census blocks.
AREAS = [("Arakawa Lock Gate", "荒川ロックゲート", 13282, 772, 65)] if ID == "ojima" else []
HALLS = [BOX]
PLACE_WORDS = "千代田区|台東区|中央区|江東区|港区|豊島区|新宿区|渋谷区|品川区|東京"
NOT_SIGNS = ("月極|駐車場|駐輪|支店|営業所|採用|ゲート|Gate|事務所|クリニック|歯科",)
SIGNS = 900
FROM = []
if LANDMARKS:
    WAY = (TITLE, "Walking distance from " + LANDMARKS[0][1], LANDMARKS[0][0])
    ROUTE = [place[0] for place in LANDMARKS[1:COUNT]]

# Main halls whose pins fall outside the building, and entrances that face a particular approach.
NAMED_HALLS = {
    "yanaka": [((6394, -4075), "天王寺", "temple", (6373, -4051))],
    "minowa": [((8254, -3616), "鷲神社", "vermilion", (8236, -3606)),
               ((8391, -3647), "吉原神社", "shrine", (8406, -3633)),
               ((9316, -3254), "今戸神社", "vermilion", (9311, -3224)),
               ((7432, -3317), "真源寺", "temple", (7460, -3331))],
    "kuramae": [((8256, -1634), "蔵前神社", "shrine", (8245, -1608)),
                ((8253, -1622), "蔵前神社", "shrine", (8245, -1608)),
                ((7693, -1335), "鳥越神社", "vermilion", (7696, -1305)),
                ((7704, -898), "銀杏岡八幡神社", "shrine", (7715, -878))],
    "ningyocho": [((7231, 647), "小網神社", "shrine", (7248, 659))],
    "tsukiji": [((6425, 2942), "波除神社", "shrine", (6404, 2919))],
    "kiyosumi": [((10278, 456), "猿江神社", "vermilion", (10284, 486))],
    "kameido": [((10895, -1457), "亀戸天神社", "vermilion", (10895, -1417)),
                ((11300, -1602), "亀戸香取神社", "shrine", (11315, -1577)),
                ((11843, -1245), "亀戸水神宮", "shrine", (11861, -1242))],
    "monzennakacho": [((8970, 2016), "富岡八幡宮", "vermilion", (8950, 2054)),
                      ((8841, 1886), "深川不動堂", "copper", (8822, 1928))],
    **west_wards.NAMED_HALLS,
}.get(ID, [])
# of all walks: a building on a seam has to be as high on the other side
PLATEAU_CLAMP = [known for walk in west_wards.PLATEAU_CLAMP.values() for known in walk]
