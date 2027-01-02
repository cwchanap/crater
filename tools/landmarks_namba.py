"""The models made by hand from Dotonbori to Namba Parks, put where monuments_namba.py has planned them."""
import numpy as np

import landmarks_osaka
from common import GLASS, PLAIN, SHOP, rng
from drawing import Frame, Roof
from landmarks_osaka import (BLACK, CREAM, GOLD, ORANGE, PAPER, RED, RED_DARK, SKIN, STEEL, STONE, STONE_DARK, TILE, WHITE, WOOD, WOOD_DARK, YELLOW, bend,
                             lantern)
from landmarks_shibuya import Figure, Front, edges, face, parapet, roof, shell, tower
from masonry import PANE, PANE_LIT, hull, lathe, opening, skin, stone_house
from meshes import Mesh, linear

TERRACOTTA, TERRACOTTA_DARK, IVORY = (196, 158, 122), (158, 120, 90), (226, 212, 184)
MOSS, MOSS_LIT, BRASS = (70, 104, 50), (96, 134, 66), (196, 160, 84)
SANDS = [(206, 158, 116), (190, 128, 92), (216, 184, 146), (176, 112, 84)]
LAWN, LEAVES = (108, 142, 74), [(74, 116, 58), (92, 134, 66), (120, 140, 62), (150, 118, 54)]
JADE, JADE_DARK = (88, 118, 104), (58, 84, 76)


def arch_theatre(mesh: Mesh, spec: dict) -> None:
    """Terracotta of 1923, a great arch of glass between pillars, under a tower without windows."""
    ring, low, top = [tuple(p) for p in spec["ring"]], spec["low"], spec["top"]
    shell(mesh, ring, 0.0, low, TERRACOTTA, PLAIN, "arch-theatre")
    shell(mesh, ring, low, top, (206, 190, 170), PLAIN, "arch-theatre")
    roof(mesh, ring, top, (128, 124, 116), "arch-theatre")
    parapet(mesh, ring, top, 1.0, TERRACOTTA_DARK)
    f = Front(*spec["front"])
    w, m = f.length, f.length / 2
    f.box(mesh, 0.0, w, 0.0, low + 1.4, 0.0, 0.5, TERRACOTTA)
    for y0, y1, out in ((0.0, 0.9, 0.7), (low - 3.0, low - 2.5, 0.8), (low + 0.6, low + 1.5, 1.1)):
        f.box(mesh, 0.0, w, y0, y1, 0.5, out, TERRACOTTA_DARK)
    half = min(w * 0.27, 8.4)
    f.shape(mesh, opening(m, half + 1.0, 4.9, 18.4, True), 0.56, IVORY)
    f.shape(mesh, opening(m, half, 5.0, 17.4, True), 0.62, PANE_LIT, glow=0.5)
    for s in np.linspace(-half, half, 7)[1:-1]:
        rise = 17.4 - half + np.sqrt(half**2 - s**2)
        f.box(mesh, m + s - 0.12, m + s + 0.12, 5.0, rise, 0.62, 0.74, TERRACOTTA_DARK)
    for y in (7.4, 9.0, 11.4):
        f.box(mesh, m - half, m + half, y, y + 0.25, 0.62, 0.72, TERRACOTTA_DARK)
    # pairs of pillars on either side, a medallion over each pair
    for k in (-1, 1):
        for d in (half + 2.0, w / 2 - 1.3):
            f.box(mesh, m + k * d - 0.55, m + k * d + 0.55, 0.9, low - 3.0, 0.5, 1.0, IVORY)
            f.box(mesh, m + k * d - 0.8, m + k * d + 0.8, low - 3.9, low - 3.0, 0.5, 1.15, IVORY)
        s = m + k * (half + w / 2 + 0.7) / 2
        for y in (7.0, 11.5):
            f.shape(mesh, opening(s, 0.8, y, y + 2.8, False), 0.56, PANE_LIT if y < 8 else PANE, glow=0.35 if y < 8 else 0.0)
    f.box(mesh, 1.0, w - 1.0, 0.2, 4.2, 0.5, 0.56, PANE_LIT, glow=0.6)
    for s in np.linspace(1.0, w - 1.0, 10):
        f.box(mesh, s - 0.1, s + 0.1, 0.0, 4.2, 0.5, 0.66, BLACK)
    f.box(mesh, 0.6, w - 0.6, 4.2, 4.7, 0.5, 2.0, RED_DARK)
    f.box(mesh, 0.6, w - 0.6, 4.3, 4.55, 2.0, 2.05, (255, 226, 160), glow=1.0)


