"""Plan side of the models made by hand round Kamata: where each stands and what it takes up. See handmade.py."""
import numpy as np
import shapely

from common import overture, primary_name
from districts.kamata import ARCADE
from handmade import Monument, Site
from monuments_shinjuku import _sign
from monuments_ueno import street_arch

MALL, MALL_ARCH = "梅屋敷 梅交会商店街 (ぷらもーる梅屋敷)", (2338.0, 13575.5)
# m from the middle of the arcade's lane to its posts and to the edge of its roof, the height of the eaves and between
# two pairs of posts
POSTS, EAVES, SPRING, BAY = 3.0, 3.5, 7.4, 9.0


def arcade() -> Monument:
    """The roof over Asuto's lane, on slim posts along both sides."""
    street, (west, east) = ARCADE
    lane = next(r["geom"] for r in overture("segment") if primary_name(r) == street)
    lane = shapely.LineString(np.asarray(lane.intersection(shapely.box(west, 14000, east, 14500)).coords)).simplify(1.0)
    a, b = np.asarray(lane.coords[0]), np.asarray(lane.coords[-1])
    if a[0] > b[0]:
        a, b = b, a
    length = float(np.linalg.norm(b - a))
    u = (b - a) / length
    side = np.array((-u[1], u[0]))
    count = round(length / BAY)
    posts = [a + u * i * length / count + side * k * POSTS for i in range(count + 1) for k in (-1, 1)]
    signs = [_sign("あすと商店街", p + n * 0.35, n, 6.1, 5.0, 1.0, 3) for p, n in ((a, -u), (b, u))]
    signs += [_sign("京急蒲田 あすと", a + u * s, n, 5.6, 3.2, 0.6, 5) for s in np.arange(27.0, length - 10, 36.0) for n in (u, -u)]
    x, z = (a + b) / 2
    straight = shapely.LineString([a, b])
    return Monument("lane_roof", float(x), float(z),
                    {"from": a.round(2).tolist(), "to": b.round(2).tolist(), "posts": POSTS, "eaves": EAVES, "spring": SPRING, "bays": count},
                    solids=[(shapely.Point(p).buffer(0.16, quad_segs=1), SPRING) for p in posts],
                    replaces=straight.buffer(EAVES, cap_style="flat"), paved=straight.buffer(EAVES, cap_style="flat"),
                    clear=straight.buffer(EAVES + 0.5), signs=signs)


def plan(site: Site) -> list[Monument]:
    return [arcade(), street_arch(site, MALL, MALL_ARCH, ("ぷらもーる梅屋敷", 0), ("PLUM MALL", 2))]
