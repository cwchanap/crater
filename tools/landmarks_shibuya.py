"""The models made by hand in Shibuya, built into the building chunks with the same UV and colour conventions.

Everything is put where monuments_shibuya.py has planned it; a screen or billboard is a record of its middle (x, y, z),
the way it faces (nx, nz) and its size (w, h).
"""
import numpy as np

from common import GLASS, LIT, PLAIN, ROOF, SCREEN, SHOP, rng
from drawing import PLAIN_U
from handmade import STAND_OFF
from landmarks import uv1
from meshes import Mesh, linear
from relief import wall_runs

# the frame round a screen (m)
FRAME = 0.35
# metres between the upright fins of a tower, their width and depth
FIN_EVERY, FIN_WIDTH, FIN_DEPTH = 3.4, 0.4, 0.7

DARK, METAL = (34, 36, 42), (150, 154, 160)


def face(mesh: Mesh, pts: list, out, rgb, style: int = PLAIN, glow: float = 0.0, key: str = "") -> None:
    """A polygon turned so that it looks towards `out`. With `glow` it is lit trim of that strength."""
    pts = [tuple(float(v) for v in p) for p in pts]
    a = np.asarray(pts)
    if np.cross(a - a[0], np.roll(a, -1, axis=0) - a[0]).sum(axis=0) @ np.asarray(out, float) < 0:
        pts.reverse()
    uv0 = [(glow or PLAIN_U, p[1]) for p in pts]
    mesh.face(pts, linear(rgb), uv0, [uv1(LIT if glow else style, key, 4.0)] * len(pts))


def lit(mesh: Mesh, strength: float, draw, *args, **kwargs) -> None:
    """Calls a drawing method of the mesh with the lit style and gives what it adds its glow strength, in uv0.x."""
    start = len(mesh.uv0)
    draw(*args, uv1=uv1(LIT, "lamp", 4.0), **kwargs)
    mesh.uv0[start:] = [(strength, v) for _, v in mesh.uv0[start:]]


class Front:
    """An upright plane to build on: `s` runs along it to the right of someone facing it, `out` towards them."""

    def __init__(self, a, b):
        self.a = np.asarray(a, float)
        d = np.asarray(b, float) - self.a
        self.length = float(np.linalg.norm(d))
        self.u = d / self.length
        self.n = np.array((-self.u[1], self.u[0]))

    @classmethod
    def of(cls, record: dict) -> "Front":
        """The plane of a screen or billboard, `s` running from its left edge."""
        middle, u = np.array((record["x"], record["z"])), np.array((record["nz"], -record["nx"]))
        return cls(middle - u * record["w"] / 2, middle + u * record["w"] / 2)

    def at(self, s: float, y: float, out: float = 0.0) -> tuple[float, float, float]:
        x, z = self.a + self.u * s + self.n * out
        return (float(x), float(y), float(z))

    def quad(self, mesh: Mesh, s0, s1, y0, y1, out: float, rgb, back: bool = False, **paint) -> None:
        """An upright rectangle, seen from the front, or from behind if it is the `back` of something."""
        pts = [self.at(s0, y0, out), self.at(s1, y0, out), self.at(s1, y1, out), self.at(s0, y1, out)]
        k = -1.0 if back else 1.0
        face(mesh, pts, (k * self.n[0], 0.0, k * self.n[1]), rgb, **paint)

    def shape(self, mesh: Mesh, outline: list, out: float, rgb, **paint) -> None:
        """A flat figure given as (s, y) points."""
        face(mesh, [self.at(s, y, out) for s, y in outline], (self.n[0], 0.0, self.n[1]), rgb, **paint)

    def box(self, mesh: Mesh, s0, s1, y0, y1, out0: float, out1: float, rgb, **paint) -> None:
        """A block from `out0` to `out1`, without its back."""
        self.quad(mesh, s0, s1, y0, y1, out1, rgb, **paint)
        along, away = np.array((self.u[0], 0.0, self.u[1])), np.array((0.0, 1.0, 0.0))
        for s, k in ((s0, -1), (s1, 1)):
            pts = [self.at(s, y0, out0), self.at(s, y0, out1), self.at(s, y1, out1), self.at(s, y1, out0)]
            face(mesh, pts, along * k, rgb, **paint)
        for y, k in ((y0, -1), (y1, 1)):
            pts = [self.at(s0, y, out0), self.at(s1, y, out0), self.at(s1, y, out1), self.at(s0, y, out1)]
            face(mesh, pts, away * k, rgb, **paint)


def shell(mesh: Mesh, ring: list, y0: float, y1: float, rgb, style: int, key: str, floor: float = 4.0) -> None:
    """Walls of a ring in one facade style."""
    paint = uv1(style, key, floor)
    for a, b, u0, u1 in wall_runs(ring):
        mesh.face([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], linear(rgb),
                  [(u0, y0), (u1, y0), (u1, y1), (u0, y1)], [paint] * 4)


def roof(mesh: Mesh, ring: list, y: float, rgb, key: str = "") -> None:
    mesh.flat([ring], y, linear(rgb), uv1(ROOF, key, 4.0))


def edges(ring: list) -> list[Front]:
    return [Front(a, b) for a, b in zip(ring, ring[1:] + ring[:1])]


def parapet(mesh: Mesh, ring: list, y: float, height: float, rgb) -> None:
    for edge in edges(ring):
        edge.box(mesh, 0.0, edge.length, y, y + height, -0.3, 0.0, rgb)
        edge.quad(mesh, 0.0, edge.length, y, y + height, -0.3, rgb, back=True)


def screen(mesh: Mesh, record: dict, key: str) -> None:
    """A big screen in its frame, which reaches back to the wall."""
    front = Front.of(record)
    w, y0, y1 = record["w"], record["y"] - record["h"] / 2, record["y"] + record["h"] / 2
    pts = [front.at(0, y0), front.at(w, y0), front.at(w, y1), front.at(0, y1)]
    mesh.face(pts, linear((20, 20, 24)), [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)],
              [uv1(SCREEN, key, w / record["h"])] * 4)
    for s0, s1, b0, b1 in ((-FRAME, 0, y0 - FRAME, y1 + FRAME), (w, w + FRAME, y0 - FRAME, y1 + FRAME),
                           (0, w, y0 - FRAME, y0), (0, w, y1, y1 + FRAME)):
        front.box(mesh, s0, s1, b0, b1, -STAND_OFF, 0.1, DARK)