def wheel_tower(mesh: Mesh, spec: dict) -> None:
    """A store in yellow and black, and a wheel longer than it is wide whose cabins climb past the roof."""
    ring, top, key = [tuple(p) for p in spec["ring"]], spec["top"], "wheel-tower"
    shell(mesh, ring, 0.0, 7.0, (240, 200, 60), SHOP, key, 3.6)
    shell(mesh, ring, 7.0, top, (236, 190, 48), PLAIN, key)
    roof(mesh, ring, top, (110, 106, 100), key)
    parapet(mesh, ring, top, 1.2, (40, 40, 44))
    for edge in edges(ring):
        for y in (7.0, 12.5, 18.0, 23.5, 30.0, 35.5):
            edge.box(mesh, 0.0, edge.length, y, y + 0.35, 0.0, 0.25, (40, 40, 44))
    a, b = np.asarray(spec["front"])
    u = (b - a) / np.linalg.norm(b - a)
    f = Frame(mesh, *((a + b) / 2), u, key)
    low, high = spec["wheel"]
    half = 5.6
    straight0, straight1 = low + half, high - half

    def track(q: float) -> tuple[float, float]:
        """Once round for q from 0 to 1: up one side, over the top and down the other."""
        sides, turn = straight1 - straight0, np.pi * half
        d = q % 1.0 * 2 * (sides + turn)
        if d < sides:
            return half, straight0 + d
        if d < sides + turn:
            k = (d - sides) / half
            return half * np.cos(k), straight1 + half * np.sin(k)
        if d < 2 * sides + turn:
            return -half, straight1 - (d - sides - turn)
        k = (d - 2 * sides - turn) / half
        return -half * np.cos(k), straight0 - half * np.sin(k)

    line = [track(q) for q in np.linspace(0, 1, 49)]
    for t, r in ((0.7, 0.22), (3.1, 0.22)):
        for (s0, y0), (s1, y1) in zip(line, line[1:]):
            f.tube((s0, y0, t), (s1, y1, t), r, r, YELLOW, 6, gain=0.45, caps=False)
    for s, y in line[::2]:
        f.tube((s, y, 0.0 if y < top else 0.7), (s, y, 3.1), 0.08, 0.08, STEEL, 4, matte=True, caps=False)
    # the frame that carries it over the roof
    for s in (-2.6, 2.6):
        for t in (0.7, -4.0):
            f.box(s - 0.25, s + 0.25, top if t < 0 else 8.0, high - 3.0, t - 0.25, t + 0.25, RED_DARK, matte=True)
    levels = np.arange(top, high - 3.0, 6.0)
    for y0, y1 in zip(levels, levels[1:]):
        for s0, s1 in ((-2.6, 2.6), (2.6, -2.6)):
            f.tube((s0, y0, -4.0), (s1, y1, -4.0), 0.12, 0.12, RED, 4, matte=True, caps=False)
        for s in (-2.6, 2.6):
            f.tube((s, y0, -4.0), (s, y1, 0.7), 0.12, 0.12, RED, 4, matte=True, caps=False)
            f.tube((s, y1, -4.0), (s, y1, 0.7), 0.12, 0.12, RED, 4, matte=True, caps=False)
            f.tube((s, y1, 0.7), (np.sign(s) * half, y1, 0.7), 0.1, 0.1, RED, 4, matte=True, caps=False)
    for n in range(20):
        s, y = track(n / 20)
        color = (RED, YELLOW, (60, 130, 200), WHITE)[n % 4]
        f.box(s - 0.95, s + 0.95, y - 1.5, y - 0.7, 0.88, 2.92, color, gain=0.3)
        f.box(s - 0.85, s + 0.85, y - 0.7, y + 0.35, 1.1, 2.7, (255, 236, 190), gain=0.6)
        f.box(s - 0.95, s + 0.95, y + 0.35, y + 0.55, 0.88, 2.92, color, gain=0.3)
    # the god of good business sits in the middle of it with his sea bream
    n = (-u[1], u[0])
    x, _, z = f.at(0.0, 0.0, 1.2)
    god = Figure(mesh, x, z, 24.0, n, 0.4)
    god.limb([((0, 0, 0), 3.0, 1.2), ((0, 1.4, 0.1), 3.1, 1.4), ((0, 3.6, 0), 2.2, 1.2), ((0, 4.6, 0), 1.0, 0.8)], (226, 88, 60), 12)
    god.ball((0, 6.0, 0.3), (1.7, 1.75, 1.4), SKIN, 8, 13)
    god.limb([((0, 7.0, 0.1), 1.6, 1.3), ((0, 7.7, 0.0), 1.5, 1.2), ((0, 9.4, -0.1), 0.4, 0.4)], (60, 60, 70), 10)
    for k in (-1, 1):
        god.ball((k * 1.0, 5.7, 1.3), (0.45, 0.36, 0.25), (244, 150, 120), 4, 7)
        bend(god, [((k * 0.35, 6.35, 1.62), 0.09), ((k * 0.65, 6.5, 1.56), 0.09), ((k * 0.95, 6.33, 1.42), 0.09)], BLACK, 5)
        bend(god, [((k * 2.0, 3.4, 0.4), 0.8), ((k * 2.9, 2.2, 1.2), 0.7), ((k * 1.7, 1.6, 1.8), 0.5)], (246, 200, 90), 8)
    bend(god, [((-0.7, 5.45, 1.6), 0.1), ((0, 5.2, 1.75), 0.14), ((0.7, 5.45, 1.6), 0.1)], RED_DARK, 5)
    bend(god, [((-2.6, 2.6, 2.0), 0.1), ((-1.6, 2.0, 2.1), 0.9), ((0.2, 1.7, 2.2), 0.95), ((1.4, 2.1, 2.1), 0.3), ((2.3, 2.9, 2.0), 0.75)], RED, 9)


