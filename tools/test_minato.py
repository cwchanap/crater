"""Tests of what the nine areas of Minato add: their seams, the yellow lines through them, the ways up in the air and the walk
over the bridge, and how houses, temples and graveyards are made out of what the map tells. Needs no downloads."""
import json
import unittest
from unittest import mock

import numpy as np
import shapely

import buildings
import landmarks_nogizaka
import landmarks_roppongi
import landmarks_shiba
import monuments_mita
import monuments_nogizaka
import monuments_shiba
import precincts
import precincts_mesh
import rainbow
import rainbow_mesh
import skyway_mesh
import skyways
import tiling
import villas
from area import AREAS, ROOT
from common import APARTMENT, HOME, HOUSE, OFFICE, PLAIN, polygons
from drawing import Frame, Roof
from handmade import Monument, Site, rectangle
from meshes import Mesh
from mathutils.bvhtree import BVHTree  # part of bpy, so it has to come after it

NAMES = [name for name, area in AREAS.items() if area.overture.parent.name == "minato"]
GUIDES = {path.stem: record for path in sorted((ROOT / "data").glob("*/*.json"))
          if "tiles" in (record := json.loads(path.read_bytes())) and "polygons" in record}
BRIDGE = GUIDES["odaiba"]["railway"]
# m: the width of a parapet, and the height of a body from its shins to its shoulders
PARAPET, BODY = 0.6, (0.4, 1.6)


def rings(flat: list, lead: int = 1) -> list:
    return [shapely.Polygon(np.reshape(ring[lead:], (-1, 2))).buffer(0) for ring in flat]


def overlaps(parts: dict) -> list:
    """What of Minato's `parts`, polygons by the name of their section, stands on the ground of another section's. A parapet on
    a seam that both have is not meant: no wider than PARAPET."""
    names = [name for name, own in parts.items() for _ in own]
    shapes = np.array([shape for own in parts.values() for shape in own], dtype=object)
    a, b = shapely.STRtree(shapes).query(shapes, predicate="intersects")
    pairs = [(i, j) for i, j in zip(a.tolist(), b.tolist()) if names[i] != names[j] and names[i] in NAMES]
    return [(names[i], names[j], shapes[i].centroid.wkt) for i, j in pairs
            if not shapes[i].intersection(shapes[j]).buffer(-PARAPET / 2).is_empty]


def split(mesh: Mesh) -> list[np.ndarray]:
    """The faces of a mesh, each as its corners x, y, z."""
    return np.split(np.array(mesh.pos), np.cumsum(mesh.sizes)[:-1])


def tree_of(mesh: Mesh) -> BVHTree:
    """For asking what of a mesh is near a point, or in the way of a look."""
    return BVHTree.FromPolygons(mesh.pos, [range(end - size, end) for size, end in zip(mesh.sizes, np.cumsum(mesh.sizes))])


def between(face: np.ndarray, low: float, high: float) -> np.ndarray:
    """The corners x, z of the part of a face between two heights."""
    for k, level in ((1, high), (-1, -low)):
        out = []
        for a, b in zip(face, np.roll(face, -1, axis=0)):
            if k * a[1] < level:
                out.append(a)
            if (k * a[1] < level) != (k * b[1] < level):
                out.append(a + (b - a) * (k * level - a[1]) / (b[1] - a[1]))
        face = np.reshape(out, (-1, 3))
    return face[:, [0, 2]]


