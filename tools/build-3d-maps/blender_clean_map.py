import sys
import os
import re
import math
import time
import statistics
import numpy as np
import bpy
import bmesh
from mathutils import Vector

# ============================================================================
# HLTPC — Pipeline Blender 5.3 Headless para Mapas 3D CS2 (Ultra-rápido + NumPy AO)
# ============================================================================

JUNK_PATTERNS = re.compile(
    r"(?:^|[_\-/\.])("
    r"dust_00[12]b?|steam_00\d|lightshaft(?:_\d+)?|godray|sunbeam|"
    r"retake_[ab]site|retake_barrier|window_additive|glow_off|"
    r"skybox(?:_3d)?|3dsky|trigger_|tool_?tools|tools(?:nodraw|clip|invisible|skybox|trigger|playerclip)|"
    r"playerclip|nodraw|physics_|fog_volume|particle|pigeon|bird_|crow_|seagull|cloud_|smoke_volume"
    r")(?:$|[_\-/\.])",
    re.IGNORECASE,
)

PROTECTED_PROP_RE = re.compile(
    r"(crate|shipping_crate|box|door|dumpster|pallet|car|truck|van|barrel|bomb|sandbag|container|stair|ladder|bench|table|chair|rail|pillar|column|arch|window|wall|floor|ground|bridge|vent|duct|catwalk|railing|boiler|silo|hut|squeaky|ramp|heaven|hell|connector|palace|apartments|banana|coffins|fountain|church|short|long|cat|mid|tunnel|b_site|a_site)",
    re.IGNORECASE,
)

MASK_MAT_RE = re.compile(
    r"(fence|chainlink|grate|grille|leaves|leaf|frond|foliage|bush|vine|ivy|shrub|tree_?branch|palm_?frond|wire|bars|netting|alpha|lattice|railing_?alpha)",
    re.IGNORECASE,
)

KEEP_BLEND_MAT_RE = re.compile(
    r"(glass|window|water|puddle|spray|decal|overlay|stain|transition|signage|sign_|patch|striping|graffiti|poster|rug|carpet|shadow|mud)",
    re.IGNORECASE,
)

MAP_FALLBACK_TINT = {
    "de_dust2":    (0.68, 0.59, 0.45, 1.0),
    "de_mirage":   (0.70, 0.60, 0.46, 1.0),
    "de_anubis":   (0.71, 0.58, 0.42, 1.0),
    "de_inferno":  (0.64, 0.58, 0.50, 1.0),
    "de_ancient":  (0.42, 0.48, 0.40, 1.0),
    "de_nuke":     (0.54, 0.59, 0.64, 1.0),
    "de_cache":    (0.52, 0.56, 0.58, 1.0),
    "de_overpass": (0.55, 0.57, 0.55, 1.0),
    "de_train":    (0.50, 0.53, 0.56, 1.0),
    "de_vertigo":  (0.58, 0.60, 0.62, 1.0),
}


def log(msg):
    print(msg, flush=True)


def parse_args():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Uso: blender --background --python blender_clean_map.py -- <in.gltf> <out.glb> <map_name>")
    args = argv[argv.index("--") + 1 :]
    if len(args) < 3:
        raise SystemExit("Faltam argumentos: <in.gltf> <out.glb> <map_name>")
    return args[0], args[1], args[2].lower()


def is_junk_name(name: str) -> bool:
    if not name:
        return False
    low = name.lower()
    if JUNK_PATTERNS.search(low):
        return True
    if "unnamed_" in low and "merged_hammer_mesh" in low:
        return True
    return False


def get_world_bbox_center_and_size(obj):
    mat = obj.matrix_world
    pts = [mat @ Vector(corner) for corner in obj.bound_box]
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    zs = [p.z for p in pts]
    return (
        ((min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5),
        (max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)),
    )


def find_principled(mat):
    if not mat or not mat.node_tree:
        return None
    for node in mat.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            return node
    return None


def has_base_color_texture(mat) -> bool:
    bsdf = find_principled(mat)
    if not bsdf:
        return False
    base = bsdf.inputs.get("Base Color")
    if not base or not base.is_linked:
        return False
    visited = set()
    stack = [base.links[0].from_node]
    while stack:
        n = stack.pop()
        if n in visited:
            continue
        visited.add(n)
        if n.type == "TEX_IMAGE" and n.image:
            return True
        for inp in n.inputs:
            if inp.is_linked:
                stack.append(inp.links[0].from_node)
    return False


def disconnect_input(mat, bsdf, name, default_val=None):
    inp = bsdf.inputs.get(name)
    if not inp:
        return
    if inp.is_linked:
        for link in list(inp.links):
            mat.node_tree.links.remove(link)
    if default_val is not None:
        inp.default_value = default_val


