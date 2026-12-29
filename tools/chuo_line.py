"""Build the way along the Chuo Line from Sendagaya to Ochanomizu, one of its three parts at a time: `gaien`, `iidabashi`
and `ochanomizu` of area.py.

They come out of the western city's own steps, as the streets up to Ueno and the way to Haneda do (mapped.py). The railway
is the Chuo Line (chuo.py), whose data the last part's guide carries, and beside it its two trains; each draws what of it
lies there. The western city and the tiles of ueno.py and tokyo.py draw the rest.

    CRATER_AREA=gaien python tools/fetch_overture.py    # one download for all three
    CRATER_AREA=<part> python tools/fetch_plateau.py
    CRATER_AREA=<part> python tools/chuo_line.py
"""
import subprocess

import numpy as np
import shapely

import chuo
import mapped
import streets
import strip
from area import CHUO, NAME, ROOT, WORK
from common import bounds_box, polygons
from railway_clear import CLEAR
from train import build_train

DEST = ROOT / "data" / "chuo"
CREDIT = (
    "Sendagaya to Ochanomizu: buildings from MLIT Project PLATEAU 2023 via Pacific Spatial Solutions (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) and shop names (CDLA-Permissive 2.0) via Overture Maps Foundation."
)
# the stations of chuo.py that lie in each part, and the guides of the tiles beside it that others have built
STATIONS = {"gaien": [0, 1, 2], "iidabashi": [3, 4], "ochanomizu": [5, 6]}
BESIDE = {"gaien": ["public/world/collision.json", "data/yotsuya/avenue.json"], "iidabashi": [],
          "ochanomizu": ["data/ueno/ueno.json"]}


def area() -> mapped.Area:
    window = bounds_box()
    plan = chuo.plan()
    here = STATIONS[NAME]
    gates = [shapely.LineString(np.reshape(plan.data["gates"][index]["line"], (2, 2))) for index in here]
    ours = [shapely.LineString(line) for line in chuo.tracks().values()]
    beside = [*chuo.other_tracks(), *strip.other_rails((*chuo.RAPIDS, *chuo.LOCALS), [])]
    in_the_way = [(part, streets.RAIL_TOP, CLEAR + 6.0) for part in polygons(chuo.envelope().intersection(window))]
    line = mapped.Line(gates, plan.halls.intersection(window), chuo.deck(), [line.intersection(window) for line in ours],
                       [line.intersection(window) for line in beside], [well for well in plan.wells if window.contains(well)],
                       in_the_way, lambda solids, *_: strip.make_way(solids, chuo))
    extra = {"railway": chuo.record()} if NAME == "ochanomizu" else {}
    return mapped.Area(DEST, CREDIT, line, strip.walking_route, [chuo.place(index, NAME) for index in here],
                       neighbours=[ROOT / path for path in BESIDE[NAME]], extra=extra)


if __name__ == "__main__":
    if not CHUO:
        raise SystemExit("Set CRATER_AREA to gaien, iidabashi or ochanomizu")
    mapped.build(area())
    if NAME == "ochanomizu":
        for line, name in (("JC", "rapid"), ("JB", "local")):
            build_train(WORK / f"{name}.glb", line)
            subprocess.run(["bun", "tools/compress.mjs", WORK / f"{name}.glb", DEST / f"{name}.glb"], cwd=ROOT, check=True)
