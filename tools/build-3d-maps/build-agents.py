import sys
import os
import bpy
import bmesh
from mathutils import Vector

# ============================================================================
# HLTPC — Agentes Oficiais CS2 (CT SAS & TR Phoenix) no Blender 5.3
# - Remove a arma fixa (M4/AK) para acoplarmos a arma 3D real do jogador no Three.js!
# - Cria nó vazio WeaponAnchor na posição exata do punho direito
# - Separa AgentLegs + AgentUpper (pivô na cintura) para pitch + crouch (duck) reais
# ============================================================================

def parse_args():
    argv = sys.argv
    args = argv[argv.index("--") + 1 :]
    return args[0], args[1], args[2]


def find_principled(mat):
    if not mat or not mat.node_tree:
        return None
    for n in mat.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            return n
    return None


def main():
    in_glb, out_glb, side = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=in_glb)

    for obj in list(bpy.data.objects):
        if obj.type != "MESH":
            bpy.data.objects.remove(obj, do_unlink=True)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Mede e escala para altura oficial CS2 (1.78m)
    pts = [Vector(c) for c in obj.bound_box]
    min_z = min(p.z for p in pts)
    max_z = max(p.z for p in pts)
    cx = (min(p.x for p in pts) + max(p.x for p in pts)) * 0.5
    cy = (min(p.y for p in pts) + max(p.y for p in pts)) * 0.5
    scale = 1.78 / max(0.01, max_z - min_z)

    me = obj.data
    for v in me.vertices:
        v.co.x = (v.co.x - cx) * scale
        v.co.y = (v.co.y - cy) * scale
        v.co.z = (v.co.z - min_z) * scale
    me.update()

    # Calcula o centro da arma original para posicionar o WeaponAnchor, depois remove os polígonos da arma fixa!
    weapon_mat_indices = {i for i, m in enumerate(me.materials) if m and ("weapon" in m.name.lower() or "m4a1" in m.name.lower() or "ak47" in m.name.lower())}
    anchor_pos = Vector((0.14, 0.24, 1.24))
    if weapon_mat_indices:
        bm_w = bmesh.new()
        bm_w.from_mesh(me)
        w_faces = [f for f in bm_w.faces if f.material_index in weapon_mat_indices]
        if w_faces:
            xs = [v.co.x for f in w_faces for v in f.verts]
            ys = [v.co.y for f in w_faces for v in f.verts]
            zs = [v.co.z for f in w_faces for v in f.verts]
            anchor_pos = Vector(((min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5))
            bmesh.ops.delete(bm_w, geom=w_faces, context="FACES")
            bm_w.to_mesh(me)
        bm_w.free()

    # Limpa materiais preservando BaseColor nítido
    for mat in bpy.data.materials:
        bsdf = find_principled(mat)
        if not bsdf:
            continue
        for slot in ("Normal", "Metallic", "Roughness"):
            inp = bsdf.inputs.get(slot)
            if inp and inp.is_linked:
                for l in list(inp.links):
                    mat.node_tree.links.remove(l)
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = 0.74
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = 0.12
        mat.use_backface_culling = False

    # Decima suavemente para ~7.5k tris preservando silhueta e UVs
    poly_count = len(me.polygons)
    if poly_count > 8000:
        mod = obj.modifiers.new("HLTPC_AgentDecimate", "DECIMATE")
        mod.ratio = min(0.32, 7500.0 / poly_count)
        bpy.ops.object.modifier_apply(modifier=mod.name)

    waist_z = 0.90
    legs_mat_indices = {i for i, m in enumerate(obj.data.materials) if m and "leg" in m.name.lower()}

    def make_part(name, keep_upper, pivot_z):
        new_mesh = obj.data.copy()
        new_mesh.name = name
        new_obj = bpy.data.objects.new(name, new_mesh)
        bpy.context.collection.objects.link(new_obj)
        bm = bmesh.new()
        bm.from_mesh(new_mesh)
        to_del = []
        for f in bm.faces:
            fc = f.calc_center_median()
            is_leg = (f.material_index in legs_mat_indices and fc.z < 1.02) or (fc.z < waist_z)
            if keep_upper and is_leg:
                to_del.append(f)
            elif (not keep_upper) and (not is_leg):
                to_del.append(f)
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context="FACES")
        if pivot_z != 0.0:
            for v in bm.verts:
                v.co.z -= pivot_z
        bm.to_mesh(new_mesh)
        bm.free()
        new_obj.location = (0.0, 0.0, pivot_z)
        return new_obj

    legs_obj = make_part("AgentLegs", False, 0.0)
    upper_obj = make_part("AgentUpper", True, waist_z)

    # Cria Empty WeaponAnchor filho de AgentUpper na posição exata da arma original
    anchor = bpy.data.objects.new("WeaponAnchor", None)
    bpy.context.collection.objects.link(anchor)
    anchor.parent = upper_obj
    anchor.location = (anchor_pos.x, anchor_pos.y, anchor_pos.z - waist_z)

    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    os.makedirs(os.path.dirname(os.path.abspath(out_glb)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_animations=False,
    )
    print(f"[agent] {side} OK: legs={len(legs_obj.data.polygons)}, upper={len(upper_obj.data.polygons)}, anchor={tuple(round(c,3) for c in anchor_pos)}", flush=True)


if __name__ == "__main__":
    main()
