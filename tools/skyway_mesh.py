"""Draws the ways up in the air that skyways.py plans: guideways, the beams of the monorail, climbing roads, their piers, and
the frames that carry a station over the trains."""
import numpy as np

from drawing import Frame
from meshes import Mesh

CONCRETE, SOFFIT, ROADWAY, TROUGH, BEAM = (168, 166, 160), (140, 138, 133), (92, 93, 97), (146, 145, 140), (186, 185, 180)
# m: how thick the sides of a way are, the beam on its piers, and the posts and beams of a frame
SIDE, CROSSBEAM, CROSSBEAM_WIDE, POST = 0.35, 1.3, 1.9, 0.5
FLOORS = {"guideway": TROUGH, "road": ROADWAY, "expressway": ROADWAY}


def loft(f: Frame, path: list, outline: list, colours: list, ends: tuple = (False, False)) -> None:
    """A body whose section is `outline`, (to the right, up) points counter-clockwise for someone on the way, along `path`:
    x, z, height and the unit vector to the right, per point. A colour for each side of the outline."""
    rows = [[(x + nx * d, y + h, z + nz * d) for d, h in outline] for x, z, y, nx, nz in path]
    count = len(outline)
    for a, b in zip(rows[:-1], rows[1:]):
        for j in range(count):
            k = (j + 1) % count
            f.face([a[k], a[j], b[j], b[k]], colours[j], matte=True)
    if ends[0]:
        f.face(rows[0], CONCRETE, matte=True)
    if ends[1]:
        f.face(rows[-1][::-1], CONCRETE, matte=True)


def trough(half: float, deep: float, side: float, floor) -> tuple[list, list]:
    """The section of a deck with a wall along either edge, and the colours of its sides."""
    inner = half - SIDE
    outline = [(-half, -deep), (half, -deep), (half, side), (inner, side), (inner, 0.0), (-inner, 0.0), (-inner, side), (-half, side)]
    return outline, [SOFFIT, CONCRETE, CONCRETE, CONCRETE, floor, CONCRETE, CONCRETE, CONCRETE]


def skyway(mesh: Mesh, m: dict) -> None:
    f = Frame(mesh, 0.0, 0.0, (1.0, 0.0), "skyway")
    half, deep = m["half"], m["deep"]
    if m["kind"] == "beams":
        for k in (-1.85, 1.85):
            outline = [(k - 0.42, -deep), (k + 0.42, -deep), (k + 0.42, 0.0), (k - 0.42, 0.0)]
            loft(f, m["path"], outline, [SOFFIT, BEAM, BEAM, BEAM], tuple(m["ends"]))
    else:
        loft(f, m["path"], *trough(half, deep, m["side"], FLOORS[m["kind"]]), tuple(m["ends"]))
    # the banks it starts and ends on
    for i, j in m["banks"]:
        row = m["path"][i:j + 1]
        left, right = ([(x + nx * k, z + nz * k, y - deep) for x, z, y, nx, nz in row] for k in (-half, half))
        for edge, k in ((left, -1), (right, 1)):
            for (x0, z0, y0), (x1, z1, y1) in zip(edge[:-1], edge[1:]):
                if max(y0, y1) > 0:
                    f.face([(x0, 0.0, z0), (x1, 0.0, z1), (x1, max(y1, 0.0), z1), (x0, max(y0, 0.0), z0)][::k], CONCRETE, matte=True)
        for (x0, z0, y), (x1, z1, _) in ((left[0], right[0]), (left[-1], right[-1])):
            if y > 1.0:
                f.both([(x0, 0.0, z0), (x1, 0.0, z1), (x1, y, z1), (x0, y, z0)], CONCRETE)
    for pier in m["piers"]:
        under = pier["under"]
        for x, z, r in pier["legs"]:
            ring = [(x + r * np.cos(t), z + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 8, endpoint=False)]
            f.prism(ring, 0.0, under - CROSSBEAM, CONCRETE, matte=True)
        a, b = np.reshape(pier["beam"], (2, 2))
        along = (b - a) / np.linalg.norm(b - a)
        wide = np.array((-along[1], along[0])) * CROSSBEAM_WIDE / 2
        f.prism([a - wide, a + wide, b + wide, b - wide], under - CROSSBEAM, under, CONCRETE, matte=True)
    # the frames under a station: a post on either side of the way, and a beam between them
    for x, z, y, nx, nz, top in m["frames"]:
        inner, foot = half - SIDE, y + m["side"]
        wide = np.array((-nz, nx)) * POST / 2
        for s0, s1, low in ((-half, -inner, foot), (inner, half, foot), (-inner, inner, top - POST)):
            a, b = (np.array((x + nx * s, z + nz * s)) for s in (s0, s1))
            f.prism([a - wide, a + wide, b + wide, b - wide], low, top, CONCRETE, matte=True)


BUILDERS: dict = {"skyway": skyway}
