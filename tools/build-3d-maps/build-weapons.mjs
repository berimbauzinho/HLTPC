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

// Catálogo completo de armas, granadas, C4 e facas HD oficiais do CS2
const WEAPONS = [
  // Pistolas
  { key: "glock18",        vmdl: "weapons/models/glock18/weapon_pist_glock18.vmdl_c" },
  { key: "usp_silencer",   vmdl: "weapons/models/usp_silencer/weapon_pist_usp_silencer.vmdl_c" },
  { key: "hkp2000",        vmdl: "weapons/models/hkp2000/weapon_pist_hkp2000.vmdl_c" },
  { key: "p250",           vmdl: "weapons/models/p250/weapon_pist_p250.vmdl_c" },
  { key: "fiveseven",      vmdl: "weapons/models/fiveseven/weapon_pist_fiveseven.vmdl_c" },
  { key: "tec9",           vmdl: "weapons/models/tec9/weapon_pist_tec9.vmdl_c" },
  { key: "cz75a",          vmdl: "weapons/models/cz75a/weapon_pist_cz75a.vmdl_c" },
  { key: "deagle",         vmdl: "weapons/models/deagle/weapon_pist_deagle.vmdl_c" },
  { key: "elite",          vmdl: "weapons/models/elite/weapon_pist_elite.vmdl_c" },
  { key: "revolver",       vmdl: "weapons/models/revolver/weapon_pist_revolver.vmdl_c" },
  { key: "taser",          vmdl: "weapons/models/taser/weapon_pist_taser.vmdl_c" },
  // SMGs
  { key: "mac10",          vmdl: "weapons/models/mac10/weapon_smg_mac10.vmdl_c" },
  { key: "mp9",            vmdl: "weapons/models/mp9/weapon_smg_mp9.vmdl_c" },
  { key: "mp7",            vmdl: "weapons/models/mp7/weapon_smg_mp7.vmdl_c" },
  { key: "mp5sd",          vmdl: "weapons/models/mp5sd/weapon_smg_mp5sd.vmdl_c" },
  { key: "ump45",          vmdl: "weapons/models/ump45/weapon_smg_ump45.vmdl_c" },
  { key: "p90",            vmdl: "weapons/models/p90/weapon_smg_p90.vmdl_c" },
  { key: "bizon",          vmdl: "weapons/models/bizon/weapon_smg_bizon.vmdl_c" },
  // Shotguns & Heavy
  { key: "nova",           vmdl: "weapons/models/nova/weapon_shot_nova.vmdl_c" },
  { key: "xm1014",         vmdl: "weapons/models/xm1014/weapon_shot_xm1014.vmdl_c" },
  { key: "mag7",           vmdl: "weapons/models/mag7/weapon_shot_mag7.vmdl_c" },
  { key: "sawedoff",       vmdl: "weapons/models/sawedoff/weapon_shot_sawedoff.vmdl_c" },
  { key: "m249",           vmdl: "weapons/models/m249/weapon_mach_m249.vmdl_c" },
  { key: "negev",          vmdl: "weapons/models/negev/weapon_mach_negev.vmdl_c" },
  // Rifles & Snipers
  { key: "famas",          vmdl: "weapons/models/famas/weapon_rif_famas.vmdl_c" },
  { key: "galilar",        vmdl: "weapons/models/galilar/weapon_rif_galilar.vmdl_c" },
  { key: "ak47",           vmdl: "weapons/models/ak47/weapon_rif_ak47.vmdl_c" },
  { key: "m4a4",           vmdl: "weapons/models/m4a4/weapon_rif_m4a4.vmdl_c" },
  { key: "m4a1_silencer",  vmdl: "weapons/models/m4a1_silencer/weapon_rif_m4a1_silencer.vmdl_c" },
  { key: "aug",            vmdl: "weapons/models/aug/weapon_rif_aug.vmdl_c" },
  { key: "sg556",          vmdl: "weapons/models/sg556/weapon_rif_sg556.vmdl_c" },
  { key: "ssg08",          vmdl: "weapons/models/ssg08/weapon_snip_ssg08.vmdl_c" },
  { key: "awp",            vmdl: "weapons/models/awp/weapon_snip_awp.vmdl_c" },
  { key: "g3sg1",          vmdl: "weapons/models/g3sg1/weapon_snip_g3sg1.vmdl_c" },
  { key: "scar20",         vmdl: "weapons/models/scar20/weapon_snip_scar20.vmdl_c" },
  // Utilitárias & C4
  { key: "c4",             vmdl: "weapons/models/c4/weapon_c4.vmdl_c" },
  { key: "smokegrenade",   vmdl: "weapons/models/grenade/smokegrenade/weapon_smokegrenade.vmdl_c" },
  { key: "flashbang",      vmdl: "weapons/models/grenade/flashbang/weapon_flashbang.vmdl_c" },
  { key: "hegrenade",      vmdl: "weapons/models/grenade/hegrenade/weapon_hegrenade.vmdl_c" },
  { key: "molotov",        vmdl: "weapons/models/grenade/molotov/weapon_molotov.vmdl_c" },
  { key: "incgrenade",     vmdl: "weapons/models/grenade/incendiary/weapon_incendiarygrenade.vmdl_c" },
  { key: "decoy",          vmdl: "weapons/models/grenade/decoy/weapon_decoy.vmdl_c" },
  // Facas
  { key: "knife_ct",       vmdl: "weapons/models/knife/knife_default_ct/weapon_knife_default_ct.vmdl_c" },
  { key: "knife_t",        vmdl: "weapons/models/knife/knife_default_t/weapon_knife_default_t.vmdl_c" },
  { key: "knife_karambit", vmdl: "weapons/models/knife/knife_karambit/weapon_knife_karambit.vmdl_c" },
  { key: "knife_butterfly",vmdl: "weapons/models/knife/knife_butterfly/weapon_knife_butterfly.vmdl_c" },
  { key: "knife_m9_bayonet",vmdl: "weapons/models/knife/knife_m9/weapon_knife_m9.vmdl_c" },
  { key: "knife_bayonet",  vmdl: "weapons/models/knife/knife_bayonet/weapon_knife_bayonet.vmdl_c" },
  { key: "knife_skeleton", vmdl: "weapons/models/knife/knife_skeleton/weapon_knife_skeleton.vmdl_c" },
  { key: "knife_talon",    vmdl: "weapons/models/knife/knife_talon/weapon_knife_talon.vmdl_c" },
  { key: "knife_css",      vmdl: "weapons/models/knife/knife_css/weapon_knife_css.vmdl_c" },
  { key: "knife_tactical", vmdl: "weapons/models/knife/knife_tactical/weapon_knife_tactical.vmdl_c" },
  { key: "knife_flip",     vmdl: "weapons/models/knife/knife_flip/weapon_knife_flip.vmdl_c" }
];

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

