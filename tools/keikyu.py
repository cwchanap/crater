"""The Keikyu Line from Shinagawa through Keikyu Kamata to Haneda Airport Terminal 3 (docs/railway.md): its two tracks,
how high they lie, its three stations, those it runs through, the bridge over JR's tracks and the tunnels at its ends.

On a viaduct it is planned by railway.py as the Yamanote Line is. Terminal 3's station is planned there too, as if it
stood over the street, and then turned upside down: its platforms lie as far under the street as the others stand over it.
"""
import heapq
from collections import defaultdict
from dataclasses import dataclass
from functools import lru_cache

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely.ops import substring

import railway
import railway_track as rt
from area import OVERTURE
from common import lines, overture, polygons, primary_name, rings, to_local
from handmade import Monument
from monuments_shinjuku import _sign, lanes
from railway_flights import PLATFORM, Flight
from railway_platforms import EDGE
from streets import RAIL_TOP
from train_spec import FLOOR

LINE = {"code": "KK", "name": "Keikyu Line", "nameJa": "京急線", "color": "#33c2e4"}
BOUND = {"down": ("for Haneda Airport", "羽田空港方面"), "up": ("for Shinagawa", "品川方面")}
# yen with an IC card: Shinagawa, Keikyu Kamata, Terminal 3
FARES = [[0, 228, 327], [228, 0, 230], [327, 230, 0]]

# what the map calls its tracks, and points near the ends of the one that trains to Haneda take: in the tunnel to
# Sengakuji, and under the runways
NAMES = ("京浜急行電鉄本線", "京浜急行電鉄空港線", "京浜急行線", "Keihin Kyuuko Line")
START, END = (3405.0, 6352.0), (7805.0, 15503.0)
# m between the two tracks, and beside the island platform at Keikyu Kamata
APART, ISLAND = 4.0, 10.8
# the rails under Terminal 3, and where the line lies how high: (a point by the track, the height of the rails)
LOW = round(-PLATFORM - FLOOR, 2)
BRIDGE = 12.1
PROFILE = [((3402, 6470), -6.4), ((3408, 6775), RAIL_TOP), ((3398, 6985), RAIL_TOP), ((3440, 7200), BRIDGE),
           ((3485, 7265), BRIDGE), ((3512, 7470), RAIL_TOP), ((2990, 15110), RAIL_TOP), ((3500, 15215), LOW)]
# from where to where it crosses the tracks south of Shinagawa
CROSSING = ((3434.0, 7190.0), (3490.0, 7275.0))
# the stations it runs through: their names, and a point on their platforms
PASSED = [("新馬場", "Shimbamba", (3703, 8152)), ("青物横丁", "Aomono-yokocho", (3847, 8989)), ("鮫洲", "Samezu", (3775, 9428)),
          ("立会川", "Tachiaigawa", (3476, 10136)), ("大森海岸", "Omorikaigan", (3154, 11351)),
          ("平和島", "Heiwajima", (3115, 12341)), ("大森町", "Omorimachi", (2852, 13038)),
          ("梅屋敷", "Umeyashiki", (2521, 13647)), ("糀谷", "Kojiya", (2610, 15001))]
# where the middle of a train stops
SHINAGAWA, KAMATA, TERMINAL = (3391.0, 6888.0), (2196.0, 14176.0), (6004.0, 16078.0)
# m from there to either end of a platform, and how wide those beside the tracks are
HALF_PLATFORM, SIDE_PLATFORM = 77.0, 3.4
# m over the rails to the roof of the tunnel, and from its middle to its walls
ROOF, WALL = 4.6, 4.45


