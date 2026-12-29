import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const GLTF_TOOLS_DIR =
  process.env.HLTPC_GLTF_TOOLS_DIR ||
  "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/gltf-tools";

const requireFromTools = createRequire(path.join(GLTF_TOOLS_DIR, "package.json"));
const { NodeIO } = requireFromTools("@gltf-transform/core");
const { ALL_EXTENSIONS } = requireFromTools("@gltf-transform/extensions");
const { dedup, flatten, join, prune, weld, simplify, textureCompress, meshopt } = requireFromTools("@gltf-transform/functions");
const { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = requireFromTools("meshoptimizer");
const sharp = requireFromTools("sharp");

// Decoração ultra-densa sem impacto tático (cabos/fios no céu, antenas, satélites)
const DROP_DECOR_RE = /(?:^|_)(wires_0\d|wire_attachments|satellite_dish|antenna_card|cables?_0\d|hanging_?wire|powerline)(?:$|_|\.)/i;

function mergeDuplicateMaterials(doc) {
  const texHash = new Map();
  for (const tex of doc.getRoot().listTextures()) {
    const buf = tex.getImage();
    const h = buf ? crypto.createHash("sha1").update(buf).digest("hex") : "none";
    texHash.set(tex, h);
  }
  const canonicalBySig = new Map();
  const remap = new Map();
  for (const mat of doc.getRoot().listMaterials()) {
    const tex = mat.getBaseColorTexture();
    const bcf = mat.getBaseColorFactor().map((c) => Math.round(c * 25) / 25).join(",");
    const sig = `${tex ? texHash.get(tex) : "notex"}|${mat.getAlphaMode()}|${Math.round(mat.getAlphaCutoff() * 10)}|${bcf}`;
    if (canonicalBySig.has(sig)) {
      remap.set(mat, canonicalBySig.get(sig));
    } else {
      canonicalBySig.set(sig, mat);
    }
  }
  if (remap.size === 0) return;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const m = prim.getMaterial();
      if (m && remap.has(m)) prim.setMaterial(remap.get(m));
    }
  }
  for (const oldMat of remap.keys()) oldMat.dispose();
}

function stripVertexColors(doc) {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const col = prim.getAttribute("COLOR_0");
      if (col) prim.setAttribute("COLOR_0", null);
    }
  }
}

// Aplica shading hemisférico + sol diurno em COLOR_0 (Uint8Array normalizado = ultra-compacto!) DEPOIS do simplify
function applyCompactVertexAO(doc) {
  const buf = doc.getRoot().listBuffers()[0] || doc.createBuffer();
  // Sol diurno em Y-up (glTF): cima-frente-direita
  const sx = 0.44, sy = 0.82, sz = 0.36;
  const sLen = Math.hypot(sx, sy, sz);
  const ux = sx / sLen, uy = sy / sLen, uz = sz / sLen;

  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      if (mat && mat.getAlphaMode() === "BLEND") continue;
      const nrm = prim.getAttribute("NORMAL");
      const pos = prim.getAttribute("POSITION");
      if (!nrm || !pos) continue;
      const count = pos.getCount();
      const colors = new Uint8Array(count * 4);
      const n = [0, 1, 0];
      for (let i = 0; i < count; i += 1) {
        nrm.getElement(i, n);
        const ny = Math.max(-1, Math.min(1, n[1]));
        const dot = Math.max(-1, Math.min(1, n[0] * ux + n[1] * uy + n[2] * uz));
        const hemi = 0.89 + 0.11 * ny;
        const dir = 0.94 + 0.06 * dot;
        const shade = Math.max(0.76, Math.min(1.0, hemi * dir));
        const o = i * 4;
        colors[o] = Math.round(shade * 255);
        colors[o + 1] = Math.round(shade * 0.994 * 255);
        colors[o + 2] = Math.round(shade * 0.984 * 255);
        colors[o + 3] = 255;
      }
      const acc = doc.createAccessor()
        .setType("VEC4")
        .setArray(colors)
        .setNormalized(true)
        .setBuffer(buf);
      prim.setAttribute("COLOR_0", acc);
    }
  }
}

