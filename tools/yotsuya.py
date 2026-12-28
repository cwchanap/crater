"""Build the Shinjuku-dori walk and Imperial Palace moat from the west map to Gyoko-dori."""

import math
import subprocess
import urllib.request

import maps
import metro_street
import numpy as np
import shapely as sh
from area import BOUNDS, ROOT, WORK
from common import (
    GLASS,
    OFFICE,
    PLAIN,
    SHOP,
    lines,
    polygons,
    project,
    rings,
    rng,
    rounded_line,
    write_atomic,
    write_json,
)
from districts.shinjuku import LANDMARKS
from landmarks import uv1
from meshes import Mesh, export_glb, linear, material, reset_scene
from tokyo import BOUNDS as TOKYO
from tokyo import guide as tokyo_guide

# MLIT PLATEAU 2020 via indigo-lab and fukuda-A-HU. The B1 tiles store local coordinates in 4096ths.
VERSION = "5e24f7d1ba0a7aff9a3fbc88ddd0c9719b302108"
SOURCE = f"https://raw.githubusercontent.com/fukuda-A-HU/vrc-plateau-tiles-data/{VERSION}/bldg/15"
DEST = ROOT / "data" / "yotsuya"
TILES = {
    "gyoen": (BOUNDS[2], -20, 1860, 430),
    # between these two lies the way along the Chuo Line (tools/chuo_line.py)
    "yotsuya": (1860, -20, 2360, 720),
    # south of these lie Akasaka, Kasumigaseki and Ginza (tools/marunouchi_streets.py)
    "kojimachi": (2860, 220, 3860, 900),
    "hanzomon": (3860, 380, 4600, 1470),
    "sakurada": (4600, 470, TOKYO[0], 1470),
}
# Hand-traced street axes in game metres. Stay on the public, outer bank of the moat.
AVENUE = [
    (810, 124),
    (900, 150),
    (1190, 220),
    (1390, 260),
    (1810, 219),
    (1980, 216),
    (2140, 261),
    (2360, 353),
    (2590, 446),
    (2740, 474),
    (2860, 520),
    (2990, 567),
    (3110, 651),
    (3240, 673),
    (3480, 664),
    (3650, 642),
    (3920, 679),
]
MOAT = [
    AVENUE[-1],
    (3935, 782),
    (4040, 1000),
    (4115, 1155),
    (4260, 1320),
    (4430, 1393),
    (4600, 1370),
    (4840, 1322),
    (5020, 1278),
    (5100, 1190),
    (5200, 940),
    (5260, 759),
]
GYOKO = [MOAT[-1], (5550, 847)]
ROUTE = sh.LineString(AVENUE + MOAT[1:] + GYOKO[1:])
# Between those two tiles the walk keeps to the pavements and crossings of the mapped streets at Yotsuya.
YOTSUYA = [
    (2355, 351),
    (2366, 332),
    (2375, 335),
    (2414, 353),
    (2435, 362),
    (2600, 431),
    (2607, 430),
    (2643, 442),
    (2646, 447),
    (2699, 456),
    (2726, 462),
    (2754, 464),
    (2764, 462),
    (2777, 465),
    (2778, 469),
    (2783, 473),
    (2809, 486),
    (2821, 491),
    (2855, 505),
    (2865, 522),
]


