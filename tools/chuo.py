"""The Chuo Line from Shinjuku through Yotsuya, Ochanomizu and Kanda to Tokyo Station (docs/railway.md): the orange rapid
trains, which run through to Tokyo, and the yellow local ones beside them, which stop everywhere and turn back at
Ochanomizu; their four tracks, the nine stations between, and how both turn round where they end.

It is planned by railway.py as the Yamanote Line is, and lies all the way on the city's common deck. The stations in
Shinjuku and Yoyogi are the western city's: their platforms for these lines were there before the trains, and the guide only
names them. The parts of the strip along the line, Kanda and Tokyo Station each draw what of it lies there.
"""
from dataclasses import dataclass, field
from functools import lru_cache

import numpy as np
import pyarrow.parquet as pq
import shapely

import railway
import railway_track as rt
from area import AREAS
from common import lines, primary_name, to_local
from handmade import Monument
from monuments_shinjuku import lanes
from railway_flights import RUN
from railway_platforms import side_of

DATA = AREAS["gaien"].overture
RAPID = {"code": "JC", "name": "Chuo Line Rapid", "nameJa": "中央線", "color": "#f15a22"}
LOCAL = {"code": "JB", "name": "Chuo-Sobu Line", "nameJa": "総武線", "color": "#ffd400"}
# what the map calls their tracks
RAPIDS, LOCALS = ("中央本線", "JR中央線"), ("中央緩行線", "総武緩行線", "中央・総武緩行線")


@dataclass(frozen=True)
class Service:
    """The trains of one track. `names`, `start`, `end`: its rails on the map, and points on them where they are followed
    from and to; `calls`: where they stop in the western city, as (station, number there, platform, where the middle of a train
    stands, the side its doors open); `offset`: s on the game's clock at which a train sets out, or `after`: the track that its
    trains came in on, and `dwell`: s they then still stand. The lines cross each other and the Yamanote Line on the level:
    with these times no two trains are ever at a crossing at once (test/chuo.test.ts)."""

    line: dict
    bound: tuple
    names: tuple
    start: tuple
    end: tuple
    calls: tuple
    offset: int = 0
    after: str | None = None
    dwell: int = 0


SERVICES = {
    "down": Service(RAPID, ("for Tokyo", "東京方面"), RAPIDS, (-12374, -1431), (5925, 1094),
                    (("shinjuku", "JC05", "8", (14, -20), -1),), offset=100),
    "up": Service(RAPID, ("for Shinjuku", "新宿方面"), RAPIDS, (5917, 1091), (-12321, -1424),
                  (("shinjuku", "JC05", "12", (-18.5, -20), 1),), after="down", dwell=30),
    "local_down": Service(LOCAL, ("for Ochanomizu", "御茶ノ水方面"), LOCALS, (-2569, -1766), (9843, -716),
                          (("shinjuku", "JB10", "13", (-25, -41), 1), ("yoyogi", "JB11", "4", (142, 625), -1)), offset=40),
    "local_up": Service(LOCAL, ("for Shinjuku", "新宿方面"), LOCALS, (9843, -712), (-3641, -1724),
                        (("yoyogi", "JB11", "3", (143, 652), -1), ("shinjuku", "JB10", "16", (-57, -36), 1)),
                        after="local_down", dwell=30),
}
# m/s at which they run between stations, which are further apart than the Yamanote Line's
TOP = 28
# where the lines come into the city from the north and west (z), and where the local trains' rails end past Ochanomizu
NORTH, BUFFERS = -1150.0, (5978.0, -1016.0)
# m between two tracks at least: where the map has them closer, two trains could not pass
APART = 3.8
# where the trains that go back from Tokyo and Ochanomizu leave the track they came in on, and where they are on their own
CROSSOVERS = {"up": ((6023.0, 800.0), (6060.0, 690.0)), "local_up": ((5735.0, -1093.0), (5640.0, -1148.0))}
# from where to where (x) the orange trains' way back is moved off the yellow ones' beside it
BESIDE = (5200.0, 5720.0)

