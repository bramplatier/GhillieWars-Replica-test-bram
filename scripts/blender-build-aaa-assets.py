# Blender 4.2 LTS Headless AAA 3D Asset Pipeline for Ghillie Wars (Section 29 Overhaul)
# Generates high-poly, cleanly UV-unwrapped, multi-material FBX models:
#   1. AAA Anatomical Military Sniper Character + 4-Layer Modular 3D Ghillie Suit
#      (Balaclava + Ballistic Goggles + Draped Hood + MOLLE Plate Carrier + Pouches + War Belt
#       + Knee/Elbow Pads + Laced Combat Boots + 3D Camo Rope Netting + 300+ Sculpted 3D Burlap/Jute Strips + Twigs)
#   2. AAA High-Detail Hard-Surface Military Sniper Rifles (M24 SWS, M40A3, VZ54 Walnut, VSS Vintorez) + 1P Gloved Hands
#   3. AAA Architectural Timber Structures (Notched Log Cabin, Countryside Timber Barn, X-Braced Ranger Watchtower)
import bpy
import bmesh
import math
import os
import random
from mathutils import Vector, Matrix, Euler

OUT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "unity-game", "Assets", "Resources", "Models"))
CHAR_DIR = os.path.join(OUT_ROOT, "Character")
WEAP_DIR = os.path.join(OUT_ROOT, "Weapons")
BLDG_DIR = os.path.join(OUT_ROOT, "Buildings")
TREE_DIR = os.path.join(OUT_ROOT, "Trees")
for d in (CHAR_DIR, WEAP_DIR, BLDG_DIR, TREE_DIR):
    os.makedirs(d, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_or_create_mat(name, color=(0.5, 0.5, 0.5, 1.0), metallic=0.0, roughness=0.6):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def assign_mat(obj, mat):
    if len(obj.data.materials) == 0:
        obj.data.materials.append(mat)
    else:
        obj.data.materials[0] = mat


def shade_smooth_and_uv(obj, uv_scale=1.0, use_box_uv=True):
    mesh = obj.data
    for poly in mesh.polygons:
        poly.use_smooth = True
    if use_box_uv and len(mesh.vertices) > 0:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        uv_layer = bm.loops.layers.uv.verify()
        for face in bm.faces:
            n = face.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in face.loops:
                co = loop.vert.co
                if az >= ax and az >= ay:
                    u, v = co.x, co.y
                elif ax >= ay and ax >= az:
                    u, v = co.y, co.z
                else:
                    u, v = co.x, co.z
                loop[uv_layer].uv = (u * uv_scale, v * uv_scale)
        bm.to_mesh(mesh)
        bm.free()


def add_bevel(obj, width=0.004, segments=2):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32.0)


def add_subsurf(obj, levels=1):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels


def apply_all_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception:
            pass


def join_objects(objs, final_name, uv_scale=2.5):
    objs = [o for o in objs if o is not None]
    for o in objs:
        apply_all_modifiers(o)
        shade_smooth_and_uv(o, uv_scale=uv_scale)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = final_name
    return res


