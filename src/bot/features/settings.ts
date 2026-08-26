import { Composer, InlineKeyboard } from "grammy";
import { MyContext } from "../context.ts";
import { storage } from "../../core/storage.ts";
import { getAllExtractors } from "../../extractors/index.ts";
import { isAdmin, onlyForYouData } from "../middlewares/only-for-you.ts";

export const settingsFeature = new Composer<MyContext>();

export function getQualityLabel(q: string | undefined, ctx: MyContext): string {
  switch (q) {
    case "720p":
      return "720p";
    case "480p":
      return "480p";
    case "360p":
      return "360p";
    case "best":
    default:
      return "Best";
  }
}

/**
 * Render main settings keyboard with matched full-width button rows for long text.
 */
export function buildMainSettingsKeyboard(ctx: MyContext, userId: number): InlineKeyboard {
  const s = ctx.chatSettings;
  const kb = new InlineKeyboard();

  // 1. Video Quality (Full Width Row)
  kb.text(`${ctx.t("setting_quality")}: ${getQualityLabel(s.defaultQuality, ctx)}`, onlyForYouData(userId, "set_quality_menu")).row();

  // 2. Captions Toggle (Full Width Row)
  const capIcon = s.captions ? "✅" : "❌";
  kb.text(`${ctx.t("setting_captions")}: ${capIcon}`, onlyForYouData(userId, "toggle_captions")).row();

  // 3. Album Limit (Full Width Row)
  kb.text(`${ctx.t("setting_album_limit")}: ${s.mediaAlbumLimit}`, onlyForYouData(userId, "set_album_menu")).row();

  // 4. Silent Mode Toggle (Full Width Row)
  const silentIcon = s.silent ? "✅" : "❌";
  kb.text(`${ctx.t("setting_silent")}: ${silentIcon}`, onlyForYouData(userId, "toggle_silent")).row();

  // 5. NSFW Filter Toggle (Full Width Row)
  const nsfwIcon = s.nsfw ? "✅" : "❌";
  kb.text(`${ctx.t("setting_nsfw")}: ${nsfwIcon}`, onlyForYouData(userId, "toggle_nsfw")).row();

  // 6. Delete Links Toggle (Groups only - Full Width Row)
  if (ctx.chat?.type === "group" || ctx.chat?.type === "supergroup") {
    const delIcon = s.deleteLinks ? "✅" : "❌";
    kb.text(`${ctx.t("setting_delete_links")}: ${delIcon}`, onlyForYouData(userId, "toggle_delete_links")).row();
  }

  // 7. Extractors Manager (Full Width Row)
  kb.text(ctx.t("setting_extractors"), onlyForYouData(userId, "set_extractors_menu")).row();

  // 8. Close (Full Width Row)
  kb.text(ctx.t("close_button"), onlyForYouData(userId, "close_settings"));

  return kb;
}

export function buildQualityKeyboard(ctx: MyContext, userId: number): InlineKeyboard {
  const qualities: Array<{ id: "best" | "1080p" | "720p" | "480p" | "360p"; labelKey: string }> = [
    { id: "best", labelKey: "quality_best" },
    { id: "720p", labelKey: "quality_720p" },
    { id: "480p", labelKey: "quality_480p" },
    { id: "360p", labelKey: "quality_360p" },
  ];
  const kb = new InlineKeyboard();

  for (const q of qualities) {
    const isCurrent = ctx.chatSettings.defaultQuality === q.id ? " •" : "";
    kb.text(`${ctx.t(q.labelKey)}${isCurrent}`, onlyForYouData(userId, `select_quality:${q.id}`)).row();
  }
  kb.text(ctx.t("back_button"), onlyForYouData(userId, "open_settings"));
  return kb;
}

/**
 * Handle /settings command.
 */
