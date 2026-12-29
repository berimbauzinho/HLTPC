(async () => {
  "use strict";

  const data = window.HLTPC_DATA;
  if (window.HLTPC_FAVICON || window.HLTPC_LOGO) {
    document.querySelectorAll("[data-hltpc-mark]").forEach((image) => { image.src = window.HLTPC_FAVICON || window.HLTPC_LOGO; });
    const icon = document.querySelector("#siteIcon");
    if (icon) icon.href = window.HLTPC_FAVICON || window.HLTPC_LOGO;
  }
  let shared = {};
  try {
    const response = await fetch(`/api/content?_t=${Date.now()}`, { cache: "no-store" });
    if (response.ok) shared = await response.json();
  } catch (_) {}
  const historicalImport2025 = window.HLTPC_IMPORT_2025;
  if (historicalImport2025) {
    const mergeVersioned = (currentItems, importedItems, versionKey) => {
      const merged = new Map((currentItems || []).map((item) => [item.id, item]));
      (importedItems || []).forEach((imported) => {
        const current = merged.get(imported.id);
        if (!current) {
          merged.set(imported.id, imported);
        } else if (current.updated?.includes("painel") || current.resultSource === "manual" || current.manualResult) {
          merged.set(imported.id, current);
        } else {
          const currentVersion = Number(current?.[versionKey] || current?.importVersion || 0);
          if (currentVersion < Number(historicalImport2025.version || 1)) {
            merged.set(imported.id, { ...imported, ...current });
          }
        }
      });
      return [...merged.values()];
    };
    shared.players = mergeVersioned(shared.players, historicalImport2025.players, "identityImportVersion");
    shared.matches = mergeVersioned(shared.matches, historicalImport2025.matches, "importVersion");
  }
  // The shared base owns player identities; do not maintain a second identity list here.
  const identityBySteam = new Map((shared.players || []).filter(player => player.steamId).map(player => [String(player.steamId), player.name]));
  (shared.matches || []).forEach((match) => {
    const correct = (player) => {
      const name = identityBySteam.get(String(player.steamid || player.steam64Id || "").trim());
      return name ? { ...player, name } : player;
    };
    if (Array.isArray(match.statistics)) match.statistics = match.statistics.map(correct);
    (match.maps || []).forEach((map) => { if (Array.isArray(map.statistics)) map.statistics = map.statistics.map(correct); });
  });
  const baselineTeamNames = [...new Set(data.tournaments.flatMap((event) => event.entries.map((entry) => entry.team)))];
  const baselineTeamIdByName = new Map(baselineTeamNames.map((name, index) => [name, `team-${index}`]));
  const sharedTeamById = new Map((shared.teams || []).map((team) => [team.id, team]));
  const sharedTeamByExactName = new Map((shared.teams || []).map((team) => [team.name, team]));
  const normalizedTeam = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]/g, "");
  const sharedTeamIdByName = new Map();
  (shared.teams || []).forEach((team) => {
    const baseline = baselineTeamNames[Number(String(team.id || "").match(/^team-(\d+)$/)?.[1])];
    [team.name, ...(team.aliases || []), baseline].filter(Boolean).forEach((name) => sharedTeamIdByName.set(normalizedTeam(name), team.id));
  });
  const canonicalTeamName = (name, id = "") => sharedTeamById.get(id)?.name || sharedTeamByExactName.get(name)?.name || sharedTeamById.get(sharedTeamIdByName.get(normalizedTeam(name)))?.name || name;
  data.tournaments.forEach((event) => {
    event.entries = event.entries.map((entry) => {
      const teamId = entry.teamId || baselineTeamIdByName.get(entry.team) || "";
      return { ...entry, teamId, team: canonicalTeamName(entry.team, teamId) };
    });
    if (event.champion) event.champion = canonicalTeamName(event.champion, event.championId);
  });
  const playerMeta = new Map((shared.players || []).map((item) => [item.name, item]));
  const teamMeta = new Map();
  (shared.teams || []).forEach((team) => {
    if (team.name) teamMeta.set(team.name, team);
    if (team.id) teamMeta.set(team.id, team);
    (team.aliases || []).forEach((alias) => { if (alias && !teamMeta.has(alias)) teamMeta.set(alias, team); });
  });
  const tournamentMeta = new Map((shared.tournaments || []).map((item) => [item.id, item]));
  (shared.tournaments || []).forEach((event) => { if (event.name) tournamentMeta.set(event.name, event); });
  (shared.players || []).forEach((item) => { if (item.name && !data.players.includes(item.name)) data.players.push(item.name); });
  data.tournaments.forEach((event) => {
    const saved = tournamentMeta.get(event.id);
    if (!saved) return;
    if (saved.name) event.name = saved.name;
    if (saved.subtitle && Number(saved.subtitle)) event.year = Number(saved.subtitle);
    if (saved.format && saved.format !== "A definir") event.format = saved.format;
    if (saved.champion) event.champion = canonicalTeamName(saved.champion, saved.championId);
    if (saved.category) event.category = saved.category;
    if (['ongoing', 'finished', 'upcoming'].includes(saved.status)) event.status = saved.status;
    if (saved.eventStatus) event.status = saved.eventStatus;
    if (saved.banner) event.banner = saved.banner;
    if (saved.logo) event.logo = saved.logo;
    if (saved.completedAt) event.completedAt = saved.completedAt;
    if (Array.isArray(saved.entries) && saved.entries.length) {
      event.entries = saved.entries.map((entry, index) => {
        const teamId = entry.teamId || saved.teamIds?.[index] || sharedTeamIdByName.get(normalizedTeam(entry.team)) || "";
        return { ...entry, teamId, team: canonicalTeamName(entry.team, teamId), players: Array.isArray(entry.players) ? entry.players : [] };
      });
    } else if (Array.isArray(saved.teams) && saved.teams.length) {
      const historicEntries = new Map(event.entries.map((entry) => [entry.teamId || entry.team, entry]));
      event.entries = saved.teams.map((team, index) => {
        const teamId = saved.teamIds?.[index] || sharedTeamIdByName.get(normalizedTeam(team)) || "";
        const historic = historicEntries.get(teamId) || historicEntries.get(team);
        return { ...(historic || { players: [] }), teamId, team: canonicalTeamName(team, teamId) };
      });
    }
  });
  (shared.tournaments || []).filter((saved) => saved.status === "published" && !data.tournaments.some((event) => event.id === saved.id)).forEach((saved) => {
    const entries = Array.isArray(saved.entries) && saved.entries.length
      ? saved.entries.map((entry, index) => {
        const teamId = entry.teamId || saved.teamIds?.[index] || sharedTeamIdByName.get(normalizedTeam(entry.team)) || "";
        return { teamId, team: canonicalTeamName(entry.team, teamId), players: Array.isArray(entry.players) ? entry.players : [] };
      })
      : (saved.teams || []).map((team, index) => {
        const teamId = saved.teamIds?.[index] || sharedTeamIdByName.get(normalizedTeam(team)) || "";
        return { teamId, team: canonicalTeamName(team, teamId), players: [] };
      });
    data.tournaments.push({
      id: saved.id,
      name: saved.name,
      year: Number(saved.subtitle) || new Date().getFullYear(),
      completedAt: saved.completedAt || "",
      category: saved.category || "official",
      status: saved.eventStatus || "ongoing",
      champion: saved.champion ? canonicalTeamName(saved.champion, saved.championId) : null,
      format: saved.format || "Formato a definir",
      demos: "future",
      note: "Estrutura e confrontos publicados pelo painel administrativo.",
      entries
    });
  });
  if (Array.isArray(shared.matches)) data.matches = shared.matches.filter((item) => ["published", "scheduled", "live", "finished"].includes(item.status)).map((match) => ({ ...match, teamA: canonicalTeamName(match.teamA, match.teamAId), teamB: canonicalTeamName(match.teamB, match.teamBId), winner: canonicalTeamName(match.winner, match.winnerId) }));
  if (Array.isArray(shared.news)) data.news = shared.news.filter((item) => item.status === "published").map((item) => ({ id: item.id, title: item.name, summary: item.subtitle, body: item.body || item.subtitle, author: item.author || "HLTPC", date: /^\d{4}-\d{2}-\d{2}$/.test(item.date || "") ? item.date : new Date().toISOString().slice(0, 10), tournamentId: item.tournamentId || null, image: item.image || "" }));
  const isOfficialEvent = (event) => ["major", "official"].includes(event?.category);
  const isResenhaEvent = (event) => event?.category === "resenha";
  const officialEvents = data.tournaments.filter(isOfficialEvent);
  const resenhaEvents = data.tournaments.filter(isResenhaEvent);
  const playerHistory = new Map(data.players.map((player) => [player, []]));
  const teams = new Map();

  data.tournaments.forEach((event) => {
    event.entries.forEach((entry) => {
      entry.players.forEach((player) => {
        if (!playerHistory.has(player)) playerHistory.set(player, []);
        playerHistory.get(player).push({ event, team: entry.team });
      });

      if (!teams.has(entry.team)) teams.set(entry.team, []);
      teams.get(entry.team).push({ event, players: entry.players });
    });
  });
  (shared.teams || []).forEach((item) => { if (item.name && !teams.has(item.name)) teams.set(item.name, []); });

  const eventChronoValue = (event) => {
    if (!event) return 0;
    const saved = tournamentMeta.get(event.id);
    const completed = Date.parse(event.completedAt || saved?.completedAt || "");
    if (Number.isFinite(completed)) return completed;
    const year = Number(event.year || 0);
    return year ? Date.UTC(year, 5, 1) : 0;
  };
  const compareEventsNewest = (a, b) => eventChronoValue(b) - eventChronoValue(a) || Number(b.year || 0) - Number(a.year || 0) || b.id.localeCompare(a.id);
  const byNewest = (a, b) => compareEventsNewest(a.event, b.event);
  const escapeHtml = (value) => String(value).replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[character]));
  const entityInitials = (value, fallback = "HLT") => String(value || fallback).replace(/gaming|e-sports/ig, "").trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 3).toUpperCase();
  const mediaImage = (src, alt, fallback, className = "") => src ? `<img ${className ? `class="${className}"` : ""} data-media-image src="${escapeHtml(src)}" alt="${escapeHtml(alt || "")}" /><b class="media-image-fallback" hidden>${escapeHtml(fallback)}</b>` : `<b class="media-image-fallback">${escapeHtml(fallback)}</b>`;
  const playerAvatar = (player) => {
    const canon = canonicalPublicPlayer(player);
    const meta = playerMeta.get(canon) || playerMeta.get(player) || {};
    return meta.photo ? `<img src="${escapeHtml(meta.photo)}" alt="${escapeHtml(canon)}" loading="lazy" />` : `<b>${escapeHtml(canon.slice(0, 2).toUpperCase())}</b>`;
  };
  document.addEventListener("error", (event) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.matches("[data-media-image]")) return;
    image.hidden = true;
    if (image.nextElementSibling?.classList.contains("media-image-fallback")) image.nextElementSibling.hidden = false;
  }, true);
  const formatDate = (value) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T12:00:00`));
  const categoryLabel = (category) => ({ major: "Major", official: "Campeonato oficial", resenha: "Campeonato de resenha" }[category] || "Campeonato");
  const awardDetails = {
    mvp: { label: "MVP", icon: "★", className: "mvp" },
    mvp_resenha: { label: "MVP Resenha", icon: "✦", className: "mvp-resenha" },
    crowd: { label: "Craque da galera", icon: "♥", className: "crowd" },
    bagre: { label: "Troféu Bagre", icon: "♟", className: "bagre" }
  };
  const demoLabel = (demos) => ({ unavailable: "Sem demo", partial: "Demos parciais", future: "Aguardando campeonato" }[demos] || "Não informado");
  const teamBadge = (team) => {
    const meta = teamMeta.get(team) || teamMeta.get(canonicalTeamName(team)) || teamMeta.get(sharedTeamById.get(team)?.name) || {};
    const fallback = (meta.acronym || entityInitials(team)).toUpperCase();
    return mediaImage(meta.logo, `Logo de ${team}`, fallback);
  };
  const safeLeetifyUrl = (value) => {
    try { const url = new URL(String(value || "")); return url.protocol === "https:" && /(^|\.)leetify\.com$/i.test(url.hostname) ? url.href : ""; }
    catch (_) { return ""; }
  };
  const safeDriveUrl = (value) => {
    try { const url = new URL(String(value || "")); return url.protocol === "https:" && /(^|\.)drive\.google\.com$/i.test(url.hostname) ? url.href : ""; }
    catch (_) { return ""; }
  };
  const safeScoreboardImage = (value) => {
    const raw = String(value || "");
    return /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(raw) || /^\/api\/media\/[0-9a-f-]{36}$/i.test(raw) ? raw : "";
  };
  const normalizedNick = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]/g, "");
  const confirmedPlayerAliases = new Map([
    ["GJota", ["GJ"]],
    ["Downey", ["Mikasa es su kasa"]],
    ["190", ["fraquinho"]],
    ["cuavila", ["MANO CHORIS", "KMKZ | MANO CHORIS"]],
    ["Cuazzi", ["Voulin Raba", "cuallen", "cualy", "KMKZ | cuallen"]]
  ]);

  function publicPlayerNames(name) {
    const meta = playerMeta.get(name) || {};
    const aliases = [
      ...(Array.isArray(meta.aliases) ? meta.aliases : []),
      ...String(meta.alias || "").split(/[,;|]/),
      ...(confirmedPlayerAliases.get(name) || [])
    ];
    return [...new Set([name, ...aliases].map((value) => String(value || "").trim()).filter(Boolean))];
  }

  function canonicalPublicPlayer(name, steamId = "") {
    const id = String(steamId || "").trim();
    const bySteam = [...playerMeta.entries()].find(([, meta]) => id && String(meta.steamId || "").trim() === id);
    if (bySteam) return bySteam[0];
    const normalized = normalizedNick(name);
    const confirmed = [...confirmedPlayerAliases.entries()].find(([, aliases]) => aliases.some((alias) => normalizedNick(alias) === normalized))?.[0];
    if (confirmed) return confirmed;
    const found = data.players.find((player) => publicPlayerNames(player).some((value) => normalizedNick(value) === normalized));
    return found || String(name || "Desconhecido");
  }

  function leetifyId(value) {
    return String(value || "").match(/match-details\/([0-9a-f-]{20,})/i)?.[1] || "";
  }

  function leetifyTeamMap(match, players, event) {
    const roster = (team, teamId) => {
      const entry = event?.entries.find((candidate) => teamId && candidate.teamId === teamId) || event?.entries.find((candidate) => normalizedTeam(candidate.team) === normalizedTeam(team));
      const names = new Set();
      const steamIds = new Set();
      (entry?.players || []).forEach((player) => {
        publicPlayerNames(player).forEach((alias) => names.add(normalizedNick(alias)));
        const steamId = String(playerMeta.get(player)?.steamId || "").trim();
        if (steamId) steamIds.add(steamId);
      });
      return { names, steamIds };
    };
    const rosterA = roster(match.teamA, match.teamAId);
    const rosterB = roster(match.teamB, match.teamBId);
    const numbers = [...new Set(players.map((player) => Number(player.initialTeamNumber)).filter(Boolean))];
    if (numbers.length !== 2) throw new Error("O Leetify não retornou exatamente dois times");
    const identityScore = (player, target) => {
      const steamId = String(player.steam64Id || "").trim();
      if (steamId && target.steamIds.has(steamId)) return 100;
      return target.names.has(normalizedNick(canonicalPublicPlayer(player.name, steamId))) ? 5 : 0;
    };
    const groupScore = (number, target) => players.filter((player) => Number(player.initialTeamNumber) === number).reduce((total, player) => total + identityScore(player, target), 0);
    const [first, second] = numbers;
    const forward = groupScore(first, rosterA) + groupScore(second, rosterB);
    const reverse = groupScore(first, rosterB) + groupScore(second, rosterA);
    if (!forward && !reverse) throw new Error("Não foi possível relacionar os jogadores do Leetify às escalações do campeonato. Cadastre os SteamID64 no painel.");
    if (forward === reverse) throw new Error("A identificação dos times ficou ambígua. Confira os SteamID64 das escalações.");
    const numberA = forward > reverse ? first : second;
    return { numberA, numberB: forward > reverse ? second : first, confidence: Math.abs(forward - reverse), matchedBySteamId: players.filter((player) => {
      const steamId = String(player.steam64Id || "").trim();
      return steamId && (rosterA.steamIds.has(steamId) || rosterB.steamIds.has(steamId));
    }).length };
  }

  function normalizeLeetifyMatch(match, payload) {
    const event = data.tournaments.find((item) => item.id === match.tournamentId);
    const players = Array.isArray(payload.playerStats) ? payload.playerStats : [];
    const { numberA, numberB, confidence, matchedBySteamId } = leetifyTeamMap(match, players, event);
    const teamRounds = (number) => {
      const player = players.find((item) => Number(item.initialTeamNumber) === number);
      return player ? Number(player.ctRoundsWon || 0) + Number(player.tRoundsWon || 0) : 0;
    };
    const scoreA = teamRounds(numberA);
    const scoreB = teamRounds(numberB);
    const rounds = scoreA + scoreB;
    const statistics = players.map((player) => {
      const kills = Number(player.totalKills || 0);
      const deaths = Number(player.totalDeaths || 0);
      const teamNumber = Number(player.initialTeamNumber);
      return {
        steamid: String(player.steam64Id || ""),
        name: canonicalPublicPlayer(player.name, player.steam64Id),
        demoName: String(player.name || ""),
        teamNumber,
        team: teamNumber === numberA ? match.teamA : teamNumber === numberB ? match.teamB : "",
        kills,
        deaths,
        assists: Number(player.totalAssists || 0),
        adr: Number(Number(player.dpr || (rounds ? player.totalDamage / rounds : 0)).toFixed(1)),
        kast: Number((Number(player.kast || 0) * 100).toFixed(1)),
        rating: Number(Number(player.hltvRating || 0).toFixed(2)),
        leetifyRating: Number(Number(player.leetifyRating || 0).toFixed(4)),
        headshots: Math.round(kills * Number(player.hsp || 0)),
        hsPercent: Number((Number(player.hsp || 0) * 100).toFixed(1))
      };
    }).sort((a, b) => b.rating - a.rating || b.kills - a.kills);
    return {
      ...match,
      score: match.resultSource === "manual" && match.score ? match.score : scoreA || scoreB ? `${scoreA} - ${scoreB}` : "",
      winner: match.resultSource === "manual" && match.winner ? match.winner : scoreA > scoreB ? match.teamA : scoreB > scoreA ? match.teamB : "",
      statistics,
      statisticsSource: "leetify",
      leetifyInfo: { ...(match.leetifyInfo || {}), matchId: payload.id, finishedAt: payload.finishedAt, mapName: payload.mapName, rounds, scoreA, scoreB, status: payload.status, teamMapping: { numberA, numberB, confidence, matchedBySteamId } }
    };
  }

  async function fetchLeetifyMatch(match) {
    const matchId = leetifyId(match.leetifyUrl);
    if (!matchId) return match;
    const response = await fetch(`https://api.cs-prod.leetify.com/api/games/${encodeURIComponent(matchId)}`);
    if (!response.ok) throw new Error(`Leetify respondeu ${response.status}`);
    return normalizeLeetifyMatch(match, await response.json());
  }

  const HLTPC_ANNUAL_AWARDS_META = [
    { key: "player", label: "Player of the Year", short: "Melhor Jogador", kind: "player", tier: "hero", trophy: "./assets/awards/player-of-the-year.png", desc: "O jogador mais dominante e decisivo da temporada no HLTPC." },
    { key: "team", label: "Team of the Year", short: "Melhor Time", kind: "team", tier: "hero", trophy: "./assets/awards/team-of-the-year.png", desc: "A equipe que ditou o ritmo e conquistou os maiores resultados do ano." },
    { key: "igl", label: "IGL of the Year", short: "Melhor Capitão", kind: "player", tier: "role", trophy: "./assets/awards/igl-of-the-year.png", desc: "Leitura tática, liderança de rodada e comando dentro do servidor." },
    { key: "opener", label: "Opener of the Year", short: "Melhor Entry", kind: "player", tier: "role", trophy: "./assets/awards/opener-of-the-year.png", desc: "Abertura de bombsite e impacto nos primeiros duelos do round." },
    { key: "awper", label: "AWPer of the Year", short: "Melhor AWPer", kind: "player", tier: "role", trophy: "./assets/awards/awper-of-the-year.png", desc: "Precisão de longa distância, domínio de ângulos e impacto com a AWP." },
    { key: "support", label: "Support of the Year", short: "Melhor Suporte", kind: "player", tier: "role", trophy: "./assets/awards/support-of-the-year.png", desc: "Utilitárias, flash assists, trades e sacrifício tático pelo coletivo." },
    { key: "closer", label: "Closer of the Year", short: "Melhor Closer", kind: "player", tier: "role", trophy: "./assets/awards/closer-of-the-year.png", desc: "Sangue frio no late-round, clutches e fechamento de mapas decisivos." },
    { key: "highlight", label: "Highlight of the Year", short: "Lance do Ano", kind: "highlight", tier: "highlight", trophy: "./assets/awards/highlight-of-the-year.png", desc: "A jogada mais marcante e inesquecível registrada na temporada." }
  ];

  const HLTPC_ANNUAL_AWARDS = {
    2026: {
      player: { name: "LnW" },
      team: { name: "RED PILL Gaming" },
      igl: { name: "190" },
      opener: { name: "cerex" },
      awper: { name: "190" },
      support: { name: "fancy" },
      closer: { name: "LnW" },
      highlight: {
        name: "PIRUVATO",
        detail: "ACE (Dust II R2)",
        eventName: "PGL Major Abadia 2026 · Final MD3",
        teamA: "BOCA DE FUMO Gaming",
        teamB: "RED PILL Gaming",
        matchId: "pgl-abadia-2026-final",
        replayId: "pgl-2026-final-m2-dust2",
        roundNumber: 2
      }
    },
    2025: {
      player: { name: "190" },
      team: { name: "PROCEDER Gaming" },
      igl: { name: "hhh" },
      opener: { name: "LnW" },
      awper: { name: "PIRUVATO" },
      support: { name: "fancy" },
      closer: { name: "lanches" },
      highlight: {
        name: "ice greg",
        detail: "ACE (Mirage R12)",
        eventName: "ESL Major Gramadão 2025 · Final MD3",
        teamA: "TWICE E-sports",
        teamB: "PROCEDER Gaming",
        matchId: "esl-gramadao-2025-final",
        replayId: "esl-2025-final-m1-mirage",
        roundNumber: 12
      }
    },
    2024: {
      player: { name: "lanches" },
      team: { name: "TAMPRIMES Club" },
      igl: { name: "Cuazzi", note: "Biaze" },
      opener: { name: "Cuazzi", note: "Biaze" },
      awper: { name: "Downey" },
      support: { name: "fancy" },
      closer: { name: "lanches" },
      highlight: null
    }
  };

  const HLTPC_ANNUAL_TOP10 = {
    2026: [
      { rank: 1, name: "LnW", team: "RED PILL Gaming", tag: "Campeão Major · 1.47 RTG · 85.2% KAST" },
      { rank: 2, name: "lanches", team: "BOCA DE FUMO Gaming", tag: "★ MVP FISSURE · Vice Major · 1.40 RTG" },
      { rank: 3, name: "PIRUVATO", team: "RED PILL Gaming", tag: "Campeão + ★ MVP Major · 2.18 na Final" },
      { rank: 4, name: "cerex", team: "Deftones", tag: "Campeão FISSURE · Opener do Ano · 1.27 RTG" },
      { rank: 5, name: "Técnico Enamorada", team: "Garagem Esports", tag: "Campeão FISSURE · 1.43 RTG · 82.0% KAST" },
      { rank: 6, name: "hhh", team: "BOCA DE FUMO Gaming", tag: "Vice PGL Major · 1.18 RTG · 1.24 K/D" },
      { rank: 7, name: "190", team: "RED PILL Gaming", tag: "Campeão Major · IGL & AWPer do Ano · 1.23 Final" },
      { rank: 8, name: "Martin", team: "Garagem Esports", tag: "Campeão FISSURE · 1.24 RTG · 2.02 na Nuke" },
      { rank: 9, name: "Cuazzi", note: "Biaze", team: "Deftones", tag: "Vice FISSURE · 3º Major · 1.10 RTG" },
      { rank: 10, name: "fancy", team: "RED PILL Gaming", tag: "Campeão Major · Support do Ano · 1.20 PO" }
    ],
    2025: [
      { rank: 1, name: "190", team: "PROCEDER Gaming", tag: "Único bicampeão de 2025 · BLAST + ESL Major" },
      { rank: 2, name: "LnW", team: "TWICE E-sports", tag: "Campeão + ★ MVP BLAST · Vice Major · 1.50 RTG" },
      { rank: 3, name: "cerex", team: "TWICE E-sports", tag: "★ MVP ESL Major · Vice BLAST · 1.66 RTG" },
      { rank: 4, name: "lanches", team: "PROCEDER Gaming", tag: "Campeão ESL Major · Closer do Ano · 1.43 Final" },
      { rank: 5, name: "hhh", team: "PROCEDER Gaming", tag: "Campeão ESL Major · IGL do Ano · 1.10 RTG" },
      { rank: 6, name: "ice greg", team: "PROCEDER Gaming", tag: "Campeão ESL Major · 1.28 Final · ACE Mirage" },
      { rank: 7, name: "fancy", team: "TWICE E-sports", tag: "Vice ESL Major · Support do Ano · 1.12 RTG" },
      { rank: 8, name: "PIRUVATO", team: "TWICE E-sports", tag: "Vice ESL Major · AWPer do Ano · 1.03 RTG" },
      { rank: 9, name: "GJota", team: "KAMIKUAZI", tag: "Campeão BLAST · 3º ESL Major · 85.1 ADR" },
      { rank: 10, name: "ROMAOCrazy", team: "TWICE E-sports", tag: "Campeão BLAST · Vice ESL Major" }
    ],
    2024: [
      { rank: 1, name: "lanches", team: "TAMPRIMES", tag: "Campeão + ★ MVP IEM Major · Closer do Ano" },
      { rank: 2, name: "Cuazzi", note: "Biaze", team: "TAMPRIMES", tag: "Campeão IEM Major · IGL & Opener do Ano" },
      { rank: 3, name: "hhh", team: "FROM SOFTWARE Gaming", tag: "Vice IEM Major Gramadão" },
      { rank: 4, name: "cerex", team: "FROM SOFTWARE Gaming", tag: "Vice IEM Major Gramadão" },
      { rank: 5, name: "fancy", team: "TAMPRIMES", tag: "Campeão IEM Major · Support do Ano" },
      { rank: 6, name: "Downey", team: "TAMPRIMES", tag: "Campeão IEM Major · AWPer do Ano" },
      { rank: 7, name: "PRIMO", team: "TAMPRIMES", tag: "Campeão IEM Major Gramadão" },
      { rank: 8, name: "ROMAOCrazy", team: "FROM SOFTWARE Gaming", tag: "Vice IEM Major Gramadão" },
      { rank: 9, name: "Cobix", team: "FROM SOFTWARE Gaming", tag: "Vice IEM Major Gramadão" },
      { rank: 10, name: "Oblivion", team: "FROM SOFTWARE Gaming", tag: "Vice IEM Major Gramadão" }
    ]
  };

  function teamForPlayerInYear(player, year, fallback = "") {
    const canon = canonicalPublicPlayer(player);
    const yearNum = Number(year);
    const entries = (playerHistory.get(canon) || playerHistory.get(player) || [])
      .filter((item) => Number(item.event?.year) === yearNum && item.team);
    if (entries.length) {
      const catWeight = (cat) => cat === "major" ? 3 : cat === "official" ? 2 : 1;
      entries.sort((a, b) => catWeight(b.event?.category) - catWeight(a.event?.category) || compareEventsNewest(a.event, b.event));
      return entries[0].team;
    }
    return fallback ? canonicalTeamName(fallback) : "";
  }

  function annualTop10ForPlayer(player) {
    const out = [];
    const target = normalizedNick(player);
    Object.keys(HLTPC_ANNUAL_TOP10).map(Number).sort((a, b) => b - a).forEach((year) => {
      const hit = (HLTPC_ANNUAL_TOP10[year] || []).find((entry) => normalizedNick(entry.name) === target);
      if (hit) out.push({ year, ...hit, team: teamForPlayerInYear(hit.name, year, hit.team) || hit.team });
    });
    return out;
  }

  function annualAwardsForPlayer(player) {
    const out = [];
    const target = normalizedNick(player);
    Object.keys(HLTPC_ANNUAL_AWARDS).map(Number).sort((a, b) => b - a).forEach((year) => {
      const yearMap = HLTPC_ANNUAL_AWARDS[year];
      HLTPC_ANNUAL_AWARDS_META.forEach((meta) => {
        if (meta.kind === "team") return;
        const entry = yearMap?.[meta.key];
        if (!entry?.name) return;
        if (normalizedNick(entry.name) === target) {
          out.push({ year, meta, entry });
        }
      });
    });
    return out;
  }

  function annualAwardsForTeam(team) {
    const out = [];
    const target = normalizedTeam(team);
    const meta = HLTPC_ANNUAL_AWARDS_META.find((m) => m.key === "team");
    Object.keys(HLTPC_ANNUAL_AWARDS).map(Number).sort((a, b) => b - a).forEach((year) => {
      const entry = HLTPC_ANNUAL_AWARDS[year]?.team;
      if (entry?.name && normalizedTeam(canonicalTeamName(entry.name)) === target) {
        out.push({ year, meta, entry });
      }
    });
    return out;
  }

  function titleCount(player, category) {
    return data.tournaments.filter((event) => event.category === category && event.champion && event.entries.some((entry) => entry.team === event.champion && entry.players.includes(player))).length;
  }

  function officialTitleCount(player) {
    return officialEvents.filter((event) => event.champion && event.entries.some((entry) => entry.team === event.champion && entry.players.includes(player))).length;
  }

  function resenhaTitleCount(player) {
    return resenhaEvents.filter((event) => event.champion && event.entries.some((entry) => entry.team === event.champion && entry.players.includes(player))).length;
  }

  function playerAwardsList(player) {
    const meta = playerMeta.get(player) || {};
    return (Array.isArray(meta.awards) ? meta.awards : [])
      .map((award) => {
        const event = data.tournaments.find((candidate) => candidate.id === award.tournamentId);
        if (!event) return null;
        const normalizedType = award.type === "mvp" && isResenhaEvent(event) ? "mvp_resenha" : award.type;
        return { award: { ...award, type: normalizedType }, event, details: awardDetails[normalizedType] || awardDetails.mvp };
      })
      .filter(Boolean)
      .sort((a, b) => compareEventsNewest(a.event, b.event));
  }

  function officialMvpCount(player) {
    return playerAwardsList(player).filter(({ award }) => award.type === "mvp").length;
  }

  function resenhaMvpCount(player) {
    return playerAwardsList(player).filter(({ award }) => award.type === "mvp_resenha").length;
  }

  function renderHero() {
    const items = [...data.news].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    const target = document.querySelector("#hero");
    if (!items.length) {
      target.innerHTML = `<article class="featured-news"><div class="featured-copy"><span class="eyebrow">HLTPC</span><h1>O nosso jogo.<br>A nossa história.</h1><p>Campeonatos, equipes e os jogadores que fazem tudo acontecer.</p><a class="primary-link" href="#campeonatos">Explorar campeonatos →</a></div></article>`;
      return;
    }
    let selected = 0;
    const draw = (direction = 0) => {
      const item = items[selected];
      const url = `#noticia/${encodeURIComponent(item.id)}`;
      target.innerHTML = `<section class="featured-news-section" aria-label="Notícias em destaque"><header class="featured-heading"><div><span class="eyebrow">DA COMUNIDADE</span><h2>Notícias em destaque</h2></div><a href="#noticias">Todas as notícias →</a></header><article class="featured-news ${item.image ? "with-image" : ""} ${direction ? `story-enter story-enter-${direction > 0 ? "next" : "previous"}` : ""}"><div class="featured-copy"><span class="featured-meta">${formatDate(item.date)} · ${escapeHtml(item.author)}</span><h1><a href="${url}">${escapeHtml(item.title)}</a></h1><p>${escapeHtml(item.summary)}</p><a class="primary-link" href="${url}">Ler notícia →</a></div>${item.image ? `<a class="featured-image" href="${url}" aria-label="Ler ${escapeHtml(item.title)}"><img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" /></a>` : ""}</article>${items.length > 1 ? `<nav class="featured-controls" aria-label="Escolher notícia em destaque"><button type="button" data-featured-step="-1" aria-label="Notícia anterior">←</button><div class="featured-dots">${items.map((news, index) => `<button type="button" data-featured-index="${index}" class="${selected === index ? "active" : ""}" aria-pressed="${selected === index}" aria-label="Mostrar ${escapeHtml(news.title)}"><span></span></button>`).join("")}</div><span class="featured-count" aria-live="polite">${selected + 1} / ${items.length}</span><button type="button" data-featured-step="1" aria-label="Próxima notícia">→</button></nav>` : ""}</section>`;
      target.querySelectorAll("[data-featured-index]").forEach(button => button.addEventListener("click", () => {
        const nextIndex = Number(button.dataset.featuredIndex);
        const direction = nextIndex > selected ? 1 : nextIndex < selected ? -1 : 0;
        selected = nextIndex; draw(direction);
        target.querySelector(`[data-featured-index="${selected}"]`)?.focus({ preventScroll: true });
      }));
      target.querySelectorAll("[data-featured-step]").forEach(button => button.addEventListener("click", () => {
        const step = button.dataset.featuredStep;
        selected = (selected + Number(step) + items.length) % items.length; draw(Number(step));
        target.querySelector(`[data-featured-step="${step}"]`)?.focus({ preventScroll: true });
      }));
    };
    draw();
  }

  function orderedEventMatches(event) {
    const structural = data.matches.filter((match) => match.tournamentId === event.id && !match.legacyFormat && Number.isFinite(Number(match.order)) && ["group", "semifinal", "final"].includes(match.round));
    return structural.sort((a, b) => Number(a.order) - Number(b.order));
  }

  function nextMatchForEvent(event) {
    return orderedEventMatches(event).find((match) => !match.score && match.teamA && match.teamB && ["published", "scheduled", "live"].includes(match.status));
  }

  function nextSiteMatch() {
    return data.tournaments.filter((event) => ["ongoing", "upcoming"].includes(event.status)).sort((a, b) => b.year - a.year).map(nextMatchForEvent).find(Boolean) || null;
  }

  function matchTimestamp(match) {
    const mapTimestamps = (match?.maps || []).flatMap((map) => [map?.leetifyInfo?.finishedAt, map?.demoInfo?.playedAt]).map((value) => Date.parse(value || "")).filter(Number.isFinite);
    if (mapTimestamps.length) return Math.max(...mapTimestamps);
    const value = match?.leetifyInfo?.finishedAt || match?.demoInfo?.playedAt || match?.date || "";
    const timestamp = Date.parse(value);
    if (Number.isFinite(timestamp)) return timestamp;
    const brazilianDate = String(match?.subtitle || "").match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (brazilianDate) return Date.UTC(Number(brazilianDate[3]), Number(brazilianDate[2]) - 1, Number(brazilianDate[1])) + Number(match?.order || 0);
    return Number(match?.order || 0);
  }

  function latestMatchForEvent(event) {
    return orderedEventMatches(event).filter((match) => match.score).sort((a, b) => matchTimestamp(b) - matchTimestamp(a))[0] || null;
  }

  function renderTicker() {
    const current = data.tournaments.find((event) => event.status === "ongoing") || data.tournaments.find((event) => event.status === "upcoming");
    const next = current && nextMatchForEvent(current);
    document.querySelector("#tickerText").textContent = current
      ? next ? `${current.name} ${current.year}: próxima partida — ${next.teamA} × ${next.teamB}` : `${current.name} ${current.year}: aguardando definição da próxima fase`
      : (() => { const latest = [...data.tournaments].filter(event => event.champion).sort(compareEventsNewest)[0]; return latest ? `${latest.name} ${latest.year} · ${latest.champion} campeão` : "A história do TAMPICOUNTERS, partida por partida"; })();
  }

  function newsMarkup(items) {
    return items.map((item) => `
      <a class="news-item" href="#noticia/${encodeURIComponent(item.id)}">
        <span class="news-thumb" aria-hidden="true">${item.image ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy" />` : "HLTPC"}</span>
        <div class="news-copy"><time class="news-date">${formatDate(item.date)}</time><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.summary)}</p><small class="news-author">por ${escapeHtml(item.author)}</small></div>
        <span class="news-arrow" aria-hidden="true">→</span>
      </a>`).join("");
  }

  function renderNews() {
    const sorted = [...data.news].sort((a, b) => b.date.localeCompare(a.date));
    const homeNews = document.querySelector("#homeNews");
    if (homeNews) homeNews.innerHTML = newsMarkup(sorted.slice(0, 3));
    document.querySelector("#news").innerHTML = newsMarkup(sorted);
  }

  let activeHomeRankingMode = "official";

  function renderRanking(mode = activeHomeRankingMode) {
    activeHomeRankingMode = ["official", "majors", "all", "resenha", "mvps"].includes(mode) ? mode : "official";
    mode = activeHomeRankingMode;
    const tabsHost = document.querySelector("#homeRankingTabs");
    const target = document.querySelector("#titleRanking");
    if (!target) return;
    const modes = [
      ["official", "Oficiais"],
      ["majors", "Majors"],
      ["all", "Todos"],
      ["resenha", "Resenha"],
      ["mvps", "MVPs"]
    ];
    if (tabsHost) {
      tabsHost.innerHTML = modes.map(([key, label]) => `<button type="button" role="tab" aria-selected="${mode === key}" class="home-rank-pill ${mode === key ? "active" : ""}" data-home-rank="${key}">${label}</button>`).join("");
      tabsHost.querySelectorAll("[data-home-rank]").forEach((btn) => btn.addEventListener("click", () => renderRanking(btn.dataset.homeRank)));
    }

    let rows = [];
    if (mode === "all") {
      rows = data.players
        .map((player) => {
          const official = officialTitleCount(player);
          const res = resenhaTitleCount(player);
          const total = official + res;
          const majors = titleCount(player, "major");
          const sub = official && res
            ? `${official} ${official === 1 ? "oficial" : "oficiais"} + ${res} resenha`
            : official
              ? `${official} ${official === 1 ? "oficial" : "oficiais"}${majors ? ` · ${majors} Major${majors === 1 ? "" : "s"}` : ""}`
              : res
                ? `${res} resenha`
                : "Sem títulos ainda";
          return { player, primary: total, secondary: official, tertiary: majors, sub, value: `${total} título${total === 1 ? "" : "s"}`, tone: majors ? "gold" : res ? "resenha" : "" };
        })
        .sort((a, b) => b.primary - a.primary || b.secondary - a.secondary || b.tertiary - a.tertiary || a.player.localeCompare(b.player, "pt-BR"))
        .slice(0, 8);
    } else if (mode === "official") {
      rows = data.players
        .map((player) => {
          const official = officialTitleCount(player);
          const majors = titleCount(player, "major");
          return { player, primary: official, secondary: majors, sub: `${majors} Major${majors === 1 ? "" : "s"}`, value: `${official} título${official === 1 ? "" : "s"}`, tone: majors ? "gold" : "" };
        })
        .sort((a, b) => b.primary - a.primary || b.secondary - a.secondary || a.player.localeCompare(b.player, "pt-BR"))
        .slice(0, 8);
    } else if (mode === "majors") {
      rows = data.players
        .map((player) => {
          const majors = titleCount(player, "major");
          const official = officialTitleCount(player);
          return { player, primary: majors, secondary: official, sub: `${official} ${official === 1 ? "oficial" : "oficiais"}`, value: `${majors} Major${majors === 1 ? "" : "s"}`, tone: "gold" };
        })
        .filter((r) => r.primary > 0)
        .sort((a, b) => b.primary - a.primary || b.secondary - a.secondary || a.player.localeCompare(b.player, "pt-BR"))
        .slice(0, 8);
    } else if (mode === "resenha") {
      rows = data.players
        .map((player) => {
          const res = resenhaTitleCount(player);
          const mvpRes = resenhaMvpCount(player);
          return { player, primary: res, secondary: mvpRes, sub: mvpRes ? `${mvpRes}× MVP Resenha` : "Campeonato Resenha", value: `${res} resenha`, tone: "resenha" };
        })
        .filter((r) => r.primary > 0 || r.secondary > 0)
        .sort((a, b) => b.primary - a.primary || b.secondary - a.secondary || a.player.localeCompare(b.player, "pt-BR"))
        .slice(0, 8);
    } else {
      rows = data.players
        .map((player) => {
          const offMvp = officialMvpCount(player);
          const resMvp = resenhaMvpCount(player);
          return { player, primary: offMvp, secondary: resMvp, sub: resMvp ? `+ ${resMvp} MVP Resenha` : "MVP Oficial HLTPC", value: `${offMvp} MVP${offMvp === 1 ? "" : "s"}`, tone: "gold" };
        })
        .filter((r) => r.primary > 0 || r.secondary > 0)
        .sort((a, b) => b.primary - a.primary || b.secondary - a.secondary || a.player.localeCompare(b.player, "pt-BR"))
        .slice(0, 8);
    }

    if (!rows.length) {
      target.innerHTML = `<div class="empty compact"><b>Sem registros neste ranking ainda</b></div>`;
      return;
    }

    target.innerHTML = rows.map((row, index) => {
      const meta = playerMeta.get(row.player) || {};
      return `<a class="rank-row ${row.tone ? `tone-${row.tone}` : ""}" href="#jogador/${encodeURIComponent(row.player)}"><span>${String(index + 1).padStart(2, "0")}</span><i class="rank-avatar">${meta.photo ? `<img src="${escapeHtml(meta.photo)}" alt="${escapeHtml(row.player)}" />` : `<b>${escapeHtml(row.player.slice(0, 2).toUpperCase())}</b>`}</i><b>${escapeHtml(row.player)}<small>${escapeHtml(row.sub)}</small></b><em>${escapeHtml(row.value)}</em></a>`;
    }).join("") + `<a class="home-rank-more" href="#rankings/${encodeURIComponent(mode)}">Abrir ranking completo →</a>`;
  }

  function renderHomeUpcoming() {
    const recent = [...data.matches].filter(match => match.score && !match.legacyFormat).sort((a, b) => matchTimestamp(b) - matchTimestamp(a)).slice(0, 3);
    document.querySelector("#homeResults").innerHTML = recent.map(match => { const event = data.tournaments.find(item => item.id === match.tournamentId); return `<a class="result-row" href="#partida/${encodeURIComponent(match.id)}"><span class="result-context"><small>${escapeHtml(event?.name || "HLTPC")} ${event?.year || ""}</small><b>${escapeHtml(match.name || "Partida")}</b></span><span class="result-teams"><span class="result-team">${teamBadge(match.teamA)}<span>${escapeHtml(match.teamA)}</span></span><strong>${escapeHtml(match.score.replace(" - ", " : "))}</strong><span class="result-team">${teamBadge(match.teamB)}<span>${escapeHtml(match.teamB)}</span></span></span><span class="result-arrow" aria-hidden="true">↗</span></a>`; }).join("");
    const upcoming = nextSiteMatch();
    document.querySelector("#homeUpcoming").innerHTML = upcoming ? `<div class="event-matches home-match">${matchMarkup(upcoming)}</div>` : `<div class="empty compact"><b>Próxima partida ainda não divulgada</b>Enquanto a próxima edição não começa, explore os resultados e as histórias dos campeonatos anteriores.</div>`;
  }

  function renderTeamPowerRanking() {
    const candidates = [...officialEvents].sort((a, b) => (b.status === "ongoing") - (a.status === "ongoing") || compareEventsNewest(a, b));
    const event = candidates.find((candidate) => orderedEventMatches(candidate).some((match) => match.score)) || candidates[0];
    const target = document.querySelector("#teamPowerRanking");
    const context = document.querySelector("#teamPowerContext");
    if (!target || !event) return;
    const matches = orderedEventMatches(event).filter((match) => match.score && match.teamA && match.teamB);
    const blank = (team) => ({ team, played: 0, wins: 0, weightedPlayed: 0, weightedWins: 0, roundsFor: 0, roundsAgainst: 0, playoff: 0 });
    const rows = new Map(event.entries.map((entry) => [entry.team, blank(entry.team)]));
    const stageWeight = (round) => round === "final" ? 1.5 : round === "semifinal" ? 1.25 : 1;
    const addRounds = (rowA, rowB, first, second) => {
      rowA.roundsFor += first; rowA.roundsAgainst += second;
      rowB.roundsFor += second; rowB.roundsAgainst += first;
    };
    matches.forEach((match) => {
      if (!rows.has(match.teamA)) rows.set(match.teamA, blank(match.teamA));
      if (!rows.has(match.teamB)) rows.set(match.teamB, blank(match.teamB));
      const rowA = rows.get(match.teamA);
      const rowB = rows.get(match.teamB);
      const score = String(match.score).match(/\d+/g)?.map(Number) || [];
      if (score.length < 2 || score[0] === score[1]) return;
      const weight = stageWeight(match.round);
      rowA.played += 1; rowB.played += 1;
      rowA.weightedPlayed += weight; rowB.weightedPlayed += weight;
      const winner = score[0] > score[1] ? rowA : rowB;
      winner.wins += 1; winner.weightedWins += weight;
      if (match.round === "final") winner.playoff = Math.max(winner.playoff, 1);
      else if (match.round === "semifinal") winner.playoff = Math.max(winner.playoff, .78);
      const maps = (match.maps || []).map((map) => String(map.score || "").match(/\d+/g)?.map(Number)).filter((mapScore) => mapScore?.length >= 2);
      if (maps.length) maps.forEach(([first, second]) => addRounds(rowA, rowB, first, second));
      else if (Number(match.bestOf || 1) === 1) addRounds(rowA, rowB, score[0], score[1]);
    });
    const orderedGroup = [...rows.values()].sort((a, b) => b.wins - a.wins || (b.roundsFor - b.roundsAgainst) - (a.roundsFor - a.roundsAgainst) || b.roundsFor - a.roundsFor || a.team.localeCompare(b.team, "pt-BR"));
    orderedGroup.forEach((row, index) => { row.campaign = orderedGroup.length === 1 ? 1 : .35 + .4 * ((orderedGroup.length - 1 - index) / (orderedGroup.length - 1)); });
    const ranked = [...rows.values()].map((row) => {
      const form = row.weightedPlayed ? row.weightedWins / row.weightedPlayed : 0;
      const roundShare = row.roundsFor + row.roundsAgainst ? row.roundsFor / (row.roundsFor + row.roundsAgainst) : .5;
      const campaign = Math.max(row.campaign || 0, row.playoff || 0);
      return { ...row, raw: .55 * form + .25 * roundShare + .2 * campaign };
    }).sort((a, b) => b.raw - a.raw || (b.roundsFor - b.roundsAgainst) - (a.roundsFor - a.roundsAgainst) || a.team.localeCompare(b.team, "pt-BR"));
    const ceiling = ranked[0]?.raw || 1;
    context.textContent = `${event.name} ${event.year} · forma 55% · rounds 25% · campanha 20%`;
    target.innerHTML = ranked.map((row, index) => {
      const score = Math.round((row.raw / ceiling) * 1000);
      const balance = row.roundsFor - row.roundsAgainst;
      return `<a class="team-power-row" href="#time/${encodeURIComponent(row.team)}"><span>${String(index + 1).padStart(2, "0")}</span><i>${teamBadge(row.team)}</i><b>${escapeHtml(row.team)}<small>${row.wins}–${Math.max(0, row.played - row.wins)} · saldo ${balance > 0 ? "+" : ""}${balance}</small></b><strong>${score}<small>pontos</small></strong></a>`;
    }).join("");
  }

  function renderMatches() {
    const upcoming = data.matches.filter((match) => ["scheduled", "live"].includes(match.status));
    const finished = data.matches.filter((match) => match.status === "finished");
    document.querySelector("#upcomingMatches").innerHTML = upcoming.length ? "" : `<div class="empty"><b>Calendário ainda não divulgado</b>O PGL Major Abadia 2026 está em andamento, mas nenhum confronto oficial foi informado.</div>`;
    document.querySelector("#finishedMatches").innerHTML = finished.length ? "" : `<div class="empty"><b>Placares antigos não cadastrados</b>Os campeões e as escalações estão preservados em Campeonatos. Nenhum confronto foi deduzido a partir desses resultados.</div>`;
  }

  function tournamentMarkup(event) {
    const saved = tournamentMeta.get(event.id) || {};
    const fallback = event.name.split(/\s+/).filter(Boolean).slice(0, 3).map((part) => part[0]).join("").toUpperCase();
    return `
      <article class="tournament" data-category="${event.category}">
        <a class="tournament-link" href="#campeonato/${encodeURIComponent(event.id)}/overview">
          <span class="event-list-brand">${mediaImage(saved.logo, `Logo de ${event.name}`, fallback)}</span>
          <div class="event-main"><h3>${escapeHtml(event.name)}</h3><p>${categoryLabel(event.category)} · ${event.entries.length} times</p></div>
          <span class="event-status ${event.status}">${event.status === "upcoming" ? "EM BREVE" : event.status === "ongoing" ? "EM ANDAMENTO" : "FINALIZADO"}</span>
          <time class="event-year">${event.year}</time>
          <span class="event-enter">Ver campeonato <i>→</i></span>
        </a>
      </article>`;
  }

  function renderTournaments(filter = "all") {
    const filtered = data.tournaments.filter((event) => filter === "all" || event.category === filter).sort(compareEventsNewest);
    const host = document.querySelector("#tournaments");
    if (!filtered.length) {
      host.innerHTML = `<div class="empty lt-empty"><b>Nenhum campeonato nesta categoria ainda</b><p>Ainda não há edições cadastradas neste filtro. Volte para “Todos” para explorar o arquivo completo.</p><button type="button" class="lt-btn lt-btn-ghost" data-reset-tournament-filter>Ver todos os campeonatos</button></div>`;
      host.querySelector("[data-reset-tournament-filter]")?.addEventListener("click", () => {
        document.querySelectorAll("#tournamentFilters button").forEach((b) => b.classList.toggle("active", b.dataset.filter === "all"));
        renderTournaments("all");
      });
      return;
    }
    host.innerHTML = filtered.map(tournamentMarkup).join("");
  }

  let deepAnalyticsCache = null;
  let deepAnalyticsLoading = null;

  function preloadDeepAnalytics() {
    if (deepAnalyticsCache || deepAnalyticsLoading || !window.HLTPCDeepStats?.loadBundle) return;
    deepAnalyticsLoading = window.HLTPCDeepStats.loadBundle().then((bundle) => {
      deepAnalyticsCache = bundle || null;
      renderPlayers(activePlayerQuery);
      renderTeams();
      const playerMatch = location.hash.match(/^#jogador\/([^/]+)/);
      if (playerMatch) navigate();
      return deepAnalyticsCache;
    });
  }

  function getResolvedPlayerRoles(player, careerSummary = null) {
    if (!window.HLTPCRoles?.resolvePlayerRoles) return null;
    const meta = playerMeta.get(player) || {};
    const deep = deepAnalyticsCache?.careerPlayers?.[player] || null;
    const summary = careerSummary || playerCareerStatistics(player)?.summary || {};
    return window.HLTPCRoles.resolvePlayerRoles(player, meta, summary, deep);
  }

  let activePlayerLetter = "ALL";
  let activePlayerQuery = "";
  const playerFilters = {
    roles: new Set(),
    includeSecondary: false,
    officialTitle: false,
    majorTitle: false,
    hasDemo: false,
    teams: new Set()
  };

  function playerInitialBucket(name) {
    const first = String(name || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").charAt(0).toUpperCase();
    if (/^[A-Z]$/.test(first)) return first;
    if (/^[0-9]$/.test(first)) return "123";
    return "#";
  }

  function countActivePlayerFilters() {
    let n = playerFilters.roles.size + playerFilters.teams.size;
    if (playerFilters.officialTitle) n += 1;
    if (playerFilters.majorTitle) n += 1;
    if (playerFilters.hasDemo) n += 1;
    if (activePlayerLetter !== "ALL") n += 1;
    return n;
  }

  function resetAllPlayerFilters() {
    activePlayerLetter = "ALL";
    activePlayerQuery = "";
    playerFilters.roles.clear();
    playerFilters.includeSecondary = false;
    playerFilters.officialTitle = false;
    playerFilters.majorTitle = false;
    playerFilters.hasDemo = false;
    playerFilters.teams.clear();
    const input = document.querySelector("#playerSearch");
    if (input) input.value = "";
    renderPlayerFilterPanel();
    renderPlayers("");
  }

  function renderPlayerFilterPanel() {
    const panel = document.querySelector("#playerFilterPanel");
    if (!panel) return;
    const roleOptions = window.HLTPCRoles?.PRIMARY_ROLE_OPTIONS || ["AWPer", "Rifler", "Suporte", "IGL"];
    const rIco = (r) => (window.HLTPCRoles?.roleIcon ? window.HLTPCRoles.roleIcon(r, "is-xs") : "");
    const allTeams = [...new Set(data.players.map((p) => ([...(playerHistory.get(p) || [])].sort(byNewest)[0]?.team || "")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const availableLetters = new Set(data.players.map(playerInitialBucket));
    const letters = ["ALL", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""), "123"];

    panel.innerHTML = `
      <div class="dir-filter-grid">
        <div class="dir-filter-group">
          <h4>FUNÇÃO PRIMÁRIA</h4>
          <div class="dir-check-list">
            ${roleOptions.map((r) => `
              <label class="dir-check">
                <input type="checkbox" data-pf-role="${escapeHtml(r)}" ${playerFilters.roles.has(r) ? "checked" : ""} />
                <span>${rIco(r)}${escapeHtml(r)}</span>
              </label>`).join("")}
          </div>
          <label class="dir-check is-sub">
            <input type="checkbox" data-pf-flag="includeSecondary" ${playerFilters.includeSecondary ? "checked" : ""} />
            <span>Incluir funções secundárias</span>
          </label>
        </div>
        <div class="dir-filter-group">
          <h4>STATUS &amp; CONQUISTAS</h4>
          <div class="dir-check-list is-col">
            <label class="dir-check"><input type="checkbox" data-pf-flag="officialTitle" ${playerFilters.officialTitle ? "checked" : ""} /><span>Com título oficial</span></label>
            <label class="dir-check"><input type="checkbox" data-pf-flag="majorTitle" ${playerFilters.majorTitle ? "checked" : ""} /><span>Campeão de Major</span></label>
            <label class="dir-check"><input type="checkbox" data-pf-flag="hasDemo" ${playerFilters.hasDemo ? "checked" : ""} /><span>Com demo analisada</span></label>
          </div>
        </div>
        <div class="dir-filter-group">
          <h4>ÚLTIMO TIME</h4>
          <div class="dir-check-list is-scroll">
            ${allTeams.map((t) => `
              <label class="dir-check">
                <input type="checkbox" data-pf-team="${escapeHtml(t)}" ${playerFilters.teams.has(t) ? "checked" : ""} />
                <span>${escapeHtml(t)}</span>
              </label>`).join("")}
          </div>
        </div>
      </div>
      <div class="dir-filter-alpha">
        <span class="dir-alpha-label">INICIAL</span>
        <div class="dir-alpha-row">
          ${letters.map((key) => {
            const label = key === "ALL" ? "Todas" : key;
            const hasItems = key === "ALL" || availableLetters.has(key);
            return `<button type="button" class="alpha-btn ${activePlayerLetter === key ? "active" : ""} ${hasItems ? "has-items" : "empty-letter"}" data-alpha="${key}" ${hasItems ? "" : "disabled"}>${label}</button>`;
          }).join("")}
        </div>
      </div>
      <div class="dir-filter-foot">
        <button type="button" class="dir-clear-btn" data-pf-clear>Limpar filtros</button>
      </div>`;

    panel.querySelectorAll("[data-pf-role]").forEach((el) => {
      el.addEventListener("change", () => {
        if (el.checked) playerFilters.roles.add(el.dataset.pfRole);
        else playerFilters.roles.delete(el.dataset.pfRole);
        renderPlayers(activePlayerQuery);
      });
    });
    panel.querySelectorAll("[data-pf-flag]").forEach((el) => {
      el.addEventListener("change", () => {
        playerFilters[el.dataset.pfFlag] = el.checked;
        renderPlayers(activePlayerQuery);
      });
    });
    panel.querySelectorAll("[data-pf-team]").forEach((el) => {
      el.addEventListener("change", () => {
        if (el.checked) playerFilters.teams.add(el.dataset.pfTeam);
        else playerFilters.teams.delete(el.dataset.pfTeam);
        renderPlayers(activePlayerQuery);
      });
    });
    panel.querySelectorAll("[data-alpha]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activePlayerLetter = btn.dataset.alpha;
        renderPlayerFilterPanel();
        renderPlayers(activePlayerQuery);
      });
    });
    panel.querySelector("[data-pf-clear]")?.addEventListener("click", resetAllPlayerFilters);
  }

  function renderPlayerActiveChips() {
    const chipsHost = document.querySelector("#playerActiveChips");
    const badge = document.querySelector("#playerFilterBadge");
    const count = countActivePlayerFilters();
    if (badge) { badge.textContent = String(count); badge.hidden = count === 0; }
    if (!chipsHost) return;
    if (count === 0) { chipsHost.hidden = true; chipsHost.innerHTML = ""; return; }
    const chips = [];
    playerFilters.roles.forEach((r) => chips.push(`<button type="button" class="dir-chip" data-rm-pf-role="${escapeHtml(r)}">${escapeHtml(r)} ×</button>`));
    if (playerFilters.officialTitle) chips.push(`<button type="button" class="dir-chip" data-rm-pf-flag="officialTitle">Com título oficial ×</button>`);
    if (playerFilters.majorTitle) chips.push(`<button type="button" class="dir-chip" data-rm-pf-flag="majorTitle">Major ×</button>`);
    if (playerFilters.hasDemo) chips.push(`<button type="button" class="dir-chip" data-rm-pf-flag="hasDemo">Com demo ×</button>`);
    playerFilters.teams.forEach((t) => chips.push(`<button type="button" class="dir-chip" data-rm-pf-team="${escapeHtml(t)}">${escapeHtml(t)} ×</button>`));
    if (activePlayerLetter !== "ALL") chips.push(`<button type="button" class="dir-chip" data-rm-pf-alpha>Inicial: ${escapeHtml(activePlayerLetter)} ×</button>`);
    chips.push(`<button type="button" class="dir-chip is-clear" data-rm-pf-all>Limpar tudo</button>`);
    chipsHost.innerHTML = chips.join("");
    chipsHost.hidden = false;
    chipsHost.querySelectorAll("[data-rm-pf-role]").forEach((b) => b.addEventListener("click", () => { playerFilters.roles.delete(b.dataset.rmPfRole); renderPlayerFilterPanel(); renderPlayers(activePlayerQuery); }));
    chipsHost.querySelectorAll("[data-rm-pf-flag]").forEach((b) => b.addEventListener("click", () => { playerFilters[b.dataset.rmPfFlag] = false; renderPlayerFilterPanel(); renderPlayers(activePlayerQuery); }));
    chipsHost.querySelectorAll("[data-rm-pf-team]").forEach((b) => b.addEventListener("click", () => { playerFilters.teams.delete(b.dataset.rmPfTeam); renderPlayerFilterPanel(); renderPlayers(activePlayerQuery); }));
    chipsHost.querySelector("[data-rm-pf-alpha]")?.addEventListener("click", () => { activePlayerLetter = "ALL"; renderPlayerFilterPanel(); renderPlayers(activePlayerQuery); });
    chipsHost.querySelector("[data-rm-pf-all]")?.addEventListener("click", resetAllPlayerFilters);
  }

  function renderPlayers(search = "") {
    activePlayerQuery = search;
    const normalized = search.trim().toLocaleLowerCase("pt-BR");
    const visible = [...data.players]
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .filter((player) => {
        if (activePlayerLetter !== "ALL" && playerInitialBucket(player) !== activePlayerLetter) return false;
        const history = [...(playerHistory.get(player) || [])].sort(byNewest);
        const latestTeam = history[0]?.team || "";
        if (playerFilters.teams.size && !playerFilters.teams.has(latestTeam)) return false;
        if (playerFilters.officialTitle && officialTitleCount(player) < 1) return false;
        if (playerFilters.majorTitle && titleCount(player, "major") < 1) return false;
        if (playerFilters.hasDemo && !deepAnalyticsCache?.careerPlayers?.[player]) return false;
        if (playerFilters.roles.size) {
          const roles = getResolvedPlayerRoles(player);
          const matchPrimary = roles && playerFilters.roles.has(roles.primary);
          const matchSec = playerFilters.includeSecondary && roles && (roles.secondary || []).some((s) => playerFilters.roles.has(s));
          if (!matchPrimary && !matchSec) return false;
        }
        if (!normalized) return true;
        const alias = String(playerMeta.get(player)?.alias || "");
        return player.toLocaleLowerCase("pt-BR").includes(normalized)
          || latestTeam.toLocaleLowerCase("pt-BR").includes(normalized)
          || alias.toLocaleLowerCase("pt-BR").includes(normalized);
      });
    renderPlayerActiveChips();
    const countEl = document.querySelector("#playerResultCount");
    if (countEl) countEl.textContent = `${visible.length} de ${data.players.length}`;
    const host = document.querySelector("#players");
    if (!host) return;
    if (!visible.length) {
      host.innerHTML = `<div class="empty lt-empty"><b>Nenhum jogador encontrado</b><p>Ajuste os filtros ou limpe a busca.</p><button type="button" class="lt-btn lt-btn-ghost" data-reset-players>Limpar filtros</button></div>`;
      host.querySelector("[data-reset-players]")?.addEventListener("click", resetAllPlayerFilters);
      return;
    }
    host.innerHTML = visible.map((player) => {
      const history = [...(playerHistory.get(player) || [])].sort(byNewest);
      const meta = playerMeta.get(player) || {};
      const latest = history[0];
      const titles = officialTitleCount(player);
      const roles = getResolvedPlayerRoles(player);
      const roleSlug = window.HLTPCRoles?.ROLE_SLUG?.[roles?.primary] || "rifler";
      const roleChip = roles
        ? `<span class="hltv-player-role-chip is-${roleSlug}">${window.HLTPCRoles.roleIcon(roles.primary, "is-xs")}<b>${escapeHtml(roles.primary)}</b></span>`
        : "";
      const teamMarkup = latest
        ? `<span class="hltv-player-team"><i>${teamBadge(latest.team)}</i><em>${escapeHtml(latest.team)}</em></span>`
        : `<span class="hltv-player-team muted"><em>Sem equipe</em></span>`;
      return `<a class="hltv-player-card" href="#jogador/${encodeURIComponent(player)}" aria-label="Abrir perfil de ${escapeHtml(player)}">
        <div class="hltv-player-left">
          <div class="hltv-player-title-row"><strong class="hltv-player-nick">${escapeHtml(player)}</strong>${roleChip}</div>
          <span class="hltv-player-sub">${history.length} ediç${history.length === 1 ? "ão" : "ões"}${titles ? ` · ${titles} título${titles === 1 ? "" : "s"}` : ""}</span>
          ${teamMarkup}
        </div>
        <div class="hltv-player-photo">${meta.photo ? `<img src="${escapeHtml(meta.photo)}" alt="${escapeHtml(player)}" loading="lazy" />` : `<b>${escapeHtml(player.slice(0, 2).toUpperCase())}</b>`}</div>
      </a>`;
    }).join("");
  }

  function playerCareerStatistics(player, scope = "all") {
    const scopedTournaments = scope === "official" ? officialEvents : data.tournaments;
    const scopedIds = new Set(scopedTournaments.map((ev) => ev.id));
    const events = scopedTournaments.map((event) => {
      const matches = data.matches.filter((match) => match.tournamentId === event.id && statisticalSlices(match).length);
      const rows = tournamentPlayerStatistics(matches).filter((row) => row.name === player);
      if (!rows.length) return null;
      const combined = rows.reduce((total, row) => {
        ["matches", "rounds", "kills", "deaths", "assists", "headshots", "damage", "shots", "hits", "headHits", "utilityDamage", "openingKills", "openingDeaths", "multiKill2", "multiKill3", "multiKill4", "multiKill5"].forEach((key) => { total[key] += numberOrZero(row[key]); });
        total.ratingWeighted += numberOrZero(row.rating) * (row.rounds || 1);
        total.ratingWeight += row.rounds || 1;
        total.kastWeighted += numberOrZero(row.kast) * (row.rounds || 0);
        total.kastWeight += row.kast === null ? 0 : row.rounds || 0;
        total.teams.add(row.team);
        return total;
      }, { matches: 0, rounds: 0, kills: 0, deaths: 0, assists: 0, headshots: 0, damage: 0, shots: 0, hits: 0, headHits: 0, utilityDamage: 0, openingKills: 0, openingDeaths: 0, multiKill2: 0, multiKill3: 0, multiKill4: 0, multiKill5: 0, ratingWeighted: 0, ratingWeight: 0, kastWeighted: 0, kastWeight: 0, teams: new Set() });
      return {
        ...combined,
        event,
        team: [...combined.teams].join(" / "),
        adr: combined.rounds ? combined.damage / combined.rounds : 0,
        kd: combined.deaths ? combined.kills / combined.deaths : combined.kills,
        kpr: combined.rounds ? combined.kills / combined.rounds : 0,
        dpr: combined.rounds ? combined.deaths / combined.rounds : 0,
        apr: combined.rounds ? combined.assists / combined.rounds : 0,
        hs: combined.kills ? (combined.headshots / combined.kills) * 100 : 0,
        kast: combined.kastWeight ? combined.kastWeighted / combined.kastWeight : null,
        rating: combined.ratingWeight ? combined.ratingWeighted / combined.ratingWeight : 0
      };
    }).filter(Boolean).sort((a, b) => eventChronoValue(a.event) - eventChronoValue(b.event));
    const matches = data.matches
      .filter((match) => scopedIds.has(match.tournamentId) && statisticalSlices(match).some((slice) => slice.statistics.some((record) => canonicalPublicPlayer(record.name || record.demoName, record.steamid || record.steam64Id) === player)))
      .sort((a, b) => matchTimestamp(b) - matchTimestamp(a));
    const totals = tournamentPlayerStatistics(matches).filter((row) => row.name === player);
    const summary = events.reduce((total, row) => {
      ["matches", "rounds", "kills", "deaths", "assists", "headshots", "damage", "shots", "hits", "headHits", "utilityDamage", "openingKills", "openingDeaths", "multiKill2", "multiKill3", "multiKill4", "multiKill5"].forEach((key) => { total[key] += numberOrZero(row[key]); });
      total.ratingWeighted += row.rating * (row.rounds || 1);
      total.ratingWeight += row.rounds || 1;
      total.kastWeighted += numberOrZero(row.kast) * (row.rounds || 0);
      total.kastWeight += row.kast === null ? 0 : row.rounds || 0;
      return total;
    }, { matches: 0, rounds: 0, kills: 0, deaths: 0, assists: 0, headshots: 0, damage: 0, shots: 0, hits: 0, headHits: 0, utilityDamage: 0, openingKills: 0, openingDeaths: 0, multiKill2: 0, multiKill3: 0, multiKill4: 0, multiKill5: 0, ratingWeighted: 0, ratingWeight: 0, kastWeighted: 0, kastWeight: 0 });
    return {
      events,
      matches,
      rows: totals,
      summary: {
        ...summary,
        adr: summary.rounds ? summary.damage / summary.rounds : 0,
        kd: summary.deaths ? summary.kills / summary.deaths : summary.kills,
        kpr: summary.rounds ? summary.kills / summary.rounds : 0,
        dpr: summary.rounds ? summary.deaths / summary.rounds : 0,
        apr: summary.rounds ? summary.assists / summary.rounds : 0,
        hs: summary.kills ? (summary.headshots / summary.kills) * 100 : 0,
        accuracy: summary.shots ? (summary.hits / summary.shots) * 100 : null,
        headAccuracy: summary.hits ? (summary.headHits / summary.hits) * 100 : null,
        openingSuccess: summary.openingKills + summary.openingDeaths ? (summary.openingKills / (summary.openingKills + summary.openingDeaths)) * 100 : null,
        utilityPerRound: summary.rounds ? summary.utilityDamage / summary.rounds : 0,
        multiKillRounds: summary.multiKill2 + summary.multiKill3 + summary.multiKill4 + summary.multiKill5,
        kast: summary.kastWeight ? summary.kastWeighted / summary.kastWeight : null,
        rating: summary.ratingWeight ? summary.ratingWeighted / summary.ratingWeight : 0
      }
    };
  }

  function playerEventPlacement(event, team) {
    if (!event) return { rank: 99, label: "Participante", cls: "place-other" };
    if (event.champion && event.champion === team) return { rank: 1, label: "1º lugar", cls: "place-1" };
    const eventMatches = orderedEventMatches(event);
    const finalMatch = eventMatches.find((m) => m.round === "final");
    if (finalMatch && [finalMatch.teamA, finalMatch.teamB].includes(team) && finalMatch.score) {
      return { rank: 2, label: "2º lugar", cls: "place-2" };
    }
    if (event.entries.length === 2 && event.champion && event.champion !== team) {
      return { rank: 2, label: "2º lugar", cls: "place-2" };
    }
    const semiMatch = eventMatches.find((m) => m.round === "semifinal" && [m.teamA, m.teamB].includes(team));
    if (semiMatch && semiMatch.score && semiMatch.winner && semiMatch.winner !== team) {
      return { rank: 3, label: "3º lugar", cls: "place-3" };
    }
    const saved = tournamentMeta.get(event.id);
    const standing = (saved?.groupStandings || []).find((s) => canonicalTeamName(s.name, s.id) === team);
    if (standing?.position) return { rank: standing.position, label: `${standing.position}º lugar`, cls: standing.position <= 3 ? `place-${standing.position}` : "place-other" };
    return { rank: 99, label: event.status === "ongoing" ? "Em andamento" : "Participante", cls: "place-other" };
  }

  const STICKER_FINISHES = [
    { key: "paper", label: "Paper", tier: "paper" },
    { key: "glitter", label: "Glitter", tier: "glitter" },
    { key: "holo", label: "Holo", tier: "holo" },
    { key: "gold", label: "Gold", tier: "gold" }
  ];

  const PGL_ABADIA_STICKERS = {
    eventId: "pgl-abadia-2026",
    eventName: "PGL Major Abadia 2026",
    basePath: "./assets/stickers/pgl-abadia-2026",
    teams: {
      "BOCA DE FUMO Gaming": { slug: "team-boca-de-fumo-gaming", champion: false, players: ["lanches", "hhh", "GJota", "MECTREFF", "PRIMO"] },
      "Deftones": { slug: "team-deftones", champion: false, players: ["ROMAOCrazy", "Oblivion", "JohnWeed", "Cuazzi", "cerex"] },
      "RED PILL Gaming": { slug: "team-red-pill-gaming", champion: true, players: ["LnW", "fancy", "Downey", "190", "PIRUVATO"] }
    },
    players: {
      "lanches": { slug: "player-lanches", team: "BOCA DE FUMO Gaming", champion: false },
      "hhh": { slug: "player-hhh", team: "BOCA DE FUMO Gaming", champion: false },
      "GJota": { slug: "player-gjota", team: "BOCA DE FUMO Gaming", champion: false },
      "MECTREFF": { slug: "player-mectreff", team: "BOCA DE FUMO Gaming", champion: false },
      "PRIMO": { slug: "player-primo", team: "BOCA DE FUMO Gaming", champion: false },
      "ROMAOCrazy": { slug: "player-romaocrazy", team: "Deftones", champion: false },
      "Oblivion": { slug: "player-oblivion", team: "Deftones", champion: false },
      "JohnWeed": { slug: "player-johnweed", team: "Deftones", champion: false },
      "Cuazzi": { slug: "player-cuazzi", team: "Deftones", champion: false },
      "cerex": { slug: "player-cerex", team: "Deftones", champion: false },
      "LnW": { slug: "player-lnw", team: "RED PILL Gaming", champion: true },
      "fancy": { slug: "player-fancy", team: "RED PILL Gaming", champion: true },
      "Downey": { slug: "player-downey", team: "RED PILL Gaming", champion: true },
      "190": { slug: "player-190", team: "RED PILL Gaming", champion: true },
      "PIRUVATO": { slug: "player-piruvato", team: "RED PILL Gaming", champion: true }
    }
  };

  function stickerSetsForPlayer(player) {
    const entry = PGL_ABADIA_STICKERS.players[player];
    if (!entry) return [];
    return [{
      eventId: PGL_ABADIA_STICKERS.eventId,
      eventName: PGL_ABADIA_STICKERS.eventName,
      team: entry.team,
      champion: entry.champion,
      items: STICKER_FINISHES.map((f) => ({
        finish: f.key,
        tier: f.tier,
        title: `${f.label}${entry.champion ? " Campeão" : ""}`,
        eventName: PGL_ABADIA_STICKERS.eventName,
        src: `${PGL_ABADIA_STICKERS.basePath}/${entry.slug}-${f.key}.png`,
        alt: `Sticker ${player} (${f.label}) · ${PGL_ABADIA_STICKERS.eventName}`
      }))
    }];
  }

  function stickerSetsForTeam(team) {
    const entry = PGL_ABADIA_STICKERS.teams[team];
    if (!entry) return [];
    const sets = [{
      eventId: PGL_ABADIA_STICKERS.eventId,
      eventName: `${PGL_ABADIA_STICKERS.eventName} · Organização`,
      team,
      champion: entry.champion,
      items: STICKER_FINISHES.map((f) => ({
        finish: f.key,
        tier: f.tier,
        title: `${f.label}${entry.champion ? " Campeão" : ""}`,
        eventName: PGL_ABADIA_STICKERS.eventName,
        src: `${PGL_ABADIA_STICKERS.basePath}/${entry.slug}-${f.key}.png`,
        alt: `Sticker ${team} (${f.label}) · ${PGL_ABADIA_STICKERS.eventName}`
      }))
    }];
    return sets;
  }

  function stickerGalleryMarkup(sets, subjectName) {
    if (!sets.length) {
      return `<div class="empty compact"><b>Nenhum sticker registrado para ${escapeHtml(subjectName)}</b>Os stickers oficiais de Major aparecem aqui assim que o jogador participar de uma edição com coleção lançada.</div>`;
    }
    return sets.map((set) => `
      <section class="hltv-sticker-collection">
        <header class="hltv-sticker-head">
          <div>
            <h3>Stickers: ${escapeHtml(set.eventName)}</h3>
            ${set.champion ? `<span class="hltv-sticker-champ-tag">♛ Coleção de Campeão</span>` : ""}
          </div>
          <a class="hltv-sticker-event-link" href="#campeonato/${encodeURIComponent(set.eventId)}/overview">Ver campeonato →</a>
        </header>
        <div class="hltv-sticker-grid">
          ${set.items.map((st) => `
            <button type="button" class="hltv-sticker-card tier-${st.tier}" data-sticker-zoom="${escapeHtml(st.src)}" data-sticker-title="${escapeHtml(subjectName)} · ${escapeHtml(st.title)}" data-sticker-sub="${escapeHtml(st.eventName)}">
              <div class="hltv-sticker-art">
                <img src="${escapeHtml(st.src)}" alt="${escapeHtml(st.alt)}" loading="lazy" />
              </div>
              <strong class="hltv-sticker-name">${escapeHtml(st.title)}</strong>
              <small class="hltv-sticker-event">${escapeHtml(st.eventName)}</small>
            </button>`).join("")}
        </div>
      </section>`).join("");
  }

  function bindStickerZoom(root) {
    if (!root) return;
    root.querySelectorAll("[data-sticker-zoom]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelector(".hltv-sticker-modal")?.remove();
        const modal = document.createElement("div");
        modal.className = "hltv-sticker-modal";
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        modal.innerHTML = `
          <div class="hltv-sticker-modal-card">
            <button type="button" class="hltv-sticker-modal-close" aria-label="Fechar">✕</button>
            <img src="${escapeHtml(btn.dataset.stickerZoom)}" alt="${escapeHtml(btn.dataset.stickerTitle)}" />
            <strong>${escapeHtml(btn.dataset.stickerTitle)}</strong>
            <small>${escapeHtml(btn.dataset.stickerSub)}</small>
          </div>`;
        const close = () => { modal.remove(); document.removeEventListener("keydown", onKey); };
        const onKey = (e) => { if (e.key === "Escape") close(); };
        modal.addEventListener("click", (e) => { if (e.target === modal || e.target.closest(".hltv-sticker-modal-close")) close(); });
        document.addEventListener("keydown", onKey);
        document.body.appendChild(modal);
      });
    });
  }

  function awardMedalMarkup(details, event) {
    if (details?.className === "mvp") {
      return `<img class="hltv-mvp-medal" src="./assets/brands/hltpc-mvp-medal.png" alt="Medalha MVP HLTPC" />`;
    }
    if (details?.className === "mvp-resenha") {
      return `<span class="hltv-mvp-resenha-emblem" aria-label="Medalha MVP Resenha"><svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="url(#resMvpBg)" stroke="#38bdf8" stroke-width="2"/><polygon points="20,9 23.2,15.6 30.5,16.6 25.2,21.7 26.5,29 20,25.5 13.5,29 14.8,21.7 9.5,16.6 16.8,15.6" fill="#e0f2fe" stroke="#0284c7" stroke-width="1"/><defs><linearGradient id="resMvpBg" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse"><stop stop-color="#0f2942"/><stop offset="1" stop-color="#1e1b4b"/></linearGradient></defs></svg></span>`;
    }
    return `<i>${details?.icon || "★"}</i>`;
  }

  function newsMentionsPlayer(item, player) {
    const normalize = (str) => String(str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const genericTags = new Set(["kmkz", "def", "proc", "tw", "hltpc", "pgl", "esl"]);
    const rawNames = publicPlayerNames(player);
    const terms = new Set();
    rawNames.forEach((raw) => {
      const cleaned = normalize(raw)
        .replace(/^\[[^\]]+\]\s*/, "")
        .replace(/^[a-z0-9]{2,5}\s*\|\s*/, "")
        .replace(/<3/g, "")
        .trim();
      if (cleaned.length >= 3 && !genericTags.has(cleaned)) terms.add(cleaned);
      // Para nomes compostos como "Técnico Enamorada", também aceita partes distintivas (>= 5 letras)
      if (cleaned.includes(" ")) {
        cleaned.split(/\s+/).forEach((part) => {
          if (part.length >= 6 && !genericTags.has(part)) terms.add(part);
        });
      }
    });
    // Verifica menção no título, resumo e 1º parágrafo (lead), evitando puxar notícias sobre outros jogadores que só citam adversários de passagem no corpo
    const firstParagraph = String(item.body || "").split(/\n\s*\n/)[0] || "";
    const leadBlob = normalize(`${item.title || ""} ${item.summary || ""} ${firstParagraph}`);
    for (const term of terms) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
      if (re.test(leadBlob)) return true;
    }
    return false;
  }

  const csProfileCache = new Map();

  function premierTierClass(rating) {
    const v = Number(rating || 0);
    if (v >= 30000) return "tier-gold";
    if (v >= 25000) return "tier-red";
    if (v >= 20000) return "tier-pink";
    if (v >= 15000) return "tier-purple";
    if (v >= 10000) return "tier-blue";
    if (v >= 5000) return "tier-cyan";
    return "tier-gray";
  }

  async function loadExternalCsProfile(container, player, steamId, career) {
    if (!container) return;
    if (!steamId) {
      container.innerHTML = `<div class="empty compact"><b>SteamID64 não cadastrado</b>Vincule o SteamID64 do jogador no painel administrativo para puxar patentes de Premier, FACEIT e Gamers Club.</div>`;
      return;
    }
    const renderData = (ext) => {
      const leetifyUrl = ext?.leetifyUserId ? `https://leetify.com/app/profile/${encodeURIComponent(steamId)}` : `https://leetify.com/app/profile/${encodeURIComponent(steamId)}`;
      const csstatsUrl = `https://csstats.gg/player/${encodeURIComponent(steamId)}`;
      const steamUrl = `https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}`;
      const faceitUrl = ext?.faceitNickname ? `https://www.faceit.com/pt/players/${encodeURIComponent(ext.faceitNickname)}` : "";
      const gcUrl = ext?.gamersClubPlayerId ? `https://gamersclub.com.br/player/${encodeURIComponent(ext.gamersClubPlayerId)}` : "";
      const r = ext?.ratings;
      const s = career?.summary;

      const platformIcon = {
        premier: `<img class="hltv-brand-img" src="./assets/brands/cs2.png" alt="CS2" />`,
        faceit: `<img class="hltv-brand-img" src="./assets/brands/faceit.jpg" alt="FACEIT" />`,
        gc: `<img class="hltv-brand-img" src="./assets/brands/gamersclub.png" alt="Gamers Club" />`,
        leetify: `<img class="hltv-brand-img is-contain" src="./assets/brands/leetify.svg" alt="Leetify" />`,
        csstats: `<span class="hltv-brand-light-pill"><img class="hltv-brand-img is-contain" src="./assets/brands/csstats.png" alt="CSStats.gg" /></span>`,
        steam: `<img class="hltv-brand-img" src="./assets/brands/steam.png" alt="Steam" />`
      };

      const ranksHtml = `
        <div class="hltv-ext-ranks">
          <article class="hltv-rank-pill premier ${premierTierClass(ext?.premier)}">
            <div><span>CS2 PREMIER</span><b>${ext?.premier ? Number(ext.premier).toLocaleString("pt-BR") : "Sem patente"}</b></div>
            <i class="hltv-platform-mark is-brand">${platformIcon.premier}</i>
          </article>
          <article class="hltv-rank-pill faceit">
            <div><span>FACEIT</span><b>${ext?.faceitLevel ? `Nível ${ext.faceitLevel}` : "—"}</b>${ext?.faceitNickname ? `<small>${escapeHtml(ext.faceitNickname)}</small>` : ""}</div>
            <i class="hltv-platform-mark is-brand">${platformIcon.faceit}</i>
          </article>
          <article class="hltv-rank-pill gc">
            <div><span>GAMERS CLUB</span><b>${ext?.gcLevel ? `Nível ${ext.gcLevel}` : "—"}</b></div>
            <i class="hltv-platform-mark is-brand">${platformIcon.gc}</i>
          </article>
        </div>`;

      const compareHtml = r ? `
        <div class="hltv-ext-compare">
          <section class="lt-panel hltv-ext-box">
            <header><span>NO DIA A DIA · LEETIFY (ÚLTIMOS ${r.gamesPlayed || 30} JOGOS)</span><h3>Desempenho CS2 pessoal</h3></header>
            <div class="hltv-ext-metrics">
              <article><span>LEETIFY RATING</span><b class="${r.leetify >= 0 ? "positive" : "negative"}">${r.leetify >= 0 ? "+" : ""}${(r.leetify * 100).toFixed(2)}</b><small>CT ${r.ctLeetify >= 0 ? "+" : ""}${(r.ctLeetify * 100).toFixed(1)} · TR ${r.tLeetify >= 0 ? "+" : ""}${(r.tLeetify * 100).toFixed(1)}</small></article>
              <article><span>AIM</span><b>${Number(r.aim || 0).toFixed(1)}</b><small>de 100</small></article>
              <article><span>POSICIONAMENTO</span><b>${Number(r.positioning || 0).toFixed(1)}</b><small>de 100</small></article>
              <article><span>UTILITÁRIOS</span><b>${Number(r.utility || 0).toFixed(1)}</b><small>de 100</small></article>
              <article><span>OPENING</span><b class="${r.opening >= 0 ? "positive" : "negative"}">${r.opening >= 0 ? "+" : ""}${(r.opening * 100).toFixed(1)}</b><small>impacto inicial</small></article>
              <article><span>CLUTCH</span><b class="${r.clutch >= 0 ? "positive" : "negative"}">${r.clutch >= 0 ? "+" : ""}${(r.clutch * 100).toFixed(1)}%</b><small>taxa em clutch</small></article>
            </div>
            ${Array.isArray(ext.recentMatches) && ext.recentMatches.length ? `<div class="hltv-ext-form"><span>FORMA RECENTE</span><div>${ext.recentMatches.slice(0, 8).map((m) => `<i class="form-${escapeHtml(m.result)}">${m.result === "win" ? "V" : m.result === "loss" ? "D" : "E"}</i>`).join("")}</div></div>` : ""}
          </section>
          <section class="lt-panel hltv-ext-box">
            <header><span>NOS CAMPEONATOS · TAMPICOUNTERS</span><h3>Desempenho HLTPC</h3></header>
            ${s && s.rounds ? `<div class="hltv-ext-metrics">
              <article><span>RATING HLTPC</span><b class="rating ${ratingTone(s.rating)}">${s.rating.toFixed(2)}</b><small>${s.matches} partidas · ${s.rounds} rounds</small></article>
              <article><span>ADR</span><b>${s.adr.toFixed(1)}</b><small>dano por round</small></article>
              <article><span>K/D</span><b>${s.kd.toFixed(2)}</b><small>${s.kills}–${s.deaths}</small></article>
              <article><span>KAST</span><b>${s.kast !== null ? `${s.kast.toFixed(1)}%` : "—"}</b><small>participação</small></article>
              <article><span>HS%</span><b>${s.hs.toFixed(1)}%</b><small>${s.headshots} headshots</small></article>
              <article><span>OPENINGS</span><b>${s.openingSuccess !== null ? `${s.openingSuccess.toFixed(1)}%` : "—"}</b><small>${s.openingKills} FK · ${s.openingDeaths} FD</small></article>
            </div>` : `<div class="empty compact"><b>Sem estatísticas de campeonato ainda</b></div>`}
          </section>
        </div>` : `<div class="empty compact"><b>Perfil Leetify privado ou sem partidas recentes</b>Use os atalhos abaixo para conferir CSStats, FACEIT e Steam.</div>`;

      const linksHtml = `
        <div class="hltv-ext-links">
          <a class="hltv-ext-icon-link" href="${leetifyUrl}" target="_blank" rel="noopener noreferrer" title="Abrir no Leetify" aria-label="Abrir no Leetify">${platformIcon.leetify}<em>↗</em></a>
          <a class="hltv-ext-icon-link" href="${csstatsUrl}" target="_blank" rel="noopener noreferrer" title="Abrir no CSStats.gg" aria-label="Abrir no CSStats.gg">${platformIcon.csstats}<em>↗</em></a>
          ${faceitUrl ? `<a class="hltv-ext-icon-link" href="${faceitUrl}" target="_blank" rel="noopener noreferrer" title="Abrir na FACEIT (${escapeHtml(ext.faceitNickname)})" aria-label="Abrir na FACEIT">${platformIcon.faceit}<em>↗</em></a>` : ""}
          ${gcUrl ? `<a class="hltv-ext-icon-link" href="${gcUrl}" target="_blank" rel="noopener noreferrer" title="Abrir na Gamers Club" aria-label="Abrir na Gamers Club">${platformIcon.gc}<em>↗</em></a>` : ""}
          <a class="hltv-ext-icon-link" href="${steamUrl}" target="_blank" rel="noopener noreferrer" title="Abrir na Steam" aria-label="Abrir na Steam">${platformIcon.steam}<em>↗</em></a>
        </div>`;

      container.innerHTML = `${ranksHtml}${compareHtml}${linksHtml}`;
    };

    if (csProfileCache.has(steamId)) {
      renderData(csProfileCache.get(steamId));
      return;
    }

    container.innerHTML = `<div class="empty compact"><b>Carregando estatísticas CS2 / FACEIT de ${escapeHtml(player)}…</b></div>`;
    try {
      const res = await fetch(`/api/player-cs-profile?steamId=${encodeURIComponent(steamId)}`);
      const payload = res.ok ? await res.json() : { found: false };
      csProfileCache.set(steamId, payload);
      renderData(payload);
    } catch {
      renderData({ found: false });
    }
  }

  function playerCareerChartMarkup(events) {
    if (!events.length) return "";
    return `<section class="player-career-chart"><header><div><span>EVOLUÇÃO HLTPC</span><h2>Desempenho por campeonato</h2></div><label>Métrica<select data-career-metric><option value="rating">Rating</option><option value="adr">ADR</option><option value="kd">K/D</option><option value="kpr">Kills / round</option><option value="kast">KAST</option></select></label></header><div data-career-chart></div></section>`;
  }

  function bindPlayerCareerChart(scope, events) {
    const select = scope?.querySelector("[data-career-metric]");
    const target = scope?.querySelector("[data-career-chart]");
    if (!select || !target) return;
    const metrics = { rating: { label: "Rating", digits: 2 }, adr: { label: "ADR", digits: 1 }, kd: { label: "K/D", digits: 2 }, kpr: { label: "K/R", digits: 2 }, kast: { label: "KAST", digits: 1, suffix: "%" } };
    const render = () => {
      const metric = metrics[select.value] || metrics.rating;
      const available = events.filter((row) => row[select.value] !== null && Number.isFinite(Number(row[select.value])));
      const maximum = Math.max(...available.map((row) => Number(row[select.value])), 1);
      const minimum = Math.min(...available.map((row) => Number(row[select.value])), 0);
      const spread = maximum - minimum || 1;
      const points = available.map((row, index) => ({ row, x: available.length === 1 ? 450 : 80 + (index / (available.length - 1)) * 740, y: 245 - ((Number(row[select.value]) - minimum) / spread) * 165 }));
      const shortEvent = (ev) => {
        const name = String(ev.name || "").replace(/\b(Major|Series|Playground|Resenha)\b/ig, "").replace(/\s+/g, " ").trim();
        return `${name.slice(0, 14)} ${ev.year}`;
      };
      const polyline = points.map((point) => `${point.x},${point.y}`).join(" ");
      const area = points.length > 1 ? `${points[0].x},245 ${polyline} ${points[points.length - 1].x},245` : "";
      target.innerHTML = `<svg viewBox="0 0 900 320" role="img" aria-label="Evolução de ${metric.label}"><defs><linearGradient id="ltCareerGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#efb449" stop-opacity="0.3"/><stop offset="100%" stop-color="#efb449" stop-opacity="0.01"/></linearGradient></defs><g class="timeline-grid"><line x1="80" y1="80" x2="820" y2="80"></line><line x1="80" y1="162" x2="820" y2="162"></line><line x1="80" y1="245" x2="820" y2="245"></line></g><text class="scatter-tick" x="70" y="84" text-anchor="end">${formattedMetric(maximum, metric)}</text><text class="scatter-tick" x="70" y="166" text-anchor="end">${formattedMetric((maximum + minimum) / 2, metric)}</text><text class="scatter-tick" x="70" y="249" text-anchor="end">${formattedMetric(minimum, metric)}</text>${area ? `<polygon points="${area}" fill="url(#ltCareerGrad)"></polygon>` : ""}<polyline points="${polyline}"></polyline>${points.map((point) => `<g><circle cx="${point.x}" cy="${point.y}" r="8"><title>${escapeHtml(point.row.event.name)} · ${formattedMetric(point.row[select.value], metric)}</title></circle><text class="point-value" x="${point.x}" y="${point.y - 15}">${formattedMetric(point.row[select.value], metric)}</text><text class="point-label" x="${point.x}" y="282">${escapeHtml(shortEvent(point.row.event))}</text></g>`).join("")}</svg>`;
    };
    select.addEventListener("change", render);
    render();
  }

  function renderPlayerProfile(player, tab = "info") {
    const history = [...(playerHistory.get(player) || [])].sort(byNewest);
    const current = history[0];
    const meta = playerMeta.get(player) || {};
    const aliasText = (Array.isArray(meta.aliases) ? meta.aliases : []).filter((a) => a && a !== player).join(", ");
    const wins = data.tournaments
      .filter((event) => event.champion && event.entries.some((entry) => entry.team === event.champion && entry.players.includes(player)))
      .sort(compareEventsNewest);
    const officialWins = wins.filter(isOfficialEvent);
    const resenhaWins = wins.filter(isResenhaEvent);
    const awards = playerAwardsList(player);
    const career = playerCareerStatistics(player);
    const s = career.summary;
    const officialTitles = officialTitleCount(player);
    const majorTitles = titleCount(player, "major");
    const resenhaTitles = resenhaTitleCount(player);

    // Compatibilidade com URLs antigas (#jogador/Nome/overview ou /statistics)
    const normalizedTab = tab === "overview" ? "info" : (tab === "statistics" ? "deep" : tab);
    const validTab = ["info", "deep", "teams", "matches", "achievements", "trophies", "stickers", "news", "cs2"].includes(normalizedTab) ? normalizedTab : "info";
    const base = `#jogador/${encodeURIComponent(player)}`;
    const playerStickers = stickerSetsForPlayer(player);
    const totalStickers = playerStickers.reduce((sum, set) => sum + set.items.length, 0);

    // Times agrupados com histórico, troféus e rating por time
    const teamGroupsMap = new Map();
    history.forEach(({ event, team }) => {
      if (!teamGroupsMap.has(team)) teamGroupsMap.set(team, { team, events: [], wins: [], matches: 0, ratingSum: 0, ratingWeight: 0 });
      const group = teamGroupsMap.get(team);
      group.events.push(event);
      if (event.champion === team) group.wins.push(event);
    });
    career.events.forEach((row) => {
      const group = teamGroupsMap.get(row.team);
      if (group) {
        group.matches += row.matches;
        group.ratingSum += row.rating * (row.rounds || 1);
        group.ratingWeight += row.rounds || 1;
      }
    });
    const teamGroups = [...teamGroupsMap.values()];

    // Notícias relacionadas exclusivamente ao jogador (menção direta no texto)
    const relatedNews = [...data.news]
      .filter((item) => newsMentionsPlayer(item, player))
      .sort((a, b) => b.date.localeCompare(a.date));

    // Faixa de troféus & medalhas no Hero (estilo HLTV: 1 medalha MVP oficial agrupada + troféus oficiais + selos Resenha separados)
    const mvpAwards = awards.filter(({ award }) => award.type === "mvp");
    const mvpResenhaAwards = awards.filter(({ award }) => award.type === "mvp_resenha");
    const otherAwards = awards.filter(({ award }) => !["mvp", "mvp_resenha"].includes(award.type));
    const mvpEventIds = new Set(mvpAwards.map(({ event }) => event.id));

    const mvpChipHtml = mvpAwards.length ? `
      <a class="hltv-trophy-chip award-mvp-group" href="${base}/trophies" aria-label="${mvpAwards.length}x MVP HLTPC">
        <img class="hltv-mvp-medal" src="./assets/brands/hltpc-mvp-medal.png" alt="Medalha MVP HLTPC" />
        <span class="hltv-mvp-count">${mvpAwards.length}</span>
        <div class="hltv-trophy-tooltip" role="tooltip">
          <b>MVP Oficial HLTPC em:</b>
          ${mvpAwards.map(({ event }) => `<span>${escapeHtml(event.name)} ${event.year}</span>`).join("")}
        </div>
      </a>` : "";

    const mvpResenhaChipHtml = mvpResenhaAwards.length ? `
      <a class="hltv-trophy-chip award-mvp-resenha-group" href="${base}/trophies" aria-label="${mvpResenhaAwards.length}x MVP Resenha">
        ${awardMedalMarkup(awardDetails.mvp_resenha)}
        <span class="hltv-mvp-count is-resenha">${mvpResenhaAwards.length}</span>
        <div class="hltv-trophy-tooltip" role="tooltip">
          <b>MVP Resenha em:</b>
          ${mvpResenhaAwards.map(({ event }) => `<span>${escapeHtml(event.name)} ${event.year}</span>`).join("")}
        </div>
      </a>` : "";

    const trophyIcons = [
      mvpChipHtml,
      ...officialWins.map((ev) => {
        const logo = tournamentMeta.get(ev.id)?.logo;
        const hadMvp = mvpEventIds.has(ev.id);
        return `<a class="hltv-trophy-chip ${ev.category === "major" ? "major" : ""}" href="#campeonato/${encodeURIComponent(ev.id)}/overview" aria-label="Campeão · ${escapeHtml(ev.name)} ${ev.year}">
          ${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(ev.name)}" />` : `<i>${ev.category === "major" ? "♛" : "★"}</i>`}
          ${ev.category === "major" ? `<span class="hltv-trophy-star" title="Major">★</span>` : ""}
          ${hadMvp ? `<img class="hltv-trophy-mini-mvp" src="./assets/brands/hltpc-mvp-medal.png" alt="" />` : ""}
          <div class="hltv-trophy-tooltip" role="tooltip">
            <b>${ev.category === "major" ? "Campeão Major" : "Campeão Oficial"}</b>
            <span>${escapeHtml(ev.name)} ${ev.year}</span>
          </div>
        </a>`;
      }),
      mvpResenhaChipHtml,
      ...resenhaWins.map((ev) => {
        const logo = tournamentMeta.get(ev.id)?.logo;
        return `<a class="hltv-trophy-chip resenha" href="#campeonato/${encodeURIComponent(ev.id)}/overview" aria-label="Campeão Resenha · ${escapeHtml(ev.name)} ${ev.year}">
          ${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(ev.name)}" />` : `<i>✦</i>`}
          <span class="hltv-trophy-resenha-tag" title="Campeonato Resenha">R</span>
          <div class="hltv-trophy-tooltip" role="tooltip">
            <b>Campeão Resenha</b>
            <span>${escapeHtml(ev.name)} ${ev.year}</span>
          </div>
        </a>`;
      }),
      ...otherAwards.map(({ event, details }) => `<a class="hltv-trophy-chip award-${details.className}" href="#campeonato/${encodeURIComponent(event.id)}/overview" title="${escapeHtml(details.label)} · ${escapeHtml(event.name)} ${event.year}">${awardMedalMarkup(details, event)}</a>`)
    ].filter(Boolean).join("");

    // Abas estilo HLTV
    const playerAnnualAwards = annualAwardsForPlayer(player);
    const tabItems = [
      ["info", "Info", "general"],
      ["deep", "Análise Profunda", "activity"],
      ["teams", `Times (${teamGroups.length})`, "teams"],
      ["matches", `Partidas (${career.matches.length})`, "openings"],
      ["achievements", `Conquistas (${history.length})`, "timeline"],
      ["trophies", `Troféus (${wins.length + awards.length + playerAnnualAwards.length})`, "trophy"],
      ["stickers", totalStickers ? `Stickers (${totalStickers})` : "Stickers", "stickers"],
      ["news", `Notícias (${relatedNews.length})`, "activity"],
      ["cs2", "CS2 / FACEIT", "aim"]
    ];
    const profileTabs = `<nav class="player-profile-tabs lt-nav-tabs hltv-profile-tabs">${tabItems.map(([key, label, icon]) => `<a class="${validTab === key ? "active" : ""}" href="${base}/${key}">${ltIcon(icon)}<span>${label}</span></a>`).join("")}</nav>`;

    let tabBody = "";

    if (validTab === "info") {
      const hasStats = s.rounds > 0 || s.matches > 0;
      const statsStrip = hasStats ? `
        <section class="lt-panel hltv-stats-summary">
          <header class="hltv-stats-summary-head">
            <div><span>ESTATÍSTICAS HLTPC · CARREIRA</span><h3>Resumo de desempenho</h3></div>
            <a class="lt-btn lt-btn-ghost lt-btn-mini" href="${base}/deep">Abrir Análise Profunda →</a>
          </header>
          <div class="hltv-six-stats">
            <article><span>RATING</span><b class="rating ${ratingTone(s.rating)}">${s.rating ? s.rating.toFixed(2) : "—"}</b><i class="bar"><em style="width:${Math.min(100, (s.rating / 1.6) * 100).toFixed(0)}%"></em></i></article>
            <article><span>DPR</span><b>${s.dpr.toFixed(2)}</b><i class="bar"><em style="width:${Math.min(100, Math.max(12, (1 - s.dpr) * 140)).toFixed(0)}%"></em></i></article>
            <article><span>KAST</span><b>${s.kast !== null ? `${s.kast.toFixed(1)}%` : "—"}</b><i class="bar"><em style="width:${s.kast !== null ? Math.min(100, s.kast).toFixed(0) : 0}%"></em></i></article>
            <article><span>ADR</span><b>${s.adr.toFixed(1)}</b><i class="bar"><em style="width:${Math.min(100, (s.adr / 115) * 100).toFixed(0)}%"></em></i></article>
            <article><span>KPR</span><b>${s.kpr.toFixed(2)}</b><i class="bar"><em style="width:${Math.min(100, (s.kpr / 1.1) * 100).toFixed(0)}%"></em></i></article>
            <article><span>HS%</span><b>${s.hs.toFixed(1)}%</b><i class="bar"><em style="width:${Math.min(100, s.hs).toFixed(0)}%"></em></i></article>
          </div>
        </section>` : `<div class="empty compact"><b>Ainda não há estatísticas processadas para ${escapeHtml(player)}</b>Os números aparecem aqui assim que uma partida do jogador for processada.</div>`;

      tabBody = `${statsStrip}${career.events.length ? playerCareerChartMarkup(career.events) : ""}`;
    } else if (validTab === "teams") {
      tabBody = `<section class="hltv-tab-section"><div class="section-heading"><div><span>HISTÓRICO DE EQUIPES</span><h2>Times defendidos por ${escapeHtml(player)}</h2></div></div>${teamGroups.length ? `<div class="hltv-teams-list">${teamGroups.map((g) => {
        const years = [...new Set(g.events.map((e) => e.year))].sort();
        const period = years.length > 1 ? `${years[0]} – ${years[years.length - 1]}` : String(years[0] || "—");
        const avgRating = g.ratingWeight ? g.ratingSum / g.ratingWeight : 0;
        const trophies = g.wins.map((ev) => {
          const logo = tournamentMeta.get(ev.id)?.logo;
          return `<a class="hltv-mini-trophy ${ev.category === "major" ? "major" : ""}" href="#campeonato/${encodeURIComponent(ev.id)}/overview" title="Campeão · ${escapeHtml(ev.name)} ${ev.year}">${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(ev.name)}" />` : `<i>${ev.category === "major" ? "♛" : "★"}</i>`}</a>`;
        }).join("");
        return `<article class="hltv-team-row">
          <a class="hltv-team-identity" href="#time/${encodeURIComponent(g.team)}"><span class="hltv-team-logo">${teamBadge(g.team)}</span><div><b>${escapeHtml(g.team)}</b><small>${g.events.map((e) => `${e.name} (${e.year})`).join(" · ")}</small></div></a>
          <span class="hltv-team-period">${escapeHtml(period)}</span>
          <span class="hltv-team-stat">${g.matches ? `${g.matches} jogo${g.matches === 1 ? "" : "s"}` : `${g.events.length} ed.`}</span>
          <strong class="rating ${avgRating ? ratingTone(avgRating) : "mid"}">${avgRating ? avgRating.toFixed(2) : "—"}</strong>
          <div class="hltv-team-trophies">${trophies || `<small class="muted">—</small>`}</div>
        </article>`;
      }).join("")}</div>` : `<div class="empty compact"><b>Nenhuma equipe registrada</b></div>`}</section>`;
    } else if (validTab === "matches") {
      tabBody = `<section class="hltv-tab-section"><div class="section-heading"><div><span>HISTÓRICO DE PARTIDAS</span><h2>Partidas de ${escapeHtml(player)}</h2></div></div>${career.matches.length ? `<div class="hltv-matches-list">${career.matches.map((match) => {
        const row = tournamentPlayerStatistics([match]).find((c) => c.name === player);
        const event = data.tournaments.find((ev) => ev.id === match.tournamentId);
        const scores = parsedScore(match.score);
        const scoreText = scores.length ? `${scores[0]} : ${scores[1]}` : (match.score || "—");
        const playerTeam = row?.team || "";
        const won = match.winner && playerTeam && match.winner === playerTeam;
        const lost = match.winner && playerTeam && match.winner !== playerTeam;
        return `<a class="hltv-match-row ${won ? "win" : lost ? "loss" : ""}" href="#partida/${encodeURIComponent(match.id)}/overview">
          <div class="hltv-match-meta"><small>${escapeHtml(event?.name || "HLTPC")} ${event?.year || ""}</small><span>${escapeHtml(match.name || "Partida")}</span></div>
          <div class="hltv-match-teams">
            <span class="side a ${match.teamA === playerTeam ? "own" : ""}"><b>${escapeHtml(match.teamA)}</b><i>${teamBadge(match.teamA)}</i></span>
            <strong class="score">${escapeHtml(scoreText)}</strong>
            <span class="side b ${match.teamB === playerTeam ? "own" : ""}"><i>${teamBadge(match.teamB)}</i><b>${escapeHtml(match.teamB)}</b></span>
          </div>
          <div class="hltv-match-pstat">
            <span>${row ? `${row.kills}–${row.deaths}` : "—"}<small>K–D</small></span>
            <span>${row && row.rounds ? row.adr.toFixed(1) : "—"}<small>ADR</small></span>
            <strong class="rating-value ${row?.rating ? ratingTone(row.rating) : "mid"}">${row?.rating ? row.rating.toFixed(2) : "—"}</strong>
          </div>
        </a>`;
      }).join("")}</div>` : `<div class="empty compact"><b>Nenhuma partida com estatísticas registrada</b></div>`}</section>`;
    } else if (validTab === "achievements") {
      tabBody = `<section class="hltv-tab-section"><div class="section-heading"><div><span>HISTÓRICO DE TORNEIOS</span><h2>Colocações em campeonatos</h2></div></div>${history.length ? `<div class="hltv-achievements-table"><header><span>Colocação</span><span>Campeonato</span><span>Equipe</span><span>Ano</span></header>${history.map(({ event, team }) => {
        const place = playerEventPlacement(event, team);
        const logo = tournamentMeta.get(event.id)?.logo;
        return `<div class="hltv-ach-row">
          <span class="hltv-place-badge ${place.cls}">${place.rank === 1 ? "🏆 " : place.rank === 2 ? "🥈 " : place.rank === 3 ? "🥉 " : ""}${escapeHtml(place.label)}</span>
          <a class="hltv-ach-event" href="#campeonato/${encodeURIComponent(event.id)}/overview"><span class="hltv-ach-logo">${logo ? `<img src="${escapeHtml(logo)}" alt="" />` : `<i>${escapeHtml(entityInitials(event.name))}</i>`}</span><b>${escapeHtml(event.name)}</b><small>${categoryLabel(event.category)}</small></a>
          <a class="hltv-ach-team" href="#time/${encodeURIComponent(team)}"><i>${teamBadge(team)}</i><span>${escapeHtml(team)}</span></a>
          <time>${event.year}</time>
        </div>`;
      }).join("")}</div>` : `<div class="empty compact"><b>Nenhum campeonato registrado</b></div>`}</section>`;
    } else if (validTab === "trophies") {
      tabBody = `<section class="hltv-tab-section">
        <div class="section-heading"><div><span>GALERIA OFICIAL</span><h2>Troféus Oficiais (${officialWins.length})</h2></div></div>
        ${officialWins.length ? `<div class="hltv-trophy-gallery">${officialWins.map((ev) => {
          const logo = tournamentMeta.get(ev.id)?.logo;
          return `<a class="hltv-trophy-card ${ev.category === "major" ? "major" : ""}" href="#campeonato/${encodeURIComponent(ev.id)}/overview"><div class="hltv-trophy-art">${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(ev.name)}" />` : `<i>${ev.category === "major" ? "♛" : "★"}</i>`}</div><div><span class="lt-badge">${ev.category === "major" ? "MAJOR" : "OFICIAL"}</span><b>${escapeHtml(ev.name)}</b><small>${ev.year} · ${escapeHtml(ev.champion)}</small></div></a>`;
        }).join("")}</div>` : `<div class="empty compact"><b>Nenhum troféu oficial conquistado ainda</b></div>`}
        ${resenhaWins.length ? `
          <div class="section-heading spaced"><div><span>RESENHA · NÃO CONTA COMO TÍTULO OFICIAL</span><h2>Torneios Resenha (${resenhaWins.length})</h2></div></div>
          <div class="hltv-trophy-gallery">${resenhaWins.map((ev) => {
            const logo = tournamentMeta.get(ev.id)?.logo;
            return `<a class="hltv-trophy-card resenha" href="#campeonato/${encodeURIComponent(ev.id)}/overview"><div class="hltv-trophy-art">${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(ev.name)}" />` : `<i>✦</i>`}</div><div><span class="lt-badge is-resenha">RESENHA</span><b>${escapeHtml(ev.name)}</b><small>${ev.year} · ${escapeHtml(ev.champion)}</small></div></a>`;
          }).join("")}</div>` : ""}
        <div class="section-heading spaced"><div><span>RECONHECIMENTOS INDIVIDUAIS</span><h2>Prêmios & Medalhas (${awards.length})</h2></div></div>
        ${awards.length ? `<div class="hltv-awards-gallery">
          ${mvpAwards.length ? `<article class="hltv-award-card mvp hltv-mvp-summary-card">
            <span class="hltv-award-emblem mvp-coin">
              <img class="hltv-mvp-medal" src="./assets/brands/hltpc-mvp-medal.png" alt="Medalha MVP HLTPC" />
              <em class="hltv-mvp-count">${mvpAwards.length}</em>
            </span>
            <div class="hltv-mvp-summary-copy">
              <b>${mvpAwards.length}× Medalha MVP HLTPC</b>
              <div class="hltv-mvp-event-list">
                ${mvpAwards.map(({ event }) => `<a href="#campeonato/${encodeURIComponent(event.id)}/overview">${escapeHtml(event.name)} · ${event.year}${event.category === "major" ? " ★" : ""}</a>`).join("")}
              </div>
            </div>
          </article>` : ""}
          ${mvpResenhaAwards.length ? `<article class="hltv-award-card mvp-resenha hltv-mvp-summary-card">
            <span class="hltv-award-emblem mvp-coin is-resenha">
              ${awardMedalMarkup(awardDetails.mvp_resenha)}
              <em class="hltv-mvp-count is-resenha">${mvpResenhaAwards.length}</em>
            </span>
            <div class="hltv-mvp-summary-copy">
              <b>${mvpResenhaAwards.length}× Medalha MVP Resenha</b>
              <div class="hltv-mvp-event-list">
                ${mvpResenhaAwards.map(({ event }) => `<a href="#campeonato/${encodeURIComponent(event.id)}/overview">${escapeHtml(event.name)} · ${event.year}</a>`).join("")}
              </div>
            </div>
          </article>` : ""}
          ${otherAwards.map(({ event, details }) => `<a class="hltv-award-card ${details.className} ${event.category === "major" ? "major" : ""}" href="#campeonato/${encodeURIComponent(event.id)}/overview"><span class="hltv-award-emblem">${awardMedalMarkup(details, event)}</span><div><b>${escapeHtml(details.label)}</b><small>${escapeHtml(event.name)} · ${event.year}</small></div></a>`).join("")}
        </div>` : `<div class="empty compact"><b>Nenhum prêmio individual registrado ainda</b></div>`}
        ${(() => {
          const top10List = annualTop10ForPlayer(player);
          return top10List.length ? `
          <div class="section-heading spaced"><div><span>TOP 10 DO ANO</span><h2>Presenças no Top 10 HLTPC (${top10List.length})</h2></div><a href="#rankings/awards">Ver Hall da Fama →</a></div>
          <div class="hltv-top10-badges-grid">${top10List.map((item) => `
            <a class="hltv-top10-badge-card rank-${item.rank <= 3 ? item.rank : "other"}" href="#rankings/awards">
              <strong class="hltv-top10-rank">#${item.rank}</strong>
              <div>
                <span class="lt-badge">TOP 10 · ${item.year}</span>
                <b>${escapeHtml(item.team)}</b>
                <small>${escapeHtml(item.tag)}</small>
              </div>
            </a>`).join("")}</div>` : "";
        })()}
        ${playerAnnualAwards.length ? `
          <div class="section-heading spaced"><div><span>PREMIAÇÃO ANUAL HLTPC</span><h2>HLTPC Annual Awards (${playerAnnualAwards.length})</h2></div><a href="#rankings/awards">Ver Hall da Fama →</a></div>
          <div class="hltv-annual-awards-grid">${playerAnnualAwards.map(({ year, meta, entry }) => `
            <a class="hltv-annual-award-card" href="#rankings/awards">
              <span class="hltv-annual-trophy"><img src="${escapeHtml(meta.trophy)}" alt="${escapeHtml(meta.label)}" loading="lazy" /></span>
              <div>
                <span class="lt-badge">${year}</span>
                <b>${escapeHtml(meta.label)}</b>
                <small>${entry.detail ? escapeHtml(entry.detail) : escapeHtml(meta.short)}</small>
              </div>
            </a>`).join("")}</div>` : ""}
      </section>`;
    } else if (validTab === "stickers") {
      tabBody = `<section class="hltv-tab-section"><div class="section-heading"><div><span>COLEÇÃO OFICIAL DE MAJOR</span><h2>Stickers de ${escapeHtml(player)}</h2></div></div>${stickerGalleryMarkup(playerStickers, player)}</section>`;
    } else if (validTab === "deep") {
      tabBody = `<section class="hltv-tab-section"><div id="playerDeepStatsHost"></div></section>`;
    } else if (validTab === "news") {
      tabBody = `<section class="hltv-tab-section"><div class="section-heading"><div><span>COBERTURA HLTPC</span><h2>Notícias relacionadas</h2></div></div>${relatedNews.length ? `<div class="news-list">${newsMarkup(relatedNews)}</div>` : `<div class="empty compact"><b>Nenhuma notícia cita ${escapeHtml(player)} diretamente ainda</b></div>`}</section>`;
    } else if (validTab === "cs2") {
      tabBody = `<section class="hltv-tab-section"><div class="section-heading"><div><span>DIA A DIA × CAMPEONATOS</span><h2>CS2, Leetify & FACEIT</h2></div></div><div id="playerExternalCs"></div></section>`;
    }

    document.querySelector("#playerProfile").innerHTML = `<a class="profile-back" href="#jogadores">← Voltar aos jogadores</a>
      <article class="hltv-player-hero">
        <div class="hltv-hero-portrait">
          ${meta.photo ? `<img src="${escapeHtml(meta.photo)}" alt="${escapeHtml(player)}" />` : `<span>${escapeHtml(player.slice(0, 2).toUpperCase())}</span>`}
        </div>
        <div class="hltv-hero-info">
          <div class="hltv-hero-top">
            <div class="hltv-hero-identity">
              <span class="hltv-hero-kicker">PERFIL DE ATLETA HLTPC</span>
              <h1>${escapeHtml(player)}</h1>
              ${current ? `<div class="hltv-hero-last-team"><small>Último time jogado</small><a class="hltv-hero-team-pill" href="#time/${encodeURIComponent(current.team)}"><i>${teamBadge(current.team)}</i><b>${escapeHtml(current.team)}</b></a></div>` : ""}
              ${window.HLTPCRoles?.renderRoleHeroStrip ? window.HLTPCRoles.renderRoleHeroStrip(getResolvedPlayerRoles(player, s)) : ""}
            </div>
            ${trophyIcons ? `<div class="hltv-hero-trophies" aria-label="Troféus e medalhas">${trophyIcons}</div>` : ""}
          </div>
          <div class="hltv-hero-meta-grid">
            <div><small>RATING CARREIRA</small><strong class="rating ${s.rating ? ratingTone(s.rating) : "mid"}">${s.rating ? s.rating.toFixed(2) : "—"}</strong></div>
            <div><small>TÍTULOS OFICIAIS</small><b>${officialTitles}</b></div>
            <div class="is-major-stat"><small>MAJORS</small><b>${majorTitles}</b></div>
            <div><small>PARTICIPAÇÕES</small><b>${history.length}</b></div>
          </div>
        </div>
      </article>
      ${profileTabs}
      <div class="hltv-profile-stage lt-fade-in">${tabBody}</div>`;

    if (validTab === "info") {
      if (career.events.length) bindPlayerCareerChart(document.querySelector("#playerProfile"), career.events);
    } else if (validTab === "deep") {
      window.HLTPCDeepStats?.mountPlayerDeepStats(document.querySelector("#playerDeepStatsHost"), {
        player,
        playerMetaObj: meta,
        careerSummary: s,
        careerEvents: career.events,
        matches: data.matches,
        helpers: { canonicalPublicPlayer, mapAssetKey, mapLabel, mapIconImg, ratingTone, playerAvatar }
      });
    } else if (validTab === "stickers") {
      bindStickerZoom(document.querySelector("#playerProfile"));
    } else if (validTab === "cs2") {
      loadExternalCsProfile(document.querySelector("#playerExternalCs"), player, meta.steamId, career);
    }
  }

  let activeTeamQuery = "";
  const teamFilters = {
    officialTitle: false,
    majorTitle: false,
    resenhaTitle: false,
    hasDemo: false,
    years: new Set()
  };

  function countActiveTeamFilters() {
    let n = teamFilters.years.size;
    if (teamFilters.officialTitle) n += 1;
    if (teamFilters.majorTitle) n += 1;
    if (teamFilters.resenhaTitle) n += 1;
    if (teamFilters.hasDemo) n += 1;
    return n;
  }

  function resetAllTeamFilters() {
    activeTeamQuery = "";
    teamFilters.officialTitle = false;
    teamFilters.majorTitle = false;
    teamFilters.resenhaTitle = false;
    teamFilters.hasDemo = false;
    teamFilters.years.clear();
    const input = document.querySelector("#teamSearch");
    if (input) input.value = "";
    renderTeamFilterPanel();
    renderTeams("");
  }

  function teamHasDemo(teamName) {
    return data.matches.some((m) => (m.teamA === teamName || m.teamB === teamName) && (m.maps || []).some((mp) => mp.replayKey));
  }

  function renderTeamFilterPanel() {
    const panel = document.querySelector("#teamFilterPanel");
    if (!panel) return;
    const allYears = [...new Set(data.tournaments.map((ev) => String(ev.year)).filter(Boolean))].sort((a, b) => Number(b) - Number(a));
    panel.innerHTML = `
      <div class="dir-filter-grid">
        <div class="dir-filter-group">
          <h4>CONQUISTAS</h4>
          <div class="dir-check-list is-col">
            <label class="dir-check"><input type="checkbox" data-tf-flag="officialTitle" ${teamFilters.officialTitle ? "checked" : ""} /><span>Com título oficial</span></label>
            <label class="dir-check"><input type="checkbox" data-tf-flag="majorTitle" ${teamFilters.majorTitle ? "checked" : ""} /><span>Campeão de Major</span></label>
            <label class="dir-check"><input type="checkbox" data-tf-flag="resenhaTitle" ${teamFilters.resenhaTitle ? "checked" : ""} /><span>Campeão Resenha</span></label>
          </div>
        </div>
        <div class="dir-filter-group">
          <h4>TEMPORADA</h4>
          <div class="dir-check-list">
            ${allYears.map((y) => `
              <label class="dir-check">
                <input type="checkbox" data-tf-year="${escapeHtml(y)}" ${teamFilters.years.has(y) ? "checked" : ""} />
                <span>${escapeHtml(y)}</span>
              </label>`).join("")}
          </div>
        </div>
        <div class="dir-filter-group">
          <h4>DEMOS</h4>
          <div class="dir-check-list is-col">
            <label class="dir-check"><input type="checkbox" data-tf-flag="hasDemo" ${teamFilters.hasDemo ? "checked" : ""} /><span>Com demo analisada</span></label>
          </div>
        </div>
      </div>
      <div class="dir-filter-foot">
        <button type="button" class="dir-clear-btn" data-tf-clear>Limpar filtros</button>
      </div>`;

    panel.querySelectorAll("[data-tf-flag]").forEach((el) => {
      el.addEventListener("change", () => {
        teamFilters[el.dataset.tfFlag] = el.checked;
        renderTeams(activeTeamQuery);
      });
    });
    panel.querySelectorAll("[data-tf-year]").forEach((el) => {
      el.addEventListener("change", () => {
        if (el.checked) teamFilters.years.add(el.dataset.tfYear);
        else teamFilters.years.delete(el.dataset.tfYear);
        renderTeams(activeTeamQuery);
      });
    });
    panel.querySelector("[data-tf-clear]")?.addEventListener("click", resetAllTeamFilters);
  }

  function renderTeamActiveChips() {
    const chipsHost = document.querySelector("#teamActiveChips");
    const badge = document.querySelector("#teamFilterBadge");
    const count = countActiveTeamFilters();
    if (badge) { badge.textContent = String(count); badge.hidden = count === 0; }
    if (!chipsHost) return;
    if (count === 0) { chipsHost.hidden = true; chipsHost.innerHTML = ""; return; }
    const chips = [];
    if (teamFilters.officialTitle) chips.push(`<button type="button" class="dir-chip" data-rm-tf-flag="officialTitle">Com título oficial ×</button>`);
    if (teamFilters.majorTitle) chips.push(`<button type="button" class="dir-chip" data-rm-tf-flag="majorTitle">Major ×</button>`);
    if (teamFilters.resenhaTitle) chips.push(`<button type="button" class="dir-chip" data-rm-tf-flag="resenhaTitle">Resenha ×</button>`);
    if (teamFilters.hasDemo) chips.push(`<button type="button" class="dir-chip" data-rm-tf-flag="hasDemo">Com demo ×</button>`);
    teamFilters.years.forEach((y) => chips.push(`<button type="button" class="dir-chip" data-rm-tf-year="${escapeHtml(y)}">${escapeHtml(y)} ×</button>`));
    chips.push(`<button type="button" class="dir-chip is-clear" data-rm-tf-all>Limpar tudo</button>`);
    chipsHost.innerHTML = chips.join("");
    chipsHost.hidden = false;
    chipsHost.querySelectorAll("[data-rm-tf-flag]").forEach((b) => b.addEventListener("click", () => { teamFilters[b.dataset.rmTfFlag] = false; renderTeamFilterPanel(); renderTeams(activeTeamQuery); }));
    chipsHost.querySelectorAll("[data-rm-tf-year]").forEach((b) => b.addEventListener("click", () => { teamFilters.years.delete(b.dataset.rmTfYear); renderTeamFilterPanel(); renderTeams(activeTeamQuery); }));
    chipsHost.querySelector("[data-rm-tf-all]")?.addEventListener("click", resetAllTeamFilters);
  }

  function renderTeams(search = activeTeamQuery) {
    activeTeamQuery = search;
    const normalized = search.trim().toLocaleLowerCase("pt-BR");
    const allOrgs = [...teams.entries()].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
    const organizations = allOrgs.filter(([team, appearances]) => {
      const titles = officialEvents.filter((event) => event.champion === team);
      const majors = titles.filter((event) => event.category === "major");
      const resenhas = data.tournaments.filter((event) => isResenhaEvent(event) && event.champion === team);
      if (teamFilters.officialTitle && titles.length < 1) return false;
      if (teamFilters.majorTitle && majors.length < 1) return false;
      if (teamFilters.resenhaTitle && resenhas.length < 1) return false;
      if (teamFilters.hasDemo && !teamHasDemo(team)) return false;
      if (teamFilters.years.size && !appearances.some((a) => teamFilters.years.has(String(a.event.year)))) return false;
      if (!normalized) return true;
      const inTeam = team.toLocaleLowerCase("pt-BR").includes(normalized);
      const inRoster = appearances.some((a) => (a.players || []).some((p) => p.toLocaleLowerCase("pt-BR").includes(normalized)));
      return inTeam || inRoster;
    });
    renderTeamActiveChips();
    const countEl = document.querySelector("#teamResultCount");
    if (countEl) countEl.textContent = `${organizations.length} de ${allOrgs.length}`;
    const host = document.querySelector("#teams");
    if (!host) return;
    if (!organizations.length) {
      host.innerHTML = `<div class="empty lt-empty"><b>Nenhum time encontrado</b><p>Ajuste os filtros ou limpe a busca.</p><button type="button" class="lt-btn lt-btn-ghost" data-reset-teams>Limpar filtros</button></div>`;
      host.querySelector("[data-reset-teams]")?.addEventListener("click", resetAllTeamFilters);
      return;
    }
    host.innerHTML = organizations.map(([team, appearances]) => {
      const history = [...appearances].sort(byNewest);
      const titles = officialEvents.filter((event) => event.champion === team).length;
      return `<a class="profile-card team-card" href="#time/${encodeURIComponent(team)}">
        <div class="team-card-head"><span>${teamBadge(team)}</span><div><h3>${escapeHtml(team)}</h3><p class="profile-meta">${history.length} participaç${history.length === 1 ? "ão" : "ões"} · ${titles} título${titles === 1 ? "" : "s"}</p></div></div>
        <ul class="history">${history.map(({ event, players }) => `<li><b>${event.year} · ${escapeHtml(event.name)}</b>${players.map(escapeHtml).join(" · ")}</li>`).join("")}</ul>
      </a>`;
    }).join("");
  }

  function renderTeamProfile(team, tab = "overview") {
    const appearances = [...(teams.get(team) || [])].sort(byNewest);
    const latest = appearances[0];
    const titles = officialEvents.filter((event) => event.champion === team);
    const resenhaTitles = resenhaEvents.filter((event) => event.champion === team);
    const majors = titles.filter((event) => event.category === "major");
    const totalTitlesDisplay = titles.length + resenhaTitles.length;
    const validTab = ["overview", "stats", "matches", "events", "achievements", "stickers"].includes(tab) ? tab : "overview";
    const base = `#time/${encodeURIComponent(team)}`;
    const teamStickers = stickerSetsForTeam(team);
    const totalTeamStickers = teamStickers.reduce((sum, set) => sum + set.items.length, 0);
    const teamMatches = data.matches.filter((match) => [match.teamA, match.teamB, ...(match.teams || [])].includes(team));
    const roster = latest?.players || [];
    const rosterCards = roster.length
      ? `<div class="lt-team-roster-grid">${roster.map((player) => {
        const playerData = playerMeta.get(player) || {};
        const pTitles = officialTitleCount(player);
        const pEvents = (playerHistory.get(player) || []).length;
        return `<a class="lt-roster-card" href="#jogador/${encodeURIComponent(player)}"><div class="lt-roster-photo">${playerData.photo ? `<img src="${escapeHtml(playerData.photo)}" alt="${escapeHtml(player)}" loading="lazy" />` : `<span>${escapeHtml(player.slice(0, 2).toUpperCase())}</span>`}</div><div class="lt-roster-info"><b>${escapeHtml(player)}</b><small>${pEvents} ediç${pEvents === 1 ? "ão" : "ões"} · ${pTitles} título${pTitles === 1 ? "" : "s"}</small></div></a>`;
      }).join("")}</div>`
      : `<div class="empty compact"><b>Elenco ainda não cadastrado</b>Nenhum jogador foi vinculado à última edição desta equipe.</div>`;
    const teamAnnualAwards = annualAwardsForTeam(team);
    const eventLogoMarkup = (ev) => {
      const logo = tournamentMeta.get(ev.id)?.logo || tournamentMeta.get(ev.name)?.logo || "";
      if (logo) return `<img src="${escapeHtml(logo)}" alt="${escapeHtml(ev.name)}" loading="lazy" />`;
      return `<span>${escapeHtml(entityInitials(ev.name))}</span>`;
    };
    const teamHeaderTrophies = [...titles, ...resenhaTitles].map((ev) => {
      const logo = tournamentMeta.get(ev.id)?.logo || tournamentMeta.get(ev.name)?.logo || "";
      const isRes = isResenhaEvent(ev);
      const cls = isRes ? "resenha" : ev.category === "major" ? "major" : "official";
      return `<a class="hltv-trophy-chip ${cls}" href="#campeonato/${encodeURIComponent(ev.id)}/overview" title="${isRes ? "Título Resenha" : "Campeão"} · ${escapeHtml(ev.name)} ${ev.year}">${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(ev.name)}" />` : `<i>${ltIcon("trophy")}</i>`}${isRes ? `<span class="hltv-trophy-resenha-tag" title="Campeonato Resenha">R</span>` : ""}</a>`;
    }).join("");
    const tabs = `<nav class="team-tabs lt-nav-tabs"><a class="${validTab === "overview" ? "active" : ""}" href="${base}/overview">${ltIcon("general")}<span>Visão geral</span></a><a class="${validTab === "stats" ? "active" : ""}" href="${base}/stats">${ltIcon("activity")}<span>Estatísticas</span></a><a class="${validTab === "matches" ? "active" : ""}" href="${base}/matches">${ltIcon("openings")}<span>Partidas (${teamMatches.length})</span></a><a class="${validTab === "events" ? "active" : ""}" href="${base}/events">${ltIcon("timeline")}<span>Eventos (${appearances.length})</span></a><a class="${validTab === "achievements" ? "active" : ""}" href="${base}/achievements">${ltIcon("trophy")}<span>Conquistas (${totalTitlesDisplay + teamAnnualAwards.length})</span></a>${totalTeamStickers ? `<a class="${validTab === "stickers" ? "active" : ""}" href="${base}/stickers">${ltIcon("stickers")}<span>Stickers (${totalTeamStickers})</span></a>` : ""}</nav>`;
    let body;
    if (validTab === "stats") body = `<section class="team-tab-body"><div id="teamDeepStatsHost"></div></section>`;
    else if (validTab === "matches") body = `<section class="team-tab-body"><div class="section-heading"><div><span>CONFRONTOS</span><h2>Partidas da equipe</h2></div></div>${teamMatches.length ? `<div class="event-matches">${teamMatches.map(matchMarkup).join("")}</div>` : `<div class="empty"><b>Nenhuma partida cadastrada</b>Os resultados não serão deduzidos a partir do campeão dos eventos.</div>`}</section>`;
    else if (validTab === "events") body = `<section class="team-tab-body"><div class="section-heading"><div><span>HISTÓRICO</span><h2>Campeonatos disputados</h2></div></div><div class="team-events-list">${appearances.map(({ event, players }) => {
      const isChamp = event.champion === team;
      const isRes = isResenhaEvent(event);
      const badgeCls = isChamp ? (isRes ? "is-resenha" : event.category === "major" ? "is-major" : "is-win") : "is-part";
      const badgeTxt = isChamp ? (isRes ? "CAMPEÃO RESENHA" : event.category === "major" ? "CAMPEÃO MAJOR" : "CAMPEÃO") : event.status === "ongoing" ? "EM ANDAMENTO" : "PARTICIPANTE";
      return `<article class="team-event-row ${isChamp ? "is-champ" : ""}"><span class="team-event-logo">${eventLogoMarkup(event)}</span><div class="team-event-info"><div class="team-event-top"><a class="entity-link" href="#campeonato/${encodeURIComponent(event.id)}/overview">${escapeHtml(event.name)}</a><time>${event.year}</time><span class="team-event-cat">${escapeHtml(categoryLabel(event.category))}</span></div><div class="team-event-players">${players.map((player) => `<a class="entity-link" href="#jogador/${encodeURIComponent(player)}">${escapeHtml(player)}</a>`).join(" · ")}</div></div><em class="team-event-status ${badgeCls}">${badgeTxt}</em></article>`;
    }).join("")}</div></section>`;
    else if (validTab === "achievements") {
      const renderAchCard = (event, isRes = false) => `
        <a class="team-ach-card ${isRes ? "is-resenha" : event.category === "major" ? "is-major" : "is-official"}" href="#campeonato/${encodeURIComponent(event.id)}/overview">
          <span class="team-ach-emblem">${eventLogoMarkup(event)}</span>
          <div class="team-ach-copy">
            <span class="team-ach-kicker">${isRes ? "TÍTULO RESENHA" : event.category === "major" ? "MAJOR HLTPC" : "TÍTULO OFICIAL"}</span>
            <b>${escapeHtml(event.name)}</b>
            <small>${event.year} · ${escapeHtml(categoryLabel(event.category))}</small>
          </div>
        </a>`;
      body = `<section class="team-tab-body">
        <div class="section-heading"><div><span>GALERIA DE TROFÉUS</span><h2>Títulos da equipe</h2></div></div>
        ${titles.length ? `<div class="team-achievements-v2">${titles.map((e) => renderAchCard(e, false)).join("")}</div>` : (!resenhaTitles.length ? `<div class="empty compact"><b>Nenhum título de campeonato registrado</b></div>` : "")}
        ${resenhaTitles.length ? `<div class="section-heading ${titles.length ? "spaced" : ""}"><div><span>TORNEIOS RESENHA</span><h3>Títulos Resenha</h3></div></div><div class="team-achievements-v2">${resenhaTitles.map((e) => renderAchCard(e, true)).join("")}</div>` : ""}
        ${teamAnnualAwards.length ? `<div class="section-heading spaced"><div><span>PREMIAÇÃO ANUAL HLTPC</span><h2>Team of the Year</h2></div><a href="#rankings/awards">Ver galeria Awards →</a></div><div class="hltv-annual-awards-grid">${teamAnnualAwards.map(({ year, meta }) => `<a class="hltv-annual-award-card" href="#rankings/awards"><span class="hltv-annual-trophy"><img src="${escapeHtml(meta.trophy)}" alt="${escapeHtml(meta.label)}" loading="lazy" /></span><div><span class="lt-badge">${year}</span><b>${escapeHtml(meta.label)}</b><small>Melhor equipe da temporada ${year}</small></div></a>`).join("")}</div>` : ""}
      </section>`;
    } else if (validTab === "stickers") body = `<section class="team-tab-body"><div class="section-heading"><div><span>COLEÇÃO OFICIAL DE MAJOR</span><h2>Stickers de ${escapeHtml(team)}</h2></div></div>${stickerGalleryMarkup(teamStickers, team)}</section>`;
    else body = `<section class="team-tab-body"><div class="team-overview-grid ${resenhaTitles.length ? "cols-4" : ""}"><article><small>PARTICIPAÇÕES</small><b>${appearances.length}</b><p>Edições com escalação registrada.</p></article><article><small>TÍTULOS OFICIAIS</small><b>${titles.length}</b><p>Inclui títulos Major e oficiais.</p></article><article class="major-stat"><small>MAJORS</small><b>${majors.length}</b><p>A conquista especial do HLTPC.</p></article>${resenhaTitles.length ? `<article class="resenha-stat"><small>TÍTULOS RESENHA</small><b>${resenhaTitles.length}</b><p>Campeonatos especiais da comunidade.</p></article>` : ""}</div><div class="section-heading spaced"><div><span>ELENCO · ÚLTIMA EDIÇÃO</span><h2>${escapeHtml(latest?.event.name || "Elenco")}</h2></div><a href="${base}/events">Ver histórico →</a></div>${rosterCards}</section>`;
    const subtitleParts = [
      `${appearances.length} participação${appearances.length === 1 ? "" : "ões"}`,
      `${titles.length} título${titles.length === 1 ? "" : "s"} oficia${titles.length === 1 ? "l" : "is"}`,
      majors.length ? `${majors.length} Major${majors.length === 1 ? "" : "s"}` : "",
      resenhaTitles.length ? `${resenhaTitles.length} título${resenhaTitles.length === 1 ? "" : "s"} Resenha` : ""
    ].filter(Boolean).join(" · ");
    document.querySelector("#teamProfile").innerHTML = `<a class="profile-back" href="#times">← Voltar aos times</a><section class="team-page"><header class="team-identity lt-team-header"><div class="team-header-main"><div class="entity-mark">${teamBadge(team)}</div><div><span>ORGANIZAÇÃO HLTPC</span><h1>${escapeHtml(team)}</h1><p>${subtitleParts}</p></div></div>${teamHeaderTrophies ? `<div class="team-header-trophies" aria-label="Troféus da equipe">${teamHeaderTrophies}</div>` : ""}</header>${tabs}${body}</section>`;
    if (validTab === "stickers") bindStickerZoom(document.querySelector("#teamProfile"));
    if (validTab === "stats") {
      window.HLTPCDeepStats?.mountTeamDeepStats(document.querySelector("#teamDeepStatsHost"), {
        team,
        teamMatches,
        roster,
        helpers: { mapAssetKey, mapLabel, mapIconImg }
      });
    }
  }

  function matchMarkup(match) {
    const teamA = match.teamA || match.teams?.[0] || match.slotA || "A decidir";
    const teamB = match.teamB || match.teams?.[1] || match.slotB || "A decidir";
    const stats = Array.isArray(match.statistics) ? match.statistics : [];
    const teamLink = (team, confirmed) => confirmed && teams.has(team) ? `<a class="event-team-identity" href="#time/${encodeURIComponent(team)}"><span>${teamBadge(team)}</span><strong>${escapeHtml(team)}</strong></a>` : `<span class="pending-team">${escapeHtml(team)}</span>`;
    return `<article class="event-match-card clickable-match" data-open-match="${escapeHtml(match.id)}" role="link" tabindex="0"><div class="event-match"><span>${escapeHtml(match.name || match.phase || "Partida")}${match.bestOf ? `<i>MD${match.bestOf}</i>` : ""}</span><div>${teamLink(teamA, Boolean(match.teamA))}<b>${escapeHtml(match.score || "—")}</b>${teamLink(teamB, Boolean(match.teamB))}</div><small>${escapeHtml(match.subtitle || match.date || "Data a definir")}</small></div>${match.demoInfo ? `<details class="demo-analysis"><summary><span>${stats.length ? "◉ Estatísticas disponíveis" : "◌ Extração da demo pendente"}</span><b>${escapeHtml(match.demoInfo.mapName || match.leetifyInfo?.mapName || "Mapa não identificado")} · ${match.demoInfo.rounds || match.leetifyInfo?.rounds || 0} rounds</b></summary>${stats.length ? `<div class="demo-stats"><div class="demo-stats-head"><span>Jogador</span><span>K</span><span>D</span><span>A</span><span>ADR</span><span>HS</span></div>${stats.map((player) => `<div>${playerHistory.has(player.name) ? `<a href="#jogador/${encodeURIComponent(player.name)}">${escapeHtml(player.name)}</a>` : `<strong>${escapeHtml(player.name)}</strong>`}<span>${player.kills}</span><span>${player.deaths}</span><span>${player.assists}</span><span>${player.adr ?? "—"}</span><span>${player.headshots}</span></div>`).join("")}</div>` : `<p>A data da demo foi reconhecida, mas o leitor do navegador não conseguiu extrair os números. Confira o Leetify ou o print do placar, quando disponíveis.</p>`}</details>` : ""}</article>`;
  }

  function groupStandingsRows(matches, event) {
    const blankRow = (team) => ({ team, played: 0, wins: 0, losses: 0, roundsFor: 0, roundsAgainst: 0 });
    const table = new Map((event?.entries || []).map((entry) => [entry.team, blankRow(entry.team)]));

    matches.forEach((match) => {
      const teamA = match.teamA;
      const teamB = match.teamB;
      const scores = String(match.score || "").match(/\d+/g)?.map(Number) || [];
      if (!teamA || !teamB || scores.length < 2 || scores[0] === scores[1]) return;
      if (!table.has(teamA)) table.set(teamA, blankRow(teamA));
      if (!table.has(teamB)) table.set(teamB, blankRow(teamB));
      const rowA = table.get(teamA);
      const rowB = table.get(teamB);
      rowA.played += 1;
      rowB.played += 1;
      rowA.roundsFor += scores[0];
      rowA.roundsAgainst += scores[1];
      rowB.roundsFor += scores[1];
      rowB.roundsAgainst += scores[0];
      if (scores[0] > scores[1]) {
        rowA.wins += 1;
        rowB.losses += 1;
      } else {
        rowB.wins += 1;
        rowA.losses += 1;
      }
    });

    return [...table.values()]
      .map((row) => ({ ...row, roundDiff: row.roundsFor - row.roundsAgainst }))
      .sort((a, b) => b.wins - a.wins || b.roundDiff - a.roundDiff || b.roundsFor - a.roundsFor || a.team.localeCompare(b.team, "pt-BR"));
  }

  function groupStandingsMarkup(matches, event, hasSemifinal = false) {
    const rows = groupStandingsRows(matches, event);
    if (!rows.length) return "";
    const isThreeTeamFormat = rows.length === 3 && hasSemifinal;
    return `<section class="hltv-standings-card">
      <header class="hltv-subhead">
        <div><span>CLASSIFICAÇÃO</span><h4>Tabela da fase de grupos</h4></div>
        <small>Campanha · desempate por saldo de rounds</small>
      </header>
      <div class="hltv-standings-scroll">
        <div class="hltv-standings-head">
          <span>#</span><span>Equipe</span><span title="Jogos">J</span><span title="Vitórias e derrotas">V–D</span><span title="Rounds pró e contra">Rounds</span><span title="Saldo de rounds">Saldo</span>
        </div>
        ${rows.map((row, index) => {
          const zone = isThreeTeamFormat ? (index === 0 ? "zone-final" : "zone-semi") : (index < 2 ? "zone-final" : "");
          const zoneLabel = isThreeTeamFormat ? (index === 0 ? "Final" : "Semifinal") : "";
          return `<div class="hltv-standing-row ${zone}">
            <strong class="hltv-standing-pos">${index + 1}</strong>
            <a class="hltv-standing-team" href="#time/${encodeURIComponent(row.team)}">
              <i>${teamBadge(row.team)}</i>
              <b>${escapeHtml(row.team)}</b>
              ${zoneLabel ? `<em class="hltv-zone-pill ${zone}">${zoneLabel}</em>` : ""}
            </a>
            <span class="hltv-standing-num">${row.played}</span>
            <strong class="hltv-standing-record">${row.wins}–${row.losses}</strong>
            <span class="hltv-standing-rounds">${row.roundsFor}–${row.roundsAgainst}</span>
            <strong class="hltv-standing-diff ${row.roundDiff > 0 ? "positive" : row.roundDiff < 0 ? "negative" : ""}">${row.roundDiff > 0 ? "+" : ""}${row.roundDiff}</strong>
          </div>`;
        }).join("")}
      </div>
      ${isThreeTeamFormat ? `<footer class="hltv-standings-legend"><span><i class="dot-final"></i>1º lugar: vaga direta na Grande Final</span><span><i class="dot-semi"></i>2º e 3º lugar: disputam a Semifinal</span></footer>` : ""}
    </section>`;
  }

  function eventBracketMarkup(matches, event) {
    const groups = matches.filter((match) => match.round === "group");
    const quarters = matches.filter((match) => match.round === "quarterfinal");
    const semifinals = matches.filter((match) => match.round === "semifinal");
    const finals = matches.filter((match) => match.round === "final");

    const bracketMatchCard = (match, isFinal = false) => {
      const teamA = match.teamA || match.slotA || "A decidir";
      const teamB = match.teamB || match.slotB || "A decidir";
      const scores = String(match.score || "").match(/\d+/g) || [];
      const hasScore = scores.length >= 2;
      const winner = match.winner || (hasScore ? (Number(scores[0]) > Number(scores[1]) ? teamA : Number(scores[1]) > Number(scores[0]) ? teamB : "") : "");
      const rowHtml = (team, confirmed, score) => {
        const isWinner = Boolean(winner && winner === team);
        const isLoser = Boolean(winner && winner !== team);
        return `<div class="hltv-br-team ${isWinner ? "is-win" : isLoser ? "is-loss" : ""}">
          <span class="hltv-br-logo">${confirmed && teams.has(team) ? teamBadge(team) : "?"}</span>
          ${confirmed && teams.has(team) ? `<span class="hltv-br-name">${escapeHtml(team)}</span>` : `<span class="hltv-br-name is-tbd">${escapeHtml(team)}</span>`}
          <strong class="hltv-br-score">${score ?? "—"}</strong>
        </div>`;
      };
      const metaLeft = match.subtitle && match.subtitle !== "Data a definir" ? match.subtitle : (isFinal ? "Grande Final" : (match.name || "Confronto"));
      return `<article class="hltv-br-card ${isFinal ? "is-final" : ""} clickable-match" data-open-match="${escapeHtml(match.id)}" role="link" tabindex="0">
        <div class="hltv-br-meta"><span>${escapeHtml(metaLeft)}</span><em>MD${match.bestOf || 3}</em></div>
        ${rowHtml(teamA, Boolean(match.teamA), scores[0])}
        ${rowHtml(teamB, Boolean(match.teamB), scores[1])}
      </article>`;
    };

    // Constrói chave de Playoffs real estilo HLTV com conectores ortogonais
    let playoffsHtml = "";
    if (quarters.length || semifinals.length || finals.length) {
      let bracketInner = "";
      // Caso especial de 3 times (1º dos grupos avança direto + 1 Semifinal -> 1 Grande Final)
      if (!quarters.length && semifinals.length === 1 && finals.length === 1) {
        const semi = semifinals[0];
        const finalMatch = finals[0];
        const semiTeams = new Set([semi.teamA, semi.teamB].filter(Boolean));
        const standings = groups.length ? groupStandingsRows(groups, event) : [];
        const byeTeam = [finalMatch.teamA, finalMatch.teamB].find((t) => t && !semiTeams.has(t)) || standings[0]?.team || "1º da fase de grupos";
        const byeConfirmed = Boolean(byeTeam && teams.has(byeTeam));
        const byeCard = `<article class="hltv-br-card is-bye">
          <div class="hltv-br-meta"><span>1º na fase de grupos</span><em>Vaga direta</em></div>
          <div class="hltv-br-team is-win">
            <span class="hltv-br-logo">${byeConfirmed ? teamBadge(byeTeam) : "1º"}</span>
            <span class="hltv-br-name">${escapeHtml(byeTeam)}</span>
            <strong class="hltv-br-bye-tag">BYE</strong>
          </div>
          <div class="hltv-br-team is-bye-slot">
            <span class="hltv-br-name is-tbd">Avança direto à Grande Final</span>
          </div>
        </article>`;

        bracketInner = `
          <div class="hltv-bracket-tree cols-2">
            <div class="hltv-br-col">
              <div class="hltv-br-col-head"><b>Semifinal & Seed #1</b></div>
              <div class="hltv-br-col-body is-pair">
                <div class="hltv-br-slot is-top">${byeCard}</div>
                <div class="hltv-br-slot is-bottom">${bracketMatchCard(semi, false)}</div>
              </div>
            </div>
            <div class="hltv-br-connector" aria-hidden="true">
              <span class="conn-top"></span>
              <span class="conn-mid"></span>
              <span class="conn-bot"></span>
            </div>
            <div class="hltv-br-col">
              <div class="hltv-br-col-head"><b>Grande Final</b></div>
              <div class="hltv-br-col-body is-single">
                <div class="hltv-br-slot">${bracketMatchCard(finalMatch, true)}</div>
              </div>
            </div>
          </div>`;
      } else if (!quarters.length && semifinals.length === 2 && finals.length === 1) {
        bracketInner = `
          <div class="hltv-bracket-tree cols-2">
            <div class="hltv-br-col">
              <div class="hltv-br-col-head"><b>Semifinais</b></div>
              <div class="hltv-br-col-body is-pair">
                <div class="hltv-br-slot is-top">${bracketMatchCard(semifinals[0], false)}</div>
                <div class="hltv-br-slot is-bottom">${bracketMatchCard(semifinals[1], false)}</div>
              </div>
            </div>
            <div class="hltv-br-connector" aria-hidden="true">
              <span class="conn-top"></span>
              <span class="conn-mid"></span>
              <span class="conn-bot"></span>
            </div>
            <div class="hltv-br-col">
              <div class="hltv-br-col-head"><b>Grande Final</b></div>
              <div class="hltv-br-col-body is-single">
                <div class="hltv-br-slot">${bracketMatchCard(finals[0], true)}</div>
              </div>
            </div>
          </div>`;
      } else {
        const cols = [];
        if (quarters.length) cols.push({ title: "Quartas de final", items: quarters, isFinal: false });
        if (semifinals.length) cols.push({ title: semifinals.length > 1 ? "Semifinais" : "Semifinal", items: semifinals, isFinal: false });
        if (finals.length) cols.push({ title: "Grande Final", items: finals, isFinal: true });
        bracketInner = `<div class="hltv-bracket-tree cols-${cols.length} ${cols.length === 1 ? "is-only-final" : ""}">${cols.map((col, idx) => `
          ${idx > 0 ? `<div class="hltv-br-connector is-simple" aria-hidden="true"><span class="conn-mid"></span></div>` : ""}
          <div class="hltv-br-col">
            <div class="hltv-br-col-head"><b>${col.title}</b></div>
            <div class="hltv-br-col-body ${col.items.length === 1 ? "is-single" : "is-pair"}">
              ${col.items.map((m) => `<div class="hltv-br-slot">${bracketMatchCard(m, col.isFinal)}</div>`).join("")}
            </div>
          </div>`).join("")}</div>`;
      }

      playoffsHtml = `<section class="hltv-stage-panel">
        <header class="hltv-stage-header">
          <div><span>CHAVEAMENTO</span><h3>Playoffs</h3></div>
          
        </header>
        <div class="hltv-bracket-canvas">${bracketInner}</div>
      </section>`;
    }

    // Fase de grupos limpa e organizada (tabela + jogos agrupados por turno)
    let groupStageHtml = "";
    if (groups.length) {
      const renderGroupRow = (match, index) => {
        const teamA = match.teamA || match.slotA || "A decidir";
        const teamB = match.teamB || match.slotB || "A decidir";
        const scores = String(match.score || "").match(/\d+/g) || [];
        const hasScore = scores.length >= 2;
        const winner = match.winner || (hasScore ? (Number(scores[0]) > Number(scores[1]) ? teamA : Number(scores[1]) > Number(scores[0]) ? teamB : "") : "");
        const aWin = Boolean(winner && winner === teamA);
        const bWin = Boolean(winner && winner === teamB);
        const mapName = match.demoInfo?.mapName ? mapLabel(match.demoInfo.mapName) : (match.maps?.[0]?.name || "");
        return `<article class="hltv-gm-row clickable-match" data-open-match="${escapeHtml(match.id)}" role="link" tabindex="0">
          <div class="hltv-gm-tag">
            <b>J${index + 1}</b>
            ${mapName ? `<span>${escapeHtml(mapName)}</span>` : `<span>MD${match.bestOf || 1}</span>`}
          </div>
          <div class="hltv-gm-matchup">
            <div class="hltv-gm-side a ${aWin ? "is-win" : bWin ? "is-loss" : ""}">
              <span>${escapeHtml(teamA)}</span>
              <i>${match.teamA && teams.has(teamA) ? teamBadge(teamA) : "?"}</i>
            </div>
            <div class="hltv-gm-score">
              <b class="${aWin ? "is-win" : ""}">${scores[0] ?? "—"}</b>
              <em>:</em>
              <b class="${bWin ? "is-win" : ""}">${scores[1] ?? "—"}</b>
            </div>
            <div class="hltv-gm-side b ${bWin ? "is-win" : aWin ? "is-loss" : ""}">
              <i>${match.teamB && teams.has(teamB) ? teamBadge(teamB) : "?"}</i>
              <span>${escapeHtml(teamB)}</span>
            </div>
          </div>
          <span class="hltv-gm-arrow" aria-hidden="true">→</span>
        </article>`;
      };

      const splitRounds = groups.length === 6;
      const matchesListHtml = splitRounds
        ? `<div class="hltv-gm-rounds">
            <div class="hltv-gm-round-col">
              <header><span>1º TURNO</span><small>Jogos 1–3 · MD1</small></header>
              <div class="hltv-gm-list">${groups.slice(0, 3).map((m, i) => renderGroupRow(m, i)).join("")}</div>
            </div>
            <div class="hltv-gm-round-col">
              <header><span>2º TURNO</span><small>Jogos 4–6 · MD1</small></header>
              <div class="hltv-gm-list">${groups.slice(3, 6).map((m, i) => renderGroupRow(m, i + 3)).join("")}</div>
            </div>
          </div>`
        : `<div class="hltv-gm-list is-single-col">${groups.map((m, i) => renderGroupRow(m, i)).join("")}</div>`;

      groupStageHtml = `<section class="hltv-stage-panel">
        <header class="hltv-stage-header">
          <div><span>PRIMEIRA FASE</span><h3>Fase de grupos</h3></div>
          <small>${groups.length} partida${groups.length === 1 ? "" : "s"} MD1</small>
        </header>
        <div class="hltv-group-body">
          ${groupStandingsMarkup(groups, event, semifinals.length > 0)}
          <div class="hltv-gm-section">
            <div class="hltv-subhead is-plain"><div><span>CONFRONTOS</span><h4>Partidas da fase de grupos</h4></div></div>
            ${matchesListHtml}
          </div>
        </div>
      </section>`;
    }

    return `<div class="event-competition">${playoffsHtml}${groupStageHtml}</div>`;
  }

  function tournamentMatchSummary(match, label, emptyText) {
    if (!match) return `<article class="event-overview-match empty-match"><span>${label}</span><b>${emptyText}</b><small>Aguardando atualização do formato.</small></article>`;
    const scores = String(match.score || "").match(/\d+/g) || [];
    const score = scores.length ? `${scores[0]} <i>:</i> ${scores[1]}` : "×";
    const matchName = match.name || "Partida";
    const descriptor = /\bMD\d\b/i.test(matchName) ? matchName : `${matchName} · MD${match.bestOf || 1}`;
    return `<article class="event-overview-match clickable-match" data-open-match="${escapeHtml(match.id)}" role="link" tabindex="0"><header><span>${label}</span><time>${escapeHtml(match.subtitle || "Data a definir")}</time></header><div><div class="event-overview-team"><span>${teamBadge(match.teamA)}</span><a class="event-overview-team-name" href="#time/${encodeURIComponent(match.teamA)}">${escapeHtml(match.teamA)}</a></div><strong>${score}</strong><div class="event-overview-team is-right"><a class="event-overview-team-name" href="#time/${encodeURIComponent(match.teamB)}">${escapeHtml(match.teamB)}</a><span>${teamBadge(match.teamB)}</span></div></div><footer>${escapeHtml(descriptor)}<em>Abrir partida →</em></footer></article>`;
  }

  const numberOrZero = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
  const parsedScore = (value) => {
    const scores = String(value || "").match(/\d+/g)?.map(Number) || [];
    return scores.length >= 2 ? scores.slice(0, 2) : [];
  };

  function statisticalSlices(match) {
    const maps = (match.maps || []).filter((map) => Array.isArray(map.statistics) && map.statistics.length);
    if (maps.length) return maps.map((map) => {
      const score = parsedScore(map.score);
      const rounds = numberOrZero(map.rounds || map.demoInfo?.rounds || map.leetifyInfo?.rounds) || (score.length ? score[0] + score[1] : 0);
      return { statistics: map.statistics, rounds };
    });
    const score = parsedScore(match.score);
    const rounds = numberOrZero(match.demoInfo?.rounds || match.leetifyInfo?.rounds) || (Number(match.bestOf || 1) === 1 && score.length ? score[0] + score[1] : 0);
    return Array.isArray(match.statistics) && match.statistics.length ? [{ statistics: match.statistics, rounds }] : [];
  }

  function tournamentPlayerStatistics(matches) {
    const players = new Map();
    matches.forEach((match) => statisticalSlices(match).forEach((slice) => slice.statistics.forEach((record) => {
      const name = canonicalPublicPlayer(record.name || record.demoName, record.steamid || record.steam64Id);
      const key = `${name}::${record.team || ""}`;
      if (!players.has(key)) players.set(key, { name, team: record.team || "Sem equipe", matchIds: new Set(), kills: 0, deaths: 0, assists: 0, headshots: 0, damage: 0, shots: 0, hits: 0, headHits: 0, utilityDamage: 0, openingKills: 0, openingDeaths: 0, multiKill2: 0, multiKill3: 0, multiKill4: 0, multiKill5: 0, rounds: 0, kastTotal: 0, kastRounds: 0, ratingTotal: 0, ratingRounds: 0 });
      const row = players.get(key);
      const rounds = slice.rounds || numberOrZero(record.rounds);
      row.matchIds.add(match.id);
      row.kills += numberOrZero(record.kills);
      row.deaths += numberOrZero(record.deaths);
      row.assists += numberOrZero(record.assists);
      row.headshots += numberOrZero(record.headshots);
      row.shots += numberOrZero(record.shots);
      row.hits += numberOrZero(record.hits);
      row.headHits += numberOrZero(record.headHits);
      row.utilityDamage += numberOrZero(record.utilityDamage);
      row.openingKills += numberOrZero(record.openingKills);
      row.openingDeaths += numberOrZero(record.openingDeaths);
      row.multiKill2 += numberOrZero(record.multiKill2);
      row.multiKill3 += numberOrZero(record.multiKill3);
      row.multiKill4 += numberOrZero(record.multiKill4);
      row.multiKill5 += numberOrZero(record.multiKill5);
      row.rounds += rounds;
      row.damage += numberOrZero(record.damage) || (numberOrZero(record.adr) * rounds);
      if (numberOrZero(record.kast) > 0 && rounds) { row.kastTotal += numberOrZero(record.kast) * rounds; row.kastRounds += rounds; }
      if (numberOrZero(record.rating) > 0) { const weight = rounds || 1; row.ratingTotal += numberOrZero(record.rating) * weight; row.ratingRounds += weight; }
    })));
    return [...players.values()].map((row) => ({
      ...row,
      matches: row.matchIds.size,
      adr: row.rounds ? row.damage / row.rounds : 0,
      hs: row.kills ? (row.headshots / row.kills) * 100 : 0,
      kd: row.deaths ? row.kills / row.deaths : row.kills,
      kpr: row.rounds ? row.kills / row.rounds : 0,
      dpr: row.rounds ? row.deaths / row.rounds : 0,
      apr: row.rounds ? row.assists / row.rounds : 0,
      accuracy: row.shots ? (row.hits / row.shots) * 100 : null,
      headAccuracy: row.hits ? (row.headHits / row.hits) * 100 : null,
      openingSuccess: row.openingKills + row.openingDeaths ? (row.openingKills / (row.openingKills + row.openingDeaths)) * 100 : null,
      utilityPerRound: row.rounds ? row.utilityDamage / row.rounds : 0,
      multiKillRounds: row.multiKill2 + row.multiKill3 + row.multiKill4 + row.multiKill5,
      kast: row.kastRounds ? row.kastTotal / row.kastRounds : null,
      rating: row.ratingRounds ? row.ratingTotal / row.ratingRounds : 0
    })).sort((a, b) => b.rating - a.rating || (b.kills - b.deaths) - (a.kills - a.deaths) || b.kills - a.kills);
  }

  function tournamentTeamStatistics(event, matches) {
    const participating = matches.length ? [...new Set(matches.flatMap((match) => [match.teamA, match.teamB]).filter(Boolean))] : event.entries.map((entry) => entry.team);
    const rows = new Map(participating.map((team) => [team, { team, series: 0, wins: 0, losses: 0, mapsWon: 0, mapsLost: 0, roundsFor: 0, roundsAgainst: 0, kills: 0, deaths: 0, assists: 0, damage: 0, playerRounds: 0, ratingTotal: 0, ratingRounds: 0 }]));
    const ensure = (team) => {
      if (!rows.has(team)) rows.set(team, { team, series: 0, wins: 0, losses: 0, mapsWon: 0, mapsLost: 0, roundsFor: 0, roundsAgainst: 0, kills: 0, deaths: 0, assists: 0, damage: 0, playerRounds: 0, ratingTotal: 0, ratingRounds: 0 });
      return rows.get(team);
    };
    matches.forEach((match) => {
      const teamA = ensure(match.teamA);
      const teamB = ensure(match.teamB);
      const seriesScore = parsedScore(match.score);
      if (seriesScore.length) {
        teamA.series += 1; teamB.series += 1;
        if (seriesScore[0] > seriesScore[1]) { teamA.wins += 1; teamB.losses += 1; }
        else if (seriesScore[1] > seriesScore[0]) { teamB.wins += 1; teamA.losses += 1; }
      }
      const mapScores = (match.maps || []).map((map) => parsedScore(map.score)).filter((score) => score.length);
      if (!mapScores.length && Number(match.bestOf || 1) === 1 && seriesScore.length) mapScores.push(seriesScore);
      mapScores.forEach(([scoreA, scoreB]) => {
        teamA.roundsFor += scoreA; teamA.roundsAgainst += scoreB;
        teamB.roundsFor += scoreB; teamB.roundsAgainst += scoreA;
        if (scoreA > scoreB) { teamA.mapsWon += 1; teamB.mapsLost += 1; }
        else if (scoreB > scoreA) { teamB.mapsWon += 1; teamA.mapsLost += 1; }
      });
      statisticalSlices(match).forEach((slice) => slice.statistics.forEach((record) => {
        const team = ensure(record.team || "Sem equipe");
        team.kills += numberOrZero(record.kills);
        team.deaths += numberOrZero(record.deaths);
        team.assists += numberOrZero(record.assists);
        const playerRounds = slice.rounds || numberOrZero(record.rounds);
        team.playerRounds += playerRounds;
        team.damage += numberOrZero(record.damage) || numberOrZero(record.adr) * playerRounds;
        if (numberOrZero(record.rating) > 0) { const weight = playerRounds || 1; team.ratingTotal += numberOrZero(record.rating) * weight; team.ratingRounds += weight; }
      }));
    });
    return [...rows.values()].map((row) => ({ ...row, roundDiff: row.roundsFor - row.roundsAgainst, kdDiff: row.kills - row.deaths, adr: row.playerRounds ? row.damage / row.playerRounds : 0, rating: row.ratingRounds ? row.ratingTotal / row.ratingRounds : 0 })).sort((a, b) => b.wins - a.wins || b.roundDiff - a.roundDiff || b.mapsWon - a.mapsWon || a.team.localeCompare(b.team, "pt-BR"));
  }

  const LT_ICONS = {
    general: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>`,
    timeline: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>`,
    aim: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></svg>`,
    activity: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`,
    utility: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c2.5 3.5 6 6.5 6 11a6 6 0 1 1-12 0c0-4.5 3.5-7.5 6-11z"/></svg>`,
    openings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
    multikills: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>`,
    teams: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
    trophy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0V4zM7 6H4v2a3 3 0 0 0 3 3m10-5h3v2a3 3 0 0 1-3 3"/></svg>`,
    stickers: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z"/><path d="M15 3v6h6"/><path d="M10 13l1.2 2.4L14 15.8l-2 1.9.5 2.7-2.5-1.3-2.5 1.3.5-2.7-2-1.9 2.8-.4L10 13Z"/></svg>`
  };

  function ltIcon(name) {
    return `<span class="lt-icon" aria-hidden="true">${LT_ICONS[name] || LT_ICONS.general}</span>`;
  }

  function playerComparisonMarkup(rows) {
    if (rows.length < 2) return `<div class="empty compact"><b>Comparação indisponível</b>São necessários dados de pelo menos dois jogadores neste recorte.</div>`;
    const options = rows.map((row, index) => `<option value="${index}">${escapeHtml(row.name)} · ${escapeHtml(row.team)}</option>`).join("");
    return `<section class="player-comparison lt-panel"><header><div><span>COMPARATIVO H2H</span><h3>Jogador contra jogador</h3></div><small>Barras espelhadas com destaque automático para quem lidera cada estatística.</small></header><div class="comparison-selectors"><label>Jogador A<select id="comparisonPlayerA">${options}</select></label><b>VS</b><label>Jogador B<select id="comparisonPlayerB">${options}</select></label></div><div class="comparison-identities" id="comparisonIdentities"></div><div class="lt-h2h-bars" id="playerComparisonChart"></div></section>`;
  }

  function playerHighlightsMarkup(rows) {
    if (!rows.length) return "";
    const byAdr = [...rows].sort((a, b) => b.adr - a.adr)[0];
    const byDiff = [...rows].sort((a, b) => (b.kills - b.deaths) - (a.kills - a.deaths))[0];
    const byHs = [...rows].filter((r) => r.kills > 0).sort((a, b) => b.hs - a.hs)[0];
    const byKast = [...rows].filter((r) => r.kast !== null).sort((a, b) => b.kast - a.kast)[0];
    const cards = [
      { label: "MAIOR RATING", icon: "trophy", tone: "gold", row: rows[0], value: rows[0].rating ? rows[0].rating.toFixed(2) : "—", pct: Math.min(100, (numberOrZero(rows[0].rating) / 1.8) * 100) },
      { label: "MAIOR ADR", icon: "activity", tone: "cyan", row: byAdr, value: byAdr.adr ? byAdr.adr.toFixed(1) : "—", pct: Math.min(100, (numberOrZero(byAdr.adr) / 130) * 100) },
      { label: "MELHOR SALDO", icon: "openings", tone: "emerald", row: byDiff, value: `${byDiff.kills - byDiff.deaths > 0 ? "+" : ""}${byDiff.kills - byDiff.deaths}`, pct: Math.min(100, Math.max(20, 50 + (byDiff.kills - byDiff.deaths) * 1.4)) },
      ...(byHs ? [{ label: "MAIOR HS%", icon: "aim", tone: "amber", row: byHs, value: `${byHs.hs.toFixed(1)}%`, pct: Math.min(100, byHs.hs) }] : []),
      ...(byKast ? [{ label: "MAIOR KAST", icon: "teams", tone: "violet", row: byKast, value: `${byKast.kast.toFixed(1)}%`, pct: Math.min(100, byKast.kast) }] : [])
    ];
    return `<div class="statistics-highlights lt-leaders-grid">${cards.map(({ label, icon, tone, row, value, pct }) => {
      const meta = playerMeta.get(row.name) || {};
      const dash = 113.1;
      const offset = dash - (dash * Math.max(6, Math.min(100, pct))) / 100;
      return `<article class="lt-leader-card tone-${tone}"><header>${ltIcon(icon)}<span>${label}</span></header><div class="lt-leader-main"><div class="lt-leader-ring"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" class="track"/><circle cx="22" cy="22" r="18" class="fill" style="stroke-dasharray:${dash};stroke-dashoffset:${offset.toFixed(1)}"/></svg><div class="lt-leader-avatar">${mediaImage(meta.photo, row.name, entityInitials(row.name))}</div></div><div class="lt-leader-copy"><b>${escapeHtml(value)}</b><a href="#jogador/${encodeURIComponent(row.name)}/statistics">${escapeHtml(row.name)}</a><small>${escapeHtml(row.team)}</small></div></div></article>`;
    }).join("")}</div>`;
  }

  function bindPlayerComparison(rows) {
    const selectA = document.querySelector("#comparisonPlayerA");
    const selectB = document.querySelector("#comparisonPlayerB");
    const chart = document.querySelector("#playerComparisonChart");
    if (!selectA || !selectB || !chart || rows.length < 2) return;
    if (chart.dataset.bound === "true") return;
    chart.dataset.bound = "true";
    if (selectA.value === selectB.value) selectB.value = "1";
    const metrics = [
      { label: "Rating", key: "rating", floorMax: 1.5, digits: 2 },
      { label: "ADR", key: "adr", floorMax: 110, digits: 1 },
      { label: "K/D", key: "kd", floorMax: 1.8, digits: 2 },
      { label: "Kills / round", key: "kpr", floorMax: 1.0, digits: 2 },
      { label: "Assist. / round", key: "apr", floorMax: 0.4, digits: 2 },
      { label: "Mortes / round", key: "dpr", floorMax: 0.9, digits: 2, lowerIsBetter: true },
      { label: "KAST", key: "kast", floorMax: 100, digits: 1, suffix: "%", nullable: true },
      { label: "Headshots", key: "hs", floorMax: 100, digits: 1, suffix: "%" }
    ];
    if (rows.some((row) => row.headAccuracy !== null)) metrics.push({ label: "Precisão na cabeça", key: "headAccuracy", floorMax: 100, digits: 1, suffix: "%", nullable: true });
    if (rows.some((row) => row.openingSuccess !== null)) metrics.push({ label: "Opening duels", key: "openingSuccess", floorMax: 100, digits: 1, suffix: "%", nullable: true });
    const render = () => {
      if (selectA.value === selectB.value) selectB.value = selectA.value === "0" ? "1" : "0";
      const first = rows[Number(selectA.value)] || rows[0];
      const second = rows[Number(selectB.value)] || rows[1];
      const identities = document.querySelector("#comparisonIdentities");
      if (identities) identities.innerHTML = [
        { row: first, side: "a", label: "JOGADOR A" },
        { row: second, side: "b", label: "JOGADOR B" }
      ].map(({ row, side, label }) => { const meta = playerMeta.get(row.name) || {}; return `<article class="comparison-identity player-${side}"><span>${mediaImage(meta.photo, row.name, entityInitials(row.name))}</span><div><small>${label}</small><b>${escapeHtml(row.name)}</b><em>${escapeHtml(row.team)}</em></div></article>`; }).join("");
      chart.innerHTML = metrics.map((metric) => {
        const valueA = metric.nullable && first[metric.key] === null ? null : numberOrZero(first[metric.key]);
        const valueB = metric.nullable && second[metric.key] === null ? null : numberOrZero(second[metric.key]);
        const scaleMax = Math.max(metric.floorMax, valueA ?? 0, valueB ?? 0, 0.01);
        const pctA = valueA === null ? 0 : Math.max(4, Math.min(100, (valueA / scaleMax) * 100));
        const pctB = valueB === null ? 0 : Math.max(4, Math.min(100, (valueB / scaleMax) * 100));
        const aWins = valueA !== null && valueB !== null && (metric.lowerIsBetter ? valueA < valueB : valueA > valueB);
        const bWins = valueA !== null && valueB !== null && (metric.lowerIsBetter ? valueB < valueA : valueB > valueA);
        const formatted = (value) => value === null ? "—" : `${value.toFixed(metric.digits)}${metric.suffix || ""}`;
        return `<div class="lt-h2h-row"><strong class="val-a ${aWins ? "winner" : ""}">${formatted(valueA)}</strong><div class="bar-a"><i style="width:${pctA.toFixed(1)}%" class="${aWins ? "winner" : ""}"></i></div><span class="lt-h2h-label">${metric.label}${metric.lowerIsBetter ? " <small>(menor é melhor)</small>" : ""}</span><div class="bar-b"><i style="width:${pctB.toFixed(1)}%" class="${bWins ? "winner" : ""}"></i></div><strong class="val-b ${bWins ? "winner" : ""}">${formatted(valueB)}</strong></div>`;
      }).join("");
    };
    selectA.addEventListener("change", render);
    selectB.addEventListener("change", render);
    render();
  }

  const dashboardMetricGroups = {
    aim: [
      { key: "hs", label: "HS kill", suffix: "%", digits: 1 },
      { key: "headAccuracy", label: "Head accuracy", suffix: "%", digits: 1, nullable: true },
      { key: "accuracy", label: "Precisão geral", suffix: "%", digits: 1, nullable: true },
      { key: "kpr", label: "Kills / round", digits: 2 }
    ],
    activity: [
      { key: "rating", label: "Rating", digits: 2 },
      { key: "adr", label: "ADR", digits: 1 },
      { key: "kd", label: "K/D", digits: 2 },
      { key: "kpr", label: "Kills / round", digits: 2 },
      { key: "apr", label: "Assistências / round", digits: 2 },
      { key: "dpr", label: "Mortes / round", digits: 2, lowerIsBetter: true },
      { key: "kast", label: "KAST", suffix: "%", digits: 1, nullable: true }
    ],
    utility: [
      { key: "utilityDamage", label: "Dano utilitário", digits: 0 },
      { key: "utilityPerRound", label: "Dano utilitário / round", digits: 2 }
    ],
    openings: [
      { key: "openingKills", label: "Opening kills", digits: 0 },
      { key: "openingDeaths", label: "Opening deaths", digits: 0, lowerIsBetter: true },
      { key: "openingSuccess", label: "Sucesso em openings", suffix: "%", digits: 1, nullable: true },
      { key: "openingDiff", label: "Saldo de openings", digits: 0, signed: true }
    ],
    multikills: [
      { key: "multiKillRounds", label: "Rounds multi-kill", digits: 0 },
      { key: "multiKill2", label: "2K", digits: 0 },
      { key: "multiKill3", label: "3K", digits: 0 },
      { key: "multiKill4", label: "4K", digits: 0 },
      { key: "multiKill5", label: "Ace / 5K", digits: 0 }
    ],
    teams: [
      { key: "rating", label: "Rating médio", digits: 2 },
      { key: "adr", label: "ADR", digits: 1 },
      { key: "wins", label: "Séries vencidas", digits: 0 },
      { key: "roundDiff", label: "Saldo de rounds", digits: 0, signed: true },
      { key: "kdDiff", label: "Saldo K–D", digits: 0, signed: true }
    ]
  };

  function enrichedPlayerRows(matches) {
    return tournamentPlayerStatistics(matches).map((row) => ({ ...row, openingDiff: row.openingKills - row.openingDeaths }));
  }

  function metricValueAvailable(row, metric) {
    return !(metric.nullable && row[metric.key] === null) && Number.isFinite(Number(row[metric.key]));
  }

  function formattedMetric(value, metric) {
    if (!Number.isFinite(Number(value))) return "—";
    const numeric = Number(value);
    return `${metric.signed && numeric > 0 ? "+" : ""}${numeric.toFixed(metric.digits ?? 1)}${metric.suffix || ""}`;
  }

  function metricDashboardMarkup(rows, title, description, metrics, emptyText) {
    const available = metrics.filter((metric) => rows.some((row) => metricValueAvailable(row, metric) && Number(row[metric.key]) !== 0));
    if (!rows.length || !available.length) return `<div class="advanced-empty"><span>DADOS AVANÇADOS</span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(emptyText)}</p><small>Reprocesse uma demo no painel para preencher este módulo. O site não estima valores ausentes.</small></div>`;
    return `<section class="metric-dashboard"><header><div><span>DASHBOARD HLTPC</span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p></div><label>Métrica<select data-dashboard-metric>${available.map((metric) => `<option value="${metric.key}">${escapeHtml(metric.label)}</option>`).join("")}</select></label></header><div class="metric-leaderboard" data-dashboard-bars></div></section>`;
  }

  function bindMetricDashboard(scope, rows, metrics, identityKey = "name") {
    const select = scope?.querySelector("[data-dashboard-metric]");
    const target = scope?.querySelector("[data-dashboard-bars]");
    if (!select || !target) return;
    const render = () => {
      const metric = metrics.find((item) => item.key === select.value) || metrics[0];
      const available = rows.filter((row) => metricValueAvailable(row, metric));
      const ordered = [...available].sort((a, b) => metric.lowerIsBetter ? Number(a[metric.key]) - Number(b[metric.key]) : Number(b[metric.key]) - Number(a[metric.key]));
      const absoluteMax = Math.max(...ordered.map((row) => Math.abs(Number(row[metric.key]))), 1);
      target.innerHTML = ordered.map((row, index) => {
        const value = Number(row[metric.key]);
        const width = Math.max(value === 0 ? 1 : 5, Math.min(100, (Math.abs(value) / absoluteMax) * 100));
        const identity = row[identityKey];
        const avatar = identityKey === "team" ? teamBadge(identity) : mediaImage((playerMeta.get(identity) || {}).photo, identity, entityInitials(identity));
        const href = identityKey === "team" ? `#time/${encodeURIComponent(identity)}` : `#jogador/${encodeURIComponent(identity)}/statistics`;
        return `<article class="metric-bar-row"><span>${String(index + 1).padStart(2, "0")}</span><i>${avatar}</i><a href="${href}">${escapeHtml(identity)}<small>${identityKey === "team" ? `${row.wins || 0}–${row.losses || 0} em séries` : escapeHtml(row.team || "")}</small></a><div><b style="width:${width}%"></b></div><strong>${formattedMetric(value, metric)}</strong></article>`;
      }).join("");
    };
    select.addEventListener("change", render);
    render();
  }

  function activityScatterMarkup(rows) {
    if (!rows.length) return "";
    const valid = rows.filter((r) => r.adr > 0 || r.rating > 0);
    if (!valid.length) return "";
    const minAdr = Math.max(0, Math.floor((Math.min(...valid.map((r) => r.adr)) - 10) / 10) * 10);
    const maxAdr = Math.ceil((Math.max(...valid.map((r) => r.adr)) + 10) / 10) * 10;
    const minRating = Math.max(0, Math.floor((Math.min(...valid.map((r) => r.rating)) - 0.12) * 10) / 10);
    const maxRating = Math.ceil((Math.max(...valid.map((r) => r.rating)) + 0.12) * 10) / 10;
    const avgAdr = valid.reduce((s, r) => s + r.adr, 0) / valid.length;
    const avgRating = valid.reduce((s, r) => s + r.rating, 0) / valid.length;
    const padL = 74, padR = 46, padT = 36, padB = 48;
    const plotW = 900 - padL - padR;
    const plotH = 340 - padT - padB;
    const mapX = (v) => padL + ((v - minAdr) / Math.max(1, maxAdr - minAdr)) * plotW;
    const mapY = (v) => padT + plotH - ((v - minRating) / Math.max(0.1, maxRating - minRating)) * plotH;
    const avgX = mapX(avgAdr);
    const avgY = mapY(avgRating);

    const placed = [];
    const points = valid.map((row, index) => {
      const cx = mapX(row.adr);
      const cy = mapY(row.rating);
      const alignRight = cx > 760;
      let ly = cy + 4;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const clash = placed.find((p) => Math.abs(p.x - cx) < 92 && Math.abs(p.y - ly) < 16);
        if (!clash) break;
        ly += attempt % 2 === 0 ? -15 : 15;
      }
      ly = Math.max(padT + 12, Math.min(padT + plotH - 6, ly));
      placed.push({ x: cx, y: ly });
      const lx = alignRight ? cx - 13 : cx + 13;
      const anchor = alignRight ? "end" : "start";
      const cls = row.rating >= avgRating && row.adr >= avgAdr ? "top" : "";
      return `<a href="#jogador/${encodeURIComponent(row.name)}/statistics"><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${index < 3 ? 9 : 7}" class="${cls}"><title>${escapeHtml(row.name)} (${escapeHtml(row.team)}) · ${row.adr.toFixed(1)} ADR · ${row.rating.toFixed(2)} rating</title></circle><text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}">${escapeHtml(row.name)}</text></a>`;
    }).join("");

    const yTicks = [minRating, (minRating + maxRating) / 2, maxRating].map((v) => `<text class="scatter-tick" x="${padL - 10}" y="${(mapY(v) + 4).toFixed(1)}" text-anchor="end">${v.toFixed(2)}</text>`).join("");
    const xTicks = [minAdr, Math.round((minAdr + maxAdr) / 2), maxAdr].map((v) => `<text class="scatter-tick" x="${mapX(v).toFixed(1)}" y="${padT + plotH + 20}" text-anchor="middle">${v}</text>`).join("");

    return `<section class="scatter-panel lt-panel"><header><div><span>MAPA DE IMPACTO</span><h3>ADR × Rating</h3></div><small>Média do recorte: ${avgAdr.toFixed(1)} ADR · ${avgRating.toFixed(2)} Rating · clique no ponto para abrir o perfil</small></header><svg viewBox="0 0 900 340" role="img" aria-label="Comparação entre ADR e rating"><g class="scatter-grid"><line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}"></line><line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}"></line><line class="scatter-avg" x1="${avgX.toFixed(1)}" y1="${padT}" x2="${avgX.toFixed(1)}" y2="${padT + plotH}"></line><line class="scatter-avg" x1="${padL}" y1="${avgY.toFixed(1)}" x2="${padL + plotW}" y2="${avgY.toFixed(1)}"></line></g><text class="scatter-quadrant" x="${padL + plotW - 8}" y="${padT + 16}" text-anchor="end">ELITE (ALTO ADR + RATING)</text><text class="scatter-quadrant" x="${padL + 8}" y="${padT + plotH - 8}" text-anchor="start">ABAIXO DA MÉDIA</text><text class="axis-y" x="16" y="24">RATING</text><text class="axis-x" x="${padL + plotW}" y="330" text-anchor="end">ADR</text>${yTicks}${xTicks}${points}</svg></section>`;
  }

  function timelineDashboardMarkup(rows) {
    if (!rows.length) return `<div class="empty compact"><b>Evolução indisponível</b>Nenhuma partida com estatísticas foi encontrada neste recorte.</div>`;
    const options = rows.map((row, index) => `<option value="${index}">${escapeHtml(row.name)} · ${escapeHtml(row.team)}</option>`).join("");
    return `<section class="timeline-dashboard"><header><div><span>EVOLUÇÃO POR PARTIDA</span><h3>Linha de desempenho</h3><p>Compare a sequência real de partidas registradas no campeonato.</p></div><div><label>Jogador<select data-timeline-player>${options}</select></label><label>Métrica<select data-timeline-metric><option value="rating">Rating</option><option value="adr">ADR</option><option value="kd">K/D</option><option value="kpr">Kills / round</option><option value="kast">KAST</option></select></label></div></header><div class="timeline-chart" data-timeline-chart></div></section>`;
  }

  function bindTimelineDashboard(scope, matches, rows) {
    const playerSelect = scope?.querySelector("[data-timeline-player]");
    const metricSelect = scope?.querySelector("[data-timeline-metric]");
    const target = scope?.querySelector("[data-timeline-chart]");
    if (!playerSelect || !metricSelect || !target) return;
    const metrics = { rating: { label: "Rating", digits: 2 }, adr: { label: "ADR", digits: 1 }, kd: { label: "K/D", digits: 2 }, kpr: { label: "K/R", digits: 2 }, kast: { label: "KAST", digits: 1, suffix: "%" } };
    const render = () => {
      const selected = rows[Number(playerSelect.value)] || rows[0];
      const metric = metrics[metricSelect.value] || metrics.rating;
      const points = matches.map((match) => {
        const row = enrichedPlayerRows([match]).find((candidate) => candidate.name === selected.name);
        const value = row?.[metricSelect.value];
        return row && Number.isFinite(Number(value)) ? { match, value: Number(value) } : null;
      }).filter(Boolean);
      if (!points.length) { target.innerHTML = `<div class="empty compact"><b>Sem pontos para esta combinação</b>Escolha outra métrica ou jogador.</div>`; return; }
      const maximum = Math.max(...points.map((point) => point.value), 1);
      const minimum = Math.min(...points.map((point) => point.value), 0);
      const spread = maximum - minimum || 1;
      const coords = points.map((point, index) => ({ ...point, x: points.length === 1 ? 450 : 70 + (index / (points.length - 1)) * 760, y: 260 - ((point.value - minimum) / spread) * 190 }));
      const polyline = coords.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
      const avgVal = points.reduce((s, p) => s + p.value, 0) / points.length;
      const area = `${coords[0].x.toFixed(1)},260 ${polyline} ${coords[coords.length - 1].x.toFixed(1)},260`;
      target.innerHTML = `<div class="timeline-summary"><b>${escapeHtml(selected.name)}</b><span>${metric.label} · ${points.length} partida${points.length === 1 ? "" : "s"} · Média ${formattedMetric(avgVal, metric)} · Pico ${formattedMetric(maximum, metric)}</span></div><svg viewBox="0 0 900 330" role="img" aria-label="Evolução de ${escapeHtml(selected.name)}"><defs><linearGradient id="ltTimelineGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#efb449" stop-opacity="0.32"/><stop offset="100%" stop-color="#efb449" stop-opacity="0.01"/></linearGradient></defs><g class="timeline-grid"><line x1="70" y1="70" x2="830" y2="70"></line><line x1="70" y1="165" x2="830" y2="165"></line><line x1="70" y1="260" x2="830" y2="260"></line></g><text class="scatter-tick" x="60" y="74" text-anchor="end">${formattedMetric(maximum, metric)}</text><text class="scatter-tick" x="60" y="169" text-anchor="end">${formattedMetric((maximum + minimum) / 2, metric)}</text><text class="scatter-tick" x="60" y="264" text-anchor="end">${formattedMetric(minimum, metric)}</text>${coords.length > 1 ? `<polygon points="${area}" fill="url(#ltTimelineGrad)"></polygon>` : ""}<polyline points="${polyline}"></polyline>${coords.map((point, index) => `<g><circle cx="${point.x}" cy="${point.y}" r="7"><title>${escapeHtml(point.match.name || `Partida ${index + 1}`)} · ${formattedMetric(point.value, metric)}</title></circle><text class="point-value" x="${point.x}" y="${point.y - 14}">${formattedMetric(point.value, metric)}</text><text class="point-label" x="${point.x}" y="294">${escapeHtml((point.match.name || `J${index + 1}`).replace(/Fase de grupos · /i, "").slice(0, 18))}</text></g>`).join("")}</svg>`;
    };
    playerSelect.addEventListener("change", render);
    metricSelect.addEventListener("change", render);
    render();
  }

  function playerStatsTableMarkup(playerRows) {
    if (!playerRows.length) return `<div class="empty compact"><b>Sem estatísticas individuais neste recorte</b>O placar continua válido, mas nenhuma fonte anexada retornou dados de jogadores.</div>`;
    return `<div class="lt-table-block" data-sortable-player-table><div class="lt-table-headbar"><div><span>DETALHAMENTO COMPLETO</span><h3>Todos os jogadores</h3></div><label class="lt-inline-search"><span class="sr-only">Filtrar jogadores</span><input type="search" placeholder="Filtrar jogador ou time…" data-stats-table-search /></label></div><div class="tournament-stats-scroll"><div class="tournament-stats-table player-stats-table lt-sortable-table" data-stats-table-body></div></div></div>`;
  }

  function bindSortablePlayerStats(scope, rows) {
    const host = scope?.querySelector("[data-sortable-player-table]");
    if (!host) return;
    const body = host.querySelector("[data-stats-table-body]");
    const searchInput = host.querySelector("[data-stats-table-search]");
    const signed = (v) => `${v > 0 ? "+" : ""}${v}`;
    let sortKey = "rating";
    let sortDir = "desc";
    let query = "";

    const cols = [
      { key: "name", label: "Jogador", text: true },
      { key: "matches", label: "J" },
      { key: "rounds", label: "R" },
      { key: "kills", label: "K–D" },
      { key: "assists", label: "A" },
      { key: "diff", label: "+/−" },
      { key: "kd", label: "K/D" },
      { key: "kpr", label: "K/R" },
      { key: "dpr", label: "D/R" },
      { key: "damage", label: "Dano" },
      { key: "adr", label: "ADR" },
      { key: "hs", label: "HS%" },
      { key: "kast", label: "KAST" },
      { key: "rating", label: "Rating" }
    ];

    const valueOf = (row, key) => {
      if (key === "diff") return row.kills - row.deaths;
      if (key === "name") return row.name;
      return row[key] ?? -Infinity;
    };

    const render = () => {
      const q = query.trim().toLocaleLowerCase("pt-BR");
      const filtered = rows
        .filter((r) => !q || r.name.toLocaleLowerCase("pt-BR").includes(q) || r.team.toLocaleLowerCase("pt-BR").includes(q))
        .sort((a, b) => {
          const av = valueOf(a, sortKey);
          const bv = valueOf(b, sortKey);
          const cmp = typeof av === "string" ? av.localeCompare(bv, "pt-BR") : Number(av) - Number(bv);
          return sortDir === "asc" ? cmp : -cmp;
        });

      const header = `<header>${cols.map((c) => `<button type="button" class="lt-sort-col ${sortKey === c.key ? "active" : ""}" data-sort-col="${c.key}">${c.label}${sortKey === c.key ? ` <i>${sortDir === "asc" ? "↑" : "↓"}</i>` : ""}</button>`).join("")}</header>`;
      const list = filtered.length ? filtered.map((row, index) => {
        const meta = playerMeta.get(row.name) || {};
        const diff = row.kills - row.deaths;
        return `<div class="lt-player-row"><span class="stats-player"><i>${String(index + 1).padStart(2, "0")}</i><em class="lt-mini-avatar">${mediaImage(meta.photo, row.name, entityInitials(row.name))}</em><b>${playerHistory.has(row.name) ? `<a href="#jogador/${encodeURIComponent(row.name)}/statistics">${escapeHtml(row.name)}</a>` : escapeHtml(row.name)}<small>${teams.has(row.team) ? `<a href="#time/${encodeURIComponent(row.team)}">${escapeHtml(row.team)}</a>` : escapeHtml(row.team)}</small></b></span><span>${row.matches}</span><span>${row.rounds || "—"}</span><strong>${row.kills}–${row.deaths}</strong><span>${row.assists}</span><span class="${diff > 0 ? "positive" : diff < 0 ? "negative" : ""}">${signed(diff)}</span><span>${row.kd.toFixed(2)}</span><span>${row.rounds ? row.kpr.toFixed(2) : "—"}</span><span>${row.rounds ? row.dpr.toFixed(2) : "—"}</span><span>${row.damage ? Math.round(row.damage).toLocaleString("pt-BR") : "—"}</span><span>${row.rounds ? row.adr.toFixed(1) : "—"}</span><span>${row.kills ? `${row.hs.toFixed(1)}%` : "—"}</span><span>${row.kast === null ? "—" : `${row.kast.toFixed(1)}%`}</span><strong class="rating ${ratingTone(row.rating)}">${row.rating ? row.rating.toFixed(2) : "—"}</strong></div>`;
      }).join("") : `<div class="empty compact"><b>Nenhum jogador encontrado para “${escapeHtml(query)}”</b></div>`;
      body.innerHTML = header + list;
      body.querySelectorAll("[data-sort-col]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = btn.dataset.sortCol;
          if (sortKey === next) sortDir = sortDir === "desc" ? "asc" : "desc";
          else { sortKey = next; sortDir = next === "name" || next === "dpr" ? "asc" : "desc"; }
          render();
        });
      });
    };

    searchInput?.addEventListener("input", () => { query = searchInput.value; render(); });
    render();
  }

  function multikillsBreakdownMarkup(rows) {
    const withData = rows.filter((r) => r.multiKillRounds > 0).sort((a, b) => b.multiKillRounds - a.multiKillRounds || b.multiKill5 - a.multiKill5 || b.multiKill4 - a.multiKill4);
    if (!withData.length) return "";
    return `<div class="tournament-stats-scroll lt-breakdown-wrap"><div class="tournament-stats-table lt-breakdown-table"><header><span>Jogador</span><span>Total</span><span>2K</span><span>3K</span><span>4K</span><span>Ace (5K)</span></header>${withData.map((r, i) => `<div><span class="stats-player"><i>${String(i + 1).padStart(2, "0")}</i><b><a href="#jogador/${encodeURIComponent(r.name)}/statistics">${escapeHtml(r.name)}</a><small>${escapeHtml(r.team)}</small></b></span><strong>${r.multiKillRounds}</strong><span>${r.multiKill2}</span><span>${r.multiKill3}</span><span>${r.multiKill4}</span><strong class="${r.multiKill5 ? "positive" : ""}">${r.multiKill5}</strong></div>`).join("")}</div></div>`;
  }

  function openingsBreakdownMarkup(rows) {
    const withData = rows.filter((r) => r.openingKills + r.openingDeaths > 0).sort((a, b) => b.openingDiff - a.openingDiff || b.openingKills - a.openingKills);
    if (!withData.length) return "";
    return `<div class="tournament-stats-scroll lt-breakdown-wrap"><div class="tournament-stats-table lt-breakdown-table"><header><span>Jogador</span><span>FK</span><span>FD</span><span>Saldo</span><span>Sucesso</span><span>Rounds</span></header>${withData.map((r, i) => `<div><span class="stats-player"><i>${String(i + 1).padStart(2, "0")}</i><b><a href="#jogador/${encodeURIComponent(r.name)}/statistics">${escapeHtml(r.name)}</a><small>${escapeHtml(r.team)}</small></b></span><strong>${r.openingKills}</strong><span>${r.openingDeaths}</span><span class="${r.openingDiff > 0 ? "positive" : r.openingDiff < 0 ? "negative" : ""}">${r.openingDiff > 0 ? "+" : ""}${r.openingDiff}</span><strong>${r.openingSuccess !== null ? `${r.openingSuccess.toFixed(1)}%` : "—"}</strong><span>${r.rounds || "—"}</span></div>`).join("")}</div></div>`;
  }

  function teamStatsTableMarkup(teamRows) {
    const signed = (value) => `${value > 0 ? "+" : ""}${value}`;
    return `<div class="tournament-stats-scroll"><div class="tournament-stats-table team-stats-table"><header><span>Equipe</span><span>Séries</span><span>Campanha</span><span>Mapas</span><span>Rounds</span><span>SR</span><span>K–D–A</span><span>ADR</span><span>Rating</span></header>${teamRows.map((row, index) => `<div><span class="stats-team"><i>${String(index + 1).padStart(2, "0")}</i><span>${teamBadge(row.team)}</span><b><a href="#time/${encodeURIComponent(row.team)}">${escapeHtml(row.team)}</a></b></span><span>${row.series}</span><strong>${row.wins}–${row.losses}</strong><span>${row.mapsWon}–${row.mapsLost}</span><span>${row.roundsFor}–${row.roundsAgainst}</span><span class="${row.roundDiff > 0 ? "positive" : row.roundDiff < 0 ? "negative" : ""}">${signed(row.roundDiff)}</span><span>${row.kills || row.deaths ? `${row.kills}–${row.deaths}–${row.assists}` : "—"}</span><span>${row.adr ? row.adr.toFixed(1) : "—"}</span><strong class="rating ${ratingTone(row.rating)}">${row.rating ? row.rating.toFixed(2) : "—"}</strong></div>`).join("")}</div></div>`;
  }

  function tournamentStatisticsContent(event, matches, section = "general") {
    const playerRows = tournamentPlayerStatistics(matches);
    const teamRows = tournamentTeamStatistics(event, matches);
    const enriched = playerRows.map((row) => ({ ...row, openingDiff: row.openingKills - row.openingDeaths }));
    if (section === "timeline") return timelineDashboardMarkup(enriched);
    if (section === "aim") return metricDashboardMarkup(enriched, "Aim", "Precisão e conversão dos tiros registrados nas demos.", dashboardMetricGroups.aim, "Esta edição ainda não possui tiros e impactos reprocessados.");
    if (section === "activity") return `${activityScatterMarkup(enriched)}${metricDashboardMarkup(enriched, "Atividade", "Impacto, sobrevivência e participação por round.", dashboardMetricGroups.activity, "Nenhum dado individual foi encontrado neste recorte.")}`;
    if (section === "utility") return metricDashboardMarkup(enriched, "Utilitários", "Dano causado por HE, molotov e incendiária.", dashboardMetricGroups.utility, "As demos salvas antes deste dashboard precisam ser reprocessadas para identificar dano utilitário.");
    if (section === "openings") return `${metricDashboardMarkup(enriched, "Opening Duels", "Primeiro duelo válido de cada round: vitórias, derrotas e aproveitamento.", dashboardMetricGroups.openings, "As demos salvas antes deste dashboard precisam ser reprocessadas para identificar openings.")}${openingsBreakdownMarkup(enriched)}`;
    if (section === "multikills") return `${metricDashboardMarkup(enriched, "Multi-kills", "Rounds com 2K, 3K, 4K e ace registrados na demo.", dashboardMetricGroups.multikills, "As demos salvas antes deste dashboard precisam ser reprocessadas para identificar multi-kills.")}${multikillsBreakdownMarkup(enriched)}`;
    if (section === "teams") return `${metricDashboardMarkup(teamRows, "Comparativo de equipes", "Campanha, rounds e produção agregada no campeonato.", dashboardMetricGroups.teams, "Ainda não há partidas suficientes para comparar as equipes.")}${teamStatsTableMarkup(teamRows)}`;
    return `${playerHighlightsMarkup(enriched)}${playerComparisonMarkup(enriched)}${playerStatsTableMarkup(enriched)}`;
  }

  function tournamentStatisticsMarkup(event, matches) {
    const completed = matches.filter((match) => match.score || statisticalSlices(match).length);
    const partialCount = completed.filter(match => match.statisticsStatus === "partial" || match.demoInfo?.extractionStatus === "partial" || (match.maps || []).some(map => map.statisticsStatus === "partial")).length;
    const options = completed.map((match) => `<option value="${escapeHtml(match.id)}">${escapeHtml(match.name || "Partida")} · ${escapeHtml(match.teamA)} × ${escapeHtml(match.teamB)}</option>`).join("");
    const sections = [["general", "Geral"], ["timeline", "Evolução"], ["aim", "Aim"], ["activity", "Atividade"], ["utility", "Utilitários"], ["openings", "Opening Duels"], ["multikills", "Multi-kills"], ["teams", "Times"]];
    return `<section class="event-tab-body tournament-statistics"><div class="section-heading"><div><span>ESTATÍSTICAS HLTPC</span><h2>Central de desempenho</h2></div></div><div class="tournament-stats-toolbar"><label>Recorte<select id="tournamentStatsMatch"><option value="">Campeonato completo</option>${options}</select></label><small>Filtre o campeonato inteiro ou uma partida específica.</small></div><nav class="statistics-section-tabs lt-section-tabs" aria-label="Áreas de estatísticas">${sections.map(([key, label], index) => `<button class="${index === 0 ? "active" : ""}" type="button" data-statistics-section="${key}">${ltIcon(key)}<span>${label}</span></button>`).join("")}</nav><p class="tournament-stats-note">Somente números disponíveis nas fontes anexadas. “—” indica dado não retornado; nenhum valor é estimado.</p>${partialCount ? `<p class="partial-notice">${partialCount} partida(s) têm estatísticas parciais. Os placares oficiais estão preservados; os números consideram apenas os rounds disponíveis nas gravações.</p>` : ""}<div id="tournamentStatsContent" class="lt-tab-stage">${tournamentStatisticsContent(event, completed)}</div></section>`;
  }

  function bindTournamentStatistics(event, matches) {
    const select = document.querySelector("#tournamentStatsMatch");
    const target = document.querySelector("#tournamentStatsContent");
    let section = "general";
    const selectedMatches = () => select?.value ? matches.filter((match) => match.id === select.value) : matches.filter((match) => match.score || statisticalSlices(match).length);
    const bindSection = (selected) => {
      const scope = document.querySelector("#tournamentStatsContent");
      const rows = enrichedPlayerRows(selected);
      if (section === "general") { bindPlayerComparison(rows); bindSortablePlayerStats(scope, rows); }
      else if (section === "timeline") bindTimelineDashboard(scope, selected, rows);
      else if (["aim", "activity", "utility", "openings", "multikills"].includes(section)) bindMetricDashboard(scope, rows, dashboardMetricGroups[section]);
      else if (section === "teams") bindMetricDashboard(scope, tournamentTeamStatistics(event, selected), dashboardMetricGroups.teams, "team");
    };
    const refresh = () => {
      const selected = selectedMatches();
      if (target) {
        target.classList.remove("lt-fade-in");
        target.innerHTML = tournamentStatisticsContent(event, selected, section);
        void target.offsetWidth;
        target.classList.add("lt-fade-in");
      }
      document.querySelectorAll("[data-statistics-section]").forEach((button) => button.classList.toggle("active", button.dataset.statisticsSection === section));
      bindSection(selected);
    };
    document.querySelectorAll("[data-statistics-section]").forEach((button) => button.addEventListener("click", () => { section = button.dataset.statisticsSection; refresh(); }));
    select?.addEventListener("change", refresh);
    refresh();
  }

  function renderTournamentPage(event, tab = "overview") {
    const validTab = ["overview", "matches", "statistics"].includes(tab) ? tab : "overview";
    const eventMatches = orderedEventMatches(event);
    const savedEvent = tournamentMeta.get(event.id) || {};
    const base = `#campeonato/${encodeURIComponent(event.id)}`;
    const tabs = `<nav class="event-tabs lt-nav-tabs"><a class="${validTab === "overview" ? "active" : ""}" href="${base}/overview">${ltIcon("general")}<span>Visão geral</span></a><a class="${validTab === "matches" ? "active" : ""}" href="${base}/matches">${ltIcon("openings")}<span>Partidas</span></a><a class="${validTab === "statistics" ? "active" : ""}" href="${base}/statistics">${ltIcon("activity")}<span>Estatísticas</span></a></nav>`;
    let body;
    if (validTab === "matches") body = `<section class="event-tab-body"><div class="section-heading"><div><span>ESTRUTURA OFICIAL</span><h2>Formato e confrontos</h2></div></div>${eventMatches.length ? eventBracketMarkup(eventMatches, event) : `<div class="empty"><b>Calendário ainda não divulgado</b>Nenhum confronto foi cadastrado para esta edição.</div>`}</section>`;
    else if (validTab === "statistics") body = tournamentStatisticsMarkup(event, eventMatches);
    else {
      const completed = eventMatches.filter((match) => match.score);
      const latest = latestMatchForEvent(event);
      const next = nextMatchForEvent(event);
      const relatedNews = data.news.filter((item) => item.tournamentId === event.id).sort((a, b) => b.date.localeCompare(a.date));
      body = `<section class="event-tab-body"><div class="event-retrospective"><article><small>ANDAMENTO</small><b>${completed.length}/${eventMatches.length}</b><p>partidas concluídas</p></article><article><small>PARTICIPANTES</small><b>${event.entries.length}</b><p>times confirmados</p></article><article class="format-note"><small>FORMATO</small><p>${eventMatches.filter((match) => match.round === "group").length ? "Fase de grupos e mata-mata." : "Decisão em confronto direto."}</p></article></div><div class="section-heading spaced"><div><span>RETROSPECTO</span><h2>${event.champion ? "A decisão do campeonato" : "Última e próxima partida"}</h2></div><a href="${base}/matches">Ver todas as partidas →</a></div><div class="event-overview-matches">${tournamentMatchSummary(latest, "ÚLTIMA PARTIDA", "Nenhum resultado registrado")}${event.champion ? "" : tournamentMatchSummary(next, "PRÓXIMA PARTIDA", "Aguardando definição")}</div><div class="section-heading spaced"><div><span>NOTÍCIAS</span><h2>Notícias relacionadas</h2></div></div>${relatedNews.length ? `<div class="news-list event-news">${newsMarkup(relatedNews.slice(0, 4))}</div>` : `<div class="empty compact"><b>Nenhuma notícia relacionada</b>As notícias vinculadas a este campeonato aparecerão aqui.</div>`}<div class="section-heading spaced"><div><span>PARTICIPANTES</span><h2>Times e escalações</h2></div></div><div class="participant-grid">${event.entries.map((entry) => `<article><a class="participant-team" href="#time/${encodeURIComponent(entry.team)}"><span>${teamBadge(entry.team)}</span><b>${escapeHtml(entry.team)}</b></a><ul>${entry.players.map((player) => `<li><a href="#jogador/${encodeURIComponent(player)}">${escapeHtml(player)}</a></li>`).join("")}</ul></article>`).join("")}</div></section>`;
    }
    const eventFallback = entityInitials(event.name);
    const eventMvpEntry = data.players
      .map((p) => ({ player: p, hit: playerAwardsList(p).find((a) => a.event.id === event.id && ["mvp", "mvp_resenha"].includes(a.award.type)) }))
      .find((x) => x.hit);
    const resenhaBanner = isResenhaEvent(event)
      ? `<div class="event-resenha-banner"><strong>TORNEIO RESENHA</strong><span>As estatísticas individuais contam no perfil dos jogadores; título e MVP ficam no ranking separado de Resenha.</span></div>`
      : "";
    const eventMvpPill = eventMvpEntry
      ? `<a class="event-mvp-pill ${eventMvpEntry.hit.details.className}" href="#jogador/${encodeURIComponent(eventMvpEntry.player)}/trophies"><span class="event-mvp-medal">${awardMedalMarkup(eventMvpEntry.hit.details, event)}</span><span><small>${escapeHtml(eventMvpEntry.hit.details.label.toUpperCase())}</small><strong>${escapeHtml(eventMvpEntry.player)}</strong></span></a>`
      : "";
    document.querySelector("#tournamentPage").innerHTML = `<a class="profile-back" href="#campeonatos">← Voltar aos campeonatos</a><header class="event-hero ${isResenhaEvent(event) ? "is-resenha" : ""}"><div class="event-brand-art">${mediaImage(savedEvent.logo, `Logo de ${event.name}`, eventFallback, "event-logo")}</div><div class="event-hero-copy"><span class="event-state">${event.status === "upcoming" ? "EM BREVE" : event.status === "ongoing" ? "EM ANDAMENTO" : "FINALIZADO"}</span><h1>${escapeHtml(event.name)} <b>${event.year}</b></h1><p>${categoryLabel(event.category)} · ${event.entries.length} times</p></div><div class="event-hero-badges">${event.champion ? `<a class="event-champion ${isResenhaEvent(event) ? "is-resenha" : ""}" href="#time/${encodeURIComponent(event.champion)}"><svg class="event-trophy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 3h10v7a5 5 0 0 1-10 0V3ZM7 5H4v3a4 4 0 0 0 4 4m9-7h3v3a4 4 0 0 1-4 4"/></svg><span class="event-champion-logo">${teamBadge(event.champion)}</span><span class="event-champion-copy"><small>${isResenhaEvent(event) ? `CAMPEÃO RESENHA ${event.year}` : `CAMPEÃO ${event.year}`}</small><strong>${escapeHtml(event.champion)}</strong></span></a>` : ""}${eventMvpPill}</div></header>${resenhaBanner}${tabs}${body}`;
    if (validTab === "statistics") bindTournamentStatistics(event, eventMatches);
  }

  let rankingsStatsScope = "all";
  let rankingsStatsSort = { key: "rating", dir: "desc" };
  let activeAwardsYear = "2026";

  function renderRankingsPage(tab = "awards") {
    const validTab = ["awards", "all", "official", "majors", "resenha", "mvps", "stats", "trades"].includes(tab) ? tab : "awards";
    const isAwardsSection = validTab === "awards";
    const host = document.querySelector("#rankingsPage");
    if (!host) return;

    const finishedOfficialCount = officialEvents.filter((e) => e.champion).length;
    const finishedMajorsCount = data.tournaments.filter((e) => e.category === "major" && e.champion).length;
    const finishedResenhaCount = resenhaEvents.filter((e) => e.champion).length;
    const totalOfficialMvps = data.players.reduce((sum, p) => sum + officialMvpCount(p), 0);
    const totalResenhaMvps = data.players.reduce((sum, p) => sum + resenhaMvpCount(p), 0);

    const rankingFilterTabs = [
      ["official", "Títulos Oficiais", "trophy"],
      ["majors", "Majors", "multikills"],
      ["all", "Todos", "general"],
      ["resenha", "Resenha", "stickers"],
      ["mvps", "MVPs", "openings"],
      ["stats", "Rating & Stats", "activity"],
      ["trades", "Trades & Baiters", "aim"]
    ];

    const latestTeamName = (player, categoryFilter = null) => {
      const canon = canonicalPublicPlayer(player);
      const raw = (playerHistory.get(canon) || playerHistory.get(player) || []).filter((item) => item.team);
      const filtered = categoryFilter ? raw.filter((item) => item.event?.category === categoryFilter) : raw;
      const list = filtered.length ? [...filtered] : [...raw];
      if (!list.length) return "Sem equipe";
      const catWeight = (cat) => cat === "major" ? 3 : cat === "official" ? 2 : 1;
      list.sort((a, b) =>
        Number(b.event?.year || 0) - Number(a.event?.year || 0)
        || catWeight(b.event?.category) - catWeight(a.event?.category)
        || compareEventsNewest(a.event, b.event)
      );
      return list[0]?.team || "Sem equipe";
    };
    const eventLogoChips = (events, cls = "") => events.map((ev) => {
      const logo = tournamentMeta.get(ev.id)?.logo;
      const chipCls = ev.category === "major" ? "major" : (ev.category === "resenha" ? "resenha" : cls);
      return `<a class="rk-event-chip ${chipCls}" href="#campeonato/${encodeURIComponent(ev.id)}/overview" title="${escapeHtml(ev.name)} ${ev.year}">${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(ev.name)}" />` : `<i>${escapeHtml(entityInitials(ev.name))}</i>`}</a>`;
    }).join("");

    let body = "";

    if (validTab === "all") {
      const rows = data.players.map((player) => {
        const officialWins = officialEvents.filter((e) => e.champion && e.entries.some((en) => en.team === e.champion && en.players.includes(player))).sort(compareEventsNewest);
        const resenhaWins = resenhaEvents.filter((e) => e.champion && e.entries.some((en) => en.team === e.champion && en.players.includes(player))).sort(compareEventsNewest);
        const allWins = [...officialWins, ...resenhaWins].sort(compareEventsNewest);
        const majors = officialWins.filter((e) => e.category === "major");
        const totalMvp = officialMvpCount(player) + resenhaMvpCount(player);
        const part = data.tournaments.filter((e) => e.entries.some((en) => en.players.includes(player))).length;
        return { player, allWins, officialWins, resenhaWins, majors, totalMvp, part };
      }).sort((a, b) =>
        b.allWins.length - a.allWins.length
        || b.officialWins.length - a.officialWins.length
        || b.majors.length - a.majors.length
        || b.totalMvp - a.totalMvp
        || b.part - a.part
        || a.player.localeCompare(b.player, "pt-BR")
      );
      const maxTotal = rows.reduce((max, r) => Math.max(max, r.allWins.length), 0);

      body = `
        <div class="rk-banner"><strong>Todos:</strong><span>Majors, Oficiais e Resenha somados.</span></div>
        <div class="rk-table-wrap"><div class="rk-table rk-cols-titles">
          <header><span>#</span><span>Jogador</span><span>Time atual</span><span>Troféus</span><span>Ofic. + Res.</span><span>Total</span></header>
          ${rows.map((r, i) => `
            <div class="rk-row ${maxTotal > 0 && r.allWins.length === maxTotal ? "top-1" : ""}">
              <span class="rk-pos">${String(i + 1).padStart(2, "0")}</span>
              <a class="rk-player" href="#jogador/${encodeURIComponent(r.player)}"><i class="rk-avatar">${playerAvatar(r.player)}</i><div><b>${escapeHtml(r.player)}</b><small>${r.part} ed. disputadas${r.totalMvp ? ` · ${r.totalMvp}× MVP` : ""}</small></div></a>
              <span class="rk-team">${escapeHtml(latestTeamName(r.player))}</span>
              <div class="rk-chips">${r.allWins.length ? eventLogoChips(r.allWins) : `<small class="muted">—</small>`}</div>
              <strong class="rk-num ${r.allWins.length ? "" : "muted"}">${r.officialWins.length} + ${r.resenhaWins.length}</strong>
              <strong class="rk-num is-primary">${r.allWins.length}</strong>
            </div>`).join("")}
        </div></div>`;
    } else if (validTab === "official") {
      const rows = data.players.map((player) => {
        const wins = officialEvents.filter((e) => e.champion && e.entries.some((en) => en.team === e.champion && en.players.includes(player))).sort(compareEventsNewest);
        const majors = wins.filter((e) => e.category === "major");
        const offMvp = officialMvpCount(player);
        const part = officialEvents.filter((e) => e.entries.some((en) => en.players.includes(player))).length;
        return { player, wins, majors, offMvp, part };
      }).sort((a, b) => b.wins.length - a.wins.length || b.majors.length - a.majors.length || b.offMvp - a.offMvp || b.part - a.part || a.player.localeCompare(b.player, "pt-BR"));
      const maxWins = rows.reduce((max, r) => Math.max(max, r.wins.length), 0);

      body = `
        <div class="rk-banner"><strong>Oficiais:</strong><span>Majors e Campeonatos Oficiais.</span></div>
        <div class="rk-table-wrap"><div class="rk-table rk-cols-titles">
          <header><span>#</span><span>Jogador</span><span>Time atual</span><span>Troféus</span><span>Majors</span><span>Oficiais</span></header>
          ${rows.map((r, i) => `
            <div class="rk-row ${maxWins > 0 && r.wins.length === maxWins ? "top-1" : ""}">
              <span class="rk-pos">${String(i + 1).padStart(2, "0")}</span>
              <a class="rk-player" href="#jogador/${encodeURIComponent(r.player)}"><i class="rk-avatar">${playerAvatar(r.player)}</i><div><b>${escapeHtml(r.player)}</b><small>${r.part} ed. oficiais${r.offMvp ? ` · ${r.offMvp}× MVP` : ""}</small></div></a>
              <span class="rk-team">${escapeHtml(latestTeamName(r.player))}</span>
              <div class="rk-chips">${r.wins.length ? eventLogoChips(r.wins) : `<small class="muted">—</small>`}</div>
              <strong class="rk-num ${r.majors.length ? "is-gold" : "muted"}">${r.majors.length}</strong>
              <strong class="rk-num is-primary">${r.wins.length}</strong>
            </div>`).join("")}
        </div></div>`;
    } else if (validTab === "majors") {
      const rows = data.players.map((player) => {
        const majors = data.tournaments.filter((e) => e.category === "major" && e.champion && e.entries.some((en) => en.team === e.champion && en.players.includes(player))).sort(compareEventsNewest);
        const majorMvps = playerAwardsList(player).filter((a) => a.award.type === "mvp" && a.event.category === "major").length;
        const part = data.tournaments.filter((e) => e.category === "major" && e.entries.some((en) => en.players.includes(player))).length;
        return { player, majors, majorMvps, part };
      }).filter((r) => r.majors.length > 0 || r.part > 0)
        .sort((a, b) => b.majors.length - a.majors.length || b.majorMvps - a.majorMvps || b.part - a.part || a.player.localeCompare(b.player, "pt-BR"));
      const maxMajors = rows.reduce((max, r) => Math.max(max, r.majors.length), 0);

      body = `
        <div class="rk-banner is-gold"><strong>Majors:</strong><span>Principais títulos do TAMPICOUNTERS.</span></div>
        <div class="rk-table-wrap"><div class="rk-table rk-cols-titles">
          <header><span>#</span><span>Jogador</span><span>Time de Major</span><span>Majors conquistados</span><span>MVPs Major</span><span>Majors</span></header>
          ${rows.map((r, i) => `
            <div class="rk-row ${maxMajors > 0 && r.majors.length === maxMajors ? "top-1" : ""}">
              <span class="rk-pos">${String(i + 1).padStart(2, "0")}</span>
              <a class="rk-player" href="#jogador/${encodeURIComponent(r.player)}"><i class="rk-avatar">${playerAvatar(r.player)}</i><div><b>${escapeHtml(r.player)}</b><small>${r.part} Major${r.part === 1 ? "" : "s"} disputado${r.part === 1 ? "" : "s"}</small></div></a>
              <span class="rk-team">${escapeHtml(latestTeamName(r.player, "major"))}</span>
              <div class="rk-chips">${r.majors.length ? eventLogoChips(r.majors) : `<small class="muted">—</small>`}</div>
              <strong class="rk-num ${r.majorMvps ? "is-gold" : "muted"}">${r.majorMvps}</strong>
              <strong class="rk-num is-gold">${r.majors.length}</strong>
            </div>`).join("")}
        </div></div>`;
    } else if (validTab === "resenha") {
      const rows = data.players.map((player) => {
        const wins = resenhaEvents.filter((e) => e.champion && e.entries.some((en) => en.team === e.champion && en.players.includes(player))).sort(compareEventsNewest);
        const mvpRes = resenhaMvpCount(player);
        const part = resenhaEvents.filter((e) => e.entries.some((en) => en.players.includes(player))).length;
        return { player, wins, mvpRes, part };
      }).filter((r) => r.wins.length > 0 || r.mvpRes > 0 || r.part > 0)
        .sort((a, b) => b.wins.length - a.wins.length || b.mvpRes - a.mvpRes || b.part - a.part || a.player.localeCompare(b.player, "pt-BR"));
      const maxResenha = rows.reduce((max, r) => Math.max(max, r.wins.length), 0);

      body = `
        <div class="rk-banner is-resenha"><strong>Ranking Resenha:</strong><span>Títulos e MVPs de campeonatos resenha, separados dos títulos oficiais. As estatísticas individuais seguem contando normalmente.</span></div>
        ${rows.length ? `<div class="rk-table-wrap"><div class="rk-table rk-cols-titles">
          <header><span>#</span><span>Jogador</span><span>Time Resenha</span><span>Taças Resenha</span><span>MVP Resenha</span><span>Títulos</span></header>
          ${rows.map((r, i) => `
            <div class="rk-row ${maxResenha > 0 && r.wins.length === maxResenha ? "top-resenha" : ""}">
              <span class="rk-pos">${String(i + 1).padStart(2, "0")}</span>
              <a class="rk-player" href="#jogador/${encodeURIComponent(r.player)}"><i class="rk-avatar">${playerAvatar(r.player)}</i><div><b>${escapeHtml(r.player)}</b><small>${r.part} ed. resenha</small></div></a>
              <span class="rk-team">${escapeHtml(latestTeamName(r.player, "resenha"))}</span>
              <div class="rk-chips">${r.wins.length ? eventLogoChips(r.wins, "resenha") : `<small class="muted">—</small>`}</div>
              <strong class="rk-num ${r.mvpRes ? "is-resenha" : "muted"}">${r.mvpRes}</strong>
              <strong class="rk-num is-resenha">${r.wins.length}</strong>
            </div>`).join("")}
        </div></div>` : `<div class="empty compact"><b>Nenhum campeonato Resenha finalizado ainda</b></div>`}`;
    } else if (validTab === "mvps") {
      const offRows = data.players.map((player) => {
        const list = playerAwardsList(player).filter((a) => a.award.type === "mvp");
        return { player, list };
      }).filter((r) => r.list.length > 0).sort((a, b) => b.list.length - a.list.length || a.player.localeCompare(b.player, "pt-BR"));

      const resRows = data.players.map((player) => {
        const list = playerAwardsList(player).filter((a) => a.award.type === "mvp_resenha");
        return { player, list };
      }).filter((r) => r.list.length > 0).sort((a, b) => b.list.length - a.list.length || a.player.localeCompare(b.player, "pt-BR"));

      body = `
        <div class="rk-mvp-split">
          <section class="rk-mvp-panel">
            <div class="section-heading"><div><span>PREMIAÇÃO OFICIAL</span><h2>MVPs Oficiais HLTPC (${totalOfficialMvps})</h2></div></div>
            ${offRows.length ? `<div class="rk-mvp-cards">${offRows.map((r, i) => `
              <a class="rk-mvp-card is-official" href="#jogador/${encodeURIComponent(r.player)}/trophies">
                <span class="rk-pos">${String(i + 1).padStart(2, "0")}</span>
                <i class="rk-avatar">${playerAvatar(r.player)}</i>
                <div class="rk-mvp-info"><b>${escapeHtml(r.player)}</b><small>${r.list.map((x) => `${escapeHtml(x.event.name)} ${x.event.year}`).join(" · ")}</small></div>
                <span class="rk-mvp-badge"><img src="./assets/brands/hltpc-mvp-medal.png" alt="" /><strong>${r.list.length}×</strong></span>
              </a>`).join("")}</div>` : `<div class="empty compact"><b>Sem MVPs oficiais registrados</b></div>`}
          </section>
          <section class="rk-mvp-panel">
            <div class="section-heading"><div><span>PREMIAÇÃO RESENHA</span><h2>MVPs Resenha (${totalResenhaMvps})</h2></div></div>
            ${resRows.length ? `<div class="rk-mvp-cards">${resRows.map((r, i) => `
              <a class="rk-mvp-card is-resenha" href="#jogador/${encodeURIComponent(r.player)}/trophies">
                <span class="rk-pos">${String(i + 1).padStart(2, "0")}</span>
                <i class="rk-avatar">${playerAvatar(r.player)}</i>
                <div class="rk-mvp-info"><b>${escapeHtml(r.player)}</b><small>${r.list.map((x) => `${escapeHtml(x.event.name)} ${x.event.year}`).join(" · ")}</small></div>
                <span class="rk-mvp-badge is-resenha">${awardMedalMarkup(awardDetails.mvp_resenha)}<strong>${r.list.length}×</strong></span>
              </a>`).join("")}</div>` : `<div class="empty compact"><b>Sem MVPs Resenha registrados</b></div>`}
          </section>
        </div>`;
    } else if (validTab === "awards") {
      const years = ["2026", "2025", "2024", "all"];
      const yr = years.includes(activeAwardsYear) ? activeAwardsYear : "2026";
      const yearBar = `<div class="aw-year-bar">
        <div class="aw-year-pills" role="tablist" aria-label="Ano do HLTPC Awards">
          ${years.map((y) => `<button type="button" role="tab" aria-selected="${yr === y}" class="${yr === y ? "active" : ""}" data-aw-year="${y}">${y === "all" ? "Quadro Geral (2024–2026)" : `Temporada ${y}`}</button>`).join("")}
        </div>
        <small>Top 10 Jogadores do Ano + 8 Premiações Oficiais HLTPC</small>
      </div>`;

      if (yr === "all") {
        const displayYears = [2024, 2025, 2026];
        body = `${yearBar}
          <div class="section-heading"><div><span>RETROSPECTIVA ANUAL</span><h2>Top 10 por Temporada (2024–2026)</h2></div></div>
          <div class="rk-table-wrap"><div class="rk-table aw-top10-matrix">
            <header><span>#</span><span>2024</span><span>2025</span><span>2026</span></header>
            ${Array.from({ length: 10 }, (_, idx) => {
              const rank = idx + 1;
              return `<div class="rk-row aw-top10-matrix-row ${rank <= 3 ? `is-podium-${rank}` : ""}">
                <span class="rk-pos">#${rank}</span>
                ${displayYears.map((y) => {
                  const e = (HLTPC_ANNUAL_TOP10[y] || [])[idx];
                  if (!e) return `<span class="aw-matrix-open">—</span>`;
                  const canonP = canonicalPublicPlayer(e.name);
                  const teamYear = teamForPlayerInYear(canonP, y, e.team) || e.team;
                  return `<a class="aw-matrix-winner" href="#jogador/${encodeURIComponent(canonP)}"><i class="rk-avatar sm">${playerAvatar(canonP)}</i><span><b>${escapeHtml(canonP)}${e.note ? ` <em>(${escapeHtml(e.note)})</em>` : ""}</b><small>${escapeHtml(teamYear)}</small></span></a>`;
                }).join("")}
              </div>`;
            }).join("")}
          </div></div>
          <div class="section-heading spaced"><div><span>PREMIAÇÕES INDIVIDUAIS & COLETIVAS</span><h2>Quadro Geral de Premiações (2024–2026)</h2></div></div>
          <div class="rk-table-wrap"><div class="rk-table aw-matrix-table">
            <header><span>Prêmio</span><span>2024</span><span>2025</span><span>2026</span></header>
            ${HLTPC_ANNUAL_AWARDS_META.map((meta) => `
              <div class="rk-row aw-matrix-row">
                <div class="aw-matrix-cat"><img src="${escapeHtml(meta.trophy)}" alt="" loading="lazy" /><div><b>${escapeHtml(meta.label)}</b><small>${escapeHtml(meta.short)}</small></div></div>
                ${displayYears.map((y) => {
                  const e = HLTPC_ANNUAL_AWARDS[y]?.[meta.key];
                  if (!e) return `<span class="aw-matrix-open">Em aberto</span>`;
                  if (meta.kind === "team") {
                    const canon = canonicalTeamName(e.name);
                    return `<a class="aw-matrix-winner" href="#time/${encodeURIComponent(canon)}"><i>${teamBadge(canon)}</i><b>${escapeHtml(e.name)}</b></a>`;
                  }
                  const canonP = canonicalPublicPlayer(e.name);
                  const teamYear = teamForPlayerInYear(canonP, y);
                  const subText = e.detail ? `${teamYear ? `${teamYear} · ` : ""}${e.detail}` : teamYear;
                  return `<div class="aw-matrix-cell"><a class="aw-matrix-winner" href="#jogador/${encodeURIComponent(canonP)}"><i class="rk-avatar sm">${playerAvatar(canonP)}</i><span><b>${escapeHtml(canonP)}${e.note ? ` <em>(${escapeHtml(e.note)})</em>` : ""}</b>${subText ? `<small>${escapeHtml(subText)}</small>` : ""}</span></a></div>`;
                }).join("")}
              </div>`).join("")}
          </div></div>`;
      } else {
        const yearNum = Number(yr);
        const yearData = HLTPC_ANNUAL_AWARDS[yearNum] || {};
        const top10 = HLTPC_ANNUAL_TOP10[yearNum] || [];
        const podium = top10.slice(0, 3);
        const restTop10 = top10.slice(3);

        const renderWinnerLink = (meta, entry) => {
          if (!entry) return `<div class="aw-open-state"><span>Em aberto</span><small>Nenhum lance premiado nesta edição</small></div>`;
          if (meta.kind === "team") {
            const canon = canonicalTeamName(entry.name);
            return `<a class="aw-winner-identity is-team" href="#time/${encodeURIComponent(canon)}"><span class="aw-winner-logo">${teamBadge(canon)}</span><div><strong>${escapeHtml(entry.name)}</strong><small>Equipe do ano · ${yr}</small></div></a>`;
          }
          const canonP = canonicalPublicPlayer(entry.name);
          const teamStr = teamForPlayerInYear(canonP, yearNum) || latestTeamName(canonP) || "Atleta HLTPC";
          return `<a class="aw-winner-identity" href="#jogador/${encodeURIComponent(canonP)}"><span class="aw-winner-avatar">${playerAvatar(canonP)}</span><div><strong>${escapeHtml(canonP)}${entry.note ? ` <em>(${escapeHtml(entry.note)})</em>` : ""}</strong><small>${escapeHtml(teamStr)}</small></div></a>`;
        };

        const top10Block = top10.length ? `
          <div class="section-heading"><div><span>HLTPC TOP 10 · ${yr}</span><h2>Os 10 Melhores Jogadores de ${yr}</h2></div></div>
          <div class="aw-podium-grid">
            ${podium.map((entry) => {
              const canonP = canonicalPublicPlayer(entry.name);
              const teamYear = teamForPlayerInYear(canonP, yearNum, entry.team) || entry.team;
              const medalLabel = entry.rank === 1 ? "TOP 1 DO ANO" : entry.rank === 2 ? "TOP 2 DO ANO" : "TOP 3 DO ANO";
              return `
                <a class="aw-podium-card is-rank-${entry.rank}" href="#jogador/${encodeURIComponent(canonP)}">
                  <div class="aw-podium-head">
                    <span class="aw-podium-rank">#${entry.rank}</span>
                    <span class="aw-podium-kicker">${medalLabel}</span>
                  </div>
                  <div class="aw-podium-showcase">
                    <span class="aw-podium-avatar">${playerAvatar(canonP)}</span>
                    <div class="aw-podium-meta">
                      <strong>${escapeHtml(canonP)}${entry.note ? ` <em>(${escapeHtml(entry.note)})</em>` : ""}</strong>
                      <small class="aw-podium-team"><i>${teamBadge(teamYear)}</i><span>${escapeHtml(teamYear)}</span></small>
                    </div>
                  </div>
                  <p class="aw-podium-tag">${escapeHtml(entry.tag)}</p>
                </a>`;
            }).join("")}
          </div>
          <div class="aw-top10-list">
            ${restTop10.map((entry) => {
              const canonP = canonicalPublicPlayer(entry.name);
              const teamYear = teamForPlayerInYear(canonP, yearNum, entry.team) || entry.team;
              return `
                <a class="aw-top10-item" href="#jogador/${encodeURIComponent(canonP)}">
                  <span class="aw-top10-pos">#${entry.rank}</span>
                  <i class="rk-avatar aw-top10-avatar">${playerAvatar(canonP)}</i>
                  <div class="aw-top10-copy">
                    <b>${escapeHtml(canonP)}${entry.note ? ` <em>(${escapeHtml(entry.note)})</em>` : ""}</b>
                    <small class="aw-top10-team"><i>${teamBadge(teamYear)}</i><span>${escapeHtml(teamYear)}</span></small>
                  </div>
                  <span class="aw-top10-tag">${escapeHtml(entry.tag)}</span>
                </a>`;
            }).join("")}
          </div>` : "";

        const heroMetas = HLTPC_ANNUAL_AWARDS_META.filter((m) => m.tier === "hero");
        const roleMetas = HLTPC_ANNUAL_AWARDS_META.filter((m) => m.tier === "role");
        const hlMeta = HLTPC_ANNUAL_AWARDS_META.find((m) => m.key === "highlight");
        const hlEntry = yearData.highlight;

        const highlightBlock = `
          <article class="aw-highlight-showcase ${hlEntry ? "" : "is-open"}">
            <div class="aw-trophy-stage is-highlight"><img src="${escapeHtml(hlMeta.trophy)}" alt="${escapeHtml(hlMeta.label)}" /></div>
            <div class="aw-highlight-copy">
              <span class="aw-kicker">HLTPC ANNUAL AWARDS ${yr} · LANCE DO ANO</span>
              <h3>${escapeHtml(hlMeta.label)}</h3>
              ${hlEntry ? `
                <div class="aw-hl-winner-row">
                  <a class="aw-winner-identity" href="#jogador/${encodeURIComponent(canonicalPublicPlayer(hlEntry.name))}">
                    <span class="aw-winner-avatar">${playerAvatar(hlEntry.name)}</span>
                    <div><strong>${escapeHtml(canonicalPublicPlayer(hlEntry.name))}</strong><small>${escapeHtml(hlEntry.eventName)}</small></div>
                  </a>
                  <span class="aw-hl-tag">${escapeHtml(hlEntry.detail)}</span>
                </div>
                <p class="aw-desc">${escapeHtml(hlMeta.desc)}</p>
                <div class="aw-hl-actions">
                  ${hlEntry.replayId ? `<button type="button" class="aw-play-hl-btn" data-aw-play-hl="${yr}">▶ Assistir lance no Replay 2D / 3D</button>` : ""}
                  ${hlEntry.matchId ? `<a class="lt-btn lt-btn-ghost" href="#partida/${encodeURIComponent(hlEntry.matchId)}/overview">Abrir página da partida →</a>` : ""}
                </div>` : `<div class="aw-open-state large"><span>Em aberto</span><small>Sem demos completas gravadas na temporada ${yr} para eleição do Highlight.</small></div>`}
            </div>
          </article>`;

        body = `${yearBar}
          ${top10Block}
          <div class="section-heading spaced"><div><span>PREMIAÇÕES ANUAIS · ${yr}</span><h2>HLTPC Annual Awards ${yr}</h2></div></div>
          <div class="aw-hero-grid">
            ${heroMetas.map((meta) => `
              <article class="aw-card is-hero">
                <div class="aw-trophy-stage"><img src="${escapeHtml(meta.trophy)}" alt="${escapeHtml(meta.label)}" /></div>
                <div class="aw-card-body">
                  <span class="aw-kicker">ANNUAL AWARDS ${yr}</span>
                  <h3>${escapeHtml(meta.label)}</h3>
                  <p class="aw-desc">${escapeHtml(meta.desc)}</p>
                  ${renderWinnerLink(meta, yearData[meta.key])}
                </div>
              </article>`).join("")}
          </div>
          <div class="section-heading spaced"><div><span>FUNÇÕES DO ANO · ${yr}</span><h2>Prêmios por posição</h2></div></div>
          <div class="aw-roles-grid">
            ${roleMetas.map((meta) => `
              <article class="aw-card is-role">
                <div class="aw-trophy-stage is-role"><img src="${escapeHtml(meta.trophy)}" alt="${escapeHtml(meta.label)}" loading="lazy" /></div>
                <div class="aw-card-body">
                  <span class="aw-kicker">${escapeHtml(meta.short.toUpperCase())}</span>
                  <h4>${escapeHtml(meta.label)}</h4>
                  ${renderWinnerLink(meta, yearData[meta.key])}
                </div>
              </article>`).join("")}
          </div>
          <div class="section-heading spaced"><div><span>MOMENTO INESQUECÍVEL · ${yr}</span><h2>Highlight of the Year</h2></div></div>
          ${highlightBlock}`;
      }
    } else if (validTab === "trades") {
      body = `<div id="rkTradesBoardHost"></div>`;
    } else {
      const statRows = data.players.map((player) => {
        const s = playerCareerStatistics(player, rankingsStatsScope).summary;
        return { player, ...s, kdDiff: s.kills - s.deaths };
      }).filter((r) => r.rounds > 0 || r.matches > 0);

      const dir = rankingsStatsSort.dir === "asc" ? 1 : -1;
      const key = rankingsStatsSort.key;
      statRows.sort((a, b) => {
        const av = a[key] ?? -Infinity;
        const bv = b[key] ?? -Infinity;
        if (av !== bv) return (av - bv) * dir;
        return (b.rating - a.rating) || a.player.localeCompare(b.player, "pt-BR");
      });
      const topStatVal = statRows.length ? (statRows[0][key] ?? null) : null;

      const sortHeader = (col, label) => {
        const active = rankingsStatsSort.key === col;
        const arrow = active ? (rankingsStatsSort.dir === "desc" ? " ▾" : " ▴") : "";
        return `<button type="button" class="rk-sort-btn ${active ? "active" : ""}" data-rk-sort="${col}">${label}${arrow}</button>`;
      };

      body = `
        <div class="rk-stats-bar">
          <div class="rk-scope-toggle" role="group" aria-label="Recorte de estatísticas">
            <button type="button" class="${rankingsStatsScope === "all" ? "active" : ""}" data-rk-scope="all">Geral (c/ Resenha)</button>
            <button type="button" class="${rankingsStatsScope === "official" ? "active" : ""}" data-rk-scope="official">Somente Oficiais</button>
          </div>
          <small>${statRows.length} jogadores com partidas processadas</small>
        </div>
        <div class="rk-table-wrap"><div class="rk-table rk-cols-stats">
          <header>
            <span>#</span>
            <span>Jogador</span>
            ${sortHeader("matches", "Jogos")}
            ${sortHeader("rounds", "Rounds")}
            ${sortHeader("kdDiff", "K–D")}
            ${sortHeader("kd", "K/D")}
            ${sortHeader("adr", "ADR")}
            ${sortHeader("kast", "KAST")}
            ${sortHeader("hs", "HS%")}
            ${sortHeader("rating", "Rating")}
          </header>
          ${statRows.map((r, i) => `
            <div class="rk-row ${topStatVal !== null && r[key] === topStatVal ? "top-1" : ""}">
              <span class="rk-pos">${String(i + 1).padStart(2, "0")}</span>
              <a class="rk-player" href="#jogador/${encodeURIComponent(r.player)}"><i class="rk-avatar">${playerAvatar(r.player)}</i><div><b>${escapeHtml(r.player)}</b><small>${escapeHtml(latestTeamName(r.player))}</small></div></a>
              <span>${r.matches}</span>
              <span>${r.rounds}</span>
              <strong class="${r.kdDiff > 0 ? "positive" : r.kdDiff < 0 ? "negative" : ""}">${r.kdDiff > 0 ? "+" : ""}${r.kdDiff}</strong>
              <span>${r.kd.toFixed(2)}</span>
              <span>${r.adr.toFixed(1)}</span>
              <span>${r.kast !== null ? `${r.kast.toFixed(1)}%` : "—"}</span>
              <span>${r.hs.toFixed(1)}%</span>
              <strong class="rating ${ratingTone(r.rating)}">${r.rating ? r.rating.toFixed(2) : "—"}</strong>
            </div>`).join("")}
        </div></div>`;
    }

    const rankingsSubSection = isAwardsSection ? "" : `
      <div class="rk-kpi-strip">
        <article><small>TÍTULOS OFICIAIS</small><b>${finishedOfficialCount}</b><span>edições concluídas</span></article>
        <article class="is-gold"><small>MAJORS</small><b>${finishedMajorsCount}</b><span>títulos máximos</span></article>
        <article class="is-resenha"><small>TORNEIOS RESENHA</small><b>${finishedResenhaCount}</b><span>edições resenha</span></article>
        <article><small>MEDALHAS MVP</small><b>${totalOfficialMvps}${totalResenhaMvps ? ` <em>+${totalResenhaMvps}R</em>` : ""}</b><span>oficiais · resenha</span></article>
      </div>
      <nav class="lt-nav-tabs rk-tabs" aria-label="Filtros de ranking">
        ${rankingFilterTabs.map(([key, label, icon]) => `<a class="${validTab === key ? "active" : ""}" href="#rankings/${key}">${ltIcon(icon)}<span>${label}</span></a>`).join("")}
      </nav>`;

    host.innerHTML = `
      <header class="page-heading">
        <span>MEMÓRIA DO TAMPICOUNTERS</span>
        <h1>Hall da Fama</h1>
        <p>Premiações anuais Awards, Top 10 por temporada e os rankings históricos de títulos, Majors, MVPs e estatísticas.</p>
      </header>
      <nav class="hof-subtabs" aria-label="Seções do Hall da Fama">
        <a class="hof-subtab is-awards ${isAwardsSection ? "active" : ""}" href="#rankings/awards">
          <span class="hof-subtab-icon">${ltIcon("trophy")}</span>
          <div>
            <strong>Awards &amp; Top 10</strong>
            <small>Melhores do ano, pódio e troféus por temporada</small>
          </div>
        </a>
        <a class="hof-subtab ${!isAwardsSection ? "active" : ""}" href="#rankings/official">
          <span class="hof-subtab-icon">${ltIcon("activity")}</span>
          <div>
            <strong>Rankings Históricos</strong>
            <small>Oficiais, Majors, Todos, Resenha, MVPs, Stats e Baiters</small>
          </div>
        </a>
      </nav>
      ${rankingsSubSection}
      <div class="rk-stage lt-fade-in">${body}</div>`;

    if (validTab === "trades") {
      window.HLTPCDeepStats?.mountRankingsBaitersBoard(document.querySelector("#rkTradesBoardHost"), {
        playerAvatar,
        latestTeamName
      });
    }

    host.querySelectorAll("[data-rk-scope]").forEach((btn) => btn.addEventListener("click", () => {
      rankingsStatsScope = btn.dataset.rkScope;
      renderRankingsPage("stats");
    }));
    host.querySelectorAll("[data-rk-sort]").forEach((btn) => btn.addEventListener("click", () => {
      const col = btn.dataset.rkSort;
      if (rankingsStatsSort.key === col) rankingsStatsSort.dir = rankingsStatsSort.dir === "desc" ? "asc" : "desc";
      else rankingsStatsSort = { key: col, dir: "desc" };
      renderRankingsPage("stats");
    }));
    host.querySelectorAll("[data-aw-year]").forEach((btn) => btn.addEventListener("click", () => {
      activeAwardsYear = btn.dataset.awYear;
      renderRankingsPage("awards");
    }));
    host.querySelectorAll("[data-aw-play-hl]").forEach((btn) => btn.addEventListener("click", async () => {
      const y = Number(btn.dataset.awPlayHl);
      const hl = HLTPC_ANNUAL_AWARDS[y]?.highlight;
      if (!hl?.replayId || !window.HLTPCDemoAnalyzer?.openHighlight) return;
      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Carregando replay…";
      try {
        const matchObj = data.matches.find((m) => m.id === hl.matchId);
        const teamA = matchObj?.teamA || hl.teamA || "";
        const teamB = matchObj?.teamB || hl.teamB || "";
        const eventObj = matchObj ? data.tournaments.find((ev) => ev.id === matchObj.tournamentId) : null;
        await window.HLTPCDemoAnalyzer.openHighlight({
          replayId: hl.replayId,
          roundNumber: hl.roundNumber,
          focusPlayer: hl.name,
          matchContext: {
            teamA,
            teamB,
            teamALogo: teamMeta.get(teamA)?.logo || "",
            teamBLogo: teamMeta.get(teamB)?.logo || "",
            teamAPlayers: eventObj?.entries?.find((e) => e.team === teamA)?.players || [],
            teamBPlayers: eventObj?.entries?.find((e) => e.team === teamB)?.players || [],
            getPlayerPhoto: (name) => (playerMeta.get(canonicalPublicPlayer(name)) || playerMeta.get(name) || {}).photo || "",
            eventName: `${hl.eventName} · ${hl.name} ${hl.detail}`
          }
        });
      } catch (err) {
        console.error("Erro ao abrir highlight", err);
      } finally {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    }));
  }

  function renderNewsPage(item) {
    const event = item.tournamentId ? data.tournaments.find((candidate) => candidate.id === item.tournamentId) : null;
    const eventLogo = event ? tournamentMeta.get(event.id)?.logo : "";
    const body = String(item.body || item.summary || "").split(/\n{2,}/).map((paragraph) => paragraph.trim()).filter(Boolean).map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br />")}</p>`).join("");
    document.querySelector("#newsPage").innerHTML = `<a class="profile-back" href="#noticias">← Voltar às notícias</a><article class="news-detail-page"><header class="news-detail-header">${event ? `<a class="news-event-chip" href="#campeonato/${encodeURIComponent(event.id)}/overview">${eventLogo ? `<img src="${escapeHtml(eventLogo)}" alt="" />` : ""}<span>${escapeHtml(event.name)} <b>${event.year}</b></span></a>` : `<span class="news-detail-kicker">NOTÍCIA HLTPC</span>`}<h1>${escapeHtml(item.title)}</h1><p>${escapeHtml(item.summary)}</p><div><span>por <b>${escapeHtml(item.author)}</b></span><time>${formatDate(item.date)}</time></div></header>${item.image ? `<figure class="news-detail-image"><img src="${escapeHtml(item.image)}" alt="Imagem de ${escapeHtml(item.title)}" /></figure>` : ""}<div class="news-detail-body">${body || `<p>${escapeHtml(item.summary)}</p>`}</div>${event ? `<footer><span>CAMPEONATO RELACIONADO</span><a href="#campeonato/${encodeURIComponent(event.id)}/overview">${escapeHtml(event.name)} ${event.year} →</a></footer>` : ""}</article>`;
  }

  const mapLabel = (value) => ({ de_inferno: "Inferno", de_mirage: "Mirage", de_nuke: "Nuke", de_anubis: "Anubis", de_ancient: "Ancient", de_dust2: "Dust II", de_vertigo: "Vertigo", de_overpass: "Overpass", de_train: "Train", de_cache: "Cache" }[String(value || "").toLowerCase()] || String(value || "Mapa a definir").replace(/^de_/, ""));
  const KNOWN_MAPS = ["de_mirage", "de_inferno", "de_dust2", "de_nuke", "de_ancient", "de_anubis", "de_overpass", "de_vertigo", "de_train", "de_cache"];
  function mapAssetKey(raw) {
    const clean = String(raw || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!clean) return "";
    if (clean.includes("dust")) return "de_dust2";
    if (clean.includes("mirage")) return "de_mirage";
    if (clean.includes("inferno")) return "de_inferno";
    if (clean.includes("nuke")) return "de_nuke";
    if (clean.includes("ancient")) return "de_ancient";
    if (clean.includes("anubis")) return "de_anubis";
    if (clean.includes("overpass")) return "de_overpass";
    if (clean.includes("vertigo")) return "de_vertigo";
    if (clean.includes("train")) return "de_train";
    if (clean.includes("cache")) return "de_cache";
    return KNOWN_MAPS.includes(clean) ? clean : "";
  }
  const mapIconImg = (raw) => {
    const key = mapAssetKey(raw);
    return key ? `<img class="lt-map-icon" src="./assets/maps/icon-${key}.png" alt="" loading="lazy" />` : "";
  };
  const teamLogoMarkup = (team) => `<span class="match-team-logo">${teamBadge(team)}</span>`;
  const ratingTone = (rating) => Number(rating) >= 1.1 ? "high" : Number(rating) < .9 ? "low" : "mid";

  function matchMapPanelMarkup(match, teamA, teamB, scores) {
    const buildMapCard = (title, rawMap, mapScores, options = {}) => {
      const key = mapAssetKey(rawMap || title);
      const bgStyle = key ? `style="--map-bg:url('./assets/maps/bg-${key}.jpg')"` : "";
      const sA = mapScores[0] != null ? Number(mapScores[0]) : null;
      const sB = mapScores[1] != null ? Number(mapScores[1]) : null;
      const aWon = sA !== null && sB !== null && sA > sB;
      const bWon = sA !== null && sB !== null && sB > sA;
      const pickBadge = options.unplayed
        ? `<span class="lt-map-pick muted">Não disputado</span>`
        : options.pickedBy === "decider"
          ? `<span class="lt-map-pick decider">Decider</span>`
          : options.pickedBy
            ? `<span class="lt-map-pick">Pick · ${escapeHtml(options.pickedBy)}</span>`
            : options.indexLabel ? `<span class="lt-map-pick muted">${escapeHtml(options.indexLabel)}</span>` : "";
      const tabAttr = !options.unplayed && options.tabKey ? `data-jump-map-tab="${escapeHtml(options.tabKey)}" role="button" tabindex="0"` : "";
      return `<article class="lt-map-card ${key ? "has-bg" : ""} ${options.unplayed ? "unplayed" : ""}" ${bgStyle} ${tabAttr}>
        <div class="lt-map-card-top">${mapIconImg(rawMap || title)}<strong>${escapeHtml(title)}</strong>${pickBadge}</div>
        ${options.unplayed
          ? `<div class="lt-map-unplayed-note">A série já foi decidida</div>`
          : `<div class="lt-map-card-scores">
              <div class="lt-map-side ${aWon ? "winner" : ""}"><span class="lt-map-team-logo">${teamBadge(teamA)}</span><b>${sA ?? "—"}</b></div>
              <i class="lt-map-colon">:</i>
              <div class="lt-map-side right ${bWon ? "winner" : ""}"><b>${sB ?? "—"}</b><span class="lt-map-team-logo">${teamBadge(teamB)}</span></div>
            </div>`}
      </article>`;
    };

    if (!Array.isArray(match.maps) || !match.maps.length) {
      const rawMap = match.leetifyInfo?.mapName || match.demoInfo?.mapName || "";
      const title = mapLabel(rawMap);
      return `<section class="lt-series-maps-wrap"><div class="lt-map-cards single">${buildMapCard(title, rawMap, scores, { indexLabel: `${match.leetifyInfo?.rounds || match.demoInfo?.rounds || 0} rounds` })}</div></section>`;
    }

    const cards = match.maps.map((map, index) => {
      const title = map.name || mapLabel(map.mapName) || `Mapa ${index + 1}`;
      if (map.status === "not-played") {
        return buildMapCard(title, map.mapName || title, [], { unplayed: true });
      }
      const mapScores = String(map.score || "").match(/\d+/g) || [];
      const pick = map.pickedBy === "teamA" ? teamA : map.pickedBy === "teamB" ? teamB : map.pickedBy || "";
      return buildMapCard(title, map.mapName || title, mapScores, { pickedBy: pick, indexLabel: `Mapa ${index + 1}`, tabKey: `map-${index}` });
    }).join("");

    return `<section class="lt-series-maps-wrap"><div class="lt-map-cards">${cards}</div></section>`;
  }

  function matchStatsTable(team, stats, side) {
    const rows = stats.filter((player) => player.team === team);
    if (!rows.length) return "";
    return `<section class="match-stat-team team-${side} lt-match-table"><header>${teamLogoMarkup(team)}<a href="#time/${encodeURIComponent(team)}">${escapeHtml(team)}</a><span>${rows.length} jogadores</span></header><div class="match-stat-head lt-match-cols"><span>Jogador</span><span>K-D</span><span>A</span><span>+/-</span><span>ADR</span><span>HS%</span><span>KAST</span><span>Rating</span></div>${rows.map((player) => {
      const difference = Number(player.kills || 0) - Number(player.deaths || 0);
      const known = playerHistory.has(player.name);
      const meta = playerMeta.get(player.name) || {};
      const hsPct = player.kills ? `${((Number(player.headshots || 0) / Number(player.kills)) * 100).toFixed(0)}%` : "—";
      return `<div class="match-stat-row lt-match-cols"><span class="lt-match-player"><em class="lt-mini-avatar">${mediaImage(meta.photo, player.name, entityInitials(player.name))}</em><span>${known ? `<a href="#jogador/${encodeURIComponent(player.name)}">${escapeHtml(player.name)}</a>` : `<b>${escapeHtml(player.demoName || player.name)}</b>`}${player.demoName && player.demoName !== player.name ? `<small>jogou como ${escapeHtml(player.demoName)}</small>` : ""}</span></span><span>${player.kills}-${player.deaths}</span><span>${player.assists ?? "—"}</span><span class="${difference > 0 ? "positive" : difference < 0 ? "negative" : ""}">${difference > 0 ? "+" : ""}${difference}</span><span>${player.adr ?? "—"}</span><span>${hsPct}</span><span>${player.kast != null ? `${player.kast}%` : "—"}</span><strong><span class="rating-value ${ratingTone(player.rating)}">${player.rating || "—"}</span></strong></div>`;
    }).join("")}</section>`;
  }

  function statisticsSourceLabel(record) {
    if (record.statisticsSource === "mixed") return "Demo + Leetify · série";
    if (record.statisticsSource === "leetify") return `Leetify${record.statisticsStatus === "partial" ? " · parcial" : ""}`;
    if (record.statisticsSource === "demo") return `Demo${record.statisticsStatus === "partial" || record.demoInfo?.extractionStatus === "partial" ? " · parcial" : ""}`;
    if (record.statisticsSource === "manual") return "Sem estatísticas automáticas";
    return "Fonte não identificada";
  }

  function matchStatsViewsMarkup(match, teamA, teamB, options = {}) {
    const views = [{ key: "overall", label: "Geral", mapRaw: "", statistics: Array.isArray(match.statistics) ? match.statistics : [], source: statisticsSourceLabel(match) }];
    (match.maps || []).forEach((map, index) => { if (map.status === "not-played") return; views.push({ key: `map-${index}`, label: map.name || mapLabel(map.mapName) || `Mapa ${index + 1}`, mapRaw: map.mapName || map.name || "", statistics: Array.isArray(map.statistics) ? map.statistics : [], source: statisticsSourceLabel(map), score: map.score || "" }); });
    const tabs = views.length > 1 ? `<nav class="match-stat-tabs lt-map-stat-tabs" aria-label="Estatísticas por mapa">${views.map((view, index) => `<button type="button" class="${index === 0 ? "active" : ""}" data-match-stats-tab="${view.key}">${view.mapRaw ? mapIconImg(view.mapRaw) : ltIcon("general")}<span>${escapeHtml(view.label)}</span>${view.score ? `<small>${escapeHtml(view.score.replace(" - ", " : "))}</small>` : ""}</button>`).join("")}</nav>` : "";
    const panels = views.map((view, index) => {
      const body = view.statistics.length ? `${matchStatsTable(teamA, view.statistics, "a")}${matchStatsTable(teamB, view.statistics, "b")}` : `<div class="match-loading"><b>${options.loading && index === 0 ? "Buscando os números no Leetify…" : "Estatísticas não disponíveis neste recorte"}</b><span>${options.error && index === 0 ? escapeHtml(options.error) : "O placar oficial continua disponível."}</span></div>`;
      return `<div class="match-stat-panel" data-match-stats-panel="${view.key}" ${index === 0 ? "" : "hidden"}><div class="match-stat-context"><b>${index === 0 ? "Série completa" : escapeHtml(view.label)}</b></div>${body}</div>`;
    }).join("");
    return `${tabs}${panels}`;
  }

  function matchLineup(team, event, stats) {
    const roster = event?.entries.find((entry) => entry.team === team)?.players || stats.filter((player) => player.team === team).map((player) => player.name);
    return `<section class="match-lineup"><header>${teamLogoMarkup(team)}<a href="#time/${encodeURIComponent(team)}">${escapeHtml(team)}</a></header><div>${roster.map((player) => {
      const meta = playerMeta.get(player) || {};
      return `<a href="#jogador/${encodeURIComponent(player)}"><span>${meta.photo ? `<img src="${escapeHtml(meta.photo)}" alt="" />` : escapeHtml(player.slice(0, 2).toUpperCase())}</span><b>${escapeHtml(player)}</b></a>`;
    }).join("")}</div></section>`;
  }

  function drawMatchPage(match, options = {}) {
    const event = data.tournaments.find((item) => item.id === match.tournamentId);
    const teamA = match.teamA || match.slotA || "A decidir";
    const teamB = match.teamB || match.slotB || "A decidir";
    const stats = Array.isArray(match.statistics) ? match.statistics : [];
    const scores = String(match.score || "").match(/\d+/g) || [];
    const matchDescriptor = /\bMD\d\b/i.test(match.name || "") ? match.name : `${match.name || "Partida"} · MD${match.bestOf || 1}`;
    const back = event ? `#campeonato/${encodeURIComponent(event.id)}/matches` : "#campeonatos";
    const eventLogo = tournamentMeta.get(event?.id)?.logo || "";

    // Coleta demos e replays vinculados
    const demoLinks = [];
    const savedReplays = [];
    const replayByViewKey = new Map();
    const playedMaps = (match.maps || []).filter((m) => m.status !== "not-played");

    (match.maps || []).forEach((map, index) => {
      if (map.status === "not-played") return;
      const label = map.name || mapLabel(map.mapName) || `Mapa ${index + 1}`;
      const rawMap = map.mapName || map.name || "";
      if (map.demoUrl) demoLinks.push({ label, url: map.demoUrl });
      if (map.replayKey) {
        savedReplays.push({ id: map.replayKey, label, mapKey: mapAssetKey(rawMap), score: map.score || "", demoUrl: map.demoUrl || "" });
        replayByViewKey.set(`map-${index}`, map.replayKey);
      }
    });
    if (!demoLinks.length && match.demoUrl) {
      demoLinks.push({ label: mapLabel(match.demoInfo?.mapName) || "Demo da partida", url: match.demoUrl });
    }
    if (!savedReplays.length && match.replayKey) {
      savedReplays.push({ id: match.replayKey, label: mapLabel(match.demoInfo?.mapName) || "Mapa único", mapKey: mapAssetKey(match.demoInfo?.mapName || ""), score: match.score || "", demoUrl: match.demoUrl || "" });
      replayByViewKey.set("overall", match.replayKey);
    }

    // Recortes unificados (UMA ÚNICA barra de mapas no topo controla placar, tabela, rounds, deep analytics e replay!)
    const views = [{
      key: "overall",
      label: playedMaps.length > 1 ? "Série" : (mapLabel(match.leetifyInfo?.mapName || match.demoInfo?.mapName || playedMaps[0]?.mapName || playedMaps[0]?.name) || "Mapa único"),
      mapRaw: playedMaps.length > 1 ? "" : (match.leetifyInfo?.mapName || match.demoInfo?.mapName || playedMaps[0]?.mapName || playedMaps[0]?.name || ""),
      statistics: stats,
      score: scores.length >= 2 ? `${scores[0]} : ${scores[1]}` : "",
      replayId: playedMaps.length <= 1 ? (savedReplays[0]?.id || "all") : "all"
    }];
    if (playedMaps.length > 1) {
      (match.maps || []).forEach((map, index) => {
        if (map.status === "not-played") return;
        views.push({
          key: `map-${index}`,
          label: map.name || mapLabel(map.mapName) || `Mapa ${index + 1}`,
          mapRaw: map.mapName || map.name || "",
          statistics: Array.isArray(map.statistics) ? map.statistics : [],
          score: map.score ? map.score.replace(" - ", " : ") : "",
          pickedBy: map.pickedBy === "teamA" ? teamA : map.pickedBy === "teamB" ? teamB : map.pickedBy || "",
          replayId: replayByViewKey.get(`map-${index}`) || "all"
        });
      });
    }

    const buildMvpCard = (viewStats) => {
      const best = [...(viewStats || [])].sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0) || Number(b.kills || 0) - Number(a.kills || 0))[0];
      if (!best) return "";
      const mvpMeta = playerMeta.get(best.name) || {};
      const mvpLine = [
        `${best.kills}-${best.deaths}`,
        best.adr != null ? `${best.adr} ADR` : "",
        best.kast != null ? `${best.kast}% KAST` : ""
      ].filter(Boolean).join(" · ");
      return `<aside class="lt-match-mvp-inline"><div class="lt-mvp-photo">${mvpMeta.photo ? `<img src="${escapeHtml(mvpMeta.photo)}" alt="${escapeHtml(best.name || "MVP")}" />` : `<b>${escapeHtml((best.name || "MVP").slice(0, 2).toUpperCase())}</b>`}</div><div class="lt-mvp-copy"><span>${ltIcon("trophy")} DESTAQUE</span><h3>${playerHistory.has(best.name) ? `<a href="#jogador/${encodeURIComponent(best.name)}">${escapeHtml(best.name)}</a>` : escapeHtml(best.demoName || best.name)}</h3><p>${escapeHtml(mvpLine)}</p></div><strong class="lt-mvp-rating ${ratingTone(best.rating)}">${best.rating}<small>Rating</small></strong></aside>`;
    };

    // Barra única de seleção de mapa (substitui os 3 blocos duplicados!)
    const masterMapBar = (() => {
      if (views.length === 1) {
        const rawMap = views[0].mapRaw;
        const key = mapAssetKey(rawMap);
        const bgStyle = key ? `style="--map-bg:url('./assets/maps/bg-${key}.jpg')"` : "";
        return `<section class="lt-match-master-bar is-single"><div class="lt-master-card is-active ${key ? "has-bg" : ""}" ${bgStyle}><div class="lt-master-top">${mapIconImg(rawMap)}<strong>${escapeHtml(views[0].label)}</strong><span class="lt-map-pick muted">${match.leetifyInfo?.rounds || match.demoInfo?.rounds || 0} rounds</span></div><div class="lt-master-score"><span>${teamBadge(teamA)}</span><b>${scores[0] ?? "—"} : ${scores[1] ?? "—"}</b><span>${teamBadge(teamB)}</span></div></div></section>`;
      }
      const unplayedCards = (match.maps || [])
        .filter((m) => m.status === "not-played")
        .map((m) => {
          const title = m.name || mapLabel(m.mapName) || "Mapa";
          const key = mapAssetKey(m.mapName || title);
          return `<div class="lt-master-card is-unplayed ${key ? "has-bg" : ""}" ${key ? `style="--map-bg:url('./assets/maps/bg-${key}.jpg')"` : ""}><div class="lt-master-top">${mapIconImg(m.mapName || title)}<strong>${escapeHtml(title)}</strong><span class="lt-map-pick muted">Não jogado</span></div><div class="lt-master-sub">Série encerrada</div></div>`;
        }).join("");

      return `<section class="lt-match-master-bar" role="tablist" aria-label="Filtrar toda a partida por mapa">
        ${views.map((v, idx) => {
          const key = v.mapRaw ? mapAssetKey(v.mapRaw) : "";
          const bgStyle = key ? `style="--map-bg:url('./assets/maps/bg-${key}.jpg')"` : "";
          const sc = String(v.score || "").match(/\d+/g) || [];
          const aWon = sc.length >= 2 && Number(sc[0]) > Number(sc[1]);
          const bWon = sc.length >= 2 && Number(sc[1]) > Number(sc[0]);
          const pickTag = idx === 0
            ? `<span class="lt-map-pick">${playedMaps.length} mapas</span>`
            : v.pickedBy === "decider"
              ? `<span class="lt-map-pick decider">Decider</span>`
              : v.pickedBy
                ? `<span class="lt-map-pick">Pick · ${escapeHtml(v.pickedBy)}</span>`
                : `<span class="lt-map-pick muted">Mapa ${idx}</span>`;
          return `<button type="button" role="tab" class="lt-master-card ${idx === 0 ? "is-active" : ""} ${key ? "has-bg" : "is-series"}" ${bgStyle} data-master-view="${escapeHtml(v.key)}" aria-selected="${idx === 0 ? "true" : "false"}">
            <div class="lt-master-top">${v.mapRaw ? mapIconImg(v.mapRaw) : ltIcon("general")}<strong>${escapeHtml(v.label)}</strong>${pickTag}</div>
            <div class="lt-master-score"><span class="${aWon ? "is-win" : ""}">${teamBadge(teamA)}<b>${sc[0] ?? "—"}</b></span><i>:</i><span class="${bWon ? "is-win" : ""}"><b>${sc[1] ?? "—"}</b>${teamBadge(teamB)}</span></div>
          </button>`;
        }).join("")}
        ${unplayedCards}
      </section>`;
    })();

    const hasDeep = savedReplays.length > 0;
    const sectionTabs = `
      <nav class="lt-match-section-tabs" role="tablist" aria-label="Seções da partida">
        <button type="button" role="tab" class="active" data-match-section="overview">${ltIcon("general")}<span>Placar &amp; Estatísticas</span></button>
        ${hasDeep ? `<button type="button" role="tab" data-match-section="deep">${ltIcon("activity")}<span>Análise Profunda</span></button>` : ""}
        <button type="button" role="tab" data-match-section="replay">${ltIcon("openings")}<span>Replay &amp; Demo</span>${savedReplays.length ? `<small>${savedReplays.length}</small>` : ""}</button>
      </nav>`;

    const statsPanels = views.map((view, index) => {
      const body = view.statistics.length
        ? `${matchStatsTable(teamA, view.statistics, "a")}${matchStatsTable(teamB, view.statistics, "b")}`
        : `<div class="match-loading"><b>${options.loading && index === 0 ? "Buscando os números no Leetify…" : "Estatísticas não disponíveis neste recorte"}</b><span>${options.error && index === 0 ? escapeHtml(options.error) : "O placar oficial continua disponível."}</span></div>`;
      return `<div class="match-stat-panel" data-match-stats-panel="${view.key}" ${index === 0 ? "" : "hidden"}>${body}</div>`;
    }).join("");

    document.querySelector("#matchPage").innerHTML = `
      <a class="profile-back" href="${back}">← Voltar ao campeonato</a>
      <article class="match-detail-page">
        <header class="match-detail-hero">
          <a class="match-event-link" href="#campeonato/${encodeURIComponent(event?.id || "")}/overview">${eventLogo ? `<img src="${escapeHtml(eventLogo)}" alt="" />` : ""}<span><b>${escapeHtml(event?.name || "Campeonato HLTPC")}</b><small>${event?.year || ""}</small></span></a>
          <div class="match-detail-team team-a"><div class="match-team-art">${teamLogoMarkup(teamA)}</div><a href="#time/${encodeURIComponent(teamA)}">${escapeHtml(teamA)}</a></div>
          <div class="match-detail-score"><time>${escapeHtml(match.subtitle || "Data a definir")}</time><strong>${scores.length ? `${scores[0]} <i>:</i> ${scores[1]}` : "VS"}</strong><span>${escapeHtml(matchDescriptor)}</span></div>
          <div class="match-detail-team team-b"><div class="match-team-art">${teamLogoMarkup(teamB)}</div><a href="#time/${encodeURIComponent(teamB)}">${escapeHtml(teamB)}</a></div>
        </header>
        ${masterMapBar}
        ${sectionTabs}
        <section class="match-tab-pane" data-match-pane="overview">
          <header class="lt-match-stats-header">
            <div><span data-match-view-kicker>DESEMPENHO · ${escapeHtml(views[0].label.toUpperCase())}</span><h2>Estatísticas da partida</h2></div>
            <div id="matchMvpSlot">${buildMvpCard(views[0].statistics)}</div>
          </header>
          ${statsPanels}
          <div id="matchInlineRounds"></div>
        </section>
        ${hasDeep ? `<section class="match-tab-pane" data-match-pane="deep" hidden><div id="matchDeepStats"></div></section>` : ""}
        <section class="match-tab-pane" data-match-pane="replay" hidden>
          <div id="matchDemoAnalyzer"></div>
        </section>
      </article>`;

    const teamALogo = teamMeta.get(teamA)?.logo || "";
    const teamBLogo = teamMeta.get(teamB)?.logo || "";
    const teamAPlayers = (event?.entries?.find((e) => e.team === teamA)?.players) || (match.statistics || []).filter((r) => r.team === teamA).map((r) => r.name);
    const teamBPlayers = (event?.entries?.find((e) => e.team === teamB)?.players) || (match.statistics || []).filter((r) => r.team === teamB).map((r) => r.name);
    const eventName = event ? `${event.name} ${event.year || ""}`.trim() : "HLTPC";

    let deepCtrl = null;
    let inlineRoundsCtrl = null;
    const demoCtrl = window.HLTPCDemoAnalyzer?.mount(document.querySelector("#matchDemoAnalyzer"), {
      teamA, teamB, teamALogo, teamBLogo, teamAPlayers, teamBPlayers, eventName, matchId: match.id, demoLinks, savedReplays,
      getPlayerPhoto: (name) => (playerMeta.get(canonicalPublicPlayer(name)) || playerMeta.get(name) || {}).photo || ""
    });

    if (savedReplays.length) {
      Promise.resolve(window.HLTPCDeepStats?.mountMatchDeepStats(document.querySelector("#matchDeepStats"), {
        match, teamA, teamB, teamAPlayers, teamBPlayers, savedReplays, eventName,
        externalScope: views[0].replayId || "all",
        hideScopePills: true,
        helpers: { mapAssetKey, mapLabel, mapIconImg, ratingTone, playerAvatar }
      })).then((ctrl) => { deepCtrl = ctrl; });

      Promise.resolve(window.HLTPCDeepStats?.mountMatchDeepStats(document.querySelector("#matchInlineRounds"), {
        match, teamA, teamB, teamAPlayers, teamBPlayers, savedReplays, eventName,
        externalScope: views[0].replayId || "all",
        hideScopePills: true,
        mode: "rounds-only",
        helpers: { mapAssetKey, mapLabel, mapIconImg, ratingTone, playerAvatar }
      })).then((ctrl) => { inlineRoundsCtrl = ctrl; });
    }

    const switchMasterView = (key) => {
      const targetView = views.find((v) => v.key === key) || views[0];
      document.querySelectorAll("[data-master-view]").forEach((btn) => {
        const active = btn.dataset.masterView === targetView.key;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
      });
      document.querySelectorAll("[data-match-stats-panel]").forEach((panel) => {
        panel.hidden = panel.dataset.matchStatsPanel !== targetView.key;
      });
      const kicker = document.querySelector("[data-match-view-kicker]");
      if (kicker) kicker.textContent = `DESEMPENHO · ${targetView.label.toUpperCase()}`;
      const mvpSlot = document.querySelector("#matchMvpSlot");
      if (mvpSlot) mvpSlot.innerHTML = buildMvpCard(targetView.statistics.length ? targetView.statistics : stats);

      const scopeId = targetView.replayId || "all";
      deepCtrl?.setScope?.(scopeId);
      inlineRoundsCtrl?.setScope?.(scopeId);
      if (scopeId !== "all") demoCtrl?.selectByReplayId?.(scopeId);
    };

    document.querySelectorAll("[data-master-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchMasterView(btn.dataset.masterView));
    });

    document.querySelectorAll("[data-match-section]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.matchSection;
        document.querySelectorAll("[data-match-section]").forEach((b) => b.classList.toggle("active", b === btn));
        document.querySelectorAll("[data-match-pane]").forEach((p) => { p.hidden = p.dataset.matchPane !== target; });
      });
    });
  }

  let matchRenderToken = 0;
  async function renderMatchPage(match) {
    const token = ++matchRenderToken;
    const shouldFetch = !Array.isArray(match.statistics) || !match.statistics.length;
    drawMatchPage(match, { loading: shouldFetch && Boolean(leetifyId(match.leetifyUrl)) });
    if (!shouldFetch || !leetifyId(match.leetifyUrl)) return;
    try {
      const enriched = await fetchLeetifyMatch(match);
      Object.assign(match, enriched);
      if (token === matchRenderToken) drawMatchPage(match);
    } catch (reason) {
      if (token === matchRenderToken) drawMatchPage(match, { error: `Não foi possível consultar o Leetify: ${reason.message}` });
    }
  }

  let lastNavigationPage = "";

  function navigate() {
    const requested = location.hash.slice(1) || "inicio";
    const [rawRoute, parameter, detail] = requested.split("/");
    const requestedRoute = rawRoute === "hall-da-fama" || rawRoute === "awards" ? "rankings" : rawRoute;
    const route = document.querySelector(`[data-view="${CSS.escape(requestedRoute)}"]`) ? requestedRoute : "inicio";
    const pageKey = route === "rankings" ? "rankings" : `${route}:${decodeURIComponent(parameter || "")}`;
    const sameEntityTabSwitch = Boolean(lastNavigationPage && lastNavigationPage === pageKey);
    const prevScrollY = window.scrollY;

    if (route === "rankings") {
      renderRankingsPage(parameter || "awards");
    }
    if (route === "jogador" && parameter) {
      const player = decodeURIComponent(parameter);
      if (playerHistory.has(player)) renderPlayerProfile(player, detail); else location.hash = "jogadores";
    }
    if (route === "time" && parameter) {
      const requestedTeam = decodeURIComponent(parameter);
      const team = canonicalTeamName(requestedTeam);
      if (teams.has(team)) {
        if (team !== requestedTeam) location.hash = `time/${encodeURIComponent(team)}/${detail || "overview"}`;
        else renderTeamProfile(team, detail);
      } else location.hash = "times";
    }
    if (route === "campeonato" && parameter) {
      const event = data.tournaments.find((item) => item.id === decodeURIComponent(parameter));
      if (event) renderTournamentPage(event, detail); else location.hash = "campeonatos";
    }
    if (route === "partida" && parameter) {
      const match = data.matches.find((item) => item.id === decodeURIComponent(parameter));
      if (match) renderMatchPage(match); else location.hash = "campeonatos";
    }
    if (route === "noticia" && parameter) {
      const item = data.news.find((candidate) => candidate.id === decodeURIComponent(parameter));
      if (item) renderNewsPage(item); else location.hash = "noticias";
    }
    document.querySelectorAll(".view").forEach((view) => {
      const isCurrent = view.dataset.view === route;
      view.classList.toggle("active", isCurrent);
      view.classList.toggle("lt-fade-in", isCurrent && !sameEntityTabSwitch);
    });
    const navRoute = ({ jogador: "jogadores", time: "times", campeonato: "campeonatos", partida: "campeonatos", noticia: "", noticias: "", topico: "forum" })[route] ?? route;
    document.querySelectorAll("[data-route]").forEach((link) => { const active = link.dataset.route === navRoute; link.classList.toggle("active", active); if (active) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current"); });
    window.dispatchEvent(new CustomEvent("hltpc:view", { detail: { route, parameter } }));

    if (sameEntityTabSwitch) {
      requestAnimationFrame(() => window.scrollTo({ top: prevScrollY, behavior: "instant" }));
    } else {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    lastNavigationPage = pageKey;
  }

  document.querySelector(".skip-link").addEventListener("click", (event) => {
    event.preventDefault();
    document.querySelector("#mainContent").focus();
    document.querySelector("#mainContent").scrollIntoView();
  });
  document.querySelector("#playerSearch")?.addEventListener("input", (event) => renderPlayers(event.target.value));
  document.querySelector("#playerFilterToggle")?.addEventListener("click", (event) => {
    const panel = document.querySelector("#playerFilterPanel");
    if (!panel) return;
    const willOpen = panel.hidden;
    panel.hidden = !willOpen;
    event.currentTarget.setAttribute("aria-expanded", String(willOpen));
    event.currentTarget.classList.toggle("is-open", willOpen);
    if (willOpen) renderPlayerFilterPanel();
  });
  document.querySelector("#teamSearch")?.addEventListener("input", (event) => renderTeams(event.target.value));
  document.querySelector("#teamFilterToggle")?.addEventListener("click", (event) => {
    const panel = document.querySelector("#teamFilterPanel");
    if (!panel) return;
    const willOpen = panel.hidden;
    panel.hidden = !willOpen;
    event.currentTarget.setAttribute("aria-expanded", String(willOpen));
    event.currentTarget.classList.toggle("is-open", willOpen);
    if (willOpen) renderTeamFilterPanel();
  });
  document.addEventListener("click", (event) => {
    const card = event.target.closest("[data-open-match]");
    if (!card || event.target.closest("a,button,summary")) return;
    location.hash = `partida/${encodeURIComponent(card.dataset.openMatch)}/overview`;
  });
  document.addEventListener("keydown", (event) => {
    const card = event.target.closest("[data-open-match]");
    if (!card || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    location.hash = `partida/${encodeURIComponent(card.dataset.openMatch)}/overview`;
  });
  document.querySelectorAll("#tournamentFilters button").forEach((button) => button.addEventListener("click", () => {
    document.querySelectorAll("#tournamentFilters button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    renderTournaments(button.dataset.filter);
  }));
  window.addEventListener("hashchange", navigate);

  let forumTopicsCache = null;
  let forumTopicsLoading = false;

  function ensureForumTopics(onReady) {
    if (forumTopicsCache !== null || forumTopicsLoading) return;
    forumTopicsLoading = true;
    fetch("/api/community?action=topics")
      .then((r) => (r.ok ? r.json() : { topics: [] }))
      .then((payload) => {
        forumTopicsCache = Array.isArray(payload.topics) ? payload.topics : [];
        onReady?.();
      })
      .catch(() => { forumTopicsCache = []; })
      .finally(() => { forumTopicsLoading = false; });
  }

  function initGlobalSearch() {
    const root = document.querySelector("#globalSearch");
    const input = document.querySelector("#globalSearchInput");
    const panel = document.querySelector("#globalSearchResults");
    if (!root || !input || !panel) return;
    let activeIdx = -1;

    const close = () => {
      panel.hidden = true;
      input.setAttribute("aria-expanded", "false");
      activeIdx = -1;
    };

    const renderResults = () => {
      const q = input.value.trim().toLocaleLowerCase("pt-BR");
      if (!q) { close(); return; }
      ensureForumTopics(() => { if (input.value.trim()) renderResults(); });

      const matchedPlayers = data.players
        .filter((p) => {
          const alias = String(playerMeta.get(p)?.alias || "");
          return p.toLocaleLowerCase("pt-BR").includes(q) || alias.toLocaleLowerCase("pt-BR").includes(q);
        })
        .slice(0, 4)
        .map((p) => {
          const hist = [...(playerHistory.get(p) || [])].sort(byNewest);
          const photo = playerMeta.get(p)?.photo || "";
          return { href: `#jogador/${encodeURIComponent(p)}`, title: p, sub: hist[0]?.team || "Jogador HLTPC", thumb: photo ? `<img src="${escapeHtml(photo)}" alt="" />` : `<b>${escapeHtml(p.slice(0, 2).toUpperCase())}</b>`, round: true };
        });

      const matchedTeams = [...teams.keys()]
        .filter((t) => t.toLocaleLowerCase("pt-BR").includes(q))
        .slice(0, 4)
        .map((t) => ({ href: `#time/${encodeURIComponent(t)}`, title: t, sub: `${(teams.get(t) || []).length} participações`, thumb: teamBadge(t) }));

      const matchedEvents = data.tournaments
        .filter((ev) => `${ev.name} ${ev.year}`.toLocaleLowerCase("pt-BR").includes(q))
        .sort(compareEventsNewest)
        .slice(0, 4)
        .map((ev) => {
          const logo = tournamentMeta.get(ev.id)?.logo || "";
          return { href: `#campeonato/${encodeURIComponent(ev.id)}/overview`, title: `${ev.name} ${ev.year}`, sub: categoryLabel(ev.category), thumb: logo ? `<img src="${escapeHtml(logo)}" alt="" />` : `<b>${escapeHtml(entityInitials(ev.name))}</b>` };
        });

      const matchedNews = data.news
        .filter((n) => `${n.title} ${n.summary}`.toLocaleLowerCase("pt-BR").includes(q))
        .slice(0, 3)
        .map((n) => ({ href: `#noticia/${encodeURIComponent(n.id)}`, title: n.title, sub: formatDate(n.date), thumb: n.image ? `<img src="${escapeHtml(n.image)}" alt="" />` : `<b>N</b>` }));

      const matchedForum = (forumTopicsCache || [])
        .filter((t) => `${t.title || ""} ${t.category || ""} ${t.author || ""}`.toLocaleLowerCase("pt-BR").includes(q))
        .slice(0, 3)
        .map((t) => ({ href: `#topico/${encodeURIComponent(t.id)}`, title: t.title || "Tópico", sub: `Fórum · por ${t.author || "Comunidade"}`, thumb: `<b>#</b>` }));

      const groups = [
        ["Jogadores", matchedPlayers],
        ["Times", matchedTeams],
        ["Campeonatos", matchedEvents],
        ["Notícias", matchedNews],
        ["Fórum", matchedForum]
      ].filter(([, items]) => items.length);

      if (!groups.length) {
        panel.innerHTML = `<div class="gs-empty">Nenhum resultado para “${escapeHtml(input.value.trim())}”</div>`;
      } else {
        panel.innerHTML = groups.map(([label, items]) => `
          <div class="gs-group">
            <span class="gs-group-title">${label}</span>
            ${items.map((item) => `<a class="gs-item" role="option" href="${item.href}"><span class="gs-thumb ${item.round ? "round" : ""}">${item.thumb}</span><div><b>${escapeHtml(item.title)}</b><small>${escapeHtml(item.sub)}</small></div><i>→</i></a>`).join("")}
          </div>`).join("");
      }
      panel.hidden = false;
      input.setAttribute("aria-expanded", "true");
      activeIdx = -1;
      panel.querySelectorAll(".gs-item").forEach((link) => link.addEventListener("click", () => { input.value = ""; close(); }));
    };

    input.addEventListener("input", renderResults);
    input.addEventListener("focus", () => { ensureForumTopics(); if (input.value.trim()) renderResults(); });
    input.addEventListener("keydown", (e) => {
      const items = [...panel.querySelectorAll(".gs-item")];
      if (e.key === "Escape") { close(); input.blur(); return; }
      if (!items.length) return;
      if (e.key === "ArrowDown") { e.preventDefault(); activeIdx = (activeIdx + 1) % items.length; items.forEach((el, i) => el.classList.toggle("active", i === activeIdx)); items[activeIdx].scrollIntoView({ block: "nearest" }); }
      else if (e.key === "ArrowUp") { e.preventDefault(); activeIdx = (activeIdx - 1 + items.length) % items.length; items.forEach((el, i) => el.classList.toggle("active", i === activeIdx)); items[activeIdx].scrollIntoView({ block: "nearest" }); }
      else if (e.key === "Enter" && activeIdx >= 0) { e.preventDefault(); items[activeIdx].click(); }
    });

    document.addEventListener("click", (e) => { if (!root.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName;
      if ((e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(tag)) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        input.focus();
        input.select();
      }
    });
  }

  renderHero();
  renderTicker();
  renderNews();
  renderHomeUpcoming();
  renderTeamPowerRanking();
  renderRanking();
  renderMatches();
  renderTournaments();
  renderPlayerFilterPanel();
  renderTeamFilterPanel();
  renderPlayers();
  renderTeams();
  preloadDeepAnalytics();
  initGlobalSearch();
  navigate();
})();
