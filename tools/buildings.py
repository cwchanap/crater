"""Building solids: PLATEAU footprints, tall Overture parts, the rail deck rule and the station passage.

A solid is a dict: geom (Polygon), y0, y1, style, tint (sRGB), floor (m), name, collide, key (seed for randomness).
"""
import numpy as np
import shapely

from common import overture, plateau, polygons, primary_name, rng
from streets import DECK_TOP

ROOF, GLASS, OFFICE, APARTMENT, SHOP, HOUSE, PLAIN = range(7)

# Overture buildings with parts at least this tall (m) replace the PLATEAU footprints under them.
TOWER = 55.0
# Body height (m) of an outline around its parts, where the recorded height would extrude a podium to tower height.
PODIUM = {
    "京王プラザホテル": 30.0,
    "新宿東宝ビル": 40.0,
    "東急歌舞伎町タワー": 38.0,
    "セントラルパークタワー・ラ・トゥール新宿": 20.0,
    "プラティーヌ新宿新都心": 20.0,
    "新宿ピカデリー": 47.0,
}
# Modelled by hand in landmarks.py, so no solids are made for them.
HAND_MODELLED = {"モード学園コクーンタワー": "cocoon", "ドコモ代々木タワー": "docomo"}
# PLATEAU LOD1 footprints that are still too tall: (point inside, corrected height).
PLATEAU_CLAMP = [((64.0, 170.0), 26.0)]  # Busta Shinjuku terminal, extruded to the height of the tower beside it
# Towers that have no parts but stand on a clamped footprint.
EXTRA_TOWERS = ("JR新宿ミライナタワー",)
# Low buildings around a point get their own look: (point, radius, style, tint). Hanazono Shrine is vermilion.
REPAINT = [((423.0, -400.0), 22.0, PLAIN, (168, 82, 62))]
# The free passage under the station: ground floors are cut away here.
PASSAGE = shapely.box(-140.0, -151.0, 90.0, -131.0)
PASSAGE_HEADROOM = 5.0

FLOOR_HEIGHT = {GLASS: 4.0, OFFICE: 3.6, APARTMENT: 3.0, SHOP: 3.4, HOUSE: 2.8, PLAIN: 4.0}
TINTS = {
    GLASS: [(118, 138, 164), (96, 116, 140), (140, 162, 178), (86, 100, 122), (146, 166, 170)],
    OFFICE: [(178, 172, 162), (160, 156, 150), (196, 188, 172), (142, 108, 90), (122, 96, 82), (214, 210, 202), (150, 150, 156)],
    APARTMENT: [(192, 174, 152), (164, 128, 106), (208, 200, 188), (140, 106, 92), (182, 182, 184), (174, 154, 130)],
    SHOP: [(172, 162, 152), (204, 196, 182), (132, 126, 122), (154, 112, 94), (220, 216, 212), (108, 110, 120), (186, 150, 130)],
    HOUSE: [(188, 178, 162), (162, 152, 142), (208, 202, 192), (124, 112, 106)],
}
# Towers people know by colour: name -> (style, tint)
KNOWN_LOOK = {
    "東京都庁舎 第一本庁舎": (OFFICE, (172, 166, 156)),
    "東京都庁舎 第二本庁舎": (OFFICE, (172, 166, 156)),
    "新宿住友ビルディング": (OFFICE, (152, 134, 122)),
    "新宿三井ビル": (GLASS, (70, 74, 84)),
    "新宿センタービル": (OFFICE, (206, 204, 198)),
    "新宿野村ビル": (OFFICE, (202, 200, 194)),
    "損保ジャパン本社ビル": (OFFICE, (226, 224, 216)),
    "新宿パークタワー": (GLASS, (158, 156, 154)),
    "京王プラザホテル": (APARTMENT, (208, 198, 182)),
    "東急歌舞伎町タワー": (GLASS, (172, 198, 220)),
    "JR新宿ミライナタワー": (GLASS, (140, 162, 182)),
    "伊勢丹 新宿店本館": (OFFICE, (188, 178, 160)),
}
# Districts where small commercial buildings are full of shops: (min_x, min_z, max_x, max_z)
NIGHTLIFE = [(-40, -700, 440, -395), (130, -330, 720, 60), (-290, -110, -130, 140), (-100, -400, -60, -280)]


def in_nightlife(x: float, z: float) -> bool:
    return any(a <= x <= c and b <= z <= d for a, b, c, d in NIGHTLIFE)


