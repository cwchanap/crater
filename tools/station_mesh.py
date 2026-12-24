"""The faces of station.glb, per material, collected from the plan and the survey.

A face is a list of (x, y, z) points, counter-clockwise seen from inside the room. The survey's rings already run that
way; everything made up here is turned to face the floor it belongs to.
"""
import numpy as np
import shapely

from common import PARAPET_HEIGHT, polygons
from districts.shinjuku import WEST_STAIR
from station_exits import OPEN_ABOVE, STAIR_SLOPE, frame
from station_floor import STEP, Sheet, plane_of, triangulate
from station_survey import Street, normal
from station_walls import Faces

# m: the highest a ceiling reaches outside a stairwell, the least room left under it, walls stop just under the street
CEILING_MAX, CLEARANCE, WALL_TOP = -0.4, 2.6, -0.02
# a surveyed ceiling hangs over a floor when it is this far above it
OVER = (1.5, 8.0)
# m: the widest hole of a floor that the ceiling closes (m2), the length of an edge that is looked beyond for a higher
# ceiling, and the largest drop between two ceilings that a strip fills
PILLAR_HOLE, EDGE, DROP = 8.0, 0.4, 6.0
# how near a surveyed wall must be to a piece of the outline to stand on it, and how far walls go past the ceiling
REACH, PAST = 0.15, 0.05
# m: how far a strip over a surveyed wall laps down over it, since that wall may stand a little behind
LAP = 0.2
# m: the lowest step between two ceilings that is closed with a strip
STRIP = 0.005
# m: how far a strip is taken past the start of the next one where it stopped short of it, so that no seam is left
SEAM = 0.005
# m: floor triangles this near one plane are one flat piece, surveyed ceilings this near are one ceiling, and a cell of
# the ceiling thinner than NARROW is a sliver
FLAT, LEVEL, NARROW = 0.02, 0.03, 0.1
# survey faces farther than this from any floor are never seen
SEEN = 1.5
RISER = 0.45
# linear colours of the ticket gates; the strongly coloured parts glow in the game
CABINET, DARK, READER, LAMP, FLAP = (0.45, 0.47, 0.5), (0.05, 0.06, 0.07), (0.02, 0.25, 0.9), (0.02, 0.8, 0.25), (0.85, 0.12, 0.02)


def facing(face: list, towards) -> list:
    """The face turned so that its front looks along `towards`."""
    n, _ = normal(np.asarray(face, float))
    return face if n @ np.asarray(towards, float) >= 0 else face[::-1]


def quad(a, b, low, high, towards) -> list:
    """A vertical quad over the plan segment a-b, looking along the plan vector `towards`; `low` and `high` are each
    one height, or one for either end."""
    (low_a, low_b), (high_a, high_b) = np.broadcast_to(low, 2), np.broadcast_to(high, 2)
    face = [(a[0], low_a, a[1]), (b[0], low_b, b[1]), (b[0], high_b, b[1]), (a[0], high_a, a[1])]
    # one of the ends may have no height, which leaves a triangle
    face = [p for i, p in enumerate(face) if p != face[i - 1]]
    return facing(face, (towards[0], 0.0, towards[1]))


def clip_below(face: np.ndarray, limit: float) -> list:
    """The part of a polygon lower than y = `limit`."""
    out = []
    for p, q in zip(face, np.roll(face, -1, axis=0)):
        if p[1] <= limit:
            out.append(tuple(p))
        if (p[1] <= limit) != (q[1] <= limit):
            out.append(tuple(p + (q - p) * (limit - p[1]) / (q[1] - p[1])))
    return out if len(out) > 2 else []


