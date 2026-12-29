import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const S2V_EXE =
  process.env.HLTPC_S2V_EXE ||
  "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/s2v-cli/Source2Viewer-CLI.exe";
const CSGO_DIR =
  process.env.HLTPC_CSGO_DIR ||
  "C:/Program Files (x86)/Steam/steamapps/common/Counter-Strike Global Offensive/game/csgo";
const VPK_PATH = path.join(CSGO_DIR, "pak01_dir.vpk");
const GLTF_TOOLS_DIR = "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/gltf-tools";
const RAW_DIR = "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/agents_v2_raw";
const OUT_DIR = path.join(REPO_ROOT, "assets", "agents-3d");

const requireFromTools = createRequire(path.join(GLTF_TOOLS_DIR, "package.json"));
const { NodeIO } = requireFromTools("@gltf-transform/core");
const { ALL_EXTENSIONS } = requireFromTools("@gltf-transform/extensions");
const { dedup, prune, resample, textureCompress, meshopt } = requireFromTools("@gltf-transform/functions");
const { MeshoptEncoder, MeshoptDecoder } = requireFromTools("meshoptimizer");
const sharp = requireFromTools("sharp");

fs.mkdirSync(RAW_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

// Clipes oficiais da Valve para 3ª Pessoa (locomoção 4 direções + agachado + no ar + C4 plantando + granadas!)
const WORLD_ANIMS = [
  "animation/anims/world/rifle/_default_rifle/idle_rifle",
  "animation/anims/world/rifle/_default_rifle/run_n_rifle",
  "animation/anims/world/rifle/_default_rifle/run_s_rifle",
  "animation/anims/world/rifle/_default_rifle/run_e_rifle",
  "animation/anims/world/rifle/_default_rifle/run_w_rifle",
  "animation/anims/world/rifle/_default_rifle/idle_crouch_rifle",
  "animation/anims/world/rifle/_default_rifle/crouch_n_rifle",
  "animation/anims/world/rifle/_default_rifle/inair_stand_rifle",
  "animation/anims/world/pistol/_default_pistol/idle_pistol",
  "animation/anims/world/pistol/_default_pistol/run_n_pistol",
  "animation/anims/world/pistol/_default_pistol/run_s_pistol",
  "animation/anims/world/pistol/_default_pistol/run_e_pistol",
  "animation/anims/world/pistol/_default_pistol/run_w_pistol",
  "animation/anims/world/pistol/_default_pistol/idle_crouch_pistol",
  "animation/anims/world/pistol/_default_pistol/crouch_n_pistol",
  "animation/anims/world/pistol/_default_pistol/inair_stand_pistol",
  "animation/anims/world/knife/_default_knife/idle_knife",
  "animation/anims/world/knife/_default_knife/run_n_knife",
  "animation/anims/world/knife/_default_knife/idle_crouch_knife",
  "animation/anims/world/knife/_default_knife/crouch_n_knife",
  "animation/anims/world/knife/_default_knife/inair_stand_knife",
  "animation/anims/world/equipment/c4/idle_c4",
  "animation/anims/world/equipment/c4/idle_crouch_c4",
  "animation/anims/world/equipment/c4/planting",
  "animation/anims/world/equipment/c4/planting_crouch",
  "animation/anims/world/grenade/_default_grenade/idle_grenade",
  "animation/anims/world/grenade/grenade_molotov/idle_molotov"
];

// Clipes oficiais 1-para-1 da Valve para 1ª Pessoa (cada arma com sua pose exata nas 2 mãos!)
const FP_ANIMS = [
  // Pistolas
  "animation/anims/viewmodel/pistol/_default_pistol/idle_pistol",
  "animation/anims/viewmodel/pistol/_default_pistol/draw_silenced_pistol",
  "animation/anims/viewmodel/pistol/_default_pistol/shoot1_pistol",
  "animation/anims/viewmodel/pistol/_default_pistol/reload_pistol",
  "animation/anims/viewmodel/pistol/pistol_glock18/idle_glock",
  "animation/anims/viewmodel/pistol/pistol_glock18/draw_glock",
  "animation/anims/viewmodel/pistol/pistol_glock18/shoot1_glock",
  "animation/anims/viewmodel/pistol/pistol_glock18/reload_glock",
  "animation/anims/viewmodel/pistol/pistol_hkp2000/idle_hkp",
  "animation/anims/viewmodel/pistol/pistol_hkp2000/draw_hkp",
  "animation/anims/viewmodel/pistol/pistol_hkp2000/shoot1_hkp",
  "animation/anims/viewmodel/pistol/pistol_hkp2000/reload_hkp",
  "animation/anims/viewmodel/pistol/pistol_p250/idle_p250",
  "animation/anims/viewmodel/pistol/pistol_p250/draw_p250",
  "animation/anims/viewmodel/pistol/pistol_p250/shoot1_p250",
  "animation/anims/viewmodel/pistol/pistol_p250/reload_p250",
  "animation/anims/viewmodel/pistol/pistol_fiveseven/idle_fiveseven",
  "animation/anims/viewmodel/pistol/pistol_fiveseven/draw_fiveseven",
  "animation/anims/viewmodel/pistol/pistol_fiveseven/shoot1_fiveseven",
  "animation/anims/viewmodel/pistol/pistol_fiveseven/reload_fiveseven",
  "animation/anims/viewmodel/pistol/pistol_tec9/idle_tec9",
  "animation/anims/viewmodel/pistol/pistol_tec9/draw_tec9",
  "animation/anims/viewmodel/pistol/pistol_tec9/shoot1_tec9",
  "animation/anims/viewmodel/pistol/pistol_tec9/reload_tec9",
  "animation/anims/viewmodel/pistol/pistol_cz75a/idle_cz75a",
  "animation/anims/viewmodel/pistol/pistol_cz75a/draw_cz75a",
  "animation/anims/viewmodel/pistol/pistol_cz75a/shoot1_cz75a",
  "animation/anims/viewmodel/pistol/pistol_cz75a/reload_cz75a",
  "animation/anims/viewmodel/pistol/pistol_deagle/idle_deagle",
  "animation/anims/viewmodel/pistol/pistol_deagle/draw_deagle",
  "animation/anims/viewmodel/pistol/pistol_deagle/shoot1_deagle",
  "animation/anims/viewmodel/pistol/pistol_deagle/reload_deagle",
  "animation/anims/viewmodel/pistol/pistol_elite/idle_elite",
  "animation/anims/viewmodel/pistol/pistol_elite/draw_elite",
  "animation/anims/viewmodel/pistol/pistol_elite/shoot_right1_elite",
  "animation/anims/viewmodel/pistol/pistol_elite/reload_elite",
  "animation/anims/viewmodel/pistol/pistol_revolver/idle_revolver",
  "animation/anims/viewmodel/pistol/pistol_revolver/draw_revolver",
  "animation/anims/viewmodel/pistol/pistol_revolver/shoot1_revolver",
  "animation/anims/viewmodel/pistol/pistol_taser/idle_taser",
  "animation/anims/viewmodel/pistol/pistol_taser/draw_taser",
  "animation/anims/viewmodel/pistol/pistol_taser/shoot1_taser",
  // Rifles & Snipers
  "animation/anims/viewmodel/rifle/_default_rifle/idle_rifle",
  "animation/anims/viewmodel/rifle/_default_rifle/draw_rifle",
  "animation/anims/viewmodel/rifle/_default_rifle/shoot1_rifle",
  "animation/anims/viewmodel/rifle/_default_rifle/reload_rifle",
  "animation/anims/viewmodel/rifle/rifle_ak/idle_ak",
  "animation/anims/viewmodel/rifle/rifle_ak/draw_ak",
  "animation/anims/viewmodel/rifle/rifle_ak/shoot1_ak",
  "animation/anims/viewmodel/rifle/rifle_ak/reload_ak",
  "animation/anims/viewmodel/rifle/rifle_m4a4/idle_m4a4",
  "animation/anims/viewmodel/rifle/rifle_m4a4/draw_m4a4",
  "animation/anims/viewmodel/rifle/rifle_m4a4/shoot1_m4a4",
  "animation/anims/viewmodel/rifle/rifle_m4a4/reload_m4a4",
  "animation/anims/viewmodel/rifle/rifle_famas/idle_famas",
  "animation/anims/viewmodel/rifle/rifle_famas/draw_famas",
  "animation/anims/viewmodel/rifle/rifle_famas/shoot1_famas",
  "animation/anims/viewmodel/rifle/rifle_famas/reload_famas",
  "animation/anims/viewmodel/rifle/rifle_galilar/idle_galilar",
  "animation/anims/viewmodel/rifle/rifle_galilar/draw_galilar",
  "animation/anims/viewmodel/rifle/rifle_galilar/shoot1_galilar",
  "animation/anims/viewmodel/rifle/rifle_galilar/reload_galilar",
  "animation/anims/viewmodel/rifle/rifle_aug/idle_aug",
  "animation/anims/viewmodel/rifle/rifle_aug/draw_aug",
  "animation/anims/viewmodel/rifle/rifle_aug/shoot1_aug",
  "animation/anims/viewmodel/rifle/rifle_sg556/idle_sg556",
  "animation/anims/viewmodel/rifle/rifle_sg556/draw_sg556",
  "animation/anims/viewmodel/rifle/rifle_sg556/shoot1_sg556",
  "animation/anims/viewmodel/rifle/rifle_awp/idle_awp",
  "animation/anims/viewmodel/rifle/rifle_awp/draw_awp",
  "animation/anims/viewmodel/rifle/rifle_awp/shoot1_awp",
  "animation/anims/viewmodel/rifle/rifle_awp/reload_awp",
  "animation/anims/viewmodel/rifle/rifle_ssg08/idle_ssg08",
  "animation/anims/viewmodel/rifle/rifle_ssg08/draw_ssg08",
  "animation/anims/viewmodel/rifle/rifle_ssg08/shoot1_ssg08",
  "animation/anims/viewmodel/rifle/rifle_ssg08/reload_ssg08",
  "animation/anims/viewmodel/rifle/rifle_scar20/idle_scar20",
  "animation/anims/viewmodel/rifle/rifle_scar20/draw_scar20",
  "animation/anims/viewmodel/rifle/rifle_g3sg1/idle1_g3sg1",
  "animation/anims/viewmodel/rifle/rifle_g3sg1/draw_g3sg1",
  // SMGs
  "animation/anims/viewmodel/rifle/rifle_mac10/idle_mac10",
  "animation/anims/viewmodel/rifle/rifle_mac10/draw_mac10",
  "animation/anims/viewmodel/rifle/rifle_mac10/shoot1_mac10",
  "animation/anims/viewmodel/rifle/rifle_mac10/reload_mac10",
  "animation/anims/viewmodel/rifle/rifle_mp9/idle_mp9",
  "animation/anims/viewmodel/rifle/rifle_mp9/draw_mp9",
  "animation/anims/viewmodel/rifle/rifle_mp9/shoot1_mp9",
  "animation/anims/viewmodel/rifle/rifle_mp9/reload_mp9",
  "animation/anims/viewmodel/rifle/rifle_mp7/idle_mp7",
  "animation/anims/viewmodel/rifle/rifle_mp7/draw_mp7",
  "animation/anims/viewmodel/rifle/rifle_mp7/shoot1_mp7",
  "animation/anims/viewmodel/rifle/rifle_mp7/reload_mp7",
  "animation/anims/viewmodel/rifle/rifle_mp5sd/idle_mp5sd",
  "animation/anims/viewmodel/rifle/rifle_mp5sd/draw_mp5sd",
  "animation/anims/viewmodel/rifle/rifle_mp5sd/shoot1_mp5sd",
  "animation/anims/viewmodel/rifle/rifle_ump45/idle_ump45",
  "animation/anims/viewmodel/rifle/rifle_ump45/draw_ump45",
  "animation/anims/viewmodel/rifle/rifle_ump45/shoot1_ump45",
  "animation/anims/viewmodel/rifle/rifle_ump45/reload_ump45",
  "animation/anims/viewmodel/rifle/rifle_p90/idle_p90",
  "animation/anims/viewmodel/rifle/rifle_p90/draw_p90",
  "animation/anims/viewmodel/rifle/rifle_p90/shoot1_p90",
  "animation/anims/viewmodel/rifle/rifle_bizon/idle_bizon",
  "animation/anims/viewmodel/rifle/rifle_bizon/draw_bizon",
  // Shotguns & Heavy
  "animation/anims/viewmodel/rifle/rifle_nova/idle_nova",
  "animation/anims/viewmodel/rifle/rifle_nova/draw_nova",
  "animation/anims/viewmodel/rifle/rifle_xm1014/idle_xm1014",
  "animation/anims/viewmodel/rifle/rifle_xm1014/draw_xm1014",
  "animation/anims/viewmodel/rifle/rifle_xm1014/shoot1_xm1014",
  "animation/anims/viewmodel/rifle/rifle_mag7/idle_mag7",
  "animation/anims/viewmodel/rifle/rifle_mag7/draw_mag7",
  "animation/anims/viewmodel/rifle/rifle_sawedoff/idle_sawedoff",
  "animation/anims/viewmodel/rifle/rifle_sawedoff/draw_sawedoff",
  "animation/anims/viewmodel/rifle/rifle_m249/idle1_m249",
  "animation/anims/viewmodel/rifle/rifle_negev/idle_negev",
  // Facas
  "animation/anims/viewmodel/knife/_default_knife/idle_knife",
  "animation/anims/viewmodel/knife/_default_knife/draw_knife",
  "animation/anims/viewmodel/knife/knife_default_t/idle_default_t",
  "animation/anims/viewmodel/knife/knife_default_t/draw_default_t",
  "animation/anims/viewmodel/knife/knife_karambit/idle1_karambit",
  "animation/anims/viewmodel/knife/knife_karambit/draw_karambit",
  "animation/anims/viewmodel/knife/knife_butterfly/idle1_butterfly",
  "animation/anims/viewmodel/knife/knife_butterfly/draw_butterfly",
  "animation/anims/viewmodel/knife/knife_m9/idle1_m9",
  "animation/anims/viewmodel/knife/knife_m9/draw_m9",
  "animation/anims/viewmodel/knife/knife_bayonet/idle1_bayonet",
  "animation/anims/viewmodel/knife/knife_bayonet/draw_bayonet",
  "animation/anims/viewmodel/knife/knife_skeleton/idle1_skeleton",
  "animation/anims/viewmodel/knife/knife_skeleton/draw_skeleton",
  "animation/anims/viewmodel/knife/knife_talon/idle1_talon",
  "animation/anims/viewmodel/knife/knife_talon/draw_talon",
  "animation/anims/viewmodel/knife/knife_css/idle1_css",
  "animation/anims/viewmodel/knife/knife_css/draw_css",
  "animation/anims/viewmodel/knife/knife_tactical/idle1_tactical",
  "animation/anims/viewmodel/knife/knife_tactical/draw_tactical",
  "animation/anims/viewmodel/knife/knife_flip/idle1_flip",
  "animation/anims/viewmodel/knife/knife_flip/draw_flip",
  // Granadas (cada tipo com sua pegada exata — incluindo Molotov com 2 mãos!)
  "animation/anims/viewmodel/grenade/_default_grenade/idle_grenade",
  "animation/anims/viewmodel/grenade/_default_grenade/draw_grenade",
  "animation/anims/viewmodel/grenade/_default_grenade/throw_overhand_grenade",
  "animation/anims/viewmodel/grenade/grenade_smokegrenade/idle_smoke",
  "animation/anims/viewmodel/grenade/grenade_smokegrenade/draw_smoke",
  "animation/anims/viewmodel/grenade/grenade_smokegrenade/throw_overhand_smoke",
  "animation/anims/viewmodel/grenade/grenade_flashbang/idle_flashbang",
  "animation/anims/viewmodel/grenade/grenade_flashbang/draw_flashbang",
  "animation/anims/viewmodel/grenade/grenade_flashbang/throw_overhand_flashbang",
  "animation/anims/viewmodel/grenade/grenade_hegrenade/idle_hegrenade",
  "animation/anims/viewmodel/grenade/grenade_hegrenade/draw_hegrenade",
  "animation/anims/viewmodel/grenade/grenade_hegrenade/throw_overhand_hegrenade",
  "animation/anims/viewmodel/grenade/grenade_molotov/idle_molotov",
  "animation/anims/viewmodel/grenade/grenade_molotov/draw_molotov",
  "animation/anims/viewmodel/grenade/grenade_molotov/throw_overhand_molotov",
  "animation/anims/viewmodel/grenade/grenade_incendiary/idle_incendiary",
  "animation/anims/viewmodel/grenade/grenade_incendiary/draw_incendiary",
  "animation/anims/viewmodel/grenade/grenade_incendiary/throw_overhand_incendiary",
  // C4 (incluindo plant_c4 digitando o código!)
  "animation/anims/viewmodel/equipment/c4/idle_c4",
  "animation/anims/viewmodel/equipment/c4/draw_c4",
  "animation/anims/viewmodel/equipment/c4/plant_c4"
];

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

async function buildSkinnedAsset({ label, vmdl, meshList, animList, outName, texSize = 512 }) {
  const rawGlb = path.join(RAW_DIR, `raw_${outName}`);
  const finalGlb = path.join(OUT_DIR, outName);

  console.log(`[agents] Extraindo ${label} (${animList.length} animações oficiais CS2)...`);
  const r = spawnSync(
    S2V_EXE,
    [
      "-i", VPK_PATH,
      "--game", CSGO_DIR,
      "-f", vmdl,
      "-o", rawGlb,
      "--gltf_export_format", "glb",
      "--gltf_export_materials",
      "--gltf_textures_adapt",
      "--gltf_mesh_list", meshList.join(","),
      "--gltf_animation_list", animList.join(","),
      "-q"
    ],
    { encoding: "utf8", windowsHide: true }
  );
  if (r.status !== 0 || !fs.existsSync(rawGlb)) {
    throw new Error(`S2V falhou para ${label}: ${r.stderr || r.stdout}`);
  }

  const doc = await io.read(rawGlb);

  // Remove qualquer mesh fantasma sem nome (anexos vazios do VMDL que não pertencem ao meshList)
  for (const node of doc.getRoot().listNodes()) {
    const m = node.getMesh();
    if (m && !m.getName()) {
      node.setMesh(null);
      node.setSkin(null);
    }
  }

  // DESAMBIGUAÇÃO CRÍTICA PARA THREE.JS AnimationMixer + SkeletonUtils.clone:
  // No Source 2, cada arma anexada ao skeleton de 1ª pessoa tem filhos com nomes repetidos
  // (`weapon`, `weapon_offset`, `weapon_hand_r`, `weapon_hand_l`, `molotov`).
  // Renomear com prefixo único (`knife_butterfly__weapon_offset`, `molotov__bottle`, `molotov__lighter`, etc.)
  // garante que o AnimationMixer anime 100% o nó exato de cada arma sem colisão!
  const scene = doc.getRoot().listScenes()[0];
  if (scene) {
    const renameSubtree = (node, prefix) => {
      for (const child of node.listChildren()) {
        const rawName = child.getName() || "node";
        const cleanName = prefix === "molotov" && rawName === "molotov" ? "bottle" : rawName;
        child.setName(`${prefix}__${cleanName}`);
        renameSubtree(child, prefix);
      }
    };
    for (const top of scene.listChildren()) {
      const topName = top.getName() || "";
      if (!topName || /^(ctm_|tm_)/i.test(topName) || top.getMesh()) continue;
      renameSubtree(top, topName);
    }
  }

  // Encurta nomes das animações para a parte final limpa (ex: "run_n_rifle", "draw_glock")
  for (const anim of doc.getRoot().listAnimations()) {
    const parts = anim.getName().split("/");
    anim.setName(parts[parts.length - 1]);
  }

  for (const mat of doc.getRoot().listMaterials()) {
    mat.setOcclusionTexture(null);
    mat.setRoughnessFactor(Math.max(0.55, mat.getRoughnessFactor()));
    mat.setMetallicFactor(Math.min(0.28, mat.getMetallicFactor()));
  }

  await doc.transform(
    dedup(),
    resample({ tolerance: 0.004 }),
    prune({ keepLeaves: true }),
    textureCompress({ encoder: sharp, targetFormat: "webp", slots: /^(baseColorTexture)$/, resize: [texSize, texSize], quality: 82 }),
    textureCompress({ encoder: sharp, targetFormat: "webp", slots: /^(normalTexture|metallicRoughnessTexture)$/, resize: [Math.min(256, texSize), Math.min(256, texSize)], quality: 72 }),
    prune({ keepLeaves: true }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" })
  );

  await io.write(finalGlb, doc);
  const kb = (fs.statSync(finalGlb).size / 1024).toFixed(1);
  const animCount = doc.getRoot().listAnimations().length;
  const meshNames = doc.getRoot().listMeshes().map((m) => m.getName()).filter(Boolean);
  console.log(`[agents] OK ${outName.padEnd(10)} ${kb.padStart(7)} KB | anims=${animCount} | meshes=[${meshNames.join(", ")}]`);
}

await buildSkinnedAsset({
  label: "CT SAS (3ª Pessoa Animado)",
  vmdl: "agents/models/ctm_sas/ctm_sas.vmdl_c",
  meshList: ["thirdperson_body", "thirdperson_default_gloves", "defusekit"],
  animList: WORLD_ANIMS,
  outName: "ct.glb",
  texSize: 512
});

await buildSkinnedAsset({
  label: "TR Phoenix (3ª Pessoa Animado)",
  vmdl: "agents/models/tm_phoenix/tm_phoenix.vmdl_c",
  meshList: ["thirdperson_body", "thirdperson_default_gloves"],
  animList: WORLD_ANIMS,
  outName: "t.glb",
  texSize: 512
});

await buildSkinnedAsset({
  label: "CT SAS Braços/Luvas (1ª Pessoa Animado)",
  vmdl: "agents/models/ctm_sas/ctm_sas.vmdl_c",
  meshList: ["firstperson_default_gloves_arms", "firstperson_sleeves"],
  animList: FP_ANIMS,
  outName: "fp_ct.glb",
  texSize: 512
});

await buildSkinnedAsset({
  label: "TR Phoenix Braços/Luvas (1ª Pessoa Animado)",
  vmdl: "agents/models/tm_phoenix/tm_phoenix.vmdl_c",
  meshList: ["firstperson_default_gloves_arms", "firstperson_sleeves"],
  animList: FP_ANIMS,
  outName: "fp_t.glb",
  texSize: 512
});

fs.rmSync(RAW_DIR, { recursive: true, force: true });
console.log("[agents] Todos os 4 modelos oficiais animados do CS2 gerados!");
