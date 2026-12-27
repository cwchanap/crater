"""The models of the Yamanote Line's stations, built into the building chunks as the monuments are: platforms with their
roofs, the flights up to them, the entrances under the deck and the columns under what stands over the tracks.

A frame's `s` runs along a wall, or across a flight to the right of someone at its foot; `t` comes out of it.
"""
import numpy as np

from common import LIT, PLAIN, ROOF, rng
from drawing import Frame
from landmarks import uv1
from landmarks_shinjuku import BAND, BAY_TOP, FLAT, PIER, STEEL, STRIPE, TILE, WHITE, framed, glow, number, panel
from meshes import Mesh, linear
from railway_flights import BALUSTRADE, board_rows
from streets import DECK_TOP, DECK_UNDER

# the platform, its pale coping and the yellow line, the roof over it and what holds that up
PAVING, COPING, YELLOW = (164, 160, 152), (212, 212, 206), (236, 188, 30)
SLAB, SOFFIT, ROOFING, POST = (140, 138, 132), (226, 228, 224), (112, 116, 122), (150, 156, 166)
DARK, CONCRETE, TREAD = (36, 38, 44), (158, 154, 146), (132, 134, 138)
# m what lies flat on the platform stands proud of it: the chunks' positions are rounded to 3 cm
PROUD = 0.04
# how strongly the floor under a platform's roof shows its lamps at night
LAMPLIT = 0.3
STEPS = 42
# half the thickness of a wall round an entrance, and of a flight's walls
WALL, SIDE = 0.12, 0.15
# an escalator: its grooved steps and the belts of its handrails
GROOVED, RUBBER = (74, 78, 84), (22, 22, 24)
GLASS = (150, 176, 188)


def _frame(mesh: Mesh, a, u, key: str) -> Frame:
    return Frame(mesh, float(a[0]), float(a[1]), (float(u[0]), float(u[1])), key)


def _flat(mesh: Mesh, rings: list, y: float, rgb, style: int = ROOF, down: bool = False) -> None:
    mesh.flat(rings, y, linear(rgb), uv1(style, "rail", 4.0), down)


def _skirt(mesh: Mesh, rings: list, y0: float, y1: float, rgb) -> None:
    """The faces round a slab whose rings are those of common.rings."""
    for ring in rings:
        for a, b in zip(ring, ring[1:] + ring[:1]):
            mesh.wall(a, b, y0, y1, linear(rgb), uv1=uv1(ROOF, "rail", 4.0))


def _upright(mesh: Mesh, x: float, z: float, width: float, y0: float, y1: float, rgb) -> None:
    mesh.box((x, y0, z), (width, y1 - y0, width), linear(rgb), uv1=uv1(ROOF, "rail", 4.0))


def rail_platform(mesh: Mesh, spec: dict) -> None:
    floor, under, over = spec["floor"], spec["under"], spec["over"]
    for rings in spec["open"]:
        _flat(mesh, rings, floor, PAVING)
    for rings in spec["lit"]:
        mesh.flat(rings, floor, linear(PAVING), uv1(LIT, "rail", 4.0), u=LAMPLIT)
    _skirt(mesh, spec["top"], DECK_TOP, floor, SLAB)
    for name, rgb in (("edge", COPING), ("line", YELLOW)):
        for rings in spec[name]:
            _flat(mesh, rings, floor + PROUD, rgb)
    for rings in spec["roof"]:
        _flat(mesh, rings, over, ROOFING)
        # any style but the matte one makes a face that looks down a soffit with downlights
        _flat(mesh, rings, under, SOFFIT, PLAIN, down=True)
        _skirt(mesh, rings, under, over, COPING)
    for x, z in spec["columns"]:
        _upright(mesh, x, z, 0.3, floor, under + 0.02, POST)
        _upright(mesh, x, z, 0.4, floor, floor + 0.12, DARK)
    # what hangs the signs
    for x, z, top in spec["rods"]:
        _upright(mesh, x, z, 0.05, top, over, DARK)


