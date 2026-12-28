"""Plan side of the models made by hand in Shibuya: where each stands and what it takes up. See handmade.py.

The buildings on the Scramble Crossing are modelled whole: it takes their own walls to hang screens on them without
shop signs and relief in the way. Every screen is listed in its monument's spec under "screens", as
{"x", "z", "nx", "nz", "w", "h"} and the height of its middle "y", for the light it casts.
"""
import math

import numpy as np
import shapely
import shapely.affinity

from common import GLASS, OFFICE, PLAIN, SHOP, near, overture, polygons, primary_name, rings
from districts.shibuya import SCRAMBLE
from handmade import STAND_OFF, Monument, Site, between_walls

# Hachiko: the middle of his planter, the way he looks, and the planter's radius (m).
HACHIKO, HACHIKO_FACING, PLANTER = (14.0, 3436.0), (0.7071, -0.7071), 1.75
# Center-gai's gate stands where the street meets this point.
CENTRE_GAI, CENTRE_GAI_AT = "渋谷センター街", (-19.0, 3362.0)
# In the building that the viaduct of the Ginza Line (metro_viaduct.py) runs over, before the station's west exit.
UNDER_VIADUCT = (35.0, 3474.0)
# Of the towers: the shadowed joint between two blocks, a white edge and bronze glass.
SHADOW, WHITE, BRONZE = (52, 56, 66), (236, 238, 240), (192, 150, 112)


def standing_at(site: Site, x: float, z: float) -> dict:
    """The building over (x, z), the largest if parts overlap."""
    p = shapely.Point(x, z)
    return max((s for s in site.solids if s["y0"] == 0 and s["geom"].contains(p)), key=lambda s: s["geom"].area)


def outline(geom, slack: float = 0.6) -> list:
    return rings(shapely.simplify(geom, slack))[0]


def wall(ring: list, facing: tuple, near: tuple | None = None) -> tuple[np.ndarray, np.ndarray]:
    """The longest edge of a ring that looks towards `facing`, from its left end to its right as one faces it.

    With `near`, only edges whose middle is within 40 m of it count."""
    facing = np.array(facing) / np.linalg.norm(facing)
    edges = [(np.array(a), np.array(b)) for a, b in zip(ring, ring[1:] + ring[:1])]
    if near:
        edges = [(a, b) for a, b in edges if np.linalg.norm((a + b) / 2 - near) < 40]
    towards = [(a, b) for a, b in edges if np.dot((a[1] - b[1], b[0] - a[0]), facing) > 0.8 * np.linalg.norm(b - a)]
    return max(towards, key=lambda e: np.linalg.norm(e[1] - e[0]))


def on_wall(edge: tuple, along: float, w: float, y0: float, h: float, off: float = STAND_OFF) -> dict:
    """A flat thing `off` metres in front of a wall: its middle `along` (0..1) the edge, its foot at y0."""
    a, b = edge
    u = (b - a) / np.linalg.norm(b - a)
    n = np.array((-u[1], u[0]))
    x, z = a + (b - a) * along + n * off
    return {"x": round(float(x), 2), "z": round(float(z), 2), "nx": round(float(n[0]), 4), "nz": round(float(n[1]), 4),
            "w": round(w, 2), "h": round(h, 2), "y": round(y0 + h / 2, 2)}


def blade(edge: tuple, along: float, y0: float, h: float, text: str, colour: int, w: float = 1.3) -> dict:
    """A vertical sign standing out from a wall."""
    record = on_wall(edge, along, w, y0, h, w / 2 + 0.15)
    return {"t": text, **record, "v": 1, "c": colour}


def board(edge: tuple, along: float, y0: float, w: float, h: float, text: str, colour: int, off: float = 0.1) -> dict:
    """A flat sign on a wall."""
    return {"t": text, **on_wall(edge, along, w, y0, h, off), "v": 0, "c": colour}


def footprint(solid: dict):
    """What a monument takes the place of when it replaces a whole building."""
    return solid["geom"].buffer(0.05, join_style="mitre")


