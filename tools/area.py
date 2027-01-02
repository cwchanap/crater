"""The play areas and pinned data versions. Change these to move or grow the map.

CRATER_AREA picks one of AREAS (default west). The sections beside the railways and around Minato
share their map extracts. The walks between them and along the bay are laid out in ward_tiles.py.
"""
import os
from dataclasses import dataclass, field
from functools import partial
from pathlib import Path

from ward_tiles import BANDS, EDGES, tiles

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
    # Where only a strip of the bounds is built: its tiles by their names, each its own min_x, min_z, max_x, max_z.
    strip: dict[str, tuple[float, float, float, float]] = field(default_factory=dict)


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


def _strip(line: str, bbox: tuple, name: str, bounds: tuple, *wards: str, rows: dict | None = None, boxes: tuple = ()) -> Area:
    """A part of the strip of tiles along a line: the parts share their map data. `rows`: each row of its squares by its z,
    and the x that goes from and to; or `boxes`: tiles that need not be squares or in rows."""
    data, raw = ROOT / "data" / line, ROOT / "data" / "work" / line
    size = 250
    tiles = {f"{round((x - bounds[0]) / size)}_{round((z - bounds[1]) / size)}": (x, z, x + size, z + size)
             for z, (x0, x1) in (rows or {}).items() for x in range(x0, x1, size)}
    tiles |= {str(k): box for k, box in enumerate(boxes)}
    return Area(bbox, bounds, wards, data / "overture", raw, raw / name, float(size), tiles)


def _squares(*corners: tuple[int, int], size: int = 250) -> tuple:
    return tuple((x, z, x + size, z + size) for x, z in corners)


