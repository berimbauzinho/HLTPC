import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { inflateCompactReplay } from "./extract-replay.mjs";

const TRADE_WINDOW_SEC = 5.0;
const TRADE_OPP_MAX_DIST = 750; // ~19m in CS2 Hammer units (1 unit = 0.0254m)
const HAMMER_TO_METERS = 0.0254;

const WEAPON_LABELS = {
  ak47: "AK-47",
  m4a1: "M4A4",
  "m4a1 silencer": "M4A1-S",
  awp: "AWP",
  deagle: "Desert Eagle",
  glock: "Glock-18",
  "usp silencer": "USP-S",
  hkp2000: "P2000",
  p250: "P250",
  fiveseven: "Five-SeveN",
  tec9: "Tec-9",
  cz75a: "CZ75-Auto",
  elite: "Dual Berettas",
  revolver: "R8 Revolver",
  galilar: "Galil AR",
  famas: "FAMAS",
  sg556: "SG 553",
  aug: "AUG",
  ssg08: "SSG 08",
  scar20: "SCAR-20",
  g3sg1: "G3SG1",
  mp9: "MP9",
  mac10: "MAC-10",
  mp7: "MP7",
  mp5sd: "MP5-SD",
  ump45: "UMP-45",
  p90: "P90",
  bizon: "PP-Bizon",
  xm1014: "XM1014",
  mag7: "MAG-7",
  nova: "Nova",
  sawedoff: "Sawed-Off",
  m249: "M249",
  negev: "Negev",
  hegrenade: "HE Grenade",
  inferno: "Molotov / Inc.",
  molotov: "Molotov",
  incgrenade: "Incendiary",
  taser: "Zeus x27"
};

function normalizeWeaponName(raw) {
  const s = String(raw || "").trim();
  if (!s) return "Outro";
  const lower = s.toLowerCase();
  if (lower.startsWith("knife") || lower.includes("bayonet") || lower.includes("karambit") || lower.includes("dagger")) return "Faca";
  if (lower === "world" || lower === "worldent") return "Ambiente";
  return WEAPON_LABELS[lower] || s;
}

function isRealPlayer(name) {
  const n = String(name || "").trim();
  return Boolean(n && n !== "Jogador" && n !== "World" && n !== "Worldent");
}

function findNearestFrame(frames, sec) {
  if (!Array.isArray(frames) || !frames.length) return null;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (Number(frames[mid].elapsedSec || 0) < sec) lo = mid + 1;
    else hi = mid;
  }
  const curr = frames[lo];
  const prev = lo > 0 ? frames[lo - 1] : null;
  if (prev && Math.abs(Number(prev.elapsedSec || 0) - sec) < Math.abs(Number(curr.elapsedSec || 0) - sec)) {
    return prev;
  }
  return curr;
}

function dist2D(a, b) {
  const dx = (Number(a?.x) || 0) - (Number(b?.x) || 0);
  const dy = (Number(a?.y) || 0) - (Number(b?.y) || 0);
  return Math.hypot(dx, dy);
}

function blankPlayer(name) {
  return {
    name,
    firstHalfSide: "",
    rounds: 0,
    wins: 0,
    survived: 0,
    awpRounds: 0,
    kills: 0,
    deaths: 0,
    headshots: 0,
    wpa: 0,
    ct: { rounds: 0, wins: 0, survived: 0, awpRounds: 0, kills: 0, deaths: 0, hs: 0, openingKills: 0, openingDeaths: 0, wpa: 0, allyDistSum: 0, allyDistCount: 0, deathSecSum: 0, deathSecCount: 0 },
    t: { rounds: 0, wins: 0, survived: 0, awpRounds: 0, kills: 0, deaths: 0, hs: 0, openingKills: 0, openingDeaths: 0, wpa: 0, allyDistSum: 0, allyDistCount: 0, deathSecSum: 0, deathSecCount: 0 },
    openingKills: 0,
    openingDeaths: 0,
    openingWonRounds: 0,
    // Métricas específicas HLTV 3.0 (Entrying separado de Opening, Closing, Sniping, Firepower)
    entryAttempts: 0,
    entryTradedDeaths: 0,
    entryDeathRoundWins: 0,
    tTradedDeaths: 0,
    roundsWithKill: 0,
    survivedWins: 0,
    lateRoundKills: 0,
    sniperKills: 0,
    sniperRounds: 0,
    tradeOpps: 0,
    tradeKills: 0,
    missedTrades: 0,
    tradedDeaths: 0,
    tradeTimeSum: 0,
    lastAliveLosses: 0,
    mk2: 0,
    mk3: 0,
    mk4: 0,
    mk5: 0,
    plants: 0,
    defuses: 0,
    clutches: { "1": [0, 0], "2": [0, 0], "3": [0, 0], "4": [0, 0], "5": [0, 0] },
    weapons: {},
    vs: {},
    moments: {
      tradeKills: [],
      missedTrades: [],
      clutches: [],
      openings: [],
      multiKills: []
    }
  };
}