def fudo(mesh: Mesh, spec: dict) -> None:
    """Fudo with two attendants, all moss, before a stone bowl, under a roof on four posts."""
    f = Frame.of(mesh, spec, "fudo")
    f.box(-2.4, 2.4, 0.0, 0.35, -1.9, 0.9, STONE_DARK, matte=True)
    f.box(-0.75, 0.75, 0.35, 1.05, -1.3, -0.1, MOSS, matte=True)
    statue = lambda s, t, base: Figure(mesh, *f.at(s, 0, t)[0::2], base, spec["facing"], 0.16)
    lord = statue(0.0, -0.7, 1.05)
    lord.limb([((0, 0, 0), 0.5, 0.42), ((0, 0.7, 0), 0.42, 0.36), ((0, 1.25, 0), 0.5, 0.34), ((0, 1.5, 0), 0.2, 0.18)], MOSS, 9)
    lord.ball((0, 1.78, 0.02), (0.27, 0.32, 0.27), MOSS_LIT, 6, 9)
    bend(lord, [((0.45, 1.25, 0), 0.16), ((0.62, 0.8, 0.25), 0.14), ((0.5, 0.95, 0.5), 0.1)], MOSS_LIT)
    bend(lord, [((-0.45, 1.25, 0), 0.16), ((-0.6, 0.8, 0.2), 0.14), ((-0.45, 0.7, 0.45), 0.1)], MOSS_LIT)
    bend(lord, [((0.5, 0.8, 0.5), 0.06), ((0.52, 2.0, 0.5), 0.04)], MOSS, 5)
    for s in (-1.5, 1.5):
        f.box(s - 0.35, s + 0.35, 0.35, 0.8, -1.05, -0.35, MOSS, matte=True)
        child = statue(s, -0.7, 0.8)
        child.limb([((0, 0, 0), 0.28, 0.25), ((0, 0.8, 0), 0.24, 0.2), ((0, 0.95, 0), 0.1, 0.1)], MOSS, 7)
        child.ball((0, 1.1, 0.02), (0.18, 0.2, 0.18), MOSS_LIT, 5, 7)
    f.box(-1.3, 1.3, 0.35, 0.95, 0.1, 0.75, STONE, matte=True)
    f.box(-1.15, 1.15, 0.95, 0.97, 0.2, 0.65, (110, 150, 160), matte=True)
    for s in (-2.2, 2.2):
        for t in (-1.7, 0.7):
            f.box(s - 0.09, s + 0.09, 0.0, 3.2, t - 0.09, t + 0.09, WOOD_DARK, matte=True)
    for s in np.linspace(-1.7, 1.7, 5):
        lantern(f, (s, 1.0), 3.15, 0.2, PAPER)
    f.box(-2.3, 2.3, 3.0, 3.2, 0.9, 1.1, WOOD_DARK, matte=True)
    for s in (-2.2, 2.2):
        f.box(s - 0.07, s + 0.07, 3.02, 3.18, 0.6, 1.0, WOOD_DARK, matte=True)
    Roof(f, -2.3, 2.3, -1.8, 0.9, 3.2, 4.3, over=0.6, lift=0.1, hip=0.0, sweep=1.2, coarse=True).build(TILE, TILE, WOOD, thick=0.14, ridge=(0.3, 0.22))


