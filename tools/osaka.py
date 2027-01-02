"""Build the middle of Osaka, called Minami, one of its three parts at a time: `shinsaibashi`, `namba` and `shinsekai` of area.py.

They come out of the western city's own steps (mapped.py), as the parts of Tokyo beside it do, but lie 20 km from them in the
game: one gets there by the map only. Their railways are scenery.

    CRATER_AREA=namba python tools/fetch_overture.py    # one download for all three
    CRATER_AREA=namba python tools/fetch_plateau.py     # the same, 1.2 GB
    CRATER_AREA=<part> python tools/osaka.py
"""
import shapely

import mapped
import strip
from area import NAME, OSAKA, ROOT

DEST = ROOT / "data" / "osaka"
CREDIT = (
    "Osaka: buildings from MLIT Project PLATEAU 2022 via Pacific Spatial Solutions (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) and shop names (CDLA-Permissive 2.0) via Overture Maps Foundation."
)


def area() -> mapped.Area:
    line = mapped.Line([], shapely.Polygon(), shapely.Polygon(), [], strip.other_rails((), []), [], [],
                       lambda solids, *_: (solids, []))
    return mapped.Area(DEST, CREDIT, line, strip.walking_route, [])


if __name__ == "__main__":
    if not OSAKA:
        raise SystemExit("Set CRATER_AREA to shinsaibashi, namba or shinsekai")
    mapped.build(area())
