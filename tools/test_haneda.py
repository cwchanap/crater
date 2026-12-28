"""Tests of what the way to Haneda adds: its seams, the yellow line through it, and the line that goes under the street.
Needs no downloads."""
import json
import unittest
from unittest import mock

import numpy as np
import shapely

import common
import streets
import tiling
from area import AREAS, ROOT

PARTS = ("tokaido", "kamata", "haneda")


def guide(path: str) -> dict:
    return json.loads((ROOT / "data" / path).read_bytes())


GUIDES = {name: guide(f"keikyu/{name}.json") for name in PARTS}


def solids(record: dict):
    return shapely.union_all([shapely.Polygon(np.reshape(ring[1:], (-1, 2))).buffer(0) for ring in record["polygons"]])


class Seams(unittest.TestCase):
    def test_no_building_stands_in_two_parts(self):
        built = [solids(guide("minato/shinagawa.json")), *(solids(record) for record in GUIDES.values())]
        for i, here in enumerate(built):
            for there in built[i + 1:]:
                self.assertLess(here.intersection(there).area, 1)

    def test_each_part_has_its_tiles(self):
        for name, record in GUIDES.items():
            area = AREAS[name]
            wanted = shapely.union_all([shapely.box(*box) for box in area.strip.values()])
            got = shapely.union_all([shapely.box(*box) for box in record["tiles"].values()])
            self.assertLess(wanted.symmetric_difference(got).area, 1, name)


class Strip(unittest.TestCase):
    """An area that has only some of the tiles of its bounds."""

    def setUp(self):
        x, z, _, _ = tiling.BOUNDS
        # one square, a wide one beside it that lies a little lower, and one apart from both
        self.boxes = {"0": (x, z, x + 250, z + 250), "1": (x + 250, z + 50, x + 650, z + 250), "2": (x + 900, z, x + 1000, z + 100)}
        self.use(self.boxes)
        self.addCleanup(self.forget)
        self.addCleanup(mock.patch.stopall)

    def use(self, boxes: dict):
        for module in (tiling, common):
            mock.patch.object(module, "STRIP", boxes).start()
        self.forget()

    @staticmethod
    def forget():
        tiling._boxes.cache_clear()
        tiling._chunks.cache_clear()
        common.bounds_box.cache_clear()

    def test_cuts_what_reaches_past_its_tiles_without_losing_any_of_it(self):
        x, z, _, _ = tiling.BOUNDS
        got = tiling.cut(shapely.box(x, z, x + 1000, z + 1000))
        self.assertEqual({tile: round(piece.area) for tile, piece in got}, {"0": 62500, "1": 80000, "2": 10000})

    def test_a_point_is_in_the_tile_around_it_or_in_the_nearest(self):
        x, z, _, _ = tiling.BOUNDS
        for (dx, dz), tile in {(10, 10): "0", (250, 60): "1", (300, 10): "1", (260, 10): "0", (800, 90): "2", (5000, 0): "2"}.items():
            self.assertEqual(tiling.tile_of(x + dx, z + dz), tile, (dx, dz))
            self.assertEqual(tiling.chunk_of(x + dx, z + dz), tile, (dx, dz))

    def test_the_ground_is_cut_along_every_edge_between_them(self):
        x, z, _, _ = tiling.BOUNDS
        xs, zs = tiling.seams()
        self.assertEqual(([v - x for v in xs], [v - z for v in zs]), ([250, 650, 900], [50, 100]))

    def test_the_ground_between_its_tiles_is_left_to_whoever_has_it(self):
        x, z, _, _ = tiling.BOUNDS
        ring = [(i, j) for i in range(3) for j in range(3) if (i, j) != (1, 1)]
        self.use({f"{i}_{j}": (x + 100 * i, z + 100 * j, x + 100 * (i + 1), z + 100 * (j + 1)) for i, j in ring})
        layers = dict.fromkeys(streets.LAYER_ORDER, shapely.Polygon()) | {"sidewalk": common.bounds_box()}
        ground = streets.partition(layers, shapely.Polygon())
        self.assertEqual({name: sum(face.area for face in faces) for name, faces in ground.items() if faces}, {"sidewalk": 80000})


class Way(unittest.TestCase):
    def test_is_on_the_map_with_nothing_on_it(self):
        ground = shapely.union_all([shapely.box(*box) for record in GUIDES.values() for box in record["tiles"].values()])
        for name, record in GUIDES.items():
            way = shapely.LineString(np.reshape(record["district"]["route"]["points"], (-1, 2)))
            self.assertLess(way.buffer(0.4).difference(ground).area, 0.1, name)
            for kind in ("tree", "lamp"):
                spots = shapely.points(np.reshape(record[kind], (-1, 3))[:, :2])
                self.assertGreater(shapely.distance(spots, way).min(), 1, (name, kind))

    def test_keeps_to_the_old_tokaido(self):
        record = GUIDES["tokaido"]
        streets = [np.reshape(s["points"], (-1, 2)) for s in record["streets"] if s["name"] == "旧東海道"]
        old = shapely.union_all([shapely.LineString(line) for line in streets])
        way = shapely.LineString(np.reshape(record["district"]["route"]["points"], (-1, 2)))
        self.assertGreater(old.intersection(way.buffer(5)).length, 0.8 * old.length)


class Line(unittest.TestCase):
    def test_climbs_and_falls_no_steeper_than_trains_can(self):
        for track in GUIDES["haneda"]["railway"]["tracks"]:
            points, heights = np.reshape(track["points"], (-1, 2)), np.array(track["heights"])
            slope = np.abs(np.diff(heights)) / np.hypot(*np.diff(points, axis=0).T)
            self.assertLess(slope.max(), 0.08)
            self.assertGreater(heights.max(), 11)
            self.assertLess(heights.min(), -8)


if __name__ == "__main__":
    unittest.main()
