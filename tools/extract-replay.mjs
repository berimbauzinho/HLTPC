import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let parser = null;
try { parser = require("@laihoe/demoparser2"); } catch (_) { parser = null; }

const TICK_RATE = 64;
const SAMPLE_STRIDE = 2; // 32 Hz reais -> flicks e movimentação ultra-fluidos em formato delta gzipado

const MAP_META = {
  de_mirage: { label: "Mirage", posX: -3230, posY: 1713, scale: 5.0 },
  de_inferno: { label: "Inferno", posX: -2087, posY: 3870, scale: 4.9 },
  de_dust2: { label: "Dust II", posX: -2476, posY: 3239, scale: 4.4 },
  de_nuke: { label: "Nuke", posX: -3453, posY: 2887, scale: 7.0 },
  de_ancient: { label: "Ancient", posX: -2953, posY: 2164, scale: 5.0 },
  de_anubis: { label: "Anubis", posX: -2796, posY: 3328, scale: 5.22 },
  de_overpass: { label: "Overpass", posX: -4831, posY: 1781, scale: 5.2 },
  de_vertigo: { label: "Vertigo", posX: -3168, posY: 1762, scale: 4.0 },
  de_train: { label: "Train", posX: -2308, posY: 2078, scale: 4.082 },
  de_cache: { label: "Cache", posX: -2000, posY: 3250, scale: 5.5 }
};

const NON_GUN_FIRE_RE = /knife|bayonet|karambit|dagger|c4|smoke|flash|hegrenade|molotov|incgrenade|decoy|grenade/i;

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const bool = (v) => v === true || v === 1 || String(v).toLowerCase() === "true";
const cleanWeapon = (name) => String(name || "").replace(/^weapon_/i, "").replace(/^item_/i, "").replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
const teamSide = (teamNum, teamName) => {
  if (Number(teamNum) === 3) return "CT";
  if (Number(teamNum) === 2) return "T";
  const u = String(teamName || "").toUpperCase();
  if (u === "CT" || u.includes("COUNTER")) return "CT";
  if (u === "TERRORIST" || u === "T") return "T";
  return "";
};

function classifyGrenadeProjectile(rawType) {
  const s = String(rawType || "").toLowerCase();
  if (s.includes("smoke")) return "smoke";
  if (s.includes("flash")) return "flash";
  if (s.includes("molotov") || s.includes("incendiary")) return "fire";
  if (s.includes("hegrenade") || s.includes("he")) return "he";
  if (s.includes("decoy")) return "decoy";
  return "";
}

function estimateCtWinProb({ ctAlive, tAlive, ctHp, tHp, bombPlanted, timeLeftSec }) {
  if (ctAlive === 0 && tAlive > 0) return 0.02;
  if (tAlive === 0 && ctAlive > 0 && !bombPlanted) return 0.98;
  if (tAlive === 0 && ctAlive > 0 && bombPlanted) return timeLeftSec >= 10 ? 0.92 : timeLeftSec >= 5 ? 0.62 : 0.12;
  let logit = (ctAlive - tAlive) * 1.05 + ((ctHp - tHp) / 140) * 0.45;
  if (bombPlanted) {
    logit -= 0.85;
    if (timeLeftSec < 12) logit -= (12 - timeLeftSec) * 0.18;
  } else if (timeLeftSec < 20) {
    logit += (20 - timeLeftSec) * 0.05;
  }
  return Math.max(0.02, Math.min(0.98, 1 / (1 + Math.exp(-logit))));
}

function filterOfficialEvents(events) {
  const sorted = [...events].sort((a, b) => num(a.tick) - num(b.tick));
  const starts = sorted.filter((e) => e.event_name === "begin_new_match");
  let minTick = 0;
  for (let i = starts.length - 1; i >= 0; i -= 1) {
    const startTick = num(starts[i].tick);
    const after = sorted.filter((e) => num(e.tick) >= startTick && e.event_name === "round_end" && !bool(e.is_warmup_period));
    if (after.length >= 2) { minTick = startTick; break; }
  }
  return sorted.filter((e) => num(e.tick) >= minTick && !bool(e.is_warmup_period));
}

