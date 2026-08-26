import { Composer, InlineKeyboard } from "grammy";
import { MyContext } from "../context.ts";
import { storage } from "../../core/storage.ts";
import { mediaCache } from "../../core/cache.ts";
import { config } from "../../config.ts";
import { onlyForYouData } from "../middlewares/only-for-you.ts";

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

export function buildStatsKeyboard(userId: number): InlineKeyboard {
  return new InlineKeyboard().text("🔄 Refresh", onlyForYouData(userId, "refresh_stats"));
}

export async function renderStatsDashboard(_ctx?: MyContext): Promise<string> {
  const stats = await storage.getLatestStats();
  const cacheStats = await mediaCache.getLatestStats();
  const isWebhook = config.botMode === "webhook";

  // Runtime values
  const modeVal = isWebhook ? "Webhook" : "Polling";
  const instanceState = isWebhook
    ? (stats.isColdStart ? "Cold" : "Hot")
    : "Hot";
  const uptimeVal = (isWebhook && stats.isColdStart)
    ? "0s"
    : formatUptimeCompact(stats.uptimeMs);
  const reqVal = `#${stats.invocations || 1}`;

  // Usage values
  const dlVal = String(stats.totalDownloads);
  const chatsVal = String(stats.activeChats);

  // Storage values
  const dbVal = stats.isDbActive ? "Connected" : "Memory";
  const cacheVal = `${cacheStats.hits} / ${cacheStats.misses}`;

  // System values
  const runtimeVal = config.isDeno
    ? "Deno `v2`"
    : typeof process !== "undefined" && process.version
    ? `Node.js \`${process.version}\``
    : "Node.js `v20+`";
  const frameworkVal = "grammY `v1.35.0+`";

  return [
    `*PagerDL Stats*`,
    ``,
    `*Runtime*`,
    `• Mode: \`${modeVal}\``,
    `• Instance: \`${instanceState}\` · \`${uptimeVal}\``,
    `• Req: \`${reqVal}\``,
    ``,
    `*Usage*`,
    `• Downloads: \`${dlVal}\``,
    `• Chats: \`${chatsVal}\``,
    ``,
    `*Storage*`,
    `• DB: \`${dbVal}\``,
    `• Cache: \`${cacheVal}\``,
    ``,
    `*System*`,
    `• ${runtimeVal}`,
    `• ${frameworkVal}`,
    ``,
    `Status: \`Online\``,
  ].join("\n");
}

statsFeature.command("stats", async (ctx) => {
  storage.recordInvocation();
  const text = await renderStatsDashboard(ctx);
  const userId = ctx.from?.id || 0;
  await ctx.reply(text, {
    parse_mode: "Markdown",
    reply_markup: buildStatsKeyboard(userId),
  });
});

statsFeature.callbackQuery(["refresh_stats", "stats:refresh"], async (ctx) => {
  storage.recordInvocation();
  const text = await renderStatsDashboard(ctx);
  const userId = ctx.from?.id || 0;
  try {
    await ctx.editMessageText(text, {
      parse_mode: "Markdown",
      reply_markup: buildStatsKeyboard(userId),
    });
  } catch (err: any) {
    if (!err?.message?.includes("message is not modified")) {
      throw err;
    }
  }
  await ctx.answerCallbackQuery({ text: "Stats updated!" });
});
