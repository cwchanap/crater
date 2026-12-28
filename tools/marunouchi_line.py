"""Build the Marunouchi Line under the city (marunouchi.py): a model for each station with half of the tunnels beside it, its
train, line.json, which tells the game of it, and street.json, which tells those who build the streets over it where its
stairs come up.

    CRATER_AREA=akasaka python tools/fetch_overture.py    # its map data, shared with the streets there
    CRATER_AREA=metro python tools/marunouchi_line.py
"""
import subprocess

import marunouchi
import metro_guide
import metro_mesh
import metro_street
from area import NAME, ROOT, WORK
from common import write_json
from train import build_train

DEST = ROOT / "data" / "marunouchi"
CREDIT = "Marunouchi Line: tracks © OpenStreetMap contributors (ODbL) via Overture Maps Foundation; stations laid out by hand."


def main() -> None:
    models = WORK / "models"
    models.mkdir(parents=True, exist_ok=True)
    boxes = {}
    for station in marunouchi.stations():
        name = station.stop.code.lower()
        model = metro_mesh.build(station)
        model.export(models / f"{name}.glb")
        boxes[name] = model.bounds
    build_train(models / "metro.glb", "M")
    for name in (*boxes, "metro"):
        subprocess.run(["bun", "tools/compress.mjs", models / f"{name}.glb", DEST / f"{name}.glb"], cwd=ROOT, check=True)
    write_json(DEST / "line.json", {"attribution": CREDIT, "tiles": boxes, "landmarks": metro_guide.landmarks(),
                                    "railway": metro_guide.record()})
    metro_street.write()


if __name__ == "__main__":
    if NAME != "metro":
        raise SystemExit("Set CRATER_AREA to metro")
    main()
