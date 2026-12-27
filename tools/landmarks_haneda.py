"""The models made by hand from Anamori-inari to the airport, put where monuments_haneda.py has planned them."""
import numpy as np

import landmarks_shinjuku
from common import GLASS, LIT, OFFICE, PLAIN, ROOF
from drawing import Frame
from landmarks import torii, uv1
from landmarks_shibuya import Figure
from meshes import Mesh, linear

WHITE, PALE, FLOOR, DARK, STEEL = (238, 240, 242), (214, 218, 222), (196, 196, 192), (40, 44, 52), (176, 182, 190)
GLAZING, WARM, COOL = (120, 150, 168), (255, 226, 178), (214, 232, 255)
WOOD, WOOD_DARK, PLASTER, TILES, RED = (112, 74, 46), (62, 42, 30), (232, 226, 210), (70, 74, 82), (196, 44, 40)
CLOTHS = [(38, 60, 120), (150, 34, 44), (52, 104, 72), (120, 70, 130), (188, 120, 40), (44, 44, 52)]
VERMILION = (212, 62, 38)
GRASS, APRON, TAXIWAY, RUNWAY, STRIPE = (108, 128, 78), (170, 170, 166), (138, 140, 140), (92, 94, 98), (232, 232, 228)
# m from one mullion of the glass to the next
MULLION = 3.0


def _glass(f: Frame, s0: float, s1: float, y0: float, y1: float, t: float, rows: int = 3) -> None:
    """A glazed wall across `t`, seen from both sides, with its bars."""
    f.both([(s0, y0, t), (s1, y0, t), (s1, y1, t), (s0, y1, t)], GLAZING, gain=0.16)
    for s in np.linspace(s0, s1, max(2, round((s1 - s0) / MULLION) + 1)):
        f.box(s - 0.06, s + 0.06, y0, y1, t - 0.12, t + 0.12, WHITE)
    for y in np.linspace(y0, y1, rows + 1)[1:]:
        f.box(s0, s1, y - 0.08, y, t - 0.12, t + 0.12, WHITE)


def _slab(f: Frame, s0, s1, t0, t1, under: float, top: float, holes: list, rgb, ceiling, lamps: bool = True) -> None:
    """A floor with rectangular `holes` (s0, s1, t0, t1) through it."""
    ring = lambda a, b, c, d: [f.at(s, 0, t)[0::2] for s, t in ((a, c), (a, d), (b, d), (b, c))]
    loops = [ring(s0, s1, t0, t1), *(ring(*hole)[::-1] for hole in holes)]
    f.mesh.flat(loops, top, linear(rgb), uv1(LIT, "terminal", 4.0), u=0.22)
    f.mesh.flat(loops, under, linear(ceiling), uv1(PLAIN if lamps else ROOF, "terminal", 4.0), down=True)
    for a, b, c, d in holes:
        for pts in ([(a, c), (b, c)], [(b, d), (a, d)], [(a, d), (a, c)], [(b, c), (b, d)]):
            (p, q), (r, s) = pts
            f.both([(p, under, q), (r, under, s), (r, top, s), (p, top, q)], PALE)


def _railing(f: Frame, a: tuple, b: tuple, y: float, height: float = 1.15) -> None:
    (s0, t0), (s1, t1) = a, b
    f.both([(s0, y + 0.1, t0), (s1, y + 0.1, t1), (s1, y + height - 0.08, t1), (s0, y + height - 0.08, t0)], GLAZING, gain=0.1)
    f.tube((s0, y + height, t0), (s1, y + height, t1), 0.045, 0.045, STEEL, 6)


