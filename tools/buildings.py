"""Building solids: PLATEAU footprints, tall Overture parts, the rail deck rule and the station passage.

A solid is a dict: geom (Polygon), y0, y1, style, tint (sRGB), floor (m), name, collide, key (seed for randomness),
usage (PLATEAU's, if known).
"""
import numpy as np
import shapely

from common import APARTMENT, GLASS, HOME, HOUSE, OFFICE, PLAIN, SHOP, overture, plateau, polygons, primary_name, rng
from districts import (BAR_ALLEYS, EXTRA_TOWERS, HAND_MODELLED, KNOWN_HEIGHT, KNOWN_LOOK, NIGHTLIFE, PLATEAU_CLAMP,
                       PODIUM, REPAINT, UNSURVEYED)
from districts.shinjuku import PASSAGE_HEADROOM, SHRINE
from streets import DECK_TOP

# Overture buildings with parts at least this tall (m) replace the PLATEAU footprints under them.
TOWER = 55.0
# What nobody has named a use for is a shed, a lavatory or a booth if it is lower (m) and smaller (m2) than this, and an
# arcade or a hall if it is larger. Up to 9 m high it is a house, if it is no larger than the last.
SHED, LARGEST_HOME = (4.6, 90.0), 200.0
# the light panels of a station on the ways up in the air (skyways.py)
STATION = (OFFICE, (212, 216, 219))
# A back street of homes alone has nothing to look at: this share of the houses has a bar on the ground floor where the survey
# says no more than that people live there, or nothing at all.
BARS = 2 / 3
# A bar has a street, an alley or a lane before its door: a small house farther from any (m) is only lived in.
STREET_SIDE = 5.0
# In the bar alleys everything up to this height (m) is a small mixed-use house, not a lit-up shop block.
BAR_HEIGHT = 11.5
# A building of KNOWN_HEIGHT keeps its PLATEAU footprint if that covers this much of its mapped outline.
SURVEYED = 0.4
# Where UNSURVEYED adds the mapped buildings that PLATEAU lacks: the smallest (m2), how much of one PLATEAU may have, and
# those within how many metres, with the least and the most that they may say, give the height that the map does not.
FILL_FROM, FILL_SHARE, NEIGHBOURS, FILL_HEIGHTS = 40.0, 0.3, 30.0, (6.0, 30.0)

FLOOR_HEIGHT = {GLASS: 4.0, OFFICE: 3.6, APARTMENT: 3.0, SHOP: 3.4, HOUSE: 2.8, PLAIN: 4.0, HOME: 2.8}
# What a storey is high (m) in a building that is only known by their number; elsewhere 3.2.
STOREY = {"業務施設": 4.3, "商業施設": 4.3, "宿泊施設": 3.5, "運輸倉庫施設": 5.0, "文教厚生施設": 3.8, "供給処理施設": 5.0, "官公庁施設": 4.0}
# An annex has the storeys of its whole house in the survey: a footprint with less ground (m2) than this for each of them,
# with what stands within some metres of it as a part of the same building, has only one.
GROUND, BESIDE = 7.0, 2.0
TINTS = {
    GLASS: [(118, 138, 164), (96, 116, 140), (140, 162, 178), (86, 100, 122), (146, 166, 170)],
    OFFICE: [(178, 172, 162), (160, 156, 150), (196, 188, 172), (142, 108, 90), (122, 96, 82), (214, 210, 202), (150, 150, 156)],
    APARTMENT: [(192, 174, 152), (164, 128, 106), (208, 200, 188), (140, 106, 92), (182, 182, 184), (174, 154, 130)],
    SHOP: [(172, 162, 152), (204, 196, 182), (132, 126, 122), (154, 112, 94), (220, 216, 212), (108, 110, 120), (186, 150, 130)],
    HOUSE: [(188, 178, 162), (162, 152, 142), (208, 202, 192), (124, 112, 106)],
    HOME: [(214, 208, 198), (198, 188, 170), (176, 170, 162), (226, 222, 214), (152, 134, 118), (126, 120, 116), (188, 178, 162)],
    PLAIN: [(196, 190, 178), (170, 166, 158), (148, 146, 142), (178, 164, 144)],
}
def in_nightlife(x: float, z: float) -> bool:
    return any(a <= x <= c and b <= z <= d for a, b, c, d in NIGHTLIFE)


