import { Composer, InlineKeyboard } from "grammy";
import { MyContext } from "../context.js";
import { storage } from "../../core/storage.js";
import { getAllExtractors } from "../../extractors/index.js";
import { isAdmin, onlyForYouData } from "../middlewares/only-for-you.js";

export const settingsFeature = new Composer<MyContext>();

/**
 * Render main settings keyboard with matched full-width button rows for long text.
 */
function buildMainSettingsKeyboard(ctx: MyContext, userId: number): InlineKeyboard {
  const s = ctx.chatSettings;
  const kb = new InlineKeyboard();

  // 1. Captions Toggle (Full Width Row)
  const capIcon = s.captions ? "✅" : "❌";
  kb.text(`${ctx.t("setting_captions")}: ${capIcon}`, onlyForYouData(userId, "toggle_captions")).row();

  // 2. Album Limit (Full Width Row)
  kb.text(`${ctx.t("setting_album_limit")}: ${s.mediaAlbumLimit}`, onlyForYouData(userId, "set_album_menu")).row();

  // 3. Silent Mode Toggle (Full Width Row)
  const silentIcon = s.silent ? "✅" : "❌";
  kb.text(`${ctx.t("setting_silent")}: ${silentIcon}`, onlyForYouData(userId, "toggle_silent")).row();

  // 4. NSFW Filter Toggle (Full Width Row)
  const nsfwIcon = s.nsfw ? "✅" : "❌";
  kb.text(`${ctx.t("setting_nsfw")}: ${nsfwIcon}`, onlyForYouData(userId, "toggle_nsfw")).row();

  // 5. Delete Links Toggle (Groups only - Full Width Row)
  if (ctx.chat?.type === "group" || ctx.chat?.type === "supergroup") {
    const delIcon = s.deleteLinks ? "✅" : "❌";
    kb.text(`${ctx.t("setting_delete_links")}: ${delIcon}`, onlyForYouData(userId, "toggle_delete_links")).row();
  }

  // 6. Extractors Manager (Full Width Row)
  kb.text(ctx.t("setting_extractors"), onlyForYouData(userId, "set_extractors_menu")).row();

  // 7. Close (Full Width Row)
  kb.text(ctx.t("close_button"), onlyForYouData(userId, "close_settings"));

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
