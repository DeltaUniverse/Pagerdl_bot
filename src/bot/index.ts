import { Bot, session } from "grammy";
import { autoRetry } from "@grammyjs/auto-retry";
import { MyContext } from "./context.js";
import { config } from "../config.js";
import { handleError } from "../core/errors.js";

// Middlewares
import { loggerMiddleware } from "./middlewares/logger.js";
import { whitelistMiddleware } from "./middlewares/whitelist.js";
import { chatTrackerMiddleware } from "./middlewares/chat-tracker.js";
import { onlyForYouMiddleware } from "./middlewares/only-for-you.js";
import { ephemMiddleware } from "./middlewares/ephem.js";

// Features
import { startFeature } from "./features/start.js";
import { settingsFeature } from "./features/settings.js";
import { extractorsFeature } from "./features/extractors.js";
import { statsFeature } from "./features/stats.js";
import { inlineFeature } from "./features/inline.js";
import { downloaderFeature } from "./features/downloader.js";

export function createBot(token = config.botToken): Bot<MyContext> {
  const bot = new Bot<MyContext>(token, {
    client: config.telegramApiRoot ? { apiRoot: config.telegramApiRoot } : undefined,
  });

  // 1. Auto-retry plugin for flood control & rate limits
  bot.api.config.use(
    autoRetry({
      maxRetryAttempts: 3,
      maxDelaySeconds: 10,
    })
  );

  // 2. Core Middlewares
  bot.use(loggerMiddleware);
  bot.use(whitelistMiddleware);
  bot.use(
    session({
      initial: () => ({}),
    })
  );
  bot.use(chatTrackerMiddleware);
  bot.use(onlyForYouMiddleware);
  bot.use(ephemMiddleware);

  // 3. Feature Composers
  bot.use(startFeature);
  bot.use(settingsFeature);
  bot.use(extractorsFeature);
  bot.use(statsFeature);
  bot.use(inlineFeature);
  bot.use(downloaderFeature);

  // 4. Global Error Catching
  bot.catch(handleError);

  return bot;
}