def rail_columns(mesh: Mesh, spec: dict) -> None:
    for x, z, y in spec["columns"]:
        _upright(mesh, x, z, 0.5, y, spec["top"] + 0.05, CONCRETE)


def rail_flight(mesh: Mesh, spec: dict) -> None:
    """Steps between tiled walls from the street up to a platform, or escalators, the board that says where they lead,
    and on the platform the end of the stairwell with a railing round the rest. `d` runs up the flight."""
    foot, u = np.array(spec["foot"]), np.array(spec["u"])
    half, run, rise, opens = spec["width"] / 2, spec["run"], spec["rise"], spec["opens"]
    f = _frame(mesh, foot, (-u[1], u[0]), "rail-flight")
    step, tread = rise / STEPS, run / STEPS
    front, top = (DARK, GROOVED) if spec["escalators"] else ((178, 178, 174), TREAD)
    for i in range(STEPS):
        near, y = -i * tread, (i + 1) * step
        panel(f, -half, half, y - step, y - 0.06, near, front)
        panel(f, -half, half, y - 0.06, y, near, YELLOW)
        f.face([(-half, y, near), (half, y, near), (half, y, near - tread), (-half, y, near - tread)], top, matte=True)
    if spec["escalators"]:
        belts = [-half + 0.06, half - 0.06]
        if spec["escalators"] == 2:
            f.beam([(0.0, 0.0, -0.1), (0.0, rise, -run)], BALUSTRADE, 0.95, STEEL)
            belts += [-BALUSTRADE / 2, BALUSTRADE / 2]
        for s in belts:
            f.beam([(s, 0.95, -0.1), (s, 0.95 + rise, -run)], 0.1, 0.1, RUBBER, matte=True)

    def upright(s: float, d0: float, d1: float, y0: float, y1: float, rgb, faces: float, gain: float = 0.0) -> None:
        """A wall along the flight that looks towards -s (faces -1) or +s."""
        pts = [(s, y0, -d0), (s, y0, -d1), (s, y1, -d1), (s, y1, -d0)]
        f.face(pts if faces > 0 else pts[::-1], rgb, gain=gain)

    for side in (-1.0, 1.0):
        inner, outer = side * half, side * (half + SIDE)
        upright(inner, 0.0, run, 0.0, DECK_UNDER, TILE, -side)
        upright(inner, opens, run, DECK_UNDER, rise, WHITE, -side, 0.8)
        upright(outer, 0.0, run, 0.0, DECK_UNDER, TILE, side)
        upright(outer + side * FLAT / 2, 0.0, run, 0.0, 0.3, DARK, side)
        panel(f, *sorted((inner, outer)), 0.0, DECK_UNDER, 0.0, PIER)
        if spec["escalators"]:
            continue
        # the handrail
        rail = [(inner - side * 0.08, 0.95, -0.1), (inner - side * 0.08, 0.95 + rise, -run),
                (inner - side * 0.08, 1.02 + rise, -run), (inner - side * 0.08, 1.02, -0.1)]
        f.both(rail, STEEL)
    # behind the head of the flight, below the platform
    back = [(half + SIDE, 0.0, -run - 0.02), (-half - SIDE, 0.0, -run - 0.02), (-half - SIDE, DECK_UNDER, -run - 0.02),
            (half + SIDE, DECK_UNDER, -run - 0.02)]
    f.face(back, TILE)
    # the stairwell's lower end, over the deck and up to the platform, and its end above that
    f.face([(half, DECK_UNDER, -opens), (-half, DECK_UNDER, -opens), (-half, rise, -opens), (half, rise, -opens)],
           WHITE, gain=0.8)
    f.box(-half - 0.02, half + 0.02, DECK_TOP, rise + 1.1, -opens + 0.02, 0.0, TILE)
    f.box(-half - 0.06, half + 0.06, rise + 1.1, rise + 1.16, -opens, 0.04, STEEL)
    for side in (-1.0, 1.0):
        s0, s1 = sorted((side * (half + 0.04), side * (half + 0.1)))
        for y in (rise + 0.55, rise + 1.08):
            f.box(s0, s1, y, y + 0.05, -run, -opens, STEEL)
        for d in np.linspace(opens, run - 0.03, int((run - opens) / 1.3) + 2):
            f.box(s0, s1, rise, rise + 1.1, -d - 0.03, -d + 0.03, STEEL)
    # over the mouth: the fascia, and a square in the line's colour with its number for each platform
    panel(f, -half, half, BAY_TOP, DECK_UNDER, 0.0, BAND)
    panel(f, -half, half, BAY_TOP + 0.02, BAY_TOP + 0.12, FLAT, STRIPE)
    if not spec["platforms"]:
        return
    wide, front = spec["board"], 0.04 - spec["board_at"]
    f.box(-wide, wide, 2.82, 3.74, front - 0.08, front, (28, 30, 36))
    for (platform, colour), y in zip(spec["platforms"], board_rows(len(spec["platforms"]))):
        glow(f, -wide + 0.09, -wide + 0.67, y - 0.21, y + 0.21, front + FLAT, tuple(colour), 0.7)
        number(f, str(platform), -wide + 0.38, y, 0.3, front + 2 * FLAT, WHITE)


