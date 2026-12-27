"""The models made by hand round Kamata, put where monuments_kamata.py has planned them."""
import numpy as np

import landmarks_shinjuku
from drawing import Frame
from landmarks_ueno import ameyoko_arch
from meshes import Mesh

STEEL, GLAZING, LAMP, BLUE = (222, 226, 228), (196, 216, 222), (255, 236, 200), (40, 104, 170)


def lane_roof(mesh: Mesh, spec: dict) -> None:
    """A rounded roof of milky glass on white hoops, with lamps down its middle."""
    a, b = np.array(spec["from"]), np.array(spec["to"])
    length = float(np.linalg.norm(b - a))
    f = Frame(mesh, *a, (b - a) / length, "lane-roof")
    posts, eaves, spring, bays = spec["posts"], spec["eaves"], spec["spring"], spec["bays"]
    turn = np.linspace(-1, 1, 9)
    hoop = [(k * eaves, spring + 2.1 * (1 - k * k)) for k in turn]
    for i in range(bays + 1):
        s = i * length / bays
        for (t0, y0), (t1, y1) in zip(hoop[:-1], hoop[1:]):
            f.tube((s, y0, t0), (s, y1, t1), 0.07, 0.07, STEEL, 6, caps=False)
        f.tube((s, spring, -eaves), (s, spring, eaves), 0.05, 0.05, STEEL, 6)
        for k in (-1, 1):
            f.tube((s, 0.0, k * posts), (s, spring, k * posts), 0.09, 0.09, BLUE, 8)
        if i < bays:
            end = s + length / bays
            for (t0, y0), (t1, y1) in zip(hoop[:-1], hoop[1:]):
                f.both([(s, y0 + 0.08, t0), (s, y1 + 0.08, t1), (end, y1 + 0.08, t1), (end, y0 + 0.08, t0)], GLAZING, gain=0.35)
            middle = (s + end) / 2
            f.box(middle - 0.7, middle + 0.7, spring - 0.14, spring - 0.04, -0.12, 0.12, LAMP, gain=1.0)
    for k in (-1, 1):
        f.box(0.0, length, spring - 0.1, spring + 0.12, *sorted((k * eaves, k * (eaves - 0.2))), STEEL)


# with the gates of the station, which are Shinjuku's
BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "lane_roof": lane_roof, "ameyoko_arch": ameyoko_arch}
