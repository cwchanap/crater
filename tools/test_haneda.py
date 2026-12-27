"""Tests of what the way to Haneda adds: its seams, the yellow line through it, and the line that goes under the street.
Needs no downloads."""
import json
import unittest
from unittest import mock

import numpy as np
import shapely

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
        built = [solids(guide("shinagawa/south.json")), *(solids(record) for record in GUIDES.values())]
        for i, here in enumerate(built):
            for there in built[i + 1:]:
                self.assertLess(here.intersection(there).area, 1)

    def test_each_part_has_the_tiles_of_its_rows(self):
        for name, record in GUIDES.items():
            area = AREAS[name]
            wanted = shapely.union_all([shapely.box(x0, z, x1, z + area.tile) for z, (x0, x1) in area.rows.items()])
            got = shapely.union_all([shapely.box(*box) for box in record["tiles"].values()])
            self.assertLess(wanted.symmetric_difference(got).area, 1, name)


class Strip(unittest.TestCase):
    """An area that has only some of the tiles of its bounds."""

    def setUp(self):
        x, z = tiling.BOUNDS[:2]
        self.rows = {int(z + k * tiling.TILE): (x + (2 - k) * tiling.TILE, x + (3 - k) * tiling.TILE) for k in range(3)}
        self.built = mock.patch.object(tiling, "BUILT", self.rows)
        self.built.start()
        tiling.tiles.cache_clear()

    def tearDown(self):
        self.built.stop()
        tiling.tiles.cache_clear()

    def test_cuts_what_reaches_past_its_tiles_without_losing_any_of_it(self):
        x, z = tiling.BOUNDS[:2]
        side = 3 * tiling.TILE
        got = sum(piece.area for _, piece in tiling.cut(shapely.box(x, z, x + side, z + side)))
        self.assertAlmostEqual(got, 3 * tiling.TILE ** 2, delta=1)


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