def _wires(f: Frame, a: tuple, b: tuple, y: float, height: float = 1.3) -> None:
    """The railing round the deck, which hides nothing of what stands on the apron."""
    ends = np.linspace(a, b, max(2, round(float(np.hypot(b[0] - a[0], b[1] - a[1])) / MULLION) + 1))
    for s, t in ends:
        f.tube((s, y, t), (s, y + height, t), 0.035, 0.035, STEEL, 4)
    for k, thick in ((0.2, 0.012), (0.42, 0.012), (0.64, 0.012), (0.86, 0.012), (1.0, 0.04)):
        f.tube((a[0], y + height * k, a[1]), (b[0], y + height * k, b[1]), thick, thick, STEEL, 4)


def _stairs(f: Frame, foot: float, way: int, t: float, width: float, run: float, rise: float) -> None:
    """Two escalators side by side, drawn as one flight of dark steps between glass."""
    count = 60
    half = width / 2
    for i in range(count):
        a, b, y = foot + way * i * run / count, foot + way * (i + 1) * run / count, (i + 1) * rise / count
        s0, s1 = sorted((a, b))
        f.face([(s0, y, t + half), (s1, y, t + half), (s1, y, t - half), (s0, y, t - half)], (70, 74, 80), matte=True)
        riser = [(a, y - rise / count, t - half), (a, y - rise / count, t + half), (a, y, t + half), (a, y, t - half)]
        f.face(riser if way < 0 else riser[::-1], (232, 186, 40) if i % 2 else (96, 100, 106), matte=True)
    end = foot + way * run
    for k in (-half - 0.12, 0.0, half + 0.12):
        f.both([(foot, 0.0, t + k), (end, rise, t + k), (end, rise + 1.0, t + k), (foot, 1.0, t + k)], GLAZING, gain=0.12)
        f.both([(foot, 0.95, t + k), (end, rise + 0.95, t + k), (end, rise + 1.05, t + k), (foot, 1.05, t + k)], DARK)
    for k in (-1, 1):
        # its flank, and the underside
        f.both([(foot, 0.0, t + k * half), (end, 0.0, t + k * half) if rise < 5 else (end, rise - 1.2, t + k * half),
                (end, rise, t + k * half), (foot, 0.05, t + k * half)], STEEL)
    under = [(foot + way * 2.0, 0.0, t - half), (foot + way * 2.0, 0.0, t + half), (end, rise - 1.2, t + half), (end, rise - 1.2, t - half)]
    f.both(under, PALE)


