"""Shibuya's station of the Ginza Line, over the street (docs/railway.md): the viaduct from Mark City over the tracks of JR and
Meiji-dori, on it the platform under a white roof whose ribs are shaped like an M, the halls with the gates under it, and
the ramp between the buildings beyond, over one more street and down to the tunnel.

metro.py plans the platform, its stairs and its gates. As there, `s` is m along the track from the middle of the station and
`t` m to the right of it. What lies open to the sky is of the city's `building`, and what the lamps light of the `metro`.
"""
from dataclasses import dataclass
from itertools import pairwise

import numpy as np
import shapely

import metro
import metro_mesh
from common import polygons
from metro_mesh import BALLAST, BEDDING, COPING, CREAM, DARK, GLOW, GREY, PLAIN, PROUD, STEEL, TILES, WALL, WHITE, Model
from metro_stairs import BODY, PASSED, SIDE, Stair

UNDERSIDE, PORTAL = metro.UNDERSIDE, metro.PORTAL
# the mouth in Mark City's wall that the trains come out of, by the (s, t) of its two sides, and to where the deck goes in there
MARK_CITY, WEST = ((-209.7, -1.9), (-209.82, 5.5)), -222.0
# from where to where the roof goes, and half its width; where the deck ends that the eastern hall is under; and up to where
# the ramp stands on pillars, as thick as that from the rails down
ROOFED, HALF, DECK_END = 56.0, 9.2, 74.5
LIFTED, SLAB = 122.0, 1.0
# the roof's section, an M: how far across from the middle to the side (0 to 1), and m over the street. Below the first height
# after the side's foot it is open between the ribs
PROFILE = ((1.0, 12.9), (1.0, 15.4), (0.965, 16.4), (0.87, 17.5), (0.72, 18.3), (0.54, 18.6), (0.36, 18.35), (0.2, 17.75), (0.07, 17.25),
           (0.0, 17.1))
# m from one rib to the next, half as wide as one is, and how far it stands out inward and outward
RIBS, RIB, INWARD, OUTWARD = 4.4, 0.17, 0.34, 0.26
# m over the street to the underside of the gables, clear of the trains
GABLE = 16.1
# m from the middle of a track to the parapet beside it on the viaduct and on the ramp, how thick that is, and how high over the
# rails, or over the street where they are under it
OPEN, NARROW, THICK, PARAPET = 2.5, 2.3, 0.3, 1.1
# m along the track between two points of what follows it
STEP = 4.0
# m from the side of the stairs to the walls of their well through the deck, clear of their rails
WELL = 0.08
# the pillars: how far along the track they stand, how far they are from its middle line, and half their size
PILLARS = ((-166.0, 4.0), (-104.5, 4.5), (-58.0, 8.0), (-38.5, 8.6), (-21.0, 8.6), (-3.0, 8.0), (16.0, 8.0), (45.0, 8.0),
           (92.0, 3.0), (113.0, 3.0))
PILLAR = 0.55
# a back lane of the map that ran through the old station, by its (s, t) from bend to bend
LANE, LANE_HALF = ((3.6, 22.7), (-24.6, 23.6), (-24.6, 3.0), (-24.8, -29.8), (-24.9, -32.1), (13.0, -32.8)), 2.8
# m over the street to the lintel of the gates, and to the top of the board over it
LINTEL, FASCIA = 3.4, 4.9
# m between two bars of the glass walls, half as wide as one is, and m over the street to those across
BARS, BAR, ACROSS = 1.75, 0.045, ((0.0, 0.3), (3.4, 3.52), (6.9, 7.02), (10.3, UNDERSIDE))
# m over the platform to the beam its signs hang from, and over the street to the top of the frame at the foot of its stairs
BEAM, FRAME = 2.95, 4.2
CONCRETE, SILVER, DECKING = (190, 188, 182), (206, 211, 217), (150, 150, 146)
# what the daylight from the street makes a light grey
SOFFIT = (176, 190, 212)


