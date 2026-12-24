"""Builds the canopy of the closed forests: a lumpy surface of treetops whose edges come down like the front of a
wood, with the dark of the undergrowth below so that nobody looks under it."""
import bpy  # noqa: F401, mathutils is part of it and has to come after it
import numpy as np
import shapely
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
from shapely.geometry.polygon import orient

from common import polygons
from meshes import linear

# m between the tree tops inside, between the points of the edge, and from the edge to the shoulder behind it
SPACING, EDGE_STEP, SHOULDER = 9.0, 6.0, 2.8
# the dark evergreens of the shrine forest
GREENS = [linear(c) for c in ((52, 82, 42), (66, 98, 46), (40, 66, 40), (78, 104, 48))]
SHADE, TRUNK = linear((30, 48, 28)), linear((46, 38, 30))


def _noise(points: np.ndarray, scale: float, seed: float) -> np.ndarray:
    """Smooth value noise in 0..1 at (x, z) points."""
    p = np.asarray(points, np.float64) / scale  # in float32 the hash would differ, and the seams would open
    cell = np.floor(p)
    f = p - cell
    f = f * f * (3 - 2 * f)

    def corner(di: int, dj: int) -> np.ndarray:
        return np.mod(np.sin((cell[:, 0] + di) * 127.1 + (cell[:, 1] + dj) * 311.7 + seed * 74.7) * 43758.5453, 1.0)

    near = corner(0, 0) * (1 - f[:, 0]) + corner(1, 0) * f[:, 0]
    far = corner(0, 1) * (1 - f[:, 0]) + corner(1, 1) * f[:, 0]
    return near * (1 - f[:, 1]) + far * f[:, 1]


def _lumps(points: np.ndarray) -> np.ndarray:
    """0..1: how high the tree tops stand."""
    return _noise(points, 13.0, 10) * 0.6 + _noise(points, 5.0, 11) * 0.4


def _ragged(points: np.ndarray) -> np.ndarray:
    """Edge points moved by up to a metre, the same wherever the same point is used."""
    return points + np.column_stack((_noise(points, 3.0, 1), _noise(points, 3.0, 2))) * 1.8 - 0.9


def _leaves(points: np.ndarray, heights: np.ndarray) -> np.ndarray:
    """A colour for each vertex: clumps of the greens, darker towards the ground."""
    pick = (_noise(points, 11.0, 3) * 2.2 + _noise(points, 4.0, 4) * 1.8).astype(int) % len(GREENS)
    return np.array(GREENS)[pick] * np.clip(0.35 + heights / 16.0, 0.5, 1.1)[:, None]


def _triangulated(wood) -> tuple[np.ndarray, np.ndarray]:
    """(points, triangles) of the polygon `wood`, with a row of points along its edge, a second behind it and a
    jittered grid further in."""
    loops = [np.asarray(ring.coords)[:-1] for ring in (wood.exterior, *wood.interiors)]
    for part in polygons(wood.buffer(-SHOULDER, quad_segs=2), 4.0):
        part = shapely.segmentize(part, EDGE_STEP)
        loops += [np.asarray(ring.coords)[:-1] for ring in (part.exterior, *part.interiors)]
    edges, count = [], 0
    for loop in loops:
        edges += [(count + i, count + (i + 1) % len(loop)) for i in range(len(loop))]
        count += len(loop)
    x0, z0, x1, z1 = wood.bounds
    grid = np.stack(np.meshgrid(np.arange(x0, x1, SPACING), np.arange(z0, z1, SPACING)), -1).reshape(-1, 2)
    grid = grid + np.column_stack((_noise(grid, 1.0, 8), _noise(grid, 1.0, 9))) * 4.0 - 2.0
    core = wood.buffer(-2 * SHOULDER)
    grid = grid[shapely.contains_xy(core, grid[:, 0], grid[:, 1])]
    found = delaunay_2d_cdt([Vector(p) for p in np.concatenate([*loops, grid])], edges, [], 0, 1e-3)
    points, triangles = np.array(found[0]), np.array(found[2])
    middles = points[triangles].mean(axis=1)
    return points, triangles[shapely.contains_xy(wood, middles[:, 0], middles[:, 1])]


