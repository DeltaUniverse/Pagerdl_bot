import { Middleware } from "grammy";
import { MyContext, EphemManager, EphemStatusController } from "../context.ts";
import { config } from "../../config.ts";
import { logger } from "../../core/logger.ts";

/**
 * Ephemeral message manager middleware ("Ephem").
 * Automatically manages temporary status messages, self-destructing replies, and progress indicators
 * to ensure Telegram chats remain clean without leftover "Downloading..." spam.
 */
export const ephemMiddleware: Middleware<MyContext> = async (ctx, next) => {
  const trackedMessageIds: number[] = [];
  const chatId = ctx.chat?.id;

  const safeDelete = async (messageId: number) => {
    if (!chatId) return;
    try {
      await ctx.api.deleteMessage(chatId, messageId);
    } catch {
      // Message might already be deleted or bot lacks delete permission
    }
  };

  const scheduleDeletion = (messageId: number, ttlMs: number) => {
    trackedMessageIds.push(messageId);
    setTimeout(() => {
      safeDelete(messageId);
    }, ttlMs);
  };

  const ephem: EphemManager = {
    /**
     * Send a temporary reply that self-destructs after ttlMs.
     */
    async reply(text, other = {}, ttlMs = config.ephemDefaultTtlMs) {
      const msg = await ctx.reply(text, {
        parse_mode: "HTML",
        ...other,
      });
      scheduleDeletion(msg.message_id, ttlMs);
      return msg;
    },

    /**
     * Track an existing message ID for scheduled self-destruction.
     */
    track(messageId, ttlMs = config.ephemDefaultTtlMs) {
      scheduleDeletion(messageId, ttlMs);
    },

    /**
     * Create an interactive ephemeral status tracker.
     */
    async status(initialText: string): Promise<EphemStatusController> {
      let msgId: number | undefined;

      try {
        const msg = await ctx.reply(initialText, {
          parse_mode: "HTML",
          reply_parameters: ctx.message?.message_id ? { message_id: ctx.message.message_id } : undefined,
        });
        msgId = msg.message_id;
        trackedMessageIds.push(msgId);
      } catch (err) {
        logger.debug("[Ephem] Failed to create initial status message:", err);
      }

      return {
        messageId: msgId,
        async update(text: string) {
          if (!msgId || !chatId) return;
          try {
            await ctx.api.editMessageText(chatId, msgId, text, { parse_mode: "HTML" });
          } catch {
            // Edit might fail if content is unchanged or message deleted
          }
        },
        async done() {
          if (!msgId) return;
          // Delete status message immediately when media send finishes
          await safeDelete(msgId);
        },
        async error(errorMessage?: string) {
          if (!msgId || !chatId) return;
          if (errorMessage) {
            try {
              await ctx.api.editMessageText(chatId, msgId, errorMessage, { parse_mode: "HTML" });
              // Keep error message visible for 6 seconds before deleting
              setTimeout(() => safeDelete(msgId!), 6000);
              return;
            } catch {
              // fallback
            }
          }
          await safeDelete(msgId);
        },
      };
    },

    /**
     * Immediately clean up all tracked ephemeral messages.
     */
    async clean() {
      for (const id of trackedMessageIds) {
        await safeDelete(id);
      }
    },
  };

  ctx.ephem = ephem;
  return next();
};
