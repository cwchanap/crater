"""Tests of what is made up in the underground station: the stairs, the floor laid before them and the ticket gates.
Needs no downloads."""
import unittest

import numpy as np
import shapely

from station_exits import laid_floor, made_up
from station_floor import Floor, mesh
from station_gates import LENGTH, WIDTH, machines

# a hall that slopes up a little towards the east, 6 m down
HALL = Floor(shapely.box(0.0, 0.0, 20.0, 5.0), np.array((-6.0, 0.02, 0.0)))


class Stairs(unittest.TestCase):
    spec = {"foot": (5.0, 9.0), "heading": (0, 1), "width": 4.0, "name": ("出口", "Exit"),
            "floor": [(2.0, 4.0), (18.0, 4.0), (18.0, 9.0), (2.0, 9.0)]}

    def test_the_floor_that_is_laid_meets_the_one_it_borders_on(self):
        floor, = laid_floor(self.spec["floor"], [HALL])
        self.assertAlmostEqual(floor.shape.area, 16.0 * 4.0, places=3)
        np.testing.assert_allclose(floor.y([(3.0, 5.0), (17.0, 5.0)]), HALL.y([(3.0, 5.0), (17.0, 5.0)]), atol=1e-3)
        self.assertAlmostEqual(float(floor.y((10.0, 9.0))[0]), float(floor.y((10.0, 5.0))[0]), places=2)

    def test_floor_that_borders_on_none_is_told(self):
        with self.assertRaisesRegex(ValueError, "no floor beside"):
            laid_floor([(40.0, 0.0), (50.0, 0.0), (50.0, 5.0)], [HALL])

    def test_the_stair_climbs_from_that_floor_to_the_street(self):
        floors, exit_ = made_up(self.spec, [HALL])
        stair = floors[-1]
        self.assertAlmostEqual(float(stair.y(self.spec["foot"])[0]), exit_.low)
        self.assertAlmostEqual(float(stair.y((5.0, 9.0 + exit_.run))[0]), 0.0)
        self.assertTrue(stair.shape.contains(shapely.Point(exit_.at)))
        self.assertAlmostEqual(stair.shape.area, 4.0 * exit_.run)


class Gates(unittest.TestCase):
    def test_the_machines_leave_lanes_to_walk_through(self):
        found = machines(mesh([HALL]), (2.0, 2.5), (9.0, 2.5))
        at = np.array([m.at for m in found])
        self.assertGreaterEqual(np.diff(at[:, 0]).min() - WIDTH, 1.3)
        np.testing.assert_allclose((at[0, 0], at[-1, 0]), (2.0 + WIDTH / 2, 9.0 - WIDTH / 2))
        outline = shapely.union_all([shapely.LineString(side) for side in found[0].sides])
        np.testing.assert_allclose(np.ptp(np.reshape(outline.bounds, (2, 2)), axis=0), (WIDTH, LENGTH))

    def test_none_stands_off_the_floor(self):
        self.assertEqual(machines(mesh([HALL]), (30.0, 2.0), (35.0, 2.0)), [])


if __name__ == "__main__":
    unittest.main()
