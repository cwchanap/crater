"""Hand-modelled landmarks, built into the building chunks with the same UV and colour conventions."""
import numpy as np

from common import GLASS, OFFICE, PLAIN, ROOF, rng
from meshes import Mesh, linear


def uv1(style: int, key: str, floor: float) -> tuple[float, float]:
    """TEXCOORD_1: style plus a per-building seed in [0, 0.99), and the floor height, on a grid floats hold exactly."""
    return (style + int(rng("seed", key).random() * 126) / 128, round(floor * 32) / 32)


def snap(v: float) -> float:
    """Heights and wall distances on a 12.5 cm grid: exact in float32 and much smaller once compressed."""
    return round(v * 8) / 8


def cocoon(mesh: Mesh, spec: dict) -> None:
    """Mode Gakuen Cocoon Tower: a tapering elliptical cocoon of dark glass wrapped in a white criss-cross lattice."""
    height = spec["height"]
    profile_t = [0.0, 0.1, 0.32, 0.5, 0.68, 0.82, 0.91, 0.97, 1.0]
    profile_r = [0.84, 0.93, 1.0, 0.97, 0.86, 0.68, 0.48, 0.27, 0.08]
    c, s = np.cos(spec["angle"]), np.sin(spec["angle"])

    def surface(t: float, theta: float, lift: float = 0.0):
        r = float(np.interp(t, profile_t, profile_r))
        u = (spec["ax"] * r + lift) * np.cos(theta)
        v = (spec["az"] * r + lift) * np.sin(theta)
        return (spec["x"] + c * u - s * v, snap(t * height), spec["z"] + s * u + c * v)

    levels = np.concatenate((np.linspace(0, 0.85, 30), np.linspace(0.87, 1.0, 8)))
    sides = 36
    step = 2 * np.pi / sides
    arc = np.pi * (spec["ax"] + spec["az"]) / sides
    glass, tint = uv1(GLASS, "cocoon", 4.0), linear((46, 60, 82))
    for lo, hi in zip(levels[:-1], levels[1:]):
        for k in range(sides):
            # theta runs clockwise seen from above, so each quad goes from k+1 to k to face outwards
            pts = [surface(lo, (k + 1) * step), surface(lo, k * step), surface(hi, k * step), surface(hi, (k + 1) * step)]
            u0, u1_ = snap((sides - k - 1) * arc), snap((sides - k) * arc)
            mesh.face(pts, tint, [(u0, pts[0][1]), (u1_, pts[1][1]), (u1_, pts[2][1]), (u0, pts[3][1])], [glass] * 4)
    mesh.face([surface(1.0, -k * step) for k in range(sides)], linear((200, 204, 210)), uv1=[uv1(PLAIN, "tip", 4)] * sides)

    white, plain = linear((232, 236, 240)), uv1(PLAIN, "lattice", 4.0)
    g = rng("cocoon-lattice")
    for direction in (1, -1):
        for n in range(9):
            start = n * 2 * np.pi / 9 + g.uniform(-0.15, 0.15)
            twist = g.uniform(1.5, 2.7) * direction
            first = g.uniform(0.0, 0.08)
            last = g.uniform(0.9, 0.985)
            ts = np.linspace(first, last, 34)
            for a, b in zip(ts[:-1], ts[1:]):
                pts = []
                for t, edge in ((a, 1), (a, -1), (b, -1), (b, 1)):
                    radius = (spec["ax"] + spec["az"]) / 2 * float(np.interp(t, profile_t, profile_r))
                    pts.append(surface(t, start + twist * t + edge * 0.6 / max(radius, 3.0), 0.3 + 0.05 * direction))
                mesh.face(pts, white, uv1=[plain] * 4)


def docomo(mesh: Mesh, spec: dict) -> None:
    """NTT Docomo Yoyogi Building: stacked setbacks, clock faces and a spire."""
    stone, roof = linear((198, 186, 166)), linear((150, 146, 138))
    facade = uv1(OFFICE, "docomo", 4.0)
    base = 0.0
    for n, step in enumerate(spec["steps"]):
        top = step["y1"]
        ring = step["r"][0]
        u = 0.0
        for i, p0 in enumerate(ring):
            u = mesh.wall(p0, ring[(i + 1) % len(ring)], snap(base), snap(top), stone, u, facade)
        mesh.flat(step["r"], snap(top), roof, uv1(ROOF, "docomo", 4.0))
        base = top
    for facing in ((0.0, -1.0), (-1.0, 0.0)):
        _clock(mesh, spec["steps"][1], np.array(facing), 165.0)
    ring = np.array(spec["steps"][-1]["r"][0])
    cx, cz = ring.mean(axis=0)
    metal, plain = linear((188, 190, 196)), uv1(PLAIN, "spire", 4.0)
    mesh.tube((cx, base, cz), (cx, base + 10, cz), 2.0, 1.0, 8, metal, plain)
    mesh.tube((cx, base + 10, cz), (cx, spec["height"], cz), 0.7, 0.12, 6, metal, plain)
    for y in (base + 6, base + 14, base + 22):
        mesh.tube((cx, y, cz), (cx, y + 0.5, cz), 1.7, 1.7, 10, linear((200, 70, 60)), plain)


