"""The models made by hand in Nihombashi, put where monuments_nihombashi.py has planned them."""
import numpy as np
import shapely

import landmarks_shibuya
import landmarks_shinjuku
from common import GLASS, OFFICE
from drawing import Frame
from landmarks_shibuya import Figure, edges, parapet, roof
from lettering import lay, word
from masonry import PANE_LIT, front, lathe, opening, stone_house
from meshes import Mesh

STONE, STONE_LIGHT, STONE_DARK = (196, 188, 172), (214, 206, 190), (160, 152, 138)
BRONZE, BRONZE_WORN, BRONZE_DARK, GOLD, LAMP = (84, 86, 70), (112, 106, 78), (44, 46, 38), (214, 172, 84), (255, 226, 178)
CREAM, CREAM_LIGHT, TILE, BROWN = (222, 212, 192), (236, 228, 210), (212, 196, 168), (150, 108, 82)
GRANITE, GRANITE_DARK, GRANITE_LIGHT = (186, 178, 172), (150, 142, 138), (206, 200, 194)
WHITE, MILK, IRON, GREEN = (240, 240, 236), (222, 232, 238), (56, 58, 62), (62, 88, 74)

# how much of their own light the bronzes have under the lamps at night
SHINE = 0.45
# and the stones of the bridge
GLIMMER = 0.22


def _beast(mesh: Mesh, f: Frame, s: float, y: float, t: float, ahead: tuple, size: float) -> Figure:
    """A figure that stands in a frame at (s, y, t) and looks along `ahead` of it."""
    x, _, z = f.at(s, 0.0, t)
    figure = Figure(mesh, x, z, y, f.u * ahead[0] + f.v * ahead[1], SHINE)
    figure.axes = figure.axes * size
    return figure


def _seated(beast: Figure) -> None:
    """What the lions and the kirin have in common: a trunk that sits up on its haunches, with straight forelegs."""
    beast.limb([((0, 0.16, -0.46), 0.2, 0.2), ((0, 0.34, -0.36), 0.3, 0.3), ((0, 0.72, -0.08), 0.27, 0.3), ((0, 1.05, 0.1), 0.3, 0.3),
                ((0, 1.3, 0.16), 0.2, 0.22)], BRONZE, 9)
    for k in (-1, 1):
        beast.ball((k * 0.26, 0.3, -0.2), (0.16, 0.3, 0.34), BRONZE, 5, 8)
        beast.limb([((k * 0.32, 0.08, -0.2), 0.09, 0.09), ((k * 0.33, 0.07, 0.2), 0.09, 0.07)], BRONZE, 6)
        beast.limb([((k * 0.2, 1.0, 0.22), 0.13, 0.14), ((k * 0.19, 0.5, 0.34), 0.09, 0.1), ((k * 0.19, 0.08, 0.36), 0.08, 0.08)], BRONZE, 7)
        beast.ball((k * 0.19, 0.07, 0.43), (0.11, 0.07, 0.15), BRONZE_WORN, 3, 7)


def lion_head(lion: Figure, y: float, z: float) -> None:
    """A lion's head in its mane, the middle of the face at (y, z)."""
    lion.ball((0, y - 0.12, z - 0.26), (0.46, 0.54, 0.38), BRONZE, 7, 11)
    lion.ball((0, y + 0.02, z - 0.02), (0.24, 0.26, 0.24), BRONZE_WORN, 6, 9)
    lion.limb([((0, y - 0.04, z + 0.14), 0.15, 0.13), ((0, y - 0.07, z + 0.32), 0.11, 0.09)], BRONZE_WORN, 7)
    lion.ball((0, y - 0.01, z + 0.33), (0.06, 0.04, 0.03), BRONZE_DARK, 3, 6)
    for k in (-1, 1):
        lion.ball((k * 0.1, y + 0.08, z + 0.19), (0.035, 0.028, 0.02), BRONZE_DARK, 3, 5)
        lion.ball((k * 0.25, y + 0.24, z - 0.12), (0.08, 0.09, 0.05), BRONZE, 3, 6)
    # the locks of the mane, in two wreaths round the face
    for count, near, far, d in ((13, 0.6, 1.2, 0.16), (15, 0.8, 1.5, -0.06)):
        for q in (np.arange(count) + 0.5) * 2 * np.pi / count:
            at = lambda r, turn, out: (r * 0.44 * np.sin(q + turn), y - 0.12 - r * 0.5 * np.cos(q + turn), z - 0.2 + d + out)
            lion.spike([at(near, -0.24, 0.0), at(near, 0.24, 0.0), at(near * 1.1, 0.0, 0.16)], at(far, 0.12, -0.12),
                       BRONZE_WORN if count == 13 else BRONZE)


