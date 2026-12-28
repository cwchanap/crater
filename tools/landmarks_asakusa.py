"""The models made by hand in Asakusa and across the river from it, put where monuments_asakusa.py has planned them."""
import numpy as np

import landmarks_sensoji
import landmarks_shinjuku
from common import GLASS, PLAIN
from drawing import Frame
from landmarks_shibuya import Figure, edges, roof, shell
from masonry import dome, lathe, skin, stone_house
from meshes import Mesh

STEEL, MILK, CREAM, BROWN = (190, 192, 190), (226, 232, 234), (222, 206, 176), (138, 92, 66)
WOOD, WOOD_DARK, GLOW = (188, 146, 100), (132, 96, 64), (255, 222, 170)
RED, RED_DARK, BLACK = (200, 44, 40), (150, 34, 32), (30, 30, 34)
FLAME, AMBER, FOAM = (240, 188, 60), (212, 156, 58), (244, 242, 234)
SKIN, COAT, HAIR = (238, 194, 156), (244, 244, 240), (66, 44, 32)
TREE, TREE_DARK, TREE_LIT = (214, 222, 230), (160, 172, 184), (150, 210, 255)


def covered_pavement(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, 0, 0, (1, 0), f"pavement{spec['ring'][0][0]:.0f}")
    under, top, color = spec["under"], spec["top"], spec["color"]
    f.prism(spec["ring"], under, top, color, matte=True)
    for x, z in spec["posts"]:
        f.tube((x, 0.0, z), (x, under, z), 0.09, 0.09, color, 6, matte=True, caps=False)
        f.box(x - 0.28, x + 0.28, under - 0.1, under, z - 0.28, z + 0.28, GLOW, gain=0.8)


def arcade(mesh: Mesh, spec: dict) -> None:
    f = Frame(mesh, 0, 0, (1, 0), f"arcade{spec['line'][0][0]:.0f}")
    half, eave, rise = spec["half"], spec["eave"], spec["top"] - spec["eave"]
    across = np.linspace(-1, 1, 7)
    for a, b in zip(np.asarray(spec["line"], float), np.asarray(spec["line"], float)[1:]):
        length = float(np.linalg.norm(b - a))
        u = (b - a) / length
        v = np.array((-u[1], u[0]))

        def at(d: float, w: float, off: float = 0.0, a=a, u=u, v=v) -> tuple[float, float, float]:
            x, z = a + u * d + v * w * (half + off)
            return (x, eave + (rise + off) * np.cos(w * np.pi / 2), z)

        steps = max(round(length / 4.0), 1)
        for i in range(steps):
            d0, d1 = i * length / steps, (i + 1) * length / steps
            for w0, w1 in zip(across, across[1:]):
                pane = [at(d0, w0), at(d1, w0), at(d1, w1), at(d0, w1)]
                f.face(pane, MILK, 0.22)
                f.face([at(d0, w1, 0.08), at(d1, w1, 0.08), at(d1, w0, 0.08), at(d0, w0, 0.08)], MILK, matte=True)
            if i % 2 == 0:
                f.beam([(x, y - 0.2, z) for x, y, z in (at(d0, w, -0.05) for w in across)], 0.18, 0.2, STEEL, matte=True)
                x, _, z = at((d0 + d1) / 2, 0.0)
                f.tube((x, eave - 0.1, z), (x, eave + rise - 0.1, z), 0.03, 0.03, STEEL, 4, matte=True, caps=False)
                lathe(f, (x, z), [(0.05, eave - 0.7), (0.32, eave - 0.45), (0.32, eave - 0.3), (0.05, eave - 0.1)], GLOW, 8, gain=1.0)
        for w in (-1, 1):
            (x0, _, z0), (x1, _, z1) = at(0, w), at(length, w)
            f.beam([(x0, eave - 0.35, z0), (x1, eave - 0.35, z1)], 0.3, 0.4, STEEL, matte=True)


