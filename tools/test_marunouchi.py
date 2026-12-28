"""Tests of how the Marunouchi Line is laid out under the streets, what of it comes up in them, and the ways to it from
Shinjuku's passages. Needs no downloads."""
import json
import unittest

import numpy as np
import shapely

import metro_street
from metro_stairs import Stair
from station_walls import Opening, Piece


class Doors(unittest.TestCase):
    """A gate 4 m wide in a wall along x, in a passage 6 m down."""

    gate = Opening(((2.0, 0.0), (6.0, 0.0)), -6.0)

    @staticmethod
    def wall(z: float = 0.0) -> list:
        return [(0.0, -6.0, z), (10.0, -6.0, z), (10.0, -2.0, z), (0.0, -2.0, z)]

    @staticmethod
    def area(faces: list) -> float:
        total = 0.0
        for face in faces:
            p = np.asarray(face)
            total += np.linalg.norm(sum(np.cross(p[i] - p[0], p[i + 1] - p[0]) for i in range(1, len(p) - 1))) / 2
        return total

    def test_a_door_is_cut_out_of_the_wall_it_stands_in(self):
        left = self.gate.cut(self.wall())
        self.assertAlmostEqual(self.area(left), 10 * 4 - 4 * Opening.HEIGHT, places=1)

    def test_what_is_left_faces_the_way_the_wall_did(self):
        whole = np.asarray(self.wall())
        front = np.cross(whole[1] - whole[0], whole[2] - whole[0])
        for face in self.gate.cut(self.wall()):
            p = np.asarray(face)
            self.assertGreater(np.cross(p[1] - p[0], p[2] - p[0]) @ front, 0)

    def test_a_wall_further_off_stays_whole(self):
        wall = self.wall(1.0)
        self.assertEqual(self.gate.cut(wall), [wall])

    def test_one_walks_through_at_its_own_level_only(self):
        def piece(x: float, y: float):
            return Piece(np.array((x, 0.0)), np.array((x + 0.4, 0.0)), np.array((0.0, 1.0)), y)

        self.assertTrue(self.gate.takes(piece(3.0, -6.0)))
        self.assertFalse(self.gate.takes(piece(7.0, -6.0)))
        self.assertFalse(self.gate.takes(piece(3.0, -2.0)))


class Stairs(unittest.TestCase):
    def test_the_way_in_is_no_wider_than_the_steps(self):
        """What is wider leaves a slit between them and the wall."""
        stair = Stair((3.0, 4.0), (0.6, 0.8), 3.0, -12.0, -6.0, -9.0)
        self.assertAlmostEqual(stair.edge(stair.run).length, stair.width)
        self.assertAlmostEqual(stair.edge(0).distance(shapely.Point(stair.foot)), 0)


class Street(unittest.TestCase):
    """What street.json says, which every builder of the streets goes by."""

    whole = shapely.box(-1e5, -1e5, 1e5, 1e5)
    plan = metro_street.plan(whole)

    def test_every_way_down_is_open_and_nothing_solid_stands_over_it(self):
        self.assertEqual(len(self.plan), len(json.loads(metro_street.STREET.read_text())))
        holes = metro_street.holes(self.whole)
        # but for Yotsuya's hall, whose gates stand on a floor of its own
        for found in (m for m in self.plan if m.replaces is None):
            self.assertTrue(holes.intersects(found.clear))
            for solid, height in found.solids:
                self.assertGreater(height, 1.0)
                self.assertLess(solid.intersection(holes).area, 0.1)

    def test_the_ground_before_them_is_kept_free(self):
        for found in self.plan:
            self.assertTrue(found.clear.buffer(0.5).contains(shapely.Point(found.x, found.z)))

    def test_only_what_stands_in_the_window_is_built(self):
        first = self.plan[0]
        here = metro_street.plan(shapely.box(first.x - 1, first.z - 1, first.x + 1, first.z + 1))
        self.assertEqual([(m.x, m.z) for m in here], [(first.x, first.z)])
        self.assertEqual(metro_street.lamps(shapely.box(0, 0, 0.1, 0.1)), [])

    def test_trees_and_lamps_in_the_way_are_left_out(self):
        clear = shapely.box(0, 0, 10, 10)
        self.assertEqual(metro_street.scattered([5, 5, 1, 20, 5, 2], clear), [20, 5, 2])


if __name__ == "__main__":
    unittest.main()