def bar_or_home(key: str) -> int:
    return HOUSE if rng("bar", key).random() < BARS else HOME


def look_of(key: str, usage: str | None, height: float, footprint) -> tuple[int, tuple]:
    """The style and the tint of a building's walls by what it is used for."""
    g = rng("look", key)
    hot = in_nightlife(footprint.centroid.x, footprint.centroid.y)
    if usage == "業務施設":
        style = GLASS if (height > 45 and g.random() < 0.7) or g.random() < 0.15 else OFFICE
        if hot and height < 36 and g.random() < 0.6:
            style = SHOP
    elif usage == "商業施設":
        style = SHOP if height < 45 else GLASS
    elif usage in ("宿泊施設", "共同住宅"):
        style = APARTMENT
    elif usage == "住宅":
        style = SHOP if hot else bar_or_home(key)
    elif usage in ("店舗等併用住宅", "作業所併用住宅"):
        style = SHOP if hot else HOUSE
    elif usage in ("文教厚生施設", "官公庁施設", "運輸倉庫施設"):
        style = OFFICE
    elif usage in ("工場", "供給処理施設"):
        style = PLAIN
    elif height > 45:
        style = GLASS if g.random() < 0.6 else OFFICE
    elif hot:
        style = SHOP
    elif height < SHED[0] and footprint.area < SHED[1]:
        style = PLAIN
    elif height < SHED[0] or (height < 9 and footprint.area > LARGEST_HOME):
        style = OFFICE
    else:
        style = bar_or_home(key) if height < 9 else (APARTMENT if g.random() < 0.55 else OFFICE)
    return style, g.choice(TINTS.get(style, TINTS[OFFICE]))


def _solid(geom, y0, y1, key, usage=None, name=None, look=None, floor=None, collide=True) -> dict:
    style, tint = look or KNOWN_LOOK.get(name) or look_of(key, usage, y1 - y0, geom)
    return {"geom": geom, "y0": float(y0), "y1": float(y1), "style": style, "tint": tint,
            "floor": floor or FLOOR_HEIGHT[style], "name": name, "collide": collide and y0 == 0, "key": key, "usage": usage}


def station(geom, y0: float, y1: float, key: str) -> dict:
    return _solid(geom, y0, y1, key, look=STATION)


def _repainted(footprint) -> tuple | None:
    """The (style, tint) that REPAINT gives a footprint, if any."""
    return next(((style, tint) for point, radius, area, style, tint in REPAINT
                 if footprint.area < area and footprint.distance(shapely.Point(point)) < radius), None)


def _mapped_names():
    """A function giving the name of the mapped building that covers most of a footprint, if more than half of it."""
    named = [(shapely.make_valid(b["geom"]), primary_name(b)) for b in overture("building") if primary_name(b)]
    tree = shapely.STRtree([geom for geom, _ in named])

    def name_of(footprint) -> str | None:
        shares = [(named[i][0].intersection(footprint).area, named[i][1])
                  for i in tree.query(footprint, predicate="intersects")]
        share, name = max(shares, default=(0.0, None))
        return name if share > footprint.area / 2 else None

    return name_of


def _mapped_outline(point: tuple):
    """The smallest mapped building around a point."""
    at = shapely.Point(point)
    return min((g for b in overture("building") if (g := shapely.make_valid(b["geom"])).contains(at)),
               key=lambda g: g.area)


def _clamped(footprint, height: float) -> list[tuple]:
    """(polygon, height) pieces of a footprint: one, unless PLATEAU_CLAMP knows better than LOD1."""
    for point, clamped, towers in PLATEAU_CLAMP:
        if not footprint.contains(shapely.Point(point)):
            continue
        pieces = []
        for where, top in towers:
            outline = where if isinstance(where, shapely.Polygon) else _mapped_outline(where)
            pieces += [(g, top) for g in polygons(footprint.intersection(outline), 30.0)]
            footprint = footprint.difference(outline.buffer(0.05, join_style="mitre"))
        return [(g, clamped) for g in polygons(footprint, 30.0)] + pieces
    return [(footprint, height)]


