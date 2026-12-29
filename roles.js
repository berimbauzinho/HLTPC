(() => {
  "use strict";

  // IGLs confirmados manualmente (liderança é ortogonal aos números individuais no CS2)
  const DEFAULT_MANUAL_ROLES = {
    Martin: { primary: "IGL", subrole: "IGL AWPer", tRole: "Lurker / Tático", ctRole: "AWPer CT", secondary: ["AWPer"] },
    hhh: { primary: "IGL", subrole: "IGL Fragging", tRole: "Lurker", ctRole: "Âncora / Flex", secondary: ["AWPer"] },
    Cuazzi: { primary: "IGL", subrole: "IGL Opener / Util", tRole: "Opener", ctRole: "Âncora", secondary: ["Suporte"] },
    ROMAOCrazy: { primary: "IGL", subrole: "IGL Suporte", tRole: "Suporte (Bomb)", ctRole: "Rotator (Miolo)", secondary: ["Suporte"] },
    "190": { secondary: ["IGL"] }
  };

  const PRIMARY_ROLE_OPTIONS = ["AWPer", "Rifler", "Suporte", "IGL"];
  const T_ROLE_OPTIONS = [
    "Opener (Solo)",
    "Opener / Entry",
    "Entry (Pack)",
    "Pack / Trade",
    "Pack / Closer",
    "Lurker",
    "Lurker / Tático",
    "Closer",
    "Suporte (Bomb)",
    "Suporte (Pack)",
    "AWPer",
    "Flex"
  ];
  const CT_ROLE_OPTIONS = [
    "Âncora",
    "Âncora (Agressivo)",
    "Âncora / Flex",
    "Rotator (Miolo)",
    "Rotator / Agressivo",
    "Agressivo / Info",
    "AWPer CT",
    "Flex"
  ];
  const SECONDARY_ROLE_OPTIONS = ["AWPer", "Rifler", "Suporte", "IGL", "Entry", "Lurker", "Âncora"];

  // Ícones SVG limpos para cada função (inspirados no padrão esports/HLTV)
  const ROLE_ICONS = {
    AWPer: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><line x1="12" y1="2" x2="12" y2="7"/><line x1="12" y1="17" x2="12" y2="22"/><line x1="2" y1="12" x2="7" y2="12"/><line x1="17" y1="12" x2="22" y2="12"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/></svg>`,
    Rifler: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 14.5h11l2-3h5"/><path d="M6 14.5l-1.5 5"/><path d="M12 14.5l1 4.5"/><path d="M15 11.5V8.5h-4v3"/><path d="M2 12.5l1.5 2"/></svg>`,
    Suporte: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5.5c0 4.6-3 7.9-7 9.5-4-1.6-7-4.9-7-9.5V6l7-3z"/><path d="M12 8.5v7M8.5 12h7"/></svg>`,
    IGL: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 17.5L5.5 8l4.5 4.2L12 5.5l2 6.7L18.5 8l2 9.5z"/><line x1="4" y1="20.5" x2="20" y2="20.5"/></svg>`,
    Entry: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/></svg>`,
    Lurker: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.7"/></svg>`,
    "Âncora": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5.5" r="2.2"/><line x1="12" y1="7.7" x2="12" y2="20"/><line x1="8.5" y1="11" x2="15.5" y2="11"/><path d="M5.5 14c.6 4.2 3.3 6.5 6.5 6.5s5.9-2.3 6.5-6.5"/></svg>`,
    TR: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.8c3 3.2 6.2 6.6 6.2 11a6.2 6.2 0 1 1-12.4 0c0-2.4 1.1-4.6 2.5-6.3.1 1.7 1.2 2.7 2.1 2.9-.3-2.5.4-5.2 1.6-7.6z"/></svg>`,
    CT: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7.5 3.2v5.4c0 4.6-3.1 8-7.5 9.6-4.4-1.6-7.5-5-7.5-9.6V6.2L12 3z"/><path d="M9.2 12.2l2 2 3.8-4.1"/></svg>`,
    Flex: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>`
  };

  const ROLE_SLUG = {
    AWPer: "awper",
    Rifler: "rifler",
    Suporte: "support",
    IGL: "igl",
    Entry: "entry",
    Lurker: "lurker",
    "Âncora": "anchor",
    TR: "t",
    CT: "ct",
    Flex: "flex"
  };

  function roleIcon(roleName, cls = "") {
    const raw = String(roleName || "").trim();
    let key = raw;
    if (!ROLE_ICONS[key]) {
      const low = raw.toLowerCase();
      if (low.includes("awp")) key = "AWPer";
      else if (low.includes("igl")) key = "IGL";
      else if (low.includes("sup")) key = "Suporte";
      else if (low.includes("ancora") || low.includes("âncora")) key = "Âncora";
      else if (low.includes("lurk") || low.includes("closer")) key = "Lurker";
      else if (low.includes("entry") || low.includes("open")) key = "Entry";
      else if (low.includes("flex") || low.includes("rotat")) key = "Flex";
      else key = "Rifler";
    }
    return `<i class="role-ico is-${ROLE_SLUG[key] || "rifler"} ${cls}">${ROLE_ICONS[key] || ROLE_ICONS.Rifler}</i>`;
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

  function inferRolesFromStats(player, careerSummary = null, deep = null) {
    const s = careerSummary || {};
    const d = deep || {};
    const manual = DEFAULT_MANUAL_ROLES[player] || {};

    const rating = Number(s.rating || 0);
    const adr = Number(s.adr || 0);
    const apr = Number(s.apr || 0);
    const udr = Number(s.utilityPerRound || 0);
    const kills = Math.max(1, Number(d.kills || s.kills || 1));
    const awpKills = Number(d.weapons?.AWP?.k || 0) + Number(d.weapons?.["SSG 08"]?.k || 0);
    const awpKillPct = (awpKills / kills) * 100;
    const awpRoundPct = Number(d.awpRoundPct || 0);
    const ctAwpPct = Number(d.ct?.awpRoundPct || 0);

    const tRounds = Math.max(1, Number(d.t?.rounds || 0));
    const ctRounds = Math.max(1, Number(d.ct?.rounds || 0));
    const hasDemoSides = (d.t?.rounds || 0) >= 12 && (d.ct?.rounds || 0) >= 12;

    const tOpAtt = hasDemoSides ? ((Number(d.t.openingKills || 0) + Number(d.t.openingDeaths || 0)) / tRounds) * 100 : (s.rounds ? ((Number(s.openingKills || 0) + Number(s.openingDeaths || 0)) / s.rounds) * 100 : 18);
    const ctOpAtt = hasDemoSides ? ((Number(d.ct.openingKills || 0) + Number(d.ct.openingDeaths || 0)) / ctRounds) * 100 : 18;
    const tDist = Number(d.t?.avgAllyDist || 530);
    const ctDist = Number(d.ct?.avgAllyDist || 820);
    const tSurv = Number(d.t?.survPct || d.survPct || 28);
    const ctSurv = Number(d.ct?.survPct || d.survPct || 34);
    const tDeathSec = Number(d.t?.avgDeathSec || 54);
    const tradedDeathPct = d.deaths ? (Number(d.tradedDeaths || 0) / d.deaths) * 100 : 20;
    const tradeRatePct = d.tradeOpps ? (Number(d.tradeKills || 0) / d.tradeOpps) * 100 : 20;
    const plants = Number(d.plants || 0);
    const cl = sumClutches(d.clutches);

    // 1) Função Primária
    const isAwper = awpRoundPct >= 8.0 || awpKillPct >= 11.0;
    const isSupport = !isAwper && (
      (udr >= 6.8 && tOpAtt < 15) ||
      (tOpAtt < 12 && (plants >= 8 || udr >= 5.5 || apr >= 0.27) && rating < 1.18) ||
      (tOpAtt < 10 && rating < 0.85)
    );
    let primary = "Rifler";
    if (manual.primary) primary = manual.primary;
    else if (isAwper) primary = "AWPer";
    else if (isSupport) primary = "Suporte";

    // 2) Subfunção
    let subrole = "Rifler";
    if (manual.subrole) {
      subrole = manual.subrole;
    } else if (primary === "AWPer") {
      if (tOpAtt >= 22) subrole = "AWPer Agressivo";
      else if (udr >= 5.5 || plants >= 10) subrole = "AWPer Fixo / Sup";
      else subrole = "AWPer Closer";
    } else if (primary === "Suporte") {
      subrole = udr >= 5.8 ? "Suporte Utilitário" : "Pack / Suporte";
    } else {
      if (rating >= 1.25 && tOpAtt >= 27) subrole = "Star Opener";
      else if (rating >= 1.25 && tOpAtt < 18) subrole = "Star Closer";
      else if (rating >= 1.22) subrole = "Star Rifler";
      else if (tOpAtt >= 28 && (tDeathSec <= 49 || tSurv <= 22)) subrole = "Entry Fragger";
      else if (tDist >= 660 && tSurv >= 30) subrole = "Lurker / Closer";
      else if (tradedDeathPct >= 23 && tOpAtt >= 20) subrole = "Entry / Pack";
      else if (tradeRatePct >= 28) subrole = "Pack / Trade";
      else subrole = "Pack / Flex";
    }

    // 3) Função TR (Ataque)
    let tRole = "Pack / Flex";
    if (manual.tRole) {
      tRole = manual.tRole;
    } else if (primary === "Suporte") {
      tRole = plants >= 10 ? "Suporte (Bomb)" : "Suporte (Pack)";
    } else if (tDist >= 650 && tOpAtt >= 24) {
      tRole = "Opener (Solo)";
    } else if (tDist >= 640) {
      tRole = "Lurker";
    } else if (tOpAtt >= 28) {
      tRole = "Opener / Entry";
    } else if (tOpAtt >= 22) {
      tRole = tradedDeathPct >= 22 ? "Entry (Pack)" : "Opener";
    } else if (tSurv >= 36 && rating >= 1.15) {
      tRole = "Closer";
    } else if (plants >= 10 && rating < 1.05) {
      tRole = "Suporte (Bomb)";
    } else if (tradeRatePct >= 25 || tDist <= 530) {
      tRole = "Pack / Trade";
    } else {
      tRole = "Pack / Closer";
    }

    // 4) Função CT (Defesa)
    let ctRole = "Flex";
    if (manual.ctRole) {
      ctRole = manual.ctRole;
    } else if (ctAwpPct >= 14.0) {
      ctRole = "AWPer CT";
    } else if (ctDist >= 850 && ctOpAtt >= 25) {
      ctRole = "Âncora (Agressivo)";
    } else if (ctDist >= 840) {
      ctRole = "Âncora";
    } else if (ctOpAtt >= 27 && ctSurv < 30) {
      ctRole = "Agressivo / Info";
    } else if (ctOpAtt >= 26) {
      ctRole = "Rotator / Agressivo";
    } else if (ctDist <= 780) {
      ctRole = "Rotator (Miolo)";
    } else {
      ctRole = ctSurv >= 38 ? "Âncora" : "Flex";
    }

    // 5) Outras funções (Secundárias)
    const secSet = new Set(Array.isArray(manual.secondary) ? manual.secondary : []);
    if (!manual.secondary) {
      if (primary !== "Suporte" && (udr >= 5.2 || plants >= 10 || apr >= 0.28)) secSet.add("Suporte");
      if (primary !== "AWPer" && (awpRoundPct >= 5.5 || awpKillPct >= 7.5)) secSet.add("AWPer");
      if (primary !== "Rifler" && rating >= 1.02 && adr >= 76) secSet.add("Rifler");
      if (ctRole.includes("Âncora") && primary === "Rifler" && secSet.size < 2) secSet.add("Âncora");
      if (tRole.includes("Lurker") && secSet.size < 2) secSet.add("Lurker");
      if (tRole.includes("Entry") && primary === "Rifler" && secSet.size < 2) secSet.add("Entry");
      if (primary === "Suporte" && cl.won >= 2 && tSurv >= 36 && secSet.size < 2) secSet.add("Lurker");
    }
    secSet.delete(primary);
    const secondary = [...secSet].slice(0, 2);

    return { primary, subrole, tRole, ctRole, secondary, source: "auto" };
  }

  function resolvePlayerRoles(player, playerMetaObj = null, careerSummary = null, deep = null) {
    const auto = inferRolesFromStats(player, careerSummary, deep);
    const custom = playerMetaObj?.roles;
    if (!custom || typeof custom !== "object") return auto;
    const hasCustom = Boolean(custom.primary || custom.subrole || custom.tRole || custom.ctRole || (Array.isArray(custom.secondary) && custom.secondary.length));
    if (!hasCustom) return auto;
    return {
      primary: custom.primary || auto.primary,
      subrole: custom.subrole || auto.subrole,
      tRole: custom.tRole || auto.tRole,
      ctRole: custom.ctRole || auto.ctRole,
      secondary: Array.isArray(custom.secondary) && custom.secondary.length ? custom.secondary.slice(0, 2) : auto.secondary,
      source: "manual"
    };
  }

  function renderRoleHeroStrip(roles) {
    if (!roles) return "";
    const slug = ROLE_SLUG[roles.primary] || "rifler";
    const secondaryHtml = roles.secondary?.length
      ? roles.secondary.map((sec) => `<span class="role-badge is-sec">${roleIcon(sec, "is-xs")}<span>${esc(sec)}</span></span>`).join("")
      : "";
    return `
      <div class="hltv-role-strip" aria-label="Funções do jogador">
        <span class="role-badge is-primary is-${slug}">${roleIcon(roles.primary)}<b>${esc(roles.primary)}</b><em>${esc(roles.subrole)}</em></span>
        <span class="role-badge is-side is-t">${ROLE_ICONS.TR}<small>TR</small><b>${esc(roles.tRole)}</b></span>
        <span class="role-badge is-side is-ct">${ROLE_ICONS.CT}<small>CT</small><b>${esc(roles.ctRole)}</b></span>
        ${secondaryHtml ? `<span class="role-sec-group">${secondaryHtml}</span>` : ""}
      </div>`;
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));
  }

  window.HLTPCRoles = {
    DEFAULT_MANUAL_ROLES,
    PRIMARY_ROLE_OPTIONS,
    T_ROLE_OPTIONS,
    CT_ROLE_OPTIONS,
    SECONDARY_ROLE_OPTIONS,
    ROLE_ICONS,
    ROLE_SLUG,
    roleIcon,
    resolvePlayerRoles,
    renderRoleHeroStrip
  };
})();
