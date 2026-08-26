import { Composer, InlineKeyboard } from "grammy";
import { MyContext } from "../context.ts";
import { storage } from "../../core/storage.ts";
import { mediaCache } from "../../core/cache.ts";
import { config } from "../../config.ts";

export const statsFeature = new Composer<MyContext>();

function formatUptimeCompact(ms: number): string {
  const seconds = Math.floor((ms / 1000) % 60);
  const minutes = Math.floor((ms / (1000 * 60)) % 60);
  const hours = Math.floor((ms / (1000 * 60 * 60)) % 24);
  const days = Math.floor(ms / (1000 * 60 * 60 * 24));

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function getStatsKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text("🔄 Refresh Stats", "stats_refresh")
    .url("🐙 GitHub", "https://github.com/DeltaUniverse/Pagerdl_bot");
}

export async function renderStatsDashboard(_ctx?: MyContext): Promise<{ text: string; keyboard: InlineKeyboard }> {
  const stats = await storage.getLatestStats();
  const cacheStats = mediaCache.getStats();
  const isWebhook = config.botMode === "webhook";

  // Runtime table values
  const modeVal = isWebhook ? "Webhook" : "Polling";
  const instanceVal = isWebhook
    ? (stats.isColdStart ? "Cold · 0s" : `Hot · ${formatUptimeCompact(stats.uptimeMs)}`)
    : `Hot · ${formatUptimeCompact(stats.uptimeMs)}`;
  const reqVal = `#${stats.invocations || 1}`;

  // Activity table values
  const dlVal = String(stats.totalDownloads);
  const chatsVal = String(stats.activeChats);

  // Storage table values
  const dbVal = stats.isDbActive ? "Connected" : "Memory";
  const engineVal = stats.isDbActive ? "Deno KV · ACID" : "In-Memory";
  const cacheVal = `${cacheStats.hits}H / ${cacheStats.misses}M`;

  // Stack table values
  const runtimeVal = config.isDeno ? "Deno v2" : "Node.js";
  const frameworkVal = "grammY v1.35.0+";

  const text = [
    `# PagerDL — System Statistics`,
    ``,
    `## Runtime`,
    `| Mode | Instance | Request |`,
    `|---|---|---:|`,
    `| ${modeVal} | ${instanceVal} | ${reqVal} |`,
    ``,
    `## Activity`,
    `| Downloads | Active Chats |`,
    `|---:|---:|`,
    `| ${dlVal} | ${chatsVal} |`,
    ``,
    `## Storage`,
    `| Database | Engine | Cache |`,
    `|---|---|---|`,
    `| ${dbVal} | ${engineVal} | ${cacheVal} |`,
    ``,
    `## Stack`,
    `| Runtime | Framework |`,
    `|---|---|`,
    `| ${runtimeVal} | ${frameworkVal} |`,
    ``,
    `**Status:** Operational`,
  ].join("\n");

  return { text, keyboard: getStatsKeyboard() };
}

statsFeature.command("stats", async (ctx) => {
  storage.recordInvocation();
  const { text, keyboard } = await renderStatsDashboard(ctx);
  await ctx.reply(text, {
    reply_markup: keyboard,
  });
});

statsFeature.callbackQuery("stats_refresh", async (ctx) => {
  storage.recordInvocation();
  await ctx.answerCallbackQuery({ text: "🔄 Stats refreshed!" });
  const { text, keyboard } = await renderStatsDashboard(ctx);
  try {
    await ctx.editMessageText(text, {
      reply_markup: keyboard,
    });
  } catch (err: any) {
    if (!err?.message?.includes("message is not modified")) {
      throw err;
    }
  }
});
