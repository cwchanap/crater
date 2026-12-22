"""Hand-modelled landmarks, built into the building chunks with the same UV and colour conventions."""
import numpy as np

from common import GLASS, OFFICE, PLAIN, ROOF, rng
from meshes import Mesh, linear

# facade style 7, "lit trim": glows in its own colour at night, TEXCOORD_0.x saying how strongly
LIT = 7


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
    """The red sign gantry over the mouth of Ichibangai: stout posts, a framed panel behind the name board (the sign
    system letters it, from world.json), bulbs round the edges and a peaked crest. Both faces are alike."""
    u = np.array((gate["ux"], gate["uz"]))
    side = np.array((-u[1], u[0]))
    centre = np.array((gate["x"], gate["z"]))
    half, board = gate["width"] / 2, gate["board"]
    plain, lit = uv1(PLAIN, "gate", 4.0), uv1(LIT, "gate", 4.0)
    red, gold, cream = linear((200, 30, 36)), linear((236, 182, 76)), linear((255, 236, 196))
    stone, warm = linear((74, 66, 66)), linear((255, 208, 128))

    def face(pts, color, gain: float = 0.0) -> None:
        """A polygon of (s along the gate, depth towards the south, height). `gain` > 0 makes it glow at night."""
        xz = [centre + side * s - u * depth for s, depth, _ in pts]
        # 1.7 is mid-panel for the plain wall pattern, so no joint falls on the gate
        mesh.face([(float(p[0]), y, float(p[1])) for p, (_, _, y) in zip(xz, pts)], color,
                  [(gain or 1.7, y) for _, _, y in pts], [lit if gain else plain] * len(pts))

    def slab(outline, depth: float, color, gain: float = 0.0) -> None:
        """A shape drawn in (s, y), counter-clockwise seen from the south, `depth` thick either way."""
        face([(s, depth, y) for s, y in outline], color, gain)
        face([(s, -depth, y) for s, y in reversed(outline)], color, gain)
        for (s0, y0), (s1, y1) in zip(outline, outline[1:] + outline[:1]):
            face([(s0, depth, y0), (s0, -depth, y0), (s1, -depth, y1), (s1, depth, y1)], color, gain)

    def rect(s0: float, s1: float, y0: float, y1: float, depth: float, color, gain: float = 0.0) -> None:
        slab([(s0, y0), (s1, y0), (s1, y1), (s0, y1)], depth, color, gain)

    def disc(s: float, y: float, r: float, depth: float, color, gain: float = 0.0) -> None:
        slab([(s + r * np.cos(t), y + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 16, endpoint=False)],
             depth, color, gain)

    def column(s: float, r0: float, r1: float, y0: float, y1: float, color, gain: float = 0.0) -> None:
        """An eight-sided post or lantern, upright at s."""
        ring = [(np.cos(t), -np.sin(t)) for t in (np.arange(8) + 0.5) * np.pi / 4]
        low = [(s + r0 * a, r0 * d, y0) for a, d in ring]
        high = [(s + r1 * a, r1 * d, y1) for a, d in ring]
        for i in range(8):
            j = (i + 1) % 8
            face([low[i], low[j], high[j], high[i]], color, gain)
        face(high, color, gain)
        face(low[::-1], color, gain)

    def bulbs(points, depth: float) -> None:
        """A six-sided stud at each (s, y), on both faces."""
        for s, y in points:
            for k in (1, -1):
                ring = [(s + 0.09 * np.cos(t), k * depth, y + 0.09 * np.sin(t)) for t in np.arange(6) * np.pi / 3]
                for i in range(6):
                    a, b = ring[i], ring[(i + 1) % 6]
                    face([a, b, (s, k * (depth + 0.07), y)][::k], warm, 3.2)

    def row(s0: float, s1: float, y: float, pitch: float = 0.4) -> list:
        return [(s, y) for s in np.linspace(s0, s1, int(round((s1 - s0) / pitch)) + 1)]

    for k in (1, -1):
        s = k * half
        rect(s - 0.5, s + 0.5, 0.0, 0.25, 0.5, stone)
        rect(s - 0.46, s + 0.46, 0.25, 0.8, 0.46, stone)
        column(s, 0.44, 0.44, 0.8, 8.5, red, 0.2)
        for y in (0.8, 2.3, 5.2, 8.5):
            column(s, 0.5, 0.5, y, y + 0.2, gold)
        # a paper lantern on each post, with a gold cap
        column(s, 0.32, 0.48, 8.7, 9.05, cream, 1.3)
        column(s, 0.48, 0.32, 9.05, 9.55, cream, 1.3)
        column(s, 0.52, 0.08, 9.55, 9.9, gold)
        # gussets under the lower beam
        inner = s - k * 0.36
        corner = [(inner, 4.3), (inner, 5.6), (inner - k * 1.5, 5.6)]
        slab(corner if k > 0 else corner[::-1], 0.14, red, 0.2)

    rect(-half, half, 5.56, 5.95, 0.3, red, 0.25)
    rect(-half, half, 5.95, 8.25, 0.24, red, 0.32)
    rect(-half, half, 8.25, 8.5, 0.36, gold, 0.25)
    # the frame behind the name board stops just short of the lettering, which hangs 0.38 m out
    frame = board["w"] / 2 + 0.22
    low, high = board["y"] - board["h"] / 2 - 0.2, board["y"] + board["h"] / 2 + 0.2
    rect(-frame, frame, low, high, 0.37, gold, 0.45)
    edge = (frame + half - 0.37) / 2
    for k in (1, -1):
        disc(k * edge, board["y"], 0.42, 0.3, gold, 0.3)
        disc(k * edge, board["y"], 0.3, 0.33, cream, 1.2)
        disc(k * edge, board["y"], 0.13, 0.36, red, 0.8)
    bulbs(row(-half + 0.55, half - 0.55, low - 0.1) + row(-half + 0.55, half - 0.55, high + 0.1), 0.24)
    bulbs([(s, y) for s in (-frame - 0.14, frame + 0.14) for y in np.linspace(low + 0.3, high - 0.3, 4)], 0.24)
    bulbs(row(-half + 0.5, half - 0.5, 5.76, 0.6), 0.3)

    # the peaked arch on top, edged with a gold band and more bulbs
    wide = half - 1.2
    s = np.linspace(-wide, wide, 21)
    rise = 8.95 + 1.45 * (1 - np.abs(s / wide) ** 1.5)
    slab([(-wide, 8.5), (wide, 8.5)] + list(zip(s[::-1], rise[::-1])), 0.2, red, 0.32)
    for i in range(20):
        slab([(s[i], rise[i] - 0.04), (s[i + 1], rise[i + 1] - 0.04), (s[i + 1], rise[i + 1] + 0.2),
              (s[i], rise[i] + 0.2)], 0.29, gold, 0.3)
    bulbs([(v, np.interp(v, s, rise) + 0.08) for v in np.linspace(-wide + 0.2, wide - 0.2, 24)], 0.29)
    disc(0.0, 9.42, 0.7, 0.25, gold, 0.4)
    disc(0.0, 9.42, 0.55, 0.28, cream, 1.2)
    disc(0.0, 9.42, 0.25, 0.31, red, 0.9)
    column(0.0, 0.1, 0.26, 10.55, 10.8, gold, 0.4)
    column(0.0, 0.26, 0.02, 10.8, 11.35, gold, 0.4)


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
