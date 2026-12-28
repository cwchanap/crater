"""Blender (bpy) step: data/work/city.json -> data/work/tiles/*.glb and skyline.glb (uncompressed), props.glb,
character.glb and stores.glb."""
import json
import math
import os
import shutil
import subprocess
import sys
import time
from functools import lru_cache

import numpy as np
import shapely

import canopy
import expressway
import forest
import keikyu_mesh
import landmarks
import precincts_mesh
import railway_mesh
import relief
import skyway_mesh
import tiling
from area import KEIKYU, OUT, ROOT, WORK
from bicycles import build_bikes
from common import PLAIN, ROOF, bounds_box, polygons, rings, rng
from landmarks import snap, uv1
from meshes import Mesh, export_glb, linear, material, reset_scene
from models import build_street_props
from people import build_character, build_pedestrians
from districts import district_modules
from districts.shinjuku import CROWNED, MASTED
from shrine import shrine
from build_stores import build_stores
from store_kinds import FRONT_HEIGHT
from streets import DECK_TOP, DECK_UNDER, RAIL_TOP
from train import build_train
from vehicles import build_vehicles

PARAPET_HEIGHT = 0.9
# how far in from a slab's outline its parapet still stands (prepare.py's PARAPET and a little)
PARAPET_REACH = 0.5
ROOFS = [(96, 98, 102), (118, 116, 112), (84, 90, 88), (134, 128, 120), (104, 100, 104), (90, 112, 98)]

# ground layers and their heights (m); they do not overlap in plan, only paint lies on top of road. The game gives
# them their colours by material name, as it does the paint, deck and rails.
GROUND = {"road": 0.0, "sidewalk": 0.02, "path": 0.02, "gravel": 0.02, "park": 0.02, "water": 0.02, "concourse": 0.02}
MARKING_Y = 0.015
# the railway's deck: the band along its side has the colour of the line
DECK = "keikyu_deck" if KEIKYU else "rail_deck"
# The models that monuments_*.py place, by name.
BUILDERS = {name: build for module in [*district_modules("landmarks"), railway_mesh, keikyu_mesh, skyway_mesh, precincts_mesh]
            for name, build in module.BUILDERS.items()}
# Buildings and hand-made models from this height (m) stand in for a tile that is not loaded; the outlines of the
# buildings are simplified by this much.
SKYLINE_FROM, SKYLINE_SIMPLIFY = 18.0, 1.0


class Parts:
    """The meshes of every tile, by node name."""

    def __init__(self):
        self.tiles: dict = {tile: {} for tile in tiling.tiles()}

    def at(self, x: float, z: float, name: str) -> Mesh:
        """The mesh for whatever has its middle at (x, z)."""
        return self.of(tiling.tile_of(x, z), name)

    def of(self, tile: str, name: str) -> Mesh:
        painted = name.startswith("buildings_")
        # the expressways' UVs say where their sides have joints and their ceilings lamps
        return self.tiles[tile].setdefault(name, Mesh(uvs=painted or name == "viaduct",
                                                      colors=painted or name == "canopy"))

    def chunk(self, x: float, z: float, name: str = "") -> Mesh:
        """The building chunk at (x, z), or the mesh of a model that has one of its own."""
        if name:
            return self.at(x, z, f"buildings_{name}")
        return self.at(x, z, f"buildings_{tiling.chunk_of(x, z)}")

    def export(self, folder) -> None:
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir(parents=True)
        for tile, meshes in self.tiles.items():
            reset_scene()
            for name, mesh in sorted(meshes.items()):
                if name.startswith("buildings_") or name == "canopy":
                    # welds corners that share every attribute; compress.mjs drops the normals, so nothing else changes
                    mat = building_material() if mesh.has_uvs else material(name, vertex_colored=True)
                    mesh.object(name, mat, smooth=180)
                elif not mesh.empty:
                    mesh.object(name, material(name))
            export_glb(folder / f"{tile}.glb")


