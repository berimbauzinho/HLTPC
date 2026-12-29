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

// Caches globais compartilhados entre aberturas de partidas
const MAP_CACHE = new Map();
const AGENT_CACHE = new Map();     // { scene, animations } para CT / T 3ª pessoa
const FP_AGENT_CACHE = new Map();  // { scene, animations } para fp_ct / fp_t 1ª pessoa
const WEAPON_3D_CACHE = new Map(); // { raw: Group (pivot oficial wpn), centered: Group (drops no chão) }
const WEAPON_3D_PENDING = new Map();
const SOUND_BUFFERS = new Map();
const SOUND_PENDING = new Map();
let SHARED_FX = null;

// Atmosfera fiel ao CS2 (AgX + sol dourado quente + sombras frias profundas + horizonte limpo sem névoa lavada)
const MAP_ATMOSPHERE = {
  de_dust2:    { skyTop: 0x1d5fb8, skyHorizon: 0xbcd6ef, fog: 0xc2d6ea, fogDensity: 0.000042, hemiSky: 0x6ea6ec, hemiGround: 0x261a10, hemiInt: 0.34, sunColor: 0xffd07a, sunInt: 2.75, sunPos: [48, 54, 34], fillColor: 0x6094d8, fillInt: 0.10 },
  de_mirage:   { skyTop: 0x1f62bc, skyHorizon: 0xc2d6ea, fog: 0xc4d4e4, fogDensity: 0.000045, hemiSky: 0x72a6ea, hemiGround: 0x281b10, hemiInt: 0.34, sunColor: 0xffce76, sunInt: 2.75, sunPos: [46, 56, 36], fillColor: 0x6496d6, fillInt: 0.10 },
  de_anubis:   { skyTop: 0x1c5bb2, skyHorizon: 0xc8d4e0, fog: 0xc6d0dc, fogDensity: 0.000045, hemiSky: 0x70a2e6, hemiGround: 0x281b0f, hemiInt: 0.34, sunColor: 0xffcc70, sunInt: 2.70, sunPos: [46, 58, 34], fillColor: 0x6092d4, fillInt: 0.10 },
  de_inferno:  { skyTop: 0x2668be, skyHorizon: 0xc6d8ea, fog: 0xc2d0dc, fogDensity: 0.000050, hemiSky: 0x82b4ec, hemiGround: 0x2a1f16, hemiInt: 0.38, sunColor: 0xffd992, sunInt: 2.65, sunPos: [44, 56, 30], fillColor: 0x6c9ed8, fillInt: 0.12 },
  de_ancient:  { skyTop: 0x355868, skyHorizon: 0x9ab0a8, fog: 0x8aa098, fogDensity: 0.000140, hemiSky: 0xa6c4be, hemiGround: 0x192218, hemiInt: 0.46, sunColor: 0xf4f0cc, sunInt: 2.35, sunPos: [44, 64, 28], fillColor: 0x6c92a4, fillInt: 0.14 },
  de_nuke:     { skyTop: 0x2e62a0, skyHorizon: 0xbcd0e2, fog: 0xb2c4d6, fogDensity: 0.000055, hemiSky: 0xa8c8ea, hemiGround: 0x222a34, hemiInt: 0.40, sunColor: 0xffebc6, sunInt: 2.55, sunPos: [50, 62, 36], fillColor: 0x709ed0, fillInt: 0.12 },
  de_cache:    { skyTop: 0x365e84, skyHorizon: 0xb6c6d2, fog: 0xaab8c4, fogDensity: 0.000065, hemiSky: 0xaac2d8, hemiGround: 0x242b30, hemiInt: 0.42, sunColor: 0xf8e2bc, sunInt: 2.50, sunPos: [48, 60, 32], fillColor: 0x6c94b4, fillInt: 0.12 },
  de_overpass: { skyTop: 0x2e629c, skyHorizon: 0xbecde0, fog: 0xb4c2d0, fogDensity: 0.000055, hemiSky: 0xacc8e6, hemiGround: 0x222822, hemiInt: 0.40, sunColor: 0xffe4b8, sunInt: 2.55, sunPos: [48, 60, 32], fillColor: 0x6e9cc8, fillInt: 0.12 },
  de_train:    { skyTop: 0x2c5074, skyHorizon: 0xa8b8c8, fog: 0x9caab8, fogDensity: 0.000080, hemiSky: 0xa2b8d0, hemiGround: 0x1e242c, hemiInt: 0.44, sunColor: 0xf0e4c8, sunInt: 2.40, sunPos: [46, 58, 30], fillColor: 0x6888aa, fillInt: 0.14 },
  de_vertigo:  { skyTop: 0x2868b8, skyHorizon: 0xc4d8ee, fog: 0xbacde2, fogDensity: 0.000042, hemiSky: 0xb4d2f2, hemiGround: 0x283038, hemiInt: 0.38, sunColor: 0xffe6bc, sunInt: 2.65, sunPos: [52, 64, 34], fillColor: 0x709ed4, fillInt: 0.12 },
  default:     { skyTop: 0x2b62a6, skyHorizon: 0xbcd0e2, fog: 0xb4c4d4, fogDensity: 0.000055, hemiSky: 0xa4c4e4, hemiGround: 0x242a32, hemiInt: 0.40, sunColor: 0xffe2b4, sunInt: 2.55, sunPos: [48, 60, 32], fillColor: 0x6a96c6, fillInt: 0.12 }
};

// 14 lóbulos volumétricos algodoados estilo CS2/RoundIQ (núcleo opaco + saia no chão + cúpula assimétrica!)
const SMOKE_LOBE_OFFSETS = [
  { x:  0.00, y: 1.48, z:  0.00, s: 2.15, p: 0.0 },
  { x:  1.65, y: 1.15, z:  0.72, s: 1.65, p: 0.8 },
  { x: -1.62, y: 1.18, z:  0.82, s: 1.68, p: 1.6 },
  { x:  1.38, y: 1.12, z: -1.42, s: 1.62, p: 2.4 },
  { x: -1.42, y: 1.16, z: -1.32, s: 1.64, p: 3.2 },
  { x:  0.18, y: 1.10, z:  1.75, s: 1.56, p: 4.0 },
  { x: -0.22, y: 1.12, z: -1.72, s: 1.55, p: 4.8 },
  { x:  0.78, y: 2.38, z:  0.58, s: 1.52, p: 5.6 },
  { x: -0.82, y: 2.32, z: -0.62, s: 1.50, p: 6.4 },
  { x: -0.68, y: 2.28, z:  0.72, s: 1.46, p: 7.2 },
  { x:  0.75, y: 2.30, z: -0.64, s: 1.46, p: 8.0 },
  { x:  0.05, y: 2.75, z:  0.08, s: 1.38, p: 8.8 },
  { x:  2.10, y: 0.88, z: -0.35, s: 1.28, p: 9.6 },
  { x: -2.05, y: 0.90, z:  0.30, s: 1.28, p: 10.4 }
];

const FLAME_OFFSETS = [
  { x:  0.00, z:  0.00, w: 1.25, h: 1.28, rot: 0.2,  phase: 0.0 },
  { x:  0.92, z:  0.48, w: 1.05, h: 1.08, rot: 0.8,  phase: 1.1 },
  { x: -0.88, z:  0.54, w: 1.08, h: 1.12, rot: 1.4,  phase: 2.3 },
  { x:  0.65, z: -0.88, w: 1.02, h: 1.04, rot: 2.1,  phase: 3.4 },
  { x: -0.78, z: -0.76, w: 0.98, h: 1.02, rot: 2.7,  phase: 4.5 },
  { x:  1.45, z: -0.25, w: 0.88, h: 0.86, rot: 0.5,  phase: 5.2 },
  { x: -1.42, z: -0.18, w: 0.86, h: 0.84, rot: 1.9,  phase: 6.1 },
  { x:  0.18, z:  1.38, w: 0.90, h: 0.88, rot: 1.1,  phase: 7.0 },
  { x: -0.24, z: -1.35, w: 0.88, h: 0.86, rot: 2.4,  phase: 8.2 },
  { x:  1.15, z:  1.05, w: 0.76, h: 0.74, rot: 0.9,  phase: 9.4 },
  { x: -1.12, z:  1.08, w: 0.74, h: 0.72, rot: 1.7,  phase: 10.5 },
  { x:  0.42, z: -0.18, w: 0.92, h: 1.16, rot: 2.9,  phase: 11.6 }
];

const FIRE_SMOKE_OFFSETS = [
  { x:  0.00, z:  0.00, s: 1.95, phase: 0.0 },
  { x:  0.85, z:  0.45, s: 1.55, phase: 1.8 },
  { x: -0.82, z:  0.52, s: 1.50, phase: 3.4 },
  { x:  0.15, z: -0.80, s: 1.60, phase: 5.1 }
];

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;
const esc = (v) => String(v ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));

function sourceToThree(x, y, z = 0) {
  return {
    x: (Number(y) || 0) * SCALE,
    y: (Number(z) || 0) * SCALE,
    z: (Number(x) || 0) * SCALE
  };
}

function forwardFromAngles(yawDeg, pitchDeg = 0) {
  const yaw = ((Number(yawDeg) || 0) * Math.PI) / 180;
  const pitch = (-(Number(pitchDeg) || 0) * Math.PI) / 180;
  const cp = Math.cos(pitch);
  return {
    x: cp * Math.sin(yaw),
    y: Math.sin(pitch),
    z: cp * Math.cos(yaw)
  };
}

// Mapeamento 1-para-1 para TODAS as 53 armas, granadas e facas oficiais HD do CS2 (cada uma com sua animação exata!)
function classifyWeaponProfile(weaponName) {
  const wpn = String(weaponName || "").toLowerCase();
  // Snipers
  if (/ssg/.test(wpn)) return { cat: "sniper", animCat: "rifle", fpSet: "ssg08", sub: "ssg08", snd: "ssg08" };
  if (/scar/.test(wpn)) return { cat: "sniper", animCat: "rifle", fpSet: "scar20", sub: "scar20", snd: "awp" };
  if (/g3sg1/.test(wpn)) return { cat: "sniper", animCat: "rifle", fpSet: "g3sg1", sub: "g3sg1", snd: "awp" };
  if (/awp/.test(wpn)) return { cat: "sniper", animCat: "rifle", fpSet: "awp", sub: "awp", snd: "awp" };
  // Rifles
  if (/ak-?47|ak47/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "ak", sub: "ak47", snd: "ak47" };
  if (/m4a1-?s|m4a1.?silencer|silencer/.test(wpn) && /m4/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "rifle", sub: "m4a1_silencer", snd: "m4a1s" };
  if (/m4a4|m4a1/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "m4a4", sub: "m4a4", snd: "m4a4" };
  if (/famas/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "famas", sub: "famas", snd: "famas" };
  if (/galil/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "galilar", sub: "galilar", snd: "galil" };
  if (/aug/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "aug", sub: "aug", snd: "m4a4" };
  if (/sg\s?553|sg556/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "sg556", sub: "sg556", snd: "ak47" };
  // SMGs (1-para-1 real + animação própria!)
  if (/mac-?10|mac10/.test(wpn)) return { cat: "smg", animCat: "rifle", fpSet: "mac10", sub: "mac10", snd: "mac10" };
  if (/mp9/.test(wpn)) return { cat: "smg", animCat: "rifle", fpSet: "mp9", sub: "mp9", snd: "smg" };
  if (/mp7/.test(wpn)) return { cat: "smg", animCat: "rifle", fpSet: "mp7", sub: "mp7", snd: "smg" };
  if (/mp5/.test(wpn)) return { cat: "smg", animCat: "rifle", fpSet: "mp5sd", sub: "mp5sd", snd: "m4a1s" };
  if (/ump/.test(wpn)) return { cat: "smg", animCat: "rifle", fpSet: "ump45", sub: "ump45", snd: "smg" };
  if (/p90/.test(wpn)) return { cat: "smg", animCat: "rifle", fpSet: "p90", sub: "p90", snd: "smg" };
  if (/bizon/.test(wpn)) return { cat: "smg", animCat: "rifle", fpSet: "bizon", sub: "bizon", snd: "smg" };
  // Shotguns & Heavy
  if (/nova/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "nova", sub: "nova", snd: "deagle" };
  if (/xm1014/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "xm1014", sub: "xm1014", snd: "deagle" };
  if (/mag-?7|mag7/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "mag7", sub: "mag7", snd: "deagle" };
  if (/sawed/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "sawedoff", sub: "sawedoff", snd: "deagle" };
  if (/m249/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "m249", sub: "m249", snd: "ak47" };
  if (/negev/.test(wpn)) return { cat: "rifle", animCat: "rifle", fpSet: "negev", sub: "negev", snd: "ak47" };
  // Pistolas (1-para-1 real + animação própria!)
  if (/deagle|desert eagle/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "deagle", sub: "deagle", snd: "deagle" };
  if (/revolver|r8/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "revolver", sub: "revolver", snd: "deagle" };
  if (/usp/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "pistol", sub: "usp_silencer", snd: "usp" };
  if (/p2000|hkp2000/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "hkp", sub: "hkp2000", snd: "p250" };
  if (/glock/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "glock", sub: "glock18", snd: "glock" };
  if (/p250/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "p250", sub: "p250", snd: "p250" };
  if (/five-?seven|fiveseven/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "fiveseven", sub: "fiveseven", snd: "p250" };
  if (/tec-?9|tec9/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "tec9", sub: "tec9", snd: "p250" };
  if (/cz75/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "cz75a", sub: "cz75a", snd: "p250" };
  if (/elite|dual beretta/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "elite", sub: "elite", snd: "p250" };
  if (/zeus|taser/.test(wpn)) return { cat: "pistol", animCat: "pistol", fpSet: "taser", sub: "taser", snd: "deagle" };
  // Utilitárias & C4 (cada granada com sua pegada oficial — Molotov em 2 mãos!)
  if (/c4/.test(wpn)) return { cat: "c4", animCat: "c4", fpSet: "c4", sub: "c4", snd: "knife_draw" };
  if (/smoke/.test(wpn)) return { cat: "grenade", animCat: "grenade", fpSet: "smoke", sub: "smokegrenade", snd: "knife_draw" };
  if (/flash/.test(wpn)) return { cat: "grenade", animCat: "grenade", fpSet: "flashbang", sub: "flashbang", snd: "knife_draw" };
  if (/hegrenade|high explosive/.test(wpn)) return { cat: "grenade", animCat: "grenade", fpSet: "hegrenade", sub: "hegrenade", snd: "knife_draw" };
  if (/incgrenade|incendiary/.test(wpn)) return { cat: "grenade", animCat: "grenade", fpSet: "incendiary", sub: "incgrenade", snd: "knife_draw" };
  if (/molotov/.test(wpn)) return { cat: "grenade", animCat: "molotov", fpSet: "molotov", sub: "molotov", snd: "knife_draw" };
  if (/decoy/.test(wpn)) return { cat: "grenade", animCat: "grenade", fpSet: "grenade", sub: "decoy", snd: "knife_draw" };
  // Facas (cada faca com sua pegada oficial!)
  if (/karambit/.test(wpn)) return { cat: "knife", animCat: "knife", fpSet: "karambit", sub: "knife_karambit", snd: "knife_draw" };
  if (/butterfly/.test(wpn)) return { cat: "knife", animCat: "knife", fpSet: "butterfly", sub: "knife_butterfly", snd: "knife_draw" };
  if (/m9/.test(wpn)) return { cat: "knife", animCat: "knife", fpSet: "m9", sub: "knife_m9_bayonet", snd: "knife_draw" };
  if (/bayonet/.test(wpn)) return { cat: "knife", animCat: "knife", fpSet: "bayonet", sub: "knife_bayonet", snd: "knife_draw" };
  if (/skeleton/.test(wpn)) return { cat: "knife", animCat: "knife", fpSet: "skeleton", sub: "knife_skeleton", snd: "knife_draw" };
  if (/talon|widowmaker/.test(wpn)) return { cat: "knife", animCat: "knife", fpSet: "talon", sub: "knife_talon", snd: "knife_draw" };
  if (/classic|css/.test(wpn)) return { cat: "knife", animCat: "knife", fpSet: "css", sub: "knife_css", snd: "knife_draw" };
  if (/huntsman|tactical/.test(wpn)) return { cat: "knife", animCat: "knife", fpSet: "tactical", sub: "knife_tactical", snd: "knife_draw" };
  if (/flip/.test(wpn)) return { cat: "knife", animCat: "knife", fpSet: "flip", sub: "knife_flip", snd: "knife_draw" };
  return { cat: "knife", animCat: "knife", fpSet: "knife", sub: "knife", snd: "knife_draw" };
}

// Offset oficial já assado em cada .glb pelo osso `weapon` em build-weapons.mjs!
function getWeaponGripOffset() {
  return [0, 0, 0];
}

function resolveWeapon3DKey(weaponName, side = "CT") {
  const prof = classifyWeaponProfile(weaponName);
  if (prof.sub === "knife") return side === "T" ? "knife_t" : "knife_ct";
  return prof.sub;
}

// Carregador sob demanda das 22 armas 3D oficiais do CS2 (assets/weapons-3d/*.glb)
// Preserva o pivot original da Valve (`raw`, para acoplar perfeitamente no osso `wpn`)
// e também guarda `centered` (apoiado no chão para drops e granadas voando!).
function loadWeapon3DModel(key) {
  if (!key) return Promise.resolve(null);
  if (WEAPON_3D_CACHE.has(key)) return Promise.resolve(WEAPON_3D_CACHE.get(key));
  if (WEAPON_3D_PENDING.has(key)) return WEAPON_3D_PENDING.get(key);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const urls = [`./assets/weapons-3d/${encodeURIComponent(key)}.glb?v=9`, `/api/weapons-3d/${encodeURIComponent(key)}.glb`];

  const prom = (async () => {
    for (const url of urls) {
      try {
        const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
        const model = gltf.scene;
        model.traverse((obj) => {
          if (obj.isLight) { obj.visible = false; obj.intensity = 0; }
          if (obj.isMesh) {
            obj.frustumCulled = false;
            obj.castShadow = false;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => {
              if (!m) return;
              if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
              if (m.roughness !== undefined) m.roughness = clamp(m.roughness, 0.30, 0.76);
              if (m.metalness !== undefined) m.metalness = clamp(m.metalness, 0.14, 0.78);
            });
          }
        });

        // Versão raw: pivot exato do Source 2 (encaixe milimétrico no osso wpn!)
        const raw = new THREE.Group();
        raw.add(model);

        // Versão centered: centrada para drops no chão e projéteis girando no ar
        const centeredModel = model.clone(true);
        const box = new THREE.Box3().setFromObject(centeredModel);
        const center = new THREE.Vector3();
        box.getCenter(center);
        centeredModel.position.sub(center);
        const centered = new THREE.Group();
        centered.add(centeredModel);

        const entry = { raw, centered };
        WEAPON_3D_CACHE.set(key, entry);
        WEAPON_3D_PENDING.delete(key);
        return entry;
      } catch {
        // tenta fallback
      }
    }
    WEAPON_3D_CACHE.set(key, null);
    WEAPON_3D_PENDING.delete(key);
    return null;
  })();

  WEAPON_3D_PENDING.set(key, prom);
  return prom;
}

