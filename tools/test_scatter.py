"""Tests of the pedestrian signals on roads whose halves go by different lights. Needs no downloads."""
import math
import unittest

import shapely

from crosswalks import StopLines
from scatter import ped_signals

NOTHING = shapely.Polygon()
# a walk line straight over two carriageways 10 m wide, 4 m or more apart
FROM, WIDTH = 5.0, 10.0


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


class SplitCrossing(unittest.TestCase):
    def test_no_light_of_the_far_half_alone(self):
        # from either kerb, the only post in sight would be the one beyond the other half
        self.assertEqual(signals(4.0, [[0, 0], [0, 1]]), [])

    def test_halves_alike_keep_their_posts(self):
        self.assertEqual([(east, group) for _, east, group in signals(4.0, [[0, 0], [0, 0]])], [(True, 0), (False, 1)])

    def test_posts_on_the_median_speak_for_the_near_half(self):
        found = signals(6.0, [[0, 0], [0, 1]], paved=True)
        self.assertEqual(sorted((east, group) for _, east, group in found), [(False, 0), (False, 1), (True, 0), (True, 1)])

    def test_an_unlit_half_with_cars_hides_the_light_beyond_but_a_small_street_does_not(self):
        lane = {"p": [10.0, -50.0, 10.0, 50.0], "next": []}
        # the one post left is read from beyond the lit half, and speaks for it
        self.assertEqual(len(signals(6.0, [[0, 0]], paved=True, lights=(-1, 0), lanes=(lane,))), 1)
        self.assertEqual(len(signals(6.0, [[0, 0]], paved=True, lights=(-1, 0))), 2)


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