def lantern_row(mesh: Mesh, spec: dict) -> None:
    """Lanterns in two rows on a frame between posts, at the edge of a temple's ground."""
    a, b = np.asarray(spec["from"]), np.asarray(spec["to"])
    length = float(np.linalg.norm(b - a))
    f = Frame(mesh, *a, (b - a) / length, "lantern-row")
    for s in (0.0, length):
        f.box(s - 0.1, s + 0.1, 0.0, 3.9, -0.1, 0.1, WOOD_DARK, matte=True)
    for y in (3.05, 3.75):
        f.box(0.0, length, y, y + 0.1, -0.06, 0.06, WOOD_DARK, matte=True)
    for s in np.arange(0.7, length - 0.4, 0.75):
        lantern(f, (s, 0.0), 3.75, 0.2, (255, 92, 60))


def drummer(mesh: Mesh, spec: dict) -> None:
    """A mechanical clown in stripes who beats his drum on a stand with wheels."""
    f = Frame.of(mesh, {"middle": spec["at"], "facing": spec["facing"]}, "drummer")
    f.box(-0.62, 0.62, 0.12, 0.75, -0.5, 0.5, RED, matte=True)
    f.box(-0.66, 0.66, 0.75, 0.82, -0.54, 0.54, GOLD, matte=True)
    f.box(-0.5, 0.5, 0.0, 0.12, -0.4, 0.4, BLACK, matte=True)
    man = Figure(mesh, *spec["at"], 0.82, spec["facing"], 0.2)
    for k in (-1, 1):
        for n in range(4):
            bend(man, [((k * 0.13, 0.05 + 0.18 * n, 0), 0.1), ((k * 0.13, 0.23 + 0.18 * n, 0), 0.1)], WHITE if n % 2 else (40, 90, 190), 7)
        man.ball((k * 0.13, 0.05, 0.08), (0.1, 0.08, 0.18), RED, 4, 7)
    for n in range(5):
        man.limb([((0, 0.75 + 0.13 * n, 0), 0.27, 0.19), ((0, 0.88 + 0.13 * n, 0), 0.27, 0.19)], WHITE if n % 2 else (40, 90, 190), 9)
    man.ball((0, 1.42, 0), (0.3, 0.08, 0.26), YELLOW, 4, 10)
    man.ball((0, 1.68, 0.02), (0.21, 0.24, 0.2), (250, 226, 206), 7, 10)
    man.ball((0, 1.66, 0.22), (0.06, 0.06, 0.06), RED, 4, 6)
    bend(man, [((-0.1, 1.57, 0.19), 0.02), ((0, 1.54, 0.21), 0.03), ((0.1, 1.57, 0.19), 0.02)], RED, 5)
    for k in (-1, 1):
        man.ball((k * 0.08, 1.74, 0.19), (0.03, 0.045, 0.02), BLACK, 3, 6)
        bend(man, [((k * 0.28, 1.3, 0), 0.09), ((k * 0.42, 1.05, 0.15), 0.08), ((k * 0.24, 1.0, 0.42), 0.06)], (40, 90, 190))
        bend(man, [((k * 0.24, 1.0, 0.42), 0.018), ((k * 0.05, 1.08, 0.66), 0.018)], WOOD, 5)
    man.limb([((0, 1.84, 0), 0.22, 0.22), ((0, 2.0, 0), 0.15, 0.15), ((0, 2.3, 0), 0.02, 0.02)], RED, 9)
    man.ball((0, 2.32, 0), (0.06, 0.06, 0.06), YELLOW, 4, 6)
    x, _, z = f.at(0.0, 0.0, 0.52)
    lathe(Frame(mesh, x, z, (1, 0), "drum"), (0, 0), [(0.24, 1.42), (0.27, 1.5), (0.27, 1.72), (0.24, 1.8), (0.0, 1.8)], RED, 12)
    f.box(-0.03, 0.03, 0.82, 1.45, 0.45, 0.5, STEEL, matte=True)