# JR's kilometres from Tokyo to each station, the western city's too
KM = {"Tokyo": 0.0, "Kanda": 1.3, "Ochanomizu": 2.6, "Suidobashi": 3.4, "Iidabashi": 4.3, "Ichigaya": 5.8, "Yotsuya": 6.6,
      "Shinanomachi": 7.9, "Sendagaya": 8.6, "yoyogi": 9.6, "shinjuku": 10.3, "harajuku": 11.1, "shibuya": 12.3}


@dataclass(frozen=True)
class Stop:
    """A station of its own. `platforms`: the number and the mapped outline each track's trains stop at. The gates cross the
    line at the point `gates`, and one goes in along the track to Tokyo (`turn` 1) or against it; `side`: m of the ground
    behind them past the stairs on either side; `also`: its number on the yellow line, if it is on both."""

    id: str
    code: str
    name: str
    name_ja: str
    at: tuple
    platforms: dict
    gates: tuple
    turn: int
    gate: tuple = ("改札口", "Ticket Gates")
    line: dict = field(default_factory=lambda: LOCAL)
    also: str | None = None
    side: float = 3.4
    width: float = 3.0


def _both(down: str, up: str, ref: str) -> dict:
    """The local trains at an island between their tracks."""
    return {"local_down": (down, ref), "local_up": (up, ref)}


STOPS = [
    Stop("Sendagaya", "JB12", "Sendagaya", "千駄ケ谷", (980, 975), {"local_down": ("2", "2"), "local_up": ("1", "1")},
         (1014, 972), -1),
    Stop("Shinanomachi", "JB13", "Shinanomachi", "信濃町", (1820, 1110), _both("1", "2", "1;2"), (1746, 1096), 1,
         width=2.4),
    Stop("Yotsuya", "JC04", "Yotsuya", "四ツ谷", (2711, 454),
         {"down": ("1", "1;2"), "up": ("2", "1;2"), "local_down": ("3", "3;4"), "local_up": ("4", "3;4")},
         (2707, 442), 1, ("四ツ谷口", "Yotsuya Gate"), RAPID, "JB14"),
    Stop("Ichigaya", "JB15", "Ichigaya", "市ケ谷", (3194, -168), _both("2", "1", "1;2"), (3161, -148), -1),
    Stop("Iidabashi", "JB16", "Iidabashi", "飯田橋", (3967, -1232), _both("2", "1", "1;2"), (3893, -1134), 1,
         ("西口", "West Gate")),
    Stop("Suidobashi", "JB17", "Suidobashi", "水道橋", (4808, -1336), {"local_down": ("2", "2"), "local_up": ("1", "1")},
         (4931, -1325), -1, ("東口", "East Gate"), width=2.4),
    Stop("Ochanomizu", "JC03", "Ochanomizu", "御茶ノ水", (5842, -1060),
         {"down": ("4", "3;4"), "local_up": ("3", "3;4"), "up": ("1", "1;2")},
         (5915, -1035), -1, ("聖橋口", "Hijiribashi Gate"), RAPID, "JB18"),
    Stop("Kanda", "JC02", "Kanda", "神田", (6357, -210), {"down": ("5", "5;6"), "up": ("6", "5;6")}, (6330, -128), -1,
         ("南口", "South Gate"), RAPID),
    Stop("Tokyo", "JC01", "Tokyo", "東京", (5956, 951), {"up": ("2", "1;2")}, (5982, 884), 1,
         ("丸の内中央口", "Marunouchi Central"), RAPID),
]


KANDA, TOKYO = 7, 8  # those that the guides of ueno.py and tokyo.py name


def _mapped(track: str) -> np.ndarray:
    """A track as the map has it, in the city: it comes from the west, or leaves that way."""
    service = SERVICES[track]
    line = rt.way(DATA / "segment.parquet", service.names, service.start, service.end)
    outside = np.flatnonzero((line[:, 0] < 0) & (line[:, 1] < NORTH))
    return line[:outside[0] + 1] if service.after else line[outside[-1]:]