def seated_lion(lion: Figure) -> None:
    """With a forepaw on the arms of Tokyo."""
    _seated(lion)
    lion_head(lion, 1.62, 0.34)
    lion.ball((0.2, 0.36, 0.52), (0.26, 0.32, 0.06), GOLD, 6, 12)
    lion.limb([((0.16, 1.0, 0.24), 0.12, 0.12), ((0.24, 0.82, 0.5), 0.1, 0.1), ((0.2, 0.66, 0.6), 0.09, 0.08)], BRONZE, 7)
    lion.limb([((0.0, 0.2, -0.6), 0.06, 0.06), ((0.1, 0.5, -0.74), 0.05, 0.05), ((0.04, 0.8, -0.66), 0.05, 0.05), ((0.02, 0.95, -0.58), 0.12, 0.12)],
              BRONZE, 6)


def lying_lion(lion: Figure) -> None:
    """As in front of the department store: on its belly with the forepaws ahead and the head up."""
    lion.limb([((0, 0.3, -1.35), 0.2, 0.2), ((0, 0.42, -1.15), 0.36, 0.34), ((0, 0.45, -0.5), 0.34, 0.33), ((0, 0.6, 0.15), 0.38, 0.42),
               ((0, 0.86, 0.4), 0.28, 0.3)], BRONZE, 10)
    for k in (-1, 1):
        lion.ball((k * 0.32, 0.36, -0.95), (0.2, 0.36, 0.46), BRONZE, 6, 9)
        lion.limb([((k * 0.44, 0.1, -0.95), 0.1, 0.1), ((k * 0.46, 0.09, -0.35), 0.11, 0.08)], BRONZE, 6)
        lion.limb([((k * 0.32, 0.5, 0.2), 0.17, 0.2), ((k * 0.33, 0.16, 0.5), 0.14, 0.13), ((k * 0.31, 0.11, 1.15), 0.12, 0.1)], BRONZE, 7)
        lion.ball((k * 0.31, 0.1, 1.24), (0.15, 0.1, 0.18), BRONZE_WORN, 3, 7)
    lion_head(lion, 1.3, 0.62)
    lion.limb([((0.2, 0.2, -1.45), 0.06, 0.06), ((0.55, 0.09, -1.3), 0.05, 0.05), ((0.66, 0.08, -0.8), 0.05, 0.05), ((0.64, 0.1, -0.6), 0.1, 0.1)],
              BRONZE, 6)


