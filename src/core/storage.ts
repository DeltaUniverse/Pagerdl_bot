import { ChatSettings } from "./types.ts";
import { config } from "../config.ts";
import { getKv, getKvSync } from "./kv.ts";
import { logger } from "./logger.ts";

class StorageManager {
  private chatSettings = new Map<number, ChatSettings>();
  private stats = {
    totalDownloads: 0,
    startTime: Date.now(),
  };
  private isInitialized = false;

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
          this.stats.totalDownloads = Number(dlRes.value);
        }

        // Load all saved chat settings
        const iter = kv.list({ prefix: ["settings"] });
        let count = 0;
        for await (const entry of iter) {
          if (entry.value && typeof entry.value.chatId === "number") {
            this.chatSettings.set(entry.value.chatId, entry.value as ChatSettings);
            count++;
          }
        }
        logger.info(`🗄️ [Deno KV] Preloaded ${count} chat settings and total downloads (${this.stats.totalDownloads}).`);
      } catch (err) {
        logger.warn("⚠️ [Deno KV] Error preloading data:", err);
      }
    }

    this.isInitialized = true;
  }

  /**
   * Asynchronously persist chat settings to Deno KV.
   */
  private async persistChatSettings(settings: ChatSettings): Promise<void> {
    const kv = getKvSync() || (await getKv());
    if (!kv) return;

    try {
      await kv.set(["settings", settings.chatId], settings);
      await kv.set(["active_chats", settings.chatId], Date.now());
    } catch (err) {
      logger.debug(`⚠️ [Deno KV] Failed to persist settings for chat ${settings.chatId}:`, err);
    }
  }

  /**
   * Get settings for a given chat ID, or create defaults.
   */
  getChatSettings(chatId: number, type: "private" | "group" | "supergroup" | "channel" = "private"): ChatSettings {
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
  incrementDownloads(): void {
    this.stats.totalDownloads++;

    const kv = getKvSync();
    if (kv) {
      try {
        // @ts-ignore: Deno global
        if (typeof Deno !== "undefined" && typeof Deno.KvU64 === "function") {
          // @ts-ignore: Deno global
          kv.atomic().mutate({ type: "sum", key: ["stats", "totalDownloads"], value: new Deno.KvU64(1n) }).commit().catch(() => {});
        } else {
          kv.set(["stats", "totalDownloads"], this.stats.totalDownloads).catch(() => {});
        }
      } catch {
        // Ignore background counter errors
      }
    }
  }

  /**
   * Get bot statistics.
   */
  getStats() {
    return {
      totalDownloads: this.stats.totalDownloads,
      activeChats: this.chatSettings.size,
      uptimeMs: Date.now() - this.stats.startTime,
      startTime: this.stats.startTime,
      isDbActive: !!getKvSync(),
    };
  }
}

export const storage = new StorageManager();
