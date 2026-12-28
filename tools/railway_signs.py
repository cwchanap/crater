"""The signs of the platforms and entrances, for railway.json: where they hang, which way they face and what they say.

On a platform: the station's name, the platform's number by its edge, the departures over the head of each flight and the
way out. In an entrance: the way to the platforms over the foot of each flight and on its side. The names over rows of
gates are part of the city's own signs, as at JR's in Shinjuku.
"""
import numpy as np

from railway_flights import PLATFORM, RUN, THICK, Flight, board_rows

# m from the platform to the middle of what hangs over it
HUNG = 2.55
# m past the landing, and the size of one departure display
BOARD_OFFSET, BOARD_WIDTH, BOARD_HEIGHT = 1.6, 2.4, 0.55


def _sign(kind: str, station: int, at, y: float, normal, w: float, h: float, **fields) -> dict:
    normal = np.asarray(normal, float) / np.linalg.norm(normal)
    return {"kind": kind, "station": station, **fields, "x": round(float(at[0]), 2), "y": round(float(y), 2),
            "z": round(float(at[1]), 2), "nx": round(float(normal[0]), 3), "nz": round(float(normal[1]), 3),
            "w": w, "h": h}


def gate(station: int, ja: str, en: str, row: tuple) -> list[dict]:
    """The name over a row of gates, on both faces of the board there. `row`: (one end, the other, the way out)."""
    a, b, out = row
    middle = (np.asarray(a) + b) / 2
    return [_sign("gate", station, middle + np.asarray(out) * k * 0.1, 3.35, np.asarray(out) * k, 3.9, 1.0,
                  ja=ja, en=en) for k in (1, -1)]


def names(station: int, entry: dict, at, across, boards: tuple) -> list[dict]:
    """A name board standing along the platform, readable from both sides; `across` it, towards a track. `boards`: what
    it says towards that track and towards the one behind: None of the station's own line, of another its "code" and
    "color", and where no trains run the next stations to the "north" and "south"."""
    out = []
    for k, board in zip((1, -1), boards):
        normal = np.asarray(across) * k
        said = {}
        if board:
            said = {"code": board["code"], "color": board["color"]}
        if board and "north" in board:
            # whoever reads a board that faces east has the south to the left
            left, right = ("south", "north") if normal[0] > 0 else ("north", "south")
            said |= {"left": board[left], "right": board[right]}
        out.append(_sign("name", station, np.asarray(at) + normal * 0.04, PLATFORM + 2.5, normal, 1.8, 0.62,
                         ja=entry["nameJa"], en=entry["name"], **said))
    return out


def _tinted(face) -> dict:
    """The colour of another line's `face` of a platform (railway.py)."""
    return {"color": face.color} if face.color else {}


def _numbered(face, line: str = "") -> dict:
    """The fields of a sign with the number of a `face` of a platform and where its trains go."""
    return {"platform": face.number, "ja": f"{face.number}番線 {line}{face.bound[1]}", "en": f"{face.number}  {face.bound[0]}",
            **_tinted(face)}


def number(station: int, face, at, along) -> list[dict]:
    """The platform's number near its edge, facing either way along it."""
    return [_sign("platform", station, np.asarray(at) + np.asarray(along) * k * 0.04, PLATFORM + HUNG,
                  np.asarray(along) * k, 2.3, 0.42, **_numbered(face, face.name and f"{face.name} ")) for k in (1, -1)]


def _spread(i: int, count: int, width: float) -> float:
    """How far from the middle the `i`th of `count` signs of that `width` hangs, side by side."""
    return (i - (count - 1) / 2) * (width + 0.06)


def departures(station: int, served: list, flight: Flight) -> list[dict]:
    """What is coming, over the head of a flight, for whoever has just come up; of another line, only which it is.
    `served`: the faces of the platform, from the left to the right of whoever climbs the flight."""
    out = []
    for i, face in enumerate(served):
        said = {"platform": face.number, "ja": face.bound[1], "en": face.bound[0]} if face.track else _numbered(face)
        out.append(_sign("departures" if face.track else "platform", station,
                         flight.at(RUN + BOARD_OFFSET, _spread(i, len(served), BOARD_WIDTH)), PLATFORM + HUNG, -flight.u,
                         BOARD_WIDTH, BOARD_HEIGHT, **said))
    return out


def way_out(station: int, flight: Flight, boards: int = 0) -> dict:
    """Face the platform from the back of the departure display, keeping the view up the stairs clear."""
    if boards:
        width = BOARD_WIDTH * boards + 0.06 * (boards - 1)
        return _sign("way", station, flight.at(RUN + BOARD_OFFSET + 0.08), PLATFORM + HUNG, flight.u,
                     width, BOARD_HEIGHT, ja="出口", en="Exit", arrow="up")
    return _sign("way", station, flight.at(RUN + 0.1), PLATFORM + 2.4, flight.u, 1.3, 0.36, ja="出口", en="Exit",
                 arrow="up")


def way_up(station: int, served: list, flight: Flight) -> list[dict]:
    """On the board over the foot of a flight in an entrance, a row beside each platform's number: where its trains go.
    `served` as for `departures`."""
    # the number is a square at the board's left end (railway_mesh.py)
    left, right = -flight.board + 0.75, flight.board - 0.08
    return [_sign("way", station, flight.at(flight.board_at - 0.07, (left + right) / 2), y, -flight.u, round(right - left, 2), 0.42,
                  platform=face.number, ja=face.bound[1], en=face.bound[0], arrow="up", **_tinted(face))
            for face, y in zip(sorted(served, key=lambda f: f.number), board_rows(len(served)))]


def way_beside(station: int, served: list, flight: Flight, gate: tuple) -> list[dict]:
    """On the side of a flight that runs across the view from the gates: which way its foot is. `served` as for
    `departures`, `gate`: (one end, the other, the way out). None for a flight that faces the gates, and shows them its
    own sign."""
    u = flight.u
    if abs(u @ gate[2]) > 0.5:
        return []
    across = np.array((-u[1], u[0]))
    across *= np.sign(across @ ((np.asarray(gate[0]) + gate[1]) / 2 - flight.at(RUN / 2)))
    at = flight.at(RUN * 0.45) + across * (flight.width / 2 + THICK + 0.03)
    right = np.array((across[1], -across[0]))
    arrow = "right" if -u @ right > 0 else "left"
    return [_sign("way", station, at + right * _spread(i, len(served), 2.6), 2.3, across, 2.6, 0.5,
                  platform=face.number, ja=f"{face.number}番線 {face.bound[1]}", en=face.bound[0], arrow=arrow)
            for i, face in enumerate(sorted(served, key=lambda f: f.number))]
