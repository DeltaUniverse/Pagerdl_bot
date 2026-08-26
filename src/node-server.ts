import http from "node:http";
import { run, sequentialize } from "@grammyjs/runner";
import { webhookCallback } from "grammy";
import { createBot } from "./bot/index.ts";
import { config } from "./config.ts";
import { logger } from "./core/logger.ts";

export async function startNodeServer(): Promise<void> {
  const bot = createBot();

  // Ensure sequential execution per chat to prevent race conditions
  bot.use(sequentialize((ctx) => ctx.chat?.id.toString() ?? ctx.from?.id.toString()));

  if (config.botMode === "webhook") {
    logger.info(`[Node Webhook] Starting HTTP server on port ${config.port}...`);
    const server = http.createServer(
      webhookCallback(bot, "http", {
        secretToken: config.webhookSecret || undefined,
        timeoutMilliseconds: 25000,
      })
    );

    server.listen(config.port, () => {
      logger.info(`[Node Webhook] Listening for Telegram updates on port ${config.port}`);
    });

    const shutdown = () => {
      logger.info("[Node Webhook] Shutting down server...");
      server.close(() => process.exit(0));
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } else {
    logger.info("[Node Polling] Initializing concurrent runner with sequentialize...");
    // Initialize bot info
    const botInfo = await bot.api.getMe();
    logger.info(`[Node Polling] Logged in as @${botInfo.username} (${botInfo.id})`);

    const runner = run(bot, {
      runner: {
        fetch: {
          allowed_updates: [
            "message",
            "edited_message",
            "callback_query",
            "inline_query",
            "chosen_inline_result",
          ],
        },
      },
    });

    logger.info(`[Node Polling] @${botInfo.username} is running and listening for updates!`);

    const stopRunner = async () => {
      logger.info("[Node Polling] Stopping runner...");
      if (runner.isRunning()) {
        await runner.stop();
      }
      process.exit(0);
    };

    process.once("SIGINT", stopRunner);
    process.once("SIGTERM", stopRunner);
  }
}
