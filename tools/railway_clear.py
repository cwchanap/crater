"""Room for the trains and for people on the platforms: what of the city stands over a track or platform on the rail
deck is lifted over it, or cut away, and what is lifted gets columns where nothing else holds it up (docs/railway.md)."""
import numpy as np
import shapely

from common import polygons
from railway_flights import PLATFORM
from streets import DECK_TOP, DECK_UNDER, RAIL_TOP

# the height over the street that nothing comes under, over tracks and platforms: 3.6 m over a platform, which is more
# than 4.6 m over the rails
CLEAR = round(PLATFORM + 3.61, 2)
# a building is lifted if it keeps this much of its height, and cut away otherwise
KEPT = 1.5
# a low one that is this much over the tracks and platforms is a platform's roof in the data: nothing of it stays, or the
# rest would stand beside the platform as a wall
ROOF_SHARE = 0.8
# m from one column to the next under what is lifted, and from a wall that holds it, further than which it needs one
GRID, REACH = 9.0, 5.0


def clear(solids: list[dict], envelope) -> tuple[list[dict], list]:
    """(the buildings with room under them over `envelope`, the parts that were lifted). The parts of one building have
    keys of their own, and its `look`: the key by which it is painted. The roofs of the platforms in the data go."""
    shapely.prepare(envelope)
    out, lifted = [], []
    for solid in solids:
        geom = solid["geom"]
        if solid["y1"] <= RAIL_TOP or solid["y0"] >= CLEAR or not envelope.intersects(geom):
            out.append(solid)
            continue
        low = solid["y0"] > 0 and solid["y1"] < CLEAR + KEPT
        if low and geom.intersection(envelope).area >= ROOF_SHARE * geom.area:
            continue
        inside, outside = polygons(geom.intersection(envelope), 1.0), polygons(geom.difference(envelope), 6.0)
        whole = {**solid, "look": solid.get("look", solid["key"])}
        out += [{**whole, "geom": part, "key": f"{solid['key']}/r{j}"} for j, part in enumerate(outside)]
        for j, part in enumerate(inside):
            piece = {**whole, "geom": part, "key": f"{solid['key']}/l{j}"}
            if solid["y0"] == 0:
                # one that stands in the street beside the railway and reaches up through it ends under the deck
                out.append({**piece, "y1": min(solid["y1"], DECK_UNDER)})
            elif solid["y1"] >= CLEAR + KEPT:
                out.append({**piece, "y0": CLEAR, "collide": False})
                lifted.append((part, outside))
    return out, lifted


def columns(lifted: list, footing, taken) -> list:
    """(x, z, height they stand on) of columns under the lifted parts that are far from the rest of their building.
    `footing`: (ground they can stand on, its height) pairs, the platforms before the deck; `taken`: where none may."""
    out = []
    for part, rest in lifted:
        far = part.difference(shapely.union_all(rest).buffer(REACH)) if rest else part
        if far.is_empty:
            continue
        x0, z0, x1, z1 = far.bounds
        xs, zs = np.meshgrid(np.arange(x0 + 1.0, x1, GRID), np.arange(z0 + 1.0, z1, GRID))
        for x, z in zip(xs.ravel(), zs.ravel()):
            p = shapely.Point(x, z)
            if not far.contains(p) or taken.intersects(p):
                continue
            height = next((y for ground, y in footing if ground.contains(p)), None)
            if height is not None:
                out.append((round(float(x), 2), round(float(z), 2), height))
    return out


def footing(platforms: list, deck, envelope) -> list:
    return [(shapely.union_all([p.buffer(-0.9) for p in platforms]), PLATFORM),
            (deck.difference(envelope.buffer(0.4)), DECK_TOP)]