class Seams(unittest.TestCase):
    def test_every_tile_and_every_building_belongs_to_one_section(self):
        self.assertEqual(len(NAMES), 9)
        self.assertLessEqual(set(NAMES), set(GUIDES))
        self.assertEqual(overlaps({name: [shapely.box(*box) for box in g["tiles"].values()] for name, g in GUIDES.items()}), [])
        self.assertEqual(overlaps({name: rings(g["polygons"]) for name, g in GUIDES.items()}), [])

    def test_a_large_tile_is_cut_into_chunks_that_cover_it(self):
        tiles = {"0": (0.0, 0.0, 500.0, 500.0), "1": (500.0, 0.0, 750.0, 250.0), "2": (0.0, 500.0, 660.0, 980.0)}
        with mock.patch.object(tiling, "STRIP", tiles):
            chunks = tiling._chunks.__wrapped__()
        self.assertEqual(sorted(chunks), ["0_00", "0_01", "0_10", "0_11", "1", "2_00", "2_10"])
        for name, tile in tiles.items():
            own = [shapely.box(*box) for key, box in chunks.items() if key.split("_")[0] == name]
            self.assertAlmostEqual(sum(chunk.area for chunk in own), shapely.box(*tile).area)
            self.assertAlmostEqual(shapely.union_all(own).symmetric_difference(shapely.box(*tile)).area, 0)


class YellowLine(unittest.TestCase):
    def test_nothing_stands_on_it(self):
        solids = [ring for g in GUIDES.values() for ring in rings(g["polygons"])]
        tree = shapely.STRtree(solids)
        # on the bridge it runs over what stands below
        sheet = BRIDGE["sheets"][0]
        floor = np.reshape(sheet["points"], (-1, 3))[np.reshape(sheet["triangles"], (-1, 3))][:, :, [0, 2]]
        bridge = shapely.union_all(shapely.polygons(floor)).buffer(0.1)
        for name in NAMES:
            way = shapely.LineString(np.reshape(GUIDES[name]["district"]["route"]["points"], (-1, 2)))
            self.assertGreater(way.length, 500, name)
            hits = [solids[i] for i in tree.query(way.difference(bridge), predicate="dwithin", distance=0.35)]
            self.assertEqual([hit.centroid.wkt for hit in hits], [], name)
            for kind in ("tree", "lamp"):
                spots = shapely.points(np.reshape(GUIDES[name][kind], (-1, 3))[:, :2])
                self.assertGreater(shapely.distance(spots, way).min(), 1, (name, kind))


class Bridge(unittest.TestCase):
    def test_nothing_solid_is_in_the_way_of_who_steps_on_to_it(self):
        sheet = BRIDGE["sheets"][0]
        triangles = np.reshape(sheet["points"], (-1, 3))[np.reshape(sheet["triangles"], (-1, 3))]
        low = shapely.union_all([shapely.Polygon(between(triangle, -1.0, 1.0)) for triangle in triangles])
        self.assertEqual(len(polygons(low.buffer(0.01))), len(BRIDGE["feet"]))
        for name in ("mita", "odaiba"):
            solids = shapely.union_all(rings(GUIDES[name]["polygons"]))
            self.assertLess(solids.intersection(low).area, 0.1, name)

    def test_a_railing_is_drawn_where_one_is_stopped_and_nowhere_else(self):
        with mock.patch.object(skyways, "OVERTURE", AREAS["odaiba"].overture):
            models, sheet = rainbow.plan(), rainbow.record()["sheets"][0]
        mesh = Mesh(uvs=True, colors=True)
        for model in models:
            rainbow_mesh.BUILDERS[model.model](mesh, model.spec)
        drawn = tree_of(mesh)

        def is_drawn(x: float, z: float, floor: float, reach: float) -> bool:
            return drawn.find_nearest((x, floor + rainbow_mesh.RAILING, z), reach)[0] is not None

        end, fence = rainbow.BLOCK[1] + 1, rainbow.WALK[0] - 0.1
        road = rainbow.block(-end, end, -fence, fence)
        walls = [shapely.LineString(np.column_stack((np.reshape(wall, (-1, 2)), floors))) for wall, floors in zip(sheet["walls"], sheet["wallFloors"])]
        stops = np.concatenate([shapely.get_coordinates(wall.segmentize(0.5), include_z=True) for wall in walls])
        stops = stops[~shapely.contains_xy(road, stops[:, :2])]
        self.assertEqual([p.tolist() for p in stops if not is_drawn(*p, 0.35)], [])
        level = rainbow.level_floor()
        free = level.difference(shapely.union_all([road, *walls]).buffer(0.5))
        x0, z0, x1, z1 = level.bounds
        grid = np.stack(np.meshgrid(np.arange(x0, x1, 0.5), np.arange(z0, z1, 0.5)), -1).reshape(-1, 2)
        grid = grid[shapely.contains_xy(free, grid)]
        self.assertGreater(len(grid), 8000)
        self.assertEqual([p.tolist() for p in grid if is_drawn(*p, rainbow.LOWER, 0.3)], [])


