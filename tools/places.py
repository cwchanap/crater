"""Shop signs: confident public-facing places snapped to the nearest street-facing wall."""
import re
import math
from collections import Counter, defaultdict

import numpy as np
import shapely

from common import overture, primary_name, rng
from districts import HOT, NOT_SIGNS, PLACE_WORDS, SIGN_STREETS, STATION_BOARDS, district_of

# A wall this close to one of the sign streets, and turned towards it, gets a stack of blades.
STACK_REACH = 14.0
MIN_CONFIDENCE = 0.75
SNAP = 15.0

PUBLIC = {
    "restaurant", "bar", "casual_eatery", "cafe", "coffee_shop", "fast_food_restaurant", "non_alcoholic_beverage_venue",
    "smoothie_juice_bar", "food_court", "food_and_drink", "brewery", "food_and_beverage_store", "convenience_store",
    "fashion_and_apparel_store", "shopping", "electronics_store", "sporting_goods_store", "shopping_mall",
    "hardware_home_and_garden_store", "books_music_and_video_store", "arts_crafts_and_hobby_store",
    "second_hand_store", "flowers_and_gifts_store", "specialty_store", "department_store", "warehouse_club_store",
    "discount_store", "toys_and_games_store", "office_supply_store", "musical_instrument_and_pro_audio_store",
    "personal_care_and_beauty_store", "pharmacy_and_drug_store", "superstore",
    "music_venue", "arcade", "gaming_venue", "movie_theater", "hotel", "lodging", "bank_or_credit_union",
}
# What has no place on a shop sign although it hides in the categories above: adult, medical, legal and religious
# businesses, offices, and things that are no business at all. Applied to the mapped name and to the sign's text.
BLOCKED = re.compile("|".join((
    # adult
    r"ソープ|ヘルス(?!ケア)|風俗|デリヘル|キャバ|ホストクラブ|ガールズ|女の子|女学園|可愛い女|熟女|ピンサロ|性感|手コキ|宝島24",
    r"出会い|案内所|情報館|レンタルルーム|角海老|求人|高収入|アダルト|大人の|soap ?land|host club|girl['’]?s|adult",
    r"bitch|pussy|fetish|cruising|tenga|(?<![a-z])(?:SM|JK)(?![a-z])",
    # medical (pharmacies stay, also one "selling what a hospital would"), legal and religious
    r"エステ|クリニック|医院|病院(?![内の])|眼科|歯科|[内外]科|皮膚科|鍼灸|整体|整骨|接骨|療法|法律|clinic|law office",
    r"神社|教会|寺院",
    # offices and companies (不動産ヴィラ... is a hotel chain)
    r"事務所|会計|税理|本社|支社|(?<!信用)組合(?!せ)|営業所|営業部|総務|経理部|受付|不動産(?!ヴィラ)|住建|建築|設計|研究所|コンサル",
    r"設備|工業|商工|産業|商事|商会|貿易|コーポレーション|協会|親[交和]会|クリーン(?:センター|サプライ)|オフィス$|キャリア",
    r"商店会|商盛会|事務局|鑑定|マーケティング|デザイン(?:室|・?センター)|営業統括|企画部|\s(?:営業|企画)$",
    r"アソシエイツ|コミュニケーション",
    # public halls, smoking corners, ticket stands, stops, addresses
    r"区立|区民|喫煙所|[前口]売り?場|のりば|交差点|\d+-\d+-\d+|^\S{2,3}[都道府県]\S{1,5}[市区町村郡]$",
    # a place, a station, a branch without its shop, a record number
    rf"^(?:{PLACE_WORDS})駅?$|^tokyo$",
    rf"^(?:{PLACE_WORDS})+(?:駅前|本|支)?店$|^[A-Z]{{2}}\d{{6,}}$",
    # a whole building, unlike a shop's name followed by the building it is in
    rf"^(?!.*[^西東\s]\s*(?:{PLACE_WORDS})).*ビル(?:ディング)?$",
    *NOT_SIGNS,
)), re.IGNORECASE)
LEGAL = re.compile(r"株式会社|有限会社|合同会社|[(（]株[)）]|[(（]有[)）]|\bCo\.,? ?Ltd\.?|\bInc\.", re.IGNORECASE)
def clean_name(name: str) -> str | None:
    """A short sign text: no legal form, branch suffix or description."""
    name = LEGAL.sub("", name)
    name = re.sub(r"[(（\[【<＜][^)）\]】>＞]*[)）\]】>＞]?", "", name)
    name = re.split(r"\s*[|｜/／~〜]\s*|\s+[-‐–—]\s*", name.strip())[0]
    tokens = name.split()
    while len(tokens) > 1 and re.search(rf"(店|{PLACE_WORDS}|口|丁目)$", tokens[-1]):
        tokens.pop()
    name = " ".join(tokens)
    trimmed = re.sub(rf"({PLACE_WORDS})[^\s]{{0,10}}(本店|支店|店)$", "", name).strip()
    if len(trimmed) >= 2:
        name = trimmed
    while len(name) > 14 and len(name.split()) > 1:
        name = " ".join(name.split()[:-1])
    if len(name) > 14 and "・" in name:
        name = name.split("・")[0]
    name = name.strip(" -・,、。")
    return name if 2 <= len(name) <= 16 else None


