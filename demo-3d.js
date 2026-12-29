import * as THREE from "./assets/vendor/three/three.module.js";
import { GLTFLoader } from "./assets/vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "./assets/vendor/three/meshopt_decoder.module.js";
import * as SkeletonUtils from "./assets/vendor/three/SkeletonUtils.js";

const SCALE = 0.0254; // 1 unidade Hammer (polegada) = 0.0254 metros no glTF Source 2
const EYE_HEIGHT = 64 * SCALE; // ~1.6256m acima dos pés (em pé)
const DUCK_EYE_HEIGHT = 46 * SCALE; // ~1.1684m acima dos pés (agachado)
const BASE_FOV = 76;
const SCOPE_FOV = 28;
const TICK_RATE = 64;

// Cache global de geometria 3D por mapa, agentes opcionais e texturas procedurais compartilhadas
const MAP_CACHE = new Map();
const AGENT_CACHE = new Map();
let SHARED_FX = null;

const MAP_ATMOSPHERE = {
  de_dust2:   { skyTop: 0x4f84bc, skyHorizon: 0xdecbb0, fog: 0xcabca4, fogDensity: 0.0011, hemiSky: 0xfff5e4, hemiGround: 0x6b5c48, hemiInt: 0.94, sunColor: 0xffe8c2, sunInt: 1.42, sunPos: [55, 85, 38], fillColor: 0x9ec5f0, fillInt: 0.36 },
  de_mirage:  { skyTop: 0x4c82bc, skyHorizon: 0xdfceb2, fog: 0xccbea6, fogDensity: 0.0011, hemiSky: 0xfff4e0, hemiGround: 0x6c5944, hemiInt: 0.95, sunColor: 0xffe4b8, sunInt: 1.42, sunPos: [50, 82, 42], fillColor: 0x9bc4ee, fillInt: 0.36 },
  de_anubis:  { skyTop: 0x467eb8, skyHorizon: 0xdfc8a5, fog: 0xcab69b, fogDensity: 0.0011, hemiSky: 0xfff3de, hemiGround: 0x6b5842, hemiInt: 0.95, sunColor: 0xffe3b5, sunInt: 1.42, sunPos: [48, 84, 40], fillColor: 0x98c1ec, fillInt: 0.36 },
  de_inferno: { skyTop: 0x5288be, skyHorizon: 0xd8d3c8, fog: 0xc6c2b8, fogDensity: 0.0010, hemiSky: 0xf5f7fa, hemiGround: 0x5f5448, hemiInt: 0.96, sunColor: 0xfff0d4, sunInt: 1.36, sunPos: [46, 78, 36], fillColor: 0xa4c6ea, fillInt: 0.38 },
  de_ancient: { skyTop: 0x4d6978, skyHorizon: 0xa2b4ac, fog: 0x8fa29a, fogDensity: 0.0014, hemiSky: 0xddebe4, hemiGround: 0x3b473a, hemiInt: 1.00, sunColor: 0xf4f8ea, sunInt: 1.28, sunPos: [40, 82, 30], fillColor: 0x9fb8c4, fillInt: 0.40 },
  de_nuke:    { skyTop: 0x5a7fa6, skyHorizon: 0xc4d3e0, fog: 0xb2c2d0, fogDensity: 0.0010, hemiSky: 0xedf4fb, hemiGround: 0x4b5563, hemiInt: 1.00, sunColor: 0xfffaf0, sunInt: 1.34, sunPos: [52, 86, 44], fillColor: 0xa5c3e0, fillInt: 0.40 },
  de_cache:   { skyTop: 0x5b7892, skyHorizon: 0xbdc8d0, fog: 0xaab7c0, fogDensity: 0.0011, hemiSky: 0xe8eff5, hemiGround: 0x4c5458, hemiInt: 0.98, sunColor: 0xfaf5e8, sunInt: 1.32, sunPos: [48, 80, 34], fillColor: 0xa0b8cc, fillInt: 0.38 },
  default:    { skyTop: 0x567da4, skyHorizon: 0xbfc9d4, fog: 0xacb9c6, fogDensity: 0.0011, hemiSky: 0xedf3fa, hemiGround: 0x4f5866, hemiInt: 0.96, sunColor: 0xfff4e0, sunInt: 1.36, sunPos: [48, 80, 38], fillColor: 0xa0c0e2, fillInt: 0.38 }
};

// Offsets determinísticos dos 9 puffs volumétricos de smoke CS2 (sem parecer bola lisa)
const SMOKE_PUFF_OFFSETS = [
  { x: 0.0,  y: 1.35, z: 0.0,  s: 1.22, p: 0.0 },
  { x: 1.15, y: 0.95, z: 0.65, s: 1.05, p: 0.8 },
  { x: -1.1, y: 1.05, z: 0.72, s: 1.08, p: 1.7 },
  { x: 0.85, y: 0.92, z: -1.0, s: 1.04, p: 2.5 },
  { x: -0.9, y: 0.98, z: -0.9, s: 1.06, p: 3.3 },
  { x: 0.25, y: 2.15, z: 0.35, s: 0.98, p: 4.1 },
  { x: -0.4, y: 2.05, z: -0.4, s: 0.95, p: 5.0 },
  { x: 1.35, y: 0.65, z: -0.2, s: 0.88, p: 5.7 },
  { x: -1.3, y: 0.68, z: 0.12, s: 0.90, p: 2.1 }
];

const FLAME_OFFSETS = [
  { x: 0.0,  z: 0.0,  s: 1.35, phase: 0.0 },
  { x: 1.1,  z: 0.55, s: 1.05, phase: 1.2 },
  { x: -1.0, z: 0.65, s: 1.12, phase: 2.4 },
  { x: 0.75, z: -1.0, s: 1.08, phase: 3.6 },
  { x: -0.85, z: -0.85, s: 1.02, phase: 4.8 },
  { x: 1.55, z: -0.35, s: 0.85, phase: 0.7 },
  { x: -1.45, z: -0.15, s: 0.88, phase: 5.4 }
];

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;
const esc = (v) => String(v ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));

// Mapeamento validado matematicamente contra Source2Viewer-CLI glTF (erro < 3cm):
// glTF X = Hammer Y * 0.0254 | glTF Y = Hammer Z * 0.0254 | glTF Z = Hammer X * 0.0254
function sourceToThree(x, y, z = 0) {
  return {
    x: (Number(y) || 0) * SCALE,
    y: (Number(z) || 0) * SCALE,
    z: (Number(x) || 0) * SCALE
  };
}

function forwardFromAngles(yawDeg, pitchDeg = 0) {
  const yaw = ((Number(yawDeg) || 0) * Math.PI) / 180;
  // No CS2, pitch positivo olha para baixo
  const pitch = (-(Number(pitchDeg) || 0) * Math.PI) / 180;
  const cp = Math.cos(pitch);
  return {
    x: cp * Math.sin(yaw),
    y: Math.sin(pitch),
    z: cp * Math.cos(yaw)
  };
}

function classifyWeaponProfile(weaponName) {
  const wpn = String(weaponName || "").toLowerCase();
  if (/awp|ssg|scar|g3sg1/.test(wpn)) return { cat: "sniper", sub: wpn.includes("ssg") ? "scout" : "awp" };
  if (/ak-?47|ak47/.test(wpn)) return { cat: "rifle", sub: "ak47" };
  if (/m4a1|silencer/.test(wpn)) return { cat: "rifle", sub: "m4a1s" };
  if (/m4a4|famas|galil|aug|sg 553|sg556|m249|negev/.test(wpn)) return { cat: "rifle", sub: "m4a4" };
  if (/mp9|mac-?10|mp7|mp5|ump|p90|bizon|xm1014|mag-?7|nova|sawed/.test(wpn)) return { cat: "smg", sub: "smg" };
  if (/deagle|desert eagle|revolver/.test(wpn)) return { cat: "pistol", sub: "deagle" };
  if (/usp/.test(wpn)) return { cat: "pistol", sub: "usps" };
  if (/glock|p2000|p250|tec|five|cz75|elite|hkp2000/.test(wpn)) return { cat: "pistol", sub: "pistol" };
  if (/c4/.test(wpn)) return { cat: "knife", sub: "c4" };
  if (/smoke|flash|hegrenade|molotov|incgrenade|decoy/.test(wpn)) return { cat: "knife", sub: "nade" };
  return { cat: "knife", sub: "knife" };
}

function makeRadialCanvasTex(size, drawFn) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

