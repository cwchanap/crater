"""Where a sheet ends: walls, shutters and gates, ways onto other sheets or out to the street, and pillars."""
from dataclasses import dataclass

import numpy as np
import shapely

from common import polygons
from sheetgrid import WALL_REACH
from station_floor import STEP, Floor, Sheet, triangulate
from station_survey import Street, normal

# the outline is classified in pieces of this length (m)
PIECE = 0.4
# how close (m) a surveyed face must run to a piece of the outline to stand on it
NEAR = 0.3


class Faces:
    """Vertical faces of the survey, as plan segments that each know which heights they cover where."""

    def __init__(self, rings: list[np.ndarray], street: Street):
        ends, outlines, frames = [], [], []
        for ring in rings:
            n, area = normal(ring)
            if abs(n[1]) > 0.2 or area < 0.005:
                continue
            xz = ring[:, [0, 2]]
            centre = xz.mean(axis=0)
            along = np.linalg.svd(xz - centre)[2][0]
            t = (xz - centre) @ along
            if np.ptp(t) < 0.02:
                continue
            ends.append((centre + along * t.min(), centre + along * t.max()))
            # the face seen head on: distance along it against game height
            outlines.append(shapely.make_valid(shapely.Polygon(np.column_stack((t, street.lower(ring)[:, 1])))))
            frames.append((centre, along, t.min(), t.max()))
        self.ends = np.asarray(ends).reshape(-1, 2, 2)
        self.outlines, self.frames = outlines, frames
        self.lines = shapely.linestrings(self.ends)
        self.tree = shapely.STRtree(self.lines)

    def covers(self, i: int, at, low: float, high: float) -> bool:
        """Does face `i` fill the heights from `low` to `high` where it passes `at`?"""
        centre, along, first, last = self.frames[i]
        t = float(np.clip((at - centre) @ along, first + 0.01, last - 0.01))
        cut = self.outlines[i].intersection(shapely.LineString([(t, low), (t, high)]))
        return cut.length > 0.9 * (high - low)

    def blocks(self, at, direction, low: float, high: float, reach: float = NEAR) -> bool:
        """Is there a face along `direction` within `reach` of `at` that fills those heights?"""
        return any(abs(self.frames[i][1] @ direction) > 0.8 and self.covers(i, at, low, high)
                   for i in self.tree.query(shapely.Point(at), predicate="dwithin", distance=reach))


@dataclass
class Piece:
    a: np.ndarray  # plan ends, floor on the left of a -> b
    b: np.ndarray
    out: np.ndarray  # unit normal, away from the floor
    y: float  # floor height at the middle
    rise: float = 0.0  # how much higher the floor is at b than at a
    kind: str = "open"  # or wall, shut, mouth

    def ends(self) -> tuple:
        """Both ends as (x, y, z)."""
        return ((self.a[0], self.y - self.rise / 2, self.a[1]), (self.b[0], self.y + self.rise / 2, self.b[1]))


def outline(sheet: Sheet) -> list[Piece]:
    """The edges of a sheet that only one face uses, cut into short pieces."""
    directed = {(ring[i - 1], ring[i]) for face in sheet.faces for ring in face for i in range(len(ring))}
    out = []
    for a, b in sorted(directed):
        if (b, a) in directed or a == b:
            continue
        p, q = sheet.points[a], sheet.points[b]
        length = float(np.hypot(q[0] - p[0], q[2] - p[2]))
        if length < 0.02:
            continue
        side = np.array((q[2] - p[2], p[0] - q[0])) / length
        count = int(np.ceil(length / PIECE))
        for k in range(count):
            lo, hi = p + (q - p) * (k / count), p + (q - p) * ((k + 1) / count)
            out.append(Piece(lo[[0, 2]], hi[[0, 2]], side, float((lo[1] + hi[1]) / 2), float(hi[1] - lo[1])))
    return out