@lru_cache(maxsize=1)
def _mapped() -> np.ndarray:
    """The track to Haneda as the map has it, from one end to the other: the shortest way along its rails, going against
    the way they were drawn only where it has to."""
    ends, ways = {}, defaultdict(list)
    for row in pq.read_table(OVERTURE / "segment.parquet").to_pylist():
        if row["subtype"] != "rail" or not (primary_name(row) or "").startswith(NAMES):
            continue
        flags = {flag for rule in row["rail_flags"] or [] for flag in rule["values"]}
        if flags & {"is_abandoned", "is_under_construction", "is_disused"}:
            continue
        geom = to_local(shapely.from_wkb(row["geometry"]))
        joints = sorted((c["at"], c["connector_id"]) for c in row["connectors"] or [])
        for (a, i), (b, j) in zip(joints, joints[1:]):
            part = substring(geom, a, b, normalized=True)
            ends[i], ends[j] = part.coords[0], part.coords[-1]
            ways[i].append((j, part.length, part))
            ways[j].append((i, part.length + 60.0, part.reverse()))
    start, goal = (min(ends, key=lambda k: float(np.hypot(*np.subtract(ends[k], p)))) for p in (START, END))
    best, came, waiting = {start: 0.0}, {}, [(0.0, start)]
    while waiting:
        far, here = heapq.heappop(waiting)
        if here == goal:
            break
        for there, length, part in ways[here]:
            if far + length < best.get(there, np.inf):
                best[there], came[there] = far + length, (here, part)
                heapq.heappush(waiting, (far + length, there))
    parts = []
    while goal != start:
        goal, part = came[goal]
        parts.append(np.asarray(part.coords))
    points = np.vstack(parts[::-1])
    return points[np.r_[True, np.hypot(*np.diff(points, axis=0).T) > 0.01]]


def _bump(s: np.ndarray, middle: float, half: float, ramp: float) -> np.ndarray:
    """1 within `half` of `middle`, falling smoothly to 0 over `ramp` more."""
    t = np.clip((np.abs(s - middle) - half) / ramp, 0.0, 1.0)
    return 1 - t * t * (3 - 2 * t)


@lru_cache(maxsize=1)
def tracks() -> dict:
    """`down` to Haneda, and `up` beside it on its right, going back: trains keep left."""
    line = _mapped()
    down = rt.smooth(line[line[:, 0] < 6900.0], sigma=18)
    s = np.arange(0.0, rt.lengths(down)[-1], 4.0)
    away = APART + (ISLAND - APART) * _bump(s, rt.along(down, KAMATA), HALF_PLATFORM - 6.0, 70.0)
    ahead = rt.at(down, s + 0.5) - rt.at(down, s - 0.5)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    up = rt.at(down, s) + np.column_stack((-ahead[:, 1], ahead[:, 0])) * away[:, None]
    return {"down": down, "up": rt.smooth(up[::-1], sigma=10)}


def heights(points: np.ndarray) -> np.ndarray:
    """How high the rails lie at points of either track."""
    down = tracks()["down"]
    total = rt.lengths(down)[-1]
    s = np.arange(0.0, total + 1.0)
    knots = [rt.along(down, p) for p, _ in PROFILE]
    y = np.interp(s, knots, [height for _, height in PROFILE])
    kernel = np.exp(-0.5 * (np.arange(-36, 37) / 12.0) ** 2)
    y = np.convolve(np.pad(y, 36, mode="edge"), kernel / kernel.sum(), "valid")
    line = shapely.LineString(down)
    return np.interp(shapely.line_locate_point(line, shapely.points(points)), s, y)


def _dense(line: np.ndarray, step: float = 12.0) -> np.ndarray:
    """The line with a point at least every `step` metres, for its heights to follow."""
    return np.asarray(shapely.segmentize(shapely.LineString(line), step).coords)


def _hall(at: float, turn: int, gate: tuple, name: str, width: tuple, length: float, feet: float, flights: list) -> dict:
    """An entrance under the tracks: its row of gates crosses them `at` metres along the track to Haneda, and one goes in
    along the track (`turn` 1) or against it. `width`: m to the left and right of that track; `feet`: m from the gates to
    the foot of the stairs, each a (track, m to the left of the track to Haneda, width)."""
    down = tracks()["down"]
    origin = rt.at(down, at)
    way = rt.at(down, at + turn * 24.0) - origin
    way /= np.linalg.norm(way)
    left = rt.left(way) * turn
    corners = [(0, width[0]), (0, -width[1]), (length, -width[1]), (length, width[0])]
    stairs = [(track, origin + way * feet + left * side, way, wide) for track, side, wide in flights]
    return {"gates": {0: gate}, "name": name, "flights": stairs,
            "ring": [(origin + way * a + left * b).tolist() for a, b in corners]}


