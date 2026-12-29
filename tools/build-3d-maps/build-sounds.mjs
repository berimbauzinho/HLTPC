import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const S2V_EXE =
  process.env.HLTPC_S2V_EXE ||
  "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/s2v-cli/Source2Viewer-CLI.exe";
const CSGO_DIR =
  process.env.HLTPC_CSGO_DIR ||
  "C:/Program Files (x86)/Steam/steamapps/common/Counter-Strike Global Offensive/game/csgo";
const VPK_PATH = path.join(CSGO_DIR, "pak01_dir.vpk");
const SCRATCH = "C:/Users/berna/.gemini/antigravity/brain/c8c704c4-f64e-4d04-ab28-f310f5665409/scratch/sounds_raw";
const OUT_DIR = path.join(REPO_ROOT, "assets", "sounds-3d");

fs.mkdirSync(SCRATCH, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

// Downsample PCM 16-bit WAV para mono 22050 Hz (corta tamanho em ~4x mantendo impacto nítido no WebAudio!)
function downsampleWav(buf, targetRate = 22050, maxSec = 1.6) {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return buf;
  let offset = 12;
  let channels = 1, sampleRate = 44100, bitsPerSample = 16;
  let dataStart = -1, dataLen = 0;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const sz = buf.readUInt32LE(offset + 4);
    if (id === "fmt ") {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      bitsPerSample = buf.readUInt16LE(offset + 22);
    } else if (id === "data") {
      dataStart = offset + 8;
      dataLen = Math.min(sz, buf.length - dataStart);
      break;
    }
    offset += 8 + sz + (sz % 2);
  }
  if (dataStart < 0 || bitsPerSample !== 16) return buf;

  const bytesPerFrame = channels * 2;
  const totalFrames = Math.floor(dataLen / bytesPerFrame);
  const ratio = sampleRate / targetRate;
  const outFrames = Math.min(Math.floor(totalFrames / ratio), Math.floor(targetRate * maxSec));
  const outBuf = Buffer.alloc(44 + outFrames * 2);

  outBuf.write("RIFF", 0);
  outBuf.writeUInt32LE(36 + outFrames * 2, 4);
  outBuf.write("WAVE", 8);
  outBuf.write("fmt ", 12);
  outBuf.writeUInt32LE(16, 16);
  outBuf.writeUInt16LE(1, 20); // PCM
  outBuf.writeUInt16LE(1, 22); // Mono
  outBuf.writeUInt32LE(targetRate, 24);
  outBuf.writeUInt32LE(targetRate * 2, 28);
  outBuf.writeUInt16LE(2, 32);
  outBuf.writeUInt16LE(16, 34);
  outBuf.write("data", 36);
  outBuf.writeUInt32LE(outFrames * 2, 40);

  for (let i = 0; i < outFrames; i += 1) {
    const srcIdx = Math.min(totalFrames - 1, Math.floor(i * ratio));
    let sum = 0;
    for (let ch = 0; ch < channels; ch += 1) {
      sum += buf.readInt16LE(dataStart + srcIdx * bytesPerFrame + ch * 2);
    }
    let val = Math.round(sum / channels);
    // Fade-out suave nos últimos 40ms se foi cortado
    const remain = outFrames - i;
    if (remain < 800 && totalFrames / ratio > outFrames) {
      val = Math.round(val * (remain / 800));
    }
    outBuf.writeInt16LE(Math.max(-32768, Math.min(32767, val)), 44 + i * 2);
  }
  return outBuf;
}

