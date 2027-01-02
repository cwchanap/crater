"""What the sights of Osaka share: the giant figures over its shops, its posters, rails and lanterns. Put where monuments_osaka.py
and the districts' own files have planned them."""
import numpy as np

import landmarks_asakusa
import landmarks_shinjuku
import landmarks_ueno
from drawing import Frame, Roof
from landmarks_shibuya import BUILDERS as BLOCKS
from landmarks_shibuya import Figure, Front, _disc, face
from masonry import lathe
from meshes import Mesh

WHITE, BLACK, STEEL, STONE, STONE_DARK = (246, 244, 236), (30, 28, 30), (150, 156, 164), (170, 166, 156), (126, 122, 114)
RED, RED_DARK, ORANGE, YELLOW, GOLD = (222, 48, 36), (160, 32, 28), (240, 136, 50), (250, 206, 60), (230, 184, 74)
SKIN, PAPER, WOOD, WOOD_DARK, TILE = (240, 196, 156), (255, 236, 200), (150, 104, 66), (92, 62, 42), (84, 90, 98)
GREEN, GREEN_DARK, CREAM = (62, 150, 84), (36, 104, 62), (246, 226, 176)
# how strongly the giants are lit from within and by their spotlights
GIANT = 0.34


def bend(figure: Figure, path: list, rgb, sides: int = 7) -> None:
    """A round tube of changing thickness through (point, radius), whichever way it runs."""
    points = np.array([p for p, _ in path], float)
    axis = np.eye(3)[int(np.argmin(np.ptp(points, axis=0)))]
    turn = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    rings = []
    for i, (_, r) in enumerate(path):
        along = points[min(i + 1, len(path) - 1)] - points[max(i - 1, 0)]
        side = np.cross(along, axis)
        side /= np.linalg.norm(side)
        over = np.cross(along / np.linalg.norm(along), side)
        rings.append(points[i] + r * (np.outer(np.cos(turn), side) + np.outer(np.sin(turn), over)))
    figure.skin(rings, rgb)
    for ring, out in ((rings[0], points[0] - points[1]), (rings[-1], points[-1] - points[-2])):
        face(figure.mesh, [figure.place(p) for p in ring], out @ figure.axes, rgb, glow=figure.glow)


def crab(g: Figure) -> None:
    """Nine metres from claw to claw."""
    g.ball((0, 0, 1.7), (2.5, 1.35, 1.0), RED, 7, 14)
    g.ball((0, -0.35, 2.1), (1.9, 0.9, 0.75), ORANGE, 5, 12)
    for k in (-1, 1):
        g.limb([((k * 0.5, 1.0, 2.2), 0.13, 0.13), ((k * 0.62, 1.85, 2.4), 0.11, 0.11)], RED, 6)
        g.ball((k * 0.62, 1.95, 2.45), (0.3, 0.3, 0.3), BLACK, 4, 8)
        for n, (out, up, down) in enumerate(((4.5, 1.0, -1.3), (4.3, 0.5, -2.0), (3.7, 0.0, -2.5), (2.9, -0.5, -2.8))):
            z = 2.0 - 0.28 * n
            bend(g, [((k * 1.9, 0.1 - 0.25 * n, z), 0.34), ((k * (out * 0.72), up, z + 0.3), 0.3), ((k * out, (up + down) / 2, z + 0.25), 0.22),
                     ((k * (out - 0.1), down, z), 0.05)], RED if n % 2 == 0 else ORANGE)
        bend(g, [((k * 1.7, 0.6, 2.2), 0.4), ((k * 2.9, 1.5, 2.6), 0.42), ((k * 3.1, 2.3, 2.7), 0.36)], RED)
        g.ball((k * 3.1, 2.9, 2.7), (0.72, 0.85, 0.5), RED, 5, 9)
        g.spike([(k * 2.5, 3.1, 2.4), (k * 2.5, 3.1, 3.0), (k * 3.0, 3.4, 3.0), (k * 3.0, 3.4, 2.4)], (k * 2.55, 4.5, 2.7), WHITE)
        g.spike([(k * 3.25, 3.3, 2.4), (k * 3.25, 3.3, 3.0), (k * 3.75, 3.0, 3.0), (k * 3.75, 3.0, 2.4)], (k * 3.4, 4.6, 2.7), RED_DARK)


