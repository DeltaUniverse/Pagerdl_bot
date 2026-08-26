import { Composer, InlineKeyboard, Keyboard } from "grammy";
import { MyContext } from "../context.ts";
import { onlyForYouData } from "../middlewares/only-for-you.ts";
import { buildMainSettingsKeyboard, buildQualityKeyboard } from "./settings.ts";

export const startFeature = new Composer<MyContext>();

export function getResizedMenuKeyboard(): Keyboard {
  return new Keyboard()
    .text("⚙️ Settings")
    .text("🌐 Extractors")
    .row()
    .text("📊 Stats")
    .text("📖 Help")
    .resized()
    .persistent()
    .placeholder("Paste media link or tap an option...");
}

function getStartKeyboard(ctx: MyContext): InlineKeyboard {
  const userId = ctx.from?.id || 0;
  return new InlineKeyboard()
    .text(ctx.t("settings_button"), onlyForYouData(userId, "open_settings"))
    .row()
    .text(ctx.t("extractors_button"), onlyForYouData(userId, "show_extractors"));
}

startFeature.command(["start", "help"], async (ctx) => {
  const botInfo = await ctx.api.getMe();
  const botUsername = botInfo.username;
  const isGroup = ctx.chat.type === "group" || ctx.chat.type === "supergroup";
  const userId = ctx.from?.id || 0;

  if (isGroup) {
    if (ctx.message?.text?.includes("help")) {
      await ctx.reply(ctx.t("help_message", { bot_username: botUsername }), {
        parse_mode: "HTML",
      });
    } else {
      await ctx.reply(ctx.t("group_start_message"), {
        parse_mode: "HTML",
      });
    }
    return;
  }

  // Deep linking payload handling (e.g. /start settings, /start settings_quality, /start help)
  const match = ctx.match;
  if (match === "settings") {
    const keyboard = buildMainSettingsKeyboard(ctx, userId);
    await ctx.reply(ctx.t("settings_title"), {
      parse_mode: "HTML",
      reply_markup: keyboard,
    });
    return;
  }

  if (match === "settings_quality") {
    const keyboard = buildQualityKeyboard(ctx, userId);
    await ctx.reply(`🎬 <b>${ctx.t("setting_quality")}</b>\nChoose preferred default video download quality:`, {
      parse_mode: "HTML",
      reply_markup: keyboard,
    });
    return;
  }

  if (match === "help" || ctx.message?.text?.startsWith("/help")) {
    await ctx.reply(ctx.t("help_message", { bot_username: botUsername }), {
      parse_mode: "HTML",
      reply_markup: getStartKeyboard(ctx),
    });
    return;
  }

  const name = ctx.from?.first_name || "there";
  const keyboard = getStartKeyboard(ctx);

  // Send start message with inline buttons and provide the resized persistent reply keyboard
  await ctx.reply(ctx.t("start_message", { name, bot_username: botUsername }), {
    parse_mode: "HTML",
    reply_markup: keyboard,
  });

  // Attach resized quick menu keyboard for seamless UX
  await ctx.reply("✨ <i>Quick menu ready below. Tap any button or paste a link anytime:</i>", {
    parse_mode: "HTML",
    reply_markup: getResizedMenuKeyboard(),
  });
});

// Quick action listeners for resized reply keyboard buttons
startFeature.hears(["⚙️ Settings", "Settings"], async (ctx) => {
  const userId = ctx.from?.id || 0;
  const keyboard = buildMainSettingsKeyboard(ctx, userId);
  await ctx.reply(ctx.t("settings_title"), {
    parse_mode: "HTML",
    reply_markup: keyboard,
  });
});

startFeature.hears(["🌐 Extractors", "Supported Extractors"], async (ctx) => {
  const userId = ctx.from?.id || 0;
  const keyboard = new InlineKeyboard().text(ctx.t("back_button"), onlyForYouData(userId, "back_to_start"));
  const all = (await import("../../extractors/index.ts")).getAllExtractors();
  const lines = all.map((ext, idx) => {
    const isEnabled = !ctx.chatSettings.disabledExtractors?.includes(ext.id);
    const status = isEnabled ? "✅" : "❌";
    return `${idx + 1}. ${status} <b>${ext.displayName}</b> (<code>${ext.hosts.join(", ")}</code>)`;
  });
  const text = ctx.t("extractors_title", {
    count: all.length,
    list: lines.join("\n"),
  });
  await ctx.reply(text, {
    parse_mode: "HTML",
    reply_markup: keyboard,
  });
});

startFeature.hears(["📊 Stats", "Stats"], async (ctx) => {
  const { storage } = await import("../../core/storage.ts");
  const { mediaCache } = await import("../../core/cache.ts");
  const { config } = await import("../../config.ts");

  const stats = await storage.getLatestStats();
  const cacheStats = mediaCache.getStats();
  const isWebhook = config.botMode === "webhook";

  const modeStr = isWebhook ? "⚡ Webhook (Serverless)" : "🔄 Long-Polling (Continuous)";
  const uptimeLabel = isWebhook ? "Instance State" : "Uptime";

  const formatUptime = (ms: number) => {
    const s = Math.floor((ms / 1000) % 60);
    const m = Math.floor((ms / (1000 * 60)) % 60);
    const h = Math.floor((ms / (1000 * 60 * 60)) % 24);
    const d = Math.floor(ms / (1000 * 60 * 60 * 24));
    const parts: string[] = [];
    if (d > 0) parts.push(`${d}d`);
    if (h > 0) parts.push(`${h}h`);
    if (m > 0) parts.push(`${m}m`);
    parts.push(`${s}s`);
    return parts.join(" ");
  };

  const uptimeValue = isWebhook
    ? (stats.isColdStart ? "❄️ Cold Start (First Invocation)" : `🔥 Hot Instance (Warm for ${formatUptime(stats.uptimeMs)}, Req #${stats.invocations})`)
    : formatUptime(stats.uptimeMs);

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
    grammy_version: "v1.45.1",
  });

  await ctx.reply(text, { parse_mode: "HTML" });
});

startFeature.hears(["📖 Help", "Help"], async (ctx) => {
  const botInfo = await ctx.api.getMe();
  const botUsername = botInfo.username;
  await ctx.reply(ctx.t("help_message", { bot_username: botUsername }), {
    parse_mode: "HTML",
    reply_markup: getStartKeyboard(ctx),
  });
});

startFeature.callbackQuery("back_to_start", async (ctx) => {
  const botInfo = await ctx.api.getMe();
  const botUsername = botInfo.username;
  const name = ctx.from?.first_name || "there";
  const keyboard = getStartKeyboard(ctx);

  await ctx.editMessageText(ctx.t("start_message", { name, bot_username: botUsername }), {
    parse_mode: "HTML",
    reply_markup: keyboard,
  });
  await ctx.answerCallbackQuery();
});
