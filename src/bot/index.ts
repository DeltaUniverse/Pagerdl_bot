import { Bot, session, StorageAdapter } from "grammy";
import { autoRetry } from "@grammyjs/auto-retry";
import { MyContext } from "./context.ts";
import { SessionData } from "../core/types.ts";
import { config } from "../config.ts";
import { handleError } from "../core/errors.ts";
import { getKvSync } from "../core/kv.ts";

class DenoKVSessionAdapter implements StorageAdapter<SessionData> {
  constructor(private kv: any) {}
  async read(key: string): Promise<SessionData | undefined> {
    try {
      const res = await this.kv.get(["sessions", key]);
      return res?.value;
    } catch {
      return undefined;
    }
  }
  async write(key: string, value: SessionData): Promise<void> {
    try {
      await this.kv.set(["sessions", key], value);
    } catch {
      // Ignore
    }
  }
  async delete(key: string): Promise<void> {
    try {
      await this.kv.delete(["sessions", key]);
    } catch {
      // Ignore
    }
  }
}

// Middlewares
import { loggerMiddleware } from "./middlewares/logger.ts";
import { whitelistMiddleware } from "./middlewares/whitelist.ts";
import { chatTrackerMiddleware } from "./middlewares/chat-tracker.ts";
import { onlyForYouMiddleware } from "./middlewares/only-for-you.ts";
import { ephemMiddleware } from "./middlewares/ephem.ts";

// Features
import { startFeature } from "./features/start.ts";
import { settingsFeature } from "./features/settings.ts";
import { extractorsFeature } from "./features/extractors.ts";
import { statsFeature } from "./features/stats.ts";
import { inlineFeature } from "./features/inline.ts";
import { downloaderFeature } from "./features/downloader.ts";
import { richMessageFeature } from "./features/rich-message.ts";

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

  // Session storage backed by Deno KV if active, else in-memory
  const kv = getKvSync();
  bot.use(
    session({
      initial: () => ({}),
      storage: kv ? new DenoKVSessionAdapter(kv) : undefined,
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
  bot.use(richMessageFeature);

  // 4. Global Error Catching
  bot.catch(handleError);

  return bot;
}
