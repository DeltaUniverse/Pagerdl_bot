import { Middleware } from "grammy";
import { MyContext } from "../context.ts";
import { storage } from "../../core/storage.ts";
import { t, MessageKey } from "../../localization/index.ts";

export const chatTrackerMiddleware: Middleware<MyContext> = async (ctx, next) => {
  storage.recordInvocation();

  if (ctx.chat) {
    const chatType = ctx.chat.type as "private" | "group" | "supergroup" | "channel";
    ctx.chatSettings = storage.getChatSettings(ctx.chat.id, chatType);
    storage.recordActiveChat(ctx.chat.id, chatType).catch(() => {});
  } else {
    // Default fallback settings for inline queries or user events without chat context
    ctx.chatSettings = storage.getChatSettings(0, "private");
  }

  // Bind translation helper to context language
  ctx.t = (key: string, params: Record<string, string | number> = {}) => {
    return t(ctx.chatSettings.language, key as MessageKey, params);
  };

  return next();
};