def tourist_centre(mesh: Mesh, spec: dict) -> None:
    """Eight houses on top of each other, each with its own slope of roof and louvres of cedar before its glass."""
    f = Frame(mesh, *spec["at"], spec["axis"], "tourist-centre")
    a, b = spec["half"]
    slopes = [(0.0, 0.0), (0.7, -0.3), (-0.9, 0.5), (0.5, 0.6), (-0.6, -0.5), (0.9, 0.2), (-0.5, 0.7), (0.4, -0.6)]
    each = spec["top"] / len(slopes)
    # the middle of the slab over a floor
    slab = lambda i, s, t: (i + 1) * each - 0.58 + slopes[i][0] * s / a + slopes[i][1] * t / b
    for i in range(len(slopes)):
        y0, y1 = i * each, (i + 1) * each
        inset = 0.35 + 0.25 * (i % 2)
        a1, b1 = a - inset, b - inset
        f.box(-a1, a1, y0, y1, -b1, b1, (86, 98, 104) if i % 3 else GLOW, gain=0.0 if i % 3 else 0.35)
        # the slab of its roof, sloping both ways
        low, high = ([(s, slab(i, s, t) + d, t) for s, t in ((-a - 0.5, -b - 0.5), (-a - 0.5, b + 0.5), (a + 0.5, b + 0.5), (a + 0.5, -b - 0.5))]
                     for d in (-0.17, 0.18))
        skin(f, low, high, WOOD)
        f.face(high, WOOD_DARK, matte=True)
        f.face(low[::-1], WOOD, matte=True)
        for half, out, turned in ((a, b, False), (b, a, True)):
            for k in (-1, 1):
                for p in np.linspace(-half + 0.3, half - 0.3, round(half * 2 / 1.25)):
                    s, t = (k * (out - 0.1), p) if turned else (p, k * (out - 0.1))
                    # from slab to slab
                    f.box(s - 0.07, s + 0.07, slab(i - 1, s, t) if i else 0.0, slab(i, s, t), t - 0.07, t + 0.07, WOOD if i else WOOD_DARK, matte=True)


def old_bar(mesh: Mesh, spec: dict) -> None:
    """Kamiya Bar, brown tiles and round windows since 1921."""
    stone_house(mesh, spec, "kamiya", BROWN, (196, 176, 146), [(0.9, 3.8, 1.15, True), (6.6, 9.4, 0.8, False), (10.6, 13.2, 0.8, False),
                                                               (14.6, 18.2, 0.8, True)], 3.2)


def department_store(mesh: Mesh, spec: dict) -> None:
    """Tobu's station behind the department store's front of 1931, with tall arches over the trains and a clock over the corner."""
    rows = [(0.6, 4.4, 2.0, False), (8.2, 16.4, 1.9, True), (18.4, 21.0, 1.6, False), (22.6, 25.2, 1.6, False), (26.8, 29.4, 1.6, False),
            (32.6, 35.6, 1.6, True)]
    ring = stone_house(mesh, spec, "ekimise", CREAM, (236, 226, 204), rows, 5.6)
    # in the middle of the short front towards the crossing
    end = max(edges(ring), key=lambda e: e.n[1] if e.length > 8 else -1)
    x, _, z = end.at(end.length / 2, 0.0)
    f = Frame(mesh, x, z, end.u, "clock")
    f.box(-4.6, 4.6, spec["top"], spec["top"] + 4.6, -4.6, 0.6, CREAM, matte=True)
    dial = [(2.0 * np.cos(q), spec["top"] + 2.4 + 2.0 * np.sin(q), 0.7) for q in np.linspace(0, 2 * np.pi, 21)[:-1]]
    f.face(dial, (250, 246, 230), 0.6)
    for q, length in ((np.pi / 2 - 0.9, 1.1), (np.pi / 2 + 0.6, 1.6)):
        f.beam([(0.0, spec["top"] + 2.35, 0.76), (length * np.cos(q), spec["top"] + 2.35 + length * np.sin(q), 0.76)], 0.12, 0.16, BLACK, matte=True)