def octopus(g: Figure) -> None:
    """With the twisted towel of a festival round its head."""
    g.ball((0, 1.2, 2.0), (1.85, 2.0, 1.6), RED, 8, 14)
    bend(g, [((1.75 * np.cos(q), 1.75, 2.0 + 1.5 * np.sin(q)), 0.2) for q in np.linspace(0.02, 2 * np.pi, 13)], WHITE, 6)
    for k in (-1, 1):
        g.ball((k * 0.72, 1.0, 3.3), (0.5, 0.56, 0.3), WHITE, 5, 9)
        g.ball((k * 0.6, 0.98, 3.56), (0.24, 0.28, 0.14), BLACK, 4, 7)
        for n, (out, low, curl) in enumerate(((3.9, -1.3, 1.0), (3.1, -2.1, 0.7), (1.9, -2.6, 0.5))):
            z = 1.7 + 0.45 * n
            bend(g, [((k * 0.9, -0.3, z), 0.55), ((k * out * 0.55, low * 0.8, z + 0.3), 0.46), ((k * out * 0.9, low, z + 0.2), 0.34),
                     ((k * (out + 0.3), low + curl * 0.8, z + 0.1), 0.22), ((k * (out - 0.2), low + curl * 1.3, z), 0.08)], RED)
            g.ball((k * out * 0.72, low * 0.95 - 0.1, z + 0.62), (0.17, 0.17, 0.1), CREAM, 3, 6)
    bend(g, [((0, 0.25, 3.3), 0.42), ((0, 0.1, 4.0), 0.34)], ORANGE)
    # a skewer of dumplings in one of its arms
    bend(g, [((3.9, -0.6, 2.2), 0.06), ((4.2, 2.6, 2.3), 0.05)], WOOD, 5)
    for n in range(3):
        g.ball((3.98 + 0.08 * n, 0.5 + 0.8 * n, 2.24), (0.46, 0.42, 0.46), (206, 138, 66), 5, 8)


def dragon(g: Figure) -> None:
    """Green and gold, coming out of the wall over a noodle shop."""
    path = [((-4.4, 0.4, 0.5), 0.15), ((-3.8, 1.5, 0.9), 0.4), ((-2.6, 1.9, 1.3), 0.6), ((-1.5, 0.9, 1.5), 0.7), ((-0.4, 0.3, 1.7), 0.75),
            ((0.7, 1.0, 1.8), 0.75), ((1.4, 2.3, 2.0), 0.7), ((2.4, 3.0, 2.4), 0.66), ((3.2, 2.8, 2.9), 0.7)]
    bend(g, path, GREEN, 9)
    for (p, r), (q, _) in zip(path[1:-1], path[2:]):
        x, y, z = (np.asarray(p) + np.asarray(q)) / 2
        g.spike([(x - 0.3, y + r * 0.7, z - 0.1), (x + 0.3, y + r * 0.7, z - 0.1), (x, y + r * 0.7, z + 0.2)], (x - 0.1, y + r + 0.75, z), YELLOW)
        g.ball((x, y - r * 0.25, z + r * 0.62), (0.34, 0.28, 0.3), CREAM, 4, 7)
    g.ball((3.5, 2.8, 3.2), (0.85, 0.75, 0.95), GREEN, 6, 10)
    bend(g, [((3.6, 2.75, 3.8), 0.6), ((3.75, 2.7, 4.7), 0.42)], GREEN, 8)
    bend(g, [((3.6, 2.2, 3.7), 0.36), ((3.75, 1.95, 4.5), 0.26)], RED, 8)
    for k in (-1, 1):
        g.ball((3.55 + k * 0.5, 3.3, 3.85), (0.24, 0.26, 0.2), WHITE, 4, 7)
        g.ball((3.58 + k * 0.5, 3.32, 4.03), (0.11, 0.12, 0.08), BLACK, 3, 6)
        bend(g, [((3.4 + k * 0.45, 3.4, 3.0), 0.16), ((3.3 + k * 0.8, 4.3, 2.6), 0.12), ((3.3 + k * 0.9, 4.9, 2.7), 0.04)], YELLOW, 6)
        bend(g, [((3.75 + k * 0.35, 2.7, 4.6), 0.07), ((3.75 + k * 1.3, 2.9, 4.9), 0.06), ((3.75 + k * 1.9, 2.3, 4.7), 0.03)], YELLOW, 5)
    for x, y in ((-1.3, 0.3), (1.2, 1.2)):
        bend(g, [((x, y, 1.9), 0.3), ((x + 0.2, y - 0.9, 2.5), 0.24), ((x + 0.5, y - 1.2, 3.0), 0.18)], GREEN_DARK)
        for d in (-0.25, 0.0, 0.25):
            g.spike([(x + 0.42 + d, y - 1.3, 2.9), (x + 0.58 + d, y - 1.3, 2.9), (x + 0.5 + d, y - 1.15, 2.95)], (x + 0.5 + d, y - 1.5, 3.4), WHITE)


