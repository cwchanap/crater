"""Build the connected Tokyo–Shinagawa walk and railway, including the reworked Tokyo Station tile."""

import dataclasses
import math
import urllib.request

import mapbox_vector_tile
import numpy as np
import shapely as sh
from shapely.geometry import shape
from shapely.ops import substring

import chuo
import maps
import shinagawa_rail as trains
import tokyo
import yotsuya
from area import AREAS, ROOT, WORK
from common import polygons, project, rings, rounded_line, write_atomic, write_json
from streets import DECK_UNDER
from yotsuya import frame

DEST = ROOT / "data" / "shinagawa"
TILES = {
    # north of it lies Ginza (tools/marunouchi_streets.py)
    "shimbashi": (4780, 2220, 5700, 3160),
    "hamamatsucho": (4630, 3160, 5650, 4330),
    "tamachi": (3520, 4330, 5400, 5360),
    "takanawa": (3150, 5360, 4250, 6450),
    # beside and below them lies the way to Haneda (tools/haneda.py)
    "shinagawa": (3418, 6450, 4040, 6950),
    "konan": (3668, 6950, 4040, 7200),
}
# Through Ginza the walk keeps to the pavements and crossings of the mapped streets there: to Yurakucho's gates, and on.
TO_YURAKUCHO = [
    (5856, 1473), (5853, 1476), (5849, 1486), (5845, 1490), (5846, 1495), (5839, 1499), (5831, 1515), (5826, 1520),
    (5802, 1554), (5802, 1561), (5798, 1562), (5765, 1598), (5765, 1602), (5768, 1604), (5765, 1614), (5754, 1616),
    (5731, 1609), (5724, 1617),
]
FROM_YURAKUCHO = [
    (5713, 1620), (5700, 1607), (5698, 1607), (5690, 1615), (5679, 1624), (5677, 1624), (5654, 1644), (5625, 1672),
    (5607, 1673), (5593, 1669), (5588, 1671), (5585, 1686), (5584, 1693), (5576, 1701), (5575, 1710), (5572, 1711),
    (5572, 1713), (5554, 1733), (5506, 1783), (5498, 1782), (5495, 1784), (5494, 1787), (5484, 1798), (5480, 1805),
    (5489, 1816), (5482, 1824), (5475, 1836), (5456, 1856), (5456, 1858), (5446, 1871), (5413, 1921), (5395, 1955),
    (5390, 1962), (5387, 1968), (5387, 1974), (5382, 1979), (5382, 1982), (5379, 1986), (5371, 2007), (5368, 2010),
    (5368, 2014), (5359, 2033), (5358, 2038), (5356, 2040), (5355, 2045), (5353, 2047), (5352, 2052), (5328, 2103),
    (5324, 2109), (5318, 2125), (5313, 2131), (5313, 2134), (5305, 2150), (5307, 2155), (5302, 2156), (5294, 2173),
    (5296, 2175), (5296, 2209), (5303, 2217),
]
TOKYO = list(trains.STOPS).index("Tokyo")
# the districts of the stations that stand on others' tiles
HOME = {TOKYO: "tokyo", TOKYO + 1: "ginza"}
VERSION = "977530a04d3c0b0d8c8acc92928bc58c037da976"
SOURCE = f"https://raw.githubusercontent.com/indigo-lab/plateau-tokyo23ku-building-mvt-2020/{VERSION}/15"


def buildings(window, clear):
    """PLATEAU roof outlines and heights. Tiles have buffered edges, so clip to each tile before joining."""

    def local(pts):
        xy = pts / tile["extent"] + [x, y]
        lon = xy[:, 0] * 360 / 32768 - 180
        lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * xy[:, 1] / 32768))))
        return project(np.column_stack([lon, lat]))

    blocks = {}
    for x in range(29102, 29107):
        for y in range(12903, 12910):
            path = WORK / "mvt" / str(x) / f"{y}.pbf"
            if not path.exists():
                with urllib.request.urlopen(f"{SOURCE}/{x}/{y}.pbf") as response:
                    write_atomic(path, response.read())
            tile = mapbox_vector_tile.decode(path.read_bytes(), default_options={"y_coord_down": True})["bldg"]
            box = sh.box(0, 0, tile["extent"], tile["extent"])
            if not sh.transform(box, local).intersects(window):
                continue
            for row in tile["features"]:
                props = row["properties"]
                height = props.get("measuredHeight", 0)
                if height < 2.5:
                    continue
                geom = sh.make_valid(shape(row["geometry"])).intersection(box)
                base = sh.transform(geom, local)
                if window.intersects(base):
                    blocks.setdefault((props["建物ID"], height), []).append(base)
    for (_, height), pieces in blocks.items():
        base = sh.union_all(pieces).simplify(0.65).intersection(window)
        for part in polygons(base.difference(clear), 18):
            yield part, height


