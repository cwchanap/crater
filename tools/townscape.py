"""The things of the town around Harajuku Station: the arches of Takeshita Street, the old station house and the
mirrored mouth of Tokyu Plaza."""
import numpy as np

from common import rng
from drawing import Frame
from meshes import Mesh

# sRGB
PINK, YELLOW, CYAN, RED = (255, 92, 160), (255, 214, 60), (70, 200, 255), (240, 62, 62)
GREEN, PURPLE, ORANGE = (92, 210, 112), (170, 112, 240), (255, 150, 50)
BALLOONS = (PINK, YELLOW, CYAN, RED, PURPLE, GREEN, ORANGE)
CREAM, DARK, PLUM = (240, 236, 224), (40, 34, 40), (84, 52, 110)
PLASTER, TIMBER, SLATE_GREEN = (224, 220, 208), (70, 50, 40), (86, 134, 112)
WINDOW, LAMPLIGHT = (60, 74, 90), (250, 212, 148)
MIRRORS = ((214, 224, 236), (128, 150, 178), (236, 238, 242), (220, 196, 156), (96, 112, 140))


def _dial(f: Frame, s: float, y: float, t: float, radius: float, facing: int) -> None:
    """A lit clock face at (s, y, t) that looks towards +t (`facing` 1) or -t (-1), showing ten past ten."""
    ring = [(s + radius * np.cos(a) * facing, y + radius * np.sin(a), t) for a in np.linspace(0, 2 * np.pi, 13)[:-1]]
    f.face(ring, CREAM, 0.8)
    for angle, reach, wide in ((np.radians(145), 0.55, 0.09), (np.radians(30), 0.8, 0.06)):
        along = np.array((np.cos(angle) * facing, np.sin(angle)))
        side = np.array((-along[1], along[0])) * radius * wide * facing
        tip = along * radius * reach
        pts = [(-side[0], -side[1]), (tip[0] - side[0], tip[1] - side[1]),
               (tip[0] + side[0], tip[1] + side[1]), (side[0], side[1])]
        f.face([(s + ds, y + dy, t + 0.02 * facing) for ds, dy in pts], DARK)


def takeshita_arch(mesh: Mesh, spec: dict) -> None:
    """Two striped posts, the boards for the street's name, a clock, and balloons on a bow over them all."""
    f = Frame(mesh, spec["x"], spec["z"], spec["axis"], spec["model"])
    half = spec["half"]
    for side in (-1, 1):
        for i in range(8):
            f.tube((side * half, 0.8 * i, 0.0), (side * half, 0.8 * (i + 1), 0.0), 0.26, 0.26,
                   PINK if i % 2 else CREAM, 6, caps=i == 7)
    f.box(-half, half, 4.45, 5.55, -0.18, 0.18, PLUM)
    for y, color in ((4.35, CYAN), (5.55, YELLOW)):
        f.box(-half, half, y, y + 0.1, -0.22, 0.22, color, gain=1.3)
    f.box(-1.65, 1.65, 5.65, 6.65, -0.18, 0.18, PLUM)
    # the clock in its round frame
    for facing in (-1, 1):
        ring = [(0.78 * np.cos(a) * facing, 7.45 + 0.78 * np.sin(a), 0.14 * facing)
                for a in np.linspace(0, 2 * np.pi, 13)[:-1]]
        f.face(ring, PINK, 0.9)
        _dial(f, 0.0, 7.45, 0.17 * facing, 0.62, facing)
    f.box(-0.12, 0.12, 6.65, 6.75, -0.12, 0.12, DARK)

    def bow(s: float) -> float:
        return 6.5 + 2.3 * (1 - (s / half) ** 2)

    f.beam([(s, bow(s), 0.0) for s in np.linspace(-half, half, 13)], 0.12, 0.12, DARK, matte=True)
    g = rng("arch", spec["x"], spec["z"])
    s, i = -half, 0
    while s <= half + 1e-6:
        f.blob((s, bow(s) + 0.22 + 0.2 * (i % 2), 0.22 * (-1) ** i), 0.5 * g.uniform(0.85, 1.12),
               BALLOONS[i % len(BALLOONS)], f"{spec['x']}/{i}", squash=1.12, jitter=0.03, fine=False, gain=0.4)
        # even steps along the bow, which is steeper towards the posts
        s += 0.72 / np.hypot(1.0, 4.6 * s / half**2)
        i += 1
    for side in (-1, 1):
        for k, (ds, y, t) in enumerate(((0.35, 6.35, 0.25), (-0.3, 6.1, 0.35), (0.3, 6.0, -0.3), (-0.2, 6.5, -0.3))):
            f.blob((side * (half + ds * 0.6), y, t), 0.44, BALLOONS[(k * 2 + side) % len(BALLOONS)],
                   f"{spec['x']}/{side}/{k}", squash=1.12, jitter=0.03, fine=False, gain=0.4)


