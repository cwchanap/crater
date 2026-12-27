"""Wayfinding underground: the lines pedestrians follow and the signs, hung where people choose a way and pointing
along the way they would walk."""
import numpy as np
import shapely

from sheetgrid import SheetGrid
from districts.shinjuku import STATION_GATES, STATION_PLACES, STATION_SIGNS, STATION_WALKS

# a board's height, its width bounds, its bottom above the floor, and the room it takes from the floor to its top
HEIGHT, NARROWEST, WIDEST, BOTTOM = 0.45, 2.2, 4.0, 2.06
HEAD_ROOM = BOTTOM + HEIGHT
# m along the way to a place that its arrow is read from
LOOK_AHEAD = 7.0
# how far along its hall a sign may be moved to find room, nearest first
SHIFTS = (0, 1, -1, 2, -2, 3, -3, 4.5, -4.5, 6, -6, 9, -9, 12, -12)
MIRRORED = {"left": "right", "right": "left", "up": "up"}


class Network:
    def __init__(self, sheets: list, data: list[dict], ceiling):
        """`sheets` are the plan's, `data` the same as station.json writes them, `ceiling` a lookup over the ceiling."""
        self.sheets, self.ceiling = sheets, ceiling
        self.grid = SheetGrid(data, 0.4, comfort=0.8, cell=0.4)
        # the insides of pillars are floor too, cut off from everything: only the one network counts
        seed = int(np.argmin(np.hypot(*(self.grid.at - STATION_PLACES["passage"][3][0]).T)))
        self.joined = np.isfinite(self.grid.search([seed])[0])
        if self.joined.sum() < 0.9 * len(self.joined):
            raise ValueError("the halls do not hang together at the first passage spot")
        self.walls = [np.array([(a, b) for w in sheet["walls"] for a, b in
                                zip(np.reshape(w, (-1, 2))[:-1], np.reshape(w, (-1, 2))[1:])]).reshape(-1, 2, 2)
                      for sheet in data]
        self.lines = [shapely.STRtree(shapely.linestrings(w)) for w in self.walls]

    def node(self, x: float, z: float, within: float = 4.0) -> int:
        """The walkable node at a plan point: of stacked floors the highest."""
        d = np.where(self.joined, np.hypot(*(self.grid.at - (x, z)).T), np.inf)
        close = np.flatnonzero(d < 0.8)
        if len(close):
            return int(close[np.argmax(self.grid.y[close] - 0.1 * d[close])])
        best = int(np.argmin(d))
        if d[best] > within:
            raise ValueError(f"nowhere to stand at {x}, {z}")
        return best

    def reach(self, sheet: int, at: np.ndarray, towards: np.ndarray, far: float = 12.0) -> float:
        """Distance from `at` to the first wall along the unit vector `towards`."""
        hits = self.lines[sheet].query(shapely.LineString([at, at + towards * far]), predicate="intersects")
        best = far
        for a, b in self.walls[sheet][hits]:
            e = b - a
            det = towards[0] * -e[1] + towards[1] * e[0]
            if abs(det) > 1e-9:
                t = ((a - at)[0] * -e[1] + (a - at)[1] * e[0]) / det
                best = min(best, max(float(t), 0.0))
        return best

    def spot(self, at: np.ndarray, axis: np.ndarray, width: float, shifts=SHIFTS):
        """A place near `at`, moved along `axis` if need be, where a board `width` wide can hang: (point, sheet, floor,
        room to the left of the axis, room to the right)."""
        lateral = np.array((-axis[1], axis[0]))
        for shift, aside in ((s, a) for s in shifts for a in ((0, 2, -2, 4, -4) if len(shifts) > 1 else (0,))):
            p = at + axis * shift + lateral * aside
            try:
                node = self.node(*p, within=1.5)
            except ValueError:
                continue
            sheet = int(self.grid.sheet[node])
            floor = self.sheets[sheet].height(*p)
            beside = [self.sheets[sheet].height(*(p + axis * d)) for d in (-0.8, 0.8)]
            if floor is None or any(y is not None and abs(y - floor) > 0.4 for y in beside):
                continue
            left, right = self.reach(sheet, p, lateral), self.reach(sheet, p, -lateral)
            if left + right < width + 0.2:
                continue
            middle = p + lateral * np.clip(0.0, width / 2 + 0.1 - right, left - width / 2 - 0.1)
            # the board hangs by the floor under its own middle, which may not be quite that of the node
            floor = self.sheets[sheet].height(*middle)
            if floor is None:
                continue
            ceilings = (self.ceiling(*(middle + lateral * d), floor) for d in (-width / 2, 0.0, width / 2))
            if any(c is not None and c - floor < HEAD_ROOM for c in ceilings):
                continue
            board = shapely.LineString([middle - lateral * width / 2, middle + lateral * width / 2])
            if len(self.lines[sheet].query(board, predicate="dwithin", distance=0.04)):
                continue
            return middle, sheet, floor, left, right
        return None