def _stations() -> list:
    down, up = tracks()["down"], tracks()["up"]
    at = [rt.along(down, p) for p in (SHINAGAWA, KAMATA, TERMINAL)]

    def beside(stop: float) -> dict:
        """The platforms on the outer sides of the two tracks."""
        back = rt.along(up, rt.at(down, stop))
        return {number: shapely.Polygon(rt.band(line, s - HALF_PLATFORM, s + HALF_PLATFORM, EDGE, EDGE + SIDE_PLATFORM))
                for number, line, s in (("1", down, stop), ("2", up, back))}

    def stairs(near: float) -> list:
        """Those up to the platforms beside the tracks, `near` m from the middle of either track."""
        return [("down", near, 2.4), ("up", -APART - near, 2.4)]

    # where the stairs come up beside a train that stands, its doors need room before them
    clear, near = EDGE + 2.55, EDGE + SIDE_PLATFORM / 2
    island = shapely.Polygon(rt.band(down, at[1] - HALF_PLATFORM, at[1] + HALF_PLATFORM, -EDGE, EDGE - ISLAND))
    sides = {"down": ("1", "1"), "up": ("2", "2")}
    return [
        {"id": "KeikyuShinagawa", "code": "KK01", "name": "Shinagawa", "nameJa": "品川", "platforms": sides,
         "outlines": beside(at[0]),
         "halls": [_hall(at[0] - 72.0, 1, ("高輪口", "Takanawa Gate"), "京急 品川駅",
                       (clear + 2.55, APART + clear + 2.55), 34.0, 14.0, stairs(clear))]},
        {"id": "KeikyuKamata", "code": "KK11", "name": "Keikyu Kamata", "nameJa": "京急蒲田",
         "platforms": {"down": ("1", "1;4"), "up": ("4", "1;4")}, "outlines": {"1;4": island},
         "halls": [_hall(at[1] + 72.0, -1, ("中央改札", "Central Gate"), "京急蒲田駅", (4.0, ISLAND + 4.0), 34.0, 14.0,
                       [("down", -ISLAND / 2, 3.4)])]},
        {"id": "HanedaTerminal3", "code": "KK16", "name": "Haneda Airport Terminal 3", "nameJa": "羽田空港第3ターミナル",
         "platforms": sides, "outlines": beside(at[2]),
         "halls": [_hall(at[2] + 96.0, -1, ("改札口", "Ticket Gates"), "京急 羽田空港第3ターミナル駅",
                       (near + 3.4, APART + near + 3.4), 34.0, 14.0, stairs(near))]},
    ]


UNDERGROUND = 2
# m from Shinagawa's gates to the pavement of the street
PASSAGE = 24.0


@lru_cache(maxsize=1)
def plan() -> railway.Rail:
    """The whole line, with Terminal 3's station still over the street."""
    return railway.section(_stations(), tracks(), [], BOUND, FARES, LINE)


def _between(line: np.ndarray, low: float, high: float):
    """The parts of a track whose rails are from `low` to `high`."""
    points = rt.at(line, np.arange(0.0, rt.lengths(line)[-1], 2.0))
    y = heights(points)
    inside = (y >= low) & (y < high)
    runs = np.split(np.arange(len(points)), np.flatnonzero(np.diff(inside.astype(int))) + 1)
    return shapely.MultiLineString([points[run] for run in runs if inside[run[0]] and len(run) > 1])


def level_tracks() -> list:
    """The tracks where they lie on the viaduct's deck."""
    return [part for line in tracks().values() for part in lines(_between(line, RAIL_TOP - FLAT, RAIL_TOP + FLAT))]


