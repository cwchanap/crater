"""Roads, ground layers, lane markings and the elevated rail deck, all from OpenStreetMap (via Overture)."""
import re
from collections import defaultdict
from dataclasses import dataclass
from functools import lru_cache

import numpy as np
import shapely
from shapely.ops import substring

import railway_track
import tiling
from area import BOUNDS
from common import bounds_box, lines, near, overture, polygons, primary_name
from districts import ESTATES, NARROW_STREETS, NO_LAWN, NO_RAIL, OVERHEAD, PATH_WIDTHS, WASTE_GROUND, WATERS
from districts.shinjuku import CONCOURSE
from scramble import painted
from ward_tiles import BRIDGES

DECK_TOP, DECK_UNDER = 6.0, 4.8
# the top of the rails, which lie on the deck
RAIL_TOP = DECK_TOP + 0.16
# The flat city has no footbridge or deck to dive under: a shorter "tunnel" (m) of a railway or main road stays open.
SHORT_RAIL_TUNNEL, SHORT_ROAD_TUNNEL = 40.0, 60.0

# half carriageway width in metres by road class: (one-way, two-way)
HALF_WIDTH = {
    "trunk": (6.0, 8.0), "primary": (5.8, 8.0), "secondary": (5.0, 7.0),
    "tertiary": (4.0, 5.5), "unclassified": (2.8, 3.2), "residential": (2.8, 3.0),
    "living_street": (2.5, 2.5), "service": (2.0, 2.0),
}
MAJOR = ("trunk", "primary", "secondary", "tertiary")
PATH_HALF = {"pedestrian": 3.0, "path": 1.2}
# Gaps narrower than twice this between lines of a major road (dual carriageways) become road.
CARRIAGEWAY_GAP = 7.0
# Endings of real street names; mapped ways are also named after taxi ranks, station exits, bridges and passages, and
# some have only the number that a ward or the city gave them (特別区道第990号路線), which no sign shows.
STREET_NAME = re.compile(
    r"(通り|街道|横丁|小路|番街|センター街|坂|アベニュー|ケヤキ並木|ロード|ストリート|(?<!地下)道|(?<!号)(?<!号路)線|の路| Avenue| Street)$")
# A few stretches have only an English name. Join them to the Japanese name on the rest of the same street.
STREET_ALIASES = {
    "Dogen-zaka Street": "道玄坂", "Organ-zaka": "オルガン坂", "Shibuya Pkwy.": "公園通り", "Umaya Road": "うまや道",
    "ニ番街": "二番街",
}
STREET_ENGLISH = {
    "MOA1番街": "MOA 1st Street", "MOA靖国通り": "MOA Yasukuni-dori", "MOA食堂横丁": "MOA Shokudo Yokocho",
    "一番街": "1st Street", "つつじ通り": "Tsutsuji-dori", "ギャラリー通り": "Gallery Street", "仲通り": "Naka-dori",
    "新宿中央通り": "Shinjuku Chuo-dori", "新宿停車場前線": "Shinjuku Station Street", "武蔵野通り": "Musashino-dori",
    "新宿ゴールデン街 G1通り": "Shinjuku Golden Gai G1 Street", "新宿センター街 思い出の抜け道": "Omoide no Nukemichi",
    "玉川上水・内藤新宿分水散歩道": "Tamagawa Josui Naito Shinjuku Walk", "角筈和泉町線": "Tsunohazu-Izumicho Line",
    "韓流第一通り": "Hallyu First Street", "都庁通り": "Tocho-dori", "要通り": "Kaname-dori",
    "公園通り": "Koen-dori", "旧大山街道": "Old Oyama-kaido", "スペイン坂": "Spain-zaka", "円山坂": "Maruyama-zaka",
    "間坂": "Ma-zaka", "ネッコ坂": "Nekko-zaka", "渋谷さくら坂": "Shibuya Sakura-zaka", "道玄坂小路": "Dogenzaka Koji",
    "裏渋谷通り": "Ura-Shibuya-dori", "渋谷リバーストリート": "Shibuya River Street", "とみはち通り": "Tomihachi-dori",
    "SAKURAストリート": "Sakura Street", "メトロ通り": "Metro Street", "夢二通り": "Yumeji-dori",
    "松涛文化村ストリート": "Shoto Bunkamura Street", "宇田川遊歩道": "Udagawa Promenade", "希望通り": "Kibo-dori",
    "野沢通り": "Nozawa-dori", "富ヶ谷1丁目通り": "Tomigaya 1-chome Street",
}
# Ground vertices lie on this grid (m): exact in float32, and small once compressed.
GRID = 1 / 16
# A planting bed of a few parking places (m2) reads as a carpet on the pavement, unless a lawn is this close (m).
SMALL_BED, BESIDE = 60.0, 4.0
# Where paths are of gravel, a narrower strip (m) between them and green is gravel too, not a kerb of pavement.
VERGE = 8.0
# Bridges in here are up in the air (skyways.py), where any other is as flat as the city.
UP_IN_THE_AIR = shapely.union_all([shapely.LineString(line).buffer(half, cap_style="flat") for line, half in OVERHEAD])
# Which layer wins where two claim the same face of the cut-up ground.
LAYER_ORDER = ("road", "concourse", "path", "gravel", "water", "park")