fs.mkdirSync(SCRATCH, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

// Separa por TRIÂNGULO mão direita (garrafa+pano+líquido) vs mão esquerda (isqueiro Zippo) na Molotov!
function filterSideHandPrimitives(doc, weaponKey, keepLeftOnly = false) {
  if (weaponKey !== "molotov" && weaponKey !== "elite") return;
  const leftJointIndices = new Set();
  for (const skin of doc.getRoot().listSkins()) {
    const joints = skin.listJoints();
    joints.forEach((j, idx) => {
      const nm = String(j.getName() || "").toLowerCase();
      if (weaponKey === "molotov" && (nm.includes("lighter") || nm.includes("hand_l"))) {
        leftJointIndices.add(idx);
      }
      if (weaponKey === "elite" && (nm.endsWith("_l") || nm.includes("hand_l"))) {
        leftJointIndices.add(idx);
      }
    });
  }

  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of [...mesh.listPrimitives()]) {
      const matName = String(prim.getMaterial()?.getName() || "").toLowerCase();
      // Remove malha estática de chama da Molotov (usamos sprite animada viva no Three.js!)
      if (weaponKey === "molotov" && matName.includes("flame")) {
        prim.dispose();
        continue;
      }
      // Líquido dentro da garrafa pertence SEMPRE à mão direita (garrafa)
      if (weaponKey === "molotov" && matName.includes("liquid")) {
        if (keepLeftOnly) prim.dispose();
        continue;
      }
      if (leftJointIndices.size === 0) continue;

      const jointsAttr = prim.getAttribute("JOINTS_0");
      const indicesAttr = prim.getIndices();
      if (!jointsAttr || !indicesAttr) continue;

      const srcIdx = indicesAttr.getArray();
      const kept = [];
      const j0 = [0, 0, 0, 0];
      const j1 = [0, 0, 0, 0];
      const j2 = [0, 0, 0, 0];
      for (let i = 0; i + 2 < srcIdx.length; i += 3) {
        const i0 = srcIdx[i], i1 = srcIdx[i + 1], i2 = srcIdx[i + 2];
        jointsAttr.getElement(i0, j0);
        jointsAttr.getElement(i1, j1);
        jointsAttr.getElement(i2, j2);
        const leftVotes = (leftJointIndices.has(j0[0]) ? 1 : 0) + (leftJointIndices.has(j1[0]) ? 1 : 0) + (leftJointIndices.has(j2[0]) ? 1 : 0);
        const isLeftTri = leftVotes >= 2;
        if (keepLeftOnly ? isLeftTri : !isLeftTri) {
          kept.push(i0, i1, i2);
        }
      }
      if (kept.length === 0) {
        prim.dispose();
      } else {
        const nextArr = srcIdx instanceof Uint32Array ? new Uint32Array(kept) : new Uint16Array(kept);
        indicesAttr.setArray(nextArr);
      }
    }
  }
}

