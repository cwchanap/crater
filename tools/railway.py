"""The Yamanote Line between Shinjuku and Shibuya (docs/railway.md): plans its platforms, the flights up to them, the
entrances under the deck and its signs, and writes railway.json for the game.

The line and its fares are here; where its trains stop and how one gets up there is in districts/. Another line is more
of the same data. A station's other lines have their platforms, tracks and signs here too, though no trains yet.
"""
from dataclasses import dataclass

import numpy as np
import shapely

import railway_clear
import railway_halls
import railway_platforms
import railway_sheets
import railway_signs
import railway_track as rt
import train_spec as train
from common import lines, polygons, rings
from districts import RAIL_STATIONS
from districts.shinjuku import JR_GATES, JR_STAIRS, STATION_GATES
from handmade import Monument, Site
from railway_flights import PLATFORM, Flight
from streets import RAIL_TOP, road_area, segments

LINE = {"code": "JY", "name": "Yamanote Line", "nameJa": "山手線", "color": "#9acd32"}
# each track's trains: the (English, Japanese) of where they are bound
BOUND = {"inner": ("for Shibuya & Shinagawa", "渋谷・品川方面"), "outer": ("for Shinjuku & Ikebukuro", "新宿・池袋方面")}
# yen with an IC card: from Shinjuku to Shibuya, and between any other two
LONG_FARE, FARE = 199, 155
# m between the columns of a platform's roof, how far they reach along from where a train stops, and their width
COLUMN_GAP, ROOFED, COLUMN = 12.0, 96.0, 0.36
# the roof's underside and top, over the street; the top is what is lifted over a platform
ROOF = (railway_clear.CLEAR - 0.16, railway_clear.CLEAR)
# m from one name board to the next along a platform, and from one of its numbers to the next
NAMES, NUMBERS = 60.0, 66.0
# m kept free over the tracks beside the platforms of a station with other lines, to either side of each, and the gaps
# between them that are kept free with them
YARD, BETWEEN = 2.2, 3.0
# m between the points of a walk on a platform, and from its ends to where people, roofs and signs begin
STEP, ENDS = 3.0, 6.0
# m within which a track of the map is the one that was found beside a platform
SAME = 0.9


@dataclass
class Face:
    """One side of a platform."""
    number: str
    line: np.ndarray  # its track
    side: int  # of the track that the platform is on: 1 left, -1 right
    span: tuple  # (from, to) along the track that has a roof, columns and signs
    bound: tuple  # (English, Japanese) of where its trains go
    track: str | None = None  # which of the railway's own it is, and where on it the train stops
    stop: float = 0.0
    name: str = ""  # that one's line, in Japanese
    color: str | None = None  # of a line that is not the station's own
    board: dict | None = None  # what the name boards towards it say of that line


@dataclass
class Platform:
    station: int
    ref: str
    plan: object  # the whole of it, stairwells and all
    faces: list[Face]  # those with trains first
    flights: list
    elevators: list
    columns: list  # (x, z)

    @property
    def lines(self) -> list:
        return [face.line for face in self.faces]


@dataclass
class Rail:
    tracks: dict
    platforms: list
    monuments: list  # of the entrances
    data: dict  # railway.json, without the heights of what is planned later
    deck: object  # what the rail deck has to carry besides
    envelope: object  # what needs room over it: tracks, platforms and stairwells
    wells: list  # stairwells through the rail deck, as polygons
    halls: object  # the ground behind the entrances' gates, of their ways to the street and of the flights up from them
    stations: list


def fare(km: float) -> int:
    """JR East's IC fare in Tokyo since March 2026, in yen: up to 15 km."""
    return next((yen for limit, yen in ((0, 0), (3, 155), (6, 199), (10, 209)) if round(km, 1) <= limit), 242)


def at_z(line: np.ndarray, z: float) -> float:
    """Metres along the line where it passes `z`: these tracks run north or south all the way."""
    order = np.argsort(line[:, 1])
    return float(np.interp(z, line[order, 1], rt.lengths(line)[order]))


def middle(plan, line: np.ndarray, s: float, side: int):
    """(the middle of a platform, the unit vector from it to the track, its width) on the line across it at `s`."""
    way = rt.at(line, s + 1) - rt.at(line, s - 1)
    out = rt.left(way / np.linalg.norm(way)) * side
    start = rt.at(line, s)
    cut = shapely.LineString([start + out * 1.0, start + out * 16.0]).intersection(plan)
    parts = [p for p in shapely.get_parts(cut) if p.length > 0.3]
    if not parts:
        return None
    near = min(parts, key=lambda p: p.distance(shapely.Point(start)))
    return np.asarray(near.interpolate(0.5, normalized=True).coords[0]), -out, near.length