export function inflateCompactReplay(data) {
  if (!data || data.v !== 2 || !Array.isArray(data.rounds)) return data;
  const roster = Array.isArray(data.roster) ? data.roster : [];
  const weapons = Array.isArray(data.weapons) ? data.weapons : [""];
  const invDict = Array.isArray(data.invDict) ? data.invDict : [[]];

  const rounds = data.rounds.map((r) => {
    const isDelta = data.enc === "delta";
    const prevByP = new Map();
    const frames = Array.isArray(r.frames) && r.frames.length && Array.isArray(r.frames[0])
      ? r.frames.map((fr) => {
          const [tick, elapsed10, ctProb1000, plantedBit, pTuples] = fr;
          const players = (pTuples || []).map((pt) => {
            const pIdx = pt[0];
            const side = pt[1] === 0 ? "CT" : "T";
            const name = roster[pIdx] || "Jogador";
            if (pt.length <= 3) {
              prevByP.delete(pIdx);
              return { name, side, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hp: 0, alive: false, weapon: "", money: 0, duck: 0, scoped: false, flash: 0, keys: 0, air: false, armor: 0, defuser: false, inv: [] };
            }
            const prev = isDelta ? prevByP.get(pIdx) : null;
            const x = prev ? prev.x + pt[2] : pt[2];
            const y = prev ? prev.y + pt[3] : pt[3];
            const z = prev ? prev.z + pt[4] : pt[4];
            const yaw = prev ? prev.yaw + pt[5] : pt[5];
            const pitch = prev ? prev.pitch + pt[6] : pt[6];
            const hp = pt[7];
            const wIdx = pt[8];
            const money = pt[9] || 0;
            const flags = pt[10] || 0;
            const invIdx = pt[11] || 0;
            if (isDelta) prevByP.set(pIdx, { x, y, z, yaw, pitch });
            const rawInv = invDict[invIdx] || [];
            const inv = Array.isArray(rawInv) ? rawInv.map((idx) => (typeof idx === "number" ? (weapons[idx] || "") : String(idx))).filter(Boolean) : [];
            return {
              name,
              side,
              x,
              y,
              z,
              yaw,
              pitch,
              hp,
              alive: true,
              weapon: weapons[wIdx] || "",
              money,
              keys: flags & 127,
              scoped: Boolean((flags >> 7) & 1),
              duck: ((flags >> 8) & 7) / 7,
              flash: (((flags >> 11) & 31) * 2) / 10,
              air: Boolean((flags >> 16) & 1),
              armor: (flags >> 17) & 3,
              defuser: Boolean((flags >> 19) & 1),
              inv
            };
          });
          return {
            tick,
            elapsedSec: elapsed10 / 10,
            ctProb: ctProb1000 / 1000,
            planted: Boolean(plantedBit),
            players
          };
        })
      : (r.frames || []);

    const shots = Array.isArray(r.shots)
      ? r.shots.map((sh) => (Array.isArray(sh)
          ? {
              tick: sh[0],
              actor: roster[sh[1]] || "",
              side: sh[2] === 0 ? "CT" : "T",
              x: sh[3],
              y: sh[4],
              z: sh[5],
              yaw: sh[6],
              pitch: sh[7],
              weapon: weapons[sh[8]] || ""
            }
          : sh))
      : [];

    const nades = Array.isArray(r.nades)
      ? r.nades.map((nd) => ({
          type: nd.t || nd.type || "he",
          actor: typeof nd.a === "number" ? (roster[nd.a] || "") : (nd.actor || ""),
          side: nd.s === 0 ? "CT" : nd.s === 1 ? "T" : (nd.side || ""),
          pts: nd.p || nd.pts || []
        }))
      : [];

    const equips = Array.isArray(r.equips)
      ? r.equips.map((eq) => (Array.isArray(eq) ? { tick: eq[0], actor: roster[eq[1]] || "", weapon: weapons[eq[2]] || "" } : eq))
      : [];

    const reloads = Array.isArray(r.reloads)
      ? r.reloads.map((rl) => (Array.isArray(rl) ? { tick: rl[0], actor: roster[rl[1]] || "" } : rl))
      : [];

    const drops = Array.isArray(r.drops)
      ? r.drops.map((dr) => (Array.isArray(dr)
          ? { startTick: dr[0], endTick: dr[1], weapon: weapons[dr[2]] || "", x: dr[3], y: dr[4], z: dr[5] }
          : dr))
      : [];

    const plants = Array.isArray(r.plants)
      ? r.plants.map((pl) => (Array.isArray(pl) ? { startTick: pl[0], endTick: pl[1], actor: roster[pl[2]] || "" } : pl))
      : [];

    const defuses = Array.isArray(r.defuses)
      ? r.defuses.map((df) => (Array.isArray(df) ? { startTick: df[0], endTick: df[1], actor: roster[df[2]] || "" } : df))
      : [];

    return { ...r, frames, shots, nades, equips, reloads, drops, plants, defuses };
  });

  return { ...data, rounds };
}

