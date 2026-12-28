"""The models made by hand in Toranomon, put where monuments_toranomon.py has planned them."""
import numpy as np

import landmarks_shibuya
import landmarks_shinjuku
import temple
from common import GLASS, ROOF, SHOP
from drawing import Frame
from landmarks import uv1
from landmarks_shibuya import roof, shell
from masonry import lathe
from meshes import Mesh, linear

WOOD, WOOD_DARK, COPPER, COPPER_DARK = (170, 132, 92), (112, 80, 54), (108, 150, 130), (78, 114, 100)
BRONZE, BRONZE_DARK, STONE, WARM = (96, 124, 110), (66, 88, 78), (178, 174, 164), (255, 222, 170)
WHITE, CLEAR, MILK = (236, 238, 240), (190, 208, 226), (228, 236, 244)


def kotohira(mesh: Mesh, spec: dict) -> None:
    """The shrine of seafarers between the offices: halls under green copper, a bronze torii and stone lanterns."""
    for number, one in enumerate(spec["halls"]):
        temple.hall(mesh, one, f"kotohira-{number}", WOOD, WOOD_DARK, (COPPER, COPPER_DARK))
    temple.torii(Frame(mesh, *spec["torii"], spec["across"], "kotohira-torii"), BRONZE, BRONZE_DARK, 1.0)
    for number, (x, z) in enumerate(spec["lanterns"]):
        f = Frame(mesh, x, z, spec["front"], f"kotohira-lantern-{number}")
        lathe(f, (0, 0), [(0.5, 0.0), (0.42, 0.3), (0.18, 0.42), (0.16, 1.35), (0.4, 1.5)], STONE, 6)
        f.box(-0.26, 0.26, 1.5, 1.95, -0.26, 0.26, WARM, gain=0.9)
        lathe(f, (0, 0), [(0.2, 1.95), (0.62, 1.95), (0.2, 2.25), (0.06, 2.5)], STONE, 6)


def pillars(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, 0, 0, (1, 0), "kotohira-pillars")
    for x, z in spec["posts"]:
        f.tube((x, 0.0, z), (x, spec["top"], z), 0.6, 0.6, STONE, 12, matte=True, caps=False)


def _leaning(mesh: Mesh, low: list, high: list, y0: float, y1: float, color, key: str) -> None:
    """Walls of glass between two rings of (x, z) with as many points, and the roof on the upper one."""
    paint = uv1(GLASS, key, 4.0)
    u = 0.0
    for i, (a, b) in enumerate(zip(low, low[1:] + low[:1])):
        c, d = high[(i + 1) % len(high)], high[i]
        long = max(float(np.hypot(b[0] - a[0], b[1] - a[1])), float(np.hypot(c[0] - d[0], c[1] - d[1])))
        mesh.face([(a[0], y0, a[1]), (b[0], y0, b[1]), (c[0], y1, c[1]), (d[0], y1, d[1])], linear(color),
                  [(u, y0), (u + long, y0), (u + long, y1), (u, y1)], [paint] * 4)
        u += long
    mesh.flat([high], y1, linear((170, 178, 184)), uv1(ROOF, key, 4.0))


def station_tower(mesh: Mesh, spec: dict) -> None:
    """OMA's tower: a lit band that leans through its middle from the station to the roof, with a slab of offices on either side, the
    northern one slimmer towards the top and the southern one towards the ground."""
    ring, foot, top = [tuple(p) for p in spec["ring"]], spec["foot"], spec["top"]
    shell(mesh, ring, 0.0, 12.0, (206, 204, 198), SHOP, "station-shops")
    shell(mesh, ring, 12.0, foot, CLEAR, GLASS, "station-foot")
    roof(mesh, ring, foot, (150, 156, 150), "station-foot")
    f = Frame(mesh, *spec["at"], spec["axis"], "station-tower")
    a, b = spec["half"]
    seam = lambda y: 9.0 - 21.0 * (y - foot) / (top - foot)
    corners = lambda s, t0, t1: [f.at(p, 0.0, t)[0::2] for p, t in ((-s, t0), (-s, t1), (s, t1), (s, t0))]
    north, south, middle = top - 24.0, top, top - 9.0
    _leaning(mesh, corners(a, -b, seam(foot)), corners(a, -b, seam(north)), foot, north, CLEAR, "station-north")
    _leaning(mesh, corners(a, seam(foot) + 9.0, b), corners(a, seam(south) + 9.0, b), foot, south, CLEAR, "station-south")
    # the band between them stands back at both ends, a storey of light on every second floor
    _leaning(mesh, corners(a - 2.5, seam(foot), seam(foot) + 9.0), corners(a - 2.5, seam(middle), seam(middle) + 9.0), foot, middle, MILK,
             "station-band")
    for k in (-1, 1):
        s = k * (a - 2.4)
        for y in np.arange(foot + 3.0, middle - 4.0, 9.0):
            t0, t1 = seam(y) + 0.5, seam(y) + 8.5
            quad = [(s, y, t0), (s, y, t1), (s, y + 2.6, t1), (s, y + 2.6, t0)]
            f.face(quad if k < 0 else quad[::-1], WARM, 0.75)
        for t, y1 in ((lambda y: seam(y), north), (lambda y: seam(y) + 9.0, middle)):
            f.beam([(k * (a + 0.2), foot, t(foot)), (k * (a + 0.2), y1, t(y1))], 0.7, 0.7, WHITE, matte=True)


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "tower": landmarks_shibuya.tower, "kotohira": kotohira, "pillars": pillars,
                  "station_tower": station_tower}