class Winding(unittest.TestCase):
    """The game draws the front of a face alone: of a body that is inside out one sees the far side, from within."""

    @staticmethod
    def looks_away(mesh: Mesh, middle) -> np.ndarray:
        """For each face how much it looks away from a point."""
        return np.array([np.cross(face[1] - face[0], face[2] - face[0]) @ (face.mean(axis=0) - middle) for face in split(mesh)])

    def test_the_bars_of_the_truss(self):
        for end in ((9.0, 8.0, 0.0), (9.0, -8.0, 0.0)):
            mesh = Mesh(uvs=True, colors=True)
            rainbow_mesh._bar(Frame(mesh, 0.0, 0.0, (1.0, 0.0), "bar"), (0.0, 0.0, 0.0), end, 0.75, 0.7, (0, 0, 0))
            self.assertGreater(self.looks_away(mesh, np.array(end) / 2).min(), 0)

    def test_the_bank_under_a_way(self):
        mesh = Mesh(uvs=True, colors=True)
        path = [[x, 0.0, y, 0.0, 1.0] for x, y in ((0.0, 3.0), (30.0, 4.0), (60.0, 5.0))]
        skyway_mesh.skyway(mesh, {"kind": "road", "half": 4.2, "deep": 1.4, "side": 1.0, "path": path, "piers": [], "frames": [],
                                  "banks": [[0, 2]], "ends": [True, True]})
        sides = [away for face, away in zip(split(mesh), self.looks_away(mesh, (30.0, 1.0, 0.0))) if face[:, 1].min() == 0 and np.ptp(face[:, 0]) > 1]
        self.assertEqual(len(sides), 4)
        self.assertGreater(min(sides), 0)

    def test_the_crown_of_a_tower_from_outside_and_from_within(self):
        turn = -np.linspace(0.0, 2 * np.pi, 12, endpoint=False)
        rings = [[(r * np.cos(k), r * np.sin(k)) for k in turn] for r in (20.0, 24.0, 18.0)]
        spec = {"key": "bud", "rings": rings, "heights": [0.0, 40.0], "crown": [90.0 + 6.0 * np.cos(k) for k in turn], "rgb": (0, 0, 0)}
        mesh = Mesh(uvs=True, colors=True)
        landmarks_roppongi.bud_tower(mesh, spec)
        away = self.looks_away(mesh, (0.0, 45.0, 0.0))
        glass, within = away[:24], away[24:36]
        self.assertEqual((np.sign(glass).tolist(), np.sign(within).tolist()), ([1.0] * 24, [-1.0] * 12))

    def test_the_glass_of_a_wave_from_outside_all_along(self):
        # its line runs from west to east, with a step back
        line = [(0.0, 0.0), (3.0, 3.0), (2.8, 4.0), (14.0, 9.0), (30.0, 2.0)]
        mesh = Mesh(uvs=True, colors=True)
        landmarks_nogizaka.glass_wave(mesh, {"line": line, "back": -6.0, "height": 21.0})
        glass = [face for face in split(mesh) if np.ptp(face[:, 1]) == 21.0]
        self.assertEqual([(face[0, 0], face[1, 0]) for face in glass], [(a[0], b[0]) for a, b in zip(line, line[1:])])

    def test_a_roof_from_below(self):
        steps = np.linspace(0.0, 2 * np.pi, 16, endpoint=False) + 0.1
        ways = [(np.cos(turn) * np.cos(up), np.sin(up), np.sin(turn) * np.cos(up)) for turn in steps for up in (0.2, 0.5, 1.0, 1.5)]
        spots = [(x, 0.0, z) for x in np.arange(-24.13, 25.0, 2.0) for z in np.arange(-20.17, 21.0, 2.0)]
        for hip, lift in ((0.45, 0.6), (0.0, 0.6), (0.0, 0.0)):
            mesh = Mesh(uvs=True, colors=True)
            Roof(Frame(mesh, 0.0, 0.0, (1.0, 0.0), "roof"), -9.0, 9.0, -6.0, 6.0, 5.0, 9.0, lift=lift, hip=hip).build(*[(0, 0, 0)] * 3)
            tree = tree_of(mesh)
            looks = [(tree.ray_cast(spot, way)[1], way) for spot in spots for way in ways]
            from_behind = [np.dot(normal, way) > 0 for normal, way in looks if normal]
            self.assertGreater(len(from_behind), 2000)
            # a few go along an edge
            self.assertLess(np.mean(from_behind), 0.01, (hip, lift))


