import { getStore } from "./storage.js";

export default async (request) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405 });
  }

  try {
    const url = new URL(request.url);
    const id = String(url.searchParams.get("id") || "").trim();
    if (!/^[a-z0-9._-]{3,120}$/i.test(id)) {
      return new Response(JSON.stringify({ error: "Replay inválido." }), {
        status: 400,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }

    const store = getStore({ name: "hltpc-replays", consistency: "strong" });
    const record = await store.get(id, { type: "json" });
    if (!record) {
      return new Response(JSON.stringify({ error: "Replay não encontrado." }), {
        status: 404,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }

    if (record.gz) {
      const gzipped = Buffer.from(record.gz, "base64");
      return new Response(request.method === "HEAD" ? null : gzipped, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Encoding": "gzip",
          "Cache-Control": "public, max-age=31536000, immutable",
          "Netlify-CDN-Cache-Control": "public, max-age=31536000, durable",
          "Netlify-Vary": "query=id",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }

    return new Response(request.method === "HEAD" ? null : JSON.stringify(record), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=31536000, immutable",
        "Netlify-CDN-Cache-Control": "public, max-age=31536000, durable",
        "Netlify-Vary": "query=id",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (err) {
    console.error("HLTPC replay read error", err);
    return new Response(JSON.stringify({ error: "Erro ao carregar replay." }), {
      status: 500,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  }
};
