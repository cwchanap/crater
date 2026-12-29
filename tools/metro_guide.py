"""What the game is told of a line under the streets (metro.py): its trains, the floors of its stations and what hangs in
them, as railway.py has it of the lines on viaducts."""
import numpy as np
import shapely

import metro
import metro_stairs
import railway_track as rt
from metro_stairs import Stair
from monuments_shinjuku import lanes
from railway import _gate, _train
from railway_signs import _sign

# m between two points of a written track, whose heights the game has at those
DENSE = 12.0
# m over a floor to the middle of what hangs there, and of the names on the walls; and from the lower edge of what hangs over a
# row of gates to the middle of its name, and to that of the station's on the front of a hall in the street
HUNG, ON_WALL, GATES_NAME, FRONT_NAME = 2.55, 1.75, 0.37, 1.48
# m over the floor at the head of Shinjuku's stairs to the middle of the upper board on the wall ahead
AHEAD = 1.7
# m between boards side by side
GAP = 0.06
# m along a platform from one name board to the next
NAMES = 19.0


def _spread(i: int, count: int, width: float) -> float:
    return (i - (count - 1) / 2) * (width + GAP)


def _numbered(face: metro.Face) -> dict:
    return {"platform": face.number, **({} if face.track else {"color": face.other["color"]})}


def _named(line: metro.Beside, side: int) -> dict:
    """What a board with the station's name says of another line to whoever looks from its trains, on that `side` of the platform:
    the station's number there, and the next stations if the game has no trains to know them by."""
    if not line.neighbours:
        return line.about
    # from the right side one has the way of `east` to the right
    (left_ja, left), (right_ja, right) = line.neighbours[::side]
    return {**line.about, "left": f"{left_ja} {left}", "right": f"{right} {right_ja}"}


def _said(face: metro.Face) -> dict:
    return {**_numbered(face), "ja": f"{face.number}番線 {face.bound[1]}", "en": f"{face.number}  {face.bound[0]}"}


def _to_the_right(station: metro.Station, floor: metro.Floor, normal) -> list:
    """The faces of a platform from the left to the right of whoever reads a sign that looks along `normal`."""
    right = np.array((normal[1], -normal[0]))
    middle = np.asarray(floor.plan.centroid.coords[0])

    def across(face: metro.Face) -> float:
        line = station.side_line(face)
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


def _coming(index: int, station: metro.Station, floor: metro.Floor, at, normal) -> list:
    """What is coming, for whoever comes to a platform, and on the back of that, as wide, the way out."""
    y = floor.level + HUNG
    out = _boards(index, station, floor, at, normal, y, "departures")
    width = round(sum(board["w"] + GAP for board in out) - GAP, 2)
    return [*out, _sign("way", index, at - normal * 0.08, y, -normal, width, 0.5, ja="出口", en="Exit", arrow="up")]


def _platform_signs(index: int, station: metro.Station, floor: metro.Floor) -> list:
    stop, out = station.stop, []
    taken = shapely.union_all([stair.rect(-3.0, stair.run + 3.0, 1.0) for stair in [*floor.up, *floor.down]]
                              + [post.buffer(1.0) for post in floor.standing] + _ways_in(station, floor, 2.0))
    a, b = station.half
    near, far = floor.near, floor.far
    for n, s in enumerate(np.arange(-a + 9.0, b - 8.0, NAMES / 2)):
        way = station.way(s)
        right = np.array((-way[1], way[0]))
        middle = station.at(s, (near(s) + far(s)) / 2)
        hung = not taken.intersects(shapely.Point(middle))
        if n % 2 == 0 and len(floor.faces) == 2 and hung:
            # over the middle of an island, to be read from the trains on either side
            for k in (1, -1):
                [face] = [face for face in floor.faces if face.side == k]
                theirs = {} if face.track else _named(stop.beside, k)
                out.append(_sign("name", index, middle + right * k * 0.04, floor.level + HUNG, right * k, 1.8, 0.62,
                                 ja=stop.name_ja, en=stop.name, **theirs))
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


def _ways_in(station: metro.Station, floor: metro.Floor, room: float) -> list:
    """The ground `room` m round the gates through the wall of a platform."""
    return [shapely.LineString([row.a, row.b]).buffer(room) for row in station.rows
            if floor.faces and row.floor is not None and station.floors[row.floor] is floor]


def _flight_signs(index: int, station: metro.Station, floor: metro.Floor, stair: Stair) -> list:
    """Of stairs from the street up to a platform: which trains go from it, over their foot and on the wall under them, with the way
    round that on the side of the gates; on the back of the first, for whoever comes down, on which side those are; and over their
    head what is coming."""
    row = station.rows[floor.down.index(stair)]
    ahead = -stair.u
    aside = "right" if ((row.a + row.b) / 2 - stair.at(0)) @ np.array((-ahead[1], ahead[0])) > 0 else "left"
    ways = [("出口", "Exit", {"arrow": aside}), (*row.names, {})]
    return (_boards(index, station, floor, stair.at(-0.36), ahead, OVER_FOOT, "way", "up", stacked=True)
            + [_sign("way", index, stair.at(-0.28), OVER_FOOT - 0.52 * i, stair.u, 1.9, 0.5, ja=ja, en=en, **arrow)
               for i, (ja, en, arrow) in enumerate(ways)]
            + _boards(index, station, floor, stair.at(stair.closed + 0.03), stair.u, BEHIND_FOOT, "way", aside, stacked=True)
            + _coming(index, station, floor, stair.at(stair.run + 1.6), ahead))


