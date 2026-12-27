"""Tests of how JR's concourses are planned: bays, lanes, walls and the solid ground between them. Needs no downloads."""
import unittest

import numpy as np
import shapely

import monuments_shinjuku as jr
from common import rings
from districts.shinjuku import CONCOURSE, JR_GATES, JR_PLATFORMS, JR_STAIRS
from railway_flights import Flight

X, Z = CONCOURSE[0] + 100.0, CONCOURSE[1] + 100.0


def box(x0: float, z0: float, x1: float, z1: float):
    """A rectangle in metres from a point inside the concourse's bounds."""
    return shapely.box(X + x0, Z + z0, X + x1, Z + z1)


class Bays(unittest.TestCase):
    def test_bays_keep_clear_of_corners_and_of_each_other(self):
        for length in (2.5, 4.0, 11.0, 37.3):
            found = jr.bays(length)
            self.assertGreaterEqual(found[0][0], jr.CORNER - 0.01)
            self.assertLessEqual(found[-1][1], length - jr.CORNER + 0.01)
            self.assertTrue(all(a < b for a, b in found))
            self.assertTrue(all(p[1] < q[0] for p, q in zip(found, found[1:])))

    def test_a_short_wall_has_none(self):
        self.assertEqual(jr.bays(1.5), [])


class Gates(unittest.TestCase):
    def test_every_lane_of_every_row_lets_the_walker_through(self):
        for name, _, a, b, _ in JR_GATES:
            machines, middles, office = jr.lanes(a, b)
            clear = np.diff(machines) - jr.MACHINE
            self.assertGreaterEqual(clear.min(), 1.3, name)
            self.assertEqual(len(middles), len(machines) - 1, name)
            self.assertLessEqual(machines[-1] + jr.MACHINE / 2, office[0] + 0.01, name)

    def test_a_walk_line_is_led_through_the_middle_of_a_lane(self):
        row = ("", "", (0.0, 0.0), (10.0, 0.0), (0.0, 1.0))
        line = np.reshape(jr.through_gates([(3.0, -5.0), (3.0, 5.0)], [row]), (-1, 2))
        middles = jr.lanes(row[2], row[3])[1]
        self.assertEqual(len(line), 4)
        for x, _ in line[1:3]:
            self.assertLess(min(abs(x - m) for m in middles), 0.01)
        self.assertLess(line[1][1], line[2][1])


class Walls(unittest.TestCase):
    def test_every_face_looks_out_of_its_block(self):
        block = box(0, 0, 12, 8)
        nowhere = shapely.Polygon()
        pieces = jr.wall_pieces([block], box(12, 0, 20, 8), nowhere, nowhere)
        self.assertEqual(sum(p["hall"] for p in pieces), 3)  # the east face and the ends of those next to it
        for p in pieces:
            a, b = np.array(p["a"]), np.array(p["b"])
            u = (b - a) / np.linalg.norm(b - a)
            out = (a + b) / 2 + np.array((-u[1], u[0])) * 0.1
            self.assertFalse(block.contains(shapely.Point(out)), p)

    def test_a_yard_inside_a_block_has_its_walls_too(self):
        yard = box(4, 3, 8, 6)
        nowhere = shapely.Polygon()
        pieces = jr.wall_pieces([box(0, 0, 12, 8).difference(yard)], nowhere, nowhere, nowhere)
        inside = [p for p in pieces if yard.distance(shapely.LineString([p["a"], p["b"]])) < 0.01]
        self.assertEqual((len(pieces), len(inside)), (8, 4))
        for p in inside:
            a, b = np.array(p["a"]), np.array(p["b"])
            u = (b - a) / np.linalg.norm(b - a)
            self.assertTrue(yard.contains(shapely.Point((a + b) / 2 + np.array((-u[1], u[0])) * 0.1)), p)


