"""The grounds of temples and shrines, and graveyards, wherever the map has them within HALLS. A building of one becomes halls
under sweeping roofs, as many as its footprint takes, with a court of gravel before them and a post with its name; a shrine
has a torii too. Graveyards get rows of stones between their paths. What the map does not tell stands in NAMED_HALLS: a
point in the main hall, its name, its look (LOOKS in precincts_mesh.py), and a point that it looks towards, or None if that
is where the most open ground is.

The great ones are planned by hand out of the same parts (`hall`, `torii`, in precincts_mesh.py).
"""
import re
from dataclasses import dataclass

import numpy as np
import shapely

import streets
from common import bounds_box, overture, polygons, primary_name, rng
from districts import HALLS, NAMED_HALLS, WASTE_GROUND
from handmade import Monument, Site, rectangle

TEMPLE_NAME = re.compile(r"(寺|院|堂|庵|坊|本殿|大殿)$|Temple|-ji$")
SHRINE_NAME = re.compile(r"(神社|稲荷|大明神|天満宮|八幡宮?|神明宮|東照宮|社殿|拝殿)$|Shrine|Jinja")
# a building of the map is one for sure by these alone
SURE_NAME = re.compile(r"(寺|神社|稲荷|本堂|大殿|安国殿|経蔵|拝殿|社殿|開山堂|太子堂|観音堂|東照宮|八幡宮|本院)$")
SECULAR = re.compile(r"会館|センター|宗務|連盟|仏教会|納骨|霊園|墓地|図書館|病院|医院|学院|大学|講堂|仮本堂|Open|Stay|オープン|Okoshi")
WORSHIP = re.compile(r"worship|temple|shrine|religious")
# PLATEAU's use of such buildings, or none; the smallest and largest ground (m2) and the greatest height (m) of one that only
# a pin on the map speaks of, and of one that the map draws as a temple
USES, GROUND, PINNED, DRAWN = (None, "文教厚生施設"), (45.0, 3000.0), 14.6, 20.0
# PLATEAU gives this height (m) to what it has not measured
UNKNOWN = 4.0
# m of the grid on which rectangles are fitted, the narrowest hall, and how many one building may have
CELL, NARROWEST, MOST = 0.5, 3.6, 4
# the rise of a roof over half the depth of its hall, and the lowest and highest eaves (m)
SLOPE, EAVES = 0.72, (3.0, 6.6)
# m before a hall: how far one looks for what stands there, the longest court, the shortest with a torii, and half a path;
# and how deep the steps of a porch are, and how far off its posts stand
LOOK, COURT, TORII_FROM, PATH = 26.0, 15.0, 8.0, 1.2
STEPS, POSTS = 1.26, 2.1
# rows of stones: m between rows, between stones, about how long a row is, the way left between two, and what paths and walls keep free
ROWS = {"cemetery": (4.6, 2.8, 18.0), "grave_yard": (2.9, 1.7, 9.0)}
AISLE, FREE = 2.4, 0.9
# one row in this many is left out, for a tree
TREE_IN = 9


@dataclass
class Holy:
    """A building of a temple or shrine, and what NAMED_HALLS knows of it."""

    solid: dict
    name: str | None
    shrine: bool
    look: str | None = None
    # a point in its main hall, and one that this looks towards
    main: tuple | None = None
    towards: tuple | None = None


def hall(middle, front, half: tuple, eave: float, ridge: float, key: str, look: str = "temple", porch: bool = False,
         **more) -> tuple[Monument, object]:
    """A hall that looks towards the unit vector `front`, `half` as wide to either side and as deep; and its ground. A
    `porch` has steps up to the doors, and a roof over them on two posts."""
    axis = (float(front[1]), float(-front[0]))
    ground = rectangle(middle, axis, half)
    solids = [(ground, round(ridge, 1))]
    spec = {"middle": _r(middle), "axis": [round(v, 4) for v in axis], "half": _r(half), "eave": round(eave, 2),
            "ridge": round(ridge, 2), "key": key, "look": look, **more}
    if porch:
        wide = round(min(half[0] * 0.42, 3.4), 2)
        spec["porch"] = [wide, STEPS, POSTS]
        before = lambda s, t, size: rectangle(np.asarray(middle) + np.multiply(axis, s) + np.multiply(front, half[1] + t), axis, size)
        solids += [(before(0.0, STEPS / 2, (wide, STEPS / 2)), 0.6), *((before(k * wide, POSTS, (0.3, 0.3)), round(eave, 1)) for k in (-1, 1))]
    return Monument("hall", *middle, spec, solids=solids, clear=shapely.union_all([plan for plan, _ in solids]).buffer(2.0)), ground


