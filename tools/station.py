"""The underground station's plan (docs/station.md): data/raw/station.parquet -> public/world/station.json.

prepare.py calls build() and takes from it what the street needs; the meshes of station.glb are collected by
station_mesh.py from the same result.
"""
import json
from dataclasses import dataclass

import numpy as np
import shapely

from area import OUT, WORK
from districts.shinjuku import STATION_AREAS, STATION_CLOSED, STATION_EXITS, STATION_GATES, STATION_OPEN, WEST_STAIR
from station_exits import Exit, level_mouth, opening, top_elevation, top_sheet, uphill, way_out, west_stair
from station_guide import Network, signs, walk_lines
from station_mesh import collect, lookup_ceiling, surveyed_ceilings
from station_floor import TOP, Floor, Sheet, assign, below, bridges, connected, from_survey, mesh, shut_stairs
from station_survey import Street, load
from station_walls import Faces, Passages, Piece, classify, distinct, merge, merge_levels, outline, partitions_inside, stand

# m a row of ticket gates stands inside the opening it closes
GATE_INSET = 0.9

# m: how far out of a way out the ground is kept clear
APRON = 2.0


@dataclass
class Station:
    survey: dict
    street: Street
    sheets: list[Sheet]
    exits: list[Exit]
    removed: list[Floor]  # the closed stairs
    pieces: list[list[Piece]]  # per sheet
    walls: list[list[np.ndarray]]  # per sheet, polylines of (x, floor y, z)
    gates: list[list]  # per sheet, the segments of the gate rows
    headroom: list[float]

    @property
    def holes(self) -> list[shapely.Polygon]:
        return [e.hole for e in self.exits]

    @property
    def aprons(self) -> list[shapely.Polygon]:
        """The ground just outside each way out, which nothing may stand on."""
        out = []
        for e in self.exits:
            a, b, away = e.mouth
            out.append(shapely.Polygon([a, b, b + away * APRON, a + away * APRON]))
        return out

    @property
    def parapets(self) -> list[shapely.Polygon]:
        return [p for e in self.exits for p in e.parapets]


def floor_sheets(survey: dict, street: Street) -> tuple[list[Sheet], list[Floor], Exit]:
    floors = from_survey(survey["FloorSurface"], street)
    floors, removed = shut_stairs(floors, STATION_CLOSED)
    floors = [part for f in floors for part in below(f, TOP)]
    floors, west_exit = west_stair(WEST_STAIR, floors)
    floors += bridges(floors)
    return [mesh(part) for part in assign(connected(floors))], removed, west_exit


def in_the_way(ring: np.ndarray, cut: shapely.Polygon) -> bool:
    """Is this face of the survey one that the game leaves out?"""
    centre = ring[:, [0, 2]].mean(axis=0)
    return (any(np.hypot(*(centre - at)) < 0.8 for at in STATION_OPEN)
            or cut.intersects(shapely.LineString(ring[:, [0, 2]])))


def gate_rows(sheet: Sheet, pieces: list[Piece]) -> list:
    """Rows of ticket gates just inside the openings marked for them, reaching from side wall to side wall."""
    rows = []
    found = [p for p in pieces if p.kind == "gate"]
    inner = sheet.shape.buffer(-0.02)
    for line in merge([(p.a, p.b) for p in found]):
        for a, b in zip(line[:-1], line[1:]):
            length = float(np.linalg.norm(b - a))
            if length < 2.0:
                continue
            along = (b - a) / length
            middle = (a + b) / 2
            out = min(found, key=lambda p: float(np.linalg.norm((p.a + p.b) / 2 - middle))).out
            row = shapely.LineString([a - out * GATE_INSET - along * 1.5, b - out * GATE_INSET + along * 1.5])
            for part in shapely.get_parts(row.intersection(inner)):
                ends = shapely.get_coordinates(part)
                if part.length > 1.8:
                    rows.append((ends[0], ends[-1]))
    return rows


def ceiling_over(surfaces: list[np.ndarray], street: Street):
    """Returns f(x, z, floor) -> y of the lowest surveyed ceiling that clears a head there, or None."""
    _, planes, tree = surveyed_ceilings(surfaces, street)

    def at(x: float, z: float, floor: float) -> float | None:
        best = None
        for i in tree.query(shapely.Point(x, z), predicate="intersects"):
            y = float(planes[i] @ (1, x, z))
            if floor + 1.8 < y < floor + 8.0 and (best is None or y < best):
                best = y
        return best

    return at