def flights_of(station: dict) -> list[Flight]:
    if "halls" in station:
        return railway_halls.flights_of(station)
    return [Flight("%d;%d" % pair, foot, way, width) for pair, foot, way, width in JR_STAIRS]


def _columns(plan, face: Face, flights: list, elevators: list) -> list:
    # Leave a clear landing past the departure boards 1.6 m beyond the last tread.
    taken = shapely.union_all([*(f.footprint.buffer(4.0) for f in flights), *(e.footprint.buffer(2.0) for e in elevators)])
    out = []
    for s in np.arange(face.span[0], face.span[1] + 1, COLUMN_GAP):
        found = middle(plan, face.line, s, face.side)
        if found and found[2] > 2.6 and not taken.intersects(shapely.Point(found[0])):
            out.append((round(float(found[0][0]), 2), round(float(found[0][1]), 2)))
    return out


def _ours(station: dict, ref: str, base, tracks: dict, bound: dict, line: dict, its_lines: dict) -> list[Face]:
    """The sides of a platform where trains stop."""
    out = []
    for track, (number, its_ref) in station["platforms"].items():
        if its_ref == ref:
            rails, its = tracks[track], its_lines.get(track, line)
            color = None if its is station.get("line", line) else its["color"]
            board = color and {"code": station["codes"][its["code"]], "color": color}
            if "outlines" in station:
                # Platforms can be staggered. Centre the train on its own boarding face.
                along = [rt.along(rails, p) for p in base.exterior.coords]
                stop = (min(along) + max(along)) / 2
            else:
                stop = at_z(rails, station["z"])
            out.append(Face(number, rails, railway_platforms.side_of(rails, stop, base), (stop - ROOFED, stop + ROOFED),
                            bound[track], track, stop, its["nameJa"], color, board))
    return out


def _another(other: dict, base, rails: list) -> Face:
    """The side of a platform where another line's trains stop, all along it: one of a station's "others"."""
    japanese, english, rgb = other["bound"]
    if "line" in other:
        line = other["line"]
        side = railway_platforms.side_of(line, float(rt.lengths(line)[-1]) / 2, base)
    else:
        line = railway_platforms.beside(base, other["east"], rails)
        # it is written going south: a platform to the west of it is on the right
        side = -1 if other["east"] else 1
    return Face(other["number"], line, side, (ENDS, float(rt.lengths(line)[-1]) - ENDS), (english, japanese),
                color="#%02x%02x%02x" % rgb, board=other["board"])


def _platforms(tracks: dict, rails: list, stations: list, bound: dict, line: dict, its_lines: dict) -> list[Platform]:
    out = []
    for index, station in enumerate(stations):
        flights, elevators = flights_of(station), railway_halls.elevators_of(station)
        bases = {ref: station["outlines"][ref] if "outlines" in station else railway_platforms.outline(ref, station["z"])
                 for _, ref in station["platforms"].values()}
        for other in station.get("others", ()):
            if other["ref"] not in bases:
                bases[other["ref"]] = railway_platforms.outline(other["ref"], other["at"][1], other["at"])
        for ref, base in bases.items():
            faces = _ours(station, ref, base, tracks, bound, line, its_lines)
            added = [railway_platforms.along_train(f.line, f.stop, f.side) for f in faces]
            others = [_another(other, base, rails) for other in station.get("others", ()) if other["ref"] == ref]
            added += [railway_platforms.up_to(base, f.line, f.side) for f in others]
            faces += others
            own, shafts = ([up for up in ups if up.track == ref or up.track in {face.track for face in faces}]
                           for ups in (flights, elevators))
            beside = shapely.union_all([shapely.LineString(f.line).buffer(SAME) for f in faces])
            plan = railway_platforms.platform(base, added, [*tracks.values(), *(f.line for f in faces if not f.track)],
                                              [rest for rail in rails for rest in lines(rail.difference(beside))],
                                              [*own, *shafts])
            out.append(Platform(index, ref, plan, faces, own, shafts, _columns(plan, faces[0], own, shafts)))
    return out


def square(x: float, z: float, width: float):
    return shapely.box(x - width / 2, z - width / 2, x + width / 2, z + width / 2)