def merged(strips: list, exact: bool = False) -> list:
    """Strips along plan segments, given as (a, b, lows, highs, towards), those that carry straight on from one
    another made into one. Returns (a, b, lows, highs, towards). Where the lower edge is seen (`exact`) it has to run
    straight as the upper one does; else a joined strip reaches down to the lowest of its parts."""
    tolerance = STRIP if exact else FLAT
    lines: dict = {}
    for a, b, low, high, towards in strips:
        towards = np.asarray(towards, float) / np.linalg.norm(towards)
        along = np.array((-towards[1], towards[0]))
        low, high = np.broadcast_to(low, 2), np.broadcast_to(high, 2)
        if a @ along > b @ along:
            a, b, low, high = b, a, low[::-1], high[::-1]
        key = (*np.round(towards, 2).tolist(), round(float(a @ towards), 2))
        lines.setdefault(key, []).append((float(a @ along), a, b, low, high, towards))

    def joined(run: dict, a, b, low, high) -> dict | None:
        """The run taken on over one more strip, or None where the two do not make one."""
        if (np.linalg.norm(a - run["b"]) > 0.02 or abs(high[0] - run["high"][1]) > tolerance
                or abs(low[0] - run["low"][1]) > (tolerance if exact else 0.1)):
            return None
        passed = [*run["passed"], (run["b"], run["low"][1], run["high"][1])]
        span = np.linalg.norm(b - run["a"])
        lows = (run["low"][0], low[1]) if exact else (min(run["low"][0], low[0]), min(run["low"][1], low[1]))
        highs = (run["high"][0], high[1])
        for at, under, over in passed:
            share = np.linalg.norm(at - run["a"]) / span
            if abs(highs[0] + (highs[1] - highs[0]) * share - over) > tolerance:
                return None
            if exact and abs(lows[0] + (lows[1] - lows[0]) * share - under) > tolerance:
                return None
        return {"a": run["a"], "b": b, "low": lows, "high": highs, "passed": passed}

    out = []
    for found in lines.values():
        run, towards = None, None
        for _, a, b, low, high, way in sorted(found, key=lambda f: f[0]):
            longer = run and joined(run, a, b, low, high)
            if longer:
                run = longer
                continue
            if run:
                out.append((run["a"], run["b"], run["low"], run["high"], towards))
            run, towards = {"a": a, "b": b, "low": tuple(low), "high": tuple(high), "passed": []}, way
        out.append((run["a"], run["b"], run["low"], run["high"], towards))
    return out


def flat_faces(area: shapely.Geometry, height, up: bool, least: float = 0.02) -> list:
    """Triangles over a plan shape, their heights given by height(x, z); parts smaller than `least` m2 are dropped."""
    out = []
    for part in polygons(area, least):
        rings = [np.asarray(r.coords)[:-1] for r in (part.exterior, *part.interiors)]
        points = np.concatenate(rings)
        for tri in triangulate(rings):
            face = [(float(points[i, 0]), float(height(*points[i])), float(points[i, 1])) for i in tri]
            a, b, c = (np.array(p) for p in face)
            if np.linalg.norm(np.cross(b - a, c - a)) > 1e-3:
                out.append(facing(face, (0, 1 if up else -1, 0)))
    return out


class Floors:
    """Every sheet's floor, for asking what stands under or in front of a face."""

    def __init__(self, sheets: list[Sheet]):
        self.sheets = sheets
        self.shape = shapely.union_all([s.shape for s in sheets])
        shapely.prepare(self.shape)
        self.near = self.shape.buffer(SEEN)
        shapely.prepare(self.near)
        self.bounds = [s.shape.bounds for s in sheets]

    def heights(self, x: float, z: float, within: float = 0.0) -> list[float]:
        """The floors at a plan point, or else the nearest ones within `within`."""
        out = []
        for sheet, (x0, z0, x1, z1) in zip(self.sheets, self.bounds):
            if not (x0 - within <= x <= x1 + within and z0 - within <= z <= z1 + within):
                continue
            y = sheet.height(x, z)
            if y is None and within:
                here = shapely.Point(x, z)
                for i in sheet.tree.query(here, predicate="dwithin", distance=within)[:1]:
                    c = sheet.corners[i]
                    y = float(c[np.hypot(*(c[:, [0, 2]] - (x, z)).T).argmin(), 1])
            if y is not None:
                out.append(y)
        return out

    def seen(self, ring: np.ndarray) -> bool:
        return self.near.intersects(shapely.LineString(ring[[*range(len(ring)), 0]][:, [0, 2]]))


def steps_and_floor(station, floors: Floors, out: dict) -> shapely.Polygon:
    """The sheets as floor, except where the survey (or the made-up stair) has real steps. Returns the plan of the
    made-up stair with a little room round it."""
    treads, heights = [], []
    for ring in station.survey["IntBuildingInstallation"]:
        n, area = normal(ring)
        if area < 0.01:
            continue
        low = station.street.lower(ring)
        vertical = abs(n[1]) <= 0.2
        if not (abs(n[1]) > 0.9 or vertical and np.ptp(low[:, 1]) <= RISER):
            continue
        x, _, z = low.mean(axis=0)
        y = low[:, 1].mean()
        if not any(abs(y - f) < 0.4 for f in floors.heights(x, z, 0.4)):
            continue
        face = clip_below(low, 0.0)
        if face:
            out["steps"].append(face)
            if not vertical:
                # no more than is drawn: the part above the street is left to the floor
                treads.append(shapely.make_valid(shapely.Polygon([(p[0], p[2]) for p in face])))
                heights.append(float(y))
    made_up = west_steps(station, floors, out)
    tree = shapely.STRtree(treads)
    for sheet in station.sheets:
        for corners in sheet.corners:
            a, b, c = corners
            n = np.cross(b - a, c - a)
            if abs(n[1]) >= 0.995 * np.linalg.norm(n):
                out["floor"].append(facing([tuple(p) for p in corners], (0, 1, 0)))
                continue
            # a ramp is left out only where steps stand in for it: one triangle may run from a stair out onto a floor
            plane = plane_of(corners)
            shape = shapely.Polygon(corners[:, [0, 2]])
            under = [made_up]
            for i in tree.query(shape, predicate="intersects"):
                x, z = treads[i].representative_point().coords[0]
                if abs(plane[0] + plane[1] * x + plane[2] * z - heights[i]) < 0.4:
                    under.append(treads[i])
            # the hairlines between steps are closed, but nothing is taken from the floor round them: that would be a slit
            steps = shapely.union_all(under, grid_size=0.01).buffer(0.02, join_style="mitre")
            left = shape.difference(steps.buffer(-0.02, join_style="mitre"))
            out["floor"] += flat_faces(left, lambda x, z: plane[0] + plane[1] * x + plane[2] * z, up=True, least=1e-4)
    return made_up.buffer(0.05)