def station_front(mesh: Mesh, spec: dict) -> None:
    """Terracotta and two floors of arched windows between flat pillars, as a department store over a terminus was in 1932."""
    rows = [(0.5, 4.3, 1.9, False), (7.4, 10.4, 1.3, False), (11.6, 14.4, 1.3, False), (15.6, 18.4, 1.3, False), (19.6, 22.4, 1.3, False), (23.8, 30.6, 1.3, True)]
    ring = stone_house(mesh, spec, "nankai", TERRACOTTA, IVORY, rows, 5.2)
    for edge in edges(ring):
        if edge.length < 12:
            continue
        count = int((edge.length - 0.8) / 5.2)
        for i in range(count + 1):
            s = edge.length / 2 + (i - count / 2) * 5.2
            edge.box(mesh, s - 0.5, s + 0.5, 6.4, 31.4, 0.0, 0.45, IVORY)
            edge.box(mesh, s - 0.75, s + 0.75, 30.4, 31.4, 0.45, 0.65, IVORY)
        edge.box(mesh, 0.0, edge.length, 4.6, 5.0, 0.0, 2.6, (72, 70, 74))
        edge.box(mesh, 0.0, edge.length, 4.7, 4.9, 2.6, 2.64, (255, 230, 184), glow=0.9)


