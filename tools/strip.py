"""What the parts of the city along one line share (haneda.py, chuo_line.py): the buildings make way for it, and the walk
goes on from where the part before it ends."""
import numpy as np
import shapely

import streets
from common import bounds_box, lines, polygons, primary_name
from districts import DISTRICTS
from footpath import Footpath

# m from the middle of a track that is drawn from elsewhere within which a mapped railway is that track
OURS = 3.2
# a building that has this much of itself over the railway is its station or a platform's roof, drawn with the line
STATION_SHARE = 0.4


def other_rails(names: tuple, drawn: list, sidings: bool = True) -> list:
    """The railways on the surface but the line itself, by its names on the map, and the tracks `drawn` from elsewhere; the
    `sidings`, which have no names, if they are wanted."""
    ours = shapely.union_all([shapely.LineString(line).buffer(OURS) for line in drawn])
    out = []
    for row, line in streets.segments("rail", ("standard_gauge", "narrow_gauge", "light_rail")):
        name = primary_name(row) or ""
        if not name.startswith(names) and (name or sidings):
            out += [part for part in lines(line.difference(ours)) if part.length > 30]
    return out


def make_way(solids: list, line) -> tuple[list, list]:
    """The buildings beside `line`, a module like keikyu.py, and its models here. Nothing is lifted over it, for hardly
    anything stands there."""
    window = bounds_box()
    slab = shapely.union(line.envelope(), line.deck())
    shapely.prepare(slab)
    out = []
    for solid in solids:
        geom = solid["geom"]
        if not slab.intersects(geom):
            out.append(solid)
        elif geom.intersection(slab).area < STATION_SHARE * geom.area:
            rest = polygons(geom.difference(slab), 6.0)
            out += [{**solid, "geom": part, "key": f"{solid['key']}/k{j}"} for j, part in enumerate(rest)]
    return out, [m for m in line.built() if window.contains(shapely.Point(m.x, m.z))]


def walking_route(marks: list, path: Footpath, ways: dict | None = None) -> dict:
    """The way on foot from the last sight of the part before past those here, along the pavements. ROUTE has the sights by
    their ids, single points to come by, and lists of points for what leads over the tiles of others, or the name that such
    a list has in `ways`."""
    district = DISTRICTS[0]
    by_id = {m["id"]: m for m in marks}
    name, caption, first = district.WAY
    points = [tuple(p) for p in district.FROM] or [by_id[first]["spawn"][:2]]
    stops = [{"id": first, "label": "1", "metres": 0}]
    for key in district.ROUTE:
        key = (ways or {}).get(key, key) if isinstance(key, str) else key
        if isinstance(key, list):
            points += key
            continue
        if not isinstance(key, str):
            points += path.between(points[-1], key)[1:-1]
            continue
        points += path.between(points[-1], by_id[key]["spawn"][:2])[1:]
        walked = shapely.LineString(np.round(points, 1)).length
        stops.append({"id": key, "label": str(len(stops) + 1), "metres": round(walked)})
    return {"name": name, "caption": caption, "points": np.round(points, 1).ravel().tolist(), "stops": stops}
