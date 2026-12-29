"""The Ginza Line from Shibuya to Asakusa: what metro.py lays out of it."""
import numpy as np
import pyarrow.parquet as pq
import shapely

import marunouchi
import metro
import railway_track as rt
from area import AREAS, ROOT
from common import primary_name, to_local
from metro import CONCOURSE, LOWER, Beside, Entrance, Hall, Stop
from train_spec import FLOOR

MAP = AREAS["aoyama"].overture / "segment.parquet"
NAMED = "東京メトロ銀座線"
ABOUT = {"code": "G", "name": "Ginza Line", "nameJa": "銀座線", "color": "#ff9500"}
BOUND = {"east": ("for Asakusa", "浅草方面"), "west": ("for Shibuya", "渋谷方面")}
# where the pieces of the track to Asakusa meet, from the depot past Shibuya on
VIA = ((-339.8, 3592.5), (255.2, 3406.8), (4988.7, 2405.3), (7007.8, -2468.2), (8862.2, -2413.9))
# m of the line drawn before the first station, and past the last: the tunnel there is made up. It turns away to the left, from so
# many m past the platforms and in a curve of that radius, so that nobody sees its end from them
BEFORE, BEYOND = 330.0, 420.0
TURN, RADIUS = 90.0, 260.0
# m between the tracks, but where a platform lies between them, for that long before and after its middle
SIDE_BY_SIDE, LEVEL, SLOPES = 4.0, 85.0, 170.0
ISLANDS = {"G01": 10.0, "G06": 14.0, "G09": 9.4, "G11": 9.6, "G12": 10.4, "G13": 10.0}
# at Shibuya they close up sooner, to pass between Hikarie and the buildings beside it, and keep so many m to the left of the map's
# line: from the first of these places, m from the middle of the station, and up to the last
CLOSING, ASIDE, ALONG = (45.0, 95.0), 1.2, (-140.0, -70.0, 240.0, 320.0)
# the rails of the stations right under the street, and of Shibuya's over it
SHALLOW, RAISED = CONCOURSE - FLOOR, 11.87
# and how high they lie before that, in Mark City, so that nobody sees them come out of its other side, and past it down to where
# they are under the street: (m along the track, y)
DEPOT, RAMP = ((-306.0, -8.0), (-240.0, RAISED)), ((71.0, RAISED), (metro.PORTAL, -5.4))

# the Hanzomon Line's trains stop across the platforms at Omotesando
HANZOMON = Beside({"code": "Z02", "color": "#8f76d6"}, ("6", "3"),
                  (("Hanzomon Line for Oshiage", "半蔵門線 押上方面"), ("Hanzomon Line for Shibuya", "半蔵門線 渋谷方面")),
                  neighbours=(("渋谷", "Shibuya"), ("青山一丁目", "Aoyama-itchome")))


def _to(*ends: str) -> tuple:
    """The names of a station's gates at the end towards Shibuya and at the other, by where one comes out."""
    return tuple((f"{ja}方面改札", f"{en} Gate") for ja, en in (end.split("|") for end in ends))


# where there is no way across the tracks, the gates and stairs on either side are for one direction only
EITHER_WAY = (("浅草方面改札", "Gates for Asakusa"), ("渋谷方面改札", "Gates for Shibuya"))