def sushi(g: Figure) -> None:
    """A hand that holds out one piece of tuna."""
    bend(g, [((1.6, 2.6, 0.2), 0.85), ((1.1, 2.0, 1.4), 0.75)], WHITE, 10)
    bend(g, [((1.1, 2.0, 1.4), 0.5), ((0.7, 1.5, 2.2), 0.46)], SKIN, 9)
    g.ball((0.45, 1.15, 2.6), (0.95, 0.5, 0.75), SKIN, 6, 10)
    for n, x in enumerate((-0.75, -0.25, 0.25)):
        bend(g, [((x + 0.7, 1.35, 2.6 + 0.1 * n), 0.25), ((x - 0.15, 1.45, 3.0 + 0.1 * n), 0.23), ((x - 0.75, 0.95, 3.15 + 0.1 * n), 0.2)], SKIN)
    bend(g, [((0.9, 0.8, 2.9), 0.27), ((0.2, 0.25, 3.3), 0.24), ((-0.5, 0.2, 3.3), 0.2)], SKIN)
    bend(g, [((-2.0, 0.1, 2.75), 0.3), ((-1.7, 0.1, 2.75), 0.55), ((0.1, 0.1, 2.75), 0.55), ((0.4, 0.1, 2.75), 0.3)], WHITE, 10)
    bend(g, [((-2.4, 0.3, 2.75), 0.14), ((-1.9, 0.62, 2.75), 0.45), ((0.3, 0.62, 2.75), 0.45), ((0.8, 0.25, 2.75), 0.14)], (226, 60, 62), 10)


def gyoza(g: Figure) -> None:
    """A plate of three dumplings, pleated along the top."""
    for n, (y, size) in enumerate(((0.0, 1.0), (1.55, 1.0), (3.1, 1.0))):
        z = 1.5 - 0.12 * n
        turns = np.linspace(-1, 1, 9)
        bend(g, [((2.5 * size * w, y + 0.55 * (1 - w * w), z), max(0.95 * size * (1 - w * w) ** 0.6, 0.08)) for w in turns], (238, 204, 146), 10)
        bend(g, [((1.9 * size * w, y - 0.3 + 0.55 * (1 - w * w), z + 0.25), max(0.72 * size * (1 - w * w) ** 0.6, 0.06)) for w in turns], (196, 118, 52), 8)
        for w in np.linspace(-0.75, 0.75, 7):
            top = y + 0.55 * (1 - w * w) + 0.95 * (1 - w * w) ** 0.6
            g.ball((2.5 * w, top - 0.02, z + 0.1), (0.24, 0.22, 0.34), (246, 220, 170), 4, 6)