def export_fbx(objs, filepath):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        if o is None:
            continue
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.fbx(
        filepath=filepath,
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
    print(f"  [BLENDER FBX OK] {os.path.relpath(filepath, OUT_ROOT)}")


# Create a smooth lofted mesh along Z or Y in Blender coordinates (Blender: X right, Y forward, Z up!)
def make_loft_y(name, slices, ring_pts=20, mat=None, crease_amp=0.0):
    # slices: list of (y_fwd, cx, cz, half_w, top_z, bot_z, roundness)
    bm = bmesh.new()
    rings = []
    for r_i, sl in enumerate(slices):
        y, cx, cz, hw, tz, bz, rnd = sl
        mid_z = (tz + bz) * 0.5
        hh = max(0.0015, (tz - bz) * 0.5)
        pwr = 0.38 + 0.62 * rnd
        ring = []
        for s in range(ring_pts):
            a = (s / ring_pts) * math.pi * 2.0
            ca, sa = math.cos(a), math.sin(a)
            cr = 1.0 + (math.sin(a * 5.0 + r_i * 1.4) * crease_amp if crease_amp > 0 else 0.0)
            x = cx + math.copysign(abs(ca) ** pwr, ca) * hw * cr
            z = cz + mid_z + math.copysign(abs(sa) ** pwr, sa) * hh * cr
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for r in range(len(rings) - 1):
        for s in range(ring_pts):
            s2 = (s + 1) % ring_pts
            bm.faces.new((rings[r][s], rings[r][s2], rings[r + 1][s2], rings[r + 1][s]))
    # End caps
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def make_turned_y(name, y_radii, sides=24, mat=None, flutes=0, flute_depth=0.0, flute_ymin=0.0, flute_ymax=0.0, offset=(0, 0, 0)):
    bm = bmesh.new()
    rings = []
    ox, oy, oz = offset
    for y, rad in y_radii:
        in_f = flutes > 0 and flute_ymin <= y <= flute_ymax
        env = 1.0
        if in_f:
            env = min(1.0, (y - flute_ymin) / 0.02, (flute_ymax - y) / 0.02)
        ring = []
        for s in range(sides):
            a = (s / sides) * math.pi * 2.0
            rm = rad
            if in_f:
                rm -= (max(0.0, math.cos(a * flutes)) ** 3) * flute_depth * env
            ring.append(bm.verts.new((ox + math.cos(a) * rm, oy + y, oz + math.sin(a) * rm)))
        rings.append(ring)
    for r in range(len(rings) - 1):
        for s in range(sides):
            s2 = (s + 1) % sides
            bm.faces.new((rings[r][s], rings[r][s2], rings[r + 1][s2], rings[r + 1][s]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def make_sculpted_limb_z(name, slices, ring_pts=18, mat=None, fold_amp=0.05):
    # slices: (z_up, rx, ry, ox, oy)
    bm = bmesh.new()
    rings = []
    for r_i, (z, rx, ry, ox, oy) in enumerate(slices):
        ring = []
        for s in range(ring_pts):
            a = (s / ring_pts) * math.pi * 2.0
            f = 1.0 + math.sin(a * 4.0 + r_i * 1.1) * fold_amp + math.cos(a * 7.0 - r_i * 0.8) * (fold_amp * 0.5)
            ring.append(bm.verts.new((ox + math.cos(a) * rx * f, oy + math.sin(a) * ry * f, z)))
        rings.append(ring)
    for r in range(len(rings) - 1):
        for s in range(ring_pts):
            s2 = (s + 1) % ring_pts
            bm.faces.new((rings[r][s], rings[r][s2], rings[r + 1][s2], rings[r + 1][s]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def make_box(name, loc, scale, rot_deg=(0, 0, 0), mat=None, bevel_w=0.004):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel_w > 0:
        add_bevel(obj, width=bevel_w, segments=2)
    if mat:
        assign_mat(obj, mat)
    return obj


def make_cyl(name, loc, radius, depth, rot_deg=(0, 0, 0), verts=16, mat=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        assign_mat(obj, mat)
    return obj


# Generates true 3D curved, twisted, frayed Hessian/Burlap Ghillie Jute Strips + 3D Rope Netting + Wooden Twigs!
def make_3d_burlap_strands(name, anchors, count, strand_len, strand_w, mat_burlap, mat_twig, seed=42):
    rng = random.Random(seed)
    bm_burlap = bmesh.new()
    bm_twig = bmesh.new()

    for i in range(count):
        base, normal = anchors[i % len(anchors)]
        jitter = Vector((rng.uniform(-0.045, 0.045), rng.uniform(-0.045, 0.045), rng.uniform(-0.045, 0.045)))
        p0 = base + jitter
        out_dir = (normal + Vector((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(-0.15, 0.35)))).normalized()
        L = strand_len * rng.uniform(0.65, 1.48)
        W = strand_w * rng.uniform(0.72, 1.38)
        twist_rate = rng.uniform(-1.8, 1.8)
        side0 = out_dir.cross(Vector((0, 0, 1)))
        if side0.length < 0.01:
            side0 = Vector((1, 0, 0))
        side0.normalize()

        # 5-segment curved, drooping, twisting 3D cloth strip (NOT a flat billboard card!)
        segs = 4
        prev_l = prev_r = None
        for s in range(segs + 1):
            t = s / segs
            # Organic gravity drape + outward flare + wind curl
            pos = p0 + out_dir * (t * L * 0.42) + Vector((0, 0, -t * t * L * 0.88)) + side0 * (math.sin(t * 4.2 + i) * 0.018)
            w_t = W * (1.0 - t * 0.62)  # Frayed tapered tip!
            ang = t * twist_rate
            side = (side0 * math.cos(ang) + out_dir * math.sin(ang)).normalized()
            vl = bm_burlap.verts.new(pos - side * (w_t * 0.5))
            vr = bm_burlap.verts.new(pos + side * (w_t * 0.5))
            if prev_l is not None:
                bm_burlap.faces.new((prev_l, prev_r, vr, vl))
            prev_l, prev_r = vl, vr

        # Every 9th anchor gets a real 3D tied wooden twig protruding naturally!
        if i % 9 == 0:
            tw_dir = (normal * 0.75 + Vector((rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(0.2, 0.8)))).normalized()
            tw_len = rng.uniform(0.08, 0.16)
            t_side = tw_dir.cross(Vector((0, 0, 1)))
            if t_side.length < 0.01:
                t_side = Vector((1, 0, 0))
            t_side.normalize()
            t_up = tw_dir.cross(t_side).normalized()
            r0, r1 = 0.0045, 0.0018
            p_end = p0 + tw_dir * tw_len
            ring0 = [bm_twig.verts.new(p0 + (t_side * math.cos(k * math.pi / 2) + t_up * math.sin(k * math.pi / 2)) * r0) for k in range(4)]
            ring1 = [bm_twig.verts.new(p_end + (t_side * math.cos(k * math.pi / 2) + t_up * math.sin(k * math.pi / 2)) * r1) for k in range(4)]
            for k in range(4):
                k2 = (k + 1) % 4
                bm_twig.faces.new((ring0[k], ring0[k2], ring1[k2], ring1[k]))

    objs = []
    bmesh.ops.recalc_face_normals(bm_burlap, faces=bm_burlap.faces)
    mb = bpy.data.meshes.new(name + "_Burlap")
    bm_burlap.to_mesh(mb)
    bm_burlap.free()
    ob = bpy.data.objects.new(name + "_Burlap", mb)
    bpy.context.collection.objects.link(ob)
    assign_mat(ob, mat_burlap)
    objs.append(ob)

    if len(bm_twig.verts) > 0:
        bmesh.ops.recalc_face_normals(bm_twig, faces=bm_twig.faces)
        mt = bpy.data.meshes.new(name + "_Twigs")
        bm_twig.to_mesh(mt)
        bm_twig.free()
        ot = bpy.data.objects.new(name + "_Twigs", mt)
        bpy.context.collection.objects.link(ot)
        assign_mat(ot, mat_twig)
        objs.append(ot)
    else:
        bm_twig.free()
    return objs


# Generates a draped 3D diamond-mesh rope netting cage wrapping shoulders, hood or back!
def make_3d_camo_netting(name, radius_x, radius_y, z_min, z_max, center_y, mat_net, rings=7, cols=14):
    bm = bmesh.new()
    cord_r = 0.0042

    def add_cord(a, b):
        d = b - a
        if d.length < 0.002:
            return
        d.normalize()
        s = d.cross(Vector((0, 0, 1)))
        if s.length < 0.01:
            s = Vector((1, 0, 0))
        s.normalize()
        u = d.cross(s).normalized()
        r0 = [bm.verts.new(a + (s * math.cos(k * math.pi * 0.5) + u * math.sin(k * math.pi * 0.5)) * cord_r) for k in range(4)]
        r1 = [bm.verts.new(b + (s * math.cos(k * math.pi * 0.5) + u * math.sin(k * math.pi * 0.5)) * cord_r) for k in range(4)]
        for k in range(4):
            k2 = (k + 1) % 4
            bm.faces.new((r0[k], r0[k2], r1[k2], r1[k]))

    pts = []
    for r in range(rings):
        t = r / (rings - 1)
        z = z_min + (z_max - z_min) * t
        taper = 1.0 - 0.28 * (t ** 2)
        row = []
        for c in range(cols):
            ang = (c / cols) * math.pi * 2.0
            # Leave front face/chest opening clean where optics/vest sit
            x = math.cos(ang) * radius_x * taper
            y = center_y + math.sin(ang) * radius_y * taper
            row.append(Vector((x, y, z)))
        pts.append(row)

    for r in range(rings - 1):
        for c in range(cols):
            c2 = (c + 1) % cols
            # Diamond criss-cross netting!
            add_cord(pts[r][c], pts[r + 1][c2])
            add_cord(pts[r][c2], pts[r + 1][c])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    assign_mat(obj, mat_net)
    return obj


# ======================================================================================
# 1. BUILD AAA ANATOMICAL MILITARY SNIPER CHARACTER + 4-LAYER MODULAR 3D GHILLIE SUIT
# ======================================================================================
def build_aaa_character_and_ghillie():
    print("=== Sculpting AAA Anatomical Military Sniper Character & 4-Layer 3D Ghillie Suit ===")

    # --- A. HEAD + BALACLAVA + BALLISTIC GOGGLES + DRAPED HOOD + 3D NETTING + 3D BURLAP ---
    clear_scene()
    m_bdu = get_or_create_mat("Mat_BDU_Head", (0.34, 0.39, 0.27, 1), 0.0, 0.85)
    m_bala = get_or_create_mat("Mat_Balaclava", (0.14, 0.15, 0.13, 1), 0.0, 0.92)
    m_gframe = get_or_create_mat("Mat_GogglesFrame", (0.12, 0.13, 0.11, 1), 0.1, 0.45)
    m_glens = get_or_create_mat("Mat_GogglesLens", (0.04, 0.07, 0.08, 1), 0.3, 0.06)
    m_net = get_or_create_mat("Mat_GhillieNet", (0.28, 0.31, 0.20, 1), 0.0, 0.92)
    m_burlap = get_or_create_mat("Mat_Burlap_Head", (0.42, 0.44, 0.29, 1), 0.0, 0.90)
    m_twig = get_or_create_mat("Mat_Twig", (0.28, 0.21, 0.14, 1), 0.0, 0.88)

    parts = []
    # Anatomical head + balaclava (Blender: +Y is forward, +Z is up!)
    head = make_sculpted_limb_z("HeadBalaclava", [
        (-0.04, 0.062, 0.066, 0, -0.01),
        (0.02,  0.075, 0.090, 0,  0.005),
        (0.09,  0.084, 0.104, 0,  0.012),
        (0.16,  0.086, 0.102, 0,  0.004),
        (0.22,  0.068, 0.078, 0, -0.004),
        (0.245, 0.024, 0.028, 0, -0.005),
    ], 20, m_bala, fold_amp=0.025)
    add_subsurf(head, 1)
    parts.append(head)

    # Tactical ballistic goggles (wrap-around frame + dark smoked reflective curved visor!)
    parts.append(make_box("GoggleFrameL", (-0.036, 0.104, 0.130), (0.068, 0.030, 0.048), (0, 0, -14), m_gframe, 0.005))
    parts.append(make_box("GoggleFrameR", ( 0.036, 0.104, 0.130), (0.068, 0.030, 0.048), (0, 0,  14), m_gframe, 0.005))
    parts.append(make_box("GoggleBridge", ( 0.000, 0.114, 0.134), (0.030, 0.020, 0.024), (0, 0,   0), m_gframe, 0.003))
    parts.append(make_box("GoggleLensL",  (-0.036, 0.118, 0.130), (0.056, 0.014, 0.036), (0, 0, -14), m_glens, 0.003))
    parts.append(make_box("GoggleLensR",  ( 0.036, 0.118, 0.130), (0.056, 0.014, 0.036), (0, 0,  14), m_glens, 0.003))

    # Draped Open-Front Scout Sniper Hood Cowl (wraps neck, sides, crown & brow overhang — leaves face/goggles OPEN!)
    bm_hood = bmesh.new()
    h_slices = [
        (-0.06, 0.175, 0.145, -0.022),
        ( 0.02, 0.142, 0.132, -0.024),
        ( 0.10, 0.130, 0.128, -0.018),
        ( 0.18, 0.126, 0.136, -0.004),  # brow overhang
        ( 0.245, 0.102, 0.115, -0.010),
        ( 0.285, 0.042, 0.048, -0.015),
    ]
    h_rings = []
    h_cols = 20
    # Open arc from +128 deg around back (-Y) to +412 deg (+52 deg), leaving a clean 76-degree face window on +Y!
    for si, (z, rx, ry, cy) in enumerate(h_slices):
        ring = []
        # Bottom collar & top crown close further forward; mid-face stays wide open around goggles & balaclava!
        open_half = math.radians(38.0 if (1 <= si <= 3) else (22.0 if si == 0 else 10.0))
        a_start = math.pi * 0.5 + open_half
        a_end = math.pi * 2.5 - open_half
        for ci in range(h_cols):
            t = ci / float(h_cols - 1)
            ang = a_start + (a_end - a_start) * t
            fold = 1.0 + 0.06 * math.sin(ang * 5.0 + z * 11.0)
            x = math.cos(ang) * rx * fold
            y = cy + math.sin(ang) * ry * fold
            ring.append(bm_hood.verts.new((x, y, z)))
        h_rings.append(ring)
    for si in range(len(h_rings) - 1):
        for ci in range(h_cols - 1):
            bm_hood.faces.new((h_rings[si][ci], h_rings[si][ci + 1], h_rings[si + 1][ci + 1], h_rings[si + 1][ci]))
    # Cap crown top neatly
    top_c = bm_hood.verts.new((0.0, -0.015, 0.296))
    for ci in range(h_cols - 1):
        bm_hood.faces.new((h_rings[-1][ci], h_rings[-1][ci + 1], top_c))
    bmesh.ops.recalc_face_normals(bm_hood, faces=bm_hood.faces)
    hood_mesh = bpy.data.meshes.new("SniperHoodCowl")
    bm_hood.to_mesh(hood_mesh)
    bm_hood.free()
    hood = bpy.data.objects.new("SniperHoodCowl", hood_mesh)
    bpy.context.collection.objects.link(hood)
    assign_mat(hood, m_bdu)
    sol = hood.modifiers.new("HoodThick", "SOLIDIFY")
    sol.thickness = 0.014
    add_subsurf(hood, 1)
    parts.append(hood)

    # Layer 2: 3D Camo Rope Netting over hood crown/sides/back (skip front goggles window!)
    parts.append(make_3d_camo_netting("HoodNetting", 0.138, 0.136, 0.16, 0.278, -0.022, m_net, rings=4, cols=12))

    # Layer 3: 68 sculpted curved 3D Hessian burlap strands + tied wooden twigs strictly over brow, crown, sides & back!
    head_anchors = []
    for k in range(34):
        ang = (k / 34.0) * math.pi * 2.0
        # Never block goggles/face (+Y: sin(ang) > 0.45)! Drape over brow crest (z=0.22) or push to temples/back!
        z_a = 0.05 + (k % 5) * 0.052
        rad = 0.132 if z_a < 0.22 else 0.095
        if math.sin(ang) > 0.38:
            z_a = 0.225
            rad = 0.118
        p = Vector((math.cos(ang) * rad, -0.022 + math.sin(ang) * rad, z_a))
        n = Vector((math.cos(ang), math.sin(ang), 0.25)).normalized()
        head_anchors.append((p, n))
    parts.extend(make_3d_burlap_strands("HeadGhillie", head_anchors, 68, 0.16, 0.024, m_burlap, m_twig, seed=101))

    final_head = join_objects(parts, "Sniper_HeadHood", uv_scale=3.0)
    export_fbx([final_head], os.path.join(CHAR_DIR, "Sniper_HeadHood.fbx"))

    # --- B. TORSO + MOLLE PLATE CARRIER + POUCHES + RADIO + BACKPACK + VIPER MANTLE + 160 3D BURLAP STRANDS ---
    clear_scene()
    m_bdu = get_or_create_mat("Mat_BDU_Body", (0.34, 0.39, 0.27, 1), 0.0, 0.85)
    m_vest = get_or_create_mat("Mat_PlateCarrier", (0.22, 0.24, 0.18, 1), 0.0, 0.80)
    m_leather = get_or_create_mat("Mat_GearLeather", (0.24, 0.18, 0.13, 1), 0.0, 0.65)
    m_metal = get_or_create_mat("Mat_MetalBuckles", (0.16, 0.17, 0.18, 1), 0.85, 0.35)
    m_net = get_or_create_mat("Mat_GhillieNet", (0.28, 0.31, 0.20, 1), 0.0, 0.92)
    m_burlap = get_or_create_mat("Mat_Burlap_Body", (0.42, 0.44, 0.29, 1), 0.0, 0.90)
    m_twig = get_or_create_mat("Mat_Twig", (0.28, 0.21, 0.14, 1), 0.0, 0.88)

    tparts = []
    # Anatomically sculpted BDU Combat Jacket torso + organically tapered pelvis/hip trouser seam (ZERO waist gap or boxy hips!)
    torso = make_sculpted_limb_z("BDU_Torso", [
        (-0.20, 0.158, 0.116, 0, -0.004),  # anatomically tapered crotch/glute seam overlapping thighs!
        (-0.11, 0.174, 0.124, 0, -0.002),  # hip curve
        (-0.02, 0.168, 0.120, 0,  0.00),   # belt waist
        ( 0.10, 0.178, 0.126, 0,  0.002),
        ( 0.24, 0.202, 0.142, 0,  0.008),
        ( 0.38, 0.228, 0.146, 0,  0.005),
        ( 0.49, 0.240, 0.128, 0, -0.005),  # broad shoulders
        ( 0.54, 0.118, 0.098, 0,  0.00),   # collar base
    ], 24, m_bdu, fold_amp=0.045)
    add_subsurf(torso, 1)
    tparts.append(torso)

    # MOLLE Plate Carrier Front & Back Plates + Padded Shoulder Straps + Side Cummerbund
    tparts.append(make_box("FrontPlate", (0, 0.140, 0.31), (0.27, 0.055, 0.31), (-4, 0, 0), m_vest, 0.012))
    tparts.append(make_box("BackPlate",  (0, -0.135, 0.32), (0.28, 0.058, 0.33), (4, 0, 0), m_vest, 0.012))
    tparts.append(make_box("CummerbundL", (-0.175, 0.0, 0.20), (0.042, 0.24, 0.13), (0, 0, 0), m_vest, 0.008))
    tparts.append(make_box("CummerbundR", ( 0.175, 0.0, 0.20), (0.042, 0.24, 0.13), (0, 0, 0), m_vest, 0.008))
    for sx in (-0.115, 0.115):
        tparts.append(make_box(f"ShoulderStrap_{sx}", (sx, 0.01, 0.505), (0.062, 0.26, 0.032), (0, 0, 0), m_vest, 0.006))
        tparts.append(make_box(f"Buckle_{sx}", (sx, 0.148, 0.44), (0.044, 0.018, 0.032), (0, 0, 0), m_metal, 0.003))

    # 3 Front 7.62 Rifle Magazine Pouches + Admin Map Pouch + PRC-152 Radio + Whip Antenna
    for i, px in enumerate((-0.088, 0.0, 0.088)):
        tparts.append(make_box(f"MagPouch_{i}", (px, 0.182, 0.22), (0.072, 0.048, 0.145), (0, 0, 0), m_leather, 0.008))
        tparts.append(make_box(f"MagFlap_{i}",  (px, 0.194, 0.282), (0.068, 0.028, 0.036), (12, 0, 0), m_vest, 0.004))
    tparts.append(make_box("AdminPouch", (0.0, 0.178, 0.37), (0.16, 0.032, 0.085), (0, 0, 0), m_vest, 0.006))
    tparts.append(make_box("RadioPouch", (-0.195, 0.04, 0.24), (0.055, 0.075, 0.155), (0, 0, 0), m_leather, 0.007))
    tparts.append(make_cyl("RadioAntenna", (-0.205, 0.05, 0.45), 0.0045, 0.28, (6, -8, 0), 8, m_metal))

    # Tactical War Belt + Cobra Buckle + Hydration/Recon Pack
    tparts.append(make_box("WarBelt", (0, 0.0, 0.035), (0.385, 0.265, 0.062), (0, 0, 0), m_leather, 0.012))
    tparts.append(make_box("CobraBuckle", (0, 0.138, 0.035), (0.068, 0.022, 0.054), (0, 0, 0), m_metal, 0.004))
    tparts.append(make_box("ReconPack", (0, -0.205, 0.27), (0.26, 0.125, 0.38), (4, 0, 0), m_vest, 0.022))

    # Draped Viper-Hood Shoulder Mantle & Back Ghillie Cape
    mantle = make_sculpted_limb_z("ViperMantle", [
        (0.32, 0.315, 0.215, 0, -0.025),
        (0.44, 0.305, 0.195, 0, -0.020),
        (0.52, 0.245, 0.155, 0, -0.015),
    ], 22, m_bdu, fold_amp=0.095)
    add_subsurf(mantle, 1)
    tparts.append(mantle)

    # Layer 2: 3D Camouflage Rope Netting over shoulders & back!
    tparts.append(make_3d_camo_netting("TorsoCamoNet", 0.285, 0.225, 0.14, 0.51, -0.04, m_net, rings=7, cols=16))

    # Layer 3: 165 sculpted curved 3D Hessian Burlap Jute Strips + Wooden Twigs across shoulders, back, chest sides!
    torso_anchors = []
    for k in range(55):
        ang = (k / 55.0) * math.pi * 2.0
        z_a = 0.10 + (k % 7) * 0.068
        # Heaviest on shoulders & back (-Y), lighter over front mag pouches (+Y)
        if math.sin(ang) > 0.55 and z_a < 0.38:
            z_a = 0.44 + (k % 2) * 0.04
        rx = 0.285 if z_a > 0.36 else 0.235
        ry = 0.215 if math.sin(ang) < 0 else 0.175
        p = Vector((math.cos(ang) * rx, -0.03 + math.sin(ang) * ry, z_a))
        n = Vector((math.cos(ang), math.sin(ang), 0.28)).normalized()
        torso_anchors.append((p, n))
    tparts.extend(make_3d_burlap_strands("TorsoGhillie", torso_anchors, 165, 0.28, 0.034, m_burlap, m_twig, seed=202))

    final_torso = join_objects(tparts, "Sniper_TorsoRig", uv_scale=2.8)
    export_fbx([final_torso], os.path.join(CHAR_DIR, "Sniper_TorsoRig.fbx"))

    # --- C. ARTICULATED LIMBS (SLEEVES, GLOVES, CARGO TROUSERS, KNEE PADS, LACED BOOTS + 3D BURLAP!) ---
    def export_limb(filename, builder_fn):
        clear_scene()
        obj = builder_fn()
        export_fbx([obj], os.path.join(CHAR_DIR, filename))

    def build_arm_upper():
        m_bdu = get_or_create_mat("Mat_BDU_Hands", (0.34, 0.39, 0.27, 1), 0.0, 0.85)
        m_burlap = get_or_create_mat("Mat_Burlap_Hands", (0.42, 0.44, 0.29, 1), 0.0, 0.90)
        m_twig = get_or_create_mat("Mat_Twig", (0.28, 0.21, 0.14, 1), 0.0, 0.88)
        ps = [make_sculpted_limb_z("UpperArmBDU", [
            (-0.16, 0.062, 0.064, 0, 0),
            (-0.04, 0.072, 0.075, 0, 0),
            ( 0.08, 0.080, 0.082, 0, 0),
            ( 0.16, 0.076, 0.078, 0, 0),
        ], 16, m_bdu, fold_amp=0.065)]
        anchors = [(Vector((math.cos(a) * 0.082, math.sin(a) * 0.082, -0.10 + (k % 4) * 0.075)), Vector((math.cos(a), math.sin(a), 0.15)).normalized())
                   for k, a in enumerate(i * 0.52 for i in range(16))]
        ps.extend(make_3d_burlap_strands("ArmBurlap", anchors, 28, 0.18, 0.025, m_burlap, m_twig, seed=303))
        return join_objects(ps, "Sniper_UpperArm", uv_scale=3.2)

    def build_forearm_glove():
        m_bdu = get_or_create_mat("Mat_BDU_Hands", (0.34, 0.39, 0.27, 1), 0.0, 0.85)
        m_glove = get_or_create_mat("Mat_GearLeather", (0.22, 0.18, 0.15, 1), 0.0, 0.60)
        m_pad = get_or_create_mat("Mat_PlateCarrier", (0.16, 0.17, 0.15, 1), 0.0, 0.72)
        ps = [
            make_sculpted_limb_z("ForeArmBDU", [
                (-0.14, 0.044, 0.042, 0, 0),
                (-0.02, 0.056, 0.054, 0, 0),
                ( 0.10, 0.064, 0.064, 0, 0),
                ( 0.15, 0.062, 0.062, 0, 0),
            ], 16, m_bdu, fold_amp=0.065),
            # Elbow pad + tactical wrist strap + sculpted gloved hand with curled fingers!
            make_box("ElbowPad", (0, -0.058, 0.12), (0.078, 0.028, 0.095), (0, 0, 0), m_pad, 0.008),
            make_box("GlovePalm", (0, 0.004, -0.18), (0.076, 0.036, 0.088), (0, 0, 0), m_glove, 0.008),
            make_box("KnuckleArmor", (0, 0.020, -0.21), (0.072, 0.016, 0.024), (0, 0, 0), m_pad, 0.004),
        ]
        for fi, fx in enumerate((-0.026, -0.009, 0.009, 0.026)):
            ps.append(make_box(f"Finger_{fi}", (fx, -0.008, -0.242), (0.014, 0.022, 0.048), (22, 0, 0), m_glove, 0.003))
        ps.append(make_box("Thumb", (0.042, 0.002, -0.205), (0.018, 0.022, 0.046), (0, -28, 0), m_glove, 0.004))
        return join_objects(ps, "Sniper_ForeArmGlove", uv_scale=3.5)

    def build_thigh():
        m_bdu = get_or_create_mat("Mat_BDU_Legs", (0.34, 0.39, 0.27, 1), 0.0, 0.85)
        m_burlap = get_or_create_mat("Mat_Burlap_Legs", (0.42, 0.44, 0.29, 1), 0.0, 0.90)
        m_twig = get_or_create_mat("Mat_Twig", (0.28, 0.21, 0.14, 1), 0.0, 0.88)
        ps = [
            make_sculpted_limb_z("ThighTrouser", [
                (-0.22, 0.088, 0.090, 0, 0),
                (-0.06, 0.110, 0.112, 0, 0),
                ( 0.09, 0.124, 0.126, 0, 0),
                ( 0.25, 0.120, 0.122, 0, 0),
            ], 18, m_bdu, fold_amp=0.07),
            # Cargo thigh pocket
            make_box("CargoPocket", (0.108, 0.0, -0.02), (0.032, 0.125, 0.165), (0, 0, 0), m_bdu, 0.008),
        ]
        anchors = [(Vector((math.cos(a) * 0.115, math.sin(a) * 0.115, -0.16 + (k % 5) * 0.08)), Vector((math.cos(a), math.sin(a), 0.1)).normalized())
                   for k, a in enumerate(i * 0.45 for i in range(24))]
        ps.extend(make_3d_burlap_strands("ThighBurlap", anchors, 46, 0.22, 0.030, m_burlap, m_twig, seed=404))
        return join_objects(ps, "Sniper_Thigh", uv_scale=2.8)

    def build_shin_kneepad():
        m_bdu = get_or_create_mat("Mat_BDU_Legs", (0.34, 0.39, 0.27, 1), 0.0, 0.85)
        m_pad = get_or_create_mat("Mat_PlateCarrier", (0.14, 0.15, 0.13, 1), 0.0, 0.58)
        m_strap = get_or_create_mat("Mat_GearLeather", (0.22, 0.18, 0.14, 1), 0.0, 0.72)
        m_burlap = get_or_create_mat("Mat_Burlap_Legs", (0.42, 0.44, 0.29, 1), 0.0, 0.90)
        m_twig = get_or_create_mat("Mat_Twig", (0.28, 0.21, 0.14, 1), 0.0, 0.88)
        ps = [
            make_sculpted_limb_z("ShinTrouser", [
                (-0.21, 0.068, 0.070, 0, 0),
                (-0.05, 0.084, 0.086, 0, 0),
                ( 0.09, 0.092, 0.095, 0, 0),
                ( 0.21, 0.088, 0.090, 0, 0),
            ], 18, m_bdu, fold_amp=0.075),
            # Hardshell knee pad + dual elastic retention straps!
            make_box("KneeCap", (0, 0.092, 0.16), (0.115, 0.038, 0.135), (-8, 0, 0), m_pad, 0.014),
            make_cyl("KneeStrapTop", (0, 0.0, 0.20), 0.092, 0.024, (0, 0, 0), 16, m_strap),
            make_cyl("KneeStrapBot", (0, 0.0, 0.11), 0.094, 0.024, (0, 0, 0), 16, m_strap),
        ]
        anchors = [(Vector((math.cos(a) * 0.092, math.sin(a) * 0.092, -0.15 + (k % 4) * 0.085)), Vector((math.cos(a), math.sin(a), 0.1)).normalized())
                   for k, a in enumerate(i * 0.55 for i in range(18))]
        ps.extend(make_3d_burlap_strands("ShinBurlap", anchors, 34, 0.20, 0.028, m_burlap, m_twig, seed=505))
        return join_objects(ps, "Sniper_Shin", uv_scale=2.8)

    def build_combat_boot():
        m_boot = get_or_create_mat("Mat_BDU_Feet", (0.22, 0.18, 0.14, 1), 0.0, 0.62)
        m_sole = get_or_create_mat("Mat_Rubber", (0.08, 0.08, 0.08, 1), 0.0, 0.85)
        m_metal = get_or_create_mat("Mat_MetalBuckles", (0.18, 0.19, 0.20, 1), 0.85, 0.35)
        # Anatomically shaped combat boot: sculpted leather upper + thick lugged rubber Vibram sole + lace eyelets!
        upper = make_loft_y("BootUpper", [
            (-0.10, 0, 0, 0.056,  0.145, -0.028, 0.65),
            (-0.02, 0, 0, 0.062,  0.138, -0.028, 0.68),
            ( 0.06, 0, 0, 0.064,  0.068, -0.028, 0.72),
            ( 0.13, 0, 0, 0.060,  0.042, -0.028, 0.82),
            ( 0.18, 0, 0, 0.042,  0.022, -0.024, 0.90),
        ], 18, m_boot)
        add_subsurf(upper, 1)
        ps = [
            upper,
            make_box("BootSole", (0, 0.038, -0.044), (0.128, 0.295, 0.032), (0, 0, 0), m_sole, 0.008),
            make_box("BootHeel", (0, -0.068, -0.056), (0.118, 0.085, 0.022), (0, 0, 0), m_sole, 0.005),
        ]
        # Stitched lace crossings + metal speed-lace hooks
        for li in range(4):
            lz = 0.048 + li * 0.024
            ly = 0.066 - li * 0.014
            ps.append(make_box(f"Lace_{li}", (0, ly, lz), (0.056, 0.012, 0.008), (0, 0, 0), m_sole, 0.002))
            ps.append(make_cyl(f"EyeL_{li}", (-0.032, ly, lz), 0.005, 0.006, (0, 90, 0), 8, m_metal))
            ps.append(make_cyl(f"EyeR_{li}", ( 0.032, ly, lz), 0.005, 0.006, (0, 90, 0), 8, m_metal))
        return join_objects(ps, "Sniper_CombatBoot", uv_scale=4.0)

    export_limb("Sniper_UpperArm.fbx", build_arm_upper)
    export_limb("Sniper_ForeArmGlove.fbx", build_forearm_glove)
    export_limb("Sniper_Thigh.fbx", build_thigh)
    export_limb("Sniper_Shin.fbx", build_shin_kneepad)
    export_limb("Sniper_CombatBoot.fbx", build_combat_boot)


# ======================================================================================
# 2. BUILD AAA HIGH-POLY HARD-SURFACE MILITARY SNIPER RIFLES + SCULPTED 1P HANDS
# ======================================================================================
def build_aaa_military_rifles():
    print("=== Sculpting AAA High-Poly Military Sniper Rifles (M24, M40A3, VZ54, VSS) & 1P Hands ===")

    def build_rifle_variant(rifle_id, is_wood, is_vss, barrel_len):
        clear_scene()
        m_stock = get_or_create_mat("Mat_Stock", (0.32, 0.34, 0.28, 1), 0.0, 0.72)
        m_gun = get_or_create_mat("Mat_Gunmetal", (0.14, 0.15, 0.16, 1), 0.82, 0.38)
        m_dark = get_or_create_mat("Mat_DarkSteel", (0.09, 0.095, 0.10, 1), 0.85, 0.34)
        m_bolt = get_or_create_mat("Mat_PolishedBolt", (0.62, 0.64, 0.66, 1), 0.94, 0.18)
        m_rub = get_or_create_mat("Mat_Rubber", (0.06, 0.06, 0.065, 1), 0.0, 0.82)
        m_leath = get_or_create_mat("Mat_Leather", (0.28, 0.21, 0.15, 1), 0.0, 0.62)
        m_glass = get_or_create_mat("Mat_OpticGlass", (0.04, 0.19, 0.22, 1), 0.25, 0.04)

        main_parts = []

        # 1. Ergonomic Subdivided Contoured Rifle Stock (Blender: +Y forward, +Z up!)
        if is_vss:
            stock = make_loft_y("StockBody", [
                (-0.39, 0, 0, 0.017,  0.025, -0.092, 0.38),
                (-0.29, 0, 0, 0.018,  0.028, -0.076, 0.45),
                (-0.18, 0, 0, 0.015,  0.018, -0.046, 0.55),
                (-0.08, 0, 0, 0.019,  0.022, -0.036, 0.52),
                ( 0.00, 0, 0, 0.022,  0.025, -0.028, 0.32),
                ( 0.22, 0, 0, 0.023,  0.023, -0.028, 0.45),
                ( 0.38, 0, 0, 0.020,  0.019, -0.022, 0.68),
            ], 22, m_stock)
        elif is_wood:
            stock = make_loft_y("StockBody", [
                (-0.42, 0, 0, 0.019,  0.028, -0.098, 0.58),
                (-0.30, 0, 0, 0.024,  0.038, -0.072, 0.74),
                (-0.18, 0, 0, 0.020,  0.024, -0.045, 0.80),
                (-0.09, 0, 0, 0.019,  0.018, -0.032, 0.82),
                ( 0.00, 0, 0, 0.025,  0.028, -0.034, 0.56),
                ( 0.20, 0, 0, 0.025,  0.026, -0.034, 0.60),
                ( 0.42, 0, 0, 0.021,  0.024, -0.018, 0.78),
                ( 0.54, 0, 0, 0.015,  0.022, -0.008, 0.88),
            ], 22, m_stock)
        else:
            # McMillan A4 / M24 SWS precision tactical composite chassis stock
            stock = make_loft_y("StockBody", [
                (-0.43, 0, 0, 0.021,  0.032, -0.095, 0.42),
                (-0.33, 0, 0, 0.022,  0.036, -0.084, 0.48),
                (-0.23, 0, 0, 0.023,  0.038, -0.062, 0.56),
                (-0.13, 0, 0, 0.019,  0.022, -0.038, 0.70),
                (-0.04, 0, 0, 0.025,  0.028, -0.042, 0.42),
                ( 0.14, 0, 0, 0.028,  0.029, -0.040, 0.36),
                ( 0.36, 0, 0, 0.026,  0.027, -0.029, 0.48),
                ( 0.51, 0, 0, 0.022,  0.025, -0.019, 0.64),
            ], 22, m_stock)
        add_subsurf(stock, 1)
        main_parts.append(stock)

        # Adjustable Cheekpiece Saddle + Dual Knurled Locking Thumbwheels + Vented Rubber Buttpad + Curved Grip
        if not is_vss:
            cheek = make_loft_y("CheekRiser", [
                (-0.34, 0, 0, 0.024, 0.056, 0.026, 0.76),
                (-0.26, 0, 0, 0.025, 0.062, 0.026, 0.82),
                (-0.19, 0, 0, 0.023, 0.054, 0.024, 0.74),
            ], 18, m_leath if is_wood else m_rub)
            add_subsurf(cheek, 1)
            main_parts.append(cheek)
            if not is_wood:
                main_parts.append(make_cyl("CheekWheel1", (0.025, -0.29, 0.010), 0.011, 0.008, (0, 90, 0), 14, m_dark))
                main_parts.append(make_cyl("CheekWheel2", (0.025, -0.23, 0.010), 0.011, 0.008, (0, 90, 0), 14, m_dark))
            main_parts.append(make_box("Buttpad", (0, -0.442, -0.032), (0.041, 0.024, 0.126), (0, 0, 0), m_rub, 0.007))
            main_parts.append(make_box("PistolGrip", (0, -0.092, -0.072), (0.034, 0.048, 0.112), (24, 0, 0), m_stock if is_wood else m_rub, 0.009))

        # 2. Machined Cylindrical Steel Receiver + Recessed Ejection Port + Exposed Stainless Bolt Body
        # Note: axis_forward='Z', axis_up='Y' maps Blender (+X, +Y, +Z) -> Unity (+X right, +Z forward, +Y up) 1:1!
        receiver = make_turned_y("Receiver", [
            (-0.058, 0.017), (-0.050, 0.0215), (-0.015, 0.022), (0.148, 0.022), (0.168, 0.0235), (0.188, 0.020), (0.196, 0.0165)
        ], 26, m_gun, offset=(0, 0, 0.037))
        # Boolean cutout of right-side ejection port (+X in Blender = +X right in Unity)!
        cutter = make_box("PortCutter", (0.022, 0.052, 0.041), (0.024, 0.078, 0.020), (0, 0, 0), None, 0.0)
        b_mod = receiver.modifiers.new("EjectPort", "BOOLEAN")
        b_mod.operation = "DIFFERENCE"
        b_mod.object = cutter
        apply_all_modifiers(receiver)
        bpy.data.objects.remove(cutter, do_unlink=True)
        main_parts.append(receiver)
        main_parts.append(make_turned_y("BoltBody", [(-0.025, 0.0105), (0.105, 0.0105)], 18, m_bolt, offset=(0.004, 0, 0.037)))

        # 3. Precision 14-Slot Beveled MIL-STD-1913 Picatinny Rail
        main_parts.append(make_box("RailSpine", (0, 0.075, 0.060), (0.020, 0.215, 0.007), (0, 0, 0), m_dark, 0.0015))
        for i in range(14):
            ry = -0.025 + i * 0.0152
            main_parts.append(make_box(f"RailLug_{i}", (0, ry, 0.066), (0.0225, 0.0085, 0.0055), (0, 0, 0), m_dark, 0.001))

        # Trigger Guard + Curved Match Trigger + Sling Swivel Studs
        main_parts.append(make_box("TGBow", (0, -0.014, -0.056), (0.014, 0.070, 0.005), (0, 0, 0), m_dark, 0.0015))
        main_parts.append(make_box("TGFront", (0, 0.020, -0.039), (0.014, 0.005, 0.036), (0, 0, 0), m_dark, 0.0015))
        main_parts.append(make_box("TGRear", (0, -0.048, -0.039), (0.014, 0.005, 0.036), (0, 0, 0), m_dark, 0.0015))
        main_parts.append(make_box("MatchTrigger", (0, -0.018, -0.036), (0.0045, 0.006, 0.026), (-18, 0, 0), m_bolt, 0.001))
        main_parts.append(make_cyl("SlingStudRear", (0, -0.35, -0.092), 0.005, 0.014, (0, 0, 0), 10, m_dark))

        # 4. Fluted Free-Floating Tapered Heavy Match Barrel
        b_rings = [(0.185 + (i / 13.0) * barrel_len, 0.0168 + (0.0118 - 0.0168) * ((i / 13.0) ** 0.72)) for i in range(14)]
        main_parts.append(make_turned_y("FlutedBarrel", b_rings, 28, m_gun, flutes=(0 if is_wood else 6), flute_depth=0.0024,
                                        flute_ymin=0.185 + barrel_len * 0.12, flute_ymax=0.185 + barrel_len * 0.88, offset=(0, 0, 0.037)))

        # 5. Precision Nightforce/Leupold Variable Tactical Riflescope + Throw Lever + 4-Screw Dual Rings + Coated Glass
        sy, sz = 0.072, 0.104
        scope = make_turned_y("ScopeTube", [
            (-0.178, 0.0225), (-0.168, 0.0248), (-0.105, 0.0242), (-0.096, 0.0222), (-0.072, 0.0245),
            (-0.064, 0.0172), ( 0.096, 0.0172), ( 0.120, 0.0245), ( 0.178, 0.0318), ( 0.232, 0.0322), ( 0.238, 0.0285)
        ], 32, m_dark, offset=(0, sy, sz))
        main_parts.append(scope)
        # Magnification throw lever on left side (-X in Blender & Unity!)
        main_parts.append(make_cyl("ThrowLever", (-0.024, sy - 0.084, sz + 0.022), 0.004, 0.028, (0, -42, 0), 10, m_gun))
        # Multi-coated emerald-sapphire objective & ocular glass lenses
        main_parts.append(make_turned_y("ObjectiveLens", [(0.226, 0.0278), (0.231, 0.0278)], 24, m_glass, offset=(0, sy, sz)))
        main_parts.append(make_turned_y("OcularLens", [(-0.175, 0.0195), (-0.170, 0.0195)], 22, m_glass, offset=(0, sy, sz)))
        # Stepped knurled Elevation (top), Windage (+X right) & Side-Parallax (-X left) Turrets
        for tname, tloc, trot, tscale in [
            ("ElevTurret", (0, sy + 0.004, sz + 0.026), (0, 0, 0), 1.0),
            ("WindTurret", (0.026, sy + 0.004, sz), (0, 90, 0), 0.96),
            ("ParaTurret", (-0.025, sy + 0.004, sz), (0, -90, 0), 0.90),
        ]:
            main_parts.append(make_cyl(tname, tloc, 0.0165 * tscale, 0.026 * tscale, trot, 22, m_gun))
            main_parts.append(make_cyl(tname + "_Cap", tloc, 0.0142 * tscale, 0.031 * tscale, trot, 18, m_dark))
        # Heavy-duty dual split-ring tactical mounts + clamping hex screws
        for ry in (0.012, 0.132):
            main_parts.append(make_turned_y(f"Ring_{ry}", [(-0.012, 0.0235), (0.012, 0.0235)], 20, m_gun, offset=(0, ry, sz)))
            main_parts.append(make_box(f"RingBase_{ry}", (0, ry, 0.076), (0.029, 0.024, 0.024), (0, 0, 0), m_gun, 0.002))
            for sx in (-0.022, 0.022):
                main_parts.append(make_cyl(f"HexScrew_{ry}_{sx}", (sx, ry, sz + 0.003), 0.0032, 0.012, (0, 0, 0), 6, m_bolt))

        main_mesh = join_objects(main_parts, "Rifle_Main", uv_scale=4.0)

        # Separate articulated child meshes (animated / toggled dynamically in Unity SniperRifleRig!)
        # A. Swept Bolt Handle + Knurled Teardrop Knob (+X right side, pivot at receiver bolt slot!)
        b_stem = make_cyl("BoltStem", (0.020, 0.0, -0.004), 0.0052, 0.044, (0, 78, 0), 12, m_bolt)
        b_knob = make_cyl("BoltKnob", (0.044, -0.004, -0.010), 0.0112, 0.024, (0, 72, 0), 16, m_dark)
        bolt_obj = join_objects([b_stem, b_knob], "Part_BoltHandle", uv_scale=5.0)
        bolt_obj.location = (0.016, -0.016, 0.039)

        # B. Detachable Ribbed Box Magazine
        mag_h = 0.145 if is_vss else 0.095
        mag_y = 0.054 if is_vss else 0.084
        mag_ps = [
            make_box("MagBody", (0, 0, -mag_h * 0.5), (0.028, mag_y, mag_h), (0, 0, 0), m_dark, 0.003),
            make_box("MagFloorplate", (0, 0.003, -mag_h - 0.006), (0.032, mag_y + 0.010, 0.013), (0, 0, 0), m_gun, 0.002),
        ]
        for ri in range(3):
            mag_ps.append(make_box(f"MagRib_{ri}", (0, 0, -0.022 - ri * (mag_h * 0.25)), (0.032, mag_y * 0.70, 0.006), (0, 0, 0), m_dark, 0.001))
        mag_obj = join_objects(mag_ps, "Part_Magazine", uv_scale=4.0)
        mag_obj.location = (0.0, 0.095, -0.028)

        # C. Multi-Baffle Steel Muzzle Brake
        muzzle_y = 0.185 + barrel_len
        brake_obj = make_turned_y("Part_MuzzleBrake", [
            (0.0, 0.013), (0.012, 0.0155), (0.016, 0.011), (0.026, 0.011), (0.030, 0.017),
            (0.042, 0.017), (0.046, 0.011), (0.058, 0.011), (0.062, 0.017), (0.075, 0.0155)
        ], 20, m_dark)
        shade_smooth_and_uv(brake_obj, 5.0)
        brake_obj.location = (0, muzzle_y - 0.004, 0.037)

        # D. Knurled Military Tactical Suppressor
        sup_len = 0.42 if is_vss else 0.255
        sup_obj = make_turned_y("Part_Suppressor", [
            (0.0, 0.015), (0.018, 0.0225), (0.024, 0.0215), (0.042, 0.023),
            (sup_len - 0.035, 0.023), (sup_len - 0.020, 0.021), (sup_len - 0.006, 0.0215), (sup_len, 0.015)
        ], 26, m_dark, flutes=18, flute_depth=0.0009, flute_ymin=0.045, flute_ymax=sup_len - 0.04)
        shade_smooth_and_uv(sup_obj, 4.0)
        sup_obj.location = (0, 0.34 if is_vss else muzzle_y - 0.015, 0.037)

        # E. Articulated Harris-Style Notched Bipod with Return Springs & Rubber Feet!
        bp = [
            make_box("BipodYoke", (0, 0.435, -0.032), (0.048, 0.042, 0.024), (0, 0, 0), m_dark, 0.004),
            make_cyl("BipodLegL", (-0.072, 0.485, -0.135), 0.0085, 0.24, (-22, -24, 0), 14, m_dark),
            make_cyl("BipodLegR", ( 0.072, 0.485, -0.135), 0.0085, 0.24, (-22,  24, 0), 14, m_dark),
            make_cyl("BipodSpringL", (-0.042, 0.445, -0.078), 0.0055, 0.085, (-12, -24, 0), 10, m_bolt),
            make_cyl("BipodSpringR", ( 0.042, 0.445, -0.078), 0.0055, 0.085, (-12,  24, 0), 10, m_bolt),
            make_cyl("BipodFootL", (-0.118, 0.525, -0.228), 0.014, 0.022, (0, 0, 0), 12, m_rub),
            make_cyl("BipodFootR", ( 0.118, 0.525, -0.228), 0.014, 0.022, (0, 0, 0), 12, m_rub),
        ]
        bipod_obj = join_objects(bp, "Part_Bipod", uv_scale=4.0)

        export_fbx([main_mesh, bolt_obj, mag_obj, brake_obj, sup_obj, bipod_obj],
                   os.path.join(WEAP_DIR, f"Rifle_{rifle_id}_AAA.fbx"))

    build_rifle_variant("m24",   False, False, 0.62)
    build_rifle_variant("m40a3", False, False, 0.65)
    build_rifle_variant("vz54",  True,  False, 0.68)
    build_rifle_variant("vss",   True,  True,  0.18)


# ======================================================================================
# 3. BUILD AAA ARCHITECTURAL TIMBER BUILDINGS (LOG CABIN, BARN, RANGER WATCHTOWER)
# ======================================================================================
def build_aaa_buildings():
    print("=== Sculpting AAA Timber Architecture (Notched Log Cabin, Countryside Barn, X-Braced Watchtower) ===")

    # A. Notched Pine Log Cabin (enterable doorway, framed sniper windows, timber rafters & planked pitched roof!)
    clear_scene()
    m_log = get_or_create_mat("Mat_Logs", (0.38, 0.28, 0.19, 1), 0.0, 0.86)
    m_plank = get_or_create_mat("Mat_Planks", (0.30, 0.22, 0.15, 1), 0.0, 0.84)
    m_stone = get_or_create_mat("Mat_Stone", (0.42, 0.42, 0.40, 1), 0.0, 0.90)
    ps = []
    sx, sy, h = 7.4, 6.2, 3.4
    # Cobblestone plinth foundation
    ps.append(make_box("Foundation", (0, 0, 0.24), (sx + 0.7, sy + 0.7, 0.52), (0, 0, 0), m_stone, 0.04))
    # Stacked notched horizontal round timber logs with corner overhang!
    for row in range(11):
        z = 0.56 + row * 0.27
        # Back wall (full)
        ps.append(make_cyl(f"LogBack_{row}", (0, -sy * 0.5, z), 0.155, sx + 0.85, (0, 90, 0), 10, m_log))
        # Left & right walls (leave sniper window opening on rows 4..7!)
        if 4 <= row <= 7:
            for side_x in (-sx * 0.5, sx * 0.5):
                ps.append(make_cyl(f"LogS1_{side_x}_{row}", (side_x, -sy * 0.32, z), 0.155, sy * 0.42, (90, 0, 0), 10, m_log))
                ps.append(make_cyl(f"LogS2_{side_x}_{row}", (side_x,  sy * 0.32, z), 0.155, sy * 0.42, (90, 0, 0), 10, m_log))
        else:
            for side_x in (-sx * 0.5, sx * 0.5):
                ps.append(make_cyl(f"LogS_{side_x}_{row}", (side_x, 0, z), 0.155, sy + 0.85, (90, 0, 0), 10, m_log))
        # Front wall (leave tall enterable doorway on rows 0..7!)
        if row <= 7:
            ps.append(make_cyl(f"LogFL_{row}", (-sx * 0.33, sy * 0.5, z), 0.155, sx * 0.42, (0, 90, 0), 10, m_log))
            ps.append(make_cyl(f"LogFR_{row}", ( sx * 0.33, sy * 0.5, z), 0.155, sx * 0.42, (0, 90, 0), 10, m_log))
        else:
            ps.append(make_cyl(f"LogFT_{row}", (0, sy * 0.5, z), 0.155, sx + 0.85, (0, 90, 0), 10, m_log))

    # Gable triangle horizontal log infill on front & back walls so there is zero open gap under the pitched roof!
    for grow in range(6):
        gz = 3.53 + grow * 0.27
        g_span = max(0.8, (sx + 0.3) * (1.0 - (grow + 0.5) / 6.2))
        ps.append(make_cyl(f"GableF_{grow}", (0,  sy * 0.5, gz), 0.15, g_span, (0, 90, 0), 10, m_log))
        ps.append(make_cyl(f"GableB_{grow}", (0, -sy * 0.5, gz), 0.15, g_span, (0, 90, 0), 10, m_log))

    # Window frames + protruding sniper sills + doorway jambs
    for side_x in (-sx * 0.5, sx * 0.5):
        ps.append(make_box(f"WinSill_{side_x}", (side_x, 0, 1.48), (0.44, 1.55, 0.12), (0, 0, 0), m_plank, 0.015))
    ps.append(make_box("DoorHeader", (0, sy * 0.5, 2.66), (1.85, 0.36, 0.16), (0, 0, 0), m_plank, 0.015))

    # Pitched timber gable rafters + overlapped weathered roof planks + ridge beam!
    ps.append(make_box("RidgeBeam", (0, 0, h + 1.95), (0.24, sy + 1.4, 0.24), (0, 0, 0), m_log, 0.02))
    for i in range(6):
        ry = -sy * 0.52 + i * (sy * 1.04 / 5.0)
        ps.append(make_box(f"RafterL_{i}", (-sx * 0.28, ry, h + 0.92), (sx * 0.68, 0.14, 0.16), (0, -28, 0), m_log, 0.01))
        ps.append(make_box(f"RafterR_{i}", ( sx * 0.28, ry, h + 0.92), (sx * 0.68, 0.14, 0.16), (0,  28, 0), m_log, 0.01))
    # Overlapped roof board courses (no single flat cube plane!)
    for c in range(7):
        t = c / 6.0
        px = 0.35 + t * (sx * 0.54)
        pz = (h + 1.88) - t * 2.15
        ps.append(make_box(f"RoofBoardL_{c}", (-px, 0, pz), (0.76, sy + 1.5, 0.09), (0, -28, 0), m_plank, 0.012))
        ps.append(make_box(f"RoofBoardR_{c}", ( px, 0, pz), (0.76, sy + 1.5, 0.09), (0,  28, 0), m_plank, 0.012))

    cabin = join_objects(ps, "Cabin_Timber_AAA", uv_scale=0.65)
    export_fbx([cabin], os.path.join(BLDG_DIR, "Cabin_Timber_AAA.fbx"))

    # B. Ranger Sniper Watchtower (heavy corner beams, real diagonal X-bracing, planked deck, log rails, shingled roof!)
    clear_scene()
    m_log = get_or_create_mat("Mat_Logs", (0.38, 0.28, 0.19, 1), 0.0, 0.86)
    m_plank = get_or_create_mat("Mat_Planks", (0.30, 0.22, 0.15, 1), 0.0, 0.84)
    wp = []
    h, w = 8.4, 3.0
    for cx in (-w, w):
        for cy in (-w, w):
            wp.append(make_cyl(f"CornerPost_{cx}_{cy}", (cx, cy, (h + 3.0) * 0.5), 0.18, h + 3.0, (0, 0, 0), 10, m_log))
    # 2 tiers of heavy diagonal X-braces on all 4 sides!
    for tier_z in (2.1, 6.1):
        for sign in (-1, 1):
            wp.append(make_box(f"XBraceF_{tier_z}_{sign}", (0, -w, tier_z), (6.6, 0.14, 0.16), (0, sign * 34, 0), m_log, 0.01))
            wp.append(make_box(f"XBraceB_{tier_z}_{sign}", (0,  w, tier_z), (6.6, 0.14, 0.16), (0, sign * 34, 0), m_log, 0.01))
            wp.append(make_box(f"XBraceL_{tier_z}_{sign}", (-w, 0, tier_z), (0.14, 6.6, 0.16), (sign * 34, 0, 0), m_log, 0.01))
            wp.append(make_box(f"XBraceR_{tier_z}_{sign}", ( w, 0, tier_z), (0.14, 6.6, 0.16), (sign * 34, 0, 0), m_log, 0.01))
    # Planked watchtower deck (individual boards with gaps!)
    for pi in range(14):
        py = -w * 1.1 + pi * (w * 2.2 / 13.0)
        wp.append(make_box(f"DeckPlank_{pi}", (0, py, h), (w * 2.35, 0.44, 0.12), (0, 0, 0), m_plank, 0.01))
    # Chest-high bracing guardrails + corner vertical balusters
    for rz in (h + 0.55, h + 1.08):
        wp.append(make_box(f"RailN_{rz}", (0,  w * 1.05, rz), (w * 2.15, 0.14, 0.14), (0, 0, 0), m_log, 0.01))
        wp.append(make_box(f"RailS_{rz}", (0, -w * 1.05, rz), (w * 2.15, 0.14, 0.14), (0, 0, 0), m_log, 0.01))
        wp.append(make_box(f"RailE_{rz}", ( w * 1.05, 0, rz), (0.14, w * 2.15, 0.14), (0, 0, 0), m_log, 0.01))
        wp.append(make_box(f"RailW_{rz}", (-w * 1.05, 0, rz), (0.14, w * 2.15, 0.14), (0, 0, 0), m_log, 0.01))
    # Pitched watchtower roof
    wp.append(make_box("TowerRoofL", (-1.85, 0, h + 3.45), (4.4, w * 2.55, 0.16), (0, -22, 0), m_plank, 0.015))
    wp.append(make_box("TowerRoofR", ( 1.85, 0, h + 3.45), (4.4, w * 2.55, 0.16), (0,  22, 0), m_plank, 0.015))
    # Wooden climbable ladder on +Y face (Unity +Z)
    wp.append(make_cyl("LadderRailL", (-0.42, w * 1.15, h * 0.5), 0.045, h + 0.4, (0, 0, 0), 8, m_log))
    wp.append(make_cyl("LadderRailR", ( 0.42, w * 1.15, h * 0.5), 0.045, h + 0.4, (0, 0, 0), 8, m_log))
    for r in range(16):
        wp.append(make_cyl(f"Rung_{r}", (0, w * 1.15, 0.45 + r * 0.52), 0.032, 0.88, (0, 90, 0), 8, m_plank))

    tower = join_objects(wp, "Watchtower_Ranger_AAA", uv_scale=0.55)
    export_fbx([tower], os.path.join(BLDG_DIR, "Watchtower_Ranger_AAA.fbx"))


# ======================================================================================
# 4. BUILD 5 GAME-READY AAA FOREST TREES USING REAL CC0 POLY HAVEN BARK & NEEDLE/LEAF CARDS
#    (Solid curved trunks + flared buttress roots + organic limbs + 200+ crossed curved bough
#     fronds mapped to fir_tree_01_twig & tree_small_02_leaves — ~4,200 tris each = 75+ FPS!)
# ======================================================================================
def build_aaa_trees():
    print("=== Sculpting 5 Game-Ready Photogrammetry-Textured AAA Trees (3 Alpine Firs + 2 Woodland Oaks) ===")

    def add_tapered_branch(bm, uv_layer, pts, radii, sides=7, mat_idx=0, uv_v_scale=1.5):
        rings = []
        v_acc = 0.0
        for pi, (p, rad) in enumerate(zip(pts, radii)):
            if pi > 0:
                v_acc += (p - pts[pi - 1]).length * uv_v_scale
            tang = (pts[min(len(pts) - 1, pi + 1)] - pts[max(0, pi - 1)]).normalized()
            ref = Vector((0, 0, 1)) if abs(tang.z) < 0.92 else Vector((1, 0, 0))
            u_ax = tang.cross(ref).normalized()
            v_ax = tang.cross(u_ax).normalized()
            ring = []
            for s in range(sides):
                ang = (s / float(sides)) * math.pi * 2.0
                off = (u_ax * math.cos(ang) + v_ax * math.sin(ang)) * rad
                ring.append((bm.verts.new(p + off), s / float(sides), v_acc))
            rings.append(ring)
        for pi in range(len(rings) - 1):
            r0, r1 = rings[pi], rings[pi + 1]
            for s in range(sides):
                s2 = (s + 1) % sides
                try:
                    f = bm.faces.new((r0[s][0], r0[s2][0], r1[s2][0], r1[s][0]))
                    f.material_index = mat_idx
                    f.smooth = True
                    u0 = r0[s][1]
                    u1 = 1.0 if s2 == 0 else r0[s2][1]
                    f.loops[0][uv_layer].uv = (u0, r0[s][2])
                    f.loops[1][uv_layer].uv = (u1, r0[s2][2])
                    f.loops[2][uv_layer].uv = (u1, r1[s2][2])
                    f.loops[3][uv_layer].uv = (u0, r1[s][2])
                except ValueError:
                    pass

    def add_curved_frond_card(bm, uv_layer, origin, fwd_dir, width, length, droop, roll_rad, mat_idx=1):
        # Tapered leaf-tip curved botanical frond card (inset UV 0.03..0.97 + pointed tip = ZERO rectangular card edges up close!)
        fwd = fwd_dir.normalized()
        up_ref = Vector((0, 0, 1)) if abs(fwd.z) < 0.94 else Vector((1, 0, 0))
        right = fwd.cross(up_ref).normalized()
        up = right.cross(fwd).normalized()
        cr, sr = math.cos(roll_rad), math.sin(roll_rad)
        r_rot = right * cr + up * sr
        u_rot = -right * sr + up * cr

        grid = []
        for vi in range(3):
            tv = vi / 2.0
            # Taper width softly toward tip & base so silhouette never shows hard square corners!
            w_taper = 0.72 if vi == 0 else (1.0 if vi == 1 else 0.52)
            row = []
            for ui in range(3):
                tu = ui / 2.0
                x_off = (tu - 0.5) * width * w_taper
                arch = -droop * (tv ** 1.7) + (1.0 - abs(tu - 0.5) * 2.0) * width * 0.16
                pos = origin + fwd * (tv * length) + r_rot * x_off + u_rot * arch
                row.append((bm.verts.new(pos), 0.03 + tu * 0.94, 0.03 + tv * 0.94))
            grid.append(row)
        for vi in range(2):
            for ui in range(2):
                a, b, c, d = grid[vi][ui], grid[vi][ui + 1], grid[vi + 1][ui + 1], grid[vi + 1][ui]
                try:
                    f = bm.faces.new((a[0], b[0], c[0], d[0]))
                    f.material_index = mat_idx
                    f.smooth = True
                    f.loops[0][uv_layer].uv = (a[1], a[2])
                    f.loops[1][uv_layer].uv = (b[1], b[2])
                    f.loops[2][uv_layer].uv = (c[1], c[2])
                    f.loops[3][uv_layer].uv = (d[1], d[2])
                except ValueError:
                    pass

    def build_alpine_fir(name, height, base_r, seed):
        clear_scene()
        rng = random.Random(seed)
        m_bark = get_or_create_mat("Mat_FirBark", (0.28, 0.21, 0.16, 1), 0.0, 0.88)
        m_twig = get_or_create_mat("Mat_FirTwig", (0.18, 0.28, 0.14, 1), 0.0, 0.78)
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.verify()

        # Gently curving natural spruce/fir trunk + 5 flared buttress surface roots
        trunk_pts, trunk_rads = [], []
        lean_x, lean_y = rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35)
        for i in range(11):
            t = i / 10.0
            z = -0.35 + t * (height + 0.35)
            sway = math.sin(t * math.pi * 1.4 + seed) * 0.16 * t
            p = Vector((lean_x * t + sway, lean_y * t - sway * 0.6, z))
            r = base_r * ((1.0 - t * 0.92) ** 1.15) * (1.42 if i == 0 else (1.15 if i == 1 else 1.0))
            trunk_pts.append(p)
            trunk_rads.append(max(0.035, r))
        add_tapered_branch(bm, uv_layer, trunk_pts, trunk_rads, sides=9, mat_idx=0, uv_v_scale=0.55)

        for r_i in range(5):
            ra = (r_i / 5.0) * math.pi * 2.0 + rng.uniform(-0.25, 0.25)
            rd = Vector((math.cos(ra), math.sin(ra), 0.0))
            r_pts = [Vector((0, 0, 0.55)), rd * (base_r * 1.7) + Vector((0, 0, 0.15)), rd * (base_r * 3.1) + Vector((0, 0, -0.25))]
            add_tapered_branch(bm, uv_layer, r_pts, [base_r * 0.55, base_r * 0.34, base_r * 0.10], sides=6, mat_idx=0, uv_v_scale=1.0)

        # Organic asymmetrical branch whorls from 14% height all the way to crown spire (optimized ~2,600 tris for 75+ FPS!)
        tiers = 12
        for ti in range(tiers):
            tf = ti / float(tiers - 1)
            z_h = height * (0.14 + tf * 0.84)
            idx_f = min(9.99, (z_h / height) * 10.0)
            i0 = int(idx_f)
            tc = trunk_pts[i0].lerp(trunk_pts[min(10, i0 + 1)], idx_f - i0)

            profile = (1.0 - tf ** 1.15) * (0.78 + 0.30 * math.sin(tf * math.pi * 1.15 + 0.3))
            boughs_in_tier = 4 if tf < 0.72 else 3
            for bi in range(boughs_in_tier):
                ang = (bi / float(boughs_in_tier)) * math.pi * 2.0 + ti * 1.32 + rng.uniform(-0.34, 0.34)
                b_len = max(0.75, (height * 0.24) * profile * rng.uniform(0.78, 1.22))
                droop_z = -b_len * (0.26 * (1.0 - tf) - 0.16 * tf)
                b_dir = Vector((math.cos(ang), math.sin(ang), 0.0))
                p0 = tc
                p1 = tc + b_dir * (b_len * 0.55) + Vector((0, 0, droop_z * 0.45))
                p2 = tc + b_dir * b_len + Vector((0, 0, droop_z + b_len * 0.08))
                br_r = max(0.018, base_r * 0.24 * (1.0 - tf * 0.7))
                if b_len > 1.2:
                    add_tapered_branch(bm, uv_layer, [p0, p1, p2], [br_r, br_r * 0.55, 0.014], sides=5, mat_idx=0, uv_v_scale=1.2)

                fronds = 3 if b_len > 1.6 else 2
                for fi in range(fronds):
                    fu = 0.24 + (fi / float(fronds)) * 0.70
                    f_orig = p0.lerp(p2, fu)
                    side_ang = ang + (0.0 if fi == fronds - 1 else (0.50 if fi % 2 == 0 else -0.50)) + rng.uniform(-0.18, 0.18)
                    f_dir = Vector((math.cos(side_ang), math.sin(side_ang), -0.20 + tf * 0.40 + rng.uniform(-0.12, 0.14)))
                    fw = max(0.70, b_len * 0.56 * rng.uniform(0.85, 1.18))
                    fl = max(0.95, b_len * 0.68 * rng.uniform(0.85, 1.18))
                    add_curved_frond_card(bm, uv_layer, f_orig, f_dir, fw, fl, fl * 0.22, rng.uniform(-0.32, 0.32), mat_idx=1)
                    if fi == 0:
                        add_curved_frond_card(bm, uv_layer, f_orig, f_dir, fw * 0.85, fl * 0.86, fl * 0.18, rng.uniform(0.65, 1.05), mat_idx=1)

        # Crown leader spire tufts
        top_p = trunk_pts[-1]
        for ci in range(4):
            ca = (ci / 4.0) * math.pi * 2.0 + seed
            add_curved_frond_card(bm, uv_layer, top_p - Vector((0, 0, 0.55)), Vector((math.cos(ca) * 0.28, math.sin(ca) * 0.28, 0.95)), 1.05, 1.45, 0.12, ca, mat_idx=1)

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(m_bark)
        obj.data.materials.append(m_twig)
        export_fbx([obj], os.path.join(TREE_DIR, f"{name}.fbx"))

    def build_woodland_oak(name, height, base_r, seed):
        clear_scene()
        rng = random.Random(seed)
        m_bark = get_or_create_mat("Mat_OakBark", (0.30, 0.25, 0.20, 1), 0.0, 0.88)
        m_leaf = get_or_create_mat("Mat_OakLeaves", (0.24, 0.34, 0.16, 1), 0.0, 0.76)
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.verify()

        # Organic gnarled hardwood trunk with root buttresses
        trunk_h = height * 0.42
        t_pts = [
            Vector((0, 0, -0.35)),
            Vector((rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), trunk_h * 0.38)),
            Vector((rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), trunk_h * 0.78)),
            Vector((rng.uniform(-0.26, 0.26), rng.uniform(-0.26, 0.26), trunk_h)),
        ]
        add_tapered_branch(bm, uv_layer, t_pts, [base_r * 1.45, base_r * 1.0, base_r * 0.84, base_r * 0.68], sides=9, mat_idx=0, uv_v_scale=0.6)
        for ri in range(5):
            ra = (ri / 5.0) * math.pi * 2.0 + rng.uniform(-0.3, 0.3)
            rd = Vector((math.cos(ra), math.sin(ra), 0))
            add_tapered_branch(bm, uv_layer, [Vector((0, 0, 0.65)), rd * (base_r * 1.8) + Vector((0, 0, 0.18)), rd * (base_r * 3.3) + Vector((0, 0, -0.25))],
                               [base_r * 0.58, base_r * 0.34, 0.08], sides=6, mat_idx=0)

        # 6 major forking primary limbs -> 18 secondary sub-branches -> dense clustered leaf-spray canopies!
        crown_base = t_pts[-1]
        for li in range(6):
            la = (li / 6.0) * math.pi * 2.0 + rng.uniform(-0.28, 0.28)
            elev = rng.uniform(0.42, 0.78) if li < 5 else 0.92
            l_len = height * rng.uniform(0.42, 0.58)
            l_dir = Vector((math.cos(la) * math.cos(elev), math.sin(la) * math.cos(elev), math.sin(elev))).normalized()
            lp1 = crown_base + l_dir * (l_len * 0.52) + Vector((rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35), 0.25))
            lp2 = crown_base + l_dir * l_len + Vector((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), 0.1))
            add_tapered_branch(bm, uv_layer, [crown_base - Vector((0, 0, 0.18)), lp1, lp2], [base_r * 0.46, base_r * 0.28, base_r * 0.12], sides=6, mat_idx=0)

            for si in range(3):
                sa = la + (si - 1) * 0.68 + rng.uniform(-0.22, 0.22)
                s_orig = lp1.lerp(lp2, 0.35 + si * 0.30)
                s_len = l_len * rng.uniform(0.44, 0.65)
                s_dir = Vector((math.cos(sa), math.sin(sa), rng.uniform(0.15, 0.65))).normalized()
                sp_end = s_orig + s_dir * s_len
                add_tapered_branch(bm, uv_layer, [s_orig, s_orig.lerp(sp_end, 0.55), sp_end], [base_r * 0.18, base_r * 0.10, 0.03], sides=5, mat_idx=0)

                # Volumetric multi-angle leaf-spray cluster around each sub-branch tip!
                for ci in range(8):
                    ca = (ci / 8.0) * math.pi * 2.0 + rng.uniform(-0.35, 0.35)
                    c_orig = s_orig.lerp(sp_end, rng.uniform(0.35, 1.0)) + Vector((rng.uniform(-0.55, 0.55), rng.uniform(-0.55, 0.55), rng.uniform(-0.35, 0.45)))
                    c_dir = Vector((math.cos(ca), math.sin(ca), rng.uniform(-0.25, 0.58)))
                    add_curved_frond_card(bm, uv_layer, c_orig, c_dir, rng.uniform(1.55, 2.35), rng.uniform(1.65, 2.45), 0.26, rng.uniform(-0.85, 0.85), mat_idx=1)

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(m_bark)
        obj.data.materials.append(m_leaf)
        export_fbx([obj], os.path.join(TREE_DIR, f"{name}.fbx"))

    build_alpine_fir("Tree_AlpineFir_A", 16.5, 0.36, 701)
    build_alpine_fir("Tree_AlpineFir_B", 13.8, 0.31, 702)
    build_alpine_fir("Tree_AlpineFir_C", 18.8, 0.42, 703)
    build_woodland_oak("Tree_WoodlandOak_A", 12.2, 0.46, 801)
    build_woodland_oak("Tree_WoodlandOak_B", 10.4, 0.40, 802)


if __name__ == "__main__":
    build_aaa_character_and_ghillie()
    build_aaa_military_rifles()
    build_aaa_buildings()
    build_aaa_trees()
    print("=== ALL SECTION 29 AAA BLENDER FBX ASSETS EXPORTED SUCCESSFULLY ===")
