"""What a district adds by hand: how a model says where it stands, what it takes the place of and what is solid.

`monuments_<district>.py` plans them with shapely and `landmarks_<district>.py` builds them in Blender.
"""
from dataclasses import dataclass, field

import numpy as np
import shapely

from common import polygons

# m that the picture of a big screen stands off the wall behind it: planned by one side, framed by the other
STAND_OFF = 0.45


@dataclass
class Site:
    """The city as planned so far, for finding walls, roofs and streets by."""

    solids: list  # buildings as they are going to stand, see buildings.py
    roads: list  # streets.Road
    deck: object  # the railway's slab
    keep_open: object  # the underground station's stairwells and the ways cut through for it: nothing is built there


@dataclass
class Monument:
    """One model. Its middle (x, z) says which tile it belongs to; one that reaches as high as the buildings of the
    skyline is part of that too."""

    model: str  # the function of BUILDERS that builds it, or none where other files have it
    x: float
    z: float
    spec: dict  # what that function needs, as plain JSON
    solids: list = field(default_factory=list)  # (polygon, height) from the ground up, what one cannot walk through
    replaces: object = None  # buildings, or the parts of them, within this area are not built
    paved: object = None  # ground that becomes `path`
    clear: object = None  # ground without trees, lamps, machines and the deck's columns
    floor: object = None  # floor under a roof that one can walk, drawn lighter on the minimap
    boards: list = field(default_factory=list)  # what hangs over a way: [x, z, x, z, lower edge], for the camera to duck
    walks: list = field(default_factory=list)  # lines people follow there, flat [x, z, x, z, ...]
    signs: list = field(default_factory=list)  # lettering on it, as in world.json
    node: str = ""  # the name of a mesh of its own, for one much larger than the chunks of the city are

    @property
    def record(self) -> dict:
        """What Blender needs of it."""
        return {"model": self.model, "x": round(self.x, 2), "z": round(self.z, 2), "spec": self.spec,
                "node": self.node}


def rays(geom, count: int, middle: tuple) -> list:
    """Where `count` rays from `middle` leave a round plan, clockwise on the map: rings of the same count belong together
    point by point (masonry.skin)."""
    turn = -2 * np.pi * np.arange(count) / count
    out = []
    for way in np.stack((np.cos(turn), np.sin(turn)), 1):
        ray = shapely.LineString([middle, np.asarray(middle) + way * 1000.0]).intersection(shapely.Polygon(geom.exterior))
        end = max(shapely.get_coordinates(ray), key=lambda p: np.linalg.norm(p - middle))
        out.append(end.round(2).tolist())
    return out


def between_walls(walls, at, way, most: float) -> tuple[np.ndarray, list]:
    """For standing a gate or an arch in a street: the point midway between the walls left and right of `at`, where the
    street runs along the unit vector `way`, and the metres from `at` to either, `most` where no wall is that near.
    `walls`: the ground the buildings stand on."""
    side = np.array((-way[1], way[0]))
    reach = []
    for k in (1, -1):
        hit = shapely.LineString([at, at + side * k * most]).intersection(walls)
        reach.append(most if hit.is_empty else shapely.Point(at).distance(hit))
    return at + side * (reach[0] - reach[1]) / 2, reach


def make_way(solids: list[dict], monuments: list[Monument]) -> list[dict]:
    """The buildings without what the monuments replace."""
    gone = shapely.union_all([m.replaces for m in monuments if m.replaces is not None])
    shapely.prepare(gone)
    out = []
    for solid in solids:
        if not gone.intersects(solid["geom"]):
            out.append(solid)
            continue
        rest = polygons(solid["geom"].difference(gone), 6.0)
        out += [{**solid, "geom": part, "key": f"{solid['key']}/m{j}"} for j, part in enumerate(rest)]
    return out
