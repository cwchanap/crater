"""Build one of the walks between the lines or a small extension to an existing walk.

    CRATER_AREA=kudan python tools/wards.py

Run the four *_edge builds after the original Minato and Aoyama sections. To change an edge, rebuild
its parent first. The extensions share the parent's map and Places tab, so they need no runtime loader.
"""
import json

import shapely
from PIL import Image

import mapped
import maps
import strip
from area import NAME, ROOT, WARD, WORK
from common import write_atomic, write_json

DEST = ROOT / "data" / "wards"
CREDIT = (
    "Tokyo wards: buildings from MLIT Project PLATEAU 2020 via indigo-lab (CC BY 4.0), "
    "map © OpenStreetMap contributors (ODbL) via Shogo Hirasawa (CC BY 4.0)."
)
# These older guides draw the whole of a building even when it extends outside their tiles.
BESIDE = {
    "kudan": ["data/yotsuya/avenue.json"],
    "jimbocho": ["data/yotsuya/avenue.json", "data/tokyo/tile.json"],
    "tsukiji": ["data/tokyo/tile.json"],
    "aoyama_edge": ["public/world/collision.json"],
    **dict.fromkeys(("takadanobaba", "kitashinjuku", "hatagaya", "uehara", "daikanyama", "ebisu"), ["public/world/collision.json"]),
    "akebonobashi": ["public/world/collision.json", "data/yotsuya/avenue.json"],
    "ushigome": ["data/yotsuya/avenue.json"],
}


def area() -> mapped.Area:
    line = mapped.Line([], shapely.Polygon(), shapely.Polygon(), [], strip.other_rails((), []), [], [],
                       lambda solids, *_: (solids, []))
    edge = NAME.endswith("_edge")
    return mapped.Area(WORK if edge else DEST, CREDIT, line, (lambda *_: {"points": []}) if edge else strip.walking_route,
                       [], neighbours=[ROOT / path for path in BESIDE.get(NAME, [])])


def extend(parent: str) -> None:
    """Append a few small, disjoint pockets to a walk in place. Keep both images on the same metre grid."""
    folder = ROOT / "data" / ("ginza" if parent == "aoyama" else "minato")
    path = folder / f"{parent}.json"
    guide = json.loads(path.read_bytes())
    edge = json.loads((WORK / f"{NAME}.json").read_bytes())
    if guide["tiles"].keys() & edge["tiles"].keys():
        raise ValueError(f"Rebuild {parent} before adding {NAME} again")
    guide["tiles"].update(edge["tiles"])
    for key, rows in edge.items():
        if isinstance(rows, list) and rows:
            guide.setdefault(key, []).extend(rows)
    old, extra = guide["district"]["box"], edge["district"]["box"]
    box = shapely.box(*old).union(shapely.box(*extra)).bounds
    guide["district"]["box"] = box
    for layer in ("map", "glow"):
        target = folder / f"{parent}-{layer}.png"
        image = Image.new("RGB", maps.image_size(bounds=box)[:2])
        image.paste(Image.open(target).convert("RGB"), maps_offset(old, box))
        added = Image.open(WORK / f"{NAME}-{layer}.png").convert("RGB")
        for tile in edge["tiles"].values():
            image.paste(added.crop(maps_offset(tile, extra) + maps_offset(tile[2:], extra)), maps_offset(tile, box))
        if layer == "map":
            # The two minimap palettes together still fit in 8 bits.
            image = image.quantize(dither=Image.Dither.NONE)
        write_atomic(target, maps._png(image))
    for tile in edge["tiles"]:
        write_atomic(folder / f"{tile}.glb", (WORK / f"{tile}.glb").read_bytes())
    write_json(path, guide)


def maps_offset(tile, origin):
    return tuple(round((tile[i] - origin[i]) * maps.SCALE) for i in (0, 1))


if __name__ == "__main__":
    if not WARD:
        raise SystemExit("Set CRATER_AREA to a walk or edge in ward_tiles.py")
    mapped.build(area())
    if NAME.endswith("_edge"):
        extend(NAME.removesuffix("_edge"))
