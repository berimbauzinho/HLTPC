import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const parser = require("@laihoe/demoparser2");

const TICK_RATE = 64;
const SAMPLE_STRIDE = 16; // 4 FPS reais -> super leve (~120-250 KB gzip) e fluido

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

export function extractCompactReplay(filePath, canonicalBySteam = new Map()) {
  const header = parser.parseHeader(filePath) || {};
  const rawMap = String(header.map_name || "de_mirage").toLowerCase();
  const mapInfo = MAP_META[rawMap] || { label: rawMap.replace(/^de_/, ""), posX: 0, posY: 0, scale: 5, autoBounds: true };

  const eventNames = [
    "begin_new_match", "round_freeze_end", "round_end", "player_death",
    "bomb_planted", "bomb_defused", "bomb_exploded",
    "smokegrenade_detonate", "inferno_startburn", "hegrenade_detonate", "flashbang_detonate"
  ];
  const allEvents = parser.parseEvents(filePath, eventNames, ["team_name", "X", "Y"], ["total_rounds_played", "is_warmup_period"]);
  const events = filterOfficialEvents(allEvents);
  const roundEnds = events.filter((e) => e.event_name === "round_end").sort((a, b) => num(a.tick) - num(b.tick));
  if (!roundEnds.length) throw new Error("Sem rounds competitivos.");

  const freezeEnds = events.filter((e) => e.event_name === "round_freeze_end").sort((a, b) => num(a.tick) - num(b.tick));
  const rounds = [];
  let ctScore = 0, tScore = 0;

  for (let i = 0; i < roundEnds.length; i += 1) {
    const endEv = roundEnds[i];
    const endTick = num(endEv.tick);
    const prevEndTick = i > 0 ? num(roundEnds[i - 1].tick) : 0;
    const freezeEv = freezeEnds.find((f) => num(f.tick) > prevEndTick && num(f.tick) < endTick);
    const startTick = freezeEv ? num(freezeEv.tick) : Math.max(prevEndTick + TICK_RATE * 2, endTick - TICK_RATE * 115);

    const rawWinner = String(endEv.winner || "").toUpperCase();
    const winnerSide = rawWinner === "3" || rawWinner === "CT" ? "CT" : rawWinner === "2" || rawWinner === "T" || rawWinner === "TERRORIST" ? "T" : "";
    if (winnerSide === "CT") ctScore += 1;
    else if (winnerSide === "T") tScore += 1;

    const roundEvents = events.filter((e) => num(e.tick) >= startTick && num(e.tick) <= endTick && e.event_name !== "round_freeze_end" && e.event_name !== "begin_new_match");
    rounds.push({ number: i + 1, startTick, endTick, winnerSide, reason: String(endEv.reason || ""), ctScore, tScore, events: roundEvents, frames: [], swings: [] });
  }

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

  const tickRows = parser.parseTicks(filePath, ["X", "Y", "Z", "yaw", "pitch", "health", "is_alive", "team_num", "team_name", "active_weapon_name", "balance"], wantedTicks);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const frameMap = rounds.map(() => new Map());
  const canonName = (steamid, rawName) => canonicalBySteam.get(String(steamid || "").trim()) || String(rawName || "Jogador");

  for (const row of tickRows) {
    const tick = num(row.tick);
    const rIdx = tickToRound.get(tick);
    if (rIdx === undefined) continue;
    const side = teamSide(row.team_num, row.team_name);
    if (!side) continue;
    const x = Math.round(num(row.X));
    const y = Math.round(num(row.Y));
    const z = Math.round(num(row.Z));
    if (x !== 0 || y !== 0) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const rf = frameMap[rIdx];
    if (!rf.has(tick)) rf.set(tick, []);
    rf.get(tick).push({
      name: canonName(row.steamid, row.name),
      side,
      x,
      y,
      z,
      yaw: Math.round(num(row.yaw)),
      pitch: Math.round(num(row.pitch)),
      hp: Math.max(0, Math.round(num(row.health))),
      alive: row.is_alive !== undefined ? bool(row.is_alive) : num(row.health) > 0,
      weapon: cleanWeapon(row.active_weapon_name),
      money: Math.round(num(row.balance))
    });
  }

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

    round.frames = sortedTicks.map((tick) => {
      const players = frameMap[rIdx].get(tick);
      let ctAlive = 0, tAlive = 0, ctHp = 0, tHp = 0;
      for (const p of players) {
        if (p.alive) {
          if (p.side === "CT") { ctAlive += 1; ctHp += p.hp; }
          else { tAlive += 1; tHp += p.hp; }
        }
      }
      const planted = plantTick !== null && tick >= plantTick;
      const elapsedSec = Math.round(Math.max(0, (tick - round.startTick) / TICK_RATE) * 10) / 10;
      const timeLeftSec = planted ? Math.max(0, 40 - (tick - plantTick) / TICK_RATE) : Math.max(0, 115 - elapsedSec);
      const ctProb = Math.round(estimateCtWinProb({ ctAlive, tAlive, ctHp, tHp, bombPlanted: planted, timeLeftSec }) * 1000) / 1000;
      return { tick, elapsedSec, players, ctProb, planted };
    });

    const probAtTick = (targetTick) => {
      if (!round.frames.length) return 0.5;
      let closest = round.frames[0];
      for (const f of round.frames) {
        if (f.tick <= targetTick) closest = f; else break;
      }
      return closest.ctProb;
    };

    const killsInRound = new Map();
    let firstKill = false;
    round.timelineEvents = [];

    for (const ev of round.events) {
      const tick = num(ev.tick);
      const sec = Math.round(Math.max(0, (tick - round.startTick) / TICK_RATE) * 10) / 10;
      if (ev.event_name === "player_death") {
        const aName = canonName(ev.attacker_steamid, ev.attacker_name);
        const vName = canonName(ev.user_steamid, ev.user_name);
        const aSide = teamSide(null, ev.attacker_team_name);
        const vSide = teamSide(null, ev.user_team_name);
        const weapon = cleanWeapon(ev.weapon);
        const hs = bool(ev.headshot);
        const flash = bool(ev.assistedflash);
        const beforeProb = probAtTick(tick - SAMPLE_STRIDE);
        const afterProb = probAtTick(tick + SAMPLE_STRIDE);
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
          const asp = ensureP(String(ev.assister_steamid || ""), canonName(ev.assister_steamid, ev.assister_name), aSide);
          asp.assists += 1;
          if (flash) asp.wpa += Math.max(0, gain) * 0.25;
        }
        const item = {
          type: "kill", round: round.number, tick, sec, side: aSide || "CT", actor: aName, target: vName, weapon, hs,
          x: Math.round(num(ev.user_X ?? ev.X)), y: Math.round(num(ev.user_Y ?? ev.Y)),
          beforeProb: Math.round((aSide === "T" ? 1 - beforeProb : beforeProb) * 1000) / 1000,
          afterProb: Math.round((aSide === "T" ? 1 - afterProb : afterProb) * 1000) / 1000,
          swingPp: Math.round(Math.abs(gain) * 1000) / 10,
          label: `${aName} eliminou ${vName}${weapon ? ` (${weapon})` : ""}${hs ? " · HS" : ""}`
        };
        round.timelineEvents.push(item);
        if (item.swingPp >= 10) { round.swings.push(item); allSwings.push(item); }
      } else if (["bomb_planted", "bomb_defused", "bomb_exploded"].includes(ev.event_name)) {
        const beforeProb = probAtTick(tick - SAMPLE_STRIDE);
        const afterProb = probAtTick(tick + SAMPLE_STRIDE);
        const side = ev.event_name === "bomb_defused" ? "CT" : "T";
        const delta = side === "CT" ? afterProb - beforeProb : beforeProb - afterProb;
        const actor = canonName(ev.user_steamid, ev.user_name || side);
        const label = ev.event_name === "bomb_planted" ? `${actor} plantou a C4` : ev.event_name === "bomb_defused" ? `${actor} desarmou a C4` : "C4 explodiu";
        const item = {
          type: ev.event_name, round: round.number, tick, sec, side, actor,
          x: Math.round(num(ev.user_X ?? ev.X)), y: Math.round(num(ev.user_Y ?? ev.Y)),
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
          x: Math.round(num(ev.x ?? ev.X)), y: Math.round(num(ev.y ?? ev.Y)),
          durationSec: ev.event_name === "smokegrenade_detonate" ? 18 : ev.event_name === "inferno_startburn" ? 7 : 1.5
        });
      }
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
    fileName: path.basename(filePath),
    sampleStride: SAMPLE_STRIDE,
    mapName: rawMap,
    mapLabel: mapInfo.label,
    mapMeta: mapInfo.autoBounds && Number.isFinite(minX) ? { ...mapInfo, bounds: { minX: minX - 240, maxX: maxX + 240, minY: minY - 240, maxY: maxY + 240 } } : mapInfo,
    ctScore,
    tScore,
    rounds,
    players,
    swings: allSwings.slice(0, 35)
  };
}

if (process.argv[1] && process.argv[1].endsWith("extract-replay.mjs")) {
  const [demPath, outBase, identitiesPath] = process.argv.slice(2);
  if (!demPath || !outBase) { console.error("Usage: node tools/extract-replay.mjs <in.dem> <out.b64> [identities.json]"); process.exit(1); }
  const idMap = new Map();
  if (identitiesPath && fs.existsSync(identitiesPath)) {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(identitiesPath, "utf8")))) idMap.set(k, v);
  }
  const replay = extractCompactReplay(demPath, idMap);
  const jsonBuf = Buffer.from(JSON.stringify(replay), "utf8");
  const gzBuf = zlib.gzipSync(jsonBuf, { level: 9 });
  fs.mkdirSync(path.dirname(outBase), { recursive: true });
  fs.writeFileSync(outBase, gzBuf.toString("base64"), "utf8");
  console.log(JSON.stringify({ mapName: replay.mapName, rounds: replay.rounds.length, rawKB: Math.round(jsonBuf.byteLength / 1024), gzKB: Math.round(gzBuf.byteLength / 1024), b64KB: Math.round((gzBuf.toString("base64").length) / 1024) }));
}
