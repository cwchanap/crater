"""Tests of the Ginza Line, the ward walks and Osaka: that one bumps into what is drawn of their sights and into nothing else,
that no side of them is missing and nothing hangs in the air, and what becomes of the map's houses. Needs no downloads."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
import shapely

import landmarks_aoyama
import landmarks_asakusa
import landmarks_namba
import landmarks_nihombashi
import landmarks_shinsaibashi
import landmarks_shinsekai
import landmarks_toranomon
import landmarks_wards
import landmarks_west_wards
import mapped
import monuments_aoyama as aoyama
import monuments_asakusa as asakusa
import monuments_namba as namba
import monuments_nihombashi as nihombashi
import monuments_sensoji as sensoji
import monuments_shinsaibashi as shinsaibashi
import monuments_shinsekai as shinsekai
import monuments_toranomon as toranomon
import monuments_ueno
import monuments_wards as wards
import monuments_west_wards as west
from districts.wards import WALKS
from handmade import Monument, Site, make_way, mostly_on, rectangle
from meshes import Mesh
from test_minato import BODY, GUIDES, between, rings, split, tree_of

# m: how far a player keeps from what is solid, how near two parts are that touch, and how high the eyes are
RADIUS, TOUCH, EYES = 0.35, 0.15, 1.6


def house(at, half: tuple = (20.0, 15.0), top: float = 30.0) -> dict:
    """One of the map's."""
    return {"key": str(at), "y0": 0.0, "y1": top, "geom": rectangle(at, (1.0, 0.0), half)}


def city(*houses) -> Site:
    return Site(list(houses), [], None, None)


def sights() -> list:
    """Those that need no more of the map than the house whose place they take, here a plain one, and what draws them."""
    site = city(*(house(at, half) for at, half in (
        ((1510.0, 1715.0), (110.0, 110.0)), *((block, (9.0, 9.0)) for block in aoyama.RUGBY_BLOCKS), (aoyama.PEAK[:2], (9.0, 9.0)),
        (toranomon.KASUMIGASEKI, (42.0, 21.0)), (toranomon.KOTOHIRA_TOWER, (20.0, 20.0)), (toranomon.MORI, (110.0, 80.0)),
        (toranomon.STATION, (60.0, 50.0)), (toranomon.BUSINESS, (60.0, 50.0)), (nihombashi.MITSUKOSHI, (60.0, 40.0)),
        (nihombashi.TAKASHIMAYA, (50.0, 40.0)), (nihombashi.EXCHANGE, (40.0, 40.0)), (nihombashi.OLD_OFFICE, (30.0, 20.0)),
        (sensoji.COURT_AT, (40.0, 40.0)), (asakusa.CENTRE, (12.0, 9.0)), (asakusa.TOWER, (14.0, 14.0)),
        (namba.THEATRE, (16.0, 30.0)), (namba.WHEEL_HOUSE, (20.0, 15.0)), (shinsaibashi.STORE, (30.0, 40.0)),
        (shinsaibashi.STORE_FRONT, (8.0, 30.0)))))
    inari = aoyama.inari()
    # one walks through cloth
    inari.spec["banners"] = []
    # the tower takes the place of the map's own
    with patch.object(shinsekai, "mapped", lambda _: shapely.Point(shinsekai.TOWER).buffer(12.0)):
        tower = shinsekai.tsutenkaku()
    plans = {
        landmarks_aoyama: [aoyama.stadium(site), aoyama.rugby_ground(site), aoyama.lanterns(), aoyama.prada(site), inari],
        landmarks_toranomon: [toranomon.kasumigaseki(site), toranomon.shrine(site), toranomon.kotohira_tower(site), toranomon.hills(site)],
        landmarks_nihombashi: [nihombashi.department_stores(site), nihombashi.stock_exchange(site), nihombashi.midtown(site)],
        landmarks_asakusa: [sensoji.thunder_gate(), sensoji.shops(), sensoji.treasure_gate(), sensoji.main_hall(), sensoji.pagoda(site),
                            sensoji.halls(), sensoji.small_things(), asakusa.tourist_centre(site), asakusa.across_the_river(site),
                            asakusa.bridge(), asakusa.chef()],
        landmarks_namba: [namba.theatre(site), namba.wheel_tower(site), namba.hozenji(site)],
        landmarks_shinsaibashi: [shinsaibashi.store(site), shinsaibashi.park()],
        landmarks_shinsekai: [tower],
    }
    return [(sight, drawn_by) for drawn_by, planned in plans.items() for plan in planned for sight in (plan if isinstance(plan, list) else [plan])]