def west_steps(station, floors: Floors, out: dict) -> shapely.Polygon:
    """Treads and risers of the made-up stair, the walkable ramp running through the middle of each step."""
    foot = np.asarray(WEST_STAIR["foot"], float)
    u = station.exits[-1].uphill
    across = np.array((-u[1], u[0])) * WEST_STAIR["width"] / 2
    low = min(floors.heights(*(foot - u * 0.5)))
    run = -low / np.tan(STAIR_SLOPE)
    count = int(np.ceil(-low / 0.17))
    rise, going = -low / count, run / count
    levels = [low, *(low + (i + 0.5) * rise for i in range(count)), 0.0]
    for i in range(count + 1):
        at = foot + u * (i * going)
        out["steps"].append(quad(at - across, at + across, levels[i], levels[i + 1], -u))
        if i < count:
            end = at + u * going
            y = levels[i + 1]
            tread = [(p[0], y, p[1]) for p in (at - across, at + across, end + across, end - across)]
            out["steps"].append(facing(tread, (0, 1, 0)))
    return shapely.Polygon([foot - across, foot + across, foot + u * run + across, foot + u * run - across])


def walls(station, floors: Floors, out: dict) -> list[np.ndarray]:
    """Surveyed walls, pillars and shopfronts. Returns the rings drawn, to know what still needs a wall."""
    drawn = []

    def add(material: str, ring: np.ndarray, low: np.ndarray) -> None:
        face = clip_below(low, WALL_TOP)
        if face:
            out[material].append(face)
            drawn.append(ring)

    for ring in station.survey["InteriorWallSurface"]:
        if abs(normal(ring)[0][1]) <= 0.6 and floors.seen(ring):
            add("wall", ring, station.street.lower(ring))
    for ring in station.survey["IntBuildingInstallation"]:
        n, area = normal(ring)
        height = np.ptp(ring[:, 1])
        if abs(n[1]) <= 0.2 and height > RISER and area > 0.02 and floors.seen(ring):
            add("pillar" if height >= 1.0 else "wall", ring, station.street.lower(ring))
    for kind in ("Door", "Window"):
        for ring in station.survey.get(kind, []):
            n, _ = normal(ring)
            if abs(n[1]) > 0.2 or not floors.seen(ring):
                continue
            low = station.street.lower(ring)
            x, _, z = low.mean(axis=0)
            y = low[:, 1].min()
            front, back = (any(-1.5 < f - y < 1.0 for f in floors.heights(x + n[0] * d, z + n[2] * d))
                           for d in (0.4, -0.4))
            # a door with floor on both sides is one that is walked through
            if front != back:
                add("shopfront", ring, low if front else low[::-1])
    return drawn


def halves(shape: shapely.Geometry, plane: np.ndarray) -> tuple[shapely.Geometry, shapely.Geometry]:
    """The part of a plan shape where plane[0] + plane[1] * x + plane[2] * z is positive, and the rest."""
    if shape.is_empty:
        return shape, shape
    x0, z0, x1, z1 = shape.bounds
    corners = plane[0] + np.array(((x0, z0), (x1, z0), (x1, z1), (x0, z1))) @ plane[1:]
    nothing = shapely.Polygon()
    if corners.min() > -1e-6:
        return shape, nothing
    if corners.max() < 1e-6:
        return nothing, shape
    slope = plane[1:]
    steep = float(np.linalg.norm(slope))
    centre = np.array(((x0 + x1) / 2, (z0 + z1) / 2))
    on = centre - slope * (plane[0] + centre @ slope) / steep ** 2
    across = np.array((-slope[1], slope[0])) / steep * 500
    up = slope / steep * 500
    half = shapely.Polygon([on - across, on + across, on + across + up, on - across + up])
    return shape.intersection(half), shape.difference(half)


