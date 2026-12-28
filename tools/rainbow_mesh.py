"""Draws the Rainbow Bridge that rainbow.py plans."""
import numpy as np

from drawing import Frame
from meshes import Mesh
from rainbow import BALCONY, BLOCK, FLANK, HALF, LEG, LOWER, MEET, PORCH, SLAB, STAIRS, TOP, TOWER, TRUSS, UPPER, WALK
from skyway_mesh import loft

WHITE, STEEL, SOFT, ROAD = (238, 240, 242), (226, 229, 232), (204, 207, 210), (92, 93, 97)
PAVING, RAIL, FENCE, STONE, STONE_DARK, GLASS = (150, 152, 150), (232, 235, 238), (196, 200, 204), (178, 176, 170), (150, 148, 142), (120, 150, 168)
LIGHTS = ((255, 255, 246), (176, 255, 206), (255, 196, 214))
PANELS = 84
PANEL = 2 * TRUSS / PANELS
# the planes of the trusses and of the cables, the saddles on the towers and the cable's lowest point
PLANE, SADDLE, DIP = 15.4, 121.0, 61.5
RAILING = 1.25
# how strongly the floodlit towers glow by night
FLOODLIT = 0.3


def _frame(mesh: Mesh, m: dict) -> Frame:
    return Frame(mesh, *m["origin"], m["along"], "rainbow")


def cable(s: float) -> float:
    """The height of the main cables."""
    s = abs(s)
    if s <= TOWER:
        return DIP + (SADDLE - DIP) * (s / TOWER) ** 2
    share = (s - TOWER) / (BLOCK[0] + 6 - TOWER)
    return SADDLE + (UPPER + 2.5 - SADDLE) * share - 9.0 * share * (1 - share)


def _bar(f: Frame, a, b, thick: float, wide: float, color) -> None:
    """A straight member between two points in a plane along the bridge: `thick` in the plane, `wide` across it."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    n = np.array((-d[1], d[0], 0.0)) * thick / 2
    w = np.array((0.0, 0.0, wide / 2))
    p, q = [a - n - w, a - n + w, a + n + w, a + n - w], [b - n - w, b - n + w, b + n + w, b + n - w]
    for i in range(4):
        j = (i + 1) % 4
        f.face([p[i], p[j], q[j], q[i]], color, matte=True)


def _railing(f: Frame, a, b, posts: bool = True, color=RAIL, height: float = RAILING) -> None:
    """Between two points (s, y, t): three rails on posts."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    up = lambda h: np.array((0.0, h, 0.0))
    for h, thick in ((height, 0.07), (height * 0.62, 0.035), (height * 0.3, 0.035)):
        f.both([a + up(h - thick), b + up(h - thick), b + up(h + thick), a + up(h + thick)], color)
    if posts:
        count = max(1, round(float(np.hypot(*(b - a)[[0, 2]])) / 2.4))
        for k in np.linspace(0, 1, count + 1):
            p = a + (b - a) * k
            f.box(p[0] - 0.04, p[0] + 0.04, p[1], p[1] + height, p[2] - 0.04, p[2] + 0.04, color, matte=True)


def _decks(f: Frame, s0: float, s1: float) -> None:
    """Both decks between two places: the slabs, the roads, the guideway between them, the walks and their fences."""
    f.box(s0, s1, LOWER - SLAB, LOWER - 0.02, -HALF, HALF, SOFT, matte=True)
    f.box(s0, s1, UPPER - SLAB, UPPER, -HALF, HALF, SOFT, matte=True)
    floor = lambda t0, t1, y, color: f.face([(s0, y, t1), (s1, y, t1), (s1, y, t0), (s0, y, t0)], color, matte=True)
    for k in (-1, 1):
        road, walk = sorted((k * 4.6, k * 11.7)), sorted((k * WALK[0], k * WALK[1]))
        floor(*road, LOWER + 0.02, ROAD)
        floor(*walk, LOWER + 0.02, PAVING)
        floor(*sorted((k * 0.5, k * 13.6)), UPPER + 0.02, ROAD)
        f.box(s0, s1, LOWER, LOWER + 1.0, *sorted((k * 4.1, k * 4.5)), SOFT, matte=True)
        f.box(s0, s1, LOWER, LOWER + 0.9, *sorted((k * 11.75, k * 12.05)), SOFT, matte=True)
        f.box(s0, s1, UPPER, UPPER + 1.1, *sorted((k * (HALF - 0.3), k * HALF)), WHITE, matte=True)
        for y in (LOWER + 1.35, LOWER + 1.8):
            f.box(s0, s1, y, y + 0.07, *sorted((k * 11.88, k * 11.95)), FENCE, matte=True)
    f.box(s0, s1, UPPER, UPPER + 0.9, -0.25, 0.25, SOFT, matte=True)


