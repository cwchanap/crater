"""The Yamanote Line between Shinjuku and Shibuya (docs/railway.md): plans its platforms, the flights up to them, the
entrances under the deck and its signs, and writes railway.json for the game.

The line and its fares are here; where its trains stop and how one gets up there is in districts/. Another line is more
of the same data.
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
from common import polygons, rings
from districts import RAIL_STATIONS
from districts.shinjuku import JR_GATES, JR_OPEN_STAIRS, YAMANOTE
from handmade import Monument
from railway_flights import PLATFORM, RUN, Flight
from streets import RAIL_TOP, segments

LINE = {"code": "JY", "name": "Yamanote Line", "nameJa": "山手線", "color": "#9acd32"}
# each track's trains: the (English, Japanese) of where they are bound
BOUND = {"inner": ("for Shibuya & Shinagawa", "渋谷・品川方面"), "outer": ("for Shinjuku & Ikebukuro", "新宿・池袋方面")}
# yen with an IC card: from Shinjuku to Shibuya, and between any other two
LONG_FARE, FARE = 199, 155
# m between the columns of a platform's roof, how far they reach along from where a train stops, and their width
COLUMN_GAP, ROOFED, COLUMN = 12.0, 96.0, 0.36
# the roof's underside and top, over the street; the top is what is lifted over a platform
ROOF = (railway_clear.CLEAR - 0.16, railway_clear.CLEAR)
# m between the points of a walk on a platform, and half its length
STEP, STROLL = 3.0, 90.0


@dataclass
class Platform:
    station: int
    ref: str
    plan: object  # the whole of it, stairwells and all
    served: list  # (track, number, s where its train stops, the side of the track it is on)
    flights: list
    columns: list  # (x, z)


@dataclass
class Rail:
    tracks: dict
    platforms: list
    monuments: list  # of the entrances
    data: dict  # railway.json, without the heights of what is planned later
    deck: object  # what the rail deck has to carry besides
    envelope: object  # what needs room over it: tracks, platforms and stairwells
    wells: list  # stairwells through the rail deck, as polygons
    halls: object  # the ground behind the entrances' gates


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
    if "hall" in station:
        return [Flight(track, foot, way, width) for track, foot, way, width in station["hall"]["flights"]]
    numbers = {track: ref for track, (_, ref) in station["platforms"].items()}
    return [Flight(next(t for t, ref in numbers.items() if ref == "%d;%d" % pair), foot, way, width)
            for pair, foot, way, width in JR_OPEN_STAIRS]


def _columns(plan, line, stop: float, side: int, flights: list) -> list:
    # Leave a clear landing past the departure boards 1.6 m beyond the last tread.
    taken = shapely.union_all([f.footprint.buffer(4.0) for f in flights])
    out = []
    for s in np.arange(stop - ROOFED, stop + ROOFED + 1, COLUMN_GAP):
        found = middle(plan, line, s, side)
        if found and found[2] > 2.6 and not taken.intersects(shapely.Point(found[0])):
            out.append((round(float(found[0][0]), 2), round(float(found[0][1]), 2)))
    return out


def _platforms(tracks: dict, others: list, stations: list) -> list[Platform]:
    out = []
    for index, station in enumerate(stations):
        flights = flights_of(station)
        refs: dict = {}
        for track, (number, ref) in station["platforms"].items():
            refs.setdefault(ref, []).append((track, number))
        for ref, faces in refs.items():
            base = station["outlines"][ref] if "outlines" in station else railway_platforms.outline(ref, station["z"])
            served = []
            for track, number in faces:
                line = tracks[track]
                if "outlines" in station:
                    # Platforms can be staggered. Centre the train on its own boarding face.
                    along = [rt.along(line, p) for p in base.exterior.coords]
                    stop = (min(along) + max(along)) / 2
                else:
                    stop = at_z(line, station["z"])
                served.append((track, number, stop, railway_platforms.side_of(line, stop, base)))
            own = [f for f in flights if f.track in {track for track, _ in faces}]
            plan = railway_platforms.platform(base, [(tracks[t], s, side) for t, _, s, side in served],
                                              list(tracks.values()), others, own)
            track, _, stop, side = served[0]
            columns = _columns(plan, tracks[track], stop, side, own)
            out.append(Platform(index, ref, plan, served, own, columns))
    return out


def square(x: float, z: float, width: float):
    return shapely.box(x - width / 2, z - width / 2, x + width / 2, z + width / 2)


def _walk(platform: Platform, tracks: dict) -> list:
    """Lines people stroll along a platform, beside its columns, broken at the stairwells."""
    track, _, stop, side = platform.served[0]
    blocked = shapely.union_all([*(f.footprint.buffer(0.5) for f in platform.flights),
                                 *(square(x, z, 1.0) for x, z in platform.columns)])
    inner = platform.plan.buffer(-0.5)
    runs, run = [], []
    for s in np.arange(stop - STROLL, stop + STROLL + 1, STEP):
        found = middle(platform.plan, tracks[track], s, side)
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


def _signs(platforms: list, tracks: dict, stations: list, bound: dict) -> list:
    out = []
    for index, station in enumerate(stations):
        if "hall" in station:
            out += railway_signs.gate(index, *station["hall"]["gate"], railway_halls.gate_row(station["hall"]))
    for platform in platforms:
        station = stations[platform.station]
        track, _, stop, side = platform.served[0]
        clear = shapely.union_all([f.footprint.buffer(2.0) for f in platform.flights])
        for s in (stop - 66.0, stop - 6.0, stop + 54.0):
            found = middle(platform.plan, tracks[track], s, side)
            if found and not clear.intersects(shapely.Point(found[0])):
                out += railway_signs.names(platform.station, station, found[0], found[1])
        for track, number, stop, side in platform.served:
            line = tracks[track]
            for s in (stop - 36.0, stop + 30.0):
                way = rt.at(line, s + 1) - rt.at(line, s - 1)
                way /= np.linalg.norm(way)
                at = rt.at(line, s) + rt.left(way) * side * (railway_platforms.EDGE + 1.3)
                if platform.plan.contains(shapely.Point(at)) and not clear.intersects(shapely.Point(at)):
                    out += railway_signs.number(platform.station, number, LINE["nameJa"], bound[track], at, way)
        for flight in platform.flights:
            # both sides of an island, though its flight is listed under one of them
            across = flight.at(0, 1) - flight.at(0, 0)
            faces = sorted(platform.served, key=lambda face: rt.at(tracks[face[0]], face[2]) @ across)
            served = [(number, bound[track]) for track, number, _, _ in faces]
            boards = railway_signs.departures(platform.station, served, flight)
            if platform.plan.contains(shapely.Point(flight.at(RUN + railway_signs.BOARD_OFFSET))):
                out.extend(boards)
                out.append(railway_signs.way_out(platform.station, flight, len(boards)))
            else:
                out.append(railway_signs.way_out(platform.station, flight))
            if "hall" in station:
                out += railway_signs.way_up(platform.station, served, flight)
                out += railway_signs.way_beside(platform.station, served, flight, railway_halls.gate_row(station["hall"]))
    return out


def _gates(stations: list) -> list:
    """The rows of gates one pays at, and the way out through each."""
    out = []
    for index, station in enumerate(stations):
        if "hall" in station:
            a, b, way = railway_halls.gate_row(station["hall"])
            rows = [(*station["hall"]["gate"], a, b, way)]
        else:
            rows = []
            for ja, en, a, b, into in JR_GATES:
                u = np.subtract(b, a) / np.linalg.norm(np.subtract(b, a))
                n = np.array((-u[1], u[0]))
                rows.append((ja, en, np.asarray(a), np.asarray(b), -n if n @ np.asarray(into) > 0 else n))
        out += [{"station": index, "ja": ja, "en": en, "line": [round(float(v), 2) for v in (*a, *b)],
                 "out": [round(float(v), 3) for v in way]} for ja, en, a, b, way in rows]
    return out


def _train() -> dict:
    return {"cars": train.CARS, "length": train.CAR_LENGTH, "width": train.WIDTH, "height": train.HEIGHT,
            "floor": train.FLOOR, "doors": list(train.DOORS), "doorWidth": train.DOOR_WIDTH, "cab": train.CAB,
            "walls": train.walls(), "seats": train.seats()}


def plan() -> Rail:
    tracks = rt.tracks()
    others = [line for row, line in segments("rail", ("standard_gauge", "narrow_gauge", "light_rail"))
              if not rt.is_ours(row)]
    fares = [[0 if i == j else LONG_FARE if {i, j} == {0, len(RAIL_STATIONS) - 1} else FARE
              for j in range(len(RAIL_STATIONS))] for i in range(len(RAIL_STATIONS))]
    return section(RAIL_STATIONS, tracks, others, BOUND, fares)


def section(stations, tracks, others, bound, fares) -> Rail:
    platforms = _platforms(tracks, others, stations)
    halls = [(i, s) for i, s in enumerate(stations) if "hall" in s]
    made = []
    for _, station in halls:
        faces = station["platforms"].values()
        numbers = {track: sorted(n for n, other in faces if other == ref) for track, (_, ref) in station["platforms"].items()}
        made += railway_halls.monuments(station["nameJa"], station["hall"], flights_of(station), numbers, YAMANOTE)

    # the written tracks, and where on them each stop is
    points = {track: np.round(line, 2) for track, line in tracks.items()}
    stops: dict = {track: [] for track in tracks}
    walks = []
    for k, platform in enumerate(platforms):
        walks += [{"sheet": k, "points": p} for p in _walk(platform, tracks)]
        for track, number, stop, side in platform.served:
            s = rt.along(points[track], rt.at(tracks[track], stop))
            # -1 opens the left side of the train, 1 the right one
            stops[track].append({"station": platform.station, "platform": number, "sheet": k, "s": round(s, 2),
                                 "doors": -side})
    flights = [f for p in platforms for f in p.flights]
    data = {
        "line": LINE,
        "stations": [{key: s[key] for key in ("id", "code", "name", "nameJa")} for s in stations],
        "fares": fares,
        "rail": round(RAIL_TOP, 2),
        "train": _train(),
        "tracks": [{"id": track, "name": bound[track][0], "nameJa": bound[track][1],
                    "points": points[track].ravel().tolist(),
                    "stops": sorted(stops[track], key=lambda s: s["s"])} for track in tracks],
        "sheets": [],  # once it is known what stands on the platforms
        "walks": walks,
        "feet": [[round(float(v), 2) for p in f.feet.exterior.coords[:-1] for v in p] for f in flights],
        "gates": _gates(stations),
        "signs": _signs(platforms, tracks, stations, bound),
    }

    plans = [p.plan for p in platforms]
    sides = shapely.union_all([shapely.LineString(line).buffer(train.WIDTH / 2 + 0.45, quad_segs=3)
                               for line in tracks.values()])
    envelope = shapely.union_all([sides, *(p.buffer(0.1) for p in plans), *(f.footprint.buffer(0.3) for f in flights)])
    rooms = shapely.union_all([shapely.Polygon(s["hall"]["ring"]) for _, s in halls])
    deck = shapely.union_all([rooms.buffer(0.3, join_style="mitre"),
                              *(p.buffer(0.3, join_style="mitre") for p in plans)])
    return Rail(tracks, platforms, made, data, deck, envelope, [f.well for f in flights], rooms)


def structures(rail: Rail, lifted: list, deck) -> list[Monument]:
    """The platforms with their roofs, and the columns under what was lifted over them: planned once the buildings are."""
    over = shapely.union_all([part for part, _ in lifted])
    tracks = rail.tracks
    out = []
    for platform in rail.platforms:
        track, _, stop, side = platform.served[0]
        line = tracks[track]
        roofed = rt.band(line, stop - ROOFED - 4.0, stop + ROOFED + 4.0, -20.0, 20.0)
        roof = platform.plan.buffer(-0.2, join_style="mitre").intersection(roofed).difference(over)
        ground = railway_sheets.floor(platform.plan, platform.flights)
        marks = railway_platforms.markings(ground, list(tracks.values()))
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

    held = railway_clear.footing([p.plan for p in rail.platforms], deck, rail.envelope)
    taken = shapely.union_all([f.footprint.buffer(0.8) for p in rail.platforms for f in p.flights])
    posts = railway_clear.columns(lifted, held, taken)
    cells: dict = {}
    for x, z, y in posts:
        cells.setdefault((int(x // 100), int(z // 100)), []).append([x, z, y])
    out += [Monument("rail_columns", cell[0][0], cell[0][1], {"columns": cell, "top": railway_clear.CLEAR})
            for _, cell in sorted(cells.items())]
    # the sheets go round those that stand on a platform
    for k, platform in enumerate(rail.platforms):
        own = [square(x, z, COLUMN) for x, z, y in posts
               if y == PLATFORM and platform.plan.contains(shapely.Point(x, z))]
        rail.data["sheets"].append(railway_sheets.sheet(f"r{k}", platform.plan, platform.flights,
                                                        [square(x, z, COLUMN) for x, z in platform.columns] + own))
    return out


def _board(sign: dict) -> list:
    """A hung sign as world.json has what hangs over a way, for the camera to duck."""
    across = np.array((-sign["nz"], sign["nx"])) * sign["w"] / 2
    at = np.array((sign["x"], sign["z"]))
    return [*(round(float(v), 2) for v in (*(at - across), *(at + across))), round(sign["y"] - sign["h"] / 2, 2)]