def _shop(f: Frame, s0: float, s1: float, y: float, front: float, back: float, number: int) -> None:
    """One house of the lane: its open shop behind a cloth, the eaves and an upper storey of plaster behind lattice.
    `front` and `back` are where it stands across the lane."""
    k = 1.0 if front > back else -1.0
    t0, t1 = sorted((front - k * 0.5, back))
    tall = 6.4 + 0.5 * (number * 7 % 3) / 2
    f.box(s0, s1, y + 3.1, y + tall, t0, t1, PLASTER)
    for s in (s0, s1 - 0.22):
        f.box(s, s + 0.22, y, y + tall, *sorted((front - k * 0.5, front - k * 0.2)), WOOD_DARK)
    cloth = CLOTHS[number % len(CLOTHS)]

    def quad(a, b, low, high, t, rgb, gain=0.0):
        pts = [(a, low, t), (b, low, t), (b, high, t), (a, high, t)]
        f.face(pts if k > 0 else pts[::-1], rgb, gain=gain, matte=not gain)

    face = front - k * 0.45
    quad(s0 + 0.22, s1 - 0.22, y, y + 3.1, face, (255, 214, 150), 0.55)
    # the counter, goods on it, and shelves
    f.box(s0 + 0.5, s1 - 1.7, y, y + 0.85, *sorted((face, face + k * 0.4)), WOOD)
    for i, s in enumerate(np.arange(s0 + 0.7, s1 - 2.0, 0.46)):
        f.box(s, s + 0.32, y + 0.85, y + 1.0 + 0.1 * (i * 5 % 3), *sorted((face + k * 0.06, face + k * 0.34)),
              CLOTHS[(number + i) % len(CLOTHS)], gain=0.25)
    for high in (1.7, 2.25):
        quad(s0 + 0.5, s1 - 1.7, y + high, y + high + 0.07, face + k * 0.03, WOOD_DARK)
        for i, s in enumerate(np.arange(s0 + 0.65, s1 - 2.0, 0.5)):
            quad(s, s + 0.34, y + high + 0.07, y + high + 0.4, face + k * 0.04, CLOTHS[(number * 3 + i) % len(CLOTHS)], 0.3)
    # the cloth in the doorway, in strips
    for s in (s1 - 1.55, s1 - 1.05, s1 - 0.55):
        f.both([(s - 0.23, y + 1.9, face + k * 0.12), (s + 0.23, y + 1.9, face + k * 0.12), (s + 0.23, y + 2.75, face + k * 0.12),
                (s - 0.23, y + 2.75, face + k * 0.12)], cloth, gain=0.3)
    # the eaves
    low, high = front + k * 0.95, front - k * 0.5
    f.both([(s0, y + 3.05, low), (s1, y + 3.05, low), (s1, y + 3.7, high), (s0, y + 3.7, high)], TILES)
    f.box(s0, s1, y + 2.98, y + 3.1, *sorted((low, low - k * 0.12)), WOOD_DARK)
    for s in np.arange(s0 + 0.45, s1, 0.9):
        f.box(s - 0.04, s + 0.04, y + 3.9, y + tall - 0.5, *sorted((front - k * 0.5, front - k * 0.42)), WOOD_DARK)
    quad(s0 + 0.4, s1 - 0.4, y + 4.1, y + tall - 0.7, front - k * 0.46, (255, 206, 132), 0.35)
    f.box(s0 - 0.05, s1 + 0.05, y + tall, y + tall + 0.25, *sorted((front + k * 0.2, back)), TILES)
    # its lantern
    x, z = s0 + 0.5, front + k * 0.75
    f.tube((x, y + 2.1, z), (x, y + 2.35, z), 0.12, 0.2, RED, 8, gain=0.8)
    f.tube((x, y + 2.35, z), (x, y + 2.7, z), 0.2, 0.2, (240, 70, 50), 8, gain=1.0)
    f.tube((x, y + 2.7, z), (x, y + 2.95, z), 0.2, 0.12, RED, 8, gain=0.8)