AD_GROUNDS = [(206, 30, 40), (236, 130, 20), (244, 196, 30), (24, 140, 90), (20, 130, 190), (40, 60, 160),
              (220, 50, 120), (232, 228, 214)]


def _disc(s: float, y: float, r: float, sides: int = 17) -> list:
    return [(s + r * np.cos(t), y + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, sides, endpoint=False)]


def _block(s0: float, s1: float, y0: float, y1: float) -> list:
    return [(s0, y0), (s1, y0), (s1, y1), (s0, y1)]


def billboard(mesh: Mesh, record: dict, key: str, glow: float = 0.42) -> None:
    """A backlit poster that does not move: a ground, a big figure and two lines of blocks standing for words."""
    front, g = Front.of(record), rng("billboard", key)
    w, h, y0 = record["w"], record["h"], record["y"] - record["h"] / 2
    ground, second = g.sample(AD_GROUNDS, 2)
    ink = (34, 30, 40) if sum(ground) > 480 else (244, 240, 230)
    front.box(mesh, -0.25, w + 0.25, y0 - 0.25, y0 + h + 0.25, -0.3, 0.0, DARK)
    front.quad(mesh, 0, w, y0, y0 + h, 0.03, ground, glow=glow)
    size = min(w, h) * g.uniform(0.24, 0.33)
    s, y = w * g.uniform(0.38, 0.62), y0 + h * g.uniform(0.54, 0.62)

    def draw(outline: list, out: float, rgb, strength: float = glow) -> None:
        front.shape(mesh, outline, out, rgb, glow=strength)

    look = g.randrange(3)
    if look == 0:
        # head and shoulders in front of a disc
        draw(_disc(s, y, size), 0.06, second)
        draw(_disc(s, y + size * 0.12, size * 0.38, 11), 0.09, ink, glow * 0.7)
        draw([(s - size * 0.75, y - size * 0.95), (s + size * 0.75, y - size * 0.95),
              (s + size * 0.45, y - size * 0.34), (s - size * 0.45, y - size * 0.34)], 0.09, ink, glow * 0.7)
    elif look == 1:
        # a bottle with its label, on a slanting band
        draw([(0, y - size), (w, y + size * 0.1), (w, y + size * 0.8), (0, y - size * 0.3)], 0.05, second)
        draw(_block(s - size * 0.4, s + size * 0.4, y - size, y + size * 0.45), 0.08, ink, glow * 0.8)
        draw(_block(s - size * 0.14, s + size * 0.14, y + size * 0.45, y + size * 0.95), 0.08, ink, glow * 0.8)
        draw(_block(s - size * 0.4, s + size * 0.4, y - size * 0.5, y + size * 0.02), 0.11, second)
    else:
        # rings within rings
        for k, rgb in enumerate((second, ink, second, ground)):
            draw(_disc(s, y, size * (1.15 - 0.27 * k)), 0.05 + 0.02 * k, rgb)
    for row, (height, share) in enumerate(((0.085, 0.72), (0.045, 0.5))):
        x, base = w * (1 - share) / 2, y0 + h * (0.14 - 0.085 * row)
        while x < w * (1 + share) / 2:
            step = g.uniform(0.6, 1.4) * h * height
            draw(_block(x, x + step, base, base + h * height * 0.8), 0.07, ink)
            x += step + h * height * 0.3


def q_front(mesh: Mesh, spec: dict) -> None:
    """The glass block at the north-west corner: a cafe full of people under the giant screen on its cut corner."""
    ring, top, key = spec["ring"], spec["height"], "qfront"
    glass = (92, 106, 126)
    shell(mesh, ring, 0.0, top, glass, GLASS, key)
    roof(mesh, ring, top, (100, 102, 106), key)
    parapet(mesh, ring, top, 1.2, (70, 74, 84))
    for edge in edges(ring):
        edge.box(mesh, 0.0, edge.length, top - 2.0, top - 1.6, 0.0, 0.25, (210, 225, 245), glow=0.7)
    front = Front(*spec["front"])
    wide = front.length
    # the cafe on the second floor: a warm room behind tall panes, with people at its window counter
    front.quad(mesh, 0.5, wide - 0.5, 4.6, 8.2, 0.05, (255, 196, 128), glow=0.42)
    g = rng("cafe")
    for s in np.arange(1.2, wide - 1.0, 1.05):
        if g.random() < 0.25:
            continue
        x = s + g.uniform(-0.2, 0.2)
        sit = g.uniform(-0.1, 0.15)
        front.shape(mesh, [(x - 0.3, 5.5), (x + 0.3, 5.5), (x + 0.22, 6.25 + sit), (x - 0.22, 6.25 + sit)], 0.08,
                    (40, 26, 22))
        front.shape(mesh, [(x + 0.15 * np.cos(t), 6.48 + sit + 0.17 * np.sin(t))
                           for t in np.linspace(0, 2 * np.pi, 9)[:-1]], 0.09, (34, 22, 20))
    front.box(mesh, 0.5, wide - 0.5, 5.3, 5.5, 0.05, 0.16, (70, 44, 30))
    for s in np.linspace(0.5, wide - 0.5, 12):
        front.box(mesh, s - 0.05, s + 0.05, 4.6, 8.2, 0.0, 0.17, DARK)
    for y0, y1 in ((4.2, 4.6), (8.2, 8.55)):
        front.box(mesh, 0.0, wide, y0, y1, 0.0, 0.2, METAL)
    front.box(mesh, 2.0, wide - 2.0, 3.85, 4.2, 0.0, 1.1, DARK)
    front.box(mesh, 2.0, wide - 2.0, 3.92, 4.12, 1.1, 1.14, (255, 236, 200), glow=1.1)
    for n, record in enumerate(spec["screens"]):
        screen(mesh, record, f"{key}-{n}")


