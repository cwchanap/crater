"""What the game is told of the Marunouchi Line (marunouchi.py): its trains, the floors of its stations and what hangs in
them, as railway.py has it of the lines on viaducts."""
import numpy as np
import shapely

import marunouchi as metro
import metro_stairs
import railway_track as rt
from metro_stairs import Stair
from monuments_shinjuku import lanes
from railway import _gate, _train
from railway_signs import _sign

# s on the game's clock at which the first train sets out from either end
OFFSETS = {"east": 20, "west": 75}
BOUND = {"east": metro.EAST, "west": metro.WEST}
# m between two points of a written track, whose heights the game has at those
DENSE = 12.0
# m over a floor to the middle of what hangs there, of the name over a row of gates, and of the names on the walls
HUNG, OVER_GATES, ON_WALL = 2.55, 2.57, 1.75
# m over the floor at the head of Shinjuku's stairs to the middle of the upper board on the wall ahead
AHEAD = 1.7
# m along a platform from one name board to the next
NAMES = 19.0


def fare(km: float) -> int:
    return next(yen for most, yen in metro.FARES if round(km, 1) <= most)


def _along(s: metro.Station, stair: Stair) -> int:
    """1 for stairs that climb the way to Tokyo, -1 for those that climb against it."""
    return 1 if stair.u @ s.way(0.0) > 0 else -1


def _spread(i: int, count: int, width: float) -> float:
    return (i - (count - 1) / 2) * (width + 0.06)


def _numbered(face: metro.Face) -> dict:
    return {"platform": face.number, **({} if face.track else {"color": metro.GINZA_LINE["color"]})}


def _said(face: metro.Face) -> dict:
    return {**_numbered(face), "ja": f"{face.number}番線 {face.bound[1]}", "en": f"{face.number}  {face.bound[0]}"}


def _to_the_right(station: metro.Station, floor: metro.Floor, normal) -> list:
    """The faces of a platform from the left to the right of whoever reads a sign that looks along `normal`."""
    right = np.array((normal[1], -normal[0]))
    middle = np.asarray(floor.plan.centroid.coords[0])

    def across(face: metro.Face) -> float:
        line = station.side_line(floor, face)
        return float((rt.at(line, rt.along(line, middle)) - middle) @ right)

    return sorted(floor.faces, key=across)


def _boards(index: int, station: metro.Station, floor: metro.Floor, at, normal, y: float, kind: str, arrow: str | None = None,
            stacked: bool = False) -> list:
    """Side by side, or `stacked` one under the other, a board for each face of a platform."""
    faces = _to_the_right(station, floor, normal)
    right = np.array((normal[1], -normal[0]))
    out = []
    width = 1.9 if stacked else 2.1 if len(faces) > 1 else 2.4
    for i, face in enumerate(faces):
        across, down = (0.0, 0.52 * i) if stacked else (_spread(i, len(faces), width), 0.0)
        said = {**_numbered(face), "ja": face.bound[1], "en": face.bound[0]} if kind == "way" or face.track else _said(face)
        out.append(_sign(kind if face.track or kind == "way" else "platform", index, at + right * across, y - down,
                         normal, width, 0.5, **said, **({"arrow": arrow} if arrow else {})))
    return out


def _platform_signs(index: int, station: metro.Station, floor: metro.Floor) -> list:
    stop, out = station.stop, []
    taken = shapely.union_all([stair.rect(-3.0, stair.run + 3.0, 1.0) for stair in [*floor.up, *floor.down]]
                              + [post.buffer(1.0) for post in floor.standing])
    a, b = stop.half
    near, far = station._edges(floor)
    for n, s in enumerate(np.arange(-a + 9.0, b - 8.0, NAMES / 2)):
        way = station.way(s)
        right = np.array((-way[1], way[0]))
        middle = station.at(s, (near(s) + far(s)) / 2)
        hung = not taken.intersects(shapely.Point(middle))
        if n % 2 == 0 and len(floor.faces) == 2 and hung:
            # over the middle of an island, to be read from the trains on either side
            for k in (1, -1):
                out.append(_sign("name", index, middle + right * k * 0.04, floor.level + HUNG, right * k, 1.8, 0.62,
                                 ja=stop.name_ja, en=stop.name))
        elif n % 2 == 0 and len(floor.faces) == 1 and floor.roof is not None:
            # on the wall behind a platform beside the tracks, where no stairs stand before it
            k = -1 if floor.faces[0].track == "east" else 1
            wall = station.at(s, near(s) if k < 0 else far(s))
            if not taken.intersects(shapely.Point(wall - right * k * 0.9)):
                out.append(_sign("name", index, wall - right * k * 0.05, floor.level + ON_WALL, -right * k, 2.4, 0.8,
                                 ja=stop.name_ja, en=stop.name))
        elif n % 4 == 1:
            for face in floor.faces:
                at = station.at(s, near(s) + 1.5 if (face.side < 0) == (len(floor.faces) == 2 or face.side < 0) else far(s) - 1.5)
                if not taken.intersects(shapely.Point(at)):
                    out += [_sign("platform", index, at + way * k * 0.04, floor.level + HUNG, way * k, 2.3, 0.42, **_said(face))
                            for k in (1, -1)]
    return out


