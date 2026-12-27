"""Tests of what the way to Ueno adds: the walking route's search and the fares of the longer line. Needs no downloads."""
import unittest

import shapely

from footpath import Footpath
from shinagawa_rail import fare


class Way(unittest.TestCase):
    def test_goes_round_a_wall_with_room_to_spare(self):
        wall = shapely.box(-1, -20, 1, 20)
        way = shapely.LineString(Footpath([wall], shapely.Polygon(), []).between((-10, 0), (10, 0)))
        self.assertEqual((way.coords[0], way.coords[-1]), ((-10, 0), (10, 0)))
        self.assertGreater(way.distance(wall), 0.5)
        self.assertLess(way.length, 56)

    def test_crosses_a_road_where_people_do(self):
        road, crossing = shapely.box(-5, -100, 5, 100), [-10.0, 15.0, 10.0, 15.0]
        way = shapely.LineString(Footpath([], road, [crossing]).between((-10, 0), (10, 0)))
        on_road = way.intersection(road)
        self.assertGreater(on_road.bounds[1], 12)
        self.assertLess(on_road.bounds[3], 18)

    def test_says_when_there_is_no_way(self):
        ring = shapely.Point(0, 0).buffer(20).difference(shapely.Point(0, 0).buffer(15))
        halves = [ring.intersection(shapely.box(-30, -30, 0, 30)), ring.intersection(shapely.box(0, -30, 30, 30))]
        with self.assertRaises(ValueError):
            Footpath([half.buffer(1) for half in halves], shapely.Polygon(), []).between((0, 0), (40, 0))


class Fare(unittest.TestCase):
    def test_rises_with_every_band_of_kilometres(self):
        self.assertEqual([fare(km) for km in (0, 0.8, 3, 3.1, 6, 6.8, 10, 10.4)], [0, 155, 155, 199, 199, 209, 209, 242])


if __name__ == "__main__":
    unittest.main()
