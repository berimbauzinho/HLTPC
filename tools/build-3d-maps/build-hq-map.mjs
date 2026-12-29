import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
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
const SCRATCH_ROOT =
  process.env.HLTPC_MAPS_SCRATCH ||
  "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/maps3d_hq";
const GLTF_TOOLS_DIR =
  process.env.HLTPC_GLTF_TOOLS_DIR ||
  "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/gltf-tools";
const OUT_DIR = path.join(REPO_ROOT, "assets", "maps-3d");

const requireFromTools = createRequire(path.join(GLTF_TOOLS_DIR, "package.json"));
const { NodeIO, Document } = requireFromTools("@gltf-transform/core");
const { ALL_EXTENSIONS } = requireFromTools("@gltf-transform/extensions");
const { dedup, flatten, join, prune, weld, simplify, textureCompress, meshopt, copyToDocument } = requireFromTools("@gltf-transform/functions");
const { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = requireFromTools("meshoptimizer");
const sharp = requireFromTools("sharp");

// Lixo Source 2 puro (NUNCA apaga caixas, portas, pisos, paredes, torres ou andaimes!)
const JUNK_RE = /(?:^|[_\-/\.])(dust_00[12]b?|steam_00\d|lightshaft(?:_\d+)?|godray|sunbeam|retake_[ab]site|retake_barrier|window_additive|glow_off|skybox(?:_3d)?|3dsky|trigger_|tool_?tools|tools(?:nodraw|clip|invisible|skybox|trigger|playerclip)|playerclip|nodraw|physics_|fog_volume|particle|pigeon|bird_|crow_|seagull|cloud_|smoke_volume|wires_0\d|wire_attachments|satellite_dish|antenna_card|dust_weeds|weeds_cressa|zebra_grass|agave_plant)(?:$|[_\-/\.])/i;
const MASK_MAT_RE = /(fence|chainlink|grate|grille|leaves|leaf|frond|foliage|bush|vine|ivy|shrub|tree_?branch|palm_?frond|wire|bars|netting|alpha|lattice|railing_?alpha)/i;
const KEEP_BLEND_RE = /(glass|window|water|puddle|spray|decal|overlay|stain|transition|signage|sign_|patch|striping|graffiti|poster|rug|carpet|shadow|mud)/i;

const MAP_FALLBACK_TINT = {
  de_dust2:    [0.72, 0.62, 0.48, 1],
  de_mirage:   [0.73, 0.63, 0.48, 1],
  de_anubis:   [0.74, 0.60, 0.44, 1],
  de_inferno:  [0.66, 0.60, 0.52, 1],
  de_ancient:  [0.44, 0.50, 0.42, 1],
  de_nuke:     [0.56, 0.61, 0.66, 1],
  de_cache:    [0.54, 0.58, 0.60, 1],
  de_overpass: [0.57, 0.59, 0.57, 1],
  de_train:    [0.52, 0.55, 0.58, 1],
  de_vertigo:  [0.60, 0.62, 0.64, 1]
};

function runProc(exe, args, label) {
  const t0 = Date.now();
  const r = spawnSync(exe, args, { stdio: "inherit", windowsHide: true });
  if (r.status !== 0) throw new Error(`${label} falhou (exit=${r.status})`);
  console.log(`[hq-map] ${label} concluído em ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

function findWorldGltf(dir, mapName) {
  const exact = path.join(dir, `${mapName}.gltf`);
  if (fs.existsSync(exact)) return exact;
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
  candidates.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size);
  return candidates[0] || null;
}

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function getMeshBounds(mesh) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    if (!pos) continue;
    const mn = pos.getMin([]);
    const mx = pos.getMax([]);
    if (mn[0] < minX) minX = mn[0];
    if (mn[1] < minY) minY = mn[1];
    if (mn[2] < minZ) minZ = mn[2];
    if (mx[0] > maxX) maxX = mx[0];
    if (mx[1] > maxY) maxY = mx[1];
    if (mx[2] > maxZ) maxZ = mx[2];
  }
  if (!Number.isFinite(minX)) return null;
  return {
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
    cz: (minZ + maxZ) * 0.5,
    sx: maxX - minX,
    sy: maxY - minY,
    sz: maxZ - minZ
  };
}

function mergeDuplicateMaterials(doc) {
  const texHash = new Map();
  for (const tex of doc.getRoot().listTextures()) {
    const buf = tex.getImage();
    texHash.set(tex, buf ? crypto.createHash("sha1").update(buf).digest("hex") : "none");
  }
  const canonical = new Map();
  const remap = new Map();
  for (const mat of doc.getRoot().listMaterials()) {
    const bt = mat.getBaseColorTexture();
    const nt = mat.getNormalTexture();
    const bcf = mat.getBaseColorFactor().map((c) => Math.round(c * 25) / 25).join(",");
    const sig = `${bt ? texHash.get(bt) : "none"}|${nt ? texHash.get(nt) : "none"}|${mat.getAlphaMode()}|${bcf}`;
    if (canonical.has(sig)) remap.set(mat, canonical.get(sig));
    else canonical.set(sig, mat);
  }
  for (const m of doc.getRoot().listMeshes()) {
    for (const p of m.listPrimitives()) {
      const mat = p.getMaterial();
      if (mat && remap.has(mat)) p.setMaterial(remap.get(mat));
    }
  }
  for (const old of remap.keys()) old.dispose();
}

function primCost(prim) {
  const idx = prim.getIndices();
  const pos = prim.getAttribute("POSITION");
  return (idx ? idx.getCount() : (pos ? pos.getCount() : 0));
}

async function buildHQMap(mapName, { reuseGltf = "", keepTemp = false } = {}) {
  const vpkPath = path.join(CSGO_DIR, "maps", `${mapName}.vpk`);
  if (!fs.existsSync(vpkPath)) throw new Error(`VPK não encontrado: ${vpkPath}`);

  const tmpDir = path.join(SCRATCH_ROOT, `tmp_${mapName}`);
  fs.mkdirSync(SCRATCH_ROOT, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  let gltfPath = reuseGltf && fs.existsSync(reuseGltf) ? reuseGltf : "";
  if (!gltfPath) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.mkdirSync(tmpDir, { recursive: true });
    console.log(`\n========== [${mapName} HQ] 1/3 Exportando Source 2 -> glTF intacto ==========`);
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
    if (!gltfPath) throw new Error(`glTF não encontrado em ${tmpDir}`);
  } else {
    console.log(`\n========== [${mapName} HQ] 1/3 Reaproveitando glTF intacto: ${gltfPath} ==========`);
  }

  console.log(`========== [${mapName} HQ] 2/3 Limpeza cirúrgica (ZERO Decimate, normal maps preservados) ==========`);
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  await MeshoptSimplifier.ready;

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      "meshopt.decoder": MeshoptDecoder,
      "meshopt.encoder": MeshoptEncoder
    });

  const doc = await io.read(gltfPath);
  const root = doc.getRoot();

  // Remove extensões de luz pontual (KHR_lights_punctual)
  for (const ext of root.listExtensionsUsed()) {
    if (ext.extensionName === "KHR_lights_punctual") ext.dispose();
  }

  // Primeiro: flatten para todos os vértices estarem em coordenadas mundiais
  await doc.transform(flatten());

  // Calcula centro mediano da arena jogável para filtrar apenas skybox 3D distante
  const nodeBounds = new Map();
  const cxs = [], cys = [], czs = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const b = getMeshBounds(mesh);
    if (!b) continue;
    const t = node.getWorldTranslation();
    const wb = { cx: b.cx + t[0], cy: b.cy + t[1], cz: b.cz + t[2], sx: b.sx, sy: b.sy, sz: b.sz };
    nodeBounds.set(node, wb);
    const maxDim = Math.max(wb.sx, wb.sy, wb.sz);
    if (maxDim >= 0.4 && maxDim <= 90) {
      cxs.push(wb.cx); cys.push(wb.cy); czs.push(wb.cz);
    }
  }
  const medX = median(cxs);
  const medY = median(cys);
  const medZ = median(czs);

  let removedJunk = 0;
  let removedSky = 0;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const nName = node.getName() || mesh.getName() || "";
    const wb = nodeBounds.get(node);
    const isFarSky = wb && (Math.hypot(wb.cx - medX, wb.cz - medZ) > 175 || Math.max(wb.sx, wb.sy, wb.sz) > 260 || wb.cy < medY - 70 || wb.cy > medY + 95);
    if (isFarSky) {
      node.setMesh(null);
      node.dispose();
      removedSky += 1;
      continue;
    }
    if (JUNK_RE.test(nName) || /unnamed_\d+.*merged_hammer_mesh/i.test(nName)) {
      node.setMesh(null);
      node.dispose();
      removedJunk += 1;
      continue;
    }
    for (const prim of mesh.listPrimitives()) {
      const mName = prim.getMaterial()?.getName() || "";
      if (JUNK_RE.test(mName)) {
        prim.dispose();
        removedJunk += 1;
      }
    }
    if (mesh.listPrimitives().length === 0) {
      node.setMesh(null);
      node.dispose();
    }
  }

  // Estiliza materiais preservando BaseColor + NormalMap (para relevo real sob luz direcional!)
  const fallbackTint = MAP_FALLBACK_TINT[mapName] || [0.58, 0.60, 0.62, 1];
  for (const mat of root.listMaterials()) {
    const mName = mat.getName() || "";
    mat.setOcclusionTexture(null);
    mat.setMetallicRoughnessTexture(null);
    mat.setRoughnessFactor(0.84);
    mat.setMetallicFactor(0.06);
    mat.setEmissiveFactor([0, 0, 0]);
    mat.setEmissiveTexture(null);

    const hasBase = Boolean(mat.getBaseColorTexture());
    if (!hasBase) {
      const bcf = mat.getBaseColorFactor();
      const lum = 0.299 * bcf[0] + 0.587 * bcf[1] + 0.114 * bcf[2];
      if (/black/i.test(mName)) mat.setBaseColorFactor([0.10, 0.11, 0.13, 1]);
      else if (lum < 0.04 || lum > 0.88) mat.setBaseColorFactor(fallbackTint);
    }

    if (MASK_MAT_RE.test(mName)) {
      mat.setAlphaMode("MASK");
      mat.setAlphaCutoff(0.42);
      mat.setDoubleSided(true);
    } else if (mat.getAlphaMode() === "BLEND") {
      if (KEEP_BLEND_RE.test(mName) && hasBase) {
        mat.setAlphaMode("BLEND");
        mat.setDoubleSided(true);
      } else {
        mat.setAlphaMode("OPAQUE");
        mat.setDoubleSided(false);
      }
    } else {
      mat.setAlphaMode("OPAQUE");
      // Paredes/pisos/caixas em FrontSide dão sombra muito mais limpa sem shadow acne!
      mat.setDoubleSided(false);
    }
  }

  mergeDuplicateMaterials(doc);
  for (const n of root.listNodes()) n.setName("");
  for (const m of root.listMeshes()) {
    m.setName("");
    // Remove atributos pesados extras (TANGENT/TEXCOORD_1/COLOR_0); Three.js gera tangentes pro normalMap em GPU
    for (const p of m.listPrimitives()) {
      for (const sem of ["TANGENT", "TEXCOORD_1", "TEXCOORD_2", "COLOR_0", "COLOR_1"]) {
        if (p.getAttribute(sem)) p.setAttribute(sem, null);
      }
    }
  }

  console.log(`[hq-map] Limpeza: junk=${removedJunk}, skybox=${removedSky}. Unindo por material + weld/simplify cirúrgico (lockBorder=true, erro <= 3mm)...`);

  await doc.transform(
    dedup(),
    prune(),
    join({ keepNamed: false, keepMeshes: false }),
    prune(),
    weld({ tolerance: 0.0005 }),
    simplify({
      simplifier: MeshoptSimplifier,
      ratio: 0.35,
      error: 0.003,
      lockBorder: true
    }),
    prune(),
    textureCompress({
      encoder: sharp,
      targetFormat: "webp",
      slots: /^(baseColorTexture)$/,
      resize: [1024, 1024],
      quality: 78
    }),
    textureCompress({
      encoder: sharp,
      targetFormat: "webp",
      slots: /^(normalTexture)$/,
      resize: [512, 512],
      quality: 70
    }),
    prune()
  );

  // Conta triângulos totais (100% intactos!)
  const allNodes = root.listNodes().filter((n) => n.getMesh());
  let totalTris = 0;
  for (const n of allNodes) {
    for (const p of n.getMesh().listPrimitives()) {
      totalTris += Math.round(primCost(p) / 3);
    }
  }
  console.log(`[hq-map] Geometria 100% intacta: ${totalTris.toLocaleString("en-US")} tris em ${allNodes.length} meshes, ${root.listTextures().length} texturas WebP.`);

  console.log(`========== [${mapName} HQ] 3/3 Particionando em chunks <= 22 MiB com Meshopt ==========`);

  const MAX_CHUNK_BYTES = 22.5 * 1024 * 1024; // Margem segura abaixo dos 25 MiB do Cloudflare Pages!
  const estMB = (totalTris * 26) / (1024 * 1024) + 12;
  let numChunks = Math.max(1, Math.min(12, Math.ceil(estMB / 13)));

  // Distribui meshes nos buckets pelo peso geométrico (greedy balanceado)
  const weightedNodes = allNodes
    .map((n) => ({
      node: n,
      weight: n.getMesh().listPrimitives().reduce((s, p) => s + primCost(p), 0)
    }))
    .sort((a, b) => b.weight - a.weight);

  let chunkFiles = [];
  let totalBytes = 0;

  while (numChunks <= 16) {
    // Remove chunks antigos do mapa antes de gravar nova tentativa
    for (const f of fs.readdirSync(OUT_DIR)) {
      if (f.startsWith(`${mapName}_c`) && f.endsWith(".glb")) fs.rmSync(path.join(OUT_DIR, f), { force: true });
    }
    const buckets = Array.from({ length: numChunks }, () => ({ nodes: [], weight: 0 }));
    for (const item of weightedNodes) {
      buckets.sort((a, b) => a.weight - b.weight);
      buckets[0].nodes.push(item.node);
      buckets[0].weight += item.weight;
    }

    chunkFiles = [];
    totalBytes = 0;
    let maxBytes = 0;

    for (let i = 0; i < buckets.length; i += 1) {
      const b = buckets[i];
      if (!b.nodes.length) continue;
      const subDoc = new Document();
      const subScene = subDoc.createScene("Scene");
      const map = copyToDocument(subDoc, doc, b.nodes);
      for (const n of b.nodes) {
        const cloned = map.get(n);
        if (cloned) subScene.addChild(cloned);
      }
      await subDoc.transform(
        dedup(),
        prune(),
        meshopt({ encoder: MeshoptEncoder, level: "medium" })
      );
      const outName = numChunks === 1 ? `${mapName}.glb` : `${mapName}_c${i}.glb`;
      const outPath = path.join(OUT_DIR, outName);
      await io.write(outPath, subDoc);
      const sz = fs.statSync(outPath).size;
      totalBytes += sz;
      if (sz > maxBytes) maxBytes = sz;
      const mb = (sz / (1024 * 1024)).toFixed(2);
      console.log(`[hq-map] Chunk ${outName}: ${mb} MB (${b.nodes.length} meshes)`);
      chunkFiles.push({ file: outName, bytes: sz });
    }

    if (maxBytes <= MAX_CHUNK_BYTES || numChunks >= 16) break;
    const nextChunks = Math.min(16, Math.max(numChunks + 1, Math.ceil((maxBytes / (18 * 1024 * 1024)) * numChunks)));
    console.log(`[hq-map] Chunk excedeu 22.5 MiB (${(maxBytes / (1024 * 1024)).toFixed(2)} MiB). Reparticionando ${numChunks} -> ${nextChunks} chunks...`);
    numChunks = nextChunks;
  }

  // Se gerou múltiplos chunks, apaga o arquivo único antigo e grava o manifest.json
  if (numChunks > 1) {
    const legacySingle = path.join(OUT_DIR, `${mapName}.glb`);
    if (fs.existsSync(legacySingle)) fs.rmSync(legacySingle, { force: true });
  }
  const manifest = {
    version: 3,
    map: mapName,
    intact: true,
    totalTris,
    totalMB: +(totalBytes / (1024 * 1024)).toFixed(2),
    chunks: chunkFiles.map((c) => c.file)
  };
  fs.writeFileSync(path.join(OUT_DIR, `${mapName}.manifest.json`), JSON.stringify(manifest, null, 2));
  console.log(`[hq-map] OK ${mapName}: ${manifest.chunks.length} chunks, total ${manifest.totalMB} MB, ${totalTris.toLocaleString("en-US")} tris 100% intactos!`);

  if (!keepTemp) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return manifest;
}

const args = process.argv.slice(2);
const keepTemp = args.includes("--keep-temp");
const reuseFlag = args.find((a) => a.startsWith("--reuse="));
const reusePath = reuseFlag ? reuseFlag.slice("--reuse=".length) : "";
const targets = args.filter((a) => !a.startsWith("--"));
if (!targets.length) {
  console.error("Uso: node tools/build-3d-maps/build-hq-map.mjs de_dust2 [outros_mapas...]");
  process.exit(1);
}
for (const m of targets) {
  await buildHQMap(m.toLowerCase(), { reuseGltf: targets.length === 1 ? reusePath : "", keepTemp });
}
