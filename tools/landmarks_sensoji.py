"""Senso-ji's gates, shops, halls and pagoda, put where monuments_sensoji.py has planned them."""
import numpy as np

import temple
from drawing import Frame, Roof
from lettering import lay, word
from masonry import lathe, skin
from meshes import Mesh
from temple import (GOLD, IRON, STONE, STONE_DARK, TILES, TILES_DARK, TIMBER, VERMILION, VERMILION_DARK, WARM, WHITE)

FLESH_WIND, FLESH_THUNDER, FLESH_NIO = (86, 132, 116), (176, 74, 52), (138, 78, 54)
ROBE_GREEN, ROBE_BLUE, ROBE_GOLD = (54, 96, 76), (62, 84, 122), (176, 136, 62)
COPPER, STRAW = (96, 104, 92), (206, 178, 110)
SHOP_TILES = (112, 122, 118)
GOODS = [(214, 64, 52), (240, 188, 66), (62, 128, 176), (238, 226, 200), (92, 150, 84), (226, 120, 150), (120, 74, 48), (246, 142, 48)]


def thunder_gate(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, *spec["at"], spec["axis"], "kaminarimon")
    temple.eight_legged_gate(f, (5.7, 2.9), 2.6, 7.1, 11.7, 2.3)
    temple.lantern(f, (0.0, 0.0), 2.1, 3.9, 1.65, ("雷門", "風雷神門"))
    f.tube((0, 6.0, 0), (0, 7.0, 0), 0.07, 0.07, IRON, 6, matte=True)
    # the board with the temple's other name, read from right to left
    f.box(-1.15, 1.15, 6.2, 7.05, 3.0, 3.25, VERMILION_DARK, matte=True)
    f.box(-1.02, 1.02, 6.29, 6.96, 3.25, 3.29, temple.INK, matte=True)
    lay(f, word("山龍金", 0.52, 0.02), lambda u, v: (u, 6.62 + v, 3.31), GOLD, 0.25)
    ahead = f.v
    for s, face, flesh, robe in ((4.15, 1, FLESH_WIND, ROBE_BLUE), (-4.15, 1, FLESH_THUNDER, ROBE_GOLD),
                                 (4.15, -1, FLESH_NIO, ROBE_GREEN), (-4.15, -1, FLESH_NIO, ROBE_GOLD)):
        x, _, z = f.at(s, 0, face * 1.5)
        temple.guardian(mesh, x, z, 0.95, ahead * face, 2.7, flesh, robe)
    # the drums round the god of thunder, on a hoop that stands behind him
    hoop = [(-4.15 + 1.2 * np.cos(k), 2.75 + 1.25 * np.sin(k)) for k in np.linspace(-0.2, np.pi + 0.2, 8)]
    for s, y in hoop:
        f.tube((s, y, 0.75), (s, y, 1.0), 0.24, 0.24, WHITE, 8, matte=True)
    line = [(hoop[0][0], 0.8), *hoop, (hoop[-1][0], 0.8)]
    for (s0, y0), (s1, y1) in zip(line, line[1:]):
        f.tube((s0, y0, 0.87), (s1, y1, 0.87), 0.04, 0.04, GOLD, 5, matte=True, caps=False)