def gabled_hotel(mesh: Mesh, spec: dict) -> None:
    """Four rows of curved gables on a white wall, one over the gaps of the other, and a slim tower behind them."""
    tower(mesh, spec)
    a, b = np.asarray(spec["front"])
    length = float(np.linalg.norm(b - a))
    f = Frame(mesh, *((a + b) / 2), (b - a) / length, "gables")
    f.box(-length / 2, length / 2, 0.4, 4.2, 0.02, 0.12, PANE_LIT, gain=0.55)
    for s in np.linspace(-length / 2, length / 2, 15):
        f.box(s - 0.2, s + 0.2, 0.0, 4.6, 0.0, 0.5, WOOD_DARK, matte=True)

    def gable(s: float, y: float, half: float, high: float, out: float) -> None:
        """One karahafu: it swells in the middle and turns up at its ends."""
        curve = [(w * half, y + high * (0.5 + 0.5 * np.cos(np.pi * w)) ** 0.8 + 0.25 * abs(w) ** 6) for w in np.linspace(-1, 1, 13)]
        f.beam([(s + d, h, out / 2) for d, h in curve], out, 0.42, TILE, matte=True)
        f.beam([(s + d, h - 0.16, out / 2) for d, h in curve], out + 0.12, 0.16, GOLD, gain=0.3)
        under = [(s + d, h - 0.1, 0.06) for d, h in curve]
        f.face([(s - half, y - 0.5, 0.06), (s + half, y - 0.5, 0.06), *under[::-1]], (250, 248, 240), matte=True)
        f.box(s - 0.35, s + 0.35, y + high * 0.25, y + high * 0.8, 0.06, 0.2, GOLD, gain=0.2)

    gable(0.0, 5.0, 9.0, 3.6, 3.2)
    for y, count, half, shift in ((9.8, 6, 4.1, 0.5), (13.8, 5, 4.1, 0.0), (17.8, 6, 4.1, 0.5)):
        for i in range(count):
            s = (i - (count - 1) / 2) * 8.8
            if abs(s) + half < length / 2:
                gable(s, y, half, 2.2, 1.7)


def terraces(mesh: Mesh, spec: dict) -> None:
    """Cliffs of banded sandstone over a canyon, and gardens with trees on every step."""
    f, g = Frame(mesh, 0, 0, (1, 0), "terraces"), rng("namba-parks")
    for n, step in enumerate(spec["steps"]):
        ring, y0, y1 = [tuple(p) for p in step["ring"]], step["y0"], step["y1"]
        level = round(y0 / (y1 - y0))
        bands = np.linspace(y0, y1, 4)
        for k, (lo, hi) in enumerate(zip(bands, bands[1:])):
            shell(mesh, ring, lo, hi, SANDS[(level + k) % 4], PLAIN, "namba-parks")
        mesh.flat([ring], y1, linear(LAWN), f.matte)
        for edge in edges(ring):
            edge.box(mesh, 0.0, edge.length, y1, y1 + 0.9, -0.5, 0.0, SANDS[(level + 3) % 4])
            edge.quad(mesh, 0.0, edge.length, y1, y1 + 0.9, -0.5, SANDS[(level + 3) % 4], back=True)
            if edge.length > 7.0:
                # shop windows in the cliffs
                count = int(edge.length / 7.0)
                for i in range(count):
                    s = (i + 0.5) * edge.length / count
                    lit = g.random() < 0.6
                    edge.box(mesh, s - 2.3, s + 2.3, y0 + 0.5, y0 + 3.2, 0.0, 0.06, PANE_LIT if lit else (70, 92, 104), glow=0.4 if lit else 0.1)
                    if level < 2:
                        for d in (-2.3, -0.77, 0.77, 2.3):
                            edge.box(mesh, s + d - 0.06, s + d + 0.06, y0 + 0.4, y0 + 3.3, 0.06, 0.16, (70, 56, 48))
                        for y in (y0 + 0.4, y0 + 2.5, y0 + 3.2):
                            edge.box(mesh, s - 2.36, s + 2.36, y, y + 0.1, 0.06, 0.16, (70, 56, 48))
        for edge in edges(ring):
            for s in np.arange(2.5, edge.length - 1.0, 6.5):
                x, _, z = edge.at(s + g.uniform(-1, 1), 0.0, -2.6)
                color, size = g.choice(LEAVES), g.uniform(1.1, 2.0)
                if g.random() < 0.55:
                    f.tube((x, y1, z), (x, y1 + 1.6, z), 0.13, 0.1, WOOD_DARK, 5, matte=True, caps=False)
                    f.blob((x, y1 + 1.6 + size * 0.6, z), size, color, f"tree{n}{x:.0f}{z:.0f}", fine=False)
                else:
                    f.blob((x, y1 + 0.5, z), size * 0.7, color, f"bush{n}{x:.0f}{z:.0f}", squash=0.6, fine=False)


