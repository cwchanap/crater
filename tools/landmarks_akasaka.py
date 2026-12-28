"""The models made by hand round Akasaka-mitsuke, put where monuments_akasaka.py has planned them."""
import numpy as np

import landmarks_shinjuku
from drawing import Frame, Roof
from masonry import lathe
from meshes import Mesh

WOOD, WOOD_DARK, BRONZE, STONE = (150, 112, 74), (112, 80, 52), (92, 118, 104), (176, 172, 162)
VERMILION, VERMILION_DARK, WHITE = (204, 66, 40), (160, 48, 32), (236, 232, 222)
COPPER, COPPER_DARK, GOLD = (104, 150, 128), (78, 116, 100), (222, 182, 82)
FOOT = (58, 62, 68)


def benkei_bridge(mesh: Mesh, spec: dict) -> None:
    for number, (a, b) in enumerate(np.asarray(spec["edges"], float)):
        length = float(np.linalg.norm(b - a))
        f = Frame(mesh, *a, (b - a) / length, f"benkei-{number}")
        f.box(0.0, length, 0.0, 0.18, -0.25, 0.25, STONE, matte=True)
        for y, half in ((0.5, 0.07), (0.8, 0.07), (1.1, 0.11)):
            f.box(0.0, length, y, y + 0.14, -half, half, WOOD, matte=True)
        for s in np.linspace(0.2, length - 0.2, 9):
            f.box(s - 0.17, s + 0.17, 0.0, 1.36, -0.17, 0.17, WOOD_DARK, matte=True)
            # the cap, shaped like an onion
            lathe(f, (s, 0.0), [(0.2, 1.36), (0.2, 1.56), (0.13, 1.62), (0.22, 1.76), (0.12, 1.92), (0.0, 2.02)], BRONZE, 8)


def sanno_torii(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, *spec["at"], spec["axis"], "sanno-torii")
    for k in (-1, 1):
        f.tube((k * 3.5, 0.0, 0.0), (k * 3.2, 6.6, 0.0), 0.36, 0.3, VERMILION, 12, matte=True)
        f.tube((k * 3.5, 0.0, 0.0), (k * 3.5, 0.5, 0.0), 0.46, 0.44, FOOT, 12, matte=True)
    f.box(-4.3, 4.3, 5.0, 5.42, -0.18, 0.18, VERMILION, matte=True)
    f.box(-4.7, 4.7, 6.5, 7.05, -0.3, 0.3, VERMILION, matte=True)
    f.box(-4.9, 4.9, 7.05, 7.25, -0.38, 0.38, FOOT, matte=True)
    f.box(-0.6, 0.6, 5.42, 6.5, -0.12, 0.12, GOLD, matte=True)
    # the gable that only this shrine's torii have
    for k in (-1, 1):
        f.beam([(k * 1.9, 7.2, 0.0), (0.0, 8.3, 0.0)], 0.44, 0.34, VERMILION, matte=True)
    f.box(-0.18, 0.18, 7.2, 8.7, -0.16, 0.16, VERMILION_DARK, matte=True)


def _hall(mesh: Mesh, spec: dict, key: str, wall, post, roof: tuple) -> None:
    """A hall on a stone platform: posts, white walls between them, doors with lamplight, and a sweeping roof."""
    f = Frame(mesh, *spec["middle"], spec["axis"], key)
    a, b = spec["half"]
    eave = spec["eave"]
    f.box(-a, a, 0.0, 0.7, -b, b, STONE, matte=True)
    f.box(-a + 1.2, a - 1.2, 0.7, eave, -b + 1.2, b - 1.2, wall, matte=True)
    for half, t in ((a, b), (b, a)):
        turned = half is b
        for s in np.arange(-half + 1.2, half - 1.0, 2.6):
            for k in (-1, 1):
                p = (k * (t - 1.2), s) if turned else (s, k * (t - 1.2))
                f.box(p[0] - 0.17, p[0] + 0.17, 0.7, eave, p[1] - 0.17, p[1] + 0.17, post, matte=True)
    f.box(-a + 1.0, a - 1.0, eave - 0.5, eave - 0.1, -b + 1.0, b - 1.0, post, matte=True)
    f.box(-1.6, 1.6, 1.0, 3.4, b - 1.22, b - 1.12, (255, 220, 160), gain=0.35)
    f.box(-1.6, 1.6, 1.0, 3.4, -b + 1.12, -b + 1.22, (255, 220, 160), gain=0.35)
    Roof(f, -a, a, -b, b, eave, eave + min(a, b) * 0.62, over=1.0).build(*roof, post, gold=GOLD)


def hie_shrine(mesh: Mesh, spec: dict) -> None:
    for number, hall in enumerate(spec["halls"]):
        _hall(mesh, hall, f"hie-{number}", WHITE, VERMILION, (COPPER, COPPER_DARK))


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "benkei_bridge": benkei_bridge, "sanno_torii": sanno_torii, "hie_shrine": hie_shrine}