def harajuku_old_station(mesh: Mesh, spec: dict) -> None:
    """White walls in a dark timber frame, a green gabled roof and in its middle the clock turret with its spire."""
    f = Frame(mesh, spec["x"], spec["z"], spec["axis"], spec["model"])
    w, d = spec["w"] / 2, spec["d"] / 2
    eave, ridge, over = 4.2, 7.3, 0.55
    f.box(-w, w, 0.0, eave, -d, d, PLASTER)
    # each wall: a point of it `a` metres to the right of its middle, proud of it by `e`
    walls = {
        "front": (w, lambda a, e: (a, d + e)),
        "back": (w, lambda a, e: (-a, -d - e)),
        "right": (d, lambda a, e: (w + e, -a)),
        "left": (d, lambda a, e: (-w - e, a)),
    }

    def paint(at, corners, color, gain: float = 0.0, e: float = 0.05) -> None:
        """A flat shape of (a, y) on a wall. What lies over another is 5 cm further out, more than positions are
        rounded to in the tiles."""
        f.face([(at(a, e)[0], y, at(a, e)[1]) for a, y in corners], color, gain)

    def bar(at, a0, y0, a1, y1, color=TIMBER, gain: float = 0.0, e: float = 0.05) -> None:
        paint(at, [(a0, y0), (a1, y0), (a1, y1), (a0, y1)], color, gain, e)

    for name, (half, at) in walls.items():
        for y0, y1 in ((0.0, 0.45), (2.72, 2.94), (eave - 0.22, eave)):
            bar(at, -half, y0, half, y1, TIMBER if y0 else (120, 112, 104))
        bays = max(int(round(2 * half / 2.0)), 1)
        width = 2 * half / bays
        for i in range(bays + 1):
            a = -half + width * i
            bar(at, max(a - 0.09, -half), 0.45, min(a + 0.09, half), eave, e=0.06)
        for i in range(bays):
            a0, a1 = -half + width * i + 0.09, -half + width * (i + 1) - 0.09
            # braces in the upper storey, turned about from bay to bay
            low, high = (a0, a1) if i % 2 else (a1, a0)
            step = 0.2 if high > low else -0.2
            corners = [(low, 2.94), (low + step, 2.94), (high, eave - 0.22), (high - step, eave - 0.22)]
            paint(at, corners if high > low else corners[::-1], TIMBER)
            if name == "front" and abs(a0 + a1) / 2 < 1.5:
                bar(at, a0, 0.0, a1, 2.55, LAMPLIGHT, 0.55, 0.1)
                bar(at, (a0 + a1) / 2 - 0.05, 0.0, (a0 + a1) / 2 + 0.05, 2.55, e=0.15)
                continue
            bar(at, a0 + 0.25, 1.05, a1 - 0.25, 2.45, TIMBER, e=0.052)
            bar(at, a0 + 0.35, 1.15, a1 - 0.35, 2.35, LAMPLIGHT if i % 3 else WINDOW, 0.35 if i % 3 else 0.0, 0.1)
            bar(at, (a0 + a1) / 2 - 0.035, 1.15, (a0 + a1) / 2 + 0.035, 2.35, e=0.15)
            bar(at, a0 + 0.35, 1.93, a1 - 0.35, 2.0, e=0.15)
    # the roof, with its underside, its ridge and the two gable ends
    edge, low = d + over, eave - 0.15
    for k in (1, -1):
        slope = [(-(w + over) * k, low, edge * k), ((w + over) * k, low, edge * k),
                 ((w + over) * k, ridge, 0.0), (-(w + over) * k, ridge, 0.0)]
        f.face(slope, SLATE_GREEN, matte=True)
        f.face([(s, y - 0.14, t) for s, y, t in slope[::-1]], TIMBER, matte=True)
        f.face([(-(w + over) * k, low - 0.14, edge * k), ((w + over) * k, low - 0.14, edge * k),
                ((w + over) * k, low, edge * k), (-(w + over) * k, low, edge * k)], TIMBER, matte=True)
        gable = [(w * k, eave, d * k), (w * k, eave, -d * k), (w * k, ridge - 0.25, 0.0)]
        f.face(gable, PLASTER)
        f.box(w * k - 0.08, w * k + 0.08, eave, ridge - 0.4, -0.09, 0.09, TIMBER)
    f.box(-w - over, w + over, ridge - 0.08, ridge + 0.14, -0.14, 0.14, (58, 92, 80))
    # two small gables looking out of the front slope
    height = lambda t: ridge - (ridge - low) * t / edge
    for s in (-5.0, 5.0):
        front, top = 3.0, 6.35
        foot, back = height(front), edge * (ridge - top) / (ridge - low)
        f.face([(s - 1.0, foot, front), (s + 1.0, foot, front), (s, top, front)], PLASTER)
        f.face([(s - 0.3, foot + 0.15, front + 0.03), (s + 0.3, foot + 0.15, front + 0.03),
                (s + 0.3, foot + 0.6, front + 0.03), (s - 0.3, foot + 0.6, front + 0.03)], LAMPLIGHT, 0.4)
        f.face([(s + 1.2, foot - 0.1, front + 0.2), (s, top + 0.12, back), (s, top + 0.12, front + 0.2)],
               SLATE_GREEN, matte=True)
        f.face([(s - 1.2, foot - 0.1, front + 0.2), (s, top + 0.12, front + 0.2), (s, top + 0.12, back)],
               SLATE_GREEN, matte=True)
    _turret(f, d, eave)


