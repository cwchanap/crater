"""Build the way from Shinagawa along the old Tokaido and through Kamata to Haneda Airport's Terminal 3, one of its three
parts at a time: `tokaido`, `kamata` and `haneda` of area.py.

They come out of the western city's own steps, as the streets up to Ueno do (mapped.py). The railway is the Keikyu Line
(keikyu.py), whose data the last part's guide carries, and beside it the train; each draws what of it lies there.

    CRATER_AREA=tokaido python tools/fetch_overture.py    # one download for all three
    CRATER_AREA=<part> python tools/fetch_plateau.py
    CRATER_AREA=<part> python tools/haneda.py
"""
import subprocess

import numpy as np
import shapely

import keikyu
import mapped
import shinagawa_rail
import streets
from area import KEIKYU, NAME, ROOT, WORK
from common import bounds_box, lines, polygons, primary_name
from districts import DISTRICTS
from footpath import Footpath
from railway_clear import CLEAR
from train import build_train

DEST = ROOT / "data" / "keikyu"
CREDIT = (
    "Shinagawa to Haneda: buildings from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) and shop names (CDLA-Permissive 2.0) via Overture Maps Foundation."
)
# m from the middle of a track that is drawn from elsewhere within which a mapped railway is that track
OURS = 3.2
# the station of keikyu.py that lies in each part
STATIONS = {"tokaido": 0, "kamata": 1, "haneda": 2}
SHINAGAWA = ROOT / "data" / "shinagawa" / "south.json"
# a building that has this much of itself over the railway is its station or a platform's roof, drawn by keikyu.py
STATION_SHARE = 0.4


def other_rails() -> list:
    """The railways on the surface beside the Keikyu Line, without the Yamanote Line, which comes with Shinagawa."""
    yamanote = shinagawa_rail.alignment()[3] if NAME == "tokaido" else {}
    drawn = [*keikyu.tracks().values(), *yamanote.values()]
    ours = shapely.union_all([shapely.LineString(line).buffer(OURS) for line in drawn])
    out = []
    for row, line in streets.segments("rail", ("standard_gauge", "narrow_gauge", "light_rail")):
        if not (primary_name(row) or "").startswith((*keikyu.NAMES, "Keikyū")):
            out += [part for part in lines(line.difference(ours)) if part.length > 30]
    return out


def fit(solids: list, deck, road, open_ground) -> tuple[list, list]:
    """The buildings make way for the line: nothing is lifted over it, for hardly anything stands there."""
    room, window = keikyu.envelope(), bounds_box()
    slab = shapely.union(room, keikyu.deck())
    shapely.prepare(slab)
    out = []
    for solid in solids:
        geom = solid["geom"]
        if not slab.intersects(geom):
            out.append(solid)
        elif geom.intersection(slab).area < STATION_SHARE * geom.area:
            rest = polygons(geom.difference(slab), 6.0)
            out += [{**solid, "geom": part, "key": f"{solid['key']}/k{j}"} for j, part in enumerate(rest)]
    return out, [m for m in keikyu.built() if window.contains(shapely.Point(m.x, m.z))]


def walking_route(marks: list, path: Footpath) -> dict:
    """The way on foot from the last sight of the part before past those here, along the pavements."""
    district = DISTRICTS[0]
    by_id = {m["id"]: m for m in marks}
    name, caption, first = district.WAY
    points = [tuple(p) for p in district.FROM] or [by_id[first]["spawn"][:2]]
    stops = [{"id": first, "label": "1", "metres": 0}]
    for key in district.ROUTE:
        if not isinstance(key, str):
            points += path.between(points[-1], key)[1:-1]
            continue
        points += path.between(points[-1], by_id[key]["spawn"][:2])[1:]
        walked = shapely.LineString(np.round(points, 1)).length
        stops.append({"id": key, "label": str(len(stops) + 1), "metres": round(walked)})
    return {"name": name, "caption": caption, "points": np.round(points, 1).ravel().tolist(), "stops": stops}


def area() -> mapped.Area:
    window = bounds_box()
    index = STATIONS[NAME]
    gate = shapely.LineString(np.reshape(keikyu.plan().data["gates"][index]["line"], (2, 2)))
    halls = keikyu.plan().halls.intersection(window)
    holes = shapely.union_all([keikyu.cuttings(), *(keikyu.opening(f) for f in keikyu.downward())])
    extra = {}
    if NAME == "tokaido":
        halls = shapely.union(halls, keikyu.passage())
    if NAME == "haneda":
        import monuments_haneda

        halls = shapely.union(halls, monuments_haneda.HALL)
        extra = {"railway": monuments_haneda.with_upstairs(keikyu.record()), "roofs": monuments_haneda.ROOFS}
    signs_out = [(part, streets.RAIL_TOP, CLEAR + 6.0) for part in polygons(keikyu.envelope().intersection(window))]
    line = mapped.Line([gate], halls, keikyu.deck(), [t.intersection(window) for t in keikyu.level_tracks()], other_rails(),
                       [f.well for f in keikyu.upward() if window.contains(f.well)], signs_out, fit, holes=holes)
    return mapped.Area(DEST, CREDIT, line, walking_route, [keikyu.place(index, NAME)],
                       [SHINAGAWA] if NAME == "tokaido" else [], extra)


if __name__ == "__main__":
    if not KEIKYU:
        raise SystemExit("Set CRATER_AREA to tokaido, kamata or haneda")
    mapped.build(area())
    if NAME == "haneda":
        build_train(WORK / "train.glb")
        subprocess.run(["bun", "tools/compress.mjs", WORK / "train.glb", DEST / "train.glb"], cwd=ROOT, check=True)