settingsFeature.command("settings", async (ctx) => {
  const userId = ctx.from?.id || 0;
  const isGroup = ctx.chat.type === "group" || ctx.chat.type === "supergroup";

  if (isGroup && !(await isAdmin(ctx, userId))) {
    await ctx.reply(ctx.t("admin_only_alert"), { parse_mode: "HTML" });
    return;
  }

  const keyboard = buildMainSettingsKeyboard(ctx, userId);
  await ctx.reply(ctx.t("settings_title"), {
    parse_mode: "HTML",
    reply_markup: keyboard,
  });
});

/**
 * Open settings from start menu callback.
 */
settingsFeature.callbackQuery("open_settings", async (ctx) => {
  const userId = ctx.from?.id || 0;
  const isGroup = ctx.chat?.type === "group" || ctx.chat?.type === "supergroup";

  if (isGroup && !(await isAdmin(ctx, userId))) {
    await ctx.answerCallbackQuery({ text: ctx.t("admin_only_alert"), show_alert: true });
    return;
  }

  const keyboard = buildMainSettingsKeyboard(ctx, userId);
  await ctx.editMessageText(ctx.t("settings_title"), {
    parse_mode: "HTML",
    reply_markup: keyboard,
  });
  await ctx.answerCallbackQuery();
});

/**
 * Toggles
 */
settingsFeature.callbackQuery("toggle_captions", async (ctx) => {
  if (!ctx.chat) return;
  storage.toggleSetting(ctx.chat.id, "captions");
  ctx.chatSettings = storage.getChatSettings(ctx.chat.id);
  const userId = ctx.from?.id || 0;
  await ctx.editMessageReplyMarkup({ reply_markup: buildMainSettingsKeyboard(ctx, userId) });
  await ctx.answerCallbackQuery({ text: ctx.t("settings_saved") });
});

settingsFeature.callbackQuery("toggle_silent", async (ctx) => {
  if (!ctx.chat) return;
  storage.toggleSetting(ctx.chat.id, "silent");
  ctx.chatSettings = storage.getChatSettings(ctx.chat.id);
  const userId = ctx.from?.id || 0;
  await ctx.editMessageReplyMarkup({ reply_markup: buildMainSettingsKeyboard(ctx, userId) });
  await ctx.answerCallbackQuery({ text: ctx.t("settings_saved") });
});

settingsFeature.callbackQuery("toggle_nsfw", async (ctx) => {
  if (!ctx.chat) return;
  storage.toggleSetting(ctx.chat.id, "nsfw");
  ctx.chatSettings = storage.getChatSettings(ctx.chat.id);
  const userId = ctx.from?.id || 0;
  await ctx.editMessageReplyMarkup({ reply_markup: buildMainSettingsKeyboard(ctx, userId) });
  await ctx.answerCallbackQuery({ text: ctx.t("settings_saved") });
});

settingsFeature.callbackQuery("toggle_delete_links", async (ctx) => {
  if (!ctx.chat) return;
  storage.toggleSetting(ctx.chat.id, "deleteLinks");
  ctx.chatSettings = storage.getChatSettings(ctx.chat.id);
  const userId = ctx.from?.id || 0;
  await ctx.editMessageReplyMarkup({ reply_markup: buildMainSettingsKeyboard(ctx, userId) });
  await ctx.answerCallbackQuery({ text: ctx.t("settings_saved") });
});

/**
 * Quality submenu
 */
settingsFeature.callbackQuery("set_quality_menu", async (ctx) => {
  const userId = ctx.from?.id || 0;
  const kb = buildQualityKeyboard(ctx, userId);

  await ctx.editMessageText(`🎬 <b>${ctx.t("setting_quality")}</b>\nChoose preferred default video download quality:`, {
    parse_mode: "HTML",
    reply_markup: kb,
  });
  await ctx.answerCallbackQuery();
});

settingsFeature.callbackQuery(/^select_quality:([\w-]+)$/, async (ctx) => {
  if (!ctx.chat) return;
  const newQuality = ctx.match[1] as any;
  storage.updateChatSettings(ctx.chat.id, { defaultQuality: newQuality });
  ctx.chatSettings = storage.getChatSettings(ctx.chat.id);

  const userId = ctx.from?.id || 0;
  const keyboard = buildMainSettingsKeyboard(ctx, userId);
  await ctx.editMessageText(ctx.t("settings_title"), {
    parse_mode: "HTML",
    reply_markup: keyboard,
  });
  await ctx.answerCallbackQuery({ text: ctx.t("settings_saved") });
});

