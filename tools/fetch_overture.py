"""Download the OpenStreetMap-derived Overture layers for the play area into data/raw/*.parquet."""
import sys
from concurrent.futures import ThreadPoolExecutor

import pyarrow as pa
import pyarrow.fs as fs
import pyarrow.parquet as pq

from area import OVERTURE_RELEASE, BBOX, RAW

BUCKET = "overturemaps-us-west-2/release"
LAYERS = [
    ("buildings", "building"), ("buildings", "building_part"), ("transportation", "segment"),
    ("places", "place"), ("base", "infrastructure"), ("base", "land"), ("base", "land_use"), ("base", "water"),
]


def s3():
    import os
    from urllib.parse import urlparse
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


def read_file(store, path):
    west, south, east, north = BBOX
    f = pq.ParquetFile(store.open_input_file(path), pre_buffer=True)
    meta = f.metadata
    cols = {meta.schema.column(i).path: i for i in range(meta.num_columns)}
    groups = [i for i in range(meta.num_row_groups) if overlaps(meta.row_group(i), cols)]
    if not groups:
        return None
    t = f.read_row_groups(groups)
    b = t.column("bbox").combine_chunks().flatten()
    b = {name: b[i] for i, name in enumerate(t.schema.field("bbox").type.names)} if isinstance(b, list) else b
    import pyarrow.compute as pc
    mask = pc.and_(pc.and_(pc.less(b["xmin"], east), pc.greater(b["xmax"], west)),
                   pc.and_(pc.less(b["ymin"], north), pc.greater(b["ymax"], south)))
    return t.filter(mask)


def main():
    only = set(sys.argv[1:])
    store = s3()
    RAW.mkdir(parents=True, exist_ok=True)
    for theme, kind in LAYERS:
        if only and kind not in only:
            continue
        base = f"{BUCKET}/{OVERTURE_RELEASE}/theme={theme}/type={kind}"
        files = [i.path for i in store.get_file_info(fs.FileSelector(base)) if i.path.endswith(".parquet")]
        with ThreadPoolExecutor(24) as pool:
            tables = [t for t in pool.map(lambda p: read_file(store, p), files) if t is not None and t.num_rows]
        table = pa.concat_tables(tables)
        pq.write_table(table, RAW / f"{kind}.parquet", compression="zstd")
        print(f"{kind}: {table.num_rows} rows from {len(files)} files", flush=True)


if __name__ == "__main__":
    main()