def building_material():
    return material("building", vertex_colored=True, roughness=0.75)


def openings_on(a, b, openings: list) -> list[tuple[float, float]]:
    """(from, to) in metres along the edge a-b of the openings that lie on it, in order."""
    edge = np.subtract(b, a)
    length = np.linalg.norm(edge)
    u = edge / max(length, 1e-6)
    out = []
    for *ends, _ in openings:
        s0, s1 = (float((np.subtract(p, a)) @ u) for p in ends)
        off = max(abs(float(u[0] * (p[1] - a[1]) - u[1] * (p[0] - a[0]))) for p in ends)
        if off < 0.03 and 0 < s0 < s1 < length:
            out.append((s0, s1))
    return sorted(out)


def facade_walls(mesh: Mesh, ring: list, y0: float, y1: float, tint, facade, openings: list | tuple = ()) -> int:
    """Walls of one ring. U runs along the wall in metres. Returns how many shopfronts were left open in them."""
    found = 0
    for a, b, u0, u1 in relief.wall_runs(ring):
        holes = openings_on(a, b, openings)
        found += len(holes)
        length = max(float(np.linalg.norm(np.subtract(b, a))), 1e-6)

        def quad(s0: float, s1: float, low: float, high: float) -> None:
            (p, v0), (q, v1) = ((np.asarray(a) + np.subtract(b, a) * s / length, u0 + (u1 - u0) * s / length)
                                for s in (s0, s1))
            mesh.face([(p[0], low, p[1]), (q[0], low, q[1]), (q[0], high, q[1]), (p[0], high, p[1])], tint,
                      [(v0, low), (v1, low), (v1, high), (v0, high)], [facade] * 4)

        if not holes:
            quad(0.0, length, y0, y1)
            continue
        # every piece is split at the height of the openings, so that neighbouring ones share their corners
        start = 0.0
        for s0, s1 in [*holes, (length, length)]:
            quad(start, s0, y0, FRONT_HEIGHT)
            quad(start, s0, FRONT_HEIGHT, y1)
            if s1 > s0:
                quad(s0, s1, FRONT_HEIGHT, y1)
            start = s1
    return found


def look(rec: dict) -> tuple:
    """A building's random generator, the tints of its walls and roof, and their TEXCOORD_1."""
    key = rec["k"]
    g = rng("building", key)
    shade = g.uniform(0.92, 1.06)
    tint = linear([min(c * shade, 255) for c in rec["t"]])
    return g, tint, linear(g.choice(ROOFS)), uv1(rec["s"], key, rec["f"]), uv1(ROOF, key, rec["f"])


def building(mesh: Mesh, rec: dict, town: relief.Town) -> None:
    key = rec["k"]
    y0, y1 = snap(rec["y0"]), snap(rec["y1"])
    outline, inner = rec["r"], rec["i"]
    g, tint, roof_tint, facade, top = look(rec)
    wall_top = snap(y1 + PARAPET_HEIGHT) if inner else y1
    found = sum(facade_walls(mesh, ring, y0, wall_top, tint, facade, rec["open"]) for ring in outline)
    if found != len(rec["open"]):
        raise ValueError(f"{key}: {len(rec['open'])} shopfronts to leave open, {found} found in the walls")
    if inner:
        rim = wall_top
        coping = linear([min(c * 1.08, 255) for c in rec["t"]])
        for outer_ring, inner_ring in zip(outline, inner):
            # parapet top: the band between the two rings; the inner face looks back over the roof
            is_hole = outer_ring is not outline[0]
            band = [inner_ring[::-1], outer_ring[::-1]] if is_hole else [outer_ring, inner_ring[::-1]]
            mesh.flat(band, rim, coping, top)
            back = inner_ring[::-1]
            for i, p in enumerate(back):
                mesh.wall(p, back[(i + 1) % len(back)], y1, rim, roof_tint, 0.0, top)
    mesh.flat(inner or outline, y1, roof_tint, top)
    if y0 > 0:
        mesh.flat(outline, y0, linear((96, 94, 90)), uv1(PLAIN, key, 4.0), down=True)
    rooftop(mesh, rec, y1, g)
    relief.decorate(mesh, town, rec, tint)