const SOUND_CANDIDATES = [
  { key: "ak47",       paths: ["sounds/weapons/ak47/ak47_01.vsnd_c"], maxSec: 1.2 },
  { key: "m4a4",       paths: ["sounds/weapons/m4a1/m4a1_01.vsnd_c", "sounds/weapons/m4a1/m4a1_02.vsnd_c"], maxSec: 1.2 },
  { key: "m4a1s",      paths: ["sounds/weapons/m4a1/m4a1_silencer_01.vsnd_c"], maxSec: 0.9 },
  { key: "awp",        paths: ["sounds/weapons/awp/awp_01.vsnd_c"], maxSec: 1.5 },
  { key: "glock",      paths: ["sounds/weapons/glock18/glock_01.vsnd_c", "sounds/weapons/glock18/glock18-1.vsnd_c"], maxSec: 0.9 },
  { key: "usp",        paths: ["sounds/weapons/usp/usp_01.vsnd_c", "sounds/weapons/usp/usp1.vsnd_c"], maxSec: 0.9 },
  { key: "deagle",     paths: ["sounds/weapons/deagle/deagle_01.vsnd_c"], maxSec: 1.2 },
  { key: "p250",       paths: ["sounds/weapons/p250/p250_01.vsnd_c"], maxSec: 0.9 },
  { key: "smg",        paths: ["sounds/weapons/mp9/mp9_01.vsnd_c", "sounds/weapons/mac10/mac10_01.vsnd_c"], maxSec: 0.9 },
  { key: "mac10",      paths: ["sounds/weapons/mac10/mac10_01.vsnd_c"], maxSec: 0.9 },
  { key: "famas",      paths: ["sounds/weapons/famas/famas_01.vsnd_c"], maxSec: 1.0 },
  { key: "galil",      paths: ["sounds/weapons/galilar/galil_01.vsnd_c"], maxSec: 1.1 },
  { key: "ssg08",      paths: ["sounds/weapons/ssg08/ssg08_01.vsnd_c"], maxSec: 1.2 },
  { key: "awp_zoom",   paths: ["sounds/weapons/awp/zoom.vsnd_c"], maxSec: 0.45 },
  { key: "knife_draw", paths: ["sounds/weapons/knife/knife_deploy1.vsnd_c"], maxSec: 0.8 },
  { key: "reload",     paths: ["sounds/weapons/ak47/ak47_boltpull.vsnd_c"], maxSec: 0.8 },
  { key: "smoke",      paths: ["sounds/weapons/smokegrenade/smoke_emit.vsnd_c"], maxSec: 1.5 },
  { key: "flash",      paths: ["sounds/weapons/flashbang/flashbang_explode1.vsnd_c"], maxSec: 1.3 },
  { key: "he",         paths: ["sounds/weapons/hegrenade/hegrenade_detonate_02.vsnd_c", "sounds/weapons/hegrenade/hegrenade_detonate_03.vsnd_c"], maxSec: 1.5 },
  { key: "molotov",    paths: ["sounds/weapons/molotov/molotov_detonate_1.vsnd_c", "sounds/weapons/molotov/fire_ignite_1.vsnd_c"], maxSec: 1.5 },
  { key: "c4_beep",    paths: ["sounds/weapons/c4/c4_beep2.vsnd_c"], maxSec: 0.5 },
  { key: "c4_plant",   paths: ["sounds/weapons/c4/c4_plant.vsnd_c"], maxSec: 0.8 },
  { key: "c4_defuse",  paths: ["sounds/weapons/c4/c4_disarmstart.vsnd_c"], maxSec: 1.0 },
  { key: "headshot",   paths: ["sounds/player/headshot_armor_01.vsnd_c", "sounds/player/headshot_noarmor_01.vsnd_c"], maxSec: 0.6 },
  { key: "step_stone1",paths: ["sounds/player/footsteps/concrete_ct_01.vsnd_c"], maxSec: 0.35 },
  { key: "step_stone2",paths: ["sounds/player/footsteps/concrete_ct_02.vsnd_c"], maxSec: 0.35 },
  { key: "step_sand1", paths: ["sounds/player/footsteps/sand_01.vsnd_c"], maxSec: 0.35 },
  { key: "step_sand2", paths: ["sounds/player/footsteps/sand_02.vsnd_c"], maxSec: 0.35 }
];

let totalKB = 0;
for (const item of SOUND_CANDIDATES) {
  let ok = false;
  for (const p of item.paths) {
    const tmp = path.join(SCRATCH, item.key);
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    const r = spawnSync(S2V_EXE, ["-i", VPK_PATH, "--game", CSGO_DIR, "-f", p, "-o", tmp, "-d", "-q"], { windowsHide: true });
    if (r.status === 0) {
      // Acha o .wav gerado
      const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) { const f = walk(full); if (f) return f; }
          else if (e.name.toLowerCase().endsWith(".wav")) return full;
        }
        return null;
      };
      const wavPath = walk(tmp);
      if (wavPath) {
        const compact = downsampleWav(fs.readFileSync(wavPath), 22050, item.maxSec);
        fs.writeFileSync(path.join(OUT_DIR, `${item.key}.wav`), compact);
        const kb = compact.length / 1024;
        totalKB += kb;
        console.log(`[sounds] OK ${item.key.padEnd(12)} ${kb.toFixed(1).padStart(6)} KB  (${p})`);
        ok = true;
        break;
      }
    }
  }
  if (!ok) console.warn(`[sounds] WARN não encontrado: ${item.key}`);
}

fs.rmSync(SCRATCH, { recursive: true, force: true });
console.log(`[sounds] Total extraído: ${totalKB.toFixed(1)} KB em ${OUT_DIR}`);