def _walk(platform: Platform) -> list:
    """Lines people stroll along a platform, beside its columns, broken at the stairwells."""
    face = platform.faces[0]
    blocked = shapely.union_all([*(up.footprint.buffer(0.5) for up in [*platform.flights, *platform.elevators]),
                                 *(square(x, z, 1.0) for x, z in platform.columns)])
    inner = platform.plan.buffer(-0.5)
    runs, run = [], []
    for s in np.arange(face.span[0] + ENDS, face.span[1] - ENDS + 1, STEP):
        found = middle(platform.plan, face.line, s, face.side)
        point = found[0] + found[1] * min(1.0, found[2] / 4) if found else None
        if point is not None and inner.contains(shapely.Point(point)) and not blocked.intersects(shapely.Point(point)) \
                and (not run or inner.contains(shapely.LineString([run[-1], point]))
                     and not blocked.intersects(shapely.LineString([run[-1], point]))):
            run.append(point)
        else:
            runs.append(run)
            run = []
    runs.append(run)
    return [[round(float(v), 2) for p in r for v in p] for r in runs if len(r) > 3]


def _signs(platforms: list, stations: list) -> list:
    out = []
    for index, station in enumerate(stations):
        for hall in station.get("halls", ()):
            for ja, en, *row in railway_halls.gate_rows(hall):
                out += railway_signs.gate(index, ja, en, tuple(row))
    for platform in platforms:
        station = stations[platform.station]
        clear = shapely.union_all([up.footprint.buffer(2.0) for up in [*platform.flights, *platform.elevators]])

        def free(at) -> bool:
            return platform.plan.contains(shapely.Point(at)) and not clear.intersects(shapely.Point(at))

        first, last = platform.faces[0], platform.faces[-1]
        for s in np.arange(first.span[0] + 30.0, first.span[1] - 30.0, NAMES):
            found = middle(platform.plan, first.line, s, first.side)
            if found and free(found[0]):
                out += railway_signs.names(platform.station, station, found[0], found[1], (first.board, last.board))
        for face in platform.faces:
            for s in np.arange(face.span[0] + 60.0, face.span[1] - 60.0, NUMBERS):
                way = rt.at(face.line, s + 1) - rt.at(face.line, s - 1)
                way /= np.linalg.norm(way)
                at = rt.at(face.line, s) + rt.left(way) * face.side * (railway_platforms.EDGE + 1.3)
                if free(at):
                    out += railway_signs.number(platform.station, face, at, way)
        for flight in platform.flights:
            # both sides of an island, though its flight is listed under one of them
            across = flight.at(0, 1) - flight.at(0, 0)
            top = shapely.Point(flight.at(flight.run))
            served = sorted(platform.faces, key=lambda f: rt.at(f.line, rt.along(f.line, top.coords[0])) @ across)
            boards = railway_signs.departures(platform.station, served, flight)
            if platform.plan.contains(shapely.Point(flight.at(flight.run + railway_signs.BOARD_OFFSET))):
                out.extend(boards)
                out.append(railway_signs.way_out(platform.station, flight, len(boards)))
            else:
                out.append(railway_signs.way_out(platform.station, flight))
            if "halls" in station:
                out += railway_signs.way_up(platform.station, served, flight)
            for hall in station.get("halls", ()):
                # one that stands in the hall shows it its side
                halfway = shapely.Point(flight.at(flight.run / 2))
                if shapely.Polygon(hall["ring"]).contains(halfway):
                    rows = [row[2:] for row in railway_halls.gate_rows(hall)]
                    nearest = min(rows, key=lambda row: shapely.LineString(row[:2]).distance(halfway))
                    out += railway_signs.way_beside(platform.station, served, flight, nearest)
    return out


def _gate(station: int, ja: str, en: str, a, b, way) -> dict:
    return {"station": station, "ja": ja, "en": en, "line": [round(float(v), 2) for v in (*a, *b)],
            "out": [round(float(v), 3) for v in way]}


def _gates(stations: list) -> list:
    """The rows of gates one pays at, and the way out through each; `below` marks those of the underground station."""
    out = []
    for index, station in enumerate(stations):
        below = []
        if "halls" in station:
            rows = [row for hall in station["halls"] for row in railway_halls.gate_rows(hall)]
        else:
            rows = []
            for ja, en, a, b, into in JR_GATES:
                u = np.subtract(b, a) / np.linalg.norm(np.subtract(b, a))
                n = np.array((-u[1], u[0]))
                rows.append((ja, en, np.asarray(a), np.asarray(b), -n if n @ np.asarray(into) > 0 else n))
            below = [(ja, en, openings[0][0], openings[-1][1], -np.asarray(into)) for ja, en, into, openings in STATION_GATES]
        out += [_gate(index, *row) for row in rows]
        out += [{**_gate(index, *row), "below": True} for row in below]
    return out