def patches(sheet: Sheet) -> list[tuple]:
    """The floor of a sheet as (shape, plane, heights) pieces: neighbouring triangles that lie (all but) in one plane,
    and the floor height at each of their corners by plan point."""
    edges: dict = {}
    for t, ring in enumerate(sheet.triangles):
        for i in range(3):
            edges.setdefault(frozenset((int(ring[i - 1]), int(ring[i]))), []).append(t)
    beside: list = [set() for _ in sheet.triangles]
    for found in edges.values():
        for t in found:
            beside[t].update(found)
    out, taken = [], set()
    for seed in np.argsort(-shapely.area(sheet.tree.geometries), kind="stable").tolist():
        if seed in taken:
            continue
        plane = plane_of(sheet.corners[seed])
        taken.add(seed)
        members, stack = [], [seed]
        while stack:
            t = stack.pop()
            members.append(t)
            for u in beside[t] - taken:
                c = sheet.corners[u]
                if np.abs(plane[0] + c[:, [0, 2]] @ plane[1:] - c[:, 1]).max() < FLAT:
                    taken.add(u)
                    stack.append(u)
        heights = {(round(x, 3), round(z, 3)): y for x, y, z in sheet.corners[members].reshape(-1, 3).tolist()}
        out.append((shapely.union_all(sheet.tree.geometries[members], grid_size=0.001), plane, heights))
    return out


