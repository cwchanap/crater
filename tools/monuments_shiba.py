"""Plan side of the sights made by hand round Shiba Park: Tokyo Tower, and Zojoji with its gates, its bell and its hall. See
handmade.py."""
import numpy as np
import shapely

from handmade import Monument, Site, mapped, rectangle, seen_from
from monuments_shibuya import board, outline, wall
from precincts import torii

# the middle of Tokyo Tower, and the way its front looks
TOWER, TOWER_FACING = (4063.7, 3484.9), (-0.559, 0.829)
# m: how far the blocks under its feet stand from the middle to either side, and half their width; the height of the building
# between them
FEET, FOOT, FOOT_TOWN = 41.4, 3.6, 21.0
# m: where the arches from foot to foot come down: how far along a side from its middle, how far out, and half the room they take
ARCH, SIDE, LEG = 34.5, 41.6, (1.1, 0.8)
# Zojoji looks east, down the street through both of its gates
EAST = (0.993, 0.118)
# the two rows of small stone figures beside Ankokuden: where they begin and end
JIZO = ((4343.0, 3583.6), (4308.0, 3579.4))
LANTERNS = 5
ATAGO = (4396.0, 2814.0)


def _axis(facing: tuple) -> np.ndarray:
    """To the right of one who stands before the front."""
    return np.array((facing[1], -facing[0]))


def tokyo_tower() -> list[Monument]:
    """The tower with the building between its feet, and the finer half of its lattice as a mesh of its own."""
    town = mapped("東京タワー")
    ring = outline(town, 1.5)
    u, v = _axis(TOWER_FACING), np.asarray(TOWER_FACING)
    at = lambda s, t, half: [rectangle(np.asarray(TOWER) + u * i * s + v * j * t, u, half) for i in (-1, 1) for j in (-1, 1)]
    feet = at(FEET, FEET, (FOOT, FOOT))
    legs = [*at(ARCH, SIDE, LEG), *at(SIDE, ARCH, LEG[::-1])]
    spec = {"middle": TOWER, "facing": TOWER_FACING, "ring": ring, "town": FOOT_TOWN, "feet": FEET, "foot": FOOT}
    signs = [board(wall(ring, tuple(k * v)), 0.5, 15.6, 22.0, 2.6, "TOKYO TOWER", 0, 0.3) for k in (-1, 1)]
    signs += [board(wall(ring, tuple(k * v)), 0.5, 5.2, 12.0, 1.5, "東京タワー フットタウン", 0, 0.3) for k in (-1, 1)]
    # on the map a small house stands at each foot, up to 3 m further out
    whole = Monument("tokyo_tower", *TOWER, spec, solids=[(town, FOOT_TOWN), *((foot, 14.0) for foot in feet + legs)],
                     replaces=shapely.union_all([town.buffer(0.5), *(foot.buffer(3.0) for foot in feet)]),
                     clear=shapely.union_all([town, *feet, *legs]).buffer(3.0), signs=signs)
    return [whole, Monument("tokyo_tower_lattice", *TOWER, spec, node="fine_tokyo_tower")]


def zojoji() -> list[Monument]:
    """The main hall on its platform, the court before it, the bell and the small stone figures."""
    plan = mapped("大殿")
    middle, half = seen_from(plan, EAST)
    front, u = np.asarray(EAST), _axis(EAST)
    platform = rectangle(middle, u, half)
    foot = np.asarray(middle) + front * half[1]
    steps = rectangle(foot + front * 2.6, u, (11.0, 2.6))
    gate = np.asarray(seen_from(mapped("三解脱門"), EAST)[0])
    way = shapely.LineString([foot, gate + front * 14.0])
    court = way.buffer(5.0, cap_style="flat").union(rectangle(foot + front * 14.0, u, (27.0, 14.0)))
    hall = Monument("daiden", *middle, {"middle": middle, "facing": EAST, "half": half}, solids=[(platform, 24.0), (steps, 2.4)],
                    replaces=plan.buffer(2.0), paved=court, gravel=way.buffer(17.0, cap_style="flat"), clear=court.union(platform.buffer(4.0)),
                    walks=[[*(foot + front * 9.0 + u * k).round(2).tolist(), *(gate - front * 8.0 + u * k).round(2).tolist()] for k in (-3.2, 3.2)])
    out = [hall]
    burner = foot + front * 16.0
    lanterns = [(foot + front * (30.0 + 13.0 * i) + u * k * 7.4).round(2).tolist() for i in range(LANTERNS) for k in (-1, 1)]
    out.append(Monument("temple_court", *burner, {"burner": burner.round(2).tolist(), "facing": EAST, "lanterns": lanterns},
                        solids=[(shapely.Point(burner).buffer(1.3, quad_segs=2), 2.2), *((shapely.Point(p).buffer(0.6, quad_segs=1), 2.6) for p in lanterns)],
                        clear=shapely.MultiPoint([burner, *lanterns]).buffer(3.0)))
    tower = mapped("鐘楼堂")
    at, size = seen_from(tower, EAST)
    out.append(Monument("bell_tower", *at, {"middle": at, "facing": EAST, "half": size}, solids=[(rectangle(at, u, (size[0] - 1.6, size[1] - 1.6)), 8.0)],
                        replaces=tower.buffer(1.0), clear=tower.buffer(2.0)))
    row = shapely.LineString(JIZO)
    out.append(Monument("jizo", *row.centroid.coords[0], {"rows": [list(JIZO)], "facing": (-0.118, 0.993)}, solids=[(row.buffer(0.7, cap_style="flat"), 1.0)],
                        clear=row.buffer(2.0)))
    return out


def sangedatsumon() -> Monument:
    """The great red gate of 1622, of two storeys, with a stair in a small building at either end; one walks through it."""
    plan = mapped("三解脱門")
    middle, _ = seen_from(plan, EAST)
    u = _axis(EAST)
    side = lambda s, half, deep: rectangle(np.asarray(middle) + u * s, u, (half, deep))
    whole = side(0.0, 28.0, 9.0)
    # its closed bays, the walls beside it and the small buildings
    ends = [solid for k in (-1, 1) for solid in ((side(k * 7.6, 2.0, 4.4), 9.0), (side(k * 12.8, 3.2, 0.45), 3.0), (side(k * 20.6, 5.0, 3.6), 9.0))]
    posts = [(side(k * 1.95, 0.45, 0.45 + 3.9), 6.0) for k in (-1, 1)]
    return Monument("sangedatsumon", *middle, {"middle": middle, "facing": EAST}, solids=ends + posts, replaces=whole.buffer(1.5), paved=whole,
                    clear=whole.buffer(4.0), floor=side(0.0, 5.6, 4.4), overhead=side(0.0, 13.6, 8.2))


def daimon() -> Monument:
    """The gate over the street that gives the quarter its name."""
    middle = seen_from(mapped("増上寺大門"), EAST)[0]
    u = _axis(EAST)
    legs = [rectangle(np.asarray(middle) + u * k * 6.6, u, (0.6, 1.5)) for k in (-1, 1)]
    return Monument("daimon", *middle, {"middle": middle, "facing": EAST, "half": 6.6}, solids=[(leg, 7.0) for leg in legs],
                    replaces=mapped("増上寺大門").buffer(3.5), clear=shapely.union_all(legs).buffer(3.0), overhead=rectangle(middle, u, (8.6, 2.6)))


def plan(_: Site) -> list[Monument]:
    # Atago Shrine's torii stands on the street, at the foot of its hill
    return [*tokyo_tower(), *zojoji(), sangedatsumon(), daimon(), torii(ATAGO, EAST, 5.2, 6.2, "vermilion")]