def _train() -> dict:
    return {"cars": train.CARS, "bogie": train.BOGIE, "length": train.CAR_LENGTH, "width": train.WIDTH, "height": train.HEIGHT,
            "floor": train.FLOOR, "doors": list(train.DOORS), "doorWidth": train.DOOR_WIDTH, "cab": train.CAB,
            "walls": train.walls(), "seats": train.seats(), "top": train.TOP}


def _yard(platforms: list, rails: list):
    """The tracks of the other lines at their platforms and between them, and what is between the tracks, as one opening."""
    plans = [p.plan for p in platforms if any(f.track is None for f in p.faces)]
    near = shapely.box(*shapely.union_all(plans).bounds).buffer(12.0) if plans else shapely.Polygon()
    beside = [rail.intersection(near).buffer(YARD, cap_style="flat") for rail in rails]
    return shapely.union_all(beside).buffer(BETWEEN, join_style="mitre").buffer(-BETWEEN, join_style="mitre")


def plan() -> Rail:
    tracks = rt.tracks()
    rails = [line for row, line in segments("rail", ("standard_gauge", "narrow_gauge", "light_rail"))
             if not rt.is_ours(row)]
    fares = [[0 if i == j else LONG_FARE if {i, j} == {0, len(RAIL_STATIONS) - 1} else FARE
              for j in range(len(RAIL_STATIONS))] for i in range(len(RAIL_STATIONS))]
    return section(RAIL_STATIONS, tracks, rails, BOUND, fares)


def section(stations: list, tracks: dict, rails: list, bound: dict, fares: list, line: dict = LINE,
            its_lines: dict | None = None) -> Rail:
    """The railway along some tracks; `rails`: those of the other lines beside them. `its_lines`: which line a track is of
    where that is not `line`. A station that is not on that one names its own `line`, and one on both the `codes` of its
    number on the others."""
    its_lines = its_lines or {}
    platforms = _platforms(tracks, rails, stations, bound, line, its_lines)
    made = []
    for index, station in enumerate(stations):
        own = station.get("line", line)
        numbers = {flight.track: sorted((face.number, rgb(face.color or own["color"])) for face in platform.faces)
                   for platform in platforms if platform.station == index for flight in platform.flights}
        for hall in station.get("halls", ()):
            made += railway_halls.monuments(hall.get("name", f"JR {station['nameJa']}駅"), hall, numbers)

    # the written tracks, and where on them each stop is
    points = {track: np.round(line, 2) for track, line in tracks.items()}
    stops: dict = {track: [] for track in tracks}
    walks, others = [], []
    for k, platform in enumerate(platforms):
        walks += [{"sheet": k, "points": p} for p in _walk(platform)]
        for face in platform.faces:
            if face.track:
                s = rt.along(points[face.track], rt.at(face.line, face.stop))
                # -1 opens the left side of the train, 1 the right one
                stops[face.track].append({"station": platform.station, "platform": face.number, "sheet": k,
                                          "s": round(s, 2), "doors": -face.side,
                                          **({"code": face.board["code"]} if face.board else {})})
            else:
                others.append({"station": platform.station, "platform": face.number, "sheet": k, "name": face.bound[0],
                               "nameJa": face.bound[1], "code": face.board["code"], "color": face.color,
                               "points": np.round(face.line, 2).ravel().tolist()})
    flights = [f for p in platforms for f in p.flights]
    data = {
        "line": line,
        "stations": [{key: s[key] for key in ("id", "code", "name", "nameJa", "line") if key in s} for s in stations],
        "fares": fares,
        "rail": round(RAIL_TOP, 2),
        "train": _train(),
        "tracks": [{"id": track, "name": bound[track][0], "nameJa": bound[track][1],
                    "points": points[track].ravel().tolist(),
                    "stops": sorted(stops[track], key=lambda s: s["s"]),
                    **({"line": its_lines[track]} if track in its_lines else {})} for track in tracks],
        "others": others,
        "sheets": [],  # once it is known what stands on the platforms
        "walks": walks,
        "feet": [[round(float(v), 2) for p in f.feet.exterior.coords[:-1] for v in p] for f in flights],
        "gates": _gates(stations),
        "signs": _signs(platforms, stations),
    }

    plans = [p.plan for p in platforms]
    sides = shapely.union_all([shapely.LineString(line).buffer(train.WIDTH / 2 + 0.45, quad_segs=3)
                               for line in tracks.values()])
    envelope = shapely.union_all([sides, _yard(platforms, rails), *(p.buffer(0.1) for p in plans),
                                  *(f.footprint.buffer(0.3) for f in flights)])
    rooms, ways = railway_halls.rooms(stations)
    deck = shapely.union_all([rooms.buffer(0.3, join_style="mitre"),
                              *(p.buffer(0.3, join_style="mitre") for p in plans)])
    up = [f.rect(-0.6, f.run) for station in stations for f in railway_halls.flights_of(station)]
    return Rail(tracks, platforms, made, data, deck, envelope, [f.well for f in flights],
                shapely.union_all([rooms, ways, *up]), stations)