// ============================================================================
// MOTOR DE ÁUDIO ESPACIAL 3D (WebAudio API + sons oficiais CS2)
// ============================================================================
const ALL_SOUND_KEYS = [
  "ak47", "m4a4", "m4a1s", "awp", "ssg08", "famas", "galil", "glock", "usp",
  "deagle", "p250", "smg", "mac10", "awp_zoom", "knife_draw", "reload",
  "smoke", "flash", "he", "molotov", "c4_beep", "c4_plant", "c4_defuse",
  "headshot", "step_stone1", "step_stone2", "step_sand1", "step_sand2"
];

class SpatialSoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.masterGain = null;
    this.preloaded = false;
    this.lastPlayedKeyAt = new Map();
  }

  _ensureCtx() {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== "undefined") {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.44;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.preloaded) {
      this.preloaded = true;
      for (const k of ALL_SOUND_KEYS) this._loadSound(k);
    }
    return this.ctx;
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (this.masterGain) this.masterGain.gain.value = this.enabled ? 0.44 : 0;
    if (this.enabled) this._ensureCtx();
  }

  _loadSound(key) {
    if (SOUND_BUFFERS.has(key)) return Promise.resolve(SOUND_BUFFERS.get(key));
    if (SOUND_PENDING.has(key)) return SOUND_PENDING.get(key);
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    const p = fetch(`./assets/sounds-3d/${encodeURIComponent(key)}.wav?v=2`)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
      .then((decoded) => {
        SOUND_BUFFERS.set(key, decoded || null);
        SOUND_PENDING.delete(key);
        return decoded || null;
      })
      .catch(() => {
        SOUND_BUFFERS.set(key, null);
        SOUND_PENDING.delete(key);
        return null;
      });
    SOUND_PENDING.set(key, p);
    return p;
  }

  playSpatial(key, worldPos, camera, volume = 0.85, maxDist = 76) {
    if (!this.enabled || !key) return;
    const ctx = this._ensureCtx();
    if (!ctx || ctx.state !== "running") return;

    const nowMs = performance.now();
    const lastMs = this.lastPlayedKeyAt.get(key) || 0;
    const minGap = key.startsWith("step_") ? 95 : 22;
    if (nowMs - lastMs < minGap) return;
    this.lastPlayedKeyAt.set(key, nowMs);

    const buf = SOUND_BUFFERS.get(key);
    if (!buf) {
      this._loadSound(key);
      return;
    }

    let gainVal = volume;
    let panVal = 0;
    if (worldPos && camera) {
      const dx = worldPos.x - camera.position.x;
      const dy = worldPos.y - camera.position.y;
      const dz = worldPos.z - camera.position.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > maxDist) return;
      const atten = clamp(1 - dist / maxDist, 0.05, 1);
      gainVal *= Math.pow(atten, 1.65);
      if (dist > 0.6) {
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        panVal = clamp((dx * right.x + dz * right.z) / dist, -0.88, 0.88);
      }
    }
    if (gainVal < 0.015) return;

    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.96 + Math.random() * 0.08;
      const g = ctx.createGain();
      g.gain.value = gainVal;
      if (typeof ctx.createStereoPanner === "function") {
        const panner = ctx.createStereoPanner();
        panner.pan.value = panVal;
        src.connect(g);
        g.connect(panner);
        panner.connect(this.masterGain);
      } else {
        src.connect(g);
        g.connect(this.masterGain);
      }
      src.start();
    } catch { /* ignora erro de áudio */ }
  }
}

