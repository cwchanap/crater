"""Landmarks (with good spawn points), named areas and attribution for world.json."""
import math

import numpy as np
import shapely

from common import lines, overture, primary_name
from grid import WalkGrid

ATTRIBUTION = [
    "Building footprints and heights: PLATEAU 2023, MLIT Japan (CC BY 4.0), via Pacific Spatial Solutions",
    "Map data: © OpenStreetMap contributors (ODbL), via Overture Maps Foundation",
    "Shop names: Overture Maps Places (CDLA-Permissive 2.0)",
]

AREAS = [
    ("Kabukicho", "歌舞伎町", 170, -555, 210), ("Golden Gai", "ゴールデン街", 378, -430, 60),
    ("Omoide Yokocho", "思い出横丁", -82, -340, 55), ("Seibu-Shinjuku", "西武新宿", -30, -610, 90),
    ("Shinjuku East Exit", "新宿駅東口", 130, -170, 150), ("Shinjuku West Exit", "新宿駅西口", -190, -30, 170),
    ("Shinjuku South Exit", "新宿駅南口", 0, 200, 180), ("Nishi-Shinjuku", "西新宿", -580, 0, 420),
    ("Shinjuku Central Park", "新宿中央公園", -1000, 60, 220), ("Shinjuku 3-chome", "新宿三丁目", 410, -110, 220),
    ("Shinjuku 2-chome", "新宿二丁目", 700, -130, 190), ("Shinjuku Gyoen", "新宿御苑", 640, 400, 330),
    ("Yoyogi", "代々木", 80, 470, 280), ("Kita-Shinjuku", "北新宿", -600, -720, 380),
    ("Hyakunincho", "百人町", 60, -870, 200),
]

# id, name, Japanese name, (x, z), where to stand (None: find the best view), preferred view distance, height
_LANDMARKS = [
    ("kabukicho_gate", "Kabukicho Ichibangai Gate", "歌舞伎町一番街", None, None, 0, 8),
    ("golden_gai", "Golden Gai", "ゴールデン街", (380, -415), (342.5, -430.5), 0, 10),
    ("omoide_yokocho", "Omoide Yokocho", "思い出横丁", (-90.8, -341), (-95.2, -374.5), 0, 8),
    ("east_exit", "Shinjuku Station East Exit", "新宿駅東口", (60, -112), (124, -112), 0, 35),
    ("kabukicho_tower", "Tokyu Kabukicho Tower", "東急歌舞伎町タワー", (13, -652), (84, -612), 0, 225),
    ("hanazono", "Hanazono Shrine", "花園神社", None, None, 16, 12),
    ("isetan", "Isetan Shinjuku", "伊勢丹新宿店", (372, -142), (411, -97), 0, 40),
    ("cocoon", "Mode Gakuen Cocoon Tower", "モード学園コクーンタワー", (-322, -177), None, 130, 204),
    ("tocho", "Tokyo Metropolitan Government Building", "東京都庁", (-795, 55), None, 180, 243),
    ("chuo_park", "Shinjuku Central Park", "新宿中央公園", (-975, 75), (-935, 45), 0, 12),
    ("docomo", "NTT Docomo Yoyogi Building", "NTTドコモ代々木ビル", (237, 622), (372, 252), 0, 272),
    ("gyoen", "Shinjuku Gyoen, Shinjuku Gate", "新宿御苑 新宿門", (752, 188), (763, 174), 0, 6),
]


def ichibangai_gate(road_surface, buildings) -> dict:
    """Where the Ichibangai arch stands: the street mouth on the north side of Yasukuni-dori."""
    street = [r["geom"] for r in overture("segment") if primary_name(r) == "歌舞伎町一番街通り"]
    cut = shapely.LineString([(-60, -428), (140, -428)])
    hits = [p for line in street for p in shapely.get_parts(line.intersection(cut)) if p.geom_type == "Point"]
    mouth = min(hits, key=lambda p: abs(p.x - 46))
    line = min(street, key=lambda s: s.distance(mouth))
    s = line.project(mouth)
    a, b = line.interpolate(max(s - 4, 0)), line.interpolate(min(s + 4, line.length))
    u = np.array((b.x - a.x, b.y - a.y))
    u /= np.linalg.norm(u)
    if u[1] > 0:
        u = -u  # point north, up the street
    side = np.array((-u[1], u[0]))
    centre = np.array((mouth.x, mouth.y))
    reach = []
    for sign in (1, -1):
        ray = shapely.LineString([centre, centre + side * sign * 10])
        hit = ray.intersection(buildings)
        reach.append(10.0 if hit.is_empty else hit.distance(shapely.Point(centre)))
    centre = centre + side * (reach[0] - reach[1]) / 2
    return {"x": round(float(centre[0]), 2), "z": round(float(centre[1]), 2),
            "ux": round(float(u[0]), 4), "uz": round(float(u[1]), 4),
            "width": round(float(min(max(sum(reach) - 0.8, 7.0), 13.0)), 2)}