def _look(key: str, usage: str | None, height: float, centre) -> tuple[int, tuple]:
    g = rng("look", key)
    hot = in_nightlife(centre.x, centre.y)
    if usage == "業務施設":
        style = GLASS if (height > 45 and g.random() < 0.7) or g.random() < 0.15 else OFFICE
        if hot and height < 36 and g.random() < 0.6:
            style = SHOP
    elif usage == "商業施設":
        style = SHOP if height < 45 else GLASS
    elif usage in ("宿泊施設", "共同住宅"):
        style = APARTMENT
    elif usage == "住宅":
        style = SHOP if hot else HOUSE
    elif usage in ("店舗等併用住宅", "作業所併用住宅"):
        style = SHOP if hot else HOUSE
    elif usage in ("文教厚生施設", "官公庁施設", "運輸倉庫施設"):
        style = OFFICE
    elif usage in ("工場", "供給処理施設"):
        style = PLAIN
    elif height > 45:
        style = GLASS if g.random() < 0.6 else OFFICE
    elif hot:
        style = SHOP
    else:
        style = HOUSE if height < 9 else (APARTMENT if g.random() < 0.55 else OFFICE)
    return style, g.choice(TINTS.get(style, TINTS[OFFICE]))


def _solid(geom, y0, y1, key, usage=None, name=None, look=None, floor=None, collide=True) -> dict:
    style, tint = look or KNOWN_LOOK.get(name) or _look(key, usage, y1 - y0, geom.centroid)
    return {"geom": geom, "y0": float(y0), "y1": float(y1), "style": style, "tint": tint,
            "floor": floor or FLOOR_HEIGHT[style], "name": name, "collide": collide and y0 == 0, "key": key}


def _plateau_solids() -> list[dict]:
    out = []
    for row in plateau():
        for i, geom in enumerate(polygons(row["geom"], 9.0)):
            height = row["height"] if row["height"] >= 2.5 else max(row["storeys"], 1) * 3.2
            for point, clamped in PLATEAU_CLAMP:
                if geom.area > 5000 and geom.contains(shapely.Point(point)):
                    height = clamped
            floor = None
            if row["storeys"] > 1 and 2.6 <= height / row["storeys"] <= 5.0:
                floor = round(height / row["storeys"], 2)
            look = None
            for point, radius, style, tint in REPAINT:
                if height < 15 and geom.distance(shapely.Point(point)) < radius:
                    look = (style, tint)
            solid = _solid(geom, 0, height, f"{row['id']}/{i}", row["usage"], floor=floor, look=look)
            out.append(solid)
    return out


def _tower_solids(building: dict, parts: list[dict], base: float) -> list[dict]:
    """Solids for one tower: parts where they rise, the rest of the outline at the body height."""
    name = primary_name(building)
    look = KNOWN_LOOK.get(name) or _look(building["id"], "業務施設", base, building["geom"].centroid)
    solids, covered = [], shapely.Polygon()
    ground = sorted((p for p in parts if not p["min_height"] and p["height"]), key=lambda p: -p["height"])
    for n, part in enumerate(ground):
        for i, geom in enumerate(polygons(part["geom"].difference(covered), 12.0)):
            solids.append(_solid(geom, 0, part["height"], f"{building['id']}/{n}/{i}", name=name, look=look))
        covered = shapely.union(covered, part["geom"].buffer(0.05, join_style="mitre"))
    for i, geom in enumerate(polygons(building["geom"].difference(covered), 30.0)):
        solids.append(_solid(geom, 0, base, f"{building['id']}/body/{i}", name=name, look=look))
    raised = [p for p in parts if p["min_height"] and p["height"] and p["height"] > p["min_height"]]
    for n, part in enumerate(sorted(raised, key=lambda p: p["min_height"])):
        pieces = list(_clear_of(part["geom"], part["min_height"], part["height"], solids))
        for i, (geom, bottom) in enumerate(pieces):
            solids.append(_solid(geom, bottom, part["height"], f"{building['id']}/u{n}/{i}",
                                 name=name, look=look, collide=False))
    return solids


def _clear_of(geom, bottom: float, top: float, standing: list[dict]):
    """(polygon, bottom) pieces of a raised part outside the solids it overlaps, so no two walls coincide.

    `standing` solids all start at or below `bottom`.
    """
    for solid in standing:
        if solid["y1"] <= bottom or not geom.intersects(solid["geom"]):
            continue
        if solid["y1"] < top - 0.5:
            yield from ((g, solid["y1"]) for g in polygons(geom.intersection(solid["geom"]), 8.0))
        geom = geom.difference(solid["geom"].buffer(0.1, join_style="mitre"))
    yield from ((g, bottom) for g in polygons(geom, 8.0))