def kirin(beast: Figure) -> None:
    """The beast of the bridge: scales, a horned head on a long neck, and fins for wings, to set out from here to all of Japan."""
    _seated(beast)
    beast.limb([((0, 1.12, 0.1), 0.25, 0.26), ((0, 1.45, 0.24), 0.18, 0.2), ((0, 1.78, 0.32), 0.15, 0.17), ((0, 1.98, 0.3), 0.1, 0.12)], BRONZE, 8)
    beast.limb([((0, 1.95, 0.22), 0.15, 0.15), ((0, 1.97, 0.42), 0.16, 0.15), ((0, 1.9, 0.64), 0.1, 0.1), ((0, 1.88, 0.82), 0.08, 0.07)], BRONZE_WORN,
               8)
    beast.limb([((0, 1.8, 0.5), 0.09, 0.03), ((0, 1.76, 0.76), 0.06, 0.03)], BRONZE, 6)
    for k in (-1, 1):
        beast.ball((k * 0.12, 2.03, 0.5), (0.035, 0.035, 0.035), GOLD, 3, 6)
        beast.spike([(k * 0.05, 2.08, 0.34), (k * 0.12, 2.06, 0.34), (k * 0.08, 2.06, 0.26)], (k * 0.17, 2.52, 0.02), BRONZE_WORN)
        beast.spike([(k * 0.13, 1.98, 0.32), (k * 0.17, 1.9, 0.3), (k * 0.15, 1.94, 0.22)], (k * 0.42, 2.06, 0.08), BRONZE)
        # the wings: long fins one behind the other, from the shoulders up and back
        for n, (up, back) in enumerate(((1.15, 0.5), (1.02, 0.78), (0.78, 0.98), (0.48, 1.08))):
            root = np.array((k * 0.24, 1.12 - n * 0.1, 0.02 - n * 0.07))
            tip = root + (k * (0.42 + n * 0.05), up, -back)
            beast.spike([root + (0, 0.22, 0.1), root + (k * 0.09, -0.12, 0.1), root + (0, -0.2, -0.2)], tip, BRONZE_WORN if n % 2 else BRONZE)
    # a crest down its neck, and the tail
    for y, z in ((1.86, 0.16), (1.66, 0.12), (1.46, 0.02), (1.24, -0.1)):
        beast.spike([(-0.06, y, z + 0.06), (0.06, y, z + 0.06), (0, y - 0.14, z)], (0, y + 0.14, z - 0.26), BRONZE_WORN)
    beast.limb([((0, 0.22, -0.6), 0.09, 0.09), ((0, 0.6, -0.8), 0.1, 0.1), ((0, 1.0, -0.78), 0.12, 0.1), ((0, 1.3, -0.9), 0.02, 0.02)], BRONZE, 7)


def _lantern(f: Frame, s: float, t: float, y: float, size: float) -> None:
    lathe(f, (s, t), [(0.0, y), (0.09 * size, y), (0.24 * size, y + 0.1 * size), (0.27 * size, y + 0.45 * size), (0.12 * size, y + 0.66 * size)], LAMP, 8,
          gain=1.1)
    lathe(f, (s, t), [(0.16 * size, y + 0.64 * size), (0.05 * size, y + 0.8 * size), (0.0, y + 0.95 * size)], BRONZE_DARK, 8)


def _lamp_pillar(f: Frame, s: float, t: float, foot: float, top: float, arms: int) -> None:
    """A bronze obelisk with a lantern on top and more of them on arms round it."""
    lathe(f, (s, t), [(0.62, foot), (0.62, foot + 0.3), (0.42, foot + 0.42), (0.27, top - 0.3), (0.42, top - 0.2), (0.42, top), (0.0, top)], BRONZE, 4)
    _lantern(f, s, t, top, 1.25)
    for q in np.arange(arms) * 2 * np.pi / arms:
        a, b = s + 0.72 * np.cos(q), t + 0.72 * np.sin(q)
        f.tube((s, top - 0.75, t), (a, top - 0.55, b), 0.05, 0.05, BRONZE, 5, matte=True, caps=False)
        _lantern(f, a, b, top - 0.5, 0.85)


