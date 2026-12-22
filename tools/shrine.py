"""Hanazono Shrine, an original design: vermilion-and-white halls under hipped green-grey roofs, steps and lanterns."""
import numpy as np
import shapely

from common import PLAIN
from landmarks import railing, uv1
from meshes import Mesh, linear

VERMILION, WHITE = linear((206, 62, 40)), linear((236, 232, 222))
ROOFING, EAVE = linear((72, 106, 94)), linear((46, 66, 60))
STONE, WOOD = linear((152, 148, 140)), linear((88, 56, 42))
GOLD, PAPER = linear((204, 168, 88)), linear((250, 232, 188))
FLOOR = 1.0  # height of the stone platform


def shrine(mesh: Mesh, spec: dict) -> None:
    """Built in local (a, b) metres: `a` towards the front, `b` to its right (see monuments.shrine)."""
    front = np.array((spec["fx"], spec["fz"]))
    right = np.array((-front[1], front[0]))
    origin = np.array((spec["x"], spec["z"]))
    yaw = float(np.arctan2(*front))
    plain = uv1(PLAIN, "shrine", 4.0)

    def at(a: float, b: float, y: float = 0.0):
        p = origin + front * a + right * b
        return (float(p[0]), float(y), float(p[1]))

    def plan(a: float, b: float):
        return at(a, b)[0::2]

    def block(a0, a1, b0, b1, y0, y1, color):
        mesh.box(at((a0 + a1) / 2, (b0 + b1) / 2, y0), (b1 - b0, y1 - y0, a1 - a0), color, yaw, plain, bottom=y0 > 0)

    def post(a, b, y0, y1, size=0.36):
        block(a - size / 2, a + size / 2, b - size / 2, b + size / 2, y0, y1, VERMILION)

    def hall(a0, a1, b0, b1, top, bays_a: int, bays_b: int):
        """Plaster walls in a vermilion frame."""
        block(a0, a1, b0, b1, FLOOR, top, WHITE)
        for a in np.linspace(a0, a1, bays_a + 1):
            for b in (b0, b1):
                post(a, b, FLOOR, top)
        for b in np.linspace(b0, b1, bays_b + 1)[1:-1]:
            for a in (a0, a1):
                post(a, b, FLOOR, top)
        for y0, y1 in ((FLOOR, FLOOR + 0.3), (top - 0.75, top - 0.45)):
            for b in (b0, b1):
                block(a0, a1, b - 0.12, b + 0.12, y0, y1, VERMILION)
            for a in (a0, a1):
                block(a - 0.12, a + 0.12, b0, b1, y0, y1, VERMILION)

    def roof(a0, a1, b0, b1, inner, eave: float, ridge: float, ridge_half: float, lift: float):
        """Hipped roof with a concave slope and upturned corners; `inner` is the wall rectangle under it."""
        mid_a, mid_b = (a0 + a1) / 2, (b0 + b1) / 2
        corners = ((-1, -1), (-1, 1), (1, 1), (1, -1))  # counter-clockwise seen from above

        def ring(half_a, half_b, y, raise_corners=0.0, mid=(mid_a, mid_b)):
            pts = []
            for i, p in enumerate(corners):
                q = corners[(i + 1) % 4]
                for k in range(6):
                    w = k / 6
                    a, b = p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w
                    pts.append(at(mid[0] + a * half_a, mid[1] + b * half_b, y + raise_corners * abs(2 * w - 1) ** 3))
            return pts

        def band(lower, upper, color):
            for i in range(len(lower)):
                j = (i + 1) % len(lower)
                mesh.face([lower[i], lower[j], upper[j], upper[i]], color, uv1=[plain] * 4)

        half_a, half_b = (a1 - a0) / 2, (b1 - b0) / 2
        rim = ring(half_a, half_b, eave, lift)
        levels = [ring(half_a + (0.25 - half_a) * t, half_b + (ridge_half - half_b) * t,
                       eave + 0.25 + (ridge - eave) * t ** 1.5, lift * (1 - t) ** 2) for t in (0, 0.25, 0.5, 0.75, 1)]
        band(rim, levels[0], EAVE)
        for lower, upper in zip(levels, levels[1:]):
            band(lower, upper, ROOFING)
        mesh.face(levels[-1], ROOFING, uv1=[plain] * len(rim))
        wall_a, wall_b = (inner[0] + inner[1]) / 2, (inner[2] + inner[3]) / 2
        under = ring((inner[1] - inner[0]) / 2, (inner[3] - inner[2]) / 2, eave, mid=(wall_a, wall_b))
        band(under, rim, WOOD)  # soffit, facing down
        top = ridge + 0.25
        block(mid_a - 0.35, mid_a + 0.35, mid_b - ridge_half - 0.3, mid_b + ridge_half + 0.3, top - 0.1, top + 0.4, EAVE)
        for k in (-1, 1):
            end = mid_b + k * (ridge_half + 0.3)
            block(mid_a - 0.45, mid_a + 0.45, end - 0.15, end + 0.15, top - 0.15, top + 0.75, GOLD)
        for b in np.linspace(mid_b - ridge_half * 0.55, mid_b + ridge_half * 0.55, 3):
            block(mid_a - 0.7, mid_a + 0.7, b - 0.14, b + 0.14, top + 0.4, top + 0.66, GOLD)

    def slope(a0, y0, a1, y1, b0, b1, thick, color):
        """A tilted slab from (a0, y0) down to (a1, y1)."""
        lo = [at(a0, b0, y0), at(a0, b1, y0), at(a1, b1, y1), at(a1, b0, y1)]
        hi = [(x, y + thick, z) for x, y, z in lo]
        mesh.face(hi, color, uv1=[plain] * 4)
        mesh.face(lo[::-1], WOOD, uv1=[plain] * 4)
        for i in range(4):
            j = (i + 1) % 4
            mesh.face([lo[i], lo[j], hi[j], hi[i]], EAVE, uv1=[plain] * 4)

    mesh.prism(spec["outline"][0], 0.0, FLOOR, STONE, uv1=plain)

    # worship hall, the smaller main sanctuary behind it and the side corridor
    hall(-3.5, 10.0, -7.5, 7.5, 5.4, 4, 5)
    roof(-6.0, 13.2, -11.0, 11.0, (-3.5, 10.0, -7.5, 7.5), 5.4, 10.0, 5.0, 0.9)
    hall(-12.3, -5.0, -6.0, 5.0, 4.4, 2, 3)
    roof(-13.8, -4.0, -7.6, 6.6, (-12.3, -5.0, -6.0, 5.0), 4.4, 7.2, 2.8, 0.6)
    hall(0.5, 3.4, -17.2, -7.5, 3.5, 1, 3)
    roof(-0.3, 4.2, -18.2, -7.5, (0.5, 3.4, -17.2, -7.5), 3.5, 4.8, 4.2, 0.25)

    # doors and lattice windows
    block(10.0, 10.08, -2.6, 2.6, FLOOR, 3.9, WOOD)
    for b in np.linspace(-2.6, 2.6, 9):
        block(10.08, 10.14, b - 0.05, b + 0.05, FLOOR, 3.9, GOLD if abs(b) < 0.1 else VERMILION)
    block(10.0, 10.2, -2.9, 2.9, 3.9, 4.15, VERMILION)
    for a in (-1.8, 1.6, 5.0, 8.4):
        for b in (-7.56, 7.5):
            block(a - 0.9, a + 0.9, b, b + 0.06, 2.2, 3.8, WOOD)

    # porch over the head of the steps, with the offering box and bell rope behind it
    for b in (-4.4, 4.4):
        post(13.5, b, FLOOR, 4.35, 0.4)
    block(13.35, 13.65, -4.9, 4.9, 3.9, 4.2, VERMILION)
    slope(11.8, 5.0, 14.9, 4.3, -5.3, 5.3, 0.2, ROOFING)
    block(10.7, 11.5, -0.9, 0.9, FLOOR, 1.75, WOOD)
    block(10.35, 10.47, -0.06, 0.06, 2.3, 4.6, PAPER)
    block(10.3, 10.55, -0.17, 0.17, 4.4, 4.75, GOLD)

    a0, a1, b0, b1 = spec["steps"]
    for i in range(4):
        block(a0, a1 - i * (a1 - a0) / 4, b0, b1, i * 0.25, (i + 1) * 0.25, STONE)

    stair_head = shapely.Polygon([plan(a0 - 1.5, b0), plan(a0 - 1.5, b1), plan(a1, b1), plan(a1, b0)])
    ring = spec["outline"][0]
    for p, q in zip(ring, ring[1:] + ring[:1]):
        for part in shapely.get_parts(shapely.LineString([p, q]).difference(stair_head)):
            if part.length > 0.8:
                railing(mesh, *part.coords, FLOOR, 0.8, 1.2, 0.09, VERMILION, plain)

    for a, b in spec["lanterns"]:
        for half, y0, y1, color in ((0.38, 0.0, 0.25, STONE), (0.14, 0.25, 1.25, STONE), (0.34, 1.25, 1.42, STONE),
                                    (0.22, 1.42, 1.84, PAPER), (0.44, 1.84, 2.0, STONE), (0.14, 2.0, 2.22, STONE)):
            block(a - half, a + half, b - half, b + half, y0, y1, color)
