import * as THREE from "./assets/vendor/three/three.module.js";
import { GLTFLoader } from "./assets/vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "./assets/vendor/three/meshopt_decoder.module.js";
import * as SkeletonUtils from "./assets/vendor/three/SkeletonUtils.js";

const SCALE = 0.0254; // 1 unidade Hammer (polegada) = 0.0254 metros no glTF Source 2
const EYE_HEIGHT = 64 * SCALE; // ~1.6256m acima dos pés
const TICK_RATE = 64;

// Cache global de geometria 3D por mapa e agentes opcionais (ex.: exportados via ed3ntim/cs.agent)
const MAP_CACHE = new Map();
const AGENT_CACHE = new Map();

const MAP_ATMOSPHERE = {
  de_dust2:   { skyTop: 0x5c8fc2, skyHorizon: 0xd9c8ae, fog: 0xc8bba4, fogDensity: 0.0012, hemiSky: 0xfff5e4, hemiGround: 0x6b5c48, hemiInt: 0.92, sunColor: 0xffe8c2, sunInt: 1.38, sunPos: [55, 85, 38], fillColor: 0x9ec5f0, fillInt: 0.34 },
  de_mirage:  { skyTop: 0x588cc2, skyHorizon: 0xdccbb0, fog: 0xcabca6, fogDensity: 0.0012, hemiSky: 0xfff4e0, hemiGround: 0x6c5944, hemiInt: 0.94, sunColor: 0xffe4b8, sunInt: 1.38, sunPos: [50, 82, 42], fillColor: 0x9bc4ee, fillInt: 0.34 },
  de_anubis:  { skyTop: 0x4e86be, skyHorizon: 0xdcc6a4, fog: 0xc8b59a, fogDensity: 0.0012, hemiSky: 0xfff3de, hemiGround: 0x6b5842, hemiInt: 0.94, sunColor: 0xffe3b5, sunInt: 1.38, sunPos: [48, 84, 40], fillColor: 0x98c1ec, fillInt: 0.34 },
  de_inferno: { skyTop: 0x5c90c2, skyHorizon: 0xd4d0c5, fog: 0xc4c0b6, fogDensity: 0.0011, hemiSky: 0xf5f7fa, hemiGround: 0x5f5448, hemiInt: 0.95, sunColor: 0xfff0d4, sunInt: 1.32, sunPos: [46, 78, 36], fillColor: 0xa4c6ea, fillInt: 0.36 },
  de_ancient: { skyTop: 0x546e7a, skyHorizon: 0x9fb0a8, fog: 0x8ea098, fogDensity: 0.0015, hemiSky: 0xddebe4, hemiGround: 0x3b473a, hemiInt: 0.98, sunColor: 0xf4f8ea, sunInt: 1.24, sunPos: [40, 82, 30], fillColor: 0x9fb8c4, fillInt: 0.38 },
  de_nuke:    { skyTop: 0x6485a8, skyHorizon: 0xc2d0dc, fog: 0xb0c0ce, fogDensity: 0.0011, hemiSky: 0xedf4fb, hemiGround: 0x4b5563, hemiInt: 0.98, sunColor: 0xfffaf0, sunInt: 1.30, sunPos: [52, 86, 44], fillColor: 0xa5c3e0, fillInt: 0.38 },
  de_cache:   { skyTop: 0x637e96, skyHorizon: 0xbac4cb, fog: 0xa8b4bc, fogDensity: 0.0012, hemiSky: 0xe8eff5, hemiGround: 0x4c5458, hemiInt: 0.96, sunColor: 0xfaf5e8, sunInt: 1.28, sunPos: [48, 80, 34], fillColor: 0xa0b8cc, fillInt: 0.36 },
  default:    { skyTop: 0x5d82a6, skyHorizon: 0xbcc7d2, fog: 0xaab7c4, fogDensity: 0.0012, hemiSky: 0xedf3fa, hemiGround: 0x4f5866, hemiInt: 0.95, sunColor: 0xfff4e0, sunInt: 1.32, sunPos: [48, 80, 38], fillColor: 0xa0c0e2, fillInt: 0.36 }
};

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
  const dome = new THREE.Mesh(new THREE.SphereGeometry(260, 20, 14), mat);
  dome.renderOrder = -10;
  return dome;
}

