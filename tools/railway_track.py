"""The Yamanote Line's two tracks, OpenStreetMap's: one polyline each across the whole map, the way its trains go, and
smoothed, so that a long straight car runs well on it. And where a car stands on such a line: its bogies are on it.

A line is an (n, 2) array of (x, z); `s` is metres along it.
"""
from functools import lru_cache

import numpy as np
import shapely

from common import bounds_box, lines, overture
from train_spec import BOGIE, CAR_LENGTH, WIDTH

# the two tracks by their name in Overture, and how far (m) they go beyond the map, so that a train starts out of sight
NAMED, BEYOND = "Yamanote Line", 150.0
# the map draws a curve as a few long sides: this smooths their corners (m, the sigma of a Gaussian along the line),
# and a point this often holds the curve
SMOOTHING, SAMPLE = 12.0, 1.0
# m the written line may stray from the smoothed one
TOLERANCE = 0.02
# a car is put down every so many metres to find what a whole train sweeps
SWEEP = 0.5


def lengths(line: np.ndarray) -> np.ndarray:
    """Metres along the line at each of its points."""
    return np.concatenate(([0.0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))))


def at(line: np.ndarray, s) -> np.ndarray:
    """The point(s) `s` metres along the line; straight on beyond its ends."""
    s = np.asarray(s, float)
    total = lengths(line)
    out = np.stack([np.interp(s, total, line[:, k]) for k in (0, 1)], axis=-1)
    for end, inner, over in ((0, 1, np.minimum(s, 0.0)), (-1, -2, np.maximum(s - total[-1], 0.0))):
        way = line[end] - line[inner]
        way = way / np.linalg.norm(way) * (1.0 if end == -1 else -1.0)
        out = out + over[..., None] * way
    return out


def along(line: np.ndarray, p) -> float:
    """Metres along the line at the point nearest to `p`."""
    return float(shapely.LineString(line).project(shapely.Point(p)))


def pose(line: np.ndarray, s: float) -> tuple[np.ndarray, np.ndarray]:
    """(middle, unit way ahead) of a car whose middle is at `s`: it lies on the chord between its two bogies."""
    back, front = at(line, s - BOGIE), at(line, s + BOGIE)
    way = front - back
    return (back + front) / 2, way / np.linalg.norm(way)


def left(way: np.ndarray) -> np.ndarray:
    """To the left of someone going `way`, with x east and z south."""
    return np.array((way[1], -way[0]))


def car(line: np.ndarray, s: float, width: float = WIDTH, length: float = CAR_LENGTH):
    """The plan of a car whose middle is at `s`."""
    middle, way = pose(line, s)
    ahead, side = way * length / 2, left(way) * width / 2
    return shapely.Polygon([middle + ahead + side, middle + ahead - side, middle - ahead - side, middle - ahead + side])


def swept(line: np.ndarray, s0: float, s1: float, width: float = WIDTH):
    """The ground that a train's cars cover as they pass from the middle of a car at `s0` to one at `s1`."""
    steps = [car(line, s, width) for s in np.arange(s0, s1 + SWEEP, SWEEP)]
    # successive cars overlap: the union of each pair closes the slivers between them
    joined = [a.union(b).convex_hull for a, b in zip(steps, steps[1:])]
    return shapely.union_all(joined, grid_size=0.001)


def band(line: np.ndarray, s0: float, s1: float, near: float, far: float):
    """The strip beside the line from `s0` to `s1`, from `near` to `far` metres to its left (negative: its right)."""
    s = np.linspace(s0, s1, max(int((s1 - s0) / 2), 1) + 1)
    points = at(line, s)
    ways = at(line, s + 0.5) - at(line, s - 0.5)
    ways /= np.linalg.norm(ways, axis=1)[:, None]
    sides = np.column_stack((ways[:, 1], -ways[:, 0]))
    ring = np.concatenate((points + sides * near, (points + sides * far)[::-1]))
    return shapely.make_valid(shapely.Polygon(ring))


def smooth(line: np.ndarray, sigma: float = SMOOTHING) -> np.ndarray:
    """The line with its corners rounded: points every SAMPLE metres, averaged with a Gaussian along it. It goes on
    straight beyond its ends while that is done, so those stay put."""
    total = lengths(line)[-1]
    s = np.arange(0.0, total + SAMPLE, SAMPLE).clip(max=total)
    reach = int(3 * sigma / SAMPLE)
    pad = np.arange(1, reach + 1) * SAMPLE
    points = at(line, np.concatenate((-pad[::-1], s, total + pad)))
    kernel = np.exp(-0.5 * (np.arange(-reach, reach + 1) * SAMPLE / sigma) ** 2)
    kernel /= kernel.sum()
    out = np.column_stack([np.convolve(points[:, k], kernel, "valid") for k in (0, 1)])
    return np.asarray(shapely.simplify(shapely.LineString(out), TOLERANCE).coords)


def joined(pieces: list) -> list[np.ndarray]:
    """The pieces of some tracks, one polyline for each track: a piece goes on where another ends, whichever way it was
    mapped."""
    merged = shapely.line_merge(shapely.MultiLineString(pieces))
    return [np.asarray(part.coords) for part in shapely.get_parts(merged)]


def directed(line: np.ndarray, southbound: bool) -> np.ndarray:
    """The line the way a train goes that leaves it on the side of the map given."""
    return line if (line[-1, 1] > line[0, 1]) == southbound else line[::-1]


@lru_cache(maxsize=None)
def tracks() -> dict:
    """The inner loop, which goes south through the city, and the outer loop, which goes north. Trains keep left."""
    box = bounds_box(BEYOND)
    found = []
    for row in overture("segment"):
        if row["subtype"] == "rail" and dict((row.get("names") or {}).get("common") or []).get("en") == NAMED:
            found += lines(row["geom"].intersection(box))
    if len(found) < 2:
        raise ValueError(f"{len(found)} pieces of the {NAMED} in the data, two tracks expected")
    loops = joined(found)
    if len(loops) != 2:
        raise ValueError(f"{len(loops)} tracks of the {NAMED}, not two")
    one, other = sorted(loops, key=lambda p: float(p[:, 0].mean()), reverse=True)
    # keeping left, the track that goes south is the eastern one
    return {"inner": smooth(directed(one, southbound=True)), "outer": smooth(directed(other, southbound=False))}


def is_ours(row: dict) -> bool:
    """Is this segment of the map one of the two tracks, which are drawn from tracks() instead?"""
    return row["subtype"] == "rail" and dict((row.get("names") or {}).get("common") or []).get("en") == NAMED