def classify(pieces: list[Piece], sheets: list[Sheet], partitions: Faces, closures: Faces, removed: list[Floor],
             exits: list) -> None:
    """Set the kind of every piece: can one walk across it, and if not, what closes it. `exits` have `at` and
    `uphill`: a way out to the street faces up its stair."""
    gone = shapely.STRtree([f.shape for f in removed])
    for piece in pieces:
        middle = (piece.a + piece.b) / 2
        direction = (piece.b - piece.a) / np.linalg.norm(piece.b - piece.a)
        continues = False
        for reach in (0.08, 0.3):
            x, z = middle + piece.out * reach
            heights = (s.height(x, z) for s in sheets)
            continues = continues or any(h is not None and abs(h - piece.y) < STEP for h in heights)
        blocked = partitions.blocks(middle, direction, piece.y + 0.6, piece.y + 1.2, 0.2)
        if continues and not blocked:
            piece.kind = "open"
            continue
        if not continues and piece.y > -0.25 and any(
                np.hypot(*(middle - e.at)) < 6.0 and piece.out @ e.uphill > 0.6 for e in exits):
            piece.kind = "mouth"
            continue
        shut = closures.blocks(middle, direction, piece.y + 1.0, piece.y + 1.5)
        beyond = shapely.Point(middle + piece.out * 0.3)
        shut = shut or any(abs(removed[i].y(beyond.coords)[0] - piece.y) < 1.0
                           for i in gone.query(beyond, predicate="dwithin", distance=0.2))
        piece.kind = "shut" if shut else "wall"


def stand(segments: list, sheet: Sheet) -> list:
    """Plan segments on a sheet's floor, cut into short pieces with the floor height at their ends: (x, y, z) pairs."""
    out = []
    for a, b in segments:
        at = np.linspace(a, b, int(np.ceil(np.linalg.norm(b - a) / PIECE)) + 1)
        found = [sheet.height(*p) for p in at]
        # an end may be a hair off the floor: it takes the height of the nearest point that is on it
        on = [i for i, y in enumerate(found) if y is not None]
        if not on:  # the outer side of a machine that stands against a wall
            continue
        heights = np.interp(range(len(at)), on, [found[i] for i in on])
        points = np.column_stack((at[:, 0], heights, at[:, 1]))
        out += zip(points[:-1], points[1:])
    return out


def merge(segments: list) -> list[np.ndarray]:
    """Plan segments joined end to end into polylines, straight runs collapsed."""
    if not segments:
        return []
    rounded = [shapely.LineString(np.round(s, 2)) for s in segments]
    joined = shapely.line_merge(shapely.MultiLineString(rounded))
    return [np.asarray(part.coords) for part in shapely.get_parts(shapely.simplify(joined, 0.05))]


def merge_levels(segments: list) -> list[np.ndarray]:
    """`merge` for (x, y, z) segments. Ends join only at one height: walls of two levels that cross or meet in plan
    stay apart."""
    heights: dict = {}  # plan point -> the heights segments end at there

    def end(p) -> tuple:
        x, y, z = (round(float(v), 2) for v in p)
        found = heights.setdefault((x, z), [])
        same = next((h for h in found if abs(h - y) < 0.1), None)
        if same is None:
            found.append(same := y)
        return x, same, z

    links: dict = {}  # end -> the ends it has a segment to, in order
    for segment in segments:
        a, b = map(end, segment)
        if a != b:
            links.setdefault(a, {})[b] = links.setdefault(b, {})[a] = None
    out = []
    # from the loose ends and junctions first; what is left after that are rings
    for start in sorted(links, key=lambda p: len(links[p]) == 2):
        while links[start]:
            line = [start]
            while len(line) == 1 or len(links[line[-1]]) == 1:
                here, there = line[-1], next(iter(links[line[-1]]))
                del links[here][there], links[there][here]
                line.append(there)
            out.append(_straighten(np.asarray(line)))
    return out