def cook(g: Figure) -> None:
    """A cook with crossed arms and a stern brow, from the waist up: never dip twice."""
    g.limb([((0, 0, 0.9), 1.5, 0.9), ((0, 1.3, 0.95), 1.75, 1.0), ((0, 2.1, 0.9), 1.45, 0.85), ((0, 2.5, 0.9), 0.55, 0.5)], WHITE, 12)
    g.ball((0, 3.55, 1.0), (1.1, 1.25, 1.05), SKIN, 8, 13)
    g.limb([((0, 4.3, 0.95), 1.14, 1.08), ((0, 4.95, 0.9), 1.0, 0.95), ((0, 5.1, 0.9), 0.5, 0.5)], WHITE, 12)
    g.ball((0, 3.45, 2.1), (0.24, 0.26, 0.24), SKIN, 4, 7)
    for k in (-1, 1):
        g.ball((k * 0.42, 3.75, 1.92), (0.2, 0.15, 0.12), WHITE, 4, 7)
        g.ball((k * 0.38, 3.74, 2.02), (0.08, 0.1, 0.06), BLACK, 3, 6)
        bend(g, [((k * 0.14, 3.86, 2.08), 0.09), ((k * 0.8, 4.2, 1.82), 0.11)], BLACK, 5)
        bend(g, [((k * 0.05, 3.14, 2.08), 0.1), ((k * 0.55, 2.95, 1.95), 0.07)], BLACK, 5)
        g.ball((k * 1.1, 3.5, 0.95), (0.16, 0.3, 0.22), SKIN, 4, 6)
        bend(g, [((k * 1.6, 1.8, 1.0), 0.48), ((k * 1.5, 0.8, 1.6), 0.44), ((-k * 0.5, 1.0 + 0.3 * k, 2.1), 0.36)], WHITE, 8)
        g.ball((-k * 0.9, 1.05 + 0.3 * k, 2.15), (0.4, 0.3, 0.3), SKIN, 4, 7)


def skewers(g: Figure) -> None:
    """Three skewers fried in crumbs, crossed like the arms of a family."""
    for lean, z in ((-0.5, 1.2), (0.5, 1.9), (0.0, 2.6)):
        way = np.array((np.sin(lean), np.cos(lean), 0.0))
        foot = np.array((-1.9 * np.sin(lean), 0.2, z))
        bend(g, [(foot - way * 0.6, 0.09), (foot + way * 5.2, 0.07)], WOOD, 6)
        for d in (0.9, 2.1, 3.3):
            g.ball(foot + way * (d + 0.5), (0.62, 0.62, 0.55), (206, 132, 58) if lean else (222, 150, 70), 6, 9)
    g.limb([((0, -1.1, 1.9), 1.5, 1.0), ((0, -0.5, 1.9), 1.9, 1.3), ((0, 0.5, 1.9), 2.0, 1.4)], (60, 110, 190), 14)


GIANTS = {"skewers": skewers, "crab": crab, "octopus": octopus, "dragon": dragon, "sushi": sushi, "gyoza": gyoza, "cook": cook}


def giant(mesh: Mesh, spec: dict) -> None:
    """One of the giants on a wall, with the bars that hold it."""
    size = spec["size"]
    figure = Figure(mesh, *spec["at"], spec["y"], spec["facing"], GIANT)
    figure.axes = figure.axes * size
    GIANTS[spec["kind"]](figure)
    n = spec["facing"]
    f = Frame(mesh, *spec["at"], (n[1], -n[0]), f"giant-{spec['kind']}")
    for s in (-1.1, 1.1):
        for y in (0.0, 1.3):
            f.box(s * size - 0.09, s * size + 0.09, spec["y"] + y * size - 0.09, spec["y"] + y * size + 0.09, 0.0, 1.5 * size, STEEL, matte=True)


