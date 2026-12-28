"""The models made by hand in Aoyama and Jingu Gaien, put where monuments_aoyama.py has planned them."""
import numpy as np
import shapely

import landmarks_shinjuku
import temple
from common import polygons, rings, rng
from drawing import Frame, Roof
from landmarks_nogizaka import estate_wall
from landmarks_shibuya import Figure, Front
from landmarks_shibuya import face as turned
from lettering import lay, word
from masonry import PANE, PANE_LIT, lathe, opening
from meshes import Mesh, linear

CREAM, CREAM_DARK, CONCRETE, CONCRETE_DARK = (222, 212, 192), (194, 182, 160), (190, 186, 178), (150, 146, 140)
GRASS, MOWN, CLAY, CHALK = (58, 102, 50), (70, 116, 57), (138, 92, 66), (226, 226, 222)
PADS, STEEL, FLOODLIGHT, BLACK, RAIL = (30, 84, 62), (172, 176, 180), (255, 250, 232), (20, 22, 24), (240, 206, 70)
SEATS = {"diamond": [(52, 96, 156), (62, 108, 170)], "outfield": [(46, 116, 86), (54, 126, 94)], "rugby": [(44, 104, 80), (52, 114, 88)]}
STONE, STONE_DARK, WARM = (182, 178, 168), (150, 146, 138), (255, 222, 170)
WOOD, WOOD_DARK, COPPER, COPPER_DARK, RED = (176, 138, 98), (104, 72, 48), (110, 152, 132), (78, 114, 100), (206, 36, 34)

# m that the first row of a stand is above the grass, and how much a field shines in the light of its floodlights
FIRST_ROW, SHINE = 2.6, 0.6


def _on_ground(f: Frame, geom, y: float, color) -> None:
    """Flat ground of a shape in the world's (x, z), a hair above what is under it."""
    for part in polygons(geom, 0.0):
        f.mesh.flat(rings(part), y, linear(color), f.lit, u=SHINE)


# ---- the ballpark

def _stand(mesh: Mesh, f: Frame, spec: dict, i: int) -> None:
    """One piece of the stands: seats that rise from the fence to a walkway, and the arcade outside. A gate has a way through."""
    j, gate, head, walkway = (i + 1) % len(spec["rim"]), i in spec["gates"], spec["head"], spec["walkway"]
    foot, rim, tops = (np.array([spec[key][i], spec[key][j]], float) for key in ("fence", "rim", "tops"))
    diamond = tops.max() > 10.0
    rise = lambda k, q: FIRST_ROW + (tops[k] - 1.1 - FIRST_ROW) * min(q / walkway, 1.0)

    def at(k: int, q: float, y: float | None = None) -> tuple:
        x, z = foot[k] + (rim[k] - foot[k]) * q
        return (x, rise(k, q) if y is None else y, z)

    band = lambda q0, q1, color, up=0.0: f.face([(x, y + up, z) for x, y, z in (at(0, q1), at(1, q1), at(1, q0), at(0, q0))], color, matte=True)
    rows = 11 if diamond else 8
    seats = SEATS["diamond" if diamond else "outfield"]
    steps = np.linspace(0.0, walkway, rows + 1)
    over = next(q for q in steps if rise(0, q) > head + 0.5)
    first = over if gate else 0.0
    for r, (q0, q1) in enumerate(zip(steps, steps[1:])):
        if q0 >= first:
            band(q0, q0 + (q1 - q0) * 0.72, seats[r % 2])
            band(q0 + (q1 - q0) * 0.72, q1, CONCRETE)
    band(walkway, 1.0, CONCRETE)
    if i % 3 == 0:
        # a stair between the blocks of seats, which ends over the way through if that is on either side of it
        side = (foot[1] - foot[0]) / np.linalg.norm(foot[1] - foot[0]) * 0.55
        (x0, y0, z0), (x1, y1, z1) = at(0, over if gate or i - 1 in spec["gates"] else 0.0), at(0, walkway)
        f.face([(x1 - side[0], y1 + 0.07, z1 - side[1]), (x1 + side[0], y1 + 0.07, z1 + side[1]), (x0 + side[0], y0 + 0.07, z0 + side[1]),
                (x0 - side[0], y0 + 0.07, z0 - side[1])], CONCRETE_DARK, matte=True)
    inward = np.array((*(foot.mean(axis=0) - rim.mean(axis=0)), 0.0))[[0, 2, 1]]
    # the parapet from within, and the fence before the first row
    turned(mesh, [at(0, 1.0), at(1, 1.0), at(1, 1.0, tops[1]), at(0, 1.0, tops[0])], inward, CREAM_DARK)
    if gate:
        for k in (0, 1):
            section = [at(k, 0.0, 0.0), at(k, 0.0), at(k, walkway), at(k, 1.0), at(k, 1.0, 0.0)]
            turned(mesh, section, np.array(at(1 - k, 0.5, 0.0)) - at(k, 0.5, 0.0), CONCRETE)
        turned(mesh, [at(0, first, head), at(1, first, head), at(1, first), at(0, first)], inward, CONCRETE)
        turned(mesh, [at(0, first, head), at(1, first, head), at(1, 1.0, head), at(0, 1.0, head)], (0, -1, 0), CONCRETE_DARK)
        for q in np.linspace(first + 0.08, 0.94, 4):
            (x0, _, z0), (x1, _, z1) = at(0, q), at(1, q)
            f.box(*sorted((x0 * 0.7 + x1 * 0.3, x0 * 0.3 + x1 * 0.7)), head - 0.12, head - 0.04,
                  *sorted((z0 * 0.7 + z1 * 0.3 - 0.2, z0 * 0.3 + z1 * 0.7 + 0.2)), WARM, gain=0.9)
    else:
        turned(mesh, [at(0, 0.0, 0.0), at(1, 0.0, 0.0), at(1, 0.0), at(0, 0.0)], inward, PADS)
        rail = [at(k, 0.0, y) for k, y in ((0, FIRST_ROW - 0.16), (1, FIRST_ROW - 0.16), (1, FIRST_ROW + 0.05), (0, FIRST_ROW + 0.05))]
        off = inward / np.linalg.norm(inward) * 0.04
        turned(mesh, [np.array(p) + off for p in rail], inward, RAIL if not diamond else CONCRETE)
    _arcade(mesh, Front(*rim), tops, i, head if gate else 0.0, diamond)


