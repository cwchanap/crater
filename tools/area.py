"""The play area and pinned data versions. Change these to move or grow the map."""
from pathlib import Path

# west, south, east, north: Tochō to the edge of Shinjuku Gyoen, Shibuya to Ōkubo
BBOX = (139.688, 35.652, 139.710, 35.699)
# World origin (0, 0) of the game: Shinjuku Station. +X is east, -Z is north, units are metres.
ORIGIN = (139.7005, 35.6900)
OVERTURE_RELEASE = "2026-12-16.0"
PLATEAU_WARDS = ["13104_shinjuku-ku_2023", "13113_shibuya-ku_2023", "13103_minato-ku_2023", "13110_meguro-ku_2023"]

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
WORK = ROOT / "data" / "work"
OUT = ROOT / "public" / "world"

# Play bounds in game metres (x east, z south): min_x, min_z, max_x, max_z
BOUNDS = (-1130.0, -1000.0, 860.0, 4000.0)
# Buildings are merged into square chunks of this size for culling, and the ground is cut along the same lines.
CHUNK = 250.0
# The game loads the city in squares of this size, a whole number of chunks.
TILE = 500.0
