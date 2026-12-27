"""The models of the Keikyu Line that are not those of a line on a viaduct (railway_mesh.py): its ramps, the bridge over
JR's tracks, the cutting and the tunnel, and the station under Terminal 3 with the stairs down to it."""
import numpy as np

from common import LIT, PLAIN, ROOF
from drawing import Frame
from landmarks import uv1
from landmarks_shinjuku import BAND, BAY_TOP, FLAT, STEEL, STRIPE, TILE, WHITE, glow, number, panel
from meshes import Mesh, linear
from railway_flights import board_rows
from railway_mesh import COPING, DARK, LAMPLIT, PAVING, POST, PROUD, SOFFIT, STEPS, TREAD, YELLOW, _flat, _frame, _upright
from streets import DECK_TOP, DECK_UNDER

CONCRETE, INNER, BALLAST, RAIL = (158, 154, 146), (120, 118, 114), (92, 86, 80), (176, 172, 168)
SIDE = 0.3
# m of a rail's middle from the track's, and half its width
GAUGE, HEAD = 0.6, 0.07
# m from the rails down to the ground beside them, and to the underside of a bridge
BED, GIRDER = 0.16, 1.3


class _Way:
    """Strips along a stretch of the line. A corner is (m to the right of its middle, y)."""

    def __init__(self, mesh: Mesh, spec: dict):
        self.mesh = mesh
        self.points, self.rails = np.asarray(spec["points"], float), np.asarray(spec["y"], float)
        ahead = np.asarray(spec["ahead"], float)
        self.right = np.column_stack((-ahead[:, 1], ahead[:, 0]))

    def at(self, i: int, t: float, y: float) -> tuple:
        x, z = self.points[i] + self.right[i] * t
        return float(x), float(y), float(z)

    def strip(self, i: int, a, b, rgb, gain: float = 0.0) -> None:
        """From the section `i` to the next, between two corners at each: seen with `a` to the left of `b` looking on.
        `a`, `b`: (t, y at section i, y at the next)."""
        pts = [self.at(i, a[0], a[1]), self.at(i, b[0], b[1]), self.at(i + 1, b[0], b[2]), self.at(i + 1, a[0], a[2])]
        style = uv1(LIT if gain else ROOF, "keikyu", 4.0)
        self.mesh.face(pts, linear(rgb), [(gain or 1.7, p[1]) for p in pts], [style] * 4)

    def level(self, i: int, t0: float, t1: float, rise: float, rgb, down: bool = False, gain: float = 0.0) -> None:
        """A strip that lies `rise` over the rails."""
        a, b = ((t, self.rails[i] + rise, self.rails[i + 1] + rise) for t in ((t1, t0) if down else (t0, t1)))
        self.strip(i, a, b, rgb, gain)

    def upright(self, i: int, t: float, low, high, rgb, faces: int, gain: float = 0.0) -> None:
        """A wall at `t` that looks to the right (faces 1) or left. `low`, `high`: its y at the two sections."""
        if max(high[0] - low[0], high[1] - low[1]) < 0.02:
            return
        a, b = (t, *low), (t, *high)
        self.strip(i, *((b, a) if faces > 0 else (a, b)), rgb, gain)