def screen_block(mesh: Mesh, spec: dict) -> None:
    """A building on the crossing: shops below, its own walls above, screens and posters all over it."""
    ring, key = spec["ring"], spec["key"]
    base = 0.0
    for top, style, rgb, floor in spec["bands"]:
        shell(mesh, ring, base, top, rgb, style, key, floor)
        base = top
    top = base
    roof(mesh, ring, top, (108, 106, 102), key)
    trim = [min(c + 16, 240) for c in spec["bands"][-1][2]]
    parapet(mesh, ring, top, 1.1, trim)
    for edge in edges(ring):
        if edge.length < 5.0:
            continue
        # a canopy over the shopfronts, its edge lit, and a ledge under the roof
        edge.box(mesh, 0.0, edge.length, 4.15, 4.4, 0.0, 0.7, DARK)
        edge.box(mesh, 0.0, edge.length, 4.2, 4.34, 0.7, 0.74, (255, 228, 190), glow=0.8)
        edge.box(mesh, 0.0, edge.length, top - 0.5, top - 0.15, 0.0, 0.3, trim)
    for n, record in enumerate(spec["screens"]):
        screen(mesh, record, f"{key}-{n}")
    for n, record in enumerate(spec["posters"]):
        billboard(mesh, record, f"{key}-{n}")
        if record["y"] - record["h"] / 2 > top:
            # a poster standing on the roof has its steelwork behind it
            front = Front.of(record)
            for s in np.linspace(0.4, record["w"] - 0.4, 4):
                front.box(mesh, s - 0.1, s + 0.1, top, record["y"], -0.9, -0.3, METAL)
    g = rng("block-roof", key)
    centre = np.mean(ring, axis=0)
    for _ in range(3):
        x, z = centre + (g.uniform(-4, 4), g.uniform(-4, 4))
        mesh.box((float(x), top, float(z)), (g.uniform(1.6, 3.5), g.uniform(1.0, 2.2), g.uniform(1.4, 2.8)),
                 linear((170, 170, 164)), uv1=uv1(PLAIN, key, 4.0))


# ---- Shibuya 109

# block letters on a grid six units high: how wide each is, and its strokes as quads (anticlockwise from bottom left)
def _bar(x0, y0, x1, y1) -> list:
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


GLYPHS = {
    "S": (4, [_bar(0, 4.8, 4, 6), _bar(0, 3.6, 1.2, 4.8), _bar(0, 2.4, 4, 3.6), _bar(2.8, 1.2, 4, 2.4),
              _bar(0, 0, 4, 1.2)]),
    "H": (4, [_bar(0, 0, 1.2, 6), _bar(2.8, 0, 4, 6), _bar(1.2, 2.4, 2.8, 3.6)]),
    "I": (1.3, [_bar(0, 0, 1.3, 6)]),
    "B": (4, [_bar(0, 0, 1.2, 6), _bar(1.2, 4.8, 3.3, 6), _bar(1.2, 2.5, 3.3, 3.6), _bar(1.2, 0, 3.3, 1.2),
              _bar(2.7, 3.6, 3.8, 4.8), _bar(2.8, 1.2, 4, 2.5)]),
    "U": (4, [_bar(0, 1.2, 1.2, 6), _bar(2.8, 1.2, 4, 6), _bar(0.4, 0, 3.6, 1.2)]),
    "Y": (4, [[(1.4, 2.8), (2.6, 2.8), (1.3, 6), (0, 6)], [(1.4, 2.8), (2.6, 2.8), (4, 6), (2.7, 6)],
              _bar(1.4, 0, 2.6, 2.8)]),
    "A": (4.4, [[(0, 0), (1.25, 0), (2.8, 6), (1.6, 6)], [(3.15, 0), (4.4, 0), (2.8, 6), (1.6, 6)],
                _bar(1.1, 1.4, 3.3, 2.5)]),
    "1": (2.6, [_bar(1.2, 0, 2.6, 6), [(0, 3.9), (1.2, 4.6), (1.2, 6), (0, 5.1)]]),
    "0": (4, [_bar(0, 1.1, 1.3, 4.9), _bar(2.7, 1.1, 4, 4.9), _bar(0.5, 4.7, 3.5, 6), _bar(0.5, 0, 3.5, 1.3)]),
    "9": (4, [_bar(0.5, 4.8, 3.5, 6), _bar(0, 3.2, 1.3, 4.9), _bar(2.7, 1.1, 4, 4.9), _bar(0.5, 2.3, 2.7, 3.5),
              _bar(0.3, 0, 3.5, 1.2)]),
}


def _round(tower: dict, r: float, angle: float, y: float) -> tuple[float, float, float]:
    return (tower["x"] + r * np.cos(angle), y, tower["z"] + r * np.sin(angle))


def lettering(mesh: Mesh, tower: dict, text: str, y: float, height: float, gap: float, rgb, glow: float) -> None:
    """Raised block letters wrapped round the front of the tower, centred on the way it faces."""
    unit = height / 6.0
    radius = tower["r"] + 0.2
    total = sum(GLYPHS[c][0] * unit for c in text) + gap * (len(text) - 1)
    x = -total / 2

    def point(u: float, v: float, r: float):
        # reading from left to right goes clockwise round the tower as seen from above with north up
        return _round(tower, r, tower["angle"] - u / radius, v)

    for c in text:
        width, strokes = GLYPHS[c]
        for stroke in strokes:
            p = [(x + sx * unit, y + sy * unit) for sx, sy in stroke]
            steps = int(np.ceil(max(abs(p[1][0] - p[0][0]), abs(p[2][0] - p[3][0])) / 0.45))
            for i in range(steps):
                t0, t1 = i / steps, (i + 1) / steps
                low = [tuple(np.add(p[0], np.subtract(p[1], p[0]) * t)) for t in (t0, t1)]
                high = [tuple(np.add(p[3], np.subtract(p[2], p[3]) * t)) for t in (t0, t1)]
                corners = [low[0], low[1], high[1], high[0]]
                middle = np.mean(corners, axis=0)
                out = np.subtract(point(middle[0], middle[1], radius + 1), point(middle[0], middle[1], radius))
                face(mesh, [point(u, v, radius) for u, v in corners], out, rgb, glow=glow)
                # the sides of the letter, back to the wall
                sides = [(low[0], low[1]), (high[0], high[1])]
                sides += [(low[0], high[0])] * (i == 0) + [(low[1], high[1])] * (i == steps - 1)
                for a, b in sides:
                    edge = np.add(a, b) / 2 - middle
                    # towards the side of the letter the edge is on
                    away = np.subtract(point(middle[0] + edge[0], middle[1] + edge[1], radius),
                                       point(middle[0], middle[1], radius))
                    face(mesh, [point(*a, radius), point(*b, radius), point(*b, tower["r"]), point(*a, tower["r"])],
                         away, (120, 16, 44))
        x += width * unit + gap