def beer_hall(mesh: Mesh, spec: dict) -> None:
    """Philippe Starck's black cup and the golden flame that lies on it."""
    f = Frame(mesh, *spec["at"], spec["axis"], "beer-hall")
    (a, b), top = spec["half"], spec["top"]
    ring = lambda k, y: [(s, y, t) for s, t in ((-a + k, -b + k * 0.8), (-a + k, b - k * 0.8), (a - k, b - k * 0.8), (a - k, -b + k * 0.8))]
    f.box(-a + 3.2, a - 3.2, 0.0, 2.2, -b + 2.6, b - 2.6, GLOW, gain=0.5)
    skin(f, ring(2.2, 2.2), ring(0.0, top - 1.0), BLACK, matte=False)
    f.face(ring(2.2, 2.2)[::-1], BLACK, matte=True)
    skin(f, ring(0.0, top - 1.0), ring(0.3, top), (64, 64, 70))
    f.face(ring(0.3, top), (64, 64, 70), matte=True)
    # small round windows, as in a ship
    for y in (9.0, 15.0, 21.0):
        lean = 2.2 * (1 - (y - 2.2) / (top - 3.2))
        for s in np.arange(-14, 15, 4.0):
            f.face([(s + 0.45 * np.cos(q), y + 0.45 * np.sin(q), b - lean * 0.8 + 0.06) for q in np.linspace(0, 2 * np.pi, 9)[:-1]], GLOW, 0.4)
    f.tube((-3.0, top, 0.0), (-3.0, top + 4.5, 0.0), 2.6, 1.8, FLAME, 12, matte=True)
    # from its round head, over its belly, to the tail
    path = [(-18.6, 9.0, 0.3), (-17.4, 9.0, 2.6), (-13.5, 8.6, 4.6), (-8.0, 7.9, 5.4), (-1.5, 7.2, 4.7), (5.0, 6.8, 3.3), (11.0, 7.1, 2.1),
            (16.5, 8.2, 1.2), (21.5, 10.0, 0.25)]
    turn = np.linspace(0, 2 * np.pi, 13)[:-1]
    rings = [[(s, top + y + r * np.sin(q), 0.85 * r * np.cos(q)) for q in turn] for s, y, r in path]
    for one, two in zip(rings, rings[1:]):
        skin(f, one, two, FLAME, gain=0.3, back=True)


def beer_tower(mesh: Mesh, spec: dict) -> None:
    """Asahi's tower, a glass of beer with its head."""
    ring, top = [tuple(p) for p in spec["ring"]], spec["top"]
    shell(mesh, ring, 0.0, top * 0.84, AMBER, GLASS, "beer-tower")
    shell(mesh, ring, top * 0.84, top, FOAM, PLAIN, "beer-foam")
    roof(mesh, ring, top, FOAM, "beer-foam")
    f = Frame(mesh, *np.mean(ring, axis=0), (0.8194, 0.5732), "foam")
    for n, edge in enumerate(edges(ring)):
        x, _, z = edge.at(edge.length / 2, 0.0)
        s, t = np.dot((x, z) - f.o, f.u) * 0.86, np.dot((x, z) - f.o, f.v) * 0.86
        f.blob((s, top - 0.5, t), min(edge.length * 0.4, 5.0), FOAM, f"foam{n}", squash=0.7, fine=False)


def red_bridge(mesh: Mesh, spec: dict) -> None:
    for number, (a, b) in enumerate(np.asarray(spec["edges"], float)):
        length = float(np.linalg.norm(b - a))
        f = Frame(mesh, *a, (b - a) / length, f"azuma-{number}")
        f.box(0.0, length, 0.0, 0.22, -0.3, 0.3, (190, 186, 176), matte=True)
        f.box(0.0, length, 1.12, 1.28, -0.11, 0.11, RED, matte=True)
        f.box(0.0, length, 0.35, 0.45, -0.05, 0.05, RED, matte=True)
        for s in np.linspace(0.15, length - 0.15, round(length / 2.8) + 1):
            f.box(s - 0.12, s + 0.12, 0.2, 1.36, -0.13, 0.13, RED_DARK, matte=True)
        for s in np.arange(0.7, length, 0.7):
            f.box(s - 0.025, s + 0.025, 0.45, 1.12, -0.025, 0.025, RED, matte=True)
    for number, (x, z) in enumerate(spec["lamps"]):
        f = Frame(mesh, x, z, (1, 0), f"azuma-lamp-{number}")
        lathe(f, (0, 0), [(0.3, 0.2), (0.3, 0.7), (0.14, 0.9), (0.09, 1.3), (0.08, 4.4), (0.2, 4.5)], RED_DARK, 8)
        lathe(f, (0, 0), [(0.2, 4.5), (0.32, 4.7), (0.32, 5.1), (0.2, 5.3)], (255, 236, 206), 8, gain=1.1)
        lathe(f, (0, 0), [(0.36, 5.3), (0.1, 5.5), (0.0, 5.7)], RED_DARK, 8)


