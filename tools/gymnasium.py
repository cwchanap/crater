"""The Yoyogi National Gymnasiums (Kenzo Tange, 1964): steel roofs that hang from concrete masts over low stands.

The plan side (monuments_harajuku.py) gives each roof its rim and, a little inside it, the foot of the stands, both as
[s, t] points in the model's axes running clockwise seen from above.
"""
import numpy as np

from drawing import Frame
from meshes import Mesh

# sRGB
STEEL, STEEL_DARK, RIDGE = (122, 144, 142), (110, 132, 132), (86, 106, 108)
CONCRETE, CONCRETE_DARK, RIM = (188, 184, 174), (150, 146, 138), (206, 202, 190)
GLASS_DARK, GLOW = (58, 74, 86), (250, 214, 150)
# a faint glow that traces the roof's edges against the night sky
EDGE_GLOW, CABLE_GLOW = 0.3, 0.55
# the top of the vertical foot of the stands, from where they lean out
PLINTH = 3.0


def _shell(f: Frame, ridge: list, rim: list, foot: list, sag: float = 1.8, across: int = 7) -> None:
    """One roof and the stands under it. `ridge`, `rim` (s, y, t) and `foot` (s, t) have a point each for every rib."""
    ridge, rim = np.asarray(ridge, float), np.asarray(rim, float)

    def slope(i: int, w: float) -> tuple:
        """A point of the hanging roof: steep under the ridge, all but level at the rim."""
        p = ridge[i] + (rim[i] - ridge[i]) * w
        p[1] = rim[i][1] + (ridge[i][1] - rim[i][1]) * (1 - w) ** sag
        return tuple(p)

    levels = np.linspace(0.0, 1.0, across)
    for i in range(len(rim) - 1):
        for w0, w1 in zip(levels[:-1], levels[1:]):
            f.face([slope(i, w0), slope(i + 1, w0), slope(i + 1, w1), slope(i, w1)],
                   STEEL if i % 2 else STEEL_DARK, matte=True)
    low = lambda p, by: (p[0], p[1] - by, p[2])
    for i in range(len(rim) - 1):
        a, b = rim[i], rim[i + 1]
        # the edge beam
        f.face([low(b, 1.3), low(a, 1.3), tuple(a), tuple(b)], RIM, EDGE_GLOW)
        fa, fb = foot[i], foot[i + 1]
        ya, yb = max(a[1] - 1.3, 2.0), max(b[1] - 1.3, 2.0)
        # where the stands meet the roof, a little inside the edge beam
        ta = np.array((a[0] * 0.8 + fa[0] * 0.2, ya, a[2] * 0.8 + fa[1] * 0.2))
        tb = np.array((b[0] * 0.8 + fb[0] * 0.2, yb, b[2] * 0.8 + fb[1] * 0.2))
        pa, pb = min(PLINTH, ya), min(PLINTH, yb)
        f.face([(fb[0], 0.0, fb[1]), (fa[0], 0.0, fa[1]), (fa[0], pa, fa[1]), (fb[0], pb, fb[1])], CONCRETE_DARK)
        # the stands lean outwards, with a strip of windows high under the roof
        def lean(k: float) -> list:
            return [(fb[0] + (tb[0] - fb[0]) * k, pb + (tb[1] - pb) * k, fb[1] + (tb[2] - fb[1]) * k),
                    (fa[0] + (ta[0] - fa[0]) * k, pa + (ta[1] - pa) * k, fa[1] + (ta[2] - fa[1]) * k)]

        if min(ya, yb) > PLINTH + 3.0:
            bands = [(0.0, 0.66, CONCRETE, 0.0), (0.66, 0.84, GLASS_DARK, 0.0), (0.84, 1.0, CONCRETE, 0.0)]
            if i % 3 == 0:
                bands[1] = (0.66, 0.84, GLOW, 0.45)
        else:
            bands = [(0.0, 1.0, CONCRETE, 0.0)]
        for k0, k1, color, gain in bands:
            (b0, a0), (b1, a1) = lean(k0), lean(k1)
            f.face([b0, a0, a1, b1], color, gain)
        f.face([low(a, 1.3), low(b, 1.3), tuple(tb), tuple(ta)], CONCRETE_DARK, matte=True)


