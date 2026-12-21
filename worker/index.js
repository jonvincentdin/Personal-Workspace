import { httpServerHandler } from "cloudflare:node";
import { Pool as NeonPool } from "@neondatabase/serverless";
import { createApp } from "../server/app.js";
import { runWithRequestPool } from "../db/pool.js";

const expressApp = createApp();
const server = expressApp.listen(0);
const expressHandler = httpServerHandler(server);

function syncEnvBindings(env) {
  if (!env || typeof env !== "object") return;
  process.env.CLOUDFLARE_WORKER = "1";
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string") {
      process.env[key] = value;
    }
  }
}

function attachPrivacyHeaders(response) {
  const headers = new Headers(response.headers);
  if (!headers.has("X-Robots-Tag")) {
    headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env, ctx) {
    syncEnvBindings(env);

    const url = new URL(request.url);
    if (url.pathname === "/robots.txt") {
      return new Response("User-agent: *\nDisallow: /\n", {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-Robots-Tag": "noindex, nofollow, noarchive",
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    const dbUrl = env?.DATABASE_URL || env?.DATABASE_URL_UNPOOLED || "";
    if (!dbUrl) {
      const res = await expressHandler.fetch(request, env, ctx);
      return attachPrivacyHeaders(res);
    }

    // Cloudflare Workers requires request-scoped I/O objects; close cleanly after response.
    const pool = new NeonPool({ connectionString: dbUrl });
    try {
      const res = await runWithRequestPool(pool, () =>
        expressHandler.fetch(request, env, ctx),
      );
      return attachPrivacyHeaders(res);
    } finally {
      ctx?.waitUntil?.(pool.end().catch(() => {}));
    }
  },
};
