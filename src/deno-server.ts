import { webhookCallback } from "grammy";
import { createBot } from "./bot/index.ts";
import { config } from "./config.ts";
import { getKv } from "./core/kv.ts";
import { storage } from "./core/storage.ts";
import { mediaCache } from "./core/cache.ts";
import { setupCronTasks } from "./core/cron.ts";
import { logger } from "./core/logger.ts";

// Initialize Deno KV database & cache before starting bot
await getKv();
await storage.init();
await mediaCache.init();
setupCronTasks();

const bot = createBot();

// Webhook callback adapter for standard Web Request / Response (Deno / Cloudflare / Vercel Edge)
const handleUpdate = webhookCallback(bot, "std/http", {
  secretToken: config.webhookSecret || undefined,
  timeoutMilliseconds: 25000,
});

/**
 * Main Deno HTTP serverless entry point.
 */
// @ts-ignore: Deno global
if (typeof Deno !== "undefined" && typeof Deno.serve === "function") {
  logger.info(`[Deno Serverless] Initializing webhook server on port ${config.port}...`);

  // @ts-ignore: Deno global
  Deno.serve({ port: config.port }, async (req: Request) => {
    const url = new URL(req.url);

    // Health check endpoint
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      storage.recordInvocation();
      const stats = await storage.getLatestStats();
      const cacheStats = mediaCache.getStats();

      return new Response(
        JSON.stringify({
          name: "Pagerdl",
          status: "healthy",
          runtime: "Deno v2 (Serverless)",
          mode: config.botMode,
          instanceState: stats.isColdStart ? "cold" : "hot",
          instanceInvocations: stats.invocations,
          instanceUptimeMs: stats.uptimeMs,
          database: stats.isDbActive ? "Deno KV (ACID)" : "In-Memory",
          downloads: stats.totalDownloads,
          activeChats: stats.activeChats,
          cache: cacheStats,
          timestamp: new Date().toISOString(),
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    // Telegram Webhook endpoint (e.g. POST /webhook or POST /)
    if (req.method === "POST") {
      try {
        return await handleUpdate(req);
      } catch (err) {
        logger.error("[Deno Webhook Error]:", err);
        return new Response("Internal Server Error", { status: 500 });
      }
    }

    return new Response("Not Found", { status: 404 });
  });
}

export { bot, handleUpdate };
