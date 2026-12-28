"""The sizes of the train (docs/railway.md): the Yamanote Line's E235, or by the area (area.py) the Keikyu Line's red 1000
series, the Marunouchi Line's 2000 series or the Ginza Line's 1000 series, all three of shorter and narrower cars with three
doors a side. For the plan of the platforms, the model in Blender, the checks and what the game is told of its inside.

A car's frame: origin on the rails' top in the middle of the car, +Z the way the train goes, +X to its left. All in m.
"""
import math

from area import KEIKYU, NAME

# how many cars, m of each, its width and its height, and m/s between the stations, which on the Keikyu Line are far apart
CARS, CAR_LENGTH, WIDTH, HEIGHT, TOP = (
    (8, 18.0, 2.83, 3.62, 33) if KEIKYU else (6, 18.0, 2.78, 3.48, 21) if NAME == "metro"
    else (6, 16.0, 2.55, 3.46, 18) if NAME == "ginza_line" else (11, 20.0, 2.95, 3.62, 25))
# a car's body is shorter than the car: the gangways fill the rest
BODY = CAR_LENGTH - 0.5
# the floor over the rails, and the middles of the doorways, the same on both sides
DOORS = {16.0: (-5.2, 0.0, 5.2), 18.0: (-5.9, 0.0, 5.9), 20.0: (-7.41, -2.47, 2.47, 7.41)}[CAR_LENGTH]
FLOOR, DOOR_WIDTH, DOOR_HEIGHT = 1.13, 1.3, 1.95
# the bogies this far before and behind the middle are on the track
BOGIE = CAR_LENGTH / 2 - 3.0
# m over the floor to the ceiling inside
CEILING = 2.3
# the gap between car and platform at a straight track
GAP = 0.1

# inside: the lining of the sides, the front of the seats, half the width of a gangway, and the driver's partition
INNER, SEAT_FRONT, GANGWAY = round(WIDTH / 2 - 0.095, 3), round(WIDTH / 2 - 0.595, 3), 0.45
CAB = BODY / 2 - 1.6
# m from one seat to the next along a bench, and from the lining to where one sits
SEAT, SEAT_DEPTH = 0.46, 0.26
# from the side of a doorway to the panel at the end of the bench beside it
PANEL = 0.05


def benches() -> list[tuple[float, float]]:
    """(from, to) along the car of the benches on either side, between the doorways and past the outer ones."""
    ends = [-BODY / 2 + 0.1, *(z + k * DOOR_WIDTH / 2 for z in DOORS for k in (-1, 1)), BODY / 2 - 0.1]
    return [(round(a + PANEL, 3), round(b - PANEL, 3)) for a, b in zip(ends[::2], ends[1::2])]


def seats() -> list[list[float]]:
    """[x, z, yaw] of every seat of a middle car: facing the aisle, yaw as the game has it (ahead is (-sin, -cos))."""
    out = []
    for z0, z1 in benches():
        count = int((z1 - z0) / SEAT + 0.01)
        for i in range(count):
            z = (z0 + z1) / 2 + (i - (count - 1) / 2) * SEAT
            for side in (-1, 1):
                out.append([round(side * (INNER - SEAT_DEPTH), 2), round(z, 2), round(side * math.pi / 2, 4)])
    return out


def walls() -> list[list[float]]:
    """Lines [x, z, x, z, ...] of what is solid inside a middle car: the benches and the panels at their ends, and the
    ends of the car beside the gangways. The doorways are left open: the game shuts them while the doors are."""
    out = []
    for side in (-1, 1):
        x, front = side * INNER, side * SEAT_FRONT
        for z0, z1 in benches():
            out.append([x, z0, front, z0, front, z1, x, z1])
    for end in (-1, 1):
        for side in (-1, 1):
            z = end * BODY / 2
            out.append([side * INNER, z, side * GANGWAY, z, side * GANGWAY, end * CAR_LENGTH / 2])
    return [[round(v, 3) for v in line] for line in out]