def lion_bridge(mesh: Mesh, spec: dict) -> None:
    """The bridge that all of Japan's roads are measured from."""
    f = Frame(mesh, *spec["at"], spec["axis"], "nihombashi")
    half, wide = spec["half"]
    for k in (-1, 1):
        t = k * wide
        f.box(-half, half, 0.0, 0.28, t - 0.34, t + 0.34, STONE_DARK, gain=GLIMMER)
        f.box(-half, half, 0.28, 0.98, t - 0.24, t + 0.24, STONE, gain=GLIMMER)
        f.box(-half, half, 0.98, 1.16, t - 0.32, t + 0.32, STONE_LIGHT, gain=GLIMMER)
        posts = [s for s in np.linspace(-half, half, 11)[1:-1] if abs(s) > 3.0]
        for s in posts:
            f.box(s - 0.36, s + 0.36, 0.0, 1.3, t - 0.38, t + 0.38, STONE_LIGHT, gain=GLIMMER)
        # the pedestal in the middle, with the kirin back to back at the foot of the lamps
        f.box(-2.6, 2.6, 0.0, 0.4, t - 0.75, t + 0.75, STONE_DARK, gain=GLIMMER)
        f.box(-2.45, 2.45, 0.4, 1.9, t - 0.65, t + 0.65, STONE, gain=GLIMMER)
        f.box(-2.6, 2.6, 1.9, 2.1, t - 0.75, t + 0.75, STONE_LIGHT, gain=GLIMMER)
        _lamp_pillar(f, 0.0, t, 2.1, 6.4, 4)
        for way in (-1, 1):
            kirin(_beast(mesh, f, way * 1.35, 2.1, t, (way, 0), 1.0))
    # the corners: a lion on a post that bears the bridge's name, and its lamps a step behind
    for i in (-1, 1):
        for k in (-1, 1):
            s, t = i * half, k * wide
            f.box(s - 0.8, s + 0.8, 0.0, 0.4, t - 0.8, t + 0.8, STONE_DARK, gain=GLIMMER)
            f.box(s - 0.68, s + 0.68, 0.4, 2.3, t - 0.68, t + 0.68, STONE, gain=GLIMMER)
            f.box(s - 0.8, s + 0.8, 2.3, 2.5, t - 0.8, t + 0.8, STONE_LIGHT, gain=GLIMMER)
            seated_lion(_beast(mesh, f, s, 2.5, t, (i, 0), 0.95))
            back = s - i * 1.75
            f.box(back - 0.6, back + 0.6, 0.0, 1.5, t - 0.6, t + 0.6, STONE, gain=GLIMMER)
            _lamp_pillar(f, back, t, 1.5, 5.2, 3)
            f.box(s + i * 0.68 - 0.03, s + i * 0.68 + 0.03, 0.6, 2.2, t - 0.36, t + 0.36, BRONZE_DARK, matte=True)
            text = "日本橋" if i == k else "にほんばし"
            size = 0.44 if i == k else 0.27
            lay(f, word(text, size, 0.03, upright=True), lambda u, v, s=s, t=t, i=i: (s + i * 0.73, 1.4 + v, t - i * u), GOLD, 0.25)
    # the plate that the roads are measured from
    f.box(-0.42, 0.42, 0.0, 0.02, -0.42, 0.42, STONE_LIGHT, gain=GLIMMER)
    f.box(-0.3, 0.3, 0.0, 0.045, -0.3, 0.3, GOLD, matte=True)
    # the bridge's name on the expressway that has run over it since the Olympics of 1964
    for x, z, nx, nz in spec["plates"]:
        g = Frame(mesh, x, z, (nz, -nx), "plate")
        g.box(-3.6, 3.6, 12.5, 14.5, 0.02, 0.16, GREEN, matte=True)
        g.box(-3.75, 3.75, 12.4, 14.6, 0.0, 0.1, GOLD, matte=True)
        lay(g, word("日本橋", 1.55, 0.04), lambda u, v: (u * 1.35, 13.5 + v, 0.2), GOLD, 0.6)


def _pilasters(mesh: Mesh, ring: list, y0: float, y1: float, pitch: float, color) -> None:
    """Flat piers between the windows that stone_walls has set out with the same `pitch`."""
    for edge in edges(ring):
        count = int((edge.length - 0.8) / pitch)
        for i in range(count + 1):
            s = edge.length / 2 + (i - count / 2) * pitch
            if 0.4 < s < edge.length - 0.4:
                edge.box(mesh, s - 0.4, s + 0.4, y0, y1, 0.0, 0.35, color)