def _entrance(f: Frame, start, end, height, pitch: float = 3.2) -> None:
    """The glazed wall of an entrance under a ridge, from `start` to `end` (s, t) with the outside on its right seen
    from above; `height(w)` is its top at w along."""
    count = max(int(np.hypot(end[0] - start[0], end[1] - start[1]) / pitch), 1)
    at = lambda w: (start[0] + (end[0] - start[0]) * w, start[1] + (end[1] - start[1]) * w)
    for i in range(count):
        w0, w1 = i / count, (i + 1) / count
        (s0, t0), (s1, t1) = at(w0), at(w1)
        y0, y1 = max(height(w0), 2.6), max(height(w1), 2.6)
        # lit doors below, dark glass above
        door = min(3.2, y0, y1)
        f.face([(s0, 0.0, t0), (s1, 0.0, t1), (s1, door, t1), (s0, door, t0)], GLOW, 0.5, matte=True)
        f.face([(s0, door, t0), (s1, door, t1), (s1, y1, t1), (s0, y0, t0)], GLASS_DARK, matte=True)
        f.tube((s0, 0.0, t0), (s0, y0, t0), 0.22, 0.22, CONCRETE, 4, caps=False)
    (s0, t0), (s1, t1) = at(0.0), at(1.0)
    f.beam([(s0, 3.1, t0), (s1, 3.1, t1)], 0.7, 0.4, RIM, matte=True)


def _mast(f: Frame, s: float, t: float, height: float, wide: float, deep: float) -> None:
    """A tapering concrete mast."""
    def ring(y: float, k: float) -> list:
        return [(s + a * wide * k / 2, y, t + b * deep * k / 2)
                for a, b in ((-0.6, -1.0), (-1.0, 0.0), (-0.6, 1.0), (0.6, 1.0), (1.0, 0.0), (0.6, -1.0))]

    levels = [ring(0.0, 1.0), ring(height * 0.55, 0.66), ring(height, 0.46)]
    for low, high in zip(levels, levels[1:]):
        for i in range(6):
            j = (i + 1) % 6
            f.face([low[i], low[j], high[j], high[i]], CONCRETE)
    f.face(levels[-1], CONCRETE)


def yoyogi_first(mesh: Mesh, spec: dict) -> None:
    """Two crescent roofs hung from two main cables that run from anchor to anchor over the two masts, open along the
    ridge between them. Each half is the other turned about the middle; `halves` has the rim and the foot of each and
    the ends of the glass wall under its cable."""
    f = Frame(mesh, spec["x"], spec["z"], spec["axis"], spec["model"])
    mast, top, sag, spread, anchor = spec["mast"], 37.0, 9.5, 9.0, 4.0

    def cable(s: float, tip: float) -> tuple:
        """(s, y, t) of the main cable of the half on the side of -t."""
        s = float(np.clip(s, tip, mast))
        if s < -mast:
            a = (s - tip) / (-mast - tip)
            return (s, anchor + (top - anchor) * a**1.5, -0.7)
        q = 1 - (s / mast) ** 2
        return (s, top - sag * q, -0.7 - spread * q)

    for turn, half in zip((1, -1), spec["halves"]):
        rim_plan, foot = half["rim"], half["foot"]
        tip = rim_plan[0][0] + 1.0
        widest = max(abs(t) for _, t in rim_plan)
        ridge, rim = [], []
        for s, t in rim_plan:
            y = 4.5 + 10.0 * min(abs(t) / widest, 1.0) ** 0.7
            if s > mast * 0.5:  # the rim stays high where it runs in to the mast
                y = max(y, 8.5)
            rim.append((s, y, t))
            ridge.append(cable(s, tip))
        turned = lambda points: [(turn * p[0], p[1], turn * p[2]) for p in points]
        _shell(f, turned(ridge), turned(rim), [(turn * s, turn * t) for s, t in foot])
        line = np.concatenate((np.linspace(tip, -mast, 8), np.linspace(-mast, mast, 25)[1:]))
        path = turned([cable(s, tip) for s in line])
        f.beam([(s, y - 0.3, t) for s, y, t in path], 1.5, 1.1, RIDGE, CABLE_GLOW)
        # past the far mast the two cables go on together to the other anchor
        _mast(f, turn * -mast, 0.0, top + 3.6, 8.0, 6.0)
        # the anchor block where the cable meets the ground
        for k, (y0, y1) in enumerate(((0.0, 2.4), (2.4, anchor + 0.4))):
            s0, s1 = sorted((turn * (tip - 1.0), turn * (tip + 6.0 - 2.5 * k)))
            f.box(s0, s1, y0, y1, -3.4 + k, 3.4 - k, CONCRETE if k else CONCRETE_DARK)
        # the glazed entrance under the cable, on the side the roof does not cover
        start, end = ((turn * s, turn * t) for s, t in half["glass"])
        height = lambda w, tip=tip: cable(tip + 6.0 + (-mast - tip - 6.0) * w, tip)[1] - 0.6
        _entrance(f, start, end, height)
        # the strip of roof that closes the gap between the glass and the cable
        line = np.linspace(tip + 6.0, -mast, 8)
        for s0, s1 in zip(line[:-1], line[1:]):
            a, b = cable(s0, tip), cable(s1, tip)
            wall = lambda p: (p[0], max(p[1] - 0.6, 2.6), 1.4 + (p[0] - tip - 6.0) / (-mast - tip - 6.0) * 1.2)
            f.both(turned([wall(a), wall(b), b, a]), STEEL_DARK)
    # the skylight between the cables, ribbed and lamplit
    line = np.linspace(-mast, mast, 25)
    for i, (s0, s1) in enumerate(zip(line[:-1], line[1:])):
        a, b = cable(s0, -mast - 1), cable(s1, -mast - 1)
        pts = [(s0, a[1] - 0.5, -a[2]), (s1, b[1] - 0.5, -b[2]), (s1, b[1] - 0.5, b[2]), (s0, a[1] - 0.5, a[2])]
        f.face(pts, GLOW if i % 4 else STEEL, 0.4 if i % 4 else 0.0, matte=True)


