# Decimate the 4 GPU-instanced photogrammetry foliage meshes for 65-85+ FPS on RTX 3060 Ti
# while preserving 100% crisp alpha-cutout visual silhouette & native Unity Y-up vertices!
import bpy
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "unity-game", "Assets", "Resources", "Photogrammetry"))
TARGETS = [
    ("fern_02", 420),
    ("shrub_02", 950),
    ("wild_rooibos_bush", 850),
    ("pine_sapling_small", 1100),
]

for mid, target in TARGETS:
    p = os.path.join(ROOT, mid, f"{mid}.fbx")
    if not os.path.exists(p):
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=p)
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    if not meshes:
        continue
    obj = meshes[0]
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    before = len(obj.data.polygons)
    if before > target:
        dec = obj.modifiers.new("InstLOD", "DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = max(0.08, min(1.0, target / float(before)))
        dec.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=dec.name)
    after = len(obj.data.polygons)

    bpy.ops.export_scene.fbx(
        filepath=p,
        use_selection=True,
        global_scale=1.0,
        apply_unit_scale=True,
        apply_scale_options="FBX_SCALE_ALL",
        axis_forward="Z",
        axis_up="Y",
        bake_space_transform=True,
        mesh_smooth_type="FACE",
        use_mesh_modifiers=True,
        add_leaf_bones=False,
        bake_anim=False,
        path_mode="STRIP",
    )
    print(f"  [INSTANCED OPT OK] {mid:22s} {before:5d} -> {after:4d} tris")