def unmeasured_storeys(rows: list[dict]) -> dict[str, int]:
    """The storeys of PLATEAU's buildings that nobody has measured, by their id."""
    unmeasured = [row for row in rows if row["height"] < 2.5]
    tree = shapely.STRtree([row["geom"] for row in unmeasured])
    out = {}
    for row in unmeasured:
        beside = [unmeasured[i] for i in tree.query(row["geom"], predicate="dwithin", distance=BESIDE)]
        ground = sum(other["geom"].area for other in beside if other["storeys"] == row["storeys"])
        out[row["id"]] = max(row["storeys"], 1) if ground >= GROUND * row["storeys"] else 1
    return out


def _plateau_solids() -> list[dict]:
    alleys = shapely.union_all(BAR_ALLEYS)
    name_of = _mapped_names()
    unmeasured = unmeasured_storeys(plateau())
    out = []
    for row in plateau():
        storeys = unmeasured.get(row["id"], row["storeys"])
        measured = storeys * STOREY.get(row["usage"], 3.2) if row["id"] in unmeasured else row["height"]
        for i, whole in enumerate(polygons(row["geom"], 9.0)):
            pieces = _clamped(whole, measured)
            for j, (geom, height) in enumerate(pieces):
                floor = None
                if storeys > 1 and 2.6 <= height / storeys <= 5.0:
                    floor = round(height / storeys, 2)
                key = f"{row['id']}/{i}" if len(pieces) == 1 else f"{row['id']}/{i}/{j}"
                look = _repainted(geom)
                if len(pieces) > 1 and not row["usage"] and not look:
                    # the foot of a tower and what joins two halls are nobody's home
                    look = (OFFICE, rng("foot", key).choice(TINTS[OFFICE]))
                if height <= BAR_HEIGHT and alleys.contains(geom.representative_point()):
                    look = (HOUSE, rng("bar", key).choice(TINTS[HOUSE]))
                out.append(_solid(geom, 0, height, key, row["usage"], name_of(geom), look, floor))
    return out


def _known_heights(solids: list[dict]) -> list[dict]:
    """The buildings of KNOWN_HEIGHT at their heights, added from the map where PLATEAU has little or none of them."""
    footprints = shapely.STRtree([s["geom"] for s in solids])
    dropped, added = set(), []
    for building in overture("building"):
        name = primary_name(building)
        if name not in KNOWN_HEIGHT:
            continue
        height = KNOWN_HEIGHT[name]
        outline = shapely.make_valid(building["geom"])
        near = [int(i) for i in footprints.query(outline, predicate="intersects")]
        own = max((i for i in near if solids[i]["name"] == name), key=lambda i: solids[i]["geom"].area, default=None)
        if own is not None and solids[own]["geom"].area >= SURVEYED * outline.area:
            geom, key, usage = (solids[own][k] for k in ("geom", "key", "usage"))
            solids[own] = _solid(geom, 0, height, key, usage, name, _repainted(geom))
            continue
        under = {i for i in near if solids[i]["geom"].intersection(outline).area > solids[i]["geom"].area / 2}
        dropped |= under
        beside = shapely.union_all([solids[i]["geom"] for i in near if i not in under])
        rest = outline.difference(beside.buffer(0.1, join_style="mitre"))
        added += [_solid(g, 0, height, f"{building['id']}/m{j}", name=name) for j, g in enumerate(polygons(rest, 30.0))]
    return [s for i, s in enumerate(solids) if i not in dropped] + added


def _unsurveyed(solids: list[dict]) -> list[dict]:
    """The mapped buildings within UNSURVEYED that PLATEAU has next to nothing of: newer ones, embassies, shrines. They are as
    high as the map says, or else as the houses round them."""
    footprints = np.array([s["geom"] for s in solids], dtype=object)
    tree, places = shapely.STRtree(footprints), shapely.union_all([shapely.box(*box) for box in UNSURVEYED])
    out = []
    for building in overture("building") if UNSURVEYED else ():
        outline = shapely.make_valid(building["geom"])
        if outline.area < FILL_FROM or not places.contains(outline.centroid):
            continue
        beside = shapely.union_all(footprints[tree.query(outline, predicate="intersects")])
        if beside.intersection(outline).area > FILL_SHARE * outline.area:
            continue
        near = [solids[i]["y1"] for i in tree.query(outline, predicate="dwithin", distance=NEIGHBOURS)]
        height = building["height"] or float(np.clip(np.median(near), *FILL_HEIGHTS) if near else FILL_HEIGHTS[0])
        rest = outline.difference(beside.buffer(0.1, join_style="mitre"))
        out += [_solid(part, 0, height, f"{building['id']}/n{j}", name=primary_name(building))
                for j, part in enumerate(polygons(rest, FILL_FROM / 2))]
    return out


