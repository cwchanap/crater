"""Read the pinned OpenStreetMap and PLATEAU vector tiles for the gaps in the wards.

The street builder uses local metres. Cut buffered features at the source tile edge, join the
two halves of the same roof by building ID, and leave the cut at a *game* tile to mapped.py.
"""
import json
import math
import urllib.error
import urllib.request
from collections import defaultdict
from functools import lru_cache

import mapbox_vector_tile
import numpy as np
import shapely as sh
from mapbox_vector_tile.Mapbox import vector_tile_pb2

from area import ORIGIN, ROOT
from common import bounds_box, lines, polygons, project, to_local, write_atomic

CACHE = ROOT / "data" / "work"
SOURCES = {
    14: "ShogoHirasawa/UNVT_for_Tokyo-to/a2e15842b8dce92229451822b4812149022fb342/zxy",
    16: "indigo-lab/plateau-tokyo23ku-building-mvt-2020/977530a04d3c0b0d8c8acc92928bc58c037da976",
}
CODES = (13101, 13102, 13103, 13104, 13106, 13108, 13109, 13113, 13116)
# OSM shop and food tags used on signs, in the categories used by places.py.
SHOPS = {
    "restaurant": "restaurant", "cafe": "cafe", "pub": "bar", "bar": "bar", "fast_food": "fast_food_restaurant",
    "convenience": "convenience_store", "supermarket": "food_and_beverage_store", "bakery": "food_and_beverage_store",
    "books": "books_music_and_video_store", "clothes": "fashion_and_apparel_store", "hotel": "hotel",
    "department_store": "department_store", "electronics": "electronics_store", "mall": "shopping_mall",
    "place_of_worship": "place_of_worship",
}


@lru_cache(None)
def census(code):
    from west import SOURCE
    path = CACHE / "census" / f"{code}.json"
    if not path.exists():
        with urllib.request.urlopen(f"{SOURCE}/{code}.json") as response:
            write_atomic(path, response.read())
    result = []
    for feature in json.loads(path.read_bytes())["features"]:
        props = feature["properties"]
        shape = sh.make_valid(to_local(sh.geometry.shape(feature["geometry"])))
        # The new reclaimed islands south of Aomi had a block code but no name in this census.
        name = props["S_NAME"] or "海の森"
        result.append((name, sh.union_all(polygons(shape)), props["HCODE"] == "8154"))
    return result


def bay():
    """The vector map ends at the shoreline. Include the sea outside the wards and the census water districts."""
    plots = [part for code in (13102, 13103, 13108, 13109, 13111, 13123) for part in census(code)]
    offshore = sh.box(4300, 3700, 16000, 13200) - sh.union_all([g for _, g, water in plots if not water])
    return sh.union_all([offshore, *(g for _, g, water in plots if water)])


def corner(x, z, zoom):
    east, south = project(np.array([[ORIGIN[0] + 1, ORIGIN[1] - 1]]))[0]
    lon = ORIGIN[0] + x / east
    lat = ORIGIN[1] - z / south
    n = 2 ** zoom
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * n / 2)


def vectors(zoom, layers, window):
    x0, z0, x1, z1 = window.buffer(120).bounds
    west, north = corner(x0, z0, zoom)
    east, south = corner(x1, z1, zoom)
    for x in range(west, east + 1):
        for y in range(north, south + 1):
            key = f"{zoom}/{x}/{y}.pbf"
            path = CACHE / "vectors" / key
            if not path.exists():
                try:
                    with urllib.request.urlopen(f"https://raw.githubusercontent.com/{SOURCES[zoom]}/{key}") as response:
                        write_atomic(path, response.read())
                except urllib.error.HTTPError as error:
                    if error.code == 404 and zoom == 16:  # No PLATEAU file over open water.
                        continue
                    raise
            tile = vector_tile_pb2.tile.FromString(path.read_bytes())
            for layer in list(tile.layers):
                if layer.name not in layers:
                    tile.layers.remove(layer)
            data = mapbox_vector_tile.decode(tile.SerializeToString(), default_options={"y_coord_down": True})
            yield x, y, {name: layer["features"] for name, layer in data.items()}


def metres(geom, x, y, zoom):
    def local(points):
        xy = (points / 4096 + (x, y)) / (2 ** zoom)
        xy[:, 0] = xy[:, 0] * 360 - 180
        xy[:, 1] = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * xy[:, 1]))))
        return project(xy)
    return sh.transform(geom, local)


TILE = sh.box(0, 0, 4096, 4096)