/**
 * Album limit submenu
 */
settingsFeature.callbackQuery("set_album_menu", async (ctx) => {
  const userId = ctx.from?.id || 0;
  const limits = [1, 5, 10, 15, 20];
  const kb = new InlineKeyboard();

  for (const limit of limits) {
    const isCurrent = ctx.chatSettings.mediaAlbumLimit === limit ? " •" : "";
    kb.text(`${limit}${isCurrent}`, onlyForYouData(userId, `select_album:${limit}`));
  }
  kb.row();
  kb.text(ctx.t("back_button"), onlyForYouData(userId, "open_settings"));

  await ctx.editMessageText(`🎞 <b>${ctx.t("setting_album_limit")}</b>\nSelect maximum media items per album:`, {
    parse_mode: "HTML",
    reply_markup: kb,
  });
  await ctx.answerCallbackQuery();
});

settingsFeature.callbackQuery(/^select_album:(\d+)$/, async (ctx) => {
  if (!ctx.chat) return;
  const newLimit = parseInt(ctx.match[1], 10);
  storage.updateChatSettings(ctx.chat.id, { mediaAlbumLimit: newLimit });
  ctx.chatSettings = storage.getChatSettings(ctx.chat.id);

  const userId = ctx.from?.id || 0;
  const keyboard = buildMainSettingsKeyboard(ctx, userId);
  await ctx.editMessageText(ctx.t("settings_title"), {
    parse_mode: "HTML",
    reply_markup: keyboard,
  });
  await ctx.answerCallbackQuery({ text: ctx.t("settings_saved") });
});

/**
 * Extractors manager submenu
 */
settingsFeature.callbackQuery("set_extractors_menu", async (ctx) => {
  const userId = ctx.from?.id || 0;
  const all = getAllExtractors();
  const kb = new InlineKeyboard();

  for (const ext of all) {
    const isEnabled = !ctx.chatSettings.disabledExtractors?.includes(ext.id);
    const icon = isEnabled ? "✅" : "❌";
    kb.text(`${icon} ${ext.displayName}`, onlyForYouData(userId, `toggle_ext:${ext.id}`)).row();
  }

  kb.text(ctx.t("back_button"), onlyForYouData(userId, "open_settings"));

  await ctx.editMessageText(`🔌 <b>${ctx.t("setting_extractors")}</b>\nEnable or disable platforms for this chat:`, {
    parse_mode: "HTML",
    reply_markup: kb,
  });
  await ctx.answerCallbackQuery();
});

settingsFeature.callbackQuery(/^toggle_ext:([\w-]+)$/, async (ctx) => {
  if (!ctx.chat) return;
  const extractorId = ctx.match[1];
  storage.toggleDisabledExtractor(ctx.chat.id, extractorId);
  ctx.chatSettings = storage.getChatSettings(ctx.chat.id);

  const userId = ctx.from?.id || 0;
  const all = getAllExtractors();
  const kb = new InlineKeyboard();

  for (const ext of all) {
    const isEnabled = !ctx.chatSettings.disabledExtractors?.includes(ext.id);
    const icon = isEnabled ? "✅" : "❌";
    kb.text(`${icon} ${ext.displayName}`, onlyForYouData(userId, `toggle_ext:${ext.id}`)).row();
  }
  kb.text(ctx.t("back_button"), onlyForYouData(userId, "open_settings"));

  await ctx.editMessageReplyMarkup({ reply_markup: kb });
  await ctx.answerCallbackQuery({ text: ctx.t("settings_saved") });
});

/**
 * Close settings menu
 */
settingsFeature.callbackQuery("close_settings", async (ctx) => {
  try {
    await ctx.deleteMessage();
  } catch {
    await ctx.editMessageText("<i>Settings menu closed.</i>", { parse_mode: "HTML" });
  }
  await ctx.answerCallbackQuery();
});
