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

function parseKvNumber(val: any): number {
  if (val == null) return 0;
  if (typeof val === "bigint") return Number(val);
  if (typeof val === "object" && "value" in val) {
    return typeof val.value === "bigint" ? Number(val.value) : Number(val.value) || 0;
  }
  const n = Number(val);
  return isNaN(n) ? 0 : n;
}

class CacheManager {
  private inMemoryCache = new Map<string, { val: any; expiresAt: number }>();
  private hits = 0;
  private misses = 0;
  private isInitialized = false;

  // Default TTL: 1 hour for media metadata, 7 days for Telegram file_ids
  private readonly DEFAULT_MEDIA_TTL_MS = 60 * 60 * 1000; // 1 hour
  private readonly DEFAULT_FILE_ID_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

  /**
   * Warm up and sync cache hit/miss stats with Deno KV on startup.
   */
  async init(): Promise<void> {
    if (this.isInitialized) return;
    const kv = await getKv();

    if (kv) {
      try {
        const hitsRes = await kv.get(["stats", "cache_hits"]);
        if (hitsRes && hitsRes.value != null) {
          const parsed = parseKvNumber(hitsRes.value);
          this.hits = Math.max(this.hits, parsed);
        }

        const missesRes = await kv.get(["stats", "cache_misses"]);
        if (missesRes && missesRes.value != null) {
          const parsed = parseKvNumber(missesRes.value);
          this.misses = Math.max(this.misses, parsed);
        }

        logger.info(`🗄️ [Cache] Preloaded stats from Deno KV: ${this.hits} hits / ${this.misses} misses.`);
      } catch (err) {
        logger.debug("⚠️ [Cache] Error preloading cache stats:", err);
      }
    }

    this.isInitialized = true;
  }

  private async recordHit(): Promise<void> {
    this.hits++;
    const kv = getKvSync() || (await getKv());
    if (!kv) return;

    try {
      // @ts-ignore: Deno global
      if (typeof Deno !== "undefined" && typeof Deno.KvU64 === "function") {
        // @ts-ignore: Deno global
        const res = await kv.atomic().mutate({ type: "sum", key: ["stats", "cache_hits"], value: new Deno.KvU64(1n) }).commit();
        if (res.ok) return;
      }
    } catch {
      // Fall through to resilient set
    }

    try {
      const entry = await kv.get(["stats", "cache_hits"]);
      const current = parseKvNumber(entry?.value);
      const next = Math.max(current + 1, this.hits);
      this.hits = next;
      // @ts-ignore: Deno global
      if (typeof Deno !== "undefined" && typeof Deno.KvU64 === "function") {
        // @ts-ignore: Deno global
        await kv.set(["stats", "cache_hits"], new Deno.KvU64(BigInt(next)));
      } else {
        await kv.set(["stats", "cache_hits"], next);
      }
    } catch {
      // Ignore background counter errors
    }
  }

  private async recordMiss(): Promise<void> {
    this.misses++;
    const kv = getKvSync() || (await getKv());
    if (!kv) return;

    try {
      // @ts-ignore: Deno global
      if (typeof Deno !== "undefined" && typeof Deno.KvU64 === "function") {
        // @ts-ignore: Deno global
        const res = await kv.atomic().mutate({ type: "sum", key: ["stats", "cache_misses"], value: new Deno.KvU64(1n) }).commit();
        if (res.ok) return;
      }
    } catch {
      // Fall through to resilient set
    }

    try {
      const entry = await kv.get(["stats", "cache_misses"]);
      const current = parseKvNumber(entry?.value);
      const next = Math.max(current + 1, this.misses);
      this.misses = next;
      // @ts-ignore: Deno global
      if (typeof Deno !== "undefined" && typeof Deno.KvU64 === "function") {
        // @ts-ignore: Deno global
        await kv.set(["stats", "cache_misses"], new Deno.KvU64(BigInt(next)));
      } else {
        await kv.set(["stats", "cache_misses"], next);
      }
    } catch {
      // Ignore background counter errors
    }
  }

  /**
   * Normalize URLs for cache key consistency across platforms & query mutations.
   */
  private normalizeKey(url: string): string {
    try {
      const u = new URL(url.trim());
      u.hostname = u.hostname.toLowerCase();
      u.protocol = u.protocol.toLowerCase();

      // Normalize pathname: remove duplicate slashes and trailing slash (except root '/')
      u.pathname = u.pathname.replace(/\/+/g, "/");
      if (u.pathname.length > 1 && u.pathname.endsWith("/")) {
        u.pathname = u.pathname.slice(0, -1);
      }

      // Strip common tracking and referrer params across all platforms
      const stripParams = [
        // UTM
        "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id", "utm_name",
        // Social tracking
        "igsh", "igshid", "fbclid", "mibextid", "si", "feature", "pp", "app",
        "s", "t", "ref_src", "ref_url", "mx",
        "share_id", "source", "preview_pb", "_r", "_d", "checksum", "sec_user_id",
        "is_from_webapp", "sender_device", "share_app_id", "share_item_id", "share_link_id",
        "timestamp", "u_code", "rdt", "sender", "invite_code", "xmt", "sref",
        "ref", "spm", "aff"
      ];

      for (const p of stripParams) {
        u.searchParams.delete(p);
      }

      // Sort search parameters for deterministic keys
      u.searchParams.sort();

      const search = u.searchParams.toString();
      return u.origin + u.pathname + (search ? `?${search}` : "");
    } catch {
      return url.trim().toLowerCase().replace(/\/+$/, "");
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
          this.recordHit();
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
        this.recordHit();
        return mem.val as Media;
      }
      this.inMemoryCache.delete(`media:${norm}`);
    }

    this.recordMiss();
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
          this.recordHit();
          return res.value as CachedFileRecord;
        }
      } catch (err) {
        logger.debug("⚠️ [Cache] Error getting file_id from KV:", err);
      }
    }

    const mem = this.inMemoryCache.get(`file_id:${norm}`);
    if (mem) {
      if (Date.now() < mem.expiresAt) {
        this.recordHit();
        return mem.val as CachedFileRecord;
      }
      this.inMemoryCache.delete(`file_id:${norm}`);
    }

    this.recordMiss();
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
   * Asynchronously fetch the most up-to-date cache telemetry from Deno KV.
   */
  async getLatestStats(): Promise<CacheStats> {
    const kv = getKvSync() || (await getKv());
    if (kv) {
      try {
        const hitsRes = await kv.get(["stats", "cache_hits"]);
        if (hitsRes && hitsRes.value != null) {
          const parsed = parseKvNumber(hitsRes.value);
          this.hits = Math.max(this.hits, parsed);
        }
        const missesRes = await kv.get(["stats", "cache_misses"]);
        if (missesRes && missesRes.value != null) {
          const parsed = parseKvNumber(missesRes.value);
          this.misses = Math.max(this.misses, parsed);
        }
      } catch {
        // Fallback to local memory
      }
    }

    return this.getStats();
  }

  /**
   * Get cache telemetry statistics.
   */
  getStats(): CacheStats {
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