def curved_screen(mesh: Mesh, tower: dict, y0: float, y1: float, half: float, key: str) -> None:
    """A screen bent round the front of the tower, `half` radians to either side."""
    r, steps = tower["r"] + STAND_OFF, 10
    paint = uv1(SCREEN, key, 2 * half * r / (y1 - y0))
    angles = tower["angle"] + half * np.linspace(1, -1, steps + 1)
    for i, (a, b) in enumerate(zip(angles[:-1], angles[1:])):
        pts = [_round(tower, r, a, y0), _round(tower, r, b, y0), _round(tower, r, b, y1), _round(tower, r, a, y1)]
        u0, u1 = i / steps, (i + 1) / steps
        mesh.face(pts, linear((20, 20, 24)), [(u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0)], [paint] * 4)
        # the rails of the frame above and below
        out = (np.cos((a + b) / 2), 0.0, np.sin((a + b) / 2))
        for lo, hi in ((y0 - FRAME, y0), (y1, y1 + FRAME)):
            face(mesh, [_round(tower, r + 0.1, a, lo), _round(tower, r + 0.1, b, lo), _round(tower, r + 0.1, b, hi),
                        _round(tower, r + 0.1, a, hi)], out, DARK)
            for y, k in ((lo, -1), (hi, 1)):
                face(mesh, [_round(tower, tower["r"], a, y), _round(tower, tower["r"], b, y),
                            _round(tower, r + 0.1, b, y), _round(tower, r + 0.1, a, y)], (0, k, 0), DARK)
    for side, a in ((1, angles[0]), (-1, angles[-1])):
        b = a + side * FRAME / r
        out = (np.cos(a), 0.0, np.sin(a))
        face(mesh, [_round(tower, r + 0.1, a, y0 - FRAME), _round(tower, r + 0.1, b, y0 - FRAME),
                    _round(tower, r + 0.1, b, y1 + FRAME), _round(tower, r + 0.1, a, y1 + FRAME)], out, DARK)
        tangent = (-side * np.sin(b), 0.0, side * np.cos(b))
        face(mesh, [_round(tower, tower["r"], b, y0 - FRAME), _round(tower, r + 0.1, b, y0 - FRAME),
                    _round(tower, r + 0.1, b, y1 + FRAME), _round(tower, tower["r"], b, y1 + FRAME)], tangent, DARK)


def ring_band(mesh: Mesh, tower: dict, r: float, y0: float, y1: float, rgb, sides: int = 32, **paint) -> None:
    """A collar round the tower, standing out to the radius r."""
    angles = -np.linspace(0, 2 * np.pi, sides + 1)
    for a, b in zip(angles[:-1], angles[1:]):
        out = (np.cos((a + b) / 2), 0.0, np.sin((a + b) / 2))
        face(mesh, [_round(tower, r, a, y0), _round(tower, r, b, y0), _round(tower, r, b, y1), _round(tower, r, a, y1)],
             out, rgb, **paint)
        # a mere joint line needs no top or bottom
        for y, k in ((y0, -1), (y1, 1)) if r - tower["r"] > 0.05 else ():
            face(mesh, [_round(tower, tower["r"], a, y), _round(tower, tower["r"], b, y), _round(tower, r, b, y),
                        _round(tower, r, a, y)], (0, k, 0), rgb)


def shibuya109(mesh: Mesh, spec: dict) -> None:
    """The silver cylinder at the fork with its name and a screen, and the lower body behind it."""
    tower, body, height, key = spec["tower"], spec["body"], spec["height"], "shibuya109"
    silver, panel = (208, 212, 220), (214, 214, 216)
    r = tower["r"]
    round_ring = [(tower["x"] + r * np.cos(a), tower["z"] + r * np.sin(a))
                  for a in -np.linspace(0, 2 * np.pi, 32, endpoint=False)]
    round_ring = [(round(float(x), 3), round(float(z), 3)) for x, z in round_ring]
    shell(mesh, round_ring, 0.0, 4.4, silver, GLASS, key)
    # lit trim, so that the silver stands out against the night; its panel joints are modelled
    for edge in edges(round_ring):
        edge.quad(mesh, 0.0, edge.length, 4.4, tower["height"], 0.0, silver, glow=0.13)
    joint = (150, 156, 170)
    for y in np.arange(7.4, tower["height"] - 1.0, 3.0):
        ring_band(mesh, tower, r + 0.03, y, y + 0.07, joint)
    for i, edge in enumerate(edges(round_ring)):
        if i % 2 == 0:
            edge.quad(mesh, 0.0, 0.07, 4.4, tower["height"], 0.02, joint)
    roof(mesh, round_ring, tower["height"], (120, 122, 128), key)
    ring_band(mesh, tower, r + 0.7, 4.4, 4.75, DARK)
    ring_band(mesh, tower, r + 0.72, 4.5, 4.65, (255, 120, 170), glow=1.0)
    ring_band(mesh, tower, r + 0.2, tower["height"] - 0.9, tower["height"], (170, 174, 184))
    ring_band(mesh, tower, r + 0.22, tower["height"] - 0.55, tower["height"] - 0.35, (255, 240, 250), glow=0.8)
    curved_screen(mesh, tower, 16.2, 25.8, spec["screen_half"], f"{key}-tower")
    crimson = (214, 18, 78)
    lettering(mesh, tower, "SHIBUYA", 37.3, 1.9, 0.24, crimson, 1.25)
    lettering(mesh, tower, "109", 30.2, 5.6, 0.55, crimson, 1.25)

    shell(mesh, body, 0.0, 4.4, panel, GLASS, f"{key}-body")
    shell(mesh, body, 4.4, height, panel, PLAIN, f"{key}-body")
    roof(mesh, body, height, (128, 128, 130), key)
    parapet(mesh, body, height, 1.2, (196, 198, 204))
    for edge in edges(body):
        if edge.length < 3.0:
            continue
        edge.box(mesh, 0.0, edge.length, 4.4, 4.75, 0.0, 0.6, DARK)
        edge.box(mesh, 0.0, edge.length, 4.5, 4.65, 0.6, 0.64, (255, 120, 170), glow=1.0)
        # strips of windows high up
        for y in (27.6, 31.0):
            edge.box(mesh, 0.3, edge.length - 0.3, y - 0.12, y, 0.0, 0.14, METAL)
            edge.quad(mesh, 0.3, edge.length - 0.3, y, y + 1.1, 0.05, (170, 196, 228), glow=0.3)
            for s in np.arange(0.3, edge.length - 0.2, 1.8):
                edge.box(mesh, s, s + 0.14, y, y + 1.1, 0.0, 0.12, METAL)
    for n, record in enumerate(spec["posters"]):
        billboard(mesh, record, f"{key}-poster-{n}", 0.5)
    mesh.box((spec["plant"][0], height, spec["plant"][1]), (7.0, 2.8, 5.0), linear((172, 174, 178)), spec["yaw"],
             uv1(PLAIN, key, 4.0))