function blankTeamSide() {
  return {
    players: [],
    rounds: 0,
    wins: 0,
    ctRounds: 0,
    ctWins: 0,
    tRounds: 0,
    tWins: 0,
    pistolPlayed: 0,
    pistolWins: 0,
    postPistolOpps: 0,
    postPistolConv: 0,
    fk5v4Opps: 0,
    fk5v4Wins: 0,
    fd4v5Opps: 0,
    fd4v5Wins: 0,
    postPlantOpps: 0,
    postPlantWins: 0,
    retakeOpps: 0,
    retakeWins: 0,
    totalDeaths: 0,
    tradedDeaths: 0,
    tradeKills: 0,
    tradeOpps: 0,
    missedTrades: 0,
    util: { smoke: 0, flash: 0, he: 0, fire: 0 }
  };
}

export function analyzeReplayPayload(replayId, payload) {
  const mapName = payload.mapName || "";
  const mapLabel = payload.mapLabel || mapName.replace(/^de_/i, "");
  const roundsRaw = Array.isArray(payload.rounds) ? payload.rounds : [];

  const validRounds = roundsRaw.filter((rd) => rd.winnerSide === "CT" || rd.winnerSide === "T");

  const playersMap = new Map();
  const ensurePlayer = (name) => {
    if (!isRealPlayer(name)) return null;
    if (!playersMap.has(name)) playersMap.set(name, blankPlayer(name));
    return playersMap.get(name);
  };

  for (const p of (payload.players || [])) {
    if (isRealPlayer(p.name)) ensurePlayer(p.name);
  }

  // Determine startCT / startT team membership from earliest valid round with >= 6 players
  const startCTSet = new Set();
  const startTSet = new Set();
  for (const rd of validRounds) {
    const f0 = rd.frames?.[0];
    if (!f0?.players?.length) continue;
    for (const fp of f0.players) {
      if (!isRealPlayer(fp.name)) continue;
      if (fp.side === "CT") startCTSet.add(fp.name);
      else if (fp.side === "T") startTSet.add(fp.name);
    }
    if (startCTSet.size >= 4 && startTSet.size >= 4) break;
  }

  const sides = {
    startCT: blankTeamSide(),
    startT: blankTeamSide()
  };
  sides.startCT.players = [...startCTSet];
  sides.startT.players = [...startTSet];
  for (const n of startCTSet) { const p = ensurePlayer(n); if (p) p.firstHalfSide = "CT"; }
  for (const n of startTSet) { const p = ensurePlayer(n); if (p) p.firstHalfSide = "T"; }

  const roundSummaries = [];
  let prevRoundPistolWinnerTeamKey = null;

  for (let rIdx = 0; rIdx < validRounds.length; rIdx += 1) {
    const rd = validRounds[rIdx];
    const roundNum = Number(rd.number || rIdx + 1);
    const displayNum = rIdx + 1;
    const frames = Array.isArray(rd.frames) ? rd.frames : [];
    const f0 = frames[0] || { players: [] };
    const fLast = frames[frames.length - 1] || f0;
    const winnerSide = rd.winnerSide;

    // Build side map for this round
    const playerSideInRound = new Map();
    const ctPlayersInRound = new Set();
    const tPlayersInRound = new Set();
    for (const fp of (f0.players || [])) {
      if (!isRealPlayer(fp.name)) continue;
      if (fp.side === "CT") { playerSideInRound.set(fp.name, "CT"); ctPlayersInRound.add(fp.name); }
      else if (fp.side === "T") { playerSideInRound.set(fp.name, "T"); tPlayersInRound.add(fp.name); }
    }

    // Determine which teamKey ("startCT" or "startT") is playing CT in this round
    let ctOverlapStartCT = 0;
    let ctOverlapStartT = 0;
    for (const n of ctPlayersInRound) {
      if (startCTSet.has(n)) ctOverlapStartCT += 1;
      if (startTSet.has(n)) ctOverlapStartT += 1;
    }
    const ctTeamKey = ctOverlapStartCT >= ctOverlapStartT ? "startCT" : "startT";
    const tTeamKey = ctTeamKey === "startCT" ? "startT" : "startCT";
    const teamKeyForSide = (side) => (side === "CT" ? ctTeamKey : side === "T" ? tTeamKey : null);
    const winnerTeamKey = teamKeyForSide(winnerSide);

    // Record round participation & side wins for players and team sides
    for (const [pName, side] of playerSideInRound.entries()) {
      const p = ensurePlayer(pName);
      if (!p) continue;
      p.rounds += 1;
      const bucket = side === "CT" ? p.ct : p.t;
      bucket.rounds += 1;
      if (winnerSide && side === winnerSide) {
        p.wins += 1;
        bucket.wins += 1;
      }
    }

    // Track AWP/SSG holds, mid-round spacing (Anchor vs Rotator / Lurker vs Pack), and survival
    const heldAwpThisRound = new Set();
    for (let fi = 0; fi < frames.length; fi += 1) {
      const fr = frames[fi];
      const fPlayers = fr.players || [];
      for (const fp of fPlayers) {
        if (!isRealPlayer(fp.name)) continue;
        const wLower = String(fp.weapon || "").toLowerCase();
        if (wLower.includes("awp") || wLower.includes("ssg")) {
          heldAwpThisRound.add(fp.name);
        }
      }
      const sec = Number(fr.elapsedSec || 0);
      if (sec >= 15 && sec <= 55 && fi % 4 === 0) {
        for (const side of ["CT", "T"]) {
          const aliveS = fPlayers.filter((fp) => fp.alive && fp.side === side && isRealPlayer(fp.name));
          if (aliveS.length < 3) continue;
          for (const fp of aliveS) {
            let minD = Infinity;
            for (const other of aliveS) {
              if (other === fp) continue;
              const d = dist2D(fp, other);
              if (d < minD) minD = d;
            }
            if (Number.isFinite(minD)) {
              const p = ensurePlayer(fp.name);
              const b = side === "CT" ? p?.ct : p?.t;
              if (b) { b.allyDistSum += minD; b.allyDistCount += 1; }
            }
          }
        }
      }
    }
    for (const pName of heldAwpThisRound) {
      const p = ensurePlayer(pName);
      const side = playerSideInRound.get(pName);
      if (p) {
        p.awpRounds += 1;
        if (side === "CT") p.ct.awpRounds += 1;
        else if (side === "T") p.t.awpRounds += 1;
      }
    }
    for (const fp of (fLast.players || [])) {
      if (!fp.alive || !isRealPlayer(fp.name)) continue;
      const p = ensurePlayer(fp.name);
      const side = playerSideInRound.get(fp.name) || fp.side;
      if (p) {
        p.survived += 1;
        if (side === "CT") p.ct.survived += 1;
        else if (side === "T") p.t.survived += 1;
      }
    }

    sides[ctTeamKey].rounds += 1;
    sides[ctTeamKey].ctRounds += 1;
    sides[tTeamKey].rounds += 1;
    sides[tTeamKey].tRounds += 1;
    if (winnerTeamKey) {
      sides[winnerTeamKey].wins += 1;
      if (winnerSide === "CT") sides[ctTeamKey].ctWins += 1;
      else if (winnerSide === "T") sides[tTeamKey].tWins += 1;
    }

    const events = [...(rd.timelineEvents || [])].sort((a, b) => Number(a.sec || 0) - Number(b.sec || 0) || Number(a.tick || 0) - Number(b.tick || 0));
    const kills = events.filter((e) => e.type === "kill" && isRealPlayer(e.actor) && isRealPlayer(e.target));

    // Pistol detection (1st and 13th official round in MR12)
    const isPistol = displayNum === 1 || displayNum === 13;
    if (isPistol) {
      sides.startCT.pistolPlayed += 1;
      sides.startT.pistolPlayed += 1;
      if (winnerTeamKey) sides[winnerTeamKey].pistolWins += 1;
    }
    if ((displayNum === 2 || displayNum === 14) && prevRoundPistolWinnerTeamKey) {
      sides[prevRoundPistolWinnerTeamKey].postPistolOpps += 1;
      if (winnerTeamKey === prevRoundPistolWinnerTeamKey) {
        sides[prevRoundPistolWinnerTeamKey].postPistolConv += 1;
      }
    }
    prevRoundPistolWinnerTeamKey = isPistol ? winnerTeamKey : null;

    // Bomb plant / defuse / utility
    let planted = false;
    for (const ev of events) {
      if (ev.type === "bomb_planted") {
        planted = true;
        const p = ensurePlayer(ev.actor);
        if (p) {
          p.plants += 1;
          const sw = Number(ev.swingPp || 0);
          if (sw) { p.wpa += sw; p.t.wpa += sw; }
        }
      } else if (ev.type === "bomb_defused") {
        const p = ensurePlayer(ev.actor);
        if (p) p.defuses += 1;
      } else if (["smoke", "flash", "he", "fire"].includes(ev.type)) {
        // Assign utility to nearest frame or neutral (split later or count per map)
        sides[ctTeamKey].util[ev.type] += 0; // keep clean total on match meta instead
      }
    }

    if (planted) {
      sides[tTeamKey].postPlantOpps += 1;
      sides[ctTeamKey].retakeOpps += 1;
      if (winnerSide === "T") sides[tTeamKey].postPlantWins += 1;
      else if (winnerSide === "CT") sides[ctTeamKey].retakeWins += 1;
    }

    // Track per-round kills, multi-kills, clutches, H2H, weapons, openings, trades & baits
    const aliveCT = new Set(ctPlayersInRound);
    const aliveT = new Set(tPlayersInRound);
    const roundKillCounts = new Map();
    const roundFirstKillSec = new Map();
    const roundSniperKillers = new Set();
    const clutchState = new Map(); // playerName -> { vs, sec, side, killsDuringClutch }

    const isSniperWeapon = (w) => /^(AWP|SSG 08|SCAR-20|G3SG1)$/i.test(String(w || ""));
    let openingInfo = null;
    let firstTDeathEvent = null;

    kills.forEach((k, kIdx) => {
      const killer = k.actor;
      const victim = k.target;
      const kSide = k.side === "CT" || k.side === "T" ? k.side : (playerSideInRound.get(killer) || "");
      const vSide = playerSideInRound.get(victim) || (kSide === "CT" ? "T" : kSide === "T" ? "CT" : "");
      const sec = Number(k.sec || 0);
      const weapon = normalizeWeaponName(k.weapon);
      const hs = Boolean(k.hs);
      const swingPp = Number(k.swingPp || 0);
      const isTeamKill = kSide && vSide && kSide === vSide;

      const kp = ensurePlayer(killer);
      const vp = ensurePlayer(victim);

      if (kp && !isTeamKill) {
        kp.kills += 1;
        if (hs) kp.headshots += 1;
        kp.wpa += swingPp;
        const kb = kSide === "CT" ? kp.ct : kp.t;
        if (kb) {
          kb.kills += 1;
          if (hs) kb.hs += 1;
          kb.wpa += swingPp;
        }
        kp.weapons[weapon] ||= { k: 0, hs: 0 };
        kp.weapons[weapon].k += 1;
        if (hs) kp.weapons[weapon].hs += 1;

        roundKillCounts.set(killer, (roundKillCounts.get(killer) || 0) + 1);
        if (!roundFirstKillSec.has(killer)) roundFirstKillSec.set(killer, sec);

        // H2H
        kp.vs[victim] ||= { k: 0, d: 0 };
        kp.vs[victim].k += 1;

        // If killer is already in a clutch state, count clutch kill
        if (clutchState.has(killer)) {
          clutchState.get(killer).kills += 1;
        }

        // Sniping (AWP / Scout / Auto)
        if (isSniperWeapon(weapon)) {
          kp.sniperKills += 1;
          roundSniperKillers.add(killer);
        }

        // Closing (kills em late-round: <= 2 inimigos vivos antes da kill ou após plant da C4)
        const enemyAliveBefore = kSide === "CT" ? aliveT.size : kSide === "T" ? aliveCT.size : 5;
        const postPlantKill = planted && events.some((ev) => ev.type === "bomb_planted" && Number(ev.sec || 0) <= sec);
        if (enemyAliveBefore <= 2 || postPlantKill) {
          kp.lateRoundKills += 1;
        }
      }

      if (vp) {
        vp.deaths += 1;
        const vb = vSide === "CT" ? vp.ct : vp.t;
        if (vb) {
          vb.deaths += 1;
          vb.deathSecSum += sec;
          vb.deathSecCount += 1;
        }
        const vTeamKey = teamKeyForSide(vSide);
        if (vTeamKey) sides[vTeamKey].totalDeaths += 1;
        if (kp && !isTeamKill) {
          vp.vs[killer] ||= { k: 0, d: 0 };
          vp.vs[killer].d += 1;
        }
      }

      // Opening duel (first non-TK kill of the round)
      const isOpeningKill = !openingInfo && !isTeamKill && kSide && vSide;
      if (isOpeningKill) {
        openingInfo = { a: killer, t: victim, s: kSide, w: weapon, sec: Number(sec.toFixed(1)) };
        if (kp) {
          kp.openingKills += 1;
          const kb = kSide === "CT" ? kp.ct : kp.t;
          if (kb) kb.openingKills += 1;
          if (winnerSide === kSide) kp.openingWonRounds += 1;
          if (kSide === "T") kp.entryAttempts += 1;
          kp.moments.openings.push({ r: roundNum, sec: Number(sec.toFixed(1)), target: victim, won: winnerSide === kSide, w: weapon, side: kSide });
        }
        if (vp) {
          vp.openingDeaths += 1;
          const vb = vSide === "CT" ? vp.ct : vp.t;
          if (vb) vb.openingDeaths += 1;
          if (vSide === "T") {
            vp.entryAttempts += 1;
            if (winnerSide === "T") vp.entryDeathRoundWins += 1;
            firstTDeathEvent = { victim, vp };
          }
        }
        const kTeamKey = teamKeyForSide(kSide);
        const vTeamKey = teamKeyForSide(vSide);
        if (kTeamKey) {
          sides[kTeamKey].fk5v4Opps += 1;
          if (winnerTeamKey === kTeamKey) sides[kTeamKey].fk5v4Wins += 1;
        }
        if (vTeamKey) {
          sides[vTeamKey].fd4v5Opps += 1;
          if (winnerTeamKey === vTeamKey) sides[vTeamKey].fd4v5Wins += 1;
        }
      } else if (!firstTDeathEvent && !isTeamKill && vSide === "T" && vp && aliveT.size === 5) {
        // Primeiro TR a morrer abrindo espaço mesmo se um CT caiu antes
        vp.entryAttempts += 1;
        if (winnerSide === "T") vp.entryDeathRoundWins += 1;
        firstTDeathEvent = { victim, vp };
      }

      // --- TRADES & BAITING DETECTION (FiveStack style!) ---
      if (!isTeamKill && vSide && kSide) {
        const deathFrame = findNearestFrame(frames, sec);
        const deathPos = { x: Number(k.x || 0), y: Number(k.y || 0) };
        const frameVictim = deathFrame?.players?.find((fp) => fp.name === victim);
        const refPos = frameVictim && Number.isFinite(Number(frameVictim.x)) ? frameVictim : deathPos;

        // Find teammates of victim who were alive and near the death (Trade Opportunity)
        const nearbyTeammates = [];
        if (deathFrame?.players?.length) {
          for (const fp of deathFrame.players) {
            if (fp.name === victim || fp.side !== vSide || !fp.alive || !isRealPlayer(fp.name)) continue;
            const d = dist2D(fp, refPos);
            if (d <= TRADE_OPP_MAX_DIST) {
              nearbyTeammates.push({ name: fp.name, distM: Math.round(d * HAMMER_TO_METERS) });
            }
          }
        }

        // Check if killer was traded within TRADE_WINDOW_SEC by any teammate of victim
        let tradeKillEvent = null;
        for (let j = kIdx + 1; j < kills.length; j += 1) {
          const nextK = kills[j];
          const dt = Number(nextK.sec || 0) - sec;
          if (dt > TRADE_WINDOW_SEC) break;
          if (nextK.target === killer) {
            const traderSide = nextK.side === "CT" || nextK.side === "T" ? nextK.side : playerSideInRound.get(nextK.actor);
            if (traderSide === vSide && nextK.actor !== victim) {
              tradeKillEvent = { event: nextK, dt };
              break;
            }
          }
        }

        const vTeamKey = teamKeyForSide(vSide);

        // Credit trade opportunities to nearby teammates (and also to the actual trader even if slightly > 25m away, e.g. AWP crossfire!)
        const oppNames = new Set(nearbyTeammates.map((t) => t.name));
        if (tradeKillEvent && isRealPlayer(tradeKillEvent.event.actor)) {
          oppNames.add(tradeKillEvent.event.actor);
        }

        for (const tmName of oppNames) {
          const tp = ensurePlayer(tmName);
          if (tp) tp.tradeOpps += 1;
          if (vTeamKey) sides[vTeamKey].tradeOpps += 1;
        }

        if (tradeKillEvent) {
          const traderName = tradeKillEvent.event.actor;
          const trader = ensurePlayer(traderName);
          if (trader) {
            trader.tradeKills += 1;
            trader.tradeTimeSum += tradeKillEvent.dt;
            trader.moments.tradeKills.push({
              r: roundNum,
              sec: Number(Number(tradeKillEvent.event.sec || sec).toFixed(1)),
              victim,
              killer,
              dt: Number(tradeKillEvent.dt.toFixed(1)),
              w: normalizeWeaponName(tradeKillEvent.event.weapon)
            });
          }
          if (vp) {
            vp.tradedDeaths += 1;
            if (vSide === "T") {
              vp.tTradedDeaths += 1;
              if (firstTDeathEvent && firstTDeathEvent.victim === victim) {
                vp.entryTradedDeaths += 1;
              }
            }
          }
          if (vTeamKey) {
            sides[vTeamKey].tradedDeaths += 1;
            sides[vTeamKey].tradeKills += 1;
          }
        } else if (nearbyTeammates.length) {
          // Killer was NOT traded within 5s! Check which nearby teammates stayed alive during the 5s window (Missed Trade / Bait!)
          const postFrame = findNearestFrame(frames, sec + TRADE_WINDOW_SEC);
          for (const tm of nearbyTeammates) {
            // Did this teammate die during the 5s window? (If they also died fighting, it's NOT baiting!)
            const diedInWindow = kills.some((nk, ni) => ni > kIdx && Number(nk.sec || 0) - sec <= TRADE_WINDOW_SEC && nk.target === tm.name);
            const stillAlive = !diedInWindow && (postFrame?.players?.find((fp) => fp.name === tm.name)?.alive !== false);
            if (stillAlive) {
              const bp = ensurePlayer(tm.name);
              if (bp) {
                bp.missedTrades += 1;
                bp.moments.missedTrades.push({
                  r: roundNum,
                  sec: Number(sec.toFixed(1)),
                  teammate: victim,
                  killer,
                  dist: tm.distM
                });
              }
              if (vTeamKey) sides[vTeamKey].missedTrades += 1;
            }
          }
        }
      }

      // Remove victim from alive sets and check for Clutch triggers (1vN)
      if (vSide === "CT") aliveCT.delete(victim);
      else if (vSide === "T") aliveT.delete(victim);

      if (aliveCT.size === 1 && aliveT.size >= 1) {
        const lastCT = [...aliveCT][0];
        if (!clutchState.has(lastCT)) {
          clutchState.set(lastCT, { vs: Math.min(5, aliveT.size), sec: Number(sec.toFixed(1)), side: "CT", kills: 0 });
        }
      }
      if (aliveT.size === 1 && aliveCT.size >= 1) {
        const lastT = [...aliveT][0];
        if (!clutchState.has(lastT)) {
          clutchState.set(lastT, { vs: Math.min(5, aliveCT.size), sec: Number(sec.toFixed(1)), side: "T", kills: 0 });
        }
      }
    });

    // Finalize multi-kills, roundsWithKill, sniperRounds & survivedWins in this round
    for (const [pName, count] of roundKillCounts.entries()) {
      const p = ensurePlayer(pName);
      if (!p) continue;
      if (count >= 1) p.roundsWithKill += 1;
      if (count < 2) continue;
      if (count === 2) p.mk2 += 1;
      else if (count === 3) p.mk3 += 1;
      else if (count === 4) p.mk4 += 1;
      else if (count >= 5) p.mk5 += 1;
      p.moments.multiKills.push({
        r: roundNum,
        sec: Number((roundFirstKillSec.get(pName) || 0).toFixed(1)),
        count,
        side: playerSideInRound.get(pName) || ""
      });
    }
    for (const pName of roundSniperKillers) {
      const p = ensurePlayer(pName);
      if (p) p.sniperRounds += 1;
    }
    if (winnerSide) {
      for (const fp of (fLast.players || [])) {
        if (fp.side === winnerSide && fp.alive && isRealPlayer(fp.name)) {
          const sp = ensurePlayer(fp.name);
          if (sp) sp.survivedWins += 1;
        }
      }
    }

    // Finalize clutches in this round
    let roundClutchSummary = null;
    for (const [pName, cl] of clutchState.entries()) {
      const p = ensurePlayer(pName);
      if (!p) continue;
      const won = winnerSide === cl.side;
      const key = String(cl.vs);
      p.clutches[key][1] += 1;
      if (won) p.clutches[key][0] += 1;
      p.moments.clutches.push({
        r: roundNum,
        sec: cl.sec,
        vs: cl.vs,
        won,
        kills: cl.kills,
        side: cl.side
      });
      if (won && (!roundClutchSummary || cl.vs > roundClutchSummary.vs)) {
        roundClutchSummary = { p: pName, vs: cl.vs, won: true, s: cl.side };
      }
    }

    // Check Last Alive on Loss ("Save / Baiter Survivor")
    if (winnerSide) {
      const loserSide = winnerSide === "CT" ? "T" : "CT";
      const aliveLosers = (fLast.players || []).filter((fp) => fp.side === loserSide && fp.alive && isRealPlayer(fp.name));
      if (aliveLosers.length === 1) {
        const lp = ensurePlayer(aliveLosers[0].name);
        if (lp) lp.lastAliveLosses += 1;
      }
    }

    // Top swing event of this round
    const swings = Array.isArray(rd.swings) ? rd.swings : [];
    const topSw = [...swings].sort((a, b) => Math.abs(Number(b.swingPp || 0)) - Math.abs(Number(a.swingPp || 0)))[0];

    roundSummaries.push({
      d: displayNum,
      n: roundNum,
      w: winnerSide,
      wt: winnerTeamKey,
      r: rd.reason || "",
      ct: Number(rd.ctScore || 0),
      t: Number(rd.tScore || 0),
      dur: Number(rd.durationSec || 0),
      pistol: isPistol,
      planted,
      kills: kills.length,
      fk: openingInfo,
      clutch: roundClutchSummary,
      topSwing: topSw ? { a: topSw.actor || "", pp: Number(topSw.swingPp || 0), sec: Number(topSw.sec || 0), label: topSw.label || "" } : null
    });
  }

  // Finalize player averages/rounding
  const playersOut = {};
  for (const [name, p] of playersMap.entries()) {
    p.wpa = Number(p.wpa.toFixed(1));
    p.ct.wpa = Number(p.ct.wpa.toFixed(1));
    p.t.wpa = Number(p.t.wpa.toFixed(1));
    p.avgTradeSec = p.tradeKills ? Number((p.tradeTimeSum / p.tradeKills).toFixed(2)) : null;
    delete p.tradeTimeSum;
    playersOut[name] = p;
  }

  return {
    meta: {
      replayId,
      mapName,
      mapLabel,
      roundsCount: validRounds.length,
      ctScore: Number(payload.ctScore || 0),
      tScore: Number(payload.tScore || 0)
    },
    sides,
    players: playersOut,
    rounds: roundSummaries
  };
}

