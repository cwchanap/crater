"""Plan side of what the districts of Osaka share: lanes under glass, houses rebuilt to carry posters and giant figures, gates,
rails and ginkgos. See handmade.py. Each district's own file says where."""
import numpy as np
import shapely

from common import OFFICE, SHOP, near
from handmade import Monument, Site, between_walls
from monuments_asakusa import arcade, covered_pavements
from monuments_shibuya import outline, screen_block, standing_at, wall

# the lowest that a giant figure hangs over the heads of those below (m)
OVER_HEADS = 4.6
# pavement roofs along a lane are low and thin: they take nothing from its width
THIN = 3.4
TILED, AWNING = (150, 74, 58), (74, 104, 96)


def walls(site: Site, line, far: float = 12.0):
    """The ground that the houses round a line stand on, without the roofs over its pavements."""
    shapes = [s["geom"] for s in site.solids if s["y0"] == 0 and s["geom"].area / (s["geom"].length / 2) > THIN]
    return shapely.union_all(near(shapes, line, far))


def lane_half(site: Site, line: list, most: float = 6.0) -> float:
    """Half the width of a lane, as its houses leave it along most of its length."""
    way = shapely.LineString(line)
    houses = walls(site, way)
    shapely.prepare(houses)
    gaps = [p.distance(houses) for p in (way.interpolate(d) for d in np.arange(3.0, way.length - 2.0, 4.0))]
    return round(min(float(np.percentile(gaps, 35)), most), 2)


def lanes(site: Site, listed: list) -> list[Monument]:
    """The arcades of a district: (name, line, height of the top)."""
    return [arcade(site, name, line, lane_half(site, line), top) for name, line, top in listed]


def pavements(site: Site, color=AWNING) -> list[Monument]:
    """The roofs over the pavements that the map has."""
    made = covered_pavements(site)
    for monument in made:
        monument.spec["color"] = color
    return made


def beside_wall(a, b, out: float) -> shapely.Polygon:
    """What a front takes up that stands `out` metres before the wall from a to b."""
    a, b = np.asarray(a), np.asarray(b)
    u = (b - a) / np.linalg.norm(b - a)
    n = np.array((-u[1], u[0])) * out
    return shapely.Polygon([a, b, b + n, a + n])


def house(site: Site, key: str, at: tuple, rgb: tuple, top: float | None = None, screens=lambda ring: [], posters=lambda ring: [],
          signs=lambda ring: [], office: bool = False) -> Monument:
    """A house rebuilt with screens, posters and signs of its own, each made out of its ring."""
    solid = standing_at(site, *at)
    ring, top = outline(solid["geom"]), top or solid["y1"]
    bands = [(min(7.6, top / 2), SHOP, rgb, 3.6), (top, OFFICE if office else SHOP, rgb, 3.6)]
    return screen_block(key, solid, bands, screens(ring), posters(ring), signs(ring))


def giant(ring: list, facing: tuple, kind: str, along: float, y: float, size: float = 1.0) -> Monument:
    """A giant figure on the wall of a house that looks towards `facing`."""
    a, b = wall(ring, facing)
    u = (b - a) / np.linalg.norm(b - a)
    n = np.array((-u[1], u[0]))
    x, z = a + (b - a) * along
    low = (np.array((x, z)) + n * 1.7 * size)
    hangs = [*(low - u * 3.5 * size).round(2).tolist(), *(low + u * 3.5 * size).round(2).tolist(), OVER_HEADS]
    spec = {"kind": kind, "at": [round(float(x), 2), round(float(z), 2)], "facing": n.round(4).tolist(), "y": y, "size": size}
    return Monument("giant", float(x), float(z), spec, boards=[hangs])


def ring_of(site: Site, at: tuple) -> list:
    return outline(standing_at(site, *at)["geom"])


