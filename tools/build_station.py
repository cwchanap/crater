"""Blender (bpy) step: data/work/station_mesh.json -> data/work/station.glb, one mesh per material and 100 m tile."""
import json
import math
import sys

import bpy
import bmesh  # part of bpy, so it has to come after it
import numpy as np

from area import BOUNDS, WORK
from meshes import material, reset_scene

TILE = 100.0
# colours only matter to viewers of the file: the game brings its own materials
COLOURS = {"station_floor": (150, 148, 140), "station_steps": (120, 118, 112), "station_ceiling": (222, 222, 218),
           "station_wall": (188, 184, 174), "station_pillar": (170, 174, 180), "station_shopfront": (150, 176, 190),
           "station_shutter": (112, 116, 122), "stairwell": (157, 154, 146)}


def mesh_object(name: str, faces: list, colours: list | None, mat) -> None:
    """One object from polygons of (x, y, z) game points; coplanar neighbours are merged, then all is triangulated."""
    points = [p for face in faces for p in face]
    co = [(x, -z, y) for x, y, z in points]
    ends = np.cumsum([len(face) for face in faces])
    me = bpy.data.meshes.new(name)
    me.from_pydata(co, [], [range(end - len(face), end) for face, end in zip(faces, ends)])
    if colours:
        attr = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
        attr.data.foreach_set("color", np.array([(*c, 1.0) for c, f in zip(colours, faces) for _ in f],
                                                np.float32).ravel())
        me.color_attributes.active_color = attr
    work = bmesh.new()
    work.from_mesh(me)
    if not colours:
        bmesh.ops.remove_doubles(work, verts=work.verts, dist=0.004)
        bmesh.ops.dissolve_limit(work, angle_limit=math.radians(0.3), verts=work.verts, edges=work.edges,
                                 delimit={"NORMAL"})
    bmesh.ops.triangulate(work, faces=work.faces)
    work.to_mesh(me)
    work.free()
    me.materials.append(mat)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, me))


def main() -> None:
    reset_scene()
    data = json.loads((WORK / "station_mesh.json").read_text())
    for kind, faces in data.items():
        name = kind if kind == "stairwell" else f"station_{kind}"
        colours = None
        if kind == "gate":
            faces, colours = [f for f, _ in faces], [c for _, c in faces]
            mat = material(name, vertex_colored=True)
        else:
            mat = material(name, COLOURS[name])
        tiles: dict = {}
        for i, face in enumerate(faces):
            x, z = sum(p[0] for p in face) / len(face), sum(p[2] for p in face) / len(face)
            tiles.setdefault((int((x - BOUNDS[0]) // TILE), int((z - BOUNDS[1]) // TILE)), []).append(i)
        for (i, j), members in sorted(tiles.items()):
            mesh_object(f"{name}_{i}_{j}", [faces[k] for k in members],
                        [colours[k] for k in members] if colours else None, mat)
    total = sum(len(o.data.polygons) for o in bpy.context.scene.collection.objects)
    bpy.ops.export_scene.gltf(
        filepath=str(WORK / "station.glb"), export_format="GLB", export_yup=True, export_texcoords=False,
        export_normals=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=True, export_materials="EXPORT", export_animations=False,
        export_extras=False, export_cameras=False, export_lights=False, export_skins=False, export_morph=False,
        export_attributes=False,
    )
    print(f"[build] station.glb: {len(bpy.context.scene.collection.objects)} meshes, {total} triangles")


if __name__ == "__main__":
    main()
    sys.stdout.flush()