@dataclass(frozen=True)
class Viaduct:
    station: metro.Station

    def rail(self, s: float) -> float:
        return float(self.station.line.heights("east", self.station.at(s)[None])[0])

    def middle(self, s: float) -> float:
        return self.station.apart(s) / 2

    def under(self, s: float) -> float:
        """The height of its underside."""
        return min(UNDERSIDE, self.rail(s) - SLAB) if s > DECK_END else UNDERSIDE

    def marks(self, s0: float, s1: float, step: float = STEP) -> list[float]:
        return np.linspace(s0, s1, max(round((s1 - s0) / step), 1) + 1).tolist()

    def across(self, s: float, v: float, y: float) -> tuple:
        """A point under the roof, by how far it is from the middle to the side (-1 to 1)."""
        x, z = self.station.at(s, self.middle(s) + v * HALF)
        return float(x), y, float(z)

    def band(self, s0: float, s1: float, wide: float):
        """The ground under both tracks and as far beside them."""
        return self.station.band(s0, s1, -wide, lambda s: self.station.apart(s) + wide)

    @property
    def roofed(self):
        return self.station.band(-ROOFED, ROOFED, lambda s: self.middle(s) - HALF, lambda s: self.middle(s) + HALF)

    def hall(self, hall: metro.Hall, more: float = 0.0):
        return self.station.band(hall.s0 - more, hall.s1 + more, hall.t0 - more, hall.t1 + more)

    @property
    def halls(self) -> list:
        return [self.hall(hall) for hall in self.station.stop.halls]

    @property
    def deck(self):
        """All that is over the street and as high as the station's underside."""
        return shapely.union_all([self.band(WEST, -ROOFED, OPEN + THICK), self.roofed, self.band(ROOFED, DECK_END, OPEN + THICK),
                                  self.hall(self.station.stop.halls[1])])

    @property
    def pillars(self) -> list:
        """Each as (its plan, its height)."""
        out = []
        for s, away in PILLARS:
            u = self.station.way(s) * PILLAR
            v = np.array((-u[1], u[0]))
            for k in (-1, 1):
                at = self.station.at(s, self.middle(s) + k * away)
                out.append((shapely.Polygon([at - u - v, at + u - v, at + u + v, at - u + v]), self.under(s)))
        return out

    @property
    def wells(self):
        """Where the deck is open for the stairs."""
        return shapely.union_all([stair.rect(stair.run - stair.open, stair.run, WELL) for stair in self.station.floors[0].down])

    @property
    def trench(self) -> float:
        """Where on the ramp the bed of the rails comes to lie under the street."""
        s = np.arange(DECK_END, PORTAL, 0.5)
        return float(s[np.argmax([self.rail(v) - BEDDING < 0.1 for v in s])])


# ---- what takes room in the street

def street(station: metro.Station) -> dict:
    """What of it the streets are told (metro_street.py): what one walks round, and where the ground is open."""
    of = Viaduct(station)
    solids = list(of.pillars)
    for hall, row in zip(station.stop.halls, station.rows):
        room = of.hall(hall)
        door = shapely.LineString([row.a, row.b]).buffer(3 * metro.WALLS, cap_style="flat")
        solids += [(part, UNDERSIDE) for part in polygons(room.buffer(0.12, join_style="mitre").difference(room.buffer(-0.12)).difference(door))]
        *machines, window = metro.machines(row.a, row.b)
        solids += [(box, metro_mesh.PARAPET) for box in machines] + [(window, LINTEL)]
    for stair in station.floors[0].down:
        # as far up as they are closed below: beyond, one walks under them
        half, climb = stair.width / 2, stair.rise / stair.run
        for s0, s1 in pairwise(np.linspace(0.0, stair.closed, 4)):
            top = climb * s1 + metro_mesh.PARAPET
            solids += [(stair.strip(s0, s1, *sorted((k * half, k * (half + SIDE)))), top) for k in (-1, 1)]
        solids += [(stair.rect(s0, s1), climb * s0) for s0, s1 in pairwise(np.linspace(stair.headroom_from, stair.closed, 4))]
        solids += [(post, FRAME) for post in _posts(stair)]
    for s0, s1 in pairwise(of.marks(LIFTED, PORTAL, 10.0)):
        solids.append((of.band(s0, s1, NARROW + THICK), max(of.rail(s0), 0.0) + PARAPET))
    trench = of.band(of.trench, PORTAL, NARROW + THICK / 2)
    # the map has a building of six storeys each for the two ends of the old station, and JR's reaches a little under the viaduct
    replaced = shapely.union_all([station.band(-58.5, 23.0, -4.0, 24.3), station.band(34.0, 59.5, -3.4, 21.5),
                                  station.band(-72.0, -55.0, 2.0, lambda s: station.apart(s) + OPEN + THICK + 0.6)])
    gates = [shapely.LineString([row.a, row.b]).buffer(5.0, cap_style="flat") for row in station.rows]
    rooms = shapely.union_all(of.halls)
    lane = shapely.LineString([station.at(*at) for at in LANE]).buffer(LANE_HALF, join_style="mitre")
    under = shapely.union_all([station.band(-ROOFED - 1.0, DECK_END + 1.0, -5.0, 24.0), station.band(DECK_END, LIFTED, -5.0, 13.0), lane])
    lamps = [station.at(s, of.middle(s) + k * 5.0) for s in np.arange(-54.0, ROOFED, 9.0) for k in (-1, 1)]
    lamps += [station.at(s, of.middle(s)) for s in (*np.arange(-200.0, -60.0, 14.0), *np.arange(80.0, LIFTED, 9.0))]
    return {"at": station.at(0.0), "solids": solids, "holes": shapely.union(rooms, trench), "replaces": replaced, "closed": lane,
            "clear": shapely.union_all([of.band(WEST, PORTAL + 2.0, 4.0), of.deck.buffer(1.0), rooms.buffer(1.5), *gates]),
            "paved": under.difference(rooms), "lamps": lamps}


