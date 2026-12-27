"""The walkable floor: the survey's floor polygons, cleaned up and split into sheets that never overlap themselves."""
import heapq
from dataclasses import dataclass

import mapbox_earcut as earcut
import numpy as np
import shapely

from common import polygons
from station_survey import Street, normal

# floors that differ by less than this (m) where they meet are one floor; the game allows a little more (src/places.ts),
# for the slope across a seam
STEP = 0.45
# half the width of the cracks between polygons, and of the doorways the survey left without floor, that are filled
CRACK, DOORWAY = 0.17, 0.7
# floor above this y is the street itself
TOP = -0.02
# pieces of floor smaller than this (m2) that connect to nothing are dropped
SLIVER = 4.0


@dataclass(eq=False)
class Floor:
    shape: shapely.Polygon
    plane: np.ndarray  # y = plane[0] + plane[1] * x + plane[2] * z
    elevation: float = 0.0  # mean and highest survey elevation
    top: float = 0.0

    def y(self, xz) -> np.ndarray:
        xz = np.atleast_2d(np.asarray(xz, float))
        return self.plane[0] + xz @ self.plane[1:]


def plane_of(points: np.ndarray, least: float = 1e-6) -> np.ndarray:
    """Least squares plane y = a + bx + cz through (n, 3) points of x, y, z. It is level the way they spread less than
    `least` times as far as the other way."""
    centre = points.mean(axis=0)
    slope = np.linalg.lstsq(points[:, [0, 2]] - centre[[0, 2]], points[:, 1] - centre[1], rcond=least)[0]
    return np.array((centre[1] - slope @ centre[[0, 2]], *slope))


def from_survey(rings: list[np.ndarray], street: Street) -> list[Floor]:
    out = []
    for ring in rings:
        n, area = normal(ring)
        if area < 0.01 or abs(n[1]) < 0.5:
            continue
        shape = shapely.make_valid(shapely.Polygon(ring[:, [0, 2]]))
        low = street.lower(ring)
        out += [Floor(part, plane_of(low), float(ring[:, 1].mean()), float(ring[:, 1].max()))
                for part in polygons(shape, 0.01)]
    return out


def meet(a: Floor, b: Floor) -> bool:
    """Can one walk from `a` onto `b`, two polygons that touch in plan?"""
    pa, pb = shapely.shortest_line(a.shape, b.shape).coords
    return bool(abs(a.y(pa)[0] - b.y(pb)[0]) < STEP)


def adjacency(floors: list[Floor]) -> list[set]:
    out = [set() for _ in floors]
    tree = shapely.STRtree([f.shape for f in floors])
    for i, j in tree.query([f.shape for f in floors], predicate="dwithin", distance=0.25).T.tolist():
        if i < j and meet(floors[i], floors[j]):
            out[i].add(j)
            out[j].add(i)
    return out


def components(adj: list[set]) -> list[list[int]]:
    seen: set = set()
    out = []
    for start in range(len(adj)):
        if start in seen:
            continue
        found, stack = [], [start]
        seen.add(start)
        while stack:
            i = stack.pop()
            found.append(i)
            for j in adj[i] - seen:
                seen.add(j)
                stack.append(j)
        out.append(found)
    return out


def shut_stairs(floors: list[Floor], closed: list) -> tuple[list[Floor], list[Floor]]:
    """Take the closed stairs away, down to their foot. Returns (floors that stay, floors removed)."""
    adj = adjacency(floors)
    tree = shapely.STRtree([f.shape for f in floors])
    removed: set = set()
    for x, z, foot in closed:
        near = [int(i) for i in tree.query(shapely.Point(x, z), predicate="dwithin", distance=2.5)]
        near = [i for i in near if floors[i].top > foot + 0.5]
        if not near:
            raise ValueError(f"no stair to close at {x}, {z}")
        stack = [max(near, key=lambda i: floors[i].top)]
        while stack:
            i = stack.pop()
            if i not in removed:
                removed.add(i)
                stack += [j for j in adj[i] if floors[j].elevation > foot + 0.35]
    return ([f for i, f in enumerate(floors) if i not in removed], [floors[i] for i in sorted(removed)])