def chef(mesh: Mesh, spec: dict) -> None:
    """The head and shoulders of a cook, eleven metres high."""
    man = Figure(mesh, *spec["at"], spec["roof"], spec["facing"])
    man.limb([((0, 0.0, 0), 4.3, 2.7), ((0, 2.2, 0), 4.5, 2.7), ((0, 3.6, 0), 3.9, 2.3), ((0, 4.4, 0), 1.5, 1.4)], COAT, 14)
    man.limb([((0, 4.1, 0.1), 1.75, 1.7), ((0, 4.9, 0.1), 1.35, 1.3)], RED, 12)
    man.ball((0, 6.4, 0.25), (1.75, 2.0, 1.75), SKIN, 8, 14)
    man.ball((0, 6.2, 2.05), (0.34, 0.36, 0.34), SKIN, 4, 7)
    for k in (-1, 1):
        man.ball((k * 1.75, 6.3, 0.2), (0.25, 0.5, 0.35), SKIN, 4, 6)
        man.ball((k * 0.62, 6.85, 1.72), (0.17, 0.24, 0.12), HAIR, 4, 7)
        man.limb([((k * 0.35, 7.3, 1.75), 0.1, 0.1), ((k * 0.95, 7.36, 1.55), 0.1, 0.1)], HAIR, 5)
        man.limb([((k * 0.06, 5.72, 2.02), 0.2, 0.2), ((k * 0.62, 5.66, 1.92), 0.2, 0.18), ((k * 1.15, 5.95, 1.55), 0.07, 0.07)], HAIR, 6)
        for y in (1.0, 2.1, 3.2):
            man.ball((k * 0.7, y, 2.55), (0.18, 0.18, 0.14), (200, 170, 90), 3, 6)
    # the tall hat, puffed out at its top
    man.limb([((0, 7.55, 0.1), 1.8, 1.8), ((0, 8.6, 0.05), 1.72, 1.72)], COAT, 14)
    man.limb([((0, 8.6, 0.0), 1.9, 1.9), ((0, 9.5, 0.0), 2.5, 2.4), ((0, 10.5, 0.0), 2.5, 2.4), ((0, 11.2, 0.0), 1.5, 1.5)], COAT, 14)


def skytree(mesh: Mesh, spec: dict) -> None:
    """The tower of 634 m: three legs that turn into a round lattice, two decks and the mast."""
    f = Frame(mesh, *spec["at"], (1, 0), "skytree")

    def lattice(q: float, y: float) -> tuple[float, float, float]:
        """The outside at an angle: a triangle on the ground, a circle from 300 m up."""
        w = min(y / 300.0, 1.0)
        r = 38.0 + (17.0 - 38.0) * w**0.8 if y < 300 else 17.0 - 4.5 * (y - 300) / 200
        corner = 1.0 / max(np.cos((q + np.pi / 2) % (2 * np.pi / 3) - np.pi / 3), 0.5)
        r *= (corner * 0.62) * (1 - w) + w
        return (r * np.cos(q), y, r * np.sin(q))

    turns = np.linspace(0, 2 * np.pi, 13)[:-1]
    levels = [0, 45, 90, 135, 180, 225, 270, 310, 340]
    for i, q in enumerate(turns):
        for y0, y1 in zip(levels, levels[1:]):
            f.tube(lattice(q, y0), lattice(q, y1), 1.3, 1.2, TREE, 5, gain=0.3, caps=False)
            f.tube(lattice(q, y0), lattice(turns[(i + 1) % 12] + (2 * np.pi if i == 11 else 0), y1), 0.6, 0.6, TREE_DARK, 4, matte=True, caps=False)
            f.tube(lattice(q, y1), lattice(turns[(i + 1) % 12] + (2 * np.pi if i == 11 else 0), y1), 0.7, 0.7, TREE, 4, matte=True, caps=False)
    lathe(f, (0, 0), [(8.0, 0), (7.0, 340)], TREE_DARK, 12)
    lathe(f, (0, 0), [(9.0, 334), (16.5, 340), (25.0, 352), (26.0, 366), (16.0, 372), (11.0, 376), (10.0, 436), (15.0, 444), (18.0, 452), (17.0, 460),
                      (8.0, 466), (5.5, 496), (4.0, 498), (3.4, 560), (2.2, 562), (1.8, 620), (0.0, 634)], TREE, 18, gain=0.25)
    for r, y in ((26.2, 355), (26.5, 362), (18.3, 450), (17.6, 457)):
        lathe(f, (0, 0), [(r, y), (r, y + 1.8)], TREE_LIT, 18, gain=1.0)
    lathe(f, (0, 0), dome(2.6, 496, 4, 3), TREE_LIT, 10, gain=0.8)


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, **landmarks_sensoji.BUILDERS, "covered_pavement": covered_pavement, "arcade": arcade,
                  "tourist_centre": tourist_centre, "old_bar": old_bar, "department_store": department_store, "beer_hall": beer_hall,
                  "beer_tower": beer_tower, "red_bridge": red_bridge, "chef": chef, "skytree": skytree}