def keikyu_way(mesh: Mesh, spec: dict) -> None:
    way = _Way(mesh, spec)
    walls, roof, apart = spec["walls"], spec["roof"], spec["apart"]
    for i in range(len(way.points) - 1):
        y = way.rails[i:i + 2]
        half, kind, station = walls[i], spec["kind"][i], spec["station"][i]
        outer = half + SIDE
        way.level(i, -half, half, -BED, BALLAST)
        for track in (-apart / 2, apart / 2):
            for rail in (track - GAUGE, track + GAUGE):
                way.level(i, rail - HEAD, rail + HEAD, 0.0, RAIL)
                for k in (-1, 1):
                    way.upright(i, rail + k * HEAD, y - BED, y, RAIL, k)
        if kind == "tunnel":
            way.level(i, -half, half, roof, INNER, down=True)
            if not station:
                for k in (-1, 1):
                    way.upright(i, k * half, y - BED, y + roof, INNER, -k)
                    way.upright(i, k * (half - 0.05), y + 2.5, y + 2.62, (255, 236, 200), -k, 1.2)
            continue
        # the wall beside it, over its rails or over the street round a cutting
        top = np.maximum(y + 0.95, 1.1)
        foot = y - GIRDER if kind == "bridge" else np.full(2, DECK_TOP if y.mean() > DECK_TOP else 0.0)
        foot = np.minimum(foot, top)
        for k in (-1, 1):
            way.upright(i, k * half, y - BED, top, CONCRETE, -k)
            way.upright(i, k * outer, foot, top, CONCRETE, k)
            a, b = ((t, *top) for t in sorted((k * half, k * outer)))
            way.strip(i, a, b, COPING)
        if kind == "bridge":
            way.level(i, -outer, outer, -GIRDER, CONCRETE, down=True)
    for i, ahead in spec["mouths"]:
        # the wall over the mouth of the tunnel, seen from the cutting, and the parapet's back
        half, y = walls[min(i, len(walls) - 1)] + SIDE, way.rails[i] + roof
        for k in (1, -1):
            pts = [way.at(i, -half * k, y), way.at(i, half * k, y), way.at(i, half * k, 1.1), way.at(i, -half * k, 1.1)]
            mesh.face(pts, linear(CONCRETE), [(1.7, p[1]) for p in pts], [uv1(ROOF, "keikyu", 4.0)] * 4)


def _screen(mesh: Mesh, line: list, y0: float, y1: float, rgb, thick: float) -> None:
    """Something upright along a line, seen from both sides and `thick` m either way: two faces in one place are one."""
    for a, b in zip(np.asarray(line[:-1], float), np.asarray(line[1:], float)):
        for p, q in ((a, b), (b, a)):
            out = np.array((p[1] - q[1], q[0] - p[0])) / max(np.hypot(*(q - p)), 1e-6) * thick
            mesh.wall(p + out, q + out, y0, y1, linear(rgb), uv1=uv1(ROOF, "keikyu", 4.0))


def keikyu_platform(mesh: Mesh, spec: dict) -> None:
    """A platform underground with its walls, columns and lit ceiling."""
    floor, rail, roof = spec["floor"], spec["rail"], spec["roof"]
    mesh.flat(spec["top"], floor, linear(PAVING), uv1(LIT, "keikyu", 4.0), u=LAMPLIT)
    ring = spec["plan"]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        mesh.wall(a, b, rail - BED, floor, linear(DARK), uv1=uv1(ROOF, "keikyu", 4.0))
    for name, rgb in (("edge", COPING), ("line", YELLOW)):
        for rings in spec[name]:
            _flat(mesh, rings, floor + PROUD, rgb)
    for line in spec["walls"]:
        _screen(mesh, line, floor, roof, TILE, 0.04)
        _screen(mesh, line, floor + 1.95, floor + 2.1, STRIPE, 0.1)
    for rings in spec["ceiling"]:
        _flat(mesh, rings, roof, SOFFIT, PLAIN, down=True)
    for x, z in spec["columns"]:
        _upright(mesh, x, z, 0.3, floor, roof, POST)
        _upright(mesh, x, z, 0.4, floor, floor + 0.12, DARK)
    for x, z, top in spec["rods"]:
        _upright(mesh, x, z, 0.05, top, roof, DARK)