def rail_hall(mesh: Mesh, spec: dict) -> None:
    """The walls round the ground behind an entrance's gates, with posters, and the lit ceiling over it."""
    g = rng("rail-hall", *spec["ring"][0])
    for ax, az, bx, bz in spec["walls"]:
        length = float(np.hypot(bx - ax, bz - az))
        for a, b in (((ax, az), (bx, bz)), ((bx, bz), (ax, az))):
            u = np.subtract(b, a) / length
            f = _frame(mesh, a, u, "rail-hall")
            panel(f, -WALL, length + WALL, 0.0, DECK_UNDER, WALL, TILE, scale=4.0)
            panel(f, -WALL, length + WALL, 0.0, 0.3, WALL + FLAT / 2, DARK)
            panel(f, -WALL, length + WALL, BAY_TOP + 0.02, BAY_TOP + 0.12, WALL + FLAT / 2, STRIPE)
            for s in np.arange(2.5, length - 2.5, 5.0):
                framed(f, s - 0.6, s + 0.6, 1.0, 2.7, g)
            # the wall's end
            panel(_frame(mesh, a, (-u[1], u[0]), "rail-hall"), -WALL, WALL, 0.0, DECK_UNDER, WALL, PIER)
    for rings in spec["ceiling"]:
        _flat(mesh, rings, DECK_UNDER - 0.04, SOFFIT, PLAIN, down=True)


def rail_elevator(mesh: Mesh, spec: dict) -> None:
    """A shaft through a platform with a shut door at either level: steel in the entrance, glass over the platform."""
    half = spec["size"] / 2
    for (dx, dz), y0, y1, rgb in ((spec["door"], 0.0, spec["under"], STEEL),
                                  (spec["door_up"], spec["floor"], spec["floor"] + spec["top"], GLASS)):
        # t comes out of the door
        f = _frame(mesh, (spec["x"], spec["z"]), (dz, -dx), "rail-elevator")
        f.box(-half, half, y0, y1, -half, half, rgb)
        front = half + FLAT
        panel(f, -0.62, 0.62, y0, y0 + 2.2, front, DARK)
        for s0, s1 in ((-0.54, -0.02), (0.02, 0.54)):
            panel(f, s0, s1, y0 + 0.03, y0 + 2.12, front + FLAT, WHITE)
        panel(f, -half, half, y0 + 2.28, y0 + 2.56, front, STRIPE)


BUILDERS: dict = {"rail_platform": rail_platform, "rail_columns": rail_columns, "rail_flight": rail_flight,
                  "rail_hall": rail_hall, "rail_elevator": rail_elevator}