# ---- Hachiko

BRONZE, BRONZE_DARK, BRONZE_WORN = (94, 80, 58), (28, 24, 18), (128, 108, 74)


class Figure:
    """Rounded lumps in the frame of a statue: x to its right, y up from `base`, z ahead of it."""

    def __init__(self, mesh: Mesh, x: float, z: float, base: float, facing, glow: float = 0.0):
        self.mesh, self.glow = mesh, glow
        self.origin = np.array((x, base, z))
        ahead = np.array((facing[0], 0.0, facing[1]))
        self.axes = np.array((np.cross(ahead, (0.0, 1.0, 0.0)), (0.0, 1.0, 0.0), ahead))

    def place(self, p) -> np.ndarray:
        return self.origin + np.asarray(p, float) @ self.axes

    def skin(self, rows: list, rgb) -> None:
        """Quads between rings of local points with equally many corners, facing away from the middle between them."""
        for low, high in zip(rows[:-1], rows[1:]):
            middle = self.place(np.mean(np.concatenate((low, high)), axis=0))
            n = len(low)
            for i in range(n):
                quad = [self.place(p) for p in (low[i], low[(i + 1) % n], high[(i + 1) % n], high[i])]
                quad = [p for j, p in enumerate(quad) if np.linalg.norm(p - quad[j - 1]) > 1e-4]
                if len(quad) > 2:
                    face(self.mesh, quad, np.mean(quad, axis=0) - middle, rgb, glow=self.glow)

    def ball(self, centre, radii, rgb, rows: int = 4, sides: int = 7) -> None:
        centre, radii = np.asarray(centre, float), np.asarray(radii, float)
        rings = []
        for phi in np.linspace(-np.pi / 2, np.pi / 2, rows + 1):
            turn = np.linspace(0, 2 * np.pi, sides, endpoint=False)
            rings.append(centre + radii * np.column_stack((np.cos(phi) * np.cos(turn), np.full(sides, np.sin(phi)),
                                                           np.cos(phi) * np.sin(turn))))
        self.skin(rings, rgb)

    def limb(self, path: list, rgb, sides: int = 6) -> None:
        """A tube along points of the statue's middle plane or near it: (point, half width, half depth)."""
        points = [np.asarray(p, float) for p, _, _ in path]
        rings = []
        for i, (_, wide, deep) in enumerate(path):
            along = points[min(i + 1, len(path) - 1)] - points[max(i - 1, 0)]
            along /= np.linalg.norm(along)
            side = np.array((1.0, 0.0, 0.0))
            side = side - along * (side @ along)
            side /= np.linalg.norm(side)
            over = np.cross(along, side)
            turn = np.linspace(0, 2 * np.pi, sides, endpoint=False)
            rings.append(points[i] + np.outer(np.cos(turn) * wide, side) + np.outer(np.sin(turn) * deep, over))
        self.skin(rings, rgb)
        for ring, out in ((rings[0], points[0] - points[1]), (rings[-1], points[-1] - points[-2])):
            face(self.mesh, [self.place(p) for p in ring], out @ self.axes, rgb, glow=self.glow)

    def spike(self, base: list, tip, rgb) -> None:
        """A pointed thing: a ring of points drawn out to one tip."""
        middle = self.place(np.mean(base + [tip], axis=0))
        for a, b in zip(base, base[1:] + base[:1]):
            tri = [self.place(a), self.place(b), self.place(tip)]
            face(self.mesh, tri, np.mean(tri, axis=0) - middle, rgb, glow=self.glow)


def akita(mesh: Mesh, x: float, z: float, base: float, facing, glow: float) -> None:
    """The dog, sitting: deep chest, thick ruff, broad head, the left ear bent over and the tail curled on its back."""
    dog = Figure(mesh, x, z, base, facing, glow)
    # back, from the rump up to the shoulders and the thick neck
    dog.limb([((0, 0.15, -0.23), 0.12, 0.1), ((0, 0.2, -0.17), 0.19, 0.17), ((0, 0.33, -0.05), 0.17, 0.17),
              ((0, 0.46, 0.05), 0.2, 0.19), ((0, 0.6, 0.11), 0.162, 0.158), ((0, 0.71, 0.14), 0.125, 0.12)], BRONZE, 8)
    dog.ball((0, 0.44, 0.11), (0.175, 0.19, 0.125), BRONZE_WORN)
    for side in (-1, 1):
        # haunch folded under, its foot forward on the stone
        dog.ball((side * 0.14, 0.17, -0.12), (0.095, 0.17, 0.2), BRONZE)
        dog.limb([((side * 0.18, 0.05, -0.13), 0.05, 0.05), ((side * 0.195, 0.035, 0.11), 0.05, 0.035)], BRONZE, 5)
        # straight foreleg and paw
        dog.limb([((side * 0.115, 0.44, 0.09), 0.075, 0.085), ((side * 0.11, 0.24, 0.165), 0.055, 0.058),
                  ((side * 0.11, 0.04, 0.175), 0.047, 0.05)], BRONZE)
        dog.ball((side * 0.11, 0.038, 0.212), (0.064, 0.04, 0.082), BRONZE_WORN, 3, 6)
        # full cheeks, small eyes under a heavy brow
        dog.ball((side * 0.072, 0.742, 0.19), (0.092, 0.074, 0.085), BRONZE, 4, 7)
        dog.ball((side * 0.062, 0.806, 0.283), (0.019, 0.015, 0.013), BRONZE_DARK, 2, 5)
    dog.ball((0, 0.792, 0.178), (0.147, 0.115, 0.122), BRONZE, 5, 8)
    dog.limb([((0, 0.752, 0.245), 0.087, 0.062), ((0, 0.742, 0.32), 0.058, 0.046), ((0, 0.74, 0.372), 0.042, 0.032)],
             BRONZE_WORN)
    dog.ball((0, 0.757, 0.38), (0.031, 0.025, 0.022), BRONZE_DARK, 3, 6)
    # his right ear stands, the left one (at negative x) flops forward
    dog.spike([(0.15, 0.845, 0.14), (0.045, 0.895, 0.14), (0.085, 0.865, 0.2)], (0.125, 1.015, 0.13), BRONZE)
    dog.spike([(-0.045, 0.895, 0.14), (-0.15, 0.845, 0.14), (-0.085, 0.865, 0.2)], (-0.12, 0.945, 0.13), BRONZE)
    dog.spike([(-0.075, 0.935, 0.125), (-0.15, 0.9, 0.125), (-0.12, 0.945, 0.11)], (-0.175, 0.845, 0.26), BRONZE_WORN)
    # the tail comes up from the rump and curls over onto one side of the back
    dog.limb([((0, 0.17, -0.29), 0.06, 0.06), ((0.0, 0.33, -0.33), 0.078, 0.078), ((0.04, 0.47, -0.25), 0.075, 0.075),
              ((0.1, 0.49, -0.14), 0.064, 0.064), ((0.16, 0.41, -0.11), 0.048, 0.048),
              ((0.18, 0.35, -0.16), 0.02, 0.02)], BRONZE_WORN)


