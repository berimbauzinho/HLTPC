import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { optimizeMapGlb } from "./optimize-glb.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAPS_DIR = path.resolve(__dirname, "../../assets/maps-3d");
const SCRATCH = "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/maps3d";
const BLENDER_EXE = "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe";

const MAX_MB = 14.5;
fs.mkdirSync(SCRATCH, { recursive: true });

const files = fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith(".glb")).sort();
for (const file of files) {
  const full = path.join(MAPS_DIR, file);
  const mb = fs.statSync(full).size / (1024 * 1024);
  if (mb <= MAX_MB) {
    console.log(`[shrink] SKIP ${file} (${mb.toFixed(2)} MB <= ${MAX_MB} MB)`);
    continue;
  }
  console.log(`\n[shrink] Reduzindo ${file} (${mb.toFixed(2)} MB -> meta 8-14 MB)...`);
  const tmpShrunk = path.join(SCRATCH, `shrunk_${file}`);
  const targetTris = mb > 35 ? 290000 : mb > 25 ? 340000 : 390000;
  const r = spawnSync(
    BLENDER_EXE,
    ["--background", "--python", path.join(__dirname, "shrink-heavy-maps.py"), "--", full, tmpShrunk, String(targetTris)],
    { stdio: "inherit", windowsHide: true }
  );
  if (r.status !== 0 || !fs.existsSync(tmpShrunk)) {
    console.error(`[shrink] Falhou para ${file}`);
    continue;
  }
  const tmpOpt = path.join(SCRATCH, `opt_${file}`);
  await optimizeMapGlb(tmpShrunk, tmpOpt, { maxMB: 13.8, resize: 384, quality: 76 });
  fs.copyFileSync(tmpOpt, full);
  fs.rmSync(tmpShrunk, { force: true });
  fs.rmSync(tmpOpt, { force: true });
}

console.log("\n=== TAMANHO FINAL DOS 10 MAPAS 3D ===");
for (const file of fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith(".glb")).sort()) {
  const mb = fs.statSync(path.join(MAPS_DIR, file)).size / (1024 * 1024);
  console.log(`- ${file.padEnd(16)} ${mb.toFixed(2).padStart(6)} MB ${mb <= 23.5 ? "OK (Pages + R2)" : "ACIMA DE 24 MiB!"}`);
}
