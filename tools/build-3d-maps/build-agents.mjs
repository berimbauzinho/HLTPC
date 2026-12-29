import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const BLENDER_EXE = "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe";
const GLTF_TOOLS_DIR = "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/gltf-tools";
const RAW_DIR = "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/agents_spawn";
const OUT_DIR = path.join(REPO_ROOT, "assets", "agents-3d");

const requireFromTools = createRequire(path.join(GLTF_TOOLS_DIR, "package.json"));
const { NodeIO } = requireFromTools("@gltf-transform/core");
const { ALL_EXTENSIONS } = requireFromTools("@gltf-transform/extensions");
const { dedup, prune, textureCompress, meshopt } = requireFromTools("@gltf-transform/functions");
const { MeshoptEncoder, MeshoptDecoder } = requireFromTools("meshoptimizer");
const sharp = requireFromTools("sharp");

async function buildAgent(side, rawName, outName) {
  const inGlb = path.join(RAW_DIR, rawName);
  const midGlb = path.join(RAW_DIR, `mid_${outName}`);
  const finalGlb = path.join(OUT_DIR, outName);

  const r = spawnSync(BLENDER_EXE, ["--background", "--python", path.join(__dirname, "build-agents.py"), "--", inGlb, midGlb, side], {
    stdio: "inherit",
    windowsHide: true
  });
  if (r.status !== 0) throw new Error(`Blender build-agents falhou para ${side}`);

  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

  const doc = await io.read(midGlb);
  for (const mat of doc.getRoot().listMaterials()) {
    mat.setNormalTexture(null);
    mat.setOcclusionTexture(null);
    mat.setMetallicRoughnessTexture(null);
    mat.setDoubleSided(true);
  }
  await doc.transform(
    dedup(),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [512, 512], quality: 82 }),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: "medium" })
  );

  fs.mkdirSync(OUT_DIR, { recursive: true });
  await io.write(finalGlb, doc);
  fs.rmSync(midGlb, { force: true });

  const kb = (fs.statSync(finalGlb).size / 1024).toFixed(1);
  console.log(`[agents] OK ${outName}: ${kb} KB (${doc.getRoot().listNodes().map((n) => n.getName()).filter(Boolean).join(", ")})`);
}

await buildAgent("CT", "ct_spawn.glb", "ct.glb");
await buildAgent("T", "t_spawn.glb", "t.glb");
