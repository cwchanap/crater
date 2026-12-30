"""The Chiyoda and Taito part of the existing walks. Run with python tools/central.py."""
import json
import re
import urllib.request
from collections import defaultdict

import numpy as np
import pyarrow.parquet as pq
import shapely as sh

from area import ROOT, WORK
from common import lines, polygons, to_local, write_atomic, write_json
from guide import landmark
from streets import at_grade, street_name
from west import SOURCE, outline

DEST = ROOT / "data" / "central"
# A ward crosses several routes. The keys on the travel board still refer to the playable sections.
GUIDES = ("yotsuya/avenue", "tokyo/tile", "minato/shimbashi", "ueno/ueno", "chuo/gaien", "chuo/iidabashi",
          "chuo/ochanomizu", "marunouchi/akasaka", "marunouchi/kasumigaseki", "marunouchi/ginza",
          "ginza/asakusa", "ginza/toranomon")
NAMES = {
    "丸の内": "Marunouchi", "大手町": "Otemachi", "内幸町": "Uchisaiwaicho", "有楽町": "Yurakucho",
    "霞が関": "Kasumigaseki", "永田町": "Nagatacho", "隼町": "Hayabusacho", "平河町": "Hirakawacho",
    "麹町": "Kojimachi", "紀尾井町": "Kioicho", "一番町": "Ichibancho", "二番町": "Nibancho",
    "三番町": "Sanbancho", "四番町": "Yonbancho", "五番町": "Gobancho", "六番町": "Rokubancho",
    "皇居外苑": "Kokyo Gaien", "日比谷公園": "Hibiya Park", "千代田": "Chiyoda",
    "九段南": "Kudanminami", "九段北": "Kudankita", "富士見": "Fujimi", "飯田橋": "Iidabashi",
    "神田三崎町": "Kanda-Misakicho", "西神田": "Nishi-Kanda", "神田猿楽町": "Kanda-Sarugakucho",
    "神田駿河台": "Kanda-Surugadai", "内神田": "Uchikanda", "神田司町": "Kanda-Tsukasamachi",
    "神田多町": "Kanda-Tacho", "神田淡路町": "Kanda-Awajicho", "神田須田町": "Kanda-Sudacho",
    "外神田": "Sotokanda", "鍛冶町": "Kajicho", "神田鍛冶町": "Kanda-Kajicho", "神田紺屋町": "Kanda-Konyacho",
    "神田北乗物町": "Kanda-Kitanorimonocho", "神田富山町": "Kanda-Tomiyamacho",
    "神田美倉町": "Kanda-Mikuracho", "岩本町": "Iwamotocho", "神田西福田町": "Kanda-Nishifukudacho",
    "神田東松下町": "Kanda-Higashimatsushitacho", "神田東紺屋町": "Kanda-Higashikonyacho",
    "神田岩本町": "Kanda-Iwamotocho", "東神田": "Higashi-Kanda", "神田和泉町": "Kanda-Izumicho",
    "神田佐久間町": "Kanda-Sakumacho", "神田平河町": "Kanda-Hirakawacho", "神田松永町": "Kanda-Matsunagacho",
    "神田花岡町": "Kanda-Hanaokacho", "神田佐久間河岸": "Kanda-Sakumagashi", "神田練塀町": "Kanda-Neribeicho",
    "神田相生町": "Kanda-Aioicho", "台東": "Taito", "秋葉原": "Akihabara", "東上野": "Higashi-Ueno",
    "上野": "Ueno", "上野公園": "Ueno Park", "池之端": "Ikenohata",
    "寿": "Kotobuki", "駒形": "Komagata", "元浅草": "Moto-Asakusa", "松が谷": "Matsugaya",
    "西浅草": "Nishi-Asakusa", "雷門": "Kaminarimon", "花川戸": "Hanakawado", "浅草": "Asakusa",
}

