"""Tests of what the way to Ueno adds: the walking route's search, the seam with Tokyo Station and the fares of the
longer line. Needs no downloads."""
import json
import unittest

import numpy as np
import shapely

from area import ROOT
from footpath import Footpath
from railway import fare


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

    def test_keeps_to_a_small_street_rather_than_cut_behind_the_houses(self):
        street = shapely.LineString([(-30, 0), (0, 0), (0, 30)]).buffer(2, join_style="mitre")
        way = shapely.LineString(Footpath([], street, [], [street]).between((-30, 0), (0, 30)))
        self.assertLess(way.difference(street.buffer(0.5)).length, 1)

    def test_goes_along_a_street_that_runs_in_a_circle_not_across_what_lies_in_it(self):
        street = shapely.Point(0, 0).buffer(21).difference(shapely.Point(0, 0).buffer(19))
        way = shapely.LineString(Footpath([], street, [], [street]).between((-20, 0), (20, 0)))
        self.assertLess(way.difference(street.buffer(0.5)).length, 1)

    def test_says_when_there_is_no_way(self):
        ring = shapely.Point(0, 0).buffer(20).difference(shapely.Point(0, 0).buffer(15))
        halves = [ring.intersection(shapely.box(-30, -30, 0, 30)), ring.intersection(shapely.box(0, -30, 30, 30))]
        with self.assertRaises(ValueError):
            Footpath([half.buffer(1) for half in halves], shapely.Polygon(), []).between((0, 0), (40, 0))


def guide(path):
    return json.loads((ROOT / "data" / path).read_bytes())


class Guide(unittest.TestCase):
    def test_nothing_stands_on_the_yellow_line(self):
        ueno = guide("ueno/ueno.json")
        way = shapely.LineString(np.reshape(ueno["district"]["route"]["points"], (-1, 2)))
        for kind in ("tree", "lamp"):
            spots = shapely.points(np.reshape(ueno[kind], (-1, 3))[:, :2])
            self.assertGreater(shapely.distance(spots, way).min(), 1, kind)

    def test_leaves_the_boards_of_the_railway_to_the_line(self):
        ueno, line = ({tuple(b) for b in guide(path)["boards"]} for path in ("ueno/ueno.json", "shinagawa/line.json"))
        self.assertFalse(ueno & line)


class Seam(unittest.TestCase):
    def test_no_building_stands_in_both_tiles(self):
        def solids(path):
            rings = guide(path)["polygons"]
            return shapely.union_all([shapely.Polygon(np.reshape(ring[1:], (-1, 2))).buffer(0) for ring in rings])

        self.assertLess(solids("ueno/ueno.json").intersection(solids("tokyo/tile.json")).area, 1)


class Fare(unittest.TestCase):
    def test_rises_with_every_band_of_kilometres(self):
        self.assertEqual([fare(km) for km in (0, 0.8, 3, 3.1, 6, 6.8, 10, 10.4)], [0, 155, 155, 199, 199, 209, 209, 242])


if __name__ == "__main__":
    unittest.main()
