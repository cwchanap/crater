"""The platforms: the map's outlines, cut back from the tracks to leave the train its room, and built out to meet its
doors along the whole of a train and to leave a way round every flight (docs/railway.md)."""
import numpy as np
import shapely

import railway_track as rt
from common import overture, polygons
from train_spec import CARS, CAR_LENGTH, GAP, WIDTH

# half a train, and m from a track's middle to the edge of the platform beside it
HALF, EDGE = CARS * CAR_LENGTH / 2, WIDTH / 2 + GAP
# m a platform reaches from its edge at least, past the ends of a train by ENDS, and round a flight of stairs
BAND, ENDS, ROUND = 2.8, 3.0, 1.2
# m kept clear on either side of the other lines' tracks
OTHERS = 1.75
# m between the points at which the track beside a platform is looked for, how far off its edge that may be, and how
# much the map may leave between them that is built out to the train
FOLLOW, FAR, LEFT = 2.0, 4.6, 1.2
# m the written outline may stray
TOLERANCE = 0.02


def outline(ref: str, z: float, at: tuple | None = None):
    """The map's platform of that ref that passes nearest to `z`: there is one at street level or above per station. A
    platform of another line is told by the point `at`, which is on it."""
    found = [row["geom"] for row in overture("infrastructure")
             if row.get("class") == "platform" and row["geom"].geom_type == "Polygon"
             and dict(row.get("source_tags") or []).get("ref") == ref
             and abs(row["geom"].centroid.y - z) < 150]
    if not found:
        raise ValueError(f"the map has no platform {ref} at z {z}")
    # other lines under or over the same station have platforms of the same number: ours is by the rails
    lines = [shapely.LineString(line) for line in rt.tracks().values()] if at is None else [shapely.Point(at)]
    return min(found, key=lambda g: min(g.distance(line) for line in lines))


def beside(base, east: bool, rails: list) -> np.ndarray:
    """The track along the east or west side of a platform that runs north and south, going south, as far as the platform
    reaches: of all `rails` there, what is nearest past its edge."""
    _, z0, _, z1 = base.bounds
    points = []
    for z in np.linspace(z0 + 0.5, z1 - 0.5, int((z1 - z0) / FOLLOW)):
        level = shapely.LineString([(base.bounds[0] - 9.0, z), (base.bounds[2] + 9.0, z)])
        edges = shapely.get_coordinates(level.intersection(base))[:, 0]
        middle, edge = edges.mean(), edges.max() if east else edges.min()
        across = [x for rail in rails for x in shapely.get_coordinates(level.intersection(rail))[:, 0]
                  if (x > middle) == east and abs(x - edge) < FAR]
        if across:
            points.append((min(across) if east else max(across), z))
    if len(points) < 2 or points[-1][1] - points[0][1] < 0.8 * (z1 - z0):
        raise ValueError(f"no track along the {'east' if east else 'west'} side of the platform at {base.centroid}")
    return rt.smooth(np.asarray(points))


def side_of(line: np.ndarray, s: float, ground) -> int:
    """1 if `ground` lies to the left of a train going along the line at `s`, -1 if to its right."""
    beside = ground.intersection(rt.band(line, s - 20, s + 20, -12.0, 12.0))
    middle = np.asarray(beside.centroid.coords[0])
    way = rt.at(line, s + 1) - rt.at(line, s - 1)
    return 1 if (middle - rt.at(line, s)) @ rt.left(way) > 0 else -1


def envelope(lines: list, window, margin: float = GAP):
    """The ground the trains sweep near `window`, `margin` wider than they are on either side."""
    parts = []
    for line in lines:
        ends = [rt.along(line, p) for p in shapely.get_coordinates(window.envelope)]
        parts.append(rt.swept(line, min(ends) - CAR_LENGTH, max(ends) + CAR_LENGTH, WIDTH + 2 * margin))
    return shapely.union_all(parts)


def along_train(line: np.ndarray, stop: float, side: int):
    """The ground a platform has at least where a whole train stops at `stop`."""
    return rt.band(line, stop - HALF - ENDS, stop + HALF + ENDS, side * GAP, side * (EDGE + BAND))


def up_to(base, line: np.ndarray, side: int):
    """What the map leaves between a platform and the track beside it, where that is little."""
    s = [rt.along(line, p) for p in shapely.get_coordinates(base)]
    return rt.band(line, min(s), max(s), side * GAP, side * (EDGE + BAND)).intersection(base.buffer(LEFT, join_style="mitre"))


def platform(base, added: list, lines: list, others: list, flights: list):
    """The platform over `base`. `added`: what is built on to it; `lines`: the tracks a train's room is cut out for;
    `others`: those kept clear of more roughly, as LineStrings; `flights`: the Flights and Elevators that come up in
    it."""
    # the map's holes are its own stairwells, which are not ours
    parts = [shapely.Polygon(base.exterior), *added]
    parts += [f.footprint.buffer(ROUND, join_style="mitre") for f in flights]
    whole = shapely.union_all(parts, grid_size=0.001)
    cut = envelope(lines, whole)
    cut = shapely.union_all([cut, *(line.buffer(OTHERS) for line in others if line.distance(whole) < OTHERS)])
    pieces = polygons(whole.difference(cut), 4.0)
    if not pieces:
        raise ValueError("nothing is left of a platform between its tracks")
    largest = max(pieces, key=lambda p: p.area)
    # without the spikes a cut leaves, which no one could walk on and triangles hate
    rounded = largest.buffer(-0.15, join_style="mitre").buffer(0.15, join_style="mitre").difference(cut)
    out = max(polygons(rounded, 4.0), key=lambda p: p.area)
    return shapely.set_precision(shapely.simplify(out, TOLERANCE), 0.001)


def markings(plan, lines: list) -> dict:
    """Along the edges of a platform: the pale coping, and the yellow line behind it."""
    cut = envelope(lines, plan)

    def strip(near: float, far: float) -> list:
        ring = cut.buffer(far, quad_segs=2).difference(cut.buffer(near, quad_segs=2))
        return polygons(shapely.simplify(ring.intersection(plan), TOLERANCE), 0.2)

    return {"edge": strip(0.0, 0.3), "line": strip(0.75, 0.87)}
