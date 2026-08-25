import { Composer } from "grammy";
import { MyContext } from "../context.ts";
import { storage } from "../../core/storage.ts";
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
  const stats = storage.getStats();
  const runtime = config.isDeno ? "Deno Serverless (V8/Rust)" : "Node.js (LTS)";

  const text = ctx.t("stats_title", {
    uptime: formatUptime(stats.uptimeMs),
    total_downloads: stats.totalDownloads,
    active_chats: stats.activeChats,
    runtime,
    grammy_version: "v1.35.0+",
  });

  await ctx.reply(text, { parse_mode: "HTML" });
});
