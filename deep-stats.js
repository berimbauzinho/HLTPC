(() => {
  "use strict";

  const esc = (v) => String(v ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));
  const pct = (num, den) => (den > 0 ? `${((num / den) * 100).toFixed(0)}%` : "—");
  const pctNum = (num, den) => (den > 0 ? (num / den) * 100 : 0);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const fmtClock = (sec) => {
    const s = Math.max(0, Math.round(Number(sec || 0)));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };

  // Ícones oficiais reais extraídos diretamente dos arquivos Panorama do Counter-Strike 2
  const SIDE_ICONS = {
    CT: `<img class="ds-cs-side-icon is-ct" src="./assets/cs2-icons/ct.svg" alt="CT" />`,
    T: `<img class="ds-cs-side-icon is-t" src="./assets/cs2-icons/t.svg" alt="TR" />`,
    play: `<svg class="ds-inline-play" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 3.1a.6.6 0 0 1 .9-.52l8 4.9a.6.6 0 0 1 0 1.04l-8 4.9a.6.6 0 0 1-.9-.52V3.1z"/></svg>`,
    chevron: `<svg class="ds-inline-chev" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5"/></svg>`
  };

  const ROUND_REASON_ICONS = {
    bomb_exploded: `./assets/cs2-icons/bomb_exploded.svg`,
    bomb_defused: `./assets/cs2-icons/bomb_defused.svg`,
    time_ran_out: `./assets/cs2-icons/time_expired.svg`,
    ct_killed: `./assets/cs2-icons/elimination.svg`,
    t_killed: `./assets/cs2-icons/elimination.svg`
  };

  const WEAPON_SVG_MAP = {
    "ak-47": "ak47", "ak47": "ak47",
    "m4a4": "m4a1", "m4a1": "m4a1",
    "m4a1-s": "m4a1_silencer", "m4a1 silencer": "m4a1_silencer", "m4a1_silencer": "m4a1_silencer",
    "awp": "awp",
    "desert eagle": "deagle", "deagle": "deagle",
    "glock-18": "glock", "glock": "glock",
    "usp-s": "usp_silencer", "usp silencer": "usp_silencer", "usp_silencer": "usp_silencer",
    "p2000": "hkp2000", "hkp2000": "hkp2000",
    "p250": "p250",
    "five-seven": "fiveseven", "fiveseven": "fiveseven",
    "tec-9": "tec9", "tec9": "tec9",
    "cz75-auto": "cz75a", "cz75a": "cz75a",
    "dual berettas": "elite", "elite": "elite",
    "r8 revolver": "revolver", "revolver": "revolver",
    "galil ar": "galilar", "galilar": "galilar",
    "famas": "famas",
    "sg 553": "sg556", "sg556": "sg556",
    "aug": "aug",
    "ssg 08": "ssg08", "ssg08": "ssg08",
    "scar-20": "scar20", "scar20": "scar20",
    "g3sg1": "g3sg1",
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
    "he grenade": "hegrenade", "hegrenade": "hegrenade",
    "molotov / inc.": "molotov", "molotov": "molotov", "incendiary": "incgrenade", "inferno": "inferno",
    "zeus x27": "taser", "taser": "taser",
    "faca": "knife", "knife": "knife"
  };

  function weaponIconImg(weaponName, cls = "") {
    const raw = String(weaponName || "").trim().toLowerCase();
    const key = WEAPON_SVG_MAP[raw] || WEAPON_SVG_MAP[raw.replace(/[^a-z0-9]/g, "")];
    if (key) {
      return `<img class="ds-weapon-svg ${cls}" src="./assets/weapons/${key}.svg" alt="" loading="lazy" />`;
    }
    if (raw.includes("knife") || raw.includes("faca") || raw.includes("bayonet")) {
      return `<img class="ds-weapon-svg ${cls}" src="./assets/weapons/knife.svg" alt="" loading="lazy" />`;
    }
    return "";
  }

  let bundlePromise = null;
  let cachedBundle = null;

  async function loadBundle() {
    if (cachedBundle) return cachedBundle;
    if (!bundlePromise) {
      bundlePromise = fetch(`./assets/deep-analytics.json?v=2`)
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => { cachedBundle = json; return json; })
        .catch(() => null);
    }
    return bundlePromise;
  }

  function sumClutches(cl) {
    let won = 0;
    let att = 0;
    for (const k of ["1", "2", "3", "4", "5"]) {
      const pair = cl?.[k] || [0, 0];
      won += Number(pair[0] || 0);
      att += Number(pair[1] || 0);
    }
    return { won, att };
  }

  function collectPlayerMoments(bundle, playerName, momentType, replayIdsFilter = null) {
    if (!bundle?.replays) return [];
    const out = [];
    const target = String(playerName || "").trim().toLowerCase();
    for (const [replayId, rep] of Object.entries(bundle.replays)) {
      if (replayIdsFilter && !replayIdsFilter.includes(replayId)) continue;
      const entry = Object.entries(rep.players || {}).find(([k]) => k.toLowerCase() === target);
      if (!entry) continue;
      const list = entry[1]?.moments?.[momentType] || [];
      for (const m of list) {
        out.push({
          ...m,
          replayId,
          mapName: rep.meta?.mapName || "",
          map: rep.meta?.mapLabel || rep.meta?.mapName || replayId
        });
      }
    }
    return out;
  }

  // --- Modal limpo de Compilação de Lances (estilo HLTV/Leetify, sem slop) ---
  function ensureMomentsModal() {
    let modal = document.querySelector("#hltpcMomentsModal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "hltpcMomentsModal";
    modal.className = "ds-modal-backdrop";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="ds-modal" role="dialog" aria-modal="true" aria-labelledby="dsModalTitle">
        <header class="ds-modal-head">
          <div>
            <span class="ds-modal-kicker" id="dsModalKicker">COMPILAÇÃO DE LANCES</span>
            <h3 id="dsModalTitle">Momentos</h3>
          </div>
          <button type="button" class="ds-modal-close" aria-label="Fechar">✕</button>
        </header>
        <div class="ds-modal-body" id="dsModalBody"></div>
      </div>`;
    document.body.appendChild(modal);
    const close = () => { modal.hidden = true; document.body.style.overflow = ""; };
    modal.querySelector(".ds-modal-close").addEventListener("click", close);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) close(); });
    return modal;
  }

  function openMomentsModal({ title, kicker, playerName, momentType, moments, matchContextByReplay = {} }) {
    const modal = ensureMomentsModal();
    modal.querySelector("#dsModalKicker").textContent = kicker || "LANCES DA DEMO";
    modal.querySelector("#dsModalTitle").textContent = title;
    const body = modal.querySelector("#dsModalBody");

    if (!moments.length) {
      body.innerHTML = `<div class="empty compact"><b>Nenhum lance registrado neste recorte</b></div>`;
    } else {
      body.innerHTML = `<div class="ds-moments-list">${moments.map((m, idx) => {
        let desc = "";
        let badge = "";
        const mapIcon = m.mapName && m.mapName.startsWith("de_")
          ? `<img class="ds-moment-map-icon" src="./assets/maps/icon-${esc(m.mapName)}.png" alt="" />`
          : "";
        const wpnIcon = m.w ? weaponIconImg(m.w, "is-moment") : "";
        if (momentType === "missedTrades") {
          desc = `<b>${esc(m.teammate)}</b> caiu para <b>${esc(m.killer)}</b> a ~${m.dist}m sem troca em 5s`;
          badge = `<span class="ds-tag is-bad">Sem trade · ${m.dist}m</span>`;
        } else if (momentType === "tradeKills") {
          desc = `Vingou <b>${esc(m.victim)}</b> em <b>${esc(m.killer)}</b> ${wpnIcon}`;
          badge = `<span class="ds-tag is-good">Trade · ${m.dt}s</span>`;
        } else if (momentType === "clutches") {
          desc = `Clutch <b>1v${m.vs}</b> (${esc(m.side || "")}) · ${m.kills} abate${m.kills === 1 ? "" : "s"}`;
          badge = `<span class="ds-tag ${m.won ? "is-gold" : "is-muted"}">${m.won ? `Venceu 1v${m.vs}` : `Tentou 1v${m.vs}`}</span>`;
        } else if (momentType === "openings") {
          desc = `First kill em <b>${esc(m.target)}</b> ${wpnIcon} · Round ${m.won ? "vencido" : "perdido"}`;
          badge = `<span class="ds-tag ${m.won ? "is-good" : "is-muted"}">Opening · ${esc(m.side || "")}</span>`;
        } else if (momentType === "multiKills") {
          desc = `<b>${m.count === 5 ? "ACE (5K)" : `${m.count}K`}</b> no round (${esc(m.side || "")})`;
          badge = `<span class="ds-tag is-gold">${m.count === 5 ? "ACE" : `${m.count}K`}</span>`;
        }
        return `
          <div class="ds-moment-item">
            <div class="ds-moment-left">
              <div class="ds-moment-top">
                <span class="ds-moment-where">${mapIcon}<b>${esc(m.map)}</b> · R${m.r} · ${fmtClock(m.sec)}</span>
                ${badge}
              </div>
              <p class="ds-moment-text">${desc}</p>
            </div>
            <button type="button" class="ds-moment-play" data-watch-idx="${idx}" title="Abrir no Replay 2D / 3D">
              ${SIDE_ICONS.play}<span>Assistir</span>
            </button>
          </div>`;
      }).join("")}</div>`;

      body.querySelectorAll("[data-watch-idx]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const m = moments[Number(btn.dataset.watchIdx)];
          if (!m || !window.HLTPCDemoAnalyzer?.openHighlight) return;
          btn.disabled = true;
          btn.innerHTML = `<span>Abrindo…</span>`;
          try {
            modal.hidden = true;
            document.body.style.overflow = "";
            await window.HLTPCDemoAnalyzer.openHighlight({
              replayId: m.replayId,
              roundNumber: m.r,
              focusPlayer: playerName,
              startSec: Math.max(0, Number(m.sec || 0) - 3.5),
              matchContext: matchContextByReplay[m.replayId] || { eventName: `${m.map} · Round ${m.r}` }
            });
          } catch (_) {
            btn.disabled = false;
            btn.innerHTML = `${SIDE_ICONS.play}<span>Assistir</span>`;
          }
        });
      });
    }

    modal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  // --- 7 Atributos Oficiais estilo HLTV 3.0 ---
  // Separação real entre Entrying (exposição/sacrifício no ataque + trades recebidos)
  // e Opening (quem vence os opening duels e gera first blood).
  function computeHLTVAttributes(careerStats, deep) {
    const s = careerStats || {};
    const rounds = Math.max(1, Number(deep?.rounds || s.rounds || 1));
    const totalKills = Math.max(1, Number(deep?.kills || s.kills || 1));
    const tRounds = Math.max(1, Number(deep?.t?.rounds || Math.round(rounds * 0.5)));
    const tDeaths = Math.max(1, Number(deep?.t?.deaths || Math.round((s.deaths || 1) * 0.5)));

    // 1. Firepower (KPR, ADR, Multi-kills/round, Rounds com kill e impacto de dano)
    const kpr = Number(deep?.kills ?? s.kills ?? 0) / rounds;
    const adr = Number(s.adr || (kpr * 105));
    const mkTotal = Number(deep ? (deep.mk2 + deep.mk3 * 1.6 + deep.mk4 * 2.2 + deep.mk5 * 3) : (s.multiKillRounds || 0));
    const mkRate = mkTotal / rounds;
    const rwkRate = deep?.roundsWithKill ? (deep.roundsWithKill / rounds) : Math.min(0.62, kpr * 0.68);
    const firepower = clamp(Math.round(
      clamp((kpr - 0.35) / 0.65, 0, 1) * 34 +
      clamp((adr - 48) / 56, 0, 1) * 30 +
      clamp(mkRate / 0.28, 0, 1) * 20 +
      clamp((rwkRate - 0.30) / 0.32, 0, 1) * 16
    ), 5, 99);

    // 2. Entrying (HLTV: exposição de entry fragger no TR + mortes trocadas + vitórias ao abrir espaço)
    const entryAtt = Number(deep?.entryAttempts ?? ((deep?.t?.openingKills || 0) + (deep?.t?.openingDeaths || 0)));
    const entryAttRate = entryAtt / tRounds; // ~0.20 = média (1 de 5), >0.30 = entry dedicado
    const tTradedPct = Number(deep?.tTradedDeaths || 0) / tDeaths;
    const entryDeaths = Math.max(1, Number(deep?.t?.openingDeaths || 0));
    const entryTradedRate = Number(deep?.entryTradedDeaths || 0) / entryDeaths;
    const entrySacrificeWinRate = Number(deep?.entryDeathRoundWins || 0) / entryDeaths;
    const entrying = deep
      ? clamp(Math.round(
          clamp(entryAttRate / 0.36, 0, 1) * 52 +
          clamp(tTradedPct / 0.38, 0, 1) * 22 +
          clamp(entryTradedRate / 0.50, 0, 1) * 14 +
          clamp(entrySacrificeWinRate / 0.50, 0, 1) * 12
        ), 5, 99)
      : clamp(Math.round(((Number(s.openingKills || 0) + Number(s.openingDeaths || 0)) / rounds / 0.34) * 85), 5, 99);

    // 3. Trading (Trade Kills por oportunidade em 5s, Trade Kills/round, mortes trocadas, baixo baiting)
    const tradeConv = deep?.tradeOpps ? (deep.tradeKills / deep.tradeOpps) : 0.16;
    const tradeKpr = Number(deep?.tradeKills || 0) / rounds;
    const tradedDeathRate = deep?.deaths ? (deep.tradedDeaths / deep.deaths) : 0.20;
    const baitPenalty = deep?.tradeOpps ? clamp((deep.missedTrades / deep.tradeOpps) - 0.38, 0, 0.35) * 45 : 0;
    const trading = clamp(Math.round(
      clamp(tradeConv / 0.36, 0, 1) * 48 +
      clamp(tradeKpr / 0.16, 0, 1) * 27 +
      clamp(tradedDeathRate / 0.36, 0, 1) * 25 -
      baitPenalty
    ), 5, 99);

    // 4. Opening (HLTV: quem realmente extrai o first blood e vence os opening duels CT+TR)
    const ok = Number(deep?.openingKills ?? s.openingKills ?? 0);
    const od = Number(deep?.openingDeaths ?? s.openingDeaths ?? 0);
    const okPerRound = ok / rounds;
    const openingWinPct = (ok + od) > 0 ? (ok / (ok + od)) : 0.45;
    const openingRoundConv = ok > 0 && deep ? (deep.openingWonRounds / ok) : 0.65;
    const opening = clamp(Math.round(
      clamp(okPerRound / 0.17, 0, 1) * 46 +
      clamp((openingWinPct - 0.25) / 0.50, 0, 1) * 38 +
      clamp((openingRoundConv - 0.45) / 0.45, 0, 1) * 16
    ), 5, 99);

    // 5. Closing (Clutches 1vX ganhos + taxa, kills em late-round / pós-plant e sobrevivência vitoriosa)
    const cl = sumClutches(deep?.clutches);
    const clutchWinRate = cl.att > 0 ? (cl.won / cl.att) : 0.12;
    const clutchPerRound = cl.won / rounds;
    const lateKpr = Number(deep?.lateRoundKills || 0) / rounds;
    const survWinRate = deep?.wins ? (Number(deep.survivedWins || 0) / deep.wins) : 0.55;
    const closing = clamp(Math.round(
      clamp(clutchWinRate / 0.45, 0, 1) * 32 +
      clamp(clutchPerRound / 0.045, 0, 1) * 24 +
      clamp(lateKpr / 0.28, 0, 1) * 26 +
      clamp((survWinRate - 0.35) / 0.45, 0, 1) * 18
    ), 5, 99);

    // 6. Sniping (AWP / Scout / Auto kills por round + participação sobre total de kills)
    const sniperKills = Number(deep?.sniperKills ?? (
      Number(deep?.weapons?.AWP?.k || 0) +
      Number(deep?.weapons?.["SSG 08"]?.k || 0) +
      Number(deep?.weapons?.["SCAR-20"]?.k || 0) +
      Number(deep?.weapons?.G3SG1?.k || 0)
    ));
    const sniperShare = sniperKills / totalKills;
    const sniperKpr = sniperKills / rounds;
    const sniping = sniperKills === 0
      ? 2
      : clamp(Math.round(
          clamp(sniperShare / 0.32, 0, 1) * 58 +
          clamp(sniperKpr / 0.24, 0, 1) * 42
        ), 3, 99);

    // 7. Utility (Dano utilitário por round, assistências de suporte e objetivos C4)
    const utilDmgPerRound = Number(s.utilityPerRound || 0);
    const apr = Number(s.apr || 0);
    const objPerRound = (Number(deep?.plants || 0) + Number(deep?.defuses || 0) * 1.5) / rounds;
    const utility = clamp(Math.round(
      clamp(utilDmgPerRound / 10.5, 0, 1) * 58 +
      clamp(apr / 0.26, 0, 1) * 24 +
      clamp(objPerRound / 0.14, 0, 1) * 18
    ), 5, 99);

    const attrs = [
      { key: "firepower", label: "Firepower", score: firepower, tip: "Poder de fogo: KPR, ADR, multi-kills e consistência de abates por round." },
      { key: "entrying", label: "Entrying", score: entrying, tip: "Abertura de espaço no TR: exposição como entry fragger, mortes trocadas pela equipe e rounds vencidos após abrir o bomb." },
      { key: "trading", label: "Trading", score: trading, tip: "Eficiência de trade em 5s: conversão de oportunidades, velocidade de reação e baixo índice de bait." },
      { key: "opening", label: "Opening", score: opening, tip: "First Blood: quem realmente vence os duelos iniciais (FK/round, taxa de vitória em openings e conversão do round)." },
      { key: "closing", label: "Closing", score: closing, tip: "Fechamento de rounds: clutches 1vX vencidos, abates em late-round/pós-plant e sobrevivência em vitórias." },
      { key: "sniping", label: "Sniping", score: sniping, tip: "Impacto com rifles de precisão (AWP / SSG 08): kills por round e participação sobre o total de abates." },
      { key: "utility", label: "Utility", score: utility, tip: "Impacto utilitário: dano com HE/Molotov por round, assistências e participação em C4." }
    ];

    // Arquétipo limpo baseado nos 7 atributos HLTV
    let archetype = { label: "All-Rounder", tone: "gold", desc: "Perfil versátil com impacto equilibrado entre ataque, defesa e suporte." };
    if (sniping >= 62) archetype = { label: "AWPer", tone: "gold", desc: "Referência de sniper controlando linhas-chave dos mapas." };
    else if (firepower >= 80 && opening >= 68) archetype = { label: "Star Rifler", tone: "gold", desc: "Alto volume de dano, multi-kills e forte taxa de first blood." };
    else if (entrying >= 70 && entrying > closing) archetype = { label: "Entry Fragger", tone: "good", desc: "Puxa o primeiro contato no ataque, cria espaço e gera trocas para o time." };
    else if (closing >= 74) archetype = { label: "Closer / Lurker", tone: "good", desc: "Decisivo nos momentos finais do round e em situações de clutch 1vX." };
    else if (trading >= 72) archetype = { label: "Trader / Suporte", tone: "good", desc: "Sempre conectado ao time para vingar colegas em menos de 5 segundos." };
    else if (utility >= 72) archetype = { label: "Utility Support", tone: "resenha", desc: "Forte contribuição tática com dano utilitário, assistências e objetivos." };

    return { attrs, archetype };
  }

  function signalBarsSvg(rating) {
    const r = Number(rating || 0);
    const active = r >= 1.25 ? 4 : r >= 1.08 ? 3 : r >= 0.94 ? 2 : 1;
    const tone = r >= 1.1 ? "#84cc16" : r >= 0.95 ? "#eab308" : "#ef4444";
    const heights = [4, 7, 10, 13];
    return `<svg class="hltv3-signal" viewBox="0 0 18 14" aria-hidden="true">${heights.map((h, i) => `<rect x="${i * 4.5}" y="${14 - h}" width="3" height="${h}" rx="0.8" fill="${i < active ? tone : "rgba(255,255,255,0.14)"}"/>`).join("")}</svg>`;
  }

  function hltvBarColor(score) {
    if (score >= 75) return "is-elite";
    if (score >= 50) return "is-strong";
    if (score >= 30) return "is-mid";
    return "is-low";
  }

  function avatarCircleHtml(name, helpers, sizeCls = "") {
    if (helpers?.playerAvatar) {
      return `<span class="ds-avatar-circle ${sizeCls}">${helpers.playerAvatar(name)}</span>`;
    }
    const initials = String(name || "?").trim().slice(0, 2).toUpperCase();
    return `<span class="ds-avatar-circle ${sizeCls}"><i>${esc(initials)}</i></span>`;
  }

  // --- Map Pool & Playoffs vs Groups from all Supabase matches ---
  function computePlayerMatchBreakdown(player, matches, helpers) {
    const mapStats = new Map();
    const stageStats = {
      playoffs: { matches: 0, rounds: 0, kills: 0, deaths: 0, damage: 0, ratingSum: 0, ratingW: 0 },
      groups: { matches: 0, rounds: 0, kills: 0, deaths: 0, damage: 0, ratingSum: 0, ratingW: 0 }
    };
    const isPlayoff = (m) => /final|semi|playoff|mata/i.test(`${m.name || ""} ${m.phase || ""}`);

    const addMapRow = (mapNameRaw, row, won, lost) => {
      const key = helpers.mapAssetKey(mapNameRaw);
      const label = helpers.mapLabel(mapNameRaw) || mapNameRaw;
      if (!label || key === "unknown") return;
      if (!mapStats.has(key)) {
        mapStats.set(key, { key, label, raw: mapNameRaw, played: 0, wins: 0, losses: 0, rounds: 0, kills: 0, deaths: 0, damage: 0, ratingSum: 0, ratingW: 0, kastSum: 0, kastW: 0 });
      }
      const m = mapStats.get(key);
      m.played += 1;
      if (won) m.wins += 1;
      else if (lost) m.losses += 1;
      const r = Number(row.rounds || 0);
      m.rounds += r;
      m.kills += Number(row.kills || 0);
      m.deaths += Number(row.deaths || 0);
      m.damage += Number(row.damage || (row.adr && r ? row.adr * r : 0));
      if (Number(row.rating || 0) > 0) { const w = Math.max(1, r); m.ratingSum += Number(row.rating) * w; m.ratingW += w; }
      if (Number(row.kast || 0) > 0) { const w = Math.max(1, r); m.kastSum += Number(row.kast) * w; m.kastW += w; }
    };

    for (const match of (matches || [])) {
      const stageBucket = isPlayoff(match) ? stageStats.playoffs : stageStats.groups;
      const overallRow = (match.statistics || []).find((r) => helpers.canonicalPublicPlayer(r.name, r.steamid) === player);
      if (overallRow) {
        const r = Number(overallRow.rounds || 0);
        stageBucket.matches += 1;
        stageBucket.rounds += r;
        stageBucket.kills += Number(overallRow.kills || 0);
        stageBucket.deaths += Number(overallRow.deaths || 0);
        stageBucket.damage += Number(overallRow.damage || (overallRow.adr && r ? overallRow.adr * r : 0));
        if (Number(overallRow.rating || 0) > 0) { const w = Math.max(1, r); stageBucket.ratingSum += Number(overallRow.rating) * w; stageBucket.ratingW += w; }
      }

      const playedMaps = (match.maps || []).filter((mp) => mp.status !== "not-played" && Array.isArray(mp.statistics) && mp.statistics.length);
      if (playedMaps.length) {
        for (const mp of playedMaps) {
          const row = mp.statistics.find((r) => helpers.canonicalPublicPlayer(r.name, r.steamid) === player);
          if (!row) continue;
          const sc = String(mp.score || "").match(/\d+/g)?.map(Number) || [];
          const pTeam = row.team;
          const mapWinner = sc.length >= 2 && sc[0] !== sc[1] ? (sc[0] > sc[1] ? match.teamA : match.teamB) : "";
          const won = Boolean(mapWinner && pTeam && mapWinner === pTeam);
          const lost = Boolean(mapWinner && pTeam && mapWinner !== pTeam);
          const rounds = Number(row.rounds || (sc.length >= 2 ? sc[0] + sc[1] : 0));
          addMapRow(mp.mapName || mp.name, { ...row, rounds }, won, lost);
        }
      } else if (overallRow && (match.demoInfo?.mapName || match.leetifyInfo?.mapName)) {
        const sc = String(match.score || "").match(/\d+/g)?.map(Number) || [];
        const pTeam = overallRow.team;
        const won = Boolean(match.winner && pTeam && match.winner === pTeam);
        const lost = Boolean(match.winner && pTeam && match.winner !== pTeam);
        const rounds = Number(overallRow.rounds || (sc.length >= 2 ? sc[0] + sc[1] : 0));
        addMapRow(match.demoInfo?.mapName || match.leetifyInfo?.mapName, { ...overallRow, rounds }, won, lost);
      }
    }

    const maps = [...mapStats.values()].map((m) => ({
      ...m,
      winPct: m.wins + m.losses ? (m.wins / (m.wins + m.losses)) * 100 : null,
      rating: m.ratingW ? m.ratingSum / m.ratingW : 0,
      adr: m.rounds ? m.damage / m.rounds : 0,
      kd: m.deaths ? m.kills / m.deaths : m.kills,
      kast: m.kastW ? m.kastSum / m.kastW : null
    })).sort((a, b) => b.played - a.played || b.rating - a.rating);

    const finalizeStage = (b) => ({
      matches: b.matches,
      rounds: b.rounds,
      rating: b.ratingW ? b.ratingSum / b.ratingW : 0,
      adr: b.rounds ? b.damage / b.rounds : 0,
      kd: b.deaths ? b.kills / b.deaths : b.kills
    });

    return {
      maps,
      playoffs: finalizeStage(stageStats.playoffs),
      groups: finalizeStage(stageStats.groups)
    };
  }

  // ============================================================================
  // 1. PLAYER PROFILE — DEEP DIVE TAB ("Análise Profunda")
  // ============================================================================
  async function mountPlayerDeepStats(container, { player, playerMetaObj = null, careerSummary, careerEvents = [], matches, helpers }) {
    if (!container) return;
    container.innerHTML = `<div class="ds-loading">Carregando análise profunda das demos…</div>`;
    const bundle = await loadBundle();
    const deep = bundle?.careerPlayers?.[player] || null;
    const breakdown = computePlayerMatchBreakdown(player, matches, helpers);
    const s = careerSummary || {};
    const hasCareerStats = (s.rounds || 0) > 0 || (s.matches || 0) > 0;

    const { attrs, archetype } = computeHLTVAttributes(careerSummary, deep);
    const roles = window.HLTPCRoles?.resolvePlayerRoles
      ? window.HLTPCRoles.resolvePlayerRoles(player, playerMetaObj, careerSummary, deep)
      : null;
    const roleSlug = window.HLTPCRoles?.ROLE_SLUG?.[roles?.primary] || "rifler";
    const rIco = (name, cls = "") => (window.HLTPCRoles?.roleIcon ? window.HLTPCRoles.roleIcon(name, cls) : "");
    const cl = sumClutches(deep?.clutches);
    const tradeRate = deep?.tradeOpps ? (deep.tradeKills / deep.tradeOpps) * 100 : 0;
    const baitRate = deep?.tradeOpps ? (deep.missedTrades / deep.tradeOpps) * 100 : 0;
    const tradedDeathPct = deep?.deaths ? (deep.tradedDeaths / deep.deaths) * 100 : 0;

    // Rivalries (H2H)
    const vsEntries = Object.entries(deep?.vs || {})
      .map(([opp, v]) => ({ opp, k: v.k, d: v.d, diff: v.k - v.d, total: v.k + v.d }))
      .filter((x) => x.total >= 3);
    const fregues = [...vsEntries].sort((a, b) => b.diff - a.diff || b.k - a.k)[0] || null;
    const carrasco = [...vsEntries].sort((a, b) => a.diff - b.diff || b.d - a.d)[0] || null;
    const topRivals = [...vsEntries].sort((a, b) => b.total - a.total || Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 10);

    // Top weapons
    const totalRepKills = Math.max(1, Number(deep?.kills || 1));
    const weaponsList = Object.entries(deep?.weapons || {})
      .map(([name, w]) => ({ name, k: w.k, hs: w.hs, share: (w.k / totalRepKills) * 100, hsPct: w.k ? (w.hs / w.k) * 100 : 0 }))
      .sort((a, b) => b.k - a.k)
      .slice(0, 8);

    const rolesCardHtml = roles ? `
      <div class="ds-roles-card">
        <div class="ds-role-slot is-primary is-${roleSlug}">
          <small>PRIMÁRIA</small>
          <strong>${rIco(roles.primary)}<span>${esc(roles.primary)}</span></strong>
        </div>
        <div class="ds-role-slot">
          <small>SUBFUNÇÃO</small>
          <strong>${rIco(roles.subrole)}<span>${esc(roles.subrole)}</span></strong>
        </div>
        <div class="ds-role-slot is-t">
          <small>LADO TR</small>
          <strong>${rIco("TR")}<span>${esc(roles.tRole)}</span></strong>
        </div>
        <div class="ds-role-slot is-ct">
          <small>LADO CT</small>
          <strong>${rIco("CT")}<span>${esc(roles.ctRole)}</span></strong>
        </div>
        <div class="ds-role-slot is-wide">
          <small>OUTRAS FUNÇÕES</small>
          <div class="ds-role-sec-list">
            ${roles.secondary?.length
              ? roles.secondary.map((sec) => `<span class="role-badge is-sec">${rIco(sec, "is-xs")}<span>${esc(sec)}</span></span>`).join("")
              : `<span class="ds-muted-sm">—</span>`}
          </div>
        </div>
      </div>` : "";

    // Bloco HLTV 3.0 (7 atributos oficiais + 5 campos de função CS2)
    const ratingVal = Number(s.rating || 0);
    const hltvCardBlock = `
      <section class="lt-panel hltv3-panel">
        <div class="hltv3-head">
          <div class="hltv3-head-left">
            <span class="ds-kicker">ATRIBUTOS HLTV 3.0 · FUNÇÕES CS2</span>
            <div class="ds-archetype-row">
              <h3>${esc(player)}</h3>
              ${roles ? `<span class="role-badge is-primary is-${roleSlug}">${rIco(roles.primary, "is-xs")}<b>${esc(roles.primary)}</b><em>${esc(roles.subrole)}</em></span>` : `<span class="ds-pill is-${archetype.tone}">${esc(archetype.label)}</span>`}
            </div>
            ${rolesCardHtml}
          </div>
          <div class="hltv3-rating-box">
            <span class="hltv3-rating-lbl">Rating 3.0</span>
            <div class="hltv3-rating-val">${signalBarsSvg(ratingVal)}<strong>${ratingVal ? ratingVal.toFixed(2) : "—"}</strong></div>
          </div>
        </div>
        <div class="hltv3-bars">
          ${attrs.map((a) => `
            <div class="hltv3-bar-item" title="${esc(a.tip)}">
              <div class="hltv3-bar-top">
                <span class="hltv3-bar-name">${esc(a.label)}</span>
                <span class="hltv3-bar-score"><b>${a.score}</b><small>/100</small></span>
              </div>
              <div class="hltv3-bar-track">
                <i class="${hltvBarColor(a.score)}" style="width:${a.score}%"></i>
              </div>
            </div>`).join("")}
        </div>
        <footer class="hltv3-footnote">
          <span><b>Entrying</b> mede exposição e trocas geradas no ataque (TR) · <b>Opening</b> mede quem vence os duelos iniciais (First Blood).</span>
        </footer>
      </section>`;

    const combatDetailsBlock = hasCareerStats ? `
      <section class="lt-panel ds-section">
        <header class="ds-sec-head">
          <div>
            <span class="ds-kicker">NÚMEROS DETALHADOS · CARREIRA HLTPC</span>
            <h3>Combate, Mira, Openings &amp; Multi-kills</h3>
          </div>
        </header>
        <div class="hltv-stat-bars-grid">
          <section>
            <h4>Combate &amp; Mira</h4>
            <div class="hltv-stat-line"><span>Kills / Mortes</span><b>${s.kills} – ${s.deaths}</b></div>
            <div class="hltv-stat-line"><span>Saldo K–D</span><b class="${s.kills - s.deaths >= 0 ? "positive" : "negative"}">${s.kills - s.deaths > 0 ? "+" : ""}${s.kills - s.deaths}</b></div>
            <div class="hltv-stat-line"><span>K/D Ratio</span><b>${Number(s.kd || 0).toFixed(2)}</b></div>
            <div class="hltv-stat-line"><span>Assistências / round</span><b>${Number(s.apr || 0).toFixed(2)}</b></div>
            <div class="hltv-stat-line"><span>Headshots</span><b>${Number(s.hs || 0).toFixed(1)}% (${s.headshots || 0})</b></div>
            ${s.accuracy !== null && s.accuracy !== undefined ? `<div class="hltv-stat-line"><span>Precisão geral</span><b>${Number(s.accuracy).toFixed(1)}%</b></div>` : ""}
            ${s.headAccuracy !== null && s.headAccuracy !== undefined ? `<div class="hltv-stat-line"><span>Precisão na cabeça</span><b>${Number(s.headAccuracy).toFixed(1)}%</b></div>` : ""}
          </section>
          <section>
            <h4>Impacto, Openings &amp; Multi-kills</h4>
            <div class="hltv-stat-line"><span>Opening Kills / Deaths</span><b>${s.openingKills || 0} – ${s.openingDeaths || 0}</b></div>
            <div class="hltv-stat-line"><span>Sucesso em Openings</span><b>${s.openingSuccess !== null && s.openingSuccess !== undefined ? `${Number(s.openingSuccess).toFixed(1)}%` : "—"}</b></div>
            <div class="hltv-stat-line"><span>Rounds Multi-kill</span><b>${s.multiKillRounds || 0}</b></div>
            <div class="hltv-stat-line"><span>2K / 3K / 4K / Ace</span><b>${s.multiKill2 || 0} / ${s.multiKill3 || 0} / ${s.multiKill4 || 0} / ${s.multiKill5 || 0}</b></div>
            <div class="hltv-stat-line"><span>Dano Utilitário</span><b>${Math.round(s.utilityDamage || 0).toLocaleString("pt-BR")} (${Number(s.utilityPerRound || 0).toFixed(1)}/r)</b></div>
            <div class="hltv-stat-line"><span>Rounds registrados</span><b>${s.rounds || 0} (${s.matches || 0} partidas)</b></div>
          </section>
        </div>
        ${careerEvents.length ? `<div class="section-heading spaced"><div><span>POR CAMPEONATO</span><h3>Desempenho em cada edição</h3></div></div><div class="player-event-stat-table"><header><span>Campeonato</span><span>Equipe</span><span>J</span><span>K–D</span><span>ADR</span><span>KAST</span><span>Rating</span></header>${careerEvents.map((row) => `<div><a href="#campeonato/${encodeURIComponent(row.event.id)}/statistics">${esc(row.event.name)}<small>${row.event.year}</small></a><span>${esc(row.team)}</span><span>${row.matches}</span><strong>${row.kills}–${row.deaths}</strong><span>${row.adr.toFixed(1)}</span><span>${row.kast === null ? "—" : `${row.kast.toFixed(1)}%`}</span><strong class="rating ${helpers.ratingTone(row.rating)}">${row.rating ? row.rating.toFixed(2) : "—"}</strong></div>`).join("")}</div>` : ""}
      </section>` : "";

    const tradesBlock = deep ? `
      <section class="lt-panel ds-section">
        <header class="ds-sec-head">
          <div>
            <span class="ds-kicker">TRADES &amp; BAITING · ${deep.mapsPlayed} MAPAS COM DEMO (${deep.rounds} ROUNDS)</span>
            <h3>Análise de Trades &amp; Índice Baiter</h3>
          </div>
          <div class="ds-head-actions">
            <button type="button" class="ds-action-link" data-ds-moment="clutches">${SIDE_ICONS.play}<span>Clutches (${cl.won}/${cl.att})</span></button>
            <button type="button" class="ds-action-link" data-ds-moment="openings">${SIDE_ICONS.play}<span>Openings (${deep.openingKills})</span></button>
            <button type="button" class="ds-action-link" data-ds-moment="multiKills">${SIDE_ICONS.play}<span>Multi-Kills (${deep.mk2 + deep.mk3 + deep.mk4 + deep.mk5})</span></button>
          </div>
        </header>
        <div class="ds-kpi-grid five">
          <article class="ds-kpi">
            <small>OPORTUNIDADES</small>
            <b>${deep.tradeOpps}</b>
            <span>aliado caiu a ≤19m</span>
          </article>
          <button type="button" class="ds-kpi is-clickable is-good" data-ds-moment="tradeKills">
            <div class="ds-kpi-top"><small>TRADES FEITOS</small><span class="ds-kpi-open">Lances ${SIDE_ICONS.chevron}</span></div>
            <b>${deep.tradeKills}</b>
            <span>${tradeRate.toFixed(0)}% conversão${deep.avgTradeSec ? ` · ${deep.avgTradeSec}s` : ""}</span>
          </button>
          <button type="button" class="ds-kpi is-clickable is-bad" data-ds-moment="missedTrades">
            <div class="ds-kpi-top"><small>BAITS / SEM TRADE</small><span class="ds-kpi-open">Lances ${SIDE_ICONS.chevron}</span></div>
            <b>${deep.missedTrades}</b>
            <span>${baitRate.toFixed(0)}% não convertidos</span>
          </button>
          <article class="ds-kpi">
            <small>MORTES TROCADAS</small>
            <b>${tradedDeathPct.toFixed(0)}%</b>
            <span>${deep.tradedDeaths} de ${deep.deaths} mortes</span>
          </article>
          <article class="ds-kpi">
            <small>ÚLTIMO VIVO</small>
            <b>${deep.lastAliveLosses}×</b>
            <span>sobrou na derrota</span>
          </article>
        </div>
      </section>` : "";

    const sideSplitBlock = deep ? `
      <section class="lt-panel ds-section">
        <header class="ds-sec-head">
          <div><span class="ds-kicker">DESEMPENHO POR LADO</span><h3>Split CT vs TR</h3></div>
        </header>
        <div class="ds-sides-grid">
          ${[["CT", "Counter-Terrorists", deep.ct, "is-ct"], ["T", "Terrorists", deep.t, "is-t"]].map(([sideCode, title, st, cls]) => {
            const kd = st.deaths ? (st.kills / st.deaths) : st.kills;
            const kpr = st.rounds ? (st.kills / st.rounds) : 0;
            const hs = st.kills ? (st.hs / st.kills) * 100 : 0;
            return `
              <article class="ds-side-card ${cls}">
                <header>
                  <div class="ds-side-title">${SIDE_ICONS[sideCode]}<strong>${title}</strong></div>
                  <span>${st.rounds} rounds · ${pct(st.wins, st.rounds)} vitórias</span>
                </header>
                <div class="ds-side-stats">
                  <div><small>K–D</small><b>${st.kills}–${st.deaths}</b></div>
                  <div><small>K/D</small><b>${kd.toFixed(2)}</b></div>
                  <div><small>KPR</small><b>${kpr.toFixed(2)}</b></div>
                  <div><small>HS%</small><b>${hs.toFixed(0)}%</b></div>
                  <div><small>Openings</small><b>${st.openingKills}–${st.openingDeaths}</b></div>
                  <div><small>WPA</small><b class="${st.wpa >= 0 ? "positive" : "negative"}">${st.wpa >= 0 ? "+" : ""}${st.wpa.toFixed(0)}%</b></div>
                </div>
              </article>`;
          }).join("")}
        </div>
      </section>` : "";

    const clutchesAndWeaponsBlock = deep ? `
      <div class="ds-two-col">
        <section class="lt-panel ds-section">
          <header class="ds-sec-head">
            <div><span class="ds-kicker">SANGUE FRIO · 1vX</span><h3>Clutches (${cl.won} vencidos de ${cl.att})</h3></div>
            <button type="button" class="ds-action-link" data-ds-moment="clutches">${SIDE_ICONS.play}<span>Ver lances</span></button>
          </header>
          <div class="ds-clutch-grid">
            ${["1", "2", "3", "4", "5"].map((n) => {
              const [w, a] = deep.clutches[n] || [0, 0];
              return `<div class="ds-clutch-box ${w > 0 ? "has-win" : ""}"><span>1v${n}</span><strong>${w}<b>/${a}</b></strong><small>${a ? pct(w, a) : "—"}</small></div>`;
            }).join("")}
          </div>
          <div class="ds-obj-row">
            <span>C4 Plantadas: <b>${deep.plants}</b></span>
            <span>C4 Desarmadas: <b>${deep.defuses}</b></span>
            <span>Win% pós-Opening: <b>${pct(deep.openingWonRounds, deep.openingKills)}</b></span>
          </div>
        </section>

        <section class="lt-panel ds-section">
          <header class="ds-sec-head">
            <div><span class="ds-kicker">ARSENAL</span><h3>Kills por Arma</h3></div>
          </header>
          <div class="ds-weapons-list">
            ${weaponsList.map((w) => `
              <div class="ds-weapon-row">
                <span class="ds-w-name">${weaponIconImg(w.name)}<em>${esc(w.name)}</em></span>
                <i class="ds-bar"><em style="width:${Math.min(100, w.share * 1.8).toFixed(0)}%"></em></i>
                <b>${w.k}</b>
                <small>${w.hsPct.toFixed(0)}% HS</small>
              </div>`).join("")}
          </div>
        </section>
      </div>` : "";

    const rivalriesBlock = deep && topRivals.length ? `
      <section class="lt-panel ds-section">
        <header class="ds-sec-head">
          <div><span class="ds-kicker">CONFRONTO DIRETO · H2H</span><h3>Rivalidades no Servidor</h3></div>
        </header>
        <div class="ds-rivals-highlights">
          ${fregues ? `
            <a class="ds-rival-card is-good" href="#jogador/${encodeURIComponent(fregues.opp)}">
              ${avatarCircleHtml(fregues.opp, helpers, "lg")}
              <div class="ds-rival-copy">
                <small>MAIOR FREGUÊS</small>
                <strong>${esc(fregues.opp)}</strong>
                <span>${fregues.k}–${fregues.d} (${fregues.diff > 0 ? "+" : ""}${fregues.diff})</span>
              </div>
            </a>` : ""}
          ${carrasco ? `
            <a class="ds-rival-card is-bad" href="#jogador/${encodeURIComponent(carrasco.opp)}">
              ${avatarCircleHtml(carrasco.opp, helpers, "lg")}
              <div class="ds-rival-copy">
                <small>MAIOR CARRASCO</small>
                <strong>${esc(carrasco.opp)}</strong>
                <span>${carrasco.k}–${carrasco.d} (${carrasco.diff > 0 ? "+" : ""}${carrasco.diff})</span>
              </div>
            </a>` : ""}
        </div>
        <div class="ds-h2h-chips">
          ${topRivals.map((r) => `
            <a class="ds-h2h-chip ${r.diff > 0 ? "is-good" : r.diff < 0 ? "is-bad" : ""}" href="#jogador/${encodeURIComponent(r.opp)}">
              ${avatarCircleHtml(r.opp, helpers, "sm")}
              <span>${esc(r.opp)}</span>
              <b>${r.k}–${r.d}</b>
            </a>`).join("")}
        </div>
      </section>` : "";

    const mapPoolBlock = breakdown.maps.length ? `
      <section class="lt-panel ds-section">
        <header class="ds-sec-head">
          <div><span class="ds-kicker">MAP POOL PESSOAL · TODAS AS PARTIDAS</span><h3>Desempenho por Mapa &amp; Playoffs</h3></div>
        </header>
        ${(breakdown.playoffs.matches && breakdown.groups.matches) ? `
          <div class="ds-stage-compare">
            <article>
              <small>PLAYOFFS &amp; FINAIS (${breakdown.playoffs.matches} jogos)</small>
              <b class="rating ${helpers.ratingTone(breakdown.playoffs.rating)}">${breakdown.playoffs.rating ? breakdown.playoffs.rating.toFixed(2) : "—"} RTG</b>
              <span>${breakdown.playoffs.adr.toFixed(1)} ADR · ${breakdown.playoffs.kd.toFixed(2)} K/D</span>
            </article>
            <article>
              <small>FASE DE GRUPOS (${breakdown.groups.matches} jogos)</small>
              <b class="rating ${helpers.ratingTone(breakdown.groups.rating)}">${breakdown.groups.rating ? breakdown.groups.rating.toFixed(2) : "—"} RTG</b>
              <span>${breakdown.groups.adr.toFixed(1)} ADR · ${breakdown.groups.kd.toFixed(2)} K/D</span>
            </article>
          </div>` : ""}
        <div class="ds-table-wrap"><div class="ds-table ds-cols-maps">
          <header><span>Mapa</span><span>Jogos</span><span>V–D</span><span>Win%</span><span>K–D</span><span>ADR</span><span>KAST</span><span>Rating</span></header>
          ${breakdown.maps.map((m) => `
            <div class="ds-row">
              <span class="ds-map-cell">${helpers.mapIconImg(m.raw)}<b>${esc(m.label)}</b></span>
              <span>${m.played}</span>
              <span>${m.wins}–${m.losses}</span>
              <strong class="${m.winPct >= 55 ? "positive" : m.winPct !== null && m.winPct < 45 ? "negative" : ""}">${m.winPct !== null ? `${m.winPct.toFixed(0)}%` : "—"}</strong>
              <span>${m.kills}–${m.deaths}</span>
              <span>${m.adr.toFixed(1)}</span>
              <span>${m.kast !== null ? `${m.kast.toFixed(0)}%` : "—"}</span>
              <strong class="rating ${helpers.ratingTone(m.rating)}">${m.rating ? m.rating.toFixed(2) : "—"}</strong>
            </div>`).join("")}
        </div></div>
      </section>` : "";

    container.innerHTML = `<div class="ds-stack">${hltvCardBlock}${combatDetailsBlock}${tradesBlock}${sideSplitBlock}${clutchesAndWeaponsBlock}${rivalriesBlock}${mapPoolBlock}</div>`;

    container.querySelectorAll("[data-ds-moment]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const type = btn.dataset.dsMoment;
        const titles = {
          tradeKills: `Trades feitos · ${player}`,
          missedTrades: `Baits / Sem trade · ${player}`,
          clutches: `Clutches 1vX · ${player}`,
          openings: `Opening Kills · ${player}`,
          multiKills: `Multi-Kills · ${player}`
        };
        const moments = collectPlayerMoments(bundle, player, type);
        openMomentsModal({ title: titles[type] || "Momentos", playerName: player, momentType: type, moments });
      });
    });
  }

  // ============================================================================
  // 2. MATCH PAGE — DEEP DIVE PANEL (sincronizado com o seletor único de mapa!)
  // ============================================================================
  function mergeReplaysForMatch(replays, teamA, teamB, teamAPlayers, teamBPlayers) {
    const teamASet = new Set(teamAPlayers.map((n) => n.toLowerCase()));
    const teamBSet = new Set(teamBPlayers.map((n) => n.toLowerCase()));
    const mapSideToTeam = (rep) => {
      const scoreAStartCT = (rep.sides.startCT.players || []).filter((n) => teamASet.has(n.toLowerCase())).length
        + (rep.sides.startT.players || []).filter((n) => teamBSet.has(n.toLowerCase())).length;
      const scoreBStartCT = (rep.sides.startCT.players || []).filter((n) => teamBSet.has(n.toLowerCase())).length
        + (rep.sides.startT.players || []).filter((n) => teamASet.has(n.toLowerCase())).length;
      return scoreAStartCT >= scoreBStartCT
        ? { teamAKey: "startCT", teamBKey: "startT" }
        : { teamAKey: "startT", teamBKey: "startCT" };
    };

    const blankAggSide = () => ({
      rounds: 0, wins: 0, ctRounds: 0, ctWins: 0, tRounds: 0, tWins: 0,
      pistolPlayed: 0, pistolWins: 0, postPistolOpps: 0, postPistolConv: 0,
      fk5v4Opps: 0, fk5v4Wins: 0, fd4v5Opps: 0, fd4v5Wins: 0,
      postPlantOpps: 0, postPlantWins: 0, retakeOpps: 0, retakeWins: 0,
      totalDeaths: 0, tradedDeaths: 0, tradeKills: 0, tradeOpps: 0, missedTrades: 0
    });

    const teamSides = { A: blankAggSide(), B: blankAggSide() };
    const players = {};
    const addSide = (dst, src) => {
      for (const k of Object.keys(dst)) dst[k] += Number(src?.[k] || 0);
    };

    for (const rep of replays) {
      const { teamAKey, teamBKey } = mapSideToTeam(rep);
      addSide(teamSides.A, rep.sides[teamAKey]);
      addSide(teamSides.B, rep.sides[teamBKey]);

      const aNames = new Set((rep.sides[teamAKey]?.players || []).map((n) => n.toLowerCase()));
      for (const [name, p] of Object.entries(rep.players || {})) {
        const sideLabel = aNames.has(name.toLowerCase()) ? teamA : teamB;
        if (!players[name]) {
          players[name] = {
            name, team: sideLabel, rounds: 0, kills: 0, deaths: 0, headshots: 0, wpa: 0,
            openingKills: 0, openingDeaths: 0, tradeOpps: 0, tradeKills: 0, missedTrades: 0,
            tradedDeaths: 0, tradeTimeSum: 0, lastAliveLosses: 0,
            ct: { rounds: 0, kills: 0, deaths: 0, hs: 0 },
            t: { rounds: 0, kills: 0, deaths: 0, hs: 0 },
            clutchesWon: 0, clutchesAtt: 0, vs: {}
          };
        }
        const dst = players[name];
        dst.rounds += p.rounds;
        dst.kills += p.kills;
        dst.deaths += p.deaths;
        dst.headshots += p.headshots;
        dst.wpa = Number((dst.wpa + p.wpa).toFixed(1));
        dst.openingKills += p.openingKills;
        dst.openingDeaths += p.openingDeaths;
        dst.tradeOpps += p.tradeOpps;
        dst.tradeKills += p.tradeKills;
        dst.missedTrades += p.missedTrades;
        dst.tradedDeaths += p.tradedDeaths;
        dst.tradeTimeSum += (p.avgTradeSec || 0) * p.tradeKills;
        dst.lastAliveLosses += p.lastAliveLosses;
        for (const s of ["ct", "t"]) {
          dst[s].rounds += p[s].rounds;
          dst[s].kills += p[s].kills;
          dst[s].deaths += p[s].deaths;
          dst[s].hs += p[s].hs;
        }
        const c = sumClutches(p.clutches);
        dst.clutchesWon += c.won;
        dst.clutchesAtt += c.att;
        for (const [opp, v] of Object.entries(p.vs || {})) {
          dst.vs[opp] ||= { k: 0, d: 0 };
          dst.vs[opp].k += v.k;
          dst.vs[opp].d += v.d;
        }
      }
    }

    for (const p of Object.values(players)) {
      p.avgTradeSec = p.tradeKills ? Number((p.tradeTimeSum / p.tradeKills).toFixed(2)) : null;
      delete p.tradeTimeSum;
    }

    return { players, teamSides, mapSideToTeam };
  }

  function buildRoundHistoryMarkup(selected, agg, teamA, teamB) {
    const reasonIcon = (r) => {
      const src = ROUND_REASON_ICONS[r] || ROUND_REASON_ICONS.t_killed;
      return `<img class="ds-hr-icon" src="${src}" alt="" loading="lazy" />`;
    };
    const reasonText = (r) => ({ bomb_exploded: "Bomba explodiu", bomb_defused: "Bomba desarmada", time_ran_out: "Tempo esgotou", ct_killed: "Eliminação dos CTs", t_killed: "Eliminação dos TRs" }[r] || "Round vencido");

    const blocks = selected.map((sr, mapIdx) => {
      const rep = sr.data;
      const mapName = String(rep.meta?.mapName || sr.mapKey || "").toLowerCase();
      const hasMapArt = mapName.startsWith("de_");
      const { teamAKey } = agg.mapSideToTeam(rep);
      const rounds = rep.rounds || [];
      const scoreA = rounds.filter((r) => r.wt === teamAKey).length;
      const scoreB = rounds.length - scoreA;
      const scoreLabel = sr.score || `${scoreA} – ${scoreB}`;
      const clutches = [];
      for (const [pName, p] of Object.entries(rep.players || {})) {
        for (const c of (p.moments?.clutches || [])) {
          if (c.won) clutches.push({ ...c, player: pName, replayId: sr.id, map: sr.label });
        }
      }
      const topSwings = rounds
        .filter((r) => r.topSwing && Math.abs(r.topSwing.pp) >= 20)
        .sort((a, b) => Math.abs(b.topSwing.pp) - Math.abs(a.topSwing.pp))
        .slice(0, 4);

      const renderTeamRow = (teamLabel, isTeamA) => `
        <div class="ds-hr-row">
          <span class="ds-hr-team">${esc(teamLabel)}</span>
          <div class="ds-hr-track">
            ${rounds.map((rd, idx) => {
              const wonByThisTeam = isTeamA ? (rd.wt === teamAKey) : (rd.wt !== teamAKey);
              const halfBreak = idx === 12 || (idx > 23 && (idx - 24) % 3 === 0);
              const sideCls = rd.w === "CT" ? "win-ct" : "win-t";
              const tip = `Round ${rd.d} (${rd.ct}:${rd.t}) · ${wonByThisTeam ? esc(teamLabel) : esc(isTeamA ? teamB : teamA)} venceu como ${rd.w} (${reasonText(rd.r)}) · First Kill: ${esc(rd.fk?.a || "—")}`;
              return `${halfBreak ? `<span class="ds-hr-sep" aria-hidden="true"></span>` : ""}
                <button type="button" class="ds-hr-cell ${wonByThisTeam ? sideCls : "is-empty"}"
                  data-jump-replay="${esc(sr.id)}" data-jump-round="${rd.n}" data-jump-sec="0" title="${tip}">
                  ${wonByThisTeam ? `<b>${reasonIcon(rd.r)}</b>${rd.clutch ? `<em>1v${rd.clutch.vs}</em>` : ""}` : `<i></i>`}
                </button>`;
            }).join("")}
          </div>
        </div>`;

      return `
        <article class="ds-round-map-block">
          <header class="ds-round-map-banner${hasMapArt ? " has-art" : ""}" ${hasMapArt ? `style="--map-bg: url('./assets/maps/bg-${esc(mapName)}.jpg')"` : ""}>
            <div class="ds-rmb-left">
              ${hasMapArt ? `<img class="ds-rmb-icon" src="./assets/maps/icon-${esc(mapName)}.png" alt="" />` : ""}
              <div>
                <span class="ds-rmb-kicker">${selected.length > 1 ? `MAPA ${mapIdx + 1}` : "HISTÓRICO DE ROUNDS"}</span>
                <strong>${esc(sr.label)}</strong>
              </div>
            </div>
            <div class="ds-rmb-right">
              <span class="ds-rmb-score">${esc(scoreLabel)}</span>
              <button type="button" class="ds-rmb-replay" data-jump-replay="${esc(sr.id)}" data-jump-round="1" data-jump-sec="0">${SIDE_ICONS.play}<span>Replay</span></button>
            </div>
          </header>
          <div class="ds-round-map-body">
            <div class="ds-hltv-rounds">
              <div class="ds-hr-row is-head">
                <span class="ds-hr-team">ROUND</span>
                <div class="ds-hr-track">
                  ${rounds.map((rd, idx) => {
                    const halfBreak = idx === 12 || (idx > 23 && (idx - 24) % 3 === 0);
                    return `${halfBreak ? `<span class="ds-hr-sep is-label" title="Troca de lados">⇄</span>` : ""}
                      <span class="ds-hr-num ${rd.pistol ? "is-pistol" : ""}" title="${rd.pistol ? "Pistol Round" : `Round ${rd.d}`}">${rd.d}</span>`;
                  }).join("")}
                </div>
              </div>
              ${renderTeamRow(teamA, true)}
              ${renderTeamRow(teamB, false)}
            </div>
            ${(clutches.length || topSwings.length) ? `
              <div class="ds-decisive-box">
                <span class="ds-decisive-title">LANCES DECISIVOS</span>
                <div class="ds-highlights-mini">
                  ${clutches.map((c) => `
                    <button type="button" class="ds-moment-chip is-gold" data-jump-replay="${esc(sr.id)}" data-jump-round="${c.r}" data-jump-sec="${Math.max(0, c.sec - 3)}" data-jump-player="${esc(c.player)}">
                      <span class="ds-mc-tag">1v${c.vs}</span>
                      <b class="ds-mc-player">${esc(c.player)}</b>
                      <small class="ds-mc-meta">R${c.r}</small>
                      ${SIDE_ICONS.play}
                    </button>`).join("")}
                  ${topSwings.map((rd) => `
                    <button type="button" class="ds-moment-chip" data-jump-replay="${esc(sr.id)}" data-jump-round="${rd.n}" data-jump-sec="${Math.max(0, (rd.topSwing.sec || 0) - 3)}" data-jump-player="${esc(rd.topSwing.a)}">
                      <span class="ds-mc-tag is-swing">+${Math.abs(rd.topSwing.pp).toFixed(0)}%</span>
                      <b class="ds-mc-player">${esc(rd.topSwing.a)}</b>
                      <small class="ds-mc-meta">R${rd.d}</small>
                      ${SIDE_ICONS.play}
                    </button>`).join("")}
                </div>
              </div>` : ""}
          </div>
        </article>`;
    }).join("");

    return `${blocks}
      <div class="ds-round-legend is-shared">
        <span>${SIDE_ICONS.CT} CT</span>
        <span>${SIDE_ICONS.T} TR</span>
        <span><img class="ds-hr-leg-icon" src="./assets/cs2-icons/elimination.svg" alt="" /> Eliminação</span>
        <span><img class="ds-hr-leg-icon" src="./assets/cs2-icons/bomb_exploded.svg" alt="" /> Bomba</span>
        <span><img class="ds-hr-leg-icon" src="./assets/cs2-icons/bomb_defused.svg" alt="" /> Defuse</span>
        <span><img class="ds-hr-leg-icon" src="./assets/cs2-icons/time_expired.svg" alt="" /> Tempo</span>
      </div>`;
  }

  async function mountMatchDeepStats(container, { match, teamA, teamB, teamAPlayers, teamBPlayers, savedReplays, eventName, helpers, externalScope = "all", hideScopePills = false, mode = "full" }) {
    if (!container || !savedReplays?.length) return null;
    const bundle = await loadBundle();
    if (!bundle?.replays) return null;

    const matchedReplays = savedReplays
      .map((sr) => ({ ...sr, data: bundle.replays[sr.id] }))
      .filter((sr) => Boolean(sr.data));
    if (!matchedReplays.length) return null;

    let activeScope = externalScope || "all";
    let activeSubtab = "trades"; // "trades" | "matrix" | "tactics" | "rounds"

    const matchContextByReplay = {};
    matchedReplays.forEach((sr) => {
      matchContextByReplay[sr.id] = { teamA, teamB, teamAPlayers, teamBPlayers, eventName: `${eventName} · ${sr.label}` };
    });

    const bindJumpButtons = () => {
      container.querySelectorAll("[data-jump-replay]").forEach((b) => {
        b.addEventListener("click", async () => {
          if (!window.HLTPCDemoAnalyzer?.openHighlight) return;
          const rid = b.dataset.jumpReplay;
          await window.HLTPCDemoAnalyzer.openHighlight({
            replayId: rid,
            roundNumber: Number(b.dataset.jumpRound || 1),
            focusPlayer: b.dataset.jumpPlayer || "",
            startSec: Number(b.dataset.jumpSec || 0),
            matchContext: matchContextByReplay[rid] || { teamA, teamB, teamAPlayers, teamBPlayers, eventName }
          });
        });
      });
    };

    const render = () => {
      const selected = activeScope === "all" || !matchedReplays.some((sr) => sr.id === activeScope)
        ? matchedReplays
        : matchedReplays.filter((sr) => sr.id === activeScope);
      const replayIds = selected.map((sr) => sr.id);
      const agg = mergeReplaysForMatch(selected.map((sr) => sr.data), teamA, teamB, teamAPlayers, teamBPlayers);

      if (mode === "rounds-only") {
        container.innerHTML = `<section class="ds-rounds-inline">${buildRoundHistoryMarkup(selected, agg, teamA, teamB)}</section>`;
        bindJumpButtons();
        return;
      }

      const allPlayers = Object.values(agg.players);
      const topBaiter = [...allPlayers].sort((a, b) => b.missedTrades - a.missedTrades || b.tradeOpps - a.tradeOpps)[0];
      const topTrader = [...allPlayers].filter((p) => p.tradeOpps >= 4).sort((a, b) => (b.tradeKills / b.tradeOpps) - (a.tradeKills / a.tradeOpps) || b.tradeKills - a.tradeKills)[0];

      const scopePills = !hideScopePills && matchedReplays.length > 1 ? `
        <div class="ds-scope-pills">
          <button type="button" class="${activeScope === "all" ? "active" : ""}" data-ds-scope="all">Série completa (${matchedReplays.length} mapas)</button>
          ${matchedReplays.map((sr) => `<button type="button" class="${activeScope === sr.id ? "active" : ""}" data-ds-scope="${esc(sr.id)}">${esc(sr.label)}${sr.score ? ` · ${esc(sr.score)}` : ""}</button>`).join("")}
        </div>` : "";

      const subtabs = `
        <nav class="ds-subtabs" role="tablist">
          <button type="button" role="tab" class="${activeSubtab === "trades" ? "active" : ""}" data-ds-tab="trades">Trades &amp; Baiters</button>
          <button type="button" role="tab" class="${activeSubtab === "matrix" ? "active" : ""}" data-ds-tab="matrix">Duelos 5v5 (H2H)</button>
          <button type="button" role="tab" class="${activeSubtab === "tactics" ? "active" : ""}" data-ds-tab="tactics">Tático &amp; CT/TR</button>
        </nav>`;

      let panel = "";

      if (activeSubtab === "trades") {
        const sorted = [...allPlayers].sort((a, b) => b.missedTrades - a.missedTrades || b.tradeOpps - a.tradeOpps);
        panel = `
          <div class="ds-spotlights">
            ${topBaiter ? `
              <div class="ds-spotlight is-bad">
                <div class="ds-spot-top">${avatarCircleHtml(topBaiter.name, helpers, "md")}<div><span>MAIOR BAITER</span><strong>${esc(topBaiter.name)} <small>(${esc(topBaiter.team)})</small></strong></div></div>
                <p>${topBaiter.missedTrades} trades perdidos em ${topBaiter.tradeOpps} oportunidades · ${topBaiter.lastAliveLosses}× último vivo na derrota</p>
              </div>` : ""}
            ${topTrader ? `
              <div class="ds-spotlight is-good">
                <div class="ds-spot-top">${avatarCircleHtml(topTrader.name, helpers, "md")}<div><span>MELHOR TRADER</span><strong>${esc(topTrader.name)} <small>(${esc(topTrader.team)})</small></strong></div></div>
                <p>${topTrader.tradeKills}/${topTrader.tradeOpps} trades convertidos (${pct(topTrader.tradeKills, topTrader.tradeOpps)})${topTrader.avgTradeSec ? ` · ${topTrader.avgTradeSec}s de reação` : ""}</p>
              </div>` : ""}
          </div>
          <div class="ds-table-wrap"><div class="ds-table ds-cols-trades">
            <header><span>Jogador</span><span>Oport.</span><span>Trades</span><span>Taxa</span><span>Baits</span><span>Trocado%</span><span>Tempo</span><span>Últ. Vivo</span></header>
            ${sorted.map((p) => `
              <div class="ds-row ${p.name === topBaiter?.name && p.missedTrades > 0 ? "is-bait-highlight" : ""}">
                <a class="ds-player-cell" href="#jogador/${encodeURIComponent(p.name)}"><b>${esc(p.name)}</b><small>${esc(p.team)}</small></a>
                <span>${p.tradeOpps}</span>
                <span><button type="button" class="ds-num-btn is-good" data-m-player="${esc(p.name)}" data-m-type="tradeKills" ${p.tradeKills ? "" : "disabled"}>${p.tradeKills}</button></span>
                <span>${pct(p.tradeKills, p.tradeOpps)}</span>
                <span><button type="button" class="ds-num-btn is-bad" data-m-player="${esc(p.name)}" data-m-type="missedTrades" ${p.missedTrades ? "" : "disabled"}>${p.missedTrades}</button></span>
                <span>${pct(p.tradedDeaths, p.deaths)}</span>
                <span>${p.avgTradeSec !== null ? `${p.avgTradeSec}s` : "—"}</span>
                <span>${p.lastAliveLosses}</span>
              </div>`).join("")}
          </div></div>`;
      } else if (activeSubtab === "matrix") {
        const listA = allPlayers.filter((p) => p.team === teamA).sort((a, b) => b.kills - a.kills);
        const listB = allPlayers.filter((p) => p.team === teamB).sort((a, b) => b.kills - a.kills);
        panel = `
          <div class="ds-matrix-wrap">
            <table class="ds-kill-matrix">
              <thead>
                <tr>
                  <th>${esc(teamA)} \\ ${esc(teamB)}</th>
                  ${listB.map((pb) => `<th><a href="#jogador/${encodeURIComponent(pb.name)}">${esc(pb.name)}</a></th>`).join("")}
                </tr>
              </thead>
              <tbody>
                ${listA.map((pa) => `
                  <tr>
                    <th><a href="#jogador/${encodeURIComponent(pa.name)}">${esc(pa.name)}</a></th>
                    ${listB.map((pb) => {
                      const v = pa.vs[pb.name] || { k: 0, d: 0 };
                      const cls = v.k > v.d ? "is-win" : v.k < v.d ? "is-loss" : "is-even";
                      return `<td class="${cls}" title="${esc(pa.name)} ${v.k} × ${v.d} ${esc(pb.name)}"><b>${v.k}</b><span>:</span><em>${v.d}</em></td>`;
                    }).join("")}
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>`;
      } else if (activeSubtab === "rounds") {
        panel = buildRoundHistoryMarkup(selected, agg, teamA, teamB);
      } else {
        const A = agg.teamSides.A;
        const B = agg.teamSides.B;
        const rows = [
          [`${SIDE_ICONS.CT} Vitórias CT (Defesa)`, `${A.ctWins}/${A.ctRounds} (${pct(A.ctWins, A.ctRounds)})`, `${B.ctWins}/${B.ctRounds} (${pct(B.ctWins, B.ctRounds)})`, pctNum(A.ctWins, A.ctRounds), pctNum(B.ctWins, B.ctRounds)],
          [`${SIDE_ICONS.T} Vitórias TR (Ataque)`, `${A.tWins}/${A.tRounds} (${pct(A.tWins, A.tRounds)})`, `${B.tWins}/${B.tRounds} (${pct(B.tWins, B.tRounds)})`, pctNum(A.tWins, A.tRounds), pctNum(B.tWins, B.tRounds)],
          ["Pistol Rounds", `${A.pistolWins}/${A.pistolPlayed} (${pct(A.pistolWins, A.pistolPlayed)})`, `${B.pistolWins}/${B.pistolPlayed} (${pct(B.pistolWins, B.pistolPlayed)})`, pctNum(A.pistolWins, A.pistolPlayed), pctNum(B.pistolWins, B.pistolPlayed)],
          ["Conversão 5v4 (pós-FK)", `${A.fk5v4Wins}/${A.fk5v4Opps} (${pct(A.fk5v4Wins, A.fk5v4Opps)})`, `${B.fk5v4Wins}/${B.fk5v4Opps} (${pct(B.fk5v4Wins, B.fk5v4Opps)})`, pctNum(A.fk5v4Wins, A.fk5v4Opps), pctNum(B.fk5v4Wins, B.fk5v4Opps)],
          ["Recuperação 4v5 (pós-FD)", `${A.fd4v5Wins}/${A.fd4v5Opps} (${pct(A.fd4v5Wins, A.fd4v5Opps)})`, `${B.fd4v5Wins}/${B.fd4v5Opps} (${pct(B.fd4v5Wins, B.fd4v5Opps)})`, pctNum(A.fd4v5Wins, A.fd4v5Opps), pctNum(B.fd4v5Wins, B.fd4v5Opps)],
          ["Post-Plant Win% (TR)", `${A.postPlantWins}/${A.postPlantOpps} (${pct(A.postPlantWins, A.postPlantOpps)})`, `${B.postPlantWins}/${B.postPlantOpps} (${pct(B.postPlantWins, B.postPlantOpps)})`, pctNum(A.postPlantWins, A.postPlantOpps), pctNum(B.postPlantWins, B.postPlantOpps)],
          ["Retake Win% (CT)", `${A.retakeWins}/${A.retakeOpps} (${pct(A.retakeWins, A.retakeOpps)})`, `${B.retakeWins}/${B.retakeOpps} (${pct(B.retakeWins, B.retakeOpps)})`, pctNum(A.retakeWins, A.retakeOpps), pctNum(B.retakeWins, B.retakeOpps)],
          ["Mortes Trocadas %", `${A.tradedDeaths}/${A.totalDeaths} (${pct(A.tradedDeaths, A.totalDeaths)})`, `${B.tradedDeaths}/${B.totalDeaths} (${pct(B.tradedDeaths, B.totalDeaths)})`, pctNum(A.tradedDeaths, A.totalDeaths), pctNum(B.tradedDeaths, B.totalDeaths)]
        ];
        const sortedCtT = [...allPlayers].sort((a, b) => b.wpa - a.wpa);
        panel = `
          <div class="ds-tactics-head"><strong>${esc(teamA)}</strong><span>COMPARATIVO TÁTICO</span><strong>${esc(teamB)}</strong></div>
          <div class="ds-tactics-bars">
            ${rows.map(([label, valA, valB, pA, pB]) => `
              <div class="ds-tac-row">
                <span class="ds-tac-val a ${pA > pB ? "is-lead" : ""}">${valA}</span>
                <div class="ds-tac-mid">
                  <small class="ds-tac-lbl">${label}</small>
                  <div class="ds-dual-bar">
                    <i class="left"><em style="width:${pA.toFixed(0)}%"></em></i>
                    <i class="right"><em style="width:${pB.toFixed(0)}%"></em></i>
                  </div>
                </div>
                <span class="ds-tac-val b ${pB > pA ? "is-lead" : ""}">${valB}</span>
              </div>`).join("")}
          </div>
          <h4 class="ds-sub-title">CT vs TR &amp; Win Probability Added (WPA) por Jogador</h4>
          <div class="ds-table-wrap"><div class="ds-table ds-cols-sides">
            <header><span>Jogador</span><span class="ds-th-side">${SIDE_ICONS.CT} CT K–D</span><span class="ds-th-side">${SIDE_ICONS.T} TR K–D</span><span>Openings</span><span>Clutches</span><span>WPA</span></header>
            ${sortedCtT.map((p) => `
              <div class="ds-row">
                <a class="ds-player-cell" href="#jogador/${encodeURIComponent(p.name)}"><b>${esc(p.name)}</b><small>${esc(p.team)}</small></a>
                <span>${p.ct.kills}–${p.ct.deaths}</span>
                <span>${p.t.kills}–${p.t.deaths}</span>
                <span>${p.openingKills}–${p.openingDeaths}</span>
                <span>${p.clutchesWon}/${p.clutchesAtt}</span>
                <strong class="${p.wpa >= 0 ? "positive" : "negative"}">${p.wpa >= 0 ? "+" : ""}${p.wpa.toFixed(0)}%</strong>
              </div>`).join("")}
          </div></div>`;
      }

      const scopeBadge = selected.length === 1
        ? `${esc(selected[0].label)}${selected[0].score ? ` · ${esc(selected[0].score)}` : ""}`
        : `Série completa (${selected.length} mapas)`;

      container.innerHTML = `
        <section class="lt-panel ds-match-panel">
          <header class="ds-sec-head">
            <div>
              <span class="ds-kicker">ANÁLISE PROFUNDA · ${scopeBadge}</span>
              <h2>Métricas Táticas &amp; Duelos</h2>
            </div>
            ${scopePills}
          </header>
          ${subtabs}
          <div class="ds-stage">${panel}</div>
        </section>`;

      container.querySelectorAll("[data-ds-scope]").forEach((b) => b.addEventListener("click", () => { activeScope = b.dataset.dsScope; render(); }));
      container.querySelectorAll("[data-ds-tab]").forEach((b) => b.addEventListener("click", () => { activeSubtab = b.dataset.dsTab; render(); }));
      container.querySelectorAll("[data-m-player]").forEach((b) => {
        b.addEventListener("click", () => {
          const pName = b.dataset.mPlayer;
          const mType = b.dataset.mType;
          const moments = collectPlayerMoments(bundle, pName, mType, replayIds);
          openMomentsModal({
            title: mType === "missedTrades" ? `Baits / Sem trade · ${pName}` : `Trades feitos · ${pName}`,
            playerName: pName,
            momentType: mType,
            moments,
            matchContextByReplay
          });
        });
      });
      bindJumpButtons();
    };

    render();
    return {
      setScope(nextScope) {
        activeScope = nextScope || "all";
        render();
      }
    };
  }

  // ============================================================================
  // 3. TEAM PROFILE — DEEP ANALYTICS TAB ("Estatísticas")
  // ============================================================================
  async function mountTeamDeepStats(container, { team, teamMatches, roster, helpers }) {
    if (!container) return;
    container.innerHTML = `<div class="ds-loading">Calculando estatísticas táticas da equipe…</div>`;
    const bundle = await loadBundle();

    const mapPool = new Map();
    const h2h = new Map();
    let seriesW = 0;
    let seriesL = 0;

    const recordMap = (rawMap, rf, ra) => {
      const key = helpers.mapAssetKey(rawMap);
      const label = helpers.mapLabel(rawMap) || rawMap;
      if (!label || key === "unknown") return;
      if (!mapPool.has(key)) mapPool.set(key, { key, label, raw: rawMap, played: 0, wins: 0, losses: 0, rf: 0, ra: 0 });
      const m = mapPool.get(key);
      m.played += 1;
      m.rf += rf;
      m.ra += ra;
      if (rf > ra) m.wins += 1;
      else if (ra > rf) m.losses += 1;
    };

    const replaySideAgg = {
      maps: 0, rounds: 0, wins: 0, ctRounds: 0, ctWins: 0, tRounds: 0, tWins: 0,
      pistolPlayed: 0, pistolWins: 0, postPistolOpps: 0, postPistolConv: 0,
      fk5v4Opps: 0, fk5v4Wins: 0, fd4v5Opps: 0, fd4v5Wins: 0,
      postPlantOpps: 0, postPlantWins: 0, retakeOpps: 0, retakeWins: 0,
      totalDeaths: 0, tradedDeaths: 0, tradeKills: 0, tradeOpps: 0, missedTrades: 0
    };

    for (const m of (teamMatches || [])) {
      const isA = m.teamA === team;
      const opp = isA ? m.teamB : m.teamA;
      if (opp && m.winner) {
        if (!h2h.has(opp)) h2h.set(opp, { opp, played: 0, wins: 0, losses: 0 });
        const row = h2h.get(opp);
        row.played += 1;
        if (m.winner === team) { row.wins += 1; seriesW += 1; }
        else { row.losses += 1; seriesL += 1; }
      }
      const playedMaps = (m.maps || []).filter((mp) => mp.status !== "not-played");
      if (playedMaps.length) {
        for (const mp of playedMaps) {
          const sc = String(mp.score || "").match(/\d+/g)?.map(Number) || [];
          if (sc.length >= 2) recordMap(mp.mapName || mp.name, isA ? sc[0] : sc[1], isA ? sc[1] : sc[0]);
          if (mp.replayKey && bundle?.replays?.[mp.replayKey]) {
            const rep = bundle.replays[mp.replayKey];
            const rosterLower = new Set((m.statistics || []).filter((s) => s.team === team).map((s) => s.name.toLowerCase()));
            const ctMatch = (rep.sides.startCT.players || []).filter((n) => rosterLower.has(n.toLowerCase())).length;
            const tMatch = (rep.sides.startT.players || []).filter((n) => rosterLower.has(n.toLowerCase())).length;
            const picked = ctMatch >= tMatch ? rep.sides.startCT : rep.sides.startT;
            replaySideAgg.maps += 1;
            for (const k of Object.keys(replaySideAgg)) {
              if (k !== "maps") replaySideAgg[k] += Number(picked[k] || 0);
            }
          }
        }
      } else if (m.demoInfo?.mapName || m.leetifyInfo?.mapName) {
        const sc = String(m.score || "").match(/\d+/g)?.map(Number) || [];
        if (sc.length >= 2) recordMap(m.demoInfo?.mapName || m.leetifyInfo?.mapName, isA ? sc[0] : sc[1], isA ? sc[1] : sc[0]);
      }
    }

    const mapsArr = [...mapPool.values()].sort((a, b) => b.played - a.played || (b.wins - b.losses) - (a.wins - a.losses));
    const h2hArr = [...h2h.values()].sort((a, b) => b.played - a.played || (b.wins - b.losses) - (a.wins - a.losses));

    const tacticsBlock = replaySideAgg.maps > 0 ? `
      <section class="lt-panel ds-section">
        <header class="ds-sec-head">
          <div><span class="ds-kicker">DNA TÁTICO · ${replaySideAgg.maps} MAPAS COM DEMO (${replaySideAgg.rounds} ROUNDS)</span><h3>Eficiência Coletiva de ${esc(team)}</h3></div>
        </header>
        <div class="ds-kpi-grid four">
          <article class="ds-kpi is-ct"><small class="ds-kpi-side">${SIDE_ICONS.CT} WIN% CT (DEFESA)</small><b>${pct(replaySideAgg.ctWins, replaySideAgg.ctRounds)}</b><span>${replaySideAgg.ctWins}/${replaySideAgg.ctRounds} rounds</span></article>
          <article class="ds-kpi is-t"><small class="ds-kpi-side">${SIDE_ICONS.T} WIN% TR (ATAQUE)</small><b>${pct(replaySideAgg.tWins, replaySideAgg.tRounds)}</b><span>${replaySideAgg.tWins}/${replaySideAgg.tRounds} rounds</span></article>
          <article class="ds-kpi is-gold"><small>PISTOL ROUNDS</small><b>${pct(replaySideAgg.pistolWins, replaySideAgg.pistolPlayed)}</b><span>${replaySideAgg.pistolWins}/${replaySideAgg.pistolPlayed} pistols · Pós: ${pct(replaySideAgg.postPistolConv, replaySideAgg.postPistolOpps)}</span></article>
          <article class="ds-kpi"><small>TAXA DE TRADE</small><b>${pct(replaySideAgg.tradedDeaths, replaySideAgg.totalDeaths)}</b><span>${replaySideAgg.tradedDeaths}/${replaySideAgg.totalDeaths} mortes vingadas</span></article>
          <article class="ds-kpi is-good"><small>CONVERSÃO 5v4</small><b>${pct(replaySideAgg.fk5v4Wins, replaySideAgg.fk5v4Opps)}</b><span>${replaySideAgg.fk5v4Wins}/${replaySideAgg.fk5v4Opps} após First Kill</span></article>
          <article class="ds-kpi"><small>RECUPERAÇÃO 4v5</small><b>${pct(replaySideAgg.fd4v5Wins, replaySideAgg.fd4v5Opps)}</b><span>${replaySideAgg.fd4v5Wins}/${replaySideAgg.fd4v5Opps} após First Death</span></article>
          <article class="ds-kpi"><small>POST-PLANT (TR)</small><b>${pct(replaySideAgg.postPlantWins, replaySideAgg.postPlantOpps)}</b><span>${replaySideAgg.postPlantWins}/${replaySideAgg.postPlantOpps} após plantar C4</span></article>
          <article class="ds-kpi"><small>RETAKE (CT)</small><b>${pct(replaySideAgg.retakeWins, replaySideAgg.retakeOpps)}</b><span>${replaySideAgg.retakeWins}/${replaySideAgg.retakeOpps} retakes vencidos</span></article>
        </div>
      </section>` : "";

    const mapPoolBlock = mapsArr.length ? `
      <section class="lt-panel ds-section">
        <header class="ds-sec-head">
          <div><span class="ds-kicker">MAP POOL DA EQUIPE</span><h3>Desempenho por Mapa (${seriesW}V–${seriesL}D em séries)</h3></div>
        </header>
        <div class="ds-table-wrap"><div class="ds-table ds-cols-team-maps">
          <header><span>Mapa</span><span>Jogos</span><span>V–D</span><span>Win%</span><span>Rounds</span><span>Saldo</span></header>
          ${mapsArr.map((m) => {
            const diff = m.rf - m.ra;
            const wp = m.wins + m.losses ? (m.wins / (m.wins + m.losses)) * 100 : 0;
            return `
              <div class="ds-row">
                <span class="ds-map-cell">${helpers.mapIconImg(m.raw)}<b>${esc(m.label)}</b></span>
                <span>${m.played}</span>
                <span>${m.wins}–${m.losses}</span>
                <strong class="${wp >= 55 ? "positive" : wp < 45 ? "negative" : ""}">${wp.toFixed(0)}%</strong>
                <span>${m.rf}–${m.ra}</span>
                <strong class="${diff > 0 ? "positive" : diff < 0 ? "negative" : ""}">${diff > 0 ? "+" : ""}${diff}</strong>
              </div>`;
          }).join("")}
        </div></div>
      </section>` : "";

    const h2hBlock = h2hArr.length ? `
      <section class="lt-panel ds-section">
        <header class="ds-sec-head">
          <div><span class="ds-kicker">HISTÓRICO DE CONFRONTOS</span><h3>Head-to-Head contra Adversários</h3></div>
        </header>
        <div class="ds-h2h-chips">
          ${h2hArr.map((r) => `
            <a class="ds-h2h-chip ${r.wins > r.losses ? "is-good" : r.wins < r.losses ? "is-bad" : ""}" href="#time/${encodeURIComponent(r.opp)}">
              <span>${esc(r.opp)}</span>
              <b>${r.wins}V–${r.losses}D</b>
            </a>`).join("")}
        </div>
      </section>` : "";

    const rosterRows = (roster || []).map((pName) => {
      const deep = bundle?.careerPlayers?.[pName] || null;
      const cl = sumClutches(deep?.clutches);
      return { name: pName, deep, cl };
    }).filter((x) => x.deep);

    const rosterDeepBlock = rosterRows.length ? `
      <section class="lt-panel ds-section">
        <header class="ds-sec-head">
          <div><span class="ds-kicker">FUNÇÕES DO ELENCO (CARREIRA EM DEMOS)</span><h3>Trades, Clutches &amp; Baiters do Time</h3></div>
        </header>
        <div class="ds-table-wrap"><div class="ds-table ds-cols-sides">
          <header><span>Jogador</span><span>Openings</span><span>Trades</span><span>Baits</span><span>Clutches</span><span>WPA</span></header>
          ${rosterRows.map(({ name, deep, cl }) => `
            <div class="ds-row">
              <a class="ds-player-cell" href="#jogador/${encodeURIComponent(name)}/deep"><b>${esc(name)}</b><small>${deep.mapsPlayed} mapas</small></a>
              <span>${deep.openingKills}–${deep.openingDeaths}</span>
              <span class="positive">${deep.tradeKills}/${deep.tradeOpps} (${pct(deep.tradeKills, deep.tradeOpps)})</span>
              <span class="negative">${deep.missedTrades}</span>
              <span>${cl.won}/${cl.att}</span>
              <strong class="${deep.wpa >= 0 ? "positive" : "negative"}">${deep.wpa >= 0 ? "+" : ""}${deep.wpa.toFixed(0)}%</strong>
            </div>`).join("")}
        </div></div>
      </section>` : "";

    container.innerHTML = (tacticsBlock || mapPoolBlock || h2hBlock || rosterDeepBlock)
      ? `<div class="ds-stack">${tacticsBlock}${mapPoolBlock}${h2hBlock}${rosterDeepBlock}</div>`
      : `<div class="empty compact"><b>Sem partidas processadas para ${esc(team)} ainda</b>As estatísticas táticas aparecem aqui assim que houver partidas ou demos cadastradas.</div>`;
  }

  // ============================================================================
  // 4. HALL DA FAMA — RANKING DE TRADES, BAITERS & CLUTCHES
  // ============================================================================
  async function mountRankingsBaitersBoard(container, { playerAvatar, latestTeamName }) {
    if (!container) return;
    container.innerHTML = `<div class="ds-loading">Carregando ranking de Trades, Baiters e Clutches…</div>`;
    const bundle = await loadBundle();
    if (!bundle?.careerPlayers) {
      container.innerHTML = `<div class="empty compact"><b>Sem demos analisadas disponíveis</b></div>`;
      return;
    }

    let sortBy = "missedTrades"; // mapsPlayed | tradeOpps | tradeKills | tradeRate | missedTrades | clutches | wpa
    let sortDir = "desc"; // desc | asc

    const getSortVal = (r, key) => {
      if (key === "mapsPlayed") return r.mapsPlayed;
      if (key === "tradeOpps") return r.tradeOpps;
      if (key === "tradeKills") return r.tradeKills;
      if (key === "tradeRate") return r.tradeRate;
      if (key === "clutches") return r.clWon;
      if (key === "wpa") return r.wpa;
      return r.missedTrades;
    };

    const renderTh = (key, label) => {
      const active = sortBy === key;
      const arrow = active ? (sortDir === "desc" ? "↓" : "↑") : "↕";
      return `<button type="button" class="ds-th-sort${active ? " is-active" : ""}" data-rk-ds-sort="${key}" aria-pressed="${active ? "true" : "false"}">${label}<i aria-hidden="true">${arrow}</i></button>`;
    };

    const render = () => {
      const rows = Object.values(bundle.careerPlayers).map((p) => {
        const cl = sumClutches(p.clutches);
        const tradeRate = p.tradeOpps ? (p.tradeKills / p.tradeOpps) * 100 : 0;
        const baitRate = p.tradeOpps ? (p.missedTrades / p.tradeOpps) * 100 : 0;
        return { ...p, clWon: cl.won, clAtt: cl.att, tradeRate, baitRate };
      });

      const mul = sortDir === "asc" ? 1 : -1;
      rows.sort((a, b) => {
        const diff = (getSortVal(a, sortBy) - getSortVal(b, sortBy)) * mul;
        if (diff !== 0) return diff;
        if (sortBy === "clutches") return ((a.clWon / Math.max(1, a.clAtt)) - (b.clWon / Math.max(1, b.clAtt))) * mul;
        return (a.tradeOpps - b.tradeOpps) * mul;
      });

      const biggestBaiter = [...rows].sort((a, b) => b.missedTrades - a.missedTrades)[0];
      const bestTrader = [...rows].filter((r) => r.tradeOpps >= 20).sort((a, b) => b.tradeRate - a.tradeRate)[0];
      const bestClutcher = [...rows].sort((a, b) => b.clWon - a.clWon || (b.clWon / Math.max(1, b.clAtt)) - (a.clWon / Math.max(1, a.clAtt)))[0];

      const helpers = { playerAvatar };

      container.innerHTML = `
        <div class="ds-spotlights three">
          ${biggestBaiter ? `<div class="ds-spotlight is-bad"><div class="ds-spot-top">${avatarCircleHtml(biggestBaiter.name, helpers, "md")}<div><span>MAIOR BAITER</span><strong>${esc(biggestBaiter.name)}</strong></div></div><p>${biggestBaiter.missedTrades} trades perdidos em ${biggestBaiter.tradeOpps} oportunidades (${biggestBaiter.baitRate.toFixed(0)}%)</p></div>` : ""}
          ${bestTrader ? `<div class="ds-spotlight is-good"><div class="ds-spot-top">${avatarCircleHtml(bestTrader.name, helpers, "md")}<div><span>MELHOR TRADER</span><strong>${esc(bestTrader.name)}</strong></div></div><p>${bestTrader.tradeKills}/${bestTrader.tradeOpps} trades (${bestTrader.tradeRate.toFixed(0)}%) · ${bestTrader.avgTradeSec}s médio</p></div>` : ""}
          ${bestClutcher ? `<div class="ds-spotlight is-gold"><div class="ds-spot-top">${avatarCircleHtml(bestClutcher.name, helpers, "md")}<div><span>CLUTCH MASTER</span><strong>${esc(bestClutcher.name)}</strong></div></div><p>${bestClutcher.clWon} clutches vencidos de ${bestClutcher.clAtt} (${pct(bestClutcher.clWon, bestClutcher.clAtt)})</p></div>` : ""}
        </div>
        <div class="rk-table-wrap"><div class="ds-table ds-cols-rk-bait">
          <header>
            <span>#</span>
            <span>Jogador</span>
            ${renderTh("mapsPlayed", "Mapas")}
            ${renderTh("tradeOpps", "Oport.")}
            ${renderTh("tradeKills", "Trades")}
            ${renderTh("tradeRate", "Taxa")}
            ${renderTh("missedTrades", "Baits")}
            ${renderTh("clutches", "Clutches")}
            ${renderTh("wpa", "WPA")}
          </header>
          ${rows.map((r, i) => `
            <div class="ds-row ${i === 0 ? "is-bait-highlight" : ""}">
              <span class="rk-pos">${String(i + 1).padStart(2, "0")}</span>
              <a class="rk-player" href="#jogador/${encodeURIComponent(r.name)}/deep"><i class="rk-avatar">${playerAvatar(r.name)}</i><div><b>${esc(r.name)}</b><small>${esc(latestTeamName(r.name))}</small></div></a>
              <span>${r.mapsPlayed}</span>
              <span>${r.tradeOpps}</span>
              <span><button type="button" class="ds-num-btn is-good" data-rk-player="${esc(r.name)}" data-rk-type="tradeKills" ${r.tradeKills ? "" : "disabled"}>${r.tradeKills}</button></span>
              <span>${r.tradeRate.toFixed(0)}%</span>
              <span><button type="button" class="ds-num-btn is-bad" data-rk-player="${esc(r.name)}" data-rk-type="missedTrades" ${r.missedTrades ? "" : "disabled"}>${r.missedTrades}</button></span>
              <span><button type="button" class="ds-num-btn is-gold" data-rk-player="${esc(r.name)}" data-rk-type="clutches" ${r.clAtt ? "" : "disabled"}>${r.clWon}/${r.clAtt}</button></span>
              <strong class="${r.wpa >= 0 ? "positive" : "negative"}">${r.wpa >= 0 ? "+" : ""}${r.wpa.toFixed(0)}%</strong>
            </div>`).join("")}
        </div></div>`;

      container.querySelectorAll("[data-rk-ds-sort]").forEach((b) => b.addEventListener("click", () => {
        const key = b.dataset.rkDsSort;
        if (sortBy === key) sortDir = sortDir === "desc" ? "asc" : "desc";
        else { sortBy = key; sortDir = "desc"; }
        render();
      }));
      container.querySelectorAll("[data-rk-player]").forEach((b) => {
        b.addEventListener("click", () => {
          const pName = b.dataset.rkPlayer;
          const mType = b.dataset.rkType;
          const moments = collectPlayerMoments(bundle, pName, mType);
          const labels = { tradeKills: `Trades feitos · ${pName}`, missedTrades: `Baits / Sem trade · ${pName}`, clutches: `Clutches 1vX · ${pName}` };
          openMomentsModal({ title: labels[mType] || pName, playerName: pName, momentType: mType, moments });
        });
      });
    };

    render();
  }

  window.HLTPCDeepStats = {
    loadBundle,
    mountPlayerDeepStats,
    mountMatchDeepStats,
    mountTeamDeepStats,
    mountRankingsBaitersBoard
  };
})();