def guide(axis, rail, centres, access):
    """Start at the Marunouchi North approach, then follow the pavement east of the tracks via every gate."""
    marks, stops, points, areas = [], [], [], []
    # the stations north of Tokyo have their own guide (tools/ueno.py)
    for i in range(TOKYO, len(rail.data["stations"])):
        mark = trains.place(rail, i, HOME.get(i, "shinagawa"))
        spawn, out = np.asarray(mark["spawn"][:2]), np.asarray(rail.data["gates"][i]["out"])
        approach = axis.project(sh.Point(spawn))
        names = {"name": mark["name"], "nameJa": mark["nameJa"]}
        if i > TOKYO:
            part = substring(axis, previous, approach).offset_curve(-23.5).simplify(0.35)
            after = mark["name"] == "Shimbashi"
            points.extend(FROM_YURAKUCHO if after else ())
            points.extend(p for p in part.coords if not TO_YURAKUCHO[0][1] <= p[1] <= FROM_YURAKUCHO[-1][1])
            points.extend(TO_YURAKUCHO if mark["name"] == "Yurakucho" else ())
            if mark["name"] == "Shinagawa":
                points.append(access[i])
            p = axis.interpolate(centres[i])
            areas.append({**names, "x": round(p.x, 1), "z": round(p.y, 1), "r": 370})
        else:
            areas.append(
                {"name": "Tokyo Station", "nameJa": "東京駅", "x": round(mark["x"], 1), "z": round(mark["z"], 1), "r": 75}
            )
        points.append(spawn)
        # Places faces along the first segment. Approach the gates before turning onto the pavement.
        if i == TOKYO:
            points.append(spawn - 4 * out)
        previous = approach
        marks.append(mark)
        walked = round(sh.LineString(np.round(points, 2)).length) if i > TOKYO else 0
        stops.append({"id": mark["id"], "label": mark["id"][2:], "metres": walked})
    route = {
        "name": "Yamanote Line · Tokyo → Shinagawa",
        "caption": "Walking distance from Tokyo",
        "points": np.round(points, 2).ravel().tolist(),
        "stops": stops,
    }
    return marks, areas, route


def beside_chuo(rail, deck):
    """The line with the stations of the Chuo Line that lie on its tiles, Kanda's and Tokyo's, and one deck under both."""
    along = sh.union_all([sh.box(*AREAS[part].bounds) for part in ("gaien", "iidabashi", "ochanomizu")])
    stations = [m for m in chuo.built() if not along.contains(sh.Point(m.x, m.z))]
    whole = dataclasses.replace(
        rail, monuments=[*rail.monuments, *stations], halls=rail.halls.union(chuo.plan().halls.difference(along))
    )
    return whole, deck.union(chuo.deck()).difference(sh.union_all([*rail.wells, *chuo.plan().wells]))


def chuo_columns(station):
    """The columns under the Chuo Line on its way into Tokyo Station."""
    line = sh.LineString(chuo.tracks()["down"])
    spots = [line.interpolate(d) for d in np.arange(line.project(station) - 155, 0, -20)]
    return [(sh.box(p.x - 0.6, p.y - 0.6, p.x + 0.6, p.y + 0.6), DECK_UNDER) for p in spots if tokyo.WINDOW.contains(p)]