def rebuilt(site: Site, model: str, at: tuple, top: float, signs=lambda ring: [], cut=None, **spec) -> Monument:
    """A building made anew on the outline that it has on the map, or on what is left of it without `cut`. `signs` makes
    those on its walls out of its ring."""
    # one over a station counts as standing on the railway's deck
    solid = max((s for s in site.solids if s["geom"].contains(shapely.Point(at))), key=lambda s: s["geom"].area)
    ring = outline(solid["geom"].difference(cut) if cut else solid["geom"], 1.0)
    geom = shapely.Polygon(ring)
    return Monument(model, geom.centroid.x, geom.centroid.y, {"ring": ring, "top": top, **spec}, solids=[(geom, top)], replaces=footprint(solid),
                    signs=signs(ring))


def q_front(site: Site) -> Monument:
    """Q-FRONT with its south-east corner cut off flat, towards the crossing, for the giant screen."""
    solid = standing_at(site, -12, 3341)
    ring = outline(solid["geom"])
    corner = max(range(len(ring)), key=lambda i: ring[i][0] + ring[i][1])
    ring = ring[:corner] + ring[corner + 1:]
    front = wall(ring, (1, 1))
    screens = [on_wall(front, 0.5, 24.0, 9.2, 19.0), on_wall(front, 0.5, 26.0, 30.2, 2.0),
               on_wall(wall(ring, (-1, 1)), 0.5, 10.0, 10.0, 7.0)]
    geom = shapely.Polygon(ring)
    spec = {"ring": ring, "height": solid["y1"], "front": [p.tolist() for p in front], "screens": screens}
    return Monument("q_front", geom.centroid.x, geom.centroid.y, spec, solids=[(geom, solid["y1"])],
                    replaces=footprint(solid), signs=[board(front, 0.5, 35.0, 12.0, 2.6, "QFRONT", 4, 0.3)])


def screen_block(key: str, solid: dict, bands: list, screens: list, posters: list, signs: list) -> Monument:
    """A building on the crossing. `bands` are its walls from the ground up: (top, style, colour, floor height)."""
    ring = outline(solid["geom"])
    spec = {"key": key, "ring": ring, "bands": bands, "screens": screens, "posters": posters}
    geom = shapely.Polygon(ring)
    return Monument("screen_block", geom.centroid.x, geom.centroid.y, spec, solids=[(geom, bands[-1][0])],
                    replaces=footprint(solid), signs=signs)


def magnet(site: Site) -> Monument:
    """North-east of the crossing: a white block with a tall screen on its corner and a wide one up Jingu-dori."""
    solid = standing_at(site, 40, 3348)
    ring, top = outline(solid["geom"]), solid["y1"]
    corner, west, south = wall(ring, (-1, 1)), wall(ring, (-1, 0)), wall(ring, (0, 1))
    bands = [(8.4, SHOP, (226, 224, 220), 3.4), (top, PLAIN, (214, 214, 212), 4.0)]
    screens = [on_wall(corner, 0.5, 9.6, 9.5, 14.0), on_wall(west, 0.72, 19.0, 12.0, 11.0),
               on_wall(west, 0.27, 12.0, 17.0, 7.5)]
    posters = [on_wall(south, 0.5, 11.0, 9.5, 13.0, 0.3)]
    signs = [board(south, 0.5, top - 5.5, 10.0, 2.4, "MAGNET", 0), board(corner, 0.5, top - 6.0, 8.0, 2.0, "MAGNET", 7),
             board(west, 0.72, 25.5, 14.0, 2.0, "渋谷駅前", 5), blade(west, 0.5, 9.0, 12.0, "カラオケ", 6),
             board(west, 0.25, 5.0, 9.0, 1.5, "ドラッグストア", 2)]
    return screen_block("magnet", solid, bands, screens, posters, signs)