def keikyu_descent(mesh: Mesh, spec: dict) -> None:
    """The stairs from the floor of Terminal 3 down to a platform, in a white well with a parapet round its mouth. `d`
    runs down the flight."""
    foot, u = np.array(spec["foot"]), np.array(spec["u"])
    half, run, rise, closed, roof = spec["width"] / 2, spec["run"], spec["rise"], spec["closed"], spec["roof"]
    f = _frame(mesh, foot, (-u[1], u[0]), "keikyu-descent")
    step, tread = rise / STEPS, run / STEPS
    for i in range(STEPS):
        near, y = -i * tread, -i * step
        f.face([(-half, y, near), (half, y, near), (half, y, near - tread), (-half, y, near - tread)], TREAD, matte=True)
        f.face([(-half, y + 0.01, near - tread + 0.08), (half, y + 0.01, near - tread + 0.08),
                (half, y + 0.01, near - tread), (-half, y + 0.01, near - tread)], YELLOW, matte=True)
        # the riser looks on down the flight
        f.face([(half, y - step, near - tread), (-half, y - step, near - tread), (-half, y, near - tread),
                (half, y, near - tread)], (178, 178, 174), matte=True)
    slope = rise / run
    ceiling = -0.35

    def side(d0: float, d1: float, low: tuple, high: tuple, faces: float, s: float) -> None:
        """A wall along the flight that looks towards -s (faces -1) or +s."""
        pts = [(s, low[0], -d0), (s, low[1], -d1), (s, high[1], -d1), (s, high[0], -d0)]
        f.face(pts if faces > 0 else pts[::-1], TILE, matte=True)

    for k in (-1.0, 1.0):
        inner, outer = k * half, k * (half + 0.15)
        side(0.0, closed, (0.0, -closed * slope), (1.1, 1.1), -k, inner)
        side(closed, run, (-closed * slope, -rise), (ceiling, ceiling), -k, inner)
        side(0.0, closed + 0.15, (0.0, 0.0), (1.1, 1.1), k, outer)
        # outside the well, where the platform goes round it
        side(0.0, run, (-rise, -rise), (roof, roof), k, outer)
        f.box(*sorted((inner - k * 0.02, outer + k * 0.02)), 1.1, 1.16, -closed - 0.15, 0.0, STEEL)
        rail = [(inner - k * 0.08, 0.95, -0.1), (inner - k * 0.08, 0.95 - rise, -run), (inner - k * 0.08, 1.02 - rise, -run),
                (inner - k * 0.08, 1.02, -0.1)]
        f.both(rail, STEEL)
    f.box(-half - 0.15, half + 0.15, ceiling, 1.1, -closed - 0.15, -closed, TILE)
    # the well's lit ceiling, and its end over the platform
    f.face([(-half, ceiling, -run), (half, ceiling, -run), (half, ceiling, -closed), (-half, ceiling, -closed)], WHITE, gain=0.7)
    f.face([(half, roof, -run), (-half, roof, -run), (-half, ceiling, -run), (half, ceiling, -run)][::-1], WHITE, gain=0.4)
    f.face([(-half - 0.15, -rise, 0.0), (half + 0.15, -rise, 0.0), (half + 0.15, roof, 0.0), (-half - 0.15, roof, 0.0)], TILE,
           matte=True)
    # over the mouth: a fascia on two posts, and the board with the numbers of the platforms
    for k in (-1.0, 1.0):
        f.box(*sorted((k * half, k * (half + 0.15))), 0.0, DECK_UNDER, -0.15, 0.0, STEEL)
    panel(f, -half, half, BAY_TOP, DECK_UNDER, 0.0, BAND)
    panel(f, -half, half, BAY_TOP + 0.02, BAY_TOP + 0.12, FLAT, STRIPE)
    wide = spec["board"]
    f.box(-wide, wide, 2.82, 3.74, -0.04, 0.04, (28, 30, 36))
    for (platform, colour), y in zip(spec["platforms"], board_rows(len(spec["platforms"]))):
        glow(f, -wide + 0.09, -wide + 0.67, y - 0.21, y + 0.21, 0.04 + FLAT, tuple(colour), 0.7)
        number(f, str(platform), -wide + 0.38, y, 0.3, 0.04 + 2 * FLAT, WHITE)


def keikyu_annex(mesh: Mesh, spec: dict) -> None:
    """The storeys over a station's entrance where there is no viaduct."""
    f = Frame(mesh, 0.0, 0.0, (1, 0), "keikyu-annex")
    f.prism(spec["ring"], DECK_UNDER, spec["top"], (214, 216, 218))
    f.prism(spec["ring"], DECK_UNDER, DECK_UNDER + 0.7, (206, 32, 44), gain=0.3)


BUILDERS: dict = {"keikyu_way": keikyu_way, "keikyu_platform": keikyu_platform, "keikyu_descent": keikyu_descent,
                  "keikyu_annex": keikyu_annex}
