(() => {
  "use strict";

  const TICK_RATE = 64;
  const MAP_SPACE = 1024;
  const TRADE_WINDOW_TICKS = 5 * TICK_RATE;
  const radarCache = new Map();

  const esc = (v) => String(v ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpAngle = (a, b, t) => {
    let diff = ((b - a + 540) % 360) - 180;
    return a + diff * t;
  };
  const formatClock = (sec) => {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  const formatMoney = (v) => `$${Math.max(0, Math.round(Number(v) || 0)).toLocaleString("pt-BR")}`;

  function getRadarImage(mapName, onLoad) {
    if (!mapName) return null;
    if (radarCache.has(mapName)) {
      const entry = radarCache.get(mapName);
      if (entry.ready) return entry.img;
      if (onLoad && !entry.failed) entry.listeners.push(onLoad);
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

  function mapIconSrc(mapName) {
    const clean = String(mapName || "").toLowerCase();
    return clean.startsWith("de_") ? `./assets/maps/icon-${clean}.png` : "";
  }

  const WEAPON_ICON_MAP = {
    "ak-47": "ak47", "ak47": "ak47",
    "awp": "awp",
    "m4a1-s": "m4a1_silencer", "m4a1 silencer": "m4a1_silencer", "m4a1_silencer": "m4a1_silencer",
    "m4a4": "m4a1", "m4a1": "m4a1",
    "famas": "famas",
    "galil ar": "galilar", "galilar": "galilar",
    "aug": "aug",
    "sg 553": "sg556", "sg556": "sg556", "sg553": "sg556",
    "ssg 08": "ssg08", "ssg08": "ssg08",
    "g3sg1": "g3sg1",
    "scar-20": "scar20", "scar20": "scar20",
    "desert eagle": "deagle", "deagle": "deagle",
    "usp-s": "usp_silencer", "usp silencer": "usp_silencer", "usp_silencer": "usp_silencer",
    "glock-18": "glock", "glock": "glock",
    "p2000": "hkp2000", "hkp2000": "hkp2000",
    "p250": "p250",
    "five-seven": "fiveseven", "fiveseven": "fiveseven",
    "tec-9": "tec9", "tec9": "tec9",
    "cz75-auto": "cz75a", "cz75a": "cz75a",
    "dual berettas": "elite", "elite": "elite",
    "r8 revolver": "revolver", "revolver": "revolver",
    "mp9": "mp9",
    "mac-10": "mac10", "mac10": "mac10",
    "mp7": "mp7",
    "mp5-sd": "mp5sd", "mp5sd": "mp5sd",
    "ump-45": "ump45", "ump45": "ump45",
    "p90": "p90",
    "pp-bizon": "bizon", "bizon": "bizon",
    "xm1014": "xm1014",
    "mag-7": "mag7", "mag7": "mag7",
    "nova": "nova",
    "sawed-off": "sawedoff", "sawedoff": "sawedoff",
    "m249": "m249",
    "negev": "negev",
    "zeus x27": "taser", "taser": "taser",
    "high explosive grenade": "hegrenade", "hegrenade": "hegrenade",
    "flashbang": "flashbang",
    "smoke grenade": "smokegrenade", "smokegrenade": "smokegrenade",
    "molotov": "molotov",
    "incendiary grenade": "incgrenade", "incgrenade": "incgrenade",
    "inferno": "inferno",
    "decoy grenade": "decoy", "decoy": "decoy",
    "c4 explosive": "c4", "c4": "c4", "planted_c4": "planted_c4",
    "knife": "knife", "knife t": "knife_t", "knife_t": "knife_t",
    "bayonet": "bayonet",
    "m9 bayonet": "knife_m9_bayonet", "knife m9 bayonet": "knife_m9_bayonet",
    "karambit": "knife_karambit", "knife karambit": "knife_karambit",
    "butterfly knife": "knife_butterfly", "knife butterfly": "knife_butterfly",
    "skeleton knife": "knife_skeleton", "knife skeleton": "knife_skeleton",
    "talon knife": "knife_widowmaker", "knife widowmaker": "knife_widowmaker",
    "huntsman knife": "knife_tactical", "knife tactical": "knife_tactical",
    "classic knife": "knife_css", "knife css": "knife_css",
    "nomad knife": "knife_outdoor", "knife outdoor": "knife_outdoor",
    "paracord knife": "knife_cord", "knife cord": "knife_cord",
    "kukri knife": "knife_kukri", "knife kukri": "knife_kukri",
    "shadow daggers": "knife_push", "knife push": "knife_push",
    "bowie knife": "knife_survival_bowie",
    "flip knife": "knife_flip",
    "gut knife": "knife_gut",
    "falchion knife": "knife_falchion",
    "stiletto knife": "knife_stiletto",
    "ursus knife": "knife_ursus",
    "navaja knife": "knife_gypsy_jackknife",
    "survival knife": "knife_canis"
  };

  function weaponIconSrc(weaponName) {
    const raw = String(weaponName || "").trim().toLowerCase();
    if (!raw || raw === "world" || raw === "worldent") return "";
    if (WEAPON_ICON_MAP[raw]) return `./assets/weapons/${WEAPON_ICON_MAP[raw]}.svg`;
    const compact = raw.replace(/[^a-z0-9]/g, "");
    if (WEAPON_ICON_MAP[compact]) return `./assets/weapons/${WEAPON_ICON_MAP[compact]}.svg`;
    if (raw.includes("knife") || raw.includes("dagger") || raw.includes("bayonet")) return "./assets/weapons/knife.svg";
    return "";
  }

  function weaponIconMarkup(weaponName, cls = "") {
    const src = weaponIconSrc(weaponName);
    if (!src) return `<span class="dt-wpn-fallback">${esc(weaponName || "—")}</span>`;
    return `<img class="dt-wpn-icon ${cls}" src="${src}" alt="${esc(weaponName)}" title="${esc(weaponName)}" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='./assets/weapons/knife.svg';}" />`;
  }

  const PRIMARY_WPN_RE = /(ak|m4|awp|aug|sg 553|sg556|famas|galil|ssg|scar|g3sg1|mp9|mac.?10|mp7|mp5|ump|p90|bizon|nova|xm1014|mag.?7|sawed|m249|negev)/i;
  const PISTOL_WPN_RE = /(glock|usp|hkp|p2000|p250|five.?seven|tec.?9|cz75|deagle|desert eagle|elite|dual|revolver|r8|taser|zeus)/i;
  const GRENADE_WPN_RE = /(smoke|flash|hegrenade|high explosive|molotov|incgrenade|incendiary|decoy)/i;

  function renderPlayerEquipmentMarkup(p) {
    if (!p?.alive) return '<span class="dt-p-dead-lbl">Eliminado</span>';
    const inv = Array.isArray(p.inv) && p.inv.length ? p.inv : (p.weapon ? [p.weapon] : []);
    const primary = inv.find((w) => PRIMARY_WPN_RE.test(w)) || "";
    const pistol = inv.find((w) => PISTOL_WPN_RE.test(w)) || "";
    const mainWpn = primary || pistol || (p.weapon && !GRENADE_WPN_RE.test(p.weapon) && !/c4/i.test(p.weapon) ? p.weapon : "");
    const hasC4 = inv.some((w) => /c4/i.test(w)) || /c4/i.test(p.weapon || "");
    const nades = inv.filter((w) => GRENADE_WPN_RE.test(w));

    const parts = [];
    if (p.armor === 2) {
      parts.push(`<img class="dt-eq-icon is-gear" src="./assets/weapons/armor_helmet.svg" alt="Colete + Capacete" title="Colete + Capacete" />`);
    } else if (p.armor === 1) {
      parts.push(`<img class="dt-eq-icon is-gear" src="./assets/weapons/kevlar.svg" alt="Colete" title="Colete" />`);
    }
    if (p.defuser) {
      parts.push(`<img class="dt-eq-icon is-defuse" src="./assets/weapons/defuser.svg" alt="Kit de Desarme" title="Kit de Desarme" />`);
    }
    if (hasC4) {
      parts.push(`<img class="dt-eq-icon is-c4" src="./assets/weapons/c4.svg" alt="C4" title="Carregando C4" />`);
    }
    if (mainWpn) {
      parts.push(weaponIconMarkup(mainWpn, "is-hud is-main-eq"));
    }
    if (nades.length) {
      parts.push(`<span class="dt-eq-nades">${nades.map((g) => weaponIconMarkup(g, "is-nade")).join("")}</span>`);
    }
    if (!parts.length) return weaponIconMarkup(p.weapon || "knife", "is-hud");
    return parts.join("");
  }

  function worldToMap(x, y, mapMeta, useOfficialRadar) {
    if (useOfficialRadar && mapMeta && !mapMeta.autoBounds) {
      return {
        mx: (x - mapMeta.posX) / mapMeta.scale,
        my: (mapMeta.posY - y) / mapMeta.scale
      };
    }
    const pad = 64;
    const usable = MAP_SPACE - pad * 2;
    if (mapMeta?.bounds) {
      const { minX, maxX, minY, maxY } = mapMeta.bounds;
      const span = Math.max(maxX - minX, maxY - minY, 1);
      const ox = (span - (maxX - minX)) / 2;
      const oy = (span - (maxY - minY)) / 2;
      return {
        mx: pad + ((x - minX + ox) / span) * usable,
        my: pad + ((maxY - y + oy) / span) * usable
      };
    }
    const px = ((x - (mapMeta?.posX || -2500)) / (mapMeta?.scale || 5)) / 1024;
    const py = (((mapMeta?.posY || 2500) - y) / (mapMeta?.scale || 5)) / 1024;
    return { mx: pad + px * usable, my: pad + py * usable };
  }

  function classifyBuy(players, roundNumber) {
    if (roundNumber === 1 || roundNumber === 13) return "pistol";
    let rifles = 0;
    let smgs = 0;
    let totalMoney = 0;
    for (const p of players) {
      const w = String(p.weapon || "").toLowerCase();
      totalMoney += Number(p.money || 0);
      if (/(ak|m4|awp|aug|sg 553|famas|galil|ssg|scar|g3sg1)/.test(w)) rifles += 1;
      else if (/(mp9|mac 10|mp7|ump|p90|bizon|mp5|nova|xm1014|mag 7|sawed)/.test(w)) smgs += 1;
    }
    if (rifles >= 4) return "full buy";
    if (rifles >= 2 || smgs >= 3) return "force buy";
    if (totalMoney / Math.max(1, players.length) < 1500 && rifles === 0) return "eco";
    return rifles >= 1 ? "force buy" : "eco";
  }

  // Motor de Analytics Avançado (Trades 5s, Clutches 1vX, Viradas / Rounds para Revisar, Economia e Journal)
  function computeAdvancedAnalytics(analysis) {
    const rounds = analysis?.rounds || [];
    const tradeStats = new Map();
    const ensureTrade = (name, side) => {
      const key = String(name || "").trim();
      if (!key) return null;
      if (!tradeStats.has(key)) {
        tradeStats.set(key, { name: key, side: side || "", tradeKills: 0, tradedDeaths: 0, tradeMissed: 0, deaths: 0, kills: 0 });
      }
      const entry = tradeStats.get(key);
      if (side && !entry.side) entry.side = side;
      return entry;
    };

    const clutches = [];
    const reviewRounds = [];
    const tradeEvents = [];
    const economy = {
      CT: { pistol: { w: 0, n: 0 }, "full buy": { w: 0, n: 0 }, "force buy": { w: 0, n: 0 }, eco: { w: 0, n: 0 } },
      T: { pistol: { w: 0, n: 0 }, "full buy": { w: 0, n: 0 }, "force buy": { w: 0, n: 0 }, eco: { w: 0, n: 0 } }
    };

    for (let rIdx = 0; rIdx < rounds.length; rIdx += 1) {
      const r = rounds[rIdx];
      const frames = r.frames || [];
      const events = r.timelineEvents || [];
      const kills = events.filter((e) => e.type === "kill").sort((a, b) => (a.tick || 0) - (b.tick || 0));
      const winSide = r.winnerSide || r.winner || "";

      // 1) Economia por tipo de compra
      const startPlayers = frames[0]?.players || [];
      const ctStart = startPlayers.filter((p) => p.side === "CT");
      const tStart = startPlayers.filter((p) => p.side === "T");
      if (ctStart.length && (winSide === "CT" || winSide === "T")) {
        const ctBuy = classifyBuy(ctStart, r.number);
        const tBuy = classifyBuy(tStart, r.number);
        if (economy.CT[ctBuy]) {
          economy.CT[ctBuy].n += 1;
          if (winSide === "CT") economy.CT[ctBuy].w += 1;
        }
        if (economy.T[tBuy]) {
          economy.T[tBuy].n += 1;
          if (winSide === "T") economy.T[tBuy].w += 1;
        }
      }

      // 2) Trades em janela de 5s
      for (let i = 0; i < kills.length; i += 1) {
        const k = kills[i];
        const aEntry = ensureTrade(k.actor, k.side);
        const victimSide = k.side === "CT" ? "T" : k.side === "T" ? "CT" : "";
        const vEntry = ensureTrade(k.target, victimSide);
        if (aEntry) aEntry.kills += 1;
        if (vEntry) vEntry.deaths += 1;

        let wasTraded = false;
        for (let j = i + 1; j < kills.length; j += 1) {
          const next = kills[j];
          const dtTicks = (next.tick || 0) - (k.tick || 0);
          if (dtTicks > TRADE_WINDOW_TICKS) break;
          if (next.target && next.target === k.actor && next.side === victimSide) {
            wasTraded = true;
            const trader = ensureTrade(next.actor, next.side);
            if (trader) trader.tradeKills += 1;
            if (vEntry) vEntry.tradedDeaths += 1;
            tradeEvents.push({
              round: r.number,
              roundIdx: rIdx,
              tick: next.tick,
              sec: next.sec || 0,
              trader: next.actor,
              killed: k.actor,
              avenged: k.target,
              side: next.side,
              delaySec: +(dtTicks / TICK_RATE).toFixed(1)
            });
            break;
          }
        }
        if (!wasTraded && vEntry && frames.length) {
          // Verifica se havia aliado próximo vivo que não trocou em 5s
          const frameAtDeath = frames.find((f) => f.tick >= k.tick) || frames[frames.length - 1];
          const victimPos = k.x || k.y ? { x: k.x, y: k.y } : null;
          if (frameAtDeath && victimPos) {
            const nearbyAllies = frameAtDeath.players.filter((p) => {
              if (!p.alive || p.side !== victimSide || p.name === k.target) return false;
              const d = Math.hypot((p.x || 0) - victimPos.x, (p.y || 0) - victimPos.y);
              return d <= 900;
            });
            for (const ally of nearbyAllies) {
              const allyEntry = ensureTrade(ally.name, ally.side);
              if (allyEntry) allyEntry.tradeMissed += 1;
            }
          }
        }
      }

      // 3) Detecção de Clutches (1v1 .. 1v5)
      if (frames.length) {
        const seenSideClutch = new Set();
        for (const f of frames) {
          const aliveCt = f.players.filter((p) => p.alive && p.side === "CT");
          const aliveT = f.players.filter((p) => p.alive && p.side === "T");
          if (aliveCt.length === 1 && aliveT.length >= 1 && !seenSideClutch.has("CT")) {
            seenSideClutch.add("CT");
            clutches.push({
              round: r.number,
              roundIdx: rIdx,
              tick: f.tick,
              sec: f.elapsedSec || 0,
              player: aliveCt[0].name,
              side: "CT",
              vsCount: aliveT.length,
              won: winSide === "CT"
            });
          }
          if (aliveT.length === 1 && aliveCt.length >= 1 && !seenSideClutch.has("T")) {
            seenSideClutch.add("T");
            clutches.push({
              round: r.number,
              roundIdx: rIdx,
              tick: f.tick,
              sec: f.elapsedSec || 0,
              player: aliveT[0].name,
              side: "T",
              vsCount: aliveCt.length,
              won: winSide === "T"
            });
          }
        }
      }

      // 4) Rounds para Revisar (Viradas / Advantage Thrown: lado perdeu após atingir >= 70% de chance)
      if (frames.length > 2 && (winSide === "CT" || winSide === "T")) {
        const loserSide = winSide === "CT" ? "T" : "CT";
        let peakLoserProb = 0;
        let peakSec = 0;
        let peakTick = r.startTick || 0;
        let peakScoreline = "";
        for (const f of frames) {
          const loserProb = loserSide === "CT" ? (f.ctProb || 0.5) : (1 - (f.ctProb || 0.5));
          if (loserProb > peakLoserProb) {
            peakLoserProb = loserProb;
            peakSec = f.elapsedSec || 0;
            peakTick = f.tick || 0;
            const ctA = f.players.filter((p) => p.alive && p.side === "CT").length;
            const tA = f.players.filter((p) => p.alive && p.side === "T").length;
            peakScoreline = loserSide === "CT" ? `${ctA}v${tA}` : `${tA}v${ctA}`;
          }
        }
        if (peakLoserProb >= 0.7) {
          reviewRounds.push({
            round: r.number,
            roundIdx: rIdx,
            sec: peakSec,
            tick: peakTick,
            loserSide,
            winnerSide: winSide,
            peakPct: Math.round(peakLoserProb * 100),
            manAdv: peakScoreline,
            ctScore: r.ctScore,
            tScore: r.tScore
          });
        }
      }
    }

    const tradeLeaderboard = [...tradeStats.values()]
      .map((p) => {
        const ops = p.tradeKills + p.tradeMissed;
        return {
          ...p,
          tradeOps: ops,
          tradePct: ops > 0 ? Math.round((p.tradeKills / ops) * 100) : 0,
          tradedPct: p.deaths > 0 ? Math.round((p.tradedDeaths / p.deaths) * 100) : 0
        };
      })
      .sort((a, b) => (b.tradeKills - a.tradeKills) || (b.tradePct - a.tradePct));

    clutches.sort((a, b) => (Number(b.won) - Number(a.won)) || (b.vsCount - a.vsCount) || (a.round - b.round));
    reviewRounds.sort((a, b) => (b.peakPct - a.peakPct) || (a.round - b.round));

    return {
      tradeLeaderboard,
      tradeEvents,
      clutches,
      reviewRounds,
      economy
    };
  }

  function resolveSideIdentities(round, matchContext) {
    const teamA = matchContext?.teamA || "Counter-Terrorists";
    const teamB = matchContext?.teamB || "Terrorists";
    const logoA = matchContext?.teamALogo || "";
    const logoB = matchContext?.teamBLogo || "";
    const norm = (s) => String(s || "").trim().toLowerCase();
    const setA = new Set((matchContext?.teamAPlayers || []).map(norm));
    const setB = new Set((matchContext?.teamBPlayers || []).map(norm));

    const samplePlayers = round?.frames?.[0]?.players || [];
    let ctMatchesA = 0;
    let ctMatchesB = 0;
    for (const p of samplePlayers) {
      const n = norm(p.name);
      if (p.side === "CT") {
        if (setA.has(n)) ctMatchesA += 1;
        if (setB.has(n)) ctMatchesB += 1;
      } else if (p.side === "T") {
        if (setA.has(n)) ctMatchesB += 1;
        if (setB.has(n)) ctMatchesA += 1;
      }
    }

    if (ctMatchesB > ctMatchesA) {
      return { ct: { name: teamB, logo: logoB }, t: { name: teamA, logo: logoA } };
    }
    return { ct: { name: teamA, logo: logoA }, t: { name: teamB, logo: logoB } };
  }

  function inflateCompactReplay(data) {
    if (!data || data.v !== 2 || !Array.isArray(data.rounds)) return data;
    const roster = Array.isArray(data.roster) ? data.roster : [];
    const weapons = Array.isArray(data.weapons) ? data.weapons : [""];
    const invDict = Array.isArray(data.invDict) ? data.invDict : [[]];
    const isDelta = data.enc === "delta";

    const rounds = data.rounds.map((r) => {
      const prevByP = new Map();
      const rawFrames = Array.isArray(r.frames) ? r.frames : [];
      const firstTick = rawFrames.length && Array.isArray(rawFrames[0])
        ? Number(rawFrames[0][0] || 0)
        : Number(r.startTick || 0);
      const frames = rawFrames.length && Array.isArray(rawFrames[0])
        ? rawFrames.map((fr) => {
            const [tick, elapsed10, ctProb1000, plantedBit, pTuples] = fr;
            const exactElapsed = Number.isFinite(tick) && tick >= firstTick
              ? (tick - firstTick) / TICK_RATE
              : (elapsed10 / 10);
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
              elapsedSec: exactElapsed,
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

  // Interpolação contínua a 60+ FPS entre keyframes 32 Hz (zero alocação de Map por frame!)
  const _sampleBMap = new Map();
  function sampleRoundState(round, playSec) {
    const frames = round?.frames || [];
    if (!frames.length) {
      return { keyIndex: 0, tick: round?.startTick || 0, elapsedSec: 0, ctProb: 0.5, planted: false, players: [] };
    }
    if (frames.length === 1 || playSec <= frames[0].elapsedSec) {
      const f = frames[0];
      return { keyIndex: 0, tick: f.tick, elapsedSec: f.elapsedSec, ctProb: f.ctProb, planted: f.planted, players: f.players };
    }
    const lastIdx = frames.length - 1;
    if (playSec >= frames[lastIdx].elapsedSec) {
      const f = frames[lastIdx];
      return { keyIndex: lastIdx, tick: f.tick, elapsedSec: f.elapsedSec, ctProb: f.ctProb, planted: f.planted, players: f.players };
    }

    let lo = 0;
    let hi = lastIdx;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].elapsedSec <= playSec) lo = mid;
      else hi = mid;
    }

    const fA = frames[lo];
    const fB = frames[lo + 1];
    const span = Math.max(0.0001, fB.elapsedSec - fA.elapsedSec);
    const alpha = clamp((playSec - fA.elapsedSec) / span, 0, 1);

    _sampleBMap.clear();
    for (let i = 0; i < fB.players.length; i += 1) {
      const pb = fB.players[i];
      _sampleBMap.set(pb.steamid || pb.name, pb);
    }

    const players = fA.players.map((pa) => {
      const pb = _sampleBMap.get(pa.steamid || pa.name);
      if (!pb || !pa.alive || !pb.alive) return pa;
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      if (dx * dx + dy * dy > 450 * 450) return pa;
      const hasZ = Number.isFinite(Number(pa.z)) && Number.isFinite(Number(pb.z));
      const hasPitch = Number.isFinite(Number(pa.pitch)) && Number.isFinite(Number(pb.pitch));
      return {
        ...pa,
        x: lerp(pa.x, pb.x, alpha),
        y: lerp(pa.y, pb.y, alpha),
        z: hasZ ? lerp(Number(pa.z), Number(pb.z), alpha) : pa.z,
        yaw: lerpAngle(pa.yaw, pb.yaw, alpha),
        pitch: hasPitch ? lerp(Number(pa.pitch), Number(pb.pitch), alpha) : (pa.pitch || 0),
        duck: lerp(Number(pa.duck) || 0, Number(pb.duck) || 0, alpha),
        flash: lerp(Number(pa.flash) || 0, Number(pb.flash) || 0, alpha),
        scoped: alpha > 0.5 ? Boolean(pb.scoped) : Boolean(pa.scoped),
        air: alpha > 0.5 ? Boolean(pb.air) : Boolean(pa.air),
        keys: alpha > 0.5 ? (pb.keys || 0) : (pa.keys || 0),
        hp: alpha > 0.5 ? pb.hp : pa.hp,
        weapon: alpha > 0.5 ? pb.weapon : pa.weapon,
        money: alpha > 0.5 ? pb.money : pa.money,
        armor: alpha > 0.5 ? (pb.armor || 0) : (pa.armor || 0),
        defuser: alpha > 0.5 ? Boolean(pb.defuser) : Boolean(pa.defuser),
        inv: alpha > 0.5 ? (pb.inv || []) : (pa.inv || [])
      };
    });

    return {
      keyIndex: lo,
      tick: lerp(fA.tick, fB.tick, alpha),
      elapsedSec: playSec,
      ctProb: lerp(fA.ctProb, fB.ctProb, alpha),
      planted: fA.planted || (alpha > 0.5 && fB.planted),
      players
    };
  }

  function roundScoresBefore(analysis, roundIdx, currentTick = null) {
    const cur = analysis.rounds[roundIdx];
    if (!cur) return { ct: 0, t: 0 };
    const afterEnd = currentTick !== null && cur.endTick && currentTick >= cur.endTick - 8;
    // Se já temos ctScoreBefore/tScoreBefore (corrigido com halftime/overtime!), usa direto!
    if (Number.isFinite(cur.ctScoreBefore) && Number.isFinite(cur.tScoreBefore)) {
      return afterEnd
        ? { ct: cur.ctScore ?? cur.ctScoreBefore, t: cur.tScore ?? cur.tScoreBefore }
        : { ct: cur.ctScoreBefore, t: cur.tScoreBefore };
    }
    // Fallback para replays antigos sem ctScoreBefore: recalcula trocando lados no halftime!
    let ct = 0, t = 0;
    for (let i = 0; i <= roundIdx; i += 1) {
      const r = analysis.rounds[i];
      if (i > 0) {
        const prevP = analysis.rounds[i - 1]?.frames?.[0]?.players || [];
        const curP = r?.frames?.[0]?.players || [];
        const prevMap = new Map(prevP.map((p) => [p.name, p.side]));
        let same = 0, swap = 0;
        for (const p of curP) {
          const ps = prevMap.get(p.name);
          if (!ps) continue;
          if (ps === p.side) same += 1;
          else swap += 1;
        }
        if (swap > same) [ct, t] = [t, ct];
      }
      if (i === roundIdx && !afterEnd) return { ct, t };
      const win = r.winnerSide || r.winner || "";
      if (win === "CT") ct += 1;
      else if (win === "T") t += 1;
    }
    return { ct, t };
  }

  const TOOL_ICONS = {
    back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>`,
    autoZoom: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6"/><line x1="20" y1="20" x2="15.5" y2="15.5"/><path d="M11 8v6M8 11h6"/></svg>`,
    focus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>`,
    draw: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
    clearDraw: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>`,
    highlights: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 5.4L20 10.6l-4.5 3.8 1.4 5.6L12 17l-4.9 3 1.4-5.6L4 10.6l5.8-2.2Z"/></svg>`,
    trails: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18c4 0 4-12 8-12s4 12 8 12"/><circle cx="20" cy="18" r="2"/></svg>`,
    names: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V5h16v2M12 5v14M9 19h6"/></svg>`,
    utils: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c2.8 3.6 6 6.7 6 11a6 6 0 1 1-12 0c0-4.3 3.2-7.4 6-11z"/></svg>`,
    stats: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
    xray: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>`,
    killSkip: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>`,
    shot: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
    fullscreen: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
    play: `<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 20 12 7 20 7 4"/></svg>`,
    pause: `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
    prev: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7"/><polyline points="18 17 13 12 18 7"/></svg>`,
    next: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 17 18 12 13 7"/><polyline points="6 17 11 12 6 7"/></svg>`,
    download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
    director: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="14" height="10" rx="2"/><polygon points="22 8 16 12 22 16 22 8"/><circle cx="7" cy="12" r="1.5" fill="currentColor" stroke="none"/></svg>`,
    pov: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>`,
    freeCam: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3 3-3 3-3-3 3-3z"/><path d="M12 16l3 3-3 3-3-3 3-3z"/><path d="M2 12l3-3 3 3-3 3-3-3z"/><path d="M16 12l3-3 3 3-3 3-3-3z"/></svg>`,
    orbit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="4.5"/><path d="M19 8.5l2 1.5-2.5 1"/></svg>`,
    weaponVm: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h13l2-2h3v4h-4l-1 2h-4l-1 4H8l1-4H5l-2-4z"/></svg>`,
    sightlines: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="19" r="2"/><path d="M7 17L20 4"/><path d="M14 4h6v6"/></svg>`,
    soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>`,
    soundOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
    layout4: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`,
    layout2: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="7.5" height="16" rx="1"/><rect x="13.5" y="4" width="7.5" height="16" rx="1"/></svg>`
  };

  let activeCleanup = null;
  let engine3DModulePromise = null;

  async function load3DModule() {
    if (!engine3DModulePromise) {
      engine3DModulePromise = import("./demo-3d.js?v=20").catch((err) => {
        engine3DModulePromise = null;
        throw err;
      });
    }
    return engine3DModulePromise;
  }

  function openTheater(options) {
    if (activeCleanup) activeCleanup();

    let analysis = inflateCompactReplay(options.analysis);
    const matchContext = options.matchContext || {};
    const savedReplays = options.savedReplays || [];
    let selectedSavedIdx = options.selectedSavedIdx || 0;
    const onSwitchSaved = options.onSwitchSaved;

    // Pré-computa analytics avançados uma única vez (Trades 5s, Clutches, Viradas, Economia)
    const analytics = computeAdvancedAnalytics(analysis);

    const firstRealIdx = (analysis.rounds || []).findIndex((r) => (r.durationSec || 0) >= 4 && (r.frames?.length || 0) > 2);
    const requestedRoundIdx = Number.isInteger(options.initialRound) && options.initialRound >= 1
      ? Math.max(0, Math.min((analysis.rounds || []).length - 1, options.initialRound - 1))
      : -1;
    let roundIdx = requestedRoundIdx >= 0 ? requestedRoundIdx : (firstRealIdx >= 0 ? firstRealIdx : 0);
    let playSec = Number.isFinite(Number(options.initialSec)) ? Math.max(0, Number(options.initialSec)) : 0;
    let playing = options.autoPlay !== false;
    let speed = 1;
    let viewMode = ["2d", "3d", "multi"].includes(options.initialMode) ? options.initialMode : "2d";
    let cam3DMode = options.initialCam || (options.initialPlayer ? "pov" : "director"); // "director" | "pov" | "free" | "orbit"
    let multiLayout = "2x2";
    let xray3D = true;
    let sound3D = true;
    let quality3D = "high";
    let showViewmodel3D = true;
    let showSightlines3D = true;
    let skipBetweenKills = false;
    let focusedPlayerKey = "";
    let engine3D = null;
    let loading3D = false;

    let autoZoom = Boolean(options.autoZoom);
    let focusMode = false;
    let drawMode = false;
    let showTrails = true;
    let showNames = true;
    let showAllUtils = false;
    let activeDrawer = null; // null | "analytics"
    let analyticsTab = "swings"; // "swings" | "trades" | "clutches" | "review" | "economy" | "journal" | "stats"
    let journalFilter = "all"; // "all" | "kill" | "trade" | "util" | "bomb"
    let lastRenderedKeyIdx = -1;
    let lastRenderedRoundIdx = -1;
    let lastKillFeedSig = "";
    let lastHudSig = "";
    let lastHudPlayers = [];
    let rafId = null;
    let lastTs = 0;

    const cam = { x: 512, y: 512, zoom: 1, targetX: 512, targetY: 512, targetZoom: 1 };
    const drawings = [];
    let currentStroke = null;
    let draggingPan = false;
    let panStart = { x: 0, y: 0, camX: 512, camY: 512 };
    let scrubbing = false;

    const overlay = document.createElement("div");
    overlay.className = "dt-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", `Replay · ${analysis.mapLabel}`);

    const renderShell = () => {
      const currentSaved = savedReplays[selectedSavedIdx];
      const dlBtn = currentSaved?.demoUrl
        ? `<a class="dt-top-btn" href="${esc(currentSaved.demoUrl)}" target="_blank" rel="noopener noreferrer" title="Baixar arquivo .dem">${TOOL_ICONS.download}<span>.dem</span></a>`
        : "";
      const iconMap = mapIconSrc(analysis.mapName);

      overlay.innerHTML = `
        <header class="dt-topbar">
          <div class="dt-top-left">
            <button type="button" class="dt-back-btn" data-dt-close title="Fechar replay (ESC)" aria-label="Fechar replay">${TOOL_ICONS.back}</button>
            <div class="dt-event-pill">
              ${iconMap ? `<img src="${iconMap}" alt="" />` : ""}
              <div class="dt-event-copy">
                <strong>${esc(analysis.mapLabel)}</strong>
                <small>${esc(matchContext.eventName || "HLTPC")}</small>
              </div>
            </div>
          </div>

          <div class="dt-top-center">
            <div class="dt-score-team left">
              <img class="dt-top-team-logo" data-dt-top-ct-logo alt="" hidden />
              <span class="dt-score-side left" data-dt-top-ct-name>CT</span>
            </div>
            <strong class="dt-score-num ct" data-dt-top-ct-score>0</strong>
            <div class="dt-round-clock-box">
              <b data-dt-clock>1:55</b>
              <small><span data-dt-round-label>R1 · ${esc(analysis.mapLabel)}</span></small>
            </div>
            <strong class="dt-score-num t" data-dt-top-t-score>0</strong>
            <div class="dt-score-team right">
              <span class="dt-score-side right" data-dt-top-t-name>TR</span>
              <img class="dt-top-team-logo" data-dt-top-t-logo alt="" hidden />
            </div>
          </div>

          <div class="dt-top-right">
            <div class="dt-mode-switch" role="tablist" aria-label="Modo de visualização">
              <button type="button" class="${viewMode === "2d" ? "active" : ""}" data-dt-mode="2d" title="Radar tático 2D (V)">2D</button>
              <button type="button" class="${viewMode === "3d" ? "active" : ""}" data-dt-mode="3d" title="Visualizador 3D com mapa real do CS2 (V)">3D</button>
              <button type="button" class="${viewMode === "multi" ? "active" : ""}" data-dt-mode="multi" title="Multi-telas POV simultâneas (V)">Multi-POV</button>
            </div>
            <div class="dt-wp-mini" title="Probabilidade estimada do round">
              <span class="ct" data-dt-wp-ct-lbl>50%</span>
              <div class="dt-wp-track"><i class="ct" data-dt-wp-ct style="width:50%"></i><i class="t" data-dt-wp-t style="width:50%"></i></div>
              <span class="t" data-dt-wp-t-lbl>50%</span>
            </div>
            ${dlBtn}
          </div>
        </header>

        <div class="dt-body">
          <aside class="dt-rail" aria-label="Ferramentas do replay">
            <div class="dt-rail-group" data-dt-rail-3d-cam>
              <button type="button" class="dt-tool" data-dt-cam="director" data-tip="Auto-Diretor GOTV">${TOOL_ICONS.director}</button>
              <button type="button" class="dt-tool" data-dt-cam="pov" data-tip="1ª Pessoa (POV)">${TOOL_ICONS.pov}</button>
              <button type="button" class="dt-tool" data-dt-cam="free" data-tip="Câmera Livre (WASD)">${TOOL_ICONS.freeCam}</button>
              <button type="button" class="dt-tool" data-dt-cam="orbit" data-tip="Órbita 3ª Pessoa">${TOOL_ICONS.orbit}</button>
            </div>
            <div class="dt-rail-group" data-dt-rail-multi hidden>
              <button type="button" class="dt-tool" data-dt-mlayout="2x2" data-tip="4 Telas (2×2)">${TOOL_ICONS.layout4}</button>
              <button type="button" class="dt-tool" data-dt-mlayout="2x1" data-tip="2 Telas (2×1)">${TOOL_ICONS.layout2}</button>
            </div>
            <div class="dt-rail-group" data-dt-rail-2d hidden>
              <button type="button" class="dt-tool" data-dt-tool="autoZoom" data-tip="Zoom automático 2D (Z)">${TOOL_ICONS.autoZoom}</button>
              <button type="button" class="dt-tool" data-dt-tool="draw" data-tip="Desenhar tática 2D (D)">${TOOL_ICONS.draw}</button>
              <button type="button" class="dt-tool is-hidden" data-dt-tool="clearDraw" data-tip="Limpar desenhos (Backspace)">${TOOL_ICONS.clearDraw}</button>
              <button type="button" class="dt-tool active" data-dt-tool="trails" data-tip="Rastros 2D (T)">${TOOL_ICONS.trails}</button>
              <button type="button" class="dt-tool" data-dt-tool="utils" data-tip="Todas as utilitárias (G)">${TOOL_ICONS.utils}</button>
            </div>
            <div class="dt-rail-sep"></div>
            <div class="dt-rail-group" data-dt-rail-3d-opts>
              <button type="button" class="dt-tool active" data-dt-tool="viewmodel" data-tip="Arma em 1ª pessoa">${TOOL_ICONS.weaponVm}</button>
              <button type="button" class="dt-tool active" data-dt-tool="sightlines" data-tip="Linhas de mira 3D">${TOOL_ICONS.sightlines}</button>
              <button type="button" class="dt-tool active" data-dt-tool="xray" data-tip="X-Ray 3D (X)">${TOOL_ICONS.xray}</button>
              <button type="button" class="dt-tool active" data-dt-tool="sound" data-tip="Áudio espacial 3D">${TOOL_ICONS.soundOn}</button>
              <button type="button" class="dt-tool dt-tool-text" data-dt-tool="quality" data-tip="Qualidade gráfica 3D (HQ / Média / Leve)">HQ</button>
            </div>
            <div class="dt-rail-sep" data-dt-rail-3d-sep></div>
            <div class="dt-rail-group">
              <button type="button" class="dt-tool" data-dt-tool="highlights" data-tip="Lances & Viradas (H)">${TOOL_ICONS.highlights}</button>
              <button type="button" class="dt-tool" data-dt-tool="stats" data-tip="Análises · Trades · Clutches (A)">${TOOL_ICONS.stats}</button>
              <button type="button" class="dt-tool" data-dt-tool="killSkip" data-tip="Pular entre kills (L)">${TOOL_ICONS.killSkip}</button>
              <button type="button" class="dt-tool active" data-dt-tool="names" data-tip="Nomes dos jogadores (N)">${TOOL_ICONS.names}</button>
              <button type="button" class="dt-tool" data-dt-tool="focus" data-tip="Modo foco (F)">${TOOL_ICONS.focus}</button>
            </div>
            <div class="dt-rail-sep"></div>
            <div class="dt-rail-group">
              <button type="button" class="dt-tool" data-dt-tool="shot" data-tip="Salvar captura do momento">${TOOL_ICONS.shot}</button>
              <button type="button" class="dt-tool" data-dt-tool="fullscreen" data-tip="Tela cheia">${TOOL_ICONS.fullscreen}</button>
            </div>
          </aside>

          <main class="dt-stage" data-dt-stage>
            <canvas class="dt-canvas" data-dt-canvas></canvas>
            <div class="dt-stage-3d" data-dt-stage-3d hidden></div>
            <div class="dt-killfeed" data-dt-killfeed></div>
            <div class="dt-stage-hint" data-dt-hint></div>
            <div class="dt-drawer" data-dt-drawer hidden></div>
          </main>

          <aside class="dt-hud-right" data-dt-hud></aside>
        </div>

        <footer class="dt-timeline-bar">
          <div class="dt-transport">
            <button type="button" class="dt-play-circle" data-dt-play aria-label="Reproduzir ou pausar (Espaço)">${TOOL_ICONS.pause}</button>
            <button type="button" class="dt-step-btn" data-dt-prev title="Round anterior (Shift + ←)">${TOOL_ICONS.prev}</button>
            <button type="button" class="dt-step-btn" data-dt-next title="Próximo round (Shift + →)">${TOOL_ICONS.next}</button>
            <button type="button" class="dt-kill-nav-btn" data-dt-prev-kill title="Kill anterior (J)">‹ Kill</button>
            <button type="button" class="dt-kill-nav-btn" data-dt-next-kill title="Próxima kill (K)">Kill ›</button>
            <select class="dt-speed-select" data-dt-speed aria-label="Velocidade">
              <option value="0.5">0.5x</option>
              <option value="1" selected>1x</option>
              <option value="2">2x</option>
              <option value="4">4x</option>
            </select>
          </div>
          <div class="dt-rounds-strip" data-dt-rounds></div>
          <div class="dt-time-readout" data-dt-time-readout>0:00 / 0:00</div>
        </footer>`;
    };

    renderShell();
    document.body.appendChild(overlay);
    document.body.classList.add("demo-theater-open");

    const stageEl = overlay.querySelector("[data-dt-stage]");
    const canvas = overlay.querySelector("[data-dt-canvas]");
    const ctx = canvas.getContext("2d");
    const stage3DEl = overlay.querySelector("[data-dt-stage-3d]");
    const hudEl = overlay.querySelector("[data-dt-hud]");
    // Event delegation via pointerdown no container da sidebar -> clique 100% instantâneo mesmo em 32 Hz!
    hudEl?.addEventListener("pointerdown", (e) => {
      const btn = e.target?.closest?.("[data-dt-focus-player]");
      if (!btn) return;
      e.preventDefault();
      focusPlayerByKey(btn.dataset.dtFocusPlayer, btn.dataset.dtFocusName);
    });
    const killfeedEl = overlay.querySelector("[data-dt-killfeed]");
    const roundsStripEl = overlay.querySelector("[data-dt-rounds]");
    const drawerEl = overlay.querySelector("[data-dt-drawer]");
    const hintEl = overlay.querySelector("[data-dt-hint]");
    const playBtn = overlay.querySelector("[data-dt-play]");
    const clockEl = overlay.querySelector("[data-dt-clock]");
    const roundLblEl = overlay.querySelector("[data-dt-round-label]");
    const topCtName = overlay.querySelector("[data-dt-top-ct-name]");
    const topTName = overlay.querySelector("[data-dt-top-t-name]");
    const topCtLogo = overlay.querySelector("[data-dt-top-ct-logo]");
    const topTLogo = overlay.querySelector("[data-dt-top-t-logo]");
    const topCtScore = overlay.querySelector("[data-dt-top-ct-score]");
    const topTScore = overlay.querySelector("[data-dt-top-t-score]");
    const wpCtBar = overlay.querySelector("[data-dt-wp-ct]");
    const wpTBar = overlay.querySelector("[data-dt-wp-t]");
    const wpCtLbl = overlay.querySelector("[data-dt-wp-ct-lbl]");
    const wpTLbl = overlay.querySelector("[data-dt-wp-t-lbl]");
    const timeReadoutEl = overlay.querySelector("[data-dt-time-readout]");

    let activeBarFill = null;
    let activeBarThumb = null;
    let activeRoundTrack = null;

    let canvasW = 800;
    let canvasH = 600;
    let canvasDpr = Math.min(window.devicePixelRatio || 1, 2);

    const resizeCanvas = () => {
      if (!stageEl || !canvas) return;
      canvasW = Math.max(300, stageEl.clientWidth);
      canvasH = Math.max(300, stageEl.clientHeight);
      canvasDpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(canvasW * canvasDpr);
      canvas.height = Math.round(canvasH * canvasDpr);
      engine3D?.resize();
    };
    resizeCanvas();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resizeCanvas()) : null;
    ro?.observe(stageEl);

    const showHint = (text) => {
      if (!hintEl) return;
      hintEl.textContent = text;
      hintEl.classList.add("visible");
      clearTimeout(showHint._t);
      showHint._t = setTimeout(() => hintEl.classList.remove("visible"), 1900);
    };

    const render3DSubbar = () => {
      // Todos os controles 3D agora vivem unificados no menu lateral esquerdo (.dt-rail)!
      const is3D = viewMode === "3d";
      const isMulti = viewMode === "multi";
      const is2D = viewMode === "2d";
      const isFirstPerson = cam3DMode === "pov" || cam3DMode === "director";

      const grp3DCam = overlay.querySelector("[data-dt-rail-3d-cam]");
      const grpMulti = overlay.querySelector("[data-dt-rail-multi]");
      const grp2D = overlay.querySelector("[data-dt-rail-2d]");
      const grp3DOpts = overlay.querySelector("[data-dt-rail-3d-opts]");
      const sep3D = overlay.querySelector("[data-dt-rail-3d-sep]");
      if (grp3DCam) grp3DCam.hidden = !is3D;
      if (grpMulti) grpMulti.hidden = !isMulti;
      if (grp2D) grp2D.hidden = !is2D;
      if (grp3DOpts) grp3DOpts.hidden = is2D;
      if (sep3D) sep3D.hidden = is2D;

      overlay.querySelectorAll("[data-dt-cam]").forEach((btn) => {
        btn.classList.toggle("active", is3D && btn.dataset.dtCam === cam3DMode);
      });
      overlay.querySelectorAll("[data-dt-mlayout]").forEach((btn) => {
        btn.classList.toggle("active", isMulti && btn.dataset.dtMlayout === multiLayout);
      });

      const vmBtn = overlay.querySelector('[data-dt-tool="viewmodel"]');
      const slBtn = overlay.querySelector('[data-dt-tool="sightlines"]');
      const sndBtn = overlay.querySelector('[data-dt-tool="sound"]');
      const qualBtn = overlay.querySelector('[data-dt-tool="quality"]');
      if (vmBtn) {
        vmBtn.hidden = !(is3D && isFirstPerson);
        vmBtn.classList.toggle("active", showViewmodel3D);
      }
      if (slBtn) {
        slBtn.hidden = !(is3D && !isFirstPerson);
        slBtn.classList.toggle("active", showSightlines3D);
      }
      if (sndBtn) {
        sndBtn.innerHTML = sound3D ? TOOL_ICONS.soundOn : TOOL_ICONS.soundOff;
        sndBtn.classList.toggle("active", sound3D);
        sndBtn.dataset.tip = sound3D ? "Áudio espacial 3D (Ligado)" : "Áudio espacial 3D (Mudo)";
      }
      if (qualBtn) {
        qualBtn.textContent = quality3D === "high" ? "HQ" : quality3D === "medium" ? "MD" : "LV";
        qualBtn.classList.toggle("active", quality3D === "high");
        qualBtn.dataset.tip = `Qualidade 3D: ${quality3D === "high" ? "Alta (2K)" : quality3D === "medium" ? "Média (1K)" : "Leve (60 FPS)"}`;
      }
    };

    const ensure3DEngine = async () => {
      if (engine3D || loading3D) return engine3D;
      loading3D = true;
      try {
        const mod = await load3DModule();
        if (!overlay.isConnected) return null;
        const Engine = mod.Demo3DEngine || window.HLTPCDemo3DEngine;
        engine3D = new Engine({
          container: stage3DEl,
          mapName: analysis.mapName,
          mapMeta: analysis.mapMeta,
          weaponIconMarkup,
          getPlayerPhoto: typeof matchContext.getPlayerPhoto === "function" ? matchContext.getPlayerPhoto : () => "",
          onSelectPlayer: (key, name) => {
            focusedPlayerKey = key;
            lastRenderedKeyIdx = -1;
            if (name) showHint(`POV · ${name}`);
          },
          onMultiChange: ({ viewMode: nextVm, camMode: nextCam }) => {
            if (nextVm) viewMode = nextVm;
            if (nextCam) cam3DMode = nextCam;
            syncModeUI();
          }
        });
        engine3D.setXRay(xray3D);
        engine3D.setSoundEnabled?.(sound3D);
        engine3D.setQuality?.(quality3D);
        engine3D.setShowNames(showNames);
        engine3D.setShowViewmodel(showViewmodel3D);
        engine3D.setShowSightlines(showSightlines3D);
        engine3D.setMultiLayout(multiLayout);
        engine3D.setViewMode(viewMode === "multi" ? "multi" : "3d");
        engine3D.setCamMode(cam3DMode);
        if (focusedPlayerKey) engine3D.focusPlayer(focusedPlayerKey, cam3DMode);
        engine3D.resize();
      } catch (err) {
        showHint(`Erro ao iniciar motor 3D: ${err?.message || "WebGL indisponível"}`);
        viewMode = "2d";
        syncModeUI();
      } finally {
        loading3D = false;
      }
      return engine3D;
    };

    const syncModeUI = () => {
      const is3D = viewMode !== "2d";
      overlay.querySelectorAll("[data-dt-mode]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.dtMode === viewMode);
      });
      if (canvas) canvas.hidden = is3D;
      if (stage3DEl) stage3DEl.hidden = !is3D;
      render3DSubbar();
      syncToolButtons();
      if (is3D) {
        if (engine3D) {
          engine3D.setViewMode(viewMode === "multi" ? "multi" : "3d");
          engine3D.setCamMode(cam3DMode);
          engine3D.resize();
        } else {
          ensure3DEngine();
        }
      } else {
        resizeCanvas();
      }
    };

    const switchViewMode = (nextMode) => {
      if (!["2d", "3d", "multi"].includes(nextMode)) return;
      viewMode = nextMode;
      syncModeUI();
      showHint(nextMode === "2d" ? "Radar 2D" : nextMode === "3d" ? "Modo 3D" : "Multi-POV sincronizado");
    };

    const syncToolButtons = () => {
      overlay.classList.toggle("is-focus", focusMode);
      overlay.classList.toggle("is-drawing", drawMode && viewMode === "2d");
      const states = {
        autoZoom,
        focus: focusMode,
        draw: drawMode,
        highlights: activeDrawer === "analytics" && (analyticsTab === "swings" || analyticsTab === "review"),
        stats: activeDrawer === "analytics" && !["swings", "review"].includes(analyticsTab),
        killSkip: skipBetweenKills,
        xray: xray3D,
        trails: showTrails,
        names: showNames,
        utils: showAllUtils
      };
      Object.entries(states).forEach(([k, val]) => {
        overlay.querySelector(`[data-dt-tool="${k}"]`)?.classList.toggle("active", Boolean(val));
      });
      overlay.querySelector('[data-dt-tool="clearDraw"]')?.classList.toggle("is-hidden", drawings.length === 0);
    };

    const syncPlayIcon = () => {
      if (playBtn) playBtn.innerHTML = playing ? TOOL_ICONS.pause : TOOL_ICONS.play;
    };

    // Navegação rápida entre kills (J / K)
    const jumpToAdjacentKill = (dir) => {
      const round = analysis.rounds[roundIdx] || analysis.rounds[0];
      const kills = (round.timelineEvents || []).filter((e) => e.type === "kill").sort((a, b) => (a.sec || 0) - (b.sec || 0));
      if (dir > 0) {
        const nextK = kills.find((k) => (k.sec || 0) > playSec + 0.6);
        if (nextK) {
          playSec = Math.max(0, (nextK.sec || 0) - 2.0);
          lastRenderedKeyIdx = -1;
          showHint(`Próxima kill · ${nextK.actor} → ${nextK.target}`);
          return;
        }
        if (roundIdx + 1 < analysis.rounds.length) {
          selectRound(roundIdx + 1, 0, playing);
          const nextRoundKills = (analysis.rounds[roundIdx].timelineEvents || []).filter((e) => e.type === "kill").sort((a, b) => (a.sec || 0) - (b.sec || 0));
          if (nextRoundKills[0]) playSec = Math.max(0, (nextRoundKills[0].sec || 0) - 2.0);
          showHint(`Round ${analysis.rounds[roundIdx].number}`);
        }
      } else {
        const prevK = [...kills].reverse().find((k) => (k.sec || 0) < playSec - 2.4);
        if (prevK) {
          playSec = Math.max(0, (prevK.sec || 0) - 2.0);
          lastRenderedKeyIdx = -1;
          showHint(`Kill anterior · ${prevK.actor} → ${prevK.target}`);
          return;
        }
        if (roundIdx > 0) {
          selectRound(roundIdx - 1, 0, playing);
          const prevRoundKills = (analysis.rounds[roundIdx].timelineEvents || []).filter((e) => e.type === "kill").sort((a, b) => (a.sec || 0) - (b.sec || 0));
          if (prevRoundKills.length) playSec = Math.max(0, (prevRoundKills[prevRoundKills.length - 1].sec || 0) - 2.0);
          showHint(`Round ${analysis.rounds[roundIdx].number}`);
        }
      }
    };

    const renderDrawer = () => {
      if (!drawerEl) return;
      if (!activeDrawer) {
        drawerEl.hidden = true;
        drawerEl.innerHTML = "";
        return;
      }
      drawerEl.hidden = false;

      const tabs = [
        { id: "swings", label: `Lances (${(analysis.swings || []).length})` },
        { id: "trades", label: `Trades · 5s` },
        { id: "clutches", label: `Clutches (${analytics.clutches.length})` },
        { id: "review", label: `Viradas (${analytics.reviewRounds.length})` },
        { id: "economy", label: `Economia` },
        { id: "journal", label: `Eventos` },
        { id: "stats", label: `WPA` }
      ];

      let contentHtml = "";
      if (analyticsTab === "swings") {
        const swings = analysis.swings || [];
        contentHtml = `<div class="dt-drawer-list">
          ${swings.length ? swings.map((s) => `
            <button type="button" class="dt-swing-item side-${String(s.side || "ct").toLowerCase()}" data-dt-jump-round="${s.round}" data-dt-jump-sec="${Math.max(0, (s.sec || 0) - 2.2)}">
              <div class="dt-swing-top"><b>R${s.round} · ${formatClock(s.sec)}</b><em>+${Number(s.swingPp || 0).toFixed(1)} pp</em></div>
              <p>${esc(s.label)}</p>
              <small>${Math.round((s.beforeProb || 0.5) * 100)}% → ${Math.round((s.afterProb || 0.5) * 100)}%</small>
            </button>`).join("") : `<div class="dt-drawer-empty">Nenhum lance decisivo registrado neste mapa.</div>`}
        </div>`;
      } else if (analyticsTab === "trades") {
        const rows = analytics.tradeLeaderboard;
        contentHtml = `
          <div class="dt-stats-list">
            <div class="dt-drawer-note">Janela de 5 segundos após a morte de um aliado próximo.</div>
            <div class="dt-stats-head is-trade"><span>Jogador</span><span>Trade K</span><span>Traded</span><span>% Troca</span></div>
            ${rows.map((p) => `
              <div class="dt-stats-row is-trade">
                <b><i class="dt-side-pip ${p.side === "CT" ? "ct" : "t"}"></i>${esc(p.name)}</b>
                <strong class="${p.tradeKills > 0 ? "pos" : ""}">${p.tradeKills}</strong>
                <span>${p.tradedDeaths}/${p.deaths}</span>
                <strong>${p.tradeOps > 0 ? `${p.tradePct}%` : "—"}</strong>
              </div>`).join("")}
            ${analytics.tradeEvents.length ? `
              <div class="dt-sub-title">Trocas recentes (${analytics.tradeEvents.length})</div>
              ${analytics.tradeEvents.slice(0, 14).map((t) => `
                <button type="button" class="dt-swing-item side-${String(t.side || "ct").toLowerCase()}" data-dt-jump-round="${t.round}" data-dt-jump-sec="${Math.max(0, t.sec - 2.4)}">
                  <div class="dt-swing-top"><b>R${t.round} · ${formatClock(t.sec)}</b><em>${t.delaySec}s</em></div>
                  <p><strong>${esc(t.trader)}</strong> vingou ${esc(t.avenged)} em ${esc(t.killed)}</p>
                </button>`).join("")}` : ""}
          </div>`;
      } else if (analyticsTab === "clutches") {
        const list = analytics.clutches;
        contentHtml = `<div class="dt-drawer-list">
          ${list.length ? list.map((c) => `
            <button type="button" class="dt-swing-item side-${String(c.side || "ct").toLowerCase()}" data-dt-jump-round="${c.round}" data-dt-jump-sec="${Math.max(0, c.sec - 2)}">
              <div class="dt-swing-top">
                <b>R${c.round} · 1v${c.vsCount} (${c.side})</b>
                <em class="${c.won ? "is-win" : "is-loss"}">${c.won ? "VENCEU" : "TENTOU"}</em>
              </div>
              <p><strong>${esc(c.player)}</strong> em clutch 1v${c.vsCount} aos ${formatClock(c.sec)}</p>
            </button>`).join("") : `<div class="dt-drawer-empty">Nenhuma situação de clutch 1vX detectada neste mapa.</div>`}
        </div>`;
      } else if (analyticsTab === "review") {
        const list = analytics.reviewRounds;
        contentHtml = `<div class="dt-drawer-list">
          <div class="dt-drawer-note">Rounds em que uma equipe atingiu 70%+ de chance de vitória e sofreu a virada.</div>
          ${list.length ? list.map((rv) => `
            <button type="button" class="dt-swing-item side-${String(rv.winnerSide || "ct").toLowerCase()}" data-dt-jump-round="${rv.round}" data-dt-jump-sec="${Math.max(0, rv.sec - 2.5)}">
              <div class="dt-swing-top"><b>R${rv.round} · Virada ${rv.winnerSide}</b><em class="is-loss">${rv.loserSide} tinha ${rv.peakPct}%</em></div>
              <p>${rv.loserSide} perdeu vantagem (${rv.manAdv}) aos ${formatClock(rv.sec)}</p>
              <small>Placar após o round: CT ${rv.ctScore} × ${rv.tScore} TR</small>
            </button>`).join("") : `<div class="dt-drawer-empty">Nenhuma virada acima de 70% registrada neste mapa.</div>`}
        </div>`;
      } else if (analyticsTab === "economy") {
        const cats = [
          { key: "pistol", label: "Pistol" },
          { key: "full buy", label: "Full Buy" },
          { key: "force buy", label: "Force / Half" },
          { key: "eco", label: "Eco" }
        ];
        const renderEconSide = (sideKey, label, cls) => `
          <div class="dt-econ-card side-${cls}">
            <header><strong>${label}</strong><span>Taxa de vitória por compra</span></header>
            ${cats.map((c) => {
              const d = analytics.economy[sideKey][c.key];
              const pct = d.n > 0 ? Math.round((d.w / d.n) * 100) : 0;
              return `
                <div class="dt-econ-row">
                  <span>${c.label}</span>
                  <div class="dt-econ-bar"><i style="width:${pct}%"></i></div>
                  <b>${d.n > 0 ? `${pct}%` : "—"} <small>(${d.w}/${d.n})</small></b>
                </div>`;
            }).join("")}
          </div>`;
        contentHtml = `<div class="dt-drawer-list">${renderEconSide("CT", "Counter-Terrorists", "ct")}${renderEconSide("T", "Terrorists", "t")}</div>`;
      } else if (analyticsTab === "journal") {
        const curRound = analysis.rounds[roundIdx] || analysis.rounds[0];
        const rawEvents = (curRound.timelineEvents || []).filter((e) => {
          if (journalFilter === "all") return true;
          if (journalFilter === "kill") return e.type === "kill";
          if (journalFilter === "util") return ["smoke", "fire", "he", "flash"].includes(e.type);
          if (journalFilter === "bomb") return ["bomb_planted", "bomb_defused", "bomb_exploded"].includes(e.type);
          return true;
        });
        const list = journalFilter === "trade"
          ? analytics.tradeEvents.filter((t) => t.round === curRound.number).map((t) => ({
              type: "trade", sec: t.sec, side: t.side, label: `${t.trader} trocou ${t.killed} (${t.delaySec}s)`
            }))
          : rawEvents;
        contentHtml = `
          <div class="dt-journal-filters">
            ${[
              ["all", "Todos"], ["kill", "Kills"], ["trade", "Trades"], ["util", "Utilitárias"], ["bomb", "C4"]
            ].map(([id, lbl]) => `<button type="button" class="${journalFilter === id ? "active" : ""}" data-jfilter="${id}">${lbl}</button>`).join("")}
          </div>
          <div class="dt-drawer-list">
            ${list.length ? list.map((ev) => `
              <button type="button" class="dt-swing-item side-${String(ev.side || "ct").toLowerCase()}" data-dt-jump-round="${curRound.number}" data-dt-jump-sec="${Math.max(0, (ev.sec || 0) - 1.5)}">
                <div class="dt-swing-top"><b>R${curRound.number} · ${formatClock(ev.sec || 0)}</b><em>${esc(ev.type.toUpperCase())}</em></div>
                <p>${esc(ev.label || (ev.type === "kill" ? `${ev.actor} eliminou ${ev.target}` : ev.type))}</p>
              </button>`).join("") : `<div class="dt-drawer-empty">Nenhum evento deste tipo no Round ${curRound.number}.</div>`}
          </div>`;
      } else {
        const players = analysis.players || [];
        contentHtml = `
          <div class="dt-stats-list">
            <div class="dt-stats-head"><span>Jogador</span><span>K–D</span><span>HS%</span><span>FK</span><span>WPA</span></div>
            ${players.map((p) => `
              <div class="dt-stats-row">
                <b>${esc(p.name)}</b>
                <span>${p.kills}–${p.deaths}</span>
                <span>${Number(p.hsPct || 0).toFixed(0)}%</span>
                <span>${p.openingKills || 0}</span>
                <strong class="${p.wpa >= 0 ? "pos" : "neg"}">${p.wpa >= 0 ? "+" : ""}${Math.round((p.wpa || 0) * 100)}%</strong>
              </div>`).join("")}
          </div>`;
      }

      drawerEl.innerHTML = `
        <header class="dt-drawer-head">
          <div><span>CENTRAL TÁTICA HLTPC</span><h4>Análises da Partida</h4></div>
          <button type="button" data-dt-close-drawer aria-label="Fechar">✕</button>
        </header>
        <div class="dt-drawer-tabs" role="tablist">
          ${tabs.map((t) => `<button type="button" class="${analyticsTab === t.id ? "active" : ""}" data-atab="${t.id}">${t.label}</button>`).join("")}
        </div>
        ${contentHtml}`;

      drawerEl.querySelector("[data-dt-close-drawer]")?.addEventListener("click", () => {
        activeDrawer = null;
        renderDrawer();
        syncToolButtons();
      });
      drawerEl.querySelectorAll("[data-atab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          analyticsTab = btn.dataset.atab;
          renderDrawer();
          syncToolButtons();
        });
      });
      drawerEl.querySelectorAll("[data-jfilter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          journalFilter = btn.dataset.jfilter;
          renderDrawer();
        });
      });
      drawerEl.querySelectorAll("[data-dt-jump-round]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const targetRound = Number(btn.dataset.dtJumpRound) - 1;
          const targetSec = Number(btn.dataset.dtJumpSec);
          selectRound(clamp(targetRound, 0, analysis.rounds.length - 1), targetSec, true);
        });
      });
    };

    const renderRoundsStrip = () => {
      if (!roundsStripEl) return;
      const round = analysis.rounds[roundIdx] || analysis.rounds[0];
      const dur = Math.max(1, round.durationSec || 1);
      const events = (round.timelineEvents || []).filter((e) => e.type === "kill" || e.type === "bomb_planted");

      roundsStripEl.innerHTML = analysis.rounds.map((r, i) => {
        const isCurrent = i === roundIdx;
        const winSide = r.winnerSide || r.winner || "";
        const winCls = winSide === "CT" ? "win-ct" : winSide === "T" ? "win-t" : "win-none";
        const showNum = r.number === 1 || r.number % 4 === 1 || isCurrent;
        if (isCurrent) {
          const markers = events.map((ev) => {
            const pct = clamp(((ev.sec || 0) / dur) * 100, 1, 99);
            const cls = ev.type === "bomb_planted" ? "mk-c4" : ev.side === "CT" ? "mk-ct" : "mk-t";
            return `<i class="dt-ev-mark ${cls}" style="left:${pct.toFixed(2)}%" title="${esc(ev.label || "")}"></i>`;
          }).join("");
          return `
            <div class="dt-round-seg is-active" data-dt-active-track>
              <div class="dt-active-track-bar">
                <div class="dt-active-fill" data-dt-active-fill style="width:0%"></div>
                ${markers}
                <div class="dt-active-thumb" data-dt-active-thumb style="left:0%"></div>
              </div>
              <span class="dt-seg-label is-current">R${r.number}</span>
            </div>`;
        }
        return `
          <button type="button" class="dt-round-seg ${winCls}" data-dt-pick-round="${i}" title="Round ${r.number} · CT ${r.ctScore} × ${r.tScore} TR">
            <span class="dt-seg-bar"></span>
            <span class="dt-seg-label">${showNum ? r.number : ""}</span>
          </button>`;
      }).join("");

      roundsStripEl.querySelectorAll("[data-dt-pick-round]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectRound(Number(btn.dataset.dtPickRound), 0, playing);
        });
      });

      activeRoundTrack = roundsStripEl.querySelector("[data-dt-active-track]");
      activeBarFill = roundsStripEl.querySelector("[data-dt-active-fill]");
      activeBarThumb = roundsStripEl.querySelector("[data-dt-active-thumb]");

      if (activeRoundTrack) {
        const seekFromClientX = (clientX) => {
          const bar = activeRoundTrack.querySelector(".dt-active-track-bar");
          if (!bar) return;
          const rect = bar.getBoundingClientRect();
          const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
          const curRound = analysis.rounds[roundIdx];
          const maxSec = curRound.frames?.length ? Math.max(curRound.durationSec || 1, curRound.frames[curRound.frames.length - 1].elapsedSec) : (curRound.durationSec || 1);
          playSec = ratio * maxSec;
          lastRenderedKeyIdx = -1;
        };
        activeRoundTrack.addEventListener("pointerdown", (e) => {
          scrubbing = true;
          activeRoundTrack.setPointerCapture?.(e.pointerId);
          seekFromClientX(e.clientX);
        });
        activeRoundTrack.addEventListener("pointermove", (e) => {
          if (scrubbing) seekFromClientX(e.clientX);
        });
        activeRoundTrack.addEventListener("pointerup", () => { scrubbing = false; });
        activeRoundTrack.addEventListener("pointercancel", () => { scrubbing = false; });
      }
    };

    const focusPlayerByKey = (playerKey, nameHint = "") => {
      if (!playerKey) return;
      focusedPlayerKey = playerKey;
      lastRenderedKeyIdx = -1;
      if (viewMode === "3d") {
        cam3DMode = "pov";
        engine3D?.focusPlayer(playerKey, "pov");
        render3DSubbar();
        showHint(`POV 1ª pessoa · ${nameHint || "Jogador"}`);
      } else if (viewMode === "multi") {
        engine3D?.focusPlayer(playerKey, "pov");
        showHint(`CAM 1 → ${nameHint || "Jogador"}`);
      } else {
        // No modo 2D, centraliza suavemente no jogador clicado!
        const round = analysis.rounds[roundIdx] || analysis.rounds[0];
        const state = sampleRoundState(round, playSec);
        const target = state.players.find((p) => (p.steamid || p.name) === playerKey);
        if (target) {
          const radarImg = getRadarImage(analysis.mapName);
          const useOfficial = Boolean(radarImg && !analysis.mapMeta?.autoBounds);
          const { mx, my } = worldToMap(target.x, target.y, analysis.mapMeta, useOfficial);
          autoZoom = false;
          cam.targetX = clamp(mx, 120, MAP_SPACE - 120);
          cam.targetY = clamp(my, 120, MAP_SPACE - 120);
          cam.targetZoom = Math.max(cam.targetZoom, 1.75);
          syncToolButtons();
          showHint(`Focando ${target.name} · clique em 3D para POV`);
        }
      }
    };

    const renderRightHud = (round, state) => {
      if (!hudEl) return;
      const sides = resolveSideIdentities(round, matchContext);
      const scores = roundScoresBefore(analysis, roundIdx, state.tick);
      const cts = state.players.filter((p) => p.side === "CT").sort((a, b) => (b.alive - a.alive) || a.name.localeCompare(b.name));
      const ts = state.players.filter((p) => p.side === "T").sort((a, b) => (b.alive - a.alive) || a.name.localeCompare(b.name));
      lastHudPlayers = [...cts, ...ts];
      const ctBuy = classifyBuy(cts, round.number);
      const tBuy = classifyBuy(ts, round.number);

      if (topCtName) topCtName.textContent = sides.ct.name;
      if (topTName) topTName.textContent = sides.t.name;
      if (topCtLogo) {
        if (sides.ct.logo) { topCtLogo.src = sides.ct.logo; topCtLogo.hidden = false; }
        else topCtLogo.hidden = true;
      }
      if (topTLogo) {
        if (sides.t.logo) { topTLogo.src = sides.t.logo; topTLogo.hidden = false; }
        else topTLogo.hidden = true;
      }
      if (topCtScore) topCtScore.textContent = String(scores.ct);
      if (topTScore) topTScore.textContent = String(scores.t);
      if (roundLblEl) roundLblEl.textContent = `R${round.number} · ${analysis.mapLabel}`;

      // Só reconstrói o DOM da sidebar quando algo visível realmente muda (evita destruir botões 32x/seg!)
      const hudSig = `${round.number}|${scores.ct}:${scores.t}|${ctBuy}:${tBuy}|${focusedPlayerKey}|` +
        lastHudPlayers.map((p) => `${p.name}:${p.side}:${p.alive ? 1 : 0}:${Math.round(p.hp || 0)}:${Math.round(p.money || 0)}:${p.armor || 0}:${p.defuser ? 1 : 0}:${(p.inv || []).join(",")}`).join(";");
      if (hudSig === lastHudSig) return;
      lastHudSig = hudSig;

      let slotNum = 0;
      const renderTeamBox = (sideCls, info, score, buyLabel, list) => `
        <section class="dt-team-card side-${sideCls}">
          <header class="dt-team-head">
            <div class="dt-team-id">
              ${info.logo ? `<img src="${esc(info.logo)}" alt="" />` : `<i class="dt-side-dot"></i>`}
              <b>${esc(info.name)}</b>
              <span class="dt-buy-tag">${esc(buyLabel)}</span>
            </div>
            <strong>${score}</strong>
          </header>
          <div class="dt-team-rows">
            ${list.map((p) => {
              slotNum += 1;
              const numKey = slotNum === 10 ? "0" : String(slotNum);
              const pKey = p.steamid || p.name;
              const isFocused = focusedPlayerKey && focusedPlayerKey === pKey;
              return `
              <button type="button" class="dt-p-row ${p.alive ? "" : "is-dead"} ${isFocused ? "is-focused" : ""}" data-dt-focus-player="${esc(pKey)}" data-dt-focus-name="${esc(p.name)}" title="Clique ou pressione ${numKey} para focar ${esc(p.name)}">
                <div class="dt-p-top">
                  <span class="dt-p-name"><kbd class="dt-p-kbd">${numKey}</kbd>${esc(p.name)}</span>
                  <span class="dt-p-money">${formatMoney(p.money)}</span>
                </div>
                <div class="dt-p-hpbar"><i style="width:${p.alive ? clamp(p.hp, 0, 100) : 0}%"></i></div>
                <div class="dt-p-bot">
                  <span class="dt-p-weapon dt-p-equip">${renderPlayerEquipmentMarkup(p)}</span>
                  <span class="dt-p-hpnum">${p.alive ? `${p.hp} HP` : "✕"}</span>
                </div>
              </button>`;
            }).join("")}
          </div>
        </section>`;

      hudEl.innerHTML =
        renderTeamBox("ct", sides.ct, scores.ct, ctBuy, cts) +
        renderTeamBox("t", sides.t, scores.t, tBuy, ts);
    };

    const renderKillFeed = (round, currentTick) => {
      if (!killfeedEl) return;
      const recent = (round.timelineEvents || [])
        .filter((e) => e.type === "kill" && e.tick <= currentTick && (currentTick - e.tick) / TICK_RATE <= 7.5)
        .slice(-5);
      const sig = recent.map((k) => `${k.tick}:${k.actor}:${k.target}`).join("|");
      if (sig === lastKillFeedSig) return;
      lastKillFeedSig = sig;
      killfeedEl.innerHTML = recent.map((k) => {
        const aCls = k.side === "CT" ? "ct" : "t";
        const vCls = k.side === "CT" ? "t" : "ct";
        const assisterHtml = k.assister
          ? `<span class="dt-kf-plus">+</span>${k.assistFlash ? `<img class="dt-kf-mod is-flash" src="./assets/weapons/flashbang_assist.svg" alt="Flash Assist" title="Assistência de Flash" />` : ""}<b class="${aCls} is-assist">${esc(k.assister)}</b>`
          : "";
        const blindHtml = k.blind ? `<img class="dt-kf-mod" src="./assets/weapons/blind_kill.svg" alt="Cego" title="Kill cego pela flash" />` : "";
        const wpnHtml = k.suicide
          ? `<img class="dt-kf-mod" src="./assets/weapons/icon_suicide.svg" alt="Suicídio" title="Suicídio" />`
          : weaponIconMarkup(k.weapon || "kill", "is-kf");
        const nsHtml = k.ns ? `<img class="dt-kf-mod" src="./assets/weapons/noscope.svg" alt="No-Scope" title="Sem mira (No-Scope)" />` : "";
        const airHtml = k.air ? `<img class="dt-kf-mod" src="./assets/weapons/inairkill.svg" alt="No ar" title="Kill pulando (No ar)" />` : "";
        const smokeHtml = k.smoke ? `<img class="dt-kf-mod" src="./assets/weapons/smoke_kill.svg" alt="Na smoke" title="Através da smoke" />` : "";
        const wbHtml = k.wb ? `<img class="dt-kf-mod" src="./assets/weapons/penetrate.svg" alt="Varado" title="Varado (Wallbang)" />` : "";
        const hsHtml = k.hs ? `<img class="dt-hs-icon" src="./assets/weapons/icon_headshot.svg" alt="Headshot" title="Headshot" />` : "";
        return `<div class="dt-kf-pill"><b class="${aCls}">${esc(k.actor)}</b>${assisterHtml}<span class="dt-kf-icons">${blindHtml}${wpnHtml}${nsHtml}${airHtml}${smokeHtml}${wbHtml}${hsHtml}</span><b class="${vCls}">${esc(k.target)}</b></div>`;
      }).join("");
    };

    const computeViewTransform = () => {
      const baseScale = Math.min(canvasW, canvasH) / MAP_SPACE;
      const scale = baseScale * cam.zoom;
      const offsetX = canvasW * 0.5 - cam.x * scale;
      const offsetY = canvasH * 0.5 - cam.y * scale;
      return { scale, offsetX, offsetY };
    };

    const screenToMap = (sx, sy) => {
      const { scale, offsetX, offsetY } = computeViewTransform();
      return { mx: (sx - offsetX) / scale, my: (sy - offsetY) / scale };
    };

    const drawFrame = (round, state, dt) => {
      const radarImg = getRadarImage(analysis.mapName, () => {});
      const useOfficialRadar = Boolean(radarImg && !analysis.mapMeta?.autoBounds);

      if (autoZoom) {
        const alive = state.players.filter((p) => p.alive);
        if (alive.length) {
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const p of alive) {
            const { mx, my } = worldToMap(p.x, p.y, analysis.mapMeta, useOfficialRadar);
            if (mx < minX) minX = mx; if (mx > maxX) maxX = mx;
            if (my < minY) minY = my; if (my > maxY) maxY = my;
          }
          const plantEv = (round.timelineEvents || []).find((e) => e.type === "bomb_planted" && e.tick <= state.tick);
          if (plantEv && (plantEv.x || plantEv.y)) {
            const { mx, my } = worldToMap(plantEv.x, plantEv.y, analysis.mapMeta, useOfficialRadar);
            if (mx < minX) minX = mx; if (mx > maxX) maxX = mx;
            if (my < minY) minY = my; if (my > maxY) maxY = my;
          }
          const pad = 175;
          const spanX = Math.max(280, (maxX - minX) + pad * 2);
          const spanY = Math.max(280, (maxY - minY) + pad * 2);
          const fit = Math.min(MAP_SPACE / spanX, MAP_SPACE / spanY);
          cam.targetZoom = clamp(fit, 1.05, 2.25);
          cam.targetX = clamp((minX + maxX) * 0.5, 160, MAP_SPACE - 160);
          cam.targetY = clamp((minY + maxY) * 0.5, 160, MAP_SPACE - 160);
        }
      }

      const smooth = 1 - Math.exp(-Math.min(dt, 0.1) * 5.5);
      cam.x = lerp(cam.x, cam.targetX, smooth);
      cam.y = lerp(cam.y, cam.targetY, smooth);
      cam.zoom = lerp(cam.zoom, cam.targetZoom, smooth);

      ctx.save();
      ctx.scale(canvasDpr, canvasDpr);

      ctx.fillStyle = "#111317";
      ctx.fillRect(0, 0, canvasW, canvasH);

      const { scale, offsetX, offsetY } = computeViewTransform();
      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      if (useOfficialRadar) {
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.drawImage(radarImg, 0, 0, MAP_SPACE, MAP_SPACE);
        ctx.restore();
      } else {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
        ctx.lineWidth = 1 / scale;
        for (let i = 1; i < 12; i += 1) {
          const pos = (MAP_SPACE / 12) * i;
          ctx.beginPath(); ctx.moveTo(pos, 0); ctx.lineTo(pos, MAP_SPACE); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, pos); ctx.lineTo(MAP_SPACE, pos); ctx.stroke();
        }
      }

      if (showTrails && round.frames.length > 1) {
        const startIdx = Math.max(0, state.keyIndex - 16);
        const byPlayer = new Map();
        for (let i = startIdx; i <= state.keyIndex; i += 1) {
          const fr = round.frames[i];
          for (const p of fr.players) {
            if (!p.alive) continue;
            const id = p.steamid || p.name;
            if (!byPlayer.has(id)) byPlayer.set(id, { side: p.side, pts: [] });
            const pt = worldToMap(p.x, p.y, analysis.mapMeta, useOfficialRadar);
            byPlayer.get(id).pts.push(pt);
          }
        }
        for (const p of state.players) {
          if (!p.alive) continue;
          const id = p.steamid || p.name;
          const entry = byPlayer.get(id);
          if (!entry || entry.pts.length < 2) continue;
          entry.pts.push(worldToMap(p.x, p.y, analysis.mapMeta, useOfficialRadar));
          ctx.save();
          ctx.strokeStyle = p.side === "CT" ? "rgba(56, 189, 248, 0.28)" : "rgba(245, 185, 53, 0.28)";
          ctx.lineWidth = 2.6 / cam.zoom;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          entry.pts.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.mx, pt.my);
            else ctx.lineTo(pt.mx, pt.my);
          });
          ctx.stroke();
          ctx.restore();
        }
      }

      for (const ev of (round.timelineEvents || [])) {
        if (!["smoke", "fire", "he", "flash"].includes(ev.type)) continue;
        if (!ev.x && !ev.y) continue;
        const dur = ev.durationSec || (ev.type === "smoke" ? 18 : ev.type === "fire" ? 7 : 1.5);
        const age = (state.tick - ev.tick) / TICK_RATE;
        const isActive = age >= 0 && age <= dur;
        if (!isActive && !showAllUtils) continue;
        const { mx, my } = worldToMap(ev.x, ev.y, analysis.mapMeta, useOfficialRadar);

        if (ev.type === "smoke") {
          const remain = isActive ? clamp(1 - age / dur, 0, 1) : 0.4;
          const r = 34;
          // Verifica se alguma HE abriu buraco nesta smoke nos últimos 2.65s (mecânica CS2)
          let heCut = 0;
          if (isActive) {
            for (const heEv of (round.timelineEvents || [])) {
              if (heEv.type !== "he" || (!heEv.x && !heEv.y)) continue;
              const hAge = (state.tick - heEv.tick) / TICK_RATE;
              if (hAge < 0 || hAge > 2.65) continue;
              if (Math.hypot((heEv.x || 0) - ev.x, (heEv.y || 0) - ev.y) < 320) {
                const open = hAge < 0.14 ? hAge / 0.14 : hAge < 1.45 ? 1 : clamp(1 - (hAge - 1.45) / 1.2, 0, 1);
                heCut = Math.max(heCut, open);
              }
            }
          }
          const alphaScale = 1 - heCut * 0.72;
          const grad = ctx.createRadialGradient(mx, my, 4, mx, my, r);
          grad.addColorStop(0, `rgba(226, 232, 240, ${(isActive ? 0.52 * remain + 0.14 : 0.16) * alphaScale})`);
          grad.addColorStop(1, `rgba(148, 163, 184, ${(isActive ? 0.18 : 0.04) * alphaScale})`);
          ctx.fillStyle = grad;
          ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = heCut > 0.15
            ? `rgba(251, 146, 60, ${0.45 + heCut * 0.4})`
            : (isActive ? "rgba(255, 255, 255, 0.55)" : "rgba(203, 213, 225, 0.25)");
          ctx.lineWidth = 2 / cam.zoom;
          ctx.beginPath();
          ctx.arc(mx, my, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (isActive ? remain : 1));
          ctx.stroke();
        } else if (ev.type === "fire") {
          const pulse = isActive ? 0.9 + Math.sin(performance.now() * 0.012) * 0.1 : 0.45;
          const r = 28 * pulse;
          const grad = ctx.createRadialGradient(mx, my, 2, mx, my, r);
          grad.addColorStop(0, isActive ? "rgba(251, 146, 60, 0.55)" : "rgba(251, 146, 60, 0.2)");
          grad.addColorStop(1, "rgba(239, 68, 68, 0.08)");
          ctx.fillStyle = grad;
          ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = isActive ? "rgba(251, 146, 60, 0.85)" : "rgba(251, 146, 60, 0.35)";
          ctx.lineWidth = 1.8 / cam.zoom;
          ctx.stroke();
        } else if (isActive) {
          const prog = clamp(age / dur, 0, 1);
          ctx.strokeStyle = ev.type === "flash" ? `rgba(254, 249, 195, ${(1 - prog) * 0.9})` : `rgba(239, 68, 68, ${(1 - prog) * 0.9})`;
          ctx.lineWidth = 2.6 / cam.zoom;
          ctx.beginPath(); ctx.arc(mx, my, 10 + prog * 30, 0, Math.PI * 2); ctx.stroke();
        } else if (showAllUtils) {
          ctx.fillStyle = ev.type === "flash" ? "rgba(254, 249, 195, 0.35)" : "rgba(239, 68, 68, 0.35)";
          ctx.beginPath(); ctx.arc(mx, my, 6, 0, Math.PI * 2); ctx.fill();
        }
      }

      for (const ev of (round.timelineEvents || [])) {
        if (ev.type !== "kill" || ev.tick > state.tick || (!ev.x && !ev.y)) continue;
        const { mx, my } = worldToMap(ev.x, ev.y, analysis.mapMeta, useOfficialRadar);
        const age = (state.tick - ev.tick) / TICK_RATE;
        if (age < 0.7) {
          const p = age / 0.7;
          ctx.strokeStyle = ev.side === "CT" ? `rgba(56, 189, 248, ${(1 - p) * 0.85})` : `rgba(245, 185, 53, ${(1 - p) * 0.85})`;
          ctx.lineWidth = 2.5 / cam.zoom;
          ctx.beginPath(); ctx.arc(mx, my, 8 + p * 22, 0, Math.PI * 2); ctx.stroke();
        }
        const s = 6 / cam.zoom;
        ctx.strokeStyle = ev.side === "CT" ? "rgba(245, 185, 53, 0.5)" : "rgba(56, 189, 248, 0.5)";
        ctx.lineWidth = 2.2 / cam.zoom;
        ctx.beginPath();
        ctx.moveTo(mx - s, my - s); ctx.lineTo(mx + s, my + s);
        ctx.moveTo(mx + s, my - s); ctx.lineTo(mx - s, my + s);
        ctx.stroke();
      }

      const plantEv = (round.timelineEvents || []).find((e) => e.type === "bomb_planted" && e.tick <= state.tick);
      if (plantEv && (plantEv.x || plantEv.y)) {
        const { mx, my } = worldToMap(plantEv.x, plantEv.y, analysis.mapMeta, useOfficialRadar);
        const pulse = (performance.now() % 1100) / 1100;
        ctx.strokeStyle = `rgba(239, 68, 68, ${(1 - pulse) * 0.85})`;
        ctx.lineWidth = 2.4 / cam.zoom;
        ctx.beginPath(); ctx.arc(mx, my, 8 + pulse * 26, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = "#ef4444";
        ctx.beginPath(); ctx.arc(mx, my, 7.5 / cam.zoom, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6 / cam.zoom;
        ctx.stroke();
      }

      const invZ = 1 / cam.zoom;
      for (const p of state.players) {
        if (!p.alive) continue;
        const { mx, my } = worldToMap(p.x, p.y, analysis.mapMeta, useOfficialRadar);
        const rad = (-p.yaw * Math.PI) / 180;
        const isCt = p.side === "CT";
        const mainColor = isCt ? "#4aa3ff" : "#f5b935";

        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(rad);
        const coneLen = 46 * invZ;
        const cone = ctx.createLinearGradient(0, 0, coneLen, 0);
        cone.addColorStop(0, isCt ? "rgba(74, 163, 255, 0.38)" : "rgba(245, 185, 53, 0.38)");
        cone.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, coneLen, -0.42, 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        const radius = 10.5 * invZ;
        ctx.fillStyle = mainColor;
        ctx.beginPath(); ctx.arc(mx, my, radius, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 2 * invZ;
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(mx + Math.cos(rad) * (radius * 0.62), my + Math.sin(rad) * (radius * 0.62), 2.3 * invZ, 0, Math.PI * 2);
        ctx.fill();

        if (p.hp < 100 && p.hp > 0) {
          ctx.strokeStyle = p.hp > 40 ? "#4ade80" : "#ef4444";
          ctx.lineWidth = 2.6 * invZ;
          ctx.beginPath();
          ctx.arc(mx, my, radius + 3.5 * invZ, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p.hp) / 100);
          ctx.stroke();
        }

        if (showNames) {
          const label = p.name.slice(0, 14);
          const fontSize = Math.round(12.5 * invZ);
          ctx.font = `600 ${fontSize}px Barlow, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const tw = ctx.measureText(label).width + 12 * invZ;
          const th = 19 * invZ;
          const bx = mx - tw * 0.5;
          const by = my - radius - th - 5 * invZ;
          ctx.fillStyle = isCt ? "rgba(37, 99, 235, 0.72)" : "rgba(180, 115, 18, 0.76)";
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, th, 4 * invZ);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.fillText(label, mx, by + th * 0.52);
        }
      }

      if (drawings.length) {
        ctx.save();
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 3.5 * invZ;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const stroke of drawings) {
          if (stroke.points.length < 2) continue;
          ctx.beginPath();
          stroke.points.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.mx, pt.my);
            else ctx.lineTo(pt.mx, pt.my);
          });
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
      ctx.restore();
    };

    const selectRound = (idx, startSec = 0, keepPlaying = true) => {
      roundIdx = clamp(idx, 0, Math.max(0, analysis.rounds.length - 1));
      playSec = Math.max(0, startSec);
      playing = keepPlaying;
      lastRenderedKeyIdx = -1;
      lastRenderedRoundIdx = -1;
      lastKillFeedSig = "";
      renderRoundsStrip();
      syncPlayIcon();
      if (activeDrawer === "analytics" && analyticsTab === "journal") renderDrawer();
    };

    let lastClockTxt = "";
    let lastClockPlanted = false;
    let lastReadoutTxt = "";
    let lastWpCt = -1;

    const tickLoop = (ts) => {
      const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      const round = analysis.rounds[roundIdx] || analysis.rounds[0];
      const maxSec = round.frames?.length
        ? Math.max(round.durationSec || 1, round.frames[round.frames.length - 1].elapsedSec)
        : Math.max(1, round.durationSec || 1);

      const waitingFor3DMap = viewMode !== "2d" && (!engine3D || (!engine3D.mapLoaded && !engine3D.mapFailed));

      if (playing && !scrubbing && !waitingFor3DMap) {
        playSec += dt * speed;
        // Modo Pular entre Kills [L]: se a próxima kill está a mais de 4s de distância e nenhuma aconteceu nos últimos 2.5s, salta direto!
        if (skipBetweenKills) {
          const kills = (round.timelineEvents || []).filter((e) => e.type === "kill").sort((a, b) => (a.sec || 0) - (b.sec || 0));
          const recentKill = kills.some((k) => Math.abs((k.sec || 0) - playSec) <= 2.6);
          if (!recentKill) {
            const upcoming = kills.find((k) => (k.sec || 0) > playSec + 3.2);
            if (upcoming) playSec = Math.max(playSec, (upcoming.sec || 0) - 2.3);
          }
        }
        if (playSec >= maxSec) {
          if (roundIdx + 1 < analysis.rounds.length) {
            selectRound(roundIdx + 1, 0, true);
          } else {
            playSec = maxSec;
            playing = false;
            syncPlayIcon();
          }
        }
      }

      const activeRound = analysis.rounds[roundIdx] || analysis.rounds[0];
      const activeMaxSec = activeRound.frames?.length
        ? Math.max(activeRound.durationSec || 1, activeRound.frames[activeRound.frames.length - 1].elapsedSec)
        : Math.max(1, activeRound.durationSec || 1);
      const state = sampleRoundState(activeRound, playSec);

      if (viewMode === "2d") {
        drawFrame(activeRound, state, dt);
      } else if (engine3D) {
        engine3D.render(activeRound, state, dt);
      }

      const pct = clamp((playSec / activeMaxSec) * 100, 0, 100);
      if (activeBarFill) activeBarFill.style.width = `${pct.toFixed(2)}%`;
      if (activeBarThumb) activeBarThumb.style.left = `${pct.toFixed(2)}%`;

      const plantEv = (activeRound.timelineEvents || []).find((e) => e.type === "bomb_planted" && e.tick <= state.tick);
      if (clockEl) {
        const nextPlanted = Boolean(plantEv);
        const nextClockTxt = plantEv
          ? formatClock(Math.max(0, 40 - (state.tick - plantEv.tick) / TICK_RATE))
          : formatClock(Math.max(0, 115 - playSec));
        if (nextClockTxt !== lastClockTxt) {
          lastClockTxt = nextClockTxt;
          clockEl.textContent = nextClockTxt;
        }
        if (nextPlanted !== lastClockPlanted) {
          lastClockPlanted = nextPlanted;
          clockEl.classList.toggle("is-planted", nextPlanted);
        }
      }
      if (timeReadoutEl) {
        const nextReadout = `${formatClock(playSec)} / ${formatClock(activeMaxSec)}`;
        if (nextReadout !== lastReadoutTxt) {
          lastReadoutTxt = nextReadout;
          timeReadoutEl.textContent = nextReadout;
        }
      }

      const ctPct = Math.round(state.ctProb * 100);
      if (ctPct !== lastWpCt) {
        lastWpCt = ctPct;
        const tPct = 100 - ctPct;
        if (wpCtBar) wpCtBar.style.width = `${ctPct}%`;
        if (wpTBar) wpTBar.style.width = `${tPct}%`;
        if (wpCtLbl) wpCtLbl.textContent = `${ctPct}%`;
        if (wpTLbl) wpTLbl.textContent = `${tPct}%`;
      }

      if (state.keyIndex !== lastRenderedKeyIdx || roundIdx !== lastRenderedRoundIdx) {
        lastRenderedKeyIdx = state.keyIndex;
        lastRenderedRoundIdx = roundIdx;
        renderRightHud(activeRound, state);
        renderKillFeed(activeRound, state.tick);
      }

      rafId = requestAnimationFrame(tickLoop);
    };

    // Eventos do Canvas 2D
    canvas.addEventListener("wheel", (e) => {
      if (viewMode !== "2d") return;
      e.preventDefault();
      autoZoom = false;
      syncToolButtons();
      const factor = e.deltaY < 0 ? 1.16 : 0.86;
      cam.targetZoom = clamp(cam.targetZoom * factor, 1, 3.6);
      if (cam.targetZoom <= 1.02) {
        cam.targetZoom = 1;
        cam.targetX = 512;
        cam.targetY = 512;
      }
    }, { passive: false });

    canvas.addEventListener("dblclick", () => {
      if (viewMode !== "2d") return;
      autoZoom = false;
      cam.targetZoom = 1;
      cam.targetX = 512;
      cam.targetY = 512;
      syncToolButtons();
      showHint("Câmera centralizada");
    });

    canvas.addEventListener("pointerdown", (e) => {
      if (viewMode !== "2d") return;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      canvas.setPointerCapture?.(e.pointerId);
      if (drawMode) {
        currentStroke = { points: [screenToMap(sx, sy)] };
        drawings.push(currentStroke);
        syncToolButtons();
      } else {
        draggingPan = true;
        autoZoom = false;
        syncToolButtons();
        panStart = { x: e.clientX, y: e.clientY, camX: cam.targetX, camY: cam.targetY };
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      if (viewMode !== "2d") return;
      const rect = canvas.getBoundingClientRect();
      if (drawMode && currentStroke) {
        currentStroke.points.push(screenToMap(e.clientX - rect.left, e.clientY - rect.top));
      } else if (draggingPan) {
        const { scale } = computeViewTransform();
        cam.targetX = clamp(panStart.camX - (e.clientX - panStart.x) / scale, 80, MAP_SPACE - 80);
        cam.targetY = clamp(panStart.camY - (e.clientY - panStart.y) / scale, 80, MAP_SPACE - 80);
      }
    });

    const endPointer = () => { draggingPan = false; currentStroke = null; };
    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", endPointer);

    const closeTheater = () => {
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      ro?.disconnect();
      engine3D?.dispose();
      engine3D = null;
      document.removeEventListener("keydown", onKeyDown);
      if (document.fullscreenElement === overlay) document.exitFullscreen?.().catch(() => {});
      overlay.remove();
      document.body.classList.remove("demo-theater-open");
      activeCleanup = null;
    };
    activeCleanup = closeTheater;

    overlay.querySelector("[data-dt-close]")?.addEventListener("click", closeTheater);
    overlay.querySelectorAll("[data-dt-mode]").forEach((btn) => {
      btn.addEventListener("click", () => switchViewMode(btn.dataset.dtMode));
    });
    playBtn?.addEventListener("click", () => {
      playing = !playing;
      syncPlayIcon();
    });
    overlay.querySelector("[data-dt-prev]")?.addEventListener("click", () => {
      if (playSec > 3) { playSec = 0; lastRenderedKeyIdx = -1; }
      else selectRound(Math.max(0, roundIdx - 1), 0, playing);
    });
    overlay.querySelector("[data-dt-next]")?.addEventListener("click", () => {
      selectRound(Math.min(analysis.rounds.length - 1, roundIdx + 1), 0, playing);
    });
    overlay.querySelector("[data-dt-prev-kill]")?.addEventListener("click", () => jumpToAdjacentKill(-1));
    overlay.querySelector("[data-dt-next-kill]")?.addEventListener("click", () => jumpToAdjacentKill(1));
    overlay.querySelector("[data-dt-speed]")?.addEventListener("change", (e) => {
      speed = Number(e.target.value) || 1;
      showHint(`Velocidade ${speed}x`);
    });

    overlay.querySelectorAll("[data-dt-map]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextIdx = Number(btn.dataset.dtMap);
        if (nextIdx === selectedSavedIdx || !onSwitchSaved) return;
        closeTheater();
        onSwitchSaved(nextIdx);
      });
    });

    const triggerTool = (tool) => {
      if (tool === "autoZoom") {
        autoZoom = !autoZoom;
        if (!autoZoom) { cam.targetZoom = 1; cam.targetX = 512; cam.targetY = 512; }
        showHint(autoZoom ? "Zoom automático ativado" : "Zoom automático desativado");
      } else if (tool === "focus") {
        focusMode = !focusMode;
        showHint(focusMode ? "Modo foco ativado" : "Modo foco desativado");
        setTimeout(resizeCanvas, 40);
      } else if (tool === "draw") {
        if (viewMode !== "2d") { showHint("Desenho tático disponível no modo 2D"); return; }
        drawMode = !drawMode;
        showHint(drawMode ? "Modo desenho: arraste no mapa para riscar" : "Modo desenho desativado");
      } else if (tool === "clearDraw") {
        drawings.length = 0;
        showHint("Desenhos limpos");
      } else if (tool === "highlights") {
        if (activeDrawer === "analytics" && analyticsTab === "swings") {
          activeDrawer = null;
        } else {
          activeDrawer = "analytics";
          analyticsTab = "swings";
        }
        renderDrawer();
      } else if (tool === "stats") {
        if (activeDrawer === "analytics" && analyticsTab !== "swings") {
          activeDrawer = null;
        } else {
          activeDrawer = "analytics";
          analyticsTab = "trades";
        }
        renderDrawer();
      } else if (tool === "killSkip") {
        skipBetweenKills = !skipBetweenKills;
        showHint(skipBetweenKills ? "Pular entre kills ativado (L)" : "Reprodução contínua");
      } else if (tool === "viewmodel") {
        showViewmodel3D = !showViewmodel3D;
        engine3D?.setShowViewmodel(showViewmodel3D);
        render3DSubbar();
        showHint(showViewmodel3D ? "Arma em 1ª pessoa visível" : "Arma em 1ª pessoa oculta");
      } else if (tool === "sightlines") {
        showSightlines3D = !showSightlines3D;
        engine3D?.setShowSightlines(showSightlines3D);
        render3DSubbar();
        showHint(showSightlines3D ? "Linhas de mira 3D visíveis" : "Linhas de mira 3D ocultas");
      } else if (tool === "sound") {
        sound3D = !sound3D;
        engine3D?.setSoundEnabled?.(sound3D);
        render3DSubbar();
        showHint(sound3D ? "Áudio espacial 3D ativado" : "Áudio 3D silenciado");
      } else if (tool === "quality") {
        const nextQ = quality3D === "high" ? "medium" : quality3D === "medium" ? "low" : "high";
        quality3D = nextQ;
        engine3D?.setQuality?.(quality3D);
        render3DSubbar();
        showHint(`Qualidade 3D: ${quality3D === "high" ? "Alta (Sombras 2K)" : quality3D === "medium" ? "Média (Sombras 1K)" : "Leve (60 FPS)"}`);
      } else if (tool === "xray") {
        xray3D = !xray3D;
        engine3D?.setXRay(xray3D);
        render3DSubbar();
        showHint(xray3D ? "X-Ray 3D ativado" : "X-Ray 3D desativado");
      } else if (tool === "trails") {
        showTrails = !showTrails;
        showHint(showTrails ? "Rastros ativados" : "Rastros ocultos");
      } else if (tool === "names") {
        showNames = !showNames;
        engine3D?.setShowNames(showNames);
        showHint(showNames ? "Nomes visíveis" : "Nomes ocultos");
      } else if (tool === "utils") {
        showAllUtils = !showAllUtils;
        showHint(showAllUtils ? "Mostrando todas as utilitárias do round" : "Mostrando apenas utilitárias ativas");
      } else if (tool === "shot") {
        try {
          const link = document.createElement("a");
          link.download = `hltpc-replay-${analysis.mapName}-${viewMode}-R${analysis.rounds[roundIdx]?.number || 1}.png`;
          link.href = viewMode === "2d" ? canvas.toDataURL("image/png") : (engine3D?.getDataURL() || "");
          if (link.href) { link.click(); showHint("Imagem salva!"); }
        } catch {
          showHint("Não foi possível exportar a imagem");
        }
      } else if (tool === "fullscreen") {
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        else overlay.requestFullscreen?.().catch(() => {});
      }
      syncToolButtons();
    };

    overlay.querySelectorAll("[data-dt-tool]").forEach((btn) => {
      btn.addEventListener("click", () => triggerTool(btn.dataset.dtTool));
    });

    overlay.querySelectorAll("[data-dt-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        cam3DMode = btn.dataset.dtCam;
        engine3D?.setCamMode(cam3DMode);
        render3DSubbar();
        const hints = {
          director: "Auto-Diretor GOTV · acompanha duelos e clutches",
          pov: "1ª Pessoa · clique em um jogador ou use 1–0",
          free: "Câmera Livre · arraste e use WASD (duplo clique reseta)",
          orbit: "Órbita 3ª Pessoa · arraste para girar em torno do jogador"
        };
        showHint(hints[cam3DMode] || "");
      });
    });

    overlay.querySelectorAll("[data-dt-mlayout]").forEach((btn) => {
      btn.addEventListener("click", () => {
        multiLayout = btn.dataset.dtMlayout;
        engine3D?.setMultiLayout(multiLayout);
        render3DSubbar();
      });
    });

    const onKeyDown = (e) => {
      if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      if (e.key === "Escape") { e.preventDefault(); closeTheater(); return; }
      if (e.key === " ") { e.preventDefault(); playing = !playing; syncPlayIcon(); return; }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.shiftKey) selectRound(Math.max(0, roundIdx - 1), 0, playing);
        else { playSec = Math.max(0, playSec - 3); lastRenderedKeyIdx = -1; }
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (e.shiftKey) selectRound(Math.min(analysis.rounds.length - 1, roundIdx + 1), 0, playing);
        else { playSec += 3; lastRenderedKeyIdx = -1; }
        return;
      }
      if (e.key === "Backspace" && drawings.length) { e.preventDefault(); triggerTool("clearDraw"); return; }

      // Teclas 1..9 e 0 para alternar POV instantaneamente!
      if (/^[0-9]$/.test(e.key) && lastHudPlayers.length) {
        const idx = e.key === "0" ? 9 : Number(e.key) - 1;
        const p = lastHudPlayers[idx];
        if (p) {
          if (viewMode === "2d") switchViewMode("3d");
          focusPlayerByKey(p.steamid || p.name, p.name);
        }
        return;
      }

      const lower = e.key.toLowerCase();
      // Em 3D Câmera Livre, WASD/QE pertencem ao voo da câmera!
      if (viewMode === "3d" && cam3DMode === "free" && ["w", "a", "s", "d", "q", "e"].includes(lower)) return;

      if (lower === "v") {
        const order = ["2d", "3d", "multi"];
        switchViewMode(order[(order.indexOf(viewMode) + 1) % order.length]);
      } else if (lower === "x") triggerTool("xray");
      else if (lower === "j") jumpToAdjacentKill(-1);
      else if (lower === "k") jumpToAdjacentKill(1);
      else if (lower === "l") triggerTool("killSkip");
      else if (lower === "z") triggerTool("autoZoom");
      else if (lower === "f") triggerTool("focus");
      else if (lower === "d") triggerTool("draw");
      else if (lower === "h") triggerTool("highlights");
      else if (lower === "t") triggerTool("trails");
      else if (lower === "n") triggerTool("names");
      else if (lower === "g") triggerTool("utils");
      else if (lower === "a") triggerTool("stats");
    };
    document.addEventListener("keydown", onKeyDown);

    renderRoundsStrip();
    syncModeUI();
    syncPlayIcon();
    rafId = requestAnimationFrame(tickLoop);
  }

  window.HLTPCDemoTheater = { open: openTheater, computeAnalytics: computeAdvancedAnalytics };
})();