def buildings(window=None, minimum=0):
    if window is None:
        window = bounds_box()
    parts = defaultdict(list)
    heights = {}
    roof_areas = {}
    for x, y, data in vectors(16, {"bldg"}, window):
        for i, feature in enumerate(data.get("bldg", ())):
            props = feature["properties"]
            height = props.get("measuredHeight") or 0
            if height < minimum:
                continue
            p = sh.geometry.shape(feature["geometry"])
            if not TILE.covers(p):
                p = sh.make_valid(p).intersection(TILE)
            if p.area <= 0:
                continue
            piece = metres(p, x, y, 16)
            key = props.get("建物ID")
            if not key:
                # Tile-local IDs can repeat. PLATEAU also clips a roof across tiles, keeping its
                # original area on both halves. Join only matching halves that share an edge.
                key = f"roof-{x}-{y}-{i}"
                area = props.get("buildingRoofEdgeArea")
                if area and feature.get("id"):
                    roof = f"roof-{feature['id']}"
                    if roof not in parts or (roof_areas.get(roof) == area and heights[roof] == height
                                             and any(piece.intersection(other).length > 0 for other in parts[roof])):
                        key = roof
                        roof_areas[key] = area
            parts[key].append(piece)
            heights[key] = height
    result = []
    sh.prepare(window)
    for key, pieces in sorted(parts.items()):
        geom = sh.make_valid(pieces[0]) if len(pieces) == 1 else sh.union_all(sh.make_valid(pieces), grid_size=0.02)
        if window.intersects(geom):
            result.append({"id": key, "geom": geom, "height": heights[key], "usage": None, "storeys": 0})
    return result


def segment(line, props, name):
    kind = props["class"]
    rail = kind in ("rail", "monorail", "light_rail", "narrow_gauge")
    cls = {"minor": "residential", "path": "footway", "track": "service", "rail": "narrow_gauge",
           "monorail": "light_rail"}.get(kind, kind)
    endpoints = [{"connector_id": (round(x, 1), round(z, 1)), "at": t}
                 for t, (x, z) in enumerate((line.coords[0], line.coords[-1]))]
    flags = [{"between": None, "values": ["is_bridge"]}] if props.get("brunnel") == "bridge" else []
    denied = [{"access_type": "denied", "when": {"heading": "backward"}}] if props.get("oneway") else []
    return {"geom": line, "names": {"primary": name}, "class": cls, "subtype": "rail" if rail else "road",
            "subclass": "link" if props.get("ramp") else props.get("service"), "connectors": endpoints,
            "road_flags": flags, "access_restrictions": denied}


@lru_cache(None)
def streets():
    result = defaultdict(list)
    window = bounds_box()
    sh.prepare(window)
    for x, y, data in vectors(14, {"transportation", "transportation_name", "water", "landuse", "landcover", "poi"}, window):
        # The name layer has the same shapes in another order, without the bridge and tunnel flags.
        names = {str(f["geometry"]): f["properties"]["name:latin"] for f in data.get("transportation_name", [])
                 if "name:latin" in f["properties"]}
        for feature in data.get("transportation", []):
            props = feature["properties"]
            if props.get("brunnel") == "tunnel" or props["class"] in ("subway", "ferry"):
                continue
            name = names.get(str(feature["geometry"]))
            g = sh.geometry.shape(feature["geometry"]).intersection(TILE)
            for line in lines(metres(g, x, y, 14)):
                if line.length > 0.5 and window.intersects(line):
                    result["segment"].append(segment(line, props, name))
                    # Sakura Bridge is mapped as a closed outline around the paths of the X.
                    if name == "桜橋" and line.is_ring:
                        result["land_use"].append({"geom": sh.Polygon(line), "class": "pedestrian"})
        for layer in ("water", "landcover", "landuse"):
            for feature in data.get(layer, []):
                props = feature["properties"]
                kind = props.get("subclass", props.get("class"))
                kind = {"wood": "forest", "lake": "water", "pitch": "grass"}.get(kind, kind)
                dest = "water" if layer == "water" else "land" if kind in ("sand", "beach", "forest") else "land_use"
                g = metres(sh.make_valid(sh.geometry.shape(feature["geometry"])).intersection(TILE), x, y, 14)
                if window.intersects(g):
                    result[dest].extend({"geom": p, "class": kind} for p in polygons(g, 1))
        for feature in data.get("poi", []):
            props = feature["properties"]
            name = props.get("name:latin")
            if not name:
                continue
            pt = sh.geometry.shape(feature["geometry"])
            if not (0 <= pt.x < 4096 and 0 <= pt.y < 4096):
                continue
            g = metres(pt, x, y, 14)
            if window.contains(g):
                category = props.get("subclass")
                result["place"].append({"geom": g, "names": {"primary": name}, "id": f"{name}-{g.x:.1f}-{g.y:.1f}",
                                        "basic_category": SHOPS.get(category, category), "confidence": 1.0})
    # The vector tiles omit crossing tags. Where a footpath crosses a main road at grade,
    # use the intersection to paint a zebra and carry pedestrians across.
    from streets import MAJOR
    paths = [r["geom"] for r in result["segment"] if r["class"] == "footway" and not r["road_flags"]]
    tree = sh.STRtree(paths)
    for row in result["segment"]:
        if row["class"] in MAJOR and not row["road_flags"]:
            line = row["geom"]
            for i in tree.query(line, predicate="crosses"):
                for point in sh.get_parts(line.intersection(paths[i])):
                    if point.geom_type == "Point" and window.contains(point):
                        result["infrastructure"].append({"geom": point, "class": "crossing"})
    if window.bounds[3] >= 1400 and window.bounds[2] > 5000:
        result["water"].extend({"geom": part, "class": "water"} for part in polygons(bay().intersection(window), 1))
    return result
