import { ChatSettings } from "./types.ts";
import { config } from "../config.ts";
import { getKv, getKvSync } from "./kv.ts";
import { logger } from "./logger.ts";

export interface BotStats {
  totalDownloads: number;
  activeChats: number;
  uptimeMs: number;
  startTime: number;
  isDbActive: boolean;
  isColdStart: boolean;
  invocations: number;
  mode: "polling" | "webhook";
}

export function parseKvNumber(val: any): number {
  if (val == null) return 0;
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  if (typeof val === "bigint") return Number(val);
  if (typeof val === "object" && val !== null) {
    if ("value" in val) {
      return typeof val.value === "bigint" ? Number(val.value) : Number(val.value) || 0;
    }
  }
  const n = Number(val);
  return isNaN(n) ? 0 : n;
}

class StorageManager {
  private chatSettings = new Map<number, ChatSettings>();
  private activeChatIds = new Set<number>();
  private stats = {
    totalDownloads: 0,
    startTime: Date.now(),
    invocations: 0,
  };
  private isInitialized = false;

  /**
   * Record a new request/invocation to track Cold vs Hot serverless instance state.
   */
  recordInvocation(): number {
    this.stats.invocations++;
    return this.stats.invocations;
  }

  /**
   * Warm up and sync storage with Deno KV on startup.
   */
  async init(): Promise<void> {
    if (this.isInitialized) return;
    const kv = await getKv();

    if (kv) {
      try {
        // Load global stats
        const dlRes = await kv.get(["stats", "totalDownloads"]);
        if (dlRes && dlRes.value != null) {
          const parsed = parseKvNumber(dlRes.value);
          this.stats.totalDownloads = Math.max(this.stats.totalDownloads, parsed);
        }

        // Load all saved chat settings
        const settingsIter = kv.list({ prefix: ["settings"] });
        for await (const entry of settingsIter) {
          if (entry.value && typeof entry.value.chatId === "number") {
            this.chatSettings.set(entry.value.chatId, entry.value as ChatSettings);
            this.activeChatIds.add(entry.value.chatId);
          }
        }

        // Load all active chat records
        const chatsIter = kv.list({ prefix: ["active_chats"] });
        for await (const entry of chatsIter) {
          const key = entry.key;
          const chatId = key[key.length - 1];
          if (typeof chatId === "number") {
            this.activeChatIds.add(chatId);
          }
        }

        logger.info(
          `🗄️ [Deno KV] Preloaded ${this.activeChatIds.size} active chats and ${this.stats.totalDownloads} total downloads.`
        );
      } catch (err) {
        logger.warn("⚠️ [Deno KV] Error preloading data:", err);
      }
    }

    this.isInitialized = true;
  }

  /**
   * Record and persist an active chat in Deno KV.
   */
  async recordActiveChat(chatId: number, type: string = "private"): Promise<void> {
    this.activeChatIds.add(chatId);
    const kv = getKvSync() || (await getKv());
    if (!kv) return;

    try {
      await kv.set(["active_chats", chatId], {
        chatId,
        type,
        lastSeen: Date.now(),
      });
    } catch (err) {
      logger.debug(`⚠️ [Deno KV] Failed to record active chat ${chatId}:`, err);
    }
  }

  /**
   * Asynchronously persist chat settings to Deno KV.
   */
  private async persistChatSettings(settings: ChatSettings): Promise<void> {
    this.activeChatIds.add(settings.chatId);
    const kv = getKvSync() || (await getKv());
    if (!kv) return;

    try {
      await kv.set(["settings", settings.chatId], settings);
      await kv.set(["active_chats", settings.chatId], {
        chatId: settings.chatId,
        type: settings.type,
        lastSeen: Date.now(),
      });
    } catch (err) {
      logger.debug(`⚠️ [Deno KV] Failed to persist settings for chat ${settings.chatId}:`, err);
    }
  }

  /**
   * Get settings for a given chat ID, or create defaults.
   */
  getChatSettings(chatId: number, type: "private" | "group" | "supergroup" | "channel" = "private"): ChatSettings {
    this.activeChatIds.add(chatId);
    let settings = this.chatSettings.get(chatId);
    if (!settings) {
      settings = {
        chatId,
        type,
        language: config.defaultLanguage,
        captions: config.defaultCaptions,
        mediaAlbumLimit: config.defaultMediaAlbumLimit,
        silent: config.defaultSilentMode,
        nsfw: config.defaultNsfw,
        deleteLinks: config.defaultDeleteLinks,
        defaultQuality: config.defaultQuality,
        disabledExtractors: [],
        updatedAt: Date.now(),
      };
      this.chatSettings.set(chatId, settings);
      this.persistChatSettings(settings).catch(() => {});
    } else if (!settings.defaultQuality) {
      settings.defaultQuality = config.defaultQuality;
    }
    return settings;
  }

