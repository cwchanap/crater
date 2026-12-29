"""Old houses of brick and stone, which Mita and Shirokane share: a library with a turret, and villas under flat roofs."""
import numpy as np

from common import ROOF
from drawing import Frame, Roof
from landmarks import uv1
from landmarks_shibuya import edges, parapet, roof
from masonry import PANE, PANE_LIT, lathe, opening, stone_walls
from meshes import Mesh, linear

BRICK, STONE, DOOR = (148, 76, 62), (222, 214, 200), (62, 44, 34)
SLATE, SLATE_EDGE, LEAD = (84, 92, 106), (62, 68, 80), (126, 142, 136)
# walls, trim and roof of a villa by its tone
TONES = {"white": ((232, 226, 214), (246, 243, 236), (150, 152, 150)), "cream": ((228, 214, 186), (240, 230, 208), (140, 136, 126))}
# how deep the library's reading room is, which lies along its front (m)
READING_ROOM = 15.5


def villa(mesh: Mesh, spec: dict) -> None:
    """Two storeys of cut stone, round their courts too, under a flat roof with a balustrade, and a dome if it has one."""
    wall, trim, lead = TONES[spec["tone"]]
    height, r = spec["height"], spec["dome"]
    for ring in spec["rings"]:
        stone_walls(mesh, ring, height, wall, trim, [(1.5, 4.7, 0.75, spec["tone"] == "white"), (7.0, 10.4, 0.75, False)], 3.5)
        parapet(mesh, ring, height, 0.9, trim)
        for edge in edges(ring):
            edge.box(mesh, 0.0, edge.length, 5.6, 6.0, 0.0, 0.3, trim)
    mesh.flat(spec["rings"], height, linear(lead), uv1(ROOF, "villa", 4.0))
    if not r:
        return
    f = Frame.of(mesh, spec, "villa")
    drum, crown = height + 3.1, height + 3.0 + r * 0.72
    lathe(f, (0.0, 0.0), [(r, height), (r, height + 2.6), (r + 0.35, height + 2.7), (r + 0.35, drum), (r, drum)], trim, 16)
    for k in np.arange(8) * np.pi / 4 + np.pi / 8:
        s, t = r * np.cos(k), r * np.sin(k)
        f.box(s - 0.3, s + 0.3, height + 0.7, height + 2.2, t - 0.3, t + 0.3, PANE, matte=True)
    lathe(f, (0.0, 0.0), [((r + 0.1) * np.cos(q), drum + r * 0.72 * np.sin(q)) for q in np.linspace(0, np.pi / 2, 7)], LEAD, 16)
    lathe(f, (0.0, 0.0), [(0.7, crown), (0.7, crown + 1.4), (0.05, crown + 2.4)], trim, 8)


def _gable(f: Frame, middle: float, front: float, half: float, deep: float, eaves: float) -> None:
    """The stepped gable over the library's door, with the great window in it."""
    peak = eaves + 6.4
    right = [(half, 0.0), (half, eaves + 0.6), (half - 1.1, eaves + 0.6), (half - 1.1, eaves + 2.2), (1.4, peak - 1.2), (1.4, peak)]
    ring = [(middle + s, y) for s, y in right] + [(middle - s, y) for s, y in reversed(right)]
    for (s0, y0), (s1, y1) in zip(ring, ring[1:]):
        f.face([(s0, y0, front), (s0, y0, front - deep), (s1, y1, front - deep), (s1, y1, front)], STONE if y0 > eaves else BRICK, matte=True)
    # its front in two parts that are each convex
    for part in (ring[:2] + ring[-2:], ring[2:-2]):
        f.face([(s, y, front) for s, y in part], BRICK, matte=True)
    for y in (4.6, eaves + 0.4):
        f.box(middle - half - 0.1, middle + half + 0.1, y, y + 0.35, front, front + 0.16, STONE, matte=True)
    for half_width, foot, head, out, color, gain in ((2.5, 5.4, 11.6, 0.06, STONE, 0.0), (2.15, 5.75, 11.25, 0.1, PANE_LIT, 0.3),
                                                     (1.6, 0.0, 3.9, 0.06, STONE, 0.0), (1.2, 0.0, 3.5, 0.1, DOOR, 0.0)):
        f.face([(s, y, front + out) for s, y in opening(middle, half_width, foot, head, True)], color, gain, matte=True)
    for s in (-0.75, 0.75):
        f.box(middle + s - 0.09, middle + s + 0.09, 5.75, 10.6, front + 0.1, front + 0.18, STONE, matte=True)
    f.box(middle - 2.15, middle + 2.15, 8.2, 8.4, front + 0.1, front + 0.18, STONE, matte=True)


def _turret(f: Frame, s: float, t: float, r: float) -> None:
    """Eight sides of brick with two tiers of windows under a pointed roof."""
    lathe(f, (s, t), [(r + 0.3, 0.0), (r + 0.3, 1.0), (r, 1.0), (r, 16.2)], BRICK, 8)
    lathe(f, (s, t), [(r + 0.12, 4.6), (r + 0.12, 5.0)], STONE, 8)
    lathe(f, (s, t), [(r, 16.2), (r + 0.5, 16.5), (r + 0.5, 17.2), (r + 0.2, 17.2)], STONE, 8)
    lathe(f, (s, t), [(r + 0.25, 17.2), (r * 0.52, 21.4), (0.08, 27.0)], SLATE, 8)
    for k in np.arange(8) * np.pi / 4:
        out, along = np.array((np.cos(k), np.sin(k))), np.array((np.sin(k), -np.cos(k)))
        for sill, head in ((5.8, 8.8), (10.6, 14.6)):
            for grow, off, color in ((0.2, 0.05, STONE), (0.0, 0.09, PANE)):
                shape = opening(0.0, 0.5 + grow, sill - grow, head + grow, True)
                at = [(s, t) + out * (r * np.cos(np.pi / 8) + off) + along * a for a, _ in shape]
                f.face([(p[0], y, p[1]) for p, (_, y) in zip(at, shape)], color, matte=True)


def library(mesh: Mesh, spec: dict) -> None:
    f = Frame.of(mesh, spec, "library")
    ring, eaves = spec["ring"], spec["eaves"]
    own = lambda points: (np.asarray(points, float) - f.o) @ np.stack((f.u, f.v), 1)
    stone_walls(mesh, ring, eaves, BRICK, STONE, [(1.4, 3.9, 0.6, False), (5.6, 10.0, 0.85, True)], 3.1)
    for edge in edges(ring):
        edge.box(mesh, 0.0, edge.length, 4.6, 5.0, 0.0, 0.18, STONE)
    roof(mesh, ring, eaves, SLATE_EDGE)
    (west, north), (east, south) = own(ring).min(axis=0), own(ring).max(axis=0)
    wings = [(west, south - READING_ROOM, south, 8.2)]
    if south - READING_ROOM - north > 5.0:
        wings.append((east - 16.0, north, south - READING_ROOM, 4.2))
    for s0, t0, t1, rise in wings:
        slope = Roof(f, s0, east, t0, t1, eaves, eaves + rise, over=0.45, lift=0.0, hip=0.0, sweep=1.0)
        slope.build(SLATE, SLATE_EDGE, STONE, plaster=BRICK, thick=0.3)
    _gable(f, *spec["gable"], eaves)
    x, z, r = spec["turret"]
    _turret(f, *own((x, z)), r)


BUILDERS: dict = {"villa": villa, "library": library}
