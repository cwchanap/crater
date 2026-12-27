"""What the restaurants of docs/stores.md have in common: stools, the ticket machine, what stands on the counter, and the
dishes they serve."""
import math

import numpy as np

from store_kinds import DISHES, FLOOR
from store_kit import DARK, DOWN, STEEL, UP, WHITE, Paint, Rack, drum

ROUND = 12
SOY, CHILLI = (42, 26, 18), (200, 52, 46)
# what the pictures on the machine's buttons show
_BUTTONS = [(217, 164, 65), (198, 90, 46), (232, 207, 140), (184, 52, 44), (107, 58, 34), (127, 174, 61), (242, 198, 65), (244, 234, 208)]


def disc(p: Paint, x: float, y: float, z: float, rad: float, rgb, sides: int = 8, deep: float | None = None, **kw) -> None:
    """A round top, or an oval one `deep` from its middle along z."""
    angles = np.linspace(0, 2 * math.pi, sides + 1)[:-1]
    p.face([(x + rad * math.cos(t), y, z + (deep or rad) * math.sin(t)) for t in angles], rgb, UP, **kw)


def stool(p: Paint, x: float, z: float, top: float, seat: tuple) -> None:
    drum(p, x, z, [(STEEL, FLOOR, FLOOR + 0.025, 0.17, 0.16), (STEEL, FLOOR + 0.02, top - 0.06, 0.026, 0.026),
                   (seat, top - 0.07, top, 0.165, 0.17)])
    disc(p, x, FLOOR + 0.025, z, 0.16, STEEL)
    disc(p, x, top, z, 0.17, seat)
    drum(p, x, z, [(DARK, FLOOR + 0.24, FLOOR + 0.262, 0.13, 0.13)], 6)  # to put the feet on


def condiments(p: Paint, x: float, y: float, z: float) -> None:
    """Soy sauce, chilli and a box of chopsticks."""
    for colour, lid, at, rad, tall in ((SOY, CHILLI, -0.09, 0.03, 0.12), (CHILLI, WHITE, -0.015, 0.024, 0.09)):
        drum(p, x, z + at, [(colour, y, y + tall * 0.75, rad, rad * 0.8), (lid, y + tall * 0.75, y + tall, rad * 0.7, rad * 0.55)], 6)
        disc(p, x, y + tall, z + at, rad * 0.55, lid, 6)
    p.box(x - 0.045, x + 0.045, y, y + 0.13, z + 0.045, z + 0.115, DARK)
    for k in range(3):
        a = x - 0.03 + k * 0.024
        p.box(a, a + 0.01, y + 0.13, y + 0.2, z + 0.07, z + 0.08, (206, 164, 104), "fblr")


def ticket_machine(p: Paint, r: Rack, wide: float, deep: float, top: float, body: tuple) -> None:
    """The machine that sells the meal tickets, `wide` along `r` with its front at it: buttons with pictures, a slot for
    the money, a small screen and the tray."""
    r.box(0.0, wide, FLOOR, top, 0.0, deep, body)
    r.quad(0.03, wide - 0.03, 1.1, top - 0.06, DARK, -0.004)
    pitch = (wide - 0.1) / 4
    for row in range(3):
        for k in range(4):
            a, h = 0.05 + k * pitch, 1.15 + row * 0.19
            r.quad(a + 0.008, a + pitch - 0.008, h, h + 0.165, WHITE, -0.008, light=0.98)
            r.quad(a + 0.022, a + pitch - 0.022, h + 0.065, h + 0.152, _BUTTONS[(row * 3 + k) % len(_BUTTONS)], -0.011, light=0.95)
            r.quad(a + 0.022, a + pitch - 0.05, h + 0.022, h + 0.044, DARK, -0.011)
    r.quad(0.06, wide - 0.06, 0.8, 1.05, DARK, -0.004)
    r.quad(0.1, 0.32, 0.88, 0.98, "screen", -0.008)
    r.quad(wide - 0.3, wide - 0.12, 0.95, 0.965, STEEL, -0.008)
    r.quad(wide - 0.2, wide - 0.17, 0.84, 0.91, STEEL, -0.008)
    r.quad(0.14, wide - 0.14, 0.44, 0.64, (24, 26, 30), -0.004)
    r.flat(0.14, wide - 0.14, 0.46, -0.05, 0.0, STEEL)
    r.quad(0.14, wide - 0.14, 0.44, 0.46, STEEL, -0.05)