def below(floor: Floor, limit: float) -> list[Floor]:
    """The part of a floor polygon that lies lower than y = `limit`."""
    y = floor.y(np.asarray(floor.shape.exterior.coords))
    if y.max() < limit:
        return [floor]
    if y.min() >= limit:
        return []
    slope = floor.plane[1:]
    steep = float(np.linalg.norm(slope))
    if steep < 1e-6:
        return []
    centre = np.asarray(floor.shape.centroid.coords)[0]
    on = centre + slope * (limit - floor.y(centre)[0]) / steep ** 2
    across = np.array((-slope[1], slope[0])) / steep * 500
    down = -slope / steep * 500
    half = shapely.Polygon([on - across, on + across, on + across + down, on - across + down])
    return [Floor(part, floor.plane, floor.elevation, floor.top)
            for part in polygons(floor.shape.intersection(half), 0.01)]


def bridges(floors: list[Floor]) -> list[Floor]:
    """Level floor for the doorways between parts of the floor that the survey does not join."""
    adj = adjacency(floors)
    parts = [(shapely.union_all([floors[i].shape for i in c]), c) for c in components(adj)]
    parts = sorted((p for p in parts if p[0].area > SLIVER), key=lambda p: -p[0].area)
    out = []
    for k, (a, ids) in enumerate(parts):
        for b, others in parts[k + 1:]:
            if a.distance(b) > 2 * DOORWAY:
                continue
            near = a.intersection(b.buffer(4.0))
            joined = shapely.union_all([near, b])
            closed = joined.buffer(DOORWAY, join_style="mitre").buffer(-DOORWAY, join_style="mitre")
            for gap in polygons(closed.difference(joined.buffer(0.005)), 0.3):
                sides = []
                for members in (ids, others):
                    touching = [i for i in members if floors[i].shape.dwithin(gap, 0.05)]
                    if touching:
                        at = gap.centroid
                        sides.append(float(np.mean([floors[i].y(shapely.shortest_line(floors[i].shape, at).coords[0])[0]
                                                    for i in touching])))
                if len(sides) == 2 and abs(sides[0] - sides[1]) < STEP:
                    out.append(Floor(gap.buffer(0.02, join_style="mitre"), np.array((np.mean(sides), 0.0, 0.0))))
    return out


def connected(floors: list[Floor]) -> list[Floor]:
    """The floors that hang together with the largest part."""
    parts = components(adjacency(floors))
    main = max(parts, key=lambda c: shapely.union_all([floors[i].shape for i in c]).area)
    return [floors[i] for i in sorted(main)]


def assign(floors: list[Floor]) -> list[list[Floor]]:
    """Sheets: grown from the largest floors, taking the floors nearest in height first, and refusing any floor that
    would lie over or under one the sheet already has."""
    adj = adjacency(floors)
    tree = shapely.STRtree([f.shape for f in floors])
    over: list[set] = [set() for _ in floors]
    for i, j in tree.query([f.shape for f in floors], predicate="intersects").T.tolist():
        if i < j:
            common = floors[i].shape.intersection(floors[j].shape)
            if common.area < 0.25:
                continue
            at = shapely.get_coordinates(common)
            if np.abs(floors[i].y(at) - floors[j].y(at)).max() > 0.6:
                over[i].add(j)
                over[j].add(i)
    level = [float(f.y(f.shape.representative_point().coords[0])[0]) for f in floors]
    owner: dict = {}
    sheets: list = []
    for seed in sorted(range(len(floors)), key=lambda i: -floors[i].shape.area):
        if seed in owner:
            continue
        members: set = set()
        queue = [(0.0, seed)]
        while queue:
            _, i = heapq.heappop(queue)
            if i in owner or over[i] & members:
                continue
            owner[i] = len(sheets)
            members.add(i)
            for j in adj[i]:
                if j not in owner:
                    heapq.heappush(queue, (abs(level[j] - level[seed]), j))
        sheets.append(members)
    # scraps that lost the race join a neighbour that has room for them
    for k, members in enumerate(sheets):
        if sum(floors[i].shape.area for i in members) >= 30.0:
            continue
        for other in sorted({owner[j] for i in members for j in adj[i]} - {k}, key=lambda o: -len(sheets[o])):
            if not any(over[i] & sheets[other] for i in members):
                sheets[other] |= members
                owner.update({i: other for i in members})
                sheets[k] = set()
                break
    out = [[floors[i] for i in sorted(members)] for members in sheets if members]
    return sorted(out, key=lambda s: -sum(f.shape.area for f in s))