def _clock(mesh: Mesh, step: dict, facing, y: float) -> None:
    """A dial on the widest wall of `step` that looks towards `facing`."""
    ring = np.array(step["r"][0])
    edges = [(a, b) for a, b in zip(ring, np.roll(ring, -1, axis=0))]
    normal_of = lambda a, b: np.array((-(b - a)[1], (b - a)[0])) / (np.linalg.norm(b - a) or 1.0)
    front = [(a, b) for a, b in edges if normal_of(a, b) @ facing > 0.6]
    if not front:
        return
    a, b = max(front, key=lambda e: np.linalg.norm(e[1] - e[0]))
    normal = normal_of(a, b)
    along = (b - a) / np.linalg.norm(b - a)
    radius = min(7.5, float(np.linalg.norm(b - a)) / 2)
    mid = (a + b) / 2 + normal * 0.25
    plain = uv1(PLAIN, "clock", 4.0)

    def point(r: float, angle: float, lift: float = 0.0):
        """Position on the dial; angle runs clockwise from 12 o'clock for someone facing the clock."""
        p = mid + along * (r * np.sin(angle)) + normal * lift
        return (float(p[0]), float(y + r * np.cos(angle)), float(p[1]))

    dial = [point(radius, -k * np.pi / 14) for k in range(28)]
    mesh.face(dial, linear((236, 232, 214)), uv1=[plain] * 28)
    dark = linear((30, 32, 38))

    def stroke(r0: float, r1: float, angle: float, half: float):
        side = half / max(r1, 1.0)
        pts = [point(r0, angle + half / max(r0, 1.0), 0.08), point(r0, angle - half / max(r0, 1.0), 0.08),
               point(r1, angle - side, 0.08), point(r1, angle + side, 0.08)]
        mesh.face(pts, dark, uv1=[plain] * 4)

    for hour in range(12):
        stroke(radius * 0.8, radius * 0.94, hour * np.pi / 6, 0.22)
    stroke(0.4, radius * 0.52, np.radians(-55), 0.32)  # hour hand at ten
    stroke(0.4, radius * 0.76, np.radians(60), 0.24)  # minute hand at ten past


def ichibangai_gate(mesh: Mesh, gate: dict) -> None:
    """A red arch over the mouth of Ichibangai, with a blank board for the sign."""
    u = np.array((gate["ux"], gate["uz"]))
    side = np.array((-u[1], u[0]))
    centre = np.array((gate["x"], gate["z"]))
    half = gate["width"] / 2
    yaw = float(np.arctan2(-side[1], side[0]))
    red, dark, cream = linear((206, 34, 38)), linear((70, 20, 24)), linear((246, 240, 224))
    plain = uv1(PLAIN, "gate", 4.0)

    def at(s: float, depth: float, y: float):
        p = centre + side * s - u * depth
        return (float(p[0]), y, float(p[1]))

    for k in (1, -1):
        mesh.box(at(k * half, 0.0, 0.0), (0.8, 0.5, 0.8), dark, yaw, plain)
        mesh.box(at(k * half, 0.0, 0.5), (0.5, 7.1, 0.5), red, yaw, plain)
    mesh.box(at(0, 0, 5.6), (gate["width"], 0.3, 0.55), red, yaw, plain, bottom=True)
    mesh.box(at(0, 0, 5.92), (gate["width"] * 0.76, 1.28, 0.6), cream, yaw, plain, bottom=True)
    mesh.box(at(0, 0, 7.22), (gate["width"], 0.22, 0.55), red, yaw, plain, bottom=True)
    # the arch: a curved band above the board
    n = 16
    s = np.linspace(-half - 0.25, half + 0.25, n + 1)
    rise = 7.45 + 1.7 * np.sin(np.linspace(0, np.pi, n + 1))
    for i in range(n):
        for depth, flip in ((0.25, False), (-0.25, True)):
            pts = [at(s[i], depth, rise[i]), at(s[i + 1], depth, rise[i + 1]),
                   at(s[i + 1], depth, rise[i + 1] + 0.5), at(s[i], depth, rise[i] + 0.5)]
            mesh.face(pts[::-1] if flip else pts, red, uv1=[plain] * 4)
        mesh.face([at(s[i], 0.25, rise[i] + 0.5), at(s[i + 1], 0.25, rise[i + 1] + 0.5),
                   at(s[i + 1], -0.25, rise[i + 1] + 0.5), at(s[i], -0.25, rise[i] + 0.5)], red, uv1=[plain] * 4)
        mesh.face([at(s[i], -0.25, rise[i]), at(s[i + 1], -0.25, rise[i + 1]),
                   at(s[i + 1], 0.25, rise[i + 1]), at(s[i], 0.25, rise[i])], dark, uv1=[plain] * 4)
    lantern = linear((255, 214, 120))
    for i in range(1, n, 2):
        mesh.box(at((s[i] + s[i + 1]) / 2, 0, (rise[i] + rise[i + 1]) / 2 - 0.34), (0.28, 0.34, 0.28), lantern, yaw,
                 plain, bottom=True)