def ward_buildings():
    # Stand in for the surveyed roofs used by the sports halls, ship and bridge.
    roofs = [house(at) for at in ((8481, 5179), (10364, 4298), (10701, 4705), (8105, 5952), (8119, 2512), (7161, 3572))]
    site = city(*roofs)
    street = {"geom": shapely.LineString([(1500, 8297), (1600, 8323)]), "names": {"primary": "戸越銀座通り"}, "class": "residential"}
    for name in WALKS:
        # a straight piece of the tram's tracks at each of its stops
        rails = [{"geom": shapely.LineString([(x, z - 30), (x, z + 30)]), "names": None, "class": "tram"}
                 for _, (x, z) in west.TRAM_STOPS.get(name, ())]
        with patch.object(wards, "NAME", name), patch.object(west, "overture", return_value=[street, *rails]), \
                patch.object(monuments_ueno, "overture", return_value=[street]):
            models = wards.models(site)
        for sight in models:
            # Bridges have walkable decks and the ship uses the surveyed hull.
            if sight.model in {"kachidoki", "triton_bridge", "meiji_maru"}:
                continue
            if sight.solids and sight.model in landmarks_wards.BUILDERS:
                yield sight, landmarks_wards


def spread(held: np.ndarray, links: list) -> np.ndarray:
    """What of all faces hangs together with those that are held, directly or through others, by pairs of faces that touch."""
    a, b = np.reshape(links, (-1, 2)).T
    while True:
        more = held.copy()
        more[a[held[b]]] = more[b[held[a]]] = True
        if (more == held).all():
            return held
        held = more


def in_the_air(mesh: Mesh) -> list[np.ndarray]:
    """The faces that neither stand on the ground nor hang together, by themselves or through others, with what does."""
    faces, drawn, first = split(mesh), tree_of(mesh), {}
    # one stands on a roof
    ground = max(min(face[:, 1].min() for face in faces), 0.0) + 0.25
    held = np.array([face[:, 1].min() < ground for face in faces])
    # by a corner they share, or because one goes through the other
    links = [(i, first.setdefault(tuple(corner), i)) for i, face in enumerate(faces) for corner in face.round(2).tolist()] + drawn.overlap(drawn)
    held = spread(held, links)
    # or because they touch
    for i in np.flatnonzero(~held).tolist():
        edges = shapely.get_coordinates(shapely.segmentize(shapely.LinearRing(faces[i]), TOUCH), include_z=True)
        links += [(i, other) for spot in [*edges.tolist(), faces[i].mean(axis=0).tolist()] for *_, other, _ in drawn.find_nearest_range(spot, TOUCH)]
    return [faces[i] for i in np.flatnonzero(~spread(held, links))]


def draw(sight, drawn_by):
    mesh = Mesh(uvs=True, colors=True)
    drawn_by.BUILDERS[sight.model](mesh, sight.spec)
    # as the game gets it
    solid = shapely.union_all(rings([row for row in mapped.outlines(sight.solids) if row[0] > BODY[0]]))
    return sight, mesh, solid.buffer(0)


