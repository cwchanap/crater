"""Yamanote Line, Ueno to Shinagawa. The eastern section shares the western train and station builders."""

import json
import math
import urllib.request

import numpy as np
import shapely as sh
from shapely.ops import substring

import railway
import railway_track as rt
from area import WORK
from build_world import BUILDERS, build_tracks
from common import polygons, project, rings, write_atomic
from meshes import Mesh, material
from monuments_shinjuku import lanes
from shinagawa_osm import DEST as OSM
from streets import DECK_TOP, DECK_UNDER, tracks
from yotsuya import frame

# Mini Tokyo 3D, Akihiko Kusanagi (MIT). Use the actual line coordinates, before diagram offsets.
VERSION = "51eb1f61f54046dd63eb25ab6903079ef09c7a7e"
LINE = "JR-East.Yamanote"
# The trains go on past Ueno as far as this (z), out of sight.
NORTH_END = -3200
BOUND = {"outer": ("for Shinagawa", "品川方面"), "inner": ("for Ueno", "上野方面")}
# Local modelling choices: JY number, southbound and northbound platform, and JR operating km from Tokyo.
STOPS = {
    "Ueno": ("05", "3", "2", -3.6),
    "Okachimachi": ("04", "2", "3", -3.0),
    "Akihabara": ("03", "3", "2", -2.0),
    "Kanda": ("02", "2", "3", -1.3),
    "Tokyo": ("01", "5", "4", 0),
    "Yurakucho": ("30", "3", "2", 0.8),
    "Shimbashi": ("29", "4", "5", 1.9),
    "Hamamatsucho": ("28", "3", "2", 3.1),
    "Tamachi": ("27", "3", "2", 4.6),
    "TakanawaGateway": ("26", "2", "1", 5.9),
    "Shinagawa": ("25", "2", "1", 6.8),
}


def source(name):
    path = WORK / f"{name}.json"
    if not path.exists():
        url = f"https://raw.githubusercontent.com/nagix/mini-tokyo-3d/{VERSION}/data/{name}.json"
        with urllib.request.urlopen(url) as response:
            write_atomic(path, response.read())
    return json.loads(path.read_bytes())


def alignment():
    def yamanote(rows):
        return next(r for r in rows if r["id"] == LINE)

    ids = yamanote(source("railways"))["stations"]
    ids = ids[ids.index(LINE + ".Ueno") : ids.index(LINE + ".Shinagawa") + 1]
    assert ids == [LINE + "." + key for key in STOPS]
    rows = {s["id"]: s for s in source("stations")}
    places = [rows[key] for key in ids]
    sub = next(
        s
        for s in yamanote(source("coordinates")["railways"])["sublines"]
        if s["start"]["railway"] == "Base.TabataShinagawa" and s["type"] == "sub"
    )
    # The extracts leave short gaps either side of Hamamatsucho and of Akihabara. Mini Tokyo follows
    # the outer track there. Fill the inner track from its parallel curve 4 metres west.
    fallback = sh.LineString(project(np.asarray(sub["coords"]))).intersection(sh.box(2800, NORTH_END, 7500, 7400))
    osm = json.loads(OSM.read_bytes())
    mapped = sh.MultiLineString([project(np.asarray(points)) for points in osm["ways"].values()])
    mapped = mapped.intersection(sh.box(2800, NORTH_END, 7500, 7500))
    # short connections beside the running lines are left out
    pieces = [p for p in rt.joined(list(sh.get_parts(mapped))) if rt.lengths(p)[-1] > 100]

    def continuous(south, guide):
        runs = [rt.directed(p, True) for p in pieces if (p[-1, 1] > p[0, 1]) == south]
        runs.sort(key=lambda p: p[0, 1])
        path = [runs[0]]
        for a, b in zip(runs, runs[1:]):
            # where two runs all but meet, at a switch, a straight piece will do
            if np.linalg.norm(b[0] - a[-1]) > 50:
                start = guide.project(sh.Point(a[-1]))
                end = guide.project(sh.Point(b[0]))
                path.append(substring(guide, start + 2, end - 2).coords)
            path.append(b)
        return rt.smooth(np.vstack(path), sigma=18)

    outer = continuous(True, fallback)
    inner = continuous(False, fallback.offset_curve(4))
    # Near Yurakucho the two mapped lines would leave only 8 cm between passing cars.
    # Keep the mapped outer line and ease the inner one west only at narrow points.
    near = sh.get_coordinates(sh.get_point(sh.shortest_line(sh.points(inner), sh.LineString(outer)), 1))
    away = inner - near
    inner = rt.smooth(inner + away * np.maximum(0, 3.8 / np.linalg.norm(away, axis=1, keepdims=True) - 1), sigma=6)
    assert sh.LineString(outer).distance(sh.LineString(inner)) > 3.5
    opposite = sh.shortest_line(sh.points(outer), sh.LineString(inner))
    axis = sh.LineString(sh.get_coordinates(sh.centroid(opposite)))
    centres = [axis.project(sh.Point(p)) for p in project(np.asarray([s["coord"] for s in places]))]
    assert all(a < b for a, b in zip(centres, centres[1:]))
    return axis, places, centres, {"outer": outer, "inner": inner[::-1]}, osm["stations"]


