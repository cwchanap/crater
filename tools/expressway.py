"""The expressways: decks on pillars over the streets (material and node `viaduct`).

Only the carriageways themselves, where they are level: ramps and links are left out, and so is what runs in a tunnel from
end to end. The climb to the Rainbow Bridge is one of skyways.py.
"""
import numpy as np
import shapely

from common import bounds_box, lines, near, overture, polygons
from districts import CLIMBS
from roadgraph import CARS
from scramble import side_lines
from streets import Road, crossing_lines, segments

# m above the ground: the underside of the deck, its roadway, and the height of the parapets on it. High enough that
# its beams, 1.2 m under the deck, pass over the trains and platforms of the railway where it crosses them.
# src/ground.ts paints the shadow lines of the deck's edge at these heights.
UNDER, TOP, PARAPET = 12.2, 13.6, 1.1
# half the width of one carriageway's deck; two that are less than twice MERGE apart share one deck
HALF, MERGE = 4.5, 4.0
# metres of deck from one pier to the next: at least, and where the ground allows at most this much more
SPAN, TRIES = 28.0, 12
# radius of a single pillar in the middle and of the legs of a portal frame
PILLAR, LEG = 1.0, 0.7
# how far apart the lamps under the deck hang
LAMP_GAP = 22.0


def centre_lines() -> list:
    """The carriageways of the expressways, merged end to end; a short dip in a tunnel is bridged over."""
    found, level = [], bounds_box().difference(shapely.union_all([shapely.box(*box) for box in CLIMBS]))
    for row in overture("segment"):
        if row["class"] != "motorway" or row["subclass"] == "link" or row["geom"].geom_type != "LineString":
            continue
        buried = any("is_tunnel" in f["values"] and not f["between"] for f in row.get("road_flags") or [])
        if not buried:
            found += lines(row["geom"].intersection(level))
    merged = lines(shapely.line_merge(shapely.union_all(found)))
    return sorted(merged, key=lambda line: -line.length)


def deck(highways: list):
    """The plan of all the decks."""
    slab = shapely.union_all([line.buffer(HALF, quad_segs=3) for line in highways])
    slab = slab.buffer(MERGE, quad_segs=3).buffer(-MERGE, quad_segs=3).intersection(bounds_box()).simplify(0.3)
    return shapely.union_all(polygons(slab, 50))


def cut_under(solids: list[dict], slab) -> list[dict]:
    """Take out of every building what would stick into the deck."""
    gap = slab.buffer(0.3, join_style="mitre")
    shapely.prepare(gap)
    out = []
    for solid in solids:
        if solid["y1"] <= UNDER - 0.5 or solid["y0"] >= TOP + PARAPET or not gap.intersects(solid["geom"]):
            out.append(solid)
            continue
        rest = polygons(solid["geom"].difference(gap), 9.0)
        out += [{**solid, "geom": g, "key": f"{solid['key']}/v{j}"} for j, g in enumerate(rest)]
    return out


def occupied(slab, roads: list[Road], scrambles: list, lanes: list, buildings, rail_deck, kept: list):
    """Where no pillar may stand: in a lane, on a crossing or a footway, at a door, through the rail deck."""
    taken = [shapely.LineString(lane["pts"]).buffer(1.5, quad_segs=2) for lane in lanes]
    crossings = crossing_lines(roads, shapely.STRtree([r.line for r in roads]), scrambles) + side_lines(scrambles)
    taken += [line.buffer(2.3, quad_segs=2) for line in crossings]
    taken += [line.buffer(0.9, quad_segs=2) for _, line in segments("road", ("footway", "pedestrian", "path", "steps"))]
    taken += [r.line.buffer(r.half, quad_segs=2) for r in roads if r.cls not in CARS and r.cls != "service"]
    # pier() looks no further than a few metres past the edge of the deck
    area = shapely.union_all([*taken, near(buildings, slab, 10.0).buffer(1.2), rail_deck.buffer(0.3), *kept])
    shapely.prepare(area)
    return area


def _section(slab, p: np.ndarray, across: np.ndarray):
    """The two edges of the deck on the line through `p` in the direction `across`, or None off the deck."""
    cut = shapely.LineString([p - across * 30, p + across * 30]).intersection(slab)
    for part in lines(cut):
        if part.distance(shapely.Point(p)) < 0.1:
            a, b = np.asarray(part.coords[0]), np.asarray(part.coords[-1])
            return (a, b) if (b - a) @ across > 0 else (b, a)
    return None


def pier(a: np.ndarray, b: np.ndarray, across: np.ndarray, taken) -> tuple[list, list] | None:
    """(legs, ends of the beam) under the deck section from `a` to `b`: one pillar near the middle, or a portal frame
    with a leg at each side, whose beam covers both; None where neither has room."""

    def free(p: np.ndarray, radius: float) -> bool:
        return not shapely.dwithin(taken, shapely.Point(p), radius)

    middle, half = (a + b) / 2, float(np.linalg.norm(b - a)) / 2
    for d in sorted(np.arange(-half / 2, half / 2 + 0.1, 0.5), key=abs):
        p = middle + across * d
        if free(p, PILLAR):
            return [[*p, PILLAR]], [a, b]
    legs, ends = [], []
    for side, edge in ((-1, a), (1, b)):
        # just inside the edge first, then further in, then out over the pavement beside the deck
        offsets = [*np.arange(half - LEG, 3.0, -0.5), *np.arange(half, half + 4.0, 0.5)]
        d = next((d for d in offsets if free(middle + across * side * d, LEG)), None)
        if d is None:
            return None
        legs.append([*(middle + across * side * d), LEG])
        ends.append(edge + across * side * max(d + LEG - half, 0.0))
    return legs, ends


def piers(highways: list, slab, taken) -> tuple[list, list]:
    """The pillars and portal frames: ([x, z, radius] per leg, [ax, az, bx, bz] per crossbeam)."""
    legs, beams, middles = [], [], []
    inside = bounds_box(-2.0)
    for line in highways:
        last = -SPAN / 2
        for s in np.arange(2.0, line.length - 2.0, 1.0):
            if s - last < SPAN:
                continue
            p = np.asarray(line.interpolate(s).coords[0])
            u = np.asarray(line.interpolate(s + 1).coords[0]) - np.asarray(line.interpolate(s - 1).coords[0])
            across = np.array((-u[1], u[0])) / np.linalg.norm(u)
            section = _section(slab, p, across)
            if section is None or not inside.contains(shapely.Point(p)):
                continue
            middle = (section[0] + section[1]) / 2
            # the carriageway beside this one already stands on a pier here
            if any(np.linalg.norm(middle - other) < 0.6 * SPAN for other in middles):
                last = s
                continue
            found = pier(*section, across, taken)
            if found is None:
                # try a little further on; after that, leave this span long and try again one span later
                if s - last > SPAN + TRIES:
                    last = s - SPAN / 2
                continue
            legs += [[round(float(v), 2) for v in leg] for leg in found[0]]
            beams.append([round(float(v), 2) for end in found[1] for v in end])
            middles.append(middle)
            last = s
    return legs, beams


def lamps(highways: list) -> list:
    """[x, z] of the lamps that hang under the deck, over the street below."""
    out = []
    inside = bounds_box(-2.0)
    for line in highways:
        for s in np.arange(LAMP_GAP / 2, line.length, LAMP_GAP):
            p = line.interpolate(s)
            if inside.contains(p):
                out.append([round(p.x, 2), round(p.y, 2)])
    return out