@lru_cache(maxsize=None)
def estates():
    """The walled grounds that nobody enters, which ESTATES names by their class and a point inside."""
    plots = [(row["class"], shapely.make_valid(row["geom"])) for row in overture("land_use")] if ESTATES else []
    named = [min((g for cls, g in plots if cls == kind and g.contains(shapely.Point(p))), key=lambda g: g.area) for kind, *p in ESTATES]
    ground = shapely.union_all(named)
    shapely.prepare(ground)
    return ground


@dataclass
class Road:
    line: object
    cls: str
    half: float
    oneway: bool
    name: str | None
    name_en: str | None
    connectors: list


def at_grade(row: dict) -> list:
    """The parts of a segment on the surface: not in a tunnel, indoors, below ground or far overhead."""
    geom = row["geom"]
    rail = row["subtype"] == "rail"
    short = SHORT_RAIL_TUNNEL if rail else SHORT_ROAD_TUNNEL if row["class"] in MAJOR else 0.0
    cuts, open_air = [], []
    flags = (row.get("road_flags") or []) + (row.get("rail_flags") or [])
    # tracks with a building over them are on the deck all the same, whether or not one entry says both
    covered = [tuple(f["between"] or (0.0, 1.0)) for f in flags if rail and "is_covered" in f["values"]]
    for flag in flags:
        values = flag["values"]
        span = tuple(flag["between"] or (0.0, 1.0))
        if "is_indoor" in values:
            cuts.append(span)
        elif "is_tunnel" in values and not any(a <= span[0] + 1e-6 and span[1] <= b + 1e-6 for a, b in covered):
            # a whole segment in a tunnel is a piece of a longer one
            passing_under = flag["between"] and (span[1] - span[0]) * geom.length < short
            (open_air if passing_under else cuts).append(span)
    # A railway's levels only say what crosses what; the upper floors of the bus terminal would be painted on the
    # ground.
    if not rail:
        overhead = 2 if row["class"] == "service" else 99
        cuts += [span for r in row.get("level_rules") or [] if r["value"] < 0 or r["value"] >= overhead
                 if (span := tuple(r["between"] or (0.0, 1.0))) not in open_air]
    keep, start = [], 0.0
    for a, b in sorted(cuts):
        if a > start:
            keep.append((start, a))
        start = max(start, b)
    if start < 1.0:
        keep.append((start, 1.0))
    parts = [geom if (a, b) == (0.0, 1.0) else substring(geom, a, b, normalized=True) for a, b in keep]
    if any("is_bridge" in flag["values"] for flag in flags):
        parts = [piece for p in parts for piece in lines(p.difference(UP_IN_THE_AIR))]
    if estates().intersects(geom):
        parts = [piece for p in parts for piece in lines(p.difference(estates()))]
    return [p for p in parts if p.geom_type == "LineString" and p.length > 1.0]