def _nearest(points: np.ndarray, line: np.ndarray) -> np.ndarray:
    other = shapely.LineString(line)
    return shapely.get_coordinates(other.interpolate(other.project(shapely.points(points))))


def _clear_of(points: np.ndarray, line: np.ndarray, within: tuple = (-np.inf, np.inf)) -> np.ndarray:
    """A track moved to at least APART from the `line` beside it, from one x to another."""
    beside = _nearest(points, line)
    away = points - beside
    far = np.linalg.norm(away, axis=1)
    move = (points[:, 0] > within[0]) & (points[:, 0] < within[1]) & (far < APART)
    return np.where(move[:, None], beside + away * (APART / np.maximum(far, 0.1))[:, None], points)


def _turning(points: np.ndarray, came: np.ndarray, crossover: tuple) -> np.ndarray:
    """The way back of trains that came in on the track `came`: along that one as far as the crossover to its own."""
    line = shapely.LineString(came)
    leaves, own = (line.project(shapely.Point(p)) for p in crossover)
    on = _nearest(points, came)
    t = np.clip((line.project(shapely.points(points)) - own) / (leaves - own), 0.0, 1.0)
    return points + (on - points) * (t * t * (3 - 2 * t))[:, None]


@lru_cache(maxsize=1)
def tracks() -> dict:
    """Those to Tokyo and Ochanomizu and those back: trains keep left. A train goes back from the platform where it came
    in, and crosses to its own track beyond."""
    out = {track: _mapped(track) for track in SERVICES}
    end = rt.along(out["local_down"], BUFFERS)
    out["local_down"] = rt.at(out["local_down"], np.append(np.arange(0.0, end, 2.0), end))
    ours = {track: rt.at(out[track], np.arange(0.0, rt.lengths(out[track])[-1], 2.0)) for track in CROSSOVERS}
    ours["local_up"] = ours["local_up"][round(rt.along(ours["local_up"], BUFFERS) / 2):]
    ours = {track: _clear_of(points, out[SERVICES[track].after]) for track, points in ours.items()}
    ours["up"] = _clear_of(ours["up"], ours["local_up"], BESIDE)
    out |= {track: _turning(points, out[SERVICES[track].after], CROSSOVERS[track]) for track, points in ours.items()}
    return {track: rt.smooth(line) for track, line in out.items()}


def _rows(kind: str) -> list[dict]:
    rows = pq.read_table(DATA / f"{kind}.parquet").to_pylist()
    return [{**row, "geom": geom} for row, geom in zip(rows, to_local(shapely.from_wkb([row["geometry"] for row in rows])))]


@lru_cache(maxsize=1)
def _idle() -> dict:
    """The tracks on the other side of the two platforms that trains go back from, where none of the game's go."""
    return {"Tokyo": lines(shapely.LineString(_mapped("up")).intersection(shapely.box(5800, 800, 6100, 1200)))[0],
            "Ochanomizu": lines(shapely.LineString(_mapped("local_up")).intersection(shapely.box(5748, -1200, 5938, -900)))[0]}


@lru_cache(maxsize=1)
def other_tracks() -> list:
    """Those of the two lines that no train of the game takes, east of the western city."""
    city = shapely.box(AREAS["west"].bounds[2], -1700.0, AREAS["ueno"].bounds[2], 1470.0)
    ours = shapely.union_all([shapely.LineString(line).buffer(DRAWN) for line in tracks().values()])
    found = [part for row in _rows("segment") if row["subtype"] == "rail" and (primary_name(row) or "") in LOCALS
             for part in lines(row["geom"].intersection(city).difference(ours)) if part.length > 30]
    return [*found, *_idle().values()]