def station_front(site: Site) -> Monument:
    """South-west of the crossing, across from the station: screens over screens and blade signs."""
    solid = standing_at(site, -53, 3415)
    ring, top = outline(solid["geom"]), solid["y1"]
    corner, east, north = wall(ring, (1, -1)), wall(ring, (1, 0)), wall(ring, (0, -1))
    bands = [(top, SHOP, (196, 188, 172), 3.4)]
    screens = [on_wall(corner, 0.5, 11.4, 13.0, 9.0), on_wall(east, 0.66, 19.0, 11.0, 11.0)]
    posters = [on_wall(corner, 0.5, 11.4, 25.0, 7.0, 0.3), on_wall(east, 0.2, 9.0, 13.0, 14.0, 0.3),
               on_wall(east, 0.66, 17.0, 25.0, 6.0, 0.3), on_wall(north, 0.5, 12.0, top + 1.6, 6.0, -0.6)]
    signs = [blade(north, 0.15, 6.0, 9.0, "居酒屋", 0), blade(north, 0.85, 8.0, 12.0, "カラオケ", 4),
             blade(east, 0.41, 7.0, 14.0, "ゲームセンター", 2), board(corner, 0.5, 8.8, 10.0, 2.2, "SHIBUYA EKIMAE", 7),
             board(east, 0.66, 6.2, 12.0, 1.8, "ラーメン", 0)]
    return screen_block("station-front", solid, bands, screens, posters, signs)


def centre_gai_corner(site: Site) -> Monument:
    """West of Q-FRONT, over the mouth of Center-gai."""
    solid = standing_at(site, -52, 3347)
    ring, top = outline(solid["geom"]), solid["y1"]
    south, street = wall(ring, (0, 1)), wall(ring, (1, -1))
    bands = [(top, SHOP, (214, 204, 190), 3.4)]
    screens = [on_wall(south, 0.56, 17.0, 9.0, 9.0)]
    posters = [on_wall(south, 0.56, 16.0, top + 1.8, 6.0, -0.6), on_wall(south, 0.12, 6.0, 8.0, 13.0, 0.3)]
    signs = [blade(south, 0.95, 5.0, 12.0, "焼肉", 0), blade(street, 0.3, 5.0, 10.0, "カフェ", 3),
             blade(street, 0.7, 6.0, 11.0, "古着", 2), board(south, 0.56, 19.2, 15.0, 2.0, "センター街", 1)]
    return screen_block("centre-gai-corner", solid, bands, screens, posters, signs)


def bank_building(site: Site) -> Monument:
    """Further west along the pavement, its screen looking down the crossing's western arm."""
    solid = standing_at(site, -81, 3347)
    ring, top = outline(solid["geom"]), solid["y1"]
    south = wall(ring, (0, 1))
    bands = [(8.4, SHOP, (182, 178, 170), 3.4), (top, OFFICE, (182, 178, 170), 3.6)]
    screens = [on_wall(south, 0.58, 14.0, 13.0, 9.0)]
    posters = [on_wall(south, 0.58, 13.0, 25.0, 6.0, 0.3)]
    signs = [blade(south, 0.92, 6.0, 14.0, "英会話", 5), board(south, 0.58, 9.6, 11.0, 2.0, "眼鏡", 7)]
    return screen_block("bank", solid, bands, screens, posters, signs)