def torii(at, front, width: float, height: float, look: str = "stone") -> Monument:
    """A torii one walks through along `front`; `width` is between its legs."""
    axis = np.array((front[1], -front[0]))
    legs = [np.asarray(at) + axis * k * width / 2 for k in (-1, 1)]
    spec = {"at": _r(at), "axis": [round(float(v), 4) for v in axis], "half": round(width / 2, 2), "height": round(height, 2), "look": look}
    return Monument("torii", *at, spec, solids=[(shapely.Point(p).buffer(0.35, quad_segs=2), height) for p in legs],
                    clear=shapely.LineString(legs).buffer(2.5))


def name_post(name: str, at, front) -> dict:
    """A tall white tablet on the ground with the name written down it."""
    return {"t": name, "x": round(float(at[0]), 2), "z": round(float(at[1]), 2), "y": 1.2, "nx": round(float(front[1]), 4),
            "nz": round(float(-front[0]), 4), "w": 0.5, "h": 2.4, "v": 1, "c": 7, "k": 3}


def plan(site: Site) -> list[Monument]:
    """What stands on the ground of temples and shrines, and their graves."""
    if not HALLS:
        return []
    return [part for holy in _found(site.solids) for part in _precinct(holy, site)]


def _r(p) -> list[float]:
    return [round(float(v), 2) for v in p]


def _found(solids: list[dict]) -> list[Holy]:
    """The buildings that look like a temple or shrine from the street."""
    within = shapely.union_all([shapely.box(*box) for box in HALLS])
    stand = [s for s in solids if s["collide"] and s["usage"] in USES and GROUND[0] <= s["geom"].area <= GROUND[1]]
    tree = shapely.STRtree([s["geom"] for s in stand])
    names: dict[int, list] = {}
    for row in overture("place"):
        name = primary_name(row) or ""
        if not WORSHIP.search(row["basic_category"] or "") or SECULAR.search(name) or not within.contains(row["geom"]):
            continue
        shrine = bool(SHRINE_NAME.search(name))
        if not shrine and "buddhist" not in row["basic_category"]:
            continue
        for i in tree.query(row["geom"], predicate="dwithin", distance=1.0):
            if stand[i]["y1"] <= PINNED:
                names.setdefault(int(i), []).append((shrine, name))
    for row in overture("building"):
        name = primary_name(row) or ""
        if not within.contains(row["geom"].centroid) or SECULAR.search(name):
            continue
        if row["class"] not in ("temple", "shrine") and not SURE_NAME.search(name):
            continue
        outline = shapely.make_valid(row["geom"])
        for i in tree.query(outline, predicate="intersects"):
            footprint = stand[i]["geom"]
            if footprint.intersection(outline).area > 0.5 * footprint.area and stand[i]["y1"] <= DRAWN:
                names.setdefault(int(i), []).append((row["class"] == "shrine" or bool(SHRINE_NAME.search(name)), name))
    sure = {i: Holy(stand[i], name, SHRINE_NAME.search(name) is not None, look, at, towards)
            for at, name, look, towards in NAMED_HALLS for i in range(len(stand)) if stand[i]["geom"].contains(shapely.Point(at))}
    out = [holy for _, holy in sorted(sure.items())]
    for i, told in sorted(names.items()):
        if i in sure:
            continue
        native = [n for _, n in told if n and not n.isascii()]
        name = next((n for n in native if TEMPLE_NAME.search(n) or SHRINE_NAME.search(n)), None)
        out.append(Holy(stand[i], name, any(shrine for shrine, _ in told)))
    return out


