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
const SCRATCH = "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/weapons_3d";
const GLTF_TOOLS_DIR = "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/gltf-tools";
const OUT_DIR = path.join(REPO_ROOT, "assets", "weapons-3d");

const requireFromTools = createRequire(path.join(GLTF_TOOLS_DIR, "package.json"));
const { NodeIO } = requireFromTools("@gltf-transform/core");
const { ALL_EXTENSIONS } = requireFromTools("@gltf-transform/extensions");
const { dedup, flatten, prune, weld, simplify, textureCompress, meshopt } = requireFromTools("@gltf-transform/functions");
const { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = requireFromTools("meshoptimizer");
const sharp = requireFromTools("sharp");

const WEAPONS = [
  { key: "glock18",       vmdl: "weapons/models/glock18/weapon_pist_glock18.vmdl_c" },
  { key: "usp_silencer",  vmdl: "weapons/models/usp_silencer/weapon_pist_usp_silencer.vmdl_c" },
  { key: "p250",          vmdl: "weapons/models/p250/weapon_pist_p250.vmdl_c" },
  { key: "deagle",        vmdl: "weapons/models/deagle/weapon_pist_deagle.vmdl_c" },
  { key: "ak47",          vmdl: "weapons/models/ak47/weapon_rif_ak47.vmdl_c" },
  { key: "m4a1_silencer", vmdl: "weapons/models/m4a1_silencer/weapon_rif_m4a1_silencer.vmdl_c" },
  { key: "m4a4",          vmdl: "weapons/models/m4a4/weapon_rif_m4a4.vmdl_c" },
  { key: "famas",         vmdl: "weapons/models/famas/weapon_rif_famas.vmdl_c" },
  { key: "galilar",       vmdl: "weapons/models/galilar/weapon_rif_galilar.vmdl_c" },
  { key: "awp",           vmdl: "weapons/models/awp/weapon_snip_awp.vmdl_c" },
  { key: "ssg08",         vmdl: "weapons/models/ssg08/weapon_snip_ssg08.vmdl_c" },
  { key: "mp9",           vmdl: "weapons/models/mp9/weapon_smg_mp9.vmdl_c" },
  { key: "mac10",         vmdl: "weapons/models/mac10/weapon_smg_mac10.vmdl_c" },
  { key: "c4",            vmdl: "weapons/models/c4/weapon_c4.vmdl_c" },
  { key: "smokegrenade",  vmdl: "weapons/models/grenade/smokegrenade/weapon_smokegrenade.vmdl_c" },
  { key: "flashbang",     vmdl: "weapons/models/grenade/flashbang/weapon_flashbang.vmdl_c" },
  { key: "hegrenade",     vmdl: "weapons/models/grenade/hegrenade/weapon_hegrenade.vmdl_c" },
  { key: "molotov",       vmdl: "weapons/models/grenade/molotov/weapon_molotov.vmdl_c" },
  { key: "knife_ct",       vmdl: "weapons/models/knife/knife_default_ct/weapon_knife_default_ct.vmdl_c" },
  { key: "knife_t",        vmdl: "weapons/models/knife/knife_default_t/weapon_knife_default_t.vmdl_c" },
  { key: "knife_karambit", vmdl: "weapons/models/knife/knife_karambit/weapon_knife_karambit.vmdl_c" },
  { key: "knife_butterfly",vmdl: "weapons/models/knife/knife_butterfly/weapon_knife_butterfly.vmdl_c" }
];

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

fs.mkdirSync(SCRATCH, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

for (const w of WEAPONS) {
  const workDir = path.join(SCRATCH, w.key);
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });
  const rawGltf = path.join(workDir, `${w.key}.gltf`);

  const r = spawnSync(
    S2V_EXE,
    [
      "-i", VPK_PATH,
      "--game", CSGO_DIR,
      "-f", w.vmdl,
      "-o", rawGltf,
      "--gltf_export_format", "gltf",
      "--gltf_export_materials",
      "--gltf_textures_adapt",
      "-q"
    ],
    { encoding: "utf8", windowsHide: true }
  );
  if (r.status !== 0 || !fs.existsSync(rawGltf)) {
    console.error(`[weapons] ERRO ao extrair ${w.key}: ${r.stderr || r.stdout}`);
    continue;
  }

  try {
    const doc = await io.read(rawGltf);

    // Captura a translação oficial do osso `weapon` (bind pose da Valve -> onde a mão segura a arma!)
    // Ao remover o skin, transladamos todos os vértices por (-tx, -ty, -tz) para encaixar com 0.0mm de erro no osso `wpn`!
    let gripOffset = [0, 0, 0];
    for (const node of doc.getRoot().listNodes()) {
      if (node.getName() === "weapon") {
        const t = node.getTranslation();
        if (t && t.length === 3) gripOffset = [t[0], t[1], t[2]];
        break;
      }
    }

    // Remove skins/animações (vamos posicionar como malha rígida super leve!)
    for (const anim of doc.getRoot().listAnimations()) anim.dispose();
    for (const skin of doc.getRoot().listSkins()) skin.dispose();
    for (const m of doc.getRoot().listMeshes()) {
      for (const p of m.listPrimitives()) {
        p.setAttribute("JOINTS_0", null);
        p.setAttribute("WEIGHTS_0", null);
      }
    }
    for (const mat of doc.getRoot().listMaterials()) {
      mat.setOcclusionTexture(null);
      mat.setRoughnessFactor(Math.max(0.32, Math.min(0.75, mat.getRoughnessFactor())));
      mat.setMetallicFactor(Math.min(0.78, mat.getMetallicFactor()));
      mat.setDoubleSided(true);
    }

    await doc.transform(
      dedup(),
      flatten(),
      prune()
    );

    // Aplica o offset inverso oficial (-tx, -ty, -tz) diretamente nos vértices já achatados!
    if (gripOffset[0] !== 0 || gripOffset[1] !== 0 || gripOffset[2] !== 0) {
      for (const m of doc.getRoot().listMeshes()) {
        for (const p of m.listPrimitives()) {
          const pos = p.getAttribute("POSITION");
          if (!pos) continue;
          const v = [0, 0, 0];
          for (let idx = 0; idx < pos.getCount(); idx += 1) {
            pos.getElement(idx, v);
            pos.setElement(idx, [v[0] - gripOffset[0], v[1] - gripOffset[1], v[2] - gripOffset[2]]);
          }
        }
      }
    }

    await doc.transform(
      weld({ tolerance: 0.0005 }),
      simplify({ simplifier: MeshoptSimplifier, ratio: 0.35, error: 0.004, lockBorder: false }),
      prune(),
      textureCompress({ encoder: sharp, targetFormat: "webp", slots: /^(baseColorTexture)$/, resize: [512, 512], quality: 82 }),
      textureCompress({ encoder: sharp, targetFormat: "webp", slots: /^(normalTexture|metallicRoughnessTexture)$/, resize: [256, 256], quality: 72 }),
      prune(),
      meshopt({ encoder: MeshoptEncoder, level: "medium" })
    );

    const outGlb = path.join(OUT_DIR, `${w.key}.glb`);
    await io.write(outGlb, doc);
    const kb = (fs.statSync(outGlb).size / 1024).toFixed(1);
    console.log(`[weapons] OK ${w.key.padEnd(16)} ${kb.padStart(6)} KB | gripOffset=[${gripOffset.map((n)=>n.toFixed(4)).join(", ")}]`);
  } catch (err) {
    console.error(`[weapons] ERRO ao otimizar ${w.key}:`, err?.message || err);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

fs.rmSync(SCRATCH, { recursive: true, force: true });
console.log("[weapons] Concluído!");