# the lines from Shinagawa to Haneda, from Shinjuku to Tokyo north of the palace, south of it under the ground, and from
# Shibuya to Asakusa
_along_keikyu = partial(_strip, "keikyu", (139.7185, 35.5380, 139.7960, 35.6330))
_along_chuo = partial(_strip, "chuo", (139.6900, 35.6720, 139.7760, 35.7095))
_along_marunouchi = partial(_strip, "marunouchi", (139.6950, 35.6640, 139.7760, 35.6945))
_along_ginza = partial(_strip, "ginza", (139.6950, 35.6540, 139.8160, 35.7250))
# and what those lines leave of Minato City, from the palace at Akasaka to the bay
_in_minato = partial(_strip, "minato", (139.7085, 35.6205, 139.7845, 35.6805))
# another city, with an origin of its own (below)
_in_osaka = partial(_strip, "osaka", (135.4955, 34.6480, 135.5105, 34.6760))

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
    "ginza": _along_marunouchi("ginza", (5110.0, 1470.0, 6610.0, 2220.0), "13101_chiyoda-ku_2023", "13102_chuo-ku_2023",
                               rows={1470: (5110, 6610), 1720: (5110, 6360), 1970: (5110, 6360)}),
    # Omotesando and Aoyama-dori to the stadiums of Jingu Gaien and on to Akasaka: from the western city's east edge
    "aoyama": _along_ginza("aoyama", (860.0, 1220.0, 3110.0, 3220.0),
                           "13103_minato-ku_2023", "13113_shibuya-ku_2023", "13104_shinjuku-ku_2023", boxes=(
        *_squares((1610, 1220), (1360, 1470), (1610, 1470), (2610, 1470)), (2860, 1400, 3110, 1720),
        *_squares(*((x, 1720) for x in range(1360, 2860, 250)), *((x, 1970) for x in range(1360, 2360, 250)),
                  (1110, 2220), (1360, 2220), (860, 2470), (1110, 2470), (860, 2720), (1110, 2720), (860, 2970)))),
    # Tameike-sanno and Toranomon, between Akasaka, Kasumigaseki and Shimbashi
    "toranomon": _along_ginza("toranomon", (3610.0, 1900.0, 4780.0, 2720.0), "13103_minato-ku_2023", "13101_chiyoda-ku_2023", boxes=(
        (3610, 1900, 3860, 2220), (3860, 1970, 4110, 2220), (4110, 1970, 4360, 2220), (3860, 2220, 4110, 2470),
        (4110, 2220, 4360, 2470), (4360, 2220, 4570, 2470), (4570, 2220, 4780, 2470), (4110, 2470, 4360, 2720),
        (4360, 2470, 4570, 2720), (4570, 2470, 4780, 2720))),
    # Nihombashi, east of the Tokyo Station tile
    "nihombashi": _along_ginza("nihombashi", (6520.0, 470.0, 7270.0, 1220.0), "13102_chuo-ku_2023", "13101_chiyoda-ku_2023",
                               boxes=_squares((6520, 470), (6770, 470), (6520, 720), (6770, 720), (7020, 720), (6520, 970))),
    # Asakusa-dori from Ueno, Kappabashi and Asakusa to the Sumida River
    "asakusa": _along_ginza("asakusa", (7060.0, -2860.0, 9110.0, -2030.0), "13106_taito-ku_2023", "13107_sumida-ku_2023", boxes=(
        (8560, -2860, 8810, -2530), *_squares((7810, -2780), (8310, -2780)),
        *_squares(*((x, -2530) for x in range(7060, 8810, 250))), (8810, -2530, 9110, -2280),
        *_squares(*((x, -2280) for x in range(7810, 8810, 250))), (8810, -2280, 9110, -2030))),
    # Aoyama Cemetery, Nezu Museum, Nogizaka and the National Art Center, and the palace's woods north of them
    "nogizaka": _in_minato("nogizaka", (1110.0, 1220.0, 2860.0, 3470.0), "13103_minato-ku_2023", "13113_shibuya-ku_2023", boxes=(
        *_squares((1360, 2470), (1860, 2470), (1360, 2970), (1860, 2970), (1860, 1220), size=500),
        *_squares((2610, 1220), (1110, 1970), (1610, 2220)), (2360, 1220, 2610, 1720), (1860, 2220, 2360, 2470),
        (2360, 1970, 2610, 2470), (2360, 2470, 2610, 2970), (1110, 2970, 1360, 3470))),
    # Akasaka's south, Tokyo Midtown, Roppongi Hills and Azabudai Hills
    "roppongi": _in_minato("roppongi", (2360.0, 1720.0, 4110.0, 3470.0), "13103_minato-ku_2023", boxes=(
        *_squares((2860, 2720), (3360, 2720), (2360, 2970), size=500), (3110, 2150, 3610, 2720), (2860, 1720, 3110, 2220),
        (2610, 1970, 2860, 2470), (2860, 2220, 3110, 2720), (3610, 2220, 3860, 2720), (2610, 2470, 2860, 2970),
        (3860, 2470, 4110, 2970), (2860, 3220, 3360, 3470), (3360, 3220, 3860, 3470))),
    # Azabu-Juban, the embassies' hills and Hiroo
    "azabu": _in_minato("azabu", (1110.0, 3470.0, 3860.0, 4970.0), "13103_minato-ku_2023", "13113_shibuya-ku_2023", boxes=(
        *_squares(*((x, z) for z in (3470, 3970, 4470) for x in (1860, 2360, 2860)), (3360, 3470), size=500),
        (1110, 3470, 1360, 3720), (1360, 3470, 1860, 3720), (3360, 3970, 3860, 4220))),
    # Tokyo Tower, Zojoji and Atago
    "shiba": _in_minato("shiba", (3860.0, 2720.0, 4860.0, 4220.0), "13103_minato-ku_2023", boxes=(
        *_squares((4360, 2720), (3860, 3220), (4360, 3220), (3860, 3720), (4360, 3720), size=500),
        *_squares((3860, 2970)), (4110, 2720, 4360, 3220))),
    # Shimbashi, Shiodome and Hamamatsucho to the piers of Takeshiba
    "shimbashi": _in_minato("shimbashi", (4780.0, 2220.0, 5860.0, 4220.0), "13103_minato-ku_2023", "13102_chuo-ku_2023", boxes=(
        *_squares((5110, 2220), *((x, z) for z in (2720, 3220, 3720) for x in (4860, 5360)), size=500),
        (4780, 2220, 5110, 2720))),
    # Mita, Tamachi and Shibaura
    "mita": _in_minato("mita", (3360.0, 4220.0, 5860.0, 5470.0), "13103_minato-ku_2023", boxes=(
        *_squares(*((x, z) for z in (4220, 4720) for x in range(3360, 5860, 500)), size=500),
        *((x, 5220, x + 500, 5470) for x in range(3360, 5860, 500)))),
    # Shirokane and Shirokanedai with the old forest of its museum
    "shirokane": _in_minato("shirokane", (1360.0, 4970.0, 3360.0, 6450.0),
                            "13103_minato-ku_2023", "13109_shinagawa-ku_2023", "13110_meguro-ku_2023", "13113_shibuya-ku_2023", boxes=(
        *_squares((1860, 4970), (2360, 4970), (2860, 4970), (1360, 5470), (1860, 5470), (2360, 5470), size=500),
        (1610, 5220, 1860, 5470), (1360, 5970, 1860, 6220), (1860, 5970, 2360, 6220), (2360, 5970, 2860, 6450))),
    # Takanawa, Sengakuji and both sides of Shinagawa Station: beside and below it lies the way to Haneda
    "shinagawa": _in_minato("shinagawa", (2668.0, 5470.0, 4360.0, 7450.0), "13103_minato-ku_2023", "13109_shinagawa-ku_2023", boxes=(
        *_squares((2860, 5470), (3360, 5470), (3860, 5470), (2668, 6450), (3418, 6450), size=500),
        *((x, 5970, x + 500, 6450) for x in (2860, 3360, 3860)), (3918, 6450, 4360, 6950), (2918, 6950, 3168, 7450),
        (3668, 6950, 4168, 7450), (4168, 6950, 4360, 7450))),
    # Konan's quays, the Rainbow Bridge and Odaiba
    "odaiba": _in_minato("odaiba", (4360.0, 5470.0, 7360.0, 7470.0), "13103_minato-ku_2023", "13109_shinagawa-ku_2023",
                         "13108_koto-ku_2023", boxes=(
        *_squares(*((x, z) for z in (5470, 5970, 6470, 6970) for x in range(4360, 7360, 500)), size=500),)),
    # Osaka's Minami: Amerikamura and Shinsaibashi, Dotonbori and Namba Station, Den Den Town down to Tsutenkaku
    "shinsaibashi": _in_osaka("shinsaibashi", (-20500.0, -1000.0, -19250.0, -500.0), "27100_osaka-shi_2022",
                              rows={z: (-20500, -19250) for z in (-1000, -750)}),
    "namba": _in_osaka("namba", (-20500.0, -500.0, -19250.0, 750.0), "27100_osaka-shi_2022",
                       rows={z: (-20500, -19250) for z in range(-500, 750, 250)}),
    "shinsekai": _in_osaka("shinsekai", (-20000.0, 750.0, -19250.0, 2000.0), "27100_osaka-shi_2022",
                           rows={750: (-20000, -19250), **{z: (-19750, -19250) for z in range(1000, 2000, 250)}}),
    # the lines themselves, under all of those and beyond (metro_line.py): they have no streets
    "metro": _along_marunouchi("metro", (-700.0, -900.0, 5950.0, 2000.0)),
    "ginza_line": _along_ginza("ginza_line", (-300.0, -3000.0, 9200.0, 3700.0)),
}
# The streets between lines and out to Tokyo Bay. These read pinned vector tiles, shared across walks.
WARD_PARTS = {**BANDS, **{name + "_edge": rects for name, rects in EDGES.items()}}
for key, rectangles in WARD_PARTS.items():
    x0, z0, x1, z1 = zip(*rectangles)
    extent = (min(x0), min(z0), max(x1), max(z1))
    AREAS[key] = _strip("wards", (139.709, 35.588, 139.852, 35.734), key, extent, boxes=tuple(tiles(rectangles)))

