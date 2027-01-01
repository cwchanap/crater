"""Tokyo Station. Rebuild together with the line to Shinagawa using tools/shinagawa.py."""

import hashlib
import json
import math
import subprocess
import urllib.request

import numpy as np
import shapely as sh

import chuo
import maps
import metro_street
from area import ROOT, WORK
from common import GLASS, OFFICE, PLAIN, ROOF, polygons, project, rings, rng, rounded_line, write_atomic, write_json
from landmarks import uv1
from meshes import Mesh, export_glb, linear, material, reset_scene
from tokyo_station import marunouchi, yaesu

# MLIT Chiyoda 2025, meshes 53394611 and 53394621. Hikage retains the LOD1 base and LOD2 roof faces in cm.
SOURCE = (
    "https://raw.githubusercontent.com/tame0522works-art/hikage/"
    "a9c1c803fe664d5fd8b48a29d3f58b4b0c14c8a3/src/data/marunouchi.json"
)
SHA256 = "d09ccd771165f2e85ff655f9d176302bd46d11333a33fc5285af72b256e2610a"
DEST = ROOT / "data" / "tokyo"
STATION = "bldg_6af58cef-669e-4aca-bc01-355e870d1ad5"
ORIGIN = project(np.array([[139.76712, 35.68124]]))[0]
# The station's long axis points just west of south. Lay out the plaza in metres parallel to its facade.
ANGLE = 0.295
C, S = math.cos(ANGLE), math.sin(ANGLE)
AXES = np.array([[C, S], [-S, C]])
BOUNDS = (5520, 470, 6520, 1470)
WINDOW = sh.box(*BOUNDS)
# In station axes, along the gap between the Yaesu rail buildings and the blocks east of them. Its north end meets the
# street as it is mapped beyond this tile (tools/ueno.py).
SOTOBORI = [
    (172, -610), (193, -583), (225, -546), (243, -520), (250, -460), (257, -385),
    (240, -208), (225, -140), (187, 45), (157, 225), (91, 600),
]
NAKA = [(-338, -600), (-338, -398), (-346, -300), (-334, 20), (-319, 600)]
YAESU = [(187, 45), (285, 63), (313, 72), (600, 116)]


def point(u, v):
    return np.round(ORIGIN + (u, v) @ AXES, 2).tolist()


def rect(u0, v0, u1, v1):
    return sh.Polygon([point(u, v) for u, v in [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]])


def source():
    path = WORK / "marunouchi.json"
    if not path.exists():
        with urllib.request.urlopen(SOURCE) as response:
            write_atomic(path, response.read())
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA256:
        raise ValueError(f"Unexpected PLATEAU extract in {path}")
    return json.loads(raw)["buildings"]


def tower(b, base):
    """Keep the high part of a tower off its low podium using the upper roof faces."""
    top = b["height"] / 100
    if top < 60 or not b.get("roofs"):
        return None
    high, low = [], []
    for face in b["roofs"]:
        xyz = np.reshape(face, (-1, 3)) / (100, -100, 100)
        poly = sh.Polygon(ORIGIN + xyz[:, :2])
        y = float(xyz[:, 2].max())
        if y > top * 0.6:
            high.append(sh.make_valid(poly))
        elif y > 5:
            low.append((poly.area, y))
    if not low or not high:
        return None
    upper = sh.union_all(high).buffer(1).buffer(-1).intersection(base).simplify(0.5)
    if 0.12 < upper.area / base.area < 0.92:
        parts = polygons(upper, 30)
        if parts:
            return max(low)[1], parts
    return None