def _arcade(mesh: Mesh, wall: Front, tops, number: int, foot: float, diamond: bool) -> None:
    """The outside of one piece: an arch on the ground floor, two windows over it round the diamond, and a cornice."""
    long, low = wall.length, float(min(tops))
    wall.shape(mesh, [(0.0, foot), (long, foot), (long, tops[1]), (0.0, tops[0])], 0.0, CREAM)
    wall.box(mesh, 0.0, long, 5.5, 5.9, 0.0, 0.3, CREAM_DARK)
    wall.box(mesh, 0.0, long, low - 0.55, low - 0.05, 0.0, 0.4, CREAM_DARK)
    wall.box(mesh, 0.0, 0.5, foot, low - 0.55, 0.0, 0.22, CREAM_DARK)
    if not foot:
        half = min(long / 2 - 0.9, 2.1)
        wall.shape(mesh, opening(long / 2, half + 0.28, 0.0, 4.95, True), 0.05, CREAM_DARK)
        wall.shape(mesh, opening(long / 2, half, 0.0, 4.67, True), 0.09, (52, 50, 52))
        if number % 5 == 1:
            # a counter for tickets, or a stall
            wall.quad(mesh, long / 2 - half * 0.72, long / 2 + half * 0.72, 1.05, 2.5, 0.12, WARM, glow=0.3)
    if diamond and low > 11.0:
        for k in (-1, 1):
            lit = (number * 3 + k) % 5 == 0
            wall.shape(mesh, opening(long / 2 + k * long * 0.21, 1.0, 7.0, 9.9, False), 0.05, CREAM_DARK)
            wall.shape(mesh, opening(long / 2 + k * long * 0.21, 0.78, 7.22, 9.68, False), 0.09, PANE_LIT if lit else PANE, glow=0.35 if lit else 0.0)