def load_solids() -> tuple[list[dict], dict]:
    """All building solids, plus the outlines and parts of the hand-modelled towers."""
    parts = {}
    for part in overture("building_part"):
        parts.setdefault(part["building_id"], []).append(part)
    solids = _plateau_solids()
    footprints = shapely.STRtree([s["geom"] for s in solids])
    dropped, clipped = set(), {}
    towers, hand = [], {}
    for building in overture("building"):
        name = primary_name(building)
        own = parts.get(building["id"], [])
        top = building["height"] or max((p["height"] or 0 for p in own), default=0)
        if not (name in EXTRA_TOWERS or name in HAND_MODELLED or (own and top >= TOWER)):
            continue
        outline = shapely.make_valid(building["geom"])
        overlaps = []
        for i in footprints.query(outline, predicate="intersects"):
            share = solids[i]["geom"].intersection(outline).area
            overlaps.append((int(i), share, share / solids[i]["geom"].area))
        base = PODIUM.get(name) or building["height"]
        if not base:
            covered = [(solids[i]["y1"], share) for i, share, ratio in overlaps if ratio > 0.5]
            base = sum(h * a for h, a in covered) / sum(a for _, a in covered) if covered else top
        for i, share, ratio in overlaps:
            if ratio > 0.5:
                dropped.add(i)
            elif share > 4:
                clipped.setdefault(i, []).append(outline)
        if name in HAND_MODELLED:
            hand[HAND_MODELLED[name]] = {"outline": outline, "parts": own, "base": base}
        else:
            towers += _tower_solids(building, own, base)
    out = []
    for i, solid in enumerate(solids):
        if i in dropped:
            continue
        if i not in clipped:
            out.append(solid)
            continue
        rest = solid["geom"].difference(shapely.union_all(clipped[i]).buffer(0.1, join_style="mitre"))
        for j, geom in enumerate(polygons(rest, 15.0)):
            # a tall leftover beside a tower is its podium, not a second tower
            y1 = min(solid["y1"], 30.0) if solid["y1"] >= 55 else solid["y1"]
            out.append({**solid, "geom": geom, "y1": y1, "key": f"{solid['key']}/{j}"})
    return out + towers, hand


def carve_streets(solids: list[dict], street_lines: list[tuple]) -> list[dict]:
    """Open a corridor wherever a mapped street runs through a ground footprint. `street_lines`: (line, half width)."""
    tree = shapely.STRtree([line for line, _ in street_lines])
    out = []
    for solid in solids:
        hits = tree.query(solid["geom"], predicate="intersects") if solid["collide"] else []
        cuts = []
        for i in hits:
            line, half = street_lines[i]
            if line.intersection(solid["geom"]).length > 3.0:
                cuts.append(line.buffer(half, cap_style="flat"))
        if not cuts:
            out.append(solid)
            continue
        rest = solid["geom"].difference(shapely.union_all(cuts))
        out += [{**solid, "geom": g, "key": f"{solid['key']}/c{j}"} for j, g in enumerate(polygons(rest, 9.0))]
    return out


def place_on_deck(solids: list[dict], deck) -> list[dict]:
    """Footprints mostly over the rail deck (platform roofs, station halls) sit on it and block nothing below."""
    shapely.prepare(deck)
    for solid in solids:
        geom = solid["geom"]
        if solid["y0"] == 0 and deck.intersects(geom) and deck.intersection(geom).area > 0.5 * geom.area:
            solid["y0"] = DECK_TOP
            solid["y1"] = max(solid["y1"], DECK_TOP + 3.0)
            solid["collide"] = False
    return solids


def cut_passage(solids: list[dict]) -> list[dict]:
    """Raise the lower floors inside the station passage so people can walk through."""
    out = []
    for solid in solids:
        geom = solid["geom"]
        if solid["y0"] != 0 or not geom.intersects(PASSAGE):
            out.append(solid)
            continue
        for j, rest in enumerate(polygons(geom.difference(PASSAGE), 4.0)):
            out.append({**solid, "geom": rest, "key": f"{solid['key']}/p{j}"})
        if solid["y1"] > PASSAGE_HEADROOM + 1:
            for j, over in enumerate(polygons(geom.intersection(PASSAGE), 4.0)):
                out.append({**solid, "geom": over, "y0": PASSAGE_HEADROOM, "collide": False,
                            "key": f"{solid['key']}/o{j}"})
    return out


def ground_union(solids: list[dict]):
    """Union of everything solid at ground level."""
    return shapely.union_all(np.array([s["geom"] for s in solids if s["collide"]], dtype=object), grid_size=0.01)
