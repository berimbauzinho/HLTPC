import zlib from "node:zlib";
import { getStore } from "./storage.js";
import auth from "./auth-utils.js";

const MAX_REPLAY_BYTES = 2 * 1024 * 1024;

export default async (request) => {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" }
    });
  }

  try {
    const cookieHeader = request.headers.get("cookie") || "";
    const session = await auth.validateSession(cookieHeader, { headers: { host: new URL(request.url).host } });
    if (!session || session.mustChangePassword) {
      return new Response(JSON.stringify({ error: "Não autenticado." }), {
        status: 403,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }

    const body = await request.json();
    const id = String(body?.id || "").trim();
    const replay = body?.replay;
    if (!/^[a-z0-9._-]{3,120}$/i.test(id) || !replay || !Array.isArray(replay.rounds)) {
      return new Response(JSON.stringify({ error: "Payload de replay inválido." }), {
        status: 400,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }

    const rawJson = JSON.stringify(replay);
    if (Buffer.byteLength(rawJson, "utf8") > MAX_REPLAY_BYTES * 4) {
      return new Response(JSON.stringify({ error: "Replay excede o tamanho permitido." }), {
        status: 413,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }

    const gzipped = zlib.gzipSync(Buffer.from(rawJson, "utf8"), { level: 9 });
    if (gzipped.byteLength > MAX_REPLAY_BYTES) {
      return new Response(JSON.stringify({ error: "Replay comprimido excede 2 MB." }), {
        status: 413,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    }

    const store = getStore({ name: "hltpc-replays", consistency: "strong" });
    await store.setJSON(id, {
      gz: gzipped.toString("base64"),
      bytes: gzipped.byteLength,
      mapName: replay.mapName || "",
      rounds: replay.rounds.length,
      savedAt: new Date().toISOString()
    });

    return new Response(JSON.stringify({ ok: true, id, bytes: gzipped.byteLength }), {
      status: 201,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  } catch (err) {
    console.error("HLTPC replay write error", err);
    return new Response(JSON.stringify({ error: "Falha ao salvar replay." }), {
      status: 500,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  }
};
