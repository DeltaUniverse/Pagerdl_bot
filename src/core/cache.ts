import { Media, MediaType } from "./types.ts";
import { getKv, getKvSync } from "./kv.ts";
import { logger } from "./logger.ts";

export interface CachedFileRecord {
  fileId: string;
  type: MediaType;
  cachedAt: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
  storedItems: number;
}

class CacheManager {
  private inMemoryCache = new Map<string, { val: any; expiresAt: number }>();
  private hits = 0;
  private misses = 0;

  // Default TTL: 1 hour for media metadata, 7 days for Telegram file_ids
  private readonly DEFAULT_MEDIA_TTL_MS = 60 * 60 * 1000; // 1 hour
  private readonly DEFAULT_FILE_ID_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

  /**
   * Normalize URLs for cache key consistency (strip tracking queries, trailing slashes, etc.)
   */
  private normalizeKey(url: string): string {
    try {
      const u = new URL(url);
      // Remove common tracking query params
      u.searchParams.delete("utm_source");
      u.searchParams.delete("utm_medium");
      u.searchParams.delete("utm_campaign");
      u.searchParams.delete("igsh");
      u.searchParams.delete("fbclid");
      u.searchParams.delete("si");
      return u.origin + u.pathname + (u.search ? u.search : "");
    } catch {
      return url.trim().toLowerCase();
    }
  }

  /**
   * Retrieve cached Media extraction result.
   */
  async getMedia(url: string): Promise<Media | null> {
    const norm = this.normalizeKey(url);
    const kv = getKvSync() || (await getKv());

    if (kv) {
      try {
        const res = await kv.get(["cache", "media", norm]);
        if (res && res.value) {
          this.hits++;
          return res.value as Media;
        }
      } catch (err) {
        logger.debug("⚠️ [Cache] Error getting media from KV:", err);
      }
    }

    // In-memory fallback
    const mem = this.inMemoryCache.get(`media:${norm}`);
    if (mem) {
      if (Date.now() < mem.expiresAt) {
        this.hits++;
        return mem.val as Media;
      }
      this.inMemoryCache.delete(`media:${norm}`);
    }

    this.misses++;
    return null;
  }

  /**
   * Store extracted Media in cache with TTL.
   */
  async setMedia(url: string, media: Media, ttlMs = this.DEFAULT_MEDIA_TTL_MS): Promise<void> {
    const norm = this.normalizeKey(url);
    const kv = getKvSync() || (await getKv());

    if (kv) {
      try {
        await kv.set(["cache", "media", norm], media, { expireIn: ttlMs });
        return;
      } catch (err) {
        logger.debug("⚠️ [Cache] Error storing media in KV:", err);
      }
    }

    // In-memory fallback
    this.inMemoryCache.set(`media:${norm}`, {
      val: media,
      expiresAt: Date.now() + ttlMs,
    });
  }

  /**
   * Retrieve cached Telegram file_id to avoid re-uploading duplicate media.
   */
  async getFileId(url: string): Promise<CachedFileRecord | null> {
    const norm = this.normalizeKey(url);
    const kv = getKvSync() || (await getKv());

    if (kv) {
      try {
        const res = await kv.get(["cache", "file_id", norm]);
        if (res && res.value) {
          this.hits++;
          return res.value as CachedFileRecord;
        }
      } catch (err) {
        logger.debug("⚠️ [Cache] Error getting file_id from KV:", err);
      }
    }

    const mem = this.inMemoryCache.get(`file_id:${norm}`);
    if (mem) {
      if (Date.now() < mem.expiresAt) {
        this.hits++;
        return mem.val as CachedFileRecord;
      }
      this.inMemoryCache.delete(`file_id:${norm}`);
    }

    this.misses++;
    return null;
  }

  /**
   * Store Telegram file_id in cache for quick re-sending.
   */
  async setFileId(
    url: string,
    fileId: string,
    type: MediaType,
    ttlMs = this.DEFAULT_FILE_ID_TTL_MS
  ): Promise<void> {
    const norm = this.normalizeKey(url);
    const record: CachedFileRecord = {
      fileId,
      type,
      cachedAt: Date.now(),
    };

    const kv = getKvSync() || (await getKv());

    if (kv) {
      try {
        await kv.set(["cache", "file_id", norm], record, { expireIn: ttlMs });
        return;
      } catch (err) {
        logger.debug("⚠️ [Cache] Error storing file_id in KV:", err);
      }
    }

    this.inMemoryCache.set(`file_id:${norm}`, {
      val: record,
      expiresAt: Date.now() + ttlMs,
    });
  }

  /**
   * Get cache telemetry statistics.
   */
  getStats(): CacheStats {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      storedItems: this.inMemoryCache.size,
    };
  }

  /**
   * Clear in-memory cache and prune expired entries.
   */
  prune(): void {
    const now = Date.now();
    for (const [key, item] of this.inMemoryCache.entries()) {
      if (now >= item.expiresAt) {
        this.inMemoryCache.delete(key);
      }
    }
  }
}

export const mediaCache = new CacheManager();