def _tower_solids(building: dict, parts: list[dict], base: float) -> list[dict]:
    """Solids for one tower: parts where they rise, the rest of the outline at the body height."""
    name = primary_name(building)
    look = KNOWN_LOOK.get(name) or look_of(building["id"], "業務施設", base, building["geom"])
    solids, covered = [], shapely.Polygon()
    ground = sorted((p for p in parts if not p["min_height"] and p["height"]), key=lambda p: -p["height"])
    for n, part in enumerate(ground):
        for i, geom in enumerate(polygons(part["geom"].difference(covered), 12.0)):
            solids.append(_solid(geom, 0, part["height"], f"{building['id']}/{n}/{i}", name=name, look=look))
        covered = shapely.union(covered, part["geom"].buffer(0.05, join_style="mitre"))
    for i, geom in enumerate(polygons(building["geom"].difference(covered), 30.0)):
        solids.append(_solid(geom, 0, base, f"{building['id']}/body/{i}", name=name, look=look))
    raised = [p for p in parts if p["min_height"] and p["height"] and p["height"] > p["min_height"]]
    for n, part in enumerate(sorted(raised, key=lambda p: p["min_height"])):
        pieces = list(_clear_of(part["geom"], part["min_height"], part["height"], solids))
        for i, (geom, bottom) in enumerate(pieces):
            solids.append(_solid(geom, bottom, part["height"], f"{building['id']}/u{n}/{i}",
                                 name=name, look=look, collide=False))
    return solids


def _clear_of(geom, bottom: float, top: float, standing: list[dict]):
    """(polygon, bottom) pieces of a raised part outside the solids it overlaps, so no two walls coincide.

    `standing` solids all start at or below `bottom`.
    """
    for solid in standing:
        if solid["y1"] <= bottom or not geom.intersects(solid["geom"]):
            continue
        if solid["y1"] < top - 0.5:
            yield from ((g, solid["y1"]) for g in polygons(geom.intersection(solid["geom"]), 8.0))
        geom = geom.difference(solid["geom"].buffer(0.1, join_style="mitre"))
    yield from ((g, bottom) for g in polygons(geom, 8.0))


def load_solids() -> tuple[list[dict], dict]:
    """All building solids, plus the outlines and parts of the hand-modelled towers."""
    parts = {}
    for part in overture("building_part"):
        parts.setdefault(part["building_id"], []).append(part)
    solids = _known_heights(_plateau_solids())
    solids += _unsurveyed(solids)
    footprints = shapely.STRtree([s["geom"] for s in solids])
    dropped, clipped = set(), {}
    towers, hand = [], {}
    for i in footprints.query(shapely.Point(SHRINE["x"], SHRINE["z"]), predicate="intersects"):
        dropped.add(int(i))
        hand["shrine"] = {"outline": solids[i]["geom"]}
    for building in overture("building"):
        name = primary_name(building)
        # parts without heights say nothing about the shape, and the footprint does
        own = [p for p in parts.get(building["id"], []) if p["height"]]
        top = building["height"] or max((p["height"] for p in own), default=0)
        if not (name in EXTRA_TOWERS or name in HAND_MODELLED or (own and top >= TOWER)):
            continue
        outline = shapely.make_valid(building["geom"])
        overlaps = []
        for i in footprints.query(outline, predicate="intersects"):
            share = solids[i]["geom"].intersection(outline).area
            overlaps.append((int(i), share, share / solids[i]["geom"].area))
        base = PODIUM.get(name) or building["height"]
        if not base:
            covered = [(solids[i]["y1"], share) for i, share, ratio in overlaps if ratio > 0.5]
            base = sum(h * a for h, a in covered) / sum(a for _, a in covered) if covered else top
        for i, share, ratio in overlaps:
            if ratio > 0.5:
                dropped.add(i)
            elif share > 4:
                clipped.setdefault(i, []).append(outline)
        if name in HAND_MODELLED:
            hand[HAND_MODELLED[name]] = {"outline": outline, "parts": own, "base": base}
        else:
            towers += _tower_solids(building, own, base)
    out = []
    for i, solid in enumerate(solids):
        if i in dropped:
            continue
        if i not in clipped:
            out.append(solid)
            continue
        rest = solid["geom"].difference(shapely.union_all(clipped[i]).buffer(0.1, join_style="mitre"))
        for j, geom in enumerate(polygons(rest, 15.0)):
            # a tall leftover beside a tower is its podium, not a second tower
            y1 = min(solid["y1"], 30.0) if solid["y1"] >= 55 else solid["y1"]
            out.append({**solid, "geom": geom, "y1": y1, "key": f"{solid['key']}/{j}"})
    return out + towers, hand


