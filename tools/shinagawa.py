"""Build the connected Tokyo–Shinagawa walk and railway, including the reworked Tokyo Station tile."""

import math
import urllib.request

import mapbox_vector_tile
import numpy as np
import shapely as sh
from shapely.geometry import shape
from shapely.ops import substring

import maps
import shinagawa_rail as trains
import tokyo
import yotsuya
from area import ROOT, WORK
from common import polygons, project, rings, rounded_line, write_atomic, write_json
from monuments_shinjuku import lanes
from streets import DECK_UNDER
from yotsuya import frame

DEST = ROOT / "data" / "shinagawa"
# The north edge fits around the existing Sakurada tile.
TILES = {
    "forum": (5520, 1470, 6160, 1680),
    "yurakucho": (4880, 1680, 6160, 2180),
    "shimbashi": (4780, 2180, 5700, 3160),
    "hamamatsucho": (4630, 3160, 5650, 4330),
    "tamachi": (3520, 4330, 5400, 5360),
    "takanawa": (3150, 5360, 4250, 6400),
    "shinagawa": (2950, 6400, 4040, 7200),
}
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
    for i, (station, gate, d) in enumerate(zip(rail.data["stations"], rail.data["gates"], centres)):
        # Start facing a free lane lined up with the outer-loop stair, clear of the ticket machines.
        a, b = np.reshape(gate["line"], (2, 2))
        across = (b - a) / np.linalg.norm(b - a)
        stair = np.asarray(rail.platforms[rail.data["tracks"][0]["stops"][i]["sheet"]].flights[0].foot)
        closest = min(lanes(a, b)[1], key=lambda t: abs(t - (stair - a) @ across))
        x, z = a + across * closest
        out = np.asarray(gate["out"])
        spawn = np.asarray([x, z]) + out * 9
        approach = axis.project(sh.Point(spawn))
        if i:
            part = substring(axis, previous, approach).offset_curve(-23.5).simplify(0.35)
            points.extend(part.coords)
            if station["id"] == "Shinagawa":
                points.append(access[i])
        else:
            areas.append({"name": "Tokyo Station", "nameJa": "東京駅", "x": round(x, 1), "z": round(z, 1), "r": 75})
        points.append(spawn)
        # Places faces along the first segment. Approach the gates before turning onto the pavement.
        if not i:
            points.append(spawn - 4 * out)
        previous = approach
        key = "jy" + station["code"][2:]
        marks.append(
            {
                "id": key,
                "district": "shinagawa" if i else "tokyo",
                "name": station["name"],
                "nameJa": station["nameJa"],
                "x": round(x, 2),
                "z": round(z, 2),
                "height": 5,
                "spawn": [*spawn.round(2), round(math.atan2(*out), 4)],
            }
        )
        if i:
            p = axis.interpolate(d)
            areas.append(
                {"name": station["name"], "nameJa": station["nameJa"], "x": round(p.x, 1), "z": round(p.y, 1), "r": 370}
            )
        stops.append(
            {"id": key, "label": key[2:], "metres": round(sh.LineString(np.round(points, 2)).length) if i else 0}
        )
    route = {
        "name": "Yamanote Line · Tokyo → Shinagawa",
        "caption": "Walking distance from Tokyo",
        "points": np.round(points, 2).ravel().tolist(),
        "stops": stops,
    }
    return marks, areas, route


def main():
    axis, rows, centres, tracks, mapped = trains.alignment()
    rail, deck = trains.plan(axis, rows, tracks, mapped)
    access = project(np.array([mapped[k]["access"]["point"] for k in trains.STOPS]))
    marks, areas, route = guide(axis, rail, centres, access)
    window = sh.union_all([sh.box(*b) for b in TILES.values()])
    walk = sh.LineString(np.reshape(route["points"], (-1, 2)))
    avenue = axis.offset_curve(-34)
    junctions = [frame(axis, axis.project(sh.Point(p)) - 30)[0] for p in access[1:]]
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
    north = sh.LineString([tokyo.point(-140, -85.5), access[0], marks[0]["spawn"][:2]]).buffer(2)
    tokyo.build(corridor.union(north), rail, deck, columns, north)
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
            "boards": [b for m in rail.monuments for b in m.boards],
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
