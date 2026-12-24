"""Tests of the lamps in the parks, and of the pedestrian signals on roads whose halves go by different lights. Needs
no downloads."""
import math
import unittest
from unittest import mock

import shapely

from crosswalks import StopLines
from scatter import lamps, ped_signals

NOTHING = shapely.Polygon()
# a walk line straight over two carriageways 10 m wide, 4 m or more apart
FROM, WIDTH = 5.0, 10.0
# the lights of either carriageway
EAST, WEST = [0, 23, 52], [26, 23, 52]


def signals(median: float, groups: list, paved: bool = False, lights: tuple = (0, 1), lanes: tuple = ()) -> list[tuple]:
    """(x, looks towards +x, group) of the posts by that road, from west to east; `paved`: they can stand on its
    median. `lights` are the groups of its halves."""
    ends = (FROM, FROM + WIDTH, FROM + WIDTH + median, FROM + 2 * WIDTH + median)
    road = shapely.box(ends[0], -60.0, ends[3], 60.0)
    if paved:
        road = road.difference(shapely.box(ends[1], -60.0, ends[2], 60.0))
    traffic = {"lanes": lanes, "groups": groups, "crossings": [0, ends[0], ends[1], lights[0], 0, ends[2], ends[3], lights[1]]}
    flat, shown, _ = ped_signals(NOTHING, NOTHING, road, traffic, [[0.0, 0.0, ends[3] + 5.0, 0.0]], [], [], [])
    return sorted((x, math.sin(yaw) > 0, group) for x, yaw, group in zip(flat[::3], flat[2::3], shown))


def park_lamps(paved) -> list[tuple]:
    """(x, z) of the lamps in a park with the ground `paved`, walked from west to east along z = 0."""
    park = shapely.box(0.0, -50.0, 200.0, 50.0)
    walk = shapely.LineString([(0.0, 0.0), (200.0, 0.0)])
    with mock.patch("scatter.overture", return_value=[]):  # no mapped lamps
        flat = lamps(NOTHING, [], NOTHING, park, paved, [walk])
    return list(zip(flat[::3], flat[1::3]))


def path(half: float):
    return shapely.box(-20.0, -half, 220.0, half)


class ParkLamps(unittest.TestCase):
    def assert_lit(self, found: list):
        """No stretch of the walk is far from a lamp."""
        self.assertLess(max(min(math.hypot(x - a, z) for a, z in found) for x in range(201)), 16.0)

    def test_at_the_edge_of_a_path_however_wide(self):
        for half in (1.2, 6.0):
            found = park_lamps(path(half))
            self.assertTrue(all(half < abs(z) <= half + 0.7 for _, z in found), found)
            self.assertEqual({z > 0 for _, z in found}, {True, False})
            self.assert_lit(found)

    def test_down_both_sides_of_a_wide_one(self):
        found = park_lamps(path(12.0))
        self.assertTrue(all(12.0 < abs(z) <= 12.7 for _, z in found), found)
        near, far = (sorted(x for x, z in found if z * side > 0) for side in (-1, 1))
        self.assertEqual(near, far)
        self.assertGreater(len(near), 4)

    def test_across_from_where_a_path_opens_out(self):
        found = park_lamps(shapely.union(path(6.0), shapely.box(-20.0, 0.0, 220.0, 40.0)))
        self.assertTrue(all(-6.7 <= z < -6.0 for _, z in found), found)
        self.assert_lit(found)

    def test_beside_the_walk_on_a_square(self):
        found = park_lamps(path(40.0))
        self.assertTrue(all(abs(z) == 1.6 for _, z in found), found)
        self.assert_lit(found)

    def test_none_beside_a_walk_on_no_path(self):
        self.assertEqual(park_lamps(shapely.box(-20.0, 20.0, 220.0, 30.0)), [])


class SplitCrossing(unittest.TestCase):
    def test_no_light_of_the_far_half_alone(self):
        # from either kerb, the only post in sight would be the one beyond the other half
        self.assertEqual(signals(4.0, [EAST, WEST]), [])

    def test_halves_alike_keep_their_posts(self):
        self.assertEqual([(east, group) for _, east, group in signals(4.0, [EAST, EAST])], [(True, 0), (False, 1)])

    def test_posts_on_the_median_speak_for_the_near_half(self):
        found = signals(6.0, [EAST, WEST], paved=True)
        self.assertEqual(sorted((east, group) for _, east, group in found), [(False, 0), (False, 1), (True, 0), (True, 1)])

    def test_an_unlit_half_with_cars_hides_the_light_beyond_but_a_small_street_does_not(self):
        lane = {"p": [10.0, -50.0, 10.0, 50.0], "next": []}
        # the one post left is read from beyond the lit half, and speaks for it
        self.assertEqual(len(signals(6.0, [EAST], paved=True, lights=(-1, 0), lanes=(lane,))), 1)
        self.assertEqual(len(signals(6.0, [EAST], paved=True, lights=(-1, 0))), 2)


class Behind(unittest.TestCase):
    def test_a_car_well_round_its_corner_gives_way_and_a_crosswalk_at_the_stop_line_is_held(self):
        lanes = [{"next": [1, 2], "group": 0}, {"next": [], "turn": 1}, {"next": [], "turn": -1}]
        ways = [shapely.LineString([(0, -30), (0, 0)]), shapely.LineString([(0, 0), (0, 12), (12, 12)]),
                shapely.LineString([(0, 0), (0, 5), (-5, 5)])]
        stops = StopLines(lanes, ways)
        self.assertEqual([g for g, _ in stops.behind(1, 7.0)], [0])
        self.assertEqual([g for g, _ in stops.behind(2, 4.0)], [0])
        self.assertEqual(stops.behind(2, 7.0), [])


if __name__ == "__main__":
    unittest.main()