def _turret(f: Frame, d: float, eave: float) -> None:
    """The square turret over the door, with clocks, and the eight-sided spire on it."""
    half, front, top = 1.6, d + 0.4, 9.2
    back = front - 2 * half
    middle = (front + back) / 2
    f.box(-half, half, eave, top, back, front, PLASTER)
    for y0, y1 in ((eave, eave + 0.25), (6.9, 7.1), (top - 0.25, top)):
        f.box(-half - 0.05, half + 0.05, y0, y1, back - 0.05, front + 0.05, TIMBER)
    for s in (-half, -half / 3, half / 3, half):
        for y0, y1 in ((eave, 6.9),):
            f.box(s - 0.08, s + 0.08, y0, y1, front, front + 0.04, TIMBER)
    for s in (-half, half):
        for t in (back, front):
            f.box(s - 0.11, s + 0.11, eave, top, t - 0.11, t + 0.11, TIMBER)
    _dial(f, 0.0, 8.05, front + 0.06, 0.72, 1)
    _dial(f, 0.0, 8.05, back - 0.06, 0.72, -1)
    # the spire flares out over the turret and runs up to a needle
    def ring(radius: float, y: float) -> list:
        return [(radius * np.cos(a), y, middle - radius * np.sin(a))
                for a in (np.arange(8) + 0.5) * np.pi / 4]

    levels = [ring(2.6, top - 0.1), ring(1.55, top + 0.85), ring(0.12, top + 4.4)]
    for low, high in zip(levels, levels[1:]):
        for i in range(8):
            j = (i + 1) % 8
            f.face([low[i], low[j], high[j], high[i]], SLATE_GREEN if i % 2 else (74, 120, 100), matte=True)
    f.face(levels[0][::-1], TIMBER, matte=True)
    f.tube((0.0, top + 4.3, middle), (0.0, top + 5.5, middle), 0.07, 0.04, DARK, 5)
    f.blob((0.0, top + 4.75, middle), 0.2, (200, 170, 90), "finial", squash=1.0, jitter=0.0, fine=False)
    f.both([(-0.5, top + 5.25, middle), (0.35, top + 5.3, middle), (0.55, top + 5.75, middle),
            (0.05, top + 5.45, middle)], DARK)


