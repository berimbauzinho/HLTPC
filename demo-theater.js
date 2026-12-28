(() => {
  "use strict";

  const TICK_RATE = 64;
  const MAP_SPACE = 1024;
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
    return `<img class="dt-wpn-icon ${cls}" src="${src}" alt="${esc(weaponName)}" title="${esc(weaponName)}" />`;
  }

  // Projeta coordenadas do mundo CS2 para espaço normalizado 0..1024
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

  // Classificação automática de economia (pistol / eco / force / full buy)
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
    return rifles >= 1 ? "half buy" : "eco";
  }

  // Descobre qual equipe do confronto (teamA / teamB) está no lado CT e no lado TR no round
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
      return {
        ct: { name: teamB, logo: logoB },
        t: { name: teamA, logo: logoA }
      };
    }
    return {
      ct: { name: teamA, logo: logoA },
      t: { name: teamB, logo: logoB }
    };
  }

  // Interpolação contínua a 60 FPS entre keyframes do round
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

    // Busca binária para localizar [idx, idx + 1]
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

    const bByKey = new Map();
    for (const pb of fB.players) {
      bByKey.set(pb.steamid || pb.name, pb);
    }

    const players = fA.players.map((pa) => {
      const pb = bByKey.get(pa.steamid || pa.name);
      if (!pb || !pa.alive || !pb.alive) return pa;
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      // Evita interpolação linear em teleporte/respawn longo
      if (dx * dx + dy * dy > 450 * 450) return pa;
      return {
        ...pa,
        x: lerp(pa.x, pb.x, alpha),
        y: lerp(pa.y, pb.y, alpha),
        yaw: lerpAngle(pa.yaw, pb.yaw, alpha),
        hp: alpha > 0.5 ? pb.hp : pa.hp,
        weapon: alpha > 0.5 ? pb.weapon : pa.weapon,
        money: alpha > 0.5 ? pb.money : pa.money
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

  function roundScoresBefore(analysis, roundIdx) {
    if (roundIdx <= 0) return { ct: 0, t: 0 };
    const prev = analysis.rounds[roundIdx - 1];
    return { ct: prev?.ctScore || 0, t: prev?.tScore || 0 };
  }

  // Ícones minimalistas estilo Firegames para a barra lateral esquerda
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
    shot: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
    fullscreen: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
    play: `<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="7 4 20 12 7 20 7 4"/></svg>`,
    pause: `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
    prev: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="11 17 6 12 11 7"/><polyline points="18 17 13 12 18 7"/></svg>`,
    next: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 17 18 12 13 7"/><polyline points="6 17 11 12 6 7"/></svg>`,
    download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`
  };

  let activeCleanup = null;

  function openTheater(options) {
    if (activeCleanup) activeCleanup();

    let analysis = options.analysis;
    const matchContext = options.matchContext || {};
    const savedReplays = options.savedReplays || [];
    let selectedSavedIdx = options.selectedSavedIdx || 0;
    const onSwitchSaved = options.onSwitchSaved;

    // Estado de reprodução contínua (60 FPS)
    const firstRealIdx = (analysis.rounds || []).findIndex((r) => (r.durationSec || 0) >= 4 && (r.frames?.length || 0) > 2);
    const requestedRoundIdx = Number.isInteger(options.initialRound) && options.initialRound >= 1
      ? Math.max(0, Math.min((analysis.rounds || []).length - 1, options.initialRound - 1))
      : -1;
    let roundIdx = requestedRoundIdx >= 0 ? requestedRoundIdx : (firstRealIdx >= 0 ? firstRealIdx : 0);
    let playSec = Number.isFinite(Number(options.initialSec)) ? Math.max(0, Number(options.initialSec)) : 0;
    let playing = options.autoPlay !== false;
    let speed = 1;
    let autoZoom = Boolean(options.autoZoom);
    let focusMode = false;
    let drawMode = false;
    let showTrails = true;
    let showNames = true;
    let showAllUtils = false;
    let activeDrawer = null; // null | "highlights" | "stats"
    let lastRenderedKeyIdx = -1;
    let lastRenderedRoundIdx = -1;
    let lastKillFeedSig = "";
    let rafId = null;
    let lastTs = 0;

    // Câmera suave (em coordenadas normalizadas 0..1024)
    const cam = { x: 512, y: 512, zoom: 1, targetX: 512, targetY: 512, targetZoom: 1 };
    const drawings = []; // [{ points: [{mx, my}] }]
    let currentStroke = null;
    let draggingPan = false;
    let panStart = { x: 0, y: 0, camX: 512, camY: 512 };
    let scrubbing = false;

    const overlay = document.createElement("div");
    overlay.className = "dt-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", `Replay 2D · ${analysis.mapLabel}`);

    const renderShell = () => {
      const currentSaved = savedReplays[selectedSavedIdx];
      const mapSwitcher = savedReplays.length > 1
        ? `<div class="dt-map-pills">${savedReplays.map((r, i) => `<button type="button" class="${i === selectedSavedIdx ? "active" : ""}" data-dt-map="${i}">${r.mapKey ? `<img src="./assets/maps/icon-${r.mapKey}.png" alt="" />` : ""}<span>${esc(r.label)}</span></button>`).join("")}</div>`
        : "";
      const dlBtn = currentSaved?.demoUrl
        ? `<a class="dt-top-btn" href="${esc(currentSaved.demoUrl)}" target="_blank" rel="noopener noreferrer" title="Baixar arquivo .dem">${TOOL_ICONS.download}<span>Baixar .dem</span></a>`
        : "";
      const logoA = matchContext.teamALogo ? `<img class="dt-top-logo" src="${esc(matchContext.teamALogo)}" alt="" />` : "";
      const logoB = matchContext.teamBLogo ? `<img class="dt-top-logo" src="${esc(matchContext.teamBLogo)}" alt="" />` : "";
      const iconMap = mapIconSrc(analysis.mapName);

      overlay.innerHTML = `
        <header class="dt-topbar">
          <div class="dt-top-left">
            <button type="button" class="dt-back-btn" data-dt-close title="Fechar replay (ESC)" aria-label="Fechar replay">${TOOL_ICONS.back}</button>
            <div class="dt-match-title">
              <div class="dt-match-logos">${logoA}${logoB}</div>
              <strong>${esc(matchContext.teamA || "Time A")} <span>vs</span> ${esc(matchContext.teamB || "Time B")}</strong>
              <small>${esc(matchContext.eventName || "HLTPC")}</small>
            </div>
            ${mapSwitcher}
          </div>

          <div class="dt-top-center">
            <div class="dt-score-side left" data-dt-top-ct-name>CT</div>
            <strong class="dt-score-num ct" data-dt-top-ct-score>0</strong>
            <div class="dt-round-clock-box">
              <b data-dt-clock>1:55</b>
              <small>${iconMap ? `<img src="${iconMap}" alt="" />` : ""}<span data-dt-round-label>R1 · ${esc(analysis.mapLabel)}</span></small>
            </div>
            <strong class="dt-score-num t" data-dt-top-t-score>0</strong>
            <div class="dt-score-side right" data-dt-top-t-name>TR</div>
          </div>

          <div class="dt-top-right">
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
            <div class="dt-rail-group">
              <button type="button" class="dt-tool" data-dt-tool="autoZoom" data-tip="Zoom automático (Z)">${TOOL_ICONS.autoZoom}</button>
              <button type="button" class="dt-tool" data-dt-tool="focus" data-tip="Modo foco (F)">${TOOL_ICONS.focus}</button>
              <button type="button" class="dt-tool" data-dt-tool="draw" data-tip="Desenhar tática (D)">${TOOL_ICONS.draw}</button>
              <button type="button" class="dt-tool is-hidden" data-dt-tool="clearDraw" data-tip="Limpar desenhos (Backspace)">${TOOL_ICONS.clearDraw}</button>
            </div>
            <div class="dt-rail-sep"></div>
            <div class="dt-rail-group">
              <button type="button" class="dt-tool" data-dt-tool="highlights" data-tip="Lances decisivos (H)">${TOOL_ICONS.highlights}</button>
              <button type="button" class="dt-tool active" data-dt-tool="trails" data-tip="Rastros de movimento (T)">${TOOL_ICONS.trails}</button>
              <button type="button" class="dt-tool active" data-dt-tool="names" data-tip="Nomes dos jogadores (N)">${TOOL_ICONS.names}</button>
              <button type="button" class="dt-tool" data-dt-tool="utils" data-tip="Todas as utilitárias (G)">${TOOL_ICONS.utils}</button>
              <button type="button" class="dt-tool" data-dt-tool="stats" data-tip="WPA & Estatísticas (A)">${TOOL_ICONS.stats}</button>
            </div>
            <div class="dt-rail-sep"></div>
            <div class="dt-rail-group">
              <button type="button" class="dt-tool" data-dt-tool="shot" data-tip="Salvar imagem do momento">${TOOL_ICONS.shot}</button>
              <button type="button" class="dt-tool" data-dt-tool="fullscreen" data-tip="Tela cheia do navegador">${TOOL_ICONS.fullscreen}</button>
            </div>
          </aside>

          <main class="dt-stage" data-dt-stage>
            <canvas class="dt-canvas" data-dt-canvas></canvas>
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
    const hudEl = overlay.querySelector("[data-dt-hud]");
    const killfeedEl = overlay.querySelector("[data-dt-killfeed]");
    const roundsStripEl = overlay.querySelector("[data-dt-rounds]");
    const drawerEl = overlay.querySelector("[data-dt-drawer]");
    const hintEl = overlay.querySelector("[data-dt-hint]");
    const playBtn = overlay.querySelector("[data-dt-play]");
    const clockEl = overlay.querySelector("[data-dt-clock]");
    const roundLblEl = overlay.querySelector("[data-dt-round-label]");
    const topCtName = overlay.querySelector("[data-dt-top-ct-name]");
    const topTName = overlay.querySelector("[data-dt-top-t-name]");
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

    const syncToolButtons = () => {
      overlay.classList.toggle("is-focus", focusMode);
      overlay.classList.toggle("is-drawing", drawMode);
      const states = {
        autoZoom,
        focus: focusMode,
        draw: drawMode,
        highlights: activeDrawer === "highlights",
        trails: showTrails,
        names: showNames,
        utils: showAllUtils,
        stats: activeDrawer === "stats"
      };
      Object.entries(states).forEach(([k, val]) => {
        overlay.querySelector(`[data-dt-tool="${k}"]`)?.classList.toggle("active", Boolean(val));
      });
      overlay.querySelector('[data-dt-tool="clearDraw"]')?.classList.toggle("is-hidden", drawings.length === 0);
    };

    const syncPlayIcon = () => {
      if (playBtn) playBtn.innerHTML = playing ? TOOL_ICONS.pause : TOOL_ICONS.play;
    };

    const renderDrawer = () => {
      if (!drawerEl) return;
      if (!activeDrawer) {
        drawerEl.hidden = true;
        drawerEl.innerHTML = "";
        return;
      }
      drawerEl.hidden = false;
      if (activeDrawer === "highlights") {
        const swings = analysis.swings || [];
        drawerEl.innerHTML = `
          <header class="dt-drawer-head">
            <div><span>MOMENTOS DECISIVOS</span><h4>Lances de maior impacto (${swings.length})</h4></div>
            <button type="button" data-dt-close-drawer aria-label="Fechar">✕</button>
          </header>
          <div class="dt-drawer-list">
            ${swings.length ? swings.map((s) => `
              <button type="button" class="dt-swing-item side-${String(s.side || "ct").toLowerCase()}" data-dt-jump-round="${s.round}" data-dt-jump-sec="${Math.max(0, (s.sec || 0) - 2.2)}">
                <div class="dt-swing-top"><b>R${s.round} · ${formatClock(s.sec)}</b><em>+${Number(s.swingPp || 0).toFixed(1)} pp</em></div>
                <p>${esc(s.label)}</p>
                <small>${Math.round((s.beforeProb || 0.5) * 100)}% → ${Math.round((s.afterProb || 0.5) * 100)}%</small>
              </button>`).join("") : `<div class="dt-drawer-empty">Nenhum lance decisivo registrado neste mapa.</div>`}
          </div>`;
        drawerEl.querySelectorAll("[data-dt-jump-round]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const targetRound = Number(btn.dataset.dtJumpRound) - 1;
            const targetSec = Number(btn.dataset.dtJumpSec);
            selectRound(clamp(targetRound, 0, analysis.rounds.length - 1), targetSec, true);
          });
        });
      } else if (activeDrawer === "stats") {
        const players = analysis.players || [];
        drawerEl.innerHTML = `
          <header class="dt-drawer-head">
            <div><span>IMPACTO NA DEMO</span><h4>WPA & Estatísticas</h4></div>
            <button type="button" data-dt-close-drawer aria-label="Fechar">✕</button>
          </header>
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
      drawerEl.querySelector("[data-dt-close-drawer]")?.addEventListener("click", () => {
        activeDrawer = null;
        renderDrawer();
        syncToolButtons();
      });
    };

    // Reconstrói a faixa de rounds inferior (estilo Firegames: todos os rounds + round atual expandido com marcadores de kills!)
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

    // Atualiza o HUD lateral direito (apenas quando muda de keyframe ~4x/s, sem travar 60 FPS!)
    const renderRightHud = (round, state) => {
      if (!hudEl) return;
      const sides = resolveSideIdentities(round, matchContext);
      const scores = roundScoresBefore(analysis, roundIdx);
      const cts = state.players.filter((p) => p.side === "CT").sort((a, b) => (b.alive - a.alive) || a.name.localeCompare(b.name));
      const ts = state.players.filter((p) => p.side === "T").sort((a, b) => (b.alive - a.alive) || a.name.localeCompare(b.name));
      const ctBuy = classifyBuy(cts, round.number);
      const tBuy = classifyBuy(ts, round.number);

      if (topCtName) topCtName.textContent = sides.ct.name;
      if (topTName) topTName.textContent = sides.t.name;
      if (topCtScore) topCtScore.textContent = String(scores.ct);
      if (topTScore) topTScore.textContent = String(scores.t);
      if (roundLblEl) roundLblEl.textContent = `R${round.number} · ${analysis.mapLabel}`;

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
            ${list.map((p) => `
              <div class="dt-p-row ${p.alive ? "" : "is-dead"}">
                <div class="dt-p-top">
                  <span class="dt-p-name">${esc(p.name)}</span>
                  <span class="dt-p-money">${formatMoney(p.money)}</span>
                </div>
                <div class="dt-p-hpbar"><i style="width:${p.alive ? clamp(p.hp, 0, 100) : 0}%"></i></div>
                <div class="dt-p-bot">
                  <span class="dt-p-weapon">${p.alive ? weaponIconMarkup(p.weapon || "—", "is-hud") : '<span class="dt-p-dead-lbl">Eliminado</span>'}</span>
                  <span class="dt-p-hpnum">${p.alive ? `${p.hp} HP` : "✕"}</span>
                </div>
              </div>`).join("")}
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
        const wpnHtml = weaponIconMarkup(k.weapon || "kill", "is-kf");
        const hsHtml = k.hs ? `<img class="dt-hs-icon" src="./assets/weapons/icon_headshot.svg" alt="Headshot" title="Headshot" />` : "";
        return `<div class="dt-kf-pill"><b class="${aCls}">${esc(k.actor)}</b><span class="dt-kf-icons">${wpnHtml}${hsHtml}</span><b class="${vCls}">${esc(k.target)}</b></div>`;
      }).join("");
    };

    // Transformação entre espaço do mapa (0..1024) e pixels do canvas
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

    // Desenho 60 FPS no canvas HiDPI
    const drawFrame = (round, state, dt) => {
      const radarImg = getRadarImage(analysis.mapName, () => {});
      const useOfficialRadar = Boolean(radarImg && !analysis.mapMeta?.autoBounds);

      // Atualiza câmera suave (Auto Zoom ou manual)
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

      // Fundo cinema escuro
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

      // 1) Rastros de movimento dos últimos ~4s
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

      // 2) Utilitárias (ativas no instante ou todas do round quando [G] está ligado)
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
          const grad = ctx.createRadialGradient(mx, my, 4, mx, my, r);
          grad.addColorStop(0, `rgba(226, 232, 240, ${isActive ? 0.52 * remain + 0.14 : 0.16})`);
          grad.addColorStop(1, `rgba(148, 163, 184, ${isActive ? 0.18 : 0.04})`);
          ctx.fillStyle = grad;
          ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = isActive ? "rgba(255, 255, 255, 0.55)" : "rgba(203, 213, 225, 0.25)";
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

      // 3) Marcas de eliminação (X elegante + flash no instante da morte)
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

      // 4) C4 plantada com pulso animado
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

      // 5) Jogadores vivos (interpolados a 60 FPS)
      const invZ = 1 / cam.zoom;
      for (const p of state.players) {
        if (!p.alive) continue;
        const { mx, my } = worldToMap(p.x, p.y, analysis.mapMeta, useOfficialRadar);
        const rad = (-p.yaw * Math.PI) / 180;
        const isCt = p.side === "CT";
        const mainColor = isCt ? "#4aa3ff" : "#f5b935";

        // Cone de visão suave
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

        // Ponto central do jogador
        const radius = 10.5 * invZ;
        ctx.fillStyle = mainColor;
        ctx.beginPath(); ctx.arc(mx, my, radius, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 2 * invZ;
        ctx.stroke();

        // Indicador direcional branco na borda do token
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(mx + Math.cos(rad) * (radius * 0.62), my + Math.sin(rad) * (radius * 0.62), 2.3 * invZ, 0, Math.PI * 2);
        ctx.fill();

        // Arco de HP se ferido
        if (p.hp < 100 && p.hp > 0) {
          ctx.strokeStyle = p.hp > 40 ? "#4ade80" : "#ef4444";
          ctx.lineWidth = 2.6 * invZ;
          ctx.beginPath();
          ctx.arc(mx, my, radius + 3.5 * invZ, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p.hp) / 100);
          ctx.stroke();
        }

        // Tag de nome estilo Firegames (pill translúcida na cor do time acima do ponto)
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

      // 6) Desenhos táticos livres do usuário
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
    };

    // Loop principal de 60 FPS
    const tickLoop = (ts) => {
      const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      const round = analysis.rounds[roundIdx] || analysis.rounds[0];
      const maxSec = round.frames?.length
        ? Math.max(round.durationSec || 1, round.frames[round.frames.length - 1].elapsedSec)
        : Math.max(1, round.durationSec || 1);

      if (playing && !scrubbing) {
        playSec += dt * speed;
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

      // Desenha o radar interpolado em 60 FPS
      drawFrame(activeRound, state, dt);

      // Atualiza barra de progresso contínua + relógio (super leve, sem innerHTML!)
      const pct = clamp((playSec / activeMaxSec) * 100, 0, 100);
      if (activeBarFill) activeBarFill.style.width = `${pct.toFixed(2)}%`;
      if (activeBarThumb) activeBarThumb.style.left = `${pct.toFixed(2)}%`;

      const plantEv = (activeRound.timelineEvents || []).find((e) => e.type === "bomb_planted" && e.tick <= state.tick);
      if (clockEl) {
        if (plantEv) {
          const c4Left = Math.max(0, 40 - (state.tick - plantEv.tick) / TICK_RATE);
          clockEl.textContent = formatClock(c4Left);
          clockEl.classList.add("is-planted");
        } else {
          const left = Math.max(0, 115 - playSec);
          clockEl.textContent = formatClock(left);
          clockEl.classList.remove("is-planted");
        }
      }
      if (timeReadoutEl) timeReadoutEl.textContent = `${formatClock(playSec)} / ${formatClock(activeMaxSec)}`;

      const ctPct = Math.round(state.ctProb * 100);
      const tPct = 100 - ctPct;
      if (wpCtBar) wpCtBar.style.width = `${ctPct}%`;
      if (wpTBar) wpTBar.style.width = `${tPct}%`;
      if (wpCtLbl) wpCtLbl.textContent = `${ctPct}%`;
      if (wpTLbl) wpTLbl.textContent = `${tPct}%`;

      // Atualiza HUD dos 10 jogadores apenas quando o keyframe ou round mudar (~4x/s)
      if (state.keyIndex !== lastRenderedKeyIdx || roundIdx !== lastRenderedRoundIdx) {
        lastRenderedKeyIdx = state.keyIndex;
        lastRenderedRoundIdx = roundIdx;
        renderRightHud(activeRound, state);
        renderKillFeed(activeRound, state.tick);
      }

      rafId = requestAnimationFrame(tickLoop);
    };

    // Interações do Canvas (Zoom com roda, Pan ao arrastar, Desenho tático em modo [D])
    canvas.addEventListener("wheel", (e) => {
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
      autoZoom = false;
      cam.targetZoom = 1;
      cam.targetX = 512;
      cam.targetY = 512;
      syncToolButtons();
      showHint("Câmera centralizada");
    });

    canvas.addEventListener("pointerdown", (e) => {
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

    // Eventos de controles
    const closeTheater = () => {
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      ro?.disconnect();
      document.removeEventListener("keydown", onKeyDown);
      if (document.fullscreenElement === overlay) document.exitFullscreen?.().catch(() => {});
      overlay.remove();
      document.body.classList.remove("demo-theater-open");
      activeCleanup = null;
    };
    activeCleanup = closeTheater;

    overlay.querySelector("[data-dt-close]")?.addEventListener("click", closeTheater);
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
        drawMode = !drawMode;
        showHint(drawMode ? "Modo desenho: arraste no mapa para riscar" : "Modo desenho desativado");
      } else if (tool === "clearDraw") {
        drawings.length = 0;
        showHint("Desenhos limpos");
      } else if (tool === "highlights") {
        activeDrawer = activeDrawer === "highlights" ? null : "highlights";
        renderDrawer();
      } else if (tool === "stats") {
        activeDrawer = activeDrawer === "stats" ? null : "stats";
        renderDrawer();
      } else if (tool === "trails") {
        showTrails = !showTrails;
        showHint(showTrails ? "Rastros ativados" : "Rastros ocultos");
      } else if (tool === "names") {
        showNames = !showNames;
        showHint(showNames ? "Nomes visíveis" : "Nomes ocultos");
      } else if (tool === "utils") {
        showAllUtils = !showAllUtils;
        showHint(showAllUtils ? "Mostrando todas as utilitárias do round" : "Mostrando apenas utilitárias ativas");
      } else if (tool === "shot") {
        try {
          const link = document.createElement("a");
          link.download = `hltpc-replay-${analysis.mapName}-R${analysis.rounds[roundIdx]?.number || 1}.png`;
          link.href = canvas.toDataURL("image/png");
          link.click();
          showHint("Imagem salva!");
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
      const lower = e.key.toLowerCase();
      if (lower === "z") triggerTool("autoZoom");
      else if (lower === "f") triggerTool("focus");
      else if (lower === "d") triggerTool("draw");
      else if (lower === "h") triggerTool("highlights");
      else if (lower === "t") triggerTool("trails");
      else if (lower === "n") triggerTool("names");
      else if (lower === "g") triggerTool("utils");
      else if (lower === "a") triggerTool("stats");
    };
    document.addEventListener("keydown", onKeyDown);

    // Inicia reprodução imediata a 60 FPS!
    renderRoundsStrip();
    syncToolButtons();
    syncPlayIcon();
    rafId = requestAnimationFrame(tickLoop);
  }

  window.HLTPCDemoTheater = { open: openTheater };
})();
