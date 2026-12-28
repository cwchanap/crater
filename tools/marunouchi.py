"""The Marunouchi Line from Shinjuku to Tokyo Station: what metro.py lays out of it, and the ways to its platform from
Shinjuku's passages."""
import numpy as np
import pyarrow.parquet as pq
import shapely

import metro
import railway_track as rt
from area import AREAS, ROOT
from common import primary_name, to_local
from metro import APART, LOWER, PLATFORM, Beside, Door, Entrance, Stop
from train_spec import FLOOR

MAP = AREAS["akasaka"].overture / "segment.parquet"
NAMED = "Tokyo Metro Marunouchi Line"
ABOUT = {"code": "M", "name": "Marunouchi Line", "nameJa": "丸ノ内線", "color": "#f62e36"}
BOUND = {"east": ("for Tokyo & Ikebukuro", "東京・池袋方面"), "west": ("for Shinjuku & Ogikubo", "新宿・荻窪方面")}
# m of the line drawn past the last stations
BEYOND = 620.0
# m from the middle of a station over which its tracks are level, and by which they are as deep as the tunnels between
LEVEL, SLOPES = 85.0, 330.0

PROMENADE = (
    Door(("西改札", "West Gate"), ((-67.0, -243.0), (-66.4, -237.6)), (-63.6, -240.7), (-0.99, 0.12), 3.4, -6.45, 2.03),
    Door(("東改札", "East Gate"), ((60.2, -249.8), (60.2, -254.9)), (56.6, -252.3), (1.0, 0.0), 3.4, -5.6, 2.25),
)
# the Ginza Line's trains stop across the platforms at Akasaka-mitsuke
GINZA_LINE = Beside({"code": "G05", "color": "#ff9500"}, ("3", "1"),
                    (("Ginza Line for Asakusa", "銀座線 浅草方面"), ("Ginza Line for Shibuya", "銀座線 渋谷方面")), 1.4, ends=False)

STOPS = [
    Stop("MetroShinjuku", "M08", "Shinjuku", "新宿", (9.1, -255.8), "promenade", ("2", "1"), rail=-13.13, half=(77.0, 72.0),
         doors=PROMENADE),
    Stop("ShinjukuSanchome", "M09", "Shinjuku-sanchome", "新宿三丁目", (327.8, -139.0), "island", ("2", "1"),
         (Entrance(-1, 12.7, 1, -27.0),)),
    Stop("ShinjukuGyoemmae", "M10", "Shinjuku-gyoemmae", "新宿御苑前", (925.5, 156.1), "sides", ("2", "1"),
         (Entrance(-1, 17.0, 1, -27.0),)),
    Stop("YotsuyaSanchome", "M11", "Yotsuya-sanchome", "四谷三丁目", (1814.7, 220.7), "sides", ("2", "1"),
         (Entrance(-1, -22.7, 1, -27.0),)),
    Stop("MetroYotsuya", "M12", "Yotsuya", "四ツ谷", (2668.9, 627.0), "open", ("2", "1"), gates=(("赤坂口", "Akasaka Gate"),), rail=-5.2),
    Stop("AkasakaMitsuke", "M13", "Akasaka-mitsuke", "赤坂見附", (3350.9, 1510.3), "stacked", ("4", "2"),
         (Entrance(-1, -20.0, 1, -27.0), Entrance(1, 19.5, -1, 27.0)), beside=GINZA_LINE),
    Stop("KokkaiGijidomae", "M14", "Kokkai-gijidomae", "国会議事堂前", (4074.8, 1710.7), "sides", ("2", "1"),
         (Entrance(-1, 16.0, 1, -27.0), Entrance(1, 16.0, -1, 27.0))),
    Stop("Kasumigaseki", "M15", "Kasumigaseki", "霞ケ関", (4711.3, 1737.5), "island", ("2", "1"),
         (Entrance(-1, -18.0, 1, -27.0),)),
    Stop("Ginza", "M16", "Ginza", "銀座", (5658.3, 1898.1), "island", ("4", "3"),
         (Entrance(-1, 33.0, 1, -33.0), Entrance(1, -4.5, -1, 27.0))),
    Stop("MetroTokyo", "M17", "Tokyo", "東京", (5820.9, 889.3), "island", ("2", "1"),
         (Entrance(-1, 24.0, 1, -27.0), Entrance(1, 24.0, -1, 27.0))),
]
AKASAKA = 5
# the district each station but Shinjuku's is listed under, whose platform is under a landmark of its own
DISTRICTS = {"M09": "shinjuku", "M10": "avenue", "M11": "avenue", "M12": "gaien", "M13": "akasaka", "M14": "kasumigaseki",
             "M15": "kasumigaseki", "M16": "ginza", "M17": "tokyo"}


def _mapped() -> tuple[np.ndarray, np.ndarray]:
    """The tracks to Tokyo and to Shinjuku as the map has them."""
    rows = [row for row in pq.read_table(MAP).to_pylist() if primary_name(row) == NAMED]
    found = sorted((np.asarray(g.coords) for g in to_local(shapely.from_wkb([row["geometry"] for row in rows]))),
                   key=lambda line: line[0, 0])
    if len(found) != 2:
        raise ValueError(f"{len(found)} tracks of the {NAMED} in the data, two expected")
    return found[0], found[1]


def _tracks(_: metro.Line) -> dict:
    """Trains keep left. The map has the two tracks closer together here and there than two trains need."""
    there, back = _mapped()
    line = rt.smooth(there, sigma=12.0)
    s0, s1 = rt.along(line, STOPS[0].at) - BEYOND, rt.along(line, STOPS[-1].at) + BEYOND
    east = rt.at(line, np.arange(s0, s1, 2.0))

    def away(s: np.ndarray, right: np.ndarray) -> np.ndarray:
        other = shapely.LineString(back)
        beside = shapely.get_coordinates(other.interpolate(other.project(shapely.points(east)))) - east
        stacked = np.abs(s - rt.along(east, STOPS[AKASAKA].at))
        return 0.9 + (np.clip((beside * right).sum(axis=1), APART, 17.0) - 0.9) * metro.ease(stacked, 70.0, 150.0)

    return {"east": east, "west": metro.beside(east, away)}


def _knots(line: metro.Line, track: str) -> list:
    """As deep between the stations as most of them are."""
    middle = PLATFORM - FLOOR
    # the way in from the west passes under the lowest of Shinjuku's floors
    knots = [(0.0, STOPS[0].rail - 1.4), (line.middles[0] - 150.0, STOPS[0].rail - 1.4)]
    for k, (at, stop) in enumerate(zip(line.middles, STOPS)):
        y = LOWER - FLOOR if stop.kind == "stacked" and track == "east" else stop.rail
        level = 150.0 if stop.kind == "stacked" else LEVEL
        if y == middle:
            continue
        if k:
            knots.append((at - SLOPES, middle))
        knots += [(at - level, y), (at + level, y)]
        # the first station is close to the second
        knots.append((at + (180.0 if k == 0 else SLOPES), middle))
    return knots


# with the kilometres from Ogikubo
LINE = metro.Line("metro", ROOT / "data" / "marunouchi", ABOUT, BOUND, STOPS, [7.6, 7.9, 8.6, 9.5, 10.5, 11.8, 12.7, 13.4, 14.4, 15.5],
                  _tracks, _knots, {"east": 20, "west": 75}, DISTRICTS, namesakes=("M12", "M16", "M17"))