def _open(s: float) -> bool:
    """Whether the panel of the truss there is left out: beside a tower, at a place to look out from, at the stairs."""
    s_ = abs(s)
    return TOWER - 5 < s_ < TOWER + 5 or BALCONY[0] < s_ < BALCONY[1] or s_ > TRUSS - PANEL * 1.2


def rainbow_span(mesh: Mesh, m: dict) -> None:
    f = _frame(mesh, m)
    _decks(f, *m["s"])
    for k in (-1, 1):
        for y in (LOWER - 1.5, UPPER - 1.5):
            f.box(*m["s"], y, y + 1.2, k * PLANE - 0.45, k * PLANE + 0.45, WHITE, matte=True)
    for i in range(m["first"], m["first"] + m["panels"]):
        s0 = -TRUSS + i * PANEL
        s1, middle = s0 + PANEL, s0 + PANEL / 2
        for k in (-1, 1):
            t = k * PLANE
            if not _open(middle):
                a, b = (s0, LOWER - 0.6, t), (s1, UPPER - 1.1, t)
                if i % 2:
                    a, b = (s0, UPPER - 1.1, t), (s1, LOWER - 0.6, t)
                _bar(f, a, b, 0.75, 0.7, STEEL)
            if not _open(s0):
                f.box(s0 - 0.25, s0 + 0.25, LOWER - 0.4, UPPER - 1.4, t - 0.3, t + 0.3, STEEL, matte=True)
        if i % 2 == 0:
            # a lamp over either walk, and the lights along the cables
            for k in (-1, 1):
                f.box(middle - 0.6, middle + 0.6, UPPER - SLAB - 0.12, UPPER - SLAB - 0.02, k * 13.3 - 0.12, k * 13.3 + 0.12, (255, 240, 214), gain=1.6)
                y = cable(middle)
                f.box(middle - 0.28, middle + 0.28, y + 0.35, y + 0.95, k * PLANE - 0.28, k * PLANE + 0.28, LIGHTS[(i // 2) % 3], gain=2.4)
    count = max(1, m["panels"] // 2)
    ends = np.linspace(*m["s"], count + 1)
    marks = sorted({*ends, *(x for x in (-TOWER, TOWER) if m["s"][0] < x < m["s"][1])})
    for a, b in zip(marks[:-1], marks[1:]):
        for k in (-1, 1):
            f.tube((a, cable(a), k * PLANE), (b, cable(b), k * PLANE), 0.42, 0.42, WHITE, 6, matte=True, caps=False)


def _balconies(f: Frame, m: dict) -> None:
    """The places to look out from beside the towers."""
    b0, b1, out = BALCONY
    for j in (-1, 1):
        s0, s1 = sorted((j * b0, j * b1))
        if not m["s"][0] <= (s0 + s1) / 2 < m["s"][1]:
            continue
        for k in (-1, 1):
            t0, t1 = sorted((k * WALK[1], k * out))
            f.box(s0, s1, LOWER - 0.5, LOWER + 0.02, t0, t1, SOFT, matte=True)
            f.face([(s0, LOWER + 0.03, t1), (s1, LOWER + 0.03, t1), (s1, LOWER + 0.03, t0), (s0, LOWER + 0.03, t0)], PAVING, matte=True)
            _railing(f, (s0, LOWER, k * out), (s1, LOWER, k * out))
            for s in (s0, s1):
                _railing(f, (s, LOWER, k * WALK[1]), (s, LOWER, k * out))
                f.beam([(s, LOWER - 3.6, k * (PLANE + 0.2)), (s, LOWER - 0.9, k * (out - 0.3))], 0.3, 0.4, WHITE, matte=True)


def rainbow_fine(mesh: Mesh, m: dict) -> None:
    """What is too thin to be seen from afar: the railings of the walk and the hangers of the cables."""
    f = _frame(mesh, m)
    _balconies(f, m)
    for k in (-1, 1):
        # over the anchorages, beside the pieces at the two ends
        for a, b in ((TRUSS, BLOCK[1]),) if m["s"][1] > TRUSS - 1 else ():
            _railing(f, (a, LOWER, k * (WALK[1] + 0.02)), (b, LOWER, k * (WALK[1] + 0.02)))
    for i in range(m["first"], m["first"] + m["panels"]):
        s0 = -TRUSS + i * PANEL
        middle = s0 + PANEL / 2
        if middle < PORCH[1] or BALCONY[0] < abs(middle) < BALCONY[1]:
            continue
        for k in (-1, 1):
            _railing(f, (s0, LOWER, k * (WALK[1] + 0.02)), (s0 + PANEL, LOWER, k * (WALK[1] + 0.02)))
    for i in range(m["first"], m["first"] + m["panels"] + (m["s"][1] > TRUSS - 1)):
        s = -TRUSS + i * PANEL
        if abs(abs(s) - TOWER) < 8 or abs(s) > BLOCK[0] - 12:
            continue
        for k in (-1, 1):
            f.tube((s, UPPER - 0.4, k * PLANE), (s, cable(s) - 0.3, k * PLANE), 0.09, 0.09, WHITE, 4, matte=True, caps=False)


def rainbow_tower(mesh: Mesh, m: dict) -> None:
    f = _frame(mesh, m)
    s = sum(m["s"]) / 2
    inner, outer, half = LEG
    # the footing in the water
    f.prism([(s - 11, -27), (s + 11, -27), (s + 11, 27), (s - 11, 27)], 0.0, 3.2, STONE_DARK, matte=True)
    f.prism([(s - 7, -23), (s + 7, -23), (s + 7, 23), (s - 7, 23)], 3.2, 6.5, STONE, matte=True)
    lean = lambda y: 1.4 * (LOWER - y) / LOWER if y < LOWER else -2.4 * (y - UPPER) / (TOP - UPPER) if y > UPPER else 0.0
    slim = lambda y: 1.15 - 0.3 * y / TOP
    for k in (-1, 1):
        middle, wide = (inner + outer) / 2, (outer - inner) / 2
        heights = [6.5, 26.0, LOWER - 6, UPPER + 2, 78.0, 100.0, TOP]
        rows = []
        for y in heights:
            c, w, d = k * (middle + lean(y)), wide * (1.12 - 0.2 * y / TOP), half * slim(y)
            # the corners are cut
            e = 0.7
            rows.append([(s - d, y, c - w + e), (s - d, y, c + w - e), (s - d + e, y, c + w), (s + d - e, y, c + w), (s + d, y, c + w - e),
                         (s + d, y, c - w + e), (s + d - e, y, c - w), (s - d + e, y, c - w)])
        for a, b in zip(rows[:-1], rows[1:]):
            for i in range(8):
                j = (i + 1) % 8
                f.face([a[i], a[j], b[j], b[i]], WHITE, gain=FLOODLIT)
        f.face(rows[-1], WHITE, matte=True)
        # the saddle that the cable runs over
        f.box(s - 2.6, s + 2.6, TOP - 6.5, TOP + 0.8, k * PLANE - 0.9, k * PLANE + 0.9, WHITE, matte=True)
    reach = lambda y: inner + lean(y) + 1.2
    for y0, y1, deep in ((LOWER - 9.0, LOWER - 3.2, 2.2), (84.0, 88.6, 1.7), (TOP - 7.0, TOP - 1.0, 1.7)):
        r = reach(y0)
        f.box(s - deep, s + deep, y0, y1, -r, r, WHITE, gain=FLOODLIT)
        # the haunches in the corners
        for k in (-1, 1):
            for low in ((True, False) if y0 > UPPER else (False,)):
                y, end = (y0, y0 - 3.4) if low else (y1, y1 + 3.0)
                if not low and y0 > 100:
                    continue
                tri = [(y, k * (r - 1.0)), (y, k * (r - 5.0)), (end, k * (r - 1.0))]
                for side in (-1, 1):
                    f.both([(s + side * deep * 0.9, a, t) for a, t in tri], WHITE, gain=FLOODLIT)
                a, b = tri[1], tri[2]
                f.both([(s - deep * 0.9, *a), (s + deep * 0.9, *a), (s + deep * 0.9, *b), (s - deep * 0.9, *b)], WHITE, gain=FLOODLIT)


def rainbow_block(mesh: Mesh, m: dict) -> None:
    """An anchorage: the block of concrete that holds the cables, with the decks on it."""
    f = _frame(mesh, m)
    s0, s1 = m["s"]
    k = m["side"]
    top = LOWER - SLAB
    f.box(s0, s1, 0.0, top, -FLANK, FLANK, STONE)
    f.box(s0 - 0.5, s1 + 0.5, 0.0, 2.6, -FLANK - 0.1, FLANK + 0.1, STONE_DARK, matte=True)
    face = s0 if k > 0 else s1  # the side towards the water
    for t in np.linspace(-15, 15, 6):
        a, b = sorted((face, face - k * 0.6))
        f.box(a, b, 2.6, top, t - 0.6, t + 0.6, STONE_DARK, matte=True)
    _decks(f, s0, s1)
    for j in (-1, 1):
        # what carries the upper deck, and the houses the cables end in
        for s in np.linspace(s0 + 8, s1 - 8, 4):
            f.box(s - 0.8, s + 0.8, top, UPPER - SLAB, *sorted((j * 15.2, j * 16.8)), SOFT, matte=True)
        a, b = sorted((face + k * 2.0, face + k * 26.0))
        f.box(a, b, top, UPPER + 5.0, *sorted((j * 15.2, j * 19.6)), STONE)
        f.box(s0, s1, top, LOWER, *sorted((j * WALK[1], j * 15.2)), STONE, matte=True)


def rainbow_stairs(mesh: Mesh, m: dict) -> None:
    """The stairs up the flank of the anchorage, with the landing before the walk."""
    f = _frame(mesh, m)
    k, path = m["side"], np.asarray(m["path"])
    t0, t1 = sorted((k * STAIRS[0], k * STAIRS[1]))
    for (sa, _, ya), (sb, _, yb) in zip(path[:-1], path[1:]):
        if yb > ya:
            steps = 60
            for i in range(steps):
                a, b = sa + (sb - sa) * i / steps, sa + (sb - sa) * (i + 1) / steps
                y0, y = ya + (yb - ya) * i / steps, ya + (yb - ya) * (i + 1) / steps
                f.face([(a, y, t1), (b, y, t1), (b, y, t0), (a, y, t0)], PAVING, matte=True)
                f.face([(a, y0, t0), (a, y0, t1), (a, y, t1), (a, y, t0)], (214, 182, 84) if i == 0 else (126, 128, 128), matte=True)
        else:
            f.face([(sa, ya, t1), (sb, yb, t1), (sb, yb, t0), (sa, ya, t0)], PAVING, matte=True)
        under = lambda y: max(y - 0.9, 0.0)
        f.face([(sa, under(ya), t0), (sb, under(yb), t0), (sb, under(yb), t1), (sa, under(ya), t1)], STONE_DARK, matte=True)
        for t in (t0, t1):
            f.both([(sa, under(ya), t), (sb, under(yb), t), (sb, yb + 0.12, t), (sa, ya + 0.12, t)], SOFT)
        _railing(f, (sa, ya, k * (STAIRS[1] - 0.05)), (sb, yb, k * (STAIRS[1] - 0.05)))
        _railing(f, (sa, ya, k * (STAIRS[0] + 0.05)), (sb, yb, k * (STAIRS[0] + 0.05)), posts=False)
        # the bracket under every landing
        if yb == ya:
            for s in (sa + 0.4, sb - 0.4):
                f.beam([(s, ya - 4.2, k * FLANK), (s, ya - 1.3, k * (STAIRS[1] - 0.2))], 0.4, 0.5, STONE, matte=True)
        f.box(sb - 0.5, sb + 0.5, yb + 2.7, yb + 2.85, k * STAIRS[0] - 0.1, k * STAIRS[0] + 0.1, (255, 240, 214), gain=1.6)
    # the gate at the foot that has the name on it (rainbow.py hangs the signs)
    s, sides = path[0][0] - 0.5, (k * (STAIRS[0] - 1.2), k * (STAIRS[1] + 1.2))
    for t in sides:
        f.box(s - 0.12, s + 0.12, 0.0, 5.0, t - 0.12, t + 0.12, WHITE, matte=True)
    f.box(s - 0.06, s + 0.1, 3.7, 4.85, *sorted(sides), (24, 60, 140), matte=True)
    # the landing: from the flank in to the walk
    a, b = PORCH
    inner, outer = sorted((k * WALK[1], k * STAIRS[1]))
    f.box(a, b, LOWER - 0.9, LOWER + 0.02, inner, outer, SOFT, matte=True)
    f.face([(a, LOWER + 0.03, outer), (b, LOWER + 0.03, outer), (b, LOWER + 0.03, inner), (a, LOWER + 0.03, inner)], PAVING, matte=True)
    _railing(f, (b, LOWER, k * WALK[1]), (b, LOWER, k * STAIRS[1]))
    _railing(f, (a, LOWER, k * STAIRS[1]), (b, LOWER, k * STAIRS[1]))
    _railing(f, (a, LOWER, k * WALK[1]), (a, LOWER, k * STAIRS[0]))
    for s in (a + 0.5, b - 0.5):
        f.beam([(s, LOWER - 7.5, k * FLANK), (s, LOWER - 1.4, k * (STAIRS[1] - 0.3))], 0.5, 0.6, STONE, matte=True)


def rainbow_pier(mesh: Mesh, m: dict) -> None:
    """A frame of four beams in the water that carries the road, the guideway, the expressway and the two walks."""
    f = Frame(mesh, *m["at"], m["along"], "rainbow")
    lower, upper, walk = m["lower"] - 1.4, m["upper"] - 1.4, m["walk"] - 0.6
    f.prism([(-6, -18), (6, -18), (6, 18), (-6, 18)], 0.0, 2.6, STONE_DARK, matte=True)
    for k in (-1, 1):
        t0, t1 = sorted((k * 12.55, k * 13.85))
        f.box(-1.5, 1.5, 2.6, upper, t0, t1, STONE, matte=True)
        f.beam([(0.0, walk - 1.0, k * 13.0), (0.0, walk - 0.6, k * (m["beside"] + 1.3))], 1.2, 0.6, STONE, matte=True)
    for y in (lower, upper):
        f.box(-1.5, 1.5, y - 2.2, y, -12.6, 12.6, STONE, matte=True)


def _course(m: dict) -> list:
    """The path of a walk with the way to its right at every point, as `loft` has it."""
    path = np.asarray(m["path"])
    ahead = np.gradient(path[:, :2], axis=0)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    return [[x, z, y, -az, ax] for (x, z, y), (ax, az) in zip(path, ahead)]


def rainbow_walkway(mesh: Mesh, m: dict) -> None:
    """The walk on its way down: a slab with railings (rainbow_rails)."""
    half = m["half"]
    outline = [(-half - 0.1, -0.6), (half + 0.1, -0.6), (half + 0.1, 0.03), (-half - 0.1, 0.03)]
    loft(Frame(mesh, 0.0, 0.0, (1.0, 0.0), "rainbow"), _course(m), outline, [SOFT, SOFT, PAVING, SOFT], (True, True))


def rainbow_rails(mesh: Mesh, m: dict) -> None:
    f, course = Frame(mesh, 0.0, 0.0, (1.0, 0.0), "rainbow"), _course(m)
    for a, b in zip(course[:-1], course[1:]):
        for k in (-m["half"], m["half"]):
            _railing(f, *[(x + nx * k, y, z + nz * k) for x, z, y, nx, nz in (a, b)])


def rainbow_platform(mesh: Mesh, m: dict) -> None:
    """Where the two walks meet under the road."""
    f = Frame(mesh, 0.0, 0.0, (1.0, 0.0), "rainbow")
    x0, z0, x1, z1 = m["box"]
    y = m["y"]
    f.box(x0, x1, y - 0.6, y + 0.02, z0, z1, SOFT, matte=True)
    f.face([(x0, y + 0.04, z1), (x1, y + 0.04, z1), (x1, y + 0.04, z0), (x0, y + 0.04, z0)], PAVING, matte=True)
    for z in np.linspace(z0 + 2, z1 - 2, 4):
        f.box(x0 + 1.8, x1 - 1.8, 0.0, y - 0.6, z - 0.7, z + 0.7, STONE, matte=True)
    _railing(f, (x1, y, z0), (x1, y, z1))
    _railing(f, (x0, y, z0 + 2.8), (x0, y, z1 - 2.8))
    _railing(f, (x0, y, z0), (x1, y, z0))
    assert abs(y - MEET) < 0.01


BUILDERS: dict = {build.__name__: build for build in (rainbow_span, rainbow_fine, rainbow_tower, rainbow_block, rainbow_stairs,
                                                      rainbow_pier, rainbow_walkway, rainbow_rails, rainbow_platform)}
