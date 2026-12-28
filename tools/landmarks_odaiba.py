"""The models of monuments_odaiba.py."""
import numpy as np

import rainbow_mesh
from drawing import Frame
from masonry import hull, lathe, skin
from meshes import Mesh

SILVER, SILVER_SHADE, PANE = (206, 211, 216), (190, 196, 203), (40, 54, 72)
COPPER, COPPER_DARK, STONE, STONE_DARK, GOLD = (126, 172, 154), (96, 140, 124), (186, 178, 164), (160, 152, 140), (224, 176, 72)
ARMOUR, ARMOUR_SHADE, JOINT, ACCENT, VISOR = (232, 234, 236), (206, 210, 216), (62, 66, 74), (214, 92, 40), (120, 230, 210)


def ball(mesh: Mesh, spec: dict) -> None:
    """A ball of titanium plates with a belt of windows, 32 m across."""
    f = Frame.of(mesh, spec, "ball")
    low, high = spec["from"], spec["to"]
    r, middle = (high - low) / 2, (high + low) / 2
    at = lambda k: (r * np.cos(k), middle + r * np.sin(k))
    belt = 0.13
    lathe(f, (0.0, 0.0), [at(k) for k in np.linspace(-np.pi / 2, -belt, 7)], [SILVER, SILVER_SHADE], 28)
    lathe(f, (0.0, 0.0), [(at(-belt)[0], at(-belt)[1]), (at(-belt)[0] - 0.5, at(-belt)[1]), (at(belt)[0] - 0.5, at(belt)[1]), (at(belt)[0], at(belt)[1])], PANE, 28)
    lathe(f, (0.0, 0.0), [at(k) for k in np.linspace(belt, np.pi / 2, 7)], [SILVER, SILVER_SHADE], 28)
    for y in (-0.62, 0.62):
        ring_r, ring_y = at(y)
        lathe(f, (0.0, 0.0), [(ring_r, ring_y - 0.35), (ring_r + 0.4, ring_y), (ring_r, ring_y + 0.35)], PANE, 28)


def _robe(f: Frame, rings: list, color, count: int = 14) -> None:
    """Cloth that hangs in folds: rings of (height, half width, half depth, how far they stand to the front, how deep the folds are)."""
    turn = -2 * np.pi * np.arange(count) / count
    made = [[(a * np.cos(k) * (1 + fold * (-1) ** i), y, off + b * np.sin(k) * (1 + fold * (-1) ** i)) for i, k in enumerate(turn)] for y, a, b, off, fold in rings]
    for low, high in zip(made, made[1:]):
        skin(f, low, high, [color, COPPER_DARK])
    f.face(made[-1], color, matte=True)


def liberty(mesh: Mesh, spec: dict) -> None:
    """The small sister of the statue in New York, twelve metres high from the foot of her base to the torch."""
    f = Frame.of(mesh, spec, "liberty")
    f.box(-2.7, 2.7, 0.0, 0.45, -2.7, 2.7, STONE_DARK)
    f.box(-2.2, 2.2, 0.45, 0.95, -2.2, 2.2, STONE)
    hull(f, (0.95, -1.65, 1.65, -1.65, 1.65), (4.3, -1.3, 1.3, -1.3, 1.3), STONE)
    f.box(-1.5, 1.5, 4.3, 4.6, -1.5, 1.5, STONE_DARK)
    f.box(-1.2, 1.2, 4.6, 4.95, -1.2, 1.2, STONE)
    foot = 4.95
    _robe(f, [(foot, 0.98, 0.84, 0.0, 0.05), (foot + 1.1, 0.86, 0.74, 0.0, 0.07), (foot + 2.3, 0.74, 0.62, 0.02, 0.07), (foot + 3.1, 0.68, 0.54, 0.04, 0.05),
              (foot + 3.9, 0.72, 0.52, 0.04, 0.03), (foot + 4.35, 0.62, 0.42, 0.0, 0.0), (foot + 4.55, 0.24, 0.24, 0.02, 0.0), (foot + 4.75, 0.2, 0.22, 0.05, 0.0)], COPPER)
    # the cloak falls from her left shoulder across to the right hip
    f.beam([(0.6, foot + 4.2, 0.36), (0.1, foot + 3.2, 0.62), (-0.55, foot + 2.2, 0.62)], 0.2, 0.34, COPPER_DARK, matte=True)
    f.blob((0.0, foot + 5.12, 0.08), 0.4, COPPER, "head", squash=1.1, jitter=0.0)
    lathe(f, (0.0, 0.05), [(0.42, foot + 5.28), (0.47, foot + 5.42), (0.36, foot + 5.46)], COPPER_DARK, 10)
    for k in np.linspace(np.radians(12), np.radians(168), 7):
        out = np.array((np.cos(k), 0.55, np.sin(k) * 0.35 + 0.1))
        a = np.array((np.cos(k) * 0.4, foot + 5.4, 0.05 + np.sin(k) * 0.4))
        f.tube(a, a + out * 0.72, 0.07, 0.01, COPPER, 4, matte=True, caps=False)
    # the torch in her right hand, the tablet on her left arm
    f.tube((-0.52, foot + 4.1, 0.0), (-0.92, foot + 5.2, 0.08), 0.2, 0.15, COPPER, 7, matte=True)
    f.tube((-0.92, foot + 5.15, 0.08), (-0.86, foot + 6.15, 0.14), 0.16, 0.1, COPPER, 7, matte=True)
    f.tube((-0.86, foot + 6.0, 0.14), (-0.86, foot + 6.62, 0.14), 0.07, 0.16, COPPER_DARK, 7, matte=True)
    lathe(f, (-0.86, 0.14), [(0.16, foot + 6.62), (0.27, foot + 6.66), (0.27, foot + 6.76), (0.13, foot + 6.8)], COPPER_DARK, 8)
    lathe(f, (-0.86, 0.14), [(0.1, foot + 6.78), (0.19, foot + 6.98), (0.12, foot + 7.2), (0.01, foot + 7.42)], GOLD, 7)
    f.tube((0.5, foot + 4.1, 0.0), (0.84, foot + 3.1, 0.16), 0.2, 0.16, COPPER, 7, matte=True)
    f.tube((0.84, foot + 3.12, 0.16), (0.62, foot + 3.2, 0.68), 0.16, 0.12, COPPER, 7, matte=True)
    hull(f, (foot + 2.95, 0.5, 1.02, 0.5, 0.62), (foot + 3.95, 0.62, 1.14, 0.2, 0.32), COPPER_DARK)


