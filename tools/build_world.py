"""Blender (bpy) step: data/work/city.json -> data/work/city.glb (uncompressed), props.glb and character.glb."""
import json
import os
import sys
import time

import numpy as np
import shapely

import landmarks
from area import BOUNDS, CHUNK, OUT, WORK
from common import PLAIN, ROOF, rng
from landmarks import snap, uv1
from meshes import Mesh, export_glb, linear, material, reset_scene
from models import build_street_props
from people import build_character, build_pedestrians
from shinjuku import CROWNED, MASTED
from shrine import shrine
from streets import DECK_TOP, DECK_UNDER

PARAPET_HEIGHT = 0.9
ROOFS = [(96, 98, 102), (118, 116, 112), (84, 90, 88), (134, 128, 120), (104, 100, 104), (90, 112, 98)]

# ground layers and their heights (m); they do not overlap in plan, only paint lies on top of road. The game gives
# them their colours by material name, as it does the paint, deck and rails.
GROUND = {"road": 0.0, "sidewalk": 0.02, "path": 0.02, "park": 0.02, "water": 0.02, "concourse": 0.02}
MARKING_Y = 0.015


def chunk_of(x: float, z: float) -> tuple[int, int]:
    return int((x - BOUNDS[0]) // CHUNK), int((z - BOUNDS[1]) // CHUNK)


def facade_walls(mesh: Mesh, ring: list, y0: float, y1: float, tint, facade) -> None:
    """Walls of one ring. U runs along the wall in metres and restarts at sharp corners, so windows stay whole."""
    n = len(ring)
    pts = np.asarray(ring)
    edges = np.roll(pts, -1, axis=0) - pts
    lengths = np.linalg.norm(edges, axis=1)
    units = edges / np.maximum(lengths, 1e-6)[:, None]
    u = 0.0
    for i in range(n):
        if i and units[i] @ units[i - 1] < 0.82:
            u = 0.0
        a, b = ring[i], ring[(i + 1) % n]
        u1 = u + snap(float(lengths[i]))
        mesh.face([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], tint,
                  [(u, y0), (u1, y0), (u1, y1), (u, y1)], [facade] * 4)
        u = u1


def building(mesh: Mesh, rec: dict) -> None:
    key = rec["k"]
    y0, y1 = snap(rec["y0"]), snap(rec["y1"])
    rings, inner = rec["r"], rec["i"]
    g = rng("building", key)
    shade = g.uniform(0.92, 1.06)
    tint = linear([min(c * shade, 255) for c in rec["t"]])
    facade = uv1(rec["s"], key, rec["f"])
    top = uv1(ROOF, key, rec["f"])
    roof_tint = linear(g.choice(ROOFS))
    if inner:
        rim = snap(y1 + PARAPET_HEIGHT)
        for ring in rings:
            facade_walls(mesh, ring, y0, rim, tint, facade)
        coping = linear([min(c * 1.08, 255) for c in rec["t"]])
        for outer_ring, inner_ring in zip(rings, inner):
            # parapet top: the band between the two rings; the inner face looks back over the roof
            is_hole = outer_ring is not rings[0]
            band = [inner_ring[::-1], outer_ring[::-1]] if is_hole else [outer_ring, inner_ring[::-1]]
            mesh.flat(band, rim, coping, top)
            back = inner_ring[::-1]
            for i, p in enumerate(back):
                mesh.wall(p, back[(i + 1) % len(back)], y1, rim, roof_tint, 0.0, top)
    else:
        for ring in rings:
            facade_walls(mesh, ring, y0, y1, tint, facade)
    mesh.flat(inner or rings, y1, roof_tint, top)
    if y0 > 0:
        mesh.flat(rings, y0, linear((96, 94, 90)), uv1(PLAIN, key, 4.0), down=True)
    rooftop(mesh, rec, y1, g)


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


def build_chunks(city: dict) -> None:
    chunks: dict = {}

    def chunk(x: float, z: float) -> Mesh:
        return chunks.setdefault(chunk_of(x, z), Mesh(uvs=True, colors=True))

    for rec in city["buildings"]:
        centre = np.mean(rec["r"][0], axis=0)
        mesh = chunk(*centre)
        building(mesh, rec)
        if rec["name"] == CROWNED and rec["y1"] > 200:
            landmarks.crown(mesh, rec["r"][0], rec["y1"] + PARAPET_HEIGHT * bool(rec["i"]))
        if rec["name"] == MASTED and rec["y1"] > 240:
            landmarks.tocho_mast(mesh, float(centre[0]), float(centre[1]), rec["y1"])
    landmarks.cocoon(chunk(city["cocoon"]["x"], city["cocoon"]["z"]), city["cocoon"])
    spire = city["docomo"]["steps"][-1]["r"][0]
    landmarks.docomo(chunk(*np.mean(spire, axis=0)), city["docomo"])
    landmarks.ichibangai_gate(chunk(city["gate"]["x"], city["gate"]["z"]), city["gate"])
    landmarks.torii(chunk(city["torii"]["x"], city["torii"]["z"]), city["torii"])
    shrine(chunk(city["shrine"]["x"], city["shrine"]["z"]), city["shrine"])
    landmarks.stone_gate(chunk(city["gyoen_gate"]["posts"][0][0], city["gyoen_gate"]["posts"][0][1]), city["gyoen_gate"])
    mat = material("building", vertex_colored=True, roughness=0.75)
    for (i, j), mesh in sorted(chunks.items()):
        mesh.object(f"buildings_{i}_{j}", mat)


def on_grid(ring) -> list:
    """Ground points on a 6 cm grid: the zeroed low bytes roughly halve the compressed size."""
    return (np.round(np.asarray(ring) * 16) / 16).tolist()


def on_border(a, b) -> bool:
    """True for edges that lie along the play bounds."""
    x0, z0, x1, z1 = BOUNDS
    return any(abs(a[k] - v) < 0.1 and abs(b[k] - v) < 0.1 for k, v in ((0, x0), (0, x1), (1, z0), (1, z1)))


def build_ground(city: dict) -> None:
    meshes = {name: Mesh() for name in GROUND}
    for name, polys in city["layers"].items():
        for rings in polys:
            meshes[name].flat([on_grid(r) for r in rings], GROUND[name])
    # kerbs close the 2 cm step between the road and everything beside it
    for ring in map(on_grid, city["kerbs"]):
        for i, a in enumerate(ring):
            b = ring[(i + 1) % len(ring)]
            if not on_border(a, b):
                meshes["sidewalk"].wall(b, a, GROUND["road"], GROUND["sidewalk"])
    for name, mesh in meshes.items():
        mesh.object(name, material(name))
    paint = Mesh()
    for quad in city["markings"]:
        paint.face([(x, MARKING_Y, z) for x, z in on_grid(quad)])
    paint.object("marking", material("marking"))


def build_rail(city: dict) -> None:
    deck, track = Mesh(), Mesh()
    parapet = DECK_TOP + 1.1
    for slab in city["deck"]:
        rings, inner = slab["r"], slab["i"]
        for ring in rings:
            for i, p in enumerate(ring):
                deck.wall(p, ring[(i + 1) % len(ring)], DECK_UNDER, parapet if inner else DECK_TOP)
        if inner:
            for outer_ring, inner_ring in zip(rings, inner):
                is_hole = outer_ring is not rings[0]
                deck.flat([inner_ring[::-1], outer_ring[::-1]] if is_hole else [outer_ring, inner_ring[::-1]], parapet)
                back = inner_ring[::-1]
                for i, p in enumerate(back):
                    deck.wall(p, back[(i + 1) % len(back)], DECK_TOP, parapet)
        deck.flat(inner or rings, DECK_TOP)
        deck.flat(rings, DECK_UNDER, down=True)
    for x, z in city["columns"]:
        deck.box((x, 0.0, z), (0.8, DECK_UNDER - 0.35, 0.8))
        deck.box((x, DECK_UNDER - 0.35, z), (1.3, 0.35, 1.3), bottom=True)
    for line in city["tracks"]:
        pts = np.asarray(line)
        for a, b in zip(pts[:-1], pts[1:]):
            d = b - a
            length = np.linalg.norm(d)
            if length < 0.05:
                continue
            side = np.array((-d[1], d[0])) / length
            for offset in (-0.6, 0.6):
                lo, hi = side * (offset - 0.07), side * (offset + 0.07)
                y = DECK_TOP + 0.16
                track.face([(p[0], y, p[1]) for p in (a + lo, a + hi, b + hi, b + lo)])
                for edge, p, q in ((lo, b, a), (hi, a, b)):
                    track.face([(p[0] + edge[0], DECK_TOP, p[1] + edge[1]), (q[0] + edge[0], DECK_TOP, q[1] + edge[1]),
                                (q[0] + edge[0], y, q[1] + edge[1]), (p[0] + edge[0], y, p[1] + edge[1])])
    deck.object("rail_deck", material("rail_deck"))
    track.object("rail_track", material("rail_track"))


def build_props(path) -> None:
    """props.glb: one node per instanced model."""
    reset_scene()
    build_street_props()
    build_pedestrians()
    export_glb(path)


def build_models() -> None:
    """props.glb and character.glb: quick to rebuild on their own with `build_world.py models`."""
    OUT.mkdir(parents=True, exist_ok=True)
    for name, build in (("props", build_props), ("character", build_character)):
        build(WORK / f"{name}.glb")
        os.replace(WORK / f"{name}.glb", OUT / f"{name}.glb")


def main() -> None:
    start = time.monotonic()
    log = lambda m: print(f"[build {time.monotonic() - start:5.1f}s] {m}", flush=True)
    city = json.loads((WORK / "city.json").read_text())
    reset_scene()
    build_chunks(city)
    log("buildings")
    build_ground(city)
    build_rail(city)
    log("ground and rail")
    export_glb(WORK / "city.glb")
    log("city exported")
    build_models()
    log("props and character")


if __name__ == "__main__":
    build_models() if sys.argv[1:] == ["models"] else main()