# ---- the model

def build(model: Model) -> None:
    of = Viaduct(model.station)
    _tracks(model, of)
    _deck(model, of)
    for side in (-1, 1):
        _parapets(model, of, side)
    _roof(model, of)
    _platform(model, of)
    _ramp(model, of)
    _mark_city(model, of)
    model.day = True
    for plan, high in of.pillars:
        model.box(plan.exterior.coords[:-1], 0.0, high, PLAIN, CONCRETE)
    model.day = False
    for hall, row, stair in zip(model.station.stop.halls, model.station.rows, model.station.floors[0].down):
        _hall(model, of, hall, row)
        _flight(model, of, stair)


def _tracks(model: Model, of: Viaduct) -> None:
    """Both, and their bed from the parapets to the platform, to the stairs that come up beyond its end, or to the middle between
    them."""
    line, (a, b) = of.station.line, of.station.half
    b = max(b, *(model.st(x, z)[0] for x, z in of.wells.convex_hull.exterior.coords))
    for track in ("east", "west"):
        for s0, s1, outer in ((WEST, -ROOFED, OPEN), (-ROOFED, ROOFED, NARROW), (ROOFED, DECK_END, OPEN), (DECK_END, PORTAL, NARROW)):
            model.day = s0 != -ROOFED
            # each a little into the next, and both over one another in the middle, so that no light comes through
            for section in metro_mesh.sections(model, line.tracks[track], lambda points, track=track: line.heights(track, points), s0, s1 + 0.1):
                s = model.st(*section.middle)[0]
                sides = -outer - 0.05, line.edge if -a < s < b else of.middle(s) + 0.5
                section.strip(model, *(sides if track == "east" else (-sides[1], -sides[0])), -BEDDING, PLAIN, BALLAST, light=0.5)
                section.rails(model)
    model.day = False


def _deck(model: Model, of: Viaduct) -> None:
    """Its underside with the lamps in it, and its top: over the part of the eastern hall that is not under the tracks, and right
    under their bed, where it would else show through the joints of that."""
    model.day = True
    rooms = shapely.union_all(of.halls)
    panels = shapely.union_all([
        shapely.LineString([of.station.at(s - 0.7, of.middle(s) + k * 5.0),
                            of.station.at(s + 0.7, of.middle(s) + k * 5.0)]).buffer(0.2, cap_style="flat")
        for s in np.arange(-54.0, DECK_END - 2.0, 4.5) for k in (-1, 1)])
    for model.day, area in ((True, of.deck.difference(rooms)), (False, of.deck.intersection(rooms))):
        for part in (of.station.band(s0, s1, -30.0, 40.0) for s0, s1 in pairwise(of.marks(WEST, DECK_END, 20.0))):
            under = area.intersection(part).difference(of.wells)
            model.flat(under.difference(panels), UNDERSIDE, PLAIN, SOFFIT if model.day else WHITE, down=True, light=1.3)
            model.flat(under.intersection(panels), UNDERSIDE, GLOW, WHITE, down=True)
    model.day = True
    beside = of.hall(of.station.stop.halls[1]).difference(shapely.union(of.band(ROOFED - 1, DECK_END + 1, OPEN), of.roofed))
    model.flat(beside, UNDERSIDE + 0.4, PLAIN, DECKING)
    at, apart = of.station.at, of.station.apart
    for s0, s1 in pairwise(of.marks(WEST + 1.0, PORTAL, 5.0)):
        a, b, c, d = at(s0, -NARROW), at(s1, -NARROW), at(s1, apart(s1) + NARROW), at(s0, apart(s0) + NARROW)
        y0, y1 = (of.rail(s) - BEDDING - 0.1 for s in (s0, s1))
        bed = shapely.Polygon((a, b, c, d))
        if bed.intersects(of.wells):
            # it is all but level there
            model.flat(bed.difference(of.wells), min(y0, y1), PLAIN, BALLAST, light=0.5)
            continue
        model.face([(p[0], y, p[1]) for p, y in ((a, y0), (b, y1), (c, y1), (d, y0))], (a[0], 50.0, a[1]), PLAIN, BALLAST, light=0.5)
    model.day = False


