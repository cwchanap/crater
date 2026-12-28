"""Tests of the Yamanote Line's geometry: its tracks, the train that runs on them, the platforms cut to it, the flights
up to them and the room made over them. Needs no downloads."""
import unittest

import numpy as np
import shapely

import railway
import railway_clear
import railway_halls
import railway_platforms
import railway_sheets
import railway_signs
import railway_track as rt
import train_spec as train
from districts.shinjuku import JR_BOARDS
from railway_flights import PLATFORM, RUN, Elevator, Flight
from streets import DECK_UNDER

# going south (z grows), so its left is east; and a curve of the sharpness of the line's sharpest
SOUTH = np.array([(0.0, -200.0), (0.0, 200.0)])
CURVE = np.array([(180.0 * np.cos(t), 180.0 * np.sin(t)) for t in np.linspace(-1.0, 1.0, 361)])


class Tracks(unittest.TestCase):
    def test_pieces_are_joined_whichever_way_they_were_mapped(self):
        pieces = [[(0, 0), (0, 10)], [(0, 30), (0, 10)], [(5, 0), (5, 30)]]
        found = sorted(rt.joined(pieces), key=lambda p: p[0, 0])
        self.assertEqual(len(found), 2)
        self.assertEqual(sorted(found[0][:, 1].tolist()), [0.0, 10.0, 30.0])

    def test_a_loop_goes_its_way(self):
        np.testing.assert_array_equal(rt.directed(SOUTH, southbound=True), SOUTH)
        np.testing.assert_array_equal(rt.directed(SOUTH, southbound=False), SOUTH[::-1])

    def test_goes_on_straight_beyond_its_ends(self):
        np.testing.assert_allclose(rt.at(SOUTH, [-10.0, 0.0, 410.0]), [(0, -210), (0, -200), (0, 210)])

    def test_smoothing_rounds_a_kink_and_keeps_the_ends(self):
        kink = np.array([(0.0, 0.0), (0.0, 100.0), (20.0, 200.0)])
        line = rt.smooth(kink)
        np.testing.assert_allclose(line[[0, -1]], kink[[0, -1]], atol=0.05)
        ways = np.diff(rt.at(line, np.arange(0.0, rt.lengths(line)[-1], 5.0)), axis=0)
        turns = np.abs(np.diff(np.arctan2(ways[:, 0], ways[:, 1])))
        self.assertLess(turns.max(), 0.05)

    def test_a_car_lies_on_its_bogies_and_swings_out_round_a_curve(self):
        middle, way = rt.pose(CURVE, 180.0)
        # the chord cuts inside the arc: nearer its centre than the track
        self.assertAlmostEqual(180.0 - np.linalg.norm(middle), train.BOGIE ** 2 / (2 * 180.0), places=2)
        self.assertAlmostEqual(float(np.linalg.norm(way)), 1.0)
        swept = rt.swept(CURVE, 100.0, 250.0)
        here = rt.at(CURVE, 180.0)
        outward = here / np.linalg.norm(here)
        self.assertTrue(swept.contains(shapely.Point(here - outward * (train.WIDTH / 2 + 0.1))))
        self.assertFalse(swept.contains(shapely.Point(here - outward * (train.WIDTH / 2 + 0.2))))

    def test_left_of_someone_going_south_is_east(self):
        np.testing.assert_array_equal(rt.left(np.array((0.0, 1.0))), (1.0, 0.0))


class Train(unittest.TestCase):
    def test_no_bench_or_seat_stands_in_a_doorway(self):
        half = train.DOOR_WIDTH / 2
        for z0, z1 in train.benches():
            self.assertTrue(all(z1 < d - half or z0 > d + half for d in train.DOORS), (z0, z1))
        self.assertTrue(all(any(a <= z <= b for a, b in train.benches()) for _, z, _ in train.seats()))

    def test_seats_face_the_aisle(self):
        for x, _, yaw in train.seats():
            self.assertLess(x * -np.sin(yaw), 0.0)


