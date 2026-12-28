"""Build the city above the Ginza Line where no other line's streets are, one of its four parts at a time: `aoyama`,
`toranomon`, `nihombashi` and `asakusa` of area.py.

They come out of the western city's own steps, as the streets above the Marunouchi Line do (mapped.py). The line itself runs
under them (ginza_line.py), and only its stairs come up here.

    CRATER_AREA=aoyama python tools/fetch_overture.py    # one download for all four
    CRATER_AREA=<part> python tools/fetch_plateau.py
    CRATER_AREA=<part> python tools/ginza_streets.py
"""
import shapely

import mapped
import strip
from area import GINZA, NAME, ROOT

DEST = ROOT / "data" / "ginza"
CREDIT = (
    "Aoyama to Asakusa: buildings from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) and shop names (CDLA-Permissive 2.0) via Overture Maps Foundation."
)
# the guides of the tiles beside each part whose buildings reach over the seam (those of Minato City end there)
BESIDE = {"aoyama": ["public/world/collision.json", "data/chuo/gaien.json", "data/marunouchi/akasaka.json"],
          "toranomon": ["data/marunouchi/akasaka.json", "data/marunouchi/kasumigaseki.json"],
          "nihombashi": ["data/tokyo/tile.json", "data/ueno/ueno.json", "data/marunouchi/ginza.json"],
          "asakusa": ["data/ueno/ueno.json"]}


def area() -> mapped.Area:
    # the railways on the surface: the Tobu Line's where it leaves Asakusa
    line = mapped.Line([], shapely.Polygon(), shapely.Polygon(), [], strip.other_rails((), []), [], [],
                       lambda solids, *_: (solids, []))
    return mapped.Area(DEST, CREDIT, line, strip.walking_route, [], neighbours=[ROOT / path for path in BESIDE[NAME]])


if __name__ == "__main__":
    if not GINZA:
        raise SystemExit("Set CRATER_AREA to aoyama, toranomon, nihombashi or asakusa")
    mapped.build(area())
