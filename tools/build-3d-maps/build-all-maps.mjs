import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { optimizeMapGlb } from "./optimize-glb.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

const S2V_EXE =
  process.env.HLTPC_S2V_EXE ||
  "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/s2v-cli/Source2Viewer-CLI.exe";
const BLENDER_EXE =
  process.env.HLTPC_BLENDER_EXE ||
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe";
const CSGO_DIR =
  process.env.HLTPC_CSGO_DIR ||
  "C:/Program Files (x86)/Steam/steamapps/common/Counter-Strike Global Offensive/game/csgo";
const SCRATCH_ROOT =
  process.env.HLTPC_MAPS_SCRATCH ||
  "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/maps3d";
const OUT_DIR = path.join(REPO_ROOT, "assets", "maps-3d");

const ALL_MAPS = [
  "de_dust2",
  "de_mirage",
  "de_inferno",
  "de_nuke",
  "de_ancient",
  "de_cache",
  "de_anubis",
  "de_overpass",
  "de_train",
  "de_vertigo"
];

function runProc(exe, args, label) {
  const t0 = Date.now();
  const r = spawnSync(exe, args, { stdio: "inherit", windowsHide: true });
  const sec = ((Date.now() - t0) / 1000).toFixed(1);
  if (r.status !== 0) {
    throw new Error(`${label} falhou (exit=${r.status}) após ${sec}s`);
  }
  console.log(`[pipeline] ${label} concluído em ${sec}s`);
}

function findWorldGltf(dir, mapName) {
  const exact = path.join(dir, `${mapName}.gltf`);
  if (fs.existsSync(exact)) return exact;
  // Busca recursivamente (Source2Viewer-CLI às vezes cria maps/<map>/world.gltf)
  const queue = [dir];
  const candidates = [];
  while (queue.length) {
    const cur = queue.shift();
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) queue.push(full);
      else if (ent.isFile() && ent.name.toLowerCase().endsWith(".gltf") && !ent.name.toLowerCase().includes("_physics")) {
        candidates.push(full);
      }
    }
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size);
  return candidates[0];
}

async function buildOneMap(mapName, { reuseGltf = "", keepTemp = false } = {}) {
  const vpkPath = path.join(CSGO_DIR, "maps", `${mapName}.vpk`);
  if (!fs.existsSync(vpkPath)) {
    throw new Error(`VPK não encontrado: ${vpkPath}`);
  }

  const tmpDir = path.join(SCRATCH_ROOT, `tmp_${mapName}`);
  const midGlb = path.join(SCRATCH_ROOT, `mid_${mapName}.glb`);
  const finalGlb = path.join(OUT_DIR, `${mapName}.glb`);
  fs.mkdirSync(SCRATCH_ROOT, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  let gltfPath = reuseGltf && fs.existsSync(reuseGltf) ? reuseGltf : "";
  if (!gltfPath) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.mkdirSync(tmpDir, { recursive: true });
    console.log(`\n========== [${mapName}] 1/3 Exportando Source 2 -> glTF ==========`);
    runProc(
      S2V_EXE,
      [
        "-i", vpkPath,
        "--game", CSGO_DIR,
        "-f", `maps/${mapName}/world.vwrld_c`,
        "-o", path.join(tmpDir, `${mapName}.gltf`),
        "--gltf_export_format", "gltf",
        "--gltf_export_materials",
        "--gltf_textures_adapt",
        "--threads", "6",
        "-q"
      ],
      `S2V ${mapName}`
    );
    gltfPath = findWorldGltf(tmpDir, mapName);
    if (!gltfPath) throw new Error(`glTF principal não encontrado após export em ${tmpDir}`);
  } else {
    console.log(`\n========== [${mapName}] 1/3 Reaproveitando glTF existente: ${gltfPath} ==========`);
  }

  console.log(`========== [${mapName}] 2/3 Limpeza + Join + Vertex AO no Blender 5.3 ==========`);
  runProc(
    BLENDER_EXE,
    [
      "--background",
      "--python", path.join(__dirname, "blender_clean_map.py"),
      "--",
      gltfPath,
      midGlb,
      mapName
    ],
    `Blender ${mapName}`
  );

  console.log(`========== [${mapName}] 3/3 Meshopt + WebP em gltf-transform ==========`);
  const stats = await optimizeMapGlb(midGlb, finalGlb, { maxMB: 14.5, resize: 512, quality: 78 });

  if (!keepTemp) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(midGlb, { force: true });
  }
  return { mapName, ...stats };
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const keepTemp = rawArgs.includes("--keep-temp");
  const reuseFlag = rawArgs.find((a) => a.startsWith("--reuse="));
  const reusePath = reuseFlag ? reuseFlag.slice("--reuse=".length) : "";
  const maps = rawArgs.filter((a) => !a.startsWith("--"));
  const targets = maps.length ? maps : ALL_MAPS;

  const summary = [];
  for (const m of targets) {
    const res = await buildOneMap(m.toLowerCase(), {
      reuseGltf: targets.length === 1 ? reusePath : "",
      keepTemp
    });
    summary.push(res);
  }

  console.log("\n================ RESUMO PIPELINE 3D ================");
  for (const s of summary) {
    console.log(`- ${s.mapName.padEnd(12)} ${s.mb.toFixed(2).padStart(6)} MB | ${String(s.meshes).padStart(4)} meshes | ${String(s.textures).padStart(3)} texturas WebP`);
  }
}

main().catch((err) => {
  console.error("[ERRO PIPELINE 3D]", err);
  process.exit(1);
});
