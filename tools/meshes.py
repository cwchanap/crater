"""Mesh building on top of bpy's data API, in game coordinates (x east, y up, z south).

Blender is z-up, so positions are stored as (x, -z, y); the glTF exporter turns them back. The exporter also writes
v' = 1 - v for every UV layer, so V is stored pre-flipped and the file carries exactly the values passed in here.
"""
import math
from pathlib import Path

import bpy
import bmesh  # part of bpy, so it has to come after it
import mapbox_earcut as earcut
import numpy as np


def reset_scene() -> None:
    """Start from an empty Blender file."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


def linear(rgb) -> tuple[float, float, float]:
    """sRGB 0-255 colour to the linear values glTF vertex colours use."""
    c = np.asarray(rgb, dtype=float) / 255.0
    return tuple(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


def material(name: str, rgb=None, vertex_colored: bool = False, emissive=None, roughness: float = 0.9):
    """A plain material, created once per name. Colours are sRGB 0-255."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    if rgb is not None:
        bsdf.inputs["Base Color"].default_value = (*linear(rgb), 1.0)
    if vertex_colored:
        attr = tree.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    if emissive is not None:
        bsdf.inputs["Emission Color"].default_value = (*linear(emissive), 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    return mat


class Mesh:
    """Accumulates flat-shaded polygons with optional UVs and colours, then turns them into one object."""

    def __init__(self, uvs: bool = False, colors: bool = False):
        self.has_uvs = uvs
        self.has_colors = colors
        self.pos: list = []
        self.sizes: list[int] = []
        self.uv0: list = []
        self.uv1: list = []
        self.col: list = []

    def face(self, pts, color=None, uv0=None, uv1=None) -> None:
        """One polygon, counter-clockwise seen from its front. `color` is linear RGB."""
        n = len(pts)
        self.pos.extend(pts)
        self.sizes.append(n)
        if self.has_uvs:
            self.uv0.extend(uv0 if uv0 is not None else [(0.0, p[1]) for p in pts])
            self.uv1.extend(uv1 if uv1 is not None else [(0.0, 0.0)] * n)
        if self.has_colors:
            self.col.extend([color or (0.5, 0.5, 0.5)] * n)

    def flat(self, rings, y: float, color=None, uv1=None, down: bool = False, u: float = 0.0) -> None:
        """Triangulated horizontal polygon from [exterior, *holes] rings of (x, z) points. `u` is the uv0.x of all of it."""
        pts = np.concatenate([np.asarray(r, dtype=np.float64) for r in rings])
        ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
        tris = earcut.triangulate_float64(pts, ends).reshape(-1, 3)
        for tri in tris:
            a, b, c = pts[tri]
            # counter-clockwise from above means negative signed area in (x, z)
            area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if abs(area) < 1e-6:
                continue
            if (area > 0) != down:
                b, c = c, b
            corners = [(p[0], y, p[1]) for p in (a, b, c)]
            self.face(corners, color, [(u, y)] * 3 if self.has_uvs else None, [uv1] * 3 if uv1 else None)

    def wall(self, p0, p1, y0: float, y1: float, color=None, u0: float = 0.0, uv1=None) -> float:
        """Vertical quad from p0 to p1 facing outwards of a ring that is counter-clockwise from above.

        Returns the running wall distance for the next quad."""
        u1 = u0 + float(np.hypot(p1[0] - p0[0], p1[1] - p0[1]))
        pts = [(p0[0], y0, p0[1]), (p1[0], y0, p1[1]), (p1[0], y1, p1[1]), (p0[0], y1, p0[1])]
        self.face(pts, color, [(u0, y0), (u1, y0), (u1, y1), (u0, y1)], [uv1] * 4 if uv1 else None)
        return u1

    def box(self, center, size, color=None, yaw: float = 0.0, uv1=None, bottom: bool = False) -> None:
        """Box with its base centre at `center` (x, y, z), `size` = (width x, height, depth z), turned by `yaw`."""
        cx, cy, cz = center
        w, h, d = size
        c, s = np.cos(yaw), np.sin(yaw)
        ring = [(cx + c * x + s * z, cz - s * x + c * z)
                for x, z in ((-w / 2, -d / 2), (-w / 2, d / 2), (w / 2, d / 2), (w / 2, -d / 2))]
        self.prism(ring, cy, cy + h, color, uv1=uv1, bottom=bottom)

    def prism(self, ring, y0: float, y1: float, color=None, uv1=None, bottom: bool = False) -> None:
        """Extruded ring (counter-clockwise from above) with a top cap."""
        u = 0.0
        for i, p0 in enumerate(ring):
            u = self.wall(p0, ring[(i + 1) % len(ring)], y0, y1, color, u, uv1)
        self.flat([ring], y1, color, uv1)
        if bottom:
            self.flat([ring], y0, color, uv1, down=True)

    def tube(self, a, b, r0: float, r1: float, sides: int = 6, color=None, uv1=None, caps: bool = True) -> None:
        """Tapered cylinder between two points."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        axis = (b - a) / np.linalg.norm(b - a)
        helper = np.array((1.0, 0.0, 0.0) if abs(axis[0]) < 0.9 else (0.0, 0.0, 1.0))
        e1 = np.cross(helper, axis)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(axis, e1)
        angles = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        ring = [np.cos(t) * e1 + np.sin(t) * e2 for t in angles]
        lo = [tuple(a + r0 * d) for d in ring]
        hi = [tuple(b + r1 * d) for d in ring]
        for i in range(sides):
            j = (i + 1) % sides
            self.face([lo[i], lo[j], hi[j], hi[i]], color, uv1=[uv1] * 4 if uv1 else None)
        if caps:
            if r1 > 0:
                self.face(hi, color, uv1=[uv1] * sides if uv1 else None)
            if r0 > 0:
                self.face(lo[::-1], color, uv1=[uv1] * sides if uv1 else None)

    @property
    def empty(self) -> bool:
        return not self.sizes

    @property
    def top(self) -> float:
        """The height of its highest corner."""
        return max((p[1] for p in self.pos), default=0.0)

    def add(self, other: "Mesh") -> None:
        """Everything of `other`, which has the same layers."""
        self.pos += other.pos
        self.sizes += other.sizes
        self.uv0 += other.uv0
        self.uv1 += other.uv1
        self.col += other.col

    def object(self, name: str, mat, location=(0.0, 0.0, 0.0), parent=None, smooth: float | None = None):
        """Create the Blender object. `location` is the node origin in game coordinates.

        `smooth` rounds the shading across edges that bend by less than that many degrees; without it faces are flat."""
        pos = np.asarray(self.pos, dtype=np.float64) - np.asarray(location, dtype=np.float64)
        co = np.column_stack((pos[:, 0], -pos[:, 2], pos[:, 1])).astype(np.float32)
        sizes = np.asarray(self.sizes, dtype=np.int32)
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(co))
        me.vertices.foreach_set("co", co.ravel())
        me.loops.add(len(co))
        me.loops.foreach_set("vertex_index", np.arange(len(co), dtype=np.int32))
        me.polygons.add(len(sizes))
        me.polygons.foreach_set("loop_start", (np.cumsum(sizes) - sizes).astype(np.int32))
        me.update(calc_edges=True)
        me.shade_flat()
        if self.has_uvs:
            for layer_name, data in (("UVMap", self.uv0), ("UVData", self.uv1)):
                if not data:
                    continue
                uv = np.asarray(data, dtype=np.float32).copy()
                uv[:, 1] = 1.0 - uv[:, 1]
                layer = me.uv_layers.new(name=layer_name, do_init=False)
                layer.uv.foreach_set("vector", uv.ravel())
        if self.has_colors:
            rgba = np.ones((len(co), 4), dtype=np.float32)
            rgba[:, :3] = self.col
            attr = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
            attr.data.foreach_set("color", rgba.ravel())
            me.color_attributes.active_color = attr
        if smooth is not None:
            weld = bmesh.new()
            weld.from_mesh(me)
            bmesh.ops.remove_doubles(weld, verts=weld.verts, dist=1e-4)
            weld.to_mesh(me)
            weld.free()
            me.shade_smooth()
            me.set_sharp_from_angle(angle=math.radians(smooth))
        me.materials.append(mat)
        obj = bpy.data.objects.new(name, me)
        x, y, z = location
        obj.location = (x, -z, y)
        if parent is not None:
            obj.parent = parent
        bpy.context.scene.collection.objects.link(obj)
        return obj


def export_glb(path: Path, normals: bool = True) -> None:
    """Export every object in the scene to one GLB."""
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", export_yup=True, export_texcoords=True, export_normals=normals,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
        export_materials="EXPORT", export_animations=False, export_extras=False, export_cameras=False,
        export_lights=False, export_skins=False, export_morph=False, export_attributes=False,
    )