class Platforms(unittest.TestCase):
    def setUp(self):
        # one to the east of the track, so on the left of a train going south
        self.base = shapely.box(1.0, -130.0, 7.0, 130.0)
        self.stop = 200.0
        self.plan = railway_platforms.platform(self.base, [railway_platforms.along_train(SOUTH, self.stop, 1)], [SOUTH], [], [])

    def test_the_side_it_is_on(self):
        self.assertEqual(railway_platforms.side_of(SOUTH, self.stop, self.base), 1)
        self.assertEqual(railway_platforms.side_of(SOUTH[::-1], self.stop, self.base), -1)

    def test_is_cut_back_to_leave_the_gap_along_the_whole_train(self):
        for z in np.arange(-railway_platforms.HALF, railway_platforms.HALF, 5.0):
            edge = self.plan.distance(shapely.Point(0.0, z))
            self.assertAlmostEqual(edge, train.WIDTH / 2 + train.GAP, delta=0.01)

    def test_follows_a_curve(self):
        beside = rt.band(CURVE, 100.0, 260.0, 0.5, 6.0)
        plan = railway_platforms.platform(beside, [railway_platforms.along_train(CURVE, 180.0, 1)], [CURVE], [], [])
        for s in np.arange(110.0, 250.0, 7.0):
            middle, way = rt.pose(CURVE, s)
            for z in train.DOORS:
                # outside a curve a straight car stands off by what its ends swing out and its middle cuts in
                gap = plan.distance(shapely.Point(middle + way * z + rt.left(way) * train.WIDTH / 2))
                self.assertTrue(0.0 < gap < 0.4, (s, z, gap))

    def test_keeps_clear_of_another_line(self):
        other = shapely.LineString([(5.0, -200.0), (5.0, 200.0)])
        plan = railway_platforms.platform(self.base, [railway_platforms.along_train(SOUTH, self.stop, 1)], [SOUTH], [other], [])
        self.assertLessEqual(plan.bounds[2], 5.0 - railway_platforms.OTHERS + 0.01)

    def test_has_a_way_round_each_flight(self):
        flight = Flight("inner", (6.5, -10.0), (0.0, 1.0), 2.4)
        plan = railway_platforms.platform(self.base, [railway_platforms.along_train(SOUTH, self.stop, 1)], [SOUTH], [], [flight])
        self.assertTrue(plan.covers(flight.footprint.buffer(1.0, join_style="mitre")))

    def test_the_track_beside_each_side_is_the_nearest_one(self):
        rails = [shapely.LineString([(x, -150.0), (x, 150.0)]) for x in (-3.5, -0.7, 8.8, 12.0)]
        for east, x in ((True, 8.8), (False, -0.7)):
            line = railway_platforms.beside(self.base, east, rails)
            np.testing.assert_allclose(line[:, 0], x, atol=1e-6)
            self.assertGreater(line[-1, 1], line[0, 1] + 250.0)
        with self.assertRaisesRegex(ValueError, "no track along the east side"):
            railway_platforms.beside(self.base, True, rails[:2])

    def test_is_built_out_to_a_track_that_the_map_leaves_a_little_off(self):
        added = railway_platforms.up_to(self.base, SOUTH, 1)
        self.assertEqual(added.bounds[0], 0.0 + train.GAP)
        self.assertAlmostEqual(added.bounds[1], self.base.bounds[1], delta=0.01)

    def test_is_found_in_the_middle_on_a_line_across_it(self):
        point, towards, width = railway.middle(self.plan, SOUTH, self.stop, 1)
        self.assertAlmostEqual(float(point[1]), 0.0, delta=0.01)
        np.testing.assert_allclose(towards, (-1.0, 0.0), atol=1e-6)
        self.assertAlmostEqual(width, self.plan.bounds[2] - self.plan.bounds[0], delta=0.01)

    def test_where_a_train_stops_on_a_track(self):
        self.assertAlmostEqual(railway.at_z(SOUTH, -15.0), 185.0)
        self.assertAlmostEqual(railway.at_z(SOUTH[::-1], -15.0), 215.0)