def shibuya109(site: Site) -> Monument:
    """The round tower at the tip of the fork, facing the crossing, and the lower body behind it."""
    solid = standing_at(site, -162, 3374)
    plan = solid["geom"]
    ahead = np.array(SCRAMBLE) - np.array(plan.centroid.coords[0])
    ahead /= np.linalg.norm(ahead)
    side = np.array((-ahead[1], ahead[0]))
    tip = max(plan.exterior.coords, key=lambda p: np.dot(p, ahead))
    radius = 5.0
    middle = np.array(tip) - ahead * radius
    behind = shapely.Polygon([middle + side * 60, middle - side * 60, middle - side * 60 - ahead * 120,
                              middle + side * 60 - ahead * 120])
    body = max(polygons(plan.intersection(behind)), key=lambda p: p.area)
    ring = outline(body, 1.2)
    round_plan = shapely.Point(middle).buffer(radius, quad_segs=6)
    angle = math.atan2(ahead[1], ahead[0])
    half = 0.9
    # the screen on the tower, as one flat record across the chord of its arc
    front = {"x": round(float(middle[0] + ahead[0] * (radius + STAND_OFF)), 2),
             "z": round(float(middle[1] + ahead[1] * (radius + STAND_OFF)), 2),
             "nx": round(float(ahead[0]), 4), "nz": round(float(ahead[1]), 4),
             "w": round(2 * (radius + STAND_OFF) * math.sin(half), 2), "h": 9.6, "y": 21.0}
    south, north = wall(ring, (0.3, 1)), wall(ring, (0.4, -1))
    posters = [on_wall(south, 0.62, 14.0, 9.0, 16.0, 0.3), on_wall(north, 0.6, 12.0, 9.0, 16.0, 0.3)]
    plant = np.array(body.representative_point().coords[0])
    spec = {"tower": {"x": round(float(middle[0]), 2), "z": round(float(middle[1]), 2), "r": radius,
                      "angle": round(angle, 4), "height": 42.0},
            "body": ring, "height": solid["y1"], "screen_half": half, "screens": [front], "posters": posters,
            "plant": [round(float(plant[0]), 2), round(float(plant[1]), 2)], "yaw": round(-angle, 4)}
    signs = [board(south, 0.25, 5.4, 9.0, 1.7, "SHIBUYA109", 6, 0.2), board(south, 0.75, 5.4, 9.0, 1.7, "コスメ", 7, 0.2),
             board(north, 0.5, 5.4, 9.0, 1.7, "SHIBUYA109", 6, 0.2)]
    solids = [(shapely.Polygon(ring), solid["y1"]), (round_plan, 42.0)]
    return Monument("shibuya109", float(middle[0]), float(middle[1]), spec, solids=solids,
                    replaces=solid["geom"].buffer(0.3), clear=shapely.Point(tip).buffer(6.0), signs=signs)


def hachiko() -> Monument:
    x, z = HACHIKO
    planter = shapely.Point(x, z).buffer(PLANTER, quad_segs=5)
    stone = shapely.Point(x, z).buffer(0.6, quad_segs=1)
    spec = {"x": x, "z": z, "facing": list(HACHIKO_FACING), "radius": PLANTER}
    return Monument("hachiko", x, z, spec, solids=[(planter, 0.85), (stone, 2.7)],
                    paved=shapely.Point(x, z).buffer(5.0), clear=shapely.Point(x, z).buffer(5.5))


def miyashita(site: Site) -> Monument:
    """The long low block beside the tracks, with its ribs over the roof from one long side to the other."""
    solid = standing_at(site, 115, 3136)
    geom = shapely.simplify(solid["geom"], 1.5)
    ring = outline(geom, 0.0)
    inner = outline(max(polygons(geom.buffer(-2.4, join_style="mitre")), key=lambda p: p.area), 0.6)
    south, north = np.array((97.0, 3286.0)), np.array((123.0, 2988.0))
    along = (north - south) / np.linalg.norm(north - south)
    across = np.array((-along[1], along[0]))
    ribs = []
    for d in np.arange(4.0, np.linalg.norm(north - south) - 3.0, 9.0):
        middle = south + along * d
        cut = shapely.LineString([middle - across * 60, middle + across * 60]).intersection(geom.buffer(-0.5))
        ends = shapely.get_coordinates(cut)
        if len(ends):
            s = (ends - middle) @ across
            ribs.append(np.round([*(middle + across * s.min()), *(middle + across * s.max())], 2).tolist())
    edge = shapely.LineString(ring + ring[:1])
    inside = geom.buffer(-0.2)
    posts = [np.round(shapely.get_coordinates(shapely.shortest_line(inside, edge.interpolate(d)))[0], 2).tolist()
             for d in np.arange(2.0, edge.length, 11.0)]
    meiji = wall(ring, (1, 0), near=(138.0, 3080.0))
    signs = [board(meiji, 0.5, 16.0, 19.0, 2.0, "MIYASHITA PARK", 3, 0.2),
             board(meiji, 0.5, 4.2, 9.0, 1.2, "MIYASHITA PARK", 7, 0.2)]
    spec = {"ring": ring, "inner": inner, "ribs": ribs, "posts": posts, "height": 16.8, "floor": 5.6, "rise": 6.5}
    # the mapped outline reaches further than the footprint that stands; the hotel at its north end stays
    mapped = [r["geom"] for r in overture("building") if primary_name(r) == "MIYASHITA PARK"]
    towers = shapely.union_all([s["geom"] for s in site.solids if s["y1"] > 40])
    gone = shapely.union_all([solid["geom"], *mapped]).buffer(0.3).difference(towers)
    return Monument("miyashita", geom.centroid.x, geom.centroid.y, spec, solids=[(geom, 17.8)], replaces=gone,
                    clear=geom.buffer(1.5), signs=signs)