def _wall(model: Model, of: Viaduct, s0: float, s1: float, t, low, high, k: int, kind: int, rgb, light: float = 1.0) -> None:
    """An upright face along the tracks at `t`, that looks to the right of them (`k` 1) or to the left. `t`, `low` and `high`
    are functions of `s`."""
    at = of.station.at
    middle = (s0 + s1) / 2
    model.wall(at(s0, t(s0)), at(s1, t(s1)), (low(s0), low(s1)), (high(s0), high(s1)), at(middle, t(middle) + k * 60), kind, rgb, light=light)


def _parapet(model: Model, of: Viaduct, marks: list, side: int, wide: float, low, rgb) -> None:
    """The wall beside the tracks from their bed up, with its coping, seen from outside from `low` up."""
    apart = of.station.apart
    inner = (lambda s: apart(s) + wide) if side > 0 else (lambda s: -wide)
    outer = (lambda s: apart(s) + wide + THICK) if side > 0 else (lambda s: -wide - THICK)
    top = lambda s: max(of.rail(s), 0.0) + PARAPET  # noqa: E731
    for s0, s1 in pairwise(marks):
        _wall(model, of, s0, s1, inner, lambda s: of.rail(s) - BEDDING - 0.05, top, -side, PLAIN, rgb)
        _wall(model, of, s0, s1, outer, low, top, side, PLAIN, rgb)
        at = of.station.at
        a, b, c, d = at(s0, inner(s0)), at(s1, inner(s1)), at(s1, outer(s1)), at(s0, outer(s0))
        model.face([(p[0], y, p[1]) for p, y in ((a, top(s0)), (b, top(s1)), (c, top(s1)), (d, top(s0)))],
                   (a[0], top(s0) + 50, a[1]), PLAIN, COPING)


def _parapets(model: Model, of: Viaduct, side: int) -> None:
    """Of the viaduct on either side of the roof."""
    model.day = True
    apart = of.station.apart
    for ends in ((WEST, -ROOFED), (ROOFED, DECK_END)):
        _parapet(model, of, of.marks(*ends), side, OPEN, lambda s: UNDERSIDE, CONCRETE)
    # where the deck is as wide as the roof, its ends beside those
    for s, k in ((-ROOFED, -1), (ROOFED, 1)):
        ends = sorted((of.middle(s) + side * HALF, apart(s) + OPEN + THICK if side > 0 else -OPEN - THICK))
        metro_mesh.end_wall(model, s, *ends, UNDERSIDE, PROFILE[0][1], s + k * 9, PLAIN, WHITE)
        inside = sorted((of.middle(s) + side * HALF, apart(s) + OPEN if side > 0 else -OPEN))
        metro_mesh.end_wall(model, s, *inside, of.rail(s) - BEDDING, PROFILE[0][1], 0.0, PLAIN, WHITE)
    model.day = False


# ---- under the roof

def _profile() -> list[tuple[float, float]]:
    """From one side of the roof to the other: (across, y)."""
    return [(-v, y) for v, y in PROFILE] + [(v, y) for v, y in PROFILE[-2::-1]]


def _shifted(points: list, by: float) -> list[tuple[float, float]]:
    """The section moved outward by so many m."""
    flat = np.array([(v * HALF, y) for v, y in points])
    way = np.diff(flat, axis=0)
    normal = np.column_stack((-way[:, 1], way[:, 0])) / np.linalg.norm(way, axis=1)[:, None]
    corner = np.vstack((normal[:1], normal[:-1] + normal[1:], normal[-1:]))
    corner /= (np.linalg.norm(corner, axis=1) ** 2 / 2)[:, None] ** np.array([0, *[1] * (len(flat) - 2), 0])[:, None]
    out = flat + corner * by
    return [(float(x / HALF), float(y)) for x, y in out]