def shop_row(mesh: Mesh, spec: dict) -> None:
    """Open stalls full of goods between vermilion posts, under one tiled roof."""
    f = Frame(mesh, *spec["at"], spec["axis"], f"nakamise-{spec['number']}")
    a, b = spec["half"]
    count, number = spec["count"], spec["number"]
    pitch = 2 * a / count
    room = b - 1.5
    f.box(-a, a, 0.0, 4.4, -b, room, WHITE, matte=True)
    f.box(-a, a, 0.0, 1.0, -b - 0.03, -b, VERMILION_DARK, matte=True)
    f.box(-a, a, 2.95, 4.4, room, b - 0.12, VERMILION, matte=True)
    f.box(-a, a, 3.05, 3.8, b - 0.12, b + 0.06, temple.INK, matte=True)
    for i in range(count + 1):
        s = np.clip(i * pitch - a, -a + 0.11, a - 0.11)
        f.box(s - 0.11, s + 0.11, 0.0, 3.05, b - 0.3, b - 0.08, VERMILION, matte=True)
        f.box(s - 0.05, s + 0.05, 0.0, 2.95, room, b - 0.3, WHITE, matte=True)
    for i in range(count):
        s0, s1 = i * pitch - a + 0.13, (i + 1) * pitch - a - 0.13
        f.face([(s0, 0.0, room + 0.02), (s1, 0.0, room + 0.02), (s1, 2.95, room + 0.02), (s0, 2.95, room + 0.02)], WARM, 0.5)
        pick = lambda k: GOODS[(number * 5 + i * 3 + k) % len(GOODS)]  # noqa: B023
        wide = (s1 - s0) / 4
        for row, y in enumerate((1.15, 1.75, 2.35)):
            for k in range(4):
                f.face([(s0 + (k + 0.08) * wide, y, room + 0.05), (s0 + (k + 0.92) * wide, y, room + 0.05),
                        (s0 + (k + 0.92) * wide, y + 0.44, room + 0.05), (s0 + (k + 0.08) * wide, y + 0.44, room + 0.05)], pick(row * 2 + k), 0.3)
        f.box(s0 + 0.1, s1 - 0.1, 0.0, 0.72, b - 0.95, b - 0.35, TIMBER, matte=True)
        for k in range(4):
            f.face([(s0 + 0.12 + (k + 0.05) * (wide - 0.06), 0.78, b - 0.36), (s0 + 0.12 + (k + 0.95) * (wide - 0.06), 0.78, b - 0.36),
                    (s0 + 0.12 + (k + 0.95) * (wide - 0.06), 1.0, b - 0.94), (s0 + 0.12 + (k + 0.05) * (wide - 0.06), 1.0, b - 0.94)], pick(k + 3),
                   0.2)
        # a small lantern at every post, and flowers of paper out over the lane at every other
        s = (i + 0.02) * pitch - a + 0.3
        lathe(f, (s, b + 0.28), [(0.1, 2.35), (0.19, 2.5), (0.19, 2.8), (0.1, 2.95)], temple.PAPER if i % 2 else WHITE, 6, gain=0.55)
        f.box(s - 0.02, s + 0.02, 2.93, 3.08, b + 0.04, b + 0.3, IRON, matte=True)
        if i % 2 == 0:
            for k, colour in enumerate(((236, 150, 176), GOLD, (222, 70, 62))):
                y, t = 4.2 - 0.42 * k, b + 1.75
                f.both([(s - 0.3 + 0.06 * k, y - 0.42, t), (s + 0.3 - 0.06 * k, y - 0.42, t), (s + 0.3 - 0.06 * k, y, t), (s - 0.3 + 0.06 * k, y, t)],
                       colour)
    Roof(f, -a, a, -b, b + 1.4, 4.4, 6.5, over=0.5, lift=0.12, hip=0.0, sweep=1.1, coarse=True).build(SHOP_TILES, TILES_DARK, VERMILION_DARK,
                                                                                                      plaster=WHITE, ridge=(0.45, 0.35), thick=0.22)