function mergeCareerPlayers(replaysOut) {
  const career = {};
  const ensure = (name) => {
    if (!career[name]) {
      career[name] = blankPlayer(name);
      career[name].mapsPlayed = 0;
      delete career[name].firstHalfSide;
      delete career[name].moments;
    }
    return career[name];
  };

  for (const [, rep] of Object.entries(replaysOut)) {
    for (const [name, p] of Object.entries(rep.players)) {
      const c = ensure(name);
      c.mapsPlayed += 1;
      c.rounds += p.rounds;
      c.wins += p.wins;
      c.survived += Number(p.survived || 0);
      c.awpRounds += Number(p.awpRounds || 0);
      c.kills += p.kills;
      c.deaths += p.deaths;
      c.headshots += p.headshots;
      c.wpa = Number((c.wpa + p.wpa).toFixed(1));

      for (const sideKey of ["ct", "t"]) {
        c[sideKey].rounds += p[sideKey].rounds;
        c[sideKey].wins += p[sideKey].wins;
        c[sideKey].survived += Number(p[sideKey].survived || 0);
        c[sideKey].awpRounds += Number(p[sideKey].awpRounds || 0);
        c[sideKey].kills += p[sideKey].kills;
        c[sideKey].deaths += p[sideKey].deaths;
        c[sideKey].hs += p[sideKey].hs;
        c[sideKey].openingKills += p[sideKey].openingKills;
        c[sideKey].openingDeaths += p[sideKey].openingDeaths;
        c[sideKey].wpa = Number((c[sideKey].wpa + p[sideKey].wpa).toFixed(1));
        c[sideKey].allyDistSum += Number(p[sideKey].allyDistSum || 0);
        c[sideKey].allyDistCount += Number(p[sideKey].allyDistCount || 0);
        c[sideKey].deathSecSum += Number(p[sideKey].deathSecSum || 0);
        c[sideKey].deathSecCount += Number(p[sideKey].deathSecCount || 0);
      }

      c.openingKills += p.openingKills;
      c.openingDeaths += p.openingDeaths;
      c.openingWonRounds += p.openingWonRounds;
      c.entryAttempts += p.entryAttempts || 0;
      c.entryTradedDeaths += p.entryTradedDeaths || 0;
      c.entryDeathRoundWins += p.entryDeathRoundWins || 0;
      c.tTradedDeaths += p.tTradedDeaths || 0;
      c.roundsWithKill += p.roundsWithKill || 0;
      c.survivedWins += p.survivedWins || 0;
      c.lateRoundKills += p.lateRoundKills || 0;
      c.sniperKills += p.sniperKills || 0;
      c.sniperRounds += p.sniperRounds || 0;
      c.tradeOpps += p.tradeOpps;
      c.tradeKills += p.tradeKills;
      c.missedTrades += p.missedTrades;
      c.tradedDeaths += p.tradedDeaths;
      c.tradeTimeSum += (p.avgTradeSec || 0) * p.tradeKills;
      c.lastAliveLosses += p.lastAliveLosses;
      c.mk2 += p.mk2;
      c.mk3 += p.mk3;
      c.mk4 += p.mk4;
      c.mk5 += p.mk5;
      c.plants += p.plants;
      c.defuses += p.defuses;

      for (const k of ["1", "2", "3", "4", "5"]) {
        c.clutches[k][0] += p.clutches[k][0];
        c.clutches[k][1] += p.clutches[k][1];
      }
      for (const [w, wStats] of Object.entries(p.weapons)) {
        c.weapons[w] ||= { k: 0, hs: 0 };
        c.weapons[w].k += wStats.k;
        c.weapons[w].hs += wStats.hs;
      }
      for (const [opp, vsStats] of Object.entries(p.vs)) {
        c.vs[opp] ||= { k: 0, d: 0 };
        c.vs[opp].k += vsStats.k;
        c.vs[opp].d += vsStats.d;
      }
    }
  }

  for (const c of Object.values(career)) {
    c.avgTradeSec = c.tradeKills ? Number((c.tradeTimeSum / c.tradeKills).toFixed(2)) : null;
    delete c.tradeTimeSum;
    c.awpRoundPct = c.rounds ? Number(((c.awpRounds / c.rounds) * 100).toFixed(1)) : 0;
    c.survPct = c.rounds ? Number(((c.survived / c.rounds) * 100).toFixed(1)) : 0;
    for (const sideKey of ["ct", "t"]) {
      const b = c[sideKey];
      b.awpRoundPct = b.rounds ? Number(((b.awpRounds / b.rounds) * 100).toFixed(1)) : 0;
      b.survPct = b.rounds ? Number(((b.survived / b.rounds) * 100).toFixed(1)) : 0;
      b.avgAllyDist = b.allyDistCount ? Math.round(b.allyDistSum / b.allyDistCount) : null;
      b.avgDeathSec = b.deathSecCount ? Number((b.deathSecSum / b.deathSecCount).toFixed(1)) : null;
      delete b.allyDistSum;
      delete b.allyDistCount;
      delete b.deathSecSum;
      delete b.deathSecCount;
    }
  }
  return career;
}

export function buildDeepAnalyticsBundle(replaysDir = path.resolve("assets/replays")) {
  const replays = {};
  if (fs.existsSync(replaysDir)) {
    const files = fs.readdirSync(replaysDir).filter((f) => f.endsWith(".replay.gz")).sort();
    for (const file of files) {
      const replayId = file.replace(/\.replay\.gz$/i, "");
      const rawPayload = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(replaysDir, file))).toString("utf8"));
      const payload = inflateCompactReplay(rawPayload);
      replays[replayId] = analyzeReplayPayload(replayId, payload);
    }
  }
  const careerPlayers = mergeCareerPlayers(replays);
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    replayCount: Object.keys(replays).length,
    replays,
    careerPlayers
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outPath = process.argv[2] || path.resolve("assets/deep-analytics.json");
  const bundle = buildDeepAnalyticsBundle();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(bundle), "utf8");
  const kb = (Buffer.byteLength(JSON.stringify(bundle)) / 1024).toFixed(1);
  console.log(`Deep Analytics gerado em ${outPath} (${bundle.replayCount} replays, ${Object.keys(bundle.careerPlayers).length} jogadores, ${kb} KB).`);
}
