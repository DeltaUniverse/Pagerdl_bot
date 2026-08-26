import { Composer } from "grammy";
import { MyContext } from "../context.ts";
import { storage } from "../../core/storage.ts";
import { mediaCache } from "../../core/cache.ts";
import { config } from "../../config.ts";

export const statsFeature = new Composer<MyContext>();

function formatUptime(ms: number): string {
  const seconds = Math.floor((ms / 1000) % 60);
  const minutes = Math.floor((ms / (1000 * 60)) % 60);
  const hours = Math.floor((ms / (1000 * 60 * 60)) % 24);
  const days = Math.floor(ms / (1000 * 60 * 60 * 24));

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(" ");
}

statsFeature.command("stats", async (ctx) => {
  const stats = await storage.getLatestStats();
  const cacheStats = mediaCache.getStats();
  const isWebhook = config.botMode === "webhook";

  const modeStr = isWebhook ? "⚡ Webhook (Serverless)" : "🔄 Long-Polling (Continuous)";
  const uptimeLabel = isWebhook ? "Instance State" : "Uptime";
  let uptimeValue: string;

  if (isWebhook) {
    uptimeValue = stats.isColdStart
      ? "❄️ Cold Start (First Invocation)"
      : `🔥 Hot Instance (Warm for ${formatUptime(stats.uptimeMs)}, Req #${stats.invocations})`;
  } else {
    uptimeValue = formatUptime(stats.uptimeMs);
  }

  const runtime = config.isDeno ? "Deno v2 (Native SQLite/KV Engine)" : "Node.js (In-Memory)";
  const dbStatus = stats.isDbActive ? "🟢 Connected (Deno KV ACID Store)" : "🟡 In-Memory Fallback";

  const text = ctx.t("stats_title", {
    mode: modeStr,
    uptime_label: uptimeLabel,
    uptime_value: uptimeValue,
    total_downloads: stats.totalDownloads.toLocaleString(),
    active_chats: stats.activeChats.toLocaleString(),
    db_status: dbStatus,
    cache_hits: cacheStats.hits,
    cache_misses: cacheStats.misses,
    runtime,
    grammy_version: "v1.35.0+",
  });

  await ctx.reply(text, { parse_mode: "HTML" });
});