@lru_cache(maxsize=1)
def _outlines() -> dict:
    """The mapped outline of every platform a train stops at: (station, ref)."""
    mapped = [row for row in _rows("infrastructure") if row["class"] == "platform" and row["geom"].geom_type == "Polygon"
              and not (dict(row["source_tags"] or []).get("level") or "").startswith("-")]  # an underground line's
    out = {}
    for stop in STOPS:
        for _, ref in stop.platforms.values():
            found = [row["geom"] for row in mapped if dict(row["source_tags"] or []).get("ref") == ref]
            out[stop.id, ref] = min(found, key=lambda geom: geom.distance(shapely.Point(stop.at)))
    return out


def _hall(stop: Stop) -> dict:
    """The entrance under the tracks: a row of gates across them, and behind it the stairs up to each platform."""
    first = next(iter(stop.platforms))
    down = tracks()[first][::-1 if SERVICES[first].after else 1]
    origin = rt.at(down, rt.along(down, stop.gates))
    way = rt.at(down, rt.along(down, stop.gates) + stop.turn * 24.0) - origin
    way /= np.linalg.norm(way)
    left = rt.left(way)
    flights, sides = [], []
    # one flight to each platform, listed under the first of the tracks beside it
    for ref, track in {ref: track for track, (_, ref) in reversed(stop.platforms.items())}.items():
        line, ground = tracks()[track], _outlines()[stop.id, ref]
        s = rt.along(line, origin + way * (FEET + RUN))
        middle, near, wide = railway.middle(ground, line, s, side_of(line, s, ground))
        if [r for _, r in stop.platforms.values()].count(ref) + (stop.id in _idle()) == 1:
            # trains on one side only: more room between them and the stairs than behind those
            middle = middle - near * max((wide - stop.width) / 2 - BEHIND, 0.0)
        side = float((middle - origin) @ left)
        flights.append((track, origin + way * FEET + left * side, way, stop.width))
        sides.append(side)
    near, far = min(sides) - stop.width / 2 - stop.side, max(sides) + stop.width / 2 + stop.side
    corners = [(0, far), (0, near), (LENGTH, near), (LENGTH, far)]
    if far - near > GATES:
        # no more gates than one needs: the hall is wider behind them
        low, high = (near + far - GATES) / 2, (near + far + GATES) / 2
        corners = [(0, high), (0, low), (WIDENS, near), *corners[2:], (WIDENS, far)]
    return {"gates": {0: stop.gate}, "name": f"JR {stop.name_ja}駅", "flights": flights,
            "ring": [(origin + way * a + left * b).tolist() for a, b in corners]}


# m from the middle of a track that is drawn as ours within which a mapped one is the same
DRAWN = 3.2
# m from the gates to the foot of the stairs, and to the end of the ground behind them
FEET, LENGTH = 14.0, 32.0
# m of the platform behind the stairs, where there is no other track
BEHIND = 1.0
# m of gates side by side at most, and from them to where the ground behind is as wide as its stairs need
GATES, WIDENS = 18.0, 7.0


def _idle_side(stop: Stop) -> list[dict]:
    """The side of a platform where no train of the game goes."""
    rapid = stop.id == "Tokyo"
    if stop.id not in _idle():
        return []
    line = RAPID if rapid else LOCAL
    tint = tuple(bytes.fromhex(line["color"][1:]))
    return [{"number": "1" if rapid else "2", "ref": "1;2", "at": stop.at, "bound": ("回送", "Not in service", tint),
             "line": np.asarray(_idle()[stop.id].coords), "board": {"code": stop.code if rapid else stop.also,
                                                                  "color": line["color"]}}]


@lru_cache(maxsize=1)
def _stations() -> list[dict]:
    return [{"id": "Chuo" + stop.id, "code": stop.code, "name": stop.name, "nameJa": stop.name_ja, "platforms": stop.platforms,
             "outlines": {ref: _outlines()[stop.id, ref] for _, ref in stop.platforms.values()}, "halls": [_hall(stop)],
             "others": _idle_side(stop), "line": stop.line, "codes": {"JB": stop.also}} for stop in STOPS]


