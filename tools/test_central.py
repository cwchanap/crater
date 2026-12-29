"""Chiyoda and Taito share existing walks. Check their joins from the committed guides without downloading data."""
import json
import unittest

import numpy as np
import shapely as sh

import central
from handmade import Site
from monuments_kasumigaseki import public_hall
from monuments_ueno import HALLS, bunka_kaikan, sanctuary


class CentralGuide(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tiles = central.sections()
        cls.guide = json.loads((central.DEST / "guide.json").read_text(encoding="utf-8"))

    def test_arrivals_and_route_anchors_match_the_built_sections(self):
        self.assertEqual(self.guide["landmarks"], central.places(self.tiles))
        self.assertEqual(set(central.VIEWS) | {p[1] for p in central.PLACES}, {m["id"] for m in self.guide["landmarks"]})
        self.assertEqual(self.guide["repairs"], list(central.route_repairs(self.tiles)))
        self.assertEqual(self.guide["english"], central.ENGLISH)
        self.assertEqual({s["name"]: s["nameEn"] for s in self.guide["streets"]}, central.EXTRA)

    def test_badges_are_inside_their_own_section(self):
        sections = [central.bounds(t) for t in self.tiles]
        for a in self.guide["areas"]:
            shape = sh.MultiPolygon([sh.Polygon(np.reshape(r, (-1, 2))) for r in a["rings"]])
            centre = sh.Point(a["x"], a["z"])
            self.assertTrue(shape.is_valid and shape.contains(centre), a["name"])
            self.assertLess(shape.hausdorff_distance(centre), a["r"], a["name"])
            section = next(p for p in sections if p.covers(centre))
            self.assertTrue(section.buffer(0.001).covers(shape), a["name"])

    def test_landmark_models_fit_the_existing_solid_outlines(self):
        def site(name):
            tile = next(t for t in self.tiles if t["district"]["id"] == name)
            solids = [{"geom": sh.Polygon(np.reshape(p[1:], (-1, 2))), "y0": 0, "y1": p[0]} for p in tile["polygons"]]
            return Site(solids, [], None, None)

        ueno = site("ueno")
        hibiya = site("kasumigaseki")
        models = {"hibiya_hall": public_hall(hibiya), "bunka_kaikan": bunka_kaikan(ueno)}
        models.update({key: sanctuary(ueno, key) for key in HALLS})
        pins = {m["id"]: sh.Point(m["x"], m["z"]) for m in self.guide["landmarks"]}
        pins["myojin"] = pins["kanda_myojin"]
        pins["karamon"] = sh.Point(*HALLS["karamon"])
        for key, model in models.items():
            plan, _ = model.solids[0]
            self.assertTrue(plan.contains(pins[key]), key)
            self.assertTrue(model.replaces.covers(plan), key)
            self.assertTrue(sh.Polygon(model.spec["ring"]).equals(plan), key)

        for key, district, count in [("hibiya_hall", hibiya, 11), ("bunka_kaikan", ueno, 21)]:
            front = models[key].solids[1:]
            self.assertEqual(len(front), count)
            shipped = {(s["geom"].normalize(), s["y1"]) for s in district.solids}
            for solid, height in front:
                self.assertIn((sh.set_precision(solid, 0.1).normalize(), height), shipped, key)

    def test_extra_buildings_leave_the_walks_and_arrivals_clear(self):
        lots = json.loads((central.DEST / "footprints.json").read_text())
        self.assertEqual(len({lot["id"] for lot in lots}), len(lots))
        plans = [sh.Polygon(np.reshape(lot["shape"][1:], (-1, 2))) for lot in lots]
        self.assertTrue(all(p.is_valid and p.area > 0 for p in plans))
        self.assertEqual(len(sh.get_parts(sh.union_all(plans))), len(plans))
        buildings = [sh.Polygon(np.reshape(p[1:], (-1, 2))) for t in self.tiles for p in t["polygons"]]
        old = sh.STRtree(buildings)
        for lot, plan in zip(lots, plans):
            adjacent = old.query(plan, predicate="dwithin", distance=0.3)
            if "wall" in lot:
                # Only a surveyed extension can share a wall, and its interior must remain clear.
                self.assertEqual(len(adjacent), 1, lot["id"])
                shared = plan.intersection(buildings[adjacent[0]])
                self.assertEqual(shared.area, 0, lot["id"])
                self.assertGreater(shared.length, 5, lot["id"])
            else:
                self.assertEqual(len(adjacent), 0, lot["id"])
        walks = [sh.LineString(np.reshape(w, (-1, 2))) for t in self.tiles for w in t["walks"]]
        self.assertEqual(sh.STRtree(walks).query(plans, predicate="dwithin", distance=1.2).size, 0)
        walls = sh.STRtree(buildings + plans)
        for m in self.guide["landmarks"]:
            self.assertEqual(walls.query(sh.Point(m["spawn"][:2]), predicate="dwithin", distance=0.8).size, 0, m["id"])

        # The public plaza crosses the Tokyo–Ginza join. Leave a way in around the footbridges.
        forum = sh.box(5620, 1400, 5800, 1600)
        nearby = walls.geometries.take(walls.query(forum))
        ground = forum.difference(sh.union_all(sh.buffer(nearby, 0.4)))
        self.assertTrue(any(g.contains(sh.Point(5729, 1491)) and g.intersects(forum.boundary) for g in sh.get_parts(ground)))