# Labels for roads and lanes missing an English name, or with different names on adjoining sections.
ENGLISH = {
    "じゃんがら通り": "Jangara-dori", "すえひろレンガ通り": "Suehiro Renga-dori", "サンボ通り": "Sambo-dori",
    "ビラビラ通り": "Birabira-dori", "ラジオデパート通り": "Radio Depart-dori", "東芝通り": "Toshiba-dori",
    "秋月通り": "Akizuki-dori", "秋葉原ジャンク通り": "Akihabara Junk Street", "練成公園通り": "Rensei Park Street",
    "車坂通り": "Kurumazaka-dori", "千代田練馬田無線": "Chiyoda-Nerima-Tanashi Road",
    "錦町有楽町線": "Nishikicho-Yurakucho Road", "日比谷仲通り": "Hibiya Naka-dori",
    "新宿通り": "Shinjuku-dori", "内堀通り": "Uchibori-dori", "外堀通り": "Sotobori-dori",
    "丸の内仲通り": "Marunouchi Naka-dori", "晴海通り": "Harumi-dori", "日比谷通り": "Hibiya-dori",
    "国立劇場通り": "Kokuritsu Gekijo-dori", "靖国通り": "Yasukuni-dori", "中央通り": "Chuo-dori",
    "昭和通り": "Showa-dori", "浅草通り": "Asakusa-dori", "春日通り": "Kasuga-dori",
    "神田明神通り": "Kanda Myojin-dori", "神田警察通り": "Kanda Keisatsu-dori",
    "大名小路": "Daimyo-koji", "有楽町中央通り": "Yurakucho Chuo-dori", "江戸通り": "Edo-dori",
    "日銀通り": "Nichigin-dori", "昌平橋通り": "Shoheibashi-dori", "柳原通り": "Yanagihara-dori",
    "大門通り": "Daimon-dori", "ソフィア通り": "Sophia-dori", "入谷口通り": "Iriyaguchi-dori",
    "日本テレビ通り": "Nippon TV Street", "半蔵門駅通り": "Hanzomon Station Street",
}
# These names match ground-level lengths of street in the built tiles, including the jewellery streets by Okachimachi.
EXTRA = {
    "大名小路": ENGLISH["大名小路"], "ひすいアベニュー": "Jade Avenue", "エメラルドアベニュー": "Emerald Avenue",
    "ダイアモンドアベニュー": "Diamond Avenue", "三年坂": "Sannen-zaka", "女坂": "Onna-zaka",
    "小栗坂": "Oguri-zaka", "山王坂": "Sanno-zaka", "帯坂": "Obi-zaka", "幽霊坂": "Yurei-zaka",
    "昌平坂": "Shohei-zaka", "暗闇坂": "Kurayami-zaka", "淡路坂": "Awaji-zaka", "無縁坂": "Muen-zaka",
    "皀角坂": "Saikachi-zaka", "紅梅坂": "Kobai-zaka", "霞ヶ関坂": "Kasumigaseki-zaka",
}

# Short-range labels for places with their own identity inside an address block. Keep the station separate from the
# neighbouring shopping street. The two Akihabaras are different: Electric Town is in Chiyoda, the address in Taito.
SIGHTS = [
    ("Hanzomon Gate", "半蔵門", 3920, 679, 62), ("Sakuradamon Gate", "桜田門", 4490, 1318, 78),
    ("Nijubashi-mae", "二重橋前", 5240, 820, 53), ("Yotsuya Station", "四ツ谷駅", 2727, 447, 53),
    ("St. Ignatius Church", "聖イグナチオ教会", 2781, 538, 60), ("Ichigaya Station", "市ケ谷駅", 3163, -145, 63),
    ("Iidabashi Station", "飯田橋駅", 3897, -1132, 36), ("Iidabashi Moat", "飯田濠", 3835, -1099, 38),
    ("Tokyo Daijingu Shrine", "東京大神宮", 4193, -1109, 36), ("Suidobashi Station", "水道橋駅", 4930, -1318, 75),
    ("Ochanomizu Station", "御茶ノ水駅", 5915, -1034, 60), ("Nikolai-do", "ニコライ堂", 5872, -892, 46),
    ("Akasaka-mitsuke Station", "赤坂見附駅", 3360, 1486, 56), ("Hie Shrine", "日枝神社", 3552, 1755, 89),
    ("Kokkai-gijidomae Station", "国会議事堂前駅", 4072, 1734, 26),
    ("Kasumigaseki Station", "霞ケ関駅", 4704, 1713, 30), ("Yurakucho Station", "有楽町駅", 5714, 1625, 65),
    ("Tokyo Station, Marunouchi", "東京駅丸の内口", 5788, 914, 54),
    ("Tokyo Station", "東京駅", 5960, 938, 145), ("Kanda Station", "神田駅", 6364, -190, 97),
    ("National Diet Building", "国会議事堂", 4078, 1544, 95),
    ("Kanda Myojin Shrine", "神田明神", 6095, -1337, 49),
    ("Kiyomizu Kannon-do", "清水観音堂", 6602, -2514, 40), ("Ueno Toshogu Shrine", "上野東照宮", 6348, -2816, 43),
    ("Akihabara Station", "秋葉原駅", 6566, -933, 69), ("Manseibashi", "万世橋", 6343, -812, 42),
    ("Okachimachi Station", "御徒町駅", 6715, -1917, 56), ("Ueno Station", "上野駅", 6784, -2483, 97),
    ("Saigo Takamori Statue", "西郷隆盛像", 6636, -2432, 34), ("Benten-do", "不忍池弁天堂", 6390, -2455, 43),
]

