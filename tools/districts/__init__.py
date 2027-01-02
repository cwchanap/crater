"""The districts of the area being built (area.py), north to south, and what the pipeline reads of all of them: their
lists joined.

What only one place has (Shinjuku's gate, shrine and station) is imported from its own file.

Adding a district takes: its file here and its line in DISTRICTS (the boxes together cover the bounds in area.py);
`monuments_<name>.py` and `landmarks_<name>.py`, found by their names, if it has models made by hand; its row in
AT_LEAST of check_world.py; and its stop in index.html. The ward walks share wards.py and west_wards.py and get their tiles from ward_tiles.py.
"""
import importlib
import importlib.util

from area import NAME, WARD
from districts import (akasaka, aoyama, asakusa, azabu, gaien, ginza, haneda, harajuku, iidabashi, kamata, kasumigaseki, mita,
                       namba, nihombashi, nogizaka, ochanomizu, odaiba, roppongi, shiba, shibuya, shimbashi, shinagawa, shinjuku,
                       shinsaibashi, shinsekai, shirokane, tokaido, toranomon, ueno)

DISTRICTS = {"west": [shinjuku, harajuku, shibuya], "ueno": [ueno], "tokaido": [tokaido], "kamata": [kamata],
             "haneda": [haneda], "gaien": [gaien], "iidabashi": [iidabashi], "ochanomizu": [ochanomizu],
             "akasaka": [akasaka], "kasumigaseki": [kasumigaseki], "ginza": [ginza], "nogizaka": [nogizaka],
             "roppongi": [roppongi], "azabu": [azabu], "shiba": [shiba], "shimbashi": [shimbashi], "mita": [mita],
             "shirokane": [shirokane], "shinagawa": [shinagawa], "odaiba": [odaiba], "aoyama": [aoyama],
             "toranomon": [toranomon], "nihombashi": [nihombashi], "asakusa": [asakusa], "shinsaibashi": [shinsaibashi], "namba": [namba],
             "shinsekai": [shinsekai], "metro": [], "ginza_line": []}.get(NAME)
if WARD:
    from districts import wards
    DISTRICTS = [wards]
elif DISTRICTS is None:
    raise KeyError(NAME)


def _list(name: str) -> list:
    return [item for district in DISTRICTS for item in getattr(district, name, ())]


def _table(name: str) -> dict:
    return {key: value for district in DISTRICTS for key, value in getattr(district, name, {}).items()}


AREAS = _list("AREAS")
LANDMARK_PINS = _table("LANDMARK_PINS")
VIEW_OFFSET = _table("VIEW_OFFSET")

PODIUM = _table("PODIUM")
HAND_MODELLED = _table("HAND_MODELLED")
KNOWN_HEIGHT = _table("KNOWN_HEIGHT")
KNOWN_LOOK = _table("KNOWN_LOOK")
PLATEAU_CLAMP = _list("PLATEAU_CLAMP")
EXTRA_TOWERS = _list("EXTRA_TOWERS")
UNSURVEYED = _list("UNSURVEYED")
REPAINT = _list("REPAINT")
NIGHTLIFE = _list("NIGHTLIFE")
BAR_ALLEYS = _list("BAR_ALLEYS")

HALLS = _list("HALLS")
NAMED_HALLS = _list("NAMED_HALLS")

CLOSED_FORESTS = _list("CLOSED_FORESTS")
ESTATES = _list("ESTATES")
PATH_WIDTHS = _table("PATH_WIDTHS")
NARROW_STREETS = _table("NARROW_STREETS")
NO_RAIL = _list("NO_RAIL")
NO_LAWN = _list("NO_LAWN")
WASTE_GROUND = _list("WASTE_GROUND")
WATERS = _list("WATERS")
OVERHEAD = _list("OVERHEAD")
CLIMBS = _list("CLIMBS")
SCRAMBLES = _list("SCRAMBLES")


def district_modules(kind: str) -> list:
    """The `<kind>_<district>.py` of every district that has one, north to south."""
    names = [f"{kind}_{district.__name__.rpartition('.')[2]}" for district in DISTRICTS]
    return [importlib.import_module(name) for name in names if importlib.util.find_spec(name)]


def district_of(x: float, z: float):
    """The district a point is in; the nearest one for a point outside them all."""
    def away(district) -> float:
        x0, z0, x1, z1 = district.BOX
        return max(x0 - x, 0.0, x - x1) + max(z0 - z, 0.0, z - z1)

    return min(DISTRICTS, key=away)


PLACE_WORDS = "|".join(district.PLACE_WORDS for district in DISTRICTS)
NOT_SIGNS = _list("NOT_SIGNS")
HOT = _list("HOT")
BUSY = _list("BUSY")
SIGN_STREETS = _list("SIGN_STREETS")
STATION_BOARDS = _list("STATION_BOARDS")
NOT_STORES = _list("NOT_STORES")

RAIL_STATIONS = _list("RAIL_STATIONS")

OPEN_LINES = _list("OPEN_LINES")
WALKABLE = _list("WALKABLE")