def _diamond(f: Frame, spec: dict) -> None:
    """The field: mown grass, the clay of the track, the bases and the mound, chalk lines and the poles at their ends."""
    field, home, ahead = shapely.Polygon(spec["field"]), np.array(spec["home"]), np.array(spec["ahead"])
    right = np.array((-ahead[1], ahead[0]))
    first, third = (ahead + right) / 2**0.5, (ahead - right) / 2**0.5
    _on_ground(f, field.buffer(0.4), 0.02, GRASS)
    for d in np.arange(-30.0, 150.0, 14.0):
        band = shapely.LineString([home + ahead * d - right * 120, home + ahead * d + right * 120]).buffer(3.5, cap_style="flat")
        _on_ground(f, field.intersection(band), 0.035, MOWN)
    _on_ground(f, field.difference(field.buffer(-4.2)), 0.05, CLAY)
    mound, second = home + ahead * 18.44, home + ahead * 38.8
    fair = shapely.Polygon([home - ahead * 4.5, home + first * 70 + right * 3.0, home + first * 70 + ahead * 70, home + third * 70 + ahead * 70,
                            home + third * 70 - right * 3.0])
    _on_ground(f, shapely.Point(mound).buffer(29.0, quad_segs=10).intersection(fair), 0.05, CLAY)
    square = shapely.Polygon([home, home + first * 27.43, second, home + third * 27.43])
    _on_ground(f, square.buffer(-1.6, join_style="mitre"), 0.065, GRASS)
    _on_ground(f, shapely.Point(home).buffer(4.2, quad_segs=6), 0.08, CLAY)
    lathe(f, tuple(mound), [(2.8, 0.07), (1.0, 0.26), (0.0, 0.26)], CLAY, 14, gain=SHINE)
    for way in (first, third):
        reach = shapely.LineString([home + way * 1.6, home + way * 200]).intersection(field)
        _on_ground(f, reach.buffer(0.09, cap_style="flat"), 0.095, CHALK)
        x, z = reach.coords[-1]
        f.tube((x, 0.0, z), (x, 14.0, z), 0.12, 0.12, RAIL, 6, matte=True)
    for at in (home + first * 27.43, second, home + third * 27.43):
        f.box(at[0] - 0.22, at[0] + 0.22, 0.05, 0.16, at[1] - 0.22, at[1] + 0.22, CHALK, matte=True)
    for k in (-1, 1):
        box = shapely.Polygon([home + right * (k * 0.5 + a * 0.62 + k * 0.62) + ahead * b * 0.95 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        _on_ground(f, box.difference(box.buffer(-0.1, join_style="mitre")), 0.095, CHALK)
    _on_ground(f, shapely.Polygon([home + right * a + ahead * b for a, b in ((0.0, -0.3), (0.25, -0.05), (0.25, 0.2), (-0.25, 0.2), (-0.25, -0.05))]),
               0.1, CHALK)


def _floodlights(mesh: Mesh, at, middle, key: str) -> None:
    """A tower of lattice with a wall of lamps towards the field."""
    way = np.array(middle) - at
    way /= np.linalg.norm(way)
    f = Frame(mesh, *at, (way[1], -way[0]), key)
    half = lambda y: 2.2 - 1.1 * y / 26.0
    corner = lambda k, y: ((-1, -1, 1, 1)[k % 4] * half(y), y, (-1, 1, 1, -1)[k % 4] * half(y))
    for k in range(4):
        f.tube(corner(k, 0.0), corner(k, 26.0), 0.17, 0.13, STEEL, 5, matte=True, caps=False)
        for y in np.arange(0.0, 25.0, 5.2):
            f.tube(corner(k, y), corner(k + 1, y + 5.2), 0.07, 0.07, STEEL, 3, matte=True, caps=False)
            f.tube(corner(k + 1, y), corner(k, y + 5.2), 0.07, 0.07, STEEL, 3, matte=True, caps=False)
            f.tube(corner(k, y + 5.2), corner(k + 1, y + 5.2), 0.08, 0.08, STEEL, 3, matte=True, caps=False)
    f.box(-5.0, 5.0, 25.4, 33.8, 0.8, 1.3, (84, 88, 92), matte=True)
    turn = np.arange(6) * np.pi / 3
    for y in np.linspace(26.3, 32.9, 6):
        for s in np.linspace(-4.4, 4.4, 8):
            f.face([(s + 0.46 * np.cos(q), y + 0.46 * np.sin(q), 1.36) for q in turn], FLOODLIGHT, gain=1.3)


def _scoreboard(mesh: Mesh, spec: dict) -> None:
    ahead = np.array(spec["ahead"])
    f = Frame(mesh, *spec["board"], (-ahead[1], ahead[0]), "scoreboard")
    f.box(-17.0, 17.0, 10.0, 22.4, -1.2, 1.0, (70, 76, 80), matte=True)
    for s in (-12.0, -4.0, 4.0, 12.0):
        f.box(s - 0.5, s + 0.5, 4.0, 10.0, -0.9, 0.7, STEEL, matte=True)
    f.face([(-16.5, 10.5, 1.03), (16.5, 10.5, 1.03), (16.5, 21.9, 1.03), (-16.5, 21.9, 1.03)], BLACK, matte=True)

    def write(text: str, s: float, y: float, size: float, color) -> None:
        lay(f, word(text, size, 0.03), lambda u, v: (s + u, y + v, 1.08), color, gain=0.85)

    white, yellow = (255, 246, 224), (255, 206, 84)
    write("神宮球場", 0.0, 20.5, 1.9, white)
    for i, char in enumerate("123456789RH"):
        write(char, -6.4 + 2.05 * i, 17.9, 1.25, (150, 172, 160))
    for y, name, runs in ((15.4, "東京", "010020000 "), (12.5, "大阪", "000100000 ")):
        write(name, -12.4, y, 2.2, yellow)
        for i, char in enumerate((*runs.strip(), str(sum(map(int, runs.strip()))), "8" if y > 14 else "5")):
            write(char, -6.4 + 2.05 * i, y, 1.9, white)


def ballpark(mesh: Mesh, spec: dict) -> None:
    """Jingu Stadium of 1926: a ring of stands on arcades, a diamond of grass and clay, a scoreboard and six towers of floodlights."""
    f = Frame(mesh, 0.0, 0.0, (1, 0), "ballpark")
    for i in range(len(spec["rim"])):
        _stand(mesh, f, spec, i)
    # the rooms of the press behind home plate
    rim, foot, tops = (np.array(spec[key], float) for key in ("rim", "fence", "tops"))
    far = (foot - spec["home"]) @ np.array(spec["ahead"])
    for i in np.flatnonzero((far < -13.0) & (np.roll(far, -1) < -13.0)):
        j = (i + 1) % len(rim)
        inner = [foot[k] + (rim[k] - foot[k]) * 0.7 for k in (i, j)]
        y = tops[i]
        f.prism([inner[0], inner[1], rim[j], rim[i]], y - 5.0, y + 3.6, CREAM, matte=True)
        way = inner[1] - inner[0]
        out = np.array((way[1], -way[0])) / np.linalg.norm(way) * 0.06
        out = -out if out @ (np.array(spec["home"]) - inner[0]) < 0 else out
        a, b = inner[0] + way * 0.06 + out, inner[0] + way * 0.94 + out
        turned(mesh, [(a[0], y + 0.4, a[1]), (b[0], y + 0.4, b[1]), (b[0], y + 2.7, b[1]), (a[0], y + 2.7, a[1])], (out[0], 0.0, out[1]), PANE_LIT,
               glow=0.4)
    _diamond(f, spec)
    for number, at in enumerate(spec["lights"]):
        _floodlights(mesh, at, spec["middle"], f"floodlights-{number}")
    _scoreboard(mesh, spec)


# ---- the rugby ground

def rugby(mesh: Mesh, spec: dict) -> None:
    for number, one in enumerate(spec["stands"]):
        way, half, deep, top = one["way"], one["half"], one["deep"], one["top"]
        f = Frame(mesh, *one["foot"], (way[1], -way[0]), f"rugby-{number}")
        rows = max(int(deep / 2.3), 4)
        rise = lambda t: 1.4 + (top - 2.5) * min(-t / (deep * 0.92), 1.0)  # noqa: B023
        steps = np.linspace(0.0, -deep * 0.92, rows + 1)

        def flat(s0: float, s1: float, t0: float, t1: float, color, up: float = 0.0, f=f, rise=rise) -> None:
            f.face([(s0, rise(t0) + up, t0), (s1, rise(t0) + up, t0), (s1, rise(t1) + up, t1), (s0, rise(t1) + up, t1)], color, matte=True)

        for r, (t0, t1) in enumerate(zip(steps, steps[1:])):
            flat(-half, half, t0, t0 + (t1 - t0) * 0.72, SEATS["rugby"][r % 2])
            flat(-half, half, t0 + (t1 - t0) * 0.72, t1, CONCRETE)
        flat(-half, half, steps[-1], -deep, CONCRETE)
        for s in np.arange(-half + 7.0, half - 5.0, 14.0):
            flat(s - 0.6, s + 0.6, 0.0, steps[-1], CONCRETE_DARK, 0.07)
        f.face([(-half, 0.0, 0.0), (half, 0.0, 0.0), (half, 1.4, 0.0), (-half, 1.4, 0.0)], PADS, matte=True)
        f.face([(half, 0.0, -deep), (-half, 0.0, -deep), (-half, top, -deep), (half, top, -deep)], CONCRETE)
        f.face([(-half, top - 1.1, -deep + 0.05), (half, top - 1.1, -deep + 0.05), (half, top, -deep + 0.05), (-half, top, -deep + 0.05)],
               CONCRETE_DARK, matte=True)
        for k in (-1, 1):
            side = [(k * half, 0.0, 0.0), (k * half, 0.0, -deep), (k * half, top, -deep), (k * half, top - 1.1, -deep),
                    (k * half, rise(steps[-1]), steps[-1]), (k * half, 1.4, 0.0)]
            f.face(side if k > 0 else side[::-1], CONCRETE)
        # doors and windows in its back
        for i, s in enumerate(np.arange(-half + 4.0, half - 3.0, 7.0)):
            lit = i % 4 == 1
            f.face([(s + 1.5, 0.0, -deep - 0.05), (s - 1.5, 0.0, -deep - 0.05), (s - 1.5, 3.0, -deep - 0.05), (s + 1.5, 3.0, -deep - 0.05)],
                   PANE_LIT if lit else PANE, 0.3 if lit else 0.0, matte=True)
        if number == 0:
            # the main stand has a roof over its upper half
            for s in np.linspace(-half + 3.0, half - 3.0, 9):
                f.tube((s, rise(-deep * 0.62), -deep * 0.62), (s, top + 4.05, -deep * 0.62), 0.22, 0.22, STEEL, 6, matte=True, caps=False)
                f.tube((s, rise(-deep), -deep + 0.4), (s, top + 3.5, -deep + 0.4), 0.22, 0.22, STEEL, 6, matte=True, caps=False)
            f.loft([[(s, top + 4.4, -deep * 0.32), (s, top + 4.8, -deep * 0.32), (s, top + 3.7, -deep - 1.0), (s, top + 3.3, -deep - 1.0)][::-1]
                    for s in (-half, half)], (206, 210, 212), matte=True)
    f = Frame(mesh, *spec["pitch"], spec["along"], "rugby-pitch")
    lay_down = lambda s0, s1, t0, t1, y, color: f.cap([(s0, t0), (s0, t1), (s1, t1), (s1, t0)], y, color, matte=True)  # noqa: E731
    lay_down(-66.0, 66.0, -38.0, 38.0, 0.02, GRASS)
    for s in np.arange(-60.0, 60.0, 20.0):
        lay_down(s, s + 10.0, -35.0, 35.0, 0.035, MOWN)
    for s in (-60.0, -50.0, -28.0, 0.0, 28.0, 50.0, 60.0):
        lay_down(s - 0.08, s + 0.08, -35.0, 35.0, 0.05, CHALK)
    for t in (-35.0, 35.0):
        lay_down(-60.0, 60.0, t - 0.08, t + 0.08, 0.05, CHALK)
    for s in (-10.0, 10.0):
        for t in np.arange(-32.5, 33.0, 5.0):
            lay_down(s - 0.08, s + 0.08, t - 1.2, t + 1.2, 0.05, CHALK)
    for s, t in spec["goals"]:
        f.tube((s, 0.0, t), (s, 13.0, t), 0.11, 0.08, CHALK, 6, matte=True)
        f.tube((s, 0.0, t), (s, 1.9, t), 0.28, 0.28, RED, 8, matte=True)
        f.tube((s, 3.0, t), (s, 3.0, 0.0), 0.09, 0.09, CHALK, 6, matte=True, caps=False)


# ---- Omotesando

def omotesando(mesh: Mesh, spec: dict) -> None:
    """The two great stone lanterns that mark the way to Meiji Shrine."""
    way = spec["way"]
    for number, (x, z) in enumerate(spec["at"]):
        f = Frame(mesh, x, z, (way[1], -way[0]), f"omotesando-{number}")
        f.box(-1.75, 1.75, 0.0, 0.45, -1.75, 1.75, STONE_DARK, matte=True)
        f.box(-1.35, 1.35, 0.45, 0.95, -1.35, 1.35, STONE, matte=True)
        lathe(f, (0, 0), [(1.0, 0.95), (0.92, 1.3), (0.52, 1.6), (0.46, 3.2), (0.56, 3.5), (1.0, 3.95), (1.06, 4.3), (0.7, 4.32)], STONE, 6)
        lathe(f, (0, 0), [(0.6, 4.3), (0.6, 5.35)], WARM, 6, gain=0.55)
        for turn in (np.arange(6) + 0.5) * np.pi / 3:
            f.tube((0.66 * np.cos(turn), 4.3, 0.66 * np.sin(turn)), (0.66 * np.cos(turn), 5.35, 0.66 * np.sin(turn)), 0.13, 0.13, STONE, 5,
                   matte=True, caps=False)
            # the roof's corners are turned up
            f.tube((1.2 * np.cos(turn), 5.5, 1.2 * np.sin(turn)), (1.62 * np.cos(turn), 6.0, 1.62 * np.sin(turn)), 0.22, 0.05, STONE_DARK, 5,
                   matte=True)
        lathe(f, (0, 0), [(0.68, 5.3), (1.5, 5.5), (1.42, 5.72), (0.8, 6.05), (0.34, 6.45)], STONE_DARK, 6)
        lathe(f, (0, 0), [(0.34, 6.45), (0.2, 6.55), (0.4, 6.85), (0.32, 7.15), (0.02, 7.5)], STONE, 8)


def prada(mesh: Mesh, spec: dict) -> None:
    """Herzog & de Meuron's crystal: walls and roof all of glass, held by a net of diamonds."""
    corners, peak, g = spec["corners"], spec["peak"], rng("prada")
    wide, high, net = 3.3, 2.7, (92, 96, 98)
    panes = [(150, 174, 172), (166, 188, 184), (134, 158, 158), (182, 200, 194), (120, 146, 150)]
    lamplit = [((236, 214, 176), 0.5), ((190, 206, 196), 0.3), ((168, 188, 182), 0.2)]
    for number, (a, b) in enumerate(zip(corners, corners[1:] + corners[:1])):
        wall = Front(a[:2], b[:2])
        area = shapely.Polygon([(0.0, 0.0), (wall.length, 0.0), (wall.length, b[2]), (0.0, a[2])])
        for row in range(int(max(a[2], b[2]) / high * 2) + 2):
            for col in range(-1, int(wall.length / wide) + 2):
                s, y = (col + (row % 2) / 2) * wide, row * high / 2
                pane = shapely.Polygon([(s, y - high / 2), (s + wide / 2, y), (s, y + high / 2), (s - wide / 2, y)]).intersection(area)
                lit = g.random() < (0.6 if y < 6.0 else 0.4)
                color, strength = g.choice(lamplit) if lit else (g.choice(panes), 0.0)
                for part in polygons(pane, 0.02):
                    wall.shape(mesh, list(part.exterior.coords)[:-1], 0.0, color, glow=strength)
        for k in (-1, 1):
            for n in range(-int(40 / high), int((wall.length / wide + 40 / high)) + 1):
                # a line of the net rises by `high` over `wide`
                line = shapely.LineString([(n * wide + wide / 2 - k * 60 * wide / high, -60.0), (n * wide + wide / 2 + k * 60 * wide / high, 60.0)])
                for part in polygons(line.buffer(0.1, cap_style="flat").intersection(area), 0.02):
                    wall.shape(mesh, list(part.exterior.coords)[:-1], 0.06, net)
        top = [(a[0], a[2], a[1]), (b[0], b[2], b[1]), (peak[0], peak[2], peak[1])]
        turned(mesh, top, (0, 1, 0), panes[number % len(panes)])
        f = Frame(mesh, 0.0, 0.0, (1, 0), f"prada-{number}")
        for p, q in ((top[0], top[1]), (top[0], top[2]), ((a[0], 0.0, a[1]), top[0])):
            f.tube(p, q, 0.16, 0.16, net, 5, matte=True, caps=False)
    # the doors, at the end of the wall along Miyuki-dori
    wall = Front(corners[0][:2], corners[1][:2])
    wall.box(mesh, 1.6, 5.6, 0.0, 3.2, 0.0, 0.5, net)
    wall.quad(mesh, 1.9, 5.3, 0.1, 2.9, 0.53, (255, 236, 206), glow=0.7)


# ---- Toyokawa Inari

def _fox(mesh: Mesh, x: float, z: float, base: float, facing, size: float) -> None:
    """A stone fox that sits upright, its tail behind it, with a red bib."""
    fox = Figure(mesh, x, z, base, facing, 0.06)
    fox.axes *= size
    fox.limb([((0, 0.0, -0.1), 0.17, 0.2), ((0, 0.28, -0.05), 0.15, 0.16), ((0, 0.52, 0.06), 0.11, 0.11), ((0, 0.68, 0.1), 0.07, 0.08)], STONE, 6)
    for side in (-1, 1):
        fox.limb([((side * 0.07, 0.45, 0.13), 0.04, 0.05), ((side * 0.07, 0.0, 0.2), 0.035, 0.045)], STONE, 4)
        fox.spike([(side * 0.02, 0.84, 0.12), (side * 0.11, 0.81, 0.12), (side * 0.06, 0.84, 0.06)], (side * 0.08, 1.02, 0.1), STONE)
    fox.ball((0, 0.77, 0.13), (0.1, 0.09, 0.1), STONE, 3, 6)
    fox.spike([(-0.05, 0.74, 0.19), (0.05, 0.74, 0.19), (0.0, 0.8, 0.2)], (0, 0.72, 0.36), STONE)
    fox.limb([((0, 0.06, -0.26), 0.06, 0.06), ((0, 0.42, -0.36), 0.09, 0.08), ((0, 0.74, -0.3), 0.05, 0.05), ((0, 0.9, -0.22), 0.01, 0.01)], STONE, 5)
    fox.skin([[(-0.12, 0.62, 0.13), (0.12, 0.62, 0.13), (0.12, 0.6, 0.05), (-0.12, 0.6, 0.05)],
              [(-0.1, 0.38, 0.22), (0.1, 0.38, 0.22), (0.1, 0.38, 0.12), (-0.1, 0.38, 0.12)]], RED)


def _paper_lantern(f: Frame, s: float, y: float, t: float) -> None:
    lathe(f, (s, t), [(0.15, y), (0.29, y + 0.16), (0.29, y + 0.56), (0.15, y + 0.72)], temple.PAPER, 7, gain=0.22)
    for low in (y - 0.05, y + 0.7):
        f.box(s - 0.13, s + 0.13, low, low + 0.07, t - 0.13, t + 0.13, temple.IRON, matte=True)


def inari(mesh: Mesh, spec: dict) -> None:
    """Toyokawa Inari's Tokyo temple: halls under copper, a stone torii between frames of red lanterns, banners and a hill of foxes."""
    for number, one in enumerate(spec["halls"]):
        temple.hall(mesh, one, f"inari-{number}", WOOD, WOOD_DARK, (COPPER, COPPER_DARK) if number < 2 else (temple.TILES, temple.TILES_DARK))
    # the porch of the main hall, with its steps, the box for offerings and a great lantern
    one = spec["halls"][0]
    f, b = Frame(mesh, *one["middle"], one["axis"], "inari-porch"), one["half"][1]
    for s in (-2.8, 2.8):
        f.box(s - 0.2, s + 0.2, 0.0, 4.1, b + 2.3, b + 2.7, WOOD_DARK, matte=True)
    f.box(-3.1, 3.1, 3.6, 4.1, b + 2.35, b + 2.65, WOOD_DARK, matte=True)
    Roof(f, -3.4, 3.4, b - 0.6, b + 2.8, 4.1, 6.0, over=0.9, lift=0.35, hip=0.0).build(COPPER, COPPER_DARK, WOOD_DARK, gold=temple.GOLD)
    for i in range(3):
        f.box(-2.6, 2.6, 0.0, 0.7 - 0.23 * i, b, b + 0.5 + 0.45 * i, STONE, matte=True)
    f.box(-1.2, 1.2, 0.7, 1.35, b - 0.9, b - 0.1, WOOD_DARK, matte=True)
    temple.lantern(f, (0.0, b + 1.9), 2.35, 1.5, 0.52, ("豊川", "稲荷"))
    f = Frame(mesh, *spec["basin"], spec["along"], "inari-basin")
    f.box(-1.2, 1.2, 0.0, 0.8, -0.55, 0.55, STONE, matte=True)
    f.box(-1.0, 1.0, 0.8, 0.83, -0.38, 0.38, (96, 132, 146), matte=True)
    for s in (-1.6, 1.6):
        for t in (-1.1, 1.1):
            f.box(s - 0.11, s + 0.11, 0.0, 2.7, t - 0.11, t + 0.11, WOOD_DARK, matte=True)
    Roof(f, -1.7, 1.7, -1.2, 1.2, 2.7, 3.9, over=0.7, lift=0.25, hip=0.0).build(COPPER, COPPER_DARK, WOOD_DARK)

    gate = Frame(mesh, *spec["gate"], spec["fence"], "inari-gate")
    temple.torii(gate, STONE, STONE_DARK, 1.12)
    near, far = spec["frames"]
    for k in (-1, 1):
        s0, s1 = sorted((k * near, k * far))
        for s in np.linspace(s0, s1, 4):
            gate.box(s - 0.1, s + 0.1, 0.0, 4.1, -0.1, 0.1, WOOD_DARK, matte=True)
        for y in (0.6, 1.72, 2.84, 3.96):
            gate.box(s0 - 0.2, s1 + 0.2, y, y + 0.12, -0.07, 0.07, WOOD_DARK, matte=True)
        gate.loft([[(s, 4.08, 0.6), (s, 4.6, 0.0), (s, 4.6, 0.0), (s, 4.08, -0.6)][::-1] for s in (s0 - 0.4, s1 + 0.4)], temple.TILES, matte=True)
        for y in (0.86, 1.98, 3.1):
            for s in np.linspace(s0 + 0.5, s1 - 0.5, 10):
                _paper_lantern(gate, s, y, 0.0)
    way = np.array(spec["way"])
    for number, at in enumerate(spec["banners"]):
        f = Frame(mesh, *at, (-way[1], way[0]), f"inari-banner-{number}")
        f.tube((-0.42, 0.0, 0.0), (-0.42, 3.5, 0.0), 0.035, 0.03, (232, 232, 226), 5, matte=True)
        f.box(-0.45, 0.4, 3.36, 3.41, -0.02, 0.02, (232, 232, 226), matte=True)
        f.both([(-0.38, 0.85, 0.0), (0.38, 0.85, 0.0), (0.38, 3.35, 0.0), (-0.38, 3.35, 0.0)], RED)
        lay(f, word("豊川稲荷", 0.5, 0.03, upright=True), lambda u, v: (u, 2.1 + v, 0.03), CHALK)
    for number, at in enumerate(spec["foxes"]):
        ahead = -way if number < 2 else np.array(spec["out"])
        f = Frame(mesh, *at, (-ahead[1], ahead[0]), f"inari-fox-{number}")
        f.box(-0.42, 0.42, 0.0, 0.85, -0.55, 0.55, STONE_DARK, matte=True)
        _fox(mesh, *at, 0.85, ahead, 1.15)
    # the hill of foxes: rocks in three steps with foxes of all sizes on them
    x, z = spec["hill"]
    f, g = Frame(mesh, x, z, spec["along"], "inari-hill"), rng("fox hill")
    ahead = np.array(spec["out"])
    for number in range(9):
        turn = number * 2 * np.pi / 9
        f.blob((2.9 * np.cos(turn), 0.25, 2.9 * np.sin(turn)), g.uniform(0.55, 0.85), STONE_DARK, f"rock-{number}", squash=0.7, fine=False)
    f.prism([(2.9 * np.cos(q), 2.9 * np.sin(q)) for q in np.arange(9) * 2 * np.pi / 9], 0.0, 0.5, STONE_DARK, matte=True)
    f.prism([(1.9 * np.cos(q), 1.9 * np.sin(q) - 0.6) for q in np.arange(8) * np.pi / 4], 0.5, 1.1, STONE_DARK, matte=True)
    for count, radius, back, base in ((13, 2.4, 0.0, 0.5), (9, 1.45, 0.6, 1.1), (4, 0.6, 0.6, 1.1)):
        for turn in (np.arange(count) + g.uniform(0, 1)) * 2 * np.pi / count:
            px, _, pz = f.at(radius * np.cos(turn), 0.0, radius * np.sin(turn) - back)
            lean = g.uniform(-0.35, 0.35)
            face = np.array((ahead[0] * np.cos(lean) - ahead[1] * np.sin(lean), ahead[0] * np.sin(lean) + ahead[1] * np.cos(lean)))
            _fox(mesh, px, pz, base, face, g.uniform(0.75, 1.15) + (0.35 if radius < 1.0 else 0.0))


BUILDERS: dict = {**landmarks_shinjuku.BUILDERS, "estate_wall": estate_wall, "ballpark": ballpark, "rugby": rugby, "omotesando": omotesando,
                  "prada": prada, "inari": inari}
