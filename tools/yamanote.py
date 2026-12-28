"""The Yamanote Line where it runs over a mapped area (mapped.py) on its viaduct: Ginza, and Shimbashi to Shinagawa.

shinagawa_rail.py plans the whole line and shinagawa.py writes its data; this is what an area draws of it."""
from functools import lru_cache

import numpy as np
import shapely

import mapped
import railway
import railway_clear
import shinagawa_rail as trains
import streets
import strip
from area import NAME
from common import bounds_box, polygons


@lru_cache(maxsize=None)
def _planned() -> tuple:
    """(the line, its deck, its tracks)."""
    axis, rows, _, tracks, stops = trains.alignment()
    return *trains.plan(axis, rows, tracks, stops), tracks


def places() -> list[dict]:
    """The stations of the area as places to go to."""
    line = _planned()[0]
    marks = [trains.place(line, index, NAME) for index in range(len(trains.STOPS))]
    return [mark for mark in marks if bounds_box().contains(shapely.Point(mark["x"], mark["z"]))]


def overhead(others: tuple = (), sidings: bool = True, beyond=None) -> mapped.Line:
    """The line with its stations here, and the tracks of JR's other lines beside it: all that are mapped but those whose
    names begin with one of `others`, and the unnamed ones only with the `sidings`. `beyond`: ground outside the area for
    which nobody else draws the line."""
    window = bounds_box()
    line, own_deck, tracks = _planned()
    here = [m for m in line.monuments if window.contains(shapely.Point(m.x, m.z))]
    gates = [shapely.LineString(np.reshape(g["line"], (2, 2))) for g in line.data["gates"]
             if window.contains(shapely.Point(g["line"][:2]))]

    def fit(solids: list, deck, *_) -> tuple[list, list]:
        solids, lifted = railway_clear.clear(solids, line.envelope)
        return solids, here + railway.lifted_columns(line, lifted, deck, platforms=False)[0]

    wells = [well for well in line.wells if window.contains(well)]
    drawn = [shapely.LineString(track).intersection(window) for track in tracks.values()]
    room = [(part, streets.RAIL_TOP, railway_clear.CLEAR) for part in polygons(line.envelope.intersection(window))]
    past = {"deck": shapely.Polygon(), "tracks": []}
    if beyond is not None:
        past = {"deck": own_deck.intersection(beyond),
                "tracks": [trains.scenic_line(track).intersection(beyond) for track in tracks.values()]}
    return mapped.Line(gates, line.halls, own_deck.difference(shapely.union_all(wells)), drawn,
                       strip.other_rails(others, list(tracks.values()), sidings), wells, room, fit, past, told=True)