def treasure_gate(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, *spec["at"], spec["axis"], "hozomon")
    (a, b), (wide, deep) = spec["columns"], spec["roof"]
    lintel, eave, floor, upper = 6.5, 7.9, 10.9, 14.6
    lines = (-a, -6.0, -2.0, 2.0, 6.0, a)
    for s in lines:
        for t in (-b, 0.0, b):
            f.tube((s, 0.0, t), (s, 0.35, t), 0.62, 0.55, STONE, 10, matte=True)
            f.tube((s, 0.35, t), (s, eave, t), 0.38, 0.38, VERMILION, 10, matte=True, caps=False)
    for t in (-b, 0.0, b):
        f.box(-a - 0.6, a + 0.6, lintel, lintel + 0.5, t - 0.2, t + 0.2, VERMILION, matte=True)
        f.box(-a, a, lintel + 0.5, eave, t - 0.08, t + 0.08, WHITE, matte=True)
    for s in lines:
        f.box(s - 0.2, s + 0.2, lintel, lintel + 0.5, -b - 0.6, b + 0.6, VERMILION, matte=True)
    # the ceiling over the ways through
    f.box(-a, a, eave - 0.3, eave, -b, b, VERMILION_DARK, matte=True)
    for k in (-1, 1):
        inner, outer = sorted((k * 6.0, k * a))
        for s in (k * 6.0, k * a):
            f.box(s - 0.09, s + 0.09, 0.4, lintel, -b, b, WHITE, matte=True)
        f.box(inner, outer, 0.4, lintel, -b * 0.35, -b * 0.35 + 0.16, WHITE, matte=True)
        f.box(inner, outer, 0.0, 0.9, -b - 0.05, b + 0.05, STONE_DARK, matte=True)
        for y in (1.5, 2.0):
            f.box(inner, outer, y, y + 0.12, b - 0.06, b + 0.06, VERMILION, matte=True)
        x, _, z = f.at(k * 8.0, 0.0, b * 0.45)
        temple.guardian(mesh, x, z, 0.9, f.v, 4.6, FLESH_NIO, ROBE_GREEN if k > 0 else ROBE_GOLD)
        # a straw sandal of four and a half metres on the back, for the feet of the Buddha
        ring = [(k * 8.0 + 0.95 * np.cos(q), 3.7 + 2.25 * np.sin(q)) for q in np.linspace(0, 2 * np.pi, 15)[:-1]]
        back = -b * 0.35 - 0.02
        skin(f, [(s, y, back) for s, y in ring], [(s, y, back - 0.35) for s, y in ring], (176, 148, 86))
        f.face([(s, y, back - 0.35) for s, y in ring[::-1]], STRAW, matte=True)
        for side in (-1, 1):
            f.beam([(k * 8.0, 5.0, back - 0.42), (k * 8.0 + side * 0.8, 3.3, back - 0.42)], 0.14, 0.2, (204, 60, 46), matte=True)
    temple.lantern(f, (0.0, 0.0), 2.7, 3.75, 1.36, ("小舟町", "小舟町"))
    for s in (-4.0, 4.0):
        temple.lantern(f, (s, 0.0), 3.3, 2.75, 0.8, ("魚がし", ""), ((74, 70, 60), (60, 58, 50)), GOLD, folds=5)
        f.tube((s, 6.0, 0.0), (s, lintel + 0.05, 0.0), 0.05, 0.05, IRON, 6, matte=True)
    temple.skirt(f, (wide - 0.6, deep - 0.3), (a - 0.4, b - 0.4), eave + 0.3, floor - 0.2, 0.6, TILES, TILES_DARK, VERMILION_DARK)
    # upstairs: a gallery with its railing, white walls, and windows with green bars
    f.box(-a - 0.5, a + 0.5, floor - 0.3, floor, -b - 0.5, b + 0.5, VERMILION_DARK, matte=True)
    temple.railing(f, (a + 0.4, b + 0.4), floor, 1.0, 2.6)
    temple.storey(f, (a - 0.7, b - 0.6), floor, upper, (5, 2))
    f.box(-a - 0.2, a + 0.2, upper - 0.6, upper, -b - 0.2, b + 0.2, VERMILION, matte=True)
    f.box(-1.2, 1.2, upper - 1.9, upper - 0.7, b + 0.1, b + 0.3, temple.INK, matte=True)
    lay(f, word("寺草浅", 0.6, 0.02), lambda u, v: (u, upper - 1.3 + v, b + 0.32), GOLD, 0.25)
    Roof(f, -a, a, -b, b, upper + 0.2, 21.4, over=5.1, lift=0.75, hip=0.42, sweep=1.4).build(TILES, TILES_DARK, VERMILION_DARK, gold=GOLD,
                                                                                             plaster=WHITE, ridge=(0.9, 0.8))