def _stair_signs(index: int, station: metro.Station) -> list:
    out = []
    for floor in station.floors:
        for stair in floor.up:
            if floor.faces:
                # what is coming, for whoever has come down, and the way out on the back of that
                foot, count = stair.at(-1.6), len(floor.faces)
                y = floor.level + HUNG
                out += _boards(index, station, floor, foot, stair.u, y, "departures")
                out.append(_sign("way", index, stair.at(-1.68), y, -stair.u, 2.1 * count, 0.5, ja="出口", en="Exit", arrow="up"))
                # over the head, where one goes down
                if stair.kind == "shaft":  # on the wall ahead, as the beam over Shinjuku's gates hides what hangs behind it
                    out += _boards(index, station, floor, stair.at(stair.run - stair.open + 0.04), stair.u, stair.high + AHEAD,
                                   "way", "up", stacked=True)
                else:
                    out += _boards(index, station, floor, stair.at(stair.run + 0.05), stair.u, stair.high + HUNG, "way", "up")
            else:
                out.append(_sign("way", index, stair.at(-0.05), floor.level + HUNG, -stair.u, 2.4, 0.5, ja="地上出口",
                                 en="Exit to the street", arrow="up"))
                for at, normal in ((stair.at(stair.run + 0.12), stair.u), (stair.at(stair.run - stair.open - 0.3), -stair.u)):
                    out.append(_sign("name", index, at, ENTRANCE, normal, 2.6, 0.62, ja=station.stop.name_ja, en=station.stop.name))
    return out


# m over the street to the middle of the station's name at an entrance
ENTRANCE = 2.95


def _gate_signs(index: int, row: metro.Row, level: float) -> list:
    ja, en = row.names
    if row.below:  # on the staffed window, as the ceiling is too low for a board
        *_, (room, length) = lanes(row.a, row.b)
        window = row.a + (row.b - row.a) / np.linalg.norm(row.b - row.a) * (room + length) / 2
        return [_sign("gate", index, window + row.out * k * 0.95, level + 1.8, row.out * k, length - room - 0.2, 0.44, ja=ja, en=en)
                for k in (1, -1)]
    middle = (row.a + row.b) / 2
    out = [_sign("gate", index, middle + row.out * k * 0.1, level + OVER_GATES, row.out * k, 3.0, 0.56, ja=ja, en=en) for k in (1, -1)]
    if row.floor is None:
        # the station's name on the front of its hall in the street
        stop = metro.STOPS[index]
        out.append(_sign("name", index, middle + row.out * (metro.WALLS + 0.06), 3.68, row.out, 3.0, 0.72, ja=stop.name_ja, en=stop.name))
    return out


