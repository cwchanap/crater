"""Tests of what carries the expressway, and of the faces of the models made by hand. Needs no downloads."""
import unittest

import numpy as np
import shapely

from expressway import LEG, _pier
from landmarks_shibuya import parapet
from meshes import Mesh


class Piers(unittest.TestCase):
    def test_a_frames_beam_covers_both_its_legs(self):
        a, b, across = np.array((-8.0, 0.0)), np.array((8.0, 0.0)), np.array((1.0, 0.0))
        # the street under the deck is taken, up to just inside its edge and out to beyond it
        for street in (6.0, 8.0, 10.0):
            legs, ends = _pier(a, b, across, shapely.box(-street, -5.0, street, 5.0))
            for (x, _, _), end, edge in zip(legs, ends, (a, b)):
                self.assertGreater(abs(x), street + LEG)
                self.assertAlmostEqual(abs(end[0]), max(abs(x) + LEG, abs(edge[0])))


class Parapet(unittest.TestCase):
    def test_is_seen_from_either_side(self):
        mesh = Mesh()
        parapet(mesh, [(0.0, 0.0), (0.0, 10.0), (10.0, 10.0), (10.0, 0.0)], 5.0, 1.0, (200, 200, 200))
        seen, start = {"in": 0, "out": 0}, 0
        for size in mesh.sizes:
            pts, start = np.array(mesh.pos[start:start + size], float), start + size
            normal = np.cross(pts[1] - pts[0], pts[2] - pts[0])
            away = (pts.mean(axis=0) - (5.0, 5.5, 5.0)) @ normal / np.linalg.norm(normal)
            # the long sides are the only faces that look at the middle or away from it from near the edge
            if abs(normal[1]) < 1e-6 and abs(away) > 4.0 and np.ptp(pts, axis=0).max() > 5.0:
                seen["out" if away > 0 else "in"] += 1
        self.assertEqual(seen, {"in": 4, "out": 4})


if __name__ == "__main__":
    unittest.main()