def yoyogi_second(mesh: Mesh, spec: dict) -> None:
    """One mast and a roof wound round it like a shell: the main cable falls from the mast to the anchor at the tip of
    the tail, and the roof hangs from both down to the round rim."""
    f = Frame(mesh, spec["x"], spec["z"], spec["axis"], spec["model"])
    rim_plan, foot = spec["rim"], spec["foot"]
    height, anchor = 30.0, 3.5
    mast, tip = np.array(spec["mast"]), np.array(rim_plan[0])
    lengths = np.concatenate(([0.0], np.cumsum(np.linalg.norm(np.diff(rim_plan, axis=0), axis=1))))
    reach = 0.3  # the share of the rim along which the cable is still on its way up

    def cable(w: float) -> tuple:
        """w from 0 at the anchor to 1 at the mast."""
        s, t = tip + (mast - tip) * w
        return (s, anchor + (height - anchor) * w**1.7, t)

    ridge, rim = [], []
    for (s, t), share in zip(rim_plan, lengths / lengths[-1]):
        ridge.append(cable(min(share / reach, 1.0)))
        rim.append((s, 4.2 + 5.0 * min(share / 0.2, 1.0), t))
    _shell(f, ridge, rim, foot, sag=1.6)
    path = [cable(w) for w in np.linspace(0, 1, 10)]
    f.beam([(s, y - 0.2, t) for s, y, t in path], 1.1, 0.9, RIDGE, CABLE_GLOW)
    # the roof closes over the mast head with a last fold down to the notch beside the entrance
    _mast(f, float(mast[0]), float(mast[1]), height + 5.0, 4.6, 4.6)
    notch = rim_plan[-1]
    foot_end, foot_tip = foot[-1], foot[0]
    heights = (anchor, 9.0, rim[-1][1] - 1.3)
    _entrance(f, foot_tip, foot_end, lambda w: float(np.interp(w, (0.0, 0.7, 1.0), heights)), 4.0)
    _entrance(f, (notch[0], notch[1]), (float(mast[0]), float(mast[1])),
              lambda w: rim[-1][1] + (height - 1.0 - rim[-1][1]) * w**1.6, 4.0)
    for k, (y0, y1) in enumerate(((0.0, 2.2), (2.2, anchor + 0.3))):
        f.box(tip[0] - 3.0 + k, tip[0] + 1.0 - k * 0.3, y0, y1, tip[1] - 2.2 + k * 0.6, tip[1] + 2.2 - k * 0.6,
              CONCRETE if k else CONCRETE_DARK)


BUILDERS = {build.__name__: build for build in (yoyogi_first, yoyogi_second)}
