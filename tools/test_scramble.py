"""Tests of the scramble crossings. Needs no downloads."""
import unittest

import numpy as np
import shapely

from scramble import CYCLE, DIAGONAL, SIDE, SPREAD, Scramble, _fit, corners, stop_lines, walk_lines
from traffic import AMBER, Junction, _one_direction, _scramble_groups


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


class OneDirection(unittest.TestCase):
    """A scramble whose cars all come along x, or all along z."""
    ROAD = shapely.box(-8.0, -8.0, 8.0, 8.0)
    SIDES = [(np.array(a, float), np.array(b, float)) for a, b in (((-8, -8), (-8, 8)), ((-8, 8), (8, 8)))]

    def test_only_the_direction_with_cars_has_lights_and_the_time_of_both(self):
        for used in (0, 1):
            groups, junction = _scramble_groups(10.0), Junction([], (0, 1))
            lanes = [{"pts": [(-40.0, 0.0), (-20.0, 0.0)], "next": [1], "group": used}, {"pts": [], "next": [], "turn": 0}]
            lit = _one_direction((0, 1, 2, np.array((1.0, 0.0))), lanes, groups, [junction])
            self.assertEqual((lit[used], lit[1 - used], lit[2], junction.groups), (used, None, 2, (used, used)))
            # its amber goes out when the walkers' does
            self.assertEqual(groups[used], [10.0, groups[2][1] - AMBER, CYCLE])
            found = Scramble(self.SIDES, [], self.ROAD, self.ROAD, self.ROAD)
            self.assertEqual([g for *_, g in corners([found], [(*lit[:2], lit[3])])], [used, used])
            self.assertEqual(len(stop_lines([(found, lit)], lanes)), 1)

    def test_two_directions_stay_as_they_are(self):
        groups, lit = _scramble_groups(10.0), (0, 1, 2, np.array((1.0, 0.0)))
        self.assertEqual(_one_direction(lit, [{"group": 0}, {"group": 1}], groups, []), lit)
        self.assertEqual(groups, _scramble_groups(10.0))


class Fit(unittest.TestCase):
    def test_names_the_crossing_that_finds_no_kerb(self):
        with self.assertRaisesRegex(ValueError, r"\[0\.0, 0\.0\] to \[10\.0, 0\.0\]"):
            _fit((0.0, 0.0), (10.0, 0.0), SIDE, shapely.box(50.0, 50.0, 60.0, 60.0))


if __name__ == "__main__":
    unittest.main()