class Ceiling:
    """The ceiling of one sheet, a height over every point of its floor: the lowest surveyed one there, raised to
    CLEARANCE over the floor, or else the sheet's headroom over it; never above CEILING_MAX, nor through a floor that
    lies over this one. Where the stair climbs out of the ground there is none."""

    def __init__(self, station, k: int, surveyed: tuple, climbed: shapely.Polygon):
        sheet = station.sheets[k]
        self.sheet = sheet
        self.headroom = max(station.headroom[k], CLEARANCE)
        self.well = self.wells(station, sheet)
        others = [s for s in station.sheets if s is not sheet and s.shape.intersects(sheet.shape)]
        # pillars stand in holes of the floor; the ceiling runs over them
        small = [shapely.Polygon(r) for part in polygons(sheet.shape, 0.01) for r in part.interiors]
        small = [h for h in small if h.area < PILLAR_HOLE]
        for other in others:
            small = [h.difference(other.shape) for h in small]
        self.floor = patches(sheet)
        self.floor_tree = shapely.STRtree([shape for shape, _, _ in self.floor])
        room = shapely.union_all([sheet.shape, *small], grid_size=0.01).difference(self.well)
        # the made-up stair goes up through whatever was there
        climbed = climbed if k == station.exits[-1].sheet else shapely.Polygon()

        # (plan shape, surveyed plane or None, floor patch or None, the planes it may not rise through)
        parts = [(shape, plane, patch, []) for plane, region in self._surveyed(room, surveyed, climbed)
                 for shape, plane, patch in self._fit(region, plane)]
        parts = self._below(parts, others)
        self.parts = [(piece, *rest) for shape, *rest in parts for piece in polygons(shape, 0.002)]
        self.tree = shapely.STRtree([part[0] for part in self.parts])

    def _below(self, parts: list, others: list) -> list:
        """The parts, split where a floor of another sheet lies over this one: the ceiling stays under it."""
        over = []  # (plan triangle, the plane just under it)
        for other in others:
            for i in other.tree.query(self.sheet.shape, predicate="intersects"):
                above, shape = plane_of(other.corners[i]), other.tree.geometries[i]
                x, z = shape.representative_point().coords[0]
                here = self.sheet.height(x, z)
                if here is not None and above @ (1, x, z) > here + STEP:
                    over.append((shape, above - (0.03, 0, 0)))
        tree = shapely.STRtree([shape for shape, _ in over])
        out = []
        for shape, plane, patch, limits in parts:
            split = [(shape, limits)]
            for i in tree.query(shape, predicate="intersects"):
                under, limit = over[i]
                split = [(s, found) for whole, was in split
                         for s, found in ((whole.difference(under), was), (whole.intersection(under), [*was, limit]))
                         if s.area > 1e-3]
            out += [(s, plane, patch, found) for s, found in split]
        return out

    def _surveyed(self, room: shapely.Geometry, surveyed: tuple, climbed: shapely.Polygon) -> list:
        """(plane, region): the room cut up by which surveyed ceiling hangs over it, None where none does."""
        shapes, planes, tree = surveyed
        near = tree.query(room, predicate="intersects")
        edges = [room.boundary, *(shapes[i].boundary.intersection(room) for i in near), climbed.boundary]
        cells = shapely.get_parts(shapely.polygonize(shapely.get_parts(shapely.union_all(edges, grid_size=0.01))))
        inside = shapely.point_on_surface(cells)
        keep = shapely.contains(room, inside)
        cells = cells[keep]
        narrow = 2 * shapely.area(cells) < NARROW * shapely.length(cells)

        found: list = [(None, [])]  # (plane, the cells under it)
        group = np.zeros(len(cells), int)
        for n, (cell, point) in enumerate(zip(cells, inside[keep])):
            x, z = point.coords[0]
            floor = self.floor_at(x, z)
            over = [] if climbed.contains(point) else tree.query(point, predicate="intersects")
            level = [(y, i) for i in over if OVER[0] < (y := planes[i] @ (1, x, z)) - floor < OVER[1]]
            if not level:
                continue
            plane = planes[min(level)[1]]
            corners = shapely.get_coordinates(cell)
            group[n] = next((g for g, (other, _) in enumerate(found) if other is not None and
                             np.abs(other[0] - plane[0] + corners @ (other[1:] - plane[1:])).max() < LEVEL), len(found))
            if group[n] == len(found):
                found.append((plane, []))
        # a sliver left between surveyed ceilings goes with the neighbour it shares the most of its outline with
        near = shapely.STRtree(cells)
        for n in np.flatnonzero(narrow):
            beside = [(cells[n].intersection(cells[m]).length, group[m])
                      for m in near.query(cells[n], predicate="intersects") if not narrow[m]]
            if beside:
                group[n] = max(beside)[1]
        for cell, g in zip(cells, group):
            found[g][1].append(cell)
        return [(plane, shapely.union_all(under, grid_size=0.01)) for plane, under in found if under]

    def _fit(self, region: shapely.Geometry, plane: np.ndarray | None) -> list:
        """The region cut where its ceiling bends: at the edges of the floor's flat pieces where the floor decides the
        height, and along the lines where one limit takes over from another. Returns (shape, plane, floor patch)."""
        cap = np.array((CEILING_MAX, 0.0, 0.0))
        lifted: list = []
        for i in self.floor_tree.query(region, predicate="intersects"):
            shape, floor, _ = self.floor[i]
            piece = region.intersection(shape)
            if piece.area < 1e-3:
                continue
            if plane is None:
                lifted += [(half, None, i) for half in halves(piece, floor + (self.headroom, 0, 0) - cap)]
                continue
            low, _ = halves(piece, floor + (CLEARANCE, 0, 0) - plane)
            if low.area > 1e-3:
                lifted += [(half, plane, i) for half in halves(low, floor + (CLEARANCE, 0, 0) - cap)]
        if plane is not None:
            # what clears the floor hangs as one piece
            rest = region
            if lifted:
                rest = region.difference(shapely.union_all([s for s, _, _ in lifted], grid_size=0.01))
            lifted += [(half, plane, None) for half in halves(rest, plane - cap)]
        return [part for part in lifted if part[0].area > 1e-3]

    @staticmethod
    def wells(station, sheet: Sheet) -> shapely.Geometry:
        """The stairwells that are open over this sheet, rather than over one above or below it."""
        high = shapely.union_all(sheet.tree.geometries[sheet.corners[:, :, 1].max(axis=1) > OPEN_ABOVE])
        return shapely.union_all([h for h in station.holes if h.intersection(high).area > 0.3])

    def floor_at(self, x: float, z: float) -> float:
        """The floor at a plan point, or at the nearest one the sheet has."""
        y = self.sheet.height(x, z)
        if y is not None:
            return y
        here = shapely.Point(x, z)
        i = int(self.sheet.tree.nearest(here))
        x, z = shapely.shortest_line(self.sheet.tree.geometries[i], here).coords[0]
        return float(plane_of(self.sheet.corners[i]) @ (1, x, z))

    def under(self, part: tuple, x: float, z: float) -> float:
        """The height of the ceiling of one part at a plan point."""
        _, plane, patch, limits = part
        y = CEILING_MAX if plane is None else plane @ (1, x, z)
        if patch is not None:
            _, floor, heights = self.floor[patch]
            below = heights.get((round(x, 3), round(z, 3)), floor @ (1, x, z))
            y = below + self.headroom if plane is None else max(y, below + CLEARANCE)
        return float(min([y, CEILING_MAX, *(limit @ (1, x, z) for limit in limits)]))

    def height(self, x: float, z: float) -> float:
        """The ceiling at a plan point of the sheet, or else at the nearest one."""
        here = shapely.Point(x, z)
        part = self.parts[self.tree.nearest(here)]
        if not part[0].intersects(here):
            x, z = shapely.shortest_line(part[0], here).coords[0]
        return self.under(part, x, z)


def surveyed_ceilings(rings: list[np.ndarray], street: Street) -> tuple:
    """The survey's ceilings: their plan shapes, their planes in game heights, and an index of the shapes."""
    shapes, planes = [], []
    for ring in rings:
        n, area = normal(ring)
        if area >= 0.05 and abs(n[1]) >= 0.3:
            shapes.append(shapely.make_valid(shapely.Polygon(ring[:, [0, 2]])))
            planes.append(plane_of(street.lower(ring)))
    return shapes, planes, shapely.STRtree(shapes)


