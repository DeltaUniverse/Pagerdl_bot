import { Composer, InlineKeyboard } from "grammy";
import { MyContext } from "../context.ts";
import { getAllExtractors } from "../../extractors/index.ts";
import { onlyForYouData } from "../middlewares/only-for-you.ts";

export const extractorsFeature = new Composer<MyContext>();

function formatExtractorsList(ctx: MyContext): { text: string; keyboard: InlineKeyboard } {
  const all = getAllExtractors();
  const userId = ctx.from?.id || 0;

  const lines = all.map((ext, idx) => {
    const isEnabled = !ctx.chatSettings.disabledExtractors?.includes(ext.id);
    const status = isEnabled ? "✅" : "❌";
    const hosts = ext.hosts.join(", ");
    return `${idx + 1}. ${status} <b>${ext.displayName}</b> (<code>${hosts}</code>)`;
  });

  const text = ctx.t("extractors_title", {
    count: all.length,
    list: lines.join("\n"),
  });

  const keyboard = new InlineKeyboard().text(ctx.t("back_button"), onlyForYouData(userId, "back_to_start"));

  return { text, keyboard };
}

extractorsFeature.command("extractors", async (ctx) => {
  const { text, keyboard } = formatExtractorsList(ctx);
  await ctx.reply(text, {
    parse_mode: "HTML",
    reply_markup: keyboard,
  });
});

extractorsFeature.callbackQuery("show_extractors", async (ctx) => {
  const { text, keyboard } = formatExtractorsList(ctx);
  await ctx.editMessageText(text, {
    parse_mode: "HTML",
    reply_markup: keyboard,
  });
  await ctx.answerCallbackQuery();
});