def segments(subtype: str, classes=None) -> list[tuple[dict, object]]:
    """(row, surface line) pairs of one segment subtype."""
    out = []
    for row in overture("segment"):
        if row["subtype"] == subtype and row["geom"].geom_type == "LineString" and (classes is None or row["class"] in classes):
            out += [(row, line) for line in at_grade(row)]
    return out


def street_name(row: dict) -> tuple[str | None, str | None]:
    """(Japanese, English) name of a segment, or (None, None) if it is not named like a street."""
    common = dict((row.get("names") or {}).get("common") or [])
    name, english = primary_name(row) or "", common.get("en")
    if name.isascii() and "ja" in common:
        name, english = common["ja"], english or name
    note = re.search(r"[(（](.*)[)）]", name)
    if note:  # "official name(nickname通り)", or a remark about one stretch
        name = note[1] if note[1].endswith("通り") else name[:note.start()]
    name = STREET_ALIASES.get(name, name)
    return (name, STREET_ENGLISH.get(name, english)) if ";" not in name and STREET_NAME.search(name) else (None, None)


def vehicle_roads() -> list[Road]:
    roads = []
    for row, line in segments("road", HALF_WIDTH):
        oneway = any(a["access_type"] == "denied" and (a["when"] or {}).get("heading") == "backward"
                     and not (a["when"] or {}).get("mode") for a in row["access_restrictions"] or [])
        cls = NARROW_STREETS.get(primary_name(row), row["class"])
        half = HALF_WIDTH[cls][0 if oneway else 1]
        if row["subclass"] == "link":
            half = 3.0
        if row["subclass"] == "alley":
            half = 1.5
        roads.append(Road(line, cls, half, oneway, *street_name(row),
                          [c["connector_id"] for c in row["connectors"] or []]))
    return roads


def road_area(roads: list[Road]):
    """Union of the buffered centrelines, with the gaps inside dual carriageways filled."""
    major = shapely.union_all([r.line.buffer(r.half, quad_segs=3) for r in roads if r.cls in MAJOR])
    major = major.buffer(CARRIAGEWAY_GAP, quad_segs=3).buffer(-CARRIAGEWAY_GAP, quad_segs=3)
    minor = shapely.union_all([r.line.buffer(r.half, quad_segs=3) for r in roads if r.cls not in MAJOR])
    return shapely.union(major, minor).intersection(bounds_box()).simplify(0.25)


def lanes(roads: list[Road]) -> list:
    """The small streets, where people walk on the road for want of a pavement."""
    major = shapely.union_all([r.line.buffer(r.half, quad_segs=3) for r in roads if r.cls in MAJOR])
    return [part for r in roads if r.cls not in MAJOR
            for part in polygons(r.line.buffer(r.half, cap_style="flat").difference(major))]


def rail_lines() -> list:
    """The surface railways; the Yamanote Line's tracks as its trains run on them (railway_track.py)."""
    left_out = shapely.union_all([shapely.box(*box) for box in NO_RAIL])
    rails = [line for row, line in segments("rail", ("standard_gauge", "narrow_gauge", "light_rail"))
             if not railway_track.is_ours(row)]
    rails += [shapely.LineString(line) for line in railway_track.tracks().values()]
    return [line for line in rails if not line.intersection(bounds_box()).within(left_out)]


def deck_area(rails: list):
    """The elevated slab that carries every surface railway."""
    slab = shapely.union_all([line.buffer(4.5, quad_segs=3) for line in rails])
    slab = slab.buffer(8, quad_segs=3).buffer(-8, quad_segs=3).intersection(bounds_box()).simplify(0.8)
    return shapely.union_all(polygons(slab, 250))


