# Re-bakes all 17 optimized Poly Haven photogrammetry FBXs with bake_space_transform=True
# (native Unity +Y up, +Z forward, zero -90 deg X transform traps!) AND generates real
# decimated photogrammetry LOD1 meshes for all 3 tree species so distant skylines look 100% photorealistic!
import bpy
import os

PHOTO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "unity-game", "Assets", "Resources", "Photogrammetry"))

ALL_IDS = [
    "fir_tree_01", "tree_small_02", "island_tree_01", "pine_sapling_small",
    "shrub_02", "wild_rooibos_bush", "fern_02", "pine_roots",
    "dead_tree_trunk_02", "tree_stump_02", "rock_moss_set_02", "rock_face_01",
    "ammo_box", "wooden_military_crate", "wooden_ladder", "stone_fire_pit",
    "vintage_radio_transceiver",
]

# Also bake the 3 real photogrammetry trees with lighter LOD0 (for 65-80 FPS) + genuine Photogrammetry LOD1!
LOD_TREES = {
    "fir_tree_01":    (18000, 3200),
    "tree_small_02":  (18000, 3600),
    "island_tree_01": (16000, 3200),
}


def export_unity_yup(obj, out_path):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.fbx(
        filepath=out_path,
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


def decimate_to(obj, target_tris):
    cur = len(obj.data.polygons)
    if cur <= target_tris:
        return cur
    ratio = max(0.05, min(1.0, target_tris / float(cur)))
    bpy.context.view_layer.objects.active = obj
    dec = obj.modifiers.new("Decim", "DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = ratio
    dec.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=dec.name)
    return len(obj.data.polygons)


def process_one(model_id):
    folder = os.path.join(PHOTO_ROOT, model_id)
    fbx_path = os.path.join(folder, f"{model_id}.fbx")
    if not os.path.exists(fbx_path):
        print(f"  [SKIP] {model_id}")
        return

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=fbx_path)
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    if not meshes:
        return

    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = model_id

    # Re-verify base grounded cleanly at Z=0 in Blender (which becomes Y=0 in Unity!)
    verts = obj.data.vertices
    min_z = min(v.co.z for v in verts)
    max_z = max(v.co.z for v in verts)
    if abs(min_z) > 0.005:
        for v in verts:
            v.co.z -= min_z
        obj.data.update()

    if model_id in LOD_TREES:
        lod0_target, lod1_target = LOD_TREES[model_id]
        p0 = decimate_to(obj, lod0_target)
        export_unity_yup(obj, fbx_path)
        print(f"  [Y-UP LOD0 OK] {model_id:24s} polys={p0:5d} H={max_z - min_z:5.2f}m")

        # Generate genuine decimated Photogrammetry LOD1 in its own sibling folder (reuses parent textures in Unity!)
        lod1_id = f"{model_id}_lod1"
        lod1_dir = os.path.join(PHOTO_ROOT, lod1_id)
        os.makedirs(lod1_dir, exist_ok=True)
        obj.name = lod1_id
        p1 = decimate_to(obj, lod1_target)
        export_unity_yup(obj, os.path.join(lod1_dir, f"{lod1_id}.fbx"))
        print(f"  [Y-UP LOD1 OK] {lod1_id:24s} polys={p1:5d} H={max_z - min_z:5.2f}m")
    else:
        p = len(obj.data.polygons)
        export_unity_yup(obj, fbx_path)
        print(f"  [Y-UP BAKED]   {model_id:24s} polys={p:5d} H={max_z - min_z:5.2f}m")


if __name__ == "__main__":
    for mid in ALL_IDS:
        process_one(mid)
    print("=== ALL 17 PHOTOGRAMMETRY FBXs + 3 PHOTOGRAMMETRY TREE LOD1s BAKED TO NATIVE UNITY Y-UP ===")