def _roof(model: Model, of: Viaduct) -> None:
    points = _profile()
    inner, outer = _shifted(points, -INWARD), _shifted(points, OUTWARD)
    ribs = of.marks(-ROOFED + RIB, ROOFED - RIB, RIBS)
    core = lambda s: of.across(s, 0.0, 13.0)  # noqa: E731

    def quad(s0: float, s1: float, line: list, i: int, toward, rgb, light: float = 1.0) -> None:
        (v0, y0), (v1, y1) = line[i], line[i + 1]
        model.face([of.across(s0, v0, y0), of.across(s1, v0, y0), of.across(s1, v1, y1), of.across(s0, v1, y1)], toward, PLAIN, rgb, light=light)

    for s in ribs:
        for i in range(len(points) - 1):
            sky = np.asarray(of.across(s, *points[i])) * 2 - np.asarray(of.across(s, *inner[i])) + (0, 0.01, 0)
            for model.day, line, toward in ((False, inner, np.asarray(of.across(s, *inner[i])) * 2 - np.asarray(of.across(s, *points[i]))),
                                            (True, outer, sky)):
                quad(s - RIB, s + RIB, line, i, toward, WHITE, 1.35)
                for k in (-1, 1):
                    side = [of.across(s + k * RIB, *p) for p in (points[i], points[i + 1], line[i + 1], line[i])]
                    model.face(side, of.across(s + k * 40, 0.0, 15.0), PLAIN, WHITE, light=1.0)
    last = len(points) - 2
    for s0, s1 in pairwise(ribs):
        for i in range(1, last):
            under = np.asarray(of.across((s0 + s1) / 2, *inner[i]))
            over = np.asarray(of.across((s0 + s1) / 2, *outer[i]))
            model.day = False
            quad(s0 + RIB, s1 - RIB, points, i, under * 2 - over, (232, 236, 240), 1.4)
            model.day = True
            quad(s0 + RIB, s1 - RIB, points, i, over * 2 - under, SILVER)
        # two lines of lamps over each track
        model.day = False
        for v in (-0.72, -0.36, 0.36, 0.72):
            y = float(np.interp(abs(v), *zip(*sorted(PROFILE[1:]))))
            ends = [of.across(s, v + dv, y - 0.06) for s, dv in ((s0 + RIB, -0.012), (s1 - RIB, -0.012), (s1 - RIB, 0.012), (s0 + RIB, 0.012))]
            model.face(ends, core((s0 + s1) / 2), GLOW, WHITE)
        _side(model, of, s0, s1)
    _gables(model, of, points)
    model.day = False


def _side(model: Model, of: Viaduct, s0: float, s1: float) -> None:
    """The girder along the edge of the deck between two ribs, with a band in the colour of the line, and the bars over it."""
    foot, sill = PROFILE[0][1], PROFILE[1][1]
    for k in (-1, 1):
        t = lambda s, k=k: of.middle(s) + k * HALF  # noqa: E731
        inside = lambda s, k=k: of.middle(s) + k * (HALF - 0.4)  # noqa: E731
        model.day = True
        _wall(model, of, s0 - RIB, s1 + RIB, t, lambda s: UNDERSIDE, lambda s: foot, k, PLAIN, WHITE)
        _wall(model, of, s0 - RIB, s1 + RIB, lambda s: t(s) + k * 0.03, lambda s: UNDERSIDE + 0.35, lambda s: UNDERSIDE + 0.6, k, GLOW,
              of.station.line.rgb)
        for y in (13.9, sill):
            for face, way in ((0.0, 1), (-0.08, -1)):
                _wall(model, of, s0, s1, lambda s: t(s) + k * face, lambda s: y - 0.05, lambda s: y + 0.03, k * way, PLAIN, STEEL)
        model.day = False
        _wall(model, of, s0 - RIB, s1 + RIB, inside, lambda s: of.rail(s) - BEDDING, lambda s: foot, -k, PLAIN, GREY, 0.9)
        a, b = sorted((k * HALF, k * (HALF - 0.4)))
        model.flat(of.station.band(s0 - RIB, s1 + RIB, lambda s: of.middle(s) + a, lambda s: of.middle(s) + b), foot, PLAIN, COPING)
        # beside the track
        a, b = sorted((k * (HALF - 0.4), k * (of.middle((s0 + s1) / 2) + NARROW - 0.05)))
        model.flat(of.station.band(s0 - RIB, s1 + RIB, lambda s: of.middle(s) + a, lambda s: of.middle(s) + b), of.rail(0.0) - BEDDING - 0.01, PLAIN,
                   DECKING, light=0.6)


def _gables(model: Model, of: Viaduct, points: list) -> None:
    """Both ends of the roof, open below for the trains."""
    for s, k in ((-ROOFED, -1), (ROOFED, 1)):
        for (v0, y0), (v1, y1) in pairwise(points):
            if max(y0, y1) <= GABLE or v0 == v1:
                continue
            ring = [of.across(s, v0, GABLE), of.across(s, v1, GABLE), of.across(s, v1, max(y1, GABLE)), of.across(s, v0, max(y0, GABLE))]
            for model.day, toward in ((True, s + k * 40), (False, s - k * 40)):
                model.face(ring, of.across(toward, 0.0, 17.0), PLAIN, WHITE, light=1.0)


