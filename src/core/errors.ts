import { BotError, GrammyError, HttpError } from "grammy";
import { MyContext } from "../bot/context.ts";
import { t } from "../localization/index.ts";

export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

/**
 * Handle errors gracefully, report to console and notify user if appropriate.
 */
export async function handleError(err: BotError<MyContext>): Promise<void> {
  const ctx = err.ctx;
  const e = err.error;
  const updateId = ctx.update.update_id;

  console.error(`[Error] Update ${updateId} failed:`, e);

  if (e instanceof GrammyError) {
    console.error(`[GrammyError] Telegram API error (${e.error_code}): ${e.description}`);
  } else if (e instanceof HttpError) {
    console.error(`[HttpError] Telegram network connection error:`, e.message);
  } else {
    console.error(`[RuntimeError] Unknown error:`, e);
  }

  // Attempt to notify user with ephemeral warning
  try {
    const lang = ctx.chatSettings?.language || "en";
    const errorMessage = t(lang, "err_generic");

    if (ctx.ephem) {
      await ctx.ephem.reply(errorMessage, {}, 6000);
    } else if (ctx.chat) {
      await ctx.reply(errorMessage, { parse_mode: "HTML" });
    }
  } catch (notifyErr) {
    // Ignore notification errors (e.g. if bot was blocked or message deleted)
  }
}
