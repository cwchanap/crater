"""The ward walks can be checked from a checkout, without fetching map data or running Blender."""
import json
import unittest
from unittest.mock import patch

import shapely as sh
from PIL import Image

import ward_sources
from area import AREAS, ROOT
from central import ENGLISH
from districts import west_wards
from districts.wards import WALKS
from maps import image_size
from monuments_west_wards import CHIMNEYS, TRAM_STOPS
from ward_tiles import BANDS, EDGES


class WardBuildings(unittest.TestCase):
    def roofs(self, *tiles):
        window = ward_sources.metres(sh.box(0, 0, 4096 * len(tiles), 4096), 58210, 25797, 16)
        data = [(58210 + i, 25797, tile) for i, tile in enumerate(tiles)]
        with patch.object(ward_sources, "vectors", return_value=data):
            return ward_sources.buildings(window)

    def test_local_feature_ids_do_not_mix_buildings_or_heights(self):
        def tile(height):
            return {"bldg": [{"id": 7, "properties": {"measuredHeight": height},
                              "geometry": sh.geometry.mapping(sh.box(50, 50, 100, 100))}]}

        buildings = self.roofs(tile(15), tile(40))
        self.assertEqual(sorted(b["height"] for b in buildings), [15, 40])
        self.assertEqual(len({b["id"] for b in buildings}), 2)

    def test_missing_layer_and_anonymous_features(self):
        tile = {"bldg": [{"properties": {}, "geometry": sh.geometry.mapping(sh.box(x, 0, x + 5, 5))}
                         for x in (10, 30)]}
        buildings = self.roofs({}, tile)
        self.assertEqual(len({b["id"] for b in buildings}), 2)

    def test_matching_roof_metadata_only_joins_pieces_sharing_an_edge(self):
        def tile(x):
            return {"bldg": [{"id": 7, "properties": {"buildingRoofEdgeArea": 850},
                              "geometry": sh.geometry.mapping(sh.box(x, 0, x + 50, 50))}]}

        buildings = self.roofs(tile(4046), tile(0), tile(100))
        self.assertEqual(len(buildings), 2)
        self.assertTrue(all(b["geom"].geom_type == "Polygon" for b in buildings))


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
                # the other languages take both ends of the title from the stops
                for end, stop in zip(title.split(" → "), (places[0], places[count - 1]), strict=True) if key in west_wards.WALKS else ():
                    self.assertLessEqual(set(end.split()), set(stop[1].split()))
                self.assertEqual([(m["id"], m["name"], m["nameJa"], (m["x"], m["z"]), m["height"])
                                  for m in guide["landmarks"]], [(k, en, ja, pin, h) for k, en, ja, pin, _, h in places])
                self.assertEqual([s["name"] for s in guide["streets"] if not s.get("nameEn") and s["name"] not in ENGLISH], [])

    def test_stacks_and_tram_stops_stand_on_the_tiles_of_their_walk(self):
        for key, at in [*((k, c[0]) for k, all_ in CHIMNEYS.items() for c in all_), *((k, s[1]) for k, all_ in TRAM_STOPS.items() for s in all_)]:
            with self.subTest(walk=key, at=at):
                self.assertTrue(any(sh.box(*box).buffer(-3).contains(sh.Point(at)) for box in AREAS[key].strip.values()))

    def test_a_tower_is_as_high_on_both_sides_of_a_seam(self):
        towers = []
        for key in WALKS:
            guide = json.loads((ROOT / "data" / "wards" / f"{key}.json").read_bytes())
            towers += [(key, height, sh.Polygon(list(zip(ring[::2], ring[1::2]))).buffer(0))
                       for height, *ring in guide["polygons"] if height > 12]
        tree = sh.STRtree([outline for *_, outline in towers])
        for key, height, outline in towers:
            for i in tree.query(outline, predicate="dwithin", distance=0.1) if height > 60 else ():
                other, low, beside = towers[i]
                shared = outline.buffer(0.1).intersection(beside.buffer(0.1))
                # a long straight cut, not two houses at a corner
                if other != key and shared.length > 20:
                    self.assertLess(height - low, 30, (key, other, outline.centroid))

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
