"""Refresh the two western guides between full city builds, using the same district data as prepare.py."""
import json
import math
import re
import urllib.request

import numpy as np
import shapely as sh

import guide
from area import ROOT, WORK
from common import overture, polygons, to_local, write_atomic, write_json
from districts import district_of, shibuya, shinjuku
from streets import street_names, vehicle_roads

DEST = ROOT / "data" / "west"
VERSION = "3ea8f0df8344af4f5cdea871cdb8ab3bb1d5c8ca"
SOURCE = f"https://raw.githubusercontent.com/geolonia/e-stat-boundary-2020/{VERSION}/docs/13"
NAMES = {
    "内藤町": "Naitomachi", "新宿": "Shinjuku", "歌舞伎町": "Kabukicho", "百人町": "Hyakunincho",
    "大久保": "Okubo", "北新宿": "Kita-Shinjuku", "西新宿": "Nishi-Shinjuku", "代々木": "Yoyogi",
    "千駄ヶ谷": "Sendagaya", "中央": "Chuo", "北青山": "Kita-Aoyama", "駒場": "Komaba",
    "青葉台": "Aobadai", "大橋": "Ohashi", "東": "Higashi", "鶯谷町": "Uguisudanicho", "渋谷": "Shibuya",
    "桜丘町": "Sakuragaoka", "南平台町": "Nampeidai", "道玄坂": "Dogenzaka", "円山町": "Maruyamacho",
    "神泉": "Shinsen", "松濤": "Shoto", "神山町": "Kamiyamacho", "宇田川町": "Udagawacho", "神南": "Jinnan",
    "富ヶ谷": "Tomigaya", "神宮前": "Jingumae",
}
# Keep the familiar short names on the map, and the local spellings of the census names.
SHORT = {"神泉町": "神泉", "道玄坂二丁目": "道玄坂", "駒場一丁目": "駒場", "大橋二丁目": "大橋"}


def label(ja):
    ja = SHORT.get(ja, ja).replace("ケ", "ヶ").replace("松涛", "松濤").replace("鴬", "鶯")
    if match := re.fullmatch(r"(.+)([一二三四五六七八])丁目", ja):
        return f"{NAMES[match[1]]} {'一二三四五六七八'.index(match[2]) + 1}-chome", ja
    return NAMES[ja], ja


def outline(name, ja, parts, decimals=3):
    # One badge and map label even for a park split by roads. Put the label inside the largest part.
    p = sh.maximum_inscribed_circle(max(parts, key=lambda part: part.area), tolerance=1).coords[0]
    x, z = np.round(p, 1).tolist()
    rings = [np.round(np.asarray(part.exterior.coords)[:-1], decimals) for part in parts]
    radius = math.ceil(np.max(np.linalg.norm(np.concatenate(rings) - [x, z], axis=1))) + 1
    return {"name": name, "nameJa": ja, "x": x, "z": z, "r": radius, "rings": [r.ravel().tolist() for r in rings]}


def census():
    """Clip the census to the playable districts, including adjoining wards on their edges."""
    wards = []
    for code in (13103, 13104, 13110, 13113, 13114):
        path = WORK / "census" / f"{code}.json"
        if not path.exists():
            with urllib.request.urlopen(f"{SOURCE}/{code}.json") as response:
                write_atomic(path, response.read())
        for f in json.loads(path.read_text(encoding="utf-8"))["features"]:
            wards.append((f["properties"]["S_NAME"], to_local(sh.geometry.shape(f["geometry"]))))
    for district in (shinjuku, shibuya):
        box = sh.box(*district.BOX)
        blocks = {}
        for name, p in wards:
            if not p.intersects(box):
                continue
            blocks[name] = sh.union(blocks.get(name, sh.Polygon()), p.intersection(box))
        # Keep clipped blocks such as Tomigaya 2-chome. Only fill gaps between the census polygons.
        for gap in polygons(box.difference(sh.union_all(list(blocks.values())))):
            key = max(blocks, key=lambda k: blocks[k].intersection(gap).length)
            blocks[key] = blocks[key].union(gap)
        # Preserve shared edges through rounding. A number of paths run right along a block boundary.
        decimals = 4
        grid = 10 ** -decimals
        used = sh.Polygon()
        for name, p in sorted(blocks.items()):
            p = sh.difference(sh.set_precision(p, grid), used, grid_size=grid)
            used = sh.union(used, p, grid_size=grid)
            if parts := polygons(p, 1):
                yield outline(*label(name), parts, decimals)


def local_areas(streets):
    """Parks and shopping streets are long and narrow. A circle would label neighbouring blocks too."""
    parks = [r["geom"] for r in overture("land_use") if r["class"] in ("park", "garden")]
    for en, ja, xy, district in [
        ("Shinjuku Central Park", "新宿中央公園", (-935, 45), shinjuku),
        ("Shinjuku Gyoen", "新宿御苑", (754, 194), shinjuku),
        ("Miyashita Park", "宮下公園", (115, 3136), shibuya),
        ("Nabeshima Shoto Park", "鍋島松濤公園", (-835, 3355), shibuya),
    ]:
        park = next(g for g in parks if g.contains(sh.Point(*xy)))
        # Miyashita is a roof park. The narrow overhang above the sidewalk is still Jingumae at street level.
        if ja == "宮下公園":
            park = park.buffer(-2)
        parts = polygons(park.intersection(sh.box(*district.BOX)), 100)
        yield outline(en, ja, [part.simplify(2) for part in parts])
    for en, ja in [("Center-gai", "渋谷センター街"), ("Miyamasuzaka", "宮益坂")]:
        lines = [sh.LineString(np.reshape(s["points"], (-1, 2))) for s in streets if s["name"] == ja]
        yield outline(en, ja.removeprefix("渋谷"), polygons(sh.union_all(lines).buffer(21).simplify(1)))


def build_guide():
    streets = street_names(vehicle_roads())
    write_json(guide.NEIGHBOURHOODS, [*local_areas(streets), *census()])
    areas = [a for a in guide.areas() if "rings" not in a and district_of(a["x"], a["z"]) in (shinjuku, shibuya)]
    # The Kabukicho gate and the underground arrivals are calculated from the city itself.
    marks = [guide.landmark(d.ID, *m) for d in (shinjuku, shibuya) for m in d.LANDMARKS if m[4] is not None]
    write_json(DEST / "guide.json", {"credit": guide.CENSUS, "areas": areas, "landmarks": marks, "streets": streets})


if __name__ == "__main__":
    build_guide()
