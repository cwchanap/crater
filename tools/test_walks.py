"""Tests of how walk lines and crosswalks are tied together. Needs no downloads."""
import unittest
from types import SimpleNamespace
from unittest import mock

import numpy as np
import shapely

import streets
from kerbs import Area, inside
from walks import _join

ROAD = shapely.box(-8.0, -8.0, 8.0, 8.0)


def painted(*lines) -> list:
    """The ends of the crosswalks over `ROAD` that are mapped as `lines`."""
    with mock.patch.object(streets, "crossing_lines", return_value=[shapely.LineString(c) for c in lines]):
        found = streets.crosswalks([], ROAD)
    return sorted([tuple(np.round(p, 1).tolist()) for p in (c.coords[0], c.coords[-1])] for c in found)


class Crosswalks(unittest.TestCase):
    def test_halves_that_meet_stay_as_they_are(self):
        self.assertEqual(painted([(-9, 0), (0, 0)], [(0.2, 0), (9, 0)]), [[(-9, 0), (0, 0)], [(0.2, 0), (9, 0)]])

    def test_two_that_meet_at_an_angle_go_on_to_the_kerb(self):
        (a, b), (c, d) = painted([(-9, 0), (0, 0)], [(0, 0.2), (0, 9)])
        self.assertEqual([a, d], [(-9, 0), (0, 9)])
        self.assertGreaterEqual(b[0], 8.0)
        self.assertLessEqual(c[1], -8.0)


class Zebra(unittest.TestCase):
    def test_every_crossing_is_painted_over_its_whole_length(self):
        road = SimpleNamespace(line=shapely.LineString([(-40, 0), (40, 0)]), half=5.0, cls="primary")
        for x in (0.0, 3.0, 6.0, 12.0):
            walk = shapely.LineString([(-x, -5), (x, 5)])
            stripes = [shapely.Polygon(q) for q in streets._zebra(walk, [road], shapely.STRtree([road.line]))]
            self.assertGreaterEqual(len(stripes), int((walk.length - 1.0) / 0.95))
            # and there is a gap between any two of them
            for a, b in zip(stripes, stripes[1:]):
                self.assertGreater(a.distance(b), 0.1)


class Join(unittest.TestCase):
    def test_ends_on_either_side_of_a_cell_are_joined(self):
        for gap, chains in ((0.02, 1), (0.6, 2)):
            halves = [shapely.LineString([(0, 0), (10.49, 0)]), shapely.LineString([(10.49 + gap, 0), (20, 0)])]
            self.assertEqual(len(_join(halves)), chains)


class Empty(unittest.TestCase):
    def test_nothing_is_inside_an_empty_area(self):
        self.assertEqual(inside(np.array([(0.0, 0.0), (9.0, 0.0)]), Area(shapely.Polygon())), [])


if __name__ == "__main__":
    unittest.main()