class Flights(unittest.TestCase):
    flight = Flight("inner", (4.0, 0.0), (0.0, 1.0), 2.0)

    def test_climbs_from_the_street_to_the_platform(self):
        heights = [y for tri in self.flight.triangles() for _, y, _ in tri]
        np.testing.assert_allclose((min(heights), max(heights)), (0.0, PLATFORM))
        self.assertLess(0.0, self.flight.headroom_from)
        self.assertLess(self.flight.headroom_from, self.flight.opens)
        self.assertLess(self.flight.opens, RUN)

    def test_comes_up_under_the_end_of_the_deck_with_room_for_a_head(self):
        x0, z0, x1, z1, low = self.flight.lip
        self.assertAlmostEqual(abs(x1 - x0), self.flight.width)
        self.assertEqual(z0, z1)
        self.assertGreaterEqual(low - PLATFORM * z0 / RUN, 2.15)

    def test_its_stairwell_is_cut_from_the_platform_and_open_at_the_top(self):
        plan = shapely.box(0.0, -20.0, 8.0, 30.0)
        sheet = railway_sheets.sheet("r0", plan, [self.flight], [])
        points = np.reshape(sheet["points"], (-1, 3))
        flat = [shapely.Polygon(points[t][:, [0, 2]]) for t in np.reshape(sheet["triangles"], (-1, 3))
                if np.all(points[t][:, 1] == PLATFORM)]
        self.assertFalse(shapely.union_all(flat).contains(shapely.Point(4.0, 6.0)))
        walls = shapely.union_all([shapely.LineString(np.reshape(w, (-1, 2))) for w in sheet["walls"]])
        # one steps off the top of the flight, and nowhere else into the stairwell
        self.assertGreater(walls.distance(shapely.Point(4.0, RUN)), 0.9)
        self.assertLess(walls.distance(shapely.Point(3.0, 6.0)), 0.05)
        self.assertEqual([len(w) / 2 for w in sheet["walls"]], [len(f) for f in sheet["wallFloors"]])

    def test_two_escalators_have_a_balustrade_between_them(self):
        pair = Flight("inner", (4.0, 0.0), (0.0, 1.0), 2.6, 2)
        across = sorted({x for (x, *_), _ in pair.side_walls()})
        np.testing.assert_allclose(across, (2.7, 3.85, 4.15, 5.3))
        self.assertEqual(len(Flight("inner", (4.0, 0.0), (0.0, 1.0), 1.4, 1).side_walls()), 2)

    def test_the_shaft_of_an_elevator_is_no_floor(self):
        shaft = Elevator("inner", (4.0, 20.0), (0.0, 1.0), (0.0, -1.0))
        ground = railway_sheets.floor(shapely.box(0.0, -20.0, 8.0, 30.0), [self.flight], [shaft])
        self.assertFalse(ground.intersects(shapely.Point(4.0, 20.0)))
        self.assertTrue(ground.contains(shapely.Point(2.5, 20.0)))
        sheet = railway_sheets.sheet("r0", shapely.box(0.0, -20.0, 8.0, 30.0), [self.flight], [], [shaft])
        walls = shapely.union_all([shapely.LineString(np.reshape(w, (-1, 2))) for w in sheet["walls"]])
        self.assertLess(walls.distance(shapely.Point(4.0, 20.9)), 0.05)

    def test_a_flight_across_the_whole_platform_is_told(self):
        with self.assertRaisesRegex(ValueError, "2 pieces"):
            railway_sheets.floor(shapely.box(3.0, -20.0, 5.0, 30.0), [self.flight])