@lru_cache(maxsize=1)
def deck():
    """What the viaduct has to carry of the line."""
    slab = shapely.union_all([_between(line, RAIL_TOP - FLAT, np.inf).buffer(4.0, cap_style="flat")
                              for line in tracks().values()])
    platforms = [p.plan.buffer(0.3, join_style="mitre") for p in plan().platforms if p.station != UNDERGROUND]
    platforms += [ground.buffer(0.3, join_style="mitre") for *_, ground in passed()]
    halls = [shapely.Polygon(s["halls"][0]["ring"]).buffer(0.3, join_style="mitre") for s in _stations()[:UNDERGROUND]]
    slab = shapely.union_all([slab, *platforms, *halls]).buffer(0.6).buffer(-0.6)
    return slab.difference(shapely.union_all([f.well for f in upward()]))


def upward() -> list[Flight]:
    return [f for p in plan().platforms if p.station != UNDERGROUND for f in p.flights]


def downward() -> list[Flight]:
    return [f for p in plan().platforms if p.station == UNDERGROUND for f in p.flights]


@lru_cache(maxsize=1)
def envelope():
    """What needs room over it of what is not underground."""
    open_air = shapely.union_all([_between(line, -ROOF - 0.5, np.inf).buffer(12.0) for line in tracks().values()])
    return shapely.union_all([plan().envelope.intersection(open_air), *(ground for *_, ground in passed()),
                              *(piece.ground for piece in pieces() if piece.kind != "tunnel")])


# ---- the stations it runs through

# m from one column under a platform's roof to the next, and from one name board to the next
COLUMNS, BOARDS = 12.0, 45.0


@lru_cache(maxsize=1)
def passed() -> list[tuple]:
    """(Japanese name, English name, plan) of every platform on the viaduct where no train stops here."""
    ours = shapely.union_all([shapely.LineString(line).buffer(EDGE) for line in tracks().values()])
    mapped = [row["geom"] for row in overture("infrastructure")
              if row["class"] == "platform" and row["geom"].geom_type == "Polygon"]
    out = []
    for japanese, english, at in PASSED:
        for geom in mapped:
            if geom.distance(shapely.Point(at)) < 60.0 and geom.distance(ours) < 4.0:
                out += [(japanese, english, part.simplify(0.1)) for part in polygons(geom.difference(ours), 60.0)]
    return out


def passed_monuments() -> list[Monument]:
    """Those platforms with their roofs, and boards with the station's name towards the tracks."""
    out = []
    middle = shapely.LineString(middle_line())
    for japanese, english, ground in passed():
        along = [middle.project(shapely.Point(p)) for p in ground.exterior.coords]
        columns, rods, signs = [], [], []
        for number, s in enumerate(np.arange(min(along) + 6.0, max(along) - 5.0, COLUMNS)):
            at, way = np.array(middle.interpolate(s).coords[0]), np.array(middle.interpolate(s + 1).coords[0])
            left = rt.left(way - at)
            across = lines(shapely.LineString([at - left * 14.0, at + left * 14.0]).intersection(ground))
            if not across:
                continue
            cut = max(across, key=lambda part: part.length)
            post = np.array(cut.interpolate(0.5, normalized=True).coords[0])
            columns.append(post.round(2).tolist())
            if number % round(BOARDS / COLUMNS) == 1:
                normal = at - post
                normal /= np.linalg.norm(normal)
                board = post + (way - at) * 5.0
                for side in (normal, -normal):
                    signs.append(_sign(japanese, board + side * 0.08, side, PLATFORM + 2.55, 2.6, 0.6, 3))
                    signs.append(_sign(english, board + side * 0.08, side, PLATFORM + 2.1, 2.6, 0.3, 3))
                rods.append([*board.round(2).tolist(), round(PLATFORM + 2.0, 2)])
        roof = ground.buffer(-0.2, join_style="mitre")
        spec = {"top": rings(ground), "open": [], "lit": [rings(ground)], "edge": [], "line": [], "floor": PLATFORM,
                "roof": [rings(p) for p in polygons(roof, 4.0)], "under": railway.ROOF[0], "over": railway.ROOF[1],
                "columns": columns, "rods": rods}
        x, z = ground.centroid.coords[0]
        out.append(Monument("rail_platform", x, z, spec, signs=signs))
    return out


