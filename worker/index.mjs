import process from "node:process";
import contentV2 from "../netlify/functions/content-v2.mjs";
import mediaV2 from "../netlify/functions/media-v2.mjs";
import playerCsProfile from "../netlify/functions/player-cs-profile.mjs";
import replayHandler from "../netlify/functions/replay.mjs";
import adminContentV2 from "../netlify/functions/admin-content-v2.mjs";
import adminMediaV2 from "../netlify/functions/admin-media-v2.mjs";
import adminHistory from "../netlify/functions/admin-history.mjs";
import adminReplay from "../netlify/functions/admin-replay.mjs";
import supabaseKeepalive from "../netlify/functions/supabase-keepalive.mjs";
import communityModule from "../netlify/functions/community.js";
import adminLoginModule from "../netlify/functions/admin-login.js";
import adminSessionModule from "../netlify/functions/admin-session.js";
import adminLogoutModule from "../netlify/functions/admin-logout.js";
import adminUsersModule from "../netlify/functions/admin-users.js";
import adminChangePasswordModule from "../netlify/functions/admin-change-password.js";

const ENV_KEYS = [
  "HLTPC_STORAGE",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "HLTPC_OWNER_USERNAME",
  "HLTPC_OWNER_PASSWORD",
  "HLTPC_OWNER_ONLY",
  "HLTPC_SESSION_SECRET",
  "ADMIN_USERNAME",
  "ADMIN_PASSWORD",
  "SESSION_SECRET"
];

function syncEnvToProcess(env) {
  if (!env) return;
  if (typeof globalThis !== "undefined" && !globalThis.process) {
    globalThis.process = process;
  }
  const targets = [];
  if (process && typeof process === "object") {
    process.env ||= {};
    targets.push(process.env);
  }
  if (typeof globalThis !== "undefined" && globalThis.process && typeof globalThis.process === "object") {
    globalThis.process.env ||= {};
    if (!targets.includes(globalThis.process.env)) targets.push(globalThis.process.env);
  }
  for (const key of ENV_KEYS) {
    if (typeof env[key] === "string" && env[key].length > 0) {
      for (const target of targets) {
        target[key] = env[key];
      }
    }
  }
}

