"""Shared helpers: projection to game metres, raw data readers, seeded randomness and atomic writes."""
import hashlib
import json
import math
import os
import random
import sqlite3
import tempfile
from functools import lru_cache
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
import shapely

from area import BBOX, BOUNDS, ORIGIN, OVERTURE, PLATEAU_WARDS, RAW, STRIP, WARD

# facade styles, as written into TEXCOORD_1 (see docs/design.md)
# LIT is "lit trim": it glows in its own colour at night, TEXCOORD_0.x saying how strongly.
# SCREEN is a moving picture: TEXCOORD_0 runs 0..1 across and up it, TEXCOORD_1.y is its width over its height.
# HOUSE has a small bar on its ground floor, HOME the front door of who lives there.
ROOF, GLASS, OFFICE, APARTMENT, SHOP, HOUSE, PLAIN, LIT, SCREEN, HOME = range(10)
# what the map calls the sea and what reaches inland from it: the WATERS of a district on the bay
SEA = ("ocean", "bay", "canal", "basin")
# m: the parapet round an open stairwell of the station, as it is drawn and as it stops people
PARAPET_HEIGHT = 1.05

_M_PER_LON = 111_320 * math.cos(math.radians(ORIGIN[1]))
_M_PER_LAT = 110_950


def project(lonlat: np.ndarray) -> np.ndarray:
    """(longitude, latitude) rows as game (x east, z south) rows in metres."""
    return np.column_stack(((lonlat[:, 0] - ORIGIN[0]) * _M_PER_LON, (ORIGIN[1] - lonlat[:, 1]) * _M_PER_LAT))


def to_local(geom):
    """Project a lon/lat geometry to game coordinates (x east, z south) in metres."""
    return shapely.transform(shapely.force_2d(geom), project)


@lru_cache(maxsize=None)
def bounds_box(margin: float = 0.0):
    """The play bounds as a polygon, optionally grown by `margin` metres. Of a strip (area.py), only what is built."""
    if STRIP:
        strip = shapely.union_all([shapely.box(*box) for box in STRIP.values()])
        return strip.buffer(margin, join_style="mitre") if margin else strip
    x0, z0, x1, z1 = BOUNDS
    return shapely.box(x0 - margin, z0 - margin, x1 + margin, z1 + margin)


@lru_cache(maxsize=None)
def overture(kind: str) -> list[dict]:
    """Rows of one Overture layer that touch the play bounds; `geom` is in game coordinates."""
    if WARD:
        from ward_sources import streets
        return streets()[kind]
    rows = pq.read_table(OVERTURE / f"{kind}.parquet").to_pylist()
    geoms = to_local(shapely.from_wkb([r.pop("geometry") for r in rows]))
    keep = shapely.intersects(geoms, bounds_box())
    out = []
    for row, geom, inside in zip(rows, geoms, keep):
        if inside:
            row["geom"] = geom
            out.append(row)
    return out


def primary_name(row: dict) -> str | None:
    """The primary name of an Overture row, if any."""
    return (row.get("names") or {}).get("primary")


def _gpkg_wkb(blob: bytes) -> bytes:
    """Strip the GeoPackage header (magic, flags, srs, envelope) from a geometry blob."""
    envelope = [0, 32, 48, 48, 64][(blob[3] >> 1) & 7]
    return blob[8 + envelope:]


# how high the survey makes a building that nobody has measured
NOT_MEASURED = 3.0


@lru_cache(maxsize=None)
def plateau(bbox: tuple = BBOX, wards: tuple = PLATEAU_WARDS) -> list[dict]:
    """PLATEAU building footprints in the play area with height (m, or 0 if nobody has measured it), storeys and usage."""
    if WARD and not wards:
        from ward_sources import buildings
        return buildings()
    west, south, east, north = bbox
    out = []
    for ward in wards:
        db = sqlite3.connect(RAW / f"{ward}.gpkg")
        query = (
            "select gml_id, geom, measured_height, cal_height_m, storeys_above_ground, usage from building_lod0 "
            "where cast(cal_xmin as real) < ? and cast(cal_xmax as real) > ? "
            "and cast(cal_ymin as real) < ? and cast(cal_ymax as real) > ? order by gml_id"
        )
        for gid, blob, measured, calculated, storeys, usage in db.execute(query, (east, west, north, south)):
            height = float(measured or 0) if float(measured or 0) > 0 else float(calculated or 0)
            if not measured and abs(height - NOT_MEASURED) < 0.001:
                height = 0.0
            geom = to_local(shapely.from_wkb(_gpkg_wkb(blob)))
            out.append({"id": gid, "geom": geom, "height": height,
                        "storeys": int(float(storeys or 0)), "usage": usage})
        db.close()
    return out


def rng(*key) -> random.Random:
    """A random generator that depends only on `key`, so every run builds the same world."""
    digest = hashlib.blake2b("|".join(map(str, key)).encode(), digest_size=8).digest()
    return random.Random(int.from_bytes(digest, "big"))


def polygons(geom, min_area: float = 0.0) -> list:
    """All polygon parts of any geometry, dropping slivers below `min_area`."""
    if geom is None or geom.is_empty:
        return []
    parts = shapely.get_parts(shapely.get_parts(geom))
    return [p for p in parts if p.geom_type == "Polygon" and not p.is_empty and p.area > min_area]


def lines(geom) -> list:
    """All line parts of any geometry."""
    if geom is None or geom.is_empty:
        return []
    parts = shapely.get_parts(shapely.get_parts(geom))
    return [p for p in parts if p.geom_type in ("LineString", "LinearRing") and p.length > 0]


def rounded_line(pts) -> list[float]:
    """A polyline as [x, z, x, z, ...] in decimetres, as world.json has walks, without the points that rounding (or an
    earlier cut close to a corner) has doubled."""
    pts = np.round(pts, 1)
    moved = np.any(np.diff(pts, axis=0) != 0, axis=1)
    return pts[np.concatenate(([True], moved))].ravel().tolist()


def near(parts, ground, reach: float):
    """The polygons of `parts` that come within `reach` metres of `ground`, in their order, as one multipolygon. To
    give an overlay only the buildings it can touch: a whole city's are slow to work with."""
    parts, ground = shapely.get_parts(parts), shapely.get_parts(ground)
    shapely.prepare(ground)
    hit = shapely.STRtree(parts).query(ground, predicate="dwithin", distance=reach)[1]
    return shapely.multipolygons(parts[np.unique(hit)])


def rings(poly) -> list[list[list[float]]]:
    """Polygon as rings of [x, z] points: exterior first, counter-clockwise seen from above (north up)."""
    poly = shapely.orient_polygons(poly, exterior_cw=True)
    out = [np.round(np.asarray(poly.exterior.coords)[:-1], 2).tolist()]
    out += [np.round(np.asarray(i.coords)[:-1], 2).tolist() for i in poly.interiors]
    return out


def write_atomic(path: Path, data: bytes | str) -> None:
    """Write through a temporary file so readers never see a partial file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    with os.fdopen(fd, "wb") as f:
        f.write(data.encode() if isinstance(data, str) else data)
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def write_json(path: Path, obj) -> None:
    """Compact UTF-8 JSON, written atomically."""
    write_atomic(path, json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