def lane_gate(site: Site, at: tuple, way: tuple, name: str) -> Monument:
    """A wooden gate across a lane between its houses, which one goes through along `way`; its name is on both sides."""
    way = np.asarray(way, float) / np.linalg.norm(way)
    middle, reach = between_walls(walls(site, shapely.Point(at)), np.asarray(at, float), way, 4.0)
    half = round(sum(reach) / 2 - 0.3, 2)
    across = np.array((-way[1], way[0]))
    signs = [{"t": name, "x": round(float(x), 2), "z": round(float(z), 2), "y": 4.0, "nx": round(float(n[0]), 4), "nz": round(float(n[1]), 4),
              "w": round(min(1.5 * half, 4.6), 2), "h": 0.72, "v": 0, "c": 7, "k": 6} for n in (way, -way) for x, z in (middle + n * 0.1,)]
    return Monument("lane_gate", *middle, {"middle": middle.round(2).tolist(), "facing": way.round(4).tolist(), "half": half},
                    solids=[(shapely.Point(middle + across * k * half).buffer(0.25, quad_segs=1), 4.5) for k in (-1, 1)],
                    clear=shapely.Point(middle).buffer(half + 1.5), signs=signs)


def rails(ring: list, strings: list = ()) -> Monument:
    """Railings round a stretch of water, and the lines along which lanterns hang."""
    shape = shapely.Polygon(ring)
    posts = []
    for a, b in np.asarray(strings, float):
        count = max(round(float(np.linalg.norm(b - a)) / 8.0), 1)
        posts += [(shapely.Point(a + (b - a) * i / count).buffer(0.1, quad_segs=1), 4.0) for i in range(count + 1)]
    lamps = [(round(g.centroid.x, 2), round(g.centroid.y, 2)) for g, _ in posts]
    return Monument("rails", shape.centroid.x, shape.centroid.y, {"ring": ring, "strings": [list(map(list, s)) for s in strings]},
                    solids=[(shape.exterior.buffer(0.16, join_style="mitre"), 1.12), *posts], clear=shape.exterior.buffer(0.8), lamps=lamps)


def ginkgos(site: Site, lines: list, every: float = 9.0) -> Monument:
    """Midosuji's rows of ginkgos, gold in winter, with gaps where a street comes in."""
    rows = [shapely.LineString(line) for line in lines]
    crossing = shapely.union_all([r.line.buffer(r.half + 2.0, cap_style="flat") for r in site.roads if any(r.line.intersects(row) for row in rows)])
    houses = shapely.union_all([s["geom"] for row in rows for s in site.solids if s["geom"].distance(row) < 4.0]).buffer(2.5)
    taken = shapely.union(crossing, houses)
    shapely.prepare(taken)
    trees = []
    for row in rows:
        for i, d in enumerate(np.arange(every / 2, row.length, every)):
            p = row.interpolate(d)
            if not taken.contains(p):
                trees.append((round(p.x, 1), round(p.y, 1), round(1.0 + 0.12 * ((i * 7) % 5 - 2) / 2, 2)))
    x, z = np.mean([t[:2] for t in trees], axis=0)
    return Monument("", float(x), float(z), {}, solids=[(shapely.Point(tx, tz).buffer(0.17 * size, quad_segs=1), 8.0) for tx, tz, size in trees],
                    ginkgos=trees)


def arch(at: tuple, way: tuple, half: float, name: str, under: str, colours: tuple = (0, 2)) -> Monument:
    """An arch over the mouth of a street that one goes through along `way`, with two lines of writing on both sides."""
    way = np.asarray(way, float) / np.linalg.norm(way)
    across = np.array((-way[1], way[0]))
    signs = []
    for n in (way, -way):
        x, z = np.asarray(at) + n * 0.42
        place = {"x": round(float(x), 2), "z": round(float(z), 2), "nx": round(float(n[0]), 4), "nz": round(float(n[1]), 4), "v": 0}
        signs += [{"t": name, **place, "y": 7.35, "w": round(1.5 * half, 2), "h": 1.6, "c": colours[0]},
                  {"t": under, **place, "y": 5.75, "w": round(half, 2), "h": 0.75, "c": colours[1]}]
    return Monument("ameyoko_arch", *at, {"x": at[0], "z": at[1], "axis": across.round(4).tolist(), "half": half},
                    solids=[(shapely.Point(np.asarray(at) + across * k * half).buffer(0.45, quad_segs=1), 9.0) for k in (1, -1)],
                    clear=shapely.Point(at).buffer(half + 2.0), signs=signs)
