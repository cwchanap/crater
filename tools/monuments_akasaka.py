"""Plan side of the models made by hand round Akasaka-mitsuke: where each stands and what it takes up. See handmade.py."""
import numpy as np
import shapely

from handmade import Monument, Site

# the two edges of Benkei-bashi's roadway, from north to south
BRIDGE = (((3220.1, 1216.5), (3222.7, 1257.4)), ((3241.6, 1215.1), (3244.3, 1256.0)))
# Hie Shrine: the great torii at the foot of the steps from Sotobori-dori and the way they climb
TORII, STEPS = (3548.0, 1801.0), (0.0995, -0.995)
# its hall and the gate, which face each other over the court: the middle, the way each is long, half its length and depth, and
# the height of its eaves
HALLS = [((3532.0, 1697.0), (-0.069, 0.9976), (14.5, 12.0), 5.6), ((3585.5, 1702.0), (-0.105, 0.9945), (9.5, 4.6), 5.2)]


def bridge() -> Monument:
    """Benkei-bashi's parapets with their bronze caps, as on the bridges of Kyoto."""
    (x0, z0), (x1, z1) = np.mean(BRIDGE, axis=0)
    solids = [(shapely.LineString(edge).buffer(0.25, cap_style="flat"), 1.3) for edge in BRIDGE]
    return Monument("benkei_bridge", (x0 + x1) / 2, (z0 + z1) / 2, {"edges": BRIDGE}, solids=solids,
                    clear=shapely.MultiLineString(BRIDGE).buffer(3.0))


def torii() -> Monument:
    """The shrine's own kind of torii, with a gable on top."""
    side = np.array((-STEPS[1], STEPS[0]))
    legs = [np.asarray(TORII) + side * k * 3.4 for k in (-1, 1)]
    return Monument("sanno_torii", *TORII, {"at": TORII, "axis": side.tolist()}, solids=[(shapely.Point(p).buffer(0.5, quad_segs=2), 7.0) for p in legs],
                    clear=shapely.LineString(legs).buffer(5.0))


def shrine() -> Monument:
    """The hall on the hill and the gate before its court, vermilion under green copper."""
    boxes = []
    for middle, axis, half, eave in HALLS:
        u = np.asarray(axis)
        side = np.array((-u[1], u[0]))
        ring = [np.asarray(middle) + u * i * half[0] + side * j * half[1] for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        boxes.append((shapely.Polygon(ring), {"middle": middle, "axis": axis, "half": half, "eave": eave}))
    ground = shapely.union_all([ring for ring, _ in boxes])
    return Monument("hie_shrine", *HALLS[0][0], {"halls": [spec for _, spec in boxes]}, solids=[(ring, 5.0) for ring, _ in boxes],
                    replaces=ground.buffer(1.5), clear=ground.buffer(3.0))


def plan(_: Site) -> list[Monument]:
    return [bridge(), torii(), shrine()]