def robot(mesh: Mesh, spec: dict) -> None:
    """A giant robot of nobody's make, nearly twenty metres high, at ease before the shopping centre."""
    f = Frame.of(mesh, spec, "robot")
    f.prism([(5.4 * np.cos(k), 5.4 * np.sin(k)) for k in np.arange(8) * np.pi / 4 + np.pi / 8], 0.0, 0.45, (150, 152, 156), matte=True)
    for k in (-1, 1):
        flip = lambda a, b: (min(k * a, k * b), max(k * a, k * b))
        # foot, shin, knee, thigh
        hull(f, (0.45, *flip(1.0, 3.5), -1.5, 2.9), (1.75, *flip(1.35, 3.1), -1.2, 1.2), ARMOUR)
        hull(f, (0.45, *flip(1.1, 3.4), 2.9, 3.5), (1.0, *flip(1.3, 3.2), 2.7, 2.95), ACCENT)
        f.tube((k * 2.2, 1.6, 0.0), (k * 2.0, 10.4, 0.0), 0.55, 0.6, JOINT, 8, matte=True)
        hull(f, (1.9, *flip(1.15, 3.45), -1.5, 1.25), (4.6, *flip(1.05, 3.35), -1.55, 1.15), ARMOUR)
        hull(f, (4.6, *flip(1.05, 3.35), -1.55, 1.15), (6.5, *flip(1.3, 3.0), -1.0, 1.0), ARMOUR_SHADE)
        hull(f, (5.7, *flip(1.45, 2.85), 0.8, 1.55), (7.3, *flip(1.6, 2.7), 0.7, 1.25), ARMOUR)
        hull(f, (7.2, *flip(1.1, 3.0), -1.0, 1.0), (9.7, *flip(0.95, 3.1), -1.1, 1.15), ARMOUR)
        # skirt plates
        hull(f, (8.7, *flip(0.35, 1.75), 1.1, 1.55), (10.7, *flip(0.3, 1.6), 0.8, 1.2), ARMOUR)
        hull(f, (8.9, *flip(2.9, 3.4), -1.0, 1.0), (10.9, *flip(2.0, 2.6), -0.9, 0.9), ARMOUR_SHADE)
        # arm, from the shoulder down
        f.tube((k * 2.4, 14.7, 0.0), (k * 4.2, 14.7, 0.0), 0.65, 0.65, JOINT, 8, matte=True)
        hull(f, (13.3, *flip(3.0, 5.2), -1.35, 1.35), (15.9, *flip(2.75, 4.7), -1.15, 1.15), ARMOUR)
        f.box(*flip(3.2, 4.6), 15.0, 15.35, -1.45, 1.45, ACCENT, matte=True)
        f.tube((k * 4.1, 13.5, 0.0), (k * 4.45, 10.9, 0.1), 0.6, 0.55, JOINT, 8, matte=True)
        hull(f, (7.9, *flip(3.7, 5.3), -0.75, 1.1), (11.3, *flip(3.6, 5.2), -0.95, 0.95), ARMOUR)
        hull(f, (6.6, *flip(4.0, 5.0), -0.35, 0.9), (7.9, *flip(3.95, 5.05), -0.45, 0.85), JOINT)
        # vents on the chest, and what it flies with
        f.box(*flip(0.75, 2.0), 13.75, 14.6, 1.7, 1.86, JOINT, matte=True)
        for y in (13.95, 14.2, 14.45):
            f.box(*flip(0.8, 1.95), y - 0.06, y + 0.06, 1.86, 1.94, ACCENT, matte=True)
        hull(f, (12.0, *flip(0.5, 1.8), -2.9, -1.7), (15.4, *flip(0.45, 1.7), -2.6, -1.4), ARMOUR_SHADE)
        f.tube((k * 1.15, 12.1, -2.35), (k * 1.25, 11.2, -2.6), 0.4, 0.62, JOINT, 8, matte=True)
        # horns
        hull(f, (17.6, *flip(0.1, 0.45), 0.85, 1.0), (19.6, *flip(1.35, 1.5), 0.45, 0.55), ARMOUR)
    f.box(-1.9, 1.9, 10.2, 11.5, -0.95, 0.95, JOINT, matte=True)
    hull(f, (11.4, -1.5, 1.5, -1.05, 1.1), (12.9, -1.9, 1.9, -1.3, 1.5), ARMOUR_SHADE)
    hull(f, (12.9, -2.5, 2.5, -1.5, 1.7), (15.5, -2.3, 2.3, -1.2, 1.1), ARMOUR)
    hull(f, (12.2, -0.6, 0.6, 1.2, 1.75), (13.6, -0.75, 0.75, 1.4, 1.95), ACCENT)
    f.tube((0.0, 15.4, 0.0), (0.0, 16.3, 0.0), 0.5, 0.5, JOINT, 8, matte=True)
    hull(f, (16.0, -0.65, 0.65, -0.75, 0.85), (17.8, -0.8, 0.8, -0.8, 0.6), ARMOUR)
    f.box(-0.62, 0.62, 16.85, 17.2, 0.6, 0.82, JOINT, matte=True)
    f.box(-0.52, 0.52, 16.95, 17.1, 0.82, 0.87, VISOR, 0.9)
    hull(f, (17.5, -0.16, 0.16, 0.5, 1.05), (18.5, -0.1, 0.1, -0.6, 0.35), ACCENT)