def terminal3(mesh: Mesh, spec: dict) -> None:
    """A long glass hall: the check-in counters on the ground, the lane of old Edo over them and the open deck behind."""
    f = Frame(mesh, *spec["corner"], spec["along"], "terminal3")
    # the frame's front looks to the street, so `d` metres into the building are -d in it
    flip = -1.0 if f.v @ np.array((0.8660254, -0.5)) < 0 else 1.0
    d = lambda v: flip * v
    span = lambda a, b: sorted((d(a), d(b)))
    long, deep, hall, roofed = spec["length"], spec["depth"], spec["hall"], spec["roofed"]
    up, under, ceiling, top, wall = spec["up"], spec["under"], spec["ceiling"], spec["top"], spec["wall"]

    # ---- the ground floor
    f.cap([(wall, span(0, hall)[0]), (wall, span(0, hall)[1]), (long - wall, span(0, hall)[1]), (long - wall, span(0, hall)[0])],
          0.03, FLOOR, gain=0.2)
    for s0, s1 in spec["fronts"]:
        _glass(f, s0, s1, 0.0, under, d(0.25), 4)
    for s in spec["doors"]:
        _glass(f, s - spec["door"], s + spec["door"], 3.2, under, d(0.25), 3)
        # a canopy over the way in
        f.box(s - spec["door"] - 2.0, s + spec["door"] + 2.0, 3.3, 3.6, *span(-4.5, 0.2), WHITE)
        for k in (-1, 1):
            f.tube((s + k * (spec["door"] + 1.4), 0.0, d(-4.0)), (s + k * (spec["door"] + 1.4), 3.3, d(-4.0)), 0.12, 0.12, STEEL)
    for a, b in ((0.0, wall), (long - wall, long)):
        f.box(a, b, 0.0, up, *span(0.0, deep), PALE)
    f.box(wall, long - wall, 0.0, under, *span(hall, hall + 0.6), (228, 230, 232))
    f.box(wall, long - wall, 3.1, 3.2, *span(hall - 0.04, hall), (0, 104, 168), gain=0.6)
    # the doors to security, shut, and the board with the departures
    for s in (30.0, 177.0):
        f.box(s - 7.0, s + 7.0, 0.0, 3.0, *span(hall - 0.12, hall), COOL, gain=0.5)
        for k in np.linspace(-7.0, 7.0, 8):
            f.box(s + k - 0.06, s + k + 0.06, 0.0, 3.0, *span(hall - 0.2, hall), STEEL)
    f.box(93.5, 113.5, 3.2, 9.8, *span(hall - 0.36, hall), (22, 24, 30))
    # the outside of the rooms behind, towards the aircraft
    ring = [f.at(s, 0, d(v))[0::2] for s, v in ((0.0, hall), (long, hall), (long, deep), (0.0, deep))]
    if _signed(ring) > 0:
        ring = ring[::-1]
    mesh.prism(ring, 0.0, under, linear((196, 206, 214)), uv1(GLASS, "terminal3", 4.0))
    rows, (c0, c1), half = spec["counters"]
    for s in rows:
        f.box(s - 0.5, s + 0.5, 0.0, 1.5, *span(c0, c1), WHITE)
        for v in np.arange(c0 + 0.6, c1 - 1.0, 2.2):
            for k in (-1, 1):
                a, b = sorted((s + k * 0.7, s + k * half))
                f.box(a, b, 0.0, 1.15, *span(v, v + 1.5), PALE)
                f.box(*sorted((s + k * half, s + k * (half + 0.03))), 0.25, 0.95, *span(v + 0.1, v + 1.4), (0, 104, 168), gain=0.35)
                f.box(*sorted((s + k * 0.8, s + k * 0.9)), 1.3, 1.75, *span(v + 0.4, v + 1.0), COOL, gain=0.7)
        f.box(s - half - 0.1, s + half + 0.1, 3.3, 4.1, *span(c0, c1), (30, 34, 44))
        f.box(s - 0.9, s + 0.9, 3.5, 5.1, *span(c0 - 0.3, c0), (0, 104, 168), gain=0.3)
        for v in (c0 + 2.0, c1 - 2.0):
            f.tube((s, 4.1, d(v)), (s, under, d(v)), 0.06, 0.06, STEEL, 6)
        # the ropes of the queue
        for v in np.arange(c0 + 1.0, c1, 4.0):
            for k in (-1, 1):
                f.tube((s + k * 4.2, 0.0, d(v)), (s + k * 4.2, 0.95, d(v)), 0.04, 0.04, STEEL, 6)
    for s, v in spec["pillars"]:
        f.tube((s, 0.0, d(v)), (s, under, d(v)), 0.55, 0.55, WHITE, 12)
        f.tube((s, up, d(v)), (s, ceiling, d(v)), 0.45, 0.45, WHITE, 12)
    t, width, run = spec["stair"]
    holes = []
    for foot, way in spec["stairs"]:
        _stairs(f, foot, way, d(t), width, run, up)
        s0, s1 = sorted((foot, foot + way * run))
        holes.append((s0, s1, *span(t - width / 2, t + width / 2)))

    # ---- the floor over it, its lane and the deck
    _slab(f, 0.0, long, *span(0.0, roofed), under, up, holes, (206, 200, 188), (240, 240, 238))
    for (foot, way), (s0, s1, t0, t1) in zip(spec["stairs"], holes):
        for v in (t0 - 0.1, t1 + 0.1):
            _railing(f, (s0, v), (s1, v), up)
        _railing(f, (foot, t0), (foot, t1), up)
    deck = [(0.0, span(roofed, deep)[0]), (0.0, span(roofed, deep)[1]), (long, span(roofed, deep)[1]), (long, span(roofed, deep)[0])]
    f.cap(deck, up, (150, 118, 86), matte=True)
    for v in np.arange(roofed + 4.0, deep, 4.0):
        f.box(0.3, long - 0.3, up, up + 0.012, *span(v, v + 0.1), (112, 86, 62))
    f.box(0.0, long, under, up, *span(deep - 0.02, deep), PALE)
    edge = deep - 0.3
    for a, b in (((0.3, roofed), (0.3, edge)), ((long - 0.3, roofed), (long - 0.3, edge)), ((0.3, edge), (long - 0.3, edge))):
        _wires(f, (a[0], d(a[1])), (b[0], d(b[1])), up)
    for s in np.arange(8.0, long - 6, 12.0):
        # benches and lamps along the deck
        f.box(s, s + 2.4, up, up + 0.42, *span(deep - 9.0, deep - 8.4), WOOD)
        f.tube((s - 3.0, up, d(deep - 0.6)), (s - 3.0, up + 3.0, d(deep - 0.6)), 0.05, 0.05, STEEL, 6)
        f.box(s - 3.25, s - 2.75, up + 3.0, up + 3.12, *span(deep - 0.85, deep - 0.35), WARM, gain=1.1)
        f.box(s, s + 1.8, up, up + 0.42, *span(66.0, 66.7), (60, 90, 130))
    _glass(f, 0.0, long, up, ceiling, d(0.25), 3)
    for s0, s1 in spec["deck_fronts"]:
        _glass(f, s0, s1, up, ceiling, d(roofed), 3)
    for s in spec["deck_doors"]:
        _glass(f, s - spec["door"], s + spec["door"], up + 3.0, ceiling, d(roofed), 2)
    for s in (0.25, long - 0.25):
        side = Frame(mesh, *np.asarray(f.at(s, 0, 0.0))[0::2], f.v, "terminal3-side")
        a, b = sorted((d(0.0), d(roofed)))
        _glass(side, a, b, up, ceiling, 0.0, 3)
    # the roof, that reaches out over the front and rises towards the deck
    over, reach = 3.0, roofed + 6.0
    f.box(-1.0, long + 1.0, ceiling, top, *span(-over, reach), WHITE)
    for v in np.arange(6.0, roofed, 9.0):
        f.box(2.0, long - 2.0, ceiling - 0.35, ceiling, *span(v, v + 0.5), WARM, gain=0.7)
    f.box(-1.1, long + 1.1, ceiling + 0.4, ceiling + 0.9, *span(-over - 0.08, -over), (0, 104, 168), gain=0.6)

    s0, s1, left, right, shop, wide = spec["edo"]
    count = int((s1 - s0) / wide)
    each = (s1 - s0) / count
    for i in range(count):
        a, b = s0 + i * each, s0 + (i + 1) * each
        _shop(f, a, b, up, d(left), d(left - shop), i)
        _shop(f, a, b, up, d(right), d(right + shop), i + 5)
    # a gate of dark timber at either end of the lane, and strings of lanterns over it
    middle = (left + right) / 2
    for s in (s0 - 1.0, s1 + 1.0):
        for v in (left + 0.4, right - 0.4):
            f.box(s - 0.2, s + 0.2, up, up + 6.0, *span(v - 0.2, v + 0.2), WOOD_DARK)
        f.box(s - 0.25, s + 0.25, up + 4.6, up + 6.0, *span(left, right), WOOD)
        f.box(s - 0.6, s + 0.6, up + 6.0, up + 6.2, *span(left - 0.5, right + 0.5), TILES)
    for s in np.arange(s0 + 4.0, s1 - 2.0, 7.0):
        for v in (middle - 1.8, middle, middle + 1.8):
            f.tube((s, up + 4.7, d(v)), (s, up + 5.25, d(v)), 0.24, 0.24, (255, 236, 200), 8, gain=1.0)