def _precinct(holy: Holy, site: Site) -> list[Monument]:
    solid, name = holy.solid, holy.name
    footprint, key = solid["geom"], solid["key"]
    boxes = _rectangles(footprint)
    if not boxes:
        return []
    if holy.main:
        boxes.sort(key=lambda box: not rectangle(*box).contains(shapely.Point(holy.main)))
    g = rng("precinct", key)
    look = holy.look or g.choice(("shrine", "shrine", "vermilion") if holy.shrine else ("temple", "temple", "temple", "copper"))
    walls = [s["geom"] for s in site.solids if s["collide"] and s is not solid and s["geom"].dwithin(footprint, LOOK)]
    front, half, free = _front(boxes[0], [*walls, *(rectangle(*box) for box in boxes[1:])], site, holy.towards)
    middle = np.asarray(boxes[0][0])
    top = solid["y1"] if solid["y1"] > UNKNOWN else 4.5 + 0.3 * min(half)
    out, grounds = [], []
    for number, (at, axis, size) in enumerate(boxes):
        if number:
            ways = [np.array(axis), np.array((-axis[1], axis[0]))]
            way = max((w * k for w in ways for k in (1, -1)), key=lambda w: w @ front)
            size = size if abs(way @ np.array(axis)) < 0.5 else size[::-1]
            tall = top * 0.72
        else:
            way, size, tall = front, half, top
        depth = min(size)
        eave = float(np.clip(tall * 1.04 - SLOPE * depth, *EAVES))
        more = {"wing": number > 0, "porch": number == 0 and free > 3.5 and min(half) > 4.5}
        model, ground = hall(at, way, size, eave, eave + SLOPE * depth + 0.3, f"{key}/{number}", look, **more)
        out.append(model)
        grounds.append(ground)
    main = out[0]
    main.replaces = footprint
    u = np.array((front[1], -front[0]))
    length = min(free - 0.8, COURT)
    mouth = middle + front * (half[1] + length)
    if length > 2.5:
        foot = middle + front * half[1]
        court = shapely.LineString([foot - front * 2.0, mouth]).buffer(min(half[0], 9.0), cap_style="flat")
        main.paved = shapely.LineString([foot, mouth]).buffer(PATH, cap_style="flat")
        main.gravel = shapely.union_all([court, *(ground.buffer(1.6, join_style="mitre") for ground in grounds)])
        main.walks = [_r([*mouth, *(foot + front * 4.5)])] if length > 7.0 else []
        if name:
            main.signs = [name_post(name, mouth - front * 0.9 + u * (PATH + 1.1), front)]
        if holy.shrine and length >= TORII_FROM:
            out.append(torii(mouth - front * 0.8, front, 3.4, 4.4, "vermilion" if look == "vermilion" else "stone"))
    return out


def _front(box: tuple, walls: list, site: Site, towards: tuple | None) -> tuple:
    """(the way the hall faces, half its width and depth seen from there, the m that are free before it): the side
    `towards` a point, or the one with the most open ground, rather a long one, and rather one with a street beyond."""
    (at, axis, half), best = box, None
    roads = [r for r in site.roads if r.line.dwithin(shapely.Point(at), 2 * LOOK + sum(half))]
    for k, along, across in ((axis, half[0], half[1]), ((-axis[1], axis[0]), half[1], half[0])):
        for way in (np.array(k), -np.array(k)):
            face = np.asarray(at) + way * along
            ray = shapely.LineString([face + way * 0.3, face + way * LOOK]).buffer(min(across * 0.5, 3.0), cap_style="flat")
            start = shapely.Point(face)
            free = min((start.distance(wall.intersection(ray)) for wall in walls if wall.intersects(ray)), default=LOOK)
            reach = shapely.LineString([face, face + way * max(free, 0.1)])
            hits = [start.distance(reach.intersection(r.line)) - r.half - 2.6 for r in roads if r.line.intersects(reach)]
            to_street = max(min(hits, default=free), 0.0)
            score = min(free, 16.0) + (4.0 if across >= along else 0.0) + (5.0 if hits else 0.0)
            if towards:
                score = float(way @ (np.asarray(towards) - at))
            if best is None or score > best[0]:
                best = (score, way, (across, along), min(free, to_street))
    return best[1:]


def _rectangles(footprint) -> list[tuple]:
    """(middle, unit vector along it, half its size) of the largest rectangle within the footprint along its walls, then of
    those in what is left."""
    u = _along_the_walls(footprint)
    v = np.array((-u[1], u[0]))
    turned = shapely.transform(footprint, lambda p: np.stack((p @ u, p @ v), 1)).buffer(0.2)
    x0, y0, x1, y1 = turned.bounds
    xs, ys = np.arange(x0 + CELL / 2, x1, CELL), np.arange(y0 + CELL / 2, y1, CELL)
    free = shapely.contains_xy(turned, *np.meshgrid(xs, ys))
    out = []
    while len(out) < MOST:
        i0, j0, i1, j1 = _largest(free)
        size = np.array((i1 - i0, j1 - j0)) * CELL
        if min(size) < NARROWEST or (out and size.prod() < 24.0):
            break
        centre = np.array((x0 + (i0 + i1) * CELL / 2, y0 + (j0 + j1) * CELL / 2))
        out.append((_r(u * centre[0] + v * centre[1]), u, tuple(size / 2)))
        free[j0:j1, i0:i1] = False
    return out


