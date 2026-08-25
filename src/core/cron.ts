import { mediaCache } from "./cache.ts";
import { storage } from "./storage.ts";

/**
 * Register background scheduled jobs using Deno.cron (Deno v2 native cron scheduler).
 */
export function setupCronTasks(): void {
  // @ts-ignore: Deno global
  if (typeof Deno !== "undefined" && typeof Deno.cron === "function") {
    try {
      // Run every hour: cache pruning and health logging
      // @ts-ignore: Deno global
      Deno.cron("Hourly Pagerdl Maintenance", "0 * * * *", () => {
        mediaCache.prune();
        const stats = storage.getStats();
        const cStats = mediaCache.getStats();
        console.log(
          `⏱️ [Deno.cron] Hourly maintenance executed. Downloads: ${stats.totalDownloads}, Active chats: ${stats.activeChats}, Cache: ${cStats.hits} hits / ${cStats.misses} misses.`
        );
      });

      console.log("⏰ [Deno Cron] Scheduled background maintenance tasks.");
    } catch (err) {
      console.warn("⚠️ [Deno Cron] Failed to register cron tasks:", err);
    }
  }
}
