export default async (request) => {
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" }
    });
  }

  const url = new URL(request.url);
  const steamId = String(url.searchParams.get("steamId") || "").trim();
  if (!/^\d{17}$/.test(steamId)) {
    return new Response(JSON.stringify({ error: "SteamID64 inválido." }), {
      status: 400,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  }

  try {
    const response = await fetch(`https://api.cs-prod.leetify.com/api/mini-profiles/${encodeURIComponent(steamId)}`, {
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json", "User-Agent": "HLTPC-Portal/1.0" }
    });

    if (response.status === 404) {
      return new Response(JSON.stringify({ found: false, steam64Id: steamId }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=1800",
          "Netlify-CDN-Cache-Control": "public, max-age=3600, durable",
          "Netlify-Vary": "query=steamId"
        }
      });
    }

    if (!response.ok) {
      return new Response(JSON.stringify({ found: false, steam64Id: steamId, error: `Upstream ${response.status}` }), {
        status: 502,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }

    const raw = await response.json();
    const ranks = Array.isArray(raw.ranks) ? raw.ranks : [];
    const premier = ranks.find((r) => r.type === "premier" && Number(r.skillLevel) > 0)?.skillLevel || null;
    const faceitLevel = ranks.find((r) => r.dataSource === "faceit" && Number(r.skillLevel) > 0)?.skillLevel || null;
    const gcLevel = ranks.find((r) => r.dataSource === "gamers_club" && Number(r.skillLevel) > 0)?.skillLevel || null;
    const payload = {
      found: true,
      steam64Id: steamId,
      name: raw.name || "",
      leetifyUserId: raw.leetifyUserId || "",
      faceitNickname: raw.faceitNickname || "",
      gamersClubPlayerId: raw.gamersClubPlayerId || "",
      premier,
      faceitLevel,
      gcLevel,
      ratings: raw.ratings || null,
      recentMatches: Array.isArray(raw.recentMatches) ? raw.recentMatches.slice(0, 10) : []
    };

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=900",
        "Netlify-CDN-Cache-Control": "public, max-age=3600, stale-while-revalidate=86400, durable",
        "Netlify-Vary": "query=steamId"
      }
    });
  } catch (err) {
    return new Response(JSON.stringify({ found: false, steam64Id: steamId, error: err?.message || "Falha de conexão" }), {
      status: 502,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  }
};