def buildings(rows, corridor):
    footprints = []
    meshes = {}
    # Low platform roofs are open underneath. Leave a cross-station walk at the north end.
    passage = rect(-155, -141, 160, -133)
    station = Mesh(uvs=True, colors=True)
    for b in rows:
        shape = sh.Polygon(ORIGIN + np.reshape(b["outer"], (-1, 2)) / (100, -100))
        if not WINDOW.intersects(shape) or shape.area < 8:
            continue
        base = max(polygons(sh.make_valid(shape)), key=lambda p: p.area).simplify(0.35)
        # Southern buildings are owned by the neighbouring PLATEAU tiles beyond this seam.
        if base.bounds[3] > BOUNDS[3]:
            parts = polygons(base.intersection(WINDOW), 1)
            if not parts:
                continue
            base = max(parts, key=lambda p: p.area)
        x, z = base.centroid.coords[0]
        u, v = (np.array([x, z]) - ORIGIN) @ AXES.T
        key, height = b["id"], b["height"] / 100
        if key == STATION:
            footprints.extend(marunouchi(station, base, point, ANGLE))
            continue
        # The new Yamanote deck, roofs and walk replace the low rail-yard geometry in this strip.
        if base.intersects(corridor):
            assert height < 30, (key, height)
            continue
        if height < 1:
            continue
        # Small shelters and the platform canopies in the rail yard are roofs, not solid buildings.
        canopy = (-65 < u < 115 and abs(v) < 235 and height < 20) or (-155 < u < -95 and abs(v) < 145 and height < 9)
        block = int(x // 250), int(z // 250)
        mesh = meshes.setdefault(block, Mesh(uvs=True, colors=True))
        if canopy:
            mesh.prism(rings(base)[0], height - 0.8, height, linear((145, 151, 154)), uv1(PLAIN, key, 4), bottom=True)
            continue
        podium = tower(b, base)
        g = rng(key)
        style = GLASS if height > 75 else OFFICE
        tint = linear(
            g.choice([(93, 116, 137), (124, 143, 157), (87, 111, 117)])
            if style == GLASS
            else g.choice([(183, 178, 170), (153, 146, 138), (188, 179, 161)])
        )
        bottom = 5 if base.intersects(passage) else 0
        if bottom and height <= bottom:
            continue
        for part in polygons(base.difference(passage), 1):
            footprints.append((part, height))
            if bottom:
                mesh.prism(rings(part)[0], 0, bottom, tint, uv1(style, key, 4))
        tiers = [(base, bottom, podium[0] if podium else height)]
        if podium:
            tiers.extend((p, podium[0], height) for p in podium[1])
        for part, lo, hi in tiers:
            outline = rings(part)[0]
            along = 0
            for a, end in zip(outline, outline[1:] + outline[:1]):
                along = mesh.wall(a, end, lo, hi, tint, along, uv1(style, key, 4))
            mesh.flat([outline], hi, linear((110, 117, 123)), uv1(ROOF, key, 4))
            if lo == 5:
                mesh.flat([outline], lo, tint, uv1(PLAIN, key, 4), down=True)
    # The raised tracks form a continuous deck, split at the pedestrian crossing on the north side.
    rail = Mesh(uvs=True, colors=True)
    for start, end in [(-275, -141), (-133, 233)]:
        deck = rect(-10, start, 114, end)
        footprints.append((deck, 8))
        rail.prism(rings(deck)[0], 0, 8, linear((127, 132, 140)), uv1(OFFICE, "deck", 4))
    rail.prism(rings(rect(-10, -141, 114, -133))[0], 5, 8, linear((145, 140, 136)), uv1(PLAIN, "passage", 4), bottom=True)
    for v in range(-205, 206, 25):
        for u in range(5, 111, 15):
            x, z = point(u, v)
            rail.box((x, 8, z), (0.55, 6.5, 0.55), linear((115, 117, 125)), -ANGLE, uv1(PLAIN, "pier", 4))
    footprints.extend(yaesu(rail, point))
    mat = material("building", vertex_colored=True)
    rail.object("buildings_rail", mat, smooth=180)
    station.object("buildings_marunouchi", mat, smooth=180)
    for (i, j), mesh in meshes.items():
        if not mesh.empty:
            mesh.object(f"buildings_{i}_{j}", mat, smooth=180)
    return footprints


def streets(footprints, halls):
    # Approximate street centrelines in the gaps between the measured blocks. Two carriageways flank Gyoko-dori.
    roads = [
        (17, [(-244, -600), (-224, 15), (-217, 325), (-213, 600)]),
        (11, NAKA),
        (16, [(-600, -127), (-225, -131)]),
        (12, [(-600, 174), (-220, 169)]),
        (10, [(-600, 1), (-225, -3)]),
        (10, [(-600, 44), (-225, 42)]),
        (10, [(-222, -83), (-156, -83), (-156, -112), (-225, -112)]),
        (10, [(-222, 92), (-154, 92), (-154, 148), (-220, 148)]),
        (24, SOTOBORI),
        (14, YAESU),
        (10, [(225, -140), (600, -81)]),
        (10, [(157, 225), (600, 300)]),
    ]
    surfaces, paint = [], []
    for width, pts in roads:
        line = sh.LineString([point(*p) for p in pts])
        surfaces.append(line.buffer(width / 2))
        for d in range(0, int(line.length) - 4, 10):
            paint.append(sh.LineString([line.interpolate(d), line.interpolate(d + 4)]).buffer(0.12, cap_style="flat"))
    for u, v in [(-224, 17), (-334, 17), (-221, 158), (189, 33)]:
        paint.extend(rect(u + i, v - 3, u + i + 0.65, v + 3) for i in range(-12, 13))
    road = sh.union_all(surfaces).intersection(WINDOW)
    obstacles = sh.union_all([g for g, _ in footprints])
    assert not road.intersects(obstacles), "Road enters a Tokyo Station building"
    lawns = [rect(-202, v, -144, v + 15) for v in (-25, 37)]
    lawns += [rect(-524, v, -354, v + 6) for v in (8, 28)]
    park = sh.union_all(lawns).intersection(WINDOW).difference(road)
    paved = sh.union_all([rect(-215, -72, -107, 82), rect(-600, 7, -218, 30), rect(116, -24, 179, 208)])
    metro = metro_street.plan(WINDOW)
    path = paved.union(halls).intersection(WINDOW).difference(sh.union(road, park))
    layers = {"road": road, "park": park, "path": path, "gravel": sh.Polygon(), "water": sh.Polygon()}
    rest = WINDOW.difference(sh.union_all([road, park, path]))
    for surface, area in [
        ("marking", sh.union_all(paint).intersection(road)),
        ("sidewalk", rest),
        ("road", road),
        ("park", park),
        ("concourse", path),
    ]:
        mesh = Mesh()
        for poly in polygons(area.difference(metro_street.holes(WINDOW)), 0.01):
            mesh.flat(rings(poly), {"road": 0, "marking": 0.015}.get(surface, 0.02))
        mesh.object(surface, material(surface))
    lamps, trees, walks = [], [], []
    for v in (-27, 54):
        for u in range(-200, -135, 12):
            trees.extend([*point(u, v), 1.12])
        for u in range(-206, -120, 20):
            lamps.extend([*point(u, v + (-3 if v < 0 else 3)), -ANGLE])
    for v in range(-5, 210, 15):
        trees.extend([*point(169 - 0.13 * v, v), 1.1])
    for u in range(-470, -240, 13):
        for v in (10, 27):
            at = point(u, v)
            if road.distance(sh.Point(at)) > 1:
                trees.extend([*at, 1.2])
    for u in (-350, -235, -210, -133, 154, 200):
        for v in range(-365, 390, 23):
            at = point(u, v)
            if road.distance(sh.Point(at)) > 0.5 and obstacles.distance(sh.Point(at)) > 1:
                lamps.extend([*at, -ANGLE])
    paths = [((-207, v), (-120, v)) for v in (-6, 7, 20, 32)]
    paths += [((u, -125), (u, 163)) for u in (-209, -138, -126)]
    paths += [
        ((-460, 18), (-122, 15)),
        ((-209, -137), (165, -137)),
        ((156, -115), (146, 240)),
        ((164, -67), (156, 150)),
        ((-375, 161), (-116, 155)),
    ]
    # Leave room for people walking side by side. There are no simulated crossings on this tile.
    stairs = sh.union_all([m.clear for m in metro])
    trees, lamps = (metro_street.scattered(props, stairs) for props in (trees, lamps))
    clear = sh.union_all([obstacles.buffer(1.4), road.buffer(1.2), stairs])
    for a, b in paths:
        for part in sh.get_parts(sh.LineString([point(*a), point(*b)]).difference(clear)):
            if part.length > 8:
                walks.append(rounded_line(part.coords))
    return layers, lamps, trees, walks


def guide():
    marks = []
    for key, en, ja, stand, target, h in [
        ("tokyo_station", "Tokyo Station · Marunouchi", "東京駅 丸の内口", (-244, 14), (-115, 14), 27),
        ("gyoko", "Gyoko-dori", "行幸通り", (-394, 18), (-237, 16), 35),
        ("kitte", "JP Tower · KITTE", "ＪＰタワー", (-172, 70), (-160, 183), 175),
        ("shin_marunouchi", "Shin-Marunouchi Building", "新丸の内ビルディング", (-143, 4), (-275, -55), 197),
        ("yaesu", "Tokyo Station · Yaesu", "東京駅 八重洲口", (157, 93), (141, 23), 30),
    ]:
        x, z = point(*target)
        a, b = point(*stand)
        marks.append(
            {
                "id": key,
                "district": "tokyo",
                "name": en,
                "nameJa": ja,
                "x": x,
                "z": z,
                "height": h,
                "spawn": [a, b, round(math.atan2(a - x, b - z), 4)],
            }
        )
    return marks


def build(corridor, rail, deck, columns, north, route):
    from shinagawa_rail import draw
    reset_scene()
    footprints = buildings(source(), corridor)
    draw(WINDOW, rail, deck, columns, [sh.LineString(line) for line in [*chuo.tracks().values(), *chuo.other_tracks()]])
    footprints += [(g, h) for m in rail.monuments if WINDOW.contains(sh.Point(m.x, m.z)) for g, h in m.solids]
    footprints += [s for m in metro_street.plan(WINDOW) for s in m.solids]
    footprints += [(p, h) for p, h in columns if WINDOW.contains(p.centroid)]
    layers, lamps, trees, walks = streets(footprints, rail.halls.union(north))
    marks = [*guide(), chuo.place(chuo.TOKYO, "tokyo")]
    for m in marks:
        spawn = sh.Point(m["spawn"][:2])
        assert not layers["road"].intersects(spawn), m
        assert min(g.distance(spawn) for g, _ in footprints) > 1, m
    signs = [s for m in rail.monuments if WINDOW.contains(sh.Point(m.x, m.z)) for s in m.signs]
    for u, v, y, text, width, side in [
        (-116.5, 13.5, 17.8, "東 京 駅", 11, -1),
        (-122, -85.5, 6.2, "丸の内北口", 9, -1),
        (-122, 112.5, 6.2, "丸の内南口", 9, -1),
        (146, 8, 8, "東京駅 八重洲口", 15, 1),
    ]:
        x, z = point(u, v)
        signs.append(
            {"x": x, "y": y, "z": z, "t": text, "nx": side * C, "nz": side * S, "w": width, "h": 1.6, "v": 0, "c": 7}
        )
    areas = [
        {"name": en, "nameJa": ja, "x": x, "z": z, "r": r}
        for en, ja, (x, z), r in [
            ("Marunouchi", "丸の内", point(-285, 10), 360),
            ("Yaesu", "八重洲", point(260, 40), 320),
            ("Tokyo Station", "東京駅", point(-88, 15), 157),
        ]
    ]
    streets_guide = [
        {"name": ja, "nameEn": en, "points": rounded_line([point(*pos) for pos in axis])}
        for ja, en, axis in [
            ("行幸通り", "Gyoko-dori", [(-520, 20), (-222, 17)]),
            ("丸の内仲通り", "Marunouchi Naka-dori", NAKA),
            ("外堀通り", "Sotobori-dori", SOTOBORI),
            ("八重洲通り", "Yaesu-dori", YAESU),
        ]
    ]
    for u, side, name in [(-11, -1, "八重洲口へ"), (115, 1, "丸の内口へ")]:
        x, z = point(u, -137)
        signs.append(
            {"x": x, "y": 6.3, "z": z, "t": name, "nx": side * C, "nz": side * S, "w": 7, "h": 1.45, "v": 0, "c": 7}
        )
    write_json(
        DEST / "tile.json",
        {
            "district": {"id": "tokyo", "code": "TY", "name": "Tokyo Station", "nameJa": "東京駅", "box": BOUNDS,
                         "route": route},
            "attribution": "Tokyo Station buildings adapted from MLIT Project PLATEAU, Chiyoda 2025 (CC BY 4.0), via Hikage.",
            "areas": areas,
            "streets": streets_guide,
            "landmarks": marks,
            "signs": signs,
            "walks": walks,
            "tree": trees,
            "lamp": lamps,
            "polygons": [[round(h, 1), *np.round(rings(g)[0], 1).ravel().tolist()] for g, h in footprints],
        },
    )
    empty = sh.Polygon()
    write_atomic(DEST / "tile-map.png", maps.minimap(layers, deck.intersection(WINDOW), footprints, rect(-145, -141, 160, -133), bounds=BOUNDS))
    wash = [n for v in range(-110, 145, 7) for n in (*point(-121, v), 0)]
    wash.extend(n for u in range(-115, 156, 9) for n in (*point(u, -137), 0))
    write_atomic(DEST / "tile-glow.png", maps.glow(lamps + wash + metro_street.lamps(WINDOW), signs, [], [], empty, None, [], bounds=BOUNDS))
    export_glb(WORK / "tokyo.glb")
    subprocess.run(["bun", "tools/compress.mjs", WORK / "tokyo.glb", DEST / "tokyo.glb"], cwd=ROOT, check=True)
