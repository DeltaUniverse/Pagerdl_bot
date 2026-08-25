import { Composer, InlineKeyboard } from "grammy";
import { MyContext } from "../context.js";
import { onlyForYouData } from "../middlewares/only-for-you.js";

export const startFeature = new Composer<MyContext>();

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

  const name = ctx.from?.first_name || "there";
  const keyboard = getStartKeyboard(ctx);

  await ctx.reply(ctx.t("start_message", { name, bot_username: botUsername }), {
    parse_mode: "HTML",
    reply_markup: keyboard,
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