class SolidGround(unittest.TestCase):
    def test_passages_stay_open_and_no_sliver_or_pocket_is_left(self):
        deck = box(0, 0, 60, 40)
        # a strip of 1 m along the edge of the deck, too thin for a wall, and a yard that opens on to nothing
        open_ground = shapely.union(box(0, 16, 60, 24), box(0, 0, 60, 3))
        buildings = shapely.union_all([box(0, 4, 60, 6), box(20, 8, 40, 9), box(20, 8, 21, 13), box(39, 8, 40, 13)])
        yard = box(21.5, 9.5, 38.5, 12.5)
        solids = shapely.union_all(jr.solid_ground(deck, shapely.union(open_ground, yard), buildings, shapely.Polygon()))
        self.assertLess(solids.intersection(box(0, 16.5, 60, 23.5)).area, 0.5)
        self.assertLess(solids.intersection(box(1, 3.1, 59, 3.9)).area, 0.5)
        self.assertLess(yard.difference(solids).area, 0.5)

    def test_a_hole_in_the_deck_is_no_room(self):
        hole = box(25, 24, 40, 38)  # beside the passage
        solids = shapely.union_all(jr.solid_ground(box(0, 0, 60, 40).difference(hole), box(0, 16, 60, 24),
                                                   shapely.Polygon(), shapely.Polygon()))
        self.assertLess(hole.difference(solids).area, 0.5)

    def test_a_well_is_solid_so_that_nobody_walks_into_a_stair(self):
        well = box(10, 6, 13, 16)
        solids = shapely.union_all(jr.solid_ground(box(0, 0, 30, 40), box(0, 16, 30, 24), shapely.Polygon(), well))
        self.assertLess(well.difference(solids.buffer(0.1)).area, 0.5)


class Stairs(unittest.TestCase):
    def test_no_wall_stands_across_a_stair_that_is_askew_to_it(self):
        flight = Flight("", (X + 10.0, Z + 20.2), (0.1, 1.0), 3.2)
        ground = shapely.union(box(0, 20, 30, 40), flight.footprint)
        pieces = jr.wall_pieces([ground], box(0, 10, 30, 20), jr.mouth(flight), shapely.Polygon())
        walls = shapely.union_all([shapely.LineString([p["a"], p["b"]]) for p in pieces if p["hall"]])
        opening = flight.rect(-1.0, 1.0, -1.5, 1.5)
        self.assertLess(walls.intersection(opening).length, 0.01)
        self.assertGreater(walls.intersection(box(0, 19, 30, 21)).length, 30 - 3.2 - 0.3)  # nor a gap beside it

    def test_no_two_flights_share_ground(self):
        wells = [Flight("", foot, way, width).footprint for _, foot, way, width in JR_STAIRS]
        for i, well in enumerate(wells):
            for other in wells[i + 1:]:
                self.assertLess(well.intersection(other).area, 0.5, rings(well)[0])


    def test_every_platform_has_one(self):
        self.assertEqual({p for pair, *_ in JR_STAIRS for p in pair}, set(JR_PLATFORMS))


class StairBoards(unittest.TestCase):
    def test_the_lettering_keeps_clear_of_the_numbers_on_a_narrow_flight_too(self):
        for width in (2.6, 3.2, 4.4):
            flight = Flight("", (0.0, 0.0), (0, -1), width)
            for sign in jr._line_boards(flight, (11, 12)):
                left, right = sign["x"] - sign["w"] / 2, sign["x"] + sign["w"] / 2
                # the number's square ends 0.67 m into the board
                self.assertGreater(left, -flight.board + 0.67)
                # and past the jamb nobody sees it
                self.assertLess(right, min(flight.board, width / 2))

    def test_the_boards_say_where_the_yamanote_line_takes_passengers_and_where_it_ends(self):
        said = {platforms: [sign["t"] for sign in jr._stair(platforms, Flight("", foot, way, width)).signs]
                for platforms, foot, way, width in JR_STAIRS}
        self.assertEqual(said[13, 14], ["総武線 代々木・千葉", "for Chiba", "山手線 渋谷・品川", "for Shibuya"])
        self.assertEqual(said[15, 16], ["山手線 降車専用", "Arrivals only", "総武線 中野・三鷹", "for Mitaka"])


if __name__ == "__main__":
    unittest.main()