def shrine_torii(grid: WalkGrid) -> dict:
    """A gate on the open ground east of the main hall, approached walking west."""
    x, z = grid.nearest_main(446.0, -388.0)
    return {"x": round(x, 1), "z": round(z, 1), "ux": -1.0, "uz": 0.0, "width": 5.0}


def _best_view(grid: WalkGrid, buildings_tree, footprints, target, distance: float):
    """A free point about `distance` metres away with the least in the way."""
    tx, tz = target
    own = shapely.Point(tx, tz).buffer(45)
    best, best_score = None, math.inf
    for radius in np.arange(distance * 0.75, distance * 1.35, 10.0):
        for angle in np.arange(0, 2 * math.pi, math.radians(6)):
            x, z = tx + radius * math.cos(angle), tz + radius * math.sin(angle)
            if grid.component(x, z) != grid.main:
                continue
            here = shapely.Point(x, z)
            sight = shapely.LineString([(x, z), (tx, tz)]).difference(own)
            blocked = sum(sight.intersection(footprints[i]).length
                          for i in buildings_tree.query(sight, predicate="intersects"))
            room = min((here.distance(footprints[i]) for i in buildings_tree.query(here.buffer(8))), default=8.0)
            score = blocked * 3 + abs(radius - distance) * 0.2 + (8.0 - min(room, 8.0)) * 3
            if score < best_score:
                best, best_score = (x, z), score
    return best


def _across_the_road(gate: dict, road_surface) -> tuple[float, float]:
    """Walk back from the gate, over the avenue, to the pavement on the far side."""
    shapely.prepare(road_surface)
    crossed = False
    for d in np.arange(2.0, 80.0, 0.5):
        x, z = gate["x"] - gate["ux"] * d, gate["z"] - gate["uz"] * d
        on_road = road_surface.contains(shapely.Point(x, z))
        if crossed and not on_road:
            return x - gate["ux"] * 1.5, z - gate["uz"] * 1.5
        crossed |= on_road and d > 6
    raise ValueError("no pavement opposite the Kabukicho gate")


def landmarks(grid: WalkGrid, obstacles: list, road_surface, gate: dict, torii: dict) -> list[dict]:
    """The landmark list; the first entry is the default spawn, looking at the Kabukicho gate."""
    tree = shapely.STRtree(obstacles)
    out = []
    for key, name, name_ja, target, stand, distance, height in _LANDMARKS:
        if key == "kabukicho_gate":
            target = (gate["x"], gate["z"])
            stand = _across_the_road(gate, road_surface)
        elif key == "hanazono":
            target = (torii["x"], torii["z"])
            stand = (torii["x"] - torii["ux"] * distance, torii["z"] - torii["uz"] * distance)
        if stand is None:
            stand = _best_view(grid, tree, obstacles, target, distance)
        sx, sz = stand
        if grid.component(sx, sz) != grid.main:
            sx, sz = grid.nearest_main(sx, sz)
        yaw = math.atan2(-(target[0] - sx), -(target[1] - sz))
        out.append({"id": key, "name": name, "nameJa": name_ja, "x": round(target[0], 1), "z": round(target[1], 1),
                    "spawn": [round(float(sx), 1), round(float(sz), 1), round(yaw, 3)], "height": height})
    return out


def view_clearance(marks: list[dict], gate: dict):
    """Ground that street furniture leaves empty: around each spawn, in front of it, and before the gate."""
    keep = [shapely.Point(gate["x"], gate["z"]).buffer(13.0)]
    for mark in marks:
        x, z, yaw = mark["spawn"]
        ahead = (x - math.sin(yaw) * 16.0, z - math.cos(yaw) * 16.0)
        keep.append(shapely.Point(x, z).buffer(4.0))
        keep.append(shapely.LineString([(x, z), ahead]).buffer(3.0))
    return shapely.union_all(keep)


def areas() -> list[dict]:
    return [{"name": n, "nameJa": ja, "x": x, "z": z, "r": r} for n, ja, x, z, r in AREAS]


def street_lines(roads) -> list:
    """Every line people treat as a street, for deciding which walls face one."""
    walk = [r["geom"] for r in overture("segment")
            if r["class"] in ("footway", "pedestrian") and not r.get("level_rules") and not r.get("road_flags")]
    return [r.line for r in roads] + [p for g in walk for p in lines(g)]
