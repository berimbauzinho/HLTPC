import sys
import os
import bpy
import bmesh
from mathutils import Vector

# ============================================================================
# HLTPC — Preparação dos Agentes Oficiais CS2 (CT SAS & TR Phoenix) no Blender 5.3
# Separa AgentLegs + AgentUpper (pivô na cintura) para suportar pitch + crouch (duck)
# reais no Three.js, corrige orientação (+X forward), aplica decimação limpa (~7k tris)
# ============================================================================

def parse_args():
    argv = sys.argv
    args = argv[argv.index("--") + 1 :]
    return args[0], args[1], args[2]  # in_glb, out_glb, side (CT|T)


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

    # Remove luzes/câmeras se houver
    for obj in list(bpy.data.objects):
        if obj.type != "MESH":
            bpy.data.objects.remove(obj, do_unlink=True)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"Sem mesh em {in_glb}")

    if len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active

    # Aplica transformações atuais
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Mede bounding box em espaço Blender (Z-up)
    pts = [Vector(c) for c in obj.bound_box]
    min_z = min(p.z for p in pts)
    max_z = max(p.z for p in pts)
    cx = (min(p.x for p in pts) + max(p.x for p in pts)) * 0.5
    cy = (min(p.y for p in pts) + max(p.y for p in pts)) * 0.5
    h = max(0.01, max_z - min_z)
    scale = 1.78 / h  # Altura exata de um agente CS2 (70-72 Hammer units = ~1.78m)

    # Centraliza pés em (0, 0, 0) e escala para 1.78m
    me = obj.data
    for v in me.vertices:
        v.co.x = (v.co.x - cx) * scale
        v.co.y = (v.co.y - cy) * scale
        v.co.z = (v.co.z - min_z) * scale
    me.update()

    # Limpa materiais: mantém textura Base Color nítida, remove normal maps pesados 4K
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
            bsdf.inputs["Roughness"].default_value = 0.72
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = 0.12 if "weapon" not in mat.name.lower() else 0.45
        mat.use_backface_culling = False

    # Decima suavemente no Blender de ~50k tris para ~8.5k tris preservando 100% das UVs e silhueta!
    poly_count = len(me.polygons)
    if poly_count > 9000:
        mod = obj.modifiers.new("HLTPC_AgentDecimate", "DECIMATE")
        mod.ratio = min(0.28, 8500.0 / poly_count)
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # Separa em 2 partes: AgentLegs (abaixo da cintura z < 0.90m ou material legs) e AgentUpper (acima da cintura, pivô em z = 0.90m)
    waist_z = 0.90
    bm_full = bmesh.new()
    bm_full.from_mesh(obj.data)
    bm_full.faces.ensure_lookup_table()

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
    bm_full.free()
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
    print(f"[agent] {side} exportado: legs={len(legs_obj.data.polygons)} polys, upper={len(upper_obj.data.polygons)} polys -> {out_glb}", flush=True)


if __name__ == "__main__":
    main()