def _platform(model: Model, of: Viaduct) -> None:
    """The platform, with a beam over the middle of it that the signs hang from."""
    station = of.station
    floor = station.floors[0]
    level = floor.level
    metro_mesh.paving(model, floor, floor.plan)
    model.day = False
    a, b = station.half
    for near, k in ((floor.near, 1), (floor.far, -1)):
        for s0, s1 in pairwise(of.marks(-a, b)):
            _wall(model, of, s0, s1, near, lambda s: of.rail(s) - BEDDING, lambda s: level, -k, PLAIN, DARK, 0.6)
    stairs = shapely.union_all([stair.rect(0.0, stair.run + 1.0, SIDE) for stair in floor.down])
    for s, k in ((-a, -1), (b, 1)):
        for part in shapely.get_parts(shapely.LineString([station.at(s, floor.near(s)), station.at(s, floor.far(s))]).difference(stairs)):
            p, q = (np.asarray(c) for c in part.coords)
            model.wall(p, q, of.rail(s) - BEDDING, level, station.at(s + k * 9, of.middle(s)), PLAIN, GREY)
        # a fence at either end
        rail = [station.at(s, t) for t in (floor.near(s) + 0.1, floor.far(s) - 0.1)]
        for part in shapely.get_parts(shapely.LineString(rail).difference(stairs)):
            p, q = (np.asarray(c) for c in part.coords)
            for y0, y1 in ((0.12, 0.2), (0.55, 0.6), (1.04, 1.12)):
                model.box(shapely.LineString([p, q]).buffer(0.03, cap_style="flat").exterior.coords[:-1], level + y0, level + y1, PLAIN, STEEL,
                          bottom=True)
            for u in np.linspace(0.03, part.length - 0.03, max(round(part.length / 1.2), 1) + 1):
                post = part.interpolate(u).buffer(0.035, quad_segs=1)
                model.box(post.exterior.coords[:-1], level, level + 1.12, PLAIN, STEEL)
    beam = station.band(-a + 2.0, b - 2.0, lambda s: of.middle(s) - 0.16, lambda s: of.middle(s) + 0.16)
    y = level + BEAM
    model.flat(beam, y, PLAIN, WHITE, down=True)
    model.flat(beam, y + 0.26, PLAIN, WHITE)
    for s0, s1 in pairwise(of.marks(-a + 2.0, b - 2.0)):
        for k in (-1, 1):
            _wall(model, of, s0, s1, lambda s: of.middle(s) + k * 0.16, lambda s: y, lambda s: y + 0.26, k, PLAIN, WHITE)
            _wall(model, of, s0, s1, lambda s: of.middle(s) + k * 0.165, lambda s: y + 0.08, lambda s: y + 0.16, k, GLOW, WHITE)
    for s in of.marks(-a + 3.0, b - 3.0, 2 * RIBS):
        rod = shapely.Point(station.at(s, of.middle(s))).buffer(0.03, quad_segs=1)
        model.box(rod.exterior.coords[:-1], y + 0.26, PROFILE[-1][1], PLAIN, STEEL)
    for stair in floor.down:
        metro_mesh.parapet(model, stair)


# ---- beyond it

def _ramp(model: Model, of: Viaduct) -> None:
    """Down between the buildings, on pillars, on the ground and then in a trench, into the tunnel."""
    station = of.station
    model.day = True
    for side in (-1, 1):
        _parapet(model, of, of.marks(DECK_END, LIFTED), side, NARROW, of.under, CONCRETE)
        _parapet(model, of, of.marks(LIFTED, PORTAL), side, NARROW, lambda s: 0.0, CONCRETE)
    wide = NARROW + THICK
    for s0, s1 in pairwise(of.marks(DECK_END, LIFTED)):
        a, b, c, d = (station.at(s, t) for s, t in ((s0, -wide), (s1, -wide), (s1, station.apart(s1) + wide), (s0, station.apart(s0) + wide)))
        model.face([(p[0], of.under(s), p[1]) for p, s in ((a, s0), (b, s1), (c, s1), (d, s0))], (a[0], -50.0, a[1]), PLAIN, SOFFIT)
    metro_mesh.end_wall(model, LIFTED, -wide, station.apart(LIFTED) + wide, 0.0, of.under(LIFTED), 0.0, PLAIN, CONCRETE)
    apart, rail = station.apart(PORTAL), of.rail(PORTAL)
    roof = rail + metro.ROOF
    sides = (-NARROW, -metro.TUBE, apart + metro.TUBE, apart + NARROW)
    for t0, t1 in (sides[:2], sides[2:]):
        metro_mesh.end_wall(model, PORTAL, t0, t1, rail - BEDDING, roof, 0.0, PLAIN, CONCRETE)
    metro_mesh.end_wall(model, PORTAL, sides[0], sides[3], roof, PARAPET, 0.0, PLAIN, CONCRETE)
    metro_mesh.end_wall(model, PORTAL + THICK, sides[0] - THICK, sides[3] + THICK, 0.0, PARAPET, PORTAL + 9, PLAIN, CONCRETE)
    model.flat(station.band(PORTAL, PORTAL + THICK, sides[0] - THICK, sides[3] + THICK), PARAPET, PLAIN, COPING)
    for k, t in ((-1, sides[0] - THICK), (1, sides[3] + THICK)):
        _wall(model, of, PORTAL, PORTAL + THICK, lambda s: t, lambda s: 0.0, lambda s: PARAPET, k, PLAIN, CONCRETE)
    model.day = False


