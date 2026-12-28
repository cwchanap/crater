"""What of the lines under the streets (metro.py) comes up in them. metro_line.py writes it to a line's street.json beside its
models, which draw all of it; whoever builds the city there reads that, to leave room for it and to make it solid.
"""
import json

import numpy as np
import shapely

import metro
from area import BOUNDS, ROOT
from common import polygons, write_json
from handmade import Monument

STREETS = [ROOT / "data" / line / "street.json" for line in ("marunouchi", "ginza")]
# m: the height of a parapet, and the ground kept free round one and before the stairs or gates behind it
PARAPET, AROUND, BEFORE = 1.1, 1.0, 5.0


def _entrance(stair) -> dict:
    s0 = stair.run - stair.open
    return {"at": stair.at(stair.run), "solids": [(stair.kerb, PARAPET)], "holes": stair.opening,
            "clear": stair.rect(s0 - AROUND, stair.run + BEFORE, AROUND), "paved": stair.rect(s0 - AROUND, stair.run + 2.0, AROUND),
            "lamps": [stair.at(s0 + 1.0), stair.at(stair.run)]}


def _cutting(station) -> dict:
    """Yotsuya's hall and the cutting behind it."""
    from metro_mesh import HALL_TOP

    row, hall = station.rows[0], station.hall
    trench = station.band(metro.HALL[1], metro.CUTTING_END, *station.trench)
    door = shapely.LineString([row.a, row.b]).buffer(3 * metro.WALLS, cap_style="flat")
    walls = hall.buffer(metro.WALLS, join_style="mitre").difference(shapely.union(hall, door))
    rim = trench.buffer(metro.RIM, join_style="mitre").difference(shapely.union(trench, hall.buffer(metro.WALLS)))
    stairs = [stair for floor in station.floors for stair in floor.up]
    solids = [(part, HALL_TOP) for part in polygons(walls)] + [(part, PARAPET) for part in polygons(rim)]
    solids += [(stair.kerb, PARAPET) for stair in stairs] + [(box, PARAPET) for box in metro.machines(row.a, row.b)]
    whole = shapely.union(hall, trench)
    before = shapely.LineString([row.a, row.b]).buffer(BEFORE, cap_style="flat")
    # the map's station building stands there, and reaches further north
    replaced = shapely.union(whole.buffer(1.5, join_style="mitre"), station.band(-140.0, metro.HALL[1], -20.0, 36.0))
    return {"at": (row.a + row.b) / 2, "solids": solids, "holes": whole, "replaces": replaced,
            "clear": shapely.union(whole.buffer(1.5), before), "paved": before.difference(hall),
            "lamps": [station.at(s, t) for s in np.arange(metro.HALL[1] + 4.0, metro.CUTTING_END, 9.0) for t in (-4.0, 8.0)]}


def write(line: metro.Line) -> None:
    import metro_viaduct

    found = [_entrance(stair) for station in line.stations for stair in station.entrances]
    found += [_cutting(station) for station in line.stations if station.stop.kind == "open"]
    found += [metro_viaduct.street(station) for station in line.stations if station.stop.kind == "raised"]
    geom = lambda g: json.loads(shapely.to_geojson(shapely.set_precision(g, 0.01)))  # noqa: E731
    write_json(line.data / "street.json", [
        {"at": np.round(f["at"], 2).tolist(), "solids": [[geom(g), h] for g, h in f["solids"]], "lamps": np.round(f["lamps"], 1).tolist(),
         **{key: geom(f[key]) for key in ("holes", "clear", "paved", "replaces", "closed") if key in f}} for f in found])


def _here(window) -> list[dict]:
    window = window or shapely.box(*BOUNDS)
    return [f for street in STREETS for f in json.loads(street.read_text()) if window.contains(shapely.Point(f["at"]))]


def _shape(found: dict, key: str):
    return shapely.from_geojson(json.dumps(found[key])) if key in found else None


def plan(window=None) -> list[Monument]:
    """The stairs and halls in the area that is built, or in `window`: what they take up, as the line's own models draw them."""
    return [Monument("", *f["at"], {}, solids=[(shapely.from_geojson(json.dumps(g)), h) for g, h in f["solids"]],
                     **{key: _shape(f, key) for key in ("clear", "paved", "replaces")}) for f in _here(window)]


def holes(window=None):
    """Where the ground of the city is open there."""
    return shapely.union_all([_shape(f, "holes") for f in _here(window)])


def closed(window=None):
    """Where the map has a road that is no more."""
    return shapely.union_all([_shape(f, "closed") for f in _here(window)])


def lamps(window=None) -> list[float]:
    """The lights in them, for the glow by night: x, z and 0 for each."""
    return [v for f in _here(window) for x, z in f["lamps"] for v in (x, z, 0.0)]


def scattered(props: list, clear) -> list:
    """The trees or lamps, x, z and one more number each, that do not stand in the ground kept `clear`."""
    return [v for k in range(0, len(props), 3) if not clear.contains(shapely.Point(props[k:k + 2])) for v in props[k:k + 3]]