@lru_cache(maxsize=1)
def plan() -> railway.Rail:
    km = [KM[stop.id] for stop in STOPS]
    fares = [[railway.fare(abs(a - b)) for b in km] for a in km]
    return railway.section(_stations(), tracks(), other_tracks(), {track: service.bound for track, service in SERVICES.items()},
                           fares, RAPID, {track: service.line for track, service in SERVICES.items() if service.line is LOCAL})


@lru_cache(maxsize=1)
def deck():
    """What the common deck has to carry of the line."""
    slab = shapely.union_all([shapely.LineString(line).buffer(4.0, cap_style="flat") for line in tracks().values()])
    halls = [shapely.Polygon(station["halls"][0]["ring"]) for station in _stations()]
    grounds = [p.plan for p in plan().platforms] + halls
    slab = shapely.union_all([slab, *(ground.buffer(0.3, join_style="mitre") for ground in grounds)])
    return slab.buffer(0.6).buffer(-0.6).difference(shapely.union_all(plan().wells))


def envelope():
    """What needs room over it."""
    return plan().envelope


@lru_cache(maxsize=1)
def built() -> list[Monument]:
    """Everything of the line that is not a slab or a track. Buildings leave it its room, so none are held up."""
    return [*plan().monuments, *railway.structures(plan(), [], deck())]


def record() -> dict:
    """The line as the guide of one of its parts has it. A stop `at` a station of another guide is on that one's floor."""
    built()
    data = {**plan().data}
    data["sheets"] = [{**sheet, "id": "chuo_" + sheet["id"]} for sheet in data["sheets"]]
    data["train"] = {**data["train"], "top": TOP}
    ids = [track["id"] for track in data["tracks"]]
    data["tracks"] = [_run(track, ids) for track in data["tracks"]]
    # a train that goes back came in on another track, which has no platform of its own there
    for track in data["tracks"]:
        if "after" in track:
            came, start = data["tracks"][track["after"]], track["stops"][0]
            line = np.reshape(came["points"], (-1, 2))
            s = round(rt.along(line, rt.at(np.reshape(track["points"], (-1, 2)), start["s"])), 2)
            came["stops"].append({**start, "s": s, "doors": -start["doors"]})
    data["through"] = {key: [railway.fare(KM[key] - KM[stop.id]) for stop in STOPS] for key in KM if key.islower()}
    return data


def _run(track: dict, ids: list) -> dict:
    """A track with its stops in the western city and when its trains run."""
    service, line = SERVICES[track["id"]], np.reshape(track["points"], (-1, 2))
    calls = [{"at": station, "code": code, "platform": platform, "s": round(rt.along(line, at), 2), "doors": doors}
             for station, code, platform, at, doors in service.calls]
    stops = sorted([*track["stops"], *calls], key=lambda stop: stop["s"])
    if service.after is None:
        return {**track, "stops": stops, "offset": service.offset}
    return {**track, "stops": stops, "after": ids.index(service.after), "dwell": service.dwell}


def place(index: int, district: str) -> dict:
    """The landmark of a station, before its gates: at the lane in front of the stairs."""
    data = plan().data
    station, gate = data["stations"][index], data["gates"][index]
    a, b = np.reshape(gate["line"], (2, 2))
    along, out = (b - a) / np.linalg.norm(b - a), np.asarray(gate["out"])
    foot = _stations()[index]["halls"][0]["flights"][0][1]
    at = a + along * min(lanes(a, b)[1], key=lambda t: abs(t - (foot - a) @ along))
    # beside the gates of the Yamanote Line in the list of places
    line, line_ja = (" · Chuo Line", " 中央線") if index in (KANDA, TOKYO) else ("", "")
    return {"id": station["code"].lower(), "district": district, "name": station["name"] + line, "nameJa": station["nameJa"] + line_ja,
            "x": round(float(at[0]), 2), "z": round(float(at[1]), 2), "height": 5,
            "spawn": [*(round(float(v), 2) for v in at + out * 9), round(float(np.arctan2(*out)), 4)]}