export function extractCompactReplay(filePath, canonicalBySteam = new Map()) {
  const header = parser.parseHeader(filePath) || {};
  const rawMap = String(header.map_name || "de_mirage").toLowerCase();
  const mapInfo = MAP_META[rawMap] || { label: rawMap.replace(/^de_/, ""), posX: 0, posY: 0, scale: 5, autoBounds: true };

  const eventNames = [
    "begin_new_match", "round_freeze_end", "round_end", "player_death",
    "bomb_beginplant", "bomb_abortplant", "bomb_planted",
    "bomb_begindefuse", "bomb_abortdefuse", "bomb_defused", "bomb_exploded",
    "bomb_dropped", "bomb_pickup",
    "smokegrenade_detonate", "inferno_startburn", "hegrenade_detonate", "flashbang_detonate"
  ];
  const allEvents = parser.parseEvents(filePath, eventNames, ["team_name", "X", "Y", "Z"], ["total_rounds_played", "is_warmup_period"]);
  const events = filterOfficialEvents(allEvents);
  const roundEnds = events.filter((e) => e.event_name === "round_end").sort((a, b) => num(a.tick) - num(b.tick));
  if (!roundEnds.length) throw new Error("Sem rounds competitivos.");

  const freezeEnds = events.filter((e) => e.event_name === "round_freeze_end").sort((a, b) => num(a.tick) - num(b.tick));
  const rounds = [];

  for (let i = 0; i < roundEnds.length; i += 1) {
    const endEv = roundEnds[i];
    const endTick = num(endEv.tick);
    const prevEndTick = i > 0 ? num(roundEnds[i - 1].tick) : 0;
    const freezeEv = freezeEnds.find((f) => num(f.tick) > prevEndTick && num(f.tick) < endTick);
    const startTick = freezeEv ? num(freezeEv.tick) : Math.max(prevEndTick + TICK_RATE * 2, endTick - TICK_RATE * 115);

    const rawWinner = String(endEv.winner || "").toUpperCase();
    const winnerSide = rawWinner === "3" || rawWinner === "CT" ? "CT" : rawWinner === "2" || rawWinner === "T" || rawWinner === "TERRORIST" ? "T" : "";

    const roundEvents = events.filter((e) => num(e.tick) >= startTick && num(e.tick) <= endTick && e.event_name !== "round_freeze_end" && e.event_name !== "begin_new_match");
    rounds.push({ number: i + 1, startTick, endTick, winnerSide, reason: String(endEv.reason || ""), ctScoreBefore: 0, tScoreBefore: 0, ctScore: 0, tScore: 0, events: roundEvents, frames: [], swings: [], shots: [], nades: [], equips: [], reloads: [], drops: [], plants: [], defuses: [] });
  }

  // Dicionários compactos de nomes de jogadores, armas e inventários
  const roster = [];
  const rosterIdx = new Map();
  const getRosterIdx = (name) => {
    const k = String(name || "Jogador");
    if (!rosterIdx.has(k)) { rosterIdx.set(k, roster.length); roster.push(k); }
    return rosterIdx.get(k);
  };
  const weapons = [""];
  const weaponIdx = new Map([["", 0]]);
  const getWeaponIdx = (w) => {
    const k = String(w || "");
    if (!weaponIdx.has(k)) { weaponIdx.set(k, weapons.length); weapons.push(k); }
    return weaponIdx.get(k);
  };
  const invDict = [[]];
  const invIdxMap = new Map([["", 0]]);
  const getInvIdx = (rawInv) => {
    if (!Array.isArray(rawInv) || !rawInv.length) return 0;
    const cleaned = rawInv
      .map((item) => cleanWeapon(item))
      .filter((w) => w && !/^knife(\s|$)|karambit|butterfly|bayonet|skeleton|talon|widowmaker|huntsman|tactical|classic|css|flip|gut|falchion|stiletto|ursus|navaja|bowie|kukri|nomad|paracord|survival|canis|cord|outdoor|push|gypsy|dagger/i.test(w))
      .map((w) => getWeaponIdx(w));
    if (!cleaned.length) return 0;
    const key = cleaned.join(",");
    if (!invIdxMap.has(key)) { invIdxMap.set(key, invDict.length); invDict.push(cleaned); }
    return invIdxMap.get(key);
  };

  const findRoundIdxForTick = (tick) => {
    let lo = 0, hi = rounds.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const r = rounds[mid];
      if (tick < r.startTick) hi = mid - 1;
      else if (tick > r.endTick) lo = mid + 1;
      else return mid;
    }
    return -1;
  };

  const wantedTicks = [];
  const tickToRound = new Map();
  rounds.forEach((r, idx) => {
    for (let t = r.startTick; t <= r.endTick; t += SAMPLE_STRIDE) {
      wantedTicks.push(t);
      tickToRound.set(t, idx);
    }
    if (wantedTicks[wantedTicks.length - 1] !== r.endTick) {
      wantedTicks.push(r.endTick);
      tickToRound.set(r.endTick, idx);
    }
  });

  const tickFields = [
    "X", "Y", "Z", "yaw", "pitch", "health", "is_alive", "team_num", "team_name",
    "active_weapon_name", "balance", "duck_amount", "is_scoped", "flash_duration",
    "FORWARD", "BACK", "LEFT", "RIGHT", "DUCK", "JUMP", "is_walking", "is_airborne",
    "inventory", "armor_value", "has_helmet", "has_defuser", "team_rounds_total"
  ];
  const tickRows = parser.parseTicks(filePath, tickFields, wantedTicks);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const frameMap = rounds.map(() => new Map());
  const canonName = (steamid, rawName) => canonicalBySteam.get(String(steamid || "").trim()) || String(rawName || "Jogador");
  const playerSideByRound = rounds.map(() => new Map());
  const roundStartTeamRounds = rounds.map(() => ({ ct: null, t: null }));

  for (const row of tickRows) {
    const tick = num(row.tick);
    const rIdx = tickToRound.get(tick);
    if (rIdx === undefined) continue;
    const side = teamSide(row.team_num, row.team_name);
    if (!side) continue;
    const cname = canonName(row.steamid, row.name);
    const pIdx = getRosterIdx(cname);
    const sideBit = side === "CT" ? 0 : 1;
    playerSideByRound[rIdx].set(pIdx, sideBit);

    // Captura placar oficial de cada lado (CT/T) no início do round diretamente do servidor CS2!
    if (row.team_rounds_total !== undefined && row.team_rounds_total !== null && tick <= rounds[rIdx].startTick + 64) {
      const trt = Math.max(0, Math.round(num(row.team_rounds_total)));
      if (side === "CT" && roundStartTeamRounds[rIdx].ct === null) roundStartTeamRounds[rIdx].ct = trt;
      if (side === "T" && roundStartTeamRounds[rIdx].t === null) roundStartTeamRounds[rIdx].t = trt;
    }

    const alive = row.is_alive !== undefined ? bool(row.is_alive) : num(row.health) > 0;
    const rf = frameMap[rIdx];
    if (!rf.has(tick)) rf.set(tick, []);

    if (!alive) {
      rf.get(tick).push([pIdx, sideBit, 0]);
      continue;
    }

    const x = Math.round(num(row.X));
    const y = Math.round(num(row.Y));
    const z = Math.round(num(row.Z));
    if (x !== 0 || y !== 0) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const wIdx = getWeaponIdx(cleanWeapon(row.active_weapon_name));
    const invIdx = getInvIdx(row.inventory);
    const duckLevel = Math.max(0, Math.min(7, Math.round(num(row.duck_amount) * 7)));
    const scopedBit = bool(row.is_scoped) ? 1 : 0;
    const flashBucket = Math.max(0, Math.min(31, Math.round((num(row.flash_duration) * 10) / 2)));
    let keysMask = 0;
    if (bool(row.FORWARD)) keysMask |= 1;
    if (bool(row.BACK)) keysMask |= 2;
    if (bool(row.LEFT)) keysMask |= 4;
    if (bool(row.RIGHT)) keysMask |= 8;
    if (bool(row.DUCK) || duckLevel >= 3) keysMask |= 16;
    if (bool(row.JUMP)) keysMask |= 32;
    if (bool(row.is_walking)) keysMask |= 64;

    const airBit = bool(row.is_airborne) ? 1 : 0;
    const armorVal = num(row.armor_value);
    const armorBits = armorVal > 0 ? (bool(row.has_helmet) ? 2 : 1) : 0;
    const defuserBit = bool(row.has_defuser) ? 1 : 0;
    // Bit-pack de todos os estados extras em 1 único inteiro
    const flags = keysMask | (scopedBit << 7) | (duckLevel << 8) | (flashBucket << 11) | (airBit << 16) | (armorBits << 17) | (defuserBit << 19);

    const tuple = [
      pIdx,
      sideBit,
      x,
      y,
      z,
      Math.round(num(row.yaw)),
      Math.round(num(row.pitch)),
      Math.max(0, Math.round(num(row.health))),
      wIdx,
      Math.round(num(row.balance)),
      flags
    ];
    if (invIdx) tuple.push(invIdx);
    else if (!flags) tuple.pop();
    rf.get(tick).push(tuple);
  }

  // Calcula placar real por lado em cada round (respeitando Halftime / Overtime!)
  let runningCt = 0, runningT = 0;
  for (let i = 0; i < rounds.length; i += 1) {
    const r = rounds[i];
    if (i > 0) {
      // Detecta troca de lados comparando os jogadores do round atual com o anterior
      let same = 0, swapped = 0;
      for (const [pIdx, curSide] of playerSideByRound[i].entries()) {
        const prevSide = playerSideByRound[i - 1].get(pIdx);
        if (prevSide === undefined) continue;
        if (prevSide === curSide) same += 1;
        else swapped += 1;
      }
      if (swapped > same) {
        [runningCt, runningT] = [runningT, runningCt];
      }
    }
    const srv = roundStartTeamRounds[i];
    const ctBefore = srv.ct !== null ? srv.ct : runningCt;
    const tBefore = srv.t !== null ? srv.t : runningT;
    r.ctScoreBefore = ctBefore;
    r.tScoreBefore = tBefore;
    r.ctScore = ctBefore + (r.winnerSide === "CT" ? 1 : 0);
    r.tScore = tBefore + (r.winnerSide === "T" ? 1 : 0);
    runningCt = r.ctScore;
    runningT = r.tScore;
  }
  const ctScore = rounds.length ? rounds[rounds.length - 1].ctScore : 0;
  const tScore = rounds.length ? rounds[rounds.length - 1].tScore : 0;

  // Captura todos os disparos reais (weapon_fire) filtrados nos rounds oficiais
  try {
    const fireEvents = parser.parseEvent(filePath, "weapon_fire", ["X", "Y", "Z", "yaw", "pitch", "team_name"], ["is_warmup_period"]);
    for (const fe of fireEvents) {
      if (bool(fe.is_warmup_period)) continue;
      const rawWpn = String(fe.weapon || "");
      if (NON_GUN_FIRE_RE.test(rawWpn)) continue;
      const tick = num(fe.tick);
      const rIdx = findRoundIdxForTick(tick);
      if (rIdx < 0) continue;
      const cname = canonName(fe.user_steamid, fe.user_name);
      const pIdx = getRosterIdx(cname);
      const s = teamSide(null, fe.user_team_name);
      const sideBit = s === "CT" ? 0 : s === "T" ? 1 : (playerSideByRound[rIdx].get(pIdx) ?? 0);
      const wIdx = getWeaponIdx(cleanWeapon(rawWpn));
      rounds[rIdx].shots.push([
        tick,
        pIdx,
        sideBit,
        Math.round(num(fe.user_X ?? fe.X)),
        Math.round(num(fe.user_Y ?? fe.Y)),
        Math.round(num(fe.user_Z ?? fe.Z)),
        Math.round(num(fe.user_yaw ?? fe.yaw)),
        Math.round(num(fe.user_pitch ?? fe.pitch)),
        wIdx
      ]);
    }
  } catch {
    // Fallback silencioso se alguma demo antiga não tiver weapon_fire
  }

  // Captura trajetórias de granadas em voo (parseGrenades) amostradas a cada 4 ticks enquanto voam
  try {
    const rawGrens = parser.parseGrenades(filePath) || [];
    const activeByRoundEnt = new Map();
    for (const g of rawGrens) {
      if (g.x === null || g.y === null || g.z === null || g.x === undefined) continue;
      const tick = num(g.tick);
      const rIdx = findRoundIdxForTick(tick);
      if (rIdx < 0) continue;
      const gType = classifyGrenadeProjectile(g.grenade_type);
      if (!gType) continue;

      const key = `${rIdx}:${g.grenade_entity_id}:${gType}`;
      const gx = Math.round(num(g.x));
      const gy = Math.round(num(g.y));
      const gz = Math.round(num(g.z));

      let segs = activeByRoundEnt.get(key);
      if (!segs) { segs = []; activeByRoundEnt.set(key, segs); }
      let cur = segs[segs.length - 1];
      if (!cur || tick - cur.lastTick > 24) {
        const cname = canonName(g.steamid, g.name);
        const pIdx = getRosterIdx(cname);
        const sideBit = playerSideByRound[rIdx].get(pIdx) ?? 0;
        cur = { t: gType, a: pIdx, s: sideBit, p: [[tick, gx, gy, gz]], lastTick: tick, lastMoveTick: tick, lx: gx, ly: gy, lz: gz };
        segs.push(cur);
      } else {
        const moved = Math.abs(gx - cur.lx) + Math.abs(gy - cur.ly) + Math.abs(gz - cur.lz) >= 3;
        if (moved) {
          cur.lastMoveTick = tick;
          cur.lx = gx; cur.ly = gy; cur.lz = gz;
        }
        cur.lastTick = tick;
        // Só grava pontos enquanto a granada ainda está voando (corta após ficar parada > 20 ticks!)
        if (tick - cur.lastMoveTick <= 20 && tick - cur.p[cur.p.length - 1][0] >= SAMPLE_STRIDE) {
          cur.p.push([tick, gx, gy, gz]);
        }
      }
    }

    for (const [key, segs] of activeByRoundEnt.entries()) {
      const rIdx = Number(key.split(":")[0]);
      for (const seg of segs) {
        if (seg.p.length >= 2) {
          rounds[rIdx].nades.push({ t: seg.t, a: seg.a, s: seg.s, p: seg.p });
        }
      }
    }
  } catch {
    // Fallback silencioso
  }

  // Captura eventos reais de saque de arma (item_equip) e recarga (weapon_reload)
  try {
    const eqEvents = parser.parseEvent(filePath, "item_equip", [], ["is_warmup_period"]);
    for (const eq of eqEvents) {
      if (bool(eq.is_warmup_period)) continue;
      const tick = num(eq.tick);
      const rIdx = findRoundIdxForTick(tick);
      if (rIdx < 0) continue;
      const pIdx = getRosterIdx(canonName(eq.user_steamid, eq.user_name));
      const wIdx = getWeaponIdx(cleanWeapon(eq.item));
      rounds[rIdx].equips.push([tick, pIdx, wIdx]);
    }
  } catch { /* fallback */ }

  try {
    const rlEvents = parser.parseEvent(filePath, "weapon_reload", [], ["is_warmup_period"]);
    for (const rl of rlEvents) {
      if (bool(rl.is_warmup_period)) continue;
      const tick = num(rl.tick);
      const rIdx = findRoundIdxForTick(tick);
      if (rIdx < 0) continue;
      const pIdx = getRosterIdx(canonName(rl.user_steamid, rl.user_name));
      rounds[rIdx].reloads.push([tick, pIdx]);
    }
  } catch { /* fallback */ }

  // Captura armas dropadas no chão (parseWeapons -> arma longe do dono > 65u ou dono morto!)
  try {
    const rawWpns = parser.parseWeapons(filePath) || [];
    const byRoundEnt = new Map();
    const playerPosByRoundTick = rounds.map((r, idx) => {
      const m = new Map();
      for (const [tk, tuples] of frameMap[idx].entries()) {
        const pm = new Map();
        for (const pt of tuples) {
          if (pt.length > 3) pm.set(pt[0], [pt[2], pt[3]]);
        }
        m.set(tk, pm);
      }
      return m;
    });
    for (let i = 0; i < rawWpns.length; i += 1) {
      const w = rawWpns[i];
      if (w.x === null || w.y === null || w.z === null || w.x === undefined) continue;
      const rawName = String(w.weapon || "");
      if (/knife|bayonet|karambit|dagger/i.test(rawName)) continue;
      const tick = num(w.tick);
      if (tick % 8 !== 0) continue; // amostra 8 Hz para armas no chão (super rápido e leve!)
      const rIdx = findRoundIdxForTick(tick);
      if (rIdx < 0) continue;
      const wx = Math.round(num(w.x)), wy = Math.round(num(w.y)), wz = Math.round(num(w.z));
      if (wx === 0 && wy === 0) continue;
      // Verifica se algum jogador vivo está segurando essa arma (distância < 65u)
      const snapTick = rounds[rIdx].startTick + Math.round((tick - rounds[rIdx].startTick) / SAMPLE_STRIDE) * SAMPLE_STRIDE;
      const pm = playerPosByRoundTick[rIdx].get(snapTick);
      let heldBySomeone = false;
      if (pm) {
        for (const [px, py] of pm.values()) {
          if (Math.abs(px - wx) < 55 && Math.abs(py - wy) < 55) { heldBySomeone = true; break; }
        }
      }
      if (heldBySomeone) continue;
      const key = `${rIdx}:${w.entity_id}`;
      let cur = byRoundEnt.get(key);
      if (!cur) {
        cur = { rIdx, startTick: tick, endTick: tick, wIdx: getWeaponIdx(cleanWeapon(rawName)), x: wx, y: wy, z: wz };
        byRoundEnt.set(key, cur);
      } else {
        cur.endTick = tick;
        cur.x = wx; cur.y = wy; cur.z = wz;
      }
    }
    for (const d of byRoundEnt.values()) {
      if (d.endTick - d.startTick >= 24) {
        rounds[d.rIdx].drops.push([d.startTick, d.endTick, d.wIdx, d.x, d.y, d.z]);
      }
    }
  } catch { /* fallback */ }

  const playerStats = new Map();
  const ensureP = (id, name, side) => {
    const cname = canonName(id, name);
    const key = id || cname;
    if (!playerStats.has(key)) playerStats.set(key, { name: cname, side, kills: 0, deaths: 0, assists: 0, headshots: 0, openingKills: 0, openingDeaths: 0, mk2: 0, mk3: 0, mk4: 0, mk5: 0, wpa: 0 });
    return playerStats.get(key);
  };

  const allSwings = [];
  rounds.forEach((round, rIdx) => {
    const sortedTicks = [...frameMap[rIdx].keys()].sort((a, b) => a - b);
    const plantEv = round.events.find((e) => e.event_name === "bomb_planted");
    const plantTick = plantEv ? num(plantEv.tick) : null;
    round.durationSec = Math.round(Math.max(1, (round.endTick - round.startTick) / TICK_RATE));

    const frameProbs = [];
    const prevByP = new Map();
    round.frames = sortedTicks.map((tick) => {
      const pTuples = frameMap[rIdx].get(tick);
      let ctAlive = 0, tAlive = 0, ctHp = 0, tHp = 0;
      const encodedTuples = pTuples.map((pt) => {
        const pIdx = pt[0];
        if (pt.length <= 3) {
          prevByP.delete(pIdx);
          return pt;
        }
        if (pt[1] === 0) { ctAlive += 1; ctHp += pt[7]; }
        else { tAlive += 1; tHp += pt[7]; }
        const prev = prevByP.get(pIdx);
        const x = pt[2], y = pt[3], z = pt[4], yaw = pt[5], pitch = pt[6];
        const out = prev
          ? [pIdx, pt[1], x - prev.x, y - prev.y, z - prev.z, yaw - prev.yaw, pitch - prev.pitch, pt[7], pt[8], pt[9]]
          : [pIdx, pt[1], x, y, z, yaw, pitch, pt[7], pt[8], pt[9]];
        if (pt.length > 11 && pt[11]) {
          out.push(pt[10] || 0, pt[11]);
        } else if (pt.length > 10 && pt[10]) {
          out.push(pt[10]);
        }
        prevByP.set(pIdx, { x, y, z, yaw, pitch });
        return out;
      });
      const planted = plantTick !== null && tick >= plantTick;
      const elapsedSec = Math.max(0, (tick - round.startTick) / TICK_RATE);
      const timeLeftSec = planted ? Math.max(0, 40 - (tick - plantTick) / TICK_RATE) : Math.max(0, 115 - elapsedSec);
      const ctProb = Math.round(estimateCtWinProb({ ctAlive, tAlive, ctHp, tHp, bombPlanted: planted, timeLeftSec }) * 1000) / 1000;
      frameProbs.push({ tick, ctProb });
      return [tick, Math.round(elapsedSec * 10), Math.round(ctProb * 1000), planted ? 1 : 0, encodedTuples];
    });

    const probAtTick = (targetTick) => {
      if (!frameProbs.length) return 0.5;
      let lo = 0, hi = frameProbs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (frameProbs[mid].tick <= targetTick) lo = mid;
        else hi = mid - 1;
      }
      return frameProbs[lo].ctProb;
    };

    const killsInRound = new Map();
    let firstKill = false;
    round.timelineEvents = [];

    // Intervalos reais de plantando C4 (digitando) e desarmando C4
    let openPlant = null;
    let openDefuse = null;
    let openBombDrop = null;

    for (const ev of round.events) {
      const tick = num(ev.tick);
      const sec = Math.round(Math.max(0, (tick - round.startTick) / TICK_RATE) * 10) / 10;
      if (ev.event_name === "bomb_beginplant") {
        const actor = canonName(ev.user_steamid, ev.user_name);
        if (openPlant) round.plants.push([openPlant.startTick, Math.min(tick, openPlant.startTick + 210), openPlant.pIdx]);
        openPlant = { startTick: tick, pIdx: getRosterIdx(actor) };
        continue;
      } else if (ev.event_name === "bomb_abortplant") {
        if (openPlant) {
          round.plants.push([openPlant.startTick, tick, openPlant.pIdx]);
          openPlant = null;
        }
        continue;
      } else if (ev.event_name === "bomb_begindefuse") {
        const actor = canonName(ev.user_steamid, ev.user_name);
        if (openDefuse) round.defuses.push([openDefuse.startTick, tick, openDefuse.pIdx]);
        openDefuse = { startTick: tick, pIdx: getRosterIdx(actor) };
        continue;
      } else if (ev.event_name === "bomb_abortdefuse") {
        if (openDefuse) {
          round.defuses.push([openDefuse.startTick, tick, openDefuse.pIdx]);
          openDefuse = null;
        }
        continue;
      } else if (ev.event_name === "bomb_dropped") {
        openBombDrop = { startTick: tick, x: Math.round(num(ev.user_X ?? ev.X)), y: Math.round(num(ev.user_Y ?? ev.Y)), z: Math.round(num(ev.user_Z ?? ev.Z)) };
        continue;
      } else if (ev.event_name === "bomb_pickup") {
        if (openBombDrop && tick - openBombDrop.startTick >= 16) {
          round.drops.push([openBombDrop.startTick, tick, getWeaponIdx("C4"), openBombDrop.x, openBombDrop.y, openBombDrop.z]);
        }
        openBombDrop = null;
        continue;
      }
      if (ev.event_name === "player_death") {
        const aName = canonName(ev.attacker_steamid, ev.attacker_name);
        const vName = canonName(ev.user_steamid, ev.user_name);
        const aSide = teamSide(null, ev.attacker_team_name);
        const vSide = teamSide(null, ev.user_team_name);
        const weapon = cleanWeapon(ev.weapon);
        const hs = bool(ev.headshot);
        const wb = num(ev.penetrated) > 0;
        const blind = bool(ev.attackerblind);
        const smoke = bool(ev.thrusmoke);
        const ns = bool(ev.noscope);
        const air = bool(ev.attackerinair);
        const flash = bool(ev.assistedflash);
        const assister = ev.assister_name ? canonName(ev.assister_steamid, ev.assister_name) : "";
        const suicide = !ev.attacker_name || aName === vName;
        const beforeProb = probAtTick(tick - SAMPLE_STRIDE * 2);
        const afterProb = probAtTick(tick + SAMPLE_STRIDE * 2);
        const gain = aSide === "CT" ? afterProb - beforeProb : aSide === "T" ? beforeProb - afterProb : 0;

        if (ev.user_name) {
          const vp = ensureP(String(ev.user_steamid || ""), vName, vSide);
          vp.deaths += 1;
          vp.wpa -= Math.max(0, gain);
        }
        if (ev.attacker_name && aName !== vName) {
          const ap = ensureP(String(ev.attacker_steamid || ""), aName, aSide);
          ap.kills += 1;
          if (hs) ap.headshots += 1;
          ap.wpa += Math.max(0, gain) * (flash ? 0.75 : 1);
          const kKey = String(ev.attacker_steamid || aName);
          killsInRound.set(kKey, (killsInRound.get(kKey) || 0) + 1);
          if (!firstKill) {
            firstKill = true;
            ap.openingKills += 1;
            if (ev.user_name) ensureP(String(ev.user_steamid || ""), vName, vSide).openingDeaths += 1;
          }
        }
        if (ev.assister_name) {
          const asp = ensureP(String(ev.assister_steamid || ""), assister, aSide);
          asp.assists += 1;
          if (flash) asp.wpa += Math.max(0, gain) * 0.25;
        }
        const item = {
          type: "kill", round: round.number, tick, sec, side: aSide || "CT", actor: aName, target: vName, weapon, hs,
          x: Math.round(num(ev.user_X ?? ev.X)), y: Math.round(num(ev.user_Y ?? ev.Y)), z: Math.round(num(ev.user_Z ?? ev.Z)),
          beforeProb: Math.round((aSide === "T" ? 1 - beforeProb : beforeProb) * 1000) / 1000,
          afterProb: Math.round((aSide === "T" ? 1 - afterProb : afterProb) * 1000) / 1000,
          swingPp: Math.round(Math.abs(gain) * 1000) / 10,
          label: `${aName} eliminou ${vName}${weapon ? ` (${weapon})` : ""}${hs ? " · HS" : ""}`
        };
        if (wb) item.wb = true;
        if (blind) item.blind = true;
        if (smoke) item.smoke = true;
        if (ns) item.ns = true;
        if (air) item.air = true;
        if (assister) item.assister = assister;
        if (flash) item.assistFlash = true;
        if (suicide) item.suicide = true;
        round.timelineEvents.push(item);
        if (item.swingPp >= 10) { round.swings.push(item); allSwings.push(item); }
      } else if (["bomb_planted", "bomb_defused", "bomb_exploded"].includes(ev.event_name)) {
        if (ev.event_name === "bomb_planted" && openPlant) {
          round.plants.push([openPlant.startTick, tick, openPlant.pIdx]);
          openPlant = null;
        }
        if (ev.event_name === "bomb_defused" && openDefuse) {
          round.defuses.push([openDefuse.startTick, tick, openDefuse.pIdx]);
          openDefuse = null;
        }
        if (ev.event_name === "bomb_planted") openBombDrop = null;
        const beforeProb = probAtTick(tick - SAMPLE_STRIDE * 2);
        const afterProb = probAtTick(tick + SAMPLE_STRIDE * 2);
        const side = ev.event_name === "bomb_defused" ? "CT" : "T";
        const delta = side === "CT" ? afterProb - beforeProb : beforeProb - afterProb;
        const actor = canonName(ev.user_steamid, ev.user_name || side);
        const label = ev.event_name === "bomb_planted" ? `${actor} plantou a C4` : ev.event_name === "bomb_defused" ? `${actor} desarmou a C4` : "C4 explodiu";
        const item = {
          type: ev.event_name, round: round.number, tick, sec, side, actor,
          x: Math.round(num(ev.user_X ?? ev.X)), y: Math.round(num(ev.user_Y ?? ev.Y)), z: Math.round(num(ev.user_Z ?? ev.Z)),
          beforeProb: Math.round((side === "T" ? 1 - beforeProb : beforeProb) * 1000) / 1000,
          afterProb: Math.round((side === "T" ? 1 - afterProb : afterProb) * 1000) / 1000,
          swingPp: Math.round(Math.abs(delta) * 1000) / 10,
          label
        };
        round.timelineEvents.push(item);
        if (item.swingPp >= 8) { round.swings.push(item); allSwings.push(item); }
      } else if (["smokegrenade_detonate", "inferno_startburn", "hegrenade_detonate", "flashbang_detonate"].includes(ev.event_name)) {
        round.timelineEvents.push({
          type: ev.event_name === "smokegrenade_detonate" ? "smoke" : ev.event_name === "inferno_startburn" ? "fire" : ev.event_name === "hegrenade_detonate" ? "he" : "flash",
          round: round.number, tick, sec,
          side: teamSide(null, ev.user_team_name) || "",
          x: Math.round(num(ev.x ?? ev.X)), y: Math.round(num(ev.y ?? ev.Y)), z: Math.round(num(ev.z ?? ev.Z)),
          durationSec: ev.event_name === "smokegrenade_detonate" ? 18 : ev.event_name === "inferno_startburn" ? 7 : 1.5
        });
      }
    }

    if (openPlant) round.plants.push([openPlant.startTick, Math.min(round.endTick, openPlant.startTick + 210), openPlant.pIdx]);
    if (openDefuse) round.defuses.push([openDefuse.startTick, round.endTick, openDefuse.pIdx]);
    if (openBombDrop && round.endTick - openBombDrop.startTick >= 16) {
      round.drops.push([openBombDrop.startTick, round.endTick, getWeaponIdx("C4"), openBombDrop.x, openBombDrop.y, openBombDrop.z]);
    }

    killsInRound.forEach((c, k) => {
      const p = playerStats.get(k);
      if (!p) return;
      if (c >= 5) p.mk5 += 1; else if (c === 4) p.mk4 += 1; else if (c === 3) p.mk3 += 1; else if (c === 2) p.mk2 += 1;
    });
    delete round.events;
  });

  const players = [...playerStats.values()]
    .map((p) => ({ ...p, hsPct: p.kills ? Math.round((p.headshots / p.kills) * 1000) / 10 : 0, wpa: Math.round(p.wpa * 100) / 100 }))
    .sort((a, b) => b.wpa - a.wpa || b.kills - a.kills);
  allSwings.sort((a, b) => b.swingPp - a.swingPp);

  return {
    v: 2,
    enc: "delta",
    fileName: typeof filePath === "string" ? path.basename(filePath) : "",
    sampleStride: SAMPLE_STRIDE,
    mapName: rawMap,
    mapLabel: mapInfo.label,
    mapMeta: mapInfo.autoBounds && Number.isFinite(minX) ? { ...mapInfo, bounds: { minX: minX - 240, maxX: maxX + 240, minY: minY - 240, maxY: maxY + 240 } } : mapInfo,
    ctScore,
    tScore,
    roster,
    weapons,
    invDict,
    rounds,
    players,
    swings: allSwings.slice(0, 35)
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const [demPath, outBase, identitiesPath] = process.argv.slice(2);
  if (!demPath || !outBase) { console.error("Usage: node tools/extract-replay.mjs <in.dem> <out.replay.gz|out.b64> [identities.json]"); process.exit(1); }
  const idMap = new Map();
  if (identitiesPath && fs.existsSync(identitiesPath)) {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(identitiesPath, "utf8")))) idMap.set(k, v);
  }
  const demInput = demPath.endsWith(".gz") ? zlib.gunzipSync(fs.readFileSync(demPath)) : demPath;
  const replay = extractCompactReplay(demInput, idMap);
  if (demPath.endsWith(".gz")) replay.fileName = path.basename(demPath, ".gz");
  const jsonBuf = Buffer.from(JSON.stringify(replay), "utf8");
  const gzBuf = zlib.gzipSync(jsonBuf, { level: 9 });
  fs.mkdirSync(path.dirname(path.resolve(outBase)), { recursive: true });
  if (outBase.endsWith(".gz")) {
    fs.writeFileSync(outBase, gzBuf);
  } else {
    fs.writeFileSync(outBase, gzBuf.toString("base64"), "utf8");
  }
  const totalShots = replay.rounds.reduce((s, r) => s + (r.shots?.length || 0), 0);
  const totalNades = replay.rounds.reduce((s, r) => s + (r.nades?.length || 0), 0);
  const totalEquips = replay.rounds.reduce((s, r) => s + (r.equips?.length || 0), 0);
  const totalReloads = replay.rounds.reduce((s, r) => s + (r.reloads?.length || 0), 0);
  const totalDrops = replay.rounds.reduce((s, r) => s + (r.drops?.length || 0), 0);
  console.log(JSON.stringify({ mapName: replay.mapName, rounds: replay.rounds.length, shots: totalShots, nades: totalNades, equips: totalEquips, reloads: totalReloads, drops: totalDrops, rawKB: Math.round(jsonBuf.byteLength / 1024), gzKB: Math.round(gzBuf.byteLength / 1024) }));
}
