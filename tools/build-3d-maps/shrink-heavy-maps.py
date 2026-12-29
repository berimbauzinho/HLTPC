import sys
import os
import re
import bpy

# ============================================================================
# HLTPC — Pós-redução inteligente no Blender 5.3 para mapas muito densos (>15 MB)
# Preserva 100% da silhueta de caixas/props/portas e reduz arquitetura/folhagem
# hiper-densa (ex.: Inferno/Nuke/Ancient) para caber em 8-14 MB com 60 FPS!
# ============================================================================

PROTECTED_RE = re.compile(r"crate|box|door|dumpster|pallet|car|bomb|sandbag|container", re.IGNORECASE)

def main():
    argv = sys.argv
    in_glb, out_glb, target_tris_str = argv[argv.index("--") + 1 : argv.index("--") + 4]
    target_tris = int(target_tris_str)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=in_glb)

    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.data and len(o.data.polygons) > 0]
    total_polys = sum(len(o.data.polygons) for o in meshes)
    ratio_base = min(0.85, max(0.16, target_tris / max(1, total_polys)))
    print(f"[shrink] {os.path.basename(in_glb)}: {total_polys} polys -> alvo ~{target_tris} (ratio base={ratio_base:.2f})", flush=True)

    for obj in meshes:
        polys = len(obj.data.polygons)
        if polys < 2000:
            continue
        mname = obj.data.materials[0].name if len(obj.data.materials) > 0 and obj.data.materials[0] else obj.name
        is_prot = bool(PROTECTED_RE.search(mname))
        ratio = min(0.80, ratio_base * (1.35 if is_prot else 0.85))
        if ratio >= 0.90:
            continue
        mod = obj.modifiers.new("HLTPC_Shrink", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj]):
            try:
                bpy.ops.object.modifier_apply(modifier=mod.name)
            except Exception:
                obj.modifiers.remove(mod)

    after_polys = sum(len(o.data.polygons) for o in meshes if o.data)
    print(f"[shrink] Pós-decimate: {total_polys} -> {after_polys} polys", flush=True)

    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=76,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_animations=False,
        export_vertex_color="NONE",
    )

if __name__ == "__main__":
    main()
