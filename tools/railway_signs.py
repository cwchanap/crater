"""The signs of the platforms and entrances, for railway.json: where they hang, which way they face and what they say.

On a platform: the station's name, the platform's number by its edge, the departures over the head of each flight and the
way out. In an entrance: the way to the platforms at the foot of each flight. The names over rows of gates are part of
the city's own signs, as at JR's in Shinjuku.
"""
import numpy as np

from railway_flights import PLATFORM, RUN, THICK, Flight

# m from the platform to the middle of what hangs over it
HUNG = 2.55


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


def names(station: int, entry: dict, at, across) -> list[dict]:
    """A name board standing along the platform, readable from both sides; `across` it, towards a track."""
    return [_sign("name", station, np.asarray(at) + np.asarray(across) * k * 0.04, PLATFORM + 2.5,
                  np.asarray(across) * k, 1.8, 0.62, ja=entry["nameJa"], en=entry["name"]) for k in (1, -1)]


def number(station: int, platform: str, line: str, bound: tuple, at, along) -> list[dict]:
    """The platform's number near its edge, facing either way along it. `bound`: (English, Japanese) direction."""
    return [_sign("platform", station, np.asarray(at) + np.asarray(along) * k * 0.04, PLATFORM + HUNG,
                  np.asarray(along) * k, 2.3, 0.42, platform=platform, ja=f"{platform}番線 {line} {bound[1]}",
                  en=f"{platform}  {bound[0]}") for k in (1, -1)]


def departures(station: int, platform: str, bound: tuple, flight: Flight) -> dict:
    """What is coming, over the head of a flight, for whoever has just come up."""
    return _sign("departures", station, flight.at(RUN + 1.6), PLATFORM + HUNG, -flight.u, 2.4, 0.55,
                 platform=platform, ja=bound[1], en=bound[0])


def way_out(station: int, flight: Flight) -> dict:
    """Over the head of a flight, seen from the platform: the way down."""
    return _sign("way", station, flight.at(RUN + 0.1), PLATFORM + 2.4, flight.u, 1.3, 0.36, ja="出口", en="Exit",
                 arrow="up")


def way_up(station: int, platform: str, bound: tuple, flight: Flight) -> dict:
    """Over the foot of a flight in an entrance: where it goes."""
    return _sign("way", station, flight.at(-0.3), 3.0, -flight.u, min(flight.width, 2.6), 0.42, platform=platform,
                 ja=f"{platform}番線 {bound[1]}", en=bound[0], arrow="up")


def way_beside(station: int, platform: str, bound: tuple, flight: Flight, gate: tuple) -> list[dict]:
    """On the side of a flight that runs across the view from the gates: which way its foot is. `gate`: (one end, the
    other, the way out). None for a flight that faces the gates, and shows them its own sign."""
    u = flight.u
    if abs(u @ gate[2]) > 0.5:
        return []
    across = np.array((-u[1], u[0]))
    across *= np.sign(across @ ((np.asarray(gate[0]) + gate[1]) / 2 - flight.at(RUN / 2)))
    at = flight.at(RUN * 0.45) + across * (flight.width / 2 + THICK + 0.03)
    arrow = "right" if -u @ (across[1], -across[0]) > 0 else "left"
    return [_sign("way", station, at, 2.3, across, 2.6, 0.5, platform=platform, ja=f"{platform}番線 {bound[1]}",
                  en=bound[0], arrow=arrow)]