// Cria material MeshBasicMaterial com expansão de vértices (Inverted-Hull) e suporte 100% nativo a SkinnedMesh 94 ossos!
function createSkinnedSilhouetteMat({ colorHex, opacity, side, depthFunc, expand = 0, stencilNotEqual = true }) {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    side,
    depthTest: true,
    depthFunc,
    depthWrite: false,
    fog: false
  });
  if (stencilNotEqual) {
    mat.stencilWrite = true;
    mat.stencilRef = 1;
    mat.stencilFunc = THREE.NotEqualStencilFunc;
    mat.stencilFail = THREE.KeepStencilOp;
    mat.stencilZFail = THREE.KeepStencilOp;
    mat.stencilZPass = THREE.KeepStencilOp;
  }
  if (expand > 0) {
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\ntransformed += objectNormal * ${expand.toFixed(4)};`
      );
    };
    mat.customProgramCacheKey = () => `hltpc_outline_${expand.toFixed(4)}`;
  }
  return mat;
}

// ============================================================================
// SHADERS GLSL CUSTOMIZADOS (X-Ray Fresnel + Smoke Volumétrica FBM Pool)
// ============================================================================
function createXrayOutlineMaterial(side) {
  const isCt = side === "CT";
  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(isCt ? 0x2563eb : 0xd97706) },
      uRimColor:  { value: new THREE.Color(isCt ? 0xc8e7ff : 0xfff3b0) },
      uOpacity:   { value: 0.90 }
    },
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uCoreColor;
      uniform vec3 uRimColor;
      uniform float uOpacity;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
        float rim = pow(1.0 - ndv, 2.0);
        vec3 col = mix(uCoreColor, uRimColor, smoothstep(0.18, 0.80, rim));
        float alpha = mix(0.24, 0.95, smoothstep(0.12, 0.76, rim)) * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthTest: true,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 12,
    polygonOffsetUnits: 12,
    side: THREE.FrontSide
  });
}

function createVolumetricSmokeMaterial(tintHex = 0xedf2f7) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime:      { value: 0 },
      uSeed:      { value: 0 },
      uOpacity:   { value: 0.95 },
      uSunDir:    { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
      uLitCol:    { value: new THREE.Color(tintHex) },
      uMidCol:    { value: new THREE.Color(0xc5ccd4) },
      uShadCol:   { value: new THREE.Color(0x6b7480) },
      uBlastPos0: { value: new THREE.Vector3(0, -9999, 0) },
      uBlastAmt0: { value: 0 },
      uBlastPos1: { value: new THREE.Vector3(0, -9999, 0) },
      uBlastAmt1: { value: 0 }
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSeed;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying float vCamDist;
      void main() {
        // Silhueta orgânica macia em múltiplos harmônicos (nuvem densa estilo CS2, zero bolha lisa!)
        float w1 = sin(position.x * 3.2 + uSeed + uTime * 0.34)
                 * cos(position.y * 2.9 - uTime * 0.25)
                 * sin(position.z * 3.4 + uSeed * 1.3);
        float w2 = cos(position.x * 5.8 - position.z * 5.4 + uSeed * 2.1 + uTime * 0.20)
                 * sin(position.y * 5.1 + uSeed);
        vec3 displaced = position * (1.0 + w1 * 0.20 + w2 * 0.09);
        vLocalPos = displaced;
        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec3 toCam = cameraPosition - worldPos.xyz;
        vCamDist = length(toCam);
        vViewDir = normalize(toCam);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uOpacity;
      uniform vec3 uSunDir;
      uniform vec3 uLitCol;
      uniform vec3 uMidCol;
      uniform vec3 uShadCol;
      uniform vec3 uBlastPos0;
      uniform float uBlastAmt0;
      uniform vec3 uBlastPos1;
      uniform float uBlastAmt1;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying float vCamDist;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.54;
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p = p * 2.08 + vec3(1.7, -1.2, 0.9);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
        float puff = fbm(vLocalPos * 2.5 + vec3(uSeed, -uTime * 0.14, uSeed * 0.6));
        float detail = noise(vLocalPos * 6.2 - vec3(uSeed * 0.4, uTime * 0.20, uSeed));

        // Mecânica CS2: explosão de HE abre um buraco volumétrico real na smoke por ~2 segundos!
        float blastCut = 1.0;
        float blastRim = 0.0;
        if (uBlastAmt0 > 0.005) {
          float d0 = length(vWorldPos - uBlastPos0);
          float holeR0 = 3.10 * uBlastAmt0 + (puff - 0.5) * 1.15 + (detail - 0.5) * 0.45;
          float c0 = smoothstep(holeR0 - 0.72, holeR0 + 0.55, d0);
          blastCut *= c0;
          blastRim = max(blastRim, (1.0 - c0) * smoothstep(holeR0 - 1.1, holeR0 - 0.1, d0) * uBlastAmt0);
        }
        if (uBlastAmt1 > 0.005) {
          float d1 = length(vWorldPos - uBlastPos1);
          float holeR1 = 3.10 * uBlastAmt1 + (puff - 0.5) * 1.15 + (detail - 0.5) * 0.45;
          float c1 = smoothstep(holeR1 - 0.72, holeR1 + 0.55, d1);
          blastCut *= c1;
          blastRim = max(blastRim, (1.0 - c1) * smoothstep(holeR1 - 1.1, holeR1 - 0.1, d1) * uBlastAmt1);
        }
        if (blastCut < 0.04) discard;

        // Silhueta algodoada macia + núcleo 100% espesso
        float edgeMask = smoothstep(0.10, 0.58, ndv + (puff - 0.46) * 0.46);
        float nearFade = smoothstep(0.28, 1.25, vCamDist);

        // Iluminação volumétrica CS2: luz solar + subsurface scatter nas bordas contra o sol!
        float sunDot = dot(n, uSunDir);
        float sunWrap = clamp(sunDot * 0.52 + 0.54, 0.0, 1.0);
        float upShade = clamp(n.y * 0.46 + 0.56, 0.14, 1.0);
        float rimScatter = pow(1.0 - ndv, 2.2) * clamp(dot(-v, uSunDir) * 0.5 + 0.5, 0.0, 1.0) * 0.24;
        float lit = clamp(sunWrap * 0.62 + upShade * 0.34 + rimScatter + (puff - 0.48) * 0.32 + (detail - 0.5) * 0.14, 0.0, 1.0);
        vec3 col = lit < 0.50
          ? mix(uShadCol, uMidCol, lit / 0.50)
          : mix(uMidCol, uLitCol, (lit - 0.50) / 0.50);

        // Leve fuligem/poeira nas bordas recém-rasgadas pela HE
        col = mix(col, vec3(0.36, 0.33, 0.29), clamp(blastRim * 0.55, 0.0, 0.55));

        float alpha = clamp(edgeMask * nearFade * uOpacity * blastCut, 0.0, 0.992);
        if (alpha < 0.03) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide
  });
}

// Shader procedural para a poça de combustão da Molotov no chão (bordas irregulares + brasa + veias de fogo)
function createMolotovGroundMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime:   { value: 0 },
      uSeed:   { value: 0 },
      uSpread: { value: 1 },
      uFade:   { value: 1 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uSpread;
      uniform float uFade;
      varying vec2 vUv;

      float hash2(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm2(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 3; i++) {
          v += a * noise2(p);
          p = p * 2.15 + vec2(1.7, 2.3);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float dist = length(p);
        float ang = atan(p.y, p.x);
        // Contorno orgânico irregular (líquido incendiário espalhado, nunca um círculo perfeito!)
        float edgeNoise = fbm2(vec2(cos(ang) * 1.8 + uSeed, sin(ang) * 1.8 - uSeed * 0.7)) * 0.34;
        float maxR = clamp(uSpread, 0.12, 1.0) * (0.64 + edgeNoise);
        float mask = 1.0 - smoothstep(maxR - 0.22, maxR + 0.04, dist);
        if (mask < 0.02) discard;

        float fireN = fbm2(p * 3.6 + vec2(uSeed * 1.3, -uTime * 1.65));
        float emberN = fbm2(p * 6.2 - vec2(uTime * 0.7, uSeed * 0.8));
        float heat = clamp(mask * (0.58 + fireN * 0.72) + emberN * 0.18 - dist * 0.25, 0.0, 1.0);

        vec3 soot = vec3(0.11, 0.04, 0.02);
        vec3 deepRed = vec3(0.78, 0.14, 0.02);
        vec3 brightOrange = vec3(1.00, 0.48, 0.05);
        vec3 hotYellow = vec3(1.00, 0.90, 0.46);

        vec3 col = mix(soot, deepRed, smoothstep(0.15, 0.45, heat));
        col = mix(col, brightOrange, smoothstep(0.42, 0.74, heat));
        col = mix(col, hotYellow, smoothstep(0.74, 0.96, heat));

        float alpha = clamp(mask * (0.72 + fireN * 0.28) * uFade, 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
}

// Shader procedural para labaredas 3D reais da Molotov (línguas de fogo subindo + flicker natural)
function createMolotovFlameMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: 0 },
      uFade: { value: 1 }
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // Oscilação orgânica no topo das labaredas pelo vento/calor
        float sway = sin(uTime * 8.5 + uSeed * 2.1 + uv.y * 4.0) * 0.11 * uv.y;
        pos.x += sway;
        pos.z += cos(uTime * 7.2 + uSeed * 1.7 + uv.y * 3.5) * 0.09 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uFade;
      varying vec2 vUv;

      float hash2(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm2(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 3; i++) {
          v += a * noise2(p);
          p = p * 2.1 + vec2(0.4, -0.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float x = (vUv.x - 0.5) * 2.0;
        float y = vUv.y;
        // Afinamento natural da chama para cima
        float widthAtY = mix(0.82, 0.08, pow(y, 0.85));
        float n1 = fbm2(vec2(vUv.x * 3.4 + uSeed, y * 2.8 - uTime * 3.6));
        float n2 = noise2(vec2(vUv.x * 7.0 - uSeed, y * 5.2 - uTime * 5.4));
        float tongue = abs(x + (n1 - 0.5) * 0.65 * (0.35 + y)) / max(0.04, widthAtY);
        float shape = (1.0 - smoothstep(0.35, 1.05, tongue)) * (1.0 - smoothstep(0.55, 0.98, y + (n1 - 0.45) * 0.45));
        shape *= smoothstep(0.0, 0.14, y);
        float intensity = clamp(shape * (0.68 + n1 * 0.45 + n2 * 0.22), 0.0, 1.0);
        if (intensity < 0.06) discard;

        vec3 tipRed = vec3(0.92, 0.16, 0.02);
        vec3 midOrange = vec3(1.00, 0.50, 0.05);
        vec3 coreYellow = vec3(1.00, 0.95, 0.68);

        vec3 col = mix(tipRed, midOrange, smoothstep(0.18, 0.58, intensity));
        col = mix(col, coreYellow, smoothstep(0.62, 0.94, intensity * (1.15 - y * 0.55)));

        float alpha = clamp(intensity * 0.92 * uFade, 0.0, 0.94);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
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

  const flameTex = makeRadialCanvasTex(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s * 0.5, s * 0.68, 4, s * 0.5, s * 0.52, s * 0.46);
    g.addColorStop(0.0, "rgba(255, 250, 215, 0.96)");
    g.addColorStop(0.28, "rgba(253, 186, 56, 0.85)");
    g.addColorStop(0.62, "rgba(234, 88, 12, 0.50)");
    g.addColorStop(1.0, "rgba(185, 28, 28, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(s * 0.5, s * 0.54, s * 0.38, s * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  const emberTex = makeRadialCanvasTex(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, 6, s * 0.5, s * 0.5, s * 0.48);
    g.addColorStop(0.0, "rgba(251, 146, 60, 0.82)");
    g.addColorStop(0.45, "rgba(234, 88, 12, 0.54)");
    g.addColorStop(0.82, "rgba(124, 45, 18, 0.22)");
    g.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });

  const flashTex = makeRadialCanvasTex(128, (ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 2, c, c, c * 0.92);
    g.addColorStop(0.0, "rgba(255, 255, 245, 1)");
    g.addColorStop(0.22, "rgba(254, 240, 138, 0.90)");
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
      ctx.ellipse(0, 0, c * 0.80, 3.0, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  const shadowTex = makeRadialCanvasTex(64, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    g.addColorStop(0.0, "rgba(0, 0, 0, 0.48)");
    g.addColorStop(0.55, "rgba(0, 0, 0, 0.22)");
    g.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });

  const blastSmokeTex = makeRadialCanvasTex(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, 4, s * 0.5, s * 0.5, s * 0.48);
    g.addColorStop(0.0, "rgba(42, 38, 35, 0.94)");
    g.addColorStop(0.45, "rgba(68, 62, 56, 0.72)");
    g.addColorStop(0.80, "rgba(96, 90, 84, 0.28)");
    g.addColorStop(1.0, "rgba(96, 90, 84, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });

    // Geometria de plano cruzado em X (pivô na base y=0) para labaredas 3D da Molotov
    const p1 = new THREE.PlaneGeometry(1, 1);
    p1.translate(0, 0.5, 0);
    const p2 = new THREE.PlaneGeometry(1, 1);
    p2.rotateY(Math.PI / 2);
    p2.translate(0, 0.5, 0);

    SHARED_FX = {
      flameTex,
      emberTex,
      flashTex,
      shadowTex,
      blastSmokeTex,
      flamePlaneA: p1,
      flamePlaneB: p2,
    // Materiais Skinned Silhouette (Stencil GPU -> ZERO vazamento sobre o corpo visível!)
    visOutlineCtMat: createSkinnedSilhouetteMat({ colorHex: 0xd6ecff, opacity: 0.34, side: THREE.BackSide, depthFunc: THREE.LessEqualDepth, expand: 0.013, stencilNotEqual: true }),
    visOutlineTMat:  createSkinnedSilhouetteMat({ colorHex: 0xffe8a3, opacity: 0.34, side: THREE.BackSide, depthFunc: THREE.LessEqualDepth, expand: 0.013, stencilNotEqual: true }),
    xrayFillCtMat:   createSkinnedSilhouetteMat({ colorHex: 0x2563eb, opacity: 0.62, side: THREE.FrontSide, depthFunc: THREE.GreaterDepth, expand: 0.0, stencilNotEqual: true }),
    xrayFillTMat:    createSkinnedSilhouetteMat({ colorHex: 0xd97706, opacity: 0.62, side: THREE.FrontSide, depthFunc: THREE.GreaterDepth, expand: 0.0, stencilNotEqual: true }),
    xrayRimCtMat:    createSkinnedSilhouetteMat({ colorHex: 0xbae6fd, opacity: 0.92, side: THREE.BackSide, depthFunc: THREE.GreaterDepth, expand: 0.022, stencilNotEqual: true }),
    xrayRimTMat:     createSkinnedSilhouetteMat({ colorHex: 0xfef08a, opacity: 0.92, side: THREE.BackSide, depthFunc: THREE.GreaterDepth, expand: 0.022, stencilNotEqual: true }),
    unitCylinder: new THREE.CylinderGeometry(1, 1, 1, 6, 1, true),
    unitPlane: new THREE.PlaneGeometry(1, 1),
    unitSphere: new THREE.SphereGeometry(1, 12, 10),
    smokeSphere: new THREE.SphereGeometry(1, 18, 14),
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
  grad.addColorStop(0.45, `#${hor.getHexString()}`);
  grad.addColorStop(0.55, `#${hor.getHexString()}`);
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
      new THREE.SphereGeometry(3.5, 10, 8),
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

// ============================================================================
// VIEWMODEL 1ª PESSOA OFICIAL DO CS2 (fp_ct.glb / fp_t.glb com AnimationMixer!)
// ============================================================================
function buildOfficialFirstPersonRig() {
  const fx = getSharedFxAssets();
  const pivot = new THREE.Group();
  const swayGroup = new THREE.Group();
  pivot.add(swayGroup);

  // Slot onde entra o esqueleto oficial fp_ct.glb / fp_t.glb (luvas + braços animados CS2)
  const fpRigContainer = new THREE.Group();
  swayGroup.add(fpRigContainer);

  // Fallback instantâneo (só enquanto fp_ct.glb baixa nos primeiros ~200ms)
  const fallbackAnchor = new THREE.Group();
  fallbackAnchor.position.set(0.11, -0.15, -0.37);
  swayGroup.add(fallbackAnchor);

  const muzzleMat = new THREE.SpriteMaterial({
    map: fx.flashTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const muzzle = new THREE.Sprite(muzzleMat);
  muzzle.position.set(0.14, -0.10, -0.68);
  muzzle.scale.set(0.28, 0.28, 1);
  swayGroup.add(muzzle);

  return {
    pivot,
    swayGroup,
    fpRigContainer,
    fallbackAnchor,
    muzzle,
    muzzleMat,
    rigsBySide: new Map(), // side -> { root, mixer, actions, wpnBone, weaponSlot, curActionName }
    activeSide: "",
    activeWeaponKey: "",
    activeFpSet: "",
    lastEquipTick: -1,
    lastFireTick: -1,
    lastReloadTick: -1,
    oneshotUntil: 0,
    bobPhase: 0,
    recoil: 0,
    swayX: 0,
    swayY: 0,
    lastYaw: 0,
    lastPitch: 0
  };
}

const IDLE1_FP_SETS = new Set(["karambit", "butterfly", "m9", "bayonet", "skeleton", "talon", "css", "tactical", "flip", "g3sg1", "m249"]);
const GRENADE_FP_SETS = new Set(["grenade", "smoke", "flashbang", "hegrenade", "molotov", "incendiary"]);

function resolveFpAnimName(fpSet, actionType, side) {
  if (fpSet === "knife") {
    const suf = side === "T" ? "default_t" : "knife";
    if (actionType === "draw") return `draw_${suf}`;
    return `idle_${suf}`;
  }
  if (GRENADE_FP_SETS.has(fpSet)) {
    if (actionType === "draw") return `draw_${fpSet}`;
    if (actionType === "shoot") return `throw_overhand_${fpSet}`;
    return `idle_${fpSet}`;
  }
  if (fpSet === "c4") {
    if (actionType === "draw") return "draw_c4";
    if (actionType === "plant") return "plant_c4";
    return "idle_c4";
  }
  if (fpSet === "pistol") {
    if (actionType === "draw") return "draw_silenced_pistol";
    if (actionType === "shoot") return "shoot1_pistol";
    if (actionType === "reload") return "reload_pistol";
    return "idle_pistol";
  }
  if (fpSet === "elite") {
    if (actionType === "draw") return "draw_elite";
    if (actionType === "shoot") return "shoot_right1_elite";
    if (actionType === "reload") return "reload_elite";
    return "idle_elite";
  }
  if (actionType === "shoot") return `shoot1_${fpSet}`;
  if (actionType === "reload") return `reload_${fpSet}`;
  if (actionType === "draw") return `draw_${fpSet}`;
  return IDLE1_FP_SETS.has(fpSet) ? `idle1_${fpSet}` : `idle_${fpSet}`;
}

function createOperatorBundle(side) {
  const fx = getSharedFxAssets();
  const isCt = side === "CT";
  const accentColor = isCt ? 0x3b82f6 : 0xf59e0b;
  const xrayColor = isCt ? 0x38bdf8 : 0xfbbf24;

  const group = new THREE.Group();
  group.rotation.order = "YXZ";

  // Fallback discreto só nos primeiros ~150ms antes de ct.glb/t.glb carregar
  const fallbackRoot = new THREE.Group();
  const uMat = new THREE.MeshStandardMaterial({ color: isCt ? 0x2c3f58 : 0x5c4c3a, roughness: 0.82, metalness: 0.06 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.72, 6, 10), uMat);
  torso.position.y = 0.92;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), uMat);
  head.position.y = 1.58;
  fallbackRoot.add(torso, head);
  group.add(fallbackRoot);

  // Sombra de contato macia nos pés (zero custo de shadowMap!)
  const contactShadow = new THREE.Mesh(
    fx.unitPlane,
    new THREE.MeshBasicMaterial({ map: fx.shadowTex, transparent: true, depthWrite: false })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.scale.set(0.95, 0.95, 1);
  contactShadow.position.y = 0.025;
  group.add(contactShadow);

  // Linha de visão tática (só em Câmera Livre / Órbita)
  const sightlineMat = new THREE.MeshBasicMaterial({
    color: xrayColor,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const sightline = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.020, 5.8, 6, 1, true), sightlineMat);
  sightline.rotation.z = -Math.PI / 2;
  sightline.position.set(3.1, 1.48, 0);
  sightline.visible = false;
  group.add(sightline);

  // Grupo X-Ray (será preenchido com a silhueta SkinnedMesh real do SAS/Phoenix controlada por Stencil!)
  const xrayGroup = new THREE.Group();
  group.add(xrayGroup);
  const visOutlineGroup = new THREE.Group();
  group.add(visOutlineGroup);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.26, 0.32, 24),
    new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  return {
    group,
    bodyRoot: fallbackRoot,
    customAgentSlot: null,
    mixer: null,
    actions: new Map(),
    activeAnimName: "",
    wpnBone: null,
    spineBone: null,
    weaponHolder: null,
    current3DWeaponKey: "",
    xrayGroup,
    visOutlineGroup,
    contactShadow,
    ring,
    sightline,
    lastFloorY: 0,
    lastWorldX: null,
    lastWorldZ: null,
    velX: 0,
    velZ: 0,
    lastSpeed: 0,
    lastHammerSpeed: 0,
    stepAccum: 0,
    stepToggle: false,
    smoothedYaw: 0,
    smoothedPitch: 0,
    hasInitAngles: false,
    side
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
    this.getPlayerPhoto = typeof options.getPlayerPhoto === "function" ? options.getPlayerPhoto : () => "";

    this.viewMode = "3d"; // "3d" | "multi"
    this.camMode = "director"; // "director" | "pov" | "free" | "orbit"
    this.multiLayout = "2x2";
    this.quality = "high";
    this.focusedPlayerKey = "";
    this.multiSlots = ["auto", "auto", "auto", "auto"];
    this.resolvedMultiKeys = ["", "", "", ""];

    this.xray = true;
    this.showNames = true;
    this.showSightlines = true;
    this.showViewmodel = true;
    this.showKeys = true;
    this.soundEnabled = true;
    this.currentFov = BASE_FOV;
    this.disposed = false;
    this.mapLoaded = false;
    this.mapBounds = new THREE.Box3(new THREE.Vector3(-40, -2, -40), new THREE.Vector3(40, 15, 40));
    this.floorMeshes = [];
    this.floorCache = new Map();
    this.raycaster = new THREE.Raycaster();
    this.downDir = new THREE.Vector3(0, -1, 0);

    // Áudio espacial + controle de ticks já tocados
    this.sound = new SpatialSoundEngine();
    this.lastAudioTick = -1;
    this.lastAudioRound = -1;
    this.lastC4BeepSec = -1;

    // Medidor de FPS em tempo real
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this.measuredFps = 60;

    // Auto-Diretor
    this.directorLockUntil = -1;
    this.directorLastRoundNum = -1;
    this.directorReason = "";

    // Feedback 1ª pessoa
    this.lastPovHp = null;
    this.lastPovKey = "";
    this.lastPovScoped = false;
    this.damageFlashAlpha = 0;
    this.lastKillToastTick = -1;

    // Câmera livre / órbita
    this.freeCam = { pos: new THREE.Vector3(0, 26, 26), yaw: 0, pitch: -0.68, moveSpeed: 18 };
    this.orbit = { yaw: 0.7, pitch: 0.52, dist: 5.5 };
    this.keys = new Set();
    this.dragging = false;
    this.lastPointer = { x: 0, y: 0 };

    // Entidades e POOLS pré-alocados (ZERO alocação no loop render() -> 60 FPS cravados!)
    this.playerPool = new Map();
    this.hudTagPool = new Map();
    this.smokePool = [];
    this.firePool = [];
    this.tracerPool = [];
    this.muzzlePool = [];
    this.flashPopPool = [];
    this.heBurstPool = [];
    this.nadeOrbPool = [];
    this.nadeTrailPool = [];
    this.activeHeBlasts = [];
    this.dropSlotMap = new Map(); // dropKey -> { group, weaponKey }
    this.dropGroup = new THREE.Group();
    this.bombGroup = null;

    // Vetores e estado temporário pré-alocados (ZERO GC por frame -> fluidez constante!)
    this._tmpUp = new THREE.Vector3(0, 1, 0);
    this._tmpDir = new THREE.Vector3();
    this._tmpMid = new THREE.Vector3();
    this._tmpStart = new THREE.Vector3();
    this._tmpEnd = new THREE.Vector3();
    this._tmpProj = new THREE.Vector3();
    this._tmpChest = new THREE.Vector3();
    this._lastFovApplied = -1;
    this._lastAspectApplied = -1;
    this._lastMinimapAt = 0;

    this.lastState = null;
    this.lastRound = null;
    this.radarImg = null;
    this.radarReady = false;
    this.lastMultiHudSig = "";
    this.lastPovHudSig = "";
    this.envRT = null;

    this._initDOM();
    this._initThree();
    this._initFxPools();
    this._initFallbackArena();
    this._bindEvents();
    this._loadRealMap();
    this._loadOfficialAgentsAndFP();
  }

  _initDOM() {
    this.root = document.createElement("div");
    this.root.className = "dt3d-root";
    this.root.innerHTML = `
      <canvas class="dt3d-canvas" data-dt3d-canvas></canvas>
      <div class="dt3d-hud-tags" data-dt3d-tags aria-hidden="true"></div>
      <div class="dt3d-status" data-dt3d-status hidden>
        <i class="dt3d-spinner"></i>
        <span data-dt3d-status-text>Carregando geometria 3D...</span>
      </div>
      <div class="dt3d-pov-overlay" data-dt3d-pov hidden>
        <div class="dt3d-fx-damage" data-dt3d-fx-damage></div>
        <div class="dt3d-fx-flash" data-dt3d-fx-flash></div>
        <div class="dt3d-fx-smoke" data-dt3d-fx-smoke></div>
        <div class="dt3d-scope-overlay" data-dt3d-scope hidden aria-hidden="true">
          <i class="sc-h"></i><i class="sc-v"></i><i class="sc-ring"></i><i class="sc-dot"></i>
        </div>
        <div class="dt3d-crosshair" data-dt3d-crosshair aria-hidden="true">
          <i class="ch-t"></i><i class="ch-b"></i><i class="ch-l"></i><i class="ch-r"></i>
        </div>
        <div class="dt3d-speed-pill" data-dt3d-speed hidden>
          <strong data-dt3d-speed-val>0</strong><span>u/s</span>
          <em data-dt3d-speed-state>Parado</em>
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
      <div class="dt3d-free-hint" data-dt3d-free-hint hidden>
        Arraste para girar · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> voar · <kbd>Q</kbd>/<kbd>E</kbd> altura · Duplo clique reseta · <kbd>1</kbd>–<kbd>0</kbd> POV
      </div>
      <div class="dt3d-multi-grid layout-2x2" data-dt3d-multi hidden></div>
    `;
    this.container.appendChild(this.root);

    this.canvas = this.root.querySelector("[data-dt3d-canvas]");
    this.tagsContainer = this.root.querySelector("[data-dt3d-tags]");
    this.statusEl = this.root.querySelector("[data-dt3d-status]");
    this.statusTextEl = this.root.querySelector("[data-dt3d-status-text]");
    this.povOverlayEl = this.root.querySelector("[data-dt3d-pov]");
    this.povCardEl = this.root.querySelector("[data-dt3d-pov-card]");
    this.crosshairEl = this.root.querySelector("[data-dt3d-crosshair]");
    this.scopeEl = this.root.querySelector("[data-dt3d-scope]");
    this.speedEl = this.root.querySelector("[data-dt3d-speed]");
    this.speedValEl = this.root.querySelector("[data-dt3d-speed-val]");
    this.speedStateEl = this.root.querySelector("[data-dt3d-speed-state]");
    this.keysHudEl = this.root.querySelector("[data-dt3d-keys]");
    this.keyBitEls = new Map();
    this.keysHudEl?.querySelectorAll("[data-key-bit]").forEach((el) => {
      this.keyBitEls.set(Number(el.dataset.keyBit), el);
    });
    this.fxDamageEl = this.root.querySelector("[data-dt3d-fx-damage]");
    this.fxFlashEl = this.root.querySelector("[data-dt3d-fx-flash]");
    this.fxSmokeEl = this.root.querySelector("[data-dt3d-fx-smoke]");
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
      stencil: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // AgX preserva o ocre dourado do deserto e o azul do céu sem lavar para branco (idêntico ao CS2!)
    this.renderer.toneMapping = THREE.AgXToneMapping !== undefined ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // CHAVE DOS 60 FPS: a sombra solar 4K do mapa é estática — calculada UMA vez ao carregar o mapa (0.00ms/frame)!
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.autoClear = false;

    const atmo = MAP_ATMOSPHERE[this.mapName] || MAP_ATMOSPHERE.default;
    this.atmo = atmo;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(atmo.skyTop);
    this.scene.fog = new THREE.FogExp2(atmo.fog, atmo.fogDensity);

    this.envRT = buildProceduralEnvMap(this.renderer, atmo);
    if (this.envRT?.texture) this.scene.environment = this.envRT.texture;

    this.skyDome = createSkyDome(atmo.skyTop, atmo.skyHorizon);
    this.scene.add(this.skyDome);

    this.scene.add(new THREE.AmbientLight(0xfff6ea, 0.02));
    this.scene.add(new THREE.HemisphereLight(atmo.hemiSky, atmo.hemiGround, atmo.hemiInt));

    const sun = new THREE.DirectionalLight(atmo.sunColor, atmo.sunInt);
    sun.position.set(...atmo.sunPos);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 260;
    sun.shadow.camera.left = -65;
    sun.shadow.camera.right = 65;
    sun.shadow.camera.top = 65;
    sun.shadow.camera.bottom = -65;
    sun.shadow.bias = -0.00038;
    sun.shadow.normalBias = 0.032;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sunLight = sun;

    const fill = new THREE.DirectionalLight(atmo.fillColor, atmo.fillInt);
    fill.position.set(-atmo.sunPos[0] * 0.8, 36, -atmo.sunPos[2] * 0.8);
    this.scene.add(fill);

    this.mainCamera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.08, 650);
    this.slotCameras = [0, 1, 2, 3].map(() => new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.08, 520));

    // Cena dedicada do Viewmodel 1ª Pessoa (luvas/braços oficiais + armas reais CS2!)
    this.vmScene = new THREE.Scene();
    if (this.envRT?.texture) this.vmScene.environment = this.envRT.texture;
    this.vmCamera = new THREE.PerspectiveCamera(62, 16 / 9, 0.015, 10);
    const vmKey = new THREE.DirectionalLight(atmo.sunColor, 1.95);
    vmKey.position.set(1.4, 2.4, 1.2);
    const vmHemi = new THREE.HemisphereLight(atmo.hemiSky, atmo.hemiGround, 0.92);
    const vmRim = new THREE.DirectionalLight(0x93c5fd, 0.45);
    vmRim.position.set(-1.8, 1.0, -1.2);
    this.vmScene.add(vmKey, vmHemi, vmRim);
    this.fpViewmodel = buildOfficialFirstPersonRig();
    this.vmScene.add(this.fpViewmodel.pivot);

    this.mapRoot = new THREE.Group();
    this.scene.add(this.mapRoot);
    this.scene.add(this.dropGroup);

    // C4 3D oficial do CS2 (c4.glb deitada no chão + LED pulsante com glow aditivo sem PointLight!)
    const fxC4 = getSharedFxAssets();
    const bomb = new THREE.Group();
    const c4ModelSlot = new THREE.Group();
    c4ModelSlot.position.y = 0.05;
    c4ModelSlot.rotation.set(0, 0.4, 0);
    const fallbackBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.10, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.45 })
    );
    c4ModelSlot.add(fallbackBox);
    loadWeapon3DModel("c4").then((entry) => {
      if (this.disposed || !entry) return;
      c4ModelSlot.clear();
      const c4Mesh = entry.centered.clone(true);
      c4Mesh.scale.setScalar(1.22);
      c4ModelSlot.add(c4Mesh);
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), new THREE.MeshBasicMaterial({ color: 0xff2b2b }));
    led.position.set(0.02, 0.14, 0.02);
    const ledGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: fxC4.flashTex, color: 0xff3b30, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ledGlow.position.set(0.02, 0.16, 0.02);
    ledGlow.scale.set(0.42, 0.42, 1);
    const pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.42, 24),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.65, depthTest: false })
    );
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.position.y = 0.04;
    bomb.add(c4ModelSlot, led, ledGlow, pulseRing);
    bomb.visible = false;
    bomb.userData = { led, ledGlow, pulseRing };
    this.bombGroup = bomb;
    this.scene.add(bomb);

    this.resize();
  }

  // PRÉ-ALOCA TODOS OS EFEITOS (ZERO alocação/compilação de shader no loop 60 FPS!)
  _initFxPools() {
    const fx = getSharedFxAssets();
    const sp = this.atmo?.sunPos || [48, 60, 32];
    const mapSunDir = new THREE.Vector3(sp[0], sp[1], sp[2]).normalize();

    // 1) Pool de 6 Smokes volumétricas (14 lóbulos cada + suporte a 2 cortes de HE simultâneos)
    for (let s = 0; s < 6; s += 1) {
      const grp = new THREE.Group();
      grp.visible = false;
      const lobes = [];
      for (let i = 0; i < SMOKE_LOBE_OFFSETS.length; i += 1) {
        const mat = createVolumetricSmokeMaterial(0xebeef2);
        mat.uniforms.uSunDir.value.copy(mapSunDir);
        const mesh = new THREE.Mesh(fx.smokeSphere, mat);
        mesh.renderOrder = 10 + i;
        grp.add(mesh);
        lobes.push({ mesh, mat, lf: SMOKE_LOBE_OFFSETS[i] });
      }
      this.scene.add(grp);
      this.smokePool.push({ grp, lobes, pos: new THREE.Vector3() });
    }

    // 2) Pool de 6 Molotovs / Incendiárias (poça orgânica GLSL + 12 labaredas 3D em X + fumaça quente — ZERO PointLight!)
    for (let f = 0; f < 6; f += 1) {
      const grp = new THREE.Group();
      grp.visible = false;

      const groundMat = createMolotovGroundMaterial();
      const groundMesh = new THREE.Mesh(fx.unitPlane, groundMat);
      groundMesh.rotation.x = -Math.PI / 2;
      groundMesh.position.y = 0.055;
      groundMesh.scale.set(5.8, 5.8, 1);
      groundMesh.renderOrder = 7;
      grp.add(groundMesh);

      const flames = [];
      for (const fl of FLAME_OFFSETS) {
        const fmat = createMolotovFlameMaterial();
        const holder = new THREE.Group();
        holder.position.set(fl.x, 0.04, fl.z);
        holder.rotation.y = fl.rot;
        const mA = new THREE.Mesh(fx.flamePlaneA, fmat);
        const mB = new THREE.Mesh(fx.flamePlaneB, fmat);
        mA.renderOrder = 9;
        mB.renderOrder = 9;
        holder.add(mA, mB);
        grp.add(holder);
        flames.push({ holder, fmat, fl });
      }

      const smokeWisps = [];
      for (const sw of FIRE_SMOKE_OFFSETS) {
        const smat = new THREE.SpriteMaterial({ map: fx.blastSmokeTex, color: 0x26221e, transparent: true, opacity: 0.32, depthWrite: false });
        const spMesh = new THREE.Sprite(smat);
        spMesh.renderOrder = 8;
        grp.add(spMesh);
        smokeWisps.push({ sp: spMesh, smat, sw });
      }

      this.scene.add(grp);
      this.firePool.push({ grp, groundMat, groundMesh, flames, smokeWisps });
    }

    // 3) Pool de 24 traçantes de tiros
    for (let i = 0; i < 24; i += 1) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
      const mesh = new THREE.Mesh(fx.unitCylinder, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.tracerPool.push({ mesh, mat });
    }

    // 4) Pool de 12 muzzle flashes em 3ª pessoa
    for (let i = 0; i < 12; i += 1) {
      const mat = new THREE.SpriteMaterial({ map: fx.flashTex, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      this.scene.add(sp);
      this.muzzlePool.push({ sp, mat });
    }

    // 5) Pool de 4 flash pops + 4 explosões 3D reais de HE (ZERO PointLight -> ZERO stutter/shader-recompile!)
    const heSmokeOffsets = [
      { vx: 0.0,  vy: 2.2, vz: 0.0,  s: 2.3 },
      { vx: 1.4,  vy: 1.9, vz: 0.8,  s: 1.9 },
      { vx: -1.3, vy: 2.1, vz: 0.9,  s: 1.85 },
      { vx: 0.8,  vy: 1.7, vz: -1.4, s: 1.95 },
      { vx: -1.1, vy: 1.8, vz: -1.1, s: 1.8 },
      { vx: 0.2,  vy: 3.1, vz: -0.3, s: 2.0 }
    ];
    for (let i = 0; i < 4; i += 1) {
      const fMat = new THREE.SpriteMaterial({ map: fx.flashTex, color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
      const fSp = new THREE.Sprite(fMat);
      fSp.visible = false;
      fSp.renderOrder = 10;
      this.scene.add(fSp);
      this.flashPopPool.push({ sp: fSp, mat: fMat });

      const heGrp = new THREE.Group();
      heGrp.visible = false;

      // Clarão instantâneo no chão (substitui PointLight com 0.00ms de CPU e zero recompilação GLSL!)
      const gFlashMat = new THREE.MeshBasicMaterial({ map: fx.flashTex, color: 0xffa040, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const gFlash = new THREE.Mesh(fx.unitPlane, gFlashMat);
      gFlash.rotation.x = -Math.PI / 2;
      gFlash.position.y = 0.08;
      gFlash.renderOrder = 11;
      heGrp.add(gFlash);

      const fireMat = new THREE.SpriteMaterial({ map: fx.flameTex, color: 0xffb347, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
      const fireSp = new THREE.Sprite(fireMat);
      fireSp.renderOrder = 12;
      heGrp.add(fireSp);

      const coreMat = new THREE.SpriteMaterial({ map: fx.flashTex, color: 0xfff5d6, transparent: true, opacity: 1.0, depthWrite: false, blending: THREE.AdditiveBlending });
      const coreSp = new THREE.Sprite(coreMat);
      coreSp.renderOrder = 13;
      heGrp.add(coreSp);

      const puffs = heSmokeOffsets.map((cfg) => {
        const smMat = new THREE.SpriteMaterial({ map: fx.blastSmokeTex, color: 0x2f2b27, transparent: true, opacity: 0.82, depthWrite: false });
        const smSp = new THREE.Sprite(smMat);
        smSp.renderOrder = 11;
        heGrp.add(smSp);
        return { sp: smSp, mat: smMat, cfg };
      });

      const sparks = [];
      for (let k = 0; k < 10; k += 1) {
        const ang = (k / 10) * Math.PI * 2 + (k % 3) * 0.25;
        const spd = 2.8 + (k % 4) * 1.1;
        const spkMat = new THREE.MeshBasicMaterial({ color: k % 2 === 0 ? 0xfde047 : 0xf97316, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
        const spk = new THREE.Mesh(fx.unitSphere, spkMat);
        spk.scale.setScalar(0.055);
        heGrp.add(spk);
        sparks.push({ mesh: spk, mat: spkMat, vx: Math.cos(ang) * spd, vy: 2.6 + (k % 3) * 1.4, vz: Math.sin(ang) * spd });
      }

      this.scene.add(heGrp);
      this.heBurstPool.push({ grp: heGrp, gFlash, gFlashMat, fireSp, fireMat, coreSp, coreMat, puffs, sparks });
    }

    // 6) Pool de 10 granadas 3D voando + 10 rastros pré-alocados (ZERO new BufferGeometry/dispose por frame!)
    for (let i = 0; i < 10; i += 1) {
      const holder = new THREE.Group();
      holder.visible = false;
      const fallbackOrb = new THREE.Mesh(fx.unitSphere, new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
      fallbackOrb.scale.setScalar(0.08);
      holder.add(fallbackOrb);
      this.scene.add(holder);
      this.nadeOrbPool.push({ holder, fallbackOrb, loadedType: "", modelSlot: null });

      const maxPts = 24;
      const positions = new Float32Array(maxPts * 3);
      const tGeo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      tGeo.setAttribute("position", posAttr);
      tGeo.setDrawRange(0, 0);
      const tMat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.65, depthWrite: false });
      const tLine = new THREE.Line(tGeo, tMat);
      tLine.frustumCulled = false;
      tLine.visible = false;
      this.scene.add(tLine);
      this.nadeTrailPool.push({ line: tLine, geo: tGeo, posAttr, positions, mat: tMat, maxPts });
    }
  }

  setQuality(level = "high") {
    const q = ["high", "medium", "low"].includes(level) ? level : "high";
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    if (q === "high") {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = true;
      if (this.sunLight) {
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(4096, 4096);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      this.renderer.shadowMap.needsUpdate = true;
    } else if (q === "medium") {
      this.renderer.setPixelRatio(Math.min(dpr, 1.25));
      this.renderer.shadowMap.enabled = true;
      if (this.sunLight) {
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(2048, 2048);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      this.renderer.shadowMap.needsUpdate = true;
    } else {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      if (this.sunLight) this.sunLight.castShadow = false;
    }
    this.resize();
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = Boolean(enabled);
    this.sound.setEnabled(this.soundEnabled);
  }

  _initFallbackArena() {
    this.fallbackGroup = new THREE.Group();
    const meta = this.mapMeta || { posX: -2476, posY: 3239, scale: 4.4 };
    const sizeMeters = 1024 * (meta.scale || 4.8) * SCALE;
    const cx = ((meta.posY || 2400) - 512 * (meta.scale || 4.8)) * SCALE;
    const cz = ((meta.posX || -2400) + 512 * (meta.scale || 4.8)) * SCALE;

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(sizeMeters, sizeMeters),
      this.fallbackMat = new THREE.MeshBasicMaterial({ color: 0x1e293b, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
    );
    plane.rotation.x = -Math.PI / 2;
    plane.rotation.z = -Math.PI / 2;
    plane.position.set(cx, -0.05, cz);
    this.fallbackGroup.add(plane);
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

  async _loadOfficialAgentsAndFP() {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    const loadPack = async (urls, cacheMap, key, onReady) => {
      if (cacheMap.has(key)) { onReady(cacheMap.get(key)); return; }
      for (const url of urls) {
        if (this.disposed) return;
        try {
          const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
          if (this.disposed) return;
          gltf.scene.traverse((obj) => {
            if (obj.isLight) { obj.intensity = 0; obj.visible = false; }
            if (obj.isMesh) {
              obj.frustumCulled = false;
              obj.castShadow = false;
              obj.receiveShadow = true;
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m) => {
                if (!m) return;
                if (m.roughness !== undefined) m.roughness = Math.max(m.roughness, 0.62);
                if (m.metalness !== undefined) m.metalness = Math.min(m.metalness, 0.28);
                if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
              });
            }
          });
          const pack = { scene: gltf.scene, animations: gltf.animations || [] };
          cacheMap.set(key, pack);
          onReady(pack);
          return;
        } catch {
          // tenta fallback
        }
      }
    };

    // Carrega os 4 modelos oficiais animados em paralelo!
    await Promise.all([
      loadPack(["./assets/agents-3d/ct.glb?v=5", "/api/agents-3d/ct.glb"], AGENT_CACHE, "CT", () => {
        for (const bundle of this.playerPool.values()) {
          if (bundle.side === "CT") this._attachCustomAgent(bundle, "CT");
        }
      }),
      loadPack(["./assets/agents-3d/t.glb?v=5", "/api/agents-3d/t.glb"], AGENT_CACHE, "T", () => {
        for (const bundle of this.playerPool.values()) {
          if (bundle.side === "T") this._attachCustomAgent(bundle, "T");
        }
      }),
      loadPack(["./assets/agents-3d/fp_ct.glb?v=6", "/api/agents-3d/fp_ct.glb"], FP_AGENT_CACHE, "CT", () => {
        this._attachFpRigSide("CT");
      }),
      loadPack(["./assets/agents-3d/fp_t.glb?v=6", "/api/agents-3d/fp_t.glb"], FP_AGENT_CACHE, "T", () => {
        this._attachFpRigSide("T");
      })
    ]);
  }

  _attachFpRigSide(side) {
    const pack = FP_AGENT_CACHE.get(side);
    const vm = this.fpViewmodel;
    if (!pack || !vm || vm.rigsBySide.has(side)) return;
    const fx = getSharedFxAssets();

    const clone = SkeletonUtils.clone(pack.scene);
    // No CS2 viewmodel, o personagem olha em +Z na altura dos olhos (0, 0, 0 após root_motion).
    // Girando Math.PI em Y, o osso wpn fica exatamente em (+0.07, -0.06, -0.44) na frente da câmera!
    clone.rotation.y = Math.PI;
    clone.position.set(0.02, -0.02, 0.04);
    clone.visible = false;

    const mixer = new THREE.AnimationMixer(clone);
    const actions = new Map();
    for (const clip of pack.animations) {
      actions.set(clip.name, mixer.clipAction(clip));
    }

    const wpnBone = clone.getObjectByName("wpn") || clone.getObjectByName("hand_R");
    // wpnOffsetSlot sincroniza com `<weaponNode> > weapon > weapon_offset` animado pelo CS2 (corrige Butterfly, Classic, Karambit, etc.!)
    const wpnOffsetSlot = new THREE.Group();
    const weaponSlot = new THREE.Group();
    // Desfaz a conversão dupla Z-up -> Y-up entre o osso wpn (Source 2) e o .glb da arma (glTF Y-up)!
    weaponSlot.quaternion.set(0.5, 0.5, 0.5, 0.5);
    wpnOffsetSlot.add(weaponSlot);
    if (wpnBone) wpnBone.add(wpnOffsetSlot);

    // Mapeia todos os nós `<arma>__weapon_offset` únicos animados em fp_ct/fp_t (Butterfly, Karambit, M9, Classic, etc.)
    const weaponOffsetNodes = new Map();
    for (const child of clone.children) {
      const offNode = child.getObjectByName(`${child.name}__weapon_offset`) || child.getObjectByName("weapon_offset");
      if (offNode) weaponOffsetNodes.set(child.name, offNode);
    }

    // Slots oficiais da Valve com nomes únicos para Molotov em 2 mãos (`molotov__bottle` na direita + `molotov__lighter` na esquerda)!
    const molotovBottleNode = clone.getObjectByName("molotov__bottle") || clone.getObjectByName("molotov__weapon_hand_r");
    const molotovLighterNode = clone.getObjectByName("molotov__lighter") || clone.getObjectByName("molotov__weapon_hand_l");
    const molotovRSlot = new THREE.Group();
    molotovRSlot.quaternion.set(0.5, 0.5, 0.5, 0.5);
    molotovRSlot.visible = false;
    if (molotovBottleNode) molotovBottleNode.add(molotovRSlot);

    const molotovLSlot = new THREE.Group();
    molotovLSlot.quaternion.set(0.5, 0.5, 0.5, 0.5);
    molotovLSlot.visible = false;
    if (molotovLighterNode) molotovLighterNode.add(molotovLSlot);

    // Chamas vivas da Molotov: no Zippo (coordenada oficial `lighter_flame`: [0, 0.046, -0.003] imune ao scale=0 do mixer!)
    // e no pavio da garrafa verde (coordenada oficial `molotov_rag_jiggle`: [0, 0.204, 0])!
    const lighterFlame = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: fx.flameTex, color: 0xffb347, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    lighterFlame.scale.set(0.048, 0.078, 1);
    lighterFlame.position.set(0, 0.048, -0.003);
    lighterFlame.visible = false;
    molotovLSlot.add(lighterFlame);

    const ragFlame = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: fx.flameTex, color: 0xff9f38, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ragFlame.scale.set(0.082, 0.122, 1);
    ragFlame.position.set(0, 0.204, 0);
    ragFlame.visible = false;
    molotovRSlot.add(ragFlame);

    // Slots oficiais da Valve com nomes únicos para Dual Berettas (`elite__weapon_hand_r` + `elite__weapon_hand_l`)!
    const eliteHandR = clone.getObjectByName("elite__weapon_hand_r");
    const eliteHandL = clone.getObjectByName("elite__weapon_hand_l");
    const eliteRSlot = new THREE.Group();
    eliteRSlot.quaternion.set(0.5, 0.5, 0.5, 0.5);
    eliteRSlot.visible = false;
    if (eliteHandR) eliteHandR.add(eliteRSlot);
    const eliteLSlot = new THREE.Group();
    eliteLSlot.quaternion.set(0.5, 0.5, 0.5, 0.5);
    eliteLSlot.visible = false;
    if (eliteHandL) eliteHandL.add(eliteLSlot);

    vm.fpRigContainer.add(clone);
    vm.rigsBySide.set(side, {
      root: clone,
      mixer,
      actions,
      wpnBone,
      wpnOffsetSlot,
      weaponSlot,
      weaponOffsetNodes,
      molotovRSlot,
      molotovLSlot,
      lighterFlame,
      ragFlame,
      eliteRSlot,
      eliteLSlot,
      curActionName: "",
      attachedWeaponKey: ""
    });
  }

  _attachCustomAgent(bundle, side) {
    const pack = AGENT_CACHE.get(side);
    if (!pack || bundle.customAgentSlot) return;
    const fx = getSharedFxAssets();
    const isCt = side === "CT";

    const clone = SkeletonUtils.clone(pack.scene);
    clone.rotation.y = Math.PI / 2;
    bundle.bodyRoot.visible = false;
    bundle.group.add(clone);
    bundle.customAgentSlot = clone;

    // 1) Corpo real escreve Stencil = 1 (impede 100% qualquer vazamento de X-Ray sobre agentes visíveis!)
    // 2) Anexa overlays SkinnedMesh compartilhando o MESMO skeleton (0.00ms CPU extra!)
    const skinnedMeshes = [];
    clone.traverse((obj) => {
      if (obj.isSkinnedMesh) {
        obj.renderOrder = 5;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (!m) return;
          m.stencilWrite = true;
          m.stencilRef = 1;
          m.stencilFunc = THREE.AlwaysStencilFunc;
          m.stencilFail = THREE.KeepStencilOp;
          m.stencilZFail = THREE.KeepStencilOp;
          m.stencilZPass = THREE.ReplaceStencilOp;
        });
        if (/thirdperson_body/i.test(obj.name || "")) skinnedMeshes.push(obj);
      }
    });

    bundle.xrayGroup.clear();
    bundle.visOutlineGroup.clear();
    for (const srcMesh of skinnedMeshes) {
      // Contorno externo sutil quando visível (BackSide expandido + Stencil != 1 -> só na borda externa!)
      const visOut = new THREE.SkinnedMesh(srcMesh.geometry, isCt ? fx.visOutlineCtMat : fx.visOutlineTMat);
      visOut.bind(srcMesh.skeleton, srcMesh.bindMatrix);
      visOut.frustumCulled = false;
      visOut.renderOrder = 6;
      visOut.rotation.y = Math.PI / 2;
      bundle.visOutlineGroup.add(visOut);

      // X-Ray REAL de corpo inteiro através das paredes (Fill + Borda brilhante, Stencil != 1 -> ZERO mancha visível!)
      const xrRim = new THREE.SkinnedMesh(srcMesh.geometry, isCt ? fx.xrayRimCtMat : fx.xrayRimTMat);
      xrRim.bind(srcMesh.skeleton, srcMesh.bindMatrix);
      xrRim.frustumCulled = false;
      xrRim.renderOrder = 19;
      xrRim.rotation.y = Math.PI / 2;

      const xrFill = new THREE.SkinnedMesh(srcMesh.geometry, isCt ? fx.xrayFillCtMat : fx.xrayFillTMat);
      xrFill.bind(srcMesh.skeleton, srcMesh.bindMatrix);
      xrFill.frustumCulled = false;
      xrFill.renderOrder = 20;
      xrFill.rotation.y = Math.PI / 2;

      bundle.xrayGroup.add(xrRim, xrFill);
    }

    const mixer = new THREE.AnimationMixer(clone);
    const actions = new Map();
    for (const clip of pack.animations) {
      actions.set(clip.name, mixer.clipAction(clip));
    }
    bundle.mixer = mixer;
    bundle.actions = actions;
    bundle.wpnBone = clone.getObjectByName("wpn") || clone.getObjectByName("hand_R");
    bundle.spineBone = clone.getObjectByName("spine_2") || null;

    const weaponHolder = new THREE.Group();
    if (bundle.wpnBone) {
      weaponHolder.quaternion.set(0.5, 0.5, 0.5, 0.5);
      bundle.wpnBone.add(weaponHolder);
    } else {
      weaponHolder.position.set(0.14, 1.32, 0.24);
      clone.add(weaponHolder);
    }
    bundle.weaponHolder = weaponHolder;

    const idle = actions.get("idle_rifle") || actions.values().next().value;
    if (idle) {
      idle.play();
      bundle.activeAnimName = idle.getClip().name;
    }
  }

  _playAgentAnim(bundle, clipName, timeScale = 1.0) {
    if (!bundle.mixer || !bundle.actions.size) return;
    const nextAction = bundle.actions.get(clipName) || bundle.actions.get("idle_rifle");
    if (!nextAction) return;
    const resolvedName = nextAction.getClip().name;
    nextAction.timeScale = timeScale;
    if (bundle.activeAnimName === resolvedName) return;

    const prevAction = bundle.actions.get(bundle.activeAnimName);
    nextAction.reset();
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, 0.14, false);
    }
    bundle.activeAnimName = resolvedName;
  }

  _syncAgent3DWeapon(bundle, weaponName) {
    if (!bundle.weaponHolder) return;
    const wKey = resolveWeapon3DKey(weaponName, bundle.side);
    if (wKey === bundle.current3DWeaponKey) return;
    bundle.current3DWeaponKey = wKey;
    bundle.weaponHolder.clear();

    loadWeapon3DModel(wKey).then((entry) => {
      if (this.disposed || !entry || bundle.current3DWeaponKey !== wKey) return;
      bundle.weaponHolder.clear();
      const mesh = entry.raw.clone(true);
      const off = getWeaponGripOffset(wKey);
      mesh.position.set(off[0], off[1], off[2]);
      bundle.weaponHolder.add(mesh);
    });
  }

  _prepareMapSceneMaterials(rootScene) {
    const maxAniso = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    rootScene.traverse((obj) => {
      if (obj.isLight) {
        obj.intensity = 0;
        obj.visible = false;
        return;
      }
      if (!obj.isMesh) return;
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
      // CHAVE DOS 60 FPS: frustumCulled = true corta ~65% dos triângulos atrás da câmera!
      obj.frustumCulled = true;

      let isTransparent = false;
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          // Remove cards de matinho/erva de meio-fio que foram exportados OPAQUE (causam spikes bege no chão!)
          const mLow = String(m.name || "").toLowerCase();
          if (/(?:^|_)(weeds|zebra_grass|agave_plant|grass_card|foliage_card)/i.test(mLow) && !m.transparent && !(m.alphaTest > 0)) {
            obj.visible = false;
            return;
          }
          if (m.transparent && !m.map && (m.opacity === undefined || m.opacity >= 0.98)) {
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
            isTransparent = true;
            m.depthWrite = false;
            m.side = THREE.DoubleSide;
          } else {
            m.depthWrite = true;
            m.side = THREE.FrontSide;
          }
          if (m.emissive && (m.emissive.r > 0 || m.emissive.g > 0 || m.emissive.b > 0)) {
            m.emissiveIntensity = Math.min(m.emissiveIntensity ?? 1, 0.22);
          }
          if (m.roughness !== undefined) m.roughness = Math.max(m.roughness, 0.78);
          if (m.metalness !== undefined) m.metalness = Math.min(m.metalness, 0.14);
          if (m.envMapIntensity !== undefined) m.envMapIntensity = 0.15;
          if (m.normalMap) {
            m.normalScale = new THREE.Vector2(0.85, 0.85);
            m.normalMap.anisotropy = maxAniso;
          }
          if (m.map) {
            m.map.anisotropy = maxAniso;
            m.map.colorSpace = THREE.SRGBColorSpace;
          } else if (m.color) {
            const lum = m.color.r * 0.299 + m.color.g * 0.587 + m.color.b * 0.114;
            if (lum > 0.88 || lum < 0.04) {
              const tint = this.mapName.includes("dust") || this.mapName.includes("mirage") || this.mapName.includes("anubis")
                ? 0xc4b092 : this.mapName.includes("ancient") ? 0x7a8772 : 0x9aa3ae;
              m.color.setHex(tint);
            }
          }
        });
      }

      obj.castShadow = obj.visible && !isTransparent;
      obj.receiveShadow = obj.visible;
    });
  }

  async _loadRealMap() {
    const mapKey = this.mapName;
    if (!mapKey) return;

    if (MAP_CACHE.has(mapKey)) {
      this._attachLoadedMap(MAP_CACHE.get(mapKey).clone(true));
      return;
    }

    this._setStatus(`Carregando mapa 3D (${mapKey})...`, true);
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    let chunkUrls = null;
    for (const mUrl of [`./assets/maps-3d/${encodeURIComponent(mapKey)}.manifest.json?v=3`, `/api/maps-3d/${encodeURIComponent(mapKey)}.manifest.json`]) {
      try {
        const res = await fetch(mUrl);
        if (res.ok && (res.headers.get("content-type") || "").includes("json")) {
          const manifest = await res.json();
          if (Array.isArray(manifest?.chunks) && manifest.chunks.length) {
            const base = mUrl.startsWith("/api/") ? "/api/maps-3d/" : "./assets/maps-3d/";
            chunkUrls = manifest.chunks.map((c) => `${base}${encodeURIComponent(c)}?v=${manifest.version || 3}`);
            break;
          }
        }
      } catch { /* sem manifest */ }
    }

    if (chunkUrls && chunkUrls.length) {
      try {
        const progressByChunk = new Array(chunkUrls.length).fill(0);
        const totalChunks = chunkUrls.length;
        const scenes = await Promise.all(
          chunkUrls.map((url, idx) =>
            new Promise((resolve, reject) => {
              loader.load(
                url,
                (res) => {
                  progressByChunk[idx] = 1;
                  const pct = Math.min(99, Math.round((progressByChunk.reduce((a, b) => a + b, 0) / totalChunks) * 100));
                  this._setStatus(`Carregando mapa 3D HQ · ${pct}%`, true);
                  resolve(res.scene);
                },
                (evt) => {
                  if (evt.total > 0) {
                    progressByChunk[idx] = Math.min(0.99, evt.loaded / evt.total);
                    const pct = Math.min(99, Math.round((progressByChunk.reduce((a, b) => a + b, 0) / totalChunks) * 100));
                    this._setStatus(`Carregando mapa 3D HQ · ${pct}%`, true);
                  }
                },
                reject
              );
            })
          )
        );
        if (this.disposed) return;
        const combined = new THREE.Group();
        for (const sc of scenes) combined.add(sc);
        this._prepareMapSceneMaterials(combined);
        MAP_CACHE.set(mapKey, combined);
        this._attachLoadedMap(combined.clone(true));
        this._setStatus("", false);
        return;
      } catch { /* fallback arquivo único */ }
    }

    const urls = [`./assets/maps-3d/${encodeURIComponent(mapKey)}.glb?v=2`, `/api/maps-3d/${encodeURIComponent(mapKey)}.glb`];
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
            reject
          );
        });
        if (this.disposed) return;
        const rootScene = gltf.scene;
        this._prepareMapSceneMaterials(rootScene);
        MAP_CACHE.set(mapKey, rootScene);
        this._attachLoadedMap(rootScene.clone(true));
        this._setStatus("", false);
        return;
      } catch { /* tenta próxima URL */ }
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
      if (obj.isMesh && obj.geometry && obj.visible) meshes.push(obj);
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

      if (this.sunLight) {
        const half = clamp(span * 0.56, 38, 74);
        const sp = this.atmo?.sunPos || [50, 78, 36];
        this.sunLight.position.set(center.x + sp[0], center.y + sp[1], center.z + sp[2]);
        this.sunLight.target.position.copy(center);
        this.sunLight.target.updateMatrixWorld();
        this.sunLight.shadow.camera.left = -half;
        this.sunLight.shadow.camera.right = half;
        this.sunLight.shadow.camera.top = half;
        this.sunLight.shadow.camera.bottom = -half;
        this.sunLight.shadow.camera.near = 10;
        this.sunLight.shadow.camera.far = Math.max(220, span * 2.4);
        this.sunLight.shadow.camera.updateProjectionMatrix();
      }

      if (this.camMode === "free") {
        this.freeCam.pos.set(center.x, box.max.y + span * 0.24, center.z + span * 0.34);
        this.freeCam.yaw = -Math.PI / 2;
        this.freeCam.pitch = -0.68;
      }
    }

    // Assa a sombra estática 2K do mapa UMA única vez!
    this.renderer.shadowMap.needsUpdate = true;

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
      const playableLow = this.mapBounds.min.y + (this.mapBounds.max.y - this.mapBounds.min.y) * 0.45;
      const groundCandidates = hits.filter((y) => y <= playableLow);
      return groundCandidates.length ? groundCandidates[0] : hits[0];
    }
    let best = hits[0], bestDist = Infinity;
    for (const hy of hits) {
      const d = Math.abs(hy - prevY);
      if (d < bestDist) { bestDist = d; best = hy; }
    }
    return bestDist > 2.6 ? prevY : best;
  }

  _bindEvents() {
    this._onPointerDown = (e) => {
      // Desbloqueia WebAudio no primeiro gesto do usuário
      if (this.soundEnabled) this.sound._ensureCtx();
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
        this.orbit.dist = clamp(this.orbit.dist * (e.deltaY < 0 ? 0.88 : 1.14), 2.2, 24);
      }
    };
    this._onDblClick = () => {
      if (this.viewMode === "3d" && this.camMode === "free") this.resetFreeCamera();
    };
    this._onKeyDown = (e) => {
      if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      if (this.soundEnabled) this.sound._ensureCtx();
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === "k" && !e.repeat) {
        this.showKeys = !this.showKeys;
        if (!this.showKeys && this.keysHudEl) this.keysHudEl.hidden = true;
      }
    };
    this._onKeyUp = (e) => { this.keys.delete(e.key.toLowerCase()); };

    this.canvas.addEventListener("pointerdown", this._onPointerDown);
    this.canvas.addEventListener("pointermove", this._onPointerMove);
    this.canvas.addEventListener("pointerup", this._onPointerUp);
    this.canvas.addEventListener("pointercancel", this._onPointerUp);
    this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
    this.canvas.addEventListener("dblclick", this._onDblClick);
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);

    this.minimapCanvas?.addEventListener("click", (e) => {
      if (!this.lastState) return;
      const rect = this.minimapCanvas.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * 188;
      const cy = ((e.clientY - rect.top) / rect.height) * 188;
      const meta = this.mapMeta;
      let nearest = null, bestDist = 22;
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
      this.freeCam.pos.set(this.defaultAerialCenter.x, this.mapBounds.max.y + span * 0.24, this.defaultAerialCenter.z + span * 0.34);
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
    if (this.camMode === "director") this.directorLockUntil = -1;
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

  setXRay(enabled) { this.xray = Boolean(enabled); }
  setShowNames(enabled) { this.showNames = Boolean(enabled); }
  setShowSightlines(enabled) { this.showSightlines = Boolean(enabled); }
  setShowViewmodel(enabled) { this.showViewmodel = Boolean(enabled); }

  _syncOverlays() {
    const isMulti = this.viewMode === "multi";
    const isPov = !isMulti && (this.camMode === "pov" || this.camMode === "director");
    const isFree = !isMulti && this.camMode === "free";
    if (this.povOverlayEl) this.povOverlayEl.hidden = !isPov;
    if (this.freeHintEl) this.freeHintEl.hidden = !isFree;
    if (this.tagsContainer) this.tagsContainer.hidden = isMulti || !this.showNames;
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
    try {
      if (this.lastRound && this.lastState) this.render(this.lastRound, this.lastState, 0.001);
      return this.canvas.toDataURL("image/png");
    } catch { return ""; }
  }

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

    if (currentAlive && nowSec < this.directorLockUntil) return this.focusedPlayerKey;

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

    let bestP = currentAlive || alive[0];
    let bestDist = Infinity;
    for (const ct of aliveCt) {
      for (const tr of aliveT) {
        const d = Math.hypot((ct.x || 0) - (tr.x || 0), (ct.y || 0) - (tr.y || 0));
        if (d < bestDist) { bestDist = d; bestP = state.planted ? ct : tr; }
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
    const smoothA = 1 - Math.exp(-Math.min(dt, 0.1) * 16);
    const showLines = this.showSightlines && this.viewMode === "3d" && (this.camMode === "free" || this.camMode === "orbit");

    const deathByTarget = new Map();
    for (const ev of (round?.timelineEvents || [])) {
      if (ev.type === "kill" && ev.tick <= state.tick && ev.target) {
        deathByTarget.set(ev.target, ev);
      }
    }

    for (const p of players) {
      const key = p.steamid || p.name;
      seen.add(key);
      let bundle = this.playerPool.get(key);
      if (!bundle || bundle.side !== p.side) {
        if (bundle) this.scene.remove(bundle.group);
        bundle = createOperatorBundle(p.side);
        this._attachCustomAgent(bundle, p.side);
        this.playerPool.set(key, bundle);
        this.scene.add(bundle.group);
      }

      bundle.playerData = p;

      if (!p.alive) {
        const deathEv = deathByTarget.get(p.name);
        if (deathEv && (deathEv.x || deathEv.y)) {
          const dp = sourceToThree(deathEv.x, deathEv.y, hasZ && deathEv.z ? deathEv.z : 0);
          if (!hasZ || !deathEv.z) dp.y = this._resolveFloorY(dp.x, dp.z, bundle.lastFloorY);
          bundle.group.visible = true;
          bundle.group.position.set(dp.x, dp.y + 0.14, dp.z);
          bundle.group.rotation.set(-Math.PI / 2, (bundle.smoothedYaw * Math.PI) / 180 - Math.PI / 2, 0);
          bundle.xrayGroup.visible = false;
          if (bundle.visOutlineGroup) bundle.visOutlineGroup.visible = false;
          bundle.sightline.visible = false;
          bundle.ring.visible = false;
          bundle.contactShadow.visible = false;
          if (bundle.weaponHolder) bundle.weaponHolder.visible = false;
        } else {
          bundle.group.visible = false;
        }
        continue;
      }

      bundle.group.visible = true;
      bundle.ring.visible = this.camMode === "free" || this.camMode === "orbit";
      bundle.contactShadow.visible = true;
      if (bundle.weaponHolder) bundle.weaponHolder.visible = true;

      const pos = sourceToThree(p.x, p.y, hasZ ? p.z : 0);
      if (!hasZ) {
        pos.y = this._resolveFloorY(pos.x, pos.z, bundle.hasFloorInit ? bundle.lastFloorY : null, this.defaultAerialCenter ? this.defaultAerialCenter.y - 3 : 0);
        bundle.hasFloorInit = true;
      }
      bundle.lastFloorY = pos.y;
      bundle.group.position.set(pos.x, pos.y, pos.z);

      let vx = 0, vz = 0, speed = 0, moveDist = 0;
      if (bundle.lastWorldX !== null && bundle.lastWorldZ !== null && dt > 0.001) {
        moveDist = Math.hypot(pos.x - bundle.lastWorldX, pos.z - bundle.lastWorldZ);
        vx = (pos.x - bundle.lastWorldX) / dt;
        vz = (pos.z - bundle.lastWorldZ) / dt;
        speed = Math.min(8.5, moveDist / dt);
      }
      bundle.velX = lerp(bundle.velX || 0, vx, smoothA);
      bundle.velZ = lerp(bundle.velZ || 0, vz, smoothA);
      bundle.lastSpeed = lerp(bundle.lastSpeed || 0, speed, smoothA);
      bundle.lastHammerSpeed = Math.round(bundle.lastSpeed / SCALE);
      bundle.lastWorldX = pos.x;
      bundle.lastWorldZ = pos.z;

      // Passos espaciais reais (apenas quem está correndo em pé sem Shift e no chão!)
      const isWalkingKey = Boolean((p.keys || 0) & 64);
      if (!p.air && (Number(p.duck) || 0) < 0.3 && !isWalkingKey && speed > 3.5 && moveDist < 2.0) {
        bundle.stepAccum = (bundle.stepAccum || 0) + moveDist;
        if (bundle.stepAccum >= 1.85) {
          bundle.stepAccum = 0;
          bundle.stepToggle = !bundle.stepToggle;
          const sandy = /dust|mirage|anubis/.test(this.mapName);
          const stepKey = sandy ? (bundle.stepToggle ? "step_sand1" : "step_sand2") : (bundle.stepToggle ? "step_stone1" : "step_stone2");
          this.sound.playSpatial(stepKey, pos, this.mainCamera, 0.24, 24);
        }
      } else {
        bundle.stepAccum = 0;
      }

      const targetYaw = Number(p.yaw) || 0;
      const targetPitch = Number(p.pitch) || 0;
      const angleSmooth = 1 - Math.exp(-Math.min(dt, 0.08) * 34);
      if (!bundle.hasInitAngles) {
        bundle.smoothedYaw = targetYaw;
        bundle.smoothedPitch = targetPitch;
        bundle.hasInitAngles = true;
      } else {
        const diff = ((targetYaw - bundle.smoothedYaw + 540) % 360) - 180;
        if (Math.abs(diff) > 110) {
          bundle.smoothedYaw = targetYaw;
          bundle.smoothedPitch = targetPitch;
        } else {
          bundle.smoothedYaw += diff * angleSmooth;
          bundle.smoothedPitch = lerp(bundle.smoothedPitch, targetPitch, angleSmooth);
        }
      }

      const yawRad = (bundle.smoothedYaw * Math.PI) / 180;
      bundle.group.rotation.set(0, yawRad - Math.PI / 2, 0);

      // Escolha inteligente da animação esquelética oficial do CS2 (8 estados + strafe + plant C4 + granadas!)
      const duck = clamp(Number(p.duck) || 0, 0, 1);
      const curTick = state.tick || 0;
      const isPlantingNow = (round?.plants || []).some((pl) => pl.actor === p.name && curTick >= pl.startTick && curTick <= pl.endTick);
      const activeWeaponForModel = isPlantingNow ? "C4" : p.weapon;
      const prof = classifyWeaponProfile(activeWeaponForModel);
      const moveCat = ["rifle", "pistol", "knife"].includes(prof.animCat) ? prof.animCat : "knife";

      if (bundle.mixer) {
        let clipName = `idle_${moveCat}`;
        let tScale = 1.0;
        if (isPlantingNow) {
          clipName = duck >= 0.35 ? "planting_crouch" : "planting";
          tScale = 1.0;
        } else if (p.air) {
          clipName = `inair_stand_${moveCat}`;
        } else if (duck >= 0.45) {
          if (bundle.lastSpeed <= 0.35 && prof.animCat === "c4") clipName = "idle_crouch_c4";
          else clipName = bundle.lastSpeed > 0.35 ? `crouch_n_${moveCat}` : `idle_crouch_${moveCat}`;
          tScale = clamp(bundle.lastSpeed / 2.2, 0.55, 1.25);
        } else if (bundle.lastSpeed > 0.40) {
          const fwd = forwardFromAngles(bundle.smoothedYaw, 0);
          const rightX = -fwd.z;
          const rightZ = fwd.x;
          const localFwd = bundle.velX * fwd.x + bundle.velZ * fwd.z;
          const localRight = bundle.velX * rightX + bundle.velZ * rightZ;
          if (moveCat === "knife") {
            clipName = "run_n_knife";
          } else if (Math.abs(localFwd) >= Math.abs(localRight) * 0.85) {
            clipName = localFwd >= 0 ? `run_n_${moveCat}` : `run_s_${moveCat}`;
          } else {
            clipName = localRight >= 0 ? `run_e_${moveCat}` : `run_w_${moveCat}`;
          }
          tScale = clamp(bundle.lastSpeed / 5.4, 0.48, 1.35);
        } else if (prof.animCat === "c4") {
          clipName = "idle_c4";
        } else if (prof.animCat === "molotov") {
          clipName = "idle_molotov";
        } else if (prof.animCat === "grenade") {
          clipName = "idle_grenade";
        }
        this._playAgentAnim(bundle, clipName, tScale);
        bundle.mixer.update(Math.min(dt, 0.06));
        this._syncAgent3DWeapon(bundle, activeWeaponForModel);
      } else {
        bundle.bodyRoot.scale.y = lerp(1.0, 0.74, duck);
      }

      bundle.sightline.visible = showLines;
      bundle.xrayGroup.visible = this.xray;
      if (bundle.visOutlineGroup) bundle.visOutlineGroup.visible = true;
      bundle.worldPos = pos;
    }

    for (const [key, bundle] of this.playerPool.entries()) {
      if (!seen.has(key)) bundle.group.visible = false;
    }

    this._syncPooledEffectsAndDrops(round, state, hasZ);
  }

  _nearestPlayerFloorY(gx, gz) {
    let bestY = null, bestD = Infinity;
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
    let lo = 0, hi = frames.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((frames[mid].tick || 0) < targetTick) lo = mid + 1;
      else hi = mid;
    }
    const p = (frames[lo]?.players || []).find((pl) => pl.name === playerName);
    if (!p) return null;
    const pos = sourceToThree(p.x, p.y, hasZ ? p.z : 0);
    if (!hasZ) pos.y = this._resolveFloorY(pos.x, pos.z, this._nearestPlayerFloorY(pos.x, pos.z));
    return pos;
  }

  _syncPooledEffectsAndDrops(round, state, hasZ) {
    // Reseta visibilidade dos pools (ZERO dispose/alocação!)
    for (const s of this.smokePool) s.grp.visible = false;
    for (const f of this.firePool) f.grp.visible = false;
    for (const t of this.tracerPool) t.mesh.visible = false;
    for (const m of this.muzzlePool) m.sp.visible = false;
    for (const p of this.flashPopPool) p.sp.visible = false;
    for (const h of this.heBurstPool) h.grp.visible = false;
    for (const n of this.nadeOrbPool) n.holder.visible = false;
    for (const tr of this.nadeTrailPool) tr.line.visible = false;

    const events = round?.timelineEvents || [];
    const nowSec = performance.now() * 0.001;
    const curTick = state.tick || 0;
    const upAxis = this._tmpUp;
    const dirVec = this._tmpDir;
    const midVec = this._tmpMid;
    const startVec = this._tmpStart;
    const endVec = this._tmpEnd;

    // Pré-coleta explosões de HE recentes (0.0s .. 2.65s) para abrir buraco volumétrico real nas smokes (mecânica CS2!)
    const activeHeBlasts = this.activeHeBlasts;
    activeHeBlasts.length = 0;
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      if (ev.type !== "he" || (!ev.x && !ev.y)) continue;
      const hAge = (curTick - ev.tick) / TICK_RATE;
      if (hAge < 0 || hAge > 2.65) continue;
      const hp = sourceToThree(ev.x, ev.y, hasZ && ev.z ? ev.z : 0);
      if (!hasZ || !ev.z) hp.y = this._resolveFloorY(hp.x, hp.z, this._nearestPlayerFloorY(hp.x, hp.z));
      // 0..0.12s abre de golpe; 0.12..1.45s fica escancarado; 1.45..2.65s fecha de volta suavemente
      let amt = 0;
      if (hAge < 0.12) {
        const t = hAge / 0.12;
        amt = 1 - Math.pow(1 - t, 3);
      } else if (hAge < 1.45) {
        amt = 1.0 - ((hAge - 0.12) / 1.33) * 0.10;
      } else {
        const t = clamp((hAge - 1.45) / 1.20, 0, 1);
        const s = t * t * (3 - 2 * t);
        amt = 0.90 * (1 - s);
      }
      if (amt > 0.01) {
        activeHeBlasts.push({ x: hp.x, y: hp.y + 1.05, z: hp.z, amt, age: hAge });
      }
    }

    let smokeIdx = 0, fireIdx = 0, tracerIdx = 0, muzzleIdx = 0, flashIdx = 0, heIdx = 0;

    for (const ev of events) {
      if (["smoke", "fire", "he", "flash"].includes(ev.type)) {
        if (!ev.x && !ev.y) continue;
        const dur = ev.durationSec || (ev.type === "smoke" ? 18 : ev.type === "fire" ? 7 : 0.75);
        const age = (curTick - ev.tick) / TICK_RATE;
        if (age < 0 || age > dur) continue;

        const pt = sourceToThree(ev.x, ev.y, hasZ && ev.z ? ev.z : 0);
        if (!hasZ || !ev.z) pt.y = this._resolveFloorY(pt.x, pt.z, this._nearestPlayerFloorY(pt.x, pt.z));

        if (ev.type === "smoke" && smokeIdx < this.smokePool.length) {
          const slot = this.smokePool[smokeIdx++];
          slot.grp.visible = true;
          slot.grp.position.set(pt.x, pt.y, pt.z);
          slot.pos.set(pt.x, pt.y + 1.3, pt.z);
          const remain = clamp(1 - age / dur, 0, 1);
          const bloom = clamp(age / 0.68, 0, 1);
          const easeBloom = 1 - Math.pow(1 - bloom, 3);
          const fade = remain < 0.14 ? remain / 0.14 : 1;
          // Cores orgânicas CS2 (leve toque frio para CT e creme neutro para TR, sem parecer azul artificial)
          const tintLit = ev.side === "CT" ? 0xeef3f8 : 0xf4f1ea;
          const tintMid = ev.side === "CT" ? 0xc2cbd4 : 0xcbc7bf;
          const tintShad = ev.side === "CT" ? 0x6b7684 : 0x73706a;
          const op = clamp(0.992 * fade * (0.42 + 0.58 * easeBloom), 0, 0.992);

          // Seleciona até 2 explosões de HE próximas desta smoke (raio <= 8.5m)
          let b0 = null, b1 = null;
          for (let bi = 0; bi < activeHeBlasts.length; bi += 1) {
            const bl = activeHeBlasts[bi];
            const distSq = (bl.x - pt.x) ** 2 + (bl.z - pt.z) ** 2;
            if (distSq <= 8.5 * 8.5) {
              if (!b0) b0 = bl;
              else if (!b1) { b1 = bl; break; }
            }
          }

          for (const lb of slot.lobes) {
            const lf = lb.lf;
            const r = 1.68 * lf.s * (0.30 + 0.70 * easeBloom);
            let lx = lf.x * easeBloom;
            let ly = lf.y * easeBloom;
            let lz = lf.z * easeBloom;

            // Onda de choque da HE empurra suavemente os lóbulos adjacentes para fora!
            if (b0 && b0.amt > 0.02) {
              const wx = pt.x + lx - b0.x;
              const wy = pt.y + ly - b0.y;
              const wz = pt.z + lz - b0.z;
              const wd = Math.hypot(wx, wy, wz);
              if (wd > 0.05 && wd < 4.8) {
                const push = (1 - wd / 4.8) * b0.amt * 0.62;
                lx += (wx / wd) * push;
                ly += Math.max(0, (wy / wd) * push * 0.6);
                lz += (wz / wd) * push;
              }
            }

            lb.mesh.position.set(lx, ly, lz);
            lb.mesh.scale.set(r * 1.15, r * 0.88, r * 1.15);
            const u = lb.mat.uniforms;
            u.uTime.value = nowSec;
            u.uSeed.value = lf.p + (ev.tick % 17);
            u.uOpacity.value = op;
            u.uLitCol.value.setHex(tintLit);
            u.uMidCol.value.setHex(tintMid);
            u.uShadCol.value.setHex(tintShad);
            if (b0) {
              u.uBlastPos0.value.set(b0.x, b0.y, b0.z);
              u.uBlastAmt0.value = b0.amt;
            } else {
              u.uBlastAmt0.value = 0;
            }
            if (b1) {
              u.uBlastPos1.value.set(b1.x, b1.y, b1.z);
              u.uBlastAmt1.value = b1.amt;
            } else {
              u.uBlastAmt1.value = 0;
            }
          }
        } else if (ev.type === "fire" && fireIdx < this.firePool.length) {
          const slot = this.firePool[fireIdx++];
          slot.grp.visible = true;
          slot.grp.position.set(pt.x, pt.y, pt.z);
          const remain = clamp(1 - age / dur, 0, 1);
          const spread = clamp(age / 0.48, 0.15, 1);
          const easeSpread = 1 - Math.pow(1 - spread, 2.5);
          const fade = remain < 0.16 ? remain / 0.16 : 1;
          const fireSeed = (ev.tick % 31) * 0.73;

          slot.groundMat.uniforms.uTime.value = nowSec;
          slot.groundMat.uniforms.uSeed.value = fireSeed;
          slot.groundMat.uniforms.uSpread.value = easeSpread;
          slot.groundMat.uniforms.uFade.value = fade;

          for (const fl of slot.flames) {
            const cfg = fl.fl;
            const pulse = 0.86 + Math.sin(nowSec * 11.5 + cfg.phase) * 0.14;
            const sc = easeSpread * (0.45 + 0.55 * fade);
            fl.holder.position.set(cfg.x * easeSpread, 0.03, cfg.z * easeSpread);
            fl.holder.scale.set(cfg.w * sc, cfg.h * sc * pulse, cfg.w * sc);
            fl.fmat.uniforms.uTime.value = nowSec;
            fl.fmat.uniforms.uSeed.value = cfg.phase + fireSeed;
            fl.fmat.uniforms.uFade.value = fade;
          }

          for (const sw of slot.smokeWisps) {
            const cycle = ((nowSec * 0.52 + sw.sw.phase) % 1);
            const riseY = 0.85 + cycle * 2.1;
            const sScale = sw.sw.s * (0.65 + cycle * 0.85) * easeSpread;
            sw.sp.position.set(
              sw.sw.x * easeSpread + Math.sin(nowSec * 1.4 + sw.sw.phase) * 0.25,
              riseY,
              sw.sw.z * easeSpread + Math.cos(nowSec * 1.2 + sw.sw.phase) * 0.25
            );
            sw.sp.scale.set(sScale, sScale, 1);
            sw.smat.opacity = Math.sin(cycle * Math.PI) * 0.28 * fade;
          }
        } else if (ev.type === "flash" && flashIdx < this.flashPopPool.length) {
          const prog = clamp(age / 0.55, 0, 1);
          if (prog < 1) {
            const slot = this.flashPopPool[flashIdx++];
            slot.sp.visible = true;
            slot.sp.position.set(pt.x, pt.y + 1.35, pt.z);
            const sz = 0.9 + prog * 2.2;
            slot.sp.scale.set(sz, sz, 1);
            slot.mat.opacity = (1 - prog) * 0.82;
          }
        } else if (ev.type === "he" && heIdx < this.heBurstPool.length) {
          const maxAge = 1.45;
          if (age < maxAge) {
            const slot = this.heBurstPool[heIdx++];
            slot.grp.visible = true;
            slot.grp.position.set(pt.x, pt.y + 0.12, pt.z);

            // 1) Clarão no chão + bola de fogo inicial (0.0s -> 0.32s, ZERO PointLight!)
            const flashP = clamp(age / 0.22, 0, 1);
            if (flashP < 1) {
              slot.coreSp.visible = true;
              const coreSz = 0.85 + Math.pow(flashP, 0.55) * 3.1;
              slot.coreSp.position.set(0, 0.55 + flashP * 0.4, 0);
              slot.coreSp.scale.set(coreSz, coreSz, 1);
              slot.coreMat.opacity = Math.pow(1 - flashP, 1.6);

              slot.gFlash.visible = true;
              const gfSz = 3.2 + flashP * 5.8;
              slot.gFlash.scale.set(gfSz, gfSz, 1);
              slot.gFlashMat.opacity = Math.pow(1 - flashP, 1.4) * 0.72;
            } else {
              slot.coreSp.visible = false;
              slot.gFlash.visible = false;
            }

            const fireP = clamp(age / 0.36, 0, 1);
            if (fireP < 1) {
              slot.fireSp.visible = true;
              const fSz = 1.1 + Math.pow(fireP, 0.6) * 3.6;
              slot.fireSp.position.set(0, 0.6 + fireP * 0.9, 0);
              slot.fireSp.scale.set(fSz, fSz * 1.1, 1);
              slot.fireMat.opacity = Math.pow(1 - fireP, 1.35) * 0.95;
            } else {
              slot.fireSp.visible = false;
            }

            // 2) Coluna de fumaça escura subindo e expandindo (0.04s -> 1.45s)
            const smP = clamp(age / maxAge, 0, 1);
            const easeSm = 1 - Math.pow(1 - smP, 2.2);
            const smFade = smP < 0.12 ? smP / 0.12 : clamp(1 - (smP - 0.18) / 0.82, 0, 1);
            for (const pf of slot.puffs) {
              const sz = pf.cfg.s * (0.45 + easeSm * 1.25);
              pf.sp.position.set(pf.cfg.vx * easeSm, 0.35 + pf.cfg.vy * easeSm, pf.cfg.vz * easeSm);
              pf.sp.scale.set(sz, sz, 1);
              pf.mat.opacity = smFade * 0.78;
            }

            // 3) Faíscas/estilhaços voando com gravidade (0.0s -> 0.65s)
            const spkP = clamp(age / 0.65, 0, 1);
            const showSpk = spkP < 1;
            for (const sk of slot.sparks) {
              sk.mesh.visible = showSpk;
              if (showSpk) {
                const t = age;
                sk.mesh.position.set(sk.vx * t, Math.max(0.04, 0.35 + sk.vy * t - 4.9 * t * t), sk.vz * t);
                sk.mat.opacity = (1 - spkP) * 0.95;
              }
            }
          }
        }
      } else if (ev.type === "kill" && tracerIdx < this.tracerPool.length) {
        const age = (curTick - ev.tick) / TICK_RATE;
        if (age < 0 || age > 0.24 || (!ev.x && !ev.y)) continue;
        const vPos = sourceToThree(ev.x, ev.y, hasZ && ev.z ? ev.z : 0);
        if (!hasZ || !ev.z) vPos.y = this._resolveFloorY(vPos.x, vPos.z, this._nearestPlayerFloorY(vPos.x, vPos.z));
        const shotOrigin = this._findPlayerPosAtTick(round, ev.actor, ev.tick, hasZ);
        if (shotOrigin) {
          startVec.set(shotOrigin.x, shotOrigin.y + 1.48, shotOrigin.z);
          endVec.set(vPos.x, vPos.y + 1.38, vPos.z);
          dirVec.subVectors(endVec, startVec);
          const dist = dirVec.length();
          if (dist > 0.35 && dist < 140) {
            const slot = this.tracerPool[tracerIdx++];
            midVec.addVectors(startVec, endVec).multiplyScalar(0.5);
            slot.mesh.visible = true;
            slot.mesh.position.copy(midVec);
            slot.mesh.quaternion.setFromUnitVectors(upAxis, dirVec.normalize());
            const radius = ev.hs ? 0.015 : 0.010;
            slot.mesh.scale.set(radius, dist, radius);
            slot.mat.color.setHex(ev.hs ? 0xfef08a : 0xfde68a);
            slot.mat.opacity = clamp(1 - age / 0.24, 0, 1) * 0.88;
          }
        }
      }
    }

    // Traçantes reais de weapon_fire (usando pool!)
    const shots = round?.shots || [];
    if (shots.length) {
      const minShotTick = curTick - Math.ceil(TICK_RATE * 0.13);
      for (let i = 0; i < shots.length && tracerIdx < this.tracerPool.length; i += 1) {
        const sh = shots[i];
        if (sh.tick < minShotTick) continue;
        if (sh.tick > curTick) break;
        const age = (curTick - sh.tick) / TICK_RATE;
        if (age < 0 || age > 0.13) continue;
        const fade = clamp(1 - age / 0.13, 0, 1);
        const orig = sourceToThree(sh.x, sh.y, hasZ ? sh.z : 0);
        if (!hasZ) orig.y = this._resolveFloorY(orig.x, orig.z, this._nearestPlayerFloorY(orig.x, orig.z));
        const fwd = forwardFromAngles(sh.yaw, sh.pitch);
        startVec.set(orig.x + fwd.x * 0.45, orig.y + 1.48 + fwd.y * 0.45, orig.z + fwd.z * 0.45);
        const dist = 20;
        endVec.set(startVec.x + fwd.x * dist, startVec.y + fwd.y * dist, startVec.z + fwd.z * dist);
        dirVec.subVectors(endVec, startVec).normalize();
        midVec.addVectors(startVec, endVec).multiplyScalar(0.5);

        const isSniper = /awp|ssg|scar|g3sg1/i.test(sh.weapon || "");
        const slot = this.tracerPool[tracerIdx++];
        slot.mesh.visible = true;
        slot.mesh.position.copy(midVec);
        slot.mesh.quaternion.setFromUnitVectors(upAxis, dirVec);
        const radius = isSniper ? 0.014 : 0.007;
        slot.mesh.scale.set(radius, dist, radius);
        slot.mat.color.setHex(isSniper ? 0xfef9c3 : (sh.side === "CT" ? 0xbae6fd : 0xfde68a));
        slot.mat.opacity = fade * (isSniper ? 0.85 : 0.48);

        if (age < 0.065 && muzzleIdx < this.muzzlePool.length) {
          const mSlot = this.muzzlePool[muzzleIdx++];
          mSlot.sp.visible = true;
          mSlot.sp.position.copy(startVec);
          mSlot.sp.scale.set(0.42, 0.42, 1);
          mSlot.mat.opacity = (1 - age / 0.065) * 0.68;
        }
      }
    }

    // Granadas 3D reais girando no ar (modelos oficiais CS2 + rastro em pool ZERO-GC!)
    const nades = round?.nades || [];
    if (nades.length) {
      const nadeColors = { smoke: 0x94a3b8, flash: 0xf8fafc, he: 0xf97316, fire: 0xf59e0b, decoy: 0xa78bfa };
      const nadeModelKey = { smoke: "smokegrenade", flash: "flashbang", he: "hegrenade", fire: "molotov", decoy: "flashbang" };
      let nadeSlotIdx = 0;
      let trailSlotIdx = 0;
      for (const nd of nades) {
        const pts = nd.pts;
        if (!pts || pts.length < 2) continue;
        const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
        if (curTick < t0 || curTick > t1 + 16) continue;
        const colorHex = nadeColors[nd.type] || 0xf8fafc;
        const trailPts = [];
        let curPos = null;
        for (let i = 0; i < pts.length; i += 1) {
          const [ptTick, gx, gy, gz] = pts[i];
          if (ptTick <= curTick) {
            const tp = sourceToThree(gx, gy, gz);
            trailPts.push(tp);
            curPos = tp;
          } else if (i > 0) {
            const [prevT, px, py, pz] = pts[i - 1];
            const a = clamp((curTick - prevT) / Math.max(1, ptTick - prevT), 0, 1);
            const ip = sourceToThree(lerp(px, gx, a), lerp(py, gy, a), lerp(pz, gz, a));
            trailPts.push(ip);
            curPos = ip;
            break;
          }
        }
        if (trailPts.length >= 2 && trailSlotIdx < this.nadeTrailPool.length) {
          const tr = this.nadeTrailPool[trailSlotIdx++];
          const startI = Math.max(0, trailPts.length - tr.maxPts);
          const count = trailPts.length - startI;
          for (let j = 0; j < count; j += 1) {
            const tp = trailPts[startI + j];
            tr.positions[j * 3] = tp.x;
            tr.positions[j * 3 + 1] = tp.y;
            tr.positions[j * 3 + 2] = tp.z;
          }
          tr.posAttr.needsUpdate = true;
          tr.geo.setDrawRange(0, count);
          const lineFade = curTick > t1 ? clamp(1 - (curTick - t1) / 16, 0, 1) : 1;
          tr.mat.color.setHex(colorHex);
          tr.mat.opacity = 0.65 * lineFade;
          tr.line.visible = true;
        }
        if (curPos && curTick <= t1 && nadeSlotIdx < this.nadeOrbPool.length) {
          const ns = this.nadeOrbPool[nadeSlotIdx++];
          ns.holder.visible = true;
          ns.holder.position.set(curPos.x, curPos.y, curPos.z);
          ns.holder.rotation.set(nowSec * 9.0, nowSec * 6.5, nowSec * 4.0);
          const mKey = nadeModelKey[nd.type] || "hegrenade";
          if (ns.loadedType !== mKey) {
            ns.loadedType = mKey;
            if (ns.modelSlot) { ns.holder.remove(ns.modelSlot); ns.modelSlot = null; }
            ns.fallbackOrb.visible = true;
            ns.fallbackOrb.material.color.setHex(colorHex);
            loadWeapon3DModel(mKey).then((entry) => {
              if (this.disposed || !entry || ns.loadedType !== mKey) return;
              if (ns.modelSlot) ns.holder.remove(ns.modelSlot);
              ns.modelSlot = entry.centered.clone(true);
              ns.modelSlot.scale.setScalar(1.35);
              ns.holder.add(ns.modelSlot);
              ns.fallbackOrb.visible = false;
            });
          }
        }
      }
    }

    // Armas dropadas no chão (drops extraídos de parseWeapons!)
    const drops = round?.drops || [];
    const activeDropKeys = new Set();
    for (let i = 0; i < drops.length; i += 1) {
      const dr = drops[i];
      if (curTick < dr.startTick || curTick > dr.endTick) continue;
      const dKey = `${round.number}:${i}`;
      activeDropKeys.add(dKey);
      let slot = this.dropSlotMap.get(dKey);
      if (!slot) {
        const wKey = resolveWeapon3DKey(dr.weapon, "CT");
        const grp = new THREE.Group();
        const dp = sourceToThree(dr.x, dr.y, hasZ ? dr.z : 0);
        if (!hasZ) dp.y = this._resolveFloorY(dp.x, dp.z);
        grp.position.set(dp.x, dp.y + 0.04, dp.z);
        grp.rotation.set(0, (i * 1.7) % (Math.PI * 2), Math.PI / 2); // deitada no chão!
        this.dropGroup.add(grp);
        slot = { grp, wKey };
        this.dropSlotMap.set(dKey, slot);
        loadWeapon3DModel(wKey).then((entry) => {
          if (this.disposed || !entry) return;
          const m = entry.centered.clone(true);
          m.scale.setScalar(1.0);
          grp.add(m);
        });
      }
      slot.grp.visible = true;
    }
    for (const [k, slot] of this.dropSlotMap.entries()) {
      if (!activeDropKeys.has(k)) slot.grp.visible = false;
    }

    // C4 plantada (modelo 3D oficial + LED piscando + anel tático discreto)
    const plantEv = events.find((e) => e.type === "bomb_planted" && e.tick <= curTick);
    const defuseEv = events.find((e) => e.type === "bomb_defused" && e.tick <= curTick);
    const explodedEv = events.find((e) => e.type === "bomb_exploded" && e.tick <= curTick);
    if (plantEv && !defuseEv && !explodedEv && (plantEv.x || plantEv.y) && this.bombGroup) {
      const bp = sourceToThree(plantEv.x, plantEv.y, hasZ && plantEv.z ? plantEv.z : 0);
      if (!hasZ || !plantEv.z) bp.y = this._resolveFloorY(bp.x, bp.z, this._nearestPlayerFloorY(bp.x, bp.z));
      this.bombGroup.visible = true;
      this.bombGroup.position.set(bp.x, bp.y, bp.z);
      const elapsedPlant = Math.max(0, (curTick - plantEv.tick) / TICK_RATE);
      const beepPeriod = clamp(0.95 - (elapsedPlant / 40) * 0.72, 0.22, 0.95);
      const pulse = (nowSec % beepPeriod) / beepPeriod;
      const ring = this.bombGroup.userData.pulseRing;
      ring.scale.setScalar(0.75 + pulse * 1.9);
      ring.material.opacity = (1 - pulse) * 0.72;
      const blinkOn = pulse < 0.22;
      if (this.bombGroup.userData.led) this.bombGroup.userData.led.visible = blinkOn;
      if (this.bombGroup.userData.ledGlow) this.bombGroup.userData.ledGlow.visible = blinkOn;
    } else if (this.bombGroup) {
      this.bombGroup.visible = false;
      if (this.bombGroup.userData.ledGlow) this.bombGroup.userData.ledGlow.visible = false;
    }
  }

  // Dispara áudio espacial para tiros, granadas, kills, reloads e C4 que cruzaram o tick atual
  _syncSpatialAudio(round, state, camera) {
    if (!this.soundEnabled || !round || !state) return;
    const curTick = state.tick || 0;
    const rNum = round.number ?? -1;
    if (rNum !== this.lastAudioRound || curTick < this.lastAudioTick || curTick - this.lastAudioTick > 36) {
      this.lastAudioRound = rNum;
      this.lastAudioTick = curTick;
      this.lastC4BeepSec = -1;
      return;
    }
    const prevTick = this.lastAudioTick;
    this.lastAudioTick = curTick;
    if (curTick <= prevTick) return;

    // 1) Disparos (weapon_fire)
    for (const sh of (round.shots || [])) {
      if (sh.tick <= prevTick) continue;
      if (sh.tick > curTick) break;
      const prof = classifyWeaponProfile(sh.weapon);
      const pos = sourceToThree(sh.x, sh.y, sh.z || 0);
      this.sound.playSpatial(prof.snd, pos, camera, 0.72, 58);
    }

    // 2) Eventos de round (granadas + HS + plant/defuse C4)
    for (const ev of (round.timelineEvents || [])) {
      if (ev.tick <= prevTick || ev.tick > curTick) continue;
      const pos = sourceToThree(ev.x || 0, ev.y || 0, ev.z || 0);
      if (ev.type === "smoke") this.sound.playSpatial("smoke", pos, camera, 0.78, 62);
      else if (ev.type === "flash") this.sound.playSpatial("flash", pos, camera, 0.72, 55);
      else if (ev.type === "he") this.sound.playSpatial("he", pos, camera, 0.88, 68);
      else if (ev.type === "fire") this.sound.playSpatial("molotov", pos, camera, 0.75, 58);
      else if (ev.type === "bomb_planted") this.sound.playSpatial("c4_plant", pos, camera, 0.72, 65);
      else if (ev.type === "bomb_defused") this.sound.playSpatial("c4_defuse", pos, camera, 0.72, 65);
      else if (ev.type === "kill" && ev.hs) this.sound.playSpatial("headshot", pos, camera, 0.68, 48);
    }

    // 3) Recarga do jogador focado
    const focusedName = this.playerPool.get(this.focusedPlayerKey)?.playerData?.name;
    if (focusedName) {
      for (const rl of (round.reloads || [])) {
        if (rl.tick > prevTick && rl.tick <= curTick && rl.actor === focusedName) {
          this.sound.playSpatial("reload", null, null, 0.45);
        }
      }
      for (const eq of (round.equips || [])) {
        if (eq.tick > prevTick && eq.tick <= curTick && eq.actor === focusedName && /knife|karambit|butterfly/i.test(eq.weapon || "")) {
          this.sound.playSpatial("knife_draw", null, null, 0.42);
        }
      }
    }

    // 4) Beep da C4 plantada
    if (this.bombGroup?.visible) {
      const secInt = Math.floor(state.elapsedSec || 0);
      if (secInt !== this.lastC4BeepSec) {
        this.lastC4BeepSec = secInt;
        this.sound.playSpatial("c4_beep", this.bombGroup.position, camera, 0.55, 42);
      }
    }
  }

  _playFpAction(rig, clipName, loopOnce = false, fade = 0.08) {
    if (!rig || !rig.actions.size) return;
    const act = rig.actions.get(clipName) || rig.actions.get("idle_glock");
    if (!act) return;
    const resolved = act.getClip().name;
    if (!loopOnce && rig.curActionName === resolved) return;

    const prev = rig.actions.get(rig.curActionName);
    act.reset();
    act.setLoop(loopOnce ? THREE.LoopOnce : THREE.LoopRepeat, loopOnce ? 1 : Infinity);
    act.clampWhenFinished = loopOnce;
    act.setEffectiveWeight(1);
    act.play();
    if (prev && prev !== act) {
      prev.crossFadeTo(act, fade, false);
    }
    rig.curActionName = resolved;
  }

  _updateFirstPersonViewmodel(round, state, bundle, dt) {
    const vm = this.fpViewmodel;
    if (!vm || !bundle?.playerData?.alive) return;
    const p = bundle.playerData;
    const curTick = state.tick || 0;
    const nowSec = performance.now() * 0.001;
    const isPlantingNow = (round?.plants || []).some((pl) => pl.actor === p.name && curTick >= pl.startTick && curTick <= pl.endTick);
    const effectiveWpn = isPlantingNow ? "C4" : p.weapon;
    const prof = classifyWeaponProfile(effectiveWpn);
    const wKey = resolveWeapon3DKey(effectiveWpn, p.side);

    // Mostra apenas o rig do lado ativo (CT ou TR)
    let activeRig = null;
    for (const [s, rig] of vm.rigsBySide.entries()) {
      const isMe = s === p.side;
      rig.root.visible = isMe;
      if (isMe) activeRig = rig;
    }

    const weaponChanged = wKey !== vm.activeWeaponKey || p.side !== vm.activeSide;
    if (weaponChanged) {
      vm.activeWeaponKey = wKey;
      vm.activeSide = p.side;
      vm.activeFpSet = prof.fpSet;
    }

    // Sincroniza arma 3D real nos ossos oficiais da Valve:
    // - Molotov -> `molotov > weapon > weapon_hand_r` (garrafa) + `weapon_hand_l > lighter` (isqueiro) + `lighter_flame`!
    // - Dual Berettas -> `elite > weapon > weapon_hand_r` + `weapon_hand_l`!
    // - Todas as demais (incluindo Butterfly, Karambit, Classic, M9) -> `wpn > wpnOffsetSlot` sincronizado com `weapon_offset`!
    if (activeRig && activeRig.attachedWeaponKey !== wKey) {
      activeRig.attachedWeaponKey = wKey;
      activeRig.weaponSlot.clear();
      for (const ch of [...activeRig.molotovRSlot.children]) {
        if (ch !== activeRig.ragFlame) activeRig.molotovRSlot.remove(ch);
      }
      for (const ch of [...activeRig.molotovLSlot.children]) {
        if (ch !== activeRig.lighterFlame) activeRig.molotovLSlot.remove(ch);
      }
      activeRig.eliteRSlot.clear();
      activeRig.eliteLSlot.clear();

      const isMolotov = wKey === "molotov";
      const isElite = wKey === "elite";
      activeRig.wpnOffsetSlot.visible = !isMolotov && !isElite;
      activeRig.molotovRSlot.visible = isMolotov;
      activeRig.molotovLSlot.visible = isMolotov;
      activeRig.eliteRSlot.visible = isElite;
      activeRig.eliteLSlot.visible = isElite;
      if (activeRig.lighterFlame) activeRig.lighterFlame.visible = false;
      if (activeRig.ragFlame) activeRig.ragFlame.visible = false;

      if (isMolotov) {
        loadWeapon3DModel("molotov").then((entry) => {
          if (this.disposed || !entry || activeRig.attachedWeaponKey !== "molotov") return;
          for (const ch of [...activeRig.molotovRSlot.children]) {
            if (ch !== activeRig.ragFlame) activeRig.molotovRSlot.remove(ch);
          }
          activeRig.molotovRSlot.add(entry.raw.clone(true));
          if (activeRig.ragFlame) activeRig.ragFlame.visible = true;
        });
        loadWeapon3DModel("molotov_lighter").then((entry) => {
          if (this.disposed || !entry || activeRig.attachedWeaponKey !== "molotov") return;
          for (const ch of [...activeRig.molotovLSlot.children]) {
            if (ch !== activeRig.lighterFlame) activeRig.molotovLSlot.remove(ch);
          }
          activeRig.molotovLSlot.add(entry.raw.clone(true));
          if (activeRig.lighterFlame) activeRig.lighterFlame.visible = true;
        });
      } else if (isElite) {
        loadWeapon3DModel("elite").then((entry) => {
          if (this.disposed || !entry || activeRig.attachedWeaponKey !== "elite") return;
          activeRig.eliteRSlot.clear();
          activeRig.eliteLSlot.clear();
          activeRig.eliteRSlot.add(entry.raw.clone(true));
          activeRig.eliteLSlot.add(entry.raw.clone(true));
        });
      } else {
        loadWeapon3DModel(wKey).then((entry) => {
          if (this.disposed || !entry || activeRig.attachedWeaponKey !== wKey) return;
          activeRig.weaponSlot.clear();
          const wClone = entry.raw.clone(true);
          const off = getWeaponGripOffset(wKey);
          wClone.position.set(off[0], off[1], off[2]);
          activeRig.weaponSlot.add(wClone);
        });
      }
    }

    // Cintilação das chamas da Molotov
    if (activeRig && activeRig.attachedWeaponKey === "molotov") {
      const f1 = 0.88 + Math.sin(nowSec * 24) * 0.14;
      const f2 = 0.86 + Math.cos(nowSec * 29) * 0.16;
      if (activeRig.lighterFlame?.visible) activeRig.lighterFlame.scale.set(0.044 * f1, 0.074 * f2, 1);
      if (activeRig.ragFlame?.visible) activeRig.ragFlame.scale.set(0.076 * f2, 0.112 * f1, 1);
    }

    // Eventos exatos do tick para disparar plant_c4 / draw / shoot / reload reais da Valve!
    const recentEquip = (round?.equips || []).find((eq) => eq.actor === p.name && curTick >= eq.tick && (curTick - eq.tick) <= 18);
    const recentReload = (round?.reloads || []).find((rl) => rl.actor === p.name && curTick >= rl.tick && (curTick - rl.tick) <= 24);
    const recentShot = (round?.shots || []).find((sh) => sh.actor === p.name && curTick >= sh.tick && (curTick - sh.tick) <= 12);
    const recentKill = (round?.timelineEvents || []).find((e) => e.type === "kill" && e.actor === p.name && curTick >= e.tick && (curTick - e.tick) <= 16);

    if (activeRig) {
      if (isPlantingNow) {
        if (activeRig.curActionName !== "plant_c4") {
          this._playFpAction(activeRig, "plant_c4", true, 0.06);
        }
        vm.oneshotUntil = nowSec + 0.35;
      } else if (recentShot && recentShot.tick !== vm.lastFireTick) {
        vm.lastFireTick = recentShot.tick;
        this._playFpAction(activeRig, resolveFpAnimName(prof.fpSet, "shoot", p.side), true, 0.03);
        vm.oneshotUntil = nowSec + 0.24;
      } else if (recentReload && recentReload.tick !== vm.lastReloadTick) {
        vm.lastReloadTick = recentReload.tick;
        this._playFpAction(activeRig, resolveFpAnimName(prof.fpSet, "reload", p.side), true, 0.08);
        vm.oneshotUntil = nowSec + 1.85;
      } else if ((recentEquip && recentEquip.tick !== vm.lastEquipTick) || weaponChanged) {
        if (recentEquip) vm.lastEquipTick = recentEquip.tick;
        this._playFpAction(activeRig, resolveFpAnimName(prof.fpSet, "draw", p.side), true, 0.05);
        vm.oneshotUntil = nowSec + 0.65;
      } else if (nowSec >= vm.oneshotUntil) {
        this._playFpAction(activeRig, resolveFpAnimName(prof.fpSet, "idle", p.side), false, 0.14);
      }
      activeRig.mixer.update(Math.min(dt, 0.06));

      // Sincroniza `wpnOffsetSlot` com o nó `weapon_offset` oficial da arma ativa (corrige Butterfly, Classic, Karambit, M9, etc.!)
      const nodeAlias = wKey === "knife_ct" ? "knife_default_ct"
        : wKey === "knife_t" ? "knife_default_t"
        : wKey === "knife_m9_bayonet" ? "knife_m9"
        : wKey === "galilar" ? "galil"
        : wKey === "incgrenade" ? "incendiary"
        : wKey;
      const offNode = activeRig.weaponOffsetNodes?.get(nodeAlias);
      if (offNode) {
        activeRig.wpnOffsetSlot.position.copy(offNode.position);
        activeRig.wpnOffsetSlot.quaternion.copy(offNode.quaternion);
      } else {
        activeRig.wpnOffsetSlot.position.set(0, 0, 0);
        activeRig.wpnOffsetSlot.quaternion.identity();
      }
      vm.fallbackAnchor.visible = false;
    } else {
      vm.fallbackAnchor.visible = true;
    }

    const fireAge = recentShot ? (curTick - recentShot.tick) / TICK_RATE : (recentKill ? (curTick - recentKill.tick) / TICK_RATE : null);
    if (fireAge !== null) {
      vm.recoil = Math.max(vm.recoil, clamp(1 - fireAge / 0.16, 0, 1));
      vm.muzzleMat.opacity = fireAge < 0.065 ? (1 - fireAge / 0.065) * 0.88 : 0;
      vm.muzzle.material.rotation = (performance.now() * 0.05) % (Math.PI * 2);
    } else {
      vm.recoil = Math.max(0, vm.recoil - dt * 6.0);
      vm.muzzleMat.opacity = 0;
    }
    if (recentKill && recentKill.tick !== this.lastKillToastTick) {
      this.lastKillToastTick = recentKill.tick;
      this._triggerKillFeedback(recentKill);
    }

    // Balanço orgânico de corrida/passos do CS2 + inertia da mira
    const spd = clamp((bundle.lastSpeed || 0) / 5.5, 0, 1);
    vm.bobPhase += dt * (2.2 + spd * 8.6);
    const bobX = Math.cos(vm.bobPhase) * 0.008 * (0.12 + spd * 0.88);
    const bobY = Math.abs(Math.sin(vm.bobPhase)) * -0.010 * (0.12 + spd * 0.88);

    const dYaw = ((bundle.smoothedYaw - vm.lastYaw + 540) % 360) - 180;
    const dPitch = bundle.smoothedPitch - vm.lastPitch;
    vm.lastYaw = bundle.smoothedYaw;
    vm.lastPitch = bundle.smoothedPitch;
    const smoothSway = 1 - Math.exp(-Math.min(dt, 0.1) * 11);
    vm.swayX = lerp(vm.swayX, clamp(-dYaw * 0.0028, -0.022, 0.022), smoothSway);
    vm.swayY = lerp(vm.swayY, clamp(dPitch * 0.0022, -0.018, 0.018), smoothSway);

    vm.swayGroup.position.set(bobX + vm.swayX, bobY + vm.swayY, vm.recoil * 0.032);
    vm.swayGroup.rotation.set(vm.recoil * 0.06, vm.swayX * 0.7, -vm.swayX * 0.5);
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
      const tags = [];
      if (killEv.hs) tags.push(`<span class="is-hs">HEADSHOT</span>`);
      if (killEv.wb) tags.push(`<span class="is-mod">VARADO</span>`);
      if (killEv.blind) tags.push(`<span class="is-mod">CEGO</span>`);
      if (killEv.smoke) tags.push(`<span class="is-mod">NA SMOKE</span>`);
      if (killEv.ns) tags.push(`<span class="is-mod">NO-SCOPE</span>`);
      if (killEv.air) tags.push(`<span class="is-mod">NO AR</span>`);
      if (!tags.length) tags.push(`<span>ELIMINAÇÃO</span>`);
      this.killToastEl.innerHTML = `${tags.join("")}<b>${esc(killEv.target || "")}</b><small>${esc(killEv.weapon || "")}</small>`;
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

    if (key !== this.lastPovKey) {
      this.lastPovKey = key;
      this.lastPovHp = p ? Number(p.hp) : null;
      this.damageFlashAlpha = 0;
    } else if (p && this.lastPovHp !== null && Number(p.hp) < this.lastPovHp - 1) {
      this.damageFlashAlpha = clamp(this.damageFlashAlpha + 0.65, 0, 0.85);
    }
    if (p) this.lastPovHp = Number(p.hp);
    this.damageFlashAlpha = Math.max(0, this.damageFlashAlpha - dt * 2.1);
    if (this.fxDamageEl) this.fxDamageEl.style.opacity = this.damageFlashAlpha.toFixed(3);

    // Efeito de câmera dentro da smoke (abre junto quando uma HE dissipa a smoke ao redor!)
    let smokeCover = 0;
    if (p?.alive) {
      const camP = this.mainCamera.position;
      for (const sm of this.smokePool) {
        if (!sm.grp.visible) continue;
        const d = camP.distanceTo(sm.pos);
        if (d < 3.4) smokeCover = Math.max(smokeCover, clamp(1 - (d - 1.5) / 1.9, 0, 0.94));
      }
      if (smokeCover > 0.02 && this.activeHeBlasts.length) {
        for (const bl of this.activeHeBlasts) {
          const dh = Math.hypot(camP.x - bl.x, camP.y - bl.y, camP.z - bl.z);
          const clearR = 3.2 * bl.amt;
          if (dh < clearR) {
            const cut = clamp(1 - dh / Math.max(0.1, clearR), 0, 1) * bl.amt;
            smokeCover *= (1 - cut * 0.92);
          }
        }
      }
    }
    if (this.fxSmokeEl) this.fxSmokeEl.style.opacity = smokeCover.toFixed(3);

    let flashAlpha = 0;
    if (p?.alive) {
      if (Number(p.flash) > 0.05) flashAlpha = clamp(Number(p.flash) / 3.0, 0, 1) * 0.62;
      if (bundle.worldPos) {
        const fwd = forwardFromAngles(bundle.smoothedYaw, bundle.smoothedPitch);
        for (const ev of (round?.timelineEvents || [])) {
          if (ev.type !== "flash" || (!ev.x && !ev.y)) continue;
          const age = (state.tick - ev.tick) / TICK_RATE;
          if (age < 0 || age > 1.8) continue;
          const fp = sourceToThree(ev.x, ev.y, 0);
          const dx = fp.x - bundle.worldPos.x, dz = fp.z - bundle.worldPos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 28) continue;
          const dot = (dx * fwd.x + dz * fwd.z) / Math.max(0.01, dist);
          if (dot > 0.35) {
            flashAlpha = Math.max(flashAlpha, clamp(1 - age / 1.8, 0, 1) * clamp(1 - dist / 28, 0.2, 1) * dot * 0.50);
          }
        }
      }
    }
    if (this.fxFlashEl) this.fxFlashEl.style.opacity = flashAlpha.toFixed(3);

    const isScoped = Boolean(p?.alive && p.scoped && classifyWeaponProfile(p.weapon).cat === "sniper");
    if (isScoped && !this.lastPovScoped) {
      this.sound.playSpatial("awp_zoom", null, null, 0.48);
    }
    this.lastPovScoped = isScoped;
    if (this.scopeEl) this.scopeEl.hidden = !isScoped;
    if (this.crosshairEl) this.crosshairEl.hidden = isScoped;

    if (this.speedEl && p?.alive) {
      const u = bundle.lastHammerSpeed || 0;
      this.speedEl.hidden = false;
      if (this.speedValEl) this.speedValEl.textContent = String(u);
      if (this.speedStateEl) {
        this.speedStateEl.textContent = p.air ? "No ar" : (Number(p.duck) || 0) >= 0.45 ? "Agachado" : u > 135 ? "Correndo" : u > 18 ? "Andando" : "Parado";
      }
    } else if (this.speedEl) {
      this.speedEl.hidden = true;
    }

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

  _updateProjectedTags(camera, hiddenBundle) {
    if (!this.tagsContainer) return;
    const hideAll = this.viewMode !== "3d" || !this.showNames;
    this.tagsContainer.hidden = hideAll;
    if (hideAll) return;

    const w = this.width || this.canvas.clientWidth || 800;
    const h = this.height || this.canvas.clientHeight || 600;
    const camPos = camera.position;
    const proj = this._tmpProj;
    const chestPos = this._tmpChest;
    const activeKeys = new Set();

    for (const [key, bundle] of this.playerPool.entries()) {
      const p = bundle.playerData;
      if (!p?.alive || !bundle.worldPos || bundle === hiddenBundle) continue;
      chestPos.set(bundle.worldPos.x, bundle.worldPos.y + 1.25, bundle.worldPos.z);
      const dist = camPos.distanceTo(chestPos);

      // X-Ray 100% em hardware GPU com Stencil (NUNCA vaza no agente visível!)
      bundle.xrayGroup.visible = Boolean(
        this.xray &&
        dist >= 2.2 &&
        !(this.camMode === "orbit" && key === this.focusedPlayerKey)
      );
      if (bundle.visOutlineGroup) {
        bundle.visOutlineGroup.visible = dist < 58 && !(this.camMode === "orbit" && key === this.focusedPlayerKey);
      }

      const duck = clamp(Number(p.duck) || 0, 0, 1);
      proj.set(bundle.worldPos.x, bundle.worldPos.y + lerp(2.04, 1.62, duck), bundle.worldPos.z);
      proj.project(camera);
      if (proj.z < -1 || proj.z > 1) continue;

      const sx = (proj.x * 0.5 + 0.5) * w;
      const sy = (-proj.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -20 || sy > h + 20) continue;

      activeKeys.add(key);
      let el = this.hudTagPool.get(key);
      if (!el) {
        el = document.createElement("div");
        el.className = "dt3d-tag";
        el.innerHTML = `<span class="dt3d-tag-name"></span><div class="dt3d-tag-bar"><i></i></div>`;
        this.tagsContainer.appendChild(el);
        this.hudTagPool.set(key, el);
      }
      el.hidden = false;
      el.className = `dt3d-tag side-${p.side === "CT" ? "ct" : "t"}`;
      const hpPct = clamp(Math.round(p.hp || 0), 0, 100);
      const nameEl = el.firstElementChild;
      const barFill = el.lastElementChild.firstElementChild;
      if (nameEl.textContent !== p.name) nameEl.textContent = p.name;
      barFill.style.width = `${hpPct}%`;
      barFill.classList.toggle("is-low", hpPct <= 35);
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.opacity = dist > 55 ? "0.68" : "0.96";
    }

    for (const [key, el] of this.hudTagPool.entries()) {
      if (!activeKeys.has(key)) el.hidden = true;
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
    this.mainCamera.lookAt(this.freeCam.pos.x + forward.x, this.freeCam.pos.y + forward.y, this.freeCam.pos.z + forward.z);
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
    camera.position.set(target.x + dir.x * r, target.y + dir.y * r, target.z + dir.z * r);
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
      if (raw === "free") out.push("free");
      else if (raw !== "auto" && players.some((p) => (p.steamid || p.name) === raw)) { out.push(raw); used.add(raw); }
      else {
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
      sel.addEventListener("change", () => this.setMultiSlot(Number(sel.dataset.multiSelect), sel.value));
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
        const photoUrl = this.getPlayerPhoto(p.name) || "";
        const initials = String(p.name || "?").trim().slice(0, 2).toUpperCase();
        const avatarHtml = photoUrl
          ? `<div class="dt3d-pov-avatar side-${sideCls}" title="${esc(p.name)} · ${p.side === "CT" ? "CT" : "TR"}"><img src="${esc(photoUrl)}" alt="${esc(p.name)}" onerror="this.remove();this.parentElement.textContent='${esc(initials)}';" /></div>`
          : `<div class="dt3d-pov-avatar is-fallback side-${sideCls}" title="${esc(p.name)} · ${p.side === "CT" ? "CT" : "TR"}">${esc(initials)}</div>`;
        this.povCardEl.innerHTML = `
          <button type="button" class="dt3d-pov-nav" data-pov-cycle="-1" title="Jogador anterior">‹</button>
          ${avatarHtml}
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

    const nowMm = performance.now();
    if (this.minimapCtx && (nowMm - this._lastMinimapAt >= 48)) {
      this._lastMinimapAt = nowMm;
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
      for (const p of (state.players || [])) {
        if (!p.alive) continue;
        const pt = this._worldToMinimap(p.x, p.y, this.mapMeta);
        const isFocused = (p.steamid || p.name) === this.focusedPlayerKey;
        const rad = (-p.yaw * Math.PI) / 180;
        ctx.fillStyle = isFocused ? "rgba(255, 255, 255, 0.24)" : (p.side === "CT" ? "rgba(56, 189, 248, 0.14)" : "rgba(245, 158, 11, 0.14)");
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

    this._fpsFrames += 1;
    this._fpsAccum += dt;
    if (this._fpsAccum >= 0.5) {
      this.measuredFps = Math.round(this._fpsFrames / this._fpsAccum);
      this._fpsFrames = 0;
      this._fpsAccum = 0;
      if (typeof window !== "undefined") window.__hltpc3dFps = this.measuredFps;
    }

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
      const nextAspect = w / h;
      if (Math.abs(this.currentFov - this._lastFovApplied) > 0.02 || Math.abs(nextAspect - this._lastAspectApplied) > 0.0005) {
        this._lastFovApplied = this.currentFov;
        this._lastAspectApplied = nextAspect;
        this.mainCamera.fov = this.currentFov;
        this.mainCamera.aspect = nextAspect;
        this.mainCamera.updateProjectionMatrix();
      }
      this.mainCamera.updateMatrixWorld();

      this._syncSpatialAudio(round, state, this.mainCamera);
      this._updateProjectedTags(this.mainCamera, hiddenSelfBundle);

      if (this.skyDome) this.skyDome.position.copy(this.mainCamera.position);

      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, this.mainCamera);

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

    // MODO MULTI-POV
    if (this.tagsContainer) this.tagsContainer.hidden = true;
    const is2x1 = this.multiLayout === "2x1";
    const count = is2x1 ? 2 : 4;
    const slotKeys = this._resolveAutoSlotKeys(state, count);
    this._renderMultiHud(state, slotKeys);

    this.renderer.setScissorTest(true);
    const cols = 2, rows = is2x1 ? 1 : 2;
    const cellW = Math.floor(w / cols), cellH = Math.floor(h / rows);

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
      this.renderer.clear(true, true, true);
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

    this.envRT?.dispose?.();
    this.playerPool.clear();
    this.hudTagPool.clear();
    this.dropSlotMap.clear();
    this.renderer?.dispose?.();
    this.root?.remove();
  }
}

if (typeof window !== "undefined") {
  window.HLTPCDemo3DEngine = Demo3DEngine;
}