export async function optimizeMapGlb(inGlb, outGlb, opts = {}) {
  const maxMB = opts.maxMB ?? 13.8;
  const initialRes = opts.resize ?? 512;
  const initialQuality = opts.quality ?? 78;

  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  await MeshoptSimplifier.ready;

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      "meshopt.decoder": MeshoptDecoder,
      "meshopt.encoder": MeshoptEncoder
    });

  async function runPass(resPx, quality, simRatio, simError) {
    const doc = await io.read(inGlb);

    // 1) Remove decorações hiper-densas irrelevantes para gameplay (fios no céu, satélites)
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        const mname = prim.getMaterial()?.getName() || mesh.getName() || "";
        if (DROP_DECOR_RE.test(mname)) {
          prim.dispose();
        }
      }
      if (mesh.listPrimitives().length === 0) mesh.dispose();
    }

    // 2) Normaliza materiais (remove slots pesados e padroniza PBR limpo estilo RoundIQ)
    for (const mat of doc.getRoot().listMaterials()) {
      const cleanName = (mat.getName() || "").replace(/\.\d{3}$/, "");
      if (cleanName) mat.setName(cleanName);
      mat.setNormalTexture(null);
      mat.setOcclusionTexture(null);
      mat.setMetallicRoughnessTexture(null);
      mat.setRoughnessFactor(0.84);
      mat.setMetallicFactor(0.08);
      mat.setDoubleSided(true);
    }

    // Remove COLOR_0 temporariamente antes do weld/simplify para permitir soldagem máxima!
    stripVertexColors(doc);
    mergeDuplicateMaterials(doc);

    for (const node of doc.getRoot().listNodes()) node.setName("");
    for (const mesh of doc.getRoot().listMeshes()) mesh.setName("");

    // 3) Pipeline: dedup -> flatten -> join -> weld -> simplify -> Compact Vertex AO -> WebP -> meshopt
    await doc.transform(
      dedup(),
      flatten(),
      join({ keepNamed: false, keepMeshes: false }),
      prune(),
      weld({ tolerance: 0.002 }),
      simplify({
        simplifier: MeshoptSimplifier,
        ratio: simRatio,
        error: simError,
        lockBorder: false
      }),
      prune()
    );

    applyCompactVertexAO(doc);

    await doc.transform(
      textureCompress({
        encoder: sharp,
        targetFormat: "webp",
        resize: [resPx, resPx],
        quality
      }),
      prune(),
      meshopt({ encoder: MeshoptEncoder, level: "medium" })
    );

    fs.mkdirSync(path.dirname(path.resolve(outGlb)), { recursive: true });
    await io.write(outGlb, doc);
    const bytes = fs.statSync(outGlb).size;

    let totalTris = 0;
    let totalPrims = 0;
    for (const m of doc.getRoot().listMeshes()) {
      for (const p of m.listPrimitives()) {
        totalPrims += 1;
        const idx = p.getIndices();
        const pos = p.getAttribute("POSITION");
        totalTris += idx ? idx.getCount() / 3 : (pos ? pos.getCount() / 3 : 0);
      }
    }

    return {
      bytes,
      mb: bytes / (1024 * 1024),
      meshes: doc.getRoot().listMeshes().length,
      prims: totalPrims,
      textures: doc.getRoot().listTextures().length,
      tris: Math.round(totalTris)
    };
  }

  // Passe 1: alta nitidez (WebP 512px Q78)
  let res = await runPass(initialRes, initialQuality, 0.20, 0.032);
  if (res.mb > maxMB) {
    console.log(`[optimize] ${path.basename(outGlb)} ficou ${res.mb.toFixed(2)} MB (> ${maxMB} MB). Ajustando para ratio=0.13, error=0.065, 384px Q72...`);
    res = await runPass(384, 72, 0.13, 0.065);
  }
  if (res.mb > 20.5) {
    console.log(`[optimize] ${path.basename(outGlb)} ainda ${res.mb.toFixed(2)} MB. Ajustando para ratio=0.09, error=0.11, 256px Q68...`);
    res = await runPass(256, 68, 0.09, 0.11);
  }

  console.log(
    `[optimize] OK ${path.basename(outGlb)}: ${res.mb.toFixed(2)} MB | ${res.tris.toLocaleString("en-US")} tris | ` +
    `${res.meshes} meshes (${res.prims} prims) | ${res.textures} texturas WebP`
  );
  return res;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) {
  const [inGlb, outGlb] = process.argv.slice(2);
  if (!inGlb || !outGlb) {
    console.error("Uso: node tools/build-3d-maps/optimize-glb.mjs <in.glb> <out.glb>");
    process.exit(1);
  }
  await optimizeMapGlb(inGlb, outGlb);
}