def runner(mesh: Mesh, spec: dict) -> None:
    """A runner with his arms up before the rising sun, twenty metres high and all of light."""
    front, w, h, y0 = Front.of(spec), spec["w"], spec["h"], spec["y"] - spec["h"] / 2
    front.box(mesh, -0.5, w + 0.5, y0 - 0.5, y0 + h + 0.5, -0.5, 0.0, (40, 44, 56))
    draw = lambda points, out, rgb, glow=0.75: front.shape(mesh, [(s * w, y0 + y * h) for s, y in points], out, rgb, glow=glow)
    strip = lambda lo, hi, rgb, out=0.05, glow=0.75: draw([(0, lo), (1, lo), (1, hi), (0, hi)], out, rgb, glow)
    for lo, hi, rgb in ((0.3, 0.44, (255, 190, 96)), (0.44, 0.6, (255, 150, 110)), (0.6, 0.8, (96, 150, 226)), (0.8, 1.0, (40, 92, 196))):
        strip(lo, hi, rgb)
    aspect = h / w
    circle = lambda s, y, r, sides=20: [(s + r * np.cos(q), y + r * np.sin(q) / aspect) for q in np.linspace(0, 2 * np.pi, sides, endpoint=False)]
    draw(circle(0.5, 0.52, 0.42), 0.08, (255, 226, 120), 0.9)
    # the town on the far side of the track
    for n, high in enumerate((0.05, 0.09, 0.06, 0.13, 0.07, 0.1, 0.05, 0.12, 0.08, 0.06)):
        draw([(n / 10, 0.3), ((n + 1) / 10, 0.3), ((n + 1) / 10, 0.3 + high), (n / 10, 0.3 + high)], 0.11, (60, 70, 130), 0.5)
    strip(0.0, 0.3, (206, 66, 50), 0.11)
    for k in range(-3, 4):
        draw([(0.5 + k * 0.3 - 0.014, 0.0), (0.5 + k * 0.3 + 0.014, 0.0), (0.5 + k * 0.06 + 0.004, 0.3), (0.5 + k * 0.06 - 0.004, 0.3)], 0.13, WHITE, 0.9) if abs(k) < 2 else None
    body = lambda points, rgb, out=0.17: draw(points, out, rgb, 0.9)
    leg = lambda a, b, c, r: [(a[0] - r, a[1]), (b[0] - r, b[1]), (c[0], c[1]), (c[0] + 2 * r, c[1]), (b[0] + r, b[1]), (a[0] + r, a[1])]
    # the leg he stands on, and the one that is drawn up behind
    for points in ([(0.43, 0.38), (0.4, 0.22), (0.42, 0.08), (0.49, 0.08), (0.48, 0.22), (0.53, 0.38)], [(0.5, 0.38), (0.56, 0.24), (0.69, 0.25), (0.7, 0.29), (0.6, 0.29), (0.6, 0.38)]):
        body(points, SKIN)
    body([(0.39, 0.06), (0.52, 0.06), (0.51, 0.095), (0.41, 0.095)], WHITE, 0.19)
    body([(0.67, 0.22), (0.72, 0.22), (0.735, 0.31), (0.685, 0.31)], WHITE, 0.19)
    body([(0.41, 0.33), (0.6, 0.33), (0.6, 0.44), (0.41, 0.44)], (40, 76, 190), 0.2)
    body([(0.41, 0.42), (0.6, 0.42), (0.64, 0.63), (0.37, 0.63)], WHITE, 0.21)
    body([(0.455, 0.47), (0.56, 0.47), (0.56, 0.55), (0.455, 0.55)], RED, 0.23)
    for k in (-1, 1):
        body(sorted([(0.505 + k * a, y) for a, y in ((0.07, 0.6), (0.135, 0.62))]) + sorted([(0.505 + k * a, y) for a, y in ((0.27, 0.83), (0.33, 0.82))], reverse=True), SKIN)
        body(circle(0.505 + k * 0.315, 0.85, 0.045, 9), SKIN, 0.18)
    body([(0.465, 0.62), (0.545, 0.62), (0.54, 0.67), (0.47, 0.67)], SKIN)
    body(circle(0.505, 0.705, 0.085, 14), SKIN, 0.19)
    body([(0.42, 0.712), (0.59, 0.712), (0.575, 0.745), (0.505, 0.762), (0.435, 0.745)], BLACK, 0.21)
    for k in (-1, 1):
        body(circle(0.505 + k * 0.034, 0.704, 0.012, 8), BLACK, 0.21)
    body([(0.465, 0.68), (0.505, 0.67), (0.545, 0.68), (0.505, 0.684)], RED, 0.21)


