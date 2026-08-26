import { Composer } from "grammy";
import { MyContext } from "../context.ts";
import { extractMedia, findExtractor } from "../../extractors/index.ts";
import { downloadQueue } from "../../core/queue.ts";
import { sendMedia } from "../../core/send.ts";
import { mediaCache } from "../../core/cache.ts";
import { UserFacingError } from "../../core/errors.ts";
import { logger } from "../../core/logger.ts";

export const downloaderFeature = new Composer<MyContext>();

const URL_REGEX = /https?:\/\/(?:www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b(?:[-a-zA-Z0-9()@:%_+.~#?&//=]*)/i;

/**
 * Helper to extract URL from Telegram message entities or text.
 */
function extractUrlFromMessage(text: string, entities?: Array<{ type: string; offset: number; length: number; url?: string }>): string | null {
  if (entities) {
    for (const entity of entities) {
      if (entity.type === "text_link" && entity.url) {
        return entity.url;
      }
      if (entity.type === "url") {
        return text.substring(entity.offset, entity.offset + entity.length);
      }
    }
  }
  const match = text.match(URL_REGEX);
  return match ? match[0] : null;
}

/**
 * Check if the message contains the #skip hashtag.
 */
function hasSkipHashtag(text: string, entities?: Array<{ type: string; offset: number; length: number }>): boolean {
  if (/#skip\b/i.test(text)) return true;
  if (entities) {
    for (const entity of entities) {
      if (entity.type === "hashtag") {
        const tag = text.substring(entity.offset, entity.offset + entity.length);
        if (tag.toLowerCase() === "#skip") return true;
      }
    }
  }
  return false;
}

downloaderFeature.on("message:text", async (ctx, next) => {
  const text = ctx.message.text;

  // Ignore command messages like /start, /settings
  if (text.startsWith("/")) {
    return next();
  }

  // Check for #skip
  if (hasSkipHashtag(text, ctx.message.entities)) {
    return next();
  }

  const url = extractUrlFromMessage(text, ctx.message.entities);
  if (!url) {
    return next();
  }

  const extractor = findExtractor(url);
  if (!extractor) {
    return next();
  }

  // Check if disabled in chat settings
  if (ctx.chatSettings?.disabledExtractors?.includes(extractor.id)) {
    return next();
  }

  // Use Ephem ephemeral status to inform user while keeping chat clean
  const status = await ctx.ephem.status(ctx.t("ephem_fetching"));

  try {
    await downloadQueue.add(async () => {
      // 1. Check Deno KV Media Cache
      let media = await mediaCache.getMedia(url);

      if (!media) {
        await status.update(ctx.t("ephem_processing"));
        const result = await extractMedia(url, ctx.chatSettings);
        if (!result || !result.media) {
          await status.error(ctx.t("err_unavailable"));
          return;
        }
        media = result.media;
        // Cache media metadata in Deno KV for both requested and canonical URL
        mediaCache.setMedia(url, media).catch(() => {});
        if (media.url && media.url !== url) {
          mediaCache.setMedia(media.url, media).catch(() => {});
        }
      }

      await status.update(ctx.t("ephem_uploading"));

      const isGroup = ctx.chat.type === "group" || ctx.chat.type === "supergroup";
      const replyToId = isGroup && !ctx.chatSettings.deleteLinks ? ctx.message.message_id : undefined;

      await sendMedia(ctx, media, ctx.chatSettings, replyToId);

      // If deleteLinks is enabled and in group, delete original user message
      if (isGroup && ctx.chatSettings.deleteLinks) {
        try {
          await ctx.deleteMessage();
        } catch {
          // Ignore delete permission errors
        }
      }

      // Cleanup ephemeral status message immediately
      await status.done();
      logger.info(`[Downloader] Successfully processed ${extractor.displayName} link for chat ${ctx.chat.id}`);
    });
  } catch (err) {
    if (err instanceof UserFacingError) {
      await status.error(err.message);
    } else {
      logger.error(`[Downloader] Failed to process URL ${url}:`, err);
      await status.error(ctx.t("err_generic"));
    }
  }
});
