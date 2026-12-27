"""The rows of ticket gates below ground, where the passages meet JR's ticketed area: they stand open."""
from dataclasses import dataclass

import numpy as np

from station_floor import Sheet

# m: a machine, and the least from one to the next, so that a walker fits through with room to spare
WIDTH, LENGTH, PITCH = 0.22, 1.4, 1.6


@dataclass
class Machine:
    at: np.ndarray  # plan point of its middle
    along: np.ndarray  # unit vector along the row

    @property
    def sides(self) -> list[tuple]:
        """Its outline, as plan segments."""
        u, v = self.along * WIDTH / 2, np.array((-self.along[1], self.along[0])) * LENGTH / 2
        ring = [self.at + p for p in (-u - v, u - v, u + v, -u + v)]
        return list(zip(ring, ring[1:] + ring[:1]))


def machines(sheet: Sheet, a: tuple, b: tuple) -> list[Machine]:
    """The machines of a row across the opening from `a` to `b` that stand on this sheet, one at either end."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    length = float(np.linalg.norm(b - a))
    along = (b - a) / length
    count = max(int((length - WIDTH) // PITCH), 1)
    found = [Machine(a + along * s, along) for s in np.linspace(WIDTH / 2, length - WIDTH / 2, count + 1)]
    return [m for m in found if sheet.height(*m.at) is not None]
