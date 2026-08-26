import { config } from "./config.ts";
import { logger } from "./core/logger.ts";

async function main() {
  console.log("=================================================");
  console.log("             🚀 Pagerdl Telegram Bot             ");
  console.log("=================================================");
  logger.info(`Runtime: ${config.isDeno ? "Deno v2 (Native SQLite/KV Engine)" : "Node.js"}`);
  logger.info(`Mode:    ${config.botMode}`);
  logger.info(`Log Level: ${config.logLevel}`);
  console.log("=================================================");

  const token = config.botToken;
  if (!token) {
    logger.error("❌ ERROR: BOT_TOKEN is missing! Please set BOT_TOKEN in your environment or .env file.");
    if (config.isDeno) {
      // @ts-ignore: Deno global
      Deno.exit(1);
    } else {
      process.exit(1);
    }
  }

  if (config.isDeno) {
    // 1. Initialize Deno KV Database & Cache
    const { getKv, closeKv } = await import("./core/kv.ts");
    const { storage } = await import("./core/storage.ts");
    const { mediaCache } = await import("./core/cache.ts");
    const { setupCronTasks } = await import("./core/cron.ts");

    await getKv();
    await storage.init();
    await mediaCache.init();
    setupCronTasks();

    // Signal handlers for graceful shutdown
    // @ts-ignore: Deno global
    if (typeof Deno !== "undefined" && typeof Deno.addSignalListener === "function") {
      try {
        // @ts-ignore: Deno global
        Deno.addSignalListener("SIGINT", async () => {
          logger.info("🛑 Shutting down gracefully...");
          await closeKv();
          // @ts-ignore: Deno global
          Deno.exit(0);
        });
        // @ts-ignore: Deno global
        Deno.addSignalListener("SIGTERM", async () => {
          logger.info("🛑 Shutting down gracefully...");
          await closeKv();
          // @ts-ignore: Deno global
          Deno.exit(0);
        });
      } catch {
        // Signal listener not supported on some platforms
      }
    }

    // 2. Start Bot
    if (config.botMode === "webhook") {
      await import("./deno-server.ts");
    } else {
      // Deno polling
      const { createBot } = await import("./bot/index.ts");
      const bot = createBot(token);
      const botInfo = await bot.api.getMe();
      logger.info(`[Deno Polling] Logged in as @${botInfo.username}`);
      await bot.start({
        allowed_updates: [
          "message",
          "edited_message",
          "callback_query",
          "inline_query",
          "chosen_inline_result",
        ],
        onStart: (info) => {
          logger.info(`[Deno Polling] @${info.username} is running and listening for updates!`);
        },
      });
    }
  } else {
    // In Node.js runtime
    const { startNodeServer } = await import("./node-server.ts");
    await startNodeServer();
  }
}

main().catch((err) => {
  logger.error("Fatal error during startup:", err);
  if (typeof process !== "undefined") {
    process.exit(1);
  }
});