def rgb(color: str) -> tuple:
    return tuple(bytes.fromhex(color[1:]))


def solid_ground(rail: Rail, site: Site) -> list[Monument]:
    """What fills the space under the deck beside the entrances: planned once the buildings are."""
    buildings = shapely.union_all([s["geom"] for s in site.solids if s["y0"] == 0 and s["collide"]])
    return railway_halls.solid(rail.stations, site.deck, buildings, road_area(site.roads))


def structures(rail: Rail, lifted: list, deck) -> list[Monument]:
    """The platforms with their roofs, and the columns under what was lifted over them: planned once the buildings are."""
    over = shapely.union_all([part for part, _ in lifted])
    out = []
    for platform in rail.platforms:
        first = platform.faces[0]
        roofed = rt.band(first.line, first.span[0] - 4.0, first.span[1] + 4.0, -20.0, 20.0)
        roof = platform.plan.buffer(-0.2, join_style="mitre").intersection(roofed).difference(over)
        ground = railway_sheets.floor(platform.plan, platform.flights, platform.elevators)
        marks = railway_platforms.markings(ground, platform.lines)
        signs = [s for s in rail.data["signs"]
                 if s["y"] > PLATFORM and platform.plan.contains(shapely.Point(s["x"], s["z"]))]
        hung = [[s["x"], s["z"], round(s["y"] + s["h"] / 2, 2)] for s in signs]
        spec = {"top": rings(ground), "open": [rings(p) for p in polygons(ground.difference(roof), 0.1)],
                "lit": [rings(p) for p in polygons(ground.intersection(roof), 0.1)],
                "edge": [rings(p) for p in marks["edge"]],
                "line": [rings(p) for p in marks["line"]], "floor": PLATFORM,
                "roof": [rings(p) for p in polygons(roof, 4.0)], "under": ROOF[0], "over": ROOF[1],
                "columns": [list(c) for c in platform.columns], "rods": hung}
        x, z = platform.plan.representative_point().coords[0]
        out.append(Monument("rail_platform", float(x), float(z), spec, boards=[_board(s) for s in signs]))

    columns, posts = lifted_columns(rail, lifted, deck)
    out += columns
    # the sheets go round those that stand on a platform
    for k, platform in enumerate(rail.platforms):
        own = [square(x, z, COLUMN) for x, z, y in posts
               if y == PLATFORM and platform.plan.contains(shapely.Point(x, z))]
        rail.data["sheets"].append(railway_sheets.sheet(f"r{k}", platform.plan, platform.flights,
                                                        [square(x, z, COLUMN) for x, z in platform.columns] + own,
                                                        platform.elevators))
    return out


def lifted_columns(rail: Rail, lifted: list, deck, platforms: bool = True) -> tuple[list[Monument], list]:
    """The columns under the buildings that were lifted over the line, and where each stands: (x, z, height). They
    keep off the platforms unless those may have some."""
    held = railway_clear.footing([p.plan for p in rail.platforms] if platforms else [], deck, rail.envelope)
    taken = shapely.union_all([up.footprint.buffer(0.8) for p in rail.platforms for up in [*p.flights, *p.elevators]])
    posts = railway_clear.columns(lifted, held, taken)
    cells: dict = {}
    for x, z, y in posts:
        cells.setdefault((int(x // 100), int(z // 100)), []).append([x, z, y])
    return [Monument("rail_columns", cell[0][0], cell[0][1], {"columns": cell, "top": railway_clear.CLEAR})
            for _, cell in sorted(cells.items())], posts


def _board(sign: dict) -> list:
    """A hung sign as world.json has what hangs over a way, for the camera to duck."""
    across = np.array((-sign["nz"], sign["nx"])) * sign["w"] / 2
    at = np.array((sign["x"], sign["z"]))
    return [*(round(float(v), 2) for v in (*(at - across), *(at + across))), round(sign["y"] - sign["h"] / 2, 2)]