def carve_streets(solids: list[dict], street_lines: list[tuple]) -> list[dict]:
    """Open a corridor wherever a mapped street runs through a ground footprint. `street_lines`: (line, half width)."""
    tree = shapely.STRtree([line for line, _ in street_lines])
    out = []
    for solid in solids:
        hits = tree.query(solid["geom"], predicate="intersects") if solid["collide"] else []
        cuts = []
        for i in hits:
            line, half = street_lines[i]
            if line.intersection(solid["geom"]).length > 3.0:
                cuts.append(line.buffer(half, cap_style="flat"))
        if not cuts:
            out.append(solid)
            continue
        rest = solid["geom"].difference(shapely.union_all(cuts))
        out += [{**solid, "geom": g, "key": f"{solid['key']}/c{j}"} for j, g in enumerate(polygons(rest, 9.0))]
    return out


def close_bars(solids: list[dict], ways: list[tuple], green) -> None:
    """Small houses in parks and gardens, behind temples and at the back of others are homes, not bars."""
    streets = shapely.STRtree([line.buffer(half) for line, half in ways])
    houses = [solid for solid in solids if solid["style"] == HOUSE]
    footprints = np.array([solid["geom"] for solid in houses], dtype=object)
    away = shapely.distance(footprints, streets.geometries[streets.nearest(footprints)]) if len(houses) and len(streets) else []
    shapely.prepare(green)
    for solid, distance in zip(houses, away):
        if distance > STREET_SIDE or green.contains(solid["geom"].representative_point()):
            solid["style"], solid["tint"] = HOME, rng("home", solid["key"]).choice(TINTS[HOME])


def place_on_deck(solids: list[dict], deck) -> list[dict]:
    """Footprints mostly over the rail deck (platform roofs, station halls) sit on it and block nothing below."""
    shapely.prepare(deck)
    for solid in solids:
        geom = solid["geom"]
        if solid["y0"] == 0 and deck.intersects(geom) and deck.intersection(geom).area > 0.5 * geom.area:
            solid["y0"] = DECK_TOP
            solid["y1"] = max(solid["y1"], DECK_TOP + 3.0)
            solid["collide"] = False
    return solids


def cut_passage(solids: list[dict], passage) -> list[dict]:
    """Raise the lower floors inside `passage` so people can walk through."""
    out = []
    for solid in solids:
        geom = solid["geom"]
        if solid["y0"] != 0 or not geom.intersects(passage):
            out.append(solid)
            continue
        for j, rest in enumerate(polygons(geom.difference(passage), 4.0)):
            out.append({**solid, "geom": rest, "key": f"{solid['key']}/p{j}"})
        if solid["y1"] > PASSAGE_HEADROOM + 1:
            for j, over in enumerate(polygons(geom.intersection(passage), 4.0)):
                out.append({**solid, "geom": over, "y0": PASSAGE_HEADROOM, "collide": False,
                            "key": f"{solid['key']}/o{j}"})
    return out


def ground_union(solids: list[dict]):
    """Union of everything solid at ground level."""
    return shapely.union_all(np.array([s["geom"] for s in solids if s["collide"]], dtype=object), grid_size=0.01)
