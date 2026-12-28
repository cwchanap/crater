"""Tests of what the nine areas of Minato add: their seams, the yellow lines through them, the ways up in the air and the walk
over the bridge, and how houses, temples and graveyards are made out of what the map tells. Needs no downloads."""
import json
import unittest
from unittest import mock

import numpy as np
import shapely

import buildings
import precincts
import skyways
from area import AREAS, ROOT
from common import APARTMENT, HOME, HOUSE, OFFICE, PLAIN, polygons
from handmade import Monument, Site, rectangle

NAMES = [name for name, area in AREAS.items() if area.overture.parent.name == "minato"]
GUIDES = {path.stem: record for path in sorted((ROOT / "data").glob("*/*.json"))
          if "tiles" in (record := json.loads(path.read_bytes())) and "polygons" in record}
BRIDGE = GUIDES["odaiba"]["railway"]


def rings(flat: list, lead: int = 1) -> list:
    return [shapely.Polygon(np.reshape(ring[lead:], (-1, 2))).buffer(0) for ring in flat]


def overlaps(parts: dict) -> list:
    """What of Minato's `parts`, polygons by the name of their section, stands on the ground of another section's. A parapet on
    a seam that both have is not meant."""
    names = [name for name, own in parts.items() for _ in own]
    shapes = np.array([shape for own in parts.values() for shape in own], dtype=object)
    a, b = shapely.STRtree(shapes).query(shapes, predicate="intersects")
    pairs = [(i, j) for i, j in zip(a.tolist(), b.tolist()) if names[i] != names[j] and names[i] in NAMES]
    return [(names[i], names[j], shapes[i].centroid.wkt) for i, j in pairs
            if shapes[i].intersection(shapes[j]).area > 1 and shapes[i].symmetric_difference(shapes[j]).area > 1]


class Seams(unittest.TestCase):
    def test_every_tile_and_every_building_belongs_to_one_section(self):
        self.assertEqual(len(NAMES), 9)
        self.assertLessEqual(set(NAMES), set(GUIDES))
        self.assertEqual(overlaps({name: [shapely.box(*box) for box in g["tiles"].values()] for name, g in GUIDES.items()}), [])
        self.assertEqual(overlaps({name: rings(g["polygons"]) for name, g in GUIDES.items()}), [])


class YellowLine(unittest.TestCase):
    def test_nothing_stands_on_it(self):
        solids = [ring for g in GUIDES.values() for ring in rings(g["polygons"])]
        tree = shapely.STRtree(solids)
        # on the bridge it runs over what stands below
        walk = np.reshape(BRIDGE["sheets"][0]["points"], (-1, 3))[:, [0, 2]]
        bridge = shapely.MultiPoint(walk).convex_hull.buffer(1.0)
        for name in NAMES:
            way = shapely.LineString(np.reshape(GUIDES[name]["district"]["route"]["points"], (-1, 2)))
            self.assertGreater(way.length, 500, name)
            hits = [solids[i] for i in tree.query(way.difference(bridge), predicate="dwithin", distance=0.35)]
            self.assertEqual([hit.centroid.wkt for hit in hits], [], name)
            for kind in ("tree", "lamp"):
                spots = shapely.points(np.reshape(GUIDES[name][kind], (-1, 3))[:, :2])
                self.assertGreater(shapely.distance(spots, way).min(), 1, (name, kind))


class Bridge(unittest.TestCase):
    @staticmethod
    def lower_than(level: float, triangle: np.ndarray):
        """The ground under that part of a triangle of x, y, z."""
        out = []
        for a, b in zip(triangle, np.roll(triangle, -1, axis=0)):
            if a[1] < level:
                out.append(a[[0, 2]])
            if (a[1] < level) != (b[1] < level):
                out.append((a + (b - a) * (level - a[1]) / (b[1] - a[1]))[[0, 2]])
        return shapely.Polygon(out)

    def test_nothing_solid_is_in_the_way_of_who_steps_on_to_it(self):
        sheet = BRIDGE["sheets"][0]
        triangles = np.reshape(sheet["points"], (-1, 3))[np.reshape(sheet["triangles"], (-1, 3))]
        low = shapely.union_all([self.lower_than(1.0, triangle) for triangle in triangles])
        self.assertEqual(len(polygons(low.buffer(0.01))), len(BRIDGE["feet"]))
        for name in ("mita", "odaiba"):
            solids = shapely.union_all(rings(GUIDES[name]["polygons"]))
            self.assertLess(solids.intersection(low).area, 0.1, name)