GATES = {
    "Ueno": ("不忍改札", "Shinobazu Gate"),
    "Okachimachi": ("北口改札", "North Gate"),
    "Akihabara": ("電気街改札", "Electric Town Gate"),
    "Kanda": ("北改札", "North Gate"),
    "Tokyo": ("丸の内北口", "Marunouchi North"),
    "Yurakucho": ("京橋口", "Kyobashi Exit"),
    "Shimbashi": ("北改札", "North Gate"),
    "Hamamatsucho": ("北口改札", "North Gate"),
    "Tamachi": ("南改札口", "South Gate"),
    "TakanawaGateway": ("北改札", "North Gate"),
    "Shinagawa": ("中央改札", "Central Gate"),
}
APPROACHED = ("Ueno", "Okachimachi", "Tokyo", "Shinagawa")
SOUTH_GATES = ("Ueno",)


def station(axis, key, row, mapped):
    code, south, north, _ = STOPS[key]
    platforms = mapped["platforms"]
    island = len(platforms) == 1
    refs = {"outer": (south, south), "inner": (north, south if island else north)}
    outlines = {ref: sh.Polygon(project(np.array(p["ring"]))) for ref, p in zip((south, north), platforms)}
    for number, p in [(south, platforms[0]), (north, platforms[-1])]:
        assert number in p["ref"].replace(":", ";").split(";")

    # Mapped ticket validators locate the front of a simplified hall. Where the source marks
    # an entrance on the public approach instead, that is 9 m before the ticket row along the line.
    access = project(np.array([mapped["access"]["point"]]))[0]
    approach = 9 if key in APPROACHED else 0
    # One enters from the north and climbs south, but the other way round at the gates south of the platforms.
    turn = -1 if key in SOUTH_GATES else 1
    d = axis.project(sh.Point(access)) + turn * approach
    foot, way, west = frame(axis, d + turn * 22)
    way, west = turn * way, turn * west
    origin = foot - 22 * way
    width = 6 if island else 12
    lateral = 0 if approach else (access - origin) @ west
    left, right = max(width, lateral + 2), min(-width, lateral - 4)
    if not approach:
        # Snap an open lane to the validator. Move the hall, keeping stairs on the platforms.
        centres = lanes(origin + left * west, origin + right * west)[1]
        lane = min(centres, key=lambda t: abs(left - t - lateral))
        origin = access - (left - lane) * west
    ring = [(origin + s * way + t * west).tolist() for s, t in [(0, left), (0, right), (38, right), (38, left)]]
    flights = (
        [("outer", foot, way, 3.6)]
        if island
        else [("outer", foot - turn * 7.6 * west, way, 3.6), ("inner", foot + turn * 7.6 * west, way, 3.6)]
    )
    return {
        "id": key,
        "code": "JY" + code,
        "name": row["title"]["en"],
        "nameJa": row["title"]["ja"],
        "platforms": refs,
        "outlines": outlines,
        "halls": [{"gates": {0: GATES[key]}, "ring": ring, "flights": flights}],
    }


