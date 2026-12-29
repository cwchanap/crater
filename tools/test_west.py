"""Checks of the shipped western guide and footprints. No raw data downloads required."""
import json
import unittest

import numpy as np
import shapely as sh

import guide
from area import OUT
from districts import shibuya, shinjuku
from grid import WalkGrid
from stores import Frame
from streets import street_name
from west import DEST


class WesternGuide(unittest.TestCase):
    def test_neighbourhoods_cover_both_districts(self):
        shapes = []
        for area in json.loads(guide.NEIGHBOURHOODS.read_text()):
            polygon = sh.MultiPolygon([sh.Polygon(np.reshape(ring, (-1, 2))) for ring in area["rings"]])
            self.assertTrue(polygon.is_valid, area["name"])
            self.assertTrue(polygon.contains(sh.Point(area["x"], area["z"])), area["name"])
            self.assertLess(sh.hausdorff_distance(sh.Point(area["x"], area["z"]), polygon), area["r"])
            shapes.append(polygon)
        bounds = sh.union_all([sh.box(*d.BOX) for d in (shinjuku, shibuya)])
        self.assertLess(bounds.symmetric_difference(sh.union_all(shapes)).area, 0.1)

    def test_guide_matches_the_districts(self):
        actual = json.loads((DEST / "guide.json").read_text())
        expected = [guide.landmark(d.ID, *m) for d in (shinjuku, shibuya) for m in d.LANDMARKS if m[4] is not None]
        self.assertEqual(actual["landmarks"], expected)
        self.assertEqual([(a["name"], a["nameJa"], a["x"], a["z"], a["r"]) for a in actual["areas"]],
                         shinjuku.AREAS + shibuya.AREAS)

    def test_street_names(self):
        for name, ja in [("Dogen-zaka Street", "道玄坂"), ("道玄坂(道玄坂上)", "道玄坂"), ("Organ-zaka", "オルガン坂"),
                         ("Umaya Road", "うまや道"), ("渋谷センター街", "渋谷センター街"), ("宮益坂", "宮益坂")]:
            self.assertEqual(street_name({"names": {"primary": name}})[0], ja)
        for name in ["角筈地下道", "特別区道第990号路線", "JR新宿駅;1階;8番線", "地下駐車場出口"]:
            self.assertEqual(street_name({"names": {"primary": name}}), (None, None))

    def additions(self):
        return [sh.Polygon(np.reshape(row[1:], (-1, 2))) for row in json.loads((DEST / "footprints.json").read_text())]

    def test_additions_are_valid_and_separate(self):
        plans = self.additions()
        self.assertTrue(all(p.is_valid and p.area > 0 for p in plans))
        self.assertEqual(len(plans), len(sh.get_parts(sh.union_all(plans))))

    @unittest.skipUnless((OUT / "world.json").exists(), "requires the built western world")
    def test_additions_leave_walks_and_existing_buildings_clear(self):
        plans = self.additions()
        world = json.loads((OUT / "world.json").read_text())
        old = json.loads((OUT / "collision.json").read_text())["polygons"]
        buildings = [sh.Polygon(np.reshape(r[1:], (-1, 2))) for r in old]
        walks = sh.STRtree([sh.LineString(np.reshape(w, (-1, 2))) for w in world["walks"]])
        self.assertEqual(sh.STRtree(buildings).query(plans, predicate="intersects").size, 0)
        self.assertEqual(walks.query(plans, predicate="dwithin", distance=0.8).size, 0)

        # A building can clear a bike rack but close off the only way to it.
        grid = WalkGrid(buildings + plans)
        for rack in world["bikes"]:
            front = Frame(rack["x"], rack["z"], rack["yaw"]).point(0, 1)
            self.assertEqual(grid.component(*front), grid.main, rack["name"])
        for mark in json.loads((DEST / "guide.json").read_text())["landmarks"]:
            self.assertEqual(grid.component(*mark["spawn"][:2]), grid.main, mark["id"])
        for name, point in [("Cocoon Hall", (-302, -196)), ("Tokyo Central Church", (751, -904))]:
            with self.subTest(courtyard=name):
                self.assertEqual(grid.component(*point), grid.main)