def main_hall(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, *spec["at"], spec["axis"], "kannon-do")
    (a, b), (wide, out) = spec["platform"], spec["steps"]
    base, eave = 2.6, 11.4
    f.box(-a, a, 0.0, base - 0.3, -b + 0.4, b - 0.4, STONE, matte=True)
    f.box(-a - 0.3, a + 0.3, base - 0.3, base, -b, b, VERMILION_DARK, matte=True)
    temple.railing(f, (a, b - 0.3), base, 1.1, 3.0, gap=wide)
    count = 8
    for i in range(count):
        f.box(-wide, wide, 0.0, base * (1 - (i + 1) / (count + 1)), b, b + out * (i + 1) / count, STONE if i % 2 else (190, 186, 176), matte=True)
    for s in (-wide, -wide / 3, wide / 3, wide):
        f.beam([(s, base + 0.8, b - 0.3), (s, 0.9, b + out)], 0.12, 0.12, VERMILION, matte=True)
    half = (17.2, 16.6)
    temple.storey(f, half, base, eave - 1.0, (7, 7), front=3)
    # the brackets that carry the eaves, step by step
    for grow, y0, y1, color in ((0.3, 9.6, 10.2, VERMILION), (1.3, 10.2, 10.7, VERMILION_DARK), (2.5, 10.7, 11.2, VERMILION)):
        f.box(-half[0] - grow, half[0] + grow, y0, y1, -half[1] - grow, half[1] + grow, color, matte=True)
    Roof(f, -half[0], half[0], -half[1], half[1], eave, 29.0, over=6.8, lift=1.0, hip=0.4, sweep=1.5).build(TILES, TILES_DARK, VERMILION_DARK,
                                                                                                            gold=GOLD,
                                                                                                        plaster=WHITE, thick=0.5, ridge=(1.4, 1.2))
    # the canopy over the steps
    front, back = b + out + 2.0, half[1] + 4.6
    for s in (-wide - 0.4, -wide / 3, wide / 3, wide + 0.4):
        f.tube((s, 0.0, b + out - 0.6), (s, 0.4, b + out - 0.6), 0.6, 0.5, STONE, 10, matte=True)
        f.tube((s, 0.4, b + out - 0.6), (s, 8.0, b + out - 0.6), 0.36, 0.36, VERMILION, 10, matte=True, caps=False)
    f.box(-wide - 1.4, wide + 1.4, 7.3, 8.0, b + out - 0.85, b + out - 0.35, VERMILION, matte=True)
    sections = []
    for w in np.linspace(-1, 1, 7):
        s, rise = w * (wide + 2.4), 0.7 * abs(w) ** 3
        sections.append([(s, 11.5, back), (s, 11.9, back), (s, 8.7 + rise, front), (s, 8.3 + rise, front)])
    f.loft(sections, TILES, matte=True)
    temple.lantern(f, (0.0, b + 1.4), 4.7, 4.5, 1.75, ("志ん橋", ""))
    f.tube((0.0, 9.1, b + 1.4), (0.0, 11.4, b + 1.4), 0.08, 0.08, IRON, 6, matte=True)


def pagoda(mesh: Mesh, spec: dict) -> None:
    ring = [tuple(p) for p in spec["ring"]]
    temple.tiled(Frame(mesh, 0, 0, (1, 0), "pagoda-court"), ring, [], spec["foot"], VERMILION, spec["eaves"], 0.72)
    f = Frame(mesh, *spec["at"], spec["axis"], "pagoda")
    foot, storeys = spec["foot"], 5
    spire = 15.0
    each = (spec["top"] - spire - foot) / storeys
    for i in range(storeys):
        y, body, eaves = foot + i * each, 4.9 - 0.32 * i, spec["half"] - 0.42 * i
        f.box(-body - 0.9, body + 0.9, y - 0.25, y + 0.15, -body - 0.9, body + 0.9, VERMILION_DARK, matte=True)
        temple.railing(f, (body + 0.8, body + 0.8), y + 0.15, 0.75, 2.0)
        temple.storey(f, (body, body), y + 0.15, y + each * 0.62, (3, 3), front=1, fine=False)
        for grow, k in ((0.5, 0.52), (1.3, 0.58)):
            f.box(-body - grow, body + grow, y + each * k, y + each * (k + 0.06), -body - grow, body + grow, VERMILION, matte=True)
        last = i == storeys - 1
        temple.skirt(f, (eaves, eaves), (0.7, 0.7) if last else (body - 0.5, body - 0.5), y + each * 0.66, y + each * (1.12 if last else 1.0), 0.55,
                     TILES, TILES_DARK, VERMILION_DARK)
    y = foot + storeys * each + each * 0.1
    f.box(-0.8, 0.8, y - 0.3, y + 0.8, -0.8, 0.8, GOLD, matte=True)
    f.tube((0, y + 0.8, 0), (0, spec["top"] - 0.4, 0), 0.16, 0.08, GOLD, 8, matte=True)
    lathe(f, (0, 0), [(0.7, y + 0.8), (0.55, y + 1.3), (0.2, y + 1.6)], GOLD, 10)
    for k in range(9):
        r, h = 1.0 - 0.055 * k, y + 2.4 + k * 0.92
        lathe(f, (0, 0), [(0.1, h), (r - 0.18, h), (r, h + 0.1), (r - 0.18, h + 0.24), (0.1, h + 0.24)], GOLD, 12)
    # the flames at its tip
    for turn in (0, 1):
        flat = [(0, 0), (0.75, 0.7), (0.35, 1.0), (0.5, 1.7), (0, 2.3), (-0.5, 1.7), (-0.35, 1.0), (-0.75, 0.7)]
        f.both([(0, spec["top"] - 3.2 + v, u) if turn else (u, spec["top"] - 3.2 + v, 0) for u, v in flat], GOLD)


