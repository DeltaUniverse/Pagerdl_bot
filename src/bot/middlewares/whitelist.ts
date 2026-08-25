import { Middleware } from "grammy";
import { MyContext } from "../context.js";
import { config } from "../../config.js";

export const whitelistMiddleware: Middleware<MyContext> = async (ctx, next) => {
  if (!config.whitelistEnabled) {
    return next();
  }

  const userId = ctx.from?.id;
  const chatId = ctx.chat?.id;

  // Bot admins always bypass whitelist
  if (userId && config.botAdmins.includes(userId)) {
    return next();
  }

  // Check user or chat whitelist
  const isUserWhitelisted = userId && config.whitelistUsers.includes(userId);
  const isChatWhitelisted = chatId && config.whitelistChats.includes(chatId);

  if (isUserWhitelisted || isChatWhitelisted) {
    return next();
  }

  // Silent drop or warning for un-whitelisted requests
  if (ctx.chat?.type === "private") {
    await ctx.reply("🚫 <b>Access Restricted:</b> This bot is currently in private whitelist mode.", {
      parse_mode: "HTML",
    });
  }
};