def _stair_signs(index: int, station: metro.Station) -> list:
    out = []
    for floor in station.floors:
        for stair in floor.down:
            if stair.kind == "flight":
                out += _flight_signs(index, station, floor, stair)
        for stair in floor.up:
            if stair.kind != "street":
                out += _coming(index, station, floor, stair.at(-1.6), stair.u)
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
                for face in floor.faces:
                    # they lead to the trains for one way only
                    out.append(_sign("way", index, stair.at(stair.run + 0.12), ENTRANCE - 0.53, stair.u, 2.6, 0.42,
                                     platform=face.number, ja=face.bound[1], en=face.bound[0]))
    return out


# m over the street to the middle of the station's name at an entrance, and of the upper board over the foot of a flight and
# on the wall behind it
ENTRANCE, OVER_FOOT, BEHIND_FOOT = 2.95, 3.78, 2.75


def _gate_signs(index: int, station: metro.Station, row: metro.Row, level: float) -> list:
    ja, en = row.names
    if row.below:  # on the staffed window, as the ceiling is too low for a board
        *_, (room, length) = lanes(row.a, row.b)
        window = row.a + (row.b - row.a) / np.linalg.norm(row.b - row.a) * (room + length) / 2
        return [_sign("gate", index, window + row.out * k * 0.95, level + 1.8, row.out * k, length - room - 0.2, 0.44, ja=ja, en=en)
                for k in (1, -1)]
    middle = (row.a + row.b) / 2
    over = level + row.over
    out = [_sign("gate", index, middle + row.out * k * 0.1, over + GATES_NAME, row.out * k, 3.0, 0.56, ja=ja, en=en) for k in (1, -1)]
    if row.floor is None:
        # the station's name on the front of its hall in the street
        stop = station.stop
        out.append(_sign("name", index, middle + row.out * (metro.WALLS + 0.06), over + FRONT_NAME, row.out, 3.0, 0.72, ja=stop.name_ja,
                         en=stop.name))
        return out
    floor = station.floors[row.floor]
    if floor.faces:
        # over the platform beyond the gates
        out += _coming(index, station, floor, middle - row.out * (metro.PASSAGE / 2 + 1.4), row.out)
    return out


def _strolls(station: metro.Station) -> list:
    """(floor, points) of the lines people walk: along the platforms beside the stairs, and through the gates."""
    out = []
    a, b = station.half
    for floor in station.floors:
        if not floor.faces:
            continue
        blocked = shapely.union_all([stair.rect(-0.6, stair.run + 0.6, 0.6) for stair in [*floor.up, *floor.down]]
                                    + [post.buffer(0.5) for post in floor.standing])
        near, far = floor.near, floor.far
        inner = floor.plan.buffer(-0.5)
        for face in (face for face in floor.faces if face.track):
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
        # a platform is not as wide as a concourse, nor is the hall behind its gates
        ends = (3.4, 4.4) if floor.faces else (6.0, 7.0)
        line = [at - row.out * ends[0], at - row.out * 1.6, at + row.out * 1.6, at + row.out * ends[1]]
        if metro_stairs.ground(floor.plan, floor.up, floor.down).buffer(-0.4).contains(shapely.LineString(line)):
            out.append((floor, line))
    return out


def _tracks(line: metro.Line, stops: dict) -> list:
    out = []
    for track in ("east", "west"):
        points = np.round(np.asarray(shapely.segmentize(shapely.LineString(line.tracks[track]), DENSE).coords), 2)
        out.append({"id": f"{line.ident}_{track}", "name": line.bound[track][0], "nameJa": line.bound[track][1],
                    "points": points.ravel().tolist(), "heights": line.heights(track, points).round(3).tolist(),
                    "offset": line.offsets[track],
                    "stops": sorted(({**stop, "s": round(rt.along(points, at), 2)} for at, stop in stops[track]),
                                    key=lambda stop: stop["s"])})
    return out


def _fare(km: float) -> int:
    return next(yen for most, yen in metro.FARES if round(km, 1) <= most)


def _through(line: metro.Line, own: list) -> dict:
    """Yen from the stations of the lines one can change from, by their ids, to each of its `own`, by the shortest way."""
    way = lambda other, km, to: min(abs(km - other.km[i]) + abs(line.km[j] - to) for i, j in line.changes[other])  # noqa: E731
    return {stop.id: [_fare(way(other, km, to)) for to in own] for other in line.changes for stop, km in zip(other.stops, other.km)}