NAME = os.environ.get("CRATER_AREA", "west")
WARD = NAME in WARD_PARTS
_AREA = AREAS[NAME]

BBOX = _AREA.bbox
BOUNDS = _AREA.bounds
PLATEAU_WARDS = _AREA.wards
OVERTURE, RAW, WORK = _AREA.overture, _AREA.raw, _AREA.work
# Or one of the parts of Osaka?
OSAKA = _AREA.overture == ROOT / "data" / "osaka" / "overture"
# World origin (0, 0) of the game: Shinjuku Station. +X is east, -Z is north, units are metres.
# Osaka is 400 km away, where a float no longer tells centimetres. It lies 20 km west of Shinjuku in the game, out of sight of
# Tokyo: its origin is 20 km east of Namba Station, at Namba's own latitude.
ORIGIN = (135.7200, 34.6665) if OSAKA else (139.7005, 35.6900)
OVERTURE_RELEASE = "2026-12-16.0"
OUT = ROOT / "public" / "world"

# Buildings are merged into square chunks of this size for culling, and the ground is cut along the same lines.
CHUNK = 250.0
TILE = _AREA.tile
STRIP = _AREA.strip
# Is it one of the parts along the Keikyu Line?
KEIKYU = _AREA.overture == ROOT / "data" / "keikyu" / "overture"
# Or along the Chuo Line?
CHUO = _AREA.overture == ROOT / "data" / "chuo" / "overture"
# Or above the Marunouchi Line, or the Ginza Line?
MARUNOUCHI = _AREA.overture == ROOT / "data" / "marunouchi" / "overture"
GINZA = _AREA.overture == ROOT / "data" / "ginza" / "overture"
# Or one of the parts of Minato City that no line has?
MINATO = _AREA.overture == ROOT / "data" / "minato" / "overture"