def temple_house(mesh: Mesh, spec: dict) -> None:
    x, z = spec["middle"]
    walls, posts = (WHITE, VERMILION) if spec["red"] else ((226, 218, 200), TIMBER)
    temple.hall(mesh, spec, f"house{x:.0f}", walls, posts, (TILES, TILES_DARK))


def tiled_house(mesh: Mesh, spec: dict) -> None:
    ring = [tuple(p) for p in spec["ring"]]
    temple.tiled(Frame(mesh, 0, 0, (1, 0), f"tiled{ring[0][0]:.0f}"), ring, spec["holes"], spec["top"], TIMBER, spec["eaves"])


def burner(mesh: Mesh, spec: dict) -> None:
    """The great pot of incense under its little roof, and its smoke."""
    f = Frame(mesh, *spec["at"], spec["axis"], "burner")
    f.box(-1.2, 1.2, 0.0, 0.35, -1.2, 1.2, STONE, matte=True)
    lathe(f, (0, 0), [(0.35, 0.35), (0.55, 0.6), (0.95, 0.85), (1.05, 1.2), (0.9, 1.5), (1.05, 1.62), (1.05, 1.7), (0.0, 1.62)], COPPER, 14)
    for i in (-1, 1):
        for j in (-1, 1):
            f.tube((i * 0.95, 0.35, j * 0.95), (i * 0.95, 2.9, j * 0.95), 0.07, 0.07, COPPER, 6, matte=True, caps=False)
    temple.skirt(f, (1.7, 1.7), (0.15, 0.15), 2.9, 3.7, 0.2, COPPER, IRON, IRON)
    f.blob((0.1, 2.2, 0.0), 0.42, (226, 226, 222), "smoke", squash=1.3)


def water_pavilion(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, *spec["at"], spec["axis"], "water")
    a, b = spec["half"]
    for i in (-1, 1):
        for j in (-1, 0, 1):
            f.tube((i * 3.6, 0.0, j * 5.6), (i * 3.6, 4.4, j * 5.6), 0.22, 0.2, VERMILION, 8, matte=True, caps=False)
    f.box(-a, a, 4.0, 4.4, -b, b, VERMILION_DARK, matte=True)
    f.box(-1.4, 1.4, 0.0, 0.95, -3.4, 3.4, STONE_DARK, matte=True)
    f.box(-1.15, 1.15, 0.95, 0.97, -3.15, 3.15, (120, 160, 176), matte=True)
    lathe(f, (0, 0), [(0.5, 0.95), (0.4, 1.3), (0.24, 1.5), (0.2, 2.2), (0.26, 2.5), (0.16, 2.8), (0.0, 2.95)], COPPER, 10)
    Roof(f, -a, a, -b, b, 4.5, 8.0, over=1.0, lift=0.4, sweep=1.3).build(TILES, TILES_DARK, VERMILION_DARK, gold=GOLD, plaster=WHITE)


def east_gate(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, *spec["at"], spec["axis"], "nitenmon")
    temple.eight_legged_gate(f, (3.9, 2.3), 1.75, 6.1, 10.0, 2.1)


def torii(mesh: Mesh, spec: dict) -> None:
    temple.torii(Frame(mesh, *spec["at"], spec["axis"], "stone_torii"), STONE, STONE_DARK)


BUILDERS: dict = {"thunder_gate": thunder_gate, "shop_row": shop_row, "treasure_gate": treasure_gate, "main_hall": main_hall, "pagoda": pagoda,
                  "temple_house": temple_house, "tiled_house": tiled_house, "burner": burner, "water_pavilion": water_pavilion,
                  "east_gate": east_gate, "stone_torii": torii}