# ---- the ramps, the bridge, the cutting and the tunnels

# m of the line in one model of them, so that each is in the tile it lies in, and m between the points of its curve
PIECE, STEP = 48.0, 6.0
# how far from the viaduct's height the rails may be and still count as on it, and m the walls are thick
FLAT, THICK = 0.015, 0.3
# below this the rails are in a tunnel, and from this up a ramp is a bridge, which streets can pass under
COVERED, OPEN = -ROOF - 0.5, 3.4


@dataclass(frozen=True)
class Piece:
    """A few metres of the line off the viaduct's deck, from section `index` of its middle to the next."""

    index: int
    kind: str  # "wall" on the ground, on the deck or in a cutting, "bridge" or "tunnel"
    half: float  # m from its middle to its walls
    station: bool
    y: tuple  # of the rails at both ends
    ground: object


@lru_cache(maxsize=1)
def _sections() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(points midway between the tracks where they run side by side, the way ahead there, how high the rails lie)."""
    down = tracks()["down"]
    s = np.arange(0.0, rt.lengths(down)[-1] - 1.0, STEP)
    ahead = rt.at(down, s + 0.5) - rt.at(down, s - 0.5)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    points = rt.at(down, s) + np.column_stack((-ahead[:, 1], ahead[:, 0])) * APART / 2
    return points, ahead, heights(points)


def middle_line() -> np.ndarray:
    return _sections()[0]


@lru_cache(maxsize=1)
def pieces() -> list[Piece]:
    points, ahead, y = _sections()
    side = np.column_stack((-ahead[:, 1], ahead[:, 0]))
    crossing, halls = ([rt.along(points, p) for p in ends] for ends in (CROSSING, (TERMINAL,)))
    along = rt.lengths(points)
    out = []
    for i in range(len(points) - 1):
        if max(abs(y[i] - RAIL_TOP), abs(y[i + 1] - RAIL_TOP)) < FLAT:
            continue
        mean, middle = (y[i] + y[i + 1]) / 2, (along[i] + along[i + 1]) / 2
        station = abs(middle - halls[0]) < HALF_PLATFORM
        over = crossing[0] < middle < crossing[1]
        kind = "tunnel" if mean < COVERED else "bridge" if over or OPEN < mean < RAIL_TOP - 0.5 else "wall"
        half = APART / 2 + EDGE if station else WALL
        reach = half + THICK
        corners = [points[i] - side[i] * reach, points[i] + side[i] * reach,
                   points[i + 1] + side[i + 1] * reach, points[i + 1] - side[i + 1] * reach]
        out.append(Piece(i, kind, round(half, 3), bool(station), (float(y[i]), float(y[i + 1])), shapely.Polygon(corners)))
    return out


def cuttings():
    """The ground that is open over the line where it goes down: there is no street there."""
    return shapely.union_all([p.ground for p in pieces() if p.kind == "wall" and min(p.y) < 0.2])


def way_monuments() -> list[Monument]:
    points, ahead, y = _sections()
    out, run = [], []
    count = int(PIECE / STEP)
    every = pieces()
    for piece, after in zip(every, [*every[1:], None]):
        run.append(piece)
        if after and after.index == piece.index + 1 and len(run) < count:
            continue
        i, j = run[0].index, piece.index + 2
        kinds = {p.index: p.kind for p in every}
        mouths = [[k - i, 1] for k in range(i, j - 1)
                  if {kinds.get(k - 1), kinds[k]} == {"wall", "tunnel"}]
        spec = {"points": points[i:j].round(3).tolist(), "ahead": ahead[i:j].round(5).tolist(), "y": y[i:j].round(3).tolist(),
                "walls": [p.half for p in run], "kind": [p.kind for p in run], "station": [p.station for p in run],
                "roof": ROOF, "apart": APART, "mouths": mouths}
        solids = [(p.ground, round(max(max(p.y) + 0.95, 1.1), 2)) for p in run if p.kind == "wall" and max(p.y) < RAIL_TOP - 0.5]
        middle = points[(i + j) // 2]
        out.append(Monument("keikyu_way", float(middle[0]), float(middle[1]), spec, solids=solids))
        run = []
    return out


# ---- the station under Terminal 3

# m down a flight from which the floor over it is closed again
CLOSED = 5.4


def opening(flight: Flight):
    """The hole in the terminal's floor over a flight."""
    return flight.rect(0.0, CLOSED)