def ceilings(station, climbed: shapely.Polygon, out: dict) -> list[Ceiling]:
    """A ceiling over every sheet; `climbed` is the plan of the made-up stair."""
    surveyed = surveyed_ceilings(station.survey["CeilingSurface"], station.street)
    found = [Ceiling(station, k, surveyed, climbed) for k in range(len(station.sheets))]
    for ceiling in found:
        for part in ceiling.parts:
            out["ceiling"] += flat_faces(part[0], lambda x, z: ceiling.under(part, x, z), up=False, least=0.002)
    return found


def lookup_ceiling(faces: list):
    """f(x, z, floor) -> height of the lowest ceiling face over that floor, or None."""
    lowest = lowest_over(faces)

    def at(x: float, z: float, floor: float) -> float | None:
        y = float(lowest(np.array(((x, z),)), np.array((floor,)), OVER[0])[0])
        return None if y == np.inf else y

    return at


def lowest_over(faces: list):
    """f(plan points, floors, clear) -> for each point the lowest face more than `clear` above its floor, else inf."""
    tree = shapely.STRtree([shapely.Polygon([(p[0], p[2]) for p in face]) for face in faces])
    planes = np.array([plane_of(np.asarray(face)) for face in faces])

    def at(points: np.ndarray, floors: np.ndarray, clear: float) -> np.ndarray:
        i, face = tree.query(shapely.points(points), predicate="intersects")
        y = planes[face, 0] + (planes[face, 1:] * points[i]).sum(axis=1)
        out = np.full(len(points), np.inf)
        over = y > floors[i] + clear
        np.minimum.at(out, i[over], y[over])
        return out

    return at


def bulkheads(floors: Floors, out: dict) -> None:
    """Upright strips where one ceiling stops beside a higher one: the edge of every face, looked beyond in short
    lengths."""
    lowest = lowest_over(out["ceiling"])
    floor = lowest_over([[tuple(p) for p in c] for sheet in floors.sheets for c in sheet.corners])
    ends, outward, under, edge = [], [], [], []
    for face in out["ceiling"]:
        points = np.asarray(face)
        centre = points.mean(axis=0)
        below = [y for y in floors.heights(centre[0], centre[2], 0.3) if y < centre[1] - 0.5]
        if not below:
            continue
        for a, b in zip(points, np.roll(points, -1, axis=0)):
            length = float(np.hypot(b[0] - a[0], b[2] - a[2]))
            if length < 0.05:
                continue
            away = np.array((b[2] - a[2], a[0] - b[0])) / length
            if away @ (a - centre)[[0, 2]] < 0:
                away = -away
            count = int(np.ceil(length / EDGE))
            number = len(ends)
            for i in range(count):
                ends.append((a + (b - a) * (i / count), a + (b - a) * ((i + 1) / count)))
                outward.append(away)
                under.append(max(below))
                edge.append(number)
    ends, outward, under = np.array(ends), np.array(outward), np.array(under)
    p, q = ends[:, 0], ends[:, 1]
    # an edge that is itself above a lower ceiling is not seen
    seen = lowest((p + q)[:, [0, 2]] / 2 - outward * 0.02, under, 0.5) > (p[:, 1] + q[:, 1]) / 2 - 0.05
    rises = []
    for end in (p * 0.95 + q * 0.05, p * 0.05 + q * 0.95):
        beyond = end[:, [0, 2]] + outward * 0.03
        rise = lowest(beyond, under, 0.5) - end[:, 1]
        # past the floor the ceiling only runs on behind the walls, where no strip is seen
        rises.append(np.where((rise > STRIP) & (rise < DROP) & (np.abs(floor(beyond, under, -1.0) - under) < 1.0),
                              rise, 0.0))
    rise_p, rise_q = rises
    strips: list = []  # [edge, first end, last end, rise at either]
    for i in np.flatnonzero(seen & ((rise_p > 0) | (rise_q > 0))):
        last = strips[-1] if strips else None
        if last and last[0] == edge[i] and np.allclose(last[2], p[i]) and abs(last[4] - rise_p[i]) < STRIP:
            # does the run so far, taken on to q, still pass through the join?
            share = np.linalg.norm(p[i] - last[1]) / np.linalg.norm(q[i] - last[1])
            if abs(last[3] + (rise_q[i] - last[3]) * share - rise_p[i]) < STRIP:
                last[2], last[4] = q[i], rise_q[i]
                continue
        strips.append([edge[i], p[i], q[i], rise_p[i], rise_q[i]])
    out["wall"] += [quad(*strip) for strip in merged(
        [(a[[0, 2]], b[[0, 2]], (a[1], b[1]), (a[1] + low, b[1] + high), outward[i]) for i, a, b, low, high in strips],
        exact=True)]