def rails(mesh: Mesh, spec: dict) -> None:
    """The railings round a stretch of the river, and along some of it strings of paper lanterns."""
    f = Frame(mesh, 0, 0, (1, 0), f"rails{spec['ring'][0][0]:.0f}")
    ring = [np.asarray(p, float) for p in spec["ring"]]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        length = float(np.linalg.norm(b - a))
        for y, wide, high, color in ((1.05, 0.1, 0.07, STEEL), (0.72, 0.04, 0.04, STEEL), (0.42, 0.04, 0.04, STEEL), (0.0, 0.34, 0.16, STONE)):
            f.beam([(a[0], y, a[1]), (b[0], y, b[1])], wide, high, color, matte=True)
        for d in np.linspace(0, length, max(round(length / 2.0), 1), endpoint=False):
            x, z = a + (b - a) * d / length
            f.box(x - 0.035, x + 0.035, 0.1, 1.1, z - 0.035, z + 0.035, STEEL, matte=True)
    for a, b in spec["strings"]:
        string(f, np.asarray(a, float), np.asarray(b, float), 8.0)


def string(f: Frame, a, b, every: float) -> None:
    """Posts along a line with lanterns on a slack wire from one to the next."""
    length = float(np.linalg.norm(b - a))
    count = max(round(length / every), 1)
    posts = [a + (b - a) * i / count for i in range(count + 1)]
    for x, z in posts:
        f.tube((x, 0.0, z), (x, 4.0, z), 0.06, 0.05, WOOD_DARK, 5, matte=True)
    for p, q in zip(posts, posts[1:]):
        at = lambda w, p=p, q=q: (*(p + (q - p) * w), 3.85 - 1.0 * w * (1 - w))
        wire = [at(w) for w in np.linspace(0, 1, 5)]
        f.beam([(x, y, z) for x, z, y in wire], 0.03, 0.03, BLACK, matte=True)
        for w in np.linspace(0.12, 0.88, 5):
            x, z, y = at(w)
            lantern(f, (x, z), y, 0.24)


def lantern(f: Frame, at: tuple, top: float, r: float, color=(255, 92, 60), gain: float = 0.75) -> None:
    """A paper lantern that hangs with its top at a height."""
    lathe(f, at, [(r * 0.5, top - 2.9 * r), (r * 0.5, top - 2.7 * r), (r, top - 2.1 * r), (r, top - 1.0 * r), (r * 0.5, top - 0.35 * r)], color, 8, gain=gain)
    for y in (top - 2.95 * r, top - 0.35 * r):
        lathe(f, at, [(0.0, y), (r * 0.55, y), (r * 0.55, y + 0.3 * r), (0.0, y + 0.3 * r)], BLACK, 8)


def lane_gate(mesh: Mesh, spec: dict) -> None:
    """A wooden gate over the mouth of a lane, with a small roof of tiles and a lantern at either post."""
    f, half = Frame.of(mesh, spec, "lane-gate"), spec["half"]
    for k in (-1, 1):
        f.box(k * half - 0.16, k * half + 0.16, 0.0, 4.5, -0.16, 0.16, WOOD_DARK, matte=True)
        f.box(k * half - 0.28, k * half + 0.28, 0.0, 0.4, -0.28, 0.28, STONE_DARK, matte=True)
        lantern(f, (k * (half - 0.5), 0.0), 3.35, 0.26, PAPER)
    f.box(-half, half, 3.4, 3.6, -0.12, 0.12, WOOD_DARK, matte=True)
    f.box(-half + 0.3, half - 0.3, 3.6, 4.4, -0.07, 0.07, WOOD, matte=True)
    Roof(f, -half - 0.1, half + 0.1, -0.35, 0.35, 4.55, 5.15, over=0.45, lift=0.05, hip=0.0, sweep=1.1, coarse=True).build(TILE, TILE, WOOD, thick=0.1, ridge=(0.25, 0.18))