def _weight(x: float, z: float) -> float:
    return max((w for (a, b, c, d), w in HOT if a <= x <= c and b <= z <= d), default=1.0)


def facades(solids: list[dict], ground, street_lines: list) -> list[dict]:
    """Ground-floor wall edges that face a street: start, unit direction, outward normal, length, height."""
    edges = []
    for solid in solids:
        if not solid["collide"] or solid["y1"] < 3.5:
            continue
        ring = np.asarray(shapely.orient_polygons(solid["geom"], exterior_cw=True).exterior.coords)
        for a, b in zip(ring[:-1], ring[1:]):
            length = float(np.hypot(*(b - a)))
            if length < 2.0:
                continue
            u = (b - a) / length
            edges.append({"a": a, "u": u, "n": np.array((-u[1], u[0])), "len": length, "top": solid["y1"],
                          "foot": solid["geom"], "key": solid["key"], "building": solid["key"].split("/")[0],
                          "style": solid["style"]})
    mids = np.array([e["a"] + e["u"] * e["len"] / 2 for e in edges])
    normals = np.array([e["n"] for e in edges])
    shapely.prepare(ground)
    open_ = ~shapely.contains(ground, shapely.points(mids + normals * 1.2))
    open_ &= ~shapely.contains(ground, shapely.points(mids + normals * 2.8))
    tree = shapely.STRtree(street_lines)
    near = np.zeros(len(edges), bool)
    hits, _ = tree.query_nearest(shapely.points(mids + normals * 2.8), max_distance=16.0, all_matches=False)
    near[hits] = True
    return [e for e, ok in zip(edges, open_ & near) if ok]