class Sheet:
    """One walkable surface. `faces` are lists of rings of point ids, the exterior counter-clockwise in (x, z)."""

    CELL = 4.0

    def __init__(self, points: np.ndarray, faces: list, triangles: np.ndarray):
        self.points, self.faces, self.triangles = points, faces, triangles
        shapes = shapely.polygons(points[triangles][:, :, [0, 2]])
        self.tree = shapely.STRtree(shapes)
        self.shape = shapely.union_all(shapes, grid_size=0.01)
        self.index()

    def index(self) -> None:
        """Call after changing the heights of points."""
        self.corners = self.points[self.triangles]
        self.cells: dict = {}
        for flat in self.corners.reshape(-1, 9).tolist():
            xs, zs = flat[0::3], flat[2::3]
            for i in range(int(min(xs) // self.CELL), int(max(xs) // self.CELL) + 1):
                for j in range(int(min(zs) // self.CELL), int(max(zs) // self.CELL) + 1):
                    self.cells.setdefault((i, j), []).append(flat)

    def height(self, x: float, z: float) -> float | None:
        x, z = float(x), float(z)
        for ax, ay, az, bx, by, bz, cx, cy, cz in self.cells.get((int(x // self.CELL), int(z // self.CELL)), ()):
            ux, uz, vx, vz = bx - ax, bz - az, cx - ax, cz - az
            det = ux * vz - vx * uz
            if abs(det) < 1e-9:
                continue
            s = ((x - ax) * vz - vx * (z - az)) / det
            t = (ux * (z - az) - (x - ax) * uz) / det
            if s >= -1e-6 and t >= -1e-6 and s + t <= 1 + 1e-6:
                return ay + s * (by - ay) + t * (cy - ay)
        return None


def signed_area(a, b, c) -> float:
    """Twice the area in (x, z): negative when the corners run counter-clockwise seen from above (north up)."""
    return float((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]))


def triangulate(rings: list[np.ndarray]) -> np.ndarray:
    """Corner indices (into the concatenated rings) of the triangles of a polygon given as plan rings."""
    ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
    return earcut.triangulate_float64(np.concatenate(rings).astype(np.float64), ends).reshape(-1, 3).astype(int)


def mesh(floors: list[Floor]) -> Sheet:
    """One sheet's polygons as a triangle mesh with shared vertices, split only where the floor steps."""
    shapes = [f.shape for f in floors]
    filled = shapely.union_all([s.buffer(CRACK, join_style="mitre", mitre_limit=2.0) for s in shapes])
    filled = shapely.union_all([filled.buffer(-CRACK, join_style="mitre", mitre_limit=2.0), *shapes], grid_size=0.01)
    edges = [s.boundary for s in shapes] + [filled.boundary]
    noded = shapely.union_all(edges, grid_size=0.01)
    faces = shapely.get_parts(shapely.polygonize(shapely.get_parts(noded)))
    inside = shapely.point_on_surface(faces)
    shapely.prepare(filled)
    faces = faces[shapely.contains(filled, inside) & (shapely.area(faces) > 1e-3)]
    tree = shapely.STRtree(shapes)

    corners: dict = {}  # (x, z) -> [(y, face, index in face)]
    plans = []
    for n, face in enumerate(faces):
        face = shapely.orient_polygons(face, exterior_cw=False)
        rings = [np.asarray(r.coords)[:-1] for r in (face.exterior, *face.interiors)]
        at = face.point_on_surface()
        owners = tree.query(at, predicate="intersects")
        floor = floors[int(owners[0]) if len(owners) else int(tree.nearest(at))]
        xz = np.concatenate(rings)
        for k, (p, y) in enumerate(zip(xz, floor.y(xz))):
            corners.setdefault((round(float(p[0]), 2), round(float(p[1]), 2)), []).append((float(y), n, k))
        plans.append(rings)

    points: list = []
    ids = [np.zeros(sum(map(len, rings)), int) for rings in plans]
    for (x, z), uses in corners.items():
        uses.sort()
        group = [uses[0]]
        for use in [*uses[1:], (np.inf, 0, 0)]:
            if use[0] - group[-1][0] <= STEP:
                group.append(use)
                continue
            for _, n, k in group:
                ids[n][k] = len(points)
            points.append((x, min(float(np.mean([g[0] for g in group])), 0.0), z))
            group = [use]
    points = np.round(np.asarray(points), 3)

    out_faces, triangles = [], []
    for rings, index in zip(plans, ids):
        ends = np.cumsum([len(r) for r in rings])
        out_faces.append([part.tolist() for part in np.split(index, ends[:-1])])
        for tri in triangulate(rings):
            a, b, c = index[tri]
            area = signed_area(points[a], points[b], points[c])
            if abs(area) > 2e-4:
                triangles.append((a, b, c) if area < 0 else (a, c, b))
    return Sheet(points, out_faces, np.asarray(triangles))