async function runLegacyHandler(handlerModule, request) {
  const fn = handlerModule?.handler || handlerModule?.default || handlerModule;
  const url = new URL(request.url);
  const headers = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  const queryStringParameters = {};
  url.searchParams.forEach((value, key) => {
    queryStringParameters[key] = value;
  });
  const hasBody = !["GET", "HEAD"].includes(request.method.toUpperCase());
  const body = hasBody ? await request.text() : "";

  const event = {
    httpMethod: request.method.toUpperCase(),
    path: url.pathname,
    rawUrl: request.url,
    rawQuery: url.search.replace(/^\?/, ""),
    headers,
    queryStringParameters,
    body,
    isBase64Encoded: false
  };

  const result = await fn(event);
  const outHeaders = new Headers();
  if (result?.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      if (v !== undefined && v !== null) outHeaders.append(k, String(v));
    }
  }
  if (result?.multiValueHeaders) {
    for (const [k, values] of Object.entries(result.multiValueHeaders)) {
      if (Array.isArray(values)) {
        for (const v of values) outHeaders.append(k, String(v));
      }
    }
  }
  const responseBody = result?.isBase64Encoded && result?.body
    ? Uint8Array.from(Buffer.from(result.body, "base64"))
    : (result?.body ?? "");

  return new Response(request.method === "HEAD" ? null : responseBody, {
    status: Number(result?.statusCode || 200),
    headers: outHeaders
  });
}

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function handleApi(request, pathname, env) {
  // 3D CS2 Map, Agent & Weapon GLB/Manifest streaming: Static Assets first, R2 fallback
  const glb3dMatch = pathname.match(/^\/api\/(maps-3d|agents-3d|weapons-3d)\/([a-z0-9_.-]{2,64}\.(?:glb|json))$/i);
  if (glb3dMatch) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405 });
    }
    const kind = glb3dMatch[1].toLowerCase();
    const file = glb3dMatch[2].toLowerCase();
    const isJson = file.endsWith(".json");
    const mime = isJson ? "application/json; charset=utf-8" : "model/gltf-binary";
    const r2Key = kind === "maps-3d" ? file : `${kind.replace("-3d", "")}/${file}`;
    if (env?.ASSETS) {
      const assetUrl = new URL(`/assets/${kind}/${file}`, request.url);
      const assetRes = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: request.method }));
      const assetType = (assetRes.headers.get("content-type") || "").toLowerCase();
      if (assetRes.ok && !assetType.includes("text/html")) {
        const headers = new Headers(assetRes.headers);
        headers.set("Content-Type", mime);
        headers.set("Cache-Control", isJson ? "public, max-age=3600" : "public, max-age=31536000, immutable");
        headers.set("X-Content-Type-Options", "nosniff");
        return new Response(request.method === "HEAD" ? null : assetRes.body, { status: 200, headers });
      }
    }
    if (env?.MAPS_3D) {
      const obj = await env.MAPS_3D.get(r2Key);
      if (obj) {
        const headers = new Headers();
        obj.writeHttpMetadata(headers);
        headers.set("Content-Type", mime);
        headers.set("ETag", obj.httpEtag);
        headers.set("Cache-Control", isJson ? "public, max-age=3600" : "public, max-age=31536000, immutable");
        headers.set("X-Content-Type-Options", "nosniff");
        if (Number.isFinite(obj.size)) headers.set("Content-Length", String(obj.size));
        return new Response(request.method === "HEAD" ? null : obj.body, { status: 200, headers });
      }
    }
    return jsonResponse(404, { error: "Asset 3D ainda não disponível." });
  }

  // Minimal health check
  if (pathname === "/api/health") {
    return jsonResponse(200, { ok: true });
  }

  // Fallback de leitura para ambientes Preview sem variáveis Supabase configuradas
  const isReadMethod = request.method === "GET" || request.method === "HEAD";
  const hasDbEnv = Boolean(env?.SUPABASE_URL && env?.SUPABASE_SERVICE_ROLE_KEY);
  const isPublicRead =
    pathname === "/api/content" ||
    pathname.startsWith("/api/media/") ||
    pathname === "/api/replay" ||
    pathname === "/api/player-cs-profile" ||
    pathname === "/api/community";
  if (!hasDbEnv && isReadMethod && isPublicRead) {
    const reqUrl = new URL(request.url);
    if (reqUrl.hostname !== "hltpc.pages.dev") {
      const upstreamUrl = `https://hltpc.pages.dev${reqUrl.pathname}${reqUrl.search}`;
      const upRes = await fetch(upstreamUrl, { method: request.method });
      const outHeaders = new Headers(upRes.headers);
      outHeaders.set("Cache-Control", "no-store");
      return new Response(request.method === "HEAD" ? null : upRes.body, {
        status: upRes.status,
        headers: outHeaders
      });
    }
  }

  // Public APIs
  if (pathname === "/api/content" || pathname === "/.netlify/functions/content-v2" || pathname === "/.netlify/functions/content") {
    return contentV2(request);
  }
  if (pathname.startsWith("/api/media/") || pathname === "/.netlify/functions/media-v2" || pathname === "/.netlify/functions/media") {
    return mediaV2(request);
  }
  if (pathname === "/api/player-cs-profile" || pathname === "/.netlify/functions/player-cs-profile") {
    return playerCsProfile(request);
  }
  if (pathname === "/api/replay" || pathname === "/.netlify/functions/replay") {
    return replayHandler(request);
  }
  if (pathname === "/api/community" || pathname === "/.netlify/functions/community") {
    return runLegacyHandler(communityModule, request);
  }

  // Admin APIs
  if (pathname === "/api/admin/login" || pathname === "/.netlify/functions/admin-login") {
    return runLegacyHandler(adminLoginModule, request);
  }
  if (pathname === "/api/admin/session" || pathname === "/.netlify/functions/admin-session") {
    return runLegacyHandler(adminSessionModule, request);
  }
  if (pathname === "/api/admin/logout" || pathname === "/.netlify/functions/admin-logout") {
    return runLegacyHandler(adminLogoutModule, request);
  }
  if (pathname === "/api/admin/change-password" || pathname === "/.netlify/functions/admin-change-password") {
    return runLegacyHandler(adminChangePasswordModule, request);
  }
  if (pathname === "/api/admin/users" || pathname === "/.netlify/functions/admin-users") {
    return runLegacyHandler(adminUsersModule, request);
  }
  if (pathname === "/api/admin/content" || pathname === "/.netlify/functions/admin-content-v2" || pathname === "/.netlify/functions/admin-content") {
    return adminContentV2(request);
  }
  if (pathname === "/api/admin/media" || pathname === "/.netlify/functions/admin-media-v2" || pathname === "/.netlify/functions/admin-media") {
    return adminMediaV2(request);
  }
  if (pathname === "/api/admin/history" || pathname === "/.netlify/functions/admin-history") {
    return adminHistory(request);
  }
  if (pathname === "/api/admin/replay" || pathname === "/.netlify/functions/admin-replay") {
    return adminReplay(request);
  }
  if (pathname === "/api/admin/process-demo" || pathname === "/.netlify/functions/admin-process-demo-v2-background") {
    return jsonResponse(501, {
      error: "O processamento de arquivos .dem agora roda localmente no navegador (WASM) pelo painel Admin, sem depender de servidor."
    });
  }

  return null;
}

export default {
  async fetch(request, env, ctx) {
    syncEnvToProcess(env);
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname.startsWith("/api/") || pathname.startsWith("/.netlify/functions/")) {
      try {
        const apiResponse = await handleApi(request, pathname, env);
        if (apiResponse) return apiResponse;
        return jsonResponse(404, { error: "Endpoint não encontrado." });
      } catch (error) {
        console.error(JSON.stringify({
          level: "error",
          event: "worker_api_error",
          path: pathname,
          method: request.method,
          message: String(error?.message || "Erro interno")
        }));
        return jsonResponse(Number(error?.statusCode || 500), {
          error: "Erro interno ao processar a requisição."
        });
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  },

  async scheduled(controller, env, ctx) {
    syncEnvToProcess(env);
    ctx.waitUntil(
      supabaseKeepalive().catch((error) => {
        console.error(JSON.stringify({
          level: "error",
          event: "supabase_keepalive_failed",
          cron: controller?.cron || "",
          message: String(error?.message || "Erro no keepalive")
        }));
      })
    );
  }
};