def filled(surveyed: Faces, piece) -> float:
    """The height up to which surveyed faces fill a piece of the outline all along, without a gap from 0.6 m over the
    floor on; -inf where there is none. A face that ends just short of a point does not count there: that would leave
    a slit."""
    along = (piece.b - piece.a) / np.linalg.norm(piece.b - piece.a)

    def at(point: np.ndarray) -> float:
        spans = []  # the heights that faces fill over this point
        for i in surveyed.tree.query(shapely.Point(point), predicate="dwithin", distance=REACH):
            centre, direction, first, last = surveyed.frames[i]
            t = (point - centre) @ direction
            if abs(direction @ along) > 0.8 and first - 0.02 <= t <= last + 0.02:
                t = float(np.clip(t, first + 0.01, last - 0.01))
                cut = surveyed.outlines[i].intersection(shapely.LineString([(t, -100.0), (t, 100.0)]))
                spans += [(c.bounds[1], c.bounds[3]) for c in shapely.get_parts(cut) if c.length > 0]
        height = piece.y + 0.6
        for low, high in sorted(spans):
            if low <= height + 0.01:
                height = max(height, high)
        return height if height > piece.y + 0.6 else -np.inf

    return min(at(p) for p in (piece.a + along * 0.02, (piece.a + piece.b) / 2, piece.b - along * 0.02))


def stands_back(surveyed: Faces, piece) -> bool:
    """Does a surveyed wall beside a piece of the outline stand beyond it?"""
    middle = (piece.a + piece.b) / 2
    return any(abs(surveyed.frames[i][1] @ piece.out) < 0.6 and (surveyed.frames[i][0] - middle) @ piece.out > 0.01
               for i in surveyed.tree.query(shapely.Point(middle), predicate="dwithin", distance=REACH))


def ends_of(pieces: list) -> list[np.ndarray]:
    """Where each piece of an outline is to end: as far on as the next one starts. The outline leaves out its edges of
    under 2 cm, and each would show as a slit in the wall."""
    tree = shapely.STRtree(shapely.points(np.array([p.a for p in pieces])))
    out = []
    for piece in pieces:
        # not a piece of a floor above or below, whose wall may stand on the same spot
        near = [pieces[i].a for i in tree.query(shapely.Point(piece.b), predicate="dwithin", distance=0.025)
                if abs(pieces[i].y - piece.y) < 0.5]
        gap = min(near, key=lambda a: np.linalg.norm(a - piece.b), default=piece.b) - piece.b
        along = (piece.b - piece.a) / np.linalg.norm(piece.b - piece.a)
        # only along its own line: turned, it would cross the face on the wall's other side
        out.append(piece.b + along * (gap @ along + SEAM if gap @ along > 0.001 else 0.0))
    return out


def fill_walls(station, drawn: list[np.ndarray], found: list[Ceiling], out: dict) -> None:
    """Walls, shutters and the sides of stairwells where the outline of a sheet has no surveyed face, and the strip
    between a surveyed wall and the ceiling where it stops short or stands behind the outline."""
    surveyed = Faces(drawn, station.street)
    walls, shutters = [], []
    for sheet_pieces, ceiling in zip(station.pieces, found):
        holes = ceiling.well.buffer(0.12)
        shapely.prepare(holes)
        for piece, end in zip(sheet_pieces, ends_of(sheet_pieces)):
            if piece.kind in ("open", "mouth"):
                continue
            middle = (piece.a + piece.b) / 2
            inward = -piece.out
            in_well = holes.contains(shapely.Point(middle))
            if in_well:
                top = np.zeros(2)
            else:
                # just inside, and clear of the corners, where the ceiling over another flight may begin
                top = np.array([ceiling.height(*(p * 0.9 + middle * 0.1 + inward * 0.02)) for p in (piece.a, piece.b)])
            low = piece.y - 0.2
            if top.max() - piece.y < 0.05:
                continue
            under = top.min()
            # walls go a little past the ceiling, so that no hairline is left between them
            above = top if in_well else top + PAST
            if piece.kind == "shut":
                shutters.append((piece.a + inward * 0.03, end + inward * 0.03, low, above, inward))
                continue
            height = filled(surveyed, piece)
            if height >= min(piece.y + 1.2, under):
                # nothing to add where the survey reaches the ceiling and the ceiling reaches it
                if height >= top.max() - 0.01 and (in_well or not stands_back(surveyed, piece)):
                    continue
                low = min(height, under) - LAP
            walls.append((piece.a, end, low, above, inward))
    out["wall"] += [quad(*strip) for strip in merged(walls)]
    out["shutter"] += [quad(*strip) for strip in merged(shutters)]