class _Board:
    """Rejects signs that would intersect one already hung."""

    def __init__(self):
        self.cells = defaultdict(list)

    def add(self, shape, lo: float, hi: float) -> bool:
        x0, z0, x1, z1 = shape.bounds
        keys = [(i, j) for i in range(int(x0 // 12), int(x1 // 12) + 1) for j in range(int(z0 // 12), int(z1 // 12) + 1)]
        for key in keys:
            for other, other_lo, other_hi in self.cells[key]:
                if lo < other_hi and other_lo < hi and shape.intersects(other):
                    return False
        for key in keys:
            self.cells[key].append((shape, lo, hi))
        return True


def _candidates() -> list[tuple[float, str, object, float]]:
    """(priority, text, point, weight) of places that may get a sign."""
    out = []
    for row in overture("place"):
        category = row["basic_category"]
        name = primary_name(row) or ""
        pachinko = category == "casino" and re.search("パチンコ|スロット|マルハン|エスパス", name)
        if row["confidence"] < MIN_CONFIDENCE or not (category in PUBLIC or pachinko) or BLOCKED.search(name):
            continue
        text = clean_name(name)
        if not text or BLOCKED.search(text):
            continue
        p = row["geom"].centroid
        weight = _weight(p.x, p.y)
        g = rng("sign-priority", row["id"])
        out.append((-math.log(1.0 - g.random()) / weight, row["id"], text, p, weight))
    out.sort(key=lambda c: (c[0], c[1]))
    return out


class _Solids:
    """Everything a sign must not stick into, given as (polygon, bottom, top)."""

    def __init__(self, solids: list[tuple]):
        self.spans = [(lo, hi) for _, lo, hi in solids]
        self.tree = shapely.STRtree([geom for geom, _, _ in solids])

    def hit(self, plan, lo: float, hi: float) -> bool:
        return any(self.spans[i][0] < hi and lo < self.spans[i][1]
                   for i in self.tree.query(plan, predicate="intersects"))


def sign_plans(signs: list[dict]) -> list[tuple]:
    """Where the signs hang, as (ground line, bottom, top)."""
    out = []
    for s in signs:
        c, n = np.array((s["x"], s["z"])), np.array((s["nx"], s["nz"]))
        half = (n if s["v"] else np.array((-n[1], n[0]))) * s["w"] / 2
        out.append((shapely.LineString([c - half, c + half]), s["y"] - s["h"] / 2, s["y"] + s["h"] / 2))
    return out


def _blade(wall, n, w: float, h: float, level: float, solids: _Solids, board: _Board) -> dict | None:
    """A vertical sign standing out from the wall at `wall`, its lower edge at `level`, if there is room."""
    body = shapely.LineString([wall + n * 0.12, wall + n * (w + 0.45)]).buffer(0.1, cap_style="flat")
    plan = shapely.LineString([wall + n * 0.05, wall + n * (w + 0.15)]).buffer(0.3, cap_style="flat")
    if solids.hit(body, level, level + h) or not board.add(plan, level, level + h):
        return None
    return _record(wall + n * (w / 2 + 0.12), level + h / 2, n, w, h, 1)


def _hang(edge: dict, s: float, blade: bool, hot: bool, g, solids: _Solids, board: _Board) -> dict | None:
    top = min(edge["top"] - 0.2, 34.0)
    a, u, n, length = edge["a"], edge["u"], edge["n"], edge["len"]
    if blade:
        w = round(g.uniform(1.0, 1.55), 2)
        h = min(round(g.uniform(3.0, 9.0 if hot else 6.0), 1), top - 2.8)
        if h < 2.4 or length < 1.4:
            return None
        offsets = [0.0, -1.6, 1.6, -3.2, 3.2, -4.8, 4.8]
        levels = [2.8 + g.random() * max(top - 2.8 - h, 0.0) * f for f in (0.3, 0.7, 1.0, 0.0)]
        for level in levels:
            for off in offsets:
                along = min(max(s + off, 0.45), length - 0.45)
                sign = _blade(a + u * along, n, w, h, level, solids, board)
                if sign:
                    return sign
        return None
    w = round(min(g.uniform(3.0, 9.0 if hot else 7.0), length - 0.3), 2)
    if w < 1.8:
        return None
    h = round(min(g.uniform(0.8, 1.7), w / 2.2), 2)
    floors = [y for y in (3.3, 6.7, 10.1, 13.5, 16.9, 20.3) if y + h / 2 <= top]
    if not floors:
        return None
    start = g.randrange(min(len(floors), 3))
    for y in floors[start:] + floors[:start]:
        for off in (0.0, -w * 0.6, w * 0.6, -w * 1.1, w * 1.1):
            along = min(max(s + off, w / 2 + 0.1), length - w / 2 - 0.1)
            centre = a + u * along + n * 0.18
            plan = shapely.LineString([centre - u * w / 2, centre + u * w / 2])
            if solids.hit(plan.buffer(0.1, cap_style="flat"), y - h / 2, y + h / 2):
                continue  # another building abuts this stretch of wall
            if board.add(plan.buffer(0.2, cap_style="flat"), y - h / 2, y + h / 2):
                return _record(centre, y, n, w, h, 0)
    return None


def _street_walls(edges: list[dict]) -> dict[str, list[dict]]:
    """Walls facing one of the sign streets within its box, longest first, by building."""
    segments = overture("segment")
    streets = [(shapely.union_all([r["geom"] for r in segments if primary_name(r) in names]), box)
               for names, box in SIGN_STREETS]
    for street, _ in streets:
        shapely.prepare(street)
    out = defaultdict(list)
    for e in sorted(edges, key=lambda e: -e["len"]):
        mid = e["a"] + e["u"] * e["len"] / 2
        if e["top"] < 9.0 or e["len"] < 1.4:
            continue
        front = shapely.Point(mid + e["n"] * 0.5)
        for street, (x0, z0, x1, z1) in streets:
            if x0 <= mid[0] <= x1 and z0 <= mid[1] <= z1 and street.distance(front) <= STACK_REACH:
                towards = np.asarray(shapely.shortest_line(front, street).coords[-1]) - mid
                if towards @ e["n"] > 0.5 * np.linalg.norm(towards):
                    out[e["building"]].append(e)
                    break
    return out


def _column(edge: dict, s: float, names: list, g, solids: _Solids, board: _Board, seen: dict) -> list[dict]:
    """Blade signs one above another, from about 4 m to near the roof."""
    signs, y, top = [], 4.0, min(edge["top"] - 0.2, 34.0)
    wall = edge["a"] + edge["u"] * s
    waiting = list(names)
    while waiting and y + 2.0 <= top:
        _, _, text, point, _ = waiting.pop(0)
        if any(math.hypot(point.x - x, point.y - z) < 18 for x, z in seen[text]):
            continue
        h = round(min(max(0.62 * len(text) + 0.4, 2.0), 4.0, top - y), 2)
        sign = _blade(wall, edge["n"], round(g.uniform(1.0, 1.3), 2), h, y, solids, board)
        if sign:
            seen[text].append((point.x, point.y))
            signs.append({"t": text, **sign, "c": g.randrange(8)})
            y += h + 0.15
        else:
            waiting.insert(0, (None, None, text, point, None))
            y += 1.0  # something in the way at this height
    return signs


def _stacks(edges: list[dict], places: list, solids: _Solids, board: _Board, seen: dict) -> tuple[list, int, int]:
    """Signs stacked on the buildings along the sign streets, and how many of those buildings got any."""
    where = shapely.STRtree([c[3] for c in places])
    buildings = _street_walls(edges)
    signs, stacked = [], 0
    for building, walls in sorted(buildings.items()):
        foot = walls[0]["foot"]
        # shops mapped inside the building first, then its neighbours
        near = sorted((places[i] for i in where.query(foot, predicate="dwithin", distance=30.0)),
                      key=lambda c: (foot.distance(c[3]) > 3.0, c[0]))
        g = rng("stack", building)
        columns = 0
        wanted = 2 if sum(e["len"] for e in walls) > 14 else 1
        for edge in walls:
            for s in (edge["len"] - 0.6, 0.6, edge["len"] / 2):
                column = _column(edge, s, near, g, solids, board, seen) if columns < wanted else []
                signs += column
                columns += bool(column)
                if column:
                    break
        stacked += columns > 0
    return signs, stacked, len(buildings)


def _record(centre, y: float, n, w: float, h: float, vertical: int) -> dict:
    return {"x": round(float(centre[0]), 1), "y": round(float(y), 1), "z": round(float(centre[1]), 1),
            "nx": round(float(n[0]), 2), "nz": round(float(n[1]), 2), "w": round(w, 1), "h": round(h, 1), "v": vertical}


def station_boards(edges: list[dict]) -> list[dict]:
    """The stations' names over their exits, each on the nearest long wall that faces the right way."""
    out = []
    for board in STATION_BOARDS:
        wide = [e for e in edges if e["n"] @ board["facing"] > 0.8 and e["len"] > 12 and e["top"] > 8.0]
        edge = min(wide, key=lambda e: np.linalg.norm(e["a"] + e["u"] * e["len"] / 2 - board["near"]))
        centre = edge["a"] + edge["u"] * edge["len"] / 2 + edge["n"] * 0.3
        out.append({"t": board["text"], **_record(centre, min(9.0, edge["top"] - 1.6), edge["n"], min(14.0, edge["len"] - 1), 2.2, 0), "c": 7})
    return out


def build_signs(edges: list[dict], solids: list[tuple], fixed: list[dict],
                signed: set = frozenset()) -> tuple[list[dict], int, int]:
    """The `fixed` signs, the stacks, then shop signs in priority order until each district has its SIGNS;
    deterministic for the same data.

    `solids` are (polygon, bottom, top) and `signed` the ids of places that have their sign among the fixed ones.
    Also returns (buildings with a stack, buildings facing a sign street).
    """
    walls = [shapely.LineString([e["a"], e["a"] + e["u"] * e["len"]]) for e in edges]
    tree = shapely.STRtree(walls)
    solid = _Solids(solids)
    board, seen, signs = _Board(), defaultdict(list), list(fixed)
    for s in fixed:
        centre, n = np.array((s["x"], s["z"])), np.array((s["nx"], s["nz"]))
        side = np.array((-n[1], n[0])) * s["w"] / 2
        board.add(shapely.LineString([centre - side, centre + side]).buffer(0.6), s["y"] - s["h"] / 2, s["y"] + s["h"] / 2)
    places = [c for c in _candidates() if c[1] not in signed]
    stacks, stacked, facing = _stacks(edges, places, solid, board, seen)
    signs += stacks
    hung = Counter(district_of(s["x"], s["z"]).ID for s in signs)

    def full(x: float, z: float) -> bool:
        district = district_of(x, z)
        return hung[district.ID] >= district.SIGNS

    for _, key, text, point, weight in places:
        if full(point.x, point.y) or any(math.hypot(point.x - x, point.y - z) < 18 for x, z in seen[text]):
            continue
        near = sorted(tree.query(point, predicate="dwithin", distance=SNAP), key=lambda i: walls[i].distance(point))
        g = rng("sign", key)
        hot = weight > 1
        blade = g.random() < (0.62 if hot else 0.35)
        for i in near[:6]:
            s = walls[i].project(point)
            sign = _hang(edges[i], s, blade, hot, g, solid, board) or _hang(edges[i], s, not blade, hot, g, solid, board)
            if sign:
                # a wall across the border belongs to the next district, which may have all it takes
                if not full(sign["x"], sign["z"]):
                    hung[district_of(sign["x"], sign["z"]).ID] += 1
                    seen[text].append((point.x, point.y))
                    signs.append({"t": text, **sign, "c": g.randrange(8)})
                break
    return signs, stacked, facing
