"""Download the OpenStreetMap-derived Overture layers for the play area into its folder for them (area.py).

Overture deletes a release after 60 days, so these files are kept, with DVC or in Git: clipped to the area and cut down to
the columns the pipeline reads. A layer that is already there is skipped; delete its file to fetch it again.
"""
import os
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq
import shapely

from area import AREAS, BBOX, CHUO, GINZA, MARUNOUCHI, OVERTURE, OVERTURE_RELEASE, STRIP
from common import primary_name, to_local

BUCKET = "overturemaps-us-west-2/release"
# degrees (about 200 m) kept around BBOX when clipping
MARGIN = 0.002
# m kept round a strip of tiles, and what is kept further off: an airport's ground, buildings and water of this area (m²),
# and the tracks of the lines that go on through other areas, with the platforms there
STRIP_MARGIN, AIRFIELD, LARGE = 120.0, ("runway", "taxiway", "apron"), 8000.0
THROUGH = (("Tokyo Metro Marunouchi Line", "Tokyo Metro Ginza Line") if MARUNOUCHI else ("東京メトロ銀座線",) if GINZA
           else ("中央本線", "JR中央線") if CHUO else ())
# (theme, type): the columns the pipeline reads, besides the geometry
LAYERS = {
    ("buildings", "building"): ["id", "names", "height", "class"],
    ("buildings", "building_part"): ["building_id", "height", "min_height"],
    ("transportation", "segment"): ["subtype", "class", "subclass", "names", "connectors", "road_flags", "rail_flags",
                                    "level_rules", "access_restrictions"],
    ("places", "place"): ["id", "names", "basic_category", "confidence"],
    ("base", "infrastructure"): ["id", "class", "names", "source_tags"],
    ("base", "land"): ["id", "class"],
    ("base", "land_use"): ["class"],
    ("base", "water"): ["class"],
}


def s3():
    kw = {}
    proxy = os.environ.get("HTTPS_PROXY")
    if proxy:
        u = urlparse(proxy)
        kw["proxy_options"] = {"scheme": u.scheme, "host": u.hostname, "port": u.port}
    ca = os.environ.get("AWS_CA_BUNDLE") or os.environ.get("SSL_CERT_FILE")
    if ca:
        kw["tls_ca_file_path"] = ca
    return fs.S3FileSystem(anonymous=True, region="us-west-2", **kw)


def overlaps(group, cols):
    west, south, east, north = BBOX
    stat = lambda c: group.column(cols[c]).statistics
    xmin, xmax, ymin, ymax = (stat(f"bbox.{k}") for k in ("xmin", "xmax", "ymin", "ymax"))
    return xmin.min < east and xmax.max > west and ymin.min < north and ymax.max > south


def read_file(store, path, columns):
    west, south, east, north = BBOX
    f = pq.ParquetFile(store.open_input_file(path), pre_buffer=True)
    meta = f.metadata
    cols = {meta.schema.column(i).path: i for i in range(meta.num_columns)}
    groups = [i for i in range(meta.num_row_groups) if overlaps(meta.row_group(i), cols)]
    if not groups:
        return None
    t = f.read_row_groups(groups, columns=[*columns, "geometry", "bbox"])
    box = lambda name: pc.struct_field(t.column("bbox"), name)
    mask = pc.and_(pc.and_(pc.less(box("xmin"), east), pc.greater(box("xmax"), west)),
                   pc.and_(pc.less(box("ymin"), north), pc.greater(box("ymax"), south)))
    return t.filter(mask).drop_columns("bbox")


def slim_names(table, kind):
    """Only the names in use: the primary one, and for streets also the other languages."""
    names = table.column("names").combine_chunks()
    fields = ["primary", "common"] if kind == "segment" else ["primary"]
    slim = pa.StructArray.from_arrays([names.field(f) for f in fields], fields, mask=names.is_null())
    return table.set_column(table.schema.get_field_index("names"), "names", slim)


def clip(table):
    """Cut geometries that reach far outside the area (the land and water polygons are enormous)."""
    west, south, east, north = BBOX
    window = shapely.box(west - MARGIN, south - MARGIN, east + MARGIN, north + MARGIN)
    blobs = table.column("geometry").to_pylist()
    geoms = shapely.from_wkb(blobs)
    keep = [True] * len(blobs)
    for i in (~shapely.covered_by(geoms, window)).nonzero()[0]:
        cut = shapely.intersection(shapely.make_valid(geoms[i]), window)
        # an intersection can leave stray lines and points where an outline only touches the window
        parts = [p for p in shapely.get_parts(shapely.get_parts(cut))
                 if shapely.get_dimensions(p) == shapely.get_dimensions(geoms[i])]
        keep[i] = bool(parts)
        if parts:
            blobs[i] = shapely.to_wkb(shapely.union_all(parts))
    column = pa.array(blobs, table.schema.field("geometry").type)
    return table.set_column(table.schema.get_field_index("geometry"), "geometry", column).filter(pa.array(keep))


def near_strips(table, kind):
    """Of a long strip (area.py), only what is near it, and further off what is seen from afar."""
    strips = [shapely.box(*box) for a in AREAS.values() if a.overture == OVERTURE for box in a.strip.values()]
    window = shapely.union_all(strips).buffer(STRIP_MARGIN, join_style="mitre")
    shapely.prepare(window)
    geoms = to_local(shapely.from_wkb(table.column("geometry").to_pylist()))
    keep = shapely.intersects(window, geoms)
    if kind == "infrastructure":
        keep |= np.isin(table.column("class").to_pylist(), (*AIRFIELD, "platform"))
    if kind in ("building", "water"):
        keep |= shapely.area(geoms) > LARGE
    if kind == "segment":
        keep |= np.array([primary_name(row) in THROUGH for row in table.select(["names"]).to_pylist()])
    return table.filter(pa.array(keep))


def main():
    store = s3()
    OVERTURE.mkdir(parents=True, exist_ok=True)
    for (theme, kind), columns in LAYERS.items():
        target = OVERTURE / f"{kind}.parquet"
        if target.exists():
            continue
        base = f"{BUCKET}/{OVERTURE_RELEASE}/theme={theme}/type={kind}"
        files = [i.path for i in store.get_file_info(fs.FileSelector(base)) if i.path.endswith(".parquet")]
        with ThreadPoolExecutor(24) as pool:
            tables = [t for t in pool.map(lambda p: read_file(store, p, columns), files) if t is not None and t.num_rows]
        table = pa.concat_tables(tables)
        if "names" in columns:
            table = slim_names(table, kind)
        # streets are not clipped: their flags and junctions are positions along the whole line
        if kind != "segment":
            table = clip(table)
        if STRIP:
            table = near_strips(table, kind)
        partial = target.with_suffix(".part")
        pq.write_table(table.replace_schema_metadata(None), partial, compression="zstd", compression_level=19)
        os.replace(partial, target)
        print(f"{kind}: {table.num_rows} rows from {len(files)} files, {target.stat().st_size / 1e3:.0f} kB", flush=True)


if __name__ == "__main__":
    main()
