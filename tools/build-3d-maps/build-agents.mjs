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

// Clipes oficiais da Valve para 3ª Pessoa (locomoção 4 direções + agachado + no ar para rifle, pistol e knife)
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
  "animation/anims/world/knife/_default_knife/inair_stand_knife"
];

// Clipes oficiais da Valve para 1ª Pessoa (luvas + braços reais: idle, draw, shoot, reload, plant!)
const FP_ANIMS = [
  "animation/anims/viewmodel/pistol/pistol_glock18/idle_glock",
  "animation/anims/viewmodel/pistol/pistol_glock18/draw_glock",
  "animation/anims/viewmodel/pistol/pistol_glock18/shoot1_glock",
  "animation/anims/viewmodel/pistol/pistol_glock18/reload_glock",
  "animation/anims/viewmodel/pistol/pistol_hkp2000/idle_hkp",
  "animation/anims/viewmodel/pistol/pistol_hkp2000/draw_hkp",
  "animation/anims/viewmodel/pistol/pistol_hkp2000/shoot1_hkp",
  "animation/anims/viewmodel/pistol/pistol_hkp2000/reload_hkp",
  "animation/anims/viewmodel/pistol/pistol_deagle/idle_deagle",
  "animation/anims/viewmodel/pistol/pistol_deagle/draw_deagle",
  "animation/anims/viewmodel/pistol/pistol_deagle/shoot1_deagle",
  "animation/anims/viewmodel/pistol/pistol_deagle/reload_deagle",
  "animation/anims/viewmodel/rifle/rifle_ak/idle_ak",
  "animation/anims/viewmodel/rifle/rifle_ak/draw_ak",
  "animation/anims/viewmodel/rifle/rifle_ak/shoot1_ak",
  "animation/anims/viewmodel/rifle/rifle_ak/reload_ak",
  "animation/anims/viewmodel/rifle/rifle_m4a4/idle_m4a4",
  "animation/anims/viewmodel/rifle/rifle_m4a4/draw_m4a4",
  "animation/anims/viewmodel/rifle/rifle_m4a4/shoot1_m4a4",
  "animation/anims/viewmodel/rifle/rifle_m4a4/reload_m4a4",
  "animation/anims/viewmodel/rifle/rifle_awp/idle_awp",
  "animation/anims/viewmodel/rifle/rifle_awp/draw_awp",
  "animation/anims/viewmodel/rifle/rifle_awp/shoot1_awp",
  "animation/anims/viewmodel/rifle/rifle_awp/reload_awp",
  "animation/anims/viewmodel/knife/_default_knife/idle_knife",
  "animation/anims/viewmodel/knife/_default_knife/draw_knife",
  "animation/anims/viewmodel/knife/knife_default_t/idle_default_t",
  "animation/anims/viewmodel/knife/knife_default_t/draw_default_t",
  "animation/anims/viewmodel/grenade/_default_grenade/idle_grenade",
  "animation/anims/viewmodel/grenade/_default_grenade/draw_grenade",
  "animation/anims/viewmodel/grenade/_default_grenade/throw_overhand_grenade",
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
    resample({ tolerance: 0.002 }),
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
