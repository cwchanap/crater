"""Tests of how the lines under the streets are laid out, what of them comes up there, the ways to the Marunouchi Line from
Shinjuku's passages, and the stripes along the trains. Needs no downloads."""
import json
import unittest

import numpy as np
import shapely

import metro_street
import prepare
import train
from meshes import linear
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


class Trains(unittest.TestCase):
    def test_a_stripe_keeps_its_height_over_windows_and_doorways(self):
        for line, look in train.LOOKS.items():
            faces = self.stripes(train._car(look, True)) + self.stripes(train._door(look)) if look.bands else []
            for low, high in {(face[:, 1].min(), face[:, 1].max()) for face in faces}:
                with self.subTest(line=line, low=round(low, 2), high=round(high, 2)):
                    self.assertTrue(any(a - 1e-9 <= low and high <= b + 1e-9 for a, b in look.bands))

    def test_a_stripe_over_all_the_openings_goes_along_the_whole_car(self):
        sides = self.stripes(train._car(train.LOOKS["G"], False))
        self.assertAlmostEqual(sum(np.ptp(face[:, 2]) for face in sides), 2 * train.BODY)

    @staticmethod
    def stripes(model) -> list:
        """The faces of a car or of a door that are in the colour of the stripes along its sides."""
        mesh = model.meshes["paint"]
        first = np.cumsum([0, *mesh.sizes[:-1]])
        faces = zip(np.split(np.array(mesh.pos), first[1:]), np.array(mesh.col)[first])
        return [face for face, colour in faces if np.ptp(face[:, 0]) < 1e-9 and np.allclose(colour, linear(model.look.stripe))]


class Street(unittest.TestCase):
    """What each line's street.json says, which every builder of the streets goes by."""

    whole = shapely.box(-1e5, -1e5, 1e5, 1e5)
    plan = metro_street.plan(whole)

    def test_every_way_down_is_open_and_nothing_solid_stands_over_it(self):
        self.assertEqual(len(self.plan), sum(len(json.loads(street.read_text())) for street in metro_street.STREETS))
        holes = metro_street.holes(self.whole)
        # but for the halls of Yotsuya and Shibuya, whose gates stand on a floor of their own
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

    def test_a_road_of_the_map_is_closed_only_where_shibuyas_station_stands(self):
        self.assertGreater(metro_street.closed(self.whole).area, 100)
        self.assertTrue(metro_street.closed(shapely.box(800, -1e5, 1e5, 1e5)).is_empty)

    def test_trees_and_lamps_in_the_way_are_left_out(self):
        clear = shapely.box(0, 0, 10, 10)
        self.assertEqual(metro_street.scattered([5, 5, 1, 20, 5, 2], clear), [20, 5, 2])

    def test_the_western_city_has_it_as_solid_as_it_is_drawn(self):
        solids = [solid for found in self.plan for solid in found.solids]
        there = [shapely.Polygon(np.reshape(ring, (-1, 2))) for _, *ring in prepare.collision_rows(solids, [], [])]
        tree = shapely.STRtree(there)
        for geom, height in solids:
            with self.subTest(at=[round(v) for v in geom.centroid.coords[0]], height=height):
                self.assertLess(min((geom.hausdorff_distance(there[k]) for k in tree.query(geom)), default=np.inf), 0.08)

    def test_a_house_has_no_more_corners_there_than_it_needs(self):
        house = shapely.Polygon([(0, 0), (10, 0.2), (20, 0), (20, 10), (0, 10)])
        [[height, *ring]] = prepare.collision_rows([(house, 9.0)], [], [])
        self.assertEqual((height, len(ring) // 2), (9.0, 4))


if __name__ == "__main__":
    unittest.main()