def park_area():
    """The mapped green, whole: the paths, ponds and roads through it are not cut out."""
    grown = ("park", "garden", "grass", "playground", "flowerbed", *WASTE_GROUND)
    green = [r["geom"] for r in overture("land_use") if r["class"] in grown]
    green += [r["geom"] for r in overture("land") if r["class"] in ("forest", "scrub", "shrubbery")]
    green = shapely.union_all([estates(), *(g for g in shapely.make_valid(np.array(green, dtype=object)) if g.area > 1)])
    return green.difference(shapely.union_all([shapely.box(*area) for area in NO_LAWN])).intersection(bounds_box())


def beaches():
    """The mapped sand along the water."""
    sand = [r["geom"] for r in overture("land") if r["class"] in ("beach", "sand")]
    return shapely.union_all(shapely.make_valid(np.array(sand, dtype=object))).intersection(bounds_box())


def water_area():
    classes = ("pond", "water", "river", "moat", "reservoir", "swimming_pool", *WATERS)
    wet = [r["geom"] for r in overture("water") if r["class"] in classes]
    return shapely.union_all(polygons(shapely.union_all(shapely.make_valid(np.array(wet, dtype=object))), 4))


def _without_small_beds(green):
    """`green` without the small beds that stand by no lawn."""
    parts = np.array(polygons(green), dtype=object)
    large = shapely.area(parts) >= SMALL_BED
    return shapely.union_all(parts[large | shapely.dwithin(parts, shapely.union_all(parts[large]), BESIDE)])


def ground_layers(road, deck, buildings, passage, paved, gravelled) -> dict:
    """Non-overlapping ground polygons per material name; `buildings` is the union of ground footprints, `paved` what
    is laid out as a path besides the mapped ones; within `gravelled` paths are of gravel."""
    box = bounds_box()
    park = park_area()
    water = water_area().intersection(box)
    road = road.difference(near(buildings, road, 1.0).buffer(0.15, join_style="mitre"))
    walkways = [line.buffer(PATH_HALF[row["class"]], quad_segs=2) for row, line in segments("road", PATH_HALF)]
    # those along a street are its pavement; those over water are bridges
    walkways += [line.buffer(1.3, quad_segs=2) for row, line in segments("road", ("footway", "steps"))
                 if line.intersects(park) or line.intersects(water)]
    # the widest are bridges and avenues that the map puts on other levels
    walkways += [r["geom"].buffer(PATH_WIDTHS[name] / 2, quad_segs=2) for r in overture("segment")
                 if r["subtype"] == "road" and (name := primary_name(r)) in PATH_WIDTHS]
    walkways += [r["geom"] for r in overture("land_use")
                 if r["class"] in ("pedestrian", "plaza") and r["geom"].geom_type.endswith("Polygon")]
    walkways += [span.intersection(water) for _, _, _, half, points in BRIDGES
                 if half and (span := shapely.LineString(points).buffer(half, cap_style="flat")).intersects(water)]
    concourse = shapely.union(deck.intersection(shapely.box(*CONCOURSE)), passage).difference(road)
    walked = shapely.union_all([*walkways, paved]).intersection(box).difference(road).difference(concourse)
    water = water.difference(road).difference(walked).difference(concourse)
    park = _without_small_beds(park.difference(road).difference(walked).difference(water).difference(concourse))
    bare = box.difference(shapely.union_all([road, walked, park, water, concourse]))
    gravel = walked.intersection(gravelled)
    closed = shapely.union(gravel, park.intersection(gravelled))
    closed = closed.buffer(VERGE / 2, quad_segs=2).buffer(-VERGE / 2, quad_segs=2)
    verge = closed.intersection(bare).intersection(gravel.buffer(VERGE, quad_segs=2))
    return {"road": road, "path": walked.difference(gravelled), "gravel": shapely.union(gravel, verge), "park": park,
            "water": water, "concourse": concourse, "sidewalk": bare.difference(verge)}