# ---- the dishes, each about its own middle at y 0, its near side towards +z

def _crock(p: Paint, x: float, z: float, outside: tuple, inside: tuple, rad: float, tall: float, foot: float = 0.55, deep: float = 1.0) -> None:
    """A bowl or, if low, a plate: seen from outside and into it. `deep` makes it an oval."""
    angles = np.linspace(0, 2 * math.pi, ROUND + 1)
    for t0, t1 in zip(angles, angles[1:]):
        way = np.array((math.cos((t0 + t1) / 2), 0.0, math.sin((t0 + t1) / 2)))
        for low, high, r0, r1, rgb, facing in ((0.0, tall, rad * foot, rad, outside, way), (0.012, tall, rad * foot * 0.9, rad * 0.95, inside, UP - way)):
            p.face([(x + r * math.cos(t), y, z + r * deep * math.sin(t)) for r, y, t in ((r0, low, t0), (r0, low, t1), (r1, high, t1), (r1, high, t0))],
                   rgb, facing, light=0.8 + 0.16 * way[2] if facing is way else 0.74)
        p.face([(x + r * math.cos(t), tall, z + r * deep * math.sin(t)) for r, t in ((rad * 0.95, t0), (rad * 0.95, t1), (rad, t1), (rad, t0))], outside, UP, light=1.0)
    disc(p, x, 0.012, z, rad * foot * 0.9, inside, ROUND, rad * foot * 0.9 * deep, light=0.7)


def _mound(p: Paint, x: float, y: float, z: float, rad: float, tall: float, colours: list, sides: int = 9, deep: float = 1.0, flat: float = 0.45) -> None:
    """A heap in facets of changing colour."""
    angles = np.linspace(0, 2 * math.pi, sides + 1)
    for k, (t0, t1) in enumerate(zip(angles, angles[1:])):
        way = np.array((math.cos((t0 + t1) / 2), 1.2, math.sin((t0 + t1) / 2)))
        colour = colours[k % len(colours)]
        p.face([(x + r * math.cos(t), h, z + r * deep * math.sin(t)) for r, h, t in ((rad, y, t0), (rad, y, t1), (rad * flat, y + tall, t1), (rad * flat, y + tall, t0))],
               colour, way, light=0.8 + 0.14 * math.sin((t0 + t1) / 2))
    disc(p, x, y + tall, z, rad * flat, colours[1 % len(colours)], sides, rad * flat * deep, light=1.0)


def _egg(p: Paint, x: float, y: float, z: float, size: float = 0.021) -> None:
    disc(p, x, y, z, size * 1.3, (252, 250, 242), 8, size, light=1.0)
    disc(p, x, y + 0.001, z, size * 0.62, (240, 150, 28), 6, light=1.0)


def _pork(p: Paint, x: float, y: float, z: float) -> None:
    disc(p, x, y, z, 0.031, (206, 138, 106), 9, light=1.0)
    disc(p, x, y + 0.001, z, 0.018, (240, 204, 180), 7, light=1.0)


def _leeks(p: Paint, x: float, y: float, z: float, count: int = 7, spread: float = 0.026) -> None:
    for k in range(count):
        a, r = k * 2.4, spread * math.sqrt((k + 0.5) / count)
        disc(p, x + r * math.cos(a), y + 0.0015 * (k % 2), z + r * math.sin(a), 0.0075, (111, 174, 61) if k % 2 else (150, 200, 90), 5, light=1.0)


def _strands(p: Paint, y: float, colour: tuple) -> None:
    """Noodles that show at the top of the soup."""
    for k in range(4):
        z = 0.012 + k * 0.014
        p.y(y, -0.05 + k * 0.006, 0.056 - k * 0.012, z, z + 0.008, colour, light=0.98)


def _seaweed(p: Paint, y: float) -> None:
    for way in (np.array((0, 0, 1)), np.array((0, 0, -1))):
        p.face([(0.03, y - 0.01, -0.066), (0.078, y - 0.01, -0.044), (0.086, y + 0.07, -0.062), (0.038, y + 0.07, -0.084)], (30, 46, 36), way, light=0.9)


def _ramen(crock: tuple, soup: tuple, toppings) -> tuple[Paint, Paint]:
    dish, food, y = Paint(), Paint(), 0.066
    _crock(dish, 0.0, 0.0, crock, (238, 232, 220), 0.108, 0.082)
    disc(food, 0.0, y, 0.0, 0.096, soup, ROUND, light=1.0)
    _strands(food, y + 0.002, (246, 222, 146))
    toppings(food, y + 0.004)
    return dish, food


