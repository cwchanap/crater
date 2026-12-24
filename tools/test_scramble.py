"""Tests of the scramble crossings. Needs no downloads."""
import unittest

import numpy as np
import shapely

from scramble import DIAGONAL, SIDE, SPREAD, Scramble, _fit, walk_lines


class WalkLines(unittest.TestCase):
    def test_no_line_so_near_an_edge_that_its_people_walk_beside_the_paint(self):
        # one zebra of either width from west to east, over a road from x = 0 to 20
        road = shapely.box(0.0, -100.0, 20.0, 100.0)
        for width, sides, diagonals in ((SIDE, [(np.array((0.0, 0.0)), np.array((20.0, 0.0)))], []),
                                        (DIAGONAL, [], [(np.array((0.0, 0.0)), np.array((20.0, 0.0)))])):
            found = Scramble(sides, diagonals, shapely.box(-4.0, -9.0, 24.0, 9.0), road, road)
            lines = [shapely.LineString(np.reshape(w, (-1, 2))) for w in walk_lines([found], [], [], road)]
            middle = shapely.LineString([(10.0, -50.0), (10.0, 50.0)])
            offsets = sorted(line.intersection(middle).y for line in lines)
            # as far out as that allows, so that the crowd fills the zebra
            for found_at, wanted in zip((offsets[0], offsets[-1]), (-1, 1)):
                self.assertAlmostEqual(found_at, wanted * (width / 2 - SPREAD), delta=0.06)


class Fit(unittest.TestCase):
    def test_names_the_crossing_that_finds_no_kerb(self):
        with self.assertRaisesRegex(ValueError, r"\[0\.0, 0\.0\] to \[10\.0, 0\.0\]"):
            _fit((0.0, 0.0), (10.0, 0.0), SIDE, shapely.box(50.0, 50.0, 60.0, 60.0))


if __name__ == "__main__":
    unittest.main()