def centre_gai_gate(site: Site) -> Monument:
    """The gate over the mouth of Center-gai, as wide as the street is between its walls."""
    street = [r["geom"] for r in overture("segment") if primary_name(r) == CENTRE_GAI]
    line = min(street, key=lambda s: s.distance(shapely.Point(CENTRE_GAI_AT)))
    start = line.project(shapely.Point(CENTRE_GAI_AT))
    step = 1.0 if line.interpolate(start + 8).x < line.interpolate(start).x else -1.0
    walls = shapely.union_all(near([s["geom"] for s in site.solids if s["y0"] == 0], line, 9.0))
    # walk into the street until there is a wall close on either side
    for d in np.arange(0.0, 30.0, 0.5):
        p = np.array(line.interpolate(start + step * d).coords[0])
        a, b = (np.array(line.interpolate(start + step * (d + k)).coords[0]) for k in (-2.0, 2.0))
        u = (b - a) / np.linalg.norm(b - a)
        centre, reach = between_walls(walls, p, u, 9.0)
        if max(reach) < 9.0 and sum(reach) < 14.0:
            break
    side = np.array((-u[1], u[0]))
    half = round(float(min(sum(reach) / 2 - 0.45, 5.5)), 2)
    gate = {"x": round(float(centre[0]), 2), "z": round(float(centre[1]), 2),
            "ux": round(float(u[0]), 4), "uz": round(float(u[1]), 4), "half": half}
    posts = [shapely.box(*(centre + side * k * half - 0.3), *(centre + side * k * half + 0.3)) for k in (1, -1)]
    signs = []
    for k in (1, -1):
        nx, nz = u * k
        signs.append({"t": CENTRE_GAI, "x": round(float(centre[0] + nx * 0.12), 2), "y": 5.72,
                      "z": round(float(centre[1] + nz * 0.12), 2), "nx": round(float(nx), 4),
                      "nz": round(float(nz), 4), "w": round(2 * half - 1.2, 2), "h": 1.25, "v": 0, "c": 5})
    return Monument("centre_gai_gate", gate["x"], gate["z"], gate, solids=[(post, 6.8) for post in posts],
                    clear=shapely.Point(centre).buffer(half + 2.0), signs=signs)


def scramble_square(site: Site) -> Monument:
    solid = standing_at(site, 156, 3508)
    ring = outline(solid["geom"], 1.0)
    geom = shapely.Polygon(ring)
    # the roof rises to the north-west
    spec = {"ring": ring, "low": 214.0, "high": 230.0, "rise": [-0.7071, -0.7071]}
    return Monument("scramble_square", geom.centroid.x, geom.centroid.y, spec, solids=[(geom, 230.0)],
                    replaces=footprint(solid))


def block(geom, y0: float, y1: float, style: int, rgb: tuple, rim: tuple | None = None,
          fins: tuple | None = None) -> dict:
    """A block of a tower(): walls of one look from y0 to y1, perhaps with a rim at the top and upright fins."""
    return {"ring": outline(geom), "y0": y0, "y1": y1, "style": style, "rgb": rgb, "rim": rim, "fins": fins}


