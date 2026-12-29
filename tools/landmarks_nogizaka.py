"""The models made by hand round Nogizaka and Aoyama Cemetery, put where monuments_nogizaka.py has planned them."""
import numpy as np

from common import GLASS, ROOF
from drawing import Frame, Roof
from landmarks import uv1
from landmarks_shibuya import Front, face, roof, shell
from meshes import Mesh, linear

STONE, HEDGE = (150, 146, 136), (62, 88, 46)
GREEN, BLADE, BLADE_UNDER = (170, 206, 196), (206, 226, 220), (150, 176, 170)
TILE, TILE_EDGE, STEEL, DARK_GLASS = (92, 96, 104), (66, 70, 78), (58, 60, 66), (112, 124, 130)


def estate_wall(mesh: Mesh, spec: dict) -> None:
    """Fitted stone below, a dense hedge above."""
    f = Frame(mesh, 0.0, 0.0, (1.0, 0.0), "estate-wall")
    line, thick = np.asarray(spec["line"]), spec["thick"]
    for foot, height, width, colour in ((0.0, 1.2, thick, STONE), (1.2, spec["height"] - 1.2, thick - 0.2, HEDGE)):
        f.beam([(x, foot, z) for x, z in line], width, height, colour, matte=True)


def glass_wave(mesh: Mesh, spec: dict) -> None:
    """A curtain of green glass on a winding line, which runs from the left to the right of one who faces it, shaded by rows
    of glass blades from top to foot."""
    line, height, back = [tuple(p) for p in spec["line"]], spec["height"], spec["back"]
    paint = uv1(GLASS, "art-center", 3.6)
    along = 0.0
    for a, b in zip(line, line[1:]):
        front = Front(a, b)
        (px, pz), (qx, qz) = front.at(0.0, 0.0)[::2], front.at(front.length, 0.0)[::2]
        mesh.face([(px, 0.0, pz), (qx, 0.0, qz), (qx, height, qz), (px, height, pz)], linear(GREEN), [(along, 0.0), (along + front.length, 0.0),
                                                                                                     (along + front.length, height), (along, height)], [paint] * 4)
        along += front.length
        for y in np.arange(5.0, height - 0.5, 1.3):
            front.quad(mesh, 0.0, front.length, y, y + 0.16, 0.75, BLADE)
            face(mesh, [front.at(0.0, y + 0.16, 0.0), front.at(front.length, y + 0.16, 0.0), front.at(front.length, y + 0.16, 0.75), front.at(0.0, y + 0.16, 0.75)], (0, 1, 0), BLADE,
                 style=ROOF)
            face(mesh, [front.at(0.0, y, 0.0), front.at(front.length, y, 0.0), front.at(front.length, y, 0.75), front.at(0.0, y, 0.75)], (0, -1, 0), BLADE_UNDER, style=ROOF)
        front.box(mesh, 0.0, front.length, height - 0.5, height + 0.3, 0.0, 0.9, BLADE)
    roof(mesh, [(x, z) for x, z in line] + [(line[-1][0], back), (line[0][0], back)], height, (172, 176, 174))


def long_roofs(mesh: Mesh, spec: dict) -> None:
    """Halls of glass under gabled roofs that reach far out and low."""
    for i, (x0, z0, x1, z1, half, ridge) in enumerate(spec["roofs"]):
        f = Frame(mesh, (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0, z1 - z0), f"museum-{i}")
        long, eave = np.hypot(x1 - x0, z1 - z0) / 2, 5.4
        ring = [f.at(s, 0.0, t)[::2] for s, t in ((-long, -half), (-long, half), (long, half), (long, -half))]
        shell(mesh, ring, 0.0, eave + 0.5, DARK_GLASS, GLASS, f"museum-{i}")
        Roof(f, -long, long, -half, half, eave, ridge, over=1.8, lift=0.0, hip=0.0, sweep=1.0).build(TILE, TILE_EDGE, STEEL, plaster=STEEL, thick=0.25)


BUILDERS: dict = {"long_roofs": long_roofs, "estate_wall": estate_wall, "glass_wave": glass_wave}