def _strolls(station: metro.Station) -> list:
    """(floor, points) of the lines people walk: along the platforms beside the stairs, and through the gates."""
    out = []
    a, b = station.stop.half
    for floor in station.floors:
        if not floor.faces:
            continue
        blocked = shapely.union_all([stair.rect(-0.6, stair.run + 0.6, 0.6) for stair in [*floor.up, *floor.down]]
                                    + [post.buffer(0.5) for post in floor.standing])
        near, far = station._edges(floor)
        inner = floor.plan.buffer(-0.5)
        for face in floor.faces[:1] if len(floor.faces) == 2 and station.stop.kind == "stacked" else floor.faces:
            low = (face.side < 0) == (len(floor.faces) == 2 or face.side < 0)
            points = [station.at(s, near(s) + 1.55 if low else far(s) - 1.55) for s in np.arange(-a + 4.0, b - 3.0, 4.0)]
            free = [inner.contains(shapely.Point(p)) and not blocked.intersects(shapely.Point(p)) for p in points]
            run = []
            for p, ok in zip([*points, None], [*free, False]):
                if ok:
                    run.append(p)
                else:
                    if len(run) > 3:
                        out.append((floor, run))
                    run = []
    for row in station.rows:
        if row.floor is None:
            continue
        floor = station.floors[row.floor]
        u = (row.b - row.a) / np.linalg.norm(row.b - row.a)
        _, middles, _ = lanes(row.a, row.b)
        at = row.a + u * middles[len(middles) // 2]
        line = [at - row.out * 6.0, at - row.out * 1.6, at + row.out * 1.6, at + row.out * 7.0]
        if metro_stairs.ground(floor.plan, floor.up, floor.down).buffer(-0.4).contains(shapely.LineString(line)):
            out.append((floor, line))
    return out


def _tracks(stops: dict) -> list:
    out = []
    for track in ("east", "west"):
        line = np.round(np.asarray(shapely.segmentize(shapely.LineString(metro.tracks()[track]), DENSE).coords), 2)
        out.append({"id": f"metro_{track}", "name": BOUND[track][0], "nameJa": BOUND[track][1], "points": line.ravel().tolist(),
                    "heights": metro.heights(track, line).round(3).tolist(), "offset": OFFSETS[track],
                    "stops": sorted(({**stop, "s": round(rt.along(line, at), 2)} for at, stop in stops[track]),
                                    key=lambda stop: stop["s"])})
    return out


def record() -> dict:
    sheets, gates, signs, walks, feet, others = [], [], [], [], [], []
    stops: dict = {"east": [], "west": []}
    for index, station in enumerate(metro.stations()):
        first = len(sheets)
        for floor in station.floors:
            for face in floor.faces:
                if face.track:
                    stops[face.track].append((station.at(0.0, 0.0 if face.track == "east" else station.apart(0.0)),
                                              {"station": index, "platform": face.number, "sheet": len(sheets),
                                               "doors": -face.side if face.track == "east" else face.side}))
                else:
                    line = np.round(station.side_line(floor, face), 2)
                    others.append({"station": index, "platform": face.number, "sheet": len(sheets), "name": face.bound[0],
                                   "nameJa": face.bound[1], **metro.GINZA_LINE, "points": line.ravel().tolist(),
                                   "heights": [round(floor.level - metro.FLOOR, 2)] * len(line)})
            headroom = round((floor.roof if floor.roof is not None else floor.level + 3.1) - floor.level, 2)
            made = metro_stairs.sheet(f"{station.stop.code.lower()}_{floor.name}", floor.plan, floor.level, floor.up, floor.down,
                                      floor.standing, headroom)
            sheets.append(made)
        if station.stop.kind == "promenade":
            sheets.append(station.landings())
        for row in station.rows:
            level = station.floors[row.floor].level if row.floor is not None else row.level
            gates.append({**_gate(index, *row.names, row.a, row.b, row.out), **({"sheet": first + row.floor} if row.floor is not None else
                                                                {"sheet": len(sheets) - 1, "below": True} if row.below else {})})
            signs += _gate_signs(index, row, level)
        signs += _stair_signs(index, station)
        for floor in station.floors:
            if floor.faces:
                signs += _platform_signs(index, station, floor)
        walks += [{"sheet": first + station.floors.index(floor), "points": [round(float(v), 2) for p in line for v in p]}
                  for floor, line in _strolls(station)]
        feet += [stair.opening for stair in station.entrances]
        feet += [stair.opening for floor in station.floors for stair in floor.up if stair.kind == "hall"]
    return {"line": metro.LINE,
            "stations": [{"id": stop.id, "code": stop.code, "name": stop.name, "nameJa": stop.name_ja} for stop in metro.STOPS],
            "fares": [[fare(abs(a - b)) for b in metro.KM] for a in metro.KM],
            "train": _train(), "tracks": _tracks(stops), "others": others, "sheets": sheets, "walks": walks,
            "feet": [[round(float(v), 2) for p in ring.exterior.coords[:-1] for v in p] for ring in feet],
            "doors": [np.round((row.a + row.b) / 2, 1).tolist() for station in metro.stations() for row in station.rows if row.below],
            "gates": gates, "signs": signs}


# the district each station but Shinjuku's is listed under, whose platform is under a landmark of its own
DISTRICTS = {"M09": "shinjuku", "M10": "avenue", "M11": "avenue", "M12": "gaien", "M13": "akasaka", "M14": "kasumigaseki",
             "M15": "kasumigaseki", "M16": "ginza", "M17": "tokyo"}


def landmarks() -> list[dict]:
    """The stations as places to go to: before the stairs from the street, or Yotsuya's gates."""
    out = []
    for station in metro.stations():
        code = station.stop.code
        if code not in DISTRICTS:
            continue
        if station.entrances:
            stair = station.entrances[0]
            at, out_of = stair.at(stair.run), stair.u
        else:
            row = station.rows[0]
            at, out_of = (row.a + row.b) / 2, row.out
        spawn = at + out_of * 5.0
        # Yotsuya and Tokyo have a station of another railway in the same list
        of = (" · Marunouchi Line", " 丸ノ内線") if code in ("M12", "M17") else (" Station", "駅")
        out.append({"id": code.lower(), "district": DISTRICTS[code], "name": station.stop.name + of[0],
                    "nameJa": station.stop.name_ja + of[1], "x": round(float(at[0]), 2), "z": round(float(at[1]), 2), "height": 4,
                    "spawn": [*(round(float(v), 2) for v in spawn), round(float(np.arctan2(*out_of)), 4)]})
    return out