def _parapets(flight: Flight) -> list:
    """What stands round the opening: along both sides and across its far end."""
    half = flight.width / 2
    return [(flight.rect(0.0, CLOSED + 0.15, half, half + 0.15), 1.1), (flight.rect(0.0, CLOSED + 0.15, -half - 0.15, -half), 1.1),
            (flight.rect(CLOSED, CLOSED + 0.15), 1.1)]


def underground_monuments() -> list[Monument]:
    rail = plan()
    out = []
    for platform in (p for p in rail.platforms if p.station == UNDERGROUND):
        ground = railway.railway_sheets.floor(platform.plan, platform.flights)
        marks = railway.railway_platforms.markings(ground, platform.lines)
        signs = [s for s in turned()["signs"] if s["y"] < 0 and platform.plan.contains(shapely.Point(s["x"], s["z"]))]
        # the edge that has no track along it is the wall of the station
        near = shapely.union_all([shapely.LineString(line).buffer(EDGE + 0.6) for line in platform.lines])
        wells = shapely.union_all([f.rect(-0.1, f.run) for f in platform.flights])
        walls = [np.round(part.coords, 2).tolist() for part in lines(platform.plan.exterior.difference(near).difference(wells))]
        spec = {"floor": -PLATFORM, "rail": LOW, "roof": LOW + ROOF, "top": rings(ground), "plan": rings(platform.plan)[0],
                "edge": [rings(p) for p in marks["edge"]], "line": [rings(p) for p in marks["line"]], "walls": walls,
                "columns": [list(c) for c in platform.columns],
                "ceiling": [rings(p) for p in polygons(platform.plan.difference(wells), 0.5)],
                "rods": [[s["x"], s["z"], round(s["y"] + s["h"] / 2, 2)] for s in signs]}
        x, z = platform.plan.centroid.coords[0]
        out.append(Monument("keikyu_platform", x, z, spec))
        for flight in platform.flights:
            x, z = flight.footprint.centroid.coords[0]
            numbers = sorted(face.number for face in platform.faces)
            record = {**flight.record(), "closed": CLOSED, "roof": LOW + ROOF,
                      "platforms": [[int(n), list(railway.rgb(LINE["color"]))] for n in numbers]}
            out.append(Monument("keikyu_descent", x, z, record, solids=_parapets(flight)))
    return out


def hall_below():
    """The ground behind the gates of Terminal 3's station."""
    return shapely.Polygon(_stations()[UNDERGROUND]["halls"][0]["ring"])


def _entrance_below(room: Monument) -> list[Monument]:
    """The entrance of Terminal 3's station: closed overhead, with a storey on it, and open in the floor for the stairs."""
    ring = shapely.Polygon(room.spec["ring"])
    room.spec["ceiling"] = [rings(ring)]
    room.paved = None
    upstairs = ring.buffer(0.6, join_style="mitre")
    x, z = ring.centroid.coords[0]
    return [room, Monument("keikyu_annex", x, z, {"ring": rings(upstairs)[0], "top": 8.6}, replaces=upstairs.buffer(0.3),
                           clear=upstairs.buffer(1.0))]