def rooftop(mesh: Mesh, rec: dict, y: float, g) -> None:
    """Plant rooms, water tanks and air handlers, placed inside the roof edge."""
    height = rec["y1"] - rec["y0"]
    outline = shapely.Polygon(rec["r"][0], rec["r"][1:])
    if height < 6 or outline.area < 70 or rec["s"] == PLAIN or (height < 45 and g.random() > 0.6):
        return
    room = outline.buffer(-2.0)
    if room.is_empty:
        return
    edge = np.subtract(rec["r"][0][1], rec["r"][0][0])
    yaw = float(np.arctan2(-edge[1], edge[0]))
    key = rec["k"]
    plain = uv1(PLAIN, key, 4.0)
    grey = linear(g.choice([(168, 166, 160), (146, 148, 152), (190, 186, 176)]))
    placed: list = []

    def spot(w: float, d: float):
        x0, z0, x1, z1 = room.bounds
        for _ in range(8):
            x, z = g.uniform(x0, x1), g.uniform(z0, z1)
            c, s = np.cos(yaw), np.sin(yaw)
            plan = shapely.Polygon([(x + c * a + s * b, z - s * a + c * b)
                                    for a, b in ((-w / 2, -d / 2), (-w / 2, d / 2), (w / 2, d / 2), (w / 2, -d / 2))])
            if room.contains(plan) and not any(plan.intersects(p) for p in placed):
                placed.append(plan)
                return x, z
        return None

    big = height >= 45
    scale = min(np.sqrt(outline.area) / 30, 1.4) if big else 1.0
    for _ in range(g.randint(1, 3)):
        w, h, d = g.uniform(2.5, 6.0) * (1 + scale * big), g.uniform(1.6, 3.2) * (1 + big), g.uniform(2.0, 4.5) * (1 + scale * big)
        at = spot(w, d)
        if at:
            mesh.box((at[0], y, at[1]), (w, snap(h), d), grey, yaw, plain)
    if not big and rec["s"] in (2, 3, 4) and g.random() < 0.3:
        r = g.uniform(0.9, 1.5)
        at = spot(r * 2.2, r * 2.2)
        if at:
            x, z = at
            legs = linear((90, 90, 94))
            for dx, dz in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
                mesh.box((x + dx * r * 0.6, y, z + dz * r * 0.6), (0.14, 1.2, 0.14), legs, yaw, plain)
            mesh.tube((x, y + 1.2, z), (x, y + 3.2, z), r, r, 8, linear((204, 204, 196)), plain)
    for _ in range(g.randint(0, 3)):
        at = spot(1.4, 0.9)
        if at:
            mesh.box((at[0], y, at[1]), (1.2, 0.8, 0.7), linear((200, 202, 204)), yaw, plain)


def rooftop_landmark(mesh: Mesh, rec: dict) -> None:
    """What a few well-known towers carry on their roofs."""
    if rec["name"] == CROWNED and rec["y1"] > 200:
        landmarks.crown(mesh, rec["r"][0], rec["y1"] + PARAPET_HEIGHT * bool(rec["i"]))
    if rec["name"] == MASTED and rec["y1"] > 240:
        x, z = np.mean(rec["r"][0], axis=0)
        landmarks.tocho_mast(mesh, float(x), float(z), rec["y1"])


def towers(chunk, city: dict) -> None:
    """Shinjuku's towers that are made by hand; `chunk` gives the mesh at (x, z)."""
    landmarks.cocoon(chunk(city["cocoon"]["x"], city["cocoon"]["z"]), city["cocoon"])
    spire = city["docomo"]["steps"][-1]["r"][0]
    landmarks.docomo(chunk(*np.mean(spire, axis=0)), city["docomo"])