function makeNameTagTexture(name, side, hp) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 60;
  const ctx = canvas.getContext("2d");
  const isCt = side === "CT";
  ctx.clearRect(0, 0, 256, 60);

  // Pill translúcida estilo broadcast CS2
  ctx.fillStyle = isCt ? "rgba(15, 36, 68, 0.88)" : "rgba(74, 46, 12, 0.90)";
  ctx.strokeStyle = isCt ? "rgba(96, 165, 250, 0.92)" : "rgba(245, 185, 53, 0.92)";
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

function buildWeaponMeshes() {
  const metalDark = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.42, metalness: 0.55 });
  const metalMid = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.48, metalness: 0.42 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6e4427, roughness: 0.72, metalness: 0.05 });
  const awpGreen = new THREE.MeshStandardMaterial({ color: 0x3f543b, roughness: 0.55, metalness: 0.15 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.78 });

  const root = new THREE.Group();
  root.position.set(0.24, 1.24, 0.15);

  // Rifle (M4 / AK)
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

  // Sniper (AWP / Scout)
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

  // SMG (MP9 / MAC-10 / P90)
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

  // Pistola (USP / Glock / Deagle)
  const pistol = new THREE.Group();
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.038), metalMid);
  pSlide.position.set(0.14, 0.02, 0);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.035), metalDark);
  pGrip.position.set(0.06, -0.04, 0);
  pGrip.rotation.z = 0.25;
  pistol.add(pSlide, pGrip);
  pistol.visible = false;
  root.add(pistol);

  // Faca / Utilitária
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
  const isCt = side === "CT";
  // Paleta tática fiel ao CS2 (sem neon / sem emissivo lavado)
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

  const uniformMat = new THREE.MeshStandardMaterial({ color: uniformColor, roughness: 0.82, metalness: 0.06 });
  const pantsMat   = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.86, metalness: 0.05 });
  const vestMat    = new THREE.MeshStandardMaterial({ color: vestColor, roughness: 0.72, metalness: 0.14 });
  const accentMat  = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.55, metalness: 0.12 });
  const skinMat    = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.78, metalness: 0.02 });
  const bootMat    = new THREE.MeshStandardMaterial({ color: bootColor, roughness: 0.85, metalness: 0.10 });
  const gearMat    = new THREE.MeshStandardMaterial({ color: 0x141920, roughness: 0.5, metalness: 0.35 });

  // Pernas articuladas separadas (esquerda e direita)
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

  // Quadril + cinto tático
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.36), pantsMat);
  pelvis.position.set(0, 0.88, 0);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.075, 0.38), vestMat);
  belt.position.set(0, 0.96, 0);
  bodyRoot.add(pelvis, belt);

  // Torso + colete balístico (plate carrier) + detalhe da equipe
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.50, 0.40), uniformMat);
  torso.position.set(0, 1.22, 0);
  const vestFront = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.40, 0.34), vestMat);
  vestFront.position.set(0.01, 1.23, 0);
  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.315, 0.06, 0.28), accentMat);
  chestStripe.position.set(0.01, 1.33, 0);
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.26), vestMat);
  backpack.position.set(-0.17, 1.24, 0);
  bodyRoot.add(torso, vestFront, chestStripe, backpack);

  // Ombros + braços em postura tática segurando a arma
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

  // Pescoço + Cabeça (CT: capacete tático + visor; TR: balaclava + óculos + bandana)
  const headGroup = new THREE.Group();
  headGroup.position.set(0.02, 1.59, 0);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.11, 10), isCt ? vestMat : skinMat);
  neck.position.set(0, -0.07, 0);
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.138, 14, 12), isCt ? gearMat : skinMat);
  headGroup.add(head);

  if (isCt) {
    // Capacete CT com cúpula, aba frontal e óculos táticos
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
    // TR: balaclava/boné/faixa + óculos escuros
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

  // Conjunto de armas 3D detalhadas
  const weapons = buildWeaponMeshes();
  bodyRoot.add(weapons.root);

  // Anel tático discreto no chão + seta frontal
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.30, 0.37, 24),
    new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  // Silhueta X-Ray estilo CS2 GOTV: SÓ aparece quando atrás de paredes (depthFunc = GreaterDepth)!
  const xrayMat = new THREE.MeshBasicMaterial({
    color: xrayColor,
    transparent: true,
    opacity: 0.46,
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
    xrayGroup,
    sprite,
    spriteMat,
    lastTagSig: "",
    lastWeaponCat: "rifle",
    lastFloorY: 0,
    lastWorldX: null,
    lastWorldZ: null,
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
    this.camMode = "free"; // "free" | "pov" | "orbit"
    this.multiLayout = "2x2"; // "2x1" | "2x2"
    this.focusedPlayerKey = "";
    this.multiSlots = ["auto", "auto", "auto", "auto"]; // cada slot: "auto" | "free" | playerKey
    this.resolvedMultiKeys = ["", "", "", ""];

    this.xray = true;
    this.showNames = true;
    this.disposed = false;
    this.mapLoaded = false;
    this.mapBounds = new THREE.Box3(new THREE.Vector3(-40, -2, -40), new THREE.Vector3(40, 15, 40));
    this.floorMeshes = [];
    this.floorCache = new Map();
    this.raycaster = new THREE.Raycaster();
    this.downDir = new THREE.Vector3(0, -1, 0);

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
    this.playerPool = new Map(); // key -> operator bundle
    this.utilGroup = new THREE.Group();
    this.tracerGroup = new THREE.Group();
    this.bombGroup = null;
    this.lastState = null;
    this.lastRound = null;
    this.radarImg = null;
    this.radarReady = false;
    this.lastMultiHudSig = "";
    this.lastPovHudSig = "";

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
        <div class="dt3d-crosshair" aria-hidden="true"><i></i><b></b></div>
        <div class="dt3d-minimap-wrap" data-dt3d-minimap-wrap title="Clique em um jogador para trocar o POV">
          <canvas width="184" height="184" data-dt3d-minimap></canvas>
        </div>
        <div class="dt3d-pov-card" data-dt3d-pov-card></div>
      </div>
      <div class="dt3d-free-hint" data-dt3d-free-hint>
        Arraste para girar · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> voar · <kbd>Q</kbd>/<kbd>E</kbd> altura · <kbd>1</kbd>–<kbd>0</kbd> POV · <kbd>X</kbd> X-Ray
      </div>
      <div class="dt3d-multi-grid layout-2x2" data-dt3d-multi hidden></div>
    `;
    this.container.appendChild(this.root);

    this.canvas = this.root.querySelector("[data-dt3d-canvas]");
    this.statusEl = this.root.querySelector("[data-dt3d-status]");
    this.statusTextEl = this.root.querySelector("[data-dt3d-status-text]");
    this.povOverlayEl = this.root.querySelector("[data-dt3d-pov]");
    this.povCardEl = this.root.querySelector("[data-dt3d-pov-card]");
    this.freeHintEl = this.root.querySelector("[data-dt3d-free-hint]");
    this.multiGridEl = this.root.querySelector("[data-dt3d-multi]");
    this.minimapCanvas = this.root.querySelector("[data-dt3d-minimap]");
    this.minimapCtx = this.minimapCanvas?.getContext("2d");

    // Pré-carrega imagem do radar oficial para o mini-radar no modo POV e arena fallback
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
    this.renderer.toneMappingExposure = 1.0;

    const atmo = MAP_ATMOSPHERE[this.mapName] || MAP_ATMOSPHERE.default;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(atmo.skyTop);
    this.scene.fog = new THREE.FogExp2(atmo.fog, atmo.fogDensity);

    // Céu gradiente suave para visão aérea e 1ª pessoa
    this.skyDome = createSkyDome(atmo.skyTop, atmo.skyHorizon);
    this.scene.add(this.skyDome);

    // Rig de iluminação diurna calibrada por mapa (sem luzes estouradas do glTF)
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

    this.mainCamera = new THREE.PerspectiveCamera(72, 16 / 9, 0.12, 360);
    this.slotCameras = [0, 1, 2, 3].map(() => new THREE.PerspectiveCamera(74, 16 / 9, 0.12, 320));

    this.mapRoot = new THREE.Group();
    this.scene.add(this.mapRoot);
    this.scene.add(this.utilGroup);
    this.scene.add(this.tracerGroup);

    // C4 3D pulsante
    const bomb = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.14, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.45 })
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
    // Suporte opcional a modelos CS2 exportados via Blender (ed3ntim/cs.agent):
    // basta definir window.HLTPC_3D_AGENTS = { CT: "/api/agents-3d/ct.glb", T: "/api/agents-3d/t.glb" }
    const cfg = typeof window !== "undefined" ? window.HLTPC_3D_AGENTS : null;
    if (!cfg || typeof cfg !== "object") return;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    for (const side of ["CT", "T"]) {
      const url = cfg[side];
      if (!url || AGENT_CACHE.has(side)) continue;
      try {
        const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
        if (this.disposed) return;
        const model = gltf.scene;
        // Normaliza altura do agente importado para ~1.78m e pés em y = 0
        const box = new THREE.Box3().setFromObject(model);
        const h = Math.max(0.1, box.max.y - box.min.y);
        const s = 1.78 / h;
        model.scale.setScalar(s);
        const scaledBox = new THREE.Box3().setFromObject(model);
        model.position.y -= scaledBox.min.y;
        model.traverse((obj) => {
          if (obj.isLight) { obj.intensity = 0; obj.visible = false; }
        });
        AGENT_CACHE.set(side, model);
        // Aplica nos operadores já instanciados desse lado
        for (const bundle of this.playerPool.values()) {
          if (bundle.side === side) this._attachCustomAgent(bundle, side);
        }
      } catch {
        // Mantém operador tático procedural caso não exista GLB
      }
    }
  }

  _attachCustomAgent(bundle, side) {
    const tpl = AGENT_CACHE.get(side);
    if (!tpl || bundle.customAgentSlot) return;
    const clone = SkeletonUtils.clone(tpl);
    // Alinha frente do agente (+Z padrão glTF) para +X do operador local
    clone.rotation.y = Math.PI / 2;
    bundle.bodyRoot.visible = false;
    bundle.group.add(clone);
    bundle.customAgentSlot = clone;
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
    const urls = [`/api/maps-3d/${encodeURIComponent(mapKey)}.glb`, `./assets/maps-3d/${encodeURIComponent(mapKey)}.glb`];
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
          // CRÍTICO: GLBs exportados do Source 2 trazem KHR_lights_punctual em lux (1300-2600!),
          // que estoura completamente o tone mapping no Three.js. Desativa luzes embutidas e
          // usa apenas o rig diurno calibrado do cenário.
          if (obj.isLight) {
            obj.intensity = 0;
            obj.visible = false;
            return;
          }
          if (obj.isMesh) {
            obj.frustumCulled = true;
            if (obj.material) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => {
                // Evita artefatos de Z-sorting em superfícies opacas exportadas como alphaMode BLEND
                if (m.transparent && !m.map && (m.opacity === undefined || m.opacity >= 0.98)) {
                  m.transparent = false;
                  m.depthWrite = true;
                }
                if (m.alphaTest > 0) {
                  m.depthWrite = true;
                  m.side = THREE.DoubleSide;
                } else {
                  m.side = THREE.DoubleSide;
                }
                // Suaviza materiais emissivos de lâmpadas/telas sem estourar branco
                if (m.emissive && (m.emissive.r > 0 || m.emissive.g > 0 || m.emissive.b > 0)) {
                  m.emissiveIntensity = Math.min(m.emissiveIntensity ?? 1, 0.28);
                }
                // Preserva textura fiel do CS2 com acabamento fosco natural e nitidez anisotrópica
                if (m.roughness !== undefined) m.roughness = Math.max(m.roughness, 0.78);
                if (m.metalness !== undefined) m.metalness = Math.min(m.metalness, 0.18);
                if (m.map) {
                  m.map.anisotropy = maxAniso;
                  m.map.colorSpace = THREE.SRGBColorSpace;
                } else if (m.color) {
                  // Materiais blend sem baseColorTexture que exportam branco puro (#fff)
                  const lum = m.color.r * 0.299 + m.color.g * 0.587 + m.color.b * 0.114;
                  if (lum > 0.88) {
                    const fallbackTint = this.mapName.includes("dust") || this.mapName.includes("mirage") || this.mapName.includes("anubis")
                      ? 0xc4b092
                      : this.mapName.includes("ancient")
                        ? 0x808c78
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

    // Sem .glb disponível para este mapa: mantém arena tática 3D sem erro
    if (!this.disposed) {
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
      this.raycaster.far = 180;
      const intersects = this.raycaster.intersectObjects(this.floorMeshes, false);
      const raw = [];
      for (const it of intersects) {
        if (it.face && it.face.normal && Math.abs(it.face.normal.y) < 0.55) continue;
        // Ignora geometria de piso/void muito abaixo da área jogável
        if (it.point.y < this.mapBounds.min.y + 0.2 && intersects.length > 1) continue;
        raw.push(it.point.y);
      }
      // Deduplica alturas próximas (< 0.45m) ordenadas da mais baixa para a mais alta
      raw.sort((a, b) => a - b);
      hits = [];
      for (const y of raw) {
        if (!hits.length || Math.abs(y - hits[hits.length - 1]) > 0.45) hits.push(y);
      }
      this.floorCache.set(key, hits);
    }
    if (!hits.length) return Number.isFinite(prevY) ? prevY : fallbackY;
    if (!Number.isFinite(prevY)) {
      // Na inicialização (replay antigo sem Z): escolhe o piso caminhável principal (evita telhado extremo ou void inferior)
      const playableCeiling = this.mapBounds.min.y + (this.mapBounds.max.y - this.mapBounds.min.y) * 0.62;
      const underCeiling = hits.filter((y) => y <= playableCeiling);
      return underCeiling.length ? underCeiling[underCeiling.length - 1] : hits[0];
    }
    let best = hits[0];
    let bestDist = Infinity;
    for (const hy of hits) {
      const d = Math.abs(hy - prevY);
      if (d < bestDist) { bestDist = d; best = hy; }
    }
    return best;
  }

  _bindEvents() {
    this._onPointerDown = (e) => {
      if (this.viewMode !== "3d" || this.camMode === "pov") return;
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
      this.keys.add(e.key.toLowerCase());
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

    // Clique no mini-radar 2D durante o POV para trocar de jogador instantaneamente
    this.minimapCanvas?.addEventListener("click", (e) => {
      if (!this.lastState) return;
      const rect = this.minimapCanvas.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * 184;
      const cy = ((e.clientY - rect.top) / rect.height) * 184;
      const meta = this.mapMeta;
      let nearest = null;
      let bestDist = 20;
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
      }
    });
  }

  _worldToMinimap(x, y, meta) {
    if (meta && !meta.autoBounds) {
      return {
        x: ((x - meta.posX) / meta.scale / 1024) * 184,
        y: ((meta.posY - y) / meta.scale / 1024) * 184
      };
    }
    return { x: 92, y: 92 };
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
    this.camMode = ["free", "pov", "orbit"].includes(mode) ? mode : "free";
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

  setXRay(enabled) {
    this.xray = Boolean(enabled);
  }

  setShowNames(enabled) {
    this.showNames = Boolean(enabled);
  }

  _syncOverlays() {
    const isMulti = this.viewMode === "multi";
    const isPov = !isMulti && this.camMode === "pov";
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
  }

  getDataURL() {
    try { return this.canvas.toDataURL("image/png"); }
    catch { return ""; }
  }

  _syncEntities(round, state, dt) {
    const players = state.players || [];
    const hasZ = players.some((p) => Number.isFinite(Number(p.z)) && Number(p.z) !== 0);
    const seen = new Set();
    const smoothA = 1 - Math.exp(-Math.min(dt, 0.1) * 14);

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

      // Animação sutil de passada das pernas quando em movimento
      if (bundle.lastWorldX !== null && bundle.lastWorldZ !== null) {
        const moveDist = Math.hypot(pos.x - bundle.lastWorldX, pos.z - bundle.lastWorldZ);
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
      bundle.lastWorldX = pos.x;
      bundle.lastWorldZ = pos.z;

      // Interpolação suave de yaw e pitch para evitar solavancos em 1ª pessoa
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

      // Rotação do operador em Three.js para (y, z, x): yaw=0 -> +Z => rotation.y = yawRad - PI/2
      const yawRad = (bundle.smoothedYaw * Math.PI) / 180;
      bundle.group.rotation.y = yawRad - Math.PI / 2;
      bundle.headGroup.rotation.z = -(bundle.smoothedPitch * Math.PI) / 180 * 0.6;

      // Alterna modelo 3D da arma ativa (AWP / SMG / Pistola / Faca / Rifle)
      const wpn = String(p.weapon || "").toLowerCase();
      let cat = "rifle";
      if (/awp|ssg|scar|g3sg1/.test(wpn)) cat = "sniper";
      else if (/mp9|mac10|mac-10|mp7|mp5|ump|p90|bizon/.test(wpn)) cat = "smg";
      else if (/glock|usp|p2000|p250|deagle|tec|five|cz75|elite|revolver|hkp2000/.test(wpn)) cat = "pistol";
      else if (/knife|bayonet|karambit|dagger|smoke|flash|hegrenade|molotov|incgrenade|decoy|c4|taser/.test(wpn)) cat = "knife";
      if (cat !== bundle.lastWeaponCat && bundle.weapons?.variants) {
        bundle.lastWeaponCat = cat;
        for (const [k, mesh] of Object.entries(bundle.weapons.variants)) {
          mesh.visible = k === cat;
        }
      }

      bundle.xrayGroup.visible = this.xray;
      bundle.sprite.visible = this.showNames;

      const tagSig = `${p.name}:${Math.round(p.hp || 0)}:${p.side}`;
      if (tagSig !== bundle.lastTagSig) {
        bundle.lastTagSig = tagSig;
        bundle.spriteMat.map?.dispose?.();
        bundle.spriteMat.map = makeNameTagTexture(p.name, p.side, p.hp);
        bundle.spriteMat.needsUpdate = true;
      }

      // Salva dados 3D calculados para câmeras POV/Órbita
      bundle.worldPos = pos;
      bundle.playerData = p;
    }

    for (const [key, bundle] of this.playerPool.entries()) {
      if (!seen.has(key)) bundle.group.visible = false;
    }

    // Utilitárias 3D (Smokes, Molotovs, HE/Flash) + Traçantes de Kills
    this._syncUtilitiesAndEvents(round, state, hasZ);
  }

  _syncUtilitiesAndEvents(round, state, hasZ) {
    // Limpa meshes efêmeros de utilitárias e traçantes
    while (this.utilGroup.children.length) {
      const c = this.utilGroup.children.pop();
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }
    while (this.tracerGroup.children.length) {
      const c = this.tracerGroup.children.pop();
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }

    const events = round?.timelineEvents || [];
    for (const ev of events) {
      if (["smoke", "fire", "he", "flash"].includes(ev.type)) {
        if (!ev.x && !ev.y) continue;
        const dur = ev.durationSec || (ev.type === "smoke" ? 18 : ev.type === "fire" ? 7 : 1.4);
        const age = (state.tick - ev.tick) / TICK_RATE;
        if (age < 0 || age > dur) continue;

        const pt = sourceToThree(ev.x, ev.y, hasZ && ev.z ? ev.z : 0);
        if (!hasZ || !ev.z) pt.y = this._resolveFloorY(pt.x, pt.z, 0);

        if (ev.type === "smoke") {
          const remain = clamp(1 - age / dur, 0, 1);
          const fade = remain < 0.16 ? remain / 0.16 : 1;
          const r = 3.2 * (age < 0.6 ? 0.4 + (age / 0.6) * 0.6 : 1);
          const smoke = new THREE.Mesh(
            new THREE.SphereGeometry(r, 16, 12),
            new THREE.MeshStandardMaterial({
              color: 0xdbeafe,
              roughness: 0.95,
              transparent: true,
              opacity: 0.64 * fade,
              depthWrite: false
            })
          );
          smoke.position.set(pt.x, pt.y + r * 0.55, pt.z);
          this.utilGroup.add(smoke);
        } else if (ev.type === "fire") {
          const pulse = 0.92 + Math.sin(performance.now() * 0.015) * 0.08;
          const disc = new THREE.Mesh(
            new THREE.CylinderGeometry(2.4 * pulse, 2.7 * pulse, 0.35, 18),
            new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.62, depthWrite: false })
          );
          disc.position.set(pt.x, pt.y + 0.18, pt.z);
          this.utilGroup.add(disc);
        } else {
          const prog = clamp(age / dur, 0, 1);
          const wave = new THREE.Mesh(
            new THREE.SphereGeometry(0.8 + prog * 3.8, 12, 10),
            new THREE.MeshBasicMaterial({
              color: ev.type === "flash" ? 0xfef9c3 : 0xef4444,
              transparent: true,
              opacity: (1 - prog) * 0.55,
              wireframe: ev.type === "he"
            })
          );
          wave.position.set(pt.x, pt.y + 1.2, pt.z);
          this.utilGroup.add(wave);
        }
      } else if (ev.type === "kill") {
        const age = (state.tick - ev.tick) / TICK_RATE;
        if (age < 0 || age > 1.35 || (!ev.x && !ev.y)) continue;
        // Feixe luminoso na posição do abate (e ligando ao atacante se localizado)
        const vPos = sourceToThree(ev.x, ev.y, hasZ && ev.z ? ev.z : 0);
        if (!hasZ || !ev.z) vPos.y = this._resolveFloorY(vPos.x, vPos.z, 0);
        const attackerBundle = [...this.playerPool.values()].find((b) => b.playerData?.name === ev.actor);
        const startVec = attackerBundle?.worldPos
          ? new THREE.Vector3(attackerBundle.worldPos.x, attackerBundle.worldPos.y + 1.45, attackerBundle.worldPos.z)
          : new THREE.Vector3(vPos.x, vPos.y + 3.2, vPos.z);
        const endVec = new THREE.Vector3(vPos.x, vPos.y + 1.35, vPos.z);
        const lineGeo = new THREE.BufferGeometry().setFromPoints([startVec, endVec]);
        const lineMat = new THREE.LineBasicMaterial({
          color: ev.side === "CT" ? 0x38bdf8 : 0xfbbf24,
          transparent: true,
          opacity: clamp(1 - age / 1.35, 0, 1)
        });
        this.tracerGroup.add(new THREE.Line(lineGeo, lineMat));
      }
    }

    // C4 plantada
    const plantEv = events.find((e) => e.type === "bomb_planted" && e.tick <= state.tick);
    if (plantEv && (plantEv.x || plantEv.y) && this.bombGroup) {
      const bp = sourceToThree(plantEv.x, plantEv.y, hasZ && plantEv.z ? plantEv.z : 0);
      if (!hasZ || !plantEv.z) bp.y = this._resolveFloorY(bp.x, bp.z, 0);
      this.bombGroup.visible = true;
      this.bombGroup.position.set(bp.x, bp.y, bp.z);
      const pulse = (performance.now() % 900) / 900;
      const ring = this.bombGroup.userData.pulseRing;
      ring.scale.setScalar(0.8 + pulse * 2.2);
      ring.material.opacity = (1 - pulse) * 0.8;
    } else if (this.bombGroup) {
      this.bombGroup.visible = false;
    }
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

    if (mode === "pov") {
      camera.position.set(pos.x, pos.y + EYE_HEIGHT, pos.z);
      camera.lookAt(pos.x + fwd.x * 12, pos.y + EYE_HEIGHT + fwd.y * 12, pos.z + fwd.z * 12);
      return bundle;
    }

    // Orbit 3ª pessoa
    const r = this.orbit.dist;
    const ox = pos.x + r * Math.cos(this.orbit.pitch) * Math.cos(this.orbit.yaw);
    const oy = pos.y + 1.5 + r * Math.sin(this.orbit.pitch);
    const oz = pos.z + r * Math.cos(this.orbit.pitch) * Math.sin(this.orbit.yaw);
    camera.position.set(ox, oy, oz);
    camera.lookAt(pos.x, pos.y + 1.25, pos.z);
    return bundle;
  }

  _resolveAutoSlotKeys(state, count) {
    const players = state.players || [];
    const aliveCt = players.filter((p) => p.alive && p.side === "CT");
    const aliveT = players.filter((p) => p.alive && p.side === "T");
    const preferred = [];
    // Intercala CT e TR para visão de duelo simultâneo (ex.: 2 CT + 2 TR no 2x2)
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
          ${!isFree && p.alive ? `<div class="dt3d-crosshair is-mini" aria-hidden="true"><i></i><b></b></div>` : ""}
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
      const sig = `${p.name}:${Math.round(p.hp)}:${p.weapon}:${p.money}:${p.alive ? 1 : 0}`;
      if (sig !== this.lastPovHudSig) {
        this.lastPovHudSig = sig;
        const sideCls = p.side === "CT" ? "ct" : "t";
        this.povCardEl.innerHTML = `
          <div class="dt3d-pov-badge side-${sideCls}">${p.side === "CT" ? "CT" : "TR"}</div>
          <div class="dt3d-pov-meta">
            <strong>${esc(p.name)}</strong>
            <div class="dt3d-pov-stats">
              <span class="hp">${p.alive ? `${Math.round(p.hp)} HP` : "ELIMINADO"}</span>
              <span class="money">$${Math.max(0, Math.round(p.money || 0)).toLocaleString("pt-BR")}</span>
              <span class="wpn">${this.weaponIconMarkup(p.weapon || "—", "is-hud")}</span>
            </div>
          </div>`;
      }
    }

    // Mini-radar 2D no canto superior esquerdo
    if (this.minimapCtx) {
      const ctx = this.minimapCtx;
      ctx.clearRect(0, 0, 184, 184);
      ctx.fillStyle = "#0e1218";
      ctx.fillRect(0, 0, 184, 184);
      if (this.radarReady && this.radarImg) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(this.radarImg, 0, 0, 184, 184);
        ctx.restore();
      }
      for (const p of (state.players || [])) {
        if (!p.alive) continue;
        const pt = this._worldToMinimap(p.x, p.y, this.mapMeta);
        const isFocused = (p.steamid || p.name) === this.focusedPlayerKey;
        const rad = (-p.yaw * Math.PI) / 180;
        ctx.fillStyle = p.side === "CT" ? "#38bdf8" : "#f59e0b";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isFocused ? 5.2 : 3.6, 0, Math.PI * 2);
        ctx.fill();
        if (isFocused) {
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.strokeStyle = "rgba(255,255,255,0.8)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt.x + Math.cos(rad) * 14, pt.y + Math.sin(rad) * 14);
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
      if (this.camMode === "free") {
        this._updateFreeCamMovement(dt);
      } else {
        // Se o jogador focado morreu em POV, tenta manter posição da morte ou seleciona próximo vivo se não existir
        let targetKey = this.focusedPlayerKey;
        if (!targetKey || !this.playerPool.has(targetKey)) {
          const alive = (state.players || []).find((p) => p.alive) || state.players?.[0];
          if (alive) {
            targetKey = alive.steamid || alive.name;
            this.focusedPlayerKey = targetKey;
          }
        }
        const b = this._positionCameraForPlayer(this.mainCamera, targetKey, this.camMode);
        if (b && this.camMode === "pov") {
          hiddenSelfBundle = b;
          b.group.visible = false;
          this._renderPovHudAndMinimap(round, state, b);
        }
      }

      this.mainCamera.aspect = w / h;
      this.mainCamera.updateProjectionMatrix();
      if (this.skyDome) this.skyDome.position.copy(this.mainCamera.position);
      this.renderer.render(this.scene, this.mainCamera);
      if (hiddenSelfBundle && hiddenSelfBundle.playerData?.alive) {
        hiddenSelfBundle.group.visible = true;
      }
      return;
    }

    // MODO MULTI-POV (Split-Screen 2x1 ou 2x2 no mesmo WebGL Canvas!)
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
      // WebGL viewport tem origem no canto inferior esquerdo!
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
      this.renderer.render(this.scene, cam);
      if (hiddenBundle) hiddenBundle.group.visible = true;
    }
    this.renderer.setScissorTest(false);
  }

  dispose() {
    this.disposed = true;
    this.canvas?.removeEventListener("pointerdown", this._onPointerDown);
    this.canvas?.removeEventListener("pointermove", this._onPointerMove);
    this.canvas?.removeEventListener("pointerup", this._onPointerUp);
    this.canvas?.removeEventListener("pointercancel", this._onPointerUp);
    this.canvas?.removeEventListener("wheel", this._onWheel);
    this.canvas?.removeEventListener("dblclick", this._onDblClick);
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup", this._onKeyUp);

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
