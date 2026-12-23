"""Download the surveyed underground model of the station into data/raw/station.parquet, skipping it if present.

It is one GML file inside PLATEAU's CityGML zip of the whole ward (770 MB), so only that member is read, by HTTP range.
The parquet keeps the polygons of the surfaces that are seen from inside (the outer shell is dropped), one ring per
row, as integers: latitude and longitude in 1e-7 degrees (1 cm), elevation (T.P.) in millimetres.
"""
import io
import os
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

import pyarrow as pa
import pyarrow.parquet as pq

from area import RAW

URL = ("https://assets.cms.plateau.reearth.io/assets/db/2866b9-e3c2-4bc4-83d3-b7b42e9b85a1/"
       "13104_shinjuku-ku_pref_2025_citygml_1_op.zip")
MEMBER = "udx/ubld/53394536_ubld_6697_op.gml"
KINDS = ("FloorSurface", "CeilingSurface", "InteriorWallSurface", "ClosureSurface", "IntBuildingInstallation", "Door",
         "Window")
# the outside of the building, which nobody sees from inside
SHELL = ("WallSurface", "RoofSurface", "GroundSurface")


class RemoteFile(io.RawIOBase):
    """A seekable view of a file on a web server that honours range requests."""

    def __init__(self, url: str):
        self.url = url
        self.at = 0
        with self._get(0, 0) as response:
            self.size = int(response.headers["Content-Range"].rsplit("/", 1)[1])

    def _get(self, first: int, last: int):
        return urllib.request.urlopen(urllib.request.Request(self.url, headers={"Range": f"bytes={first}-{last}"}))

    def seekable(self) -> bool:
        return True

    def readable(self) -> bool:
        return True

    def tell(self) -> int:
        return self.at

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        self.at = offset + (0, self.at, self.size)[whence]
        return self.at

    def readinto(self, buffer) -> int:
        if self.at >= self.size:
            return 0
        with self._get(self.at, min(self.at + len(buffer), self.size) - 1) as response:
            data = response.read()
        buffer[:len(data)] = data
        self.at += len(data)
        return len(data)


def _name(element) -> str:
    return element.tag.rsplit("}", 1)[-1]


def _rings(element) -> list[list[float]]:
    """The exterior ring of every polygon below `element`, as flat lat, lon, elevation lists without the last point."""
    out = []
    for polygon in element.iter():
        if _name(polygon) != "Polygon":
            continue
        if any(_name(part) == "interior" for part in polygon):
            raise ValueError("a polygon with holes: the parquet layout has no room for them")
        numbers = next(node for node in polygon.iter() if _name(node) == "posList").text.split()
        out.append([float(n) for n in numbers[:-3]])
    return out


def surfaces(element):
    """(kind, ring) of every wanted surface below `element`; openings are children of the wall they are cut in."""
    kind = _name(element)
    if kind == "lod1Solid" or kind in SHELL:
        return
    if kind not in KINDS:
        for child in element:
            yield from surfaces(child)
        return
    for child in element:
        if _name(child) == "opening":
            for opening in child:
                yield from surfaces(opening)
        else:
            for ring in _rings(child):
                yield kind, ring


def main() -> None:
    target = RAW / "station.parquet"
    if target.exists():
        return
    with zipfile.ZipFile(io.BufferedReader(RemoteFile(URL), 1 << 22)) as archive:
        member = next(name for name in archive.namelist() if name.endswith(MEMBER))
        root = ET.fromstring(archive.read(member))
    rows = list(surfaces(root))
    lists = pa.list_(pa.int32())
    scaled = {name: pa.array([[round(v * scale) for v in ring[i::3]] for _, ring in rows], lists)
              for i, (name, scale) in enumerate((("lat", 1e7), ("lon", 1e7), ("elevation", 1e3)))}
    table = pa.table({"kind": pa.array([kind for kind, _ in rows]), **scaled})
    RAW.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(".part")
    pq.write_table(table, partial, compression="zstd", compression_level=19, use_dictionary=["kind"],
                   column_encoding={f"{name}.list.element": "DELTA_BINARY_PACKED" for name in scaled})
    os.replace(partial, target)
    print(f"station: {len(rows)} surfaces, {target.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