def walk_lines(net: Network) -> list[dict]:
    """Each route as polylines, broken where it passes from one sheet to another."""
    out = []
    grid = net.grid
    for route in STATION_WALKS:
        nodes: list = []
        for start, goal in zip(route, route[1:]):
            a, b = net.node(*start), net.node(*goal)
            distance, before = grid.search([a], goal=b)
            if not np.isfinite(distance[b]):
                raise ValueError(f"no way from {start} to {goal}")
            nodes += grid.follow(before, b)[::-1]
        pieces = np.split(nodes, np.flatnonzero(np.diff(grid.sheet[nodes])) + 1)
        for piece in pieces:
            if len(piece) < 2:
                continue
            line = shapely.LineString(grid.at[piece]).simplify(0.3)
            if line.length > 8.0:
                out.append({"sheet": int(grid.sheet[piece[0]]),
                            "points": np.round(np.asarray(line.coords), 2).ravel().tolist()})
    return out


def arrow(net: Network, before: list, node: int, at: np.ndarray, heading: np.ndarray) -> str | None:
    """Which arrow points the way from `at` for someone heading `heading`, None if the way is behind them."""
    path = net.grid.follow(before, node)
    walked = np.cumsum(np.r_[0.0, np.hypot(*np.diff(net.grid.at[path], axis=0).T)])
    ahead = net.grid.at[path[min(int(np.searchsorted(walked, LOOK_AHEAD)), len(path) - 1)]] - at
    right = np.array((-heading[1], heading[0]))
    angle = np.degrees(np.arctan2(ahead @ right, ahead @ heading))
    if abs(angle) <= 45:
        return "up"
    return None if abs(angle) > 135 else "right" if angle > 0 else "left"


def board(places: list, style: str, way: str | None, at, y: float, normal, width: float) -> dict:
    out = {"ja": "・".join(p[0] for p in places), "en": " · ".join(p[1] for p in places),
           "x": round(float(at[0]), 2), "y": round(float(y), 2), "z": round(float(at[1]), 2),
           "nx": round(float(normal[0]), 3), "nz": round(float(normal[1]), 3),
           "w": round(float(width), 2), "h": HEIGHT, "style": style}
    if way:
        out["arrow"] = way
    return out


