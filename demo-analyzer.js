(() => {
  "use strict";

  const DEMO_PARSER_MODULE = new URL("./admin/vendor/demoparser2.js", window.location.href).href;
  const DEMO_PARSER_WASM_PARTS = [1, 2, 3].map((part) => new URL(`./admin/vendor/demoparser2_bg.wasm.part${part}`, window.location.href).href);
  const TICK_RATE = 64;
  const SAMPLE_STRIDE = 8; // 8 ticks = 8 FPS nativo com interpolação suave no canvas

  // Coordenadas padrão dos radares CS2 (pos_x, pos_y, scale)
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

  let parserPromise = null;
  const radarCache = new Map();

  function getRadarImage(mapName, onLoad) {
    if (!MAP_META[mapName]) return null;
    if (radarCache.has(mapName)) {
      const cached = radarCache.get(mapName);
      if (cached.ready) return cached.img;
      if (onLoad && !cached.failed) cached.listeners.push(onLoad);
      return null;
    }
    const img = new Image();
    const entry = { img, ready: false, failed: false, listeners: onLoad ? [onLoad] : [] };
    radarCache.set(mapName, entry);
    img.onload = () => {
      entry.ready = true;
      entry.listeners.forEach((fn) => fn());
      entry.listeners.length = 0;
    };
    img.onerror = () => {
      entry.failed = true;
      entry.listeners.length = 0;
    };
    img.src = `./assets/radars/${mapName}.png`;
    return null;
  }

  const esc = (v) => String(v ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const bool = (v) => v === true || v === 1 || String(v).toLowerCase() === "true";

  async function loadDemoParser() {
    if (!parserPromise) {
      parserPromise = import(DEMO_PARSER_MODULE).then(async (parser) => {
        const responses = await Promise.all(DEMO_PARSER_WASM_PARTS.map((url) => fetch(url, { cache: "force-cache" })));
        const failed = responses.find((r) => !r.ok);
        if (failed) throw new Error(`Falha ao baixar módulo WASM (${failed.status})`);
        const parts = await Promise.all(responses.map((r) => r.arrayBuffer()));
        const total = parts.reduce((sum, buf) => sum + buf.byteLength, 0);
        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const buf of parts) {
          bytes.set(new Uint8Array(buf), offset);
          offset += buf.byteLength;
        }
        await parser.default(bytes);
        return parser;
      }).catch((err) => {
        parserPromise = null;
        throw new Error(err?.message || "Não foi possível carregar o motor demoparser2.");
      });
    }
    return parserPromise;
  }

  function toRows(raw) {
    return (Array.isArray(raw) ? raw : []).map((row) => (row instanceof Map ? Object.fromEntries(row) : row));
  }

  function cleanWeapon(name) {
    return String(name || "")
      .replace(/^weapon_/i, "")
      .replace(/^item_/i, "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (m) => m.toUpperCase());
  }

  function teamSide(teamNum, teamName) {
    if (Number(teamNum) === 3) return "CT";
    if (Number(teamNum) === 2) return "T";
    const upper = String(teamName || "").toUpperCase();
    if (upper === "CT" || upper.includes("COUNTER")) return "CT";
    if (upper === "TERRORIST" || upper === "T") return "T";
    return "";
  }

  // Modelo leve de Win Probability (CT %) baseado em vivos, HP, bomba plantada e tempo restante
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
    const prob = 1 / (1 + Math.exp(-logit));
    return Math.max(0.02, Math.min(0.98, prob));
  }

  function parseEventsSafe(parser, bytes, names, playerProps = [], otherProps = []) {
    try {
      return toRows(parser.parseEvents(bytes, names, playerProps, otherProps));
    } catch {
      const merged = [];
      for (const name of names) {
        try {
          const rows = toRows(parser.parseEvent(bytes, name, playerProps, otherProps));
          rows.forEach((r) => merged.push({ ...r, event_name: r.event_name || name }));
        } catch {
          // Evento opcional indisponível nesta demo
        }
      }
      return merged;
    }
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

  function buildDemoAnalysis(parser, bytes, fileName, onProgress) {
    onProgress?.("Lendo cabeçalho e eventos da demo…", 18);
    const header = parser.parseHeader(bytes) || {};
    const rawMap = String(header.map_name || "de_mirage").toLowerCase();
    const mapInfo = MAP_META[rawMap] || { label: rawMap.replace(/^de_/, ""), posX: 0, posY: 0, scale: 5, autoBounds: true };

    const eventNames = [
      "begin_new_match",
      "round_freeze_end",
      "round_end",
      "player_death",
      "bomb_planted",
      "bomb_defused",
      "bomb_exploded",
      "smokegrenade_detonate",
      "inferno_startburn",
      "hegrenade_detonate",
      "flashbang_detonate"
    ];
    const allEvents = parseEventsSafe(parser, bytes, eventNames, ["team_name", "X", "Y"], ["total_rounds_played", "is_warmup_period"]);
    const events = filterOfficialEvents(allEvents);

    const roundEnds = events.filter((e) => e.event_name === "round_end").sort((a, b) => num(a.tick) - num(b.tick));
    if (!roundEnds.length) throw new Error("Nenhum round competitivo encontrado nesta demo.");

    const freezeEnds = events.filter((e) => e.event_name === "round_freeze_end").sort((a, b) => num(a.tick) - num(b.tick));
    onProgress?.(`Mapeando ${roundEnds.length} rounds e posições dos jogadores…`, 45);

    // Monta estrutura dos rounds
    const rounds = [];
    let ctScore = 0;
    let tScore = 0;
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
      rounds.push({
        number: i + 1,
        startTick,
        endTick,
        winnerSide,
        reason: String(endEv.reason || ""),
        ctScore,
        tScore,
        events: roundEvents,
        frames: [],
        winProbSeries: [],
        swings: []
      });
    }

    // Amostragem de ticks para replay 2D (mantendo leveza e fluidez)
    const wantedTicks = [];
    const tickToRoundIndex = new Map();
    rounds.forEach((round, rIdx) => {
      for (let t = round.startTick; t <= round.endTick; t += SAMPLE_STRIDE) {
        wantedTicks.push(t);
        tickToRoundIndex.set(t, rIdx);
      }
      if (wantedTicks[wantedTicks.length - 1] !== round.endTick) {
        wantedTicks.push(round.endTick);
        tickToRoundIndex.set(round.endTick, rIdx);
      }
    });

    onProgress?.(`Extraindo ${wantedTicks.length.toLocaleString("pt-BR")} quadros táticos 2D…`, 68);
    const props = ["X", "Y", "yaw", "health", "is_alive", "team_num", "team_name", "active_weapon_name", "armor_value", "has_helmet", "has_defuser", "balance"];
    let tickRows = [];
    try {
      tickRows = toRows(parser.parseTicks(bytes, props, new Int32Array(wantedTicks)));
    } catch {
      tickRows = toRows(parser.parseTicks(bytes, ["X", "Y", "yaw", "health", "is_alive", "team_num", "active_weapon_name"], new Int32Array(wantedTicks)));
    }

    onProgress?.("Calculando Win Probability, Swings e estatísticas…", 88);

    // Agrupa frames por round e tick
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const frameMapByRound = rounds.map(() => new Map());
    for (const row of tickRows) {
      const tick = num(row.tick);
      const rIdx = tickToRoundIndex.get(tick);
      if (rIdx === undefined) continue;
      const side = teamSide(row.team_num, row.team_name);
      if (!side) continue;
      const x = num(row.X);
      const y = num(row.Y);
      if (x !== 0 || y !== 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const roundFrames = frameMapByRound[rIdx];
      if (!roundFrames.has(tick)) roundFrames.set(tick, []);
      roundFrames.get(tick).push({
        steamid: String(row.steamid || ""),
        name: String(row.name || "Jogador"),
        side,
        x,
        y,
        yaw: num(row.yaw),
        hp: Math.max(0, num(row.health)),
        alive: row.is_alive !== undefined ? bool(row.is_alive) : num(row.health) > 0,
        weapon: cleanWeapon(row.active_weapon_name),
        armor: num(row.armor_value),
        helmet: bool(row.has_helmet),
        defuser: bool(row.has_defuser),
        money: num(row.balance)
      });
    }

    // Agrega estatísticas dos jogadores + Win Probability + Swings
    const playerStats = new Map();
    const ensurePlayer = (id, name, side) => {
      const key = id || name;
      if (!playerStats.has(key)) {
        playerStats.set(key, {
          steamid: key, name: name || "Jogador", side, kills: 0, deaths: 0, assists: 0,
          headshots: 0, flashAssists: 0, openingKills: 0, openingDeaths: 0,
          mk2: 0, mk3: 0, mk4: 0, mk5: 0, wpa: 0, rounds: rounds.length
        });
      }
      return playerStats.get(key);
    };

    const allSwings = [];

    rounds.forEach((round, rIdx) => {
      const sortedTicks = [...frameMapByRound[rIdx].keys()].sort((a, b) => a - b);
      const plantEv = round.events.find((e) => e.event_name === "bomb_planted");
      const plantTick = plantEv ? num(plantEv.tick) : null;
      const totalSec = Math.max(1, (round.endTick - round.startTick) / TICK_RATE);

      round.frames = sortedTicks.map((tick) => {
        const players = frameMapByRound[rIdx].get(tick);
        let ctAlive = 0, tAlive = 0, ctHp = 0, tHp = 0;
        for (const p of players) {
          if (p.alive) {
            if (p.side === "CT") { ctAlive += 1; ctHp += p.hp; }
            else { tAlive += 1; tHp += p.hp; }
          }
        }
        const planted = plantTick !== null && tick >= plantTick;
        const elapsedSec = Math.max(0, (tick - round.startTick) / TICK_RATE);
        const timeLeftSec = planted ? Math.max(0, 40 - (tick - plantTick) / TICK_RATE) : Math.max(0, 115 - elapsedSec);
        const ctProb = estimateCtWinProb({ ctAlive, tAlive, ctHp, tHp, bombPlanted: planted, timeLeftSec });
        return { tick, elapsedSec, players, ctProb, planted };
      });

      round.winProbSeries = round.frames.map((f) => ({ tick: f.tick, ctProb: f.ctProb }));
      round.durationSec = totalSec;

      // Eventos normalizados + Swings
      const killsByPlayerInRound = new Map();
      let firstKillDone = false;

      const probAtTick = (targetTick) => {
        if (!round.frames.length) return 0.5;
        let closest = round.frames[0];
        for (const f of round.frames) {
          if (f.tick <= targetTick) closest = f;
          else break;
        }
        return closest.ctProb;
      };

      round.timelineEvents = [];
      round.events.forEach((ev) => {
        const tick = num(ev.tick);
        const sec = Math.max(0, (tick - round.startTick) / TICK_RATE);
        if (ev.event_name === "player_death") {
          const attackerName = String(ev.attacker_name || "");
          const victimName = String(ev.user_name || "");
          const attackerSide = teamSide(null, ev.attacker_team_name);
          const victimSide = teamSide(null, ev.user_team_name);
          const weapon = cleanWeapon(ev.weapon);
          const hs = bool(ev.headshot);
          const flashAssist = bool(ev.assistedflash);

          const beforeProb = probAtTick(tick - SAMPLE_STRIDE);
          const afterProb = probAtTick(tick + SAMPLE_STRIDE);
          const ctDelta = afterProb - beforeProb;
          const gainForAttacker = attackerSide === "CT" ? ctDelta : attackerSide === "T" ? -ctDelta : 0;

          if (victimName) {
            const v = ensurePlayer(String(ev.user_steamid || ""), victimName, victimSide);
            v.deaths += 1;
            v.wpa -= Math.max(0, gainForAttacker);
          }
          if (attackerName && attackerName !== victimName) {
            const a = ensurePlayer(String(ev.attacker_steamid || ""), attackerName, attackerSide);
            a.kills += 1;
            if (hs) a.headshots += 1;
            a.wpa += Math.max(0, gainForAttacker) * (flashAssist ? 0.75 : 1);
            killsByPlayerInRound.set(a.steamid, (killsByPlayerInRound.get(a.steamid) || 0) + 1);
            if (!firstKillDone) {
              firstKillDone = true;
              a.openingKills += 1;
              if (victimName) ensurePlayer(String(ev.user_steamid || ""), victimName, victimSide).openingDeaths += 1;
            }
          }
          if (ev.assister_name) {
            const as = ensurePlayer(String(ev.assister_steamid || ""), String(ev.assister_name), attackerSide);
            as.assists += 1;
            if (flashAssist) {
              as.flashAssists += 1;
              as.wpa += Math.max(0, gainForAttacker) * 0.25;
            }
          }

          const item = {
            type: "kill",
            round: round.number,
            tick,
            sec,
            side: attackerSide || "CT",
            actor: attackerName || "Mundo",
            target: victimName,
            weapon,
            hs,
            x: num(ev.user_X ?? ev.X),
            y: num(ev.user_Y ?? ev.Y),
            beforeProb: attackerSide === "T" ? 1 - beforeProb : beforeProb,
            afterProb: attackerSide === "T" ? 1 - afterProb : afterProb,
            swingPp: Math.round(Math.abs(gainForAttacker) * 1000) / 10,
            label: `${attackerName || "Mundo"} eliminou ${victimName}${weapon ? ` (${weapon})` : ""}${hs ? " · HS" : ""}`
          };
          round.timelineEvents.push(item);
          if (item.swingPp >= 8) {
            round.swings.push(item);
            allSwings.push(item);
          }
        } else if (["bomb_planted", "bomb_defused", "bomb_exploded"].includes(ev.event_name)) {
          const beforeProb = probAtTick(tick - SAMPLE_STRIDE);
          const afterProb = probAtTick(tick + SAMPLE_STRIDE);
          const side = ev.event_name === "bomb_defused" ? "CT" : "T";
          const delta = side === "CT" ? afterProb - beforeProb : beforeProb - afterProb;
          const text = ev.event_name === "bomb_planted"
            ? `${ev.user_name || "Terrorista"} plantou a C4`
            : ev.event_name === "bomb_defused"
              ? `${ev.user_name || "CT"} desarmou a C4`
              : "C4 explodiu";
          const item = {
            type: ev.event_name,
            round: round.number,
            tick,
            sec,
            side,
            actor: String(ev.user_name || side),
            x: num(ev.user_X ?? ev.X),
            y: num(ev.user_Y ?? ev.Y),
            beforeProb: side === "T" ? 1 - beforeProb : beforeProb,
            afterProb: side === "T" ? 1 - afterProb : afterProb,
            swingPp: Math.round(Math.abs(delta) * 1000) / 10,
            label: text
          };
          round.timelineEvents.push(item);
          if (item.swingPp >= 6) {
            round.swings.push(item);
            allSwings.push(item);
          }
        } else if (["smokegrenade_detonate", "inferno_startburn", "hegrenade_detonate", "flashbang_detonate"].includes(ev.event_name)) {
          round.timelineEvents.push({
            type: ev.event_name === "smokegrenade_detonate" ? "smoke" : ev.event_name === "inferno_startburn" ? "fire" : ev.event_name === "hegrenade_detonate" ? "he" : "flash",
            round: round.number,
            tick,
            sec,
            x: num(ev.x ?? ev.X),
            y: num(ev.y ?? ev.Y),
            durationSec: ev.event_name === "smokegrenade_detonate" ? 18 : ev.event_name === "inferno_startburn" ? 7 : 1.5,
            label: ev.event_name === "smokegrenade_detonate" ? "Smoke" : ev.event_name === "inferno_startburn" ? "Molotov" : ev.event_name === "hegrenade_detonate" ? "HE" : "Flash"
          });
        }
      });

      killsByPlayerInRound.forEach((count, steamid) => {
        const p = playerStats.get(steamid);
        if (!p) return;
        if (count >= 5) p.mk5 += 1;
        else if (count === 4) p.mk4 += 1;
        else if (count === 3) p.mk3 += 1;
        else if (count === 2) p.mk2 += 1;
      });
    });

    const players = [...playerStats.values()]
      .map((p) => ({
        ...p,
        kd: p.deaths ? p.kills / p.deaths : p.kills,
        hsPct: p.kills ? (p.headshots / p.kills) * 100 : 0,
        wpa: Math.round(p.wpa * 100) / 100
      }))
      .sort((a, b) => b.wpa - a.wpa || b.kills - a.kills);

    allSwings.sort((a, b) => b.swingPp - a.swingPp);

    return {
      fileName: fileName || "demo.dem",
      mapName: rawMap,
      mapLabel: mapInfo.label,
      mapMeta: {
        ...mapInfo,
        bounds: Number.isFinite(minX) ? { minX: minX - 240, maxX: maxX + 240, minY: minY - 240, maxY: maxY + 240 } : null
      },
      ctScore,
      tScore,
      rounds,
      players,
      swings: allSwings.slice(0, 40)
    };
  }

  // Gera uma demo tática de demonstração para testar o player 2D sem precisar ter um .dem local
  function createSampleAnalysis(matchContext) {
    const teamA = matchContext?.teamA || "Garagem Esports";
    const teamB = matchContext?.teamB || "Churrasqueira Gaming";
    const ctNames = ["Martin", "cerex", "Oblivion", "Cenzir", "Técnico"];
    const tNames = ["lanches", "GJota", "Cuazzi", "ROMAOCrazy", "MECTREFF"];

    const buildRound = (number, winnerSide, ctScore, tScore) => {
      const startTick = number * 10000;
      const frames = [];
      const totalFrames = 90;
      // Posições reais na de_mirage (CT: Ticket, Stairs, Jungle, Connector, Window; T: Ramp, Palace, Mid)
      const ctBase = [[-1380, -2180], [-740, -1420], [-1080, -1240], [-760, -820], [-1140, -560]];
      const tBase = [[620, -1460], [520, -2140], [320, -1680], [220, -520], [-180, -340]];

      for (let i = 0; i < totalFrames; i += 1) {
        const t = i / (totalFrames - 1);
        const tick = startTick + i * SAMPLE_STRIDE * 4;
        const planted = i >= 48;
        const players = [];
        ctBase.forEach(([bx, by], idx) => {
          const alive = !(idx === 0 && i >= 30) && !(idx === 2 && i >= 54) && !(winnerSide === "T" && i >= 78 && idx >= 3);
          const x = bx + Math.sin(t * Math.PI * 1.3 + idx) * 140 + (planted ? 160 * (t - 0.5) : 0);
          const y = by + Math.cos(t * Math.PI * 1.1 + idx) * 140 - (planted ? 180 * (t - 0.5) : 0);
          players.push({
            steamid: `ct-${idx}`, name: ctNames[idx], side: "CT", x, y,
            yaw: (Math.atan2(-1680 - y, -250 - x) * 180) / Math.PI,
            hp: alive ? Math.max(18, 100 - (idx === 1 && i > 40 ? 48 : 0)) : 0,
            alive, weapon: idx === 1 ? "AWP" : "M4A4", armor: 100, helmet: true, defuser: idx % 2 === 0, money: 3400
          });
        });
        tBase.forEach(([bx, by], idx) => {
          const alive = !(idx === 1 && i >= 36) && !(idx === 3 && i >= 62) && !(winnerSide === "CT" && i >= 78);
          const targetX = idx < 3 ? -540 + (idx - 1) * 140 : -720;
          const targetY = idx < 3 ? -1760 + (idx - 1) * 120 : -1120;
          const x = bx + (targetX - bx) * Math.min(1, t * 1.25) + Math.cos(t * 4 + idx) * 45;
          const y = by + (targetY - by) * Math.min(1, t * 1.25) + Math.sin(t * 3 + idx) * 45;
          players.push({
            steamid: `t-${idx}`, name: tNames[idx], side: "T", x, y,
            yaw: (Math.atan2(-1480 - y, -1100 - x) * 180) / Math.PI,
            hp: alive ? Math.max(24, 100 - (idx === 0 && i > 50 ? 60 : 0)) : 0,
            alive, weapon: idx === 0 ? "AK-47" : "Galil AR", armor: 100, helmet: true, defuser: false, money: 2950
          });
        });
        const ctAlive = players.filter((p) => p.side === "CT" && p.alive).length;
        const tAlive = players.filter((p) => p.side === "T" && p.alive).length;
        const ctHp = players.filter((p) => p.side === "CT" && p.alive).reduce((s, p) => s + p.hp, 0);
        const tHp = players.filter((p) => p.side === "T" && p.alive).reduce((s, p) => s + p.hp, 0);
        frames.push({
          tick,
          elapsedSec: i * 0.5,
          players,
          planted,
          ctProb: estimateCtWinProb({ ctAlive, tAlive, ctHp, tHp, bombPlanted: planted, timeLeftSec: planted ? Math.max(4, 40 - (i - 48) * 0.5) : 115 - i * 0.5 })
        });
      }

      const timelineEvents = [
        { type: "smoke", round: number, tick: frames[22].tick, sec: 11, x: -1120, y: -1350, durationSec: 18, label: "Smoke Jungle / Stairs" },
        { type: "fire", round: number, tick: frames[26].tick, sec: 13, x: -340, y: -1580, durationSec: 7, label: "Molotov Tetris" },
        { type: "kill", round: number, tick: frames[30].tick, sec: 15, side: "T", actor: tNames[0], target: ctNames[0], weapon: "AK-47", hs: true, x: -1240, y: -2060, beforeProb: 0.52, afterProb: 0.74, swingPp: 22.0, label: `${tNames[0]} eliminou ${ctNames[0]} (AK-47) · HS` },
        { type: "kill", round: number, tick: frames[36].tick, sec: 18, side: "CT", actor: ctNames[1], target: tNames[1], weapon: "AWP", hs: false, x: -180, y: -2040, beforeProb: 0.26, afterProb: 0.51, swingPp: 25.0, label: `${ctNames[1]} eliminou ${tNames[1]} (AWP)` },
        { type: "bomb_planted", round: number, tick: frames[48].tick, sec: 24, side: "T", actor: tNames[2], x: -560, y: -1760, beforeProb: 0.49, afterProb: 0.69, swingPp: 20.0, label: `${tNames[2]} plantou a C4 no Bomb A` },
        { type: "kill", round: number, tick: frames[62].tick, sec: 31, side: "CT", actor: ctNames[1], target: tNames[3], weapon: "AWP", hs: true, x: -720, y: -1260, beforeProb: 0.31, afterProb: 0.64, swingPp: 33.0, label: `${ctNames[1]} eliminou ${tNames[3]} (AWP) · HS` }
      ];

      return {
        number,
        startTick,
        endTick: frames[frames.length - 1].tick,
        winnerSide,
        reason: winnerSide === "CT" ? "Bomb Defused" : "Eliminação",
        ctScore,
        tScore,
        durationSec: 45,
        frames,
        winProbSeries: frames.map((f) => ({ tick: f.tick, ctProb: f.ctProb })),
        timelineEvents,
        swings: timelineEvents.filter((e) => (e.swingPp || 0) >= 15)
      };
    };

    const rounds = [
      buildRound(1, "CT", 1, 0),
      buildRound(2, "T", 1, 1),
      buildRound(3, "CT", 2, 1)
    ];
    const allSwings = rounds.flatMap((r) => r.swings).sort((a, b) => b.swingPp - a.swingPp);
    return {
      fileName: `simulacao-${teamA.toLowerCase().replace(/\s+/g, "-")}-vs-${teamB.toLowerCase().replace(/\s+/g, "-")}.dem`,
      isSample: true,
      mapName: "de_mirage",
      mapLabel: "Mirage (Simulação)",
      mapMeta: {
        ...MAP_META.de_mirage
      },
      ctScore: 2,
      tScore: 1,
      rounds,
      swings: allSwings,
      players: [
        { name: ctNames[1], side: "CT", kills: 6, deaths: 1, assists: 1, headshots: 3, hsPct: 50, openingKills: 1, openingDeaths: 0, mk2: 2, mk3: 1, mk4: 0, mk5: 0, wpa: 0.58, kd: 6.0 },
        { name: tNames[0], side: "T", kills: 4, deaths: 2, assists: 1, headshots: 3, hsPct: 75, openingKills: 2, openingDeaths: 0, mk2: 1, mk3: 0, mk4: 0, mk5: 0, wpa: 0.34, kd: 2.0 },
        { name: ctNames[3], side: "CT", kills: 3, deaths: 2, assists: 2, headshots: 1, hsPct: 33.3, openingKills: 0, openingDeaths: 0, mk2: 1, mk3: 0, mk4: 0, mk5: 0, wpa: 0.19, kd: 1.5 },
        { name: tNames[2], side: "T", kills: 2, deaths: 3, assists: 1, headshots: 1, hsPct: 50, openingKills: 0, openingDeaths: 1, mk2: 0, mk3: 0, mk4: 0, mk5: 0, wpa: -0.14, kd: 0.67 }
      ]
    };
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function projectPoint(x, y, mapMeta, size, useOfficialRadar = false) {
    if (useOfficialRadar && mapMeta && !mapMeta.autoBounds) {
      const px = (x - mapMeta.posX) / mapMeta.scale;
      const py = (mapMeta.posY - y) / mapMeta.scale;
      return { cx: (px / 1024) * size, cy: (py / 1024) * size };
    }
    const pad = 42;
    const usable = size - pad * 2;
    if (mapMeta?.bounds) {
      const { minX, maxX, minY, maxY } = mapMeta.bounds;
      const span = Math.max(maxX - minX, maxY - minY, 1);
      const offsetX = (span - (maxX - minX)) / 2;
      const offsetY = (span - (maxY - minY)) / 2;
      return {
        cx: pad + ((x - minX + offsetX) / span) * usable,
        cy: pad + ((maxY - y + offsetY) / span) * usable
      };
    }
    const px = ((x - mapMeta.posX) / mapMeta.scale) / 1024;
    const py = ((mapMeta.posY - y) / mapMeta.scale) / 1024;
    return { cx: pad + px * usable, cy: pad + py * usable };
  }

  function drawTacticalCanvas(canvas, analysis, round, frameIndex, showNames, onRadarReady) {
    const ctx = canvas.getContext("2d");
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);

    const radarImg = getRadarImage(analysis.mapName, onRadarReady);
    const useOfficialRadar = Boolean(radarImg && !analysis.mapMeta?.autoBounds);

    if (useOfficialRadar) {
      ctx.fillStyle = "#0a0d13";
      ctx.fillRect(0, 0, size, size);
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.drawImage(radarImg, 0, 0, size, size);
      ctx.restore();
      const vignette = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.32, size * 0.5, size * 0.5, size * 0.72);
      vignette.addColorStop(0, "rgba(10, 13, 19, 0)");
      vignette.addColorStop(1, "rgba(10, 13, 19, 0.35)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, size, size);
    } else {
      // Fundo tático fallback caso o mapa não tenha radar oficial
      const bg = ctx.createRadialGradient(size * 0.5, size * 0.45, 40, size * 0.5, size * 0.5, size * 0.65);
      bg.addColorStop(0, "#19202e");
      bg.addColorStop(1, "#0d1118");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = "rgba(148, 163, 184, 0.07)";
      ctx.lineWidth = 1;
      const step = size / 12;
      for (let i = 1; i < 12; i += 1) {
        ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * step); ctx.lineTo(size, i * step); ctx.stroke();
      }
    }

    // Badge discreto do mapa no canto superior esquerdo
    ctx.fillStyle = "rgba(10, 13, 19, 0.72)";
    ctx.fillRect(12, 12, Math.max(120, analysis.mapLabel.length * 9.5 + 22), 28);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = '700 13px "Chakra Petch", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(analysis.mapLabel.toUpperCase(), 22, 31);

    const frame = round.frames[frameIndex];
    if (!frame) return;

    // Granadas ativas neste instante
    for (const ev of round.timelineEvents) {
      if (!["smoke", "fire", "he", "flash"].includes(ev.type)) continue;
      const age = (frame.tick - ev.tick) / TICK_RATE;
      if (age < 0 || age > (ev.durationSec || 5)) continue;
      if (!ev.x && !ev.y) continue;
      const { cx, cy } = projectPoint(ev.x, ev.y, analysis.mapMeta, size, useOfficialRadar);
      if (ev.type === "smoke") {
        const alpha = Math.max(0.18, 0.55 * (1 - age / (ev.durationSec || 18)));
        ctx.fillStyle = `rgba(226, 232, 240, ${alpha})`;
        ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (ev.type === "fire") {
        ctx.fillStyle = "rgba(249, 115, 22, 0.34)";
        ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(251, 146, 60, 0.85)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        ctx.strokeStyle = ev.type === "flash" ? "rgba(254, 249, 195, 0.85)" : "rgba(239, 68, 68, 0.85)";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, 10 + age * 14, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // Marcas de eliminações recentes no round
    for (const ev of round.timelineEvents) {
      if (ev.type !== "kill" || ev.tick > frame.tick) continue;
      if (!ev.x && !ev.y) continue;
      const { cx, cy } = projectPoint(ev.x, ev.y, analysis.mapMeta, size, useOfficialRadar);
      ctx.strokeStyle = ev.side === "CT" ? "rgba(56, 189, 248, 0.55)" : "rgba(245, 158, 11, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - 5, cy - 5); ctx.lineTo(cx + 5, cy + 5); ctx.moveTo(cx + 5, cy - 5); ctx.lineTo(cx - 5, cy + 5); ctx.stroke();
    }

    // C4 plantada
    const plantEv = round.timelineEvents.find((e) => e.type === "bomb_planted" && e.tick <= frame.tick);
    if (plantEv && (plantEv.x || plantEv.y)) {
      const { cx, cy } = projectPoint(plantEv.x, plantEv.y, analysis.mapMeta, size, useOfficialRadar);
      ctx.fillStyle = "rgba(239, 68, 68, 0.25)";
      ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ef4444";
      ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = '700 10px "Chakra Petch", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("C4", cx, cy - 11);
    }

    // Jogadores vivos com cone de visão (FOV)
    for (const p of frame.players) {
      if (!p.alive) continue;
      const { cx, cy } = projectPoint(p.x, p.y, analysis.mapMeta, size, useOfficialRadar);
      const rad = (-p.yaw * Math.PI) / 180;
      const color = p.side === "CT" ? "#38bdf8" : "#f59e0b";

      // Cone de visão
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rad);
      const cone = ctx.createLinearGradient(0, 0, 34, 0);
      cone.addColorStop(0, p.side === "CT" ? "rgba(56, 189, 248, 0.34)" : "rgba(245, 158, 11, 0.34)");
      cone.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 34, -0.38, 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Círculo do jogador
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(cx, cy, 8.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#0b0e14";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Arco de HP
      if (p.hp < 100) {
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, 11.5, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p.hp) / 100);
        ctx.stroke();
      }

      if (showNames) {
        ctx.font = '600 11px Barlow, sans-serif';
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(11, 14, 20, 0.78)";
        const label = p.name.slice(0, 14);
        const tw = ctx.measureText(label).width + 8;
        ctx.fillRect(cx - tw / 2, cy + 12, tw, 15);
        ctx.fillStyle = "#f8fafc";
        ctx.fillText(label, cx, cy + 23);
      }
    }
  }

  function mountDemoAnalyzer(container, matchContext = {}) {
    if (!container) return;
    let analysis = null;
    let activeTab = "replay";
    let roundIdx = 0;
    let frameIdx = 0;
    let playing = false;
    let speed = 1;
    let showNames = true;
    let rafId = null;
    let lastTs = 0;

    const stopLoop = () => {
      playing = false;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    };

    const demoLinks = Array.isArray(matchContext?.demoLinks) ? matchContext.demoLinks.filter((d) => d && d.url) : [];
    const savedReplays = Array.isArray(matchContext?.savedReplays) ? matchContext.savedReplays.filter((r) => r && r.id) : [];
    let selectedSavedIdx = 0;

    const loadSavedReplay = async (item, initialMode = "2d") => {
      if (!item?.id) return;
      try {
        renderStartView(`Carregando replay de ${item.label}…`, 35);
        let payload = null;
        const staticRes = await fetch(`./assets/replays/${encodeURIComponent(item.id)}.replay.gz?v=3`);
        if (staticRes.ok) {
          renderStartView(`Preparando mapa ${item.label}…`, 75);
          const buf = await staticRes.arrayBuffer();
          const bytes = new Uint8Array(buf);
          const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
          if (isGzip && typeof DecompressionStream !== "undefined") {
            const ds = new DecompressionStream("gzip");
            const decompressed = new Response(new Blob([bytes]).stream().pipeThrough(ds));
            payload = await decompressed.json();
          } else {
            payload = JSON.parse(new TextDecoder().decode(bytes));
          }
        } else {
          const fnRes = await fetch(`/api/replay?id=${encodeURIComponent(item.id)}`);
          if (!fnRes.ok) throw new Error(`HTTP ${fnRes.status}`);
          payload = await fnRes.json();
        }
        analysis = payload;
        renderStartView();
        if (window.HLTPCDemoTheater?.open) {
          window.HLTPCDemoTheater.open({
            analysis: payload,
            matchContext,
            savedReplays,
            selectedSavedIdx,
            initialMode,
            autoPlay: true,
            onSwitchSaved: (nextIdx) => {
              selectedSavedIdx = nextIdx;
              loadSavedReplay(savedReplays[nextIdx], initialMode);
            }
          });
          return;
        }
        const firstRealIdx = (analysis.rounds || []).findIndex((r) => (r.durationSec || 0) >= 4 && (r.frames?.length || 0) > 2);
        roundIdx = firstRealIdx >= 0 ? firstRealIdx : 0;
        frameIdx = 0;
        activeTab = "replay";
        renderWorkspace(true);
      } catch (err) {
        renderStartView("", 0, `Não foi possível carregar o replay: ${err?.message || "erro de rede"}`);
      }
    };

    const bindLocalFileInput = (scope) => {
      const input = scope.querySelector("[data-demo-input]");
      const handleFile = async (file) => {
        if (!file) return;
        try {
          renderStartView(`Lendo ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)…`, 12);
          const [parser, buffer] = await Promise.all([loadDemoParser(), file.arrayBuffer()]);
          const bytes = new Uint8Array(buffer);
          analysis = buildDemoAnalysis(parser, bytes, file.name, (msg, pct) => renderStartView(msg, pct));
          renderStartView();
          if (window.HLTPCDemoTheater?.open) {
            window.HLTPCDemoTheater.open({
              analysis,
              matchContext,
              savedReplays,
              selectedSavedIdx,
              autoPlay: true,
              onSwitchSaved: (nextIdx) => {
                selectedSavedIdx = nextIdx;
                loadSavedReplay(savedReplays[nextIdx]);
              }
            });
            return;
          }
          roundIdx = 0; frameIdx = 0; activeTab = "replay";
          renderWorkspace(true);
        } catch (err) {
          renderStartView("", 0, `Erro ao ler demo: ${err?.message || "arquivo inválido"}`);
        }
      };
      input?.addEventListener("change", () => handleFile(input.files?.[0]));
      return handleFile;
    };

    const renderStartView = (statusText = "", progress = 0, errorText = "") => {
      stopLoop();
      if (savedReplays.length) {
        const currentItem = savedReplays[selectedSavedIdx] || savedReplays[0];
        const radarUrl = currentItem.mapKey ? `./assets/radars/${currentItem.mapKey}.png` : "";
        const mapTabs = savedReplays.length > 1
          ? `<div class="demo-saved-tabs">${savedReplays.map((r, i) => `<button type="button" class="${i === selectedSavedIdx ? "active" : ""}" data-pick-saved="${i}">${r.mapKey ? `<img src="./assets/maps/icon-${r.mapKey}.png" alt="" />` : ""}<span>${esc(r.label)}</span>${r.score ? `<small>${esc(r.score.replace(" - ", " : "))}</small>` : ""}</button>`).join("")}</div>`
          : "";
        container.innerHTML = `
          <div class="demo-instant-hero" ${radarUrl ? `style="--demo-radar:url('${esc(radarUrl)}')"` : ""}>
            ${mapTabs}
            <div class="demo-instant-center">
              <button type="button" class="demo-big-play" data-play-saved="2d" ${statusText ? "disabled" : ""}>
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>
                <span>${statusText ? "Carregando…" : `Assistir ${esc(currentItem.label)}`}</span>
              </button>
              <div class="demo-instant-modes">
                <button type="button" class="demo-mode-launch is-3d" data-play-saved="3d" ${statusText ? "disabled" : ""}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
                  <span>Abrir em 3D (POV)</span>
                </button>
                <button type="button" class="demo-mode-launch is-multi" data-play-saved="multi" ${statusText ? "disabled" : ""}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
                  <span>Multi-POV (4 telas)</span>
                </button>
              </div>
              <div class="demo-instant-secondary">
                ${currentItem.demoUrl ? `<a class="lt-btn lt-btn-ghost lt-btn-mini" href="${esc(currentItem.demoUrl)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Baixar .dem</span></a>` : ""}
                <label class="lt-btn lt-btn-ghost lt-btn-mini">
                  <span>Abrir outro .dem</span>
                  <input type="file" accept=".dem" data-demo-input hidden />
                </label>
              </div>
              ${statusText ? `<div class="demo-progress"><div><b style="width:${progress}%"></b></div><small>${esc(statusText)}</small></div>` : ""}
              ${errorText ? `<p class="demo-error">${esc(errorText)}</p>` : ""}
            </div>
          </div>`;

        container.querySelectorAll("[data-pick-saved]").forEach((btn) => {
          btn.addEventListener("click", () => {
            selectedSavedIdx = Number(btn.dataset.pickSaved);
            renderStartView();
          });
        });
        container.querySelectorAll("[data-play-saved]").forEach((btn) => {
          btn.addEventListener("click", () => loadSavedReplay(currentItem, btn.dataset.playSaved || "2d"));
        });
        bindLocalFileInput(container);
        return;
      }

      const linkedMarkup = demoLinks.length ? `
            <div class="demo-linked-list">
              <span>Baixar demo desta partida</span>
              <div class="demo-linked-buttons">
                ${demoLinks.map((d) => `<a class="lt-btn lt-btn-ghost lt-btn-mini" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Baixar ${esc(d.label)}</span></a>`).join("")}
              </div>
            </div>` : "";

      container.innerHTML = `
        <div class="demo-dropzone" data-demo-drop>
          <div class="demo-dropzone-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>
          </div>
          <div class="demo-dropzone-copy">
            <span class="lt-badge">REPLAY 2D</span>
            <h3>Replay ainda não processado para esta partida</h3>
            <p>Você pode baixar a demo abaixo ou carregar um arquivo <code>.dem</code> local para assistir agora.</p>
          </div>
          <div class="demo-dropzone-actions">
            <label class="lt-btn lt-btn-primary">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
              <span>Abrir arquivo .dem</span>
              <input type="file" accept=".dem" data-demo-input hidden />
            </label>
          </div>
          ${linkedMarkup}
          ${statusText ? `<div class="demo-progress"><div><b style="width:${progress}%"></b></div><small>${esc(statusText)}</small></div>` : ""}
          ${errorText ? `<p class="demo-error">${esc(errorText)}</p>` : ""}
        </div>`;

      const drop = container.querySelector("[data-demo-drop]");
      const handleFile = bindLocalFileInput(container);
      drop?.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("dragging"); });
      drop?.addEventListener("dragleave", () => drop.classList.remove("dragging"));
      drop?.addEventListener("drop", (e) => {
        e.preventDefault();
        drop.classList.remove("dragging");
        handleFile(e.dataTransfer?.files?.[0]);
      });
    };

    const renderWorkspace = (autoPlay = false) => {
      if (!analysis) { renderStartView(); return; }
      const round = analysis.rounds[roundIdx] || analysis.rounds[0];
      const frame = round.frames[frameIdx] || round.frames[0];
      const ctPct = frame ? Math.round(frame.ctProb * 100) : 50;
      const tPct = 100 - ctPct;
      const currentSaved = savedReplays[selectedSavedIdx];
      const savedMapSwitcher = savedReplays.length > 1
        ? `<div class="demo-saved-inline">${savedReplays.map((r, i) => `<button type="button" class="${i === selectedSavedIdx ? "active" : ""}" data-switch-saved="${i}">${esc(r.label)}</button>`).join("")}</div>`
        : "";
      const dlBtn = currentSaved?.demoUrl ? `<a class="demo-reset-btn" href="${esc(currentSaved.demoUrl)}" target="_blank" rel="noopener noreferrer" title="Baixar arquivo .dem">Baixar .dem</a>` : "";

      container.innerHTML = `
        <div class="demo-workspace">
          <header class="demo-workspace-bar">
            <div class="demo-workspace-title">
              <span class="lt-badge">${esc(analysis.mapLabel)}</span>
              ${savedMapSwitcher || `<strong>${esc(analysis.fileName)}</strong>`}
              <small>CT ${analysis.ctScore} × ${analysis.tScore} TR · ${analysis.rounds.length} rounds</small>
            </div>
            <div class="demo-workspace-tabs" role="tablist">
              <button type="button" class="${activeTab === "replay" ? "active" : ""}" data-demo-tab="replay">Replay 2D</button>
              <button type="button" class="${activeTab === "swings" ? "active" : ""}" data-demo-tab="swings">Lances (${analysis.swings.length})</button>
              <button type="button" class="${activeTab === "stats" ? "active" : ""}" data-demo-tab="stats">WPA & Stats</button>
              ${dlBtn}
              <button type="button" class="demo-reset-btn" data-demo-reset title="Voltar">Fechar</button>
            </div>
          </header>
          <div class="demo-workspace-body" data-demo-body></div>
        </div>`;

      container.querySelectorAll("[data-switch-saved]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectedSavedIdx = Number(btn.dataset.switchSaved);
          loadSavedReplay(savedReplays[selectedSavedIdx]);
        });
      });
      container.querySelectorAll("[data-demo-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          stopLoop();
          activeTab = btn.dataset.demoTab;
          renderWorkspace();
        });
      });
      container.querySelector("[data-demo-reset]")?.addEventListener("click", () => { analysis = null; renderStartView(); });

      const body = container.querySelector("[data-demo-body]");

      if (activeTab === "swings") {
        body.innerHTML = `
          <div class="demo-swings-panel">
            <header>
              <div><span>MOMENTOS DECISIVOS</span><h4>Maiores viradas de Win Probability (Swings)</h4></div>
              <small>Clique em “Assistir” para saltar direto para o instante no Replay 2D.</small>
            </header>
            ${analysis.swings.length ? `<div class="demo-swings-list">${analysis.swings.map((s) => `
              <article class="demo-swing-row side-${s.side.toLowerCase()}">
                <span class="demo-swing-round">R${s.round} · ${formatClock(s.sec)}</span>
                <b class="demo-swing-side">${s.side}</b>
                <span class="demo-swing-desc">${esc(s.label)}</span>
                <span class="demo-swing-prob">${Math.round(s.beforeProb * 100)}% → ${Math.round(s.afterProb * 100)}%</span>
                <strong class="demo-swing-delta">+${s.swingPp.toFixed(1)} pp</strong>
                <button type="button" class="lt-btn lt-btn-mini" data-watch-round="${s.round}" data-watch-tick="${s.tick}">Assistir →</button>
              </article>`).join("")}</div>` : `<div class="empty compact"><b>Nenhum swing relevante encontrado</b></div>`}
          </div>`;
        body.querySelectorAll("[data-watch-round]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const targetRound = Number(btn.dataset.watchRound) - 1;
            const targetTick = Number(btn.dataset.watchTick) - TICK_RATE * 2;
            roundIdx = Math.max(0, Math.min(analysis.rounds.length - 1, targetRound));
            const r = analysis.rounds[roundIdx];
            frameIdx = Math.max(0, r.frames.findIndex((f) => f.tick >= targetTick));
            activeTab = "replay";
            renderWorkspace(true);
          });
        });
        return;
      }

      if (activeTab === "stats") {
        body.innerHTML = `
          <div class="demo-stats-panel">
            <header>
              <div><span>ANÁLISE DA DEMO</span><h4>Win Probability Added (WPA) e combate</h4></div>
              <small>WPA mede quanto cada jogador aumentou ou reduziu a chance de vitória do time nos rounds.</small>
            </header>
            <div class="tournament-stats-scroll">
              <div class="lt-table demo-wpa-table">
                <header><span>Jogador</span><span>Lado</span><span>K–D</span><span>A</span><span>HS%</span><span>FK–FD</span><span>Multi-kills</span><span>WPA</span></header>
                ${analysis.players.map((p, i) => `
                  <div class="lt-row">
                    <span class="stats-player"><i>${String(i + 1).padStart(2, "0")}</i><b>${esc(p.name)}</b></span>
                    <span class="demo-side-pill side-${p.side.toLowerCase()}">${p.side}</span>
                    <strong>${p.kills}–${p.deaths}</strong>
                    <span>${p.assists}</span>
                    <span>${p.hsPct.toFixed(1)}%</span>
                    <span>${p.openingKills}–${p.openingDeaths}</span>
                    <span>${p.mk2 + p.mk3 + p.mk4 + p.mk5} <small>(${p.mk2}×2K · ${p.mk3}×3K)</small></span>
                    <strong class="${p.wpa > 0 ? "positive" : p.wpa < 0 ? "negative" : ""}">${p.wpa > 0 ? "+" : ""}${p.wpa.toFixed(2)}</strong>
                  </div>`).join("")}
              </div>
            </div>
          </div>`;
        return;
      }

      // Aba Replay 2D
      body.innerHTML = `
        <div class="demo-replay-grid">
          <aside class="demo-rounds-list" aria-label="Rounds da demo">
            <header><span>ROUNDS</span><small>${analysis.rounds.length}</small></header>
            <div>
              ${analysis.rounds.map((r, i) => `
                <button type="button" class="demo-round-btn ${i === roundIdx ? "active" : ""} win-${r.winnerSide.toLowerCase()}" data-select-round="${i}">
                  <b>R${r.number}</b>
                  <span>${r.ctScore}–${r.tScore}</span>
                  <em>${r.winnerSide || "—"}</em>
                </button>`).join("")}
            </div>
          </aside>
          <div class="demo-stage-col">
            <div class="demo-canvas-wrap">
              <canvas width="560" height="560" data-demo-canvas></canvas>
              <div class="demo-canvas-overlay">
                <span class="demo-pill-ct">CT ${ctPct}%</span>
                <span class="demo-pill-clock" data-demo-clock>R${round.number} · ${formatClock(frame?.elapsedSec || 0)} / ${formatClock(round.durationSec)}</span>
                <span class="demo-pill-t">TR ${tPct}%</span>
              </div>
            </div>
            <div class="demo-timeline-box">
              <div class="demo-wp-bar" title="Probabilidade de vitória estimada">
                <i class="ct" data-wp-ct style="width:${ctPct}%"></i>
                <i class="t" data-wp-t style="width:${tPct}%"></i>
              </div>
              <input type="range" min="0" max="${Math.max(0, round.frames.length - 1)}" value="${frameIdx}" data-demo-scrubber aria-label="Linha do tempo do round" />
              <div class="demo-controls">
                <button type="button" class="lt-btn lt-btn-primary lt-btn-mini" data-demo-play>${playing ? "Pausar" : "Reproduzir"}</button>
                <div class="demo-speeds">
                  ${[0.5, 1, 2, 4].map((s) => `<button type="button" class="${speed === s ? "active" : ""}" data-demo-speed="${s}">${s}x</button>`).join("")}
                </div>
                <label class="demo-toggle"><input type="checkbox" ${showNames ? "checked" : ""} data-demo-names /> Nomes</label>
              </div>
            </div>
          </div>
          <aside class="demo-players-panel" data-demo-players></aside>
        </div>`;

      const canvas = body.querySelector("[data-demo-canvas]");
      const scrubber = body.querySelector("[data-demo-scrubber]");
      const playBtn = body.querySelector("[data-demo-play]");
      const clockEl = body.querySelector("[data-demo-clock]");
      const wpCt = body.querySelector("[data-wp-ct]");
      const wpT = body.querySelector("[data-wp-t]");
      const playersEl = body.querySelector("[data-demo-players]");

      const updateFrameUI = () => {
        const currentRound = analysis.rounds[roundIdx];
        const currentFrame = currentRound.frames[frameIdx];
        if (!currentFrame) return;
        drawTacticalCanvas(canvas, analysis, currentRound, frameIdx, showNames, () => updateFrameUI());
        const ct = Math.round(currentFrame.ctProb * 100);
        const tr = 100 - ct;
        if (scrubber) scrubber.value = String(frameIdx);
        if (clockEl) clockEl.textContent = `R${currentRound.number} · ${formatClock(currentFrame.elapsedSec)} / ${formatClock(currentRound.durationSec)}`;
        if (wpCt) wpCt.style.width = `${ct}%`;
        if (wpT) wpT.style.width = `${tr}%`;

        const cts = currentFrame.players.filter((p) => p.side === "CT");
        const ts = currentFrame.players.filter((p) => p.side === "T");
        const renderGroup = (title, cls, list) => `
          <section class="demo-team-roster ${cls}">
            <header><b>${title}</b><span>${list.filter((p) => p.alive).length}/${list.length} vivos</span></header>
            ${list.map((p) => `
              <div class="demo-player-line ${p.alive ? "" : "dead"}">
                <div class="demo-player-top"><b>${esc(p.name)}</b><small>${esc(p.weapon || "—")}</small></div>
                <div class="demo-player-hp"><i style="width:${p.hp}%"></i><span>${p.hp} HP · \$${p.money}</span></div>
              </div>`).join("")}
          </section>`;
        const recentKills = currentRound.timelineEvents.filter((e) => e.type === "kill" && e.tick <= currentFrame.tick).slice(-4).reverse();
        if (playersEl) {
          playersEl.innerHTML = `
            ${renderGroup("COUNTER-TERRORISTS", "ct", cts)}
            ${renderGroup("TERRORISTS", "t", ts)}
            <section class="demo-killfeed">
              <header><b>KILL FEED DO ROUND</b></header>
              ${recentKills.length ? recentKills.map((k) => `<div class="demo-kf-row"><span>${formatClock(k.sec)}</span><b>${esc(k.actor)}</b> → <em>${esc(k.target)}</em>${k.hs ? "<i>HS</i>" : ""}</div>`).join("") : `<small>Nenhuma eliminação até este instante.</small>`}
            </section>`;
        }
      };

      const startPlayback = () => {
        if (playing) return;
        playing = true;
        if (playBtn) playBtn.textContent = "Pausar";
        lastTs = performance.now();
        const stride = Number(analysis.sampleStride || SAMPLE_STRIDE);
        const stepLoop = (ts) => {
          if (!playing) return;
          const dt = (ts - lastTs) / 1000;
          const fps = (TICK_RATE / stride) * speed;
          if (dt >= 1 / fps) {
            lastTs = ts;
            frameIdx += 1;
            if (frameIdx >= analysis.rounds[roundIdx].frames.length) {
              if (roundIdx + 1 < analysis.rounds.length) {
                stopLoop();
                roundIdx += 1;
                frameIdx = 0;
                renderWorkspace(true);
                return;
              }
              frameIdx = analysis.rounds[roundIdx].frames.length - 1;
              stopLoop();
              if (playBtn) playBtn.textContent = "Reproduzir";
            }
            updateFrameUI();
          }
          rafId = requestAnimationFrame(stepLoop);
        };
        rafId = requestAnimationFrame(stepLoop);
      };

      playBtn?.addEventListener("click", () => {
        if (playing) {
          stopLoop();
          playBtn.textContent = "Reproduzir";
        } else {
          if (frameIdx >= analysis.rounds[roundIdx].frames.length - 1) frameIdx = 0;
          startPlayback();
        }
      });

      scrubber?.addEventListener("input", () => {
        frameIdx = Number(scrubber.value);
        updateFrameUI();
      });

      body.querySelectorAll("[data-select-round]").forEach((btn) => {
        btn.addEventListener("click", () => {
          stopLoop();
          roundIdx = Number(btn.dataset.selectRound);
          frameIdx = 0;
          renderWorkspace();
        });
      });

      body.querySelectorAll("[data-demo-speed]").forEach((btn) => {
        btn.addEventListener("click", () => {
          speed = Number(btn.dataset.demoSpeed);
          body.querySelectorAll("[data-demo-speed]").forEach((b) => b.classList.toggle("active", b === btn));
        });
      });

      body.querySelector("[data-demo-names]")?.addEventListener("change", (e) => {
        showNames = e.target.checked;
        updateFrameUI();
      });

      updateFrameUI();
      if (autoPlay) startPlayback();
    };

    renderStartView();
    return {
      selectByReplayId(replayId) {
        if (!replayId || !savedReplays.length) return;
        const idx = savedReplays.findIndex((r) => r.id === replayId);
        if (idx >= 0 && idx !== selectedSavedIdx) {
          selectedSavedIdx = idx;
          renderStartView();
        }
      }
    };
  }

  async function openHighlightReplay({ replayId, roundNumber = 1, focusPlayer = "", startSec = null, matchContext = {} }) {
    if (!replayId || !window.HLTPCDemoTheater?.open) return;
    let payload;
    const staticRes = await fetch(`./assets/replays/${encodeURIComponent(replayId)}.replay.gz`);
    if (staticRes.ok) {
      const buf = await staticRes.arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== "undefined") {
        const ds = new DecompressionStream("gzip");
        const stream = new Blob([bytes]).stream().pipeThrough(ds);
        payload = JSON.parse(await new Response(stream).text());
      } else {
        payload = JSON.parse(new TextDecoder().decode(bytes));
      }
    } else {
      const fnRes = await fetch(`/api/replay?id=${encodeURIComponent(replayId)}`);
      if (!fnRes.ok) throw new Error(`HTTP ${fnRes.status}`);
      payload = await fnRes.json();
    }

    const round = (payload.rounds || []).find((r) => Number(r.number) === Number(roundNumber)) || payload.rounds?.[Math.max(0, Number(roundNumber) - 1)];
    let initialSec = Number.isFinite(Number(startSec)) && startSec !== null ? Math.max(0, Number(startSec)) : 0;
    if ((startSec === null || !Number.isFinite(Number(startSec))) && round && focusPlayer) {
      const target = String(focusPlayer).trim().toLowerCase();
      const firstKill = (round.timelineEvents || []).find((ev) => ev.type === "kill" && String(ev.actor || "").trim().toLowerCase() === target);
      if (firstKill && Number.isFinite(Number(firstKill.sec))) {
        initialSec = Math.max(0, Number(firstKill.sec) - 3.5);
      }
    }

    window.HLTPCDemoTheater.open({
      analysis: payload,
      matchContext,
      savedReplays: [],
      selectedSavedIdx: 0,
      initialRound: Number(round?.number || roundNumber || 1),
      initialSec,
      autoZoom: true,
      autoPlay: true
    });
  }

  window.HLTPCDemoAnalyzer = { mount: mountDemoAnalyzer, openHighlight: openHighlightReplay };
})();