class Entrances(unittest.TestCase):
    """A hall with a gate at its west and its east side, a stair off its north side, and a way from it to the west."""
    hall = {
        "ring": [(0.0, 0.0), (0.0, 10.0), (20.0, 10.0), (20.0, 0.0)],
        "gates": {0: ("西口", "West Gate"), 2: ("東口", "East Gate")},
        "flights": [("inner", (10.0, 0.0), (0.0, -1.0), 2.4)],
        "elevators": [("inner", (10.0, 7.0), (0.0, -1.0), (0.0, 1.0))],
        "ways": [{"ring": [(0.0, 0.0), (-8.0, 0.0), (-8.0, 10.0), (0.0, 10.0)], "open": (1, 3), "front": 1, "name": "西口"}],
    }

    def test_each_row_of_gates_leads_out_of_the_ring(self):
        rows = railway_halls.gate_rows(self.hall)
        self.assertEqual([(en, *out) for _, en, _, _, out in rows], [("West Gate", -1.0, 0.0), ("East Gate", 1.0, 0.0)])

    def test_walls_are_open_at_the_gates_and_at_the_foot_of_a_flight(self):
        made = railway_halls.monuments("JR 代々木駅", self.hall, {"inner": [("2", (1, 2, 3)), ("3", (4, 5, 6))]})
        self.assertEqual([m.model for m in made],
                         ["rail_hall", "rail_hall", "jr_gate", "jr_gate", "rail_flight", "rail_elevator"])
        solid = shapely.union_all([geom for m in made[:2] for geom, _ in m.solids])
        for x, z, stands in ((3.0, 0.0, True), (10.0, 0.0, False), (15.0, 10.0, True), (0.0, 5.0, False),
                             (20.0, 5.0, False), (-4.0, 0.0, True), (-8.0, 5.0, False)):
            self.assertEqual(solid.intersects(shapely.Point(x, z)), stands, (x, z))
        self.assertEqual(made[4].spec["platforms"], [[2, [1, 2, 3]], [3, [4, 5, 6]]])

    def test_the_name_stands_where_one_comes_in_from_the_street(self):
        platforms = {"inner": []}
        with_way, without = (railway_halls.monuments("JR 代々木駅", hall, platforms)
                             for hall in (self.hall, {**self.hall, "ways": ()}))
        names = [[(s["t"], s["x"]) for m in made for s in m.signs if "代々木" in s["t"]] for made in (with_way, without)]
        self.assertEqual(names, [[("JR 代々木駅 西口", -8.15)], [("JR 代々木駅", -0.15), ("JR 代々木駅", 20.15)]])

    def test_the_rest_of_the_ground_under_the_tracks_is_solid(self):
        station = {"halls": [self.hall], "solid": (-40.0, 60.0)}
        deck, road = shapely.box(-5.0, -100.0, 30.0, 100.0), shapely.box(-50.0, 30.0, 50.0, 36.0)
        made = railway_halls.solid([{}, station], deck, shapely.Polygon(), road)
        solid = shapely.union_all([geom for m in made for geom, _ in m.solids])
        self.assertEqual({height for m in made for _, height in m.solids}, {DECK_UNDER})
        for x, z, stands in ((3.0, -20.0, True), (25.0, 5.0, True), (10.0, 5.0, False), (-4.0, 5.0, False),
                             (10.0, -5.0, False), (10.0, 33.0, False), (10.0, 50.0, True), (10.0, 80.0, False)):
            self.assertEqual(solid.intersects(shapely.Point(x, z)), stands, (x, z))
        # drawn where it can be seen: not towards the hall, whose walls are its own
        walls = shapely.union_all([shapely.LineString([w["a"], w["b"]]) for m in made for w in m.spec["walls"]])
        self.assertGreater(walls.distance(shapely.Point(10.0, 5.0)), 5.5)
        self.assertLess(walls.distance(shapely.Point(-5.0, -20.0)), 0.1)