def omokado_mouth(mesh: Mesh, spec: dict) -> None:
    """A funnel of mirrors round the lit way up, broken into triangles whose outer rim leans out over one's head, and
    trees on the roof."""
    f = Frame(mesh, spec["x"], spec["z"], spec["axis"], spec["model"])
    half = spec["w"] / 2
    g = rng("omokado")
    # the jagged rim and the opening it narrows to, point for point from the left foot round to the right one, as
    # (s, y, t); nothing below 2.6 m stands out from the wall
    rim = [(-half, 0.0, 0.11), (-half - 0.3, 2.7, 0.11), (-half + 0.5, 5.6, 1.2), (-half - 0.1, 8.6, 1.5),
           (-2.4, 10.6, 1.8), (0.7, 9.2, 1.3), (3.0, 10.9, 1.8), (half + 0.2, 8.4, 1.5), (half - 0.6, 5.2, 1.1),
           (half + 0.2, 2.7, 0.11), (half, 0.0, 0.11)]
    mouth = [(-2.5, 0.0, 0.07), (-2.5, 2.3, 0.07), (-2.3, 3.6, 0.07), (-1.9, 4.6, 0.07), (-0.9, 5.3, 0.07),
             (0.3, 4.9, 0.07), (1.5, 5.4, 0.07), (2.2, 4.4, 0.07), (2.4, 3.2, 0.07), (2.5, 2.2, 0.07),
             (2.5, 0.0, 0.07)]
    middle = []
    for (s0, y0, t0), (s1, y1, _) in zip(rim, mouth):
        k = g.uniform(0.4, 0.62)
        y = y0 + (y1 - y0) * k
        middle.append((s0 + (s1 - s0) * k + g.uniform(-0.5, 0.5), y, 0.1 if y < 2.7 else t0 * g.uniform(0.15, 0.75)))
    # pale mirrors towards the rim, darker ones and warm reflections of the way in towards the opening
    for outer, inner, shades in ((rim, middle, (0, 2, 3, 1)), (middle, mouth, (1, 4, 3, 4))):
        for i in range(len(rim) - 1):
            a, b, c, d = outer[i], outer[i + 1], inner[i + 1], inner[i]
            for tri in ((a, d, c), (a, c, b)) if i % 2 else ((a, d, b), (b, d, c)):
                shade = shades[g.randrange(len(shades))]
                f.face(list(tri), MIRRORS[shade], 0.35 if shade == 3 else 0.0, matte=True)
    # the sides of the funnel, back to the wall
    for a, b in zip(rim, rim[1:]):
        f.face([a, b, (b[0], b[1], 0.02), (a[0], a[1], 0.02)], MIRRORS[4], matte=True)
    # the way in: the light behind, and an escalator climbing into it on either side of the stairs
    f.face([(s, y, t) for s, y, t in mouth[::-1]], LAMPLIGHT, 0.65)
    for k in (-1, 1):
        f.face([(k * 1.5 - 0.6, 0.0, 0.09), (k * 1.5 + 0.6, 0.0, 0.09), (k * 0.5 + 0.35, 3.8, 0.09),
                (k * 0.5 - 0.35, 3.8, 0.09)], DARK)
    for n in range(8):
        y, wide = 0.12 + 0.46 * n, 0.95 - 0.09 * n
        f.face([(-wide, y, 0.095), (wide, y, 0.095), (wide, y + 0.08, 0.095), (-wide, y + 0.08, 0.095)], CREAM, 0.6)
    roof = spec["roof"]
    for n, (s, t) in enumerate(spec["trees"]):
        f.tube((s, roof, t), (s, roof + 1.8, t), 0.18, 0.12, (100, 78, 60), 5, caps=False)
        f.blob((s, roof + 2.9, t), 2.0, (72, 118, 62) if n % 2 else (90, 132, 66), f"roof tree {n}", fine=False)


BUILDERS = {build.__name__: build for build in (takeshita_arch, harajuku_old_station, omokado_mouth)}
