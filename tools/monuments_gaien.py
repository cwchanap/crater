"""Plan side of the models made by hand from Sendagaya to Yotsuya: where each stands and what it takes up. See
handmade.py."""
import numpy as np
import shapely

from common import overture, primary_name
from handmade import Monument, Site, rays
from monuments_shibuya import board, footprint, outline, standing_at, wall

STADIUM = "MUFGスタジアム"
# m that a bump on a round plan may be wide to be left out, and the points round it
SMOOTH, STADIUM_POINTS, GYM_POINTS = 14.0, 144, 72
# a point in the gymnasium, and the ends of the ridge of its roof
GYM, RIDGE = (1087.0, 1135.0), ((1036.0, 1104.0), (1139.0, 1167.0))
# a point in the picture gallery, the middle of the block under its dome, and the ends of its front
GALLERY, DOME, PORCH_FROM, PORCH_TO = (1548.0, 1249.0), (1551.0, 1250.0), (1549.4, 1276.3), (1569.8, 1268.2)
# points in Akasaka Palace and the porch before it, the middle of its front, and the way that faces
PALACE, PORCH, FRONT, PALACE_FACING = (2560.0, 1064.0), (2554.0, 1052.0), (2557.5, 1057.0), (0.1106, -0.9939)
# the main gate: between the inner corners of its two gatehouses
GATE = ((2500.0, 888.0), (2645.5, 905.0))


def smooth(geom):
    """A round plan without the stairs and lifts that stick out of it."""
    return shapely.Polygon(geom.exterior).buffer(-SMOOTH).buffer(SMOOTH)


def stadium() -> Monument:
    """The National Stadium. It reaches over the edge of the map, so its plan is the map's own and not the city's."""
    plan = next(row["geom"] for row in overture("building") if primary_name(row) == STADIUM)
    outer = smooth(plan)
    middle = outer.centroid.coords[0]
    ring = rays(outer, STADIUM_POINTS, middle)
    north = wall(outline(outer, 2.5), (-0.35, -1))
    return Monument("stadium", *middle, {"outer": ring, "inner": rays(shapely.Polygon(plan.interiors[0]), STADIUM_POINTS, middle)},
                    solids=[(outer, 48.0)], replaces=plan.buffer(4.0), clear=outer.buffer(5.0),
                    signs=[board(north, 0.5, 9.4, 17.0, 1.5, "国立競技場 NATIONAL STADIUM", 7, 0.8)], node="stadium")


def gymnasium(site: Site) -> Monument:
    """The Metropolitan Gymnasium: two shells of steel that meet in a ridge over a round hall."""
    solid = standing_at(site, *GYM)
    plan = smooth(solid["geom"])
    middle = plan.centroid.coords[0]
    return Monument("metro_gym", *middle, {"rim": rays(plan, GYM_POINTS, middle), "ridge": RIDGE}, solids=[(plan, 22.0)],
                    replaces=footprint(solid).buffer(1.0), clear=plan.buffer(3.0))


def picture_gallery(site: Site) -> Monument:
    """The Meiji Memorial Picture Gallery: long blank wings of granite and a dome over a porch with three arches."""
    solid = standing_at(site, *GALLERY)
    return Monument("picture_gallery", *DOME, {"ring": outline(solid["geom"], 1.0), "dome": DOME, "front": [PORCH_FROM, PORCH_TO]},
                    solids=[(solid["geom"], 16.0)], replaces=footprint(solid), clear=solid["geom"].buffer(4.0))


def palace(site: Site) -> Monument:
    """Akasaka Palace, whose two wings reach forward round its court."""
    solid, porch = standing_at(site, *PALACE), standing_at(site, *PORCH)
    plan = shapely.Polygon(solid["geom"].exterior)
    return Monument("palace", *FRONT, {"ring": outline(plan, 0.5), "front": FRONT, "facing": PALACE_FACING},
                    solids=[(plan, 21.5), (porch["geom"], 8.0)],
                    replaces=shapely.union(footprint({"geom": plan}), footprint(porch)), clear=plan.buffer(4.0))


def palace_gate() -> Monument:
    """The white iron fence with the main gate, from one gatehouse to the other."""
    line = shapely.LineString(GATE)
    middle = np.mean(GATE, axis=0)
    return Monument("palace_gate", *middle, {"from": GATE[0], "to": GATE[1]},
                    solids=[(line.buffer(0.35, cap_style="flat"), 4.0)], clear=line.buffer(4.0))


def plan(site: Site) -> list[Monument]:
    return [stadium(), gymnasium(site), picture_gallery(site), palace(site), palace_gate()]