def lion(mesh: Mesh, spec: dict) -> None:
    """A lion's head as large as a house, its mouth wide open round a stage."""
    f = Frame.of(mesh, spec, "lion")
    a, b, top = 5.5, 4.4, 9.6
    # the back and the sides of the stage, its floor and the jaw
    f.box(-a, a, 0.0, 1.1, -b, b, JADE_DARK, matte=True)
    f.box(-a, a, 1.1, top, -b, -b + 1.2, JADE, matte=True)
    for k in (-1, 1):
        f.box(*sorted((k * (a - 1.5), k * a)), 1.1, top, -b + 1.2, b - 0.6, JADE, matte=True)
    f.box(-a + 1.5, a - 1.5, 1.12, 5.0, -b + 1.2, -b + 1.3, (250, 222, 150), gain=0.5)
    f.box(-a + 1.5, a - 1.5, 5.0, top, -b + 1.2, b - 0.4, JADE, matte=True)
    f.box(-a + 1.5, a - 1.5, 4.75, 5.0, -b + 1.3, b - 0.5, RED, matte=True)
    for s in np.linspace(-3.4, 3.4, 8):
        size = 0.85 if abs(s) > 3 else 0.5
        hull(f, (5.0 - size, s - 0.12, s + 0.12, b - 1.0, b - 0.7), (5.0, s - 0.36, s + 0.36, b - 1.1, b - 0.45), WHITE)
        hull(f, (1.1, s - 0.34, s + 0.34, b - 0.8, b - 0.2), (1.1 + size * 0.8, s - 0.12, s + 0.12, b - 0.65, b - 0.4), WHITE)
    head = Figure(mesh, *spec["middle"], 0.0, spec["facing"])
    head.ball((0, 6.0, b - 0.1), (1.6, 0.9, 1.3), JADE_DARK, 6, 11)
    for k in (-1, 1):
        head.ball((k * 0.75, 5.85, b + 0.95), (0.35, 0.3, 0.3), BLACK, 4, 7)
        head.ball((k * 2.6, 7.8, b - 0.2), (1.35, 1.25, 0.75), GOLD, 7, 12)
        head.ball((k * 2.6, 7.8, b + 0.45), (0.62, 0.62, 0.35), BLACK, 5, 9)
        bend(head, [((k * 0.9, 8.5, b + 0.3), 0.5), ((k * 2.4, 9.6, b + 0.35), 0.62), ((k * 4.4, 9.2, b - 0.1), 0.45), ((k * 5.2, 8.0, b - 0.8), 0.2)], JADE_DARK, 8)
        head.spike([(k * 3.2, 9.5, -1.2), (k * 5.3, 9.3, -1.2), (k * 5.3, 9.3, 1.0), (k * 3.2, 9.5, 1.0)], (k * 5.6, 12.0, -0.6), JADE)
        bend(head, [((k * 5.2, 5.6, b - 1.2), 0.8), ((k * 5.3, 3.4, b - 0.8), 0.7), ((k * 5.2, 1.6, b - 0.9), 0.5)], JADE_DARK, 8)
    hull(f, (top, -a, a, -b, b - 0.6), (top + 1.7, -a + 1.7, a - 1.7, -b + 1.3, b - 2.6), JADE_DARK)
    for s in np.linspace(-3.0, 3.0, 5):
        head.ball((s, top + 1.5, 0.5), (0.95, 0.8, 1.4), JADE, 5, 8)
    for k in (-1, 1):
        f.box(*sorted((k * 1.2, k * 2.6)), 0.0, 0.55, b, b + 0.7, STONE, matte=True)


BUILDERS: dict = {**landmarks_osaka.BUILDERS, "arch_theatre": arch_theatre, "wheel_tower": wheel_tower, "fudo": fudo, "lantern_row": lantern_row,
                  "drummer": drummer, "station_front": station_front, "gabled_hotel": gabled_hotel, "terraces": terraces, "lion": lion}
