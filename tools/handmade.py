"""What a district adds by hand: how a model says where it stands, what it takes the place of and what is solid.

`monuments_<district>.py` plans them with shapely and `landmarks_<district>.py` builds them in Blender.
"""
from dataclasses import dataclass, field

import numpy as np
import shapely

from common import overture, polygons, primary_name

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
    stands_for: list = field(default_factory=list)  # the keys of whole buildings that it is the model of
    paved: object = None  # ground that becomes `path`
    gravel: object = None  # ground that becomes `gravel`, but for what is paved and the pavement along streets
    lawn: object = None  # ground that the model brings itself, in place of the city's: grass on the map
    clear: object = None  # ground without trees, lamps, machines and the deck's columns
    floor: object = None  # floor under a roof that one can walk, drawn lighter on the minimap
    overhead: object = None  # what of it is up in the air, for the minimap
    boards: list = field(default_factory=list)  # what hangs over a way: [x, z, x, z, lower edge], for the camera to duck
    walks: list = field(default_factory=list)  # lines people follow there, flat [x, z, x, z, ...]
    signs: list = field(default_factory=list)  # lettering on it, as in world.json
    roofs: list = field(default_factory=list)  # (polygon, height of its underside), for the camera to stay under
    lamps: list = field(default_factory=list)  # (x, z) of what lights the ground at night
    ginkgos: list = field(default_factory=list)  # (x, z, scale) of those it plants, golden, in place of the city's own trees
    node: str = ""  # the name of a mesh of its own, for one much larger than the chunks of the city are

    @property
    def record(self) -> dict:
        """What Blender needs of it."""
        return {"model": self.model, "x": round(self.x, 2), "z": round(self.z, 2), "spec": self.spec,
                "node": self.node}


def mapped(where: str | tuple):
    """The outline of a building as the map has it, its courts filled: the one of a name, or the smallest round a point."""
    named = isinstance(where, str)
    rows = [row["geom"] for row in overture("building") if (primary_name(row) == where if named else row["geom"].contains(shapely.Point(where)))]
    return shapely.Polygon(min(rows, key=lambda geom: 0.0 if named else geom.area).exterior)


def rectangle(middle, along, half: tuple):
    """The one that reaches half[0] to either side of its middle along the unit vector `along`, and half[1] across it."""
    u = np.asarray(along)
    v = np.array((-u[1], u[0]))
    return shapely.Polygon([np.asarray(middle) + u * i * half[0] + v * j * half[1] for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def seen_from(plan, facing: tuple) -> tuple[list, list]:
    """The middle of the rectangle round a plan, and half its width and depth as one who stands before its front sees it."""
    middle = np.asarray(shapely.minimum_rotated_rectangle(plan).centroid.coords[0])
    n = np.asarray(facing)
    away = np.asarray(plan.exterior.coords) - middle
    half = np.abs(away @ np.array((n[1], -n[0]))).max(), np.abs(away @ n).max()
    return middle.round(2).tolist(), [round(float(v), 2) for v in half]


def beside(middle, axis, s: float, t: float) -> tuple[float, float]:
    """The point `s` m along a model's axis and `t` m before it, as drawing.Frame has them."""
    x, z = np.asarray(middle) + np.asarray(axis) * s + np.array((-axis[1], axis[0])) * t
    return (round(float(x), 2), round(float(z), 2))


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


def mostly_on(site: Site, ground):
    """The buildings with more than half of themselves on some ground, whole: what stood out of a model there is no house of its own."""
    shapely.prepare(ground)
    shapes = [solid["geom"] for solid in site.solids if ground.intersects(solid["geom"])]
    return shapely.union_all([shape.buffer(0.1) for shape in shapes if shape.intersection(ground).area > shape.area / 2])


def make_way(solids: list[dict], monuments: list[Monument]) -> list[dict]:
    """The buildings without what the monuments replace."""
    gone = shapely.union_all([m.replaces for m in monuments if m.replaces is not None])
    shapely.prepare(gone)
    known = {key for m in monuments for key in m.stands_for}
    out = []
    for solid in solids:
        if solid["key"] in known:
            continue
        if not gone.intersects(solid["geom"]):
            out.append(solid)
            continue
        rest = polygons(solid["geom"].difference(gone), 6.0)
        out += [{**solid, "geom": part, "key": f"{solid['key']}/m{j}"} for j, part in enumerate(rest)]
    return out