def mitsukoshi(mesh: Mesh, spec: dict) -> None:
    """The first department store in Japan, in the shape it has had since 1935."""
    rows = [(0.7, 4.5, 1.9, False), (6.4, 9.0, 1.5, False), (10.8, 13.2, 1.5, False), (14.8, 17.2, 1.5, False), (18.8, 21.2, 1.5, False),
            (22.8, 25.2, 1.5, False), (26.8, 29.2, 1.3, True)]
    ring = stone_house(mesh, spec, "mitsukoshi", CREAM, CREAM_LIGHT, rows, 5.2)
    _pilasters(mesh, ring, 5.6, 25.9, 5.2, CREAM_LIGHT)
    for edge in edges(ring):
        edge.box(mesh, 0.0, edge.length, 5.0, 5.6, 0.0, 0.5, CREAM_LIGHT)
        edge.box(mesh, 0.0, edge.length, 25.9, 26.5, 0.0, 0.5, CREAM_LIGHT)
    f, _ = front(mesh, ring, spec["facing"], "mitsukoshi-front")
    top = spec["top"]
    # the way in: a tall arch, a bronze canopy and the two lions that came from London in 1914
    f.box(-6.4, 6.4, 0.0, 14.6, 0.0, 0.7, CREAM_LIGHT)
    f.box(-7.0, 7.0, 14.6, 15.4, 0.0, 1.1, CREAM_LIGHT)
    f.face([(s, y, 0.75) for s, y in opening(0.0, 3.6, 5.6, 13.2, True)], PANE_LIT, 0.55)
    for s in (-1.8, 0.0, 1.8):
        f.box(s - 0.1, s + 0.1, 5.6, 12.0, 0.72, 0.9, BRONZE_DARK, matte=True)
    f.box(-3.6, 3.6, 8.8, 9.0, 0.72, 0.9, BRONZE_DARK, matte=True)
    f.box(-3.4, 3.4, 0.05, 4.4, 0.72, 0.78, PANE_LIT, gain=0.7)
    for s in np.linspace(-3.4, 3.4, 5):
        f.box(s - 0.09, s + 0.09, 0.0, 4.4, 0.74, 0.92, BRONZE_DARK, matte=True)
    f.box(-5.0, 5.0, 4.9, 5.2, 0.7, 3.6, BRONZE, matte=True)
    f.box(-4.6, 4.6, 4.84, 4.9, 1.0, 3.3, LAMP, gain=0.9)
    for s, t in spec["lions"]:
        f.box(s - 0.75, s + 0.75, 0.0, 0.25, t - 1.75, t + 1.75, GRANITE_DARK)
        f.box(s - 0.66, s + 0.66, 0.25, 1.0, t - 1.66, t + 1.66, GRANITE)
        lying_lion(_beast(mesh, f, s, 1.0, t, (0, 1), 1.0))
    # the house set back on the roof, and the tower over the way in
    f.box(-26.0, 26.0, top, top + 4.6, -34.0, -5.0, CREAM)
    f.box(-26.4, 26.4, top + 4.6, top + 5.1, -34.4, -4.6, CREAM_LIGHT)
    for half, y0, y1 in ((6.6, top, top + 7.0), (5.0, top + 7.0, top + 12.0), (3.4, top + 12.0, top + 15.6)):
        f.box(-half, half, y0, y1, -8.0 - half, -8.0 + half, CREAM)
        f.box(-half - 0.4, half + 0.4, y1 - 0.5, y1, -8.4 - half, -7.6 + half, CREAM_LIGHT)
        for s in (-half / 2, 0.0, half / 2):
            f.face([(q, y, -7.95 + half) for q, y in opening(s, half * 0.17, y0 + 1.4, y1 - 1.2, True)], PANE_LIT, 0.5)
    lathe(f, (0.0, -8.0), [(4.4, top + 15.6), (0.5, top + 19.6), (0.0, top + 20.6)], GOLD, 4, gain=0.3)
    f.tube((0.0, top + 20.0, -8.0), (0.0, top + 26.0, -8.0), 0.09, 0.05, WHITE, 6)