def _mark_city(model: Model, of: Viaduct) -> None:
    """The dark mouth in the wall that the trains come out of, in a frame."""
    (s0, t0), (s1, t1) = MARK_CITY
    at = of.station.at
    a, b = at(s0, t0), at(s1, t1)
    out = np.array(((b - a)[1], -(b - a)[0])) / np.linalg.norm(b - a)
    out = out if out @ of.station.way(s0) > 0 else -out
    low, high = of.rail(s0) - BEDDING, 16.3
    # clear of what stands out from the wall
    model.wall(a + out * 0.6, b + out * 0.6, low, high, a + out * 40, PLAIN, (12, 12, 14), light=0.3)
    u = (b - a) / np.linalg.norm(b - a)
    model.day = True
    for p, q, y0, y1 in ((a - u * 0.5, a, low, high + 0.7), (b, b + u * 0.5, low, high + 0.7), (a, b, high, high + 0.7)):
        model.box([p - out * 0.5, q - out * 0.5, q + out * 1.2, p + out * 1.2], y0, y1, PLAIN, SILVER, bottom=y0 == high)
    model.day = False


# ---- on the ground

def _hall(model: Model, of: Viaduct, hall: metro.Hall, row: metro.Row) -> None:
    """A hall of glass, of which only the bars are drawn, round its gates and the foot of the stairs."""
    station = of.station
    room = of.hall(hall)
    model.flat(room, PROUD, TILES, (206, 202, 192))
    corners = [(hall.s0, hall.t0), (hall.s1, hall.t0), (hall.s1, hall.t1), (hall.s0, hall.t1)]
    door = shapely.LineString([row.a, row.b]).buffer(0.3)
    for (s0, t0), (s1, t1) in zip(corners, corners[1:] + corners[:1]):
        count = max(round(max(abs(s1 - s0), abs(t1 - t0)) / BARS), 1)
        points = [station.at(s, t) for s, t in zip(np.linspace(s0, s1, count + 1), np.linspace(t0, t1, count + 1))]
        if s0 == s1 and s0 > ROOFED:
            _back(model, of, hall, station.at(s0, t0), station.at(s1, t1))
            continue
        model.day = True
        for p, q in pairwise(points):
            u = (q - p) / np.linalg.norm(q - p)
            v = np.array((-u[1], u[0]))
            low = LINTEL if door.contains(shapely.Point(p)) else 0.0
            model.box([p + u * a + v * b for a, b in ((-BAR, -0.09), (BAR, -0.09), (BAR, 0.09), (-BAR, 0.09))], low, UNDERSIDE, PLAIN, WHITE)
            for y0, y1 in ACROSS:
                piece = shapely.LineString([p, q])
                for part in shapely.get_parts(piece.difference(door) if y0 < LINTEL else piece):
                    if part.length > 0.05:
                        model.box(part.buffer(0.07, cap_style="flat").exterior.coords[:-1], y0, y1, PLAIN, WHITE, bottom=y0 > 0)
        model.day = False
    metro_mesh.gates(model, row, 0.0, LINTEL)
    # the board over them, with the station's name on it
    u = (row.b - row.a) / np.linalg.norm(row.b - row.a)
    model.day = True
    ring = [end + row.out * y for end, y in ((row.a - u * 0.3, -0.12), (row.b + u * 0.3, -0.12), (row.b + u * 0.3, metro.WALLS),
                                             (row.a - u * 0.3, metro.WALLS))]
    model.box(ring, LINTEL - 0.1, FASCIA, PLAIN, WHITE, bottom=True)
    a, b = (end + row.out * (metro.WALLS + 0.02) for end in (row.a - u * 0.3, row.b + u * 0.3))
    model.wall(a, b, LINTEL, LINTEL + 0.16, a + row.out * 40, GLOW, station.line.rgb)
    for end, k in ((row.a, -1), (row.b, 1)):
        p, q = end + u * k * 0.3, end + u * k * 0.02
        model.box([p - row.out * 0.12, q - row.out * 0.12, q + row.out * metro.WALLS, p + row.out * metro.WALLS], 0.0, LINTEL - 0.1, PLAIN, WHITE)
    model.day = False


def _back(model: Model, of: Viaduct, hall: metro.Hall, a: np.ndarray, b: np.ndarray) -> None:
    """The wall behind which the ramp is."""
    inside, outside = of.station.at(hall.s0, 4.0), of.station.at(hall.s1 + 40, 4.0)
    points = np.linspace(a, b, 5)
    for p, q in pairwise(points):
        model.wall(p, q, 0.0, UNDERSIDE, inside, WALL, CREAM, u=float(np.linalg.norm(p - a)))
    model.day = True
    model.wall(a, b, 0.0, UNDERSIDE + 0.4, outside, PLAIN, CONCRETE)
    model.day = False