class Signs(unittest.TestCase):
    flight = Flight("inner", (0.0, 0.0), (0.0, 1.0), 4.0)

    @staticmethod
    def face(number: str, bound: tuple, color: str | None = None) -> railway.Face:
        return railway.Face(number, SOUTH, 1, (0.0, 100.0), bound, track=None if color else "outer", color=color)

    def test_another_line_has_its_colour_and_no_departures(self):
        served = [self.face("13", ("for Chiba", "総武線 千葉"), "#ffd400"), self.face("14", ("for Shibuya", "渋谷方面"))]
        other, ours = railway_signs.departures(0, served, self.flight)
        self.assertEqual((other["kind"], other["platform"], other["color"]), ("platform", "13", "#ffd400"))
        self.assertEqual((ours["kind"], ours["platform"], "color" in ours), ("departures", "14", False))

    def test_a_name_board_has_the_next_stations_on_the_side_they_are(self):
        board = {"code": "JC05", "color": "#f15a22", "north": "Nakano", "south": "Yotsuya"}
        entry = {"nameJa": "新宿", "name": "Shinjuku"}
        east, west = railway_signs.names(0, entry, (0.0, 0.0), (1.0, 0.0), (board, board))
        self.assertEqual((east["nx"], east["left"], east["right"]), (1.0, "Yotsuya", "Nakano"))
        self.assertEqual((west["nx"], west["left"], west["right"]), (-1.0, "Nakano", "Yotsuya"))

    def test_a_name_board_on_a_shared_island_is_of_the_line_it_faces(self):
        entry = {"nameJa": "新宿", "name": "Shinjuku"}
        saikyo, shonan = JR_BOARDS[1], JR_BOARDS[2]
        east, west = railway_signs.names(0, entry, (0.0, 0.0), (1.0, 0.0), (saikyo, shonan))
        self.assertEqual((east["nx"], east["code"], east["color"]), (1.0, "JA11", saikyo["color"]))
        self.assertEqual((west["nx"], west["code"], west["color"]), (-1.0, "JS20", shonan["color"]))
        ours, sobu = railway_signs.names(0, entry, (0.0, 0.0), (1.0, 0.0), (None, JR_BOARDS[13]))
        self.assertNotIn("code", ours)
        self.assertEqual((sobu["code"], sobu["left"]), ("JB10", "大久保 Ōkubo"))

    def test_an_island_shows_both_its_sides_beside_each_other(self):
        served = [self.face("2", ("for Shibuya", "渋谷方面")), self.face("1", ("for Shinjuku", "新宿方面"))]
        gate = (np.array((-9.0, 2.0)), np.array((-9.0, 9.0)), np.array((-1.0, 0.0)))
        for signs in (railway_signs.departures(3, served, self.flight), railway_signs.way_beside(3, served, self.flight, gate)):
            self.assertEqual({s["platform"] for s in signs}, {"1", "2"})
            (a, b) = signs
            self.assertGreaterEqual(np.hypot(a["x"] - b["x"], a["z"] - b["z"]), a["w"])
        # going up, south, the right hand is in the west
        two, one = railway_signs.departures(3, served, self.flight)
        self.assertLess(one["x"], two["x"])

    def test_exit_faces_away_from_the_departures_without_blocking_them(self):
        for count in (1, 2):
            boards = railway_signs.departures(3, [self.face("1", ("for Tokyo", "東京方面"))] * count, self.flight)
            exit_sign = railway_signs.way_out(3, self.flight, count)
            for board in boards:
                self.assertGreater(exit_sign["z"], board["z"])
                self.assertEqual(exit_sign["nz"], -board["nz"])
                self.assertEqual(exit_sign["y"], board["y"])
                self.assertLessEqual(abs(board["x"]) + board["w"] / 2, exit_sign["w"] / 2 + 0.01)

    def test_a_board_wider_than_the_mouth_hangs_before_the_wall_round_it(self):
        self.assertEqual(self.flight.board_at, 0.0)
        narrow = Flight("inner", (0.0, 0.0), (0.0, 1.0), 1.4, 1)
        (sign,) = railway_signs.way_up(3, [self.face("1", ("for Tokyo", "東京方面"))], narrow)
        self.assertLess(sign["z"], narrow.board_at)
        self.assertLess(narrow.board_at + 0.04, -railway_halls.WALL)

    def test_the_board_over_a_flight_has_a_row_for_each_platform_beside_its_number(self):
        served = [self.face("2", ("for Shibuya", "渋谷方面")), self.face("1", ("for Shinjuku", "新宿方面"))]
        one, two = railway_signs.way_up(3, served, self.flight)
        self.assertEqual((one["platform"], two["platform"], one["x"]), ("1", "2", two["x"]))
        self.assertGreater(one["y"] - one["h"] / 2, two["y"] + two["h"] / 2)
        # to the right of the numbers, which is west, and not past the board's end
        self.assertLess(one["x"] + one["w"] / 2, self.flight.board - 0.7)
        self.assertGreater(one["x"] - one["w"] / 2, -self.flight.board)