def monuments(chunk, city: dict, lowest: float = 0.0) -> None:
    """The models of monuments_*.py that reach up to `lowest` metres or more."""
    for m in city["monuments"]:
        model = Mesh(uvs=True, colors=True)
        BUILDERS[m["model"]](model, m["spec"])
        if model.top >= lowest:
            chunk(m["x"], m["z"], m["node"]).add(model)


def build_chunks(parts: Parts, city: dict) -> None:
    town = relief.Town(city, json.loads((OUT / "world.json").read_text()))
    chunk = parts.chunk
    for rec in city["buildings"]:
        mesh = chunk(*np.mean(rec["r"][0], axis=0))
        building(mesh, rec, town)
        rooftop_landmark(mesh, rec)
    towers(chunk, city)
    monuments(chunk, city)
    landmarks.ichibangai_gate(chunk(city["gate"]["x"], city["gate"]["z"]), city["gate"])
    landmarks.torii(chunk(city["torii"]["x"], city["torii"]["z"]), city["torii"])
    shrine(chunk(city["shrine"]["x"], city["shrine"]["z"]), city["shrine"])
    landmarks.stone_gate(chunk(city["gyoen_gate"]["posts"][0][0], city["gyoen_gate"]["posts"][0][1]), city["gyoen_gate"])


def build_skyline(city: dict) -> None:
    """The high buildings of every tile as plain prisms, with the walls they have in full."""
    meshes = {tile: Mesh(uvs=True, colors=True) for tile in tiling.tiles()}
    chunk = lambda x, z, _='': meshes[tiling.tile_of(x, z)]
    for rec in city["buildings"]:
        top = snap(rec["y1"] + PARAPET_HEIGHT * bool(rec["i"]))
        if top < SKYLINE_FROM:
            continue
        outline = shapely.Polygon(rec["r"][0], rec["r"][1:])
        ring = rings(outline.simplify(SKYLINE_SIMPLIFY))[0]
        mesh = chunk(*np.mean(rec["r"][0], axis=0))
        _, tint, roof_tint, facade, roof = look(rec)
        facade_walls(mesh, ring, snap(rec["y0"]), top, tint, facade)
        mesh.flat([ring], top, roof_tint, roof)
        rooftop_landmark(mesh, rec)
    towers(chunk, city)
    monuments(chunk, city, SKYLINE_FROM)
    forest_prisms(chunk, city)
    reset_scene()
    for tile, mesh in meshes.items():
        if not mesh.empty:
            mesh.object(f"skyline_{tile}", building_material(), smooth=180)
    export_glb(WORK / "skyline.glb")


def on_grid(ring) -> list:
    """Ground points on a 6 cm grid: the zeroed low bytes roughly halve the compressed size."""
    return (np.round(np.asarray(ring) * 16) / 16).tolist()


@lru_cache(maxsize=None)
def _edge(within: float):
    """The strip along the edge of what is built."""
    edge = bounds_box().boundary.buffer(within, cap_style="square", join_style="mitre")
    shapely.prepare(edge)
    return edge


def on_border(a, b, within: float = 0.1) -> bool:
    """True for edges that lie along the play bounds, or inside them no further than `within`."""
    return _edge(within).contains(shapely.LineString([a, b]))


def crosses_border(ring: list) -> bool:
    """Has this outline an edge along the play bounds?"""
    return any(on_border(a, b) for a, b in zip(ring, ring[1:] + ring[:1]))


def middle(a, b) -> tuple[float, float]:
    return (a[0] + b[0]) / 2, (a[1] + b[1]) / 2