def main():
    axis, rows, centres, tracks, mapped = trains.alignment()
    rail, deck = trains.plan(axis, rows, tracks, mapped)
    access = project(np.array([mapped[k]["access"]["point"] for k in trains.STOPS]))
    marks, areas, route = guide(axis, rail, centres, access)
    window = sh.union_all([sh.box(*b) for b in TILES.values()])
    walk = sh.LineString(np.reshape(route["points"], (-1, 2)))
    avenue = axis.offset_curve(-34)
    junctions = [frame(axis, axis.project(sh.Point(p)) - 30)[0] for p in access[TOKYO + 1 :]]
    road, path, paint = yotsuya.layout(avenue, window, junctions)
    # Keep every ticket lane accessible from the pavement, even where PLATEAU
    # includes station buildings directly in front of the mapped gates.
    approaches = [sh.LineString(np.reshape(g["line"], (2, 2))).buffer(11, cap_style="flat") for g in rail.data["gates"]]
    public = sh.union_all([walk.buffer(3), *approaches]).intersection(window)
    path = path.union(public).difference(road)
    empty = sh.Polygon()
    halls = rail.halls.intersection(window)
    layers = {
        "road": road,
        "marking": paint,
        "path": path.difference(halls),
        "concourse": halls,
        "sidewalk": window.difference(sh.union_all([road, path, halls])),
    }
    columns = []
    viaduct = trains.scenic_line(np.asarray(axis.coords))
    for d in range(-440, int(axis.length) + 450, 20):
        p = viaduct.interpolate(d + 450)
        if min(abs(d - stop) for stop in centres) > 155 and road.distance(p) > 1:
            columns.append((sh.box(p.x - 0.6, p.y - 0.6, p.x + 0.6, p.y + 0.6), DECK_UNDER))
    corridor = deck.buffer(1).union(walk.buffer(2.5)).union(rail.halls)
    north = sh.LineString([tokyo.point(-140, -85.5), access[TOKYO], marks[0]["spawn"][:2]]).buffer(2)
    with_chuo, both = beside_chuo(rail, deck)
    under_both = columns + chuo_columns(axis.interpolate(centres[TOKYO]))
    tokyo.build(corridor.union(both.buffer(1)).union(north), with_chuo, both, under_both, north)
    clear = sh.union_all([corridor, road.buffer(1), path.buffer(1)])
    sh.prepare(window)
    blocks = list(buildings(window, clear))
    own = [m for m in rail.monuments if window.contains(sh.Point(m.x, m.z))]
    walls = (
        blocks + [pair for m in own for pair in m.solids] + [(p, h) for p, h in columns if window.contains(p.centroid)]
    )
    signs = [s for m in own for s in m.signs]
    trees, lamps, walks = [], [], []
    for side in (-1, 1):
        pavement = avenue.offset_curve(side * 10.5).intersection(window.buffer(-2))
        for line in sh.get_parts(pavement.difference(road.buffer(1.5))):
            if line.length > 8:
                walks.append(rounded_line(line.simplify(0.25).coords))
        for d in range(0, int(avenue.length), 12):
            p, v, n = frame(avenue, d)
            at = p + n * side * 8.8
            if not path.contains(sh.Point(at)) or walk.distance(sh.Point(at)) < 1:
                continue
            if d % 24:
                trees.extend([*at.round(1), 1.05])
            else:
                lamps.extend([*at.round(1), round(math.atan2(-side * n[0], -side * n[1]), 3)])
    for name, bounds in TILES.items():
        yotsuya.model(name, bounds, blocks, layers, lambda part: trains.draw(part, rail, deck, columns), DEST)
    bounds = window.bounds
    write_json(
        DEST / "south.json",
        {
            "district": {
                "id": "shinagawa",
                "code": "SG",
                "name": "Shinagawa",
                "nameJa": "品川",
                "box": bounds,
                "route": route,
            },
            "attribution": "Platforms, entrances and tracks © OpenStreetMap contributors (ODbL 1.0, https://www.openstreetmap.org/copyright). Yamanote stations and alignment adapted from Mini Tokyo 3D © Akihiko Kusanagi (MIT), ODPT. Buildings adapted from MLIT Project PLATEAU 2020 via indigo-lab (CC BY 4.0).",
            "tiles": TILES,
            "landmarks": marks,
            "areas": areas,
            "streets": [],
            "tree": trees,
            "lamp": lamps,
            "walks": walks,
            "signs": signs,
            "boards": [b for m in with_chuo.monuments for b in m.boards],
            "railway": {k: v for k, v in rail.data.items() if k not in ("train", "line", "rail")},
            "polygons": [[round(h, 1), *np.round(rings(p)[0], 2).ravel().tolist()] for p, h in walls],
        },
    )
    write_atomic(
        DEST / "south-map.png",
        maps.minimap(
            {**layers, "water": empty, "park": empty, "gravel": empty},
            deck.intersection(window),
            walls,
            rail.halls.intersection(window),
            bounds=bounds,
        ),
    )
    write_atomic(DEST / "south-glow.png", maps.glow(lamps, signs, [], [], empty, None, [], bounds=bounds))


if __name__ == "__main__":
    main()