def _shoyu(p: Paint, y: float) -> None:
    _seaweed(p, y)
    _pork(p, -0.045, y, -0.02)
    _pork(p, -0.02, y + 0.003, -0.05)
    _egg(p, 0.05, y, 0.0)
    _leeks(p, -0.03, y, 0.045)


def _miso(p: Paint, y: float) -> None:
    _pork(p, -0.045, y, -0.03)
    for k in range(9):  # sweetcorn, and a slice of butter on it
        disc(p, 0.036 + 0.026 * math.cos(k * 2.4) * math.sqrt(k / 9), y, -0.03 + 0.026 * math.sin(k * 2.4) * math.sqrt(k / 9), 0.008, (250, 208, 60), 5, light=1.0)
    p.box(0.022, 0.05, y, y + 0.012, -0.044, -0.018, (252, 238, 170), light=1.0)
    _leeks(p, -0.03, y, 0.045)


def _tonkotsu(p: Paint, y: float) -> None:
    _seaweed(p, y)
    _pork(p, -0.05, y, -0.012)
    _pork(p, -0.026, y + 0.003, -0.046)
    _leeks(p, 0.045, y, 0.01, 10, 0.032)
    disc(p, 0.0, y + 0.002, 0.052, 0.012, (208, 52, 60), 6, light=1.0)


def _tsukemen() -> tuple[Paint, Paint]:
    """Cold noodles on a plate, and the soup to dip them in beside it."""
    dish, food = Paint(), Paint()
    _crock(dish, -0.075, -0.01, (42, 44, 50), (238, 232, 220), 0.105, 0.05, 0.7)
    _crock(dish, 0.105, 0.03, (184, 48, 38), (238, 232, 220), 0.066, 0.062)
    _mound(food, -0.075, 0.03, -0.01, 0.088, 0.045, [(244, 216, 138), (250, 228, 158), (232, 200, 118)], 10)
    _egg(food, -0.045, 0.077, 0.012)
    disc(food, 0.105, 0.05, 0.03, 0.057, (138, 78, 40), ROUND, light=1.0)
    _leeks(food, 0.105, 0.052, 0.03, 6, 0.024)
    return dish, food


def _gyoza() -> tuple[Paint, Paint]:
    dish, food = Paint(), Paint()
    _crock(dish, 0.0, 0.0, (244, 242, 234), (250, 248, 242), 0.125, 0.018, 0.75, 0.62)
    for k in range(5):
        x = -0.08 + k * 0.04
        for way, z in ((1, 0.05), (-1, -0.05)):
            food.face([(x - 0.019, 0.014, 0.0), (x - 0.019, 0.014, z), (x + 0.019, 0.014, z), (x + 0.019, 0.014, 0.0)], (184, 120, 58), UP, light=0.8)
            food.face([(x - 0.019, 0.014, z), (x + 0.019, 0.014, z), (x + 0.006, 0.052, z * 0.35), (x - 0.006, 0.052, z * 0.35)], (240, 212, 156), (0, 0.5, way), light=0.98)
        food.y(0.052, x - 0.006, x + 0.006, -0.0175, 0.0175, (250, 232, 190), light=1.0)
        for side in (-1, 1):
            food.face([(x + side * 0.019, 0.014, -0.05), (x + side * 0.019, 0.014, 0.05), (x + side * 0.006, 0.052, 0.0175), (x + side * 0.006, 0.052, -0.0175)],
                      (206, 146, 78), (side, 0.4, 0), light=0.85)
    return dish, food


def _ajitama() -> tuple[Paint, Paint]:
    dish, food = Paint(), Paint()
    _crock(dish, 0.0, 0.0, (52, 84, 130), (240, 238, 230), 0.068, 0.026, 0.65)
    for x in (-0.026, 0.026):
        _mound(food, x, 0.014, 0.0, 0.024, 0.02, [(214, 160, 100), (236, 206, 160)], 8, 1.2, 0.85)
        disc(food, x, 0.035, 0.0, 0.02, (252, 248, 236), 8, 0.024, light=1.0)
        disc(food, x, 0.036, 0.0, 0.012, (240, 142, 24), 7, light=1.0)
    return dish, food


_BEEF = [(126, 74, 40), (152, 94, 54), (108, 60, 32), (232, 208, 164)]