# Extra destinations follow the numbered walk and the railway entrances on each tab.
PLACES = [
    ("avenue", "national_theatre", "National Theatre", "国立劇場", (3871, 940), (3991.5, 870.4), 28),
    ("avenue", "diet_library", "National Diet Library", "国立国会図書館", (3953, 1283), (4081, 1251.9), 46),
    ("tokyo", "international_forum", "Tokyo International Forum", "東京国際フォーラム", (5718.5, 1414.7), (5697.5, 1268.6), 59),
    ("iidabashi", "grand_bloom", "Iidabashi Grand Bloom", "飯田橋グラン・ブルーム", (3915, -997), (3959.2, -1179), 150),
    ("iidabashi", "boissonade", "Hosei University, Boissonade Tower", "法政大学 ボアソナード・タワー", (3628, -586), (3715.5, -517.2), 132),
    ("ochanomizu", "waterras", "Waterras Tower", "ワテラスタワー", (6025, -845), (5969.7, -805.6), 160),
    ("akasaka", "kioi_tower", "Kioi Tower", "紀尾井タワー", (3296, 1157), (3483.4, 1120.9), 178),
    ("akasaka", "members_office", "House of Representatives, Members’ Office No. 1", "衆議院第一議員会館", (3809.3, 1730.9), (3691.6, 1880.2), 85),
    ("kasumigaseki", "hibiya_hall", "Hibiya Public Hall", "日比谷公会堂", (4980, 2051), (4932, 1967), 43),
    ("ginza", "imperial_hotel", "Imperial Hotel, Main Building", "帝国ホテル本館", (5228, 1961), (5138.7, 1847.4), 73),
    ("ueno", "akiba_daibiru", "Akihabara Daibiru", "秋葉原ダイビル", (6476, -1021), (6392.8, -1028.9), 146),
    ("ueno", "yodobashi_akiba", "Yodobashi Akiba", "ヨドバシAkiba", (6713, -979), (6629.3, -979), 59),
    ("ueno", "kanda_myojin", "Kanda Myojin Shrine", "神田明神", (6098, -1337), (6076, -1307), 15),
    ("ueno", "ueno_frontier", "Ueno Frontier Tower", "上野フロンティアタワー", (6571, -1867), (6543, -1977), 117),
    ("ueno", "ameyoko_center", "Ameyoko Center Building", "アメ横センタービル", (6694, -2171), (6694, -2231.1), 35),
    ("ueno", "ueno_marui", "Ueno Marui", "上野マルイ", (6810, -2308), (6836.6, -2417.7), 52),
    ("ueno", "shitamachi", "Shitamachi Museum", "したまちミュージアム", (6533, -2245), (6504.1, -2242.2), 18),
    ("ueno", "ikenohata", "Brillia Tower Ueno Ikenohata", "ブリリアタワー上野池之端", (6134.6, -2331.6), (6310, -2356.8), 129),
    ("ueno", "kiyomizu", "Kiyomizu Kannon-do", "清水観音堂", (6603, -2518), (6566, -2511), 11),
    ("ueno", "toshogu", "Ueno Toshogu Shrine", "上野東照宮", (6341, -2817), (6376, -2815), 10),
    ("ueno", "bunka_kaikan", "Tokyo Bunka Kaikan", "東京文化会館", (6750, -2690), (6781.9, -2798.8), 27),
]
# Corrected pins, positions and heights. Preserve the name, id and walk number of each existing stop.
VIEWS = {
    "hie": ((3548, 1801), (3547, 1813), 10),
    "daijingu": ((4193, -1109), (4190.7, -1087.4), 12),
    "diet": ((4013.3, 1564.7), (4160, 1515), 65),
    "mansei": ((6300, -824), (6359, -818), 7),
    "denkigai": ((6420, -1095), (6414.4, -966), 31),
    "radio_kaikan": ((6460, -875), (6486, -912), 45),
    "ameyoko": ((6701.4, -2378), (6701.5, -2386.4), 9),
    "saigo": ((6636, -2432), (6632, -2419), 8),
    "bentendo": ((6395, -2456), (6424, -2463), 15),
    "fountain": ((5089.6, 1830.3), (5062, 1842), 8),
}
# Small pans in radians keep the player from hiding a statue, a gate or the centre of a facade.
PAN = {
    "diet": 0.15, "fountain": 0.23, "hie": 0.08, "daijingu": 0.14, "mansei": 0.47, "denkigai": -0.09,
    "ameyoko": 0.12, "saigo": 0.29, "bentendo": 0.23, "kanda_myojin": 0.12, "kiyomizu": 0.12, "toshogu": 0.12,
    "boissonade": 0.13, "grand_bloom": 0.13, "international_forum": 0.13, "waterras": 0.13,
    "kioi_tower": 0.13, "ikenohata": 0.13, "akiba_daibiru": 0.13, "bunka_kaikan": 0.13,
    "members_office": 0.12, "hibiya_hall": 0.12,
}