def build_ground(parts: Parts, city: dict) -> None:
    for name, polys in city["layers"].items():
        for poly in polys:
            # prepare.py has cut these along the tiles' edges
            corners = np.asarray(poly[0])
            parts.at(*middle(corners.min(axis=0), corners.max(axis=0)), name).flat([on_grid(r) for r in poly], GROUND[name])
    # kerbs close the 2 cm step between the road and everything beside it
    for ring in map(on_grid, city["kerbs"]):
        for a, b in zip(ring, ring[1:] + ring[:1]):
            if not on_border(a, b):
                parts.at(*middle(a, b), "sidewalk").wall(b, a, GROUND["road"], GROUND["sidewalk"])
    for quad in city["markings"]:
        parts.at(*np.mean(quad, axis=0), "marking").face([(x, MARKING_Y, z) for x, z in on_grid(quad)])


def build_slab(parts: Parts, name: str, slab: dict, under: float, top: float, parapet: float, wells=()) -> None:
    """A slab in the air from `under` to `top`, cut along the tiles' edges into the meshes `name`. It has a parapet up
    to `parapet` where its outline, slab["r"], is plain enough for one: slab["i"] is the parapet's inner edge. It is
    open right through over the `wells`, the rings that stairs climb through.
    No parapet stands along the edge of the map, where the railway's trains go on."""

    def walls(ring: list, y0: float, y1: float) -> None:
        run = 0.0
        for a, b in zip(ring, ring[1:] + ring[:1]):
            high = min(y1, top) if on_border(a, b, PARAPET_REACH) else y1
            if high > y0:
                run = parts.at(*middle(a, b), name).wall(a, b, y0, high, u0=run)

    def flat(outline: list, y: float, down: bool = False) -> None:
        shape = shapely.Polygon(outline[0], outline[1:])
        holes = wells if down or y == top else ()
        if holes:
            shape = shape.difference(shapely.union_all([shapely.Polygon(ring) for ring in holes]))
        for part in polygons(shape, 0.01):
            for tile, piece in tiling.cut(part):
                parts.of(tile, name).flat(rings(piece), y, down=down)

    outer = [tiling.crossed(ring) for ring in slab["r"]]
    inner = [tiling.crossed(ring) for ring in slab["i"] or []]
    for ring in outer:
        walls(ring, under, parapet if inner else top)
    for ring in inner:
        walls(ring[::-1], top, parapet)
    if inner:
        band = shapely.Polygon(outer[0], outer[1:]).difference(shapely.Polygon(inner[0], inner[1:]))
        for part in polygons(band.intersection(bounds_box(-PARAPET_REACH)), 0.01):
            flat(rings(part), parapet)
    # (with no parapet the roadway or deck reaches the outline itself)
    flat(outer if inner and crosses_border(outer[0]) else inner or outer, top)
    flat(outer, under, down=True)


def build_rail(parts: Parts, city: dict) -> None:
    for slab in city["deck"]:
        build_slab(parts, DECK, slab, DECK_UNDER, DECK_TOP, DECK_TOP + 1.1, city["wells"])
    for x, z in city["columns"]:
        deck = parts.at(x, z, DECK)
        deck.box((x, 0.0, z), (0.8, DECK_UNDER - 0.35, 0.8))
        deck.box((x, DECK_UNDER - 0.35, z), (1.3, 0.35, 1.3), bottom=True)
    build_tracks(city["tracks"], lambda x, z: parts.at(x, z, "rail_track"))


def build_tracks(tracks, mesh_at):
    for line in tracks:
        pts = np.asarray(line)
        for a, b in zip(pts[:-1], pts[1:]):
            d = b - a
            length = np.linalg.norm(d)
            if length < 0.05:
                continue
            side = np.array((-d[1], d[0])) / length
            track = mesh_at(*middle(a, b))
            for offset in (-0.6, 0.6):
                lo, hi = side * (offset - 0.07), side * (offset + 0.07)
                y = RAIL_TOP
                track.face([(p[0], y, p[1]) for p in (a + lo, a + hi, b + hi, b + lo)])
                for edge, p, q in ((lo, b, a), (hi, a, b)):
                    track.face([(p[0] + edge[0], DECK_TOP, p[1] + edge[1]), (q[0] + edge[0], DECK_TOP, q[1] + edge[1]),
                                (q[0] + edge[0], y, q[1] + edge[1]), (p[0] + edge[0], y, p[1] + edge[1])])


