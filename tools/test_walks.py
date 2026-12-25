"""Tests of how walk lines and crosswalks are tied together, and of rings cut on the tile grid. Needs no downloads."""
import unittest
from types import SimpleNamespace
from unittest import mock

import numpy as np
import shapely

import streets
import tiling
from area import BOUNDS, TILE
from crosswalks import StopLines
from kerbs import Area, _group_of_cars, inside
from walks import _join, _upstairs

ROAD = shapely.box(-8.0, -8.0, 8.0, 8.0)


def painted(*lines) -> list:
    """The ends of the crosswalks over `ROAD` that are mapped as `lines`."""
    with mock.patch.object(streets, "crossing_lines", return_value=[shapely.LineString(c) for c in lines]):
        found = streets.crosswalks([], ROAD, [])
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

    def test_a_crosswalk_goes_on_along_the_pavement_rather_than_a_stub(self):
        crosswalk, stub, pavement = ([(0, 0), (0, 10)], [(0, 10), (0, 12)], [(0, 10), (40, 10)])
        chains = _join([shapely.LineString(c) for c in (crosswalk, stub, pavement)], turners=1)
        self.assertEqual([shapely.LineString(c).length for c in chains], [50, 2])

    def test_two_crosswalks_share_the_pavement_they_both_lead_to(self):
        crosswalks, pavement = ([(0, 0), (0, 14)], [(40, 1), (40, 14)]), [(0, 14), (40, 14)]
        further = [(-40, 14), (0, 14)]
        chains = _join([shapely.LineString(c) for c in (*crosswalks, pavement, further)], turners=2)
        # and only they do, as far as it goes
        self.assertEqual([shapely.LineString(c).length for c in chains], [54, 53, 40])


class Upstairs(unittest.TestCase):
    def test_a_deck_with_a_step_in_it_is_one_stretch(self):
        way = {"geom": shapely.LineString([(0, 0), (60, 0), (100, 0)]),
               "level_rules": [{"value": v, "between": b} for v, b in ((1, [0.1, 0.4]), (2, [0.4, 0.6]), (0, [0.6, 0.8]),
                                                                       (1, [0.8, 1.0]))]}
        self.assertEqual(sorted(round(part.length) for part in _upstairs(way)), [20, 50])
        self.assertEqual(_upstairs({"geom": way["geom"], "level_rules": None}), [])


class Lights(unittest.TestCase):
    def test_a_crossing_has_none_where_the_cars_go_by_two(self):
        # two stop lines, each with a lane that runs on over the crossing
        ways = [shapely.LineString([(a, z), (b, z)]) for z in (0, 3) for a, b in ((-30, -20), (-20, 20))]
        lanes = [{"next": [1], "group": 0}, {"next": [], "turn": 0}, {"next": [3], "group": 1}, {"next": [], "turn": 0}]
        crossing = shapely.LineString([(0, -5), (0, 8)])
        for second, group in (([0, 20, 52], 0), ([26, 20, 52], -1)):
            network = SimpleNamespace(groups=[[0, 20, 52], second])
            self.assertEqual(_group_of_cars(network, StopLines(lanes, ways), shapely.STRtree(ways), crossing, 0), group)


class Grid(unittest.TestCase):
    def test_a_side_through_a_tiles_corner_gets_one_point_there(self):
        x, z = BOUNDS[0] + TILE, BOUNDS[1] + TILE
        ring = [[x - 30.0, z - 30.0], [x + 30.0, z + 30.0], [x + 30.0, z - 30.0]]
        self.assertEqual(tiling.crossed(ring), [ring[0], [x, z], ring[1], [x + 30.0, z], ring[2], [x, z - 30.0]])


class Empty(unittest.TestCase):
    def test_nothing_is_inside_an_empty_area(self):
        self.assertEqual(inside(np.array([(0.0, 0.0), (9.0, 0.0)]), Area(shapely.Polygon())), [])


if __name__ == "__main__":
    unittest.main()