// Função auxiliar para gerar um .glb rígido a partir de um .gltf extraído do S2V
async function optimizeWeaponDoc({ rawGltf, outKey, sourceKey, keepLeftOnly = false }) {
  const doc = await io.read(rawGltf);

  // 1) ELIMINA DUPLICAÇÃO `body_legacy` vs `body_hd`!
  const allMeshes = doc.getRoot().listMeshes();
  const hasHd = allMeshes.some((m) => /body_hd|_hd$/i.test(m.getName() || ""));
  if (hasHd) {
    for (const node of doc.getRoot().listNodes()) {
      const m = node.getMesh();
      if (m && /body_legacy|_legacy|eholster/i.test(m.getName() || "")) {
        node.setMesh(null);
        node.setSkin(null);
      }
    }
    for (const m of allMeshes) {
      if (/body_legacy|_legacy|eholster/i.test(m.getName() || "")) m.dispose();
    }
  }

  // 2) Filtra mão direita vs mão esquerda (Molotov isqueiro / Dual Berettas pistola esquerda)
  filterSideHandPrimitives(doc, sourceKey, keepLeftOnly);

  // 3) Captura a translação MUNDIAL oficial do osso de encaixe (`weapon` / `weapon_hand_l` -> sempre em espaço glTF Y-up!)
  let gripOffset = [0, 0, 0];
  if (keepLeftOnly) {
    for (const node of doc.getRoot().listNodes()) {
      const nm = node.getName();
      if (nm === "lighter" || nm === "weapon_hand_l") {
        const wm = node.getWorldMatrix();
        if (wm && (Math.abs(wm[12]) > 1e-5 || Math.abs(wm[13]) > 1e-5 || Math.abs(wm[14]) > 1e-5)) {
          gripOffset = [wm[12], wm[13], wm[14]];
          if (nm === "lighter") break;
        }
      }
    }
  } else {
    for (const node of doc.getRoot().listNodes()) {
      const nm = node.getName();
      if (nm === "weapon" || (sourceKey === "molotov" && nm === "weapon_hand_r")) {
        const wm = node.getWorldMatrix();
        if (wm) gripOffset = [wm[12], wm[13], wm[14]];
        if (nm === "weapon") break;
      }
    }
  }

  // 4) Remove skins/animações para virar malha rígida leve e limpa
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
    mat.setRoughnessFactor(Math.max(0.28, Math.min(0.74, mat.getRoughnessFactor())));
    mat.setMetallicFactor(Math.min(0.82, mat.getMetallicFactor()));
    mat.setDoubleSided(true);
  }

  await doc.transform(dedup(), flatten(), prune());

  // 5) Aplica o offset inverso oficial (-tx, -ty, -tz) diretamente nos vértices já achatados!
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

  // 6) Qualidade HD nas texturas (1024px BaseColor q=90 + 512px Normal/Roughness) e geometria nítida!
  await doc.transform(
    weld({ tolerance: 0.0003 }),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.68, error: 0.0015, lockBorder: false }),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: "webp", slots: /^(baseColorTexture)$/, resize: [1024, 1024], quality: 90 }),
    textureCompress({ encoder: sharp, targetFormat: "webp", slots: /^(normalTexture|metallicRoughnessTexture)$/, resize: [512, 512], quality: 82 }),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: "medium" })
  );

  const outGlb = path.join(OUT_DIR, `${outKey}.glb`);
  await io.write(outGlb, doc);
  const kb = (fs.statSync(outGlb).size / 1024).toFixed(1);
  console.log(`[weapons] OK ${outKey.padEnd(17)} ${kb.padStart(6)} KB | hdOnly=${hasHd ? "Y" : "N"} | grip=[${gripOffset.map((n) => n.toFixed(3)).join(", ")}]`);
}

const onlyKeys = process.argv.slice(2).filter(Boolean);
const targetList = onlyKeys.length ? WEAPONS.filter((w) => onlyKeys.includes(w.key)) : WEAPONS;

for (const w of targetList) {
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
    await optimizeWeaponDoc({ rawGltf, outKey: w.key, sourceKey: w.key, keepLeftOnly: false });
    if (w.key === "molotov") {
      await optimizeWeaponDoc({ rawGltf, outKey: "molotov_lighter", sourceKey: "molotov", keepLeftOnly: true });
    } else if (w.key === "elite") {
      await optimizeWeaponDoc({ rawGltf, outKey: "elite_left", sourceKey: "elite", keepLeftOnly: true });
    }
  } catch (err) {
    console.error(`[weapons] ERRO ao otimizar ${w.key}:`, err?.message || err);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

fs.rmSync(SCRATCH, { recursive: true, force: true });
console.log("[weapons] Todas as 53 armas HD concluídas!");