class Sights(unittest.TestCase):
    def test_nobody_walks_through_their_walls(self):
        house = lambda at: {"y0": 0, "geom": shapely.box(at[0] - 9, at[1] - 9, at[0] + 9, at[1] + 9)}
        site = Site([house(monuments_nogizaka.MUSEUM), house(monuments_mita.LIBRARY)], [], None, None)
        with mock.patch.object(monuments_shiba, "mapped", lambda _: rectangle(monuments_shiba.TOWER, monuments_shiba.TOWER_FACING, (20.0, 20.0))):
            sights = [(monuments_shiba.tokyo_tower()[0], landmarks_shiba), (monuments_shiba.sangedatsumon(), landmarks_shiba)]
        sights += [(monuments_nogizaka.museum(site), landmarks_nogizaka), (monuments_mita.library(site), villas)]
        for sight, drawn_by in sights:
            mesh = Mesh(uvs=True, colors=True)
            drawn_by.BUILDERS[sight.model](mesh, sight.spec)
            parts = [between(face, *BODY) for face in split(mesh)]
            walls = shapely.union_all([shapely.MultiPoint(part).convex_hull for part in parts if len(part)])
            solid = shapely.union_all([plan for plan, top in sight.solids if top > BODY[1]])
            with self.subTest(sight.model):
                self.assertGreater(walls.length, 50)
                self.assertLess(walls.difference(solid.buffer(0.7)).length, 0.1)