def partition(layers: dict, holes) -> dict:
    """The ground layers re-cut into polygons that share every edge and vertex, so no crack can show between them.

    All boundaries and the lines between the chunks (they are kind to triangulation and culling) are noded together on the
    vertex grid; each face of that drawing then goes to one layer, or to none inside the `holes` or beside the tiles of a strip.
    """
    x0, z0, x1, z1 = BOUNDS
    xs, zs = tiling.seams()
    cuts = [shapely.LineString([(x, z0), (x, z1)]) for x in xs] + [shapely.LineString([(x0, z), (x1, z)]) for z in zs]
    edges = [part.boundary for geom in [*layers.values(), holes] for part in polygons(geom)]  # a layer may be a mixed collection
    noded = shapely.union_all(edges + cuts, grid_size=GRID)
    faces = shapely.get_parts(shapely.polygonize(shapely.get_parts(noded)))
    inside = shapely.point_on_surface(faces)
    owner = np.full(len(faces), "sidewalk", dtype=object)
    for name in reversed(LAYER_ORDER):
        shapely.prepare(layers[name])
        owner[shapely.contains(layers[name], inside)] = name
    for outside in (holes, shapely.box(*BOUNDS).difference(bounds_box())):
        shapely.prepare(outside)
        owner[shapely.contains(outside, inside)] = None
    return {name: faces[owner == name].tolist() for name in layers}


def connector_points() -> dict:
    """Where each connector of a road segment lies."""
    points = {}
    for row, _ in segments("road", HALF_WIDTH):
        for c in row["connectors"] or []:
            if c["connector_id"] not in points:
                points[c["connector_id"]] = row["geom"].interpolate(c["at"], normalized=True)
    return points


def _junctions(roads: list[Road]) -> list[tuple[float, float, float]]:
    """(x, z, radius) of places where three or more carriageway arms meet."""
    arms = defaultdict(list)
    for road in roads:
        if road.cls == "service":
            continue
        for cid in road.connectors:
            arms[cid].append(road)
    points = connector_points()
    out = []
    for cid, members in arms.items():
        if cid not in points:
            continue
        p = points[cid]
        count = 0
        for road in members:
            end = min(p.distance(shapely.Point(road.line.coords[0])), p.distance(shapely.Point(road.line.coords[-1])))
            count += 1 if end < 1.0 else 2
        if count >= 3:
            out.append((p.x, p.y, max(r.half for r in members) + 2.0))
    return out


def _quad(center, along, length: float, width: float) -> list:
    """Rectangle of `length` along the unit vector `along`, as four [x, z] corners."""
    c, u = np.asarray(center), np.asarray(along)
    v = np.array((-u[1], u[0]))
    a, b = u * length / 2, v * width / 2
    return np.round([c - a - b, c - a + b, c + a + b, c + a - b], 2).tolist()


def _direction(line, s: float):
    a, b = line.interpolate(max(s - 0.5, 0)), line.interpolate(min(s + 0.5, line.length))
    d = np.array((b.x - a.x, b.y - a.y))
    return d / (np.linalg.norm(d) or 1.0)


def _lane_lines(road: Road) -> list[tuple[float, bool]]:
    """(offset from the centreline, dashed) for each painted line of a major road."""
    edge = road.half - 0.35
    if road.oneway:
        lanes = max(1, round(road.half * 2 / 3.4))
        inner = [(-road.half + road.half * 2 * i / lanes, True) for i in range(1, lanes)]
    else:
        inner = [(0.0, False)]
        if road.half >= 6:
            inner += [(road.half / 2, True), (-road.half / 2, True)]
    return inner + [(edge, False), (-edge, False)]


def lane_centres(road: Road) -> list[float]:
    """Offsets from the centreline of the middle of each painted lane, the same on both sides."""
    marks = sorted(offset for offset, _ in _lane_lines(road))
    return [(a + b) / 2 for a, b in zip(marks, marks[1:])]


