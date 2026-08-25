import { Middleware } from "grammy";
import { MyContext } from "../context.js";
import { config } from "../../config.js";
import { t } from "../../localization/index.js";

export const ONLY_FOR_YOU_PREFIX = "ofy";

/**
 * Format callback data protected by "Only for You" guard.
 * Format: ofy:<userId>:<actionData>
 */
export function onlyForYouData(userId: number, actionData: string): string {
  return `${ONLY_FOR_YOU_PREFIX}:${userId}:${actionData}`;
}

/**
 * Helper to check if a user is an admin of the current group or bot.
 */
export async function isAdmin(ctx: MyContext, userId: number): Promise<boolean> {
  if (config.botAdmins.includes(userId)) return true;
  if (!ctx.chat || ctx.chat.type === "private") return true;

  try {
    const member = await ctx.api.getChatMember(ctx.chat.id, userId);
    return ["creator", "administrator"].includes(member.status);
  } catch {
    return false;
  }
}

/**
 * "Only for You" Guard Middleware.
 * Enforces that interactive callback buttons can only be triggered by the user who initiated them,
 * preventing other group members from hijacking menus or settings.
 */
export const onlyForYouMiddleware: Middleware<MyContext> = async (ctx, next) => {
  if (!ctx.callbackQuery?.data) {
    return next();
  }

  const data = ctx.callbackQuery.data;
  if (!data.startsWith(`${ONLY_FOR_YOU_PREFIX}:`)) {
    return next();
  }

  // Parse: ofy:<targetUserId>:<restOfData>
  const parts = data.split(":");
  if (parts.length < 3) {
    return next();
  }

  const targetUserId = parseInt(parts[1], 10);
  const actualAction = parts.slice(2).join(":");
  const currentUserId = ctx.from?.id;

  if (!currentUserId) {
    await ctx.answerCallbackQuery({ text: "Authentication error", show_alert: true });
    return;
  }

  // Check if current user matches target user, or is a bot admin / group admin
  const isAuthorized = currentUserId === targetUserId || config.botAdmins.includes(currentUserId);

  if (!isAuthorized) {
    const lang = ctx.chatSettings?.language || "en";
    const alertMsg = t(lang, "only_for_you_action_alert", {
      user: `User #${targetUserId}`,
    });

    await ctx.answerCallbackQuery({
      text: alertMsg,
      show_alert: true,
    });
    return;
  }

  // Rewrite callback data to the underlying action and proceed
  ctx.callbackQuery.data = actualAction;
  return next();
};
