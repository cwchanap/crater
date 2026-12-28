"""Shapes that several of the models made by hand share: skins between two rings, bodies turned on a lathe, and stone
walls with rows of windows."""
import numpy as np

from drawing import Frame
from landmarks_shibuya import edges, parapet, roof
from meshes import Mesh

PANE, PANE_LIT = (44, 52, 62), (255, 220, 160)


def skin(f: Frame, lower: list, upper: list, color, gain: float = 0.0, matte: bool = True, back: bool = False) -> None:
    """The band between two rings of as many (s, y, t) points each, seen from outside, or from within if it is the `back`
    of something. `color` is one colour, or several that take turns."""
    colors = color if isinstance(color, list) else [color]
    count = len(lower)
    for i in range(count):
        j = (i + 1) % count
        quad = [lower[i], lower[j], upper[j], upper[i]]
        f.face(quad[::-1] if back else quad, colors[i % len(colors)], gain, matte)


def lathe(f: Frame, middle: tuple, profile: list, color, sides: int = 16, gain: float = 0.0, matte: bool = True) -> None:
    """A round body about an upright axis at `middle` (s, t), through (radius, height) from the bottom up."""
    turn = -2 * np.pi * (np.arange(sides) + 0.5) / sides
    ring = lambda r, y: [(middle[0] + r * np.cos(k), y, middle[1] + r * np.sin(k)) for k in turn]
    rings = [ring(max(r, 0.02), y) for r, y in profile]
    for low, high in zip(rings, rings[1:]):
        skin(f, low, high, color, gain, matte)


def hull(f: Frame, low: tuple, high: tuple, color, gain: float = 0.0, matte: bool = True) -> None:
    """A block that narrows or leans: from one rectangle (y, s0, s1, t0, t1) up to another."""
    lower, upper = ([(s0, y, t0), (s0, y, t1), (s1, y, t1), (s1, y, t0)] for y, s0, s1, t0, t1 in (low, high))
    skin(f, lower, upper, color, gain, matte)
    f.face(upper, color, gain, matte)
    if low[0] > 0.05:
        f.face(lower[::-1], color, gain, matte)


def dome(radius: float, foot: float, height: float, steps: int = 6, power: float = 1.0) -> list:
    """The profile of a dome for `lathe`; a `power` under 1 makes it fuller."""
    return [(radius * np.cos(k) ** power, foot + height * np.sin(k)) for k in np.linspace(0, np.pi / 2, steps + 1)]


def opening(middle: float, half: float, y0: float, y1: float, arched: bool) -> list:
    """The outline (s, y) of a window or door, with a round head if it is `arched`."""
    if not arched:
        return [(middle - half, y0), (middle + half, y0), (middle + half, y1), (middle - half, y1)]
    head = [(middle + half * np.cos(k), y1 - half + half * np.sin(k)) for k in np.linspace(0, np.pi, 7)]
    return [(middle - half, y0), (middle + half, y0), *head]


def stone_walls(mesh: Mesh, ring: list, top: float, color, trim, rows: list, pitch: float) -> None:
    """The walls of a building of cut stone on a ring of (x, z), with a plinth, a cornice, and `rows` of windows as (sill,
    head, half the width, arched), every `pitch` m on the edges that have room."""
    for number, front in enumerate(edges(ring)):
        length = front.length
        front.quad(mesh, 0.0, length, 0.0, top, 0.0, color)
        front.box(mesh, 0.0, length, 0.0, 0.9, 0.0, 0.25, trim)
        front.box(mesh, 0.0, length, top - 0.9, top, 0.0, 0.55, trim)
        count = int((length - 0.8) / pitch)
        for i in range(count):
            middle = length / 2 + (i - (count - 1) / 2) * pitch
            for level, (sill, head, half, arched) in enumerate(rows):
                lit = (number * 5 + i * 3 + level * 7) % 4 == 0
                front.shape(mesh, opening(middle, half + 0.25, sill - 0.25, head + 0.25, arched), 0.05, trim)
                front.shape(mesh, opening(middle, half, sill, head, arched), 0.09, PANE_LIT if lit else PANE,
                            glow=0.35 if lit else 0.0)


def stone_house(mesh: Mesh, spec: dict, key: str, color, trim, rows: list, pitch: float) -> list:
    """A whole building with stone_walls, a flat roof and a parapet round it; its ring."""
    ring, top = [tuple(p) for p in spec["ring"]], spec["top"]
    stone_walls(mesh, ring, top, color, trim, rows, pitch)
    roof(mesh, ring, top, (128, 124, 116), key)
    parapet(mesh, ring, top, 1.0, trim)
    return ring


def front(mesh: Mesh, ring: list, facing: tuple, key: str) -> tuple[Frame, float]:
    """The frame of a building's longest wall that looks towards `facing`, about its middle, and half its length."""
    way = np.array(facing) / np.linalg.norm(facing)
    edge = max((e for e in edges(ring) if e.n @ way > 0.8), key=lambda e: e.length)
    x, _, z = edge.at(edge.length / 2, 0.0)
    return Frame(mesh, x, z, edge.u, key), edge.length / 2


def cross(f: Frame, middle: tuple, foot: float, height: float, color) -> None:
    """The cross on top of a church."""
    s, t = middle
    f.box(s - 0.09, s + 0.09, foot, foot + height, t - 0.09, t + 0.09, color)
    for y, half in ((0.62, 0.3), (0.82, 0.16)):
        f.box(s - height * half, s + height * half, foot + height * y - 0.08, foot + height * y + 0.08, t - 0.07, t + 0.07, color)