def _beef_bowl(tall: float, egg: bool = False) -> tuple[Paint, Paint]:
    dish, food = Paint(), Paint()
    _crock(dish, 0.0, 0.0, (31, 47, 94), (244, 242, 234), 0.092, 0.075)
    disc(food, 0.0, 0.056, 0.0, 0.08, (250, 248, 240), ROUND, light=0.95)
    _mound(food, 0.0, 0.058, 0.0, 0.077, tall, _BEEF, 11, flat=0.5)
    top = 0.058 + tall
    if egg:
        _leeks(food, 0.0, top + 0.001, 0.0, 14, 0.04)
        disc(food, 0.0, top + 0.004, 0.0, 0.019, (246, 164, 30), 8, light=1.0)
    else:
        for k in range(5):  # red ginger
            p0 = -0.018 + k * 0.008
            food.box(p0, p0 + 0.005, top, top + 0.006, -0.03 + (k % 2) * 0.006, -0.004, (222, 60, 72), "flrt", light=1.0)
    return dish, food


def _curry() -> tuple[Paint, Paint]:
    dish, food = Paint(), Paint()
    _crock(dish, 0.0, 0.0, (246, 244, 238), (250, 248, 242), 0.13, 0.03, 0.75, 0.75)
    disc(food, 0.02, 0.02, 0.0, 0.098, (122, 70, 28), ROUND, 0.074, light=1.0)
    _mound(food, -0.055, 0.02, 0.0, 0.056, 0.032, [(252, 250, 244), (244, 242, 234)], 9, 1.15)
    for x, z, colour in ((0.03, 0.03, (232, 122, 40)), (0.065, -0.02, (216, 176, 92)), (0.02, -0.036, (232, 122, 40)), (0.075, 0.022, (132, 84, 50))):
        food.box(x - 0.011, x + 0.011, 0.02, 0.034, z - 0.01, z + 0.01, colour, light=1.0)
    return dish, food


_MAKE = {
    "shoyu": lambda: _ramen((184, 38, 28), (201, 128, 58), _shoyu),
    "miso": lambda: _ramen((42, 44, 48), (215, 154, 69), _miso),
    "tonkotsu": lambda: _ramen((31, 63, 110), (239, 224, 189), _tonkotsu),
    "tsukemen": _tsukemen,
    "gyoza": _gyoza,
    "ajitama": _ajitama,
    "gyudon": lambda: _beef_bowl(0.03),
    "gyudon_large": lambda: _beef_bowl(0.055),
    "negitama": lambda: _beef_bowl(0.03, egg=True),
    "curry": _curry,
}


def build_dishes(materials: dict) -> None:
    """For each dish a node `dish_<id>`, the crockery with the chopsticks beside it, and `dish_<id>_food`, what is in it."""
    for name in DISHES:
        dish, food = _MAKE[name]()
        for z in (0.0, 0.012):
            dish.box(0.17, 0.176, 0.0, 0.006, z - 0.1, z + 0.1, (150, 98, 52), "fblrt", light=0.95)
        dish.object(f"dish_{name}", materials)
        food.object(f"dish_{name}_food", materials)


def served(p: Paint, name: str, x: float, y: float, z: float) -> None:
    """A dish that stands ready in the kitchen."""
    for part in _MAKE[name]():
        mesh, into = part.mesh("paint"), p.mesh("paint")
        into.pos += [(a + x, b + y, c + z) for a, b, c in mesh.pos]
        into.sizes += mesh.sizes
        into.col += mesh.col


def pot(p: Paint, x: float, y: float, z: float, rad: float, tall: float, soup: tuple) -> None:
    drum(p, x, z, [(STEEL, y, y + tall, rad, rad), ((190, 196, 200), y + tall - 0.03, y + tall, rad * 1.04, rad * 1.04)], 10)
    disc(p, x, y + tall, z, rad * 1.04, (190, 196, 200), 10)
    disc(p, x, y + tall + 0.002, z, rad * 0.9, soup, 10)


def hood(p: Paint, x0: float, x1: float, y0: float, y1: float, z0: float, z1: float, facing) -> None:
    """The extractor over the stove, open below."""
    p.box(x0, x1, y0, y1, z0, z1, (180, 186, 191), "fbl" if facing[0] < 0 else "f")
    p.y(y0, x0, x1, z0, z1, (92, 98, 104), DOWN, light=0.7)