def small_hall(mesh: Mesh, spec: dict) -> None:
    """A temple hall among houses: wood and plaster, paper doors on its front, a roof of tiles and a row of lanterns."""
    f, (a, b), eave = Frame.of(mesh, spec, f"hall{spec['middle'][0]:.0f}"), spec["half"], spec["eave"]
    f.box(-a, a, 0.0, 0.5, -b, b, STONE, matte=True)
    f.box(-a + 0.3, a - 0.3, 0.5, eave, -b + 0.3, b - 0.3, (232, 224, 206), matte=True)
    t = b - 0.3
    bays = max(round(2 * a / 1.9), 2)
    edges = np.linspace(-a + 0.3, a - 0.3, bays + 1)
    for s0, s1 in zip(edges, edges[1:]):
        f.box(s0 + 0.1, s1 - 0.1, 0.6, eave - 1.0, t, t + 0.06, PAPER, gain=0.5)
        for s in np.linspace(s0 + 0.1, s1 - 0.1, 4):
            f.box(s - 0.03, s + 0.03, 0.6, eave - 1.0, t + 0.06, t + 0.1, WOOD_DARK, matte=True)
        lantern(f, ((s0 + s1) / 2, t + 0.7), eave - 0.15, 0.24, tuple(spec["lanterns"]))
    for s in edges:
        for k in (-1, 1):
            f.box(s - 0.11, s + 0.11, 0.5, eave, k * t - 0.11, k * t + 0.11, WOOD_DARK, matte=True)
    f.box(-a + 0.2, a - 0.2, eave - 0.9, eave - 0.65, t, t + 0.14, WOOD_DARK, matte=True)
    Roof(f, -a + 0.3, a - 0.3, -b + 0.3, b - 0.3, eave, spec["ridge"], over=1.0, lift=0.3, hip=0.45).build(TILE, TILE, WOOD, WOOD_DARK, thick=0.2, ridge=(0.5, 0.4))


def lamp_man(mesh: Mesh, spec: dict) -> None:
    """A street lamp in the shape of a man of steel who carries the light."""
    man = Figure(mesh, *spec["at"], 0.0, spec["facing"])
    color = [(188, 64, 52), (60, 110, 170), (196, 160, 60), (76, 140, 92)][spec["look"] % 4]
    for k in (-1, 1):
        bend(man, [((k * 0.42, 0.0, 0.0), 0.13), ((k * 0.3, 1.25, 0.12 * k), 0.1), ((k * 0.14, 2.4, 0.0), 0.12)], color)
        raised = spec["look"] % 2 == 0 or k > 0
        elbow, hand = ((k * 0.85, 3.9, 0.0), (k * 0.3, 4.95, 0.0)) if raised else ((k * 0.85, 2.9, 0.0), (k * 0.5, 2.35, 0.25))
        bend(man, [((k * 0.3, 3.45, 0.0), 0.1), (elbow, 0.08), (hand, 0.07)], color)
    bend(man, [((0, 2.3, 0.0), 0.2), ((0, 3.0, 0.0), 0.3), ((0, 3.55, 0.0), 0.26), ((0, 3.75, 0.0), 0.1)], color, 8)
    man.ball((0, 4.1, 0), (0.28, 0.33, 0.28), color, 5, 8)
    light = Figure(mesh, *spec["at"], 0.0, spec["facing"], 1.3)
    light.ball((0, 5.25, 0), (0.42, 0.42, 0.42), (255, 240, 210), 6, 10)


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, **BLOCKS, "ameyoko_arch": landmarks_ueno.ameyoko_arch, "arcade": landmarks_asakusa.arcade,
                  "covered_pavement": landmarks_asakusa.covered_pavement, "giant": giant, "runner": runner, "rails": rails, "lane_gate": lane_gate,
                  "small_hall": small_hall, "lamp_man": lamp_man}