def station_walk():
    """Follow the Shinjuku pavements to the new street, then cross the square at Marunouchi."""
    east_exit = next(stand for key, _, _, _, stand, _ in LANDMARKS if key == "east_exit")
    marunouchi = next(mark["spawn"] for mark in tokyo_guide() if mark["id"] == "tokyo_station")
    # Shinjuku Chuo-dori, left on Meiji-dori, then right on Shinjuku-dori at Isetan.
    approach = [
        (162.4, -84.4),
        (219.5, -79.6),
        (254.2, -76.3),
        (360, -48.7),
        (378, -85.5),
        (395.5, -75.8),
        (406.9, -78.9),
        (651, 56.5),
        (739.9, 105.5),
        (781.6, 129.2),
        (841.9, 144.3),
        (BOUNDS[2], 139.4),
    ]
    before = [p for p in AVENUE[1:] if p[0] < YOTSUYA[0][0]]
    after = [p for p in ROUTE.coords if p[0] > YOTSUYA[-1][0]]
    line = sh.LineString([east_exit, *approach, *before, *YOTSUYA, *after, marunouchi[:2]])
    stops = [{"id": "east_exit", "label": "SJ", "metres": 0}]
    for i, (key, _, _, x, z) in enumerate(STOPS, 1):
        stops.append({"id": key, "label": str(i), "metres": round(line.project(sh.Point(x, z)))})
    stops.append({"id": "tokyo_station", "label": "TY", "metres": round(line.length)})
    return {
        "name": "Shinjuku → Tokyo Station",
        "caption": "Walking distance from Shinjuku",
        "points": np.asarray(line.coords).ravel().tolist(),
        "stops": stops,
    }


STOPS = [
    ("gyoen_east", "Shinjuku-gyoemmae", "新宿御苑前", 945, 165),
    ("sanchome", "Yotsuya-sanchome", "四谷三丁目", 1810, 219),
    ("yotsuya", "Yotsuya-mitsuke", "四谷見附", 2675, 462),
    ("kojimachi", "Kojimachi", "麹町", 3480, 664),
    ("hanzomon", "Hanzomon", "半蔵門", 3920, 679),
    ("sakuradamon", "Sakuradamon", "桜田門", 4500, 1384),
    ("nijubashi", "Nijubashi-mae", "二重橋前", 5240, 820),
]


def buildings(window, clear):
    """Read neighbouring tiles too, since a building is filed only in the tile of its centre."""
    for x in range(29100, 29106):
        for y in range(12901, 12904):
            path = WORK / "bldg" / str(x) / f"{y}.txt"
            if not path.exists():
                with urllib.request.urlopen(f"{SOURCE}/{x}/{y}.txt") as response:
                    write_atomic(path, response.read())
            for row in path.read_text().splitlines()[1:]:
                _, h, n, _, *pts = map(int, row.split())
                local = (np.reshape(pts[: 2 * n], (-1, 2)) / 4096 + [x, y]) / 32768
                local[:, 0] = local[:, 0] * 360 - 180
                local[:, 1] = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * local[:, 1]))))
                shape = sh.Polygon(project(local))
                # The original Shinjuku tiles already own buildings straddling their eastern edge.
                if h < 25 or shape.bounds[0] < BOUNDS[2] or not window.contains(shape.centroid):
                    continue
                shape = sh.make_valid(shape).simplify(0.75).difference(clear)
                for part in polygons(shape, 18):
                    yield part, h / 10