def _straighten(line: np.ndarray, tolerance: float = 0.05) -> np.ndarray:
    """Douglas-Peucker in three dimensions, so that a wall keeps the point where its floor starts to climb."""
    if len(line) < 3:
        return line
    a, d = line[0], line[-1] - line[0]
    t = np.clip((line - a) @ d / max(float(d @ d), 1e-12), 0, 1)
    off = np.linalg.norm(line - a - t[:, None] * d, axis=1)
    k = int(off.argmax())
    if off[k] <= tolerance:
        return line[[0, -1]]
    return np.concatenate((_straighten(line[:k + 1], tolerance)[:-1], _straighten(line[k:], tolerance)))


def partitions_inside(sheet: Sheet, walls: Faces) -> list:
    """The parts of walls and pillars that stand on the floor away from its outline, as plan segments."""
    core = sheet.shape.buffer(-0.15)
    shapely.prepare(core)
    found: list = []
    lengths = np.linalg.norm(walls.ends[:, 1] - walls.ends[:, 0], axis=1)
    near = set(walls.tree.query(core, predicate="intersects").tolist())
    for i in sorted(near, key=lambda i: -lengths[i]):
        a, b = walls.ends[i]
        count = max(int(np.ceil(lengths[i] / 0.25)), 1)
        at = a + (b - a) * np.linspace(0, 1, count + 1)[:, None]
        stands = []
        for p, inside in zip(at, shapely.contains_xy(core, at[:, 0], at[:, 1])):
            y = sheet.height(*p) if inside else None
            stands.append(y is not None and walls.covers(i, p, y + 0.6, y + 1.2))
        start = None
        for k, up in enumerate([*stands, False]):
            if up and start is None:
                start = k
            elif not up and start is not None:
                if k - start > 1:
                    found.append((at[start], at[k - 1]))
                start = None
    return found


def distinct(segments: list) -> list:
    """Drop segments that lie along a longer one already kept: a thin wall has two faces."""
    kept: list = []
    lines: list = []
    for a, b in sorted(segments, key=lambda s: -np.linalg.norm(s[1] - s[0])):
        ends = shapely.points([a, (a + b) / 2, b])
        if not any(shapely.dwithin(line, ends, 0.12).all() for line in lines):
            kept.append((a, b))
            lines.append(shapely.LineString([a, b]))
    return kept


BODY = 2.0  # the air over a floor that a walker takes up


class Opening:
    """A way through a wall to what lies behind it and is no part of the station: Marunouchi Line's gates (marunouchi.py)."""

    # m: how high it is, and how far a wall may stand from its line
    HEIGHT, NEAR = 2.5, 0.7

    def __init__(self, gate, level: float):
        self.a, self.b = (np.asarray(p, float) for p in gate)
        self.width, self.level = float(np.linalg.norm(self.b - self.a)), level
        self.along = (self.b - self.a) / self.width

    def place(self, points) -> tuple[np.ndarray, np.ndarray]:
        """How far plan points lie along it and from it."""
        d = np.asarray(points, float) - self.a
        return d @ self.along, np.abs(d @ np.array((-self.along[1], self.along[0])))

    def takes(self, piece: Piece) -> bool:
        s, away = self.place([(piece.a + piece.b) / 2])
        return 0 < s[0] < self.width and away[0] < self.NEAR and abs(piece.y - self.level) < STEP

    def cut(self, face: list) -> list[list]:
        """What is left of an upright face, as faces."""
        points = np.asarray(face, float)
        s, away = self.place(points[:, [0, 2]])
        if away.max() > self.NEAR or np.ptp(s) < 0.02:
            return [face]
        seen = shapely.make_valid(shapely.Polygon(np.column_stack((s, points[:, 1]))))
        hole = shapely.box(0.0, self.level - 0.5, self.width, self.level + self.HEIGHT)
        if seen.intersection(hole).area < 0.01:
            return [face]
        # its corners again, from where along the line they are
        order = np.argsort(s)
        front, kept = normal(points)[0], []
        for part in polygons(seen.difference(hole, grid_size=0.01), 0.01):
            rings = [np.asarray(r.coords)[:-1] for r in (part.exterior, *part.interiors)]
            corners = [(np.interp(u, s[order], points[order, 0]), y, np.interp(u, s[order], points[order, 2]))
                       for u, y in np.concatenate(rings)]
            for triangle in triangulate(rings):
                piece = [tuple(float(v) for v in corners[i]) for i in triangle]
                kept.append(piece if normal(np.asarray(piece))[0] @ front >= 0 else piece[::-1])
        return kept