def takashimaya(mesh: Mesh, spec: dict) -> None:
    """The department store of 1933: arches along the street and the ends of rafters under its eaves, as on a temple."""
    rows = [(0.6, 6.6, 1.95, True), (9.4, 11.8, 1.4, False), (13.2, 15.6, 1.4, False), (17.0, 19.4, 1.4, False), (20.8, 23.2, 1.4, False),
            (24.6, 27.6, 1.4, True)]
    ring = stone_house(mesh, spec, "takashimaya", TILE, CREAM_LIGHT, rows, 5.4)
    top = spec["top"]
    _pilasters(mesh, ring, 8.6, 28.4, 5.4, TILE)
    for edge in edges(ring):
        for y0, y1, out in ((7.4, 8.6, 0.35), (28.4, 29.2, 0.5), (31.2, 32.1, 1.5)):
            edge.box(mesh, 0.0, edge.length, y0, y1, 0.0, out, CREAM_LIGHT)
        for s in np.arange(1.2, edge.length - 1.0, 2.4):
            edge.box(mesh, s - 0.2, s + 0.2, 30.4, 31.2, 0.0, 1.2, BROWN)
    f, half = front(mesh, ring, spec["facing"], "takashimaya-front")
    # the way in under a canopy, between red awnings
    f.box(-5.2, 5.2, 0.0, 7.3, 0.0, 0.5, CREAM_LIGHT)
    f.face([(s, y, 0.55) for s, y in opening(0.0, 3.9, 0.05, 6.8, True)], PANE_LIT, 0.65)
    for s in (-2.0, 0.0, 2.0):
        f.box(s - 0.08, s + 0.08, 0.0, 5.0, 0.52, 0.7, BRONZE_DARK, matte=True)
    f.box(-4.4, 4.4, 3.7, 3.95, 0.5, 3.2, BRONZE, matte=True)
    f.box(-4.0, 4.0, 3.64, 3.7, 0.8, 2.9, LAMP, gain=0.9)
    for s in np.arange(-half + 3.0, half - 2.0, 5.4):
        if abs(s) > 7.0:
            f.face([(s - 1.9, 3.3, 1.2), (s + 1.9, 3.3, 1.2), (s + 1.9, 4.5, 0.0), (s - 1.9, 4.5, 0.0)], (176, 30, 44), matte=True)
            f.face([(s - 1.9, 4.48, 0.0), (s + 1.9, 4.48, 0.0), (s + 1.9, 3.3, 1.18), (s - 1.9, 3.3, 1.18)], (128, 22, 34), matte=True)
    f.box(-17.0, 17.0, top, top + 6.5, -40.0, -12.0, TILE)
    f.box(-17.6, 17.6, top + 6.5, top + 7.2, -40.6, -11.4, CREAM_LIGHT)
    f.box(-6.0, 6.0, top + 7.2, top + 13.5, -30.0, -18.0, TILE)


def store_bridge(mesh: Mesh, spec: dict) -> None:
    """Two bridges over each other from house to house, each of glass between two white slabs."""
    ring = [tuple(p) for p in spec["ring"]]
    f = Frame(mesh, 0, 0, (1, 0), f"store-bridge{ring[0][0]:.0f}")
    for floor in spec["floors"]:
        landmarks_shibuya.shell(mesh, ring, floor, floor + 3.6, (170, 180, 186), GLASS, f"store-bridge{floor:.0f}")
        for y0, y1 in ((floor - 0.5, floor + 0.2), (floor + 3.4, floor + 4.0)):
            f.prism(shapely.Polygon(ring).buffer(0.15, join_style="mitre").exterior.coords[:-1], y0, y1, WHITE, matte=True)


def glass_roof(mesh: Mesh, spec: dict) -> None:
    """Panes on white ribs from wall to wall over a street, higher on the side of the frame's +t."""
    f = Frame(mesh, *spec["at"], spec["axis"], "glass-roof")
    a, b = spec["half"]
    y = lambda t: spec["low"] + (spec["high"] - spec["low"]) * (t + b) / (2 * b)
    count = round(2 * a / 4.0)
    ribs, across = np.linspace(-a, a, count + 1), np.linspace(-b, b, 4)
    for s0, s1 in zip(ribs, ribs[1:]):
        for t0, t1 in zip(across, across[1:]):
            f.face([(s0, y(t0), t0), (s1, y(t0), t0), (s1, y(t1), t1), (s0, y(t1), t1)], MILK, 0.3)
            f.face([(s0, y(t1) + 0.1, t1), (s1, y(t1) + 0.1, t1), (s1, y(t0) + 0.1, t0), (s0, y(t0) + 0.1, t0)], MILK, matte=True)
    for s in ribs:
        f.beam([(s, y(-b) - 0.6, -b), (s, y(b) - 0.6, b)], 0.24, 0.6, WHITE, matte=True)
    for t in across:
        f.beam([(-a, y(t) - 0.2, t), (a, y(t) - 0.2, t)], 0.16, 0.34, WHITE, matte=True)


