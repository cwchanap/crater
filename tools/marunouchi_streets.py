"""Build the city above the Marunouchi Line from Akasaka-mitsuke to Ginza, one of its three parts at a time: `akasaka`,
`kasumigaseki` and `ginza` of area.py.

They come out of the western city's own steps, as the streets along the Chuo Line do (mapped.py). The line itself runs
under them (marunouchi.py), and only its stairs come up here. The Yamanote Line crosses Ginza on its viaduct: its data is
tools/shinagawa.py's, and this draws the part of it that lies here.

    CRATER_AREA=akasaka python tools/fetch_overture.py    # one download for all three
    CRATER_AREA=<part> python tools/fetch_plateau.py
    CRATER_AREA=<part> python tools/marunouchi_streets.py
"""
import numpy as np
import shapely

import mapped
import railway
import railway_clear
import shinagawa_rail as trains
import streets
import strip
from area import MARUNOUCHI, NAME, ROOT
from common import bounds_box, polygons

DEST = ROOT / "data" / "marunouchi"
CREDIT = (
    "Akasaka to Ginza: buildings from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) and shop names (CDLA-Permissive 2.0) via Overture Maps Foundation."
)
# the guides of the tiles beside each part that others have built
BESIDE = {"akasaka": ["data/yotsuya/avenue.json"], "kasumigaseki": ["data/yotsuya/avenue.json"],
          "ginza": ["data/yotsuya/avenue.json", "data/tokyo/tile.json"]}


def over_ginza() -> mapped.Line:
    """The Yamanote Line with Yurakucho Station, and the tracks of JR's other lines beside it."""
    window = bounds_box()
    axis, rows, _, tracks, stops = trains.alignment()
    line, own_deck = trains.plan(axis, rows, tracks, stops)
    here = [m for m in line.monuments if window.contains(shapely.Point(m.x, m.z))]
    gates = [shapely.LineString(np.reshape(g["line"], (2, 2))) for g in line.data["gates"]
             if window.contains(shapely.Point(g["line"][:2]))]

    def fit(solids: list, deck, *_) -> tuple[list, list]:
        solids, lifted = railway_clear.clear(solids, line.envelope)
        return solids, here + railway.lifted_columns(line, lifted, deck, platforms=False)[0]

    wells = [well for well in line.wells if window.contains(well)]
    drawn = [shapely.LineString(track).intersection(window) for track in tracks.values()]
    room = [(part, streets.RAIL_TOP, railway_clear.CLEAR) for part in polygons(line.envelope.intersection(window))]
    return mapped.Line(gates, line.halls, own_deck.difference(shapely.union_all(wells)), drawn,
                       strip.other_rails((), list(tracks.values())), wells, room, fit, told=True)


def area() -> mapped.Area:
    line = over_ginza() if NAME == "ginza" else mapped.Line([], shapely.Polygon(), shapely.Polygon(), [], [], [], [],
                                                            lambda solids, *_: (solids, []))
    return mapped.Area(DEST, CREDIT, line, strip.walking_route, [], [ROOT / path for path in BESIDE[NAME]])


if __name__ == "__main__":
    if not MARUNOUCHI:
        raise SystemExit("Set CRATER_AREA to akasaka, kasumigaseki or ginza")
    mapped.build(area())