class Passages:
    """Floor that goes on with no wall of its level across it, as where a flight passes over or under a wall of another.
    The game lets the walker through there, so nothing upright may be drawn in the air over it."""

    def __init__(self, sheets: list[Sheet], walls: list):
        """`walls` per sheet, polylines of (x, floor y, z)."""
        segments = np.array([pair for found in walls for line in found for pair in zip(line[:-1], line[1:])])
        self.ends = segments
        self.tree = shapely.STRtree(shapely.linestrings(segments[:, :, [0, 2]]))
        # the sheets with floor in each cell of their indices: only those need to be asked
        self.near: dict = {}
        for sheet in sheets:
            for cell in sheet.cells:
                self.near.setdefault(cell, []).append(sheet)

    def floors(self, x: float, z: float) -> list[float]:
        cell = (int(x // Sheet.CELL), int(z // Sheet.CELL))
        return [y for s in self.near.get(cell, ()) if (y := s.height(x, z)) is not None]

    def levels(self, p: np.ndarray, out: np.ndarray) -> list[float]:
        """The floors on which one walks through plan point `p` along `out`: no wall of that level stands there."""
        ahead = self.floors(*(p + out * 0.2))
        behind = self.floors(*(p - out * 0.2)) if ahead else []
        through = [y for y in ahead if any(abs(y - other) < STEP for other in behind)]
        if not through:  # most faces stand where the floor ends, and then the walls need not be looked up
            return []
        near = self.tree.query(shapely.Point(p), predicate="dwithin", distance=0.2)
        a, b = self.ends[near, 0], self.ends[near, 1]
        d = b[:, [0, 2]] - a[:, [0, 2]]
        t = np.clip(((p - a[:, [0, 2]]) * d).sum(axis=1) / np.maximum((d * d).sum(axis=1), 1e-12), 0, 1)
        walls = a[:, 1] + (b[:, 1] - a[:, 1]) * t
        return [y for y in through if (np.abs(walls - y) > WALL_REACH).all()]

    def cut(self, face: list) -> list[list]:
        """What is left of an upright face, as faces."""
        points = np.asarray(face, float)
        plan = points[:, [0, 2]]
        along = np.linalg.svd(plan - plan.mean(axis=0))[2][0]
        t = (plan - plan[0]) @ along
        first, width = t.min(), np.ptp(t)
        if width < 0.02:
            return [face]
        out = np.array((-along[1], along[0]))
        count = int(np.ceil(width / 0.1))
        holes = [shapely.box(first + width * i / count, y + 0.02, first + width * (i + 1) / count, y + BODY)
                 for i in range(count) for y in self.levels(plan[0] + along * (first + width * (i + 0.5) / count), out)]
        if not holes:
            return [face]
        seen = shapely.make_valid(shapely.Polygon(np.column_stack((t, points[:, 1]))))
        hole = shapely.union_all(holes).simplify(0.06)  # without the steps between samples on a slope
        if seen.intersection(hole).area < 0.05:
            return [face]
        front = normal(points)[0]
        kept = []
        for part in polygons(seen.difference(hole, grid_size=0.01), 0.01):
            rings = [np.asarray(r.coords)[:-1] for r in (part.exterior, *part.interiors)]
            corners = [(x, y, z) for u, y in np.concatenate(rings) for x, z in [plan[0] + along * u]]
            for triangle in triangulate(rings):
                piece = [tuple(float(v) for v in corners[i]) for i in triangle]
                kept.append(piece if normal(np.asarray(piece))[0] @ front >= 0 else piece[::-1])
        return kept
