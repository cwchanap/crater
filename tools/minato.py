"""Build what the lines have left out of Minato City, one of its nine parts at a time: `nogizaka`, `roppongi`, `azabu`,
`shiba`, `shimbashi`, `mita`, `shirokane`, `shinagawa` and `odaiba` of area.py.

They come out of the western city's own steps, as the streets along the lines do (mapped.py). The Yamanote Line runs
through three of them on its viaduct (yamanote.py).

    CRATER_AREA=odaiba python tools/fetch_overture.py    # one download for all nine
    CRATER_AREA=<part> python tools/fetch_plateau.py
    CRATER_AREA=<part> python tools/minato.py
"""
from functools import partial

import shapely

import mapped
import rainbow
import strip
import yamanote
from area import MINATO, NAME, ROOT
from common import bounds_box

DEST = ROOT / "data" / "minato"
CREDIT = (
    "Minato City: buildings from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) and shop names (CDLA-Permissive 2.0) via Overture Maps Foundation."
)
UNDER_THE_LINE = ("shimbashi", "mita", "shinagawa")
# south of here the deck past the last station is on the tiles of the way to Haneda, which leaves it to this
PAST_SHINAGAWA = shapely.box(2000.0, 6450.0, 5000.0, 8000.0)


def area() -> mapped.Area:
    if NAME not in UNDER_THE_LINE:
        line = mapped.Line([], shapely.Polygon(), shapely.Polygon(), [], [], [], [], lambda solids, *_: (solids, []))
        if NAME != "odaiba":
            return mapped.Area(DEST, CREDIT, line, strip.walking_route, [])
        # one walks over the Rainbow Bridge as on a platform
        way = rainbow.crossing()
        route = partial(strip.walking_route, ways={"over_the_bridge": way})
        return mapped.Area(DEST, CREDIT, line, route, [], extra={"railway": rainbow.record()}, shores=[way[0], way[-1]])
    beyond = PAST_SHINAGAWA.difference(bounds_box()) if NAME == "shinagawa" else None
    # the line to Odaiba has a way of its own, and the yards between Tamachi and Shinagawa lie on the ground
    line = yamanote.overhead(("ゆりかもめ",), sidings=False, beyond=beyond)
    return mapped.Area(DEST, CREDIT, line, strip.walking_route, yamanote.places())


if __name__ == "__main__":
    if not MINATO:
        raise SystemExit("Set CRATER_AREA to one of the nine parts of Minato City")
    mapped.build(area())
