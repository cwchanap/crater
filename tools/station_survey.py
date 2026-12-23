"""The surveyed underground model in game coordinates, and the street surface above it."""
import numpy as np
import pyarrow.parquet as pq

from area import RAW
from common import project


def load() -> dict[str, list[np.ndarray]]:
    """kind -> rings, each (n, 3) of x, elevation, z. Rings run counter-clockwise seen from inside the room."""
    table = pq.read_table(RAW / "station.parquet")
    out: dict = {}
    columns = [table[name].to_pylist() for name in ("kind", "lat", "lon", "elevation")]
    for kind, lat, lon, elevation in zip(*columns):
        xz = project(np.column_stack((lon, lat)) / 1e7)
        out.setdefault(kind, []).append(np.column_stack((xz[:, 0], np.asarray(elevation) / 1e3, xz[:, 1])))
    return out


def normal(ring: np.ndarray) -> tuple[np.ndarray, float]:
    """Unit normal and area of a planar ring (Newell)."""
    p = ring - ring.mean(axis=0)
    n = np.cross(p, np.roll(p, -1, axis=0)).sum(axis=0) / 2
    area = float(np.linalg.norm(n))
    return n / (area or 1.0), area


class Street:
    """Elevation of the real street: a thin plate spline through the tops of the stairs that reach it.

    The game's street is flat, so heights underground are measured down from this surface.
    """

    def __init__(self, points: list[tuple[float, float, float]]):
        data = np.asarray(points, float)
        self.at = data[:, :2]
        n = len(data)
        system = np.zeros((n + 3, n + 3))
        system[:n, :n] = self._kernel(self.at)
        system[:n, n] = system[n, :n] = 1.0
        system[:n, n + 1:] = self.at
        system[n + 1:, :n] = self.at.T
        self.weights = np.linalg.solve(system, np.r_[data[:, 2], 0.0, 0.0, 0.0])

    def _kernel(self, xz: np.ndarray) -> np.ndarray:
        r = np.linalg.norm(xz[:, None] - self.at[None], axis=2)
        return r * r * np.log(np.maximum(r, 1e-9))

    def __call__(self, xz) -> np.ndarray:
        xz = np.atleast_2d(np.asarray(xz, float))
        n = len(self.at)
        return self._kernel(xz) @ self.weights[:n] + self.weights[n] + xz @ self.weights[n + 1:]

    def lower(self, ring: np.ndarray) -> np.ndarray:
        """A survey ring (x, elevation, z) as game (x, y, z), y measured from the street."""
        out = ring.copy()
        out[:, 1] -= self(ring[:, [0, 2]])
        return out
