"""Drawing for hand-made models: in each model's own axes, with a face's shading picked by which way it looks, and
sweeping roofs."""
import numpy as np

from common import LIT, PLAIN, ROOF, rng
from landmarks import uv1
from meshes import Mesh, linear

# mid-panel of the plain wall pattern, so that no joint falls on a model
PLAIN_U = 1.7
# metres between the two sides of a thin sheet
SHEET = 0.02

PHI = (1 + 5**0.5) / 2
ICOSAHEDRON = np.array([(-1, PHI, 0), (1, PHI, 0), (-1, -PHI, 0), (1, -PHI, 0), (0, -1, PHI), (0, 1, PHI),
                        (0, -1, -PHI), (0, 1, -PHI), (PHI, 0, -1), (PHI, 0, 1), (-PHI, 0, -1), (-PHI, 0, 1)], float)
ICOSAHEDRON /= np.linalg.norm(ICOSAHEDRON[0])
ICOSAHEDRON_FACES = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2),
                     (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5),
                     (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]


class Frame:
    """A model's own axes: `s` to its right, `y` up, `t` towards its front, turned like x, y, z of the world."""

    def __init__(self, mesh: Mesh, x: float, z: float, axis, key: str):
        self.mesh = mesh
        self.o = np.array((x, z), float)
        self.u = np.array(axis, float) / np.linalg.norm(axis)
        self.v = np.array((-self.u[1], self.u[0]))
        self.plain, self.matte, self.lit = (uv1(style, key, 4.0) for style in (PLAIN, ROOF, LIT))

    @classmethod
    def of(cls, mesh: Mesh, spec: dict, key: str) -> "Frame":
        """The axes of a building at spec["middle"], with `t` running out of its front, which looks towards spec["facing"]."""
        n = spec["facing"]
        return cls(mesh, *spec["middle"], (n[1], -n[0]), key)

    def at(self, s: float, y: float, t: float) -> tuple[float, float, float]:
        x, z = self.o + self.u * s + self.v * t
        return (float(x), float(y), float(z))

    def face(self, pts, color, gain: float = 0.0, matte: bool = False) -> None:
        """A polygon of (s, y, t), counter-clockwise seen from its front. `color` is sRGB; `gain` > 0 makes it glow,
        `matte` keeps it from the wall pattern of the plain style."""
        a, b, c, d = (np.asarray(pts[i], float) for i in (0, 1, 2, -1))
        normal = np.cross(c - a, d - b) if len(pts) > 3 else np.cross(b - a, c - a)
        # a face that looks down would be drawn as a soffit with downlights in any other style than the matte one
        down = normal[1] < -0.5 * np.linalg.norm(normal)
        style = self.lit if gain else self.matte if matte or down else self.plain
        self.mesh.face([self.at(*p) for p in pts], linear(color),
                       [(gain or PLAIN_U, float(p[1])) for p in pts], [style] * len(pts))

    def both(self, pts, color, gain: float = 0.0) -> None:
        """A thin sheet, seen from either side."""
        pts = [np.asarray(p, float) for p in pts]
        normal = np.cross(pts[2] - pts[0], pts[-1] - pts[1])
        # the two sides stand a little apart, or welding the chunk would take them for one face and drop a side
        gap = normal * (SHEET / (np.linalg.norm(normal) or 1.0))
        self.face(pts, color, gain, matte=True)
        self.face([p - gap for p in pts[::-1]], color, gain, matte=True)

    def box(self, s0, s1, y0, y1, t0, t1, color, gain: float = 0.0, matte: bool = False) -> None:
        self.prism([(s0, t0), (s0, t1), (s1, t1), (s1, t0)], y0, y1, color, gain, matte)

    def prism(self, ring, y0: float, y1: float, color, gain: float = 0.0, matte: bool = False) -> None:
        """An upright body on a ring of (s, t); its bottom is closed only where it does not stand on the ground."""
        ring = _from_above(ring)
        for (s0, t0), (s1, t1) in zip(ring, ring[1:] + ring[:1]):
            self.face([(s0, y0, t0), (s1, y0, t1), (s1, y1, t1), (s0, y1, t0)], color, gain, matte)
        self.cap(ring, y1, color, gain, matte)
        if y0 > 0.05:
            self.cap(ring, y0, color, gain, matte, down=True)

    def cap(self, ring, y: float, color, gain: float = 0.0, matte: bool = False, down: bool = False) -> None:
        """A flat polygon of (s, t) at height y."""
        world = [self.at(s, y, t)[0::2] for s, t in ring]
        style = self.lit if gain else self.matte if matte or down else self.plain
        self.mesh.flat([world], float(y), linear(color), style, down, u=gain)

    def tube(self, a, b, r0: float, r1: float, color, sides: int = 8, gain: float = 0.0, matte: bool = False,
             caps: bool = True) -> None:
        """Tapered cylinder between two points (s, y, t)."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        axis = (b - a) / np.linalg.norm(b - a)
        helper = np.array((1.0, 0.0, 0.0) if abs(axis[0]) < 0.9 else (0.0, 0.0, 1.0))
        e1 = np.cross(helper, axis)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(axis, e1)
        ring = [np.cos(k) * e1 + np.sin(k) * e2 for k in (np.arange(sides) + 0.5) * 2 * np.pi / sides]
        lo, hi = [a + r0 * d for d in ring], [b + r1 * d for d in ring]
        for i in range(sides):
            j = (i + 1) % sides
            self.face([lo[i], lo[j], hi[j], hi[i]], color, gain, matte)
        if caps:
            if r1 > 0:
                self.face(hi, color, gain, matte)
            if r0 > 0 and a[1] > 0.05:
                self.face(lo[::-1], color, gain, matte)

    def beam(self, path, width: float, height: float, color, gain: float = 0.0, matte: bool = False) -> None:
        """A bar of rectangular section along a polyline of (s, y, t) points at the middle of its underside."""
        path = [np.asarray(p, float) for p in path]
        sections = []
        for i, p in enumerate(path):
            d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            side = np.array((-d[2], 0.0, d[0])) / (np.hypot(d[0], d[2]) or 1.0) * width / 2
            up = np.array((0.0, height, 0.0))
            sections.append([p - side, p - side + up, p + side + up, p + side])
        self.loft(sections, color, gain, matte)

    def loft(self, sections: list, color, gain: float = 0.0, matte: bool = False) -> None:
        """A closed bar through cross-sections of four (s, y, t) corners each, running towards +s: front bottom, front
        top, back top, back bottom, where the front is towards -t."""
        for a, b in zip(sections[:-1], sections[1:]):
            for j in range(4):
                k = (j + 1) % 4
                self.face([a[j], a[k], b[k], b[j]], color, gain, matte)
        self.face(sections[0][::-1], color, gain, matte)
        self.face(sections[-1], color, gain, matte)

    def blob(self, center, radius: float, color, key, squash: float = 0.75, jitter: float = 0.18, fine: bool = True,
             gain: float = 0.0) -> None:
        """A lumpy ball of 20 faces, or of 80 when `fine`: a tree crown or a balloon."""
        g = rng("blob", key)
        points: dict = {}

        def point(v):
            v = v / np.linalg.norm(v)
            key_ = tuple(np.round(v, 4))
            if key_ not in points:
                r = radius * (1 + g.uniform(-jitter, jitter))
                points[key_] = np.asarray(center, float) + v * (r, r * squash, r)
            return points[key_]

        for i, j, k in ICOSAHEDRON_FACES:
            a, b, c = ICOSAHEDRON[i], ICOSAHEDRON[j], ICOSAHEDRON[k]
            tris = [(a, b, c)]
            if fine:
                ab, bc, ca = a + b, b + c, c + a
                tris = [(a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)]
            for tri in tris:
                self.face([point(v) for v in tri], color, gain, matte=True)


def _from_above(ring) -> list:
    """The ring running counter-clockwise seen from above, which is what outward walls need."""
    ring = [tuple(map(float, p)) for p in ring]
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))
    return ring if area < 0 else ring[::-1]


class Roof:
    """A tiled or copper roof with a sweeping slope over a rectangle: hipped below and gabled above (`hip` is the
    share of the slope that is hipped), or plainly gabled when `hip` is 0. The ridge runs along the longer side."""

    def __init__(self, frame: Frame, s0, s1, t0, t1, eave: float, ridge: float, over: float = 1.2, lift: float = 0.6,
                 hip: float = 0.45, sweep: float = 1.5, coarse: bool = False):
        """`coarse` draws it in a tenth of the triangles, for roofs that are only seen from afar."""
        self.frame, self.coarse = frame, coarse
        self.middle = ((s0 + s1) / 2, (t0 + t1) / 2)
        half_s, half_t = (s1 - s0) / 2 + over, (t1 - t0) / 2 + over
        self.turned = half_t > half_s
        self.along, self.across = (half_t, half_s) if self.turned else (half_s, half_t)
        self.over, self.eave, self.ridge, self.lift, self.hip, self.sweep = over, eave, ridge, lift, hip, sweep
        self.gable = max(self.along - self.across * hip, 0.3) if hip else self.along

    def at(self, a: float, y: float, b: float) -> tuple[float, float, float]:
        """From the roof's own (along the ridge, height, across) to the frame's (s, y, t)."""
        s, t = (-b, a) if self.turned else (a, b)
        return (self.middle[0] + s, y, self.middle[1] + t)

    def height(self, q: float) -> float:
        """The height of the slope at q: 0 at the eave, 1 at the ridge."""
        return self.eave + (self.ridge - self.eave) * q**self.sweep

    def build(self, color, edge, wood, gold=None, plaster=None, thick: float = 0.35, ridge=(0.75, 0.55)) -> None:
        """`edge` is the colour of the ridge and hips, `wood` of the soffit and eave boards; `gold` puts fittings on
        the ridge ends and gables, `plaster` closes the gables; `ridge` is the width and height of the ridge beam."""
        face = lambda pts, c: self.frame.face([self.at(*p) for p in pts], c, matte=True)
        along, across, hip, gable = self.along, self.across, self.hip, self.gable
        steps, rings = (1, 1) if self.coarse else (4, 2)

        def ring(q: float) -> list:
            """The hipped part at q as points round the rectangle, its corners turned up."""
            a = along - (along - gable) * (q / hip if hip else 0)
            b = across * (1 - q)
            out = []
            corners = ((-a, -b), (-a, b), (a, b), (a, -b))
            for i, (pa, pb) in enumerate(corners):
                qa, qb = corners[(i + 1) % 4]
                for k in range(steps):
                    w = k / steps
                    rise = self.lift * abs(2 * w - 1) ** 3 * (1 - q / hip if hip else 1) ** 2
                    out.append((pa + (qa - pa) * w, self.height(q) + rise, pb + (qb - pb) * w))
            return out

        def band(lower: list, upper: list, c) -> None:
            for i in range(len(lower)):
                j = (i + 1) % len(lower)
                face([lower[i], lower[j], upper[j], upper[i]], c)

        if hip:
            levels = [ring(hip * k / rings) for k in range(rings + 1)]
            for n, (lower, upper) in enumerate(zip(levels, levels[1:])):
                band(lower, upper, color)
            rim = levels[0]
        else:
            rim = ring(0.0)
        # the two long slopes above the hips, up to the ridge
        qs = np.linspace(hip, 1.0, 2 if self.coarse else 4)
        spans = np.linspace(-1, 1, 3 if self.coarse else 5)
        ends = lambda q: self.lift * 0.5 if q > 0.99 else 0.0
        flare = lambda w, q: self.lift * abs(w) ** 3 * (1 - q) ** 2 if not hip else ends(q) * w**2
        # the height of the tiles `a` m along the ridge
        tiles = lambda a, q: self.height(q) + np.interp(a / gable, spans, [flare(w, q) for w in spans])
        for q0, q1 in zip(qs[:-1], qs[1:]):
            low, high = ([(gable * w, self.height(q) + flare(w, q), across * (1 - q)) for w in spans] for q in (q0, q1))
            for i in range(len(spans) - 1):
                face([low[i], low[i + 1], high[i + 1], high[i]], color)
                mirror = [(a, y, -b) for a, y, b in (low[i + 1], low[i], high[i], high[i + 1])]
                face(mirror, color)
        # gables, set back under the roof's edge, and the boards along them
        wall_at = gable - min(0.6, self.over * 0.6)
        for k in (1, -1):
            outline = [(across * (1 - q), q) for q in qs] + [(across * (q - 1), q) for q in qs[-2::-1]]
            wall = [(k * wall_at, tiles(wall_at, q) - 0.05, b) for b, q in outline]
            face(wall[::-1] if k > 0 else wall, plaster or wood)
            if not hip:
                # it stands on a beam, which lies on the boards under the eaves
                foot, top = self.eave - thick, wall[0][1]
                beam = [(k * wall_at, foot, across), (k * wall_at, top, across), (k * wall_at, top, -across), (k * wall_at, foot, -across)]
                face(beam[::-1] if k > 0 else beam, wood)
            for (b0, q0), (b1, q1) in zip(outline, outline[1:]):
                (y0, v0), (y1, v1) = ((tiles(gable, q), tiles(wall_at, q)) for q in (q0, q1))
                board = [(k * gable, y0 - thick, b0), (k * gable, y1 - thick, b1), (k * gable, y1, b1), (k * gable, y0, b0)]
                face(board[::-1] if k < 0 else board, wood)
                under = [(k * gable, y0 - thick, b0), (k * wall_at, v0 - thick, b0), (k * wall_at, v1 - thick, b1), (k * gable, y1 - thick, b1)]
                face(under if k > 0 else under[::-1], wood)
            if gold:
                top = self.height(1.0)
                drop = [(k * (gable + 0.06), top - 0.45, 0.45), (k * (gable + 0.06), top - 1.25, 0.0),
                        (k * (gable + 0.06), top - 0.45, -0.45), (k * (gable + 0.06), top - 0.05, 0.0)]
                face(drop if k > 0 else drop[::-1], gold)
        # the edge of the eaves and their boarded underside
        sides = range(len(rim)) if hip else [i for i in range(len(rim)) if (i // steps) % 2 == 1]
        low = [(a, y - thick, b) for a, y, b in rim]
        for i in sides:
            j = (i + 1) % len(rim)
            face([low[i], low[j], rim[j], rim[i]], wood)
        inner_a, inner_b = along - self.over if hip else wall_at, across - self.over
        inner = [(np.clip(a, -inner_a, inner_a), self.eave - thick, np.clip(b, -inner_b, inner_b)) for a, y, b in rim]
        for i in sides:
            j = (i + 1) % len(rim)
            face([inner[i], inner[j], low[j], low[i]], wood)
        # and on to the walls, which may stand further in than those boards reach
        for i in range(len(rim)):
            face([(0.0, self.eave - thick, 0.0), inner[(i + 1) % len(rim)], inner[i]], wood)
        # ridge, its end fittings, and the ribs down the hips
        top = self.height(1.0)
        line = [self.at(gable * w, top - 0.1 + ends(1.0) * w**2, 0) for w in 1.02 * spans]
        self.frame.beam(line, *ridge, edge, matte=True)
        if gold:
            for k in (1, -1):
                a, y = k * (gable * 1.02 + 0.1), top - 0.2 + ends(1.0)
                self.frame.beam([self.at(a - 0.25 * k, y, 0), self.at(a + 0.15 * k, y, 0)], 0.95, 1.0, gold)
        if hip and not self.coarse:
            for corner in range(4):
                line = [level[corner * steps] for level in levels]
                self.frame.beam([self.at(a, y - 0.05, b) for a, y, b in line], 0.45, 0.3, edge, matte=True)
