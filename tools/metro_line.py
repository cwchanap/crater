"""Build a line under the city (metro.py), the Marunouchi Line or the Ginza Line: a model for each station with half of the
tunnels beside it, its train, line.json, which tells the game of it, and street.json, which tells those who build the streets
over it where its stairs come up. The Ginza Line goes by the Marunouchi Line's station at Akasaka-mitsuke.

    CRATER_AREA=akasaka python tools/fetch_overture.py    # the map data, shared with the streets there
    CRATER_AREA=metro python tools/metro_line.py

    CRATER_AREA=aoyama python tools/fetch_overture.py
    CRATER_AREA=ginza_line python tools/metro_line.py
"""
import importlib
import subprocess
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor

import metro
import metro_guide
import metro_mesh
import metro_street
import metro_viaduct
from area import NAME, ROOT, WORK
from common import write_json
from train import build_train

# the module of a line by its area
LINES = {"metro": "marunouchi", "ginza_line": "ginza_line"}
MODELS = WORK / "models"


def line() -> metro.Line:
    return importlib.import_module(LINES[NAME]).LINE


def _export(name: str, make: Callable) -> None:
    source = MODELS / f"{name}.glb"
    make(source)
    subprocess.run(["bun", "tools/compress.mjs", source, line().data / f"{name}.glb"], cwd=ROOT, check=True)


def _station(index: int) -> tuple:
    """Builds the model of a station: (its name, the ground it covers)."""
    station = line().stations[index]
    name, model = station.stop.code.lower(), metro_mesh.build(station)
    if station.stop.kind == "raised":
        metro_viaduct.build(model)
    _export(name, model.export)
    return name, model.bounds


def main() -> None:
    this = line()
    MODELS.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor() as pool:
        boxes = dict(pool.map(_station, range(len(this.stops))))
    _export(this.ident, lambda path: build_train(path, this.about["code"]))
    credit = f"{this.about['name']}: tracks © OpenStreetMap contributors (ODbL) via Overture Maps Foundation; stations laid out by hand."
    boards = metro_guide.boards(this)
    write_json(this.data / "line.json", {"attribution": credit, "tiles": boxes, "landmarks": metro_guide.landmarks(this),
                                         **({"boards": boards} if boards else {}), "railway": metro_guide.record(this)})
    metro_street.write(this)


if __name__ == "__main__":
    if NAME not in LINES:
        raise SystemExit("Set CRATER_AREA to metro or ginza_line")
    main()
