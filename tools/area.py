"""The play areas and pinned data versions. Change these to move or grow the map.

The western city, the streets from Tokyo Station to Ueno, the three parts of the way to Haneda, the three along the Chuo
Line and the three above the Marunouchi Line come out of the same tools, one at a time: the environment variable
CRATER_AREA picks which of AREAS (`west` if it says none).
"""
import os
from dataclasses import dataclass
from functools import partial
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
    # The game loads the city in squares of this size, a whole number of chunks.
    tile: float = 500.0
    # Where only a strip of the bounds is built: which tiles, each row's z against the x it goes from and to.
    rows: dict[int, tuple[int, int]] | None = None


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


def _strip(line: str, bbox: tuple, name: str, bounds: tuple, *wards: str, rows: dict) -> Area:
    """A part of the strip of tiles along a line: the parts share their map data."""
    data, raw = ROOT / "data" / line, ROOT / "data" / "work" / line
    return Area(bbox, bounds, wards, data / "overture", raw, raw / name, 250.0, rows)


# the lines from Shinagawa to Haneda, from Shinjuku to Tokyo north of the palace, and south of it under the ground
_along_keikyu = partial(_strip, "keikyu", (139.7185, 35.5380, 139.7960, 35.6330))
_along_chuo = partial(_strip, "chuo", (139.6900, 35.6720, 139.7760, 35.7095))
_along_marunouchi = partial(_strip, "marunouchi", (139.6950, 35.6640, 139.7760, 35.6945))

AREAS |= {
    # Shinagawa's Keikyu station and the old Tokaido down to Omorikaigan
    "tokaido": _along_keikyu("tokaido", (2918.0, 6450.0, 4168.0, 11450.0),
                             "13103_minato-ku_2023", "13109_shinagawa-ku_2023", "13111_ota-ku_2023", rows={
        6450: (3168, 3418), 6700: (3168, 3418), 6950: (3168, 3668), 7200: (3168, 3668), 7450: (3418, 3918),
        7700: (3418, 4168), 7950: (3418, 4168), 8200: (3418, 4168), 8450: (3668, 4168), 8700: (3668, 4168),
        8950: (3668, 4168), 9200: (3668, 4168), 9450: (3418, 3918), 9700: (3418, 3918), 9950: (3168, 3918),
        10200: (3168, 3668), 10450: (3168, 3668), 10700: (2918, 3418), 10950: (2918, 3418), 11200: (2918, 3418)}),
    # Heiwajima and Kamata, to where the line goes underground
    "kamata": _along_keikyu("kamata", (1918.0, 11450.0, 3418.0, 15450.0),
                            "13109_shinagawa-ku_2023", "13111_ota-ku_2023", rows={
        11450: (2918, 3418), 11700: (2918, 3418), 11950: (2918, 3418), 12200: (2918, 3418), 12450: (2668, 3418),
        12700: (2668, 3168), 12950: (2668, 3168), 13200: (2418, 2918), 13450: (2168, 2918), 13700: (2168, 2668),
        13950: (1918, 2668), 14200: (1918, 2418), 14450: (1918, 2668), 14700: (1918, 2668), 14950: (2168, 3418),
        15200: (2668, 3418)}),
    # Otorii, Anamori-inari and the airport's Terminal 3
    "haneda": _along_keikyu("haneda", (3418.0, 14950.0, 6668.0, 16450.0), "13111_ota-ku_2023", rows={
        14950: (3418, 3668), 15200: (3418, 4918), 15450: (3668, 5168), 15700: (4668, 6418), 15950: (4918, 6668),
        16200: (5668, 6668)}),
    # Sendagaya and the National Stadium to Yotsuya: its west edge is the western city's east edge
    "gaien": _along_chuo("gaien", (860.0, -30.0, 3360.0, 1470.0),
                         "13104_shinjuku-ku_2023", "13113_shibuya-ku_2023", "13103_minato-ku_2023", "13101_chiyoda-ku_2023",
                         rows={
        -30: (2610, 3360), 220: (2360, 2860), 470: (2360, 2860), 720: (860, 2860), 970: (860, 2860), 1220: (860, 1610)}),
    # along the old moat past Ichigaya to Iidabashi and Kagurazaka
    "iidabashi": _along_chuo("iidabashi", (2810.0, -1530.0, 4310.0, -30.0),
                             "13101_chiyoda-ku_2023", "13104_shinjuku-ku_2023", "13105_bunkyo-ku_2023", rows={
        -1530: (3560, 4310), -1280: (3560, 4310), -1030: (3560, 4060), -780: (3310, 3810), -530: (3310, 3810),
        -280: (2810, 3560)}),
    # Suidobashi, Tokyo Dome and Ochanomizu: its east edge is the west edge of the streets up to Ueno
    "ochanomizu": _along_chuo("ochanomizu", (4310.0, -2030.0, 6060.0, -780.0),
                              "13101_chiyoda-ku_2023", "13105_bunkyo-ku_2023", rows={
        -2030: (4310, 5060), -1780: (4310, 5060), -1530: (4310, 5560), -1280: (4810, 6060), -1030: (5560, 6060)}),
    # Akasaka-mitsuke, Hie Shrine and Nagatacho, south of the road from Yotsuya
    "akasaka": _along_marunouchi("akasaka", (2860.0, 900.0, 3860.0, 2150.0), "13101_chiyoda-ku_2023", "13103_minato-ku_2023",
                                 rows={900: (2860, 3860), 1150: (2860, 3860), 1400: (3110, 3860), 1650: (3110, 3860),
                                       1900: (3110, 3610)}),
    # the National Diet, the ministries and Hibiya Park
    "kasumigaseki": _along_marunouchi("kasumigaseki", (3860.0, 1470.0, 5110.0, 2220.0),
                                      "13101_chiyoda-ku_2023", "13103_minato-ku_2023",
                                      rows={1470: (3860, 5110), 1720: (3860, 5110), 1970: (4360, 5110)}),
    # Yurakucho and Ginza: its north edge is the south edge of the Tokyo Station tile
    "ginza": _along_marunouchi("ginza", (5110.0, 1470.0, 6360.0, 2220.0), "13101_chiyoda-ku_2023", "13102_chuo-ku_2023",
                               rows={1470: (5110, 6360), 1720: (5110, 6360), 1970: (5110, 6360)}),
    # the line itself, under all of those and beyond (marunouchi_line.py): it has no streets
    "metro": _along_marunouchi("metro", (-700.0, -900.0, 5950.0, 2000.0), rows={}),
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
TILE = _AREA.tile
ROWS = _AREA.rows
# Is it one of the parts along the Keikyu Line?
KEIKYU = _AREA.overture == ROOT / "data" / "keikyu" / "overture"
# Or along the Chuo Line?
CHUO = _AREA.overture == ROOT / "data" / "chuo" / "overture"
# Or above the Marunouchi Line?
MARUNOUCHI = _AREA.overture == ROOT / "data" / "marunouchi" / "overture"
# Or the line itself?
METRO = NAME == "metro"