def torii(mesh: Mesh, spec: dict) -> None:
    """A vermilion shrine gate."""
    u = np.array((spec["ux"], spec["uz"]))
    side = np.array((-u[1], u[0]))
    centre = np.array((spec["x"], spec["z"]))
    half = spec["width"] / 2
    yaw = float(np.arctan2(-side[1], side[0]))
    red, black, plain = linear((206, 62, 40)), linear((36, 30, 30)), uv1(PLAIN, "torii", 4.0)

    def at(s: float, y: float):
        p = centre + side * s
        return (float(p[0]), y, float(p[1]))

    for k in (1, -1):
        mesh.tube(at(k * half, 0), at(k * half, 0.4), 0.34, 0.34, 8, black, plain)
        mesh.tube(at(k * half, 0.4), at(k * half * 0.96, 4.6), 0.24, 0.2, 8, red, plain)
    mesh.box(at(0, 3.6), (spec["width"] + 0.7, 0.24, 0.24), red, yaw, plain, bottom=True)
    mesh.box(at(0, 3.84), (0.3, 0.72, 0.2), red, yaw, plain)
    mesh.box(at(0, 4.56), (spec["width"] + 1.3, 0.28, 0.42), red, yaw, plain, bottom=True)
    mesh.box(at(0, 4.84), (spec["width"] + 1.6, 0.18, 0.5), black, yaw, plain, bottom=True)


def stone_gate(mesh: Mesh, spec: dict) -> None:
    """Granite gate posts, open iron leaves and low fence stubs."""
    stone, cap, iron = linear((156, 152, 144)), linear((180, 176, 168)), linear((44, 48, 50))
    plain = uv1(PLAIN, "stone_gate", 4.0)
    yaw = float(np.arctan2(spec["ux"], spec["uz"]))
    for x, z, height, size in spec["posts"]:
        mesh.box((x, 0.0, z), (size + 0.2, 0.3, size + 0.2), stone, yaw, plain)
        mesh.box((x, 0.3, z), (size, height - 0.55, size), stone, yaw, plain)
        mesh.box((x, height - 0.25, z), (size + 0.24, 0.25, size + 0.24), cap, yaw, plain, bottom=True)
    for line, height in [(line, 2.2) for line in spec["leaves"]] + [(line, 1.4) for line in spec["fences"]]:
        for a, b in zip(line[:-1], line[1:]):
            railing(mesh, a, b, 0.0, height, 0.28, 0.05, iron, plain)


def railing(mesh: Mesh, a, b, base: float, height: float, pitch: float, thick: float, color, plain) -> None:
    """Upright bars from `a` to `b` in plan, held by two rails."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    length = float(np.linalg.norm(b - a))
    for d in np.linspace(0, length, max(int(length / pitch), 1) + 1):
        x, z = a + (b - a) * d / length
        mesh.box((x, base, z), (thick, height, thick), color, 0.0, plain)
    x, z = (a + b) / 2
    yaw = float(np.arctan2(b[0] - a[0], b[1] - a[1]))
    for y in (base + height * 0.18, base + height * 0.86):
        mesh.box((x, y, z), (thick, thick * 1.4, length), color, yaw, plain, bottom=True)


def crown(mesh: Mesh, ring: list, top: float) -> None:
    """Tokyu Kabukicho Tower's spray of white fins along the roof edge."""
    white, plain = linear((236, 240, 248)), uv1(PLAIN, "crown", 4.0)
    pts = np.array(ring + ring[:1])
    dist = np.concatenate(([0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))))
    g = rng("crown")
    for d in np.arange(0.0, dist[-1], 2.2):
        x, z = np.interp(d, dist, pts[:, 0]), np.interp(d, dist, pts[:, 1])
        height = 4.0 + 7.0 * abs(np.sin(d / 9.0)) + g.uniform(-1, 1)
        mesh.tube((x, top, z), (x, top + height, z), 0.35, 0.05, 4, white, plain)


def tocho_mast(mesh: Mesh, x: float, z: float, top: float) -> None:
    """Antennae and dishes on a Metropolitan Government tower."""
    grey, plain = linear((180, 180, 184)), uv1(PLAIN, "mast", 4.0)
    mesh.tube((x, top, z), (x, top + 4, z), 3.2, 3.2, 10, grey, plain)
    mesh.tube((x, top + 4, z), (x, top + 16, z), 0.35, 0.15, 6, grey, plain)
    for k in (-1, 1):
        mesh.tube((x + k * 5, top, z), (x + k * 5, top + 3, z), 0.2, 0.2, 5, grey, plain)
        mesh.tube((x + k * 5, top + 3, z), (x + k * 5, top + 3.4, z), 1.7, 1.7, 10, linear((224, 224, 228)), plain)