@lru_cache(maxsize=1)
def built() -> list[Monument]:
    """Everything of the line that is not a slab or a track of the viaduct."""
    below = shapely.union_all([f.footprint.buffer(1.0) for f in downward()])
    hall = hall_below()
    out = []
    for m in plan().monuments:
        at = shapely.Point(m.x, m.z)
        if m.model == "rail_hall" and hall.contains(at):
            out += _entrance_below(m)
        elif not (m.model == "rail_flight" and below.contains(at)):
            out.append(m)
    platforms = shapely.union_all([p.plan.buffer(1.0) for p in plan().platforms if p.station == UNDERGROUND])
    out += [m for m in structures() if not (m.model == "rail_platform" and platforms.contains(shapely.Point(m.x, m.z)))]
    return [*out, *passed_monuments(), *way_monuments(), *underground_monuments()]


@lru_cache(maxsize=1)
def structures() -> list[Monument]:
    """The platforms, and with them the floors one walks on. Buildings leave the line its room, so none are held up."""
    return railway.structures(plan(), [], deck())


def _down(y: float) -> float:
    return round(-y, 3) + 0.0


@lru_cache(maxsize=1)
def turned() -> dict:
    """railway.py's record of the line with Terminal 3's station below the street, for the game."""
    data = {**plan().data}
    data["signs"] = [{**s, "y": round(s["y"] - 2 * PLATFORM, 2)} if s["station"] == UNDERGROUND and s["y"] > PLATFORM else s
                     for s in data["signs"]]
    return data


def record() -> dict:
    """The line as the guide of one of its parts has it."""
    rail = plan()
    structures()
    data = {**turned()}
    below = {k for k, p in enumerate(rail.platforms) if p.station == UNDERGROUND}
    data["sheets"] = [sheet if k not in below else
                      {**sheet, "points": [_down(v) if i % 3 == 1 else v for i, v in enumerate(sheet["points"])],
                       "wallFloors": [[_down(v) for v in floors] for floors in sheet["wallFloors"]]}
                      for k, sheet in enumerate(rail.data["sheets"])]
    for sheet in data["sheets"]:
        sheet["id"] = "keikyu_" + sheet["id"]
    data["feet"] = [[round(float(v), 2) for p in ring.exterior.coords[:-1] for v in p]
                    for ring in [*(f.feet for f in upward()), *(opening(f) for f in downward())]]
    out = []
    for track in data["tracks"]:
        line = np.reshape(track["points"], (-1, 2))
        dense = np.round(_dense(line), 2)
        along = {id(stop): rt.at(line, stop["s"]) for stop in track["stops"]}
        out.append({**track, "points": dense.ravel().tolist(), "heights": heights(dense).round(3).tolist(),
                    "stops": [{**stop, "s": round(rt.along(dense, along[id(stop)]), 2)} for stop in track["stops"]]})
    data["tracks"] = out
    return data


def passage():
    """The way from Shinagawa's gates through the station's building to the street."""
    b, a = np.reshape(plan().data["gates"][0]["line"], (2, 2))
    out = np.asarray(plan().data["gates"][0]["out"])
    west = (a - b) / np.linalg.norm(a - b)
    return shapely.Polygon([b, a + west * PASSAGE, a + west * PASSAGE + out * 9.0, b + out * 9.0])


def place(index: int, district: str) -> dict:
    """The landmark of a station, before its gates: at the lane in front of the stairs to the train that goes on."""
    data = plan().data
    station, gate = data["stations"][index], data["gates"][index]
    a, b = np.reshape(gate["line"], (2, 2))
    along, out = (b - a) / np.linalg.norm(b - a), np.asarray(gate["out"])
    foot = _stations()[index]["halls"][0]["flights"][-1 if station is data["stations"][-1] else 0][1]
    lane = min(lanes(a, b)[1], key=lambda t: abs(t - (foot - a) @ along))
    at = a + along * lane
    return {"id": "kk" + station["code"][2:], "district": district, "name": station["name"], "nameJa": station["nameJa"],
            "x": round(float(at[0]), 2), "z": round(float(at[1]), 2), "height": 5,
            "spawn": [*(round(float(v), 2) for v in at + out * 9), round(float(np.arctan2(*out)), 4)]}