def _paint(road: Road) -> list:
    quads = []
    for offset, dashed in _lane_lines(road):
        for line in lines(road.line.offset_curve(offset) if offset else road.line):
            if dashed:
                for s in np.arange(1.0, line.length - 3.0, 9.0):
                    mid = line.interpolate(s + 1.5)
                    quads.append(_quad((mid.x, mid.y), _direction(line, s + 1.5), 3.0, 0.15))
            else:
                for s in np.arange(0.0, line.length, 8.0):
                    a, b = line.interpolate(s), line.interpolate(min(s + 8.0, line.length))
                    d = np.array((b.x - a.x, b.y - a.y))
                    length = np.linalg.norm(d)
                    if length > 0.5:
                        quads.append(_quad(((a.x + b.x) / 2, (a.y + b.y) / 2), d / length, length, 0.15))
    return quads


def _crossed(quad: list, major: list[Road], tree) -> bool:
    """True where the paint lies on another carriageway running in a clearly different direction."""
    centre = shapely.Point(np.mean(quad, axis=0))
    along = np.subtract(quad[3], quad[0])
    along /= np.linalg.norm(along) or 1.0
    for i in tree.query(centre, predicate="dwithin", distance=8.5):
        road = major[i]
        if road.line.distance(centre) < road.half + 0.5:
            if abs(float(along @ _direction(road.line, road.line.project(centre)))) < 0.9:
                return True
    return False


