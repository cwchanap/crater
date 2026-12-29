"""Build the city above the Marunouchi Line from Akasaka-mitsuke to Ginza, one of its three parts at a time: `akasaka`,
`kasumigaseki` and `ginza` of area.py.

They come out of the western city's own steps, as the streets along the Chuo Line do (mapped.py). The line itself runs
under them (marunouchi.py), and only its stairs come up here. The Yamanote Line crosses Ginza on its viaduct (yamanote.py).

    CRATER_AREA=akasaka python tools/fetch_overture.py    # one download for all three
    CRATER_AREA=<part> python tools/fetch_plateau.py
    CRATER_AREA=<part> python tools/marunouchi_streets.py
"""
import shapely

import mapped
import strip
import yamanote
from area import MARUNOUCHI, NAME, ROOT

DEST = ROOT / "data" / "marunouchi"
CREDIT = (
    "Akasaka to Ginza: buildings from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) and shop names (CDLA-Permissive 2.0) via Overture Maps Foundation."
)
# the guides of the tiles beside each part that others have built
BESIDE = {"akasaka": ["data/yotsuya/avenue.json"], "kasumigaseki": ["data/yotsuya/avenue.json"],
          "ginza": ["data/yotsuya/avenue.json", "data/tokyo/tile.json"]}


def area() -> mapped.Area:
    line = yamanote.overhead() if NAME == "ginza" else mapped.Line([], shapely.Polygon(), shapely.Polygon(), [], [], [], [],
                                                            lambda solids, *_: (solids, []))
    return mapped.Area(DEST, CREDIT, line, strip.walking_route, [], neighbours=[ROOT / path for path in BESIDE[NAME]])


if __name__ == "__main__":
    if not MARUNOUCHI:
        raise SystemExit("Set CRATER_AREA to akasaka, kasumigaseki or ginza")
    mapped.build(area())
