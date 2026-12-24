"""Landmarks, the Kabukicho gate, named areas and attribution for world.json."""
import math

import numpy as np
import shapely

from common import lines, overture, primary_name
from grid import WalkGrid
from districts import AREAS, DISTRICTS
from districts.shinjuku import GATE, ID, STATION_LANDMARKS

ATTRIBUTION = [
    "Building footprints and heights: PLATEAU 2023, MLIT Japan (CC BY 4.0), via Pacific Spatial Solutions",
    "Map data: © OpenStreetMap contributors (ODbL), via Overture Maps Foundation",
    "Shop names: Overture Maps Places (CDLA-Permissive 2.0)",
    "Underground station: PLATEAU 2025, MLIT Japan (CC BY 4.0)",
]

def ichibangai_gate(buildings) -> dict:
    """Where the Ichibangai gate stands, at the street mouth on the north side of Yasukuni-dori, and its name board."""
    street = [r["geom"] for r in overture("segment") if primary_name(r) == GATE["street"]]
    cut = shapely.LineString(GATE["cut"])
    hits = [p for line in street for p in shapely.get_parts(line.intersection(cut)) if p.geom_type == "Point"]
    mouth = min(hits, key=lambda p: abs(p.x - GATE["near_x"]))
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
    width = round(float(min(max(sum(reach) - 0.8, 7.0), 13.0)), 2)
    return {"x": round(float(centre[0]), 2), "z": round(float(centre[1]), 2),
            "ux": round(float(u[0]), 4), "uz": round(float(u[1]), 4), "width": width,
            "board": {"y": 7.1, "w": round(width * 0.75, 2), "h": 1.5}}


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


def landmarks(grid: WalkGrid, road_surface, gate: dict) -> list[dict]:
    """The landmark list; the first entry is the default spawn, looking at the Kabukicho gate."""
    out = []
    for district, (key, name, name_ja, target, stand, height) in [(d.ID, mark) for d in DISTRICTS for mark in d.LANDMARKS]:
        if stand is None:
            target = (gate["x"], gate["z"])
            stand = _across_the_road(gate, road_surface)
        sx, sz = stand
        if grid.component(sx, sz) != grid.main:
            sx, sz = grid.nearest_main(sx, sz)
        yaw = math.atan2(-(target[0] - sx), -(target[1] - sz))
        out.append({"id": key, "district": district, "name": name, "nameJa": name_ja,
                    "x": round(target[0], 1), "z": round(target[1], 1),
                    "spawn": [round(float(sx), 1), round(float(sz), 1), round(yaw, 3)], "height": height})
    return out


def station_landmarks(sheets: list) -> list[dict]:
    """The landmarks below ground, each on the sheet a walker there stands on: of stacked floors the highest."""
    out = []
    for key, name, name_ja, stand, target in STATION_LANDMARKS:
        floors = [(y, k) for k, s in enumerate(sheets) if (y := s.height(*stand)) is not None]
        yaw = math.atan2(-(target[0] - stand[0]), -(target[1] - stand[1]))
        out.append({"id": key, "district": ID, "name": name, "nameJa": name_ja, "x": target[0], "z": target[1],
                    "spawn": [*stand, round(yaw, 3)], "height": 3, "sheet": max(floors)[1]})
    return out


def view_clearance(marks: list[dict], gate: dict | None, width: float = 4.5):
    """Ground that street furniture leaves empty: behind and ahead of each spawn, and before the gate."""
    keep = [shapely.Point(gate["x"], gate["z"]).buffer(13.0)] if gate else []
    for mark in marks:
        x, z, yaw = mark["spawn"]
        ux, uz = -math.sin(yaw), -math.cos(yaw)
        # the camera stands a few metres behind the player and looks on past the first dozen metres ahead
        keep.append(shapely.LineString([(x - ux * 7.0, z - uz * 7.0), (x + ux * 14.0, z + uz * 14.0)]).buffer(width))
    return shapely.union_all(keep)


def districts() -> list[dict]:
    return [{"id": d.ID, "code": d.CODE, "name": d.NAME, "nameJa": d.NAME_JA, "box": d.BOX} for d in DISTRICTS]


def areas() -> list[dict]:
    return [{"name": n, "nameJa": ja, "x": x, "z": z, "r": r} for n, ja, x, z, r in AREAS]


def street_lines(roads) -> list:
    """Every line people treat as a street, for deciding which walls face one."""
    walk = [r["geom"] for r in overture("segment")
            if r["class"] in ("footway", "pedestrian") and not r.get("level_rules") and not r.get("road_flags")]
    return [r.line for r in roads] + [p for g in walk for p in lines(g)]