def hachiko(mesh: Mesh, spec: dict) -> None:
    """The dog on its stone, in a round planter with a low rail and two lamps turned on it."""
    x, z, facing = spec["x"], spec["z"], spec["facing"]
    radius = spec["radius"]
    stone, kerb, plain = (160, 154, 142), (138, 134, 126), uv1(PLAIN, "hachiko", 4.0)
    yaw = float(np.arctan2(facing[0], facing[1]))
    ring = [(round(float(x + radius * np.cos(a)), 3), round(float(z + radius * np.sin(a)), 3))
            for a in -np.linspace(0, 2 * np.pi, 20, endpoint=False)]
    for edge in edges(ring):
        edge.box(mesh, 0.0, edge.length, 0.0, 0.34, -0.28, 0.0, kerb)
        edge.quad(mesh, 0.0, edge.length, 0.0, 0.34, -0.28, kerb, back=True)
        # the rail on the kerb
        edge.box(mesh, 0.0, 0.05, 0.34, 0.82, -0.17, -0.11, DARK)
        edge.box(mesh, 0.0, edge.length, 0.77, 0.83, -0.17, -0.11, DARK)
    roof(mesh, ring, 0.24, (66, 52, 40), "hachiko")
    g = rng("hachiko-shrubs")
    for i in range(11):
        a = i * 2 * np.pi / 11 + g.uniform(-0.2, 0.2)
        d = g.uniform(1.0, radius - 0.55)
        green = g.choice([(62, 104, 52), (76, 116, 56), (52, 90, 50)])
        Figure(mesh, x + d * np.cos(a), z + d * np.sin(a), 0.24, facing).ball(
            (0, 0.08, 0), (g.uniform(0.2, 0.32), g.uniform(0.14, 0.24), g.uniform(0.2, 0.32)), green, 3, 6)
    for y0, y1, size, rgb in ((0.24, 0.5, 1.12, kerb), (0.5, 1.58, 0.86, stone), (1.58, 1.74, 1.02, kerb)):
        lit(mesh, 0.18, mesh.box, (x, y0, z), (size * 0.92, y1 - y0, size), linear(rgb), yaw=yaw, bottom=True)
    # the bronze plaque on the face of the stone
    ahead = np.array(facing)
    side = np.array((-ahead[1], ahead[0]))
    plaque = Front(np.array((x, z)) + ahead * 0.44 + side * 0.27, np.array((x, z)) + ahead * 0.44 - side * 0.27)
    plaque.box(mesh, 0.0, plaque.length, 0.98, 1.38, -0.02, 0.02, (88, 72, 48))
    for y in (1.27, 1.18, 1.09):
        plaque.quad(mesh, 0.09, plaque.length - 0.09, y, y + 0.035, 0.025, BRONZE_WORN)
    # floodlit at night by the lamps before him
    akita(mesh, x - ahead[0] * 0.02, z - ahead[1] * 0.02, 1.74, facing, 0.95)
    for k in (-1, 1):
        lamp = np.array((x, z)) + ahead * (radius - 0.42) + side * k * 0.55
        mesh.box((lamp[0], 0.24, lamp[1]), (0.2, 0.18, 0.2), linear(DARK), yaw, plain)
        lit(mesh, 2.0, mesh.box, (lamp[0], 0.42, lamp[1]), (0.14, 0.03, 0.14), linear((255, 226, 170)), yaw=yaw)


# ---- Miyashita Park

def _rail(mesh: Mesh, edge: Front, y: float, rgb) -> None:
    """A balustrade along a slab's edge: a low pane, a handrail and posts."""
    edge.quad(mesh, 0.0, edge.length, y + 1.02, y + 1.12, -0.02, rgb)
    face(mesh, [edge.at(0.0, y + 1.12, -0.12), edge.at(edge.length, y + 1.12, -0.12),
                edge.at(edge.length, y + 1.12, -0.02), edge.at(0.0, y + 1.12, -0.02)], (0, 1, 0), rgb)
    edge.quad(mesh, 0.0, edge.length, y + 0.12, y + 0.5, -0.05, (150, 172, 170))
    for s in np.linspace(0.05, edge.length - 0.13, max(int(edge.length / 6.0), 1) + 1):
        edge.quad(mesh, s, s + 0.08, y, y + 1.05, -0.03, rgb)