def joint(geom, y0: float, y1: float) -> dict:
    """The dark, set back storeys between two blocks."""
    return block(geom.buffer(-2.5, join_style="mitre"), y0, y1, PLAIN, SHADOW)


def tower(key: str, standing: list[tuple], blocks: list[dict], replaces=None) -> Monument:
    """A tower modelled whole, `blocks` from the ground up, in place of the buildings over the (polygon, height) of
    `standing`, or over `replaces`."""
    walls = shapely.union_all([geom for geom, _ in standing])
    spec = {"key": key, "blocks": blocks}
    return Monument("tower", walls.centroid.x, walls.centroid.y, spec, solids=standing,
                    replaces=replaces or walls.buffer(0.05, join_style="mitre"))


def hikarie(site: Site) -> Monument:
    """Hikarie: shops, the theatre and two stacks of offices, each a block of its own."""
    low, high = standing_at(site, 325, 3405)["geom"], standing_at(site, 282, 3432)["geom"]
    whole = shapely.union(low, high.buffer(0.1, join_style="mitre")).buffer(-0.05, join_style="mitre")
    offices = shapely.affinity.translate(high.buffer(-1.0, join_style="mitre"), 3.0, -1.0)
    blocks = [block(whole, 0.0, 42.0, SHOP, (208, 212, 216), WHITE), joint(whole, 42.0, 46.0),
              block(whole, 46.0, 86.0, GLASS, (208, 220, 232), WHITE), joint(high, 86.0, 92.0),
              block(offices, 92.0, 134.0, OFFICE, (172, 186, 202), WHITE), joint(high, 134.0, 138.0),
              block(high, 138.0, 182.5, GLASS, (198, 212, 230), WHITE)]
    return tower("hikarie", [(low, 86.0), (high, 182.5)], blocks)


def fukuras(site: Site) -> Monument:
    """Fukuras: a grey stone foot, a shaft of bronze glass and a grey head."""
    geom = standing_at(site, -45, 3578)["geom"]
    stone = (164, 162, 160)
    blocks = [block(geom, 0.0, 22.0, SHOP, stone, WHITE), joint(geom, 22.0, 26.0),
              block(geom, 26.0, 78.0, GLASS, BRONZE, stone),
              block(geom.buffer(-1.5, join_style="mitre"), 78.0, 103.0, OFFICE, stone, BRONZE)]
    return tower("fukuras", [(geom, 103.0)], blocks)


def sakura_stage(site: Site, key: str, at: tuple, top: float) -> Monument:
    """One of Sakura Stage's two towers: glass behind white fins from top to foot."""
    geom = standing_at(site, *at)["geom"]
    blocks = [block(geom, 0.0, 14.0, GLASS, (150, 164, 176), WHITE),
              block(geom, 14.0, top, GLASS, (112, 128, 148), WHITE, WHITE)]
    return tower(key, [(geom, top)], blocks)


def under_viaduct(site: Site) -> Monument:
    """Shops up to the underside of the viaduct, where the map has the viaduct itself for a building's top."""
    geom = standing_at(site, *UNDER_VIADUCT)["geom"]
    return tower("under-viaduct", [(geom, 10.5)], [block(geom, 0.0, 10.5, SHOP, (206, 202, 194))])


def plan(site: Site) -> list[Monument]:
    front = q_front(site)
    blocks = [magnet(site), station_front(site), centre_gai_corner(site), bank_building(site)]
    towers = [scramble_square(site), hikarie(site), fukuras(site),
              sakura_stage(site, "sakura-shibuya", (119, 3659), 179.0),
              sakura_stage(site, "sakura-sakura", (169, 3811), 116.0)]
    return [front, *blocks, shibuya109(site), hachiko(), miyashita(site), centre_gai_gate(site), *towers,
            under_viaduct(site)]
