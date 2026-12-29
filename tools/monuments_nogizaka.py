"""Plan side of the models made by hand round Nogizaka and Aoyama Cemetery: where each stands and what it takes up. See
handmade.py."""
import numpy as np
import shapely
from shapely.ops import substring

import streets
from common import bounds_box, polygons
from handmade import Monument, Site
from monuments_shibuya import footprint, standing_at

# m: how far the wall of the Imperial family's estate stands back from the edge of its ground and from the kerb, how thick it
# is, its height with the hedge on it, and the longest piece of it in one model
SET_BACK, SIDEWALK, THICK, WALL, PIECE = 0.6, 2.6, 0.9, 3.0, 60.0
# the National Art Center: a point in its halls, one in its foyer, and the box in which its south front runs
ART_CENTER, WAVE, SOUTH = (2345.0, 2745.0), (2312.0, 2799.0), (2272.0, 2782.0, 2396.0, 2840.0)
# the Nezu Museum: a point in it, and its roofs as the ends of the ridge (x, z, x, z), half the width and the height (m)
MUSEUM = (1510.0, 3080.0)
MUSEUM_ROOFS = [(1516.0, 3058.0, 1481.0, 3094.0, 10.0, 13.6), (1523.0, 3075.0, 1486.5, 3112.5, 8.0, 11.2),
                (1524.5, 3080.0, 1567.0, 3105.5, 10.4, 12.8)]


def estate(site: Site) -> list[Monument]:
    """The closed estate as one solid thing out to the face of its wall, and that wall with a hedge on top."""
    kerbs = shapely.union_all([r.line.buffer(r.half + SIDEWALK) for r in site.roads])
    out = []
    for ground in polygons(streets.estates().buffer(-SET_BACK).difference(kerbs).intersection(bounds_box()), 400.0):
        ground = shapely.Polygon(ground.exterior).simplify(0.8)
        rim = ground.exterior.difference(bounds_box().boundary.buffer(1.0))
        pieces = [substring(line, start, min(start + PIECE, line.length)) for line in shapely.get_parts(shapely.line_merge(rim))
                  for start in np.arange(0.0, line.length - 1.0, PIECE)]
        out += [Monument("estate_wall", *piece.centroid.coords[0], {"line": np.round(piece.coords, 2).tolist(), "height": WALL, "thick": THICK})
                for piece in pieces]
        out.append(Monument("", *ground.centroid.coords[0], {}, solids=[(ground.buffer(THICK / 2, join_style="mitre").intersection(bounds_box()), WALL)]))
    return out


def art_center(site: Site) -> Monument:
    """The National Art Center's front: a wave of glass 21 m high that runs the length of its south side."""
    halls, wave = standing_at(site, *ART_CENTER)["geom"], standing_at(site, *WAVE)["geom"]
    whole = halls.union(wave.buffer(0.4, join_style="mitre")).buffer(0.4).buffer(-0.4)
    south = shapely.line_merge(shapely.Polygon(whole.exterior).exterior.intersection(shapely.box(*SOUTH)))
    line = max(shapely.get_parts(south), key=lambda part: part.length).simplify(0.25)
    course = np.round(line.coords if line.coords[0][0] < line.coords[-1][0] else line.coords[::-1], 2).tolist()
    room = wave.union(shapely.Polygon([*course, (course[-1][0], SOUTH[1] - 6.0), (course[0][0], SOUTH[1] - 6.0)])).difference(halls.buffer(0.05))
    middle = line.centroid
    return Monument("glass_wave", middle.x, middle.y, {"line": course, "back": SOUTH[1] - 6.0, "height": 21.6}, solids=[(part, 21.6) for part in polygons(room, 20.0)],
                    replaces=wave.buffer(0.05), clear=line.buffer(5.0))


def museum(site: Site) -> Monument:
    """The Nezu Museum: long tiled roofs that come down low over walls of glass."""
    halls = [shapely.LineString([(x0, z0), (x1, z1)]).buffer(half, cap_style="flat") for x0, z0, x1, z1, half, _ in MUSEUM_ROOFS]
    plan = shapely.union_all([standing_at(site, *MUSEUM)["geom"], *halls])
    middle = plan.centroid
    return Monument("long_roofs", middle.x, middle.y, {"roofs": MUSEUM_ROOFS}, solids=[(plan, 12.0)], replaces=footprint({"geom": plan}),
                    clear=plan.buffer(4.0))


def plan(site: Site) -> list[Monument]:
    return [*estate(site), art_center(site), museum(site)]