def clean_and_style_materials(map_name: str):
    fallback_col = MAP_FALLBACK_TINT.get(map_name, (0.56, 0.59, 0.62, 1.0))
    junk_mat_names = set()
    fixed_no_tex = 0
    forced_mask = 0
    forced_opaque = 0

    for mat in list(bpy.data.materials):
        mname = mat.name or ""
        if is_junk_name(mname):
            junk_mat_names.add(mname)
            continue

        bsdf = find_principled(mat)
        if not bsdf:
            continue

        # Estilo limpo e nítido (sem normal/metallic pesados que inflam MB e causam brilho plástico)
        disconnect_input(mat, bsdf, "Roughness", max(float(bsdf.inputs["Roughness"].default_value), 0.80) if "Roughness" in bsdf.inputs else 0.84)
        disconnect_input(mat, bsdf, "Metallic", min(float(bsdf.inputs["Metallic"].default_value), 0.14) if "Metallic" in bsdf.inputs else 0.05)
        disconnect_input(mat, bsdf, "Normal")

        em_str = bsdf.inputs.get("Emission Strength")
        if em_str and not em_str.is_linked:
            em_str.default_value = min(float(em_str.default_value), 0.20)

        has_tex = has_base_color_texture(mat)
        if not has_tex:
            base = bsdf.inputs.get("Base Color")
            if base:
                r, g, b, _a = base.default_value
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                if "black" in mname.lower():
                    base.default_value = (0.11, 0.12, 0.14, 1.0)
                    fixed_no_tex += 1
                elif lum < 0.04 or lum > 0.88:
                    base.default_value = fallback_col
                    fixed_no_tex += 1

        alpha_inp = bsdf.inputs.get("Alpha")
        alpha_linked = bool(alpha_inp and alpha_inp.is_linked)
        if MASK_MAT_RE.search(mname):
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP"
            if hasattr(mat, "alpha_threshold"):
                mat.alpha_threshold = 0.42
            forced_mask += 1
        elif alpha_linked or (hasattr(mat, "blend_method") and mat.blend_method == "BLEND"):
            if KEEP_BLEND_MAT_RE.search(mname) and has_tex:
                if hasattr(mat, "blend_method"):
                    mat.blend_method = "BLEND"
            else:
                disconnect_input(mat, bsdf, "Alpha", 1.0)
                if hasattr(mat, "blend_method"):
                    mat.blend_method = "OPAQUE"
                forced_opaque += 1
        else:
            if hasattr(mat, "blend_method"):
                mat.blend_method = "OPAQUE"

        mat.use_backface_culling = False

    return junk_mat_names, fixed_no_tex, forced_mask, forced_opaque


def bake_numpy_vertex_ao(mesh_obj):
    """Vertex AO + shading diurno hemisférico vetorizado em NumPy (milissegundos por mesh!).
    Dá definição nítida de planos (topo/lados/base de caixas e paredes) sem custo na GPU."""
    me = mesh_obj.data
    n_verts = len(me.vertices)
    if n_verts == 0:
        return

    while len(me.color_attributes) > 0:
        me.color_attributes.remove(me.color_attributes[0])

    # Lê normais dos vértices (Z-up interno do Blender)
    normals = np.empty(n_verts * 3, dtype=np.float32)
    me.vertices.foreach_get("normal", normals)
    normals = normals.reshape((n_verts, 3))

    # Direção solar limpa (iluminação diurna de topo-frente) + contraste de planos ortogonais
    sun_dir = np.array([0.45, 0.35, 0.82], dtype=np.float32)
    sun_dir /= np.linalg.norm(sun_dir)

    nz = normals[:, 2]
    sun_dot = np.clip(normals @ sun_dir, -1.0, 1.0)

    # Topo recebe luz cheia (~1.0), paredes recebem contraste sutil (0.86-0.96), faces para baixo (0.76-0.84)
    hemi = 0.89 + 0.11 * np.clip(nz, -1.0, 1.0)
    directional = 0.94 + 0.06 * sun_dot
    shade = np.clip(hemi * directional, 0.76, 1.0)

    # Grava direto no color_attribute de domínio POINT (muito mais leve e rápido que CORNER!)
    attr = me.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    rgba = np.empty((n_verts, 4), dtype=np.float32)
    rgba[:, 0] = shade
    rgba[:, 1] = shade * 0.994
    rgba[:, 2] = shade * 0.984
    rgba[:, 3] = 1.0
    attr.data.foreach_set("color", rgba.ravel())
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0