def _sparse(quads: list, gap: float) -> list:
    """Drop quads whose centre nearly repeats an earlier one (crossings mapped twice)."""
    cells = defaultdict(list)
    out = []
    for quad in quads:
        x, z = np.mean(quad, axis=0)
        i, j = int(x // 2), int(z // 2)
        if any(np.hypot(x - a, z - b) < gap for di in (-1, 0, 1) for dj in (-1, 0, 1) for a, b in cells[i + di, j + dj]):
            continue
        cells[i, j].append((x, z))
        out.append(quad)
    return out


def crossing_lines(roads: list[Road], tree, scrambles: list) -> list:
    """Mapped crosswalks, plus a line across the road for each crossing point that has none. What is mapped at one of
    the `scrambles` is left out: it has zebras of its own."""
    walks = [line for row, line in segments("road", ("footway",)) if row["subclass"] == "crosswalk"]
    mapped = shapely.union_all(walks)
    for row in overture("infrastructure"):
        if row["class"] not in ("crossing", "pedestrian_crossing") or mapped.distance(row["geom"]) < 7:
            continue
        p = row["geom"].centroid
        road = roads[tree.nearest(p)]
        if road.line.distance(p) > road.half + 1:
            continue
        s = road.line.project(p)
        u = _direction(road.line, s)
        c = road.line.interpolate(s)
        n = np.array((-u[1], u[0])) * road.half
        walks.append(shapely.LineString([(c.x - n[0], c.y - n[1]), (c.x + n[0], c.y + n[1])]))
    zones = shapely.union_all([s.zone for s in scrambles])
    return [w for w in walks if not zones.contains(w.interpolate(0.5, normalized=True))]


def _carried_on(line, road, ends, beyond: float):
    """`line` carried on straight from those of its `ends` that are on `road` until it is off it, and `beyond` metres
    further, if that is not far: a mapped crosswalk may stop well short of the kerb of the road as drawn."""
    pts = np.array(line.coords)
    for end, inner in ((0, 1), (-1, -2)):
        if end not in ends or not road.intersects(shapely.Point(pts[end])):
            continue
        u = pts[end] - pts[inner]
        u /= np.linalg.norm(u) or 1.0
        # a corner of a scramble is some 10 m on
        for d in np.arange(0.25, 12.0, 0.25):
            if not road.intersects(shapely.Point(pts[end] + u * d)):
                pts[end] += u * (d + beyond)
                break
    return shapely.LineString(pts)


def crosswalks(roads: list[Road], road, scrambles: list, beyond: float = 0.0) -> list:
    """The crosswalks, but for those of the `scrambles`, as they are painted and walked: one mapped twice counts once, halves
    that face each other over a median are joined, and every other end is carried on to the kerb of `road`."""
    kept = []
    tree = shapely.STRtree([r.line for r in roads])
    for line in sorted(crossing_lines(roads, tree, scrambles), key=lambda c: -c.length):
        near = shapely.union_all([k.buffer(1.0) for k in kept if k.distance(line) < 1.0])
        if line.difference(near).length > 1.0:
            kept.append(line)

    if not kept:
        return []

    # each end with the way it points
    ends = [(np.array(c.coords[i]), np.subtract(c.coords[i], c.coords[j])) for c in kept for i, j in ((0, 1), (-1, -2))]
    ends = [(p, u / (np.linalg.norm(u) or 1.0)) for p, u in ends]
    points = shapely.points([p for p, _ in ends])
    near = shapely.STRtree(points)
    bridges, joined = [], set()
    for i, (a, u) in enumerate(ends):
        for j in sorted(near.query(points[i], predicate="dwithin", distance=10.0)):
            b, v = ends[j]
            if j // 2 <= i // 2 or not (road.intersects(points[i]) and road.intersects(points[j])):
                continue
            over = b - a
            gap = np.linalg.norm(over)
            if gap <= 0.5:
                # two that meet at an angle, like the corners of a scramble, each go on to their own kerb
                if u @ v >= -0.5:
                    continue
            else:
                # in line across a wide gap; across a narrow one the halves may also be staggered, even side by side
                # for a metre or two, or bend
                in_line = u @ over > 0.9 * gap and -(v @ over) > 0.9 * gap
                staggered = gap <= 5.0 and u @ v < -0.5 and u @ over > -2.0 and v @ over < 2.0
                if not (in_line or staggered):
                    continue
                bridges.append(shapely.LineString([a, b]))
            joined |= {i, int(j)}
    return bridges + [_carried_on(c, road, [e for k, e in enumerate((0, -1)) if 2 * n + k not in joined], beyond)
                      for n, c in enumerate(kept)]


def _zebra(walk, roads: list[Road], tree) -> list:
    """The stripes of a crosswalk. They lie along the road, or across the way people walk if that is so far from square
    to the road that stripes along it would run together into a solid line."""
    found = []
    for s in np.arange(0.6, walk.length - 0.4, 0.95):
        p = walk.interpolate(s)
        road = roads[tree.nearest(p)]
        if road.line.distance(p) <= road.half + 2 and road.cls != "service":
            found.append((p, _direction(road.line, road.line.project(p)), _direction(walk, s)))
    # all of them one way, as the road may bend or be another one along the walk
    askew = any(abs(float(along @ way)) > 0.75 for _, along, way in found)
    return [_quad((p.x, p.y), np.array((-way[1], way[0])) if askew else along, 3.6, 0.45) for p, along, way in found]


def markings(roads: list[Road], road_poly, scrambles: list) -> list:
    """Painted quads: lane lines away from junctions, and the zebra stripes and stop lines of the crosswalks."""
    major = [r for r in roads if r.cls in MAJOR]
    paint = [q for r in major for q in _paint(r)]
    centres = shapely.points(np.reshape([np.mean(q, axis=0) for q in paint], (-1, 2)))
    junctions = shapely.union_all([shapely.Point(x, z).buffer(rad, quad_segs=3) for x, z, rad in _junctions(roads)])
    tree = shapely.STRtree([r.line for r in roads])
    crossings = crossing_lines(roads, tree, scrambles)
    zebra_zone = shapely.union_all([*(c.buffer(3.0, cap_style="flat") for c in crossings),
                                    *(s.bare for s in scrambles)])
    # a long line that only reaches into one of a scramble's zebras goes too
    zebras = shapely.union_all(painted(scrambles))
    shapely.prepare(junctions)
    shapely.prepare(zebra_zone)
    shapely.prepare(zebras)
    drop = shapely.contains(junctions, centres) | shapely.contains(zebra_zone, centres)
    drop |= shapely.intersects(zebras, [shapely.Polygon(q) for q in paint])
    major_tree = shapely.STRtree([r.line for r in major])
    paint = [q for q, d in zip(paint, drop) if not d and not _crossed(q, major, major_tree)]

    shapely.prepare(road_poly)
    stripes = []
    # the paint reaches as far as people walk
    for walk in crosswalks(roads, road_poly, scrambles):
        stripes += _zebra(walk, roads, tree)
    for walk in crossings:
        mid = walk.interpolate(0.5, normalized=True)
        road = roads[tree.nearest(mid)]
        if road.cls not in MAJOR or road.line.distance(mid) > road.half + 1:
            continue
        s = road.line.project(mid)
        u = _direction(road.line, s)
        c = road.line.interpolate(s)
        for heading in (u,) if road.oneway else (u, -u):
            left = np.array((heading[1], -heading[0]))
            lo = -road.half + 0.4 if road.oneway else 0.15
            centre = np.array((c.x, c.y)) - heading * 3.6 + left * (lo + road.half - 0.4) / 2
            stripes.append(_quad(centre, left, road.half - 0.4 - lo, 0.4))
    paint += _sparse(stripes, 0.75)
    if not paint:
        return []
    inside = shapely.contains(road_poly, shapely.points([np.mean(q, axis=0) for q in paint]))
    return [q for q, ok in zip(paint, inside) if ok]


def columns(deck, road, buildings, keep_clear) -> list:
    """(x, z) of the pillars under the deck, away from streets, footways, buildings and `keep_clear`."""
    if deck.is_empty:
        return []
    feet = shapely.union_all([line for _, line in segments("road", ("footway", "pedestrian", "path", "steps"))])
    x0, z0, x1, z1 = deck.bounds
    xs, zs = np.meshgrid(np.arange(x0 + 2, x1, 11.0), np.arange(z0 + 2, z1, 11.0))
    pts = shapely.points(xs.ravel(), zs.ravel())
    core = deck.buffer(-1.2)
    shapely.prepare(core)
    pts = pts[shapely.contains(core, pts)]
    for avoid, gap in ((road, 1.2), (feet, 2.0), (buildings, 1.5), (keep_clear, 1.0)):
        shapely.prepare(avoid)
        pts = pts[~shapely.dwithin(avoid, pts, gap)]
    return [[round(p.x, 2), round(p.y, 2)] for p in pts]


def tracks(rails: list, deck) -> list:
    """Track centrelines on top of the deck, as [x, z] point lists."""
    on_deck = [part for line in rails for part in lines(line.intersection(deck.buffer(-1.0)))]
    return [np.round(p.simplify(0.05).coords, 2).tolist() for p in on_deck if p.length > 4]


def street_names(roads: list[Road]) -> list:
    """Named streets as polylines for the game's "where am I" label."""
    named = defaultdict(list)
    english = {}
    walkable = [(*street_name(row), line) for row, line in segments("road", ("pedestrian", "footway"))]
    for name, name_en, line in [(r.name, r.name_en, r.line) for r in roads] + walkable:
        if name:
            named[name].append(line)
            if name_en:
                english[name] = name_en
    out = []
    for name in sorted(named):
        merged = shapely.line_merge(shapely.union_all(named[name])).intersection(bounds_box())
        for part in lines(merged):
            if part.length > 15:
                entry = {"name": name}
                if name in english:
                    entry["nameEn"] = english[name]
                entry["points"] = np.round(part.simplify(1.5).coords, 1).ravel().tolist()
                out.append(entry)
    return out