def blocks(footprints):
    chunks = {}
    for shape, h in footprints:
        x, z = shape.centroid.coords[0]
        key = f"{x:.1f}_{z:.1f}"
        chunk = int(x // 200), int(z // 200)
        mesh = chunks.setdefault(chunk, Mesh(uvs=True, colors=True))
        g = rng(key)
        kind = GLASS if h > 56 else OFFICE if h > 24 else SHOP
        color = (
            g.choice([(95, 122, 137), (120, 146, 155)])
            if kind == GLASS
            else g.choice([(158, 149, 133), (182, 177, 160), (137, 119, 114), (162, 168, 173), (200, 198, 188)])
        )
        mesh.prism(rings(shape)[0], 0, h, linear(color), uv1(kind, key, 4))
    for (i, j), mesh in chunks.items():
        mesh.object(f"buildings_{i}_{j}", material("building", vertex_colored=True), smooth=180)


def frame(line, d):
    p = np.array(line.interpolate(d).coords[0])
    v = np.array(line.interpolate(min(line.length, d + 0.5)).coords[0]) - np.array(
        line.interpolate(max(0, d - 0.5)).coords[0]
    )
    v /= np.linalg.norm(v)
    return p, v, np.array([-v[1], v[0]])


def layout(route, window, junctions):
    """Street, paired pavements, lane paint and pedestrian crossings."""
    road = route.buffer(8, join_style="mitre")
    paint, crossings = [], []
    for offset in (-4, 0, 4):
        lane = route.offset_curve(offset, join_style="mitre")
        for d in range(0, int(lane.length) - 5, 10):
            paint.append(sh.LineString([lane.interpolate(d), lane.interpolate(d + 5)]).buffer(0.09, cap_style="flat"))
    for x, z in junctions:
        p, v, n = frame(route, route.project(sh.Point(x, z)))
        cross = sh.LineString([p - 170 * n, p + 170 * n]).buffer(5)
        crossings.append(cross)
        for delta in (-10, 10):
            for i in range(-8, 8):
                q = p + v * delta + n * (i + 0.5)
                paint.append(sh.LineString([q - 3 * v, q + 3 * v]).buffer(0.28, cap_style="flat"))
    street = sh.union_all([road, *crossings]).intersection(window)
    path = route.buffer(13, join_style="mitre").intersection(window).difference(street)
    return street, path, sh.union_all(paint).intersection(street)


def signs_and_props(route, window, park, street, guide):
    trees, lamps, signs, walks = [], [], [], []
    kerbs = street.buffer(1.2)
    for side in (-1, 1):
        walk = route.offset_curve(side * 10.5, join_style="mitre").intersection(window)
        for line in sh.get_parts(walk.difference(kerbs)):
            if line.length > 8:
                walks.append(rounded_line(line.coords))
        for d in range(5, int(route.length), 12):
            p, v, n = frame(route, d)
            at = p + side * n * 8.8
            if not window.contains(sh.Point(at)) or street.contains(sh.Point(at)):
                continue
            if d % 24 == 5:
                lamps.extend([*at.round(1), round(math.atan2(-side * n[0], -side * n[1]), 3)])
            else:
                trees.extend([*at.round(1), 1.05])
    g = rng("palace")
    for area in polygons(park):
        a, b, c, e = area.bounds
        for _ in range(int((c - a) * (e - b) / 190)):
            pt = sh.Point(g.uniform(a, c), g.uniform(b, e))
            if area.contains(pt):
                trees.extend([round(pt.x, 1), round(pt.y, 1), round(g.uniform(0.85, 1.65), 2)])
    turns = [route.project(sh.Point(q)) for q in (AVENUE[-1], MOAT[-1]) if route.distance(sh.Point(q)) < 1]
    boards = [d for d in range(105, int(route.length) - 30, 230) if all(abs(t - d) > 90 for t in turns)]
    for d in boards + [t + offset for t in turns for offset in (-24, 24)]:
        p, v, n = frame(route, d)
        # Paired road signs face the two approaches. Carry the signs on a span above traffic.
        if not window.contains(sh.Point(p)):
            continue
        guide.append((p, v, n))
        for side, text in [(1, "↑ 東京駅  Tokyo"), (-1, "↑ 新宿駅  Shinjuku")]:
            if any(0 < (t - d) * side < 30 for t in turns):
                text = text.replace("↑", "→" if side == 1 else "←")
            x, z = p + side * (n * 3.9 - v * 0.22)
            signs.append(
                {
                    "x": round(x, 2),
                    "y": 6.4,
                    "z": round(z, 2),
                    "nx": round(-side * v[0], 4),
                    "nz": round(-side * v[1], 4),
                    "t": text,
                    "w": 7.4,
                    "h": 1.55,
                    "v": 0,
                    "k": 0,
                    "c": 5,
                }
            )
    return trees, lamps, signs, walks


def scenery(window, guide, bank):
    mesh = Mesh(uvs=True, colors=True)
    plain = uv1(PLAIN, "stone", 4)
    for p, v, n in guide:
        if window.contains(sh.Point(p)):
            yaw = math.atan2(v[0], v[1])
            for side in (-1, 1):
                x, z = p + n * side * 8.3
                mesh.box((x, 0, z), (0.2, 7.2, 0.2), linear((91, 101, 110)), yaw, plain)
            mesh.box((p[0], 6.2, p[1]), (16.6, 0.35, 0.32), linear((91, 101, 110)), yaw, plain)
    for part in polygons(bank.intersection(window)):
        mesh.prism(rings(part)[0], 0, 4.5, linear((85, 89, 83)), plain)
    # A white plaster gatehouse and two overlapping tiled roof courses at Sakuradamon.
    if window.contains(sh.Point(4490, 1318)):
        for dx in (-9, 9):
            mesh.box((4490 + dx, 0, 1318), (11, 6, 10), linear((69, 69, 65)), 0, plain)
        for y, w, depth, h, color in [
            (5, 28, 10, 4, (222, 216, 199)),
            (9, 32, 14, 1, (50, 57, 61)),
            (10, 30, 11, 1, (65, 74, 77)),
            (11, 28, 7, 1, (52, 60, 63)),
        ]:
            mesh.box((4490, y, 1318), (w, h, depth), linear(color), 0, plain, bottom=True)
        for dx in range(-12, 13, 3):
            mesh.box((4490 + dx, 6, 1323), (1.3, 1.8, 0.1), linear((52, 44, 40)), 0, plain)
    if not mesh.empty:
        mesh.object("buildings_way", material("building", vertex_colored=True), smooth=180)


def model(name, bounds, footprints, layers, draw, dest=DEST):
    reset_scene()
    window = sh.box(*bounds)
    blocks([(p, h) for p, h in footprints if window.covers(p.centroid)])
    draw(window)
    for surface, shape in layers.items():
        mesh = Mesh()
        for poly in polygons(shape.intersection(window), 0.01):
            mesh.flat(rings(poly), {"road": 0, "marking": 0.015}.get(surface, 0.02))
        if not mesh.empty:
            mesh.object(surface, material(surface))
    dest.mkdir(exist_ok=True, parents=True)
    export_glb(WORK / f"{name}.glb")
    subprocess.run(["bun", "tools/compress.mjs", WORK / f"{name}.glb", dest / f"{name}.glb"], cwd=ROOT, check=True)


def main():
    window = sh.union_all([sh.box(*b) for b in TILES.values()])
    junctions = [
        (960, 165),
        (1200, 220),
        (1390, 260),
        (1640, 236),
        (1810, 219),
        (2030, 230),
        (2340, 345),
        (2660, 459),
        (2920, 530),
        (3110, 651),
        (3470, 664),
        (3680, 646),
    ]
    road, path, paint = layout(ROUTE, window, junctions)
    # The grounds beyond the water are scenery. A strip of stone runs along the opposite bank.
    edge = sh.LineString([(3920, 360), *MOAT, (5290, 440)])
    gate = sh.box(4470, 1305, 4510, 1331)
    causeway = sh.box(4480, 1290, 4500, 1380).union(gate)
    water = edge.buffer(-87, single_sided=True).difference(edge.buffer(-21, single_sided=True)).intersection(window)
    water = water.difference(causeway)
    bank = edge.buffer(-92, single_sided=True).difference(edge.buffer(-87, single_sided=True)).intersection(window)
    gardens = sh.Polygon([*edge.coords, (4600, 360)]).union(sh.box(5000, 450, 5520, 1350))
    park = (
        gardens.union(sh.box(830, 320, 1280, 480))
        .intersection(window)
        .difference(sh.union_all([road, path, water, causeway]))
    )
    layers = {
        "road": road,
        "marking": paint,
        "path": path,
        "park": park,
        "water": water,
        "sidewalk": window.difference(sh.union_all([road, path, park, water])),
    }
    metro = metro_street.plan(window)
    stairs = sh.union_all([m.clear for m in metro])
    layers = {name: area.difference(metro_street.holes(window)) for name, area in layers.items()}
    clear = ROUTE.buffer(14, join_style="mitre").union(road).union(water).union(bank)
    footprints = list(buildings(window, clear.union(causeway)))
    # Keep the gate approach open without creating a shortcut through the palace grounds.
    gate_walls = [
        (sh.box(4475, 1313, 4487, 1323), 6),
        (sh.box(4493, 1313, 4505, 1323), 6),
    ]
    guide = []
    # Leave trunks clear of the stonework even after coordinates are rounded to decimetres.
    stone = sh.union_all([bank, *(p for p, _ in footprints)])
    trees, lamps, signs, walks = signs_and_props(ROUTE, window, park.difference(stone).buffer(-0.5), road, guide)
    trees, lamps = (metro_street.scattered(props, stairs) for props in (trees, lamps))
    walks = [rounded_line(p.coords) for w in walks for p in lines(sh.LineString(np.reshape(w, (-1, 2))).difference(stairs)) if p.length > 8]
    for name, bounds in TILES.items():
        model(name, bounds, footprints, layers, lambda part: scenery(part, guide, bank))
    areas, marks = [], []
    for key, en, ja, x, z in STOPS:
        d = ROUTE.project(sh.Point(x, z))
        p, v, n = frame(ROUTE, d - 32)
        spawn = p - 10.5 * n
        if key == "sakuradamon":
            x, z = 4490, 1318
            v = (x, z) - spawn
        areas.append({"name": en, "nameJa": ja, "x": x, "z": z, "r": 260})
        marks.append(
            {
                "id": key,
                "district": "avenue",
                "name": en,
                "nameJa": ja,
                "x": x,
                "z": z,
                "height": 12 if key == "sakuradamon" else 6,
                "spawn": [*spawn.round(1), round(math.atan2(-v[0], -v[1]), 4)],
            }
        )
    streets = [
        {"name": ja, "nameEn": en, "points": rounded_line(points)}
        for ja, en, points in [
            ("新宿通り", "Shinjuku-dori", AVENUE),
            ("内堀通り", "Uchibori-dori", MOAT),
            ("行幸通り", "Gyoko-dori", GYOKO),
        ]
    ]
    bounds = window.bounds
    empty = sh.Polygon()
    solid = footprints + gate_walls + [s for m in metro for s in m.solids] + [(p, 4.5) for p in polygons(bank)]
    walls = solid + [(p, 0.1) for p in polygons(water)]
    write_json(
        DEST / "avenue.json",
        {
            "district": {
                "id": "avenue",
                "code": "YT",
                "name": "Yotsuya",
                "nameJa": "四谷",
                "box": bounds,
                "route": station_walk(),
            },
            "attribution": "Shinjuku-dori buildings adapted from MLIT Project PLATEAU 2020 via indigo-lab and fukuda-A-HU, GSI Tiles (CC BY 4.0).",
            "tiles": TILES,
            "areas": areas,
            "landmarks": marks,
            "streets": streets,
            "walks": walks,
            "tree": trees,
            "lamp": lamps,
            "signs": signs,
            "polygons": [[round(h, 1), *np.round(rings(p)[0], 1).ravel().tolist()] for p, h in walls],
        },
    )
    write_atomic(
        DEST / "avenue-map.png",
        maps.minimap({**layers, "gravel": empty}, empty, solid, empty, bounds=bounds),
    )
    write_atomic(DEST / "avenue-glow.png", maps.glow(lamps + metro_street.lamps(window), signs, [], [], empty, None, [], bounds=bounds))


if __name__ == "__main__":
    main()