def headroom(sheet: Sheet, ceiling) -> float:
    """The lowest usual height of the ceiling above the floor of a sheet."""
    a, b, c = (sheet.corners[:, i] for i in range(3))
    area = np.abs(np.cross(b - a, c - a)[:, 1]) / 2
    centres = sheet.corners.mean(axis=1)
    pick = np.random.default_rng(1).choice(len(area), min(600, len(area)), p=area / area.sum())
    found = [(y - f) for x, f, z in centres[pick] if (y := ceiling(x, z, f)) is not None]
    return round(float(np.clip(np.percentile(found, 10), 2.5, 3.2)), 2) if found else 2.6


def build() -> Station:
    survey = load()
    street = Street([(x, z, top_elevation(survey["FloorSurface"], (x, z))) for (x, z), _ in STATION_EXITS])
    sheets, removed, west_exit = floor_sheets(survey, street)

    exits = [Exit(np.array(at), name) for at, name in STATION_EXITS]
    for e in exits:
        e.uphill = uphill(sheets, e.at)
    exits.append(west_exit)
    for e in exits:
        e.sheet = top_sheet(sheets, e.at)
        e.hole = opening(sheets, e.at)

    # the made-up stair goes through whatever stood where it now climbs
    cut = shapely.LineString([np.asarray(WEST_STAIR["foot"]) - west_exit.uphill * 1.0, west_exit.at]).buffer(
        WEST_STAIR["width"] / 2 - 0.1, cap_style="flat")
    for kind in ("InteriorWallSurface", "IntBuildingInstallation", "Door"):
        survey[kind] = [r for r in survey[kind] if not in_the_way(r, cut)]
    partitions = Faces(survey["InteriorWallSurface"] + survey["IntBuildingInstallation"], street)
    closures = Faces(survey["ClosureSurface"], street)

    pieces, walls, gates = [], [], []
    for k, sheet in enumerate(sheets):
        found = outline(sheet)
        classify(found, sheets, partitions, closures, removed, exits, STATION_GATES)
        rows = gate_rows(sheet, found)
        inside = distinct(partitions_inside(sheet, partitions))
        walls.append(merge_levels([p.ends() for p in found if p.kind not in ("open", "mouth")] + stand(inside + rows, sheet)))
        pieces.append(found)
        gates.append(rows)
    every = [p for found in pieces for p in found]
    for e in exits:
        way_out(e, every)
        level_mouth(e, sheets)

    ceiling = ceiling_over(survey["CeilingSurface"], street)
    return Station(survey, street, sheets, exits, removed, pieces, walls, gates,
                   [headroom(s, ceiling) for s in sheets])


def areas() -> list[dict]:
    out = []
    for name, ja, level, (x0, z0, x1, z1) in STATION_AREAS:
        out.append({"name": name, "nameJa": ja, "level": level, "ring": [x0, z0, x1, z0, x1, z1, x0, z1]})
    return out


def flat(values) -> list[float]:
    return np.round(np.asarray(values, float), 3).ravel().tolist()


def sheet_data(station: Station) -> list[dict]:
    return [{"id": f"s{k}", "points": flat(s.points), "triangles": s.triangles.ravel().tolist(),
             "walls": [np.round(w[:, [0, 2]], 2).ravel().tolist() for w in station.walls[k]],
             "wallFloors": [np.round(w[:, 1], 2).tolist() for w in station.walls[k]],
             "headroom": station.headroom[k]} for k, s in enumerate(station.sheets)]


def write(station: Station) -> None:
    """station.json, and the faces of the model for the Blender step."""
    faces = collect(station)
    passages = Passages(station.sheets, station.walls)
    for name in ("wall", "pillar", "shopfront", "shutter"):
        faces[name] = [part for face in faces[name] for part in passages.cut(face)]
    for name, found in faces.items():
        if name != "gate":
            faces[name] = [[tuple(round(float(v), 3) for v in p) for p in f] for f in found]
    faces["gate"] = [([tuple(round(float(v), 3) for v in p) for p in f], c) for f, c in faces["gate"]]
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "station_mesh.json").write_text(json.dumps(faces, separators=(",", ":")))

    sheets = sheet_data(station)
    net = Network(station.sheets, sheets, lookup_ceiling(faces["ceiling"]))
    holes = [flat(np.asarray(h.exterior.coords)[:-1]) for h in station.holes]
    data = {"sheets": sheets, "holes": holes, "walks": walk_lines(net), "signs": signs(net, station.exits),
            "areas": areas()}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "station.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    station = build()
    write(station)
    print(f"station: {len(station.sheets)} sheets, {sum(len(s.triangles) for s in station.sheets)} floor triangles, "
          f"{len(station.exits)} ways out, {(OUT / 'station.json').stat().st_size / 1e3:.0f} kB")
