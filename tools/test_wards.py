"""The ward walks can be checked from a checkout, without fetching map data or running Blender."""
import json
import unittest

from PIL import Image

from area import AREAS, ROOT
from central import ENGLISH
from districts.wards import WALKS
from maps import image_size
from ward_tiles import BANDS, EDGES


class WardWalks(unittest.TestCase):
    def test_places_and_walk_order_match_the_source(self):
        self.assertEqual(WALKS.keys(), BANDS.keys())
        for key, (code, name, japanese, title, count, places) in WALKS.items():
            with self.subTest(walk=key):
                guide = json.loads((ROOT / "data" / "wards" / f"{key}.json").read_bytes())
                district = guide["district"]
                self.assertEqual((district["id"], district["code"], district["name"], district["nameJa"]),
                                 (key, code, name, japanese))
                route = district["route"]
                self.assertEqual(route["name"], title)
                self.assertEqual([s["id"] for s in route["stops"]], [p[0] for p in places[:count]])
                self.assertEqual([(m["id"], m["name"], m["nameJa"], (m["x"], m["z"]), m["height"])
                                  for m in guide["landmarks"]], [(k, en, ja, pin, h) for k, en, ja, pin, _, h in places])
                self.assertEqual([s["name"] for s in guide["streets"] if not s.get("nameEn") and s["name"] not in ENGLISH], [])

    def test_walks_and_minato_extensions_have_tiles_and_matching_maps(self):
        for key in [*BANDS, *EDGES]:
            with self.subTest(walk=key):
                folder = "wards" if key in BANDS else "ginza" if key == "aoyama" else "minato"
                path = ROOT / "data" / folder
                guide = json.loads((path / f"{key}.json").read_bytes())
                part = key if key in BANDS else f"{key}_edge"
                tiles = {f"{part}_{i}": list(box) for i, box in AREAS[part].strip.items()}
                self.assertEqual({k: v for k, v in guide["tiles"].items() if k.startswith(part + "_")}, tiles)
                for tile in tiles:
                    self.assertTrue((path / f"{tile}.glb").is_file(), tile)
                for layer in ("map", "glow"):
                    with Image.open(path / f"{key}-{layer}.png") as image:
                        self.assertEqual(image.size, image_size(bounds=guide["district"]["box"])[:2])
