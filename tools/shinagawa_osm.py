"""Refresh the small ODbL extract used to build the eastern Yamanote section."""

import json
import urllib.request

import shapely as sh

from area import ROOT, WORK
from common import write_atomic

REV = "a8341e124ee8768824ee1f7e3c89b8dd744e6609"
SOURCE = f"https://raw.githubusercontent.com/ryuki-lab/tokyo-station-map/{REV}/stations"
DEST = ROOT / "data" / "shinagawa" / "osm.json"
# Snapshot, outer and inner platform outlines (one for shared islands), and the selected access node.
FEATURES = {
    "Ueno": ("ueno", [6021030, 6021027], 7040879661),
    "Okachimachi": ("okachimachi", [81606326, 60538893], 7093693307),
    "Akihabara": ("akihabara", [89034996, 60538891], 12923457390),
    "Kanda": ("kanda", [128292763, 128292761], 13205550551),
    "Tokyo": ("tokyo", [12550236, 12550237], 7087262566),
    "Yurakucho": ("ginza", [128248385, 128248384], 6284573851),
    "Shimbashi": ("shimbashi", [128199237, 128199238], 13186540327),
    "Hamamatsucho": ("hamamatsucho", [128195173, 128195824], 9085594660),
    "Tamachi": ("tamachi", [895169974, 726563985], 11204808024),
    "TakanawaGateway": ("takanawagateway", [695796246], 11185797078),
    "Shinagawa": ("shinagawa", [249319604], 9954223256),
}


def snapshot(station, suffix=""):
    path = WORK / "jy" / (station + suffix)
    if not path.exists():
        with urllib.request.urlopen(f"{SOURCE}/{station}/osm{suffix}.json") as response:
            write_atomic(path, response.read())
    return json.loads(path.read_bytes())["elements"]


def coords(points):
    return [[p["lon"], p["lat"]] for p in points]


def outline(e):
    if e["type"] == "relation":
        parts = [coords(m["geometry"]) for m in e["members"] if m["role"] == "outer"]
        line = sh.line_merge(sh.MultiLineString(parts))
    else:
        line = sh.LineString(coords(e["geometry"]))
    assert line.is_ring
    return {"osm": f"{e['type']}/{e['id']}", "ref": e["tags"]["ref"], "ring": list(line.coords)}


def main():
    rails, stations = {}, {}
    for key, (station, platforms, access) in FEATURES.items():
        rows = snapshot(station)
        for e in rows:
            tags = e.get("tags", {})
            if tags.get("railway") == "rail" and tags.get("name") == "山手線":
                rails[e["id"]] = coords(e["geometry"])
        by_id = {e["id"]: e for e in rows if e.get("tags", {}).get("railway") == "platform"}
        nodes = snapshot(station, "_poi") if station == "tokyo" else rows
        node = next(e for e in nodes if e["type"] == "node" and e["id"] == access)
        stations[key] = {
            "platforms": [outline(by_id[i]) for i in platforms],
            "access": {"osm": f"node/{access}", "point": coords([node])[0], "tags": node["tags"]},
        }
    data = {
        "attribution": "© OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright",
        "source": SOURCE,
        "stations": stations,
        "ways": rails,
    }
    write_atomic(DEST, (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode())


if __name__ == "__main__":
    main()
