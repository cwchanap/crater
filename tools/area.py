"""The play areas and pinned data versions. Change these to move or grow the map.

The western city and the streets from Tokyo Station to Ueno come out of the same tools, one at a time: the environment
variable CRATER_AREA picks which (`west` unless it says `ueno`).
"""
import os
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class Area:
    # west, south, east, north, in degrees
    bbox: tuple[float, float, float, float]
    # Play bounds in game metres (x east, z south): min_x, min_z, max_x, max_z
    bounds: tuple[float, float, float, float]
    wards: tuple[str, ...]
    # where the downloads are kept: those from Overture, which deletes them after 60 days, and the large ones
    overture: Path
    raw: Path
    work: Path


AREAS = {
    # Tochō to the edge of Shinjuku Gyoen, Shibuya to Ōkubo
    "west": Area((139.688, 35.652, 139.710, 35.699), (-1130.0, -1000.0, 860.0, 4000.0),
                 ("13104_shinjuku-ku_2023", "13113_shibuya-ku_2023", "13103_minato-ku_2023", "13110_meguro-ku_2023"),
                 ROOT / "data" / "raw", ROOT / "data" / "raw", ROOT / "data" / "work"),
    # Kanda, Akihabara and Okachimachi to Ueno Park: its south edge is the north edge of the Tokyo Station tile
    "ueno": Area((139.767, 35.6855, 139.779, 35.7178), (6060.0, -3030.0, 7060.0, 470.0),
                 ("13101_chiyoda-ku_2023", "13102_chuo-ku_2023", "13106_taito-ku_2023", "13105_bunkyo-ku_2023"),
                 ROOT / "data" / "ueno" / "overture", ROOT / "data" / "work" / "ueno", ROOT / "data" / "work" / "ueno"),
}
NAME = os.environ.get("CRATER_AREA", "west")
_AREA = AREAS[NAME]

BBOX = _AREA.bbox
BOUNDS = _AREA.bounds
PLATEAU_WARDS = _AREA.wards
OVERTURE, RAW, WORK = _AREA.overture, _AREA.raw, _AREA.work
# World origin (0, 0) of the game: Shinjuku Station. +X is east, -Z is north, units are metres.
ORIGIN = (139.7005, 35.6900)
OVERTURE_RELEASE = "2026-12-16.0"
OUT = ROOT / "public" / "world"

# Buildings are merged into square chunks of this size for culling, and the ground is cut along the same lines.
CHUNK = 250.0
# The game loads the city in squares of this size, a whole number of chunks.
TILE = 500.0