function getSharedFxAssets() {
  if (SHARED_FX) return SHARED_FX;

  // 1) Textura de nuvem volumétrica para Smokes CS2 (múltiplos lóbulos suaves)
  const smokeTex = makeRadialCanvasTex(128, (ctx, s) => {
    const lobes = [
      [0.50, 0.50, 0.46, 0.85],
      [0.36, 0.44, 0.30, 0.58],
      [0.64, 0.46, 0.31, 0.55],
      [0.48, 0.34, 0.28, 0.52],
      [0.52, 0.64, 0.30, 0.48]
    ];
    for (const [cx, cy, r, a] of lobes) {
      const g = ctx.createRadialGradient(cx * s, cy * s, 2, cx * s, cy * s, r * s);
      g.addColorStop(0.0, `rgba(226, 236, 246, ${a})`);
      g.addColorStop(0.48, `rgba(196, 210, 224, ${a * 0.72})`);
      g.addColorStop(0.82, `rgba(156, 174, 192, ${a * 0.22})`);
      g.addColorStop(1.0, "rgba(148, 163, 184, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
  });

  // 2) Chama animada de Molotov / Incendiária
  const flameTex = makeRadialCanvasTex(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s * 0.5, s * 0.68, 4, s * 0.5, s * 0.52, s * 0.46);
    g.addColorStop(0.0, "rgba(255, 250, 215, 0.98)");
    g.addColorStop(0.28, "rgba(253, 186, 56, 0.88)");
    g.addColorStop(0.62, "rgba(234, 88, 12, 0.52)");
    g.addColorStop(1.0, "rgba(185, 28, 28, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(s * 0.5, s * 0.54, s * 0.38, s * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // 3) Brasa no chão para Molotov
  const emberTex = makeRadialCanvasTex(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, 6, s * 0.5, s * 0.5, s * 0.48);
    g.addColorStop(0.0, "rgba(251, 146, 60, 0.85)");
    g.addColorStop(0.45, "rgba(234, 88, 12, 0.58)");
    g.addColorStop(0.82, "rgba(124, 45, 18, 0.25)");
    g.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });

  // 4) Starburst para Muzzle Flash / Flashbang / HE
  const flashTex = makeRadialCanvasTex(128, (ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 2, c, c, c * 0.92);
    g.addColorStop(0.0, "rgba(255, 255, 245, 1)");
    g.addColorStop(0.22, "rgba(254, 240, 138, 0.92)");
    g.addColorStop(0.55, "rgba(251, 146, 60, 0.35)");
    g.addColorStop(1.0, "rgba(251, 146, 60, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    ctx.save();
    ctx.translate(c, c);
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    for (let i = 0; i < 4; i += 1) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.ellipse(0, 0, c * 0.82, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  // 5) Sombra de contato suave sob os pés dos operadores
  const shadowTex = makeRadialCanvasTex(64, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    g.addColorStop(0.0, "rgba(0, 0, 0, 0.54)");
    g.addColorStop(0.55, "rgba(0, 0, 0, 0.26)");
    g.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });

  // 6) Marcador de abate no chão (CT / TR)
  const makeDeathTex = (stroke, glow) => makeRadialCanvasTex(128, (ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 4, c, c, c * 0.85);
    g.addColorStop(0.0, glow);
    g.addColorStop(1.0, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = stroke;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(c - 22, c - 22);
    ctx.lineTo(c + 22, c + 22);
    ctx.moveTo(c + 22, c - 22);
    ctx.lineTo(c - 22, c + 22);
    ctx.stroke();

    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c, c, 44, 0, Math.PI * 2);
    ctx.stroke();
  });

  SHARED_FX = {
    smokeTex,
    flameTex,
    emberTex,
    flashTex,
    shadowTex,
    deathCtTex: makeDeathTex("rgba(96, 165, 250, 0.9)", "rgba(56, 189, 248, 0.35)"),
    deathTTex: makeDeathTex("rgba(250, 204, 21, 0.9)", "rgba(245, 158, 11, 0.35)"),
    unitCylinder: new THREE.CylinderGeometry(1, 1, 1, 8, 1, true),
    unitPlane: new THREE.PlaneGeometry(1, 1),
    unitSphere: new THREE.SphereGeometry(1, 14, 10),
    unitIco: new THREE.IcosahedronGeometry(1, 2),
    unitRing: new THREE.RingGeometry(0.74, 1.0, 28)
  };
  return SHARED_FX;
}

function createSkyDome(topHex, horizonHex) {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const top = new THREE.Color(topHex);
  const hor = new THREE.Color(horizonHex);
  const bot = hor.clone().multiplyScalar(0.55);
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, `#${top.getHexString()}`);
  grad.addColorStop(0.46, `#${hor.getHexString()}`);
  grad.addColorStop(0.54, `#${hor.getHexString()}`);
  grad.addColorStop(1.0, `#${bot.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(480, 20, 14), mat);
  dome.renderOrder = -10;
  return dome;
}

function buildProceduralEnvMap(renderer, atmo) {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const dome = createSkyDome(atmo.skyTop, atmo.skyHorizon);
    dome.scale.setScalar(0.2);
    envScene.add(dome);
    const sunBulb = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 10, 8),
      new THREE.MeshBasicMaterial({ color: atmo.sunColor })
    );
    sunBulb.position.set(atmo.sunPos[0] * 0.4, atmo.sunPos[1] * 0.4, atmo.sunPos[2] * 0.4);
    envScene.add(sunBulb);
    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    dome.geometry.dispose();
    dome.material.map?.dispose();
    dome.material.dispose();
    sunBulb.geometry.dispose();
    sunBulb.material.dispose();
    return rt;
  } catch {
    return null;
  }
}

function makeNameTagTexture(name, side, hp) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 60;
  const ctx = canvas.getContext("2d");
  const isCt = side === "CT";
  ctx.clearRect(0, 0, 256, 60);

  // Pill translúcida estilo broadcast CS2
  ctx.fillStyle = isCt ? "rgba(13, 30, 58, 0.88)" : "rgba(68, 42, 11, 0.90)";
  ctx.strokeStyle = isCt ? "rgba(96, 165, 250, 0.94)" : "rgba(245, 185, 53, 0.94)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(6, 6, 244, 48, 10);
  ctx.fill();
  ctx.stroke();

  // Barra de HP integrada na base da tag
  const hpRatio = clamp((Number(hp) || 0) / 100, 0, 1);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(16, 46, 224, 4);
  ctx.fillStyle = hp > 45 ? (isCt ? "#60a5fa" : "#fbbf24") : "#f87171";
  ctx.fillRect(16, 46, Math.round(224 * hpRatio), 4);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "700 21px Barlow, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(String(name || "Jogador").slice(0, 13), 18, 27);

  ctx.fillStyle = hp > 45 ? "#e2e8f0" : "#fca5a5";
  ctx.font = "700 19px 'Chakra Petch', system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`${Math.max(0, Math.round(hp || 0))}`, 238, 27);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

// ============================================================================
// VIEWMODEL 1ª PESSOA (CS2-style: mãos com luvas CT/TR + arma detalhada + flash)
// Renderizado em cena dedicada (clearDepth) para NUNCA clippar nas paredes!
// ============================================================================
function buildFirstPersonViewmodel() {
  const fx = getSharedFxAssets();
  const pivot = new THREE.Group();
  const swayGroup = new THREE.Group();
  pivot.add(swayGroup);

  const metalDark = new THREE.MeshStandardMaterial({ color: 0x1e242e, roughness: 0.34, metalness: 0.72 });
  const metalMid  = new THREE.MeshStandardMaterial({ color: 0x384152, roughness: 0.38, metalness: 0.62 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.22, metalness: 0.88 });
  const woodMat   = new THREE.MeshStandardMaterial({ color: 0x7c4623, roughness: 0.62, metalness: 0.06 });
  const awpGreen  = new THREE.MeshStandardMaterial({ color: 0x3b5237, roughness: 0.48, metalness: 0.22 });
  const glassMat  = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.1, metalness: 0.9, emissive: 0x082f49, emissiveIntensity: 0.5 });
  const bladeMat  = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.92 });
  const c4Mat     = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.65, metalness: 0.25 });
  const nadeMat   = new THREE.MeshStandardMaterial({ color: 0x3f4e3c, roughness: 0.55, metalness: 0.35 });

  // Materiais dinâmicos das luvas / mangas (atualizados por lado CT vs TR)
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x263850, roughness: 0.82, metalness: 0.06 });
  const gloveMat  = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.68, metalness: 0.12 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.48, metalness: 0.2 });

  // Braços/mãos em 1ª pessoa (lado direito segurando punho, esquerdo apoiando guarda-mão)
  const arms = new THREE.Group();
  const rForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.26, 5, 10), sleeveMat);
  rForearm.position.set(0.28, -0.27, -0.22);
  rForearm.rotation.set(1.18, -0.22, 0.32);
  const rGlove = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.072, 0.10), gloveMat);
  rGlove.position.set(0.21, -0.20, -0.34);
  const rCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.025, 10), accentMat);
  rCuff.position.set(0.245, -0.23, -0.28);
  rCuff.rotation.set(1.18, -0.22, 0.32);

  const lForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.28, 5, 10), sleeveMat);
  lForearm.position.set(-0.04, -0.29, -0.34);
  lForearm.rotation.set(1.12, 0.48, -0.45);
  const lGlove = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.065, 0.11), gloveMat);
  lGlove.position.set(0.14, -0.20, -0.52);
  const lCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.025, 10), accentMat);
  lCuff.position.set(0.04, -0.24, -0.42);
  lCuff.rotation.set(1.12, 0.48, -0.45);

  arms.add(rForearm, rGlove, rCuff, lForearm, lGlove, lCuff);
  swayGroup.add(arms);

  const weaponAnchor = new THREE.Group();
  weaponAnchor.position.set(0.21, -0.17, -0.44);
  swayGroup.add(weaponAnchor);

  const addBox = (parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };
  const addCyl = (parent, rt, rb, h, mat, x, y, z, rx = Math.PI / 2) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 10), mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    parent.add(m);
    return m;
  };

  // AK-47
  const ak47 = new THREE.Group();
  addBox(ak47, 0.052, 0.072, 0.34, metalDark, 0, 0, 0.02);
  addBox(ak47, 0.046, 0.064, 0.22, woodMat, 0, -0.015, 0.26, -0.08);
  addBox(ak47, 0.048, 0.058, 0.22, woodMat, 0, 0.002, -0.24);
  addCyl(ak47, 0.012, 0.014, 0.28, metalDark, 0, 0.012, -0.44);
  addCyl(ak47, 0.010, 0.010, 0.16, metalMid, 0, 0.036, -0.29);
  addBox(ak47, 0.012, 0.038, 0.016, metalDark, 0, 0.034, -0.52); // massa de mira
  addBox(ak47, 0.034, 0.15, 0.056, metalMid, 0, -0.095, -0.08, 0.28); // carregador curvo
  addBox(ak47, 0.036, 0.09, 0.044, woodMat, 0, -0.07, 0.12, -0.26);
  weaponAnchor.add(ak47);

  // M4A1-S (silenciada)
  const m4a1s = new THREE.Group();
  addBox(m4a1s, 0.054, 0.074, 0.34, metalDark, 0, 0, 0.02);
  addBox(m4a1s, 0.052, 0.026, 0.18, metalMid, 0, 0.048, 0.03); // alça/trilho
  addBox(m4a1s, 0.050, 0.058, 0.24, metalMid, 0, 0.006, -0.24);
  addCyl(m4a1s, 0.022, 0.022, 0.28, metalDark, 0, 0.010, -0.50); // silenciador
  addBox(m4a1s, 0.032, 0.13, 0.052, metalMid, 0, -0.088, -0.06, 0.12);
  weaponAnchor.add(m4a1s);

  // M4A4 / Rifles genéricos
  const m4a4 = new THREE.Group();
  addBox(m4a4, 0.056, 0.076, 0.34, metalDark, 0, 0, 0.02);
  addBox(m4a4, 0.044, 0.020, 0.32, metalMid, 0, 0.046, -0.06);
  addBox(m4a4, 0.054, 0.062, 0.24, metalMid, 0, 0.006, -0.24);
  addCyl(m4a4, 0.013, 0.015, 0.22, metalDark, 0, 0.012, -0.44);
  addBox(m4a4, 0.034, 0.14, 0.055, metalMid, 0, -0.09, -0.06, 0.14);
  weaponAnchor.add(m4a4);

  // AWP / Scout
  const awp = new THREE.Group();
  addBox(awp, 0.056, 0.076, 0.56, awpGreen, 0, -0.004, -0.06);
  addCyl(awp, 0.015, 0.018, 0.44, metalDark, 0, 0.014, -0.52);
  addCyl(awp, 0.026, 0.022, 0.26, metalDark, 0, 0.076, -0.04); // luneta
  addCyl(awp, 0.021, 0.021, 0.012, glassMat, 0, 0.076, 0.092); // lente ocular
  addBox(awp, 0.038, 0.09, 0.064, metalDark, 0, -0.065, -0.04);
  weaponAnchor.add(awp);

  // SMG
  const smg = new THREE.Group();
  addBox(smg, 0.052, 0.078, 0.28, metalDark, 0, 0.004, -0.02);
  addCyl(smg, 0.014, 0.014, 0.14, metalMid, 0, 0.012, -0.22);
  addBox(smg, 0.030, 0.16, 0.040, metalMid, 0, -0.09, -0.04, 0.08);
  weaponAnchor.add(smg);

  // Deagle (cromada!)
  const deagle = new THREE.Group();
  addBox(deagle, 0.044, 0.056, 0.26, chromeMat, 0, 0.018, -0.06);
  addBox(deagle, 0.040, 0.092, 0.054, metalDark, 0, -0.045, 0.03, -0.22);
  weaponAnchor.add(deagle);

  // USP-S (silenciada)
  const usps = new THREE.Group();
  addBox(usps, 0.038, 0.046, 0.21, metalMid, 0, 0.016, -0.03);
  addCyl(usps, 0.016, 0.016, 0.18, metalDark, 0, 0.018, -0.22);
  addBox(usps, 0.034, 0.085, 0.048, metalDark, 0, -0.042, 0.04, -0.2);
  weaponAnchor.add(usps);

  // Pistola padrão (Glock / P250 / Tec-9)
  const pistol = new THREE.Group();
  addBox(pistol, 0.038, 0.046, 0.21, metalDark, 0, 0.016, -0.04);
  addBox(pistol, 0.034, 0.085, 0.048, metalMid, 0, -0.042, 0.04, -0.22);
  weaponAnchor.add(pistol);

  // Faca tática
  const knife = new THREE.Group();
  addBox(knife, 0.026, 0.032, 0.11, metalDark, -0.02, -0.02, -0.02, 0.25, -0.45, 0.3);
  addBox(knife, 0.008, 0.034, 0.18, bladeMat, -0.05, 0.01, -0.15, 0.22, -0.42, 0.35);
  weaponAnchor.add(knife);

  // Utilitária na mão
  const nade = new THREE.Group();
  addCyl(nade, 0.038, 0.038, 0.11, nadeMat, -0.02, -0.01, -0.04, 0.15);
  addBox(nade, 0.022, 0.034, 0.022, metalMid, -0.02, 0.055, -0.04);
  weaponAnchor.add(nade);

  // C4 na mão
  const c4 = new THREE.Group();
  addBox(c4, 0.16, 0.09, 0.11, c4Mat, -0.04, -0.03, -0.04, 0.35, -0.2, 0.08);
  addBox(c4, 0.05, 0.03, 0.01, new THREE.MeshBasicMaterial({ color: 0xef4444 }), -0.04, 0.01, 0.015, 0.35, -0.2, 0.08);
  weaponAnchor.add(c4);

  // Muzzle flash sprite na ponta do cano
  const muzzleMat = new THREE.SpriteMaterial({
    map: fx.flashTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const muzzle = new THREE.Sprite(muzzleMat);
  muzzle.position.set(0, 0.015, -0.62);
  muzzle.scale.set(0.32, 0.32, 1);
  weaponAnchor.add(muzzle);

  const variants = { ak47, m4a1s, m4a4, awp, scout: awp, smg, deagle, usps, pistol, knife, nade, c4 };
  for (const [k, g] of Object.entries(variants)) g.visible = k === "ak47";

  return {
    pivot,
    swayGroup,
    weaponAnchor,
    variants,
    muzzle,
    muzzleMat,
    sleeveMat,
    gloveMat,
    accentMat,
    activeSub: "ak47",
    activeSide: "",
    bobPhase: 0,
    recoil: 0,
    swayX: 0,
    swayY: 0,
    lastYaw: 0,
    lastPitch: 0
  };
}

function buildWeaponMeshes() {
  const metalDark = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.38, metalness: 0.62 });
  const metalMid = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.44, metalness: 0.48 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6e4427, roughness: 0.68, metalness: 0.05 });
  const awpGreen = new THREE.MeshStandardMaterial({ color: 0x3f543b, roughness: 0.52, metalness: 0.18 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.84 });

  const root = new THREE.Group();
  root.position.set(0.24, 1.24, 0.15);

  const rifle = new THREE.Group();
  const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.085, 0.055), metalDark);
  rBody.position.set(0.06, 0, 0);
  const rStock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.095, 0.048), woodMat);
  rStock.position.set(-0.22, -0.015, 0);
  const rGuard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.068, 0.052), metalMid);
  rGuard.position.set(0.32, 0.005, 0);
  const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.28, 8), metalDark);
  rBarrel.rotation.z = Math.PI / 2;
  rBarrel.position.set(0.50, 0.015, 0);
  const rMag = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.17, 0.038), metalMid);
  rMag.position.set(0.14, -0.10, 0);
  rMag.rotation.z = 0.22;
  rifle.add(rBody, rStock, rGuard, rBarrel, rMag);
  root.add(rifle);

  const sniper = new THREE.Group();
  const sChassis = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.09, 0.06), awpGreen);
  sChassis.position.set(0.04, 0, 0);
  const sBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.54, 8), metalDark);
  sBarrel.rotation.z = Math.PI / 2;
  sBarrel.position.set(0.58, 0.018, 0);
  const sScope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.28, 10), metalDark);
  sScope.rotation.z = Math.PI / 2;
  sScope.position.set(0.12, 0.085, 0);
  const sMag = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 0.045), metalDark);
  sMag.position.set(0.12, -0.075, 0);
  sniper.add(sChassis, sBarrel, sScope, sMag);
  sniper.visible = false;
  root.add(sniper);

  const smg = new THREE.Group();
  const mBody = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.055), metalDark);
  mBody.position.set(0.05, 0, 0);
  const mBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 8), metalMid);
  mBarrel.rotation.z = Math.PI / 2;
  mBarrel.position.set(0.26, 0.01, 0);
  const mMag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.18, 0.036), metalMid);
  mMag.position.set(0.06, -0.10, 0);
  smg.add(mBody, mBarrel, mMag);
  smg.visible = false;
  root.add(smg);

  const pistol = new THREE.Group();
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.038), metalMid);
  pSlide.position.set(0.14, 0.02, 0);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.035), metalDark);
  pGrip.position.set(0.06, -0.04, 0);
  pGrip.rotation.z = 0.25;
  pistol.add(pSlide, pGrip);
  pistol.visible = false;
  root.add(pistol);

  const knife = new THREE.Group();
  const kHandle = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.03, 0.025), metalDark);
  kHandle.position.set(0.06, -0.02, 0);
  const kBlade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.01), bladeMat);
  kBlade.position.set(0.18, -0.015, 0);
  knife.add(kHandle, kBlade);
  knife.visible = false;
  root.add(knife);

  return { root, variants: { rifle, sniper, smg, pistol, knife } };
}

function createOperatorMesh(side) {
  const fx = getSharedFxAssets();
  const isCt = side === "CT";
  const uniformColor = isCt ? 0x2c3f58 : 0x5c4c3a;
  const pantsColor   = isCt ? 0x223042 : 0x3f3932;
  const vestColor    = isCt ? 0x1c2532 : 0x2c251f;
  const accentColor  = isCt ? 0x3b82f6 : 0xf59e0b;
  const skinColor    = isCt ? 0xcfa98b : 0xc69d7e;
  const bootColor    = 0x1a1e24;
  const xrayColor    = isCt ? 0x38bdf8 : 0xfbbf24;

  const group = new THREE.Group();
  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

  const uniformMat = new THREE.MeshStandardMaterial({ color: uniformColor, roughness: 0.78, metalness: 0.08 });
  const pantsMat   = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.84, metalness: 0.05 });
  const vestMat    = new THREE.MeshStandardMaterial({ color: vestColor, roughness: 0.68, metalness: 0.16 });
  const accentMat  = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.50, metalness: 0.15 });
  const skinMat    = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.78, metalness: 0.02 });
  const bootMat    = new THREE.MeshStandardMaterial({ color: bootColor, roughness: 0.82, metalness: 0.12 });
  const gearMat    = new THREE.MeshStandardMaterial({ color: 0x141920, roughness: 0.45, metalness: 0.40 });

  const makeLeg = (zOffset) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.84, zOffset);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.30, 5, 10), pantsMat);
    thigh.position.set(0, -0.22, 0);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.30, 5, 10), pantsMat);
    shin.position.set(-0.01, -0.58, 0);
    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.11), vestMat);
    kneePad.position.set(0.06, -0.42, 0);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.12), bootMat);
    boot.position.set(0.04, -0.78, 0);
    pivot.add(thigh, shin, kneePad, boot);
    return pivot;
  };
  const leftLeg = makeLeg(-0.115);
  const rightLeg = makeLeg(0.115);
  bodyRoot.add(leftLeg, rightLeg);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.36), pantsMat);
  pelvis.position.set(0, 0.88, 0);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.075, 0.38), vestMat);
  belt.position.set(0, 0.96, 0);
  bodyRoot.add(pelvis, belt);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.50, 0.40), uniformMat);
  torso.position.set(0, 1.22, 0);
  const vestFront = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.40, 0.34), vestMat);
  vestFront.position.set(0.01, 1.23, 0);
  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.315, 0.06, 0.28), accentMat);
  chestStripe.position.set(0.01, 1.33, 0);
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.26), vestMat);
  backpack.position.set(-0.17, 1.24, 0);
  bodyRoot.add(torso, vestFront, chestStripe, backpack);

  const leftShoulder = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 8), accentMat);
  leftShoulder.position.set(0.02, 1.41, -0.24);
  const rightShoulder = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 8), accentMat);
  rightShoulder.position.set(0.02, 1.41, 0.24);

  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.34, 4, 8), uniformMat);
  leftArm.position.set(0.19, 1.29, -0.13);
  leftArm.rotation.set(0.55, 0, -0.82);

  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.32, 4, 8), uniformMat);
  rightArm.position.set(0.16, 1.28, 0.21);
  rightArm.rotation.set(-0.22, 0, -0.95);
  bodyRoot.add(leftShoulder, rightShoulder, leftArm, rightArm);

  const headGroup = new THREE.Group();
  headGroup.position.set(0.02, 1.59, 0);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.11, 10), isCt ? vestMat : skinMat);
  neck.position.set(0, -0.07, 0);
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.138, 14, 12), isCt ? gearMat : skinMat);
  headGroup.add(head);

  if (isCt) {
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.156, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      uniformMat
    );
    helmet.position.set(-0.005, 0.015, 0);
    const helmetBand = new THREE.Mesh(new THREE.CylinderGeometry(0.157, 0.157, 0.032, 14), accentMat);
    helmetBand.position.set(-0.005, 0.025, 0);
    const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.19), gearMat);
    goggles.position.set(0.10, 0.02, 0);
    headGroup.add(helmet, helmetBand, goggles);
  } else {
    const mask = new THREE.Mesh(
      new THREE.SphereGeometry(0.144, 12, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
      vestMat
    );
    const headband = new THREE.Mesh(new THREE.CylinderGeometry(0.146, 0.146, 0.048, 14), accentMat);
    headband.position.set(0, 0.055, 0);
    const shades = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.042, 0.18), gearMat);
    shades.position.set(0.10, 0.02, 0);
    headGroup.add(mask, headband, shades);
  }
  bodyRoot.add(headGroup);

  const weapons = buildWeaponMeshes();
  bodyRoot.add(weapons.root);

  // Sombra suave de contato sob os pés (ancora o modelo no piso sem custo de shadowMap!)
  const contactShadow = new THREE.Mesh(
    fx.unitPlane,
    new THREE.MeshBasicMaterial({ map: fx.shadowTex, transparent: true, depthWrite: false })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.scale.set(1.05, 1.05, 1);
  contactShadow.position.y = 0.025;
  group.add(contactShadow);

  // Anel tático discreto no chão
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.30, 0.37, 24),
    new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.032;
  group.add(ring);

  // Linha de visão tática (laser suave em Câmera Livre / Órbita)
  const sightlineMat = new THREE.MeshBasicMaterial({
    color: xrayColor,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const sightline = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 6.5, 6, 1, true), sightlineMat);
  sightline.rotation.z = -Math.PI / 2;
  sightline.position.set(3.55, 1.48, 0);
  sightline.visible = false;
  group.add(sightline);

  // Silhueta X-Ray estilo CS2 GOTV: SÓ aparece atrás de paredes (depthFunc = GreaterDepth)
  const xrayMat = new THREE.MeshBasicMaterial({
    color: xrayColor,
    transparent: true,
    opacity: 0.48,
    depthTest: true,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false
  });
  const xrayGroup = new THREE.Group();
  const xrTorso = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.56, 0.42), xrayMat);
  xrTorso.position.set(0, 1.18, 0);
  xrTorso.renderOrder = 20;
  const xrHead = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), xrayMat);
  xrHead.position.set(0.02, 1.59, 0);
  xrHead.renderOrder = 20;
  const xrLegL = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.62, 4, 6), xrayMat);
  xrLegL.position.set(0, 0.46, -0.115);
  xrLegL.renderOrder = 20;
  const xrLegR = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.62, 4, 6), xrayMat);
  xrLegR.position.set(0, 0.46, 0.115);
  xrLegR.renderOrder = 20;
  xrayGroup.add(xrTorso, xrHead, xrLegL, xrLegR);
  group.add(xrayGroup);

  // Nametag 3D
  const spriteMat = new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.set(0, 2.22, 0);
  sprite.scale.set(2.05, 0.48, 1);
  sprite.renderOrder = 25;
  group.add(sprite);

  return {
    group,
    bodyRoot,
    customAgentSlot: null,
    leftLeg,
    rightLeg,
    headGroup,
    weapons,
    sightline,
    xrayGroup,
    sprite,
    spriteMat,
    lastTagSig: "",
    lastWeaponCat: "rifle",
    lastFloorY: 0,
    lastWorldX: null,
    lastWorldZ: null,
    lastSpeed: 0,
    walkPhase: 0,
    smoothedYaw: 0,
    smoothedPitch: 0,
    hasInitAngles: false
  };
}

export class Demo3DEngine {
  constructor(options = {}) {
    this.container = options.container;
    this.mapName = String(options.mapName || "de_dust2").toLowerCase();
    this.mapMeta = options.mapMeta || null;
    this.onStatus = options.onStatus || (() => {});
    this.onSelectPlayer = options.onSelectPlayer || (() => {});
    this.onMultiChange = options.onMultiChange || (() => {});
    this.weaponIconMarkup = options.weaponIconMarkup || ((w) => esc(w || "—"));

    this.viewMode = "3d"; // "3d" | "multi"
    this.camMode = "director"; // "director" | "pov" | "free" | "orbit"
    this.multiLayout = "2x2"; // "2x1" | "2x2"
    this.focusedPlayerKey = "";
    this.multiSlots = ["auto", "auto", "auto", "auto"];
    this.resolvedMultiKeys = ["", "", "", ""];

    this.xray = true;
    this.showNames = true;
    this.showSightlines = true;
    this.showViewmodel = true;
    this.showKeys = true;
    this.currentFov = BASE_FOV;
    this.disposed = false;
    this.mapLoaded = false;
    this.mapBounds = new THREE.Box3(new THREE.Vector3(-40, -2, -40), new THREE.Vector3(40, 15, 40));
    this.floorMeshes = [];
    this.floorCache = new Map();
    this.raycaster = new THREE.Raycaster();
    this.downDir = new THREE.Vector3(0, -1, 0);

    // Estado do Auto-Diretor (GOTV Broadcast Observer)
    this.directorLockUntil = -1;
    this.directorLastRoundNum = -1;
    this.directorReason = "";

    // Feedback visual 1ª pessoa (dano, kill confirm, flash)
    this.lastPovHp = null;
    this.lastPovKey = "";
    this.damageFlashAlpha = 0;
    this.lastKillToastTick = -1;
    this.killToastUntil = 0;

    // Estado da câmera livre / órbita
    this.freeCam = {
      pos: new THREE.Vector3(0, 26, 26),
      yaw: 0,
      pitch: -0.68,
      moveSpeed: 18
    };
    this.orbit = {
      yaw: 0.7,
      pitch: 0.58,
      dist: 9.5
    };
    this.keys = new Set();
    this.dragging = false;
    this.lastPointer = { x: 0, y: 0 };

    // Entidades dinâmicas
    this.playerPool = new Map();
    this.utilGroup = new THREE.Group();
    this.tracerGroup = new THREE.Group();
    this.deathGroup = new THREE.Group();
    this.bombGroup = null;
    this.lastState = null;
    this.lastRound = null;
    this.radarImg = null;
    this.radarReady = false;
    this.lastMultiHudSig = "";
    this.lastPovHudSig = "";
    this.envRT = null;

    this._initDOM();
    this._initThree();
    this._initFallbackArena();
    this._bindEvents();
    this._loadRealMap();
    this._maybeLoadCustomAgents();
  }

  _initDOM() {
    this.root = document.createElement("div");
    this.root.className = "dt3d-root";
    this.root.innerHTML = `
      <canvas class="dt3d-canvas" data-dt3d-canvas></canvas>
      <div class="dt3d-status" data-dt3d-status hidden>
        <i class="dt3d-spinner"></i>
        <span data-dt3d-status-text>Carregando geometria 3D...</span>
      </div>
      <div class="dt3d-pov-overlay" data-dt3d-pov hidden>
        <div class="dt3d-fx-damage" data-dt3d-fx-damage></div>
        <div class="dt3d-fx-flash" data-dt3d-fx-flash></div>
        <div class="dt3d-scope-overlay" data-dt3d-scope hidden aria-hidden="true">
          <i class="sc-h"></i><i class="sc-v"></i><i class="sc-ring"></i><i class="sc-dot"></i>
        </div>
        <div class="dt3d-crosshair" data-dt3d-crosshair aria-hidden="true">
          <i class="ch-t"></i><i class="ch-b"></i><i class="ch-l"></i><i class="ch-r"></i>
        </div>
        <div class="dt3d-kill-toast" data-dt3d-kill-toast hidden></div>
        <div class="dt3d-minimap-wrap" data-dt3d-minimap-wrap title="Clique em um jogador para trocar o POV">
          <canvas width="188" height="188" data-dt3d-minimap></canvas>
        </div>
        <div class="dt3d-keys-hud" data-dt3d-keys hidden aria-hidden="true">
          <div class="dt3d-keys-row"><span data-key-bit="1">W</span></div>
          <div class="dt3d-keys-row"><span data-key-bit="4">A</span><span data-key-bit="2">S</span><span data-key-bit="8">D</span></div>
          <div class="dt3d-keys-row is-mods"><span data-key-bit="64">SHIFT</span><span data-key-bit="16">CTRL</span><span data-key-bit="32">SPACE</span></div>
        </div>
        <div class="dt3d-pov-card" data-dt3d-pov-card></div>
      </div>
      <div class="dt3d-free-hint" data-dt3d-free-hint>
        Arraste para girar · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> voar · <kbd>Q</kbd>/<kbd>E</kbd> altura · Duplo clique reseta · <kbd>1</kbd>–<kbd>0</kbd> POV
      </div>
      <div class="dt3d-multi-grid layout-2x2" data-dt3d-multi hidden></div>
    `;
    this.container.appendChild(this.root);

    this.canvas = this.root.querySelector("[data-dt3d-canvas]");
    this.statusEl = this.root.querySelector("[data-dt3d-status]");
    this.statusTextEl = this.root.querySelector("[data-dt3d-status-text]");
    this.povOverlayEl = this.root.querySelector("[data-dt3d-pov]");
    this.povCardEl = this.root.querySelector("[data-dt3d-pov-card]");
    this.crosshairEl = this.root.querySelector("[data-dt3d-crosshair]");
    this.scopeEl = this.root.querySelector("[data-dt3d-scope]");
    this.keysHudEl = this.root.querySelector("[data-dt3d-keys]");
    this.keyBitEls = new Map();
    this.keysHudEl?.querySelectorAll("[data-key-bit]").forEach((el) => {
      this.keyBitEls.set(Number(el.dataset.keyBit), el);
    });
    this.fxDamageEl = this.root.querySelector("[data-dt3d-fx-damage]");
    this.fxFlashEl = this.root.querySelector("[data-dt3d-fx-flash]");
    this.killToastEl = this.root.querySelector("[data-dt3d-kill-toast]");
    this.freeHintEl = this.root.querySelector("[data-dt3d-free-hint]");
    this.multiGridEl = this.root.querySelector("[data-dt3d-multi]");
    this.minimapCanvas = this.root.querySelector("[data-dt3d-minimap]");
    this.minimapCtx = this.minimapCanvas?.getContext("2d");

    const img = new Image();
    img.onload = () => { this.radarImg = img; this.radarReady = true; this._updateFallbackRadarTexture(); };
    img.src = `./assets/radars/${this.mapName}.png`;
  }

  _initThree() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.autoClear = false;

    const atmo = MAP_ATMOSPHERE[this.mapName] || MAP_ATMOSPHERE.default;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(atmo.skyTop);
    this.scene.fog = new THREE.FogExp2(atmo.fog, atmo.fogDensity);

    // Reflexos sutis de ambiente (PMREM procedural para metais de armas/capacetes)
    this.envRT = buildProceduralEnvMap(this.renderer, atmo);
    if (this.envRT?.texture) {
      this.scene.environment = this.envRT.texture;
    }

    this.skyDome = createSkyDome(atmo.skyTop, atmo.skyHorizon);
    this.scene.add(this.skyDome);

    const ambient = new THREE.AmbientLight(0xffffff, 0.24);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(atmo.hemiSky, atmo.hemiGround, atmo.hemiInt);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(atmo.sunColor, atmo.sunInt);
    sun.position.set(...atmo.sunPos);
    this.scene.add(sun);
    this.sunLight = sun;

    const fill = new THREE.DirectionalLight(atmo.fillColor, atmo.fillInt);
    fill.position.set(-atmo.sunPos[0] * 0.8, 42, -atmo.sunPos[2] * 0.8);
    this.scene.add(fill);

    this.mainCamera = new THREE.PerspectiveCamera(76, 16 / 9, 0.08, 650);
    this.slotCameras = [0, 1, 2, 3].map(() => new THREE.PerspectiveCamera(76, 16 / 9, 0.08, 520));

    // Cena dedicada do Viewmodel 1ª Pessoa (Source 2 style: FOV próprio + zero wall-clipping!)
    this.vmScene = new THREE.Scene();
    if (this.envRT?.texture) this.vmScene.environment = this.envRT.texture;
    this.vmCamera = new THREE.PerspectiveCamera(58, 16 / 9, 0.02, 10);
    const vmKey = new THREE.DirectionalLight(atmo.sunColor, 1.45);
    vmKey.position.set(1.5, 2.2, 1.4);
    const vmHemi = new THREE.HemisphereLight(atmo.hemiSky, atmo.hemiGround, 0.95);
    const vmRim = new THREE.DirectionalLight(0x93c5fd, 0.55);
    vmRim.position.set(-1.8, 1.0, -1.2);
    this.vmScene.add(vmKey, vmHemi, vmRim);
    this.fpViewmodel = buildFirstPersonViewmodel();
    this.vmScene.add(this.fpViewmodel.pivot);

    this.mapRoot = new THREE.Group();
    this.scene.add(this.mapRoot);
    this.scene.add(this.utilGroup);
    this.scene.add(this.tracerGroup);
    this.scene.add(this.deathGroup);

    // C4 3D pulsante
    const bomb = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.14, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.48 })
    );
    box.position.y = 0.08;
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    led.position.y = 0.22;
    const pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.65, 24),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.75, depthTest: false })
    );
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.position.y = 0.08;
    bomb.add(box, led, pulseRing);
    bomb.visible = false;
    bomb.userData = { led, pulseRing };
    this.bombGroup = bomb;
    this.scene.add(bomb);

    this.resize();
  }

  _initFallbackArena() {
    this.fallbackGroup = new THREE.Group();
    const meta = this.mapMeta || { posX: -2476, posY: 3239, scale: 4.4 };
    const sizeMeters = 1024 * (meta.scale || 4.8) * SCALE;
    const cx = ((meta.posY || 2400) - 512 * (meta.scale || 4.8)) * SCALE;
    const cz = ((meta.posX || -2400) + 512 * (meta.scale || 4.8)) * SCALE;

    const planeGeo = new THREE.PlaneGeometry(sizeMeters, sizeMeters);
    this.fallbackMat = new THREE.MeshBasicMaterial({
      color: 0x1e293b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92
    });
    const plane = new THREE.Mesh(planeGeo, this.fallbackMat);
    plane.rotation.x = -Math.PI / 2;
    plane.rotation.z = -Math.PI / 2;
    plane.position.set(cx, -0.05, cz);
    this.fallbackGroup.add(plane);

    const grid = new THREE.GridHelper(sizeMeters, 32, 0x334155, 0x1e293b);
    grid.position.set(cx, -0.03, cz);
    this.fallbackGroup.add(grid);

    this.scene.add(this.fallbackGroup);
    this.freeCam.pos.set(cx, 38, cz + 38);
    this.freeCam.yaw = -Math.PI / 2;
    this.freeCam.pitch = -0.78;
    this._updateFallbackRadarTexture();
  }

  _updateFallbackRadarTexture() {
    if (!this.radarReady || !this.radarImg || !this.fallbackMat) return;
    const tex = new THREE.Texture(this.radarImg);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.fallbackMat.map = tex;
    this.fallbackMat.color.setHex(0xffffff);
    this.fallbackMat.needsUpdate = true;
  }

  async _maybeLoadCustomAgents() {
    const cfg = (typeof window !== "undefined" && window.HLTPC_3D_AGENTS && typeof window.HLTPC_3D_AGENTS === "object")
      ? window.HLTPC_3D_AGENTS
      : {
          CT: ["./assets/agents-3d/ct.glb?v=2", "/api/agents-3d/ct.glb"],
          T: ["./assets/agents-3d/t.glb?v=2", "/api/agents-3d/t.glb"]
        };
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    for (const side of ["CT", "T"]) {
      if (AGENT_CACHE.has(side)) {
        for (const bundle of this.playerPool.values()) {
          if (bundle.side === side) this._attachCustomAgent(bundle, side);
        }
        continue;
      }
      const rawUrl = cfg[side];
      const urls = Array.isArray(rawUrl) ? rawUrl : (rawUrl ? [rawUrl] : []);
      for (const url of urls) {
        if (this.disposed) return;
        try {
          const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
          if (this.disposed) return;
          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const h = Math.max(0.1, box.max.y - box.min.y);
          const s = 1.78 / h;
          model.scale.setScalar(s);
          const scaledBox = new THREE.Box3().setFromObject(model);
          model.position.y -= scaledBox.min.y;
          model.traverse((obj) => {
            if (obj.isLight) { obj.intensity = 0; obj.visible = false; }
            if (obj.isMesh) {
              obj.frustumCulled = false;
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => {
                if (!m) return;
                if (m.roughness !== undefined) m.roughness = Math.max(m.roughness, 0.72);
                if (m.metalness !== undefined) m.metalness = Math.min(m.metalness, 0.35);
                if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
              });
            }
          });
          AGENT_CACHE.set(side, model);
          for (const bundle of this.playerPool.values()) {
            if (bundle.side === side) this._attachCustomAgent(bundle, side);
          }
          break;
        } catch {
          // Tenta fallback seguinte ou mantém operador procedural
        }
      }
    }
  }

  _attachCustomAgent(bundle, side) {
    const tpl = AGENT_CACHE.get(side);
    if (!tpl || bundle.customAgentSlot) return;
    const clone = SkeletonUtils.clone(tpl);
    clone.rotation.y = Math.PI / 2;
    bundle.bodyRoot.visible = false;
    bundle.group.add(clone);
    bundle.customAgentSlot = clone;
    bundle.customLegs = clone.getObjectByName("AgentLegs") || null;
    bundle.customUpper = clone.getObjectByName("AgentUpper") || null;
    bundle.customBaseUpperY = bundle.customUpper ? bundle.customUpper.position.y : 0.90;
  }

  async _loadRealMap() {
    const mapKey = this.mapName;
    if (!mapKey) return;

    if (MAP_CACHE.has(mapKey)) {
      const cached = MAP_CACHE.get(mapKey);
      this._attachLoadedMap(cached.clone(true));
      return;
    }

    this._setStatus(`Baixando mapa 3D (${mapKey})...`, true);
    const urls = [`./assets/maps-3d/${encodeURIComponent(mapKey)}.glb?v=2`, `/api/maps-3d/${encodeURIComponent(mapKey)}.glb`];
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const maxAniso = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);

    for (const url of urls) {
      if (this.disposed) return;
      try {
        const gltf = await new Promise((resolve, reject) => {
          loader.load(
            url,
            (res) => resolve(res),
            (evt) => {
              if (evt.total > 0) {
                const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
                this._setStatus(`Carregando mapa 3D · ${pct}%`, true);
              }
            },
            (err) => reject(err)
          );
        });
        if (this.disposed) return;
        const rootScene = gltf.scene;
        rootScene.traverse((obj) => {
          if (obj.isLight) {
            obj.intensity = 0;
            obj.visible = false;
            return;
          }
          if (obj.isMesh) {
            // Oculta meshes auxiliares do Source 2 que exportam sem shader (feixes de poeira/luz laranjas no escuro da D2, barreiras retake vermelhas da Nuke, glows aditivos)
            const nLow = String(obj.name || obj.parent?.name || "").toLowerCase();
            if (
              /(?:^|_)dust_00[12]b?(?:\.|$|_)/.test(nLow) ||
              nLow.includes("retake_asite") ||
              nLow.includes("retake_bsite") ||
              nLow.includes("window_additive") ||
              nLow.includes("glow_off") ||
              /unnamed_\d+.*merged_hammer_mesh/.test(nLow)
            ) {
              obj.visible = false;
              return;
            }
            if (obj.geometry) {
              obj.geometry.computeBoundingBox();
              obj.geometry.computeBoundingSphere();
            }
            // Evita meshes quantizados/meshopt sumindo ao girar a câmera
            obj.frustumCulled = false;
            if (obj.material) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => {
                if (m.transparent && !m.map && (m.opacity === undefined || m.opacity >= 0.98)) {
                  // Se for um BLEND sem textura com cor laranja/avermelhada (feixe de luz/helper sem nome), oculta em vez de virar parede sólida!
                  const c = m.color;
                  if (c && c.r > 0.32 && c.r > c.b * 2.2) {
                    obj.visible = false;
                    return;
                  }
                  m.transparent = false;
                  m.depthWrite = true;
                }
                if (m.alphaTest > 0) {
                  m.alphaTest = Math.min(m.alphaTest, 0.42);
                  m.transparent = false;
                  m.depthWrite = true;
                  m.side = THREE.DoubleSide;
                } else if (m.transparent) {
                  // BLEND (vidros, água, decals): depthWrite=false impede que abram "buracos invisíveis" nas paredes atrás
                  m.depthWrite = false;
                  m.side = THREE.DoubleSide;
                } else {
                  m.depthWrite = true;
                  m.side = THREE.DoubleSide;
                }
                if (m.emissive && (m.emissive.r > 0 || m.emissive.g > 0 || m.emissive.b > 0)) {
                  m.emissiveIntensity = Math.min(m.emissiveIntensity ?? 1, 0.25);
                }
                if (m.roughness !== undefined) m.roughness = Math.max(m.roughness, 0.80);
                if (m.metalness !== undefined) m.metalness = Math.min(m.metalness, 0.16);
                if (m.envMapIntensity !== undefined) m.envMapIntensity = 0.25;
                if (m.map) {
                  m.map.anisotropy = maxAniso;
                  m.map.colorSpace = THREE.SRGBColorSpace;
                } else if (m.color) {
                  const lum = m.color.r * 0.299 + m.color.g * 0.587 + m.color.b * 0.114;
                  if (lum > 0.85 || lum < 0.04) {
                    const fallbackTint = this.mapName.includes("dust") || this.mapName.includes("mirage") || this.mapName.includes("anubis")
                      ? 0xc4b092
                      : this.mapName.includes("ancient")
                        ? 0x7a8772
                        : 0x9aa3ae;
                    m.color.setHex(fallbackTint);
                  }
                }
              });
            }
          }
        });
        MAP_CACHE.set(mapKey, rootScene);
        this._attachLoadedMap(rootScene.clone(true));
        this._setStatus("", false);
        return;
      } catch {
        // Tenta próxima URL fallback
      }
    }

    if (!this.disposed) {
      this.mapFailed = true;
      this._setStatus("Arena tática 3D ativa", true);
      setTimeout(() => this._setStatus("", false), 2200);
    }
  }

  _attachLoadedMap(model) {
    this.mapRoot.clear();
    this.mapRoot.add(model);
    this.mapLoaded = true;
    this.floorCache.clear();

    const meshes = [];
    model.traverse((obj) => {
      if (obj.isMesh && obj.geometry) meshes.push(obj);
    });
    this.floorMeshes = meshes;

    const box = new THREE.Box3().setFromObject(model);
    if (!box.isEmpty()) {
      this.mapBounds = box;
      const center = new THREE.Vector3();
      box.getCenter(center);
      const size = new THREE.Vector3();
      box.getSize(size);
      const span = Math.max(size.x, size.z, 40);
      this.defaultAerialCenter = center.clone();
      this.defaultAerialSpan = span;
      if (this.camMode === "free") {
        this.freeCam.pos.set(center.x, box.max.y + span * 0.24, center.z + span * 0.34);
        this.freeCam.yaw = -Math.PI / 2;
        this.freeCam.pitch = -0.68;
      }
    }

    if (this.fallbackGroup) this.fallbackGroup.visible = false;
    this.onStatus({ mapLoaded: true, mapName: this.mapName });
  }

  _setStatus(text, show) {
    if (!this.statusEl || !this.statusTextEl) return;
    this.statusEl.hidden = !show;
    if (text) this.statusTextEl.textContent = text;
  }

  _resolveFloorY(gx, gz, prevY = null, fallbackY = 0) {
    if (!this.mapLoaded || !this.floorMeshes.length) return fallbackY;
    const key = `${Math.round(gx)},${Math.round(gz)}`;
    let hits = this.floorCache.get(key);
    if (!hits) {
      const originY = Math.max(this.mapBounds.max.y + 4, 30);
      this.raycaster.set(new THREE.Vector3(gx, originY, gz), this.downDir);
      this.raycaster.far = 220;
      const intersects = this.raycaster.intersectObjects(this.floorMeshes, false);
      const raw = [];
      for (const it of intersects) {
        if (it.face && it.face.normal && Math.abs(it.face.normal.y) < 0.62) continue;
        if (it.point.y < this.mapBounds.min.y + 0.2 && intersects.length > 1) continue;
        raw.push(it.point.y);
      }
      raw.sort((a, b) => a - b);
      hits = [];
      for (const y of raw) {
        if (!hits.length || Math.abs(y - hits[hits.length - 1]) > 0.5) hits.push(y);
      }
      this.floorCache.set(key, hits);
    }
    if (!hits.length) return Number.isFinite(prevY) ? prevY : fallbackY;
    if (!Number.isFinite(prevY)) {
      // Escolhe o piso jogável inferior (evita prender câmera no telhado de túneis/palácio)
      const playableLow = this.mapBounds.min.y + (this.mapBounds.max.y - this.mapBounds.min.y) * 0.45;
      const groundCandidates = hits.filter((y) => y <= playableLow);
      return groundCandidates.length ? groundCandidates[0] : hits[0];
    }
    let best = hits[0];
    let bestDist = Infinity;
    for (const hy of hits) {
      const d = Math.abs(hy - prevY);
      if (d < bestDist) { bestDist = d; best = hy; }
    }
    // Evita teleporte súbito para telhados quando o jogador entra sob cobertura (degrau máx 2.6m)
    if (bestDist > 2.6) return prevY;
    return best;
  }

  _bindEvents() {
    this._onPointerDown = (e) => {
      if (this.viewMode !== "3d" || this.camMode === "pov" || this.camMode === "director") return;
      this.dragging = true;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture?.(e.pointerId);
    };
    this._onPointerMove = (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      if (this.camMode === "free") {
        this.freeCam.yaw -= dx * 0.0052;
        this.freeCam.pitch = clamp(this.freeCam.pitch - dy * 0.0046, -1.48, 1.35);
      } else if (this.camMode === "orbit") {
        this.orbit.yaw -= dx * 0.0065;
        this.orbit.pitch = clamp(this.orbit.pitch + dy * 0.0055, 0.14, 1.35);
      }
    };
    this._onPointerUp = () => { this.dragging = false; };
    this._onWheel = (e) => {
      if (this.viewMode !== "3d") return;
      e.preventDefault();
      if (this.camMode === "free") {
        const dir = new THREE.Vector3();
        this.mainCamera.getWorldDirection(dir);
        this.freeCam.pos.addScaledVector(dir, e.deltaY < 0 ? 3.5 : -3.5);
      } else if (this.camMode === "orbit") {
        this.orbit.dist = clamp(this.orbit.dist * (e.deltaY < 0 ? 0.88 : 1.14), 3.2, 32);
      }
    };
    this._onDblClick = () => {
      if (this.viewMode !== "3d" || this.camMode !== "free") return;
      this.resetFreeCamera();
    };
    this._onKeyDown = (e) => {
      if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === "k" && !e.repeat) {
        this.showKeys = !this.showKeys;
        if (!this.showKeys && this.keysHudEl) this.keysHudEl.hidden = true;
      }
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.key.toLowerCase());
    };

    this.canvas.addEventListener("pointerdown", this._onPointerDown);
    this.canvas.addEventListener("pointermove", this._onPointerMove);
    this.canvas.addEventListener("pointerup", this._onPointerUp);
    this.canvas.addEventListener("pointercancel", this._onPointerUp);
    this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
    this.canvas.addEventListener("dblclick", this._onDblClick);
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);

    // Clique no mini-radar 2D durante POV/Diretor para trocar de jogador instantaneamente
    this.minimapCanvas?.addEventListener("click", (e) => {
      if (!this.lastState) return;
      const rect = this.minimapCanvas.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * 188;
      const cy = ((e.clientY - rect.top) / rect.height) * 188;
      const meta = this.mapMeta;
      let nearest = null;
      let bestDist = 22;
      for (const p of this.lastState.players) {
        if (!p.alive) continue;
        const pt = this._worldToMinimap(p.x, p.y, meta);
        const d = Math.hypot(pt.x - cx, pt.y - cy);
        if (d < bestDist) { bestDist = d; nearest = p; }
      }
      if (nearest) {
        const key = nearest.steamid || nearest.name;
        this.focusPlayer(key, "pov");
        this.onSelectPlayer(key, nearest.name);
        this.onMultiChange({ camMode: "pov" });
      }
    });
  }

  _worldToMinimap(x, y, meta) {
    if (meta && !meta.autoBounds) {
      return {
        x: ((x - meta.posX) / meta.scale / 1024) * 188,
        y: ((meta.posY - y) / meta.scale / 1024) * 188
      };
    }
    return { x: 94, y: 94 };
  }

  resetFreeCamera() {
    if (this.defaultAerialCenter) {
      const span = this.defaultAerialSpan || 60;
      this.freeCam.pos.set(
        this.defaultAerialCenter.x,
        this.mapBounds.max.y + span * 0.24,
        this.defaultAerialCenter.z + span * 0.34
      );
      this.freeCam.yaw = -Math.PI / 2;
      this.freeCam.pitch = -0.68;
    }
  }

  setViewMode(mode) {
    this.viewMode = mode === "multi" ? "multi" : "3d";
    this._syncOverlays();
    this.resize();
  }

  setCamMode(mode) {
    this.camMode = ["director", "pov", "free", "orbit"].includes(mode) ? mode : "director";
    if (this.camMode === "director") {
      this.directorLockUntil = -1;
    }
    if ((this.camMode === "pov" || this.camMode === "orbit") && !this.focusedPlayerKey && this.lastState) {
      const firstAlive = this.lastState.players.find((p) => p.alive) || this.lastState.players[0];
      if (firstAlive) this.focusedPlayerKey = firstAlive.steamid || firstAlive.name;
    }
    this._syncOverlays();
  }

  setMultiLayout(layout) {
    this.multiLayout = layout === "2x1" ? "2x1" : "2x2";
    this.lastMultiHudSig = "";
    this._syncOverlays();
    this.resize();
  }

  setMultiSlot(slotIndex, targetKey) {
    if (slotIndex < 0 || slotIndex > 3) return;
    this.multiSlots[slotIndex] = targetKey || "auto";
    this.lastMultiHudSig = "";
  }

  focusPlayer(playerKey, switchToCam = "pov") {
    this.focusedPlayerKey = playerKey;
    if (this.viewMode === "multi") {
      this.multiSlots[0] = playerKey;
      this.lastMultiHudSig = "";
    } else if (switchToCam) {
      this.camMode = switchToCam;
      this._syncOverlays();
    }
  }

  cycleAlivePlayer(delta) {
    const alive = (this.lastState?.players || []).filter((p) => p.alive);
    if (!alive.length) return;
    const idx = alive.findIndex((p) => (p.steamid || p.name) === this.focusedPlayerKey);
    const next = alive[(idx + delta + alive.length) % alive.length];
    if (next) {
      const key = next.steamid || next.name;
      this.focusPlayer(key, "pov");
      this.onSelectPlayer(key, next.name);
      this.onMultiChange({ camMode: "pov" });
    }
  }

  setXRay(enabled) {
    this.xray = Boolean(enabled);
  }

  setShowNames(enabled) {
    this.showNames = Boolean(enabled);
  }

  setShowSightlines(enabled) {
    this.showSightlines = Boolean(enabled);
  }

  setShowViewmodel(enabled) {
    this.showViewmodel = Boolean(enabled);
  }

  _syncOverlays() {
    const isMulti = this.viewMode === "multi";
    const isPov = !isMulti && (this.camMode === "pov" || this.camMode === "director");
    const isFree = !isMulti && this.camMode === "free";

    if (this.povOverlayEl) this.povOverlayEl.hidden = !isPov;
    if (this.freeHintEl) this.freeHintEl.hidden = !isFree;
    if (this.multiGridEl) {
      this.multiGridEl.hidden = !isMulti;
      this.multiGridEl.classList.toggle("layout-2x1", this.multiLayout === "2x1");
      this.multiGridEl.classList.toggle("layout-2x2", this.multiLayout === "2x2");
    }
  }

  resize() {
    if (this.disposed || !this.container) return;
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.mainCamera.aspect = w / h;
    this.mainCamera.updateProjectionMatrix();
    if (this.vmCamera) {
      this.vmCamera.aspect = w / h;
      this.vmCamera.updateProjectionMatrix();
    }
  }

  getDataURL() {
    try { return this.canvas.toDataURL("image/png"); }
    catch { return ""; }
  }

  // ==========================================================================
  // AUTO-DIRETOR (GOTV BROADCAST OBSERVER)
  // ==========================================================================
  _pickDirectorTarget(round, state) {
    const players = state.players || [];
    const alive = players.filter((p) => p.alive);
    if (!alive.length) return this.focusedPlayerKey;

    const roundNum = round?.number ?? -1;
    const nowSec = Number(state.elapsedSec) || 0;
    if (roundNum !== this.directorLastRoundNum || nowSec + 1.5 < this.directorLockUntil - 3.5) {
      this.directorLastRoundNum = roundNum;
      this.directorLockUntil = -1;
    }

    const currentAlive = alive.find((p) => (p.steamid || p.name) === this.focusedPlayerKey);
    const events = round?.timelineEvents || [];
    const curTick = state.tick || 0;

    // 1) Próxima kill nos próximos 3.8s (ou acontecendo agora nos últimos 0.4s)
    const upcomingKills = events
      .filter((e) => e.type === "kill")
      .map((e) => ({ ev: e, dt: (e.tick - curTick) / TICK_RATE }))
      .filter((x) => x.dt >= -0.35 && x.dt <= 3.8)
      .sort((a, b) => Math.abs(a.dt) - Math.abs(b.dt));

    if (upcomingKills.length) {
      const next = upcomingKills[0];
      const actor = alive.find((p) => p.name === next.ev.actor);
      if (actor) {
        const key = actor.steamid || actor.name;
        if (key !== this.focusedPlayerKey && (!currentAlive || nowSec >= this.directorLockUntil || next.dt <= 1.2)) {
          this.focusedPlayerKey = key;
          this.directorLockUntil = nowSec + Math.max(2.6, next.dt + 1.8);
          this.directorReason = next.ev.hs ? "duelo (HS)" : "duelo iminente";
        }
        return this.focusedPlayerKey;
      }
    }

    // Mantém foco estável enquanto o jogador estiver vivo dentro da janela de lock
    if (currentAlive && nowSec < this.directorLockUntil) {
      return this.focusedPlayerKey;
    }

    // 2) Clutch (1 vivo de algum lado)
    const aliveCt = alive.filter((p) => p.side === "CT");
    const aliveT = alive.filter((p) => p.side === "T");
    if (aliveCt.length === 1 && aliveT.length >= 1) {
      this.focusedPlayerKey = aliveCt[0].steamid || aliveCt[0].name;
      this.directorLockUntil = nowSec + 3.5;
      this.directorReason = `clutch 1v${aliveT.length}`;
      return this.focusedPlayerKey;
    }
    if (aliveT.length === 1 && aliveCt.length >= 1) {
      this.focusedPlayerKey = aliveT[0].steamid || aliveT[0].name;
      this.directorLockUntil = nowSec + 3.5;
      this.directorReason = `clutch 1v${aliveCt.length}`;
      return this.focusedPlayerKey;
    }

    // 3) Plant / Defuse iminente nos próximos 4s
    const bombEv = events.find((e) => (e.type === "bomb_planted" || e.type === "bomb_defused") && (e.tick - curTick) / TICK_RATE >= -0.5 && (e.tick - curTick) / TICK_RATE <= 4.0);
    if (bombEv) {
      const actor = alive.find((p) => p.name === bombEv.actor);
      if (actor) {
        this.focusedPlayerKey = actor.steamid || actor.name;
        this.directorLockUntil = nowSec + 3.0;
        this.directorReason = bombEv.type === "bomb_planted" ? "plant C4" : "defuse C4";
        return this.focusedPlayerKey;
      }
    }

    // 4) Jogador mais próximo de um inimigo (prestes a abrir pixel)
    let bestP = currentAlive || alive[0];
    let bestDist = Infinity;
    for (const ct of aliveCt) {
      for (const tr of aliveT) {
        const d = Math.hypot((ct.x || 0) - (tr.x || 0), (ct.y || 0) - (tr.y || 0));
        if (d < bestDist) {
          bestDist = d;
          bestP = state.planted ? ct : tr; // Pós-plant prioriza retake CT; pré-plant prioriza entry TR
        }
      }
    }
    if (bestP) {
      this.focusedPlayerKey = bestP.steamid || bestP.name;
      this.directorLockUntil = nowSec + 2.4;
      this.directorReason = "ação próxima";
    }
    return this.focusedPlayerKey;
  }

  _syncEntities(round, state, dt) {
    const players = state.players || [];
    const hasZ = players.some((p) => Number.isFinite(Number(p.z)) && Number(p.z) !== 0);
    const seen = new Set();
    const smoothA = 1 - Math.exp(-Math.min(dt, 0.1) * 14);
    const showLines = this.showSightlines && this.viewMode === "3d" && (this.camMode === "free" || this.camMode === "orbit");

    for (const p of players) {
      const key = p.steamid || p.name;
      seen.add(key);
      let bundle = this.playerPool.get(key);
      if (!bundle || bundle.side !== p.side) {
        if (bundle) this.scene.remove(bundle.group);
        bundle = createOperatorMesh(p.side);
        bundle.side = p.side;
        this._attachCustomAgent(bundle, p.side);
        this.playerPool.set(key, bundle);
        this.scene.add(bundle.group);
      }

      bundle.group.visible = Boolean(p.alive);
      if (!p.alive) continue;

      const pos = sourceToThree(p.x, p.y, hasZ ? p.z : 0);
      if (!hasZ) {
        pos.y = this._resolveFloorY(pos.x, pos.z, bundle.hasFloorInit ? bundle.lastFloorY : null, this.defaultAerialCenter ? this.defaultAerialCenter.y - 3 : 0);
        bundle.hasFloorInit = true;
      }
      bundle.lastFloorY = pos.y;
      bundle.group.position.set(pos.x, pos.y, pos.z);

      // Velocidade instantânea + animação de passada
      let speed = 0;
      if (bundle.lastWorldX !== null && bundle.lastWorldZ !== null) {
        const moveDist = Math.hypot(pos.x - bundle.lastWorldX, pos.z - bundle.lastWorldZ);
        speed = dt > 0.001 ? Math.min(8, moveDist / dt) : 0;
        if (moveDist > 0.015) {
          bundle.walkPhase += Math.min(moveDist * 3.2, 0.9);
          const swing = Math.sin(bundle.walkPhase) * 0.42;
          bundle.leftLeg.rotation.z = swing;
          bundle.rightLeg.rotation.z = -swing;
        } else {
          bundle.leftLeg.rotation.z = lerp(bundle.leftLeg.rotation.z, 0, smoothA);
          bundle.rightLeg.rotation.z = lerp(bundle.rightLeg.rotation.z, 0, smoothA);
        }
      }
      bundle.lastSpeed = lerp(bundle.lastSpeed || 0, speed, smoothA);
      bundle.lastWorldX = pos.x;
      bundle.lastWorldZ = pos.z;

      const targetYaw = Number(p.yaw) || 0;
      const targetPitch = Number(p.pitch) || 0;
      if (!bundle.hasInitAngles) {
        bundle.smoothedYaw = targetYaw;
        bundle.smoothedPitch = targetPitch;
        bundle.hasInitAngles = true;
      } else {
        let diff = ((targetYaw - bundle.smoothedYaw + 540) % 360) - 180;
        bundle.smoothedYaw += diff * smoothA;
        bundle.smoothedPitch = lerp(bundle.smoothedPitch, targetPitch, smoothA);
      }

      const yawRad = (bundle.smoothedYaw * Math.PI) / 180;
      bundle.group.rotation.y = yawRad - Math.PI / 2;
      bundle.headGroup.rotation.z = -(bundle.smoothedPitch * Math.PI) / 180 * 0.6;

      // Agachamento real (duck) + inclinação de pitch + passo tático suave no agente CS2 / procedural
      const duck = clamp(Number(p.duck) || 0, 0, 1);
      const bobStep = bundle.lastSpeed > 0.35 ? Math.abs(Math.sin(bundle.walkPhase)) * 0.035 : 0;
      if (bundle.customAgentSlot) {
        if (bundle.customLegs && bundle.customUpper) {
          bundle.customLegs.scale.y = lerp(1.0, 0.56, duck);
          bundle.customUpper.position.y = lerp(bundle.customBaseUpperY, bundle.customBaseUpperY - 0.40, duck) + bobStep;
          bundle.customUpper.rotation.x = clamp(((bundle.smoothedPitch * Math.PI) / 180) * 0.42, -0.52, 0.52);
        } else {
          bundle.customAgentSlot.scale.y = lerp(1.0, 0.72, duck);
          bundle.customAgentSlot.position.y = bobStep;
        }
      } else {
        bundle.bodyRoot.scale.y = lerp(1.0, 0.76, duck);
        bundle.bodyRoot.position.y = -0.06 * duck + bobStep;
      }
      bundle.xrayGroup.scale.y = lerp(1.0, 0.72, duck);
      bundle.sprite.position.y = lerp(2.22, 1.78, duck);

      const prof = classifyWeaponProfile(p.weapon);
      if (prof.cat !== bundle.lastWeaponCat && bundle.weapons?.variants) {
        bundle.lastWeaponCat = prof.cat;
        for (const [k, mesh] of Object.entries(bundle.weapons.variants)) {
          mesh.visible = k === prof.cat;
        }
      }

      bundle.sightline.visible = showLines;
      bundle.xrayGroup.visible = this.xray;
      bundle.sprite.visible = this.showNames;

      const tagSig = `${p.name}:${Math.round(p.hp || 0)}:${p.side}`;
      if (tagSig !== bundle.lastTagSig) {
        bundle.lastTagSig = tagSig;
        bundle.spriteMat.map?.dispose?.();
        bundle.spriteMat.map = makeNameTagTexture(p.name, p.side, p.hp);
        bundle.spriteMat.needsUpdate = true;
      }

      bundle.worldPos = pos;
      bundle.playerData = p;
    }

    for (const [key, bundle] of this.playerPool.entries()) {
      if (!seen.has(key)) bundle.group.visible = false;
    }

    this._syncUtilitiesAndEvents(round, state, hasZ);
  }

  _clearEphemeralGroup(grp) {
    while (grp.children.length) {
      const c = grp.children.pop();
      if (c.userData?.disposeGeo) c.geometry?.dispose?.();
      // Geometrias e texturas são compartilhadas em SHARED_FX: só descarta materiais únicos efêmeros!
      if (c.material && !c.userData?.sharedMat) c.material.dispose?.();
    }
  }

  _nearestPlayerFloorY(gx, gz) {
    let bestY = null;
    let bestD = Infinity;
    for (const bundle of this.playerPool.values()) {
      if (!bundle.worldPos || !bundle.playerData?.alive) continue;
      const d = Math.hypot(bundle.worldPos.x - gx, bundle.worldPos.z - gz);
      if (d < bestD) { bestD = d; bestY = bundle.worldPos.y; }
    }
    return bestD < 28 ? bestY : null;
  }

  _findPlayerPosAtTick(round, playerName, targetTick, hasZ) {
    const frames = round?.frames || [];
    if (!frames.length || !playerName) return null;
    let closest = frames[0];
    let bestDt = Math.abs((frames[0].tick || 0) - targetTick);
    for (let i = 1; i < frames.length; i += 1) {
      const dt = Math.abs((frames[i].tick || 0) - targetTick);
      if (dt < bestDt) { bestDt = dt; closest = frames[i]; }
      else if ((frames[i].tick || 0) > targetTick) break;
    }
    const p = (closest.players || []).find((pl) => pl.name === playerName);
    if (!p) return null;
    const pos = sourceToThree(p.x, p.y, hasZ ? p.z : 0);
    if (!hasZ) {
      const refY = this._nearestPlayerFloorY(pos.x, pos.z);
      pos.y = this._resolveFloorY(pos.x, pos.z, refY);
    }
    return pos;
  }

  _syncUtilitiesAndEvents(round, state, hasZ) {
    const fx = getSharedFxAssets();
    this._clearEphemeralGroup(this.utilGroup);
    this._clearEphemeralGroup(this.tracerGroup);
    this._clearEphemeralGroup(this.deathGroup);

    const events = round?.timelineEvents || [];
    const nowMs = performance.now();
    const upAxis = new THREE.Vector3(0, 1, 0);
    const dirVec = new THREE.Vector3();
    const midVec = new THREE.Vector3();

    for (const ev of events) {
      if (["smoke", "fire", "he", "flash"].includes(ev.type)) {
        if (!ev.x && !ev.y) continue;
        const dur = ev.durationSec || (ev.type === "smoke" ? 18 : ev.type === "fire" ? 7 : 0.75);
        const age = (state.tick - ev.tick) / TICK_RATE;
        if (age < 0 || age > dur) continue;

        const pt = sourceToThree(ev.x, ev.y, hasZ && ev.z ? ev.z : 0);
        if (!hasZ || !ev.z) {
          pt.y = this._resolveFloorY(pt.x, pt.z, this._nearestPlayerFloorY(pt.x, pt.z));
        }

        if (ev.type === "smoke") {
          // Smoke 3D estilizada limpa (cluster de volumes matte suaves, sem cartas girando!)
          const remain = clamp(1 - age / dur, 0, 1);
          const bloom = clamp(age / 0.65, 0, 1);
          const easeBloom = 1 - Math.pow(1 - bloom, 3);
          const fade = remain < 0.14 ? remain / 0.14 : 1;
          const tint = ev.side === "CT" ? 0xcad9e8 : ev.side === "T" ? 0xdfd8cc : 0xd6dfe8;

          const puffs = SMOKE_PUFF_OFFSETS.slice(0, 7);
          for (let i = 0; i < puffs.length; i += 1) {
            const pf = puffs[i];
            const breathe = 1 + Math.sin(nowMs * 0.0012 + pf.p) * 0.03;
            const mat = new THREE.MeshLambertMaterial({
              color: tint,
              transparent: true,
              opacity: clamp(0.84 * fade * (0.45 + 0.55 * easeBloom), 0, 0.86),
              depthWrite: false
            });
            const puff = new THREE.Mesh(fx.unitIco, mat);
            const r = 1.68 * pf.s * (0.35 + 0.65 * easeBloom) * breathe;
            puff.position.set(
              pt.x + pf.x * 0.85 * easeBloom,
              pt.y + pf.y * 0.85 * easeBloom,
              pt.z + pf.z * 0.85 * easeBloom
            );
            puff.scale.set(r * 1.08, r * 0.86, r * 1.08);
            puff.renderOrder = 6;
            this.utilGroup.add(puff);
          }
        } else if (ev.type === "fire") {
          // Molotov limpa no chão: tapete de brasas + núcleo quente compacto (sem sprites gigantes)
          const remain = clamp(1 - age / dur, 0, 1);
          const fade = remain < 0.15 ? remain / 0.15 : 1;
          const emberMat = new THREE.MeshBasicMaterial({
            map: fx.emberTex,
            transparent: true,
            opacity: 0.86 * fade,
            depthWrite: false,
            blending: THREE.AdditiveBlending
          });
          const ember = new THREE.Mesh(fx.unitPlane, emberMat);
          ember.rotation.x = -Math.PI / 2;
          ember.position.set(pt.x, pt.y + 0.06, pt.z);
          ember.scale.set(4.8, 4.8, 1);
          this.utilGroup.add(ember);

          const lowFlames = FLAME_OFFSETS.slice(0, 4);
          for (const fl of lowFlames) {
            const flicker = 0.85 + Math.sin(nowMs * 0.016 + fl.phase) * 0.16;
            const fMat = new THREE.SpriteMaterial({
              map: fx.flameTex,
              transparent: true,
              opacity: 0.65 * fade,
              depthWrite: false,
              blending: THREE.AdditiveBlending
            });
            const sp = new THREE.Sprite(fMat);
            const h = 0.72 * fl.s * flicker;
            sp.position.set(pt.x + fl.x * 0.75, pt.y + h * 0.42, pt.z + fl.z * 0.75);
            sp.scale.set(0.85 * fl.s, h, 1);
            sp.renderOrder = 8;
            this.utilGroup.add(sp);
          }
        } else if (ev.type === "flash") {
          // Flash limpa e rápida (0.55s)
          const prog = clamp(age / 0.55, 0, 1);
          if (prog < 1) {
            const starMat = new THREE.SpriteMaterial({
              map: fx.flashTex,
              color: 0xffffff,
              transparent: true,
              opacity: (1 - prog) * 0.82,
              depthWrite: false,
              blending: THREE.AdditiveBlending
            });
            const star = new THREE.Sprite(starMat);
            const sz = 0.9 + prog * 2.2;
            star.position.set(pt.x, pt.y + 1.35, pt.z);
            star.scale.set(sz, sz, 1);
            star.renderOrder = 10;
            this.utilGroup.add(star);
          }
        } else {
          // HE Grenade: anel de impacto limpo no piso + flash curto (0.55s, sem bola wireframe!)
          const prog = clamp(age / 0.55, 0, 1);
          if (prog < 1) {
            const ringMat = new THREE.MeshBasicMaterial({
              color: 0xf97316,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: (1 - prog) * 0.78,
              depthWrite: false,
              blending: THREE.AdditiveBlending
            });
            const ring = new THREE.Mesh(fx.unitRing, ringMat);
            ring.rotation.x = -Math.PI / 2;
            ring.position.set(pt.x, pt.y + 0.12, pt.z);
            ring.scale.setScalar(0.5 + prog * 3.8);
            this.utilGroup.add(ring);

            if (prog < 0.45) {
              const burst = new THREE.Sprite(new THREE.SpriteMaterial({
                map: fx.flashTex,
                color: 0xfb923c,
                transparent: true,
                opacity: (1 - prog / 0.45) * 0.85,
                depthWrite: false,
                blending: THREE.AdditiveBlending
              }));
              burst.position.set(pt.x, pt.y + 0.85, pt.z);
              burst.scale.setScalar(1.4 + prog * 2.6);
              this.utilGroup.add(burst);
            }
          }
        }
      } else if (ev.type === "kill") {
        const age = (state.tick - ev.tick) / TICK_RATE;
        if (age < 0 || (!ev.x && !ev.y)) continue;

        const vPos = sourceToThree(ev.x, ev.y, hasZ && ev.z ? ev.z : 0);
        if (!hasZ || !ev.z) {
          vPos.y = this._resolveFloorY(vPos.x, vPos.z, this._nearestPlayerFloorY(vPos.x, vPos.z));
        }

        // Marcador de abate discreto no chão
        const victimSide = ev.side === "CT" ? "T" : "CT";
        const deathMat = new THREE.MeshBasicMaterial({
          map: victimSide === "CT" ? fx.deathCtTex : fx.deathTTex,
          transparent: true,
          opacity: age < 1.8 ? 0.85 : 0.36,
          depthWrite: false
        });
        const mark = new THREE.Mesh(fx.unitPlane, deathMat);
        mark.rotation.x = -Math.PI / 2;
        mark.position.set(vPos.x, vPos.y + 0.04, vPos.z);
        mark.scale.set(1.15, 1.15, 1);
        this.deathGroup.add(mark);

        // Traçante limpo e curto (0.30s) fixado na posição EXATA do tiro no tick da kill!
        if (age <= 0.30) {
          const fade = clamp(1 - age / 0.30, 0, 1);
          const shotOrigin = this._findPlayerPosAtTick(round, ev.actor, ev.tick, hasZ);
          if (shotOrigin) {
            const startVec = new THREE.Vector3(shotOrigin.x, shotOrigin.y + 1.48, shotOrigin.z);
            const endVec = new THREE.Vector3(vPos.x, vPos.y + 1.38, vPos.z);

            dirVec.subVectors(endVec, startVec);
            const dist = dirVec.length();
            if (dist > 0.35 && dist < 140) {
              midVec.addVectors(startVec, endVec).multiplyScalar(0.5);
              const quat = new THREE.Quaternion().setFromUnitVectors(upAxis, dirVec.clone().normalize());

              const beamMat = new THREE.MeshBasicMaterial({
                color: ev.hs ? 0xfef08a : 0xfde68a,
                transparent: true,
                opacity: fade * 0.88,
                blending: THREE.AdditiveBlending,
                depthWrite: false
              });
              const beam = new THREE.Mesh(fx.unitCylinder, beamMat);
              beam.position.copy(midVec);
              beam.quaternion.copy(quat);
              const radius = ev.hs ? 0.016 : 0.011;
              beam.scale.set(radius, dist, radius);
              this.tracerGroup.add(beam);

              if (age < 0.12) {
                const flashAlpha = 1 - age / 0.12;
                const muzzleSp = new THREE.Sprite(new THREE.SpriteMaterial({
                  map: fx.flashTex,
                  transparent: true,
                  opacity: flashAlpha * 0.85,
                  blending: THREE.AdditiveBlending,
                  depthWrite: false
                }));
                muzzleSp.position.copy(startVec);
                muzzleSp.scale.set(0.65, 0.65, 1);
                this.tracerGroup.add(muzzleSp);
              }
            }
          }
        }
      }
    }

    // Traçantes rápidos de todos os disparos reais (weapon_fire) nos últimos 0.14s
    const shots = round?.shots || [];
    if (shots.length) {
      const curTick = state.tick || 0;
      const minShotTick = curTick - Math.ceil(TICK_RATE * 0.14);
      for (let i = 0; i < shots.length; i += 1) {
        const sh = shots[i];
        if (sh.tick < minShotTick) continue;
        if (sh.tick > curTick) break;
        const age = (curTick - sh.tick) / TICK_RATE;
        if (age < 0 || age > 0.14) continue;
        const fade = clamp(1 - age / 0.14, 0, 1);
        const orig = sourceToThree(sh.x, sh.y, hasZ ? sh.z : 0);
        if (!hasZ) {
          orig.y = this._resolveFloorY(orig.x, orig.z, this._nearestPlayerFloorY(orig.x, orig.z));
        }
        const fwd = forwardFromAngles(sh.yaw, sh.pitch);
        const startVec = new THREE.Vector3(orig.x + fwd.x * 0.45, orig.y + 1.48 + fwd.y * 0.45, orig.z + fwd.z * 0.45);
        const dist = 20;
        const endVec = new THREE.Vector3(startVec.x + fwd.x * dist, startVec.y + fwd.y * dist, startVec.z + fwd.z * dist);
        dirVec.subVectors(endVec, startVec).normalize();
        midVec.addVectors(startVec, endVec).multiplyScalar(0.5);
        const quat = new THREE.Quaternion().setFromUnitVectors(upAxis, dirVec);

        const isSniper = /awp|ssg|scar|g3sg1/i.test(sh.weapon || "");
        const beamMat = new THREE.MeshBasicMaterial({
          color: isSniper ? 0xfef9c3 : (sh.side === "CT" ? 0xbae6fd : 0xfde68a),
          transparent: true,
          opacity: fade * (isSniper ? 0.85 : 0.52),
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const beam = new THREE.Mesh(fx.unitCylinder, beamMat);
        beam.position.copy(midVec);
        beam.quaternion.copy(quat);
        const radius = isSniper ? 0.015 : 0.008;
        beam.scale.set(radius, dist, radius);
        this.tracerGroup.add(beam);

        if (age < 0.07) {
          const muzzleSp = new THREE.Sprite(new THREE.SpriteMaterial({
            map: fx.flashTex,
            transparent: true,
            opacity: (1 - age / 0.07) * 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          }));
          muzzleSp.position.copy(startVec);
          muzzleSp.scale.set(0.45, 0.45, 1);
          this.tracerGroup.add(muzzleSp);
        }
      }
    }

    // Granadas em voo com arco limpo até detonar (parseGrenades)
    const nades = round?.nades || [];
    if (nades.length) {
      const curTick = state.tick || 0;
      const nadeColors = { smoke: 0x94a3b8, flash: 0xf8fafc, he: 0xf97316, fire: 0xf59e0b, decoy: 0xa78bfa };
      for (const nd of nades) {
        const pts = nd.pts;
        if (!pts || pts.length < 2) continue;
        const t0 = pts[0][0];
        const t1 = pts[pts.length - 1][0];
        if (curTick < t0 || curTick > t1 + 16) continue;

        const colorHex = nadeColors[nd.type] || 0xf8fafc;
        const trailVerts = [];
        let curPos = null;
        for (let i = 0; i < pts.length; i += 1) {
          const [ptTick, gx, gy, gz] = pts[i];
          if (ptTick <= curTick) {
            const tp = sourceToThree(gx, gy, gz);
            trailVerts.push(new THREE.Vector3(tp.x, tp.y, tp.z));
            curPos = tp;
          } else if (i > 0) {
            const [prevT, px, py, pz] = pts[i - 1];
            const span = Math.max(1, ptTick - prevT);
            const a = clamp((curTick - prevT) / span, 0, 1);
            const ip = sourceToThree(lerp(px, gx, a), lerp(py, gy, a), lerp(pz, gz, a));
            trailVerts.push(new THREE.Vector3(ip.x, ip.y, ip.z));
            curPos = ip;
            break;
          }
        }

        if (trailVerts.length >= 2) {
          const tailSlice = trailVerts.slice(-18);
          const geo = new THREE.BufferGeometry().setFromPoints(tailSlice);
          const lineFade = curTick > t1 ? clamp(1 - (curTick - t1) / 16, 0, 1) : 1;
          const lineMat = new THREE.LineBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: 0.72 * lineFade,
            depthWrite: false
          });
          const line = new THREE.Line(geo, lineMat);
          line.userData.disposeGeo = true;
          this.utilGroup.add(line);
        }

        if (curPos && curTick <= t1) {
          const orbMat = new THREE.MeshBasicMaterial({ color: colorHex });
          const orb = new THREE.Mesh(fx.unitSphere, orbMat);
          orb.position.set(curPos.x, curPos.y, curPos.z);
          orb.scale.setScalar(0.11);
          this.utilGroup.add(orb);
        }
      }
    }

    // C4 plantada
    const plantEv = events.find((e) => e.type === "bomb_planted" && e.tick <= state.tick);
    const defuseEv = events.find((e) => e.type === "bomb_defused" && e.tick <= state.tick);
    if (plantEv && !defuseEv && (plantEv.x || plantEv.y) && this.bombGroup) {
      const bp = sourceToThree(plantEv.x, plantEv.y, hasZ && plantEv.z ? plantEv.z : 0);
      if (!hasZ || !plantEv.z) {
        bp.y = this._resolveFloorY(bp.x, bp.z, this._nearestPlayerFloorY(bp.x, bp.z));
      }
      this.bombGroup.visible = true;
      this.bombGroup.position.set(bp.x, bp.y, bp.z);
      const pulse = (nowMs % 850) / 850;
      const ring = this.bombGroup.userData.pulseRing;
      ring.scale.setScalar(0.8 + pulse * 2.4);
      ring.material.opacity = (1 - pulse) * 0.85;
    } else if (this.bombGroup) {
      this.bombGroup.visible = false;
    }
  }

  _updateFirstPersonViewmodel(round, state, bundle, dt) {
    const vm = this.fpViewmodel;
    if (!vm || !bundle?.playerData?.alive) return;
    const p = bundle.playerData;
    const prof = classifyWeaponProfile(p.weapon);

    // Atualiza variante da arma em 1ª pessoa
    if (prof.sub !== vm.activeSub) {
      vm.activeSub = prof.sub;
      for (const [k, grp] of Object.entries(vm.variants)) {
        grp.visible = k === prof.sub;
      }
    }

    // Atualiza luvas/mangas conforme CT vs TR
    if (p.side !== vm.activeSide) {
      vm.activeSide = p.side;
      const isCt = p.side === "CT";
      vm.sleeveMat.color.setHex(isCt ? 0x263a54 : 0x5c4a38);
      vm.gloveMat.color.setHex(isCt ? 0x151b26 : 0x2f261e);
      vm.accentMat.color.setHex(isCt ? 0x38bdf8 : 0xf59e0b);
    }

    // Verifica disparos reais (weapon_fire) ou kill recente para recuo + muzzle flash autênticos!
    const events = round?.timelineEvents || [];
    const curTick = state.tick || 0;
    const recentShot = (round?.shots || []).find((sh) => {
      if (sh.actor !== p.name) return false;
      const age = (curTick - sh.tick) / TICK_RATE;
      return age >= 0 && age <= 0.18;
    });
    const recentKill = events.find((e) => {
      if (e.type !== "kill" || e.actor !== p.name) return false;
      const age = (curTick - e.tick) / TICK_RATE;
      return age >= 0 && age <= 0.25;
    });
    const fireAge = recentShot ? (curTick - recentShot.tick) / TICK_RATE : (recentKill ? (curTick - recentKill.tick) / TICK_RATE : null);
    if (fireAge !== null) {
      vm.recoil = Math.max(vm.recoil, clamp(1 - fireAge / 0.20, 0, 1));
      vm.muzzleMat.opacity = fireAge < 0.08 ? (1 - fireAge / 0.08) * 0.92 : 0;
      vm.muzzle.material.rotation = (performance.now() * 0.05) % (Math.PI * 2);
    } else {
      vm.recoil = Math.max(0, vm.recoil - dt * 5.2);
      vm.muzzleMat.opacity = 0;
    }
    if (recentKill && recentKill.tick !== this.lastKillToastTick) {
      this.lastKillToastTick = recentKill.tick;
      this._triggerKillFeedback(recentKill);
    }

    // Walk bob (figura-8 suave) + inércia de mira
    const spd = clamp((bundle.lastSpeed || 0) / 5.5, 0, 1);
    vm.bobPhase += dt * (2.2 + spd * 8.5);
    const bobX = Math.cos(vm.bobPhase) * 0.011 * (0.2 + spd * 0.8);
    const bobY = Math.abs(Math.sin(vm.bobPhase)) * -0.012 * (0.2 + spd * 0.8);

    const dYaw = ((bundle.smoothedYaw - vm.lastYaw + 540) % 360) - 180;
    const dPitch = bundle.smoothedPitch - vm.lastPitch;
    vm.lastYaw = bundle.smoothedYaw;
    vm.lastPitch = bundle.smoothedPitch;
    const smoothSway = 1 - Math.exp(-Math.min(dt, 0.1) * 10);
    vm.swayX = lerp(vm.swayX, clamp(-dYaw * 0.004, -0.032, 0.032), smoothSway);
    vm.swayY = lerp(vm.swayY, clamp(dPitch * 0.003, -0.024, 0.024), smoothSway);

    vm.swayGroup.position.set(bobX + vm.swayX, bobY + vm.swayY, vm.recoil * 0.065);
    vm.swayGroup.rotation.set(vm.recoil * 0.14, vm.swayX * 1.1, -vm.swayX * 0.8);
  }

  _triggerKillFeedback(killEv) {
    if (this.crosshairEl) {
      this.crosshairEl.classList.remove("is-kill");
      void this.crosshairEl.offsetWidth;
      this.crosshairEl.classList.add("is-kill");
      clearTimeout(this._chTimer);
      this._chTimer = setTimeout(() => this.crosshairEl?.classList.remove("is-kill"), 280);
    }
    if (this.killToastEl) {
      this.killToastEl.innerHTML = `${killEv.hs ? `<span class="is-hs">HEADSHOT</span>` : `<span>ELIMINAÇÃO</span>`}<b>${esc(killEv.target || "")}</b><small>${esc(killEv.weapon || "")}</small>`;
      this.killToastEl.hidden = false;
      this.killToastEl.classList.add("visible");
      clearTimeout(this._ktTimer);
      this._ktTimer = setTimeout(() => {
        this.killToastEl?.classList.remove("visible");
        if (this.killToastEl) this.killToastEl.hidden = true;
      }, 1700);
    }
  }

  _updatePovScreenFx(round, state, bundle, dt) {
    const p = bundle?.playerData;
    const key = p ? (p.steamid || p.name) : "";

    // 1) Damage pulse (quando HP cai no mesmo jogador focado)
    if (key !== this.lastPovKey) {
      this.lastPovKey = key;
      this.lastPovHp = p ? Number(p.hp) : null;
      this.damageFlashAlpha = 0;
    } else if (p && this.lastPovHp !== null && Number(p.hp) < this.lastPovHp - 1) {
      this.damageFlashAlpha = clamp(this.damageFlashAlpha + 0.65, 0, 0.85);
    }
    if (p) this.lastPovHp = Number(p.hp);
    this.damageFlashAlpha = Math.max(0, this.damageFlashAlpha - dt * 2.1);
    if (this.fxDamageEl) {
      this.fxDamageEl.style.opacity = this.damageFlashAlpha.toFixed(3);
    }

    // 2) GOTV Flashbang overlay (usa flash real do demo quando disponível + fallback por proximidade)
    let flashAlpha = 0;
    if (p?.alive) {
      if (Number(p.flash) > 0.05) {
        flashAlpha = clamp(Number(p.flash) / 3.0, 0, 1) * 0.62;
      }
      if (bundle.worldPos) {
        const fwd = forwardFromAngles(bundle.smoothedYaw, bundle.smoothedPitch);
        for (const ev of (round?.timelineEvents || [])) {
          if (ev.type !== "flash" || (!ev.x && !ev.y)) continue;
          const age = (state.tick - ev.tick) / TICK_RATE;
          if (age < 0 || age > 1.8) continue;
          const fp = sourceToThree(ev.x, ev.y, 0);
          const dx = fp.x - bundle.worldPos.x;
          const dz = fp.z - bundle.worldPos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 28) continue;
          const dot = (dx * fwd.x + dz * fwd.z) / Math.max(0.01, dist);
          if (dot > 0.35) {
            const strength = clamp(1 - age / 1.8, 0, 1) * clamp(1 - dist / 28, 0.2, 1) * dot;
            flashAlpha = Math.max(flashAlpha, strength * 0.52);
          }
        }
      }
    }
    if (this.fxFlashEl) {
      this.fxFlashEl.style.opacity = flashAlpha.toFixed(3);
    }

    // 3) Scope real da AWP / Scout + HUD de teclas (WASD/Ctrl/Shift/Space)
    const isScoped = Boolean(p?.alive && p.scoped && classifyWeaponProfile(p.weapon).cat === "sniper");
    if (this.scopeEl) this.scopeEl.hidden = !isScoped;
    if (this.crosshairEl) this.crosshairEl.hidden = isScoped;

    if (this.keysHudEl) {
      const hasAnyKeys = p?.alive && (typeof p.keys === "number") && (round?.shots !== undefined || p.keys > 0);
      this.keysHudEl.hidden = !(this.showKeys && hasAnyKeys);
      if (!this.keysHudEl.hidden) {
        const mask = p.keys || 0;
        for (const [bit, el] of this.keyBitEls.entries()) {
          el.classList.toggle("is-on", Boolean(mask & bit));
        }
      }
    }
    return isScoped;
  }

  _updateFreeCamMovement(dt) {
    if (this.viewMode !== "3d" || this.camMode !== "free") return;
    const spd = this.freeCam.moveSpeed * dt * (this.keys.has("shift") ? 1.8 : 1);
    const forward = new THREE.Vector3(
      Math.cos(this.freeCam.pitch) * Math.cos(this.freeCam.yaw),
      Math.sin(this.freeCam.pitch),
      Math.cos(this.freeCam.pitch) * Math.sin(this.freeCam.yaw)
    ).normalize();
    const right = new THREE.Vector3().crossVectors(forward, THREE.Object3D.DEFAULT_UP).normalize();

    if (this.keys.has("w")) this.freeCam.pos.addScaledVector(forward, spd);
    if (this.keys.has("s")) this.freeCam.pos.addScaledVector(forward, -spd);
    if (this.keys.has("d")) this.freeCam.pos.addScaledVector(right, spd);
    if (this.keys.has("a")) this.freeCam.pos.addScaledVector(right, -spd);
    if (this.keys.has("e")) this.freeCam.pos.y += spd * 0.85;
    if (this.keys.has("q")) this.freeCam.pos.y -= spd * 0.85;

    this.mainCamera.position.copy(this.freeCam.pos);
    this.mainCamera.lookAt(
      this.freeCam.pos.x + forward.x,
      this.freeCam.pos.y + forward.y,
      this.freeCam.pos.z + forward.z
    );
  }

  _positionCameraForPlayer(camera, playerKey, mode = "pov") {
    const bundle = this.playerPool.get(playerKey);
    if (!bundle || !bundle.worldPos || !bundle.playerData) return null;
    const pos = bundle.worldPos;
    const fwd = forwardFromAngles(bundle.smoothedYaw, bundle.smoothedPitch);
    const duck = clamp(Number(bundle.playerData.duck) || 0, 0, 1);
    const eyeH = lerp(EYE_HEIGHT, DUCK_EYE_HEIGHT, duck);

    if (mode === "pov" || mode === "director") {
      camera.position.set(pos.x, pos.y + eyeH, pos.z);
      camera.lookAt(pos.x + fwd.x * 12, pos.y + eyeH + fwd.y * 12, pos.z + fwd.z * 12);
      return bundle;
    }

    const r = this.orbit.dist;
    const target = new THREE.Vector3(pos.x, pos.y + 1.38, pos.z);
    const dir = new THREE.Vector3(
      Math.cos(this.orbit.pitch) * Math.cos(this.orbit.yaw),
      Math.sin(this.orbit.pitch),
      Math.cos(this.orbit.pitch) * Math.sin(this.orbit.yaw)
    ).normalize();
    let finalDist = r;
    if (this.mapLoaded && this.floorMeshes.length) {
      this.raycaster.set(target, dir);
      this.raycaster.far = r;
      const hits = this.raycaster.intersectObjects(this.floorMeshes, false);
      if (hits.length && hits[0].distance > 1.2) {
        finalDist = Math.max(1.6, hits[0].distance - 0.45);
      }
    }
    camera.position.set(target.x + dir.x * finalDist, target.y + dir.y * finalDist, target.z + dir.z * finalDist);
    camera.lookAt(target.x, target.y, target.z);
    return bundle;
  }

  _resolveAutoSlotKeys(state, count) {
    const players = state.players || [];
    const aliveCt = players.filter((p) => p.alive && p.side === "CT");
    const aliveT = players.filter((p) => p.alive && p.side === "T");
    const preferred = [];
    for (let i = 0; i < 5; i += 1) {
      if (aliveCt[i]) preferred.push(aliveCt[i].steamid || aliveCt[i].name);
      if (aliveT[i]) preferred.push(aliveT[i].steamid || aliveT[i].name);
    }
    for (const p of players) {
      const k = p.steamid || p.name;
      if (!preferred.includes(k)) preferred.push(k);
    }

    const used = new Set();
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const raw = this.multiSlots[i] || "auto";
      if (raw === "free") {
        out.push("free");
      } else if (raw !== "auto" && players.some((p) => (p.steamid || p.name) === raw)) {
        out.push(raw);
        used.add(raw);
      } else {
        const pick = preferred.find((k) => !used.has(k)) || preferred[0] || "free";
        out.push(pick);
        if (pick !== "free") used.add(pick);
      }
    }
    this.resolvedMultiKeys = out;
    return out;
  }

  _renderMultiHud(state, slotKeys) {
    if (!this.multiGridEl) return;
    const count = this.multiLayout === "2x1" ? 2 : 4;
    const players = state.players || [];
    const byKey = new Map(players.map((p) => [p.steamid || p.name, p]));
    const sig = `${this.multiLayout}|` + slotKeys.slice(0, count).map((k, i) => {
      const p = byKey.get(k);
      return `${i}:${this.multiSlots[i]}:${k}:${p?.alive ? 1 : 0}:${Math.round(p?.hp || 0)}:${p?.weapon || ""}`;
    }).join("|");
    if (sig === this.lastMultiHudSig) return;
    this.lastMultiHudSig = sig;

    const optionsHtml = (selectedVal) => {
      const ctOpts = players.filter((p) => p.side === "CT").map((p) => {
        const k = p.steamid || p.name;
        return `<option value="${esc(k)}" ${selectedVal === k ? "selected" : ""}>CT · ${esc(p.name)}${p.alive ? "" : " (✕)"}</option>`;
      }).join("");
      const tOpts = players.filter((p) => p.side === "T").map((p) => {
        const k = p.steamid || p.name;
        return `<option value="${esc(k)}" ${selectedVal === k ? "selected" : ""}>TR · ${esc(p.name)}${p.alive ? "" : " (✕)"}</option>`;
      }).join("");
      return `
        <option value="auto" ${selectedVal === "auto" ? "selected" : ""}>Automático (vivo)</option>
        <option value="free" ${selectedVal === "free" ? "selected" : ""}>Câmera Aérea 3D</option>
        <optgroup label="Counter-Terrorists">${ctOpts}</optgroup>
        <optgroup label="Terrorists">${tOpts}</optgroup>`;
    };

    this.multiGridEl.innerHTML = slotKeys.slice(0, count).map((k, idx) => {
      const p = byKey.get(k);
      const isFree = k === "free" || !p;
      const sideCls = isFree ? "free" : p.side === "CT" ? "ct" : "t";
      return `
        <div class="dt3d-multi-cell side-${sideCls} ${p && !p.alive ? "is-dead" : ""}" data-multi-cell="${idx}">
          <div class="dt3d-multi-top">
            <span class="dt3d-multi-cam-badge">CAM ${idx + 1}</span>
            <select class="dt3d-multi-select" data-multi-select="${idx}" aria-label="Escolher câmera da tela ${idx + 1}">
              ${optionsHtml(this.multiSlots[idx] || "auto")}
            </select>
            ${!isFree ? `<button type="button" class="dt3d-multi-expand" data-multi-expand="${esc(k)}" title="Abrir em 1ª pessoa tela cheia">⤢</button>` : ""}
          </div>
          ${!isFree && p.alive ? `<div class="dt3d-crosshair is-mini" aria-hidden="true"><i class="ch-t"></i><i class="ch-b"></i><i class="ch-l"></i><i class="ch-r"></i></div>` : ""}
          <div class="dt3d-multi-bot">
            ${isFree
              ? `<span class="dt3d-multi-name">Visão Aérea Tática</span>`
              : `<div class="dt3d-multi-pinfo">
                  <b class="dt3d-multi-name">${esc(p.name)}</b>
                  <span class="dt3d-multi-hp">${p.alive ? `${Math.round(p.hp)} HP` : "Eliminado"}</span>
                  <span class="dt3d-multi-wpn">${p.alive ? this.weaponIconMarkup(p.weapon || "—", "is-mini") : ""}</span>
                </div>
                <div class="dt3d-multi-hpbar"><i style="width:${p.alive ? clamp(p.hp, 0, 100) : 0}%"></i></div>`}
          </div>
        </div>`;
    }).join("");

    this.multiGridEl.querySelectorAll("[data-multi-select]").forEach((sel) => {
      sel.addEventListener("change", () => {
        this.setMultiSlot(Number(sel.dataset.multiSelect), sel.value);
      });
    });
    this.multiGridEl.querySelectorAll("[data-multi-expand]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.multiExpand;
        this.viewMode = "3d";
        this.camMode = "pov";
        this.focusedPlayerKey = key;
        this._syncOverlays();
        this.onSelectPlayer(key);
        this.onMultiChange({ viewMode: "3d", camMode: "pov" });
      });
    });
  }

  _renderPovHudAndMinimap(round, state, bundle) {
    if (this.povCardEl && bundle?.playerData) {
      const p = bundle.playerData;
      const roundKills = (round?.timelineEvents || []).filter((e) => e.type === "kill" && e.tick <= state.tick && e.actor === p.name).length;
      const isDir = this.camMode === "director";
      const sig = `${p.name}:${Math.round(p.hp)}:${p.weapon}:${p.money}:${p.alive ? 1 : 0}:${roundKills}:${isDir ? this.directorReason : "m"}`;
      if (sig !== this.lastPovHudSig) {
        this.lastPovHudSig = sig;
        const sideCls = p.side === "CT" ? "ct" : "t";
        const hpPct = p.alive ? clamp(Math.round(p.hp), 0, 100) : 0;
        this.povCardEl.innerHTML = `
          <button type="button" class="dt3d-pov-nav" data-pov-cycle="-1" title="Jogador anterior">‹</button>
          <div class="dt3d-pov-badge side-${sideCls}">${p.side === "CT" ? "CT" : "TR"}</div>
          <div class="dt3d-pov-meta">
            <div class="dt3d-pov-name-row">
              <strong>${esc(p.name)}</strong>
              ${isDir ? `<span class="dt3d-dir-pill">● DIRETOR${this.directorReason ? ` · ${esc(this.directorReason)}` : ""}</span>` : ""}
              ${roundKills ? `<span class="dt3d-rk-pill">${roundKills}K</span>` : ""}
            </div>
            <div class="dt3d-pov-stats">
              <span class="hp ${hpPct <= 35 ? "is-low" : ""}">${p.alive ? `${hpPct} HP` : "ELIMINADO"}</span>
              <span class="money">$${Math.max(0, Math.round(p.money || 0)).toLocaleString("pt-BR")}</span>
              <span class="wpn">${this.weaponIconMarkup(p.weapon || "—", "is-hud")}</span>
            </div>
            <div class="dt3d-pov-hpbar side-${sideCls}"><i style="width:${hpPct}%"></i></div>
          </div>
          <button type="button" class="dt3d-pov-nav" data-pov-cycle="1" title="Próximo jogador">›</button>`;
        this.povCardEl.querySelectorAll("[data-pov-cycle]").forEach((btn) => {
          btn.addEventListener("click", () => this.cycleAlivePlayer(Number(btn.dataset.povCycle)));
        });
      }
    }

    // Mini-radar 2D completo (smokes, molotovs, C4, mortes recentes, cones de visão)
    if (this.minimapCtx) {
      const ctx = this.minimapCtx;
      const S = 188;
      ctx.clearRect(0, 0, S, S);
      ctx.fillStyle = "#0e1218";
      ctx.fillRect(0, 0, S, S);
      if (this.radarReady && this.radarImg) {
        ctx.save();
        ctx.globalAlpha = 0.86;
        ctx.drawImage(this.radarImg, 0, 0, S, S);
        ctx.restore();
      }

      const events = round?.timelineEvents || [];
      // Smokes e Molotovs ativos no mini-radar
      for (const ev of events) {
        if (!ev.x && !ev.y) continue;
        if (ev.type === "smoke" || ev.type === "fire") {
          const dur = ev.durationSec || (ev.type === "smoke" ? 18 : 7);
          const age = (state.tick - ev.tick) / TICK_RATE;
          if (age < 0 || age > dur) continue;
          const pt = this._worldToMinimap(ev.x, ev.y, this.mapMeta);
          ctx.fillStyle = ev.type === "smoke" ? "rgba(203, 213, 225, 0.52)" : "rgba(249, 115, 22, 0.56)";
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, ev.type === "smoke" ? 8.5 : 6.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (ev.type === "kill") {
          const age = (state.tick - ev.tick) / TICK_RATE;
          if (age < 0 || age > 18) continue;
          const pt = this._worldToMinimap(ev.x, ev.y, this.mapMeta);
          ctx.strokeStyle = ev.side === "CT" ? "rgba(245, 158, 11, 0.72)" : "rgba(56, 189, 248, 0.72)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(pt.x - 2.6, pt.y - 2.6); ctx.lineTo(pt.x + 2.6, pt.y + 2.6);
          ctx.moveTo(pt.x + 2.6, pt.y - 2.6); ctx.lineTo(pt.x - 2.6, pt.y + 2.6);
          ctx.stroke();
        }
      }

      // C4 plantada no mini-radar
      const plantEv = events.find((e) => e.type === "bomb_planted" && e.tick <= state.tick);
      if (plantEv && (plantEv.x || plantEv.y)) {
        const bp = this._worldToMinimap(plantEv.x, plantEv.y, this.mapMeta);
        const pulse = (performance.now() % 900) / 900;
        ctx.strokeStyle = `rgba(239, 68, 68, ${(1 - pulse) * 0.9})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, 3.5 + pulse * 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Jogadores + cone de visão
      for (const p of (state.players || [])) {
        if (!p.alive) continue;
        const pt = this._worldToMinimap(p.x, p.y, this.mapMeta);
        const isFocused = (p.steamid || p.name) === this.focusedPlayerKey;
        const rad = (-p.yaw * Math.PI) / 180;

        // Cone de visão sutil
        ctx.fillStyle = isFocused
          ? "rgba(255, 255, 255, 0.24)"
          : (p.side === "CT" ? "rgba(56, 189, 248, 0.14)" : "rgba(245, 158, 11, 0.14)");
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.arc(pt.x, pt.y, isFocused ? 22 : 12, rad - 0.36, rad + 0.36);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = p.side === "CT" ? "#38bdf8" : "#f59e0b";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isFocused ? 5.0 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        if (isFocused) {
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }
  }

  render(round, state, dt = 0.016) {
    if (this.disposed || !state) return;
    this.lastRound = round;
    this.lastState = state;

    this._syncEntities(round, state, dt);

    const w = this.width || this.canvas.clientWidth || 800;
    const h = this.height || this.canvas.clientHeight || 600;

    if (this.viewMode === "3d") {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);

      let hiddenSelfBundle = null;
      let renderViewmodel = false;
      let targetFov = BASE_FOV;

      if (this.camMode === "free") {
        this._updateFreeCamMovement(dt);
      } else {
        let targetKey = this.camMode === "director"
          ? this._pickDirectorTarget(round, state)
          : this.focusedPlayerKey;

        if (!targetKey || !this.playerPool.has(targetKey)) {
          const alive = (state.players || []).find((p) => p.alive) || state.players?.[0];
          if (alive) {
            targetKey = alive.steamid || alive.name;
            this.focusedPlayerKey = targetKey;
          }
        }

        const b = this._positionCameraForPlayer(this.mainCamera, targetKey, this.camMode);
        if (b && (this.camMode === "pov" || this.camMode === "director")) {
          hiddenSelfBundle = b;
          b.group.visible = false;
          this._renderPovHudAndMinimap(round, state, b);
          const isScoped = this._updatePovScreenFx(round, state, b, dt);
          if (isScoped) targetFov = SCOPE_FOV;
          if (this.showViewmodel && b.playerData?.alive && !isScoped) {
            this._updateFirstPersonViewmodel(round, state, b, dt);
            renderViewmodel = true;
          }
        }
      }

      const fovSmooth = 1 - Math.exp(-Math.min(dt, 0.1) * 18);
      this.currentFov = lerp(this.currentFov, targetFov, fovSmooth);
      this.mainCamera.fov = this.currentFov;
      this.mainCamera.aspect = w / h;
      this.mainCamera.updateProjectionMatrix();
      if (this.skyDome) this.skyDome.position.copy(this.mainCamera.position);

      this.renderer.clear();
      this.renderer.render(this.scene, this.mainCamera);

      // Passo 2: Viewmodel 1ª Pessoa em cena dedicada (sem wall-clipping!)
      if (renderViewmodel && this.vmScene && this.vmCamera) {
        this.vmCamera.aspect = w / h;
        this.vmCamera.updateProjectionMatrix();
        this.renderer.clearDepth();
        this.renderer.render(this.vmScene, this.vmCamera);
      }

      if (hiddenSelfBundle && hiddenSelfBundle.playerData?.alive) {
        hiddenSelfBundle.group.visible = true;
      }
      return;
    }

    // MODO MULTI-POV (Split-Screen 2x1 ou 2x2 no mesmo WebGL Canvas)
    const is2x1 = this.multiLayout === "2x1";
    const count = is2x1 ? 2 : 4;
    const slotKeys = this._resolveAutoSlotKeys(state, count);
    this._renderMultiHud(state, slotKeys);

    this.renderer.setScissorTest(true);
    const cols = 2;
    const rows = is2x1 ? 1 : 2;
    const cellW = Math.floor(w / cols);
    const cellH = Math.floor(h / rows);

    for (let idx = 0; idx < count; idx += 1) {
      const col = idx % cols;
      const rowFromTop = Math.floor(idx / cols);
      const vx = col * cellW;
      const vy = h - (rowFromTop + 1) * cellH;
      const vw = col === cols - 1 ? w - vx : cellW;
      const vh = rowFromTop === rows - 1 ? vy + cellH - Math.max(0, vy) : cellH;

      this.renderer.setViewport(vx, Math.max(0, vy), vw, vh);
      this.renderer.setScissor(vx, Math.max(0, vy), vw, vh);

      const cam = this.slotCameras[idx];
      cam.aspect = Math.max(0.2, vw / Math.max(1, vh));
      cam.updateProjectionMatrix();

      const key = slotKeys[idx];
      let hiddenBundle = null;
      if (key === "free") {
        const c = this.defaultAerialCenter || new THREE.Vector3(0, 0, 0);
        const span = this.defaultAerialSpan || 65;
        cam.position.set(c.x, this.mapBounds.max.y + span * 0.34, c.z + span * 0.25);
        cam.lookAt(c.x, c.y, c.z);
      } else {
        const b = this._positionCameraForPlayer(cam, key, "pov");
        if (b && b.playerData?.alive) {
          hiddenBundle = b;
          b.group.visible = false;
        } else if (!b) {
          const c = this.defaultAerialCenter || new THREE.Vector3(0, 0, 0);
          cam.position.set(c.x, 30, c.z + 25);
          cam.lookAt(c);
        }
      }

      if (this.skyDome) this.skyDome.position.copy(cam.position);
      this.renderer.clear();
      this.renderer.render(this.scene, cam);
      if (hiddenBundle) hiddenBundle.group.visible = true;
    }
    this.renderer.setScissorTest(false);
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this._chTimer);
    clearTimeout(this._ktTimer);
    this.canvas?.removeEventListener("pointerdown", this._onPointerDown);
    this.canvas?.removeEventListener("pointermove", this._onPointerMove);
    this.canvas?.removeEventListener("pointerup", this._onPointerUp);
    this.canvas?.removeEventListener("pointercancel", this._onPointerUp);
    this.canvas?.removeEventListener("wheel", this._onWheel);
    this.canvas?.removeEventListener("dblclick", this._onDblClick);
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup", this._onKeyUp);

    this._clearEphemeralGroup(this.utilGroup);
    this._clearEphemeralGroup(this.tracerGroup);
    this._clearEphemeralGroup(this.deathGroup);
    this.envRT?.dispose?.();

    for (const bundle of this.playerPool.values()) {
      bundle.spriteMat?.map?.dispose?.();
      bundle.spriteMat?.dispose?.();
    }
    this.playerPool.clear();
    this.renderer?.dispose?.();
    this.root?.remove();
  }
}

if (typeof window !== "undefined") {
  window.HLTPCDemo3DEngine = Demo3DEngine;
}
