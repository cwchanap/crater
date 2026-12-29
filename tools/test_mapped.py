"""Tests of how the areas that mapped.py builds are set out by their builders. Needs no downloads."""
import ast
import importlib
import inspect
import json
import unittest
from pathlib import Path

import numpy as np
import shapely

import mapped
from area import AREAS, ROOT

# m²: what reaches further over a seam than a parapet or a pillar on it is a house
HOUSE = 40.0


def areas_set_out(source: Path) -> list[ast.Call]:
    return [node for node in ast.walk(ast.parse(source.read_text()))
            if isinstance(node, ast.Call) and ast.unparse(node.func) == "mapped.Area"]


BUILDERS = {path.stem: calls for path in sorted((ROOT / "tools").glob("*.py")) if (calls := areas_set_out(path))}


class Builders(unittest.TestCase):
    def test_each_gives_an_area_what_it_takes(self):
        self.assertLessEqual({"chuo_line", "haneda", "marunouchi_streets", "minato", "ueno"}, set(BUILDERS))
        for name, calls in BUILDERS.items():
            for call in calls:
                with self.subTest(name, line=call.lineno):
                    inspect.signature(mapped.Area).bind(*call.args, **{word.arg: word.value for word in call.keywords})

    def test_each_names_the_guides_whose_houses_reach_into_its_areas(self):
        """The sections laid out by hand draw the houses on their edge whole: those must not be drawn again beside them."""
        named = {}
        for name in BUILDERS:
            named |= getattr(importlib.import_module(name), "BESIDE", {})
        paths = [*(ROOT / "data").glob("*/*.json"), ROOT / "public" / "world" / "collision.json"]
        guides = {str(path.relative_to(ROOT)): json.loads(path.read_bytes()) for path in paths if path.exists()}
        solids = {path: np.array([shapely.Polygon(np.reshape(ring, (-1, 2))).buffer(0) for _, *ring in guide["polygons"]])
                  for path, guide in guides.items() if "polygons" in guide}
        areas = {path: guide["tiles"].values() for path, guide in guides.items() if Path(path).stem in AREAS and "tiles" in guide}
        self.assertGreaterEqual(len(areas), 19)
        for own, tiles in areas.items():
            ground = shapely.union_all([shapely.box(*box) for box in tiles])
            for path, shapes in solids.items():
                over = shapely.intersection(shapes[shapely.intersects(shapes, ground)], ground)
                if path != own and (shapely.area(over) > HOUSE).any():
                    self.assertIn(path, named.get(Path(own).stem, []), own)


if __name__ == "__main__":
    unittest.main()