def flame(mesh: Mesh, spec: dict) -> None:
    """The gilded Flame of Liberty, a present from France, 27 m high."""
    f = Frame.of(mesh, spec, "flame")
    lathe(f, (0.0, 0.0), [(2.6, 0.0), (2.6, 0.5), (1.5, 0.6), (0.9, 1.4), (0.62, 4.0), (0.62, 8.0), (1.2, 9.2)], STONE, 12)
    turn = -2 * np.pi * np.arange(10) / 10
    for lean, spin, scale, top in ((0.0, 0.0, 1.0, 27.0), (1.0, 2.1, 0.55, 21.5), (-1.1, 4.2, 0.5, 19.0)):
        rings = []
        for q in np.linspace(0.0, 1.0, 9):
            y = 9.0 + (top - 9.0) * q
            r = scale * (1.1 + 2.5 * np.sin(np.pi * min(1.0, q * 1.25) ** 0.8)) * (1.0 - q) ** 0.6 + 0.03
            s, t = lean * (0.5 + 1.2 * np.sin(np.pi * q)) + 0.8 * np.sin(q * 5.2 + spin) * q, 0.7 * np.cos(q * 4.4 + spin) * q
            rings.append([(s + r * np.cos(k + q * 1.6), y, t + 0.72 * r * np.sin(k + q * 1.6)) for k in turn])
        for low, high in zip(rings, rings[1:]):
            skin(f, low, high, [GOLD, (206, 154, 52)])


def chimney(mesh: Mesh, spec: dict) -> None:
    """A white shaft with rounded corners, a dark mouth and red lamps for the pilots."""
    ring, top = np.asarray(spec["ring"], float), spec["height"]
    middle = ring.mean(axis=0)
    f = Frame(mesh, *middle, (1.0, 0.0), "chimney")
    level = lambda y, k: [(x, y, z) for x, z in (ring - middle) * k]
    steps = [(0.0, 1.0), (24.0, 0.9), (70.0, 0.84), (top - 7.0, 0.8), (top, 0.8)]
    turned = np.cross(np.append(ring[1] - ring[0], 0.0), np.append(ring[2] - ring[1], 0.0))[2] > 0
    for (y0, a), (y1, b), color in zip(steps, steps[1:], ((222, 226, 228), (232, 235, 236), (232, 235, 236), (112, 160, 190))):
        low, high = level(y0, a), level(y1, b)
        skin(f, low[::-1] if turned else low, high[::-1] if turned else high, color)
    f.cap([(x, z) for x, _, z in level(top, 0.8)], top, (58, 62, 68), matte=True)
    for y in (top / 2, top - 7.5):
        for x, z in (ring - middle)[:: max(1, len(ring) // 3)] * 0.86:
            f.blob((x, y, z), 0.45, (255, 60, 40), f"lamp-{y}", squash=1.0, jitter=0.0, fine=False, gain=0.9)


BUILDERS: dict = {**rainbow_mesh.BUILDERS, "ball": ball, "liberty": liberty, "robot": robot, "flame": flame, "chimney": chimney}