STOPS = [
    Stop("MetroShibuya", "G01", "Shibuya", "渋谷", (162.7, 3436.6), "raised", ("2", "1"), rail=RAISED, halls=(
        Hall(("スクランブルスクエア方面改札", "Scramble Square Gate"), -57.0, -22.0, -4.2, 14.2, ((-56.0, -4.2), (-47.0, -4.2)), -46.0, 1),
        Hall(("明治通り方面改札", "Meiji-dori Gate"), 50.0, 74.5, -4.0, 11.4, ((50.0, -0.5), (50.0, 8.5)), 68.7, -1))),
    Stop("Omotesando", "G02", "Omotesando", "表参道", (1079.0, 2769.0), "double", ("5", "4"),
         (Entrance(-1, -15.6, 1, -24.0), Entrance(-1, 18.1, 1, -24.0), Entrance(1, -16.0, 1, 38.0), Entrance(1, 18.5, 1, 38.0)),
         _to("表参道交差点|Omotesando Crossing", "青山三丁目|Aoyama 3-chome"), beside=HANZOMON),
    Stop("Gaiemmae", "G03", "Gaiemmae", "外苑前", (1567.0, 2159.2), "sides", ("2", "1"),
         (Entrance(-1, -7.5, -1, -38.0), Entrance(-1, 27.0, -1, -38.0), Entrance(1, 28.6, -1, 24.0)),
         _to("南青山|Minami-Aoyama", "神宮球場|Jingu Stadium")),
    Stop("AoyamaItchome", "G04", "Aoyama-itchome", "青山一丁目", (2119.5, 1924.0), "sides", ("2", "1"),
         (Entrance(-1, -23.1, 1, -26.0), Entrance(-1, 12.1, 1, -26.0), Entrance(1, -25.5, 1, 38.0), Entrance(1, 9.5, 1, 38.0)),
         _to("いちょう並木|Ginkgo Avenue", "赤坂|Akasaka")),
    Stop("AkasakaMitsuke", "G05", "Akasaka-mitsuke", "赤坂見附", (3341.0, 1519.7), "joined", ("3", "1"), sides=(-1, 1)),
    Stop("TameikeSanno", "G06", "Tameike-sanno", "溜池山王", (3750.8, 2048.2), "island", ("2", "1"),
         (Entrance(-1, -8.5, -1, -42.0), Entrance(-1, 27.6, 1, -24.0), Entrance(1, -4.0, 1, 40.0), Entrance(1, 28.0, 1, 40.0)),
         _to("日枝神社|Hie Shrine", "溜池交差点|Tameike Crossing")),
    Stop("Toranomon", "G07", "Toranomon", "虎ノ門", (4475.7, 2204.2), "shallow", ("2", "1"),
         (Entrance(-1, -16.35, 1, 23.0, 2.2), Entrance(1, 14.6, 1, 26.0)),
         EITHER_WAY, rail=SHALLOW),
    Stop("MetroShimbashi", "G08", "Shimbashi", "新橋", (5276.5, 2530.7), "sides", ("2", "1"),
         (Entrance(-1, -18.1, 1, -30.0), Entrance(1, -18.1, -1, 24.0), Entrance(1, 12.1, -1, 30.0)),
         _to("JR新橋駅|JR Shimbashi Station", "銀座八丁目|Ginza 8-chome")),
    Stop("MetroGinza", "G09", "Ginza", "銀座", (5858.2, 2056.9), "island", ("2", "1"),
         (Entrance(1, -8.75, 1, 52.0, 2.2), Entrance(-1, -12.1, 1, -24.0), Entrance(-1, 18.0, 1, -24.0),
          Entrance(-1, -12.0, -1, -46.0), Entrance(-1, 18.7, -1, -46.0)),
         _to("銀座四丁目|Ginza 4-chome", "松屋銀座|Matsuya Ginza")),
    Stop("Kyobashi", "G10", "Kyobashi", "京橋", (6290.5, 1470.0), "sides", ("2", "1"),
         (Entrance(-1, -11.1, 1, -24.0), Entrance(-1, 18.0, -1, -43.0, 2.0)),
         _to("銀座一丁目|Ginza 1-chome", "中央通り|Chuo-dori")),
    Stop("Nihombashi", "G11", "Nihombashi", "日本橋", (6590.6, 879.9), "island", ("2", "1"),
         (Entrance(-1, -6.0, -1, -38.0, 2.4), Entrance(-1, 20.7, 1, -24.0),
          Entrance(1, -5.9, -1, 24.0, 2.4), Entrance(1, 17.8, -1, 24.0, 2.4)),
         _to("高島屋|Takashimaya", "日本橋交差点|Nihombashi Crossing")),
    Stop("Mitsukoshimae", "G12", "Mitsukoshimae", "三越前", (6610.0, 323.2), "island", ("2", "1"),
         (Entrance(-1, -5.5, -1, -40.0), Entrance(-1, 16.4, -1, -40.0, 2.4),
          Entrance(1, -6.5, 1, 60.0), Entrance(1, 20.2, 1, 38.0)),
         _to("三越|Mitsukoshi", "コレド室町|Coredo Muromachi")),
    Stop("MetroKanda", "G13", "Kanda", "神田", (6363.2, -412.9), "island", ("2", "1"),
         (Entrance(-1, -10.75, -1, -54.0, 2.0), Entrance(-1, 20.0, -1, -37.0, 2.0),
          Entrance(1, -8.25, 1, 37.0, 2.0), Entrance(1, 16.8, 1, 38.0, 2.0)),
         _to("JR神田駅|JR Kanda Station", "須田町|Sudacho")),
    Stop("Suehirocho", "G14", "Suehirocho", "末広町", (6435.3, -1435.9), "shallow", ("2", "1"),
         (Entrance(1, 23.1, 1, 24.0), Entrance(-1, -11.1, 1, 6.0)),
         EITHER_WAY, rail=SHALLOW),
    Stop("UenoHirokoji", "G15", "Ueno-hirokoji", "上野広小路", (6554.0, -1978.1), "shallow", ("2", "1"),
         (Entrance(-1, -10.6, -1, 14.0), Entrance(1, 20.6, 1, -4.0)),
         EITHER_WAY, rail=SHALLOW),
    Stop("MetroUeno", "G16", "Ueno", "上野", (6840.3, -2408.5), "sides", ("2", "1"),
         (Entrance(-1, -8.7, 1, -28.0), Entrance(1, -7.0, 1, 49.0)),
         _to("上野公園|Ueno Park", "JR上野駅|JR Ueno Station")),
    Stop("Inaricho", "G17", "Inaricho", "稲荷町", (7429.7, -2372.7), "shallow", ("2", "1"),
         (Entrance(-1, -10.1, 1, 6.0, 2.2), Entrance(1, 23.1, 1, -20.0, 2.4)),
         EITHER_WAY, rail=SHALLOW),
    Stop("Tawaramachi", "G18", "Tawaramachi", "田原町", (8161.2, -2206.0), "shallow", ("2", "1"),
         (Entrance(-1, -10.6, 1, 36.0), Entrance(1, 22.7, 1, 38.0)),
         EITHER_WAY, rail=SHALLOW),
    Stop("Asakusa", "G19", "Asakusa", "浅草", (8799.0, -2312.7), "sides", ("2", "1"),
         (Entrance(-1, -53.1, 1, -24.8, 2.6, -108.0), Entrance(-1, 23.3, 1, -39.6),
          Entrance(1, -11.0, 1, 38.0), Entrance(1, 16.1, -1, 24.0)),
         _to("雷門|Kaminarimon", "松屋・東武線|Matsuya & Tobu Line")),
]
DISTRICTS = {"G01": "shibuya", "G02": "aoyama", "G03": "aoyama", "G04": "aoyama", "G06": "toranomon", "G07": "toranomon",
             "G08": "shimbashi", "G09": "ginza", "G10": "ginza", "G11": "nihombashi", "G12": "nihombashi", "G13": "ueno", "G14": "ueno",
             "G15": "ueno", "G16": "ueno", "G17": "asakusa", "G18": "asakusa", "G19": "asakusa"}