def _triangle(mesh, corners, colors) -> None:
    mesh.pos.extend(tuple(float(v) for v in p) for p in corners)
    mesh.sizes.append(3)
    mesh.col.extend(tuple(c) for c in colors)


def build(mesh_at, rings: list) -> None:
    """One polygon of canopy, as [exterior, *holes]; `mesh_at(x, z)` is the mesh for what has its middle there."""
    wood = orient(shapely.Polygon(rings[0], rings[1:]), sign=-1.0)  # the exterior counter-clockwise from above
    wood = shapely.segmentize(wood, EDGE_STEP)
    points, triangles = _triangulated(wood)
    depth = shapely.distance(wood.boundary, shapely.points(points))
    edge, behind = depth < 0.05, depth < SHOULDER + 0.5
    heights = np.where(edge, 5.5 + 3.2 * _lumps(points),
                       np.where(behind, 9.5 + 3.5 * _lumps(points), 11.5 + 4.8 * _lumps(points)))
    placed = np.where(behind[:, None], _ragged(points), points)
    colors = _leaves(points, heights)
    for tri in triangles:
        a, b, c = placed[tri]
        if (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0:  # face up
            tri = tri[[0, 2, 1]]
        middle = placed[tri].mean(axis=0)
        _triangle(mesh_at(*middle), [(placed[i][0], heights[i], placed[i][1]) for i in tri], colors[tri])
    for ring in (wood.exterior, *wood.interiors):
        _front(mesh_at, np.asarray(ring.coords)[:-1])


def _front(mesh_at, loop: np.ndarray) -> None:
    """Below one edge of the canopy: the foliage drawn back under its widest part, then the dark of the undergrowth
    with a trunk in front of it now and then."""
    along = np.roll(loop, -1, axis=0) - loop
    along /= np.maximum(np.linalg.norm(along, axis=1), 1e-6)[:, None]
    inward = np.column_stack((along[:, 1], -along[:, 0]))
    inward = inward + np.roll(inward, 1, axis=0)
    inward /= np.maximum(np.linalg.norm(inward, axis=1), 1e-6)[:, None]
    edge = _ragged(loop)
    low = edge + inward * (0.6 + 1.0 * _noise(loop, 4.0, 14))[:, None]
    back = edge + inward * (0.8 + 1.6 * _noise(loop, 2.0, 15))[:, None]  # in and out like bushes
    widest, lowest = 5.5 + 3.2 * _lumps(loop), 2.6 + 2.0 * _noise(loop, 5.0, 12)
    upper, under = _leaves(loop, widest), _leaves(loop, lowest)
    shades = 0.4 + 1.6 * _noise(loop, 2.0, 13)
    walked = 0.0
    for i in range(len(loop)):
        j = (i + 1) % len(loop)
        mesh = mesh_at(*(low[i] + low[j]) / 2)
        a, b = (low[i][0], lowest[i], low[i][1]), (low[j][0], lowest[j], low[j][1])
        c, d = (edge[j][0], widest[j], edge[j][1]), (edge[i][0], widest[i], edge[i][1])
        _triangle(mesh, [a, b, c], [under[i], under[j], upper[j]])
        _triangle(mesh, [a, c, d], [under[i], upper[j], upper[i]])
        foot, head = tuple(np.array(SHADE) * shades[i] * 0.6), tuple(np.array(SHADE) * shades[i] * 1.6)
        a, b = (back[i][0], 0.0, back[i][1]), (back[j][0], 0.0, back[j][1])
        c, d = (back[j][0], lowest[j] + 1.6, back[j][1]), (back[i][0], lowest[i] + 1.6, back[i][1])
        _triangle(mesh, [a, b, c], [foot, foot, head])
        _triangle(mesh, [a, c, d], [foot, head, head])
        walked += float(np.linalg.norm(back[j] - back[i]))
        if walked > 12.0:
            walked = 0.0
            x, z = back[i] - inward[i] * 0.4
            bark = tuple(np.array(TRUNK) * np.clip(shades[i], 0.7, 1.3))
            mesh.tube((x, 0.0, z), (x, widest[i] - 0.5, z), 0.3, 0.18, 3, bark, caps=False)