class WaysInTheAir(unittest.TestCase):
    def test_no_piece_and_no_pier_is_missing_where_two_areas_meet(self):
        x = np.arange(0.0, 900.0, skyways.STEP)
        way = skyways.Way("beams", np.column_stack((x, np.zeros(len(x)), np.full(len(x), 8.0))))
        # some of these seams go through a point of the way
        for seam in range(400, 450, 5):
            pieces = []
            for area in (shapely.box(-1, -9, seam, 9), shapely.box(seam, -9, 901, 9)):
                with mock.patch.multiple(skyways, ways=lambda: [way], bounds_box=lambda _=0.0: area, _stations=lambda: []):
                    pieces += skyways.models(shapely.Polygon(), shapely.Polygon(), [])
            paths = [piece.spec["path"] for piece in pieces]
            self.assertEqual([path[0] for path in paths[1:]], [path[-1] for path in paths[:-1]])
            self.assertEqual((paths[0][0][0], paths[-1][-1][0]), (x[0], x[-1]))
            gaps = np.diff([pier["legs"][0][0] for piece in pieces for pier in piece.spec["piers"]]) / skyways.SPAN
            self.assertGreaterEqual(gaps.min(), 0.5, seam)
            self.assertLessEqual(gaps.max(), 1.5, seam)

    def test_a_station_over_the_trains_stands_on_something(self):
        x = np.arange(0.0, 200.0, skyways.STEP)
        way = skyways.Way("guideway", np.column_stack((x, np.zeros(len(x)), np.full(len(x), 7.5))))
        ceiling = skyways._ceiling(way, 25)
        station = lambda y0, z0, z1: {"y0": y0, "y1": ceiling + 6, "geom": shapely.box(70, z0, 130, z1)}
        over, beside = station(ceiling, -2.0, 1.5), [station(0, -9, -4.5), station(0, 4.5, 9)]
        for houses, count in (([over], 8), ([over, *beside], 0)):
            with mock.patch.multiple(skyways, ways=lambda: [way], _stations=lambda: [("台場", way, 25)],
                                     bounds_box=lambda _=0.0: shapely.box(-1, -9, 200, 9)):
                pieces = skyways.models(shapely.Polygon(), shapely.Polygon(), houses)
            frames = [frame for piece in pieces for frame in piece.spec["frames"]]
            self.assertEqual([(70 <= x <= 130, top) for x, *_, top in frames], [(True, ceiling)] * count)
            mesh = Mesh(uvs=True, colors=True)
            for piece in pieces:
                skyway_mesh.skyway(mesh, piece.spec)
            self.assertAlmostEqual(max(face[:, 1].max() for face in split(mesh)), ceiling if count else 8.5)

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

    def test_a_back_street_has_bars_and_homes(self):
        # where the survey knows that people live there, and where it knows nothing
        for usage in ("住宅", None):
            styles = [buildings.look_of(f"house {n}", usage, 7, shapely.box(9e3, 9e3, 9e3 + 9, 9e3 + 9))[0] for n in range(400)]
            self.assertEqual(set(styles), {HOUSE, HOME})
            self.assertAlmostEqual(styles.count(HOUSE) / len(styles), buildings.BARS, delta=0.07)
        shop = buildings.look_of("house 1", "店舗等併用住宅", 7, shapely.box(9e3, 9e3, 9e3 + 9, 9e3 + 9))[0]
        self.assertEqual(shop, HOUSE)

    def test_a_bar_is_at_a_street_and_in_no_garden(self):
        house = {"style": HOUSE, "tint": (0, 0, 0)}
        solids = [{**house, "key": f"{x} {z}", "geom": shapely.box(x, z, x + 8, z + 8)} for x, z in ((0, 4), (0, 40), (20, 4))]
        buildings.close_bars(solids, [(shapely.LineString([(-50, 0), (50, 0)]), 2.5)], shapely.box(18, 2, 60, 60))
        self.assertEqual([solid["style"] for solid in solids], [HOUSE, HOME, HOME])


class Precincts(unittest.TestCase):
    def test_a_temple_has_a_hall_for_each_wing(self):
        wings = shapely.union_all([shapely.box(0, 0, 24, 12), shapely.box(24, 3, 34, 9)])
        for turn in (0, 25):
            footprint = shapely.affinity.rotate(wings, turn, origin=(0, 0))
            halls = [rectangle(*box) for box in precincts._rectangles(footprint)]
            self.assertEqual(len(halls), 2)
            self.assertLess(halls[0].intersection(halls[1]).area, 3)
            self.assertGreater(shapely.union_all(halls).intersection(footprint).area, 0.92 * footprint.area)

    def test_one_goes_round_the_steps_and_the_posts_of_a_porch(self):
        front = (0.6, 0.8)
        for porch, count in ((False, 1), (True, 4)):
            model, ground = precincts.hall((50.0, 20.0), front, (9.0, 7.0), 5.0, 10.0, "hall", porch=porch)
            mesh = Mesh(uvs=True, colors=True)
            precincts_mesh.hall(mesh, model.spec)
            low = [shapely.MultiPoint(part).convex_hull for face in split(mesh) if len(part := between(face, 0.05, 1.6))]
            solid = shapely.union_all([plan for plan, _ in model.solids])
            self.assertEqual(len(model.solids), count)
            # nothing one could walk into, and nothing in the way that is not there
            self.assertTrue(solid.buffer(0.02).covers(shapely.union_all(low)))
            self.assertLess(solid.difference(shapely.union_all([ground, *low]).buffer(0.02)).area, 0.01)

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