class Room(unittest.TestCase):
    envelope = shapely.box(-2.0, -50.0, 2.0, 50.0)

    def solid(self, y0: float, y1: float, box=(-10.0, -5.0, 10.0, 5.0)) -> dict:
        return {"geom": shapely.box(*box), "y0": y0, "y1": y1, "key": "a"}

    def test_what_stands_on_the_deck_is_lifted_over_the_trains(self):
        out, lifted = railway_clear.clear([self.solid(6.0, 20.0)], self.envelope)
        over = [s for s in out if s["geom"].intersects(self.envelope.buffer(-0.1))]
        self.assertEqual([(s["y0"], s["y1"], s["collide"]) for s in over], [(railway_clear.CLEAR, 20.0, False)])
        self.assertEqual((len(lifted), sum(s["y0"] == 6.0 for s in out)), (1, 2))
        # three parts to tell apart, painted as the one building
        self.assertEqual((len({s["key"] for s in out}), {s["look"] for s in out}), (3, {"a"}))

    def test_what_is_too_low_to_lift_is_cut_away(self):
        out, lifted = railway_clear.clear([self.solid(6.0, 9.0)], self.envelope)
        self.assertFalse(any(s["geom"].intersects(self.envelope.buffer(-0.1)) for s in out))
        self.assertEqual(lifted, [])

    def test_a_platform_roof_leaves_nothing_beside_the_platform(self):
        out, _ = railway_clear.clear([self.solid(6.0, 9.0, (-1.9, 0.0, 2.3, 30.0))], self.envelope)
        self.assertEqual(out, [])

    def test_a_building_in_the_street_ends_under_the_deck(self):
        out, _ = railway_clear.clear([self.solid(0.0, 30.0)], self.envelope)
        self.assertEqual(sorted(s["y1"] for s in out), [4.8, 30.0, 30.0])

    def test_what_passes_clear_is_left_alone(self):
        solids = [self.solid(12.0, 20.0), self.solid(0.0, 5.0), self.solid(0.0, 30.0, (5.0, 0.0, 9.0, 9.0))]
        self.assertEqual(railway_clear.clear(solids, self.envelope), (solids, []))

    def test_columns_stand_under_what_is_far_from_the_rest(self):
        part, rest = shapely.box(0.0, 0.0, 30.0, 10.0), [shapely.box(-10.0, 0.0, 0.0, 10.0)]
        found = railway_clear.columns([(part, rest)], [(shapely.box(0.0, 0.0, 30.0, 10.0), 6.0)],
                                      shapely.box(20.0, 0.0, 30.0, 10.0))
        self.assertTrue(found)
        self.assertTrue(all(x > railway_clear.REACH and x < 20.0 and y == 6.0 for x, _, y in found))


if __name__ == "__main__":
    unittest.main()