def build_viaduct(parts: Parts, city: dict) -> None:
    """The expressway decks with their edge beams and parapets, what carries them, and the lamps underneath."""
    under, top = expressway.UNDER, expressway.TOP
    road = city["viaduct"]
    for slab in road["decks"]:
        build_slab(parts, "viaduct", slab, under, top, top + expressway.PARAPET)
    beam = 1.2
    for x, z, r in road["legs"]:
        # eight sides, counter-clockwise from above
        ring = [(x + r * math.cos(t), z - r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 8, endpoint=False)]
        parts.at(x, z, "viaduct").prism(ring, 0.0, under - beam)
    for ax, az, bx, bz in road["beams"]:
        mid, length = middle((ax, az), (bx, bz)), math.dist((ax, az), (bx, bz))
        parts.at(*mid, "viaduct").box((mid[0], under - beam, mid[1]), (length, beam, 1.8),
                                      yaw=math.atan2(az - bz, bx - ax), bottom=True)
    reach = 1.6
    for x, z in road["lamps"]:
        # a sheet just under the ceiling: the game paints the fitting and its glow by the metres from its middle
        corners = [(-reach, -reach), (reach, -reach), (reach, reach), (-reach, reach)]
        parts.at(x, z, "viaduct").face([(x + dx, under - 0.06, z + dz) for dx, dz in corners],
                                       uv0=[(dx, 100.0 + dz) for dx, dz in corners])


def forest_prisms(chunk, city: dict) -> None:
    """The canopy as the skyline has it: dark green prisms of the same outlines."""
    top, tint = forest.HEIGHT, linear((46, 70, 38))
    for outline in city["canopy"]:
        for _, piece in tiling.cut(shapely.Polygon(outline[0], outline[1:]).simplify(4.0)):
            mesh = chunk(*piece.representative_point().coords[0])
            walls = rings(piece)
            for ring in walls:
                facade_walls(mesh, ring, 0.0, top, tint, uv1(PLAIN, "canopy", 4.0))
            mesh.flat(walls, top, tint, uv1(PLAIN, "canopy", 4.0))


def build_props(path) -> None:
    """props.glb: one node per instanced model."""
    reset_scene()
    build_street_props()
    build_bikes()
    build_vehicles()
    build_pedestrians()
    export_glb(path)


def build_models() -> None:
    """props.glb, character.glb, stores.glb and train.glb: quick to rebuild on their own with `build_world.py models`."""
    OUT.mkdir(parents=True, exist_ok=True)
    for name, build in (("props", build_props), ("character", build_character)):
        build(WORK / f"{name}.glb")
        os.replace(WORK / f"{name}.glb", OUT / f"{name}.glb")
    for name, build in (("stores", build_stores), ("train", build_train)):
        build(WORK / f"{name}.glb")
        subprocess.run(["bun", str(ROOT / "tools" / "compress.mjs"), str(WORK / f"{name}.glb"), str(OUT / f"{name}.glb")],
                       check=True)


def main() -> None:
    start = time.monotonic()
    log = lambda m: print(f"[build {time.monotonic() - start:5.1f}s] {m}", flush=True)
    city = json.loads((WORK / "city.json").read_text())
    parts = Parts()
    build_chunks(parts, city)
    log("buildings")
    build_ground(parts, city)
    build_rail(parts, city)
    build_viaduct(parts, city)
    for outline in city["canopy"]:
        canopy.build(lambda x, z: parts.at(x, z, "canopy"), outline)
    log("ground, rail, expressways and forests")
    parts.export(WORK / "tiles")
    log("tiles exported")
    build_skyline(city)
    log("skyline")
    build_models()
    log("props, character and stores")


if __name__ == "__main__":
    build_models() if sys.argv[1:] == ["models"] else main()
