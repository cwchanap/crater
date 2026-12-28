"""Build the walk from Tokyo Station north through Kanda, Akihabara and Okachimachi to Ueno Park.

It comes out of the western city's own steps, run on the `ueno` area of area.py: streets, pavements, buildings and shop
signs from the map, and the sights made by hand (monuments_ueno.py). The railway is the one line to Shinagawa, whose
data tools/shinagawa.py writes, and the Chuo Line (chuo.py) beside it at Kanda; this draws the part of them that lies here.

    CRATER_AREA=ueno python tools/fetch_overture.py
    CRATER_AREA=ueno python tools/fetch_plateau.py
    CRATER_AREA=ueno python tools/ueno.py
"""
import numpy as np
import shapely
from shapely.ops import substring

import chuo
import mapped
import railway
import railway_clear
import shinagawa_rail as trains
import streets
import tokyo
from area import BOUNDS, NAME, ROOT
from common import SHOP, bounds_box, lines, polygons, primary_name, rng
from districts import ueno
from footpath import Footpath

DEST = ROOT / "data" / "ueno"
CREDIT = (
    "Kanda to Ueno: buildings from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) and shop names (CDLA-Permissive 2.0) via Overture Maps Foundation."
)
# the guides of the tiles beside it that others have built
BESIDE = {ueno.ID: ["data/tokyo/tile.json", "data/ginza/nihombashi.json"]}
# m from the middle of a Yamanote track within which a mapped railway is that track, which trains.py draws
OURS = 2.6
# m along the lane and back from its middle of a shop under the tracks
SHOP_WIDTH, SHOP_DEPTH = 9.0, 14.0
SHOP_TINTS = [(196, 186, 168), (210, 204, 192), (170, 150, 126), (186, 190, 192)]
# where the line goes on out of the walkable map, for the trains that start from Ueno
BEYOND = shapely.box(BOUNDS[0], BOUNDS[1] - 1000, BOUNDS[2] + 1000, -2000).difference(shapely.box(*BOUNDS))


def other_rails(tracks: dict) -> list:
    """The surface railways beside the Yamanote and Chuo Lines."""
    ours = shapely.union_all([shapely.LineString(line).buffer(OURS) for line in tracks.values()])
    every = [line for row, line in streets.segments("rail", ("standard_gauge", "narrow_gauge", "light_rail"))
             if primary_name(row) not in chuo.RAPIDS]
    return [part for line in every for part in lines(line.difference(ours)) if part.length > 30]


def shops_under_tracks(deck, road, taken: list) -> list[dict]:
    """The row of small shops under the railway along Ameyoko, one after another, off the road and off what is `taken`."""
    name, (north, south) = ueno.UNDER_TRACKS
    lane = shapely.line_merge(shapely.union_all([line for row, line in streets.segments("road")
                                                 if primary_name(row) == name]))
    kept = shapely.union_all([road.buffer(1.0), *taken])
    out = []
    for lane_part in lines(lane.intersection(shapely.box(BOUNDS[0], north, BOUNDS[2], south))):
        for d in np.arange(0.0, lane_part.length, SHOP_WIDTH):
            front = substring(lane_part, d, d + SHOP_WIDTH - 0.15)
            room = front.buffer(SHOP_DEPTH, cap_style="flat").intersection(deck.buffer(-0.6)).difference(kept)
            for geom in polygons(room, 25.0)[:1]:
                x, z = geom.centroid.coords[0]
                key = f"under-tracks/{x:.0f}/{z:.0f}"
                out.append({"geom": geom, "y0": 0.0, "y1": streets.DECK_UNDER - 0.2, "style": SHOP,
                            "tint": rng(key).choice(SHOP_TINTS), "floor": 3.4, "name": None, "collide": True, "key": key,
                            "usage": "商業施設"})
    return out


def walking_route(marks: list, path: Footpath, start: dict) -> dict:
    """The way on foot from Tokyo Station past every landmark, in the order of ueno.ROUTE, along the pavements."""
    by_id = {m["id"]: m for m in marks}
    # the first leg crosses the Tokyo Station tile, which has its own streets
    points = [start["spawn"][:2], *(tokyo.point(u, v) for u, v in ueno.FROM_TOKYO)]
    stops = [{"id": start["id"], "label": "1", "metres": 0}]
    for number, key in enumerate(ueno.ROUTE, 2):
        points += path.between(points[-1], by_id[key]["spawn"][:2])[1:]
        walked = shapely.LineString(np.round(points, 1)).length
        stops.append({"id": key, "label": str(number), "metres": round(walked)})
    return {"name": "Tokyo Station → Ueno Park", "caption": "Walking distance from Tokyo Station",
            "points": np.round(points, 1).ravel().tolist(), "stops": stops}


def area() -> mapped.Area:
    window = bounds_box()
    axis, rows, _, tracks, stops = trains.alignment()
    line, own_deck = trains.plan(axis, rows, tracks, stops)
    rapid = chuo.plan()
    here = [m for m in [*line.monuments, *chuo.built()] if window.contains(shapely.Point(m.x, m.z))]
    gates, orange = ([shapely.LineString(np.reshape(g["line"], (2, 2))) for g in rail.data["gates"]
                      if window.contains(shapely.Point(g["line"][:2]))] for rail in (line, rapid))
    room = shapely.union(line.envelope, rapid.envelope)

    def fit(solids: list, deck, road, open_ground) -> tuple[list, list]:
        solids, lifted = railway_clear.clear(solids, room)
        taken = [open_ground.buffer(1.0), *(s["geom"] for s in solids if s["y0"] == 0)]
        columns = railway.lifted_columns(line, lifted, deck, platforms=False)[0]
        return solids + shops_under_tracks(deck, road, taken), here + columns

    beyond = {"deck": own_deck.intersection(BEYOND),
              "tracks": [trains.scenic_line(t).intersection(BEYOND) for t in tracks.values()]}
    drawn = [shapely.LineString(t).intersection(window) for t in [*tracks.values(), *chuo.tracks().values()]]
    wells = [well for well in [*line.wells, *rapid.wells] if window.contains(well)]
    deck = shapely.union(own_deck, chuo.deck()).difference(shapely.union_all(wells))
    own = mapped.Line([*gates, *orange], shapely.union(line.halls, rapid.halls), deck, [t for t in drawn if not t.is_empty],
                      other_rails(tracks), wells,
                      [(part, streets.RAIL_TOP, railway_clear.CLEAR) for part in polygons(room.intersection(window))],
                      fit, beyond, told=True)
    start = trains.place(line, len(gates), "tokyo")
    return mapped.Area(DEST, CREDIT, own, lambda marks, path: walking_route(marks, path, start),
                       [*(trains.place(line, i, ueno.ID) for i in range(len(gates))), chuo.place(chuo.KANDA, ueno.ID)],
                       neighbours=[ROOT / path for path in BESIDE[NAME]])


if __name__ == "__main__":
    if NAME != ueno.ID:
        raise SystemExit("Set CRATER_AREA=ueno")
    mapped.build(area())