def _posts(stair: Stair) -> list:
    """The two of the frame over its foot."""
    return [shapely.Point(stair.at(-0.25, k * (stair.width / 2 + 0.2))).buffer(0.09, quad_segs=2) for k in (-1, 1)]


def _flight(model: Model, of: Viaduct, stair: Stair) -> None:
    """The stairs up from the street, through the deck: steps between two rails, seen from all round, and below their lowest
    ones a wall on either side and behind."""
    half, run, closed = stair.width / 2, stair.run, stair.closed
    metro_mesh.steps(model, stair)
    climb = lambda s: stair.rise * s / run  # noqa: E731
    corners = [(stair.at(s, t), climb(s) - BODY) for s in (closed, run) for t in (-half, half)]
    model.face([(p[0], y, p[1]) for p, y in (corners[0], corners[1], corners[3], corners[2])],
               (corners[2][0][0], 0.0, corners[2][0][1]), PLAIN, WHITE, light=0.9)
    model.wall(stair.at(closed, -half - 0.06), stair.at(closed, half + 0.06), 0.0, PASSED - BODY, stair.at(run), PLAIN, WHITE)
    for k in (-1, 1):
        for s0, s1 in pairwise([0.0, *np.linspace(closed, run, 5)]):
            low = (climb(s0) - BODY, climb(s1) - BODY) if s0 else 0.0
            for t, side in ((half, -k), (half + 0.06, k)):
                a, b = stair.at(s0, k * t), stair.at(s1, k * t)
                toward = stair.at((s0 + s1) / 2, k * t + side * 9)
                model.wall(a, b, low, (climb(s0) + 0.3, climb(s1) + 0.3), toward, PLAIN, WHITE, light=1.1)
                for y in (0.62, 0.98):
                    model.wall(a, b, (climb(s0) + y, climb(s1) + y), (climb(s0) + y + 0.06, climb(s1) + y + 0.06), toward, PLAIN, STEEL)
            a, b, c, d = (stair.at(s, k * t) for s, t in ((s0, half), (s1, half), (s1, half + 0.06), (s0, half + 0.06)))
            for rise, rgb in ((0.3, WHITE), (1.04, STEEL)):
                model.face([(p[0], climb(s) + rise, p[1]) for p, s in ((a, s0), (b, s1), (c, s1), (d, s0))], (a[0], 99.0, a[1]), PLAIN, rgb)
        for s in np.arange(0.1, run, 1.45):
            post = stair.at(s, k * (half + 0.03))
            model.box(shapely.Point(post).buffer(0.035, quad_segs=1).exterior.coords[:-1], climb(s) + 0.2, climb(s) + 1.0, PLAIN, STEEL)
    # its well through the deck, up to the top of the parapet round it
    s0, side, top = run - stair.open, half + WELL, stair.high + PARAPET
    for k in (-1, 1):
        model.wall(stair.at(s0, k * side), stair.at(run, k * side), UNDERSIDE, top, stair.at((s0 + run) / 2), PLAIN, WHITE)
    model.wall(stair.at(s0, -side), stair.at(s0, side), UNDERSIDE, top, stair.at(run), PLAIN, WHITE)
    model.wall(stair.at(run, -side), stair.at(run, side), UNDERSIDE, stair.high - BODY, stair.at(0), PLAIN, WHITE)
    if not of.station.floors[0].plan.contains(stair.opening):
        # between the tracks beyond the platform it is seen from outside too
        wide, bed = half + 0.2, of.rail(of.station.half[1]) - BEDDING - 0.3
        for k in (-1, 1):
            model.wall(stair.at(s0, k * wide), stair.at(run, k * wide), bed, stair.high, stair.at(run, k * 9), PLAIN, GREY)
            model.flat(stair.strip(s0, run, *sorted((k * half, k * wide))), stair.high, PLAIN, COPING)
        model.wall(stair.at(s0 - 0.05, -wide), stair.at(s0 - 0.05, wide), bed, stair.high + PARAPET, stair.at(s0 - 9), PLAIN, WHITE)
    # a frame over its foot, that the signs hang on
    for post in _posts(stair):
        model.box(post.exterior.coords[:-1], 0.0, FRAME, PLAIN, STEEL)
    bar = shapely.LineString([stair.at(-0.25, -half - 0.2), stair.at(-0.25, half + 0.2)]).buffer(0.08, cap_style="flat")
    model.box(bar.exterior.coords[:-1], FRAME - 0.12, FRAME, PLAIN, STEEL, bottom=True)
