"""The halls, torii and gravestones that precincts.py has planned."""
import numpy as np

from common import rng
from drawing import Frame, Roof
from meshes import Mesh

STONE, STONE_DARK, STEP = (168, 164, 156), (126, 124, 120), (188, 184, 176)
WHITE, GOLD, LAMPLIGHT = (232, 227, 214), (214, 176, 84), (255, 214, 150)
# of each kind: the posts, the panels between them, the roof, its ridges
LOOKS = {
    "temple": ((98, 74, 54), (122, 94, 68), (88, 94, 102), (62, 67, 74)),
    "copper": ((92, 70, 52), (118, 92, 66), (104, 148, 130), (78, 114, 100)),
    "shrine": ((134, 100, 68), (156, 122, 86), (100, 142, 124), (74, 108, 94)),
    "vermilion": ((198, 64, 42), (214, 206, 190), (84, 118, 106), (62, 90, 82)),
    "stone": (STONE, STONE, STONE, STONE_DARK),
}
GRAVES = ((150, 150, 152), (122, 124, 128), (176, 174, 168), (92, 94, 100), (164, 158, 148))
# m from the edge of the platform to the walls, between posts, and the height of the platform
AISLE, BAY, PLATFORM = 1.1, 2.7, 0.6


def hall(mesh: Mesh, spec: dict) -> None:
    """A hall on a stone platform: posts, white walls and panels between them, doors with lamplight, a sweeping roof, and a
    porch over the steps to the greater ones."""
    f = Frame(mesh, *spec["middle"], spec["axis"], spec["key"])
    (a, b), eave, ridge = spec["half"], spec["eave"], spec["ridge"]
    post, panel, roof, edge = LOOKS[spec["look"]]
    wing = spec.get("wing", False)
    f.box(-a, a, 0.0, PLATFORM, -b, b, STONE, matte=True)
    s1, t1 = a - AISLE, b - AISLE
    f.box(-s1, s1, PLATFORM, eave, -t1, t1, WHITE, matte=True)
    top = eave - 0.35
    for half, out, turned in ((s1, t1, False), (t1, s1, True)):
        bays = max(round(2 * half / BAY), 1)
        if wing:
            bays = max(bays // 2, 1)
        for k in (-1, 1):
            def piece(m0: float, m1: float, y0: float, y1: float, deep: float, colour, gain: float = 0.0) -> None:
                n0, n1 = sorted((k * (out - 0.02), k * (out + deep)))
                f.box(*((n0, n1, y0, y1, m0, m1) if turned else (m0, m1, y0, y1, n0, n1)), colour, gain, matte=not gain)

            front = not turned and k == 1 and not wing
            for i in range(bays + 1):
                m = -half + 2 * half * i / bays
                piece(m - 0.16, m + 0.16, PLATFORM, top, 0.16, post)
            for i in range(bays):
                m0, m1 = (-half + 2 * half * (i + j) / bays for j in (0, 1))
                doors = front and abs(m0 + m1) / 2 < min(half * 0.6, 5.0)
                if doors:
                    piece(m0 + 0.3, m1 - 0.3, PLATFORM + 0.15, min(3.3, top - 0.2), 0.06, LAMPLIGHT, 0.3)
                    middle = (m0 + m1) / 2
                    for m in (m0 + 0.75, middle, m1 - 0.75):
                        piece(m - 0.06, m + 0.06, PLATFORM, min(3.3, top - 0.2), 0.1, post)
                elif (i + (k > 0)) % 2 == 0 or front:
                    piece(m0 + 0.3, m1 - 0.3, PLATFORM + 0.1, min(3.0, top - 0.3), 0.06, panel)
            piece(-half - 0.16, half + 0.16, top - 0.1, top + 0.35, 0.2, post)
            if eave > 5.4:
                piece(-half - 0.1, half + 0.1, 3.4, 3.75, 0.18, post)
    if eave > 5.8 and not wing:
        skirt(f, s1, t1, 3.9, roof, edge, post)
    shrine = spec["look"] in ("shrine", "vermilion")
    drawn = Roof(f, -a, a, -b, b, eave, ridge, over=0.9, lift=0.35 if shrine else 0.55, hip=0.0 if shrine and min(a, b) < 5 else 0.45, coarse=wing)
    drawn.build(roof, edge, post, gold=None if wing else GOLD, plaster=WHITE)
    if shrine and not wing:
        _finials(f, drawn, post)
    if spec.get("porch"):
        _porch(f, b, *spec["porch"], min(eave - 0.3, 3.9), post, roof, edge)


def skirt(f: Frame, s1: float, t1: float, y: float, roof, edge, post, reach: float = 1.9, rise: float = 1.15, lift: float = 0.0) -> None:
    """The lower roof round a building that has two storeys, or looks as if it had; `lift` turns its corners up."""
    steps = 6 if lift else 1
    ring = lambda by: [(-s1 - by, -t1 - by), (-s1 - by, t1 + by), (s1 + by, t1 + by), (s1 + by, -t1 - by)]
    low, high = ring(reach), ring(0.0)
    for i in range(4):
        (p0, q0), (p1, q1), (h0, k0), (h1, k1) = low[i], low[(i + 1) % 4], high[i], high[(i + 1) % 4]
        for step in range(steps):
            a, b = step / steps, (step + 1) / steps
            outer = [(p0 + (p1 - p0) * w, y + lift * abs(2 * w - 1) ** 3, q0 + (q1 - q0) * w) for w in (a, b)]
            inner = [(h0 + (h1 - h0) * w, y + rise, k0 + (k1 - k0) * w) for w in (a, b)]
            under = [(s, v - 0.22, t) for s, v, t in outer]
            wall = [(s, y - 0.22, t) for s, _, t in inner]
            f.face([outer[0], outer[1], inner[1], inner[0]], roof, matte=True)
            f.face([under[0], under[1], outer[1], outer[0]], edge, matte=True)
            f.face([wall[0], wall[1], under[1], under[0]], post, matte=True)


def _finials(f: Frame, roof: Roof, wood) -> None:
    """The crossed timbers and the billets on the ridge of a shrine."""
    top, end = roof.height(1.0) + 0.3, roof.gable - 0.35
    for k in (-1, 1):
        for way in (-1, 1):
            f.beam([roof.at(k * end, top - 0.5, -way * 0.55), roof.at(k * end, top + 1.15, way * 0.75)], 0.16, 0.24, wood, matte=True)
    count = max(int(roof.gable / 1.4), 1) * 2 - 1
    for i in range(count):
        s = (i - (count - 1) / 2) * 1.5
        f.beam([roof.at(s, top + 0.1, -0.75), roof.at(s, top + 0.1, 0.75)], 0.28, 0.28, wood, matte=True)


def _porch(f: Frame, b: float, half: float, deep: float, off: float, eave: float, post, roof, edge) -> None:
    """The steps up to the doors, `deep` together, with a small roof over them on posts that stand `off` the platform."""
    for i in range(3):
        f.box(-half, half, 0.0, PLATFORM * (3 - i) / 3 - 0.03, b + deep * i / 3, b + deep * (i + 1) / 3, STEP, matte=True)
    out = b + off
    for k in (-1, 1):
        f.box(k * half - 0.16, k * half + 0.16, 0.0, eave - 0.2, out - 0.16, out + 0.16, post, matte=True)
        f.box(k * half - 0.3, k * half + 0.3, 0.0, 0.25, out - 0.3, out + 0.3, STONE_DARK, matte=True)
    f.box(-half - 0.3, half + 0.3, eave - 0.62, eave - 0.2, out - 0.14, out + 0.14, post, matte=True)
    s, y0, y1, t0, t1 = half + 0.8, eave - 0.2, eave + 0.95, out + 0.75, b - AISLE
    f.face([(-s, y0, t0), (s, y0, t0), (s, y1, t1), (-s, y1, t1)], roof, matte=True)
    f.face([(-s, y0 - 0.2, t0), (s, y0 - 0.2, t0), (s, y0, t0), (-s, y0, t0)], edge, matte=True)
    f.face([(-s, y1 - 0.2, t1), (s, y1 - 0.2, t1), (s, y0 - 0.2, t0), (-s, y0 - 0.2, t0)], post, matte=True)
    for k in (-1, 1):
        side = [(k * s, y0 - 0.2, t0), (k * s, y0, t0), (k * s, y1, t1), (k * s, y1 - 0.2, t1)]
        f.face(side if k < 0 else side[::-1], edge, matte=True)


def torii(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, *spec["at"], spec["axis"], "torii")
    half, height, colour = spec["half"], spec["height"], LOOKS[spec["look"]][0]
    cap = LOOKS[spec["look"]][3] if spec["look"] != "stone" else colour
    r = 0.055 * height
    for k in (-1, 1):
        f.tube((k * (half + 0.03 * height), 0.0, 0.0), (k * half * 0.94, height * 0.86, 0.0), r, r * 0.86, colour, 10, matte=True, caps=False)
        f.tube((k * (half + 0.03 * height), 0.0, 0.0), (k * (half + 0.03 * height), 0.35, 0.0), r * 1.5, r * 1.4, STONE_DARK, 10, matte=True)
    f.box(-half * 1.22, half * 1.22, height * 0.68, height * 0.75, -r * 0.55, r * 0.55, colour, matte=True)
    f.box(-0.18, 0.18, height * 0.75, height * 0.87, -r * 0.5, r * 0.5, colour, matte=True)
    s, lift = half * 1.42, height * 0.03
    f.beam([(-s, height * 0.86 + lift, 0.0), (-s * 0.5, height * 0.86, 0.0), (s * 0.5, height * 0.86, 0.0), (s, height * 0.86 + lift, 0.0)],
           r * 1.7, height * 0.075, colour, matte=True)
    f.beam([(-s * 1.05, height * 0.935 + lift, 0.0), (-s * 0.5, height * 0.935, 0.0), (s * 0.5, height * 0.935, 0.0), (s * 1.05, height * 0.935 + lift, 0.0)],
           r * 2.4, height * 0.05, cap, matte=True)


def graves(mesh: Mesh, spec: dict) -> None:
    """Rows of stones, each row on one long plinth."""
    for x0, z0, x1, z1, count in spec["rows"]:
        g = rng("graves", x0, z0)
        way = np.subtract((x1, z1), (x0, z0))
        length = float(np.linalg.norm(way))
        f = Frame(mesh, x0, z0, way / length, "graves")
        f.box(0.0, length, 0.0, 0.32, -0.5, 0.5, STONE_DARK if g.random() < 0.4 else STONE, matte=True)
        for i in range(count):
            s, w, h = (i + 0.5) * length / count, g.uniform(0.17, 0.26), g.uniform(0.75, 1.5)
            f.box(s - w, s + w, 0.32, 0.32 + h, -w, w, g.choice(GRAVES), matte=True)


BUILDERS: dict = {"hall": hall, "torii": torii, "graves": graves}