def old_office(mesh: Mesh, spec: dict) -> None:
    """The house of 1930 by the bridge: two storeys of stone, brown tiles over them."""
    rows = [(0.8, 5.6, 1.2, True), (7.4, 9.8, 0.9, False), (11.4, 13.8, 0.8, False), (15.4, 17.8, 0.8, False), (19.4, 21.8, 0.8, False),
            (23.4, 25.8, 0.8, False), (28.0, 31.4, 0.8, True)]
    ring = stone_house(mesh, spec, "old-office", BROWN, CREAM, rows, 3.4)
    for edge in edges(ring):
        for y0, y1, out in ((6.2, 6.9, 0.45), (26.6, 27.3, 0.5)):
            edge.box(mesh, 0.0, edge.length, y0, y1, 0.0, out, CREAM)


def stock_exchange(mesh: Mesh, spec: dict) -> None:
    """The Tokyo Stock Exchange in Kabutocho."""
    top, high = spec["top"], spec["high"]
    rows = [(1.0, 6.4, 1.1, False), (12.0, 31.0, 0.9, False)]
    stone_house(mesh, spec, "exchange", GRANITE, GRANITE_LIGHT, rows, 4.2)
    offices = [tuple(p) for p in spec["tower"]]
    landmarks_shibuya.shell(mesh, offices, top, high, GRANITE_LIGHT, OFFICE, "exchange-tower", 4.2)
    roof(mesh, offices, high, (128, 124, 116), "exchange-tower")
    parapet(mesh, offices, high, 1.4, GRANITE_DARK)
    # the drum at the corner, as on the exchange of 1931 that stood here
    x, z, radius = spec["drum"]
    f = Frame(mesh, x, z, (1, 0), "exchange-drum")
    lathe(f, (0, 0), [(radius + 0.5, 0.0), (radius + 0.5, 1.2), (radius, 1.2), (radius, top + 1.0), (radius + 0.7, top + 1.2),
                      (radius + 0.7, top + 2.4), (radius - 1.0, top + 2.4), (0.0, top + 2.6)], GRANITE, 28)
    for q in np.arange(28) * 2 * np.pi / 28:
        c, s = np.cos(q), np.sin(q)
        tall = [(c * (radius + 0.02) - s * w, y, s * (radius + 0.02) + c * w)
                for w, y in ((0.75, 9.0), (-0.75, 9.0), (-0.75, top - 4.0), (0.75, top - 4.0))]
        f.face(tall, PANE_LIT if round(q * 28) % 3 else (60, 74, 90), 0.4)
        out = q + np.pi / 28
        f.tube((np.cos(out) * (radius + 0.1), 7.6, np.sin(out) * (radius + 0.1)),
               (np.cos(out) * (radius + 0.1), top - 2.4, np.sin(out) * (radius + 0.1)), 0.55, 0.5, GRANITE_LIGHT, 8, matte=True, caps=False)
    for y0, y1 in ((6.4, 7.6), (top - 2.4, top - 1.2)):
        lathe(f, (0, 0), [(radius, y0 - 0.1), (radius + 0.8, y0), (radius + 0.8, y1), (radius, y1 + 0.1)], GRANITE_LIGHT, 28)


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "tower": landmarks_shibuya.tower, "lion_bridge": lion_bridge, "mitsukoshi": mitsukoshi,
                  "takashimaya": takashimaya, "store_bridge": store_bridge, "glass_roof": glass_roof, "old_office": old_office, "stock_exchange": stock_exchange}