def hanging(net: Network, fields: dict, at, axis, keys: list) -> list[dict]:
    """The boards at one decision point: a set facing each way along the hall."""
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    found = net.spot(np.asarray(at, float), axis, NARROWEST)
    if found is None:
        raise ValueError(f"no room for a sign at {at}")
    point, sheet, floor, *_ = found
    node = net.node(*point)
    faces = []
    for facing in (1, -1):
        ways: dict = {}
        for key in keys:
            distance, before = fields[key]
            if not 9.0 < distance[node] < np.inf:
                continue
            way = arrow(net, before, node, point, -axis * facing)
            if way and len(ways.setdefault(way, [])) < 2:
                ways[way].append(key)
        faces.append([(way, ways[way]) for way in ("left", "up", "right") if way in ways])
    if not any(faces):
        raise ValueError(f"nothing to point to at {at}")
    # a face at the end of a hall, with nothing of its own ahead, shows whatever does lie ahead, or else names where
    # it is arriving
    for i, facing in enumerate((1, -1)):
        if not faces[i]:
            others = ((arrow(net, fields[k][1], node, point, -axis * facing), k) for k in STATION_PLACES
                      if 2.0 < fields[k][0][node] < np.inf)
            nearest = min(STATION_PLACES, key=lambda k: fields[k][0][node])
            faces[i] = [next(((way, [k]) for way, k in others if way), (None, [nearest]))]
    # as many boards as the hall takes, the least wanted going first; a lone board cannot cover the backs of three
    lateral = np.array((-axis[1], axis[0]))
    room = net.reach(sheet, point, lateral) + net.reach(sheet, point, -lateral) - 0.2
    most = max(1, min(int(room // (NARROWEST + 0.05)), 2 * min(map(len, faces))))
    for face in faces:
        while len(face) > most:
            face.remove(max(face, key=lambda g: keys.index(g[1][0]) if g[1][0] in keys else len(keys)))
    count = max(map(len, faces))
    longest = max(len(places) for face in faces for _, places in face)
    width = float(np.clip(room / count - 0.05, NARROWEST, 2.4 if longest == 1 else 3.4 if count > 1 else WIDEST))
    total = count * width + (count - 1) * 0.05  # of both faces, so that neither shows its back past the other
    found = net.spot(point, axis, total, shifts=(0,))
    if found:
        point = found[0]

    # one set is enough when its backs already read right from the other side
    twin = faces[1] == [(MIRRORED.get(way), places) for way, places in faces[0][::-1]] \
        and all(way != "up" for way, _ in faces[0])
    out = []
    for facing, face in zip((1, -1), faces[:1] if twin else faces):
        normal = axis * facing
        right = np.array((normal[1], -normal[0]))
        wide = (total - (len(face) - 1) * 0.05) / len(face)
        for i, (way, names) in enumerate(face):
            places = [STATION_PLACES[k] for k in names]
            pos = point + right * (i - (len(face) - 1) / 2) * (wide + 0.05) + normal * (0.0 if twin else 0.05)
            under = net.sheets[sheet].height(*pos)
            out.append(board(places, places[0][2], way, pos, (floor if under is None else under) + BOTTOM + HEIGHT / 2,
                             normal, wide))
    return out


def stair_foot(net: Network, before: list, exit_) -> dict | None:
    """The board where the way up to an exit begins, 出口 on most."""
    grid = net.grid
    path = grid.follow(before, net.node(*(exit_.at - exit_.uphill * 0.8)))
    points = grid.at[path]
    walked = np.cumsum(np.r_[0.0, np.hypot(*np.diff(points, axis=0).T)])
    heights = grid.y[path]
    for i in range(len(path)):
        j = int(np.searchsorted(walked, walked[i] + 1.5))
        if heights[i] < -3.5 and j < len(path) and abs(heights[j] - heights[i]) < 0.05:
            break
    else:
        return None
    for back in (0.6, 1.5, 2.5, 3.5, 4.5, 6.0):
        k, j = (min(int(np.searchsorted(walked, walked[i] + d)), len(path) - 1) for d in (back, back + 1.5))
        away = points[j] - points[max(int(np.searchsorted(walked, walked[i] + back - 1.5)), 0)]
        if np.linalg.norm(away) < 1e-6:
            continue
        away = away / np.linalg.norm(away)
        if away @ -exit_.uphill > 0.85:
            away = -exit_.uphill
        found = net.spot(points[k], away, NARROWEST, shifts=(0,))
        # where the stair passes over the hall, the highest floor is the stair itself: not the foot
        if found and found[2] - heights[i] < 1.0:
            point, _, floor, left, right = found
            ja, en, style = exit_.sign
            return board([(ja, en)], style, None, point, floor + BOTTOM + HEIGHT / 2, away, NARROWEST)
    return None


def entrance(exit_) -> dict:
    """The name over the way down, on the frame in the street."""
    a, b, out = exit_.mouth
    width = np.clip(np.linalg.norm(b - a), NARROWEST, WIDEST)
    return board([exit_.name], "entrance", None, (a + b) / 2 + out * 0.08, 2.7, out, width)


def gate_names(net: Network) -> list[dict]:
    """The name of each row of ticket gates by its widest opening, clear of the machines, on both faces of the
    board."""
    out = []
    for ja, en, into, openings in STATION_GATES:
        a, b = max(openings, key=lambda o: np.hypot(*np.subtract(o[1], o[0])))
        axis = np.asarray(into, float) / np.linalg.norm(into)
        found = net.spot((np.asarray(a) + b) / 2, axis, WIDEST, shifts=(1.2, -1.2, 2, -2))
        if found is None:
            raise ValueError(f"no room for the name of {en}")
        point, _, floor, *_ = found
        out += [board([(ja, en)], "jr", None, point + axis * k * 0.05, floor + BOTTOM + HEIGHT / 2, axis * k, WIDEST)
                for k in (1, -1)]
    return out


def signs(net: Network, exits: list) -> list[dict]:
    fields = {}
    for key, (*_, spots) in STATION_PLACES.items():
        fields[key] = net.grid.search([net.node(*at) for at in spots])
    out = [s for at, axis, keys in STATION_SIGNS for s in hanging(net, fields, at, axis, keys)]
    out += gate_names(net)
    hub = net.grid.search([net.node(*STATION_PLACES["passage"][3][0])])[1]
    for exit_ in exits:
        foot = stair_foot(net, hub, exit_)
        # two stairs can share a foot
        if foot and all(np.hypot(foot["x"] - s["x"], foot["z"] - s["z"]) > 3.0 for s in out):
            out.append(foot)
        out.append(entrance(exit_))
    return out