def places(tiles):
    marks = []
    for t in tiles:
        for m in t["landmarks"]:
            if m["id"] in VIEWS:
                marks.append(landmark(m["district"], m["id"], m["name"], m["nameJa"], *VIEWS[m["id"]]))
    marks.extend(landmark(*destination) for destination in PLACES)
    for m in marks:
        m["spawn"][2] = round(m["spawn"][2] + PAN.get(m["id"], 0), 3)
    return marks


def route_repairs(tiles):
    """Short replacements on the marked walks, indexed in the original guide in reverse order."""
    # Use the route's existing control points as anchors so a changed base map cannot silently move a detour.
    stand = {key: list(view[1]) for key, view in VIEWS.items()}
    # These walks start at a street and a shrine, some distance from the stations of the same area.
    headings = {
        "akasaka": {"name": "Akasaka → Hie Shrine", "caption": "Walking distance from Misuji-dori"},
        "ochanomizu": {"caption": "Walking distance from Tokyo Daijingu"},
    }
    edits = {
        "akasaka": [([3492, 1800], 1, [
            [3492, 1800], [3495.2, 1803.2], [3495.2, 1805.2], [3512.8, 1823.8], [3521.2, 1815.8],
            [3526.2, 1816.2], [3528.2, 1814.2], [3546.2, 1814.2], stand["hie"]])],
        "iidabashi": [([4189.8, -1084.2], 3, [stand["daijingu"]])],
        "ochanomizu": [([4190, -1083], 1, [stand["daijingu"], [4193.4, -1089.8], [4196, -1089.8]])],
        "ueno": [
            ([6700, -2388], 1, [stand["ameyoko"]]),
            ([6408, -913], 3, [
                [6410.8, -913.2], [6411.2, -940.8], [6412.8, -942.2], stand["denkigai"],
                [6415.6, -957.8], [6438, -957], [6439.8, -955.8], [6454.2, -955.8], [6454.2, -936.2],
                [6451.8, -915.2], [6453.8, -912.2]]),
        ],
    }
    for t in tiles:
        district = t["district"]
        key = district["id"]
        if key not in edits:
            continue
        route = district["route"]
        path = np.reshape(route["points"], (-1, 2)).tolist()
        changes = []
        # Distances are measured along the actual bends, from the first stop, then rounded to metres.
        before = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        at_stop = {stop["id"]: path[np.argmin(abs(before - stop["metres"]))] for stop in route["stops"]}
        for anchor, count, via in edits[key]:
            at = path.index(anchor)
            path[at:at + count] = via
            changes.append({"at": 2 * at, "remove": 2 * count, "via": np.ravel(via).tolist()})
        after = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        stops = []
        for stop in route["stops"]:
            pos = stand.get(stop["id"], at_stop[stop["id"]])
            stops.append({**stop, "metres": round(after[path.index(pos)])})
        yield {"id": key, "changes": changes, "stops": stops, **headings.get(key, {})}


def sections():
    return [json.loads((ROOT / "data" / f"{key}.json").read_text(encoding="utf-8")) for key in GUIDES]


def bounds(section):
    return sh.union_all([sh.box(*box) for box in section.get("tiles", {"only": section["district"]["box"]}).values()])


def names(ja):
    # The small-area data uses the shorter names for the two towns that restored the Kanda prefix.
    if ja.startswith(("三崎町", "猿楽町")):
        ja = "神田" + ja
    if m := re.fullmatch(r"(.+)([一二三四五六七八九])丁目", ja):
        return f"{NAMES[m[1]]} {'一二三四五六七八九'.index(m[2]) + 1}-chome", ja
    return NAMES[ja], ja