def main():
    t0 = time.time()
    in_path, out_path, map_name = parse_args()
    log(f"[blender] 1/5 Importando {in_path} ({map_name})...")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=in_path)
    log(f"[blender] Importado em {time.time() - t0:.1f}s ({len(bpy.data.objects)} objetos)")

    # 1) Remove luzes e câmeras
    removed_lights = 0
    for obj in list(bpy.data.objects):
        if obj.type in ("LIGHT", "CAMERA"):
            bpy.data.objects.remove(obj, do_unlink=True)
            removed_lights += 1

    # 2) Materiais limpos
    junk_mat_names, fixed_no_tex, forced_mask, forced_opaque = clean_and_style_materials(map_name)
    log(f"[blender] 2/5 Materiais ok (junk={len(junk_mat_names)}, noTex={fixed_no_tex}, mask={forced_mask}, opaque={forced_opaque})")

    # 3) Remove objetos lixo
    removed_junk = 0
    mesh_objs = []
    for obj in list(bpy.data.objects):
        if obj.type != "MESH" or not obj.data or len(obj.data.polygons) == 0:
            continue
        mats = [m.name for m in obj.data.materials if m]
        is_protected = bool(PROTECTED_PROP_RE.search(obj.name or "")) and not is_junk_name(obj.name or "")
        all_mats_junk = bool(mats) and all(m in junk_mat_names for m in mats)
        if (is_junk_name(obj.name) and not is_protected) or all_mats_junk:
            bpy.data.objects.remove(obj, do_unlink=True)
            removed_junk += 1
            continue
        if any(m in junk_mat_names for m in mats):
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            junk_slots = {idx for idx, m in enumerate(obj.data.materials) if m and m.name in junk_mat_names}
            del_faces = [f for f in bm.faces if f.material_index in junk_slots]
            if del_faces:
                bmesh.ops.delete(bm, geom=del_faces, context="FACES")
                bm.to_mesh(obj.data)
            bm.free()
            if len(obj.data.polygons) == 0:
                bpy.data.objects.remove(obj, do_unlink=True)
                removed_junk += 1
                continue
        mesh_objs.append(obj)

    # 4) Remove 3D Skybox distante
    bpy.context.view_layer.update()
    centers_x, centers_y, centers_z = [], [], []
    obj_bounds = {}
    for obj in mesh_objs:
        center, size = get_world_bbox_center_and_size(obj)
        obj_bounds[obj.name] = (center, size)
        if 0.4 <= max(size) <= 90.0:
            centers_x.append(center[0])
            centers_y.append(center[1])
            centers_z.append(center[2])

    removed_skybox = 0
    if centers_x:
        med_x = statistics.median(centers_x)
        med_y = statistics.median(centers_y)
        med_z = statistics.median(centers_z)
        kept = []
        for obj in mesh_objs:
            (cx, cy, cz), (sx, sy, sz) = obj_bounds[obj.name]
            dist_xy = math.hypot(cx - med_x, cy - med_y)
            max_dim = max(sx, sy, sz)
            if dist_xy > 175.0 or max_dim > 260.0 or cz < med_z - 70.0 or cz > med_z + 95.0:
                bpy.data.objects.remove(obj, do_unlink=True)
                removed_skybox += 1
            else:
                kept.append(obj)
        mesh_objs = kept

    log(f"[blender] 3/4 Limpeza ok (lixo={removed_junk}, skybox={removed_skybox}, luzes={removed_lights}, restaram={len(mesh_objs)} meshes)")

    # Reduz polígonos apenas nos meshes pesados (>= 3500 polys) quando o mapa bruto for muito denso (> 1.4M polys)
    total_polys = sum(len(o.data.polygons) for o in mesh_objs if o.data)
    if total_polys > 1400000:
        heavy = [o for o in mesh_objs if o.data and len(o.data.polygons) >= 3500]
        target_polys = 420000
        ratio_base = max(0.14, min(0.60, target_polys / total_polys))
        log(f"[blender] Mapa muito denso ({total_polys} polys). Decimando {len(heavy)} meshes grandes (ratio={ratio_base:.2f})...")
        for obj in heavy:
            mname = obj.data.materials[0].name if len(obj.data.materials) > 0 and obj.data.materials[0] else obj.name
            is_prot = bool(re.search(r"crate|box|door|dumpster|pallet|car|bomb|sandbag|container|train_railcar", mname, re.IGNORECASE))
            r = min(0.75, ratio_base * (1.45 if is_prot else 0.85))
            if r >= 0.88:
                continue
            mod = obj.modifiers.new("HLTPC_Decimate", "DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = r
            with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj]):
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception:
                    obj.modifiers.remove(mod)

    # Redimensiona texturas gigantes (>512px) antes do export para nunca estourar limite de 2 GiB do Node
    for img in list(bpy.data.images):
        try:
            w, h = img.size[0], img.size[1]
            if w > 512 or h > 512:
                scale_f = 512.0 / max(w, h)
                img.scale(max(16, int(w * scale_f)), max(16, int(h * scale_f)))
        except Exception:
            pass

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    t_exp = time.time()
    log(f"[blender] 4/4 Exportando {out_path}...")
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=78,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_animations=False,
        export_vertex_color="NONE",
        export_all_vertex_colors=False,
    )

    size_mb = os.path.getsize(out_path) / (1024 * 1024)
    log(f"[blender] CONCLUÍDO {map_name}: {size_mb:.2f} MB em {time.time() - t0:.1f}s (export={time.time() - t_exp:.1f}s)")


if __name__ == "__main__":
    main()