def _mapped() -> np.ndarray:
    """The track to Asakusa as the map has it, in one."""
    pieces = [np.asarray(to_local(shapely.from_wkb(row["geometry"])).coords)
              for row in pq.read_table(MAP).to_pylist() if primary_name(row) == NAMED]
    out = []
    for a, b in zip(VIA, VIA[1:]):
        out += next(p for p in pieces if np.hypot(*(p[0] - a)) < 2 and np.hypot(*(p[-1] - b)) < 2)[1 if out else 0:].tolist()
    return np.asarray(out)


def _turned(at: np.ndarray, ahead: np.ndarray) -> np.ndarray:
    """A curve to the left from a point."""
    angles = np.arange(0.0, BEYOND - TURN, 2.0) / RADIUS
    ahead = ahead / np.linalg.norm(ahead)
    return at + RADIUS * (np.outer(np.sin(angles), ahead) + np.outer(1 - np.cos(angles), rt.left(ahead)))


def _tracks(_: metro.Line) -> dict:
    """Trains keep left. The map's other track runs beside this one, and further off at platforms between the two; at
    Akasaka-mitsuke both go where the Marunouchi Line's station has them, one over the other."""
    line = rt.smooth(_mapped(), sigma=12.0)
    s0, s1 = rt.along(line, STOPS[0].at) - BEFORE, rt.along(line, STOPS[-1].at) + TURN
    s = np.arange(s0, s1, 2.0)
    aside = ASIDE * metro.ease(s - s0 - BEFORE, *ALONG[:2]) * (1 - metro.ease(s - s0 - BEFORE, *ALONG[2:]))
    ahead = rt.at(line, s + 0.5) - rt.at(line, s - 0.5)
    east = rt.at(line, s) + rt.left(ahead.T).T * aside[:, None]
    east = np.concatenate([east, _turned(rt.at(line, s1), rt.at(line, s1) - rt.at(line, s1 - 1.0))])
    station = marunouchi.LINE.stations[marunouchi.AKASAKA]
    across = station.floors[2].faces[1].t
    along = shapely.line_locate_point(shapely.LineString(station.east), shapely.points(east)) - station.s0
    near = np.abs(along) < 200.0
    theirs = np.array([station.at(s, across(s)) for s in along[near]])
    east[near] = theirs + (east[near] - theirs) * metro.ease(np.abs(along[near]), 80.0, 200.0)[:, None]

    def away(s: np.ndarray, _: np.ndarray) -> np.ndarray:
        middle = {stop.code: rt.along(east, stop.at) for stop in STOPS}
        wide = sum((ISLANDS[code] - SIDE_BY_SIDE)
                   * (1 - metro.ease(np.abs(s - middle[code]), *(CLOSING if code == "G01" else (LEVEL, SLOPES)))) for code in ISLANDS)
        return (SIDE_BY_SIDE + wide) * metro.ease(np.abs(s - middle["G05"]), 120.0, 190.0)

    return {"east": east, "west": metro.beside(east, away)}


def _knots(line: metro.Line, track: str) -> list:
    """Each station is as deep as its floors are, and the tracks slope evenly from one to the next."""
    knots = [(line.middles[0] + s, y) for s, y in (*DEPOT, *RAMP)]
    for at, stop in zip(line.middles[1:], STOPS[1:]):
        y = LOWER - FLOOR if stop.kind == "joined" and track == "east" else stop.rail
        level = 150.0 if stop.kind == "joined" else LEVEL
        knots += [(at - level, y), (at + level, y)]
    return knots


# with the kilometres from Asakusa
LINE = metro.Line("ginza", ROOT / "data" / "ginza", ABOUT, BOUND, STOPS,
                  [14.3, 13.0, 12.3, 11.6, 10.3, 9.4, 8.8, 8.0, 7.1, 6.4, 5.7, 5.1, 4.4, 3.3, 2.7, 2.2, 1.5, 0.8, 0.0],
                  _tracks, _knots, {"east": 35, "west": 95}, DISTRICTS, namesakes=("G01", "G08", "G09", "G13", "G16"),
                  changes={marunouchi.LINE: ((5, 4), (6, 5), (8, 8))}, half=51.0, edge=1.4)
