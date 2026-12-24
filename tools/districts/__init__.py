"""The districts of the city, north to south, and what the pipeline reads of all of them: their lists joined.

What only one place has (Shinjuku's gate, shrine and station) is imported from its own file.

Adding a district takes: its file here and its line in DISTRICTS (the boxes together cover the bounds in area.py), and
its row in AT_LEAST of check_world.py.
"""
from districts import shinjuku

DISTRICTS = [shinjuku]


def _list(name: str) -> list:
    return [item for district in DISTRICTS for item in getattr(district, name, ())]


def _table(name: str) -> dict:
    return {key: value for district in DISTRICTS for key, value in getattr(district, name, {}).items()}


AREAS = _list("AREAS")

PODIUM = _table("PODIUM")
HAND_MODELLED = _table("HAND_MODELLED")
KNOWN_HEIGHT = _table("KNOWN_HEIGHT")
KNOWN_LOOK = _table("KNOWN_LOOK")
PLATEAU_CLAMP = _list("PLATEAU_CLAMP")
EXTRA_TOWERS = _list("EXTRA_TOWERS")
REPAINT = _list("REPAINT")
NIGHTLIFE = _list("NIGHTLIFE")
BAR_ALLEYS = _list("BAR_ALLEYS")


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

OPEN_LINES = _list("OPEN_LINES")
WALKABLE = _list("WALKABLE")