class Sights(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.drawn = [draw(*plan) for plan in sights()]
        wards = [draw(*plan) for plan in ward_buildings()]
        cls.buildings = cls.drawn + wards
        cls.drawn = cls.drawn + [drawn for drawn in wards if drawn[0].model in landmarks_west_wards.BUILDERS]

    @staticmethod
    def walls(mesh: Mesh, low: float, high: float) -> list:
        """The ground under what of each face is between two heights."""
        return [shapely.MultiPoint(part).convex_hull for face in split(mesh) if len(part := between(face, low, high))]

    def test_nobody_walks_through_their_walls(self):
        for sight, mesh, solid in self.buildings:
            # an outline has fewer corners than what is drawn
            reach = solid.buffer(RADIUS + 0.1)
            ways = [wall.difference(reach) for wall in self.walls(mesh, *BODY)]
            with self.subTest(sight.model):
                self.assertEqual([way.centroid.wkt for way in ways if way.length > 0.05], [])

    def test_nobody_is_stopped_by_what_is_not_there(self):
        for sight, mesh, solid in self.buildings:
            near = shapely.union_all([wall.buffer(2 * RADIUS, quad_segs=2) for wall in self.walls(mesh, 0.1, 2.0)])
            with self.subTest(sight.model):
                self.assertLess(solid.boundary.difference(near).length, 0.05)

    def test_no_side_is_missing(self):
        # through a gap, or a side that faces inwards, one sees the back of the far side
        rng = np.random.default_rng(7)
        for sight, mesh, solid in self.drawn:
            corners, drawn = np.array(mesh.pos), tree_of(mesh)
            low, high = corners.min(axis=0)[[0, 2]] - 12.0, corners.max(axis=0)[[0, 2]] + 12.0
            spots = rng.uniform(low, high, (12000, 2))
            eyes = np.insert(spots[~shapely.contains_xy(solid.buffer(RADIUS), *spots.T)][:4000], 1, EYES, axis=1)
            aims = corners[rng.integers(len(corners), size=(2, len(eyes)))]
            looks = [(drawn.ray_cast(eye, way), way) for eye, way in zip(eyes.tolist(), (aims[0] * 0.9 + aims[1] * 0.1 - eyes).tolist())]
            seen = [(at, normal.dot(way) > 0, way) for (at, normal, *_), way in looks if at]
            # a thin sheet has a side for each way
            backs = [at for at, back, way in seen if back and all(side.dot(way) > 0 for _, side, *_ in drawn.find_nearest_range(at, 0.02))]
            with self.subTest(sight.model):
                self.assertGreater(len(seen), 1000)
                self.assertLess(len(backs) / len(seen), 0.005)

    def test_nothing_hangs_in_the_air(self):
        for sight, mesh, _ in self.drawn:
            with self.subTest(sight.model):
                self.assertEqual([face.mean(axis=0).round(1).tolist() for face in in_the_air(mesh)], [])


class Houses(unittest.TestCase):
    """The map's own, where something else stands."""

    def test_one_that_is_mostly_under_a_sight_goes_whole(self):
        houses = [house((x, 0.0), (5.0, 5.0)) for x in (0.0, 13.0, 40.0)]
        ground = shapely.box(-3.0, -10.0, 10.0, 10.0)
        sight = Monument("", 0.0, 0.0, {}, replaces=shapely.union(ground, mostly_on(city(*houses), ground)))
        self.assertEqual([one["geom"].bounds for one in make_way(houses, [sight])], [(10.0, -5.0, 18.0, 5.0), (35.0, -5.0, 45.0, 5.0)])

    def test_what_spans_a_street_leaves_the_street_open(self):
        # the map has it as a piece on the ground at either side
        site = city(*(house(at, (2.0, 2.0)) for halves in (*nihombashi.STORE_BRIDGES, nihombashi.GALLERIA) for at in halves))
        spans = [*nihombashi.store_bridges(site), nihombashi.galleria(site)]
        self.assertEqual(make_way(site.solids, spans), [])
        for span in spans:
            mesh = Mesh(uvs=True, colors=True)
            landmarks_nihombashi.BUILDERS[span.model](mesh, span.spec)
            corners = np.array(mesh.pos)
            with self.subTest(span.model):
                self.assertEqual(span.solids, [])
                self.assertGreater(corners[:, 1].min(), 5.0)
                self.assertTrue(shapely.MultiPoint(corners[:, [0, 2]]).convex_hull.buffer(0.1).contains(span.replaces))

    def test_walls_stand_in_under_their_roof_as_far_as_the_house_allows(self):
        block = shapely.box(0.0, 0.0, 12.0, 9.0)
        self.assertEqual(sensoji.under_eaves(block)[0], 0.9)
        for wing, eaves in ((1.5, 0.6), (1.0, 0.3), (0.5, 0.1)):
            self.assertEqual(sensoji.under_eaves(shapely.union(block, shapely.box(12.0, 3.0, 16.0, 3.0 + wing)))[0], eaves, wing)

    def test_the_next_districts_count_as_far_as_they_reach_over_the_seam(self):
        with tempfile.TemporaryDirectory() as folder:
            guide = Path(folder) / "guide.json"
            guide.write_text(json.dumps({"polygons": [[12.0, -5, 0, 5, 0, 5, 8, -5, 8], [9.0, -30, 0, -20, 0, -20, 8]]}))
            over = mapped.across_the_seams([guide], shapely.box(0.0, -50.0, 100.0, 50.0))
        self.assertEqual([(part.bounds, height) for part, height in over], [((0.0, 0.0, 5.0, 8.0), 12.0)])

    def test_no_path_tree_or_lamp_is_in_a_house_of_the_next_district(self):
        for name in ("aoyama", "toranomon", "nihombashi", "asakusa"):
            guide = GUIDES[name]
            solids = shapely.STRtree([ring for other, theirs in GUIDES.items() if other != name for ring in rings(theirs["polygons"])])
            things = [shapely.LineString(np.reshape(walk, (-1, 2))) for walk in guide["walks"]]
            things += [shapely.Point(x, z) for kind in ("tree", "lamp") for x, z, _ in np.reshape(guide[kind], (-1, 3)).tolist()]
            self.assertGreater(len(things), 500, name)
            self.assertEqual([things[i].wkt for i in solids.query(things, predicate="intersects")[0]], [], name)