def _signed(ring: list) -> float:
    """Positive for a ring that is clockwise from above, whose walls would look inwards."""
    a = np.asarray(ring)
    b = np.roll(a, -1, axis=0)
    return float(np.sum(a[:, 0] * b[:, 1] - b[:, 0] * a[:, 1]))


def aircraft(mesh: Mesh, spec: dict) -> None:
    """A wide twin-engined airliner, 57 m long, on its wheels with its nose to the terminal."""
    x, z = spec["nose"]
    a = Figure(mesh, x, z, 0.0, spec["way"])
    white, tail, stripe, metal = (240, 242, 244), tuple(spec["tail"]), tuple(spec["stripe"]), (176, 180, 186)
    y = 5.4
    # z runs back from the nose as negative numbers
    body = [(0.0, 0.25, -0.5), (1.2, 1.3, -0.35), (3.5, 2.2, -0.1), (7.0, 2.85, 0.0), (38.0, 2.85, 0.0), (47.0, 2.1, 0.7), (57.0, 0.35, 1.7)]
    a.limb([((0.0, y + rise, -back), r, r) for back, r, rise in body], white, 14)
    # the stripe along the windows, and the windows themselves
    frame = Frame(mesh, x, z, (-np.array(spec["way"])).tolist(), "aircraft")
    for side in (-1, 1):
        for low, high, rgb, t, gain in ((y + 0.05, y + 0.95, stripe, 2.83, 0.0), (y + 0.4, y + 0.75, (40, 46, 58), 2.88, 0.0)):
            pts = [(7.5, low, side * t), (37.5, low, side * t), (37.5, high, side * t), (7.5, high, side * t)]
            frame.face(pts if side > 0 else pts[::-1], rgb, gain=gain, matte=True)
        wing = [(17.0, side * 2.2), (31.0, side * 29.0), (33.4, side * 29.0), (30.0, side * 2.2)]
        frame.prism(wing, y - 1.5, y - 1.15, metal)
        frame.prism([(31.0, side * 28.8), (31.0, side * 29.1), (33.4, side * 29.1), (33.4, side * 28.8)], y - 1.3, y + 1.0, tail)
        plane = [(49.0, side * 0.8), (54.5, side * 9.8), (56.4, side * 9.8), (54.5, side * 0.8)]
        frame.prism(plane, y + 1.2, y + 1.4, metal)
        frame.tube((18.0, y - 2.7, side * 9.6), (20.0, y - 2.7, side * 9.6), 1.45, 1.6, white, 12)
        frame.tube((20.0, y - 2.7, side * 9.6), (24.5, y - 2.5, side * 9.6), 1.6, 0.8, tail, 12)
        frame.tube((17.94, y - 2.7, side * 9.6), (18.0, y - 2.7, side * 9.6), 1.2, 1.2, DARK, 12)
        for back in (27.0, 28.4):
            frame.tube((back, 0.62, side * 4.2), (back, 0.62, side * 5.4), 0.62, 0.62, DARK, 10)
        frame.tube((27.7, 0.6, side * 4.8), (27.7, y - 1.4, side * 4.6), 0.18, 0.18, metal, 6)
    fin = [(44.0, y + 2.4), (52.8, y + 11.0), (56.6, y + 11.0), (55.4, y + 2.0)]
    for side in (-1, 1):
        pts = [(s, h, side * 0.18) for s, h in fin]
        frame.face(pts[::-1] if side > 0 else pts, tail, gain=0.0, matte=True)
        frame.face(pts if side > 0 else pts[::-1], tail, gain=0.0, matte=True)
    for k in (-0.35, 0.35):
        frame.tube((6.4, 0.45, k - 0.15), (6.4, 0.45, k + 0.15), 0.45, 0.45, DARK, 10)
    frame.tube((6.4, 0.5, 0.0), (6.4, y - 2.6, 0.0), 0.14, 0.14, metal, 6)
    # the cockpit's windows
    for side in (-1, 1):
        pts = [(2.2, y + 0.95, side * 1.55), (4.4, y + 1.05, side * 2.15), (4.6, y + 1.7, side * 1.75), (2.9, y + 1.6, side * 1.15)]
        frame.face(pts if side > 0 else pts[::-1], (34, 40, 52), matte=True)


