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
import strip
from area import KEIKYU, NAME, ROOT, WORK
from common import bounds_box, polygons
from railway_clear import CLEAR
from train import build_train

DEST = ROOT / "data" / "keikyu"
CREDIT = (
    "Shinagawa to Haneda: buildings from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) and shop names (CDLA-Permissive 2.0) via Overture Maps Foundation."
)
# the station of keikyu.py that lies in each part
STATIONS = {"tokaido": 0, "kamata": 1, "haneda": 2}
SHINAGAWA = ROOT / "data" / "shinagawa" / "south.json"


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
    # the Yamanote Line comes with Shinagawa
    yamanote = shinagawa_rail.alignment()[3] if NAME == "tokaido" else {}
    beside = strip.other_rails((*keikyu.NAMES, "Keikyū"), [*keikyu.tracks().values(), *yamanote.values()])
    signs_out = [(part, streets.RAIL_TOP, CLEAR + 6.0) for part in polygons(keikyu.envelope().intersection(window))]
    line = mapped.Line([gate], halls, keikyu.deck(), [t.intersection(window) for t in keikyu.level_tracks()], beside,
                       [f.well for f in keikyu.upward() if window.contains(f.well)], signs_out,
                       lambda solids, *_: strip.make_way(solids, keikyu), holes=holes)
    return mapped.Area(DEST, CREDIT, line, strip.walking_route, [keikyu.place(index, NAME)],
                       [SHINAGAWA] if NAME == "tokaido" else [], extra)


if __name__ == "__main__":
    if not KEIKYU:
        raise SystemExit("Set CRATER_AREA to tokaido, kamata or haneda")
    mapped.build(area())
    if NAME == "haneda":
        build_train(WORK / "train.glb")
        subprocess.run(["bun", "tools/compress.mjs", WORK / "train.glb", DEST / "train.glb"], cwd=ROOT, check=True)