def miyashita(mesh: Mesh, spec: dict) -> None:
    """Three floors of shops behind open walkways, and on the roof a park under a long row of arches."""
    ring, inner, key = spec["ring"], spec["inner"], "miyashita"
    top, floor = spec["height"], spec["floor"]
    white, frame = (222, 226, 222), (214, 236, 220)
    plain = uv1(PLAIN, key, 4.0)
    shell(mesh, ring, 0.0, floor - 0.4, (206, 202, 192), GLASS, key)
    # the floors above stand back behind their walkways, each two floors of shop windows high
    shell(mesh, inner, floor, top - 0.4, (196, 190, 180), SHOP, f"{key}-up", 3.6)
    for y in (floor, 2 * floor, top):
        under = y - 0.4
        if y < top:
            mesh.flat([ring, inner[::-1]], y, linear((150, 146, 138)), plain)
        mesh.flat([ring, inner[::-1]] if y < top else [ring], under, linear((196, 194, 188)), plain, down=True)
        for edge in edges(ring):
            edge.quad(mesh, 0.0, edge.length, under, y, 0.0, white)
            # a line of light along each walkway
            edge.quad(mesh, 0.0, edge.length, under + 0.1, under + 0.2, 0.03, (255, 236, 205), glow=0.9)
            _rail(mesh, edge, y, white)
    for x, z in spec["posts"]:
        mesh.box((x, 0.0, z), (0.3, top - 0.4, 0.3), linear(white), 0.0, plain)
    roof(mesh, ring, top, (100, 138, 68), key)
    ribs = [(np.array(r[:2]), np.array(r[2:])) for r in spec["ribs"]]
    middles = [(a + b) / 2 for a, b in ribs]
    g = rng(key)
    # a winding path along the roof, with planters, trees and low lamps beside it
    for i, (a, b) in enumerate(zip(middles[:-1], middles[1:])):
        d = b - a
        side = np.array((-d[1], d[0])) / np.linalg.norm(d) * 2.2
        swing = [side / np.linalg.norm(side) * 2.0 * np.sin((i + k) * 0.55) for k in (0, 1)]
        pts = [a + swing[0] - side, a + swing[0] + side, b + swing[1] + side, b + swing[1] - side]
        face(mesh, [(p[0], top + 0.03, p[1]) for p in pts], (0, 1, 0), (188, 170, 138), ROOF)
    for i, (a, b) in enumerate(ribs[1:-1], 1):
        wide = np.linalg.norm(b - a)
        t = (0.2 if i % 2 else 0.8) + g.uniform(-0.05, 0.05)
        at = a + (b - a) * t
        if wide > 9 and i % 2 == 0:
            mesh.box((at[0], top, at[1]), (2.6, 0.55, 2.6), linear((156, 150, 138)), g.uniform(0, 1.5), plain)
            mesh.tube((at[0], top + 0.5, at[1]), (at[0], top + 2.6, at[1]), 0.18, 0.12, 5, linear((104, 80, 58)), plain,
                      caps=False)
            crown = Figure(mesh, at[0], at[1], top + 2.3, (0.0, 1.0))
            green = g.choice([(70, 122, 58), (88, 134, 62), (60, 108, 64)])
            crown.ball((0, 0.7, 0), (1.5, 1.15, 1.5), green, 3, 6)
        elif wide > 9:
            yaw = g.uniform(0, 3.1)
            mesh.box((at[0], top, at[1]), (3.0, 0.5, 1.2), linear((156, 150, 138)), yaw, plain)
            mesh.box((at[0], top + 0.5, at[1]), (2.8, 0.3, 1.0), linear((86, 126, 60)), yaw, plain)
        if i % 2:
            lamp = a + (b - a) * 0.64
            lit(mesh, 1.2, mesh.box, (lamp[0], top, lamp[1]), (0.22, 0.8, 0.22), linear((255, 220, 160)))
    _arches(mesh, ribs, top, spec["rise"], frame)


def _arches(mesh: Mesh, ribs: list, base: float, rise: float, rgb) -> None:
    """Slender hoops over the roof from side to side, tied together by a few rods running its length."""
    steps = np.array((0.0, 0.03, 0.12, 0.28, 0.5, 0.72, 0.88, 0.97, 1.0))
    colour = linear(rgb)

    def along(a, b, t: float) -> tuple[float, float, float]:
        x, z = a + (b - a) * t
        return (float(x), float(base + rise * (1 - abs(2 * t - 1) ** 2.6) ** 0.75), float(z))

    def rod(p, q, r: float, sides: int) -> None:
        lit(mesh, 0.3, mesh.tube, p, q, r, r, sides, colour, caps=False)

    for a, b in ribs:
        for t0, t1 in zip(steps[:-1], steps[1:]):
            rod(along(a, b, t0), along(a, b, t1), 0.16, 3)
    for t in (0.12, 0.5, 0.88):
        for (a, b), (c, d) in zip(ribs[:-1], ribs[1:]):
            rod(along(a, b, t), along(c, d, t), 0.05, 3)


# ---- the gate of Center-gai

def centre_gai_gate(mesh: Mesh, gate: dict) -> None:
    """Two slim posts with a lit board across the street, whose name the sign system letters."""
    u = np.array((gate["ux"], gate["uz"]))
    side = np.array((-u[1], u[0]))
    centre, half = np.array((gate["x"], gate["z"])), gate["half"]
    yaw = float(np.arctan2(u[0], u[1]))
    plain = uv1(PLAIN, "centre-gai", 4.0)
    for k in (1, -1):
        x, z = centre + side * k * half
        mesh.box((x, 0.0, z), (0.34, 0.9, 0.34), linear(DARK), yaw, plain)
        mesh.box((x, 0.9, z), (0.22, 5.9, 0.22), linear(METAL), yaw, plain)
        lit(mesh, 1.2, mesh.box, (x, 6.8, z), (0.4, 0.4, 0.4), linear((255, 232, 190)), yaw=yaw, bottom=True)
    # both faces of the beam and of the board on it
    for k in (1, -1):
        facing = u * k
        front = Front.of({"x": centre[0] + facing[0] * 0.1, "z": centre[1] + facing[1] * 0.1, "nx": facing[0],
                          "nz": facing[1], "w": 2 * half})
        front.box(mesh, 0.0, 2 * half, 4.7, 4.95, -0.1, 0.05, METAL)
        front.box(mesh, 0.35, 2 * half - 0.35, 5.0, 6.45, -0.1, 0.0, (28, 56, 150))
        front.box(mesh, 0.35, 2 * half - 0.35, 6.45, 6.58, -0.1, 0.06, (255, 214, 90), glow=1.0)
        front.box(mesh, 0.35, 2 * half - 0.35, 4.95, 5.06, -0.1, 0.06, (255, 214, 90), glow=1.0)
        for s in np.linspace(0.8, 2 * half - 0.8, 9):
            front.quad(mesh, s - 0.09, s + 0.09, 4.74, 4.9, 0.06, (255, 236, 200), glow=1.6)


# ---- Scramble Square