def record(line: metro.Line) -> dict:
    sheets, gates, signs, walks, feet, others, doors = [], [], [], [], [], [], []
    stops: dict = {"east": [], "west": []}
    own = [station for station in line.stations if station.floors]
    km = [line.km[station.index] for station in own]
    for station in line.stations:
        if not station.floors:
            # the platforms are in another line's station
            for number, track, side in zip(station.stop.platforms, ("east", "west"), station.stop.sides):
                stops[track].append((station.at(0.0, 0.0 if track == "east" else station.apart(0.0)),
                                     {"at": station.stop.id, "code": station.stop.code, "platform": number, "doors": side}))
    for index, station in enumerate(own):
        first, flights = len(sheets), []
        for floor in station.floors:
            for face in floor.faces:
                if face.track:
                    stops[face.track].append((station.at(0.0, face.t(0.0)),
                                              {"station": index, "platform": face.number, "sheet": len(sheets),
                                               "doors": -face.side if face.track == "east" else face.side}))
                else:
                    points = np.round(station.side_line(face), 2)
                    others.append({"station": index, "platform": face.number, "sheet": len(sheets), "name": face.bound[0],
                                   "nameJa": face.bound[1], **face.other, "points": points.ravel().tolist(),
                                   "heights": [round(floor.level - metro.FLOOR, 2)] * len(points)})
            headroom = round((floor.roof if floor.roof is not None else floor.level + 3.1) - floor.level, 2)
            made = metro_stairs.sheet(f"{station.stop.code.lower()}_{floor.name}", floor.plan, floor.level, floor.up, floor.down,
                                      floor.standing, headroom)
            sheets.append(made)
            for k, stair in enumerate(stair for stair in floor.down if stair.kind == "flight"):
                # it passes under the floor it leads to
                flights.append(metro_stairs.flight(f"{station.stop.code.lower()}_stairs{k + 1}", stair, headroom))
                feet.append(stair.feet)
        sheets += flights
        if station.stop.kind == "promenade":
            sheets.append(station.landings())
        for row in station.rows:
            level = station.floors[row.floor].level if row.floor is not None else row.level
            gates.append({**_gate(index, *row.names, row.a, row.b, row.out), **({"sheet": first + row.floor} if row.floor is not None else
                                                                {"sheet": len(sheets) - 1, "below": True} if row.below else {})})
            signs += _gate_signs(index, station, row, level)
        signs += _stair_signs(index, station)
        for floor in station.floors:
            if floor.faces:
                signs += _platform_signs(index, station, floor)
        walks += [{"sheet": first + station.floors.index(floor), "points": [round(float(v), 2) for p in stroll for v in p]}
                  for floor, stroll in _strolls(station)]
        feet += [stair.opening for stair in station.entrances]
        feet += [stair.opening for floor in station.floors for stair in floor.up if stair.kind == "hall"]
        doors += [np.round((row.a + row.b) / 2, 1).tolist() for row in station.rows if row.below]
    return {"line": line.about,
            "stations": [{"id": station.stop.id, "code": station.stop.code, "name": station.stop.name, "nameJa": station.stop.name_ja}
                         for station in own],
            "fares": [[_fare(abs(a - b)) for b in km] for a in km], **({"through": _through(line, km)} if line.changes else {}),
            "train": _train(), "tracks": _tracks(line, stops), "others": others, "sheets": sheets, "walks": walks,
            "feet": [[round(float(v), 2) for p in ring.exterior.coords[:-1] for v in p] for ring in feet],
            "doors": doors, "gates": gates, "signs": signs}


def boards(line: metro.Line) -> list[list]:
    """What hangs low over a way of the stations over the street, for the camera to stay under: x and z of both ends and the
    height. It is what is over their gates, and the edge of the deck over each flight of stairs."""
    out = []
    for station in line.stations:
        if station.stop.kind == "raised":
            out += [([*row.a, *row.b], row.over) for row in station.rows]
            out += [(np.ravel(stair.edge(stair.run - stair.open).coords), stair.roof) for stair in station.floors[0].down]
    return [[*np.round(ends, 2).tolist(), low] for ends, low in out]


def landmarks(line: metro.Line) -> list[dict]:
    """The stations as places to go to: before the stairs from the street, or Yotsuya's gates."""
    out = []
    for station in line.stations:
        code = station.stop.code
        if code not in line.districts:
            continue
        if station.entrances:
            stair = station.entrances[0]
            at, out_of = stair.at(stair.run), stair.u
        else:
            row = station.rows[0]
            at, out_of = (row.a + row.b) / 2, row.out
        spawn = at + out_of * 5.0
        # some have a station of another railway in the same list
        of = (f" · {line.about['name']}", f" {line.about['nameJa']}") if code in line.namesakes else (" Station", "駅")
        out.append({"id": code.lower(), "district": line.districts[code], "name": station.stop.name + of[0],
                    "nameJa": station.stop.name_ja + of[1], "x": round(float(at[0]), 2), "z": round(float(at[1]), 2), "height": 4,
                    "spawn": [*(round(float(v), 2) for v in spawn), round(float(np.arctan2(*out_of)), 4)]})
    return out