def airfield(mesh: Mesh, spec: dict) -> None:
    colours = {"grass": GRASS, "apron": APRON, "taxiway": TAXIWAY, "runway": RUNWAY, "stripe": STRIPE}
    for name, areas in spec["ground"].items():
        for rings in areas:
            mesh.flat(rings, 0.0, linear(colours[name]), uv1(ROOF, "airfield", 4.0))
    for building in spec["far"]:
        ring = building["ring"]
        mesh.prism(ring if _signed(ring) < 0 else ring[::-1], 0.0, building["top"], linear((206, 214, 220)), uv1(OFFICE, "far-terminal", 5.0))
    x, z, height = spec["tower"]
    f = Frame(mesh, x, z, (1, 0), "control-tower")
    f.tube((0, 0, 0), (0, height - 14, 0), 6.0, 4.5, WHITE, 12)
    f.tube((0, height - 14, 0), (0, height - 9, 0), 4.5, 9.5, PALE, 12)
    f.tube((0, height - 9, 0), (0, height - 4, 0), 9.5, 10.5, GLAZING, 12, gain=0.35)
    f.tube((0, height - 4, 0), (0, height, 0), 10.5, 6.0, WHITE, 12)
    f.tube((0, height, 0), (0, height + 12, 0), 0.5, 0.1, RED, 6, gain=0.6)