def scramble_square(mesh: Mesh, spec: dict) -> None:
    """The tallest tower: a glass shaft whose roof slopes up to the corner that looks down on the crossing."""
    ring, key = spec["ring"], "scramble-square"
    axis = np.array(spec["rise"])
    reach = np.asarray(ring) @ axis
    heights = spec["low"] + (spec["high"] - spec["low"]) * (reach - reach.min()) / (reach.max() - reach.min())
    glass = (222, 232, 240)
    paint = uv1(GLASS, key, 4.0)
    tops = [float(round(h * 8) / 8) for h in heights]
    for i, (a, b, u0, u1) in enumerate(wall_runs(ring)):
        ya, yb = tops[i], tops[(i + 1) % len(ring)]
        mesh.face([(a[0], 0.0, a[1]), (b[0], 0.0, b[1]), (b[0], yb, b[1]), (a[0], ya, a[1])], linear(glass),
                  [(u0, 0.0), (u1, 0.0), (u1, yb), (u0, ya)], [paint] * 4)
        edge = Front(a, b)
        out = (edge.n[0], 0.0, edge.n[1])
        for drop, deep, rgb, glow in ((0.0, 2.2, (232, 238, 244), 0.0), (2.2, 0.7, (220, 240, 255), 0.9)):
            face(mesh, [edge.at(0, ya - drop - deep, 0.3), edge.at(edge.length, yb - drop - deep, 0.3),
                        edge.at(edge.length, yb - drop, 0.3), edge.at(0, ya - drop, 0.3)], out, rgb, glow=glow)
        face(mesh, [edge.at(0, ya, 0.0), edge.at(edge.length, yb, 0.0), edge.at(edge.length, yb, 0.3),
                    edge.at(0, ya, 0.3)], (0, 1, 0), (232, 238, 244))
    slope = [(a[0], y, a[1]) for a, y in zip(ring, tops)]
    mesh.face(slope, linear((168, 186, 200)), uv1=[uv1(ROOF, key, 4.0)] * len(ring))


def tower(mesh: Mesh, spec: dict) -> None:
    """A tower in blocks from the ground up, each with walls of its own, and a rim and upright fins where it has them."""
    key = spec["key"]
    for block in spec["blocks"]:
        ring, y0, y1, rgb, rim, fins = (block[k] for k in ("ring", "y0", "y1", "rgb", "rim", "fins"))
        shell(mesh, ring, y0, y1, rgb, block["style"], key)
        if y0:
            # seen from below where it reaches out over the block under it
            face(mesh, [(x, y0, z) for x, z in ring], (0, -1, 0), rgb, style=ROOF)
        roof(mesh, ring, y1, (108, 106, 102), key)
        for edge in edges(ring):
            if rim:
                edge.box(mesh, 0.0, edge.length + 0.5, y1 - 0.8, y1 + 0.6, 0.0, 0.5, rim)
            count = int(edge.length / FIN_EVERY) if fins else 0
            for k in range(count):
                s = (k + 0.5) * edge.length / count
                edge.box(mesh, s - FIN_WIDTH / 2, s + FIN_WIDTH / 2, y0, y1, 0.0, FIN_DEPTH, fins)


# ---- the Ginza Line

# the roof's section, an M: how far across (-1..1) and how high (0..1)
M_SECTION = ((-1.0, 0.0), (-0.86, 0.66), (-0.56, 1.0), (-0.26, 0.76), (0.0, 0.5), (0.26, 0.76), (0.56, 1.0),
             (0.86, 0.66), (1.0, 0.0))


def ginza_roof(mesh: Mesh, spec: dict) -> None:
    """White M-shaped ribs over the platform, and under them the concourse that bridges Meiji-dori."""
    a, b = np.array(spec["a"]), np.array(spec["b"])
    length = float(np.linalg.norm(b - a))
    u = (b - a) / length
    side = np.array((-u[1], u[0]))
    half, eave, deck = spec["half"], spec["eave"], spec["deck"]
    white, skin, key = (236, 238, 240), (178, 184, 192), "ginza"
    section = [(v, eave + h * spec["rise"]) for v, h in M_SECTION]

    def at(s: float, v: float, y: float) -> tuple[float, float, float]:
        x, z = a + u * s + side * v * half
        return (float(x), float(y), float(z))

    for (v0, y0), (v1, y1) in zip(section[:-1], section[1:]):
        out = np.array((-side[0] * (y1 - y0), (v1 - v0) * half, -side[1] * (y1 - y0)))
        face(mesh, [at(0, v0, y0), at(length, v0, y0), at(length, v1, y1), at(0, v1, y1)], out, skin, glow=0.12)
        for s in np.linspace(0.25, length - 0.25, int(length / 4.2) + 1):
            face(mesh, [at(s - 0.25, v0, y0 + 0.45), at(s + 0.25, v0, y0 + 0.45), at(s + 0.25, v1, y1 + 0.45),
                        at(s - 0.25, v1, y1 + 0.45)], out, white, glow=0.65)
            for k in (-1, 1):
                face(mesh, [at(s + 0.25 * k, v0, y0), at(s + 0.25 * k, v1, y1), at(s + 0.25 * k, v1, y1 + 0.45),
                            at(s + 0.25 * k, v0, y0 + 0.45)], (u[0] * k, 0.0, u[1] * k), white, glow=0.65)
    for s, k in ((0.0, -1), (length, 1)):
        face(mesh, [at(s, v, y) for v, y in section], (u[0] * k, 0.0, u[1] * k), (150, 186, 214), glow=0.25)
    for v in (-1, 1):
        face(mesh, [at(0, v, eave - 0.3), at(length, v, eave - 0.3), at(length, v, eave), at(0, v, eave)],
             (side[0] * v, 0.0, side[1] * v), white)
    s0, s1 = spec["gap"]
    ring = [(at(s, v, 0.0)[0], at(s, v, 0.0)[2]) for s, v in ((s1, -1), (s0, -1), (s0, 1), (s1, 1))]
    shell(mesh, ring, deck, eave - 0.3, (170, 196, 214), GLASS, key)
    face(mesh, [(x, deck - 0.9, z) for x, z in ring], (0, -1, 0), (196, 196, 192))
    for edge in edges(ring):
        edge.quad(mesh, 0.0, edge.length, deck - 0.9, deck, 0.0, white)
        # the lit concourse behind its posts
        edge.quad(mesh, 0.0, edge.length, deck + 0.8, deck + 3.4, 0.05, (232, 240, 255), glow=0.45)
        for x in np.linspace(0.0, edge.length - 0.15, int(edge.length / 2.4) + 2):
            edge.quad(mesh, x, x + 0.15, deck + 0.8, deck + 3.4, 0.07, DARK)


BUILDERS: dict = {
    "q_front": q_front, "screen_block": screen_block, "shibuya109": shibuya109, "hachiko": hachiko,
    "miyashita": miyashita, "centre_gai_gate": centre_gai_gate, "scramble_square": scramble_square,
    "ginza_roof": ginza_roof, "tower": tower,
}
