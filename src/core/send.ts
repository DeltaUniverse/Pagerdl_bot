import { Context, InputFile } from "grammy";
import { InputMediaPhoto, InputMediaVideo } from "grammy/types";
import { ChatSettings, Media, MediaItem } from "./types.js";
import { storage } from "./storage.js";

/**
 * Format caption based on chat settings and media metadata.
 */
export function formatCaption(media: Media, chatSettings: ChatSettings): string | undefined {
  if (!chatSettings.captions) {
    return undefined;
  }

  const parts: string[] = [];
  if (media.caption) {
    // Truncate long captions to fit Telegram's 1024 char limit
    const cleanText = media.caption.length > 900 ? media.caption.slice(0, 900) + "..." : media.caption;
    parts.push(cleanText);
  } else if (media.title) {
    parts.push(media.title.length > 900 ? media.title.slice(0, 900) + "..." : media.title);
  }

  if (media.author) {
    parts.push(`\n👤 <i>${media.author}</i>`);
  }

  return parts.length > 0 ? parts.join("\n") : undefined;
}

/**
 * Send extracted media to the chat according to chatSettings and media structure.
 */
export async function sendMedia(
  ctx: Context,
  media: Media,
  chatSettings: ChatSettings,
  replyToMessageId?: number
): Promise<void> {
  const caption = formatCaption(media, chatSettings);
  const silent = chatSettings.silent;

  // Flatten media items
  const items = media.items || [];
  if (items.length === 0) {
    throw new Error("No media items found to send");
  }

  // 1. Single Item Send
  if (items.length === 1) {
    const item = items[0];
    const format = item.formats[0];

    if (!format) {
      throw new Error("No media formats available for item");
    }

    if (format.type === "video") {
      await ctx.replyWithVideo(format.url, {
        caption,
        parse_mode: "HTML",
        supports_streaming: true,
        width: format.width,
        height: format.height,
        duration: format.duration,
        disable_notification: silent,
        reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
      });
      storage.incrementDownloads();
      return;
    }

    if (format.type === "photo") {
      await ctx.replyWithPhoto(format.url, {
        caption,
        parse_mode: "HTML",
        disable_notification: silent,
        reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
      });
      storage.incrementDownloads();
      return;
    }

    if (format.type === "audio") {
      await ctx.replyWithAudio(format.url, {
        caption,
        title: media.title,
        performer: media.author,
        duration: format.duration,
        parse_mode: "HTML",
        disable_notification: silent,
        reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
      });
      storage.incrementDownloads();
      return;
    }

    // Default to document
    await ctx.replyWithDocument(format.url, {
      caption,
      parse_mode: "HTML",
      disable_notification: silent,
      reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
    });
    storage.incrementDownloads();
    return;
  }

  // 2. Multiple Items (Media Album / Group)
  const albumLimit = Math.max(1, Math.min(20, chatSettings.mediaAlbumLimit || 10));
  const limitedItems = items.slice(0, albumLimit);

  // Group into chunks of 10 (Telegram max album size is 10 items per message)
  const chunkSize = 10;
  for (let i = 0; i < limitedItems.length; i += chunkSize) {
    const chunk = limitedItems.slice(i, i + chunkSize);
    const mediaGroup: Array<InputMediaPhoto | InputMediaVideo> = [];

    for (let idx = 0; idx < chunk.length; idx++) {
      const item = chunk[idx];
      const format = item.formats[0];
      if (!format) continue;

      const isFirstItemInFirstChunk = i === 0 && idx === 0;
      const itemCaption = isFirstItemInFirstChunk ? caption : undefined;

      if (format.type === "video") {
        mediaGroup.push({
          type: "video",
          media: format.url,
          caption: itemCaption,
          parse_mode: "HTML",
          supports_streaming: true,
          width: format.width,
          height: format.height,
          duration: format.duration,
        });
      } else {
        mediaGroup.push({
          type: "photo",
          media: format.url,
          caption: itemCaption,
          parse_mode: "HTML",
        });
      }
    }

    if (mediaGroup.length > 0) {
      if (mediaGroup.length === 1) {
        // Single item fallback
        const single = mediaGroup[0];
        if (single.type === "video") {
          await ctx.replyWithVideo(single.media as string, {
            caption: single.caption,
            parse_mode: "HTML",
            disable_notification: silent,
            reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
          });
        } else {
          await ctx.replyWithPhoto(single.media as string, {
            caption: single.caption,
            parse_mode: "HTML",
            disable_notification: silent,
            reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
          });
        }
      } else {
        await ctx.replyWithMediaGroup(mediaGroup, {
          disable_notification: silent,
          reply_parameters: i === 0 && replyToMessageId ? { message_id: replyToMessageId } : undefined,
        });
      }
      storage.incrementDownloads();
    }
  }
}