  /**
   * Update chat settings.
   */
  updateChatSettings(chatId: number, partial: Partial<ChatSettings>): ChatSettings {
    const current = this.getChatSettings(chatId);
    const updated: ChatSettings = {
      ...current,
      ...partial,
      updatedAt: Date.now(),
    };
    this.chatSettings.set(chatId, updated);
    this.persistChatSettings(updated).catch(() => {});
    return updated;
  }

  /**
   * Toggle a boolean setting.
   */
  toggleSetting(chatId: number, key: "captions" | "silent" | "nsfw" | "deleteLinks"): boolean {
    const settings = this.getChatSettings(chatId);
    settings[key] = !settings[key];
    settings.updatedAt = Date.now();
    this.chatSettings.set(chatId, settings);
    this.persistChatSettings(settings).catch(() => {});
    return settings[key];
  }

  /**
   * Toggle disabled extractor.
   */
  toggleDisabledExtractor(chatId: number, extractorId: string): boolean {
    const settings = this.getChatSettings(chatId);
    const index = settings.disabledExtractors.indexOf(extractorId);
    let isDisabled = false;
    if (index >= 0) {
      settings.disabledExtractors.splice(index, 1);
      isDisabled = false;
    } else {
      settings.disabledExtractors.push(extractorId);
      isDisabled = true;
    }
    settings.updatedAt = Date.now();
    this.chatSettings.set(chatId, settings);
    this.persistChatSettings(settings).catch(() => {});
    return isDisabled;
  }

  /**
   * Increment download counter with atomic persistence in Deno KV.
   */
  async incrementDownloads(): Promise<void> {
    this.stats.totalDownloads++;

    const kv = getKvSync() || (await getKv());
    if (!kv) return;

    try {
      // @ts-ignore: Deno global
      if (typeof Deno !== "undefined" && typeof Deno.KvU64 === "function") {
        // @ts-ignore: Deno global
        const res = await kv.atomic().mutate({ type: "sum", key: ["stats", "totalDownloads"], value: new Deno.KvU64(1n) }).commit();
        if (res.ok) return;
      }
    } catch {
      // Fall through to direct set if mutation fails
    }

    try {
      const entry = await kv.get(["stats", "totalDownloads"]);
      const current = parseKvNumber(entry?.value);
      const next = Math.max(current + 1, this.stats.totalDownloads);
      this.stats.totalDownloads = next;
      // @ts-ignore: Deno global
      if (typeof Deno !== "undefined" && typeof Deno.KvU64 === "function") {
        // @ts-ignore: Deno global
        await kv.set(["stats", "totalDownloads"], new Deno.KvU64(BigInt(next)));
      } else {
        await kv.set(["stats", "totalDownloads"], next);
      }
    } catch (err) {
      logger.debug("⚠️ [Deno KV] Failed to persist incremented downloads:", err);
    }
  }

  /**
   * Asynchronously fetch the most up-to-date stats directly from Deno KV.
   */
  async getLatestStats(): Promise<BotStats> {
    const kv = getKvSync() || (await getKv());
    if (kv) {
      try {
        const dlRes = await kv.get(["stats", "totalDownloads"]);
        if (dlRes && dlRes.value != null) {
          const parsed = parseKvNumber(dlRes.value);
          this.stats.totalDownloads = Math.max(this.stats.totalDownloads, parsed);
        }
        // Sync all active chats from Deno KV
        const chatsIter = kv.list({ prefix: ["active_chats"] });
        for await (const entry of chatsIter) {
          const key = entry.key;
          const chatId = key[key.length - 1];
          if (typeof chatId === "number") {
            this.activeChatIds.add(chatId);
          }
        }
        const settingsIter = kv.list({ prefix: ["settings"] });
        for await (const entry of settingsIter) {
          if (entry.value && typeof entry.value.chatId === "number") {
            this.activeChatIds.add(entry.value.chatId);
          }
        }
      } catch {
        // Fallback to local memory
      }
    }

    return this.getStats();
  }

  /**
   * Get bot statistics.
   */
  getStats(): BotStats {
    const activeCount = Math.max(this.activeChatIds.size, this.chatSettings.size);
    const uptime = Date.now() - this.stats.startTime;
    return {
      totalDownloads: this.stats.totalDownloads,
      activeChats: activeCount,
      uptimeMs: uptime,
      startTime: this.stats.startTime,
      isDbActive: !!getKvSync(),
      isColdStart: this.stats.invocations <= 1 || uptime < 3000,
      invocations: this.stats.invocations,
      mode: config.botMode,
    };
  }
}

export const storage = new StorageManager();