def fence(_: Mesh, __: dict) -> None:
    """The aprons are drawn as ground: there is only no way onto them."""


def torii_row(mesh: Mesh, spec: dict) -> None:
    """The close row of vermilion gates one walks through to the shrine."""
    way = np.asarray(spec["way"])
    for k, (x, z) in enumerate(spec["at"]):
        f = Frame(mesh, x, z, (-way[1], way[0]), "anamori")
        for side in (-1, 1):
            f.tube((side * 1.35, 0.0, 0.0), (side * 1.35, 0.35, 0.0), 0.2, 0.2, DARK, 8)
            f.tube((side * 1.35, 0.35, 0.0), (side * 1.28, 2.9, 0.0), 0.14, 0.12, VERMILION, 8)
        f.box(-1.6, 1.6, 2.35, 2.52, -0.08, 0.08, VERMILION)
        f.box(-1.85, 1.85, 2.9, 3.08, -0.14, 0.14, VERMILION)
        f.box(-1.95, 1.95, 3.08, 3.2, -0.17, 0.17, DARK)
        if k % 2 == 0:
            f.box(-0.16, 0.16, 2.52, 2.9, -0.06, 0.06, (240, 226, 190), gain=0.3)


def great_torii(mesh: Mesh, spec: dict) -> None:
    """The lone gate that stayed when the airport took the shrine's old ground."""
    torii_spec = {"x": spec["x"], "z": spec["z"], "ux": spec["way"][0], "uz": spec["way"][1], "width": 4.1}
    part = Mesh(uvs=True, colors=True)
    torii(part, torii_spec)
    # the same gate as Shinjuku's, half as large again
    part.pos = [(spec["x"] + (x - spec["x"]) * 1.65, y * 1.65, spec["z"] + (z - spec["z"]) * 1.65) for x, y, z in part.pos]
    mesh.add(part)


# with the gates of the station, which are Shinjuku's
BUILDERS: dict = {
    **landmarks_shinjuku.BUILDERS,
    "terminal3": terminal3, "aircraft": aircraft, "airfield": airfield, "fence": fence, "torii_row": torii_row,
    "great_torii": great_torii,
}
