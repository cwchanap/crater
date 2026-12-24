"""How busy each walk is, for the crowd: by the signs and shop fronts beside it, and BUSY where that is wrong."""
import numpy as np
import shapely

from common import SHOP
from districts import BUSY

# m between the points of a walk that are looked at, and how far the signs and shop fronts around one count
STEP, REACH = 8.0, 30.0
# metres of shop front that count as much as one sign
FRONT = 6.0
# a street with nothing on it, and how much it takes for a street to be packed
QUIET, PACKED = 0.1, 48.0


def busy(walks: list, signs: list, edges: list[dict]) -> list[float]:
    """One number from 0 to 1 for each walk: the mean of the busier half of the way. A line can run on for hundreds of
    metres past the shops, and the street that has them should still be full."""
    sources = [(s["x"], s["z"], 1.0) for s in signs]
    sources += [(*(e["a"] + e["u"] * e["len"] / 2), e["len"] / FRONT) for e in edges if e["style"] == SHOP]
    sources = np.array(sources)
    lines = [shapely.LineString(np.reshape(w, (-1, 2))) for w in walks]
    counts = [max(round(line.length / STEP), 1) for line in lines]
    walk = np.repeat(np.arange(len(lines)), counts)
    along = np.concatenate([(np.arange(n) + 0.5) / n for n in counts])
    samples = shapely.line_interpolate_point(np.array(lines, dtype=object)[walk], along, normalized=True)
    near, source = shapely.STRtree(shapely.points(sources[:, :2])).query(samples, predicate="dwithin", distance=REACH)
    at = shapely.get_coordinates(samples)
    away = np.linalg.norm(at[near] - sources[source, :2], axis=1) / REACH
    around = np.bincount(near, sources[source, 2] * (1 - away**2), len(samples))
    value = QUIET + (1 - QUIET) * np.minimum(around / PACKED, 1.0)
    for (x0, z0, x1, z1), known in BUSY:
        value[(at[:, 0] >= x0) & (at[:, 0] <= x1) & (at[:, 1] >= z0) & (at[:, 1] <= z1)] = known
    halves = np.split(value, np.cumsum(counts)[:-1])
    return [round(float(np.sort(v)[len(v) // 2:].mean()), 2) for v in halves]