def wards():
    blocks = defaultdict(list)
    for code in (13101, 13106):
        path = WORK / "census" / f"{code}.json"
        if not path.exists():
            with urllib.request.urlopen(f"{SOURCE}/{code}.json") as response:
                write_atomic(path, response.read())
        for feature in json.loads(path.read_text(encoding="utf-8"))["features"]:
            blocks[feature["properties"]["S_NAME"]].append(to_local(sh.geometry.shape(feature["geometry"])))
    return {k: sh.union_all(v) for k, v in blocks.items()}


def mapped(layer, folder):
    rows = pq.read_table(ROOT / "data" / folder / "overture" / f"{layer}.parquet").to_pylist()
    geom = to_local(sh.from_wkb([r.pop("geometry") for r in rows]))
    for r, g in zip(rows, geom):
        yield {**r, "geom": g}


def streets(tiles, region):
    named = defaultdict(list)
    for folder in ("chuo", "ueno", "marunouchi"):
        for row in mapped("segment", folder):
            if row["subtype"] == "road" and (name := street_name(row)[0]) in EXTRA:
                named[name].extend(at_grade(row))
    for name, roads in sorted(named.items()):
        # Daimyo-koji already runs through Ginza. Continue it into the Tokyo Station section without a second copy.
        existing = [bounds(t) for t in tiles if any(st["name"] == name for st in t["streets"])]
        missing = region.difference(sh.union_all(existing))
        for line in lines(sh.line_merge(sh.union_all(roads)).intersection(missing)):
            if line.length > 15:
                yield {"name": name, "nameEn": EXTRA[name], "points": np.round(line.simplify(0.75).coords, 1).ravel().tolist()}


def sights(tiles):
    for en, ja, x, z, radius in SIGHTS:
        yield en, ja, sh.Point(x, z).buffer(radius, quad_segs=5)
    streets = [st for t in tiles for st in t["streets"]]
    lane = next(st for st in streets if st["name"] == "アメ横通り")
    yield "Ameyoko", "アメ横", sh.LineString(np.reshape(lane["points"], (-1, 2))).buffer(18).simplify(0.8)
    yield "Akihabara Electric Town", "秋葉原電気街", sh.Polygon([
        (6310, -887), (6501, -877), (6499, -1025), (6467, -1135), (6432, -1270), (6313, -1254), (6296, -1105)])
    ponds = [r["geom"] for r in mapped("water", "ueno")
             if r["class"] == "pond" and r["geom"].centroid.y < -2130 and r["geom"].area > 4000]
    yield "Shinobazu Pond", "不忍池", sh.union_all(ponds).buffer(6).simplify(1.2)


def areas(tiles, blocks, region):
    # Give each part its actual game section, even where an address runs across a tile join.
    sections = [bounds(t) for t in tiles]
    # Retain submillimetre precision at the outer edges where there is no neighbouring block to fill a gap.
    decimals = 4
    local = list(sights(tiles))
    for en, ja, geom in local + [(*names(ja), p) for ja, p in sorted(blocks.items()) if p.intersects(region)]:
        for box in sections:
            if not geom.intersects(box):
                continue
            clipped = geom.intersection(box)
            if ja not in blocks:
                clipped = clipped.intersection(region)
            if parts := polygons(sh.set_precision(clipped, 10 ** -decimals), 0.01):
                yield outline(en, ja, parts, decimals)


def main():
    tiles = sections()
    blocks = wards()
    region = sh.union_all([bounds(t) for t in tiles]).intersection(sh.union_all(list(blocks.values())))
    # Keep the old circular labels where the neighbouring wards still need them.
    outside = sh.union_all([bounds(t) for t in tiles]).difference(region)
    replaced = [[a["x"], a["z"]] for t in tiles for a in t["areas"]
                if sh.Point(a["x"], a["z"]).distance(outside) >= a["r"]]
    write_json(DEST / "guide.json", {
        "replaced": replaced,
        "areas": list(areas(tiles, blocks, region)),
        "landmarks": places(tiles),
        "repairs": list(route_repairs(tiles)),
        "english": ENGLISH,
        "streets": list(streets(tiles, region)),
        "credit": "Chiyoda and Taito labels adapted from the 2020 Census, e-Stat Japan, via Geolonia (CC BY 4.0). Building heights include MLIT Project PLATEAU, Tokyo 2020 (CC BY 4.0).",
    })


if __name__ == "__main__":
    main()