def _along_the_walls(footprint) -> np.ndarray:
    """The unit vector that most of the walls run along or across."""
    ring = np.asarray(footprint.exterior.coords)
    edges = np.diff(ring, axis=0)
    length = np.linalg.norm(edges, axis=1)
    turn = np.arctan2(edges[:, 1], edges[:, 0]) % (np.pi / 2)
    off = np.abs(turn[:, None] - turn[None, :])
    off = np.minimum(off, np.pi / 2 - off)
    best = turn[np.argmax((length[None, :] * (off < 0.07)).sum(axis=1))]
    return np.array((np.cos(best), np.sin(best)))


def _largest(free: np.ndarray) -> tuple[int, int, int, int]:
    """(column, row, column, row) of the largest rectangle of cells that are all free."""
    heights, best, found = np.zeros(free.shape[1], int), 0, (0, 0, 0, 0)
    for row, line in enumerate(free):
        heights = np.where(line, heights + 1, 0)
        stack: list = []
        for column, height in enumerate([*heights.tolist(), 0]):
            start = column
            while stack and stack[-1][1] >= height:
                start, tall = stack.pop()
                if tall * (column - start) > best:
                    best, found = tall * (column - start), (start, row + 1 - tall, column, row + 1)
            stack.append((start, height))
    return found


def _graveyards() -> list[tuple]:
    return [(row["class"], shapely.make_valid(row["geom"])) for row in overture("land_use") if row["class"] in ROWS] if HALLS else []


def bare_ground():
    """The graveyards that are of gravel and not of grass."""
    return shapely.union_all([plot for kind, plot in _graveyards() if kind not in WASTE_GROUND])


def graves(buildings, road, keep_out: list) -> list[Monument]:
    """The rows of stones in the graveyards, clear of `buildings`, streets, paths and what else is named."""
    plots = _graveyards()
    if not plots:
        return []
    paths = shapely.union_all([line.buffer(streets.PATH_HALF.get(row["class"], 1.3) + 0.3, quad_segs=2)
                               for row, line in streets.segments("road") if row["class"] not in streets.MAJOR])
    taken = shapely.union_all([paths, road.buffer(FREE), buildings.buffer(FREE), *keep_out])
    out = []
    for kind, plot in plots:
        for block in polygons(plot.difference(taken).intersection(bounds_box(-1.0)), 20.0):
            out += _rows(kind, block)
    return out


def _rows(kind: str, block) -> list[Monument]:
    """The stones of one block between paths, in pieces small enough to be drawn or left out by themselves."""
    pitch, step, longest = ROWS[kind]
    u = _along_the_walls(block)
    v = np.array((-u[1], u[0]))
    corners = np.asarray(block.exterior.coords)
    along, across = corners @ u, corners @ v
    room = block.buffer(-0.5)
    g = rng("graves", *_r(block.centroid.coords[0]))
    pieces: dict = {}
    for b in np.arange(across.min() + pitch / 2, across.max(), pitch):
        line = shapely.LineString([u * (along.min() - 1) + v * b, u * (along.max() + 1) + v * b]).intersection(room)
        for part in shapely.get_parts(line):
            if part.geom_type != "LineString" or part.length < 2 * step:
                continue
            count = max(round(part.length / (longest + AISLE)), 1)
            size = (part.length - AISLE * (count - 1)) / count
            for i in range(count):
                if size < 2 * step or g.randrange(TREE_IN) == 0:
                    continue
                a = np.asarray(part.coords[0]) + _unit(part) * i * (size + AISLE)
                c = a + _unit(part) * size
                middle = (a + c) / 2
                pieces.setdefault(tuple((middle // 32).astype(int)), []).append([*_r(a), *_r(c), max(int(size / step), 2)])
    out = []
    for rows in pieces.values():
        lines = [shapely.LineString([row[:2], row[2:4]]) for row in rows]
        middle = shapely.union_all(lines).centroid
        out.append(Monument("graves", middle.x, middle.y, {"rows": rows}, solids=[(line.buffer(0.5, cap_style="flat"), 1.6) for line in lines]))
    return out


def _unit(line) -> np.ndarray:
    a, b = np.asarray(line.coords[0]), np.asarray(line.coords[-1])
    return (b - a) / np.linalg.norm(b - a)