def lintels(station, out: dict) -> None:
    """Close the slot between a ceiling and the street along the edge of each stairwell."""
    edges = [shapely.LineString([p.a, p.b]) for found in station.pieces for p in found if p.kind != "open"]
    tree = shapely.STRtree(edges)
    ceiling = lowest_over(out["ceiling"])
    for hole in station.holes:
        ring = np.asarray(shapely.orient_polygons(hole, exterior_cw=False).exterior.coords)
        for a, b in zip(ring[:-1], ring[1:]):
            length = float(np.linalg.norm(b - a))
            middle = (a + b) / 2
            if length < 0.05 or len(tree.query(shapely.Point(middle), predicate="dwithin", distance=0.15)):
                continue
            towards = np.array((a[1] - b[1], b[0] - a[0])) / length
            if not hole.contains(shapely.Point(middle + towards * 0.05)):
                towards = -towards
            low = ceiling(np.array((a, b)) - towards * 0.05, np.full(2, OPEN_ABOVE), 0.0)
            out["wall"].append(quad(a, b, np.minimum(low, CEILING_MAX), 0.0, towards))


def box(at, along, size, low: float, colour) -> list:
    """Faces of a box standing at plan point `at`: `size` = (length along `along`, depth across, height)."""
    u = np.asarray(along, float)
    v = np.array((-u[1], u[0]))
    length, depth, height = size
    ring = [at + u * i * length / 2 + v * j * depth / 2 for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    high = low + height
    faces = [facing([(p[0], high, p[1]) for p in ring], (0, 1, 0))]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        faces.append(quad(a, b, low, high, (a + b) / 2 - at))
    return [(face, colour) for face in faces]


def gates(station, out: dict) -> None:
    """Waist-high ticket gates about 0.9 m apart: cabinets with card readers, the flaps between them shut."""
    for sheet, rows in zip(station.sheets, station.gates):
        for a, b in rows:
            length = float(np.linalg.norm(b - a))
            along = (b - a) / length
            across = np.array((-along[1], along[0]))
            count = max(int(length // 0.9), 1)
            pitch = length / count
            for i in range(count + 1):
                at = a + along * np.clip(i * pitch, 0.12, length - 0.12)
                y = sheet.height(*at)
                if y is None:
                    continue
                out["gate"] += box(at, along, (0.22, 1.4, 0.96), y, CABINET)
                out["gate"] += box(at, along, (0.24, 1.42, 0.05), y + 0.96, DARK)
                for end in (-1, 1):
                    out["gate"] += box(at + across * end * 0.55, along, (0.16, 0.2, 0.05), y + 1.01, READER)
                    out["gate"] += box(at + across * end * 0.712, along, (0.12, 0.02, 0.06), y + 0.74, LAMP)
                if i < count:
                    for side in (0.11, pitch - 0.11):
                        flap = a + along * (i * pitch + side + (0.11 if side < pitch / 2 else -0.11))
                        out["gate"] += box(flap, along, (0.24, 0.05, 0.3), y + 0.55, FLAP)


def stairwells(station, out: dict) -> None:
    """What stands in the street: the parapets round each opening and the frame over its mouth."""
    for exit_ in station.exits:
        for part in exit_.parapets:
            part = shapely.orient_polygons(part, exterior_cw=False)
            out["stairwell"] += flat_faces(part, lambda x, z: PARAPET_HEIGHT, up=True)
            for ring in (part.exterior, *part.interiors):
                points = np.asarray(ring.coords)
                for a, b in zip(points[:-1], points[1:]):
                    if np.linalg.norm(b - a) > 0.01:
                        out_of_it = np.array((b[1] - a[1], a[0] - b[0]))
                        out["stairwell"].append(quad(a, b, 0.0, PARAPET_HEIGHT, out_of_it))
        for (x, y, z), (width, height, depth), yaw in frame(exit_):
            along = np.array((np.cos(yaw), -np.sin(yaw)))
            out["stairwell"] += [face for face, _ in box(np.array((x, z)), along, (width, depth, height), y, None)]


def collect(station) -> dict[str, list]:
    """material (without the station_ prefix) -> faces; gate faces come as (face, colour)."""
    out: dict = {name: [] for name in
                 ("floor", "steps", "ceiling", "wall", "pillar", "shopfront", "shutter", "gate", "stairwell")}
    floors = Floors(station.sheets)
    climbed = steps_and_floor(station, floors, out)
    found = ceilings(station, climbed, out)
    bulkheads(floors, out)
    drawn = walls(station, floors, out)
    fill_walls(station, drawn, found, out)
    lintels(station, out)
    gates(station, out)
    stairwells(station, out)
    out["wall"] = [face for face in out["wall"] if len(face) > 2]  # a strip may come out with no height at either end
    return out
