import { ChatSettings } from "./types.ts";
import { config } from "../config.ts";

class StorageManager {
  private chatSettings = new Map<number, ChatSettings>();
  private stats = {
    totalDownloads: 0,
    startTime: Date.now(),
  };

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
        disabledExtractors: [],
        updatedAt: Date.now(),
      };
      this.chatSettings.set(chatId, settings);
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
    return isDisabled;
  }

  /**
   * Increment download counter.
   */
  incrementDownloads(): void {
    this.stats.totalDownloads++;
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
    };
  }
}

export const storage = new StorageManager();