def scenic_line(line):
    # The timetable runs 300 m past each end and the outermost car reaches another 110 m.
    before, after = rt.at(line, [-450, rt.lengths(line)[-1] + 450])
    return sh.LineString(np.vstack((before, line, after)))


def plan(axis, rows, paths, mapped):
    """The whole line. South of Tokyo and north of it are drawn by modules of their own, on this one plan."""
    stations = [station(axis, key, row, mapped[key]) for key, row in zip(STOPS, rows)]
    line = np.asarray(axis.coords)
    km = [s[-1] for s in STOPS.values()]
    fares = [[railway.fare(abs(a - b)) for a in km] for b in km]
    rail = railway.section(stations, paths, [], BOUND, fares)
    deck = sh.union_all(
        [rail.deck, *(scenic_line(track).buffer(5) for track in paths.values()), scenic_line(line).buffer(4)]
    )
    deck = deck.difference(sh.union_all(rail.wells))
    rail.monuments.extend(railway.structures(rail, [], deck))
    for sheet in rail.data["sheets"]:
        sheet["id"] = "east_" + sheet["id"]
    return rail, deck


def place(rail, index, district):
    """The landmark of a station: 9 m before its gates, in line with a free lane that leads to the stairs of the
    trains to Shinagawa, clear of the ticket machines."""
    station, gate = rail.data["stations"][index], rail.data["gates"][index]
    a, b = np.reshape(gate["line"], (2, 2))
    across = (b - a) / np.linalg.norm(b - a)
    stair = np.asarray(rail.platforms[rail.data["tracks"][0]["stops"][index]["sheet"]].flights[0].foot)
    lane = a + across * min(lanes(a, b)[1], key=lambda t: abs(t - (stair - a) @ across))
    out = np.asarray(gate["out"])
    # beside the gates of the Chuo Line in the list of places
    line, line_ja = (" · Yamanote Line", " 山手線") if station["code"] in ("JY01", "JY02") else ("", "")
    return {
        "id": "jy" + station["code"][2:],
        "district": district,
        "name": station["name"] + line,
        "nameJa": station["nameJa"] + line_ja,
        "x": round(lane[0], 2),
        "z": round(lane[1], 2),
        "height": 5,
        "spawn": [*(lane + out * 9).round(2), round(math.atan2(*out), 4)],
    }


def draw_slab(mesh, deck):
    """The railway's concrete deck, with its sides."""
    for poly in polygons(deck, 0.01):
        loops = rings(poly)
        mesh.flat(loops, DECK_TOP)
        mesh.flat(loops, DECK_UNDER, down=True)
        for loop in loops:
            for a, b in zip(loop, loop[1:] + loop[:1]):
                mesh.wall(a, b, DECK_UNDER, DECK_TOP)


def draw(window, rail, deck, columns, others=()):
    """Clip the deck and rails at tile seams, with the tracks of `others` beside the line. Keep each station together for
    accurate stairwell cuts."""
    # The last tile also carries the scenery outside the walkable map.
    west, north, east, south = window.bounds
    if window.contains(sh.Point(rail.data["gates"][-1]["line"][:2])):
        west, _, _, south = deck.intersection(sh.box(*deck.bounds[:1], north, *deck.bounds[2:])).bounds
    window = sh.box(west, north, east, south)
    slab = Mesh()
    draw_slab(slab, deck.intersection(window))
    for p, h in columns:
        if window.contains(p.centroid):
            slab.prism(rings(p)[0], 0, h)
    if slab.empty:
        return
    slab.object("rail_deck", material("rail_deck"))
    steel = Mesh()
    lines = [line.intersection(window) for line in [*map(scenic_line, rail.tracks.values()), *others]]
    build_tracks(tracks(lines, deck), lambda x, z: steel)
    steel.object("rail_track", material("rail_track"))
    station = Mesh(uvs=True, colors=True)
    for m in rail.monuments:
        if window.contains(sh.Point(m.x, m.z)):
            BUILDERS[m.model](station, m.spec)
    if not station.empty:
        station.object("buildings_platform", material("building", vertex_colored=True), smooth=180)