class WaysInTheAir(unittest.TestCase):
    def test_no_piece_and_no_pier_is_missing_where_two_areas_meet(self):
        x = np.arange(0.0, 900.0, skyways.STEP)
        way = skyways.Way("beams", np.column_stack((x, np.zeros(len(x)), np.full(len(x), 8.0))))
        for seam in range(401, 450, 8):
            pieces = []
            for area in (shapely.box(-1, -9, seam, 9), shapely.box(seam, -9, 901, 9)):
                with mock.patch.multiple(skyways, ways=lambda: [way], bounds_box=lambda _=0.0: area, names=lambda _: []):
                    pieces += skyways.models(shapely.Polygon(), [])
            paths = [piece.spec["path"] for piece in pieces]
            self.assertEqual([path[0] for path in paths[1:]], [path[-1] for path in paths[:-1]])
            self.assertEqual((paths[0][0][0], paths[-1][-1][0]), (x[0], x[-1]))
            gaps = np.diff([pier["legs"][0][0] for piece in pieces for pier in piece.spec["piers"]]) / skyways.SPAN
            self.assertGreaterEqual(gaps.min(), 0.5, seam)
            self.assertLessEqual(gaps.max(), 1.5, seam)

    def test_a_way_has_the_heights_it_is_given_and_no_kinks(self):
        points = np.column_stack((np.arange(0.0, 800.0, skyways.STEP), np.zeros(int(800 / skyways.STEP))))
        way = skyways.with_heights(points, [(0, 8.0), (len(points) // 2, 8.0), (len(points) - 1, 48.0)])
        self.assertEqual((way[0, 2], way[-1, 2]), (8.0, 48.0))
        slope = np.diff(way[:, 2]) / skyways.STEP
        self.assertGreaterEqual(slope.min(), -1e-9)
        self.assertLess(np.abs(np.diff(slope)).max(), 0.02)

    def test_a_line_keeps_the_points_it_bends_at_up_and_down_too(self):
        points = np.array([(0, 0, 0), (10, 0, 0), (20, 0, 5), (30, 0, 10), (40, 8, 10), (50, 16, 10)], float)
        self.assertEqual(skyways.bends(points, 0.1), [0, 1, 3, 5])


class Houses(unittest.TestCase):
    def test_what_has_no_use_on_the_map_looks_as_large_as_it_is(self):
        def style(height: float, side: float) -> int:
            return buildings.look_of("somewhere", None, height, shapely.box(9e3, 9e3, 9e3 + side, 9e3 + side))[0]

        self.assertEqual(style(2.6, 4), PLAIN)
        self.assertIn(style(7, 9), (HOUSE, HOME))
        self.assertEqual(style(7, 60), OFFICE)
        self.assertIn(style(20, 20), (APARTMENT, OFFICE))

    def test_an_annex_has_not_the_height_of_its_house(self):
        # as the survey has them: with the storeys of the whole building each
        plots = {"tower": (9, 0, 0, 30, 30), "its corner": (9, 30, 0, 33, 4), "its porch": (9, 40, 0, 44, 5),
                 "narrow house": (3, 60, 0, 64, 7), "nobody knows": (0, 80, 0, 90, 10)}
        rows = [{"id": name, "geom": shapely.box(*box), "height": 0.0, "storeys": n} for name, (n, *box) in plots.items()]
        rows.append({"id": "measured", "geom": shapely.box(41, 5, 44, 8), "height": 38.7, "storeys": 9})
        self.assertEqual(buildings.unmeasured_storeys(rows),
                         {"tower": 9, "its corner": 9, "its porch": 1, "narrow house": 3, "nobody knows": 1})

    def test_a_bar_is_at_a_street(self):
        house = {"style": HOUSE, "tint": (0, 0, 0)}
        solids = [{**house, "key": str(z), "geom": shapely.box(0, z, 8, z + 8)} for z in (4, 40)]
        buildings.close_bars(solids, [(shapely.LineString([(-50, 0), (50, 0)]), 2.5)])
        self.assertEqual([solid["style"] for solid in solids], [HOUSE, HOME])


class Precincts(unittest.TestCase):
    def test_a_temple_has_a_hall_for_each_wing(self):
        wings = shapely.union_all([shapely.box(0, 0, 24, 12), shapely.box(24, 3, 34, 9)])
        for turn in (0, 25):
            footprint = shapely.affinity.rotate(wings, turn, origin=(0, 0))
            halls = [rectangle(*box) for box in precincts._rectangles(footprint)]
            self.assertEqual(len(halls), 2)
            self.assertLess(halls[0].intersection(halls[1]).area, 3)
            self.assertGreater(shapely.union_all(halls).intersection(footprint).area, 0.92 * footprint.area)

    def test_it_looks_to_the_open_side_or_where_it_is_told_to(self):
        box = ((0.0, 0.0), np.array((1.0, 0.0)), (9.0, 6.0))
        walls = [shapely.box(-30, 9, 30, 12), shapely.box(-14, -30, -11, 30), shapely.box(11, -30, 14, 30)]
        site = Site([], [], shapely.Polygon(), shapely.Polygon())
        way, half, free = precincts._front(box, walls, site, None)
        self.assertEqual((way.tolist(), half), ([0.0, -1.0], (9.0, 6.0)))
        self.assertGreater(free, 20)
        way, half, free = precincts._front(box, walls, site, (0.0, 40.0))
        self.assertEqual((way.tolist(), half), ([0.0, 1.0], (9.0, 6.0)))
        self.assertAlmostEqual(free, 3)

    def test_graves_stand_in_rows_that_one_can_walk_between(self):
        block = shapely.affinity.rotate(shapely.box(0, 0, 60, 40), 20, origin=(0, 0))
        for kind in precincts.ROWS:
            pieces: list[Monument] = precincts._rows(kind, block)
            rows = [solid for piece in pieces for solid, _ in piece.solids]
            self.assertGreater(len(rows), 15)
            self.assertTrue(all(block.covers(row) for row in rows))
            near, other = shapely.STRtree(rows).query(rows, predicate="dwithin", distance=1.0)
            self.assertEqual((near != other).sum(), 0, kind)


if __name__ == "__main__":
    unittest.main()
