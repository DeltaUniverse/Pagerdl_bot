import { Context, InputFile } from "grammy";
import { InputMediaPhoto, InputMediaVideo } from "grammy/types";
import { ChatSettings, Media } from "./types.ts";
import { storage } from "./storage.ts";
import { mediaCache } from "./cache.ts";
import { logger } from "./logger.ts";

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
 * Helper to resolve media input as cached file_id, streaming InputFile with custom headers, or direct URL.
 */
export function resolveMediaInput(
  url: string,
  headers?: Record<string, string>,
  filename = "media.mp4"
): string | InputFile {
  const needsDirectStream =
    (headers && Object.keys(headers).length > 0) ||
    url.includes("ymcdn.org") ||
    url.includes("googlevideo.com") ||
    url.includes("tiktokcdn.com") ||
    url.includes("fbcdn.net");

  if (needsDirectStream) {
    return createStreamingInputFile(url, headers, filename);
  }
  return url;
}

export function createStreamingInputFile(
  url: string,
  headers?: Record<string, string>,
  filename = "media.mp4"
): InputFile {
  return new InputFile(async () => {
    const defaultHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
      Accept: "*/*",
      ...headers,
    };
    const res = await fetch(url, { headers: defaultHeaders });
    if (!res.ok || !res.body) {
      throw new Error(`Failed to stream media from ${url} (HTTP ${res.status})`);
    }
    return res.body as any;
  }, filename);
}

/**
 * Send extracted media to the chat according to chatSettings and media structure.
 * Utilizes Deno KV file_id caching for lightning-fast repeated deliveries.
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

    // Check cached Telegram file_id (check format.url then canonical media.url)
    let cached = await mediaCache.getFileId(format.url);
    if (!cached && media.url) {
      cached = await mediaCache.getFileId(media.url);
    }

    if (format.type === "video") {
      let mediaSource = cached
        ? cached.fileId
        : resolveMediaInput(format.url, format.headers, "video.mp4");

      try {
        const msg = await ctx.replyWithVideo(mediaSource, {
          caption,
          parse_mode: "HTML",
          supports_streaming: true,
          width: format.width,
          height: format.height,
          duration: format.duration,
          disable_notification: silent,
          reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
        });

        if (!cached && msg.video?.file_id) {
          mediaCache.setFileId(format.url, msg.video.file_id, "video").catch(() => {});
          if (media.url) {
            mediaCache.setFileId(media.url, msg.video.file_id, "video").catch(() => {});
          }
        }
        await storage.incrementDownloads();
        return;
      } catch (err: any) {
        // Fallback: If Telegram cannot fetch remote URL, stream directly via InputFile
        if (
          typeof mediaSource === "string" &&
          (err?.description?.includes("failed to get HTTP URL content") ||
            err?.message?.includes("failed to get HTTP URL content") ||
            err?.error_code === 400)
        ) {
          logger.debug(`[SendMedia] Telegram failed to fetch URL ${format.url}. Streaming via InputFile...`);
          const streamFile = createStreamingInputFile(format.url, format.headers, "video.mp4");
          const msg = await ctx.replyWithVideo(streamFile, {
            caption,
            parse_mode: "HTML",
            supports_streaming: true,
            width: format.width,
            height: format.height,
            duration: format.duration,
            disable_notification: silent,
            reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
          });

          if (msg.video?.file_id) {
            mediaCache.setFileId(format.url, msg.video.file_id, "video").catch(() => {});
            if (media.url) {
              mediaCache.setFileId(media.url, msg.video.file_id, "video").catch(() => {});
            }
          }
          await storage.incrementDownloads();
          return;
        }
        throw err;
      }
    }

    if (format.type === "photo") {
      let mediaSource = cached
        ? cached.fileId
        : resolveMediaInput(format.url, format.headers, "photo.jpg");

      try {
        const msg = await ctx.replyWithPhoto(mediaSource, {
          caption,
          parse_mode: "HTML",
          disable_notification: silent,
          reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
        });

        if (!cached && msg.photo && msg.photo.length > 0) {
          const largestPhoto = msg.photo[msg.photo.length - 1];
          if (largestPhoto?.file_id) {
            mediaCache.setFileId(format.url, largestPhoto.file_id, "photo").catch(() => {});
            if (media.url) {
              mediaCache.setFileId(media.url, largestPhoto.file_id, "photo").catch(() => {});
            }
          }
        }
        await storage.incrementDownloads();
        return;
      } catch (err: any) {
        if (
          typeof mediaSource === "string" &&
          (err?.description?.includes("failed to get HTTP URL content") ||
            err?.message?.includes("failed to get HTTP URL content") ||
            err?.error_code === 400)
        ) {
          logger.debug(`[SendMedia] Telegram failed to fetch photo URL. Streaming via InputFile...`);
          const streamFile = createStreamingInputFile(format.url, format.headers, "photo.jpg");
          const msg = await ctx.replyWithPhoto(streamFile, {
            caption,
            parse_mode: "HTML",
            disable_notification: silent,
            reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
          });

          if (msg.photo && msg.photo.length > 0) {
            const largestPhoto = msg.photo[msg.photo.length - 1];
            if (largestPhoto?.file_id) {
              mediaCache.setFileId(format.url, largestPhoto.file_id, "photo").catch(() => {});
              if (media.url) {
                mediaCache.setFileId(media.url, largestPhoto.file_id, "photo").catch(() => {});
              }
            }
          }
          await storage.incrementDownloads();
          return;
        }
        throw err;
      }
    }

    if (format.type === "audio") {
      let mediaSource = cached
        ? cached.fileId
        : resolveMediaInput(format.url, format.headers, "audio.mp3");

      try {
        const msg = await ctx.replyWithAudio(mediaSource, {
          caption,
          title: media.title,
          performer: media.author,
          duration: format.duration,
          parse_mode: "HTML",
          disable_notification: silent,
          reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
        });

        if (!cached && msg.audio?.file_id) {
          mediaCache.setFileId(format.url, msg.audio.file_id, "audio").catch(() => {});
          if (media.url) {
            mediaCache.setFileId(media.url, msg.audio.file_id, "audio").catch(() => {});
          }
        }
        await storage.incrementDownloads();
        return;
      } catch (err: any) {
        if (
          typeof mediaSource === "string" &&
          (err?.description?.includes("failed to get HTTP URL content") ||
            err?.message?.includes("failed to get HTTP URL content") ||
            err?.error_code === 400)
        ) {
          logger.debug(`[SendMedia] Telegram failed to fetch audio URL. Streaming via InputFile...`);
          const streamFile = createStreamingInputFile(format.url, format.headers, "audio.mp3");
          const msg = await ctx.replyWithAudio(streamFile, {
            caption,
            title: media.title,
            performer: media.author,
            duration: format.duration,
            parse_mode: "HTML",
            disable_notification: silent,
            reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
          });

          if (msg.audio?.file_id) {
            mediaCache.setFileId(format.url, msg.audio.file_id, "audio").catch(() => {});
            if (media.url) {
              mediaCache.setFileId(media.url, msg.audio.file_id, "audio").catch(() => {});
            }
          }
          await storage.incrementDownloads();
          return;
        }
        throw err;
      }
    }

    // Default to document
    let mediaSource = cached
      ? cached.fileId
      : resolveMediaInput(format.url, format.headers, "file.bin");

    try {
      const msg = await ctx.replyWithDocument(mediaSource, {
        caption,
        parse_mode: "HTML",
        disable_notification: silent,
        reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
      });

      if (!cached && msg.document?.file_id) {
        mediaCache.setFileId(format.url, msg.document.file_id, "document").catch(() => {});
        if (media.url) {
          mediaCache.setFileId(media.url, msg.document.file_id, "document").catch(() => {});
        }
      }
      await storage.incrementDownloads();
      return;
    } catch (err: any) {
      if (
        typeof mediaSource === "string" &&
        (err?.description?.includes("failed to get HTTP URL content") ||
          err?.message?.includes("failed to get HTTP URL content") ||
          err?.error_code === 400)
      ) {
        logger.debug(`[SendMedia] Telegram failed to fetch document URL. Streaming via InputFile...`);
        const streamFile = createStreamingInputFile(format.url, format.headers, "file.bin");
        const msg = await ctx.replyWithDocument(streamFile, {
          caption,
          parse_mode: "HTML",
          disable_notification: silent,
          reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
        });

        if (msg.document?.file_id) {
          mediaCache.setFileId(format.url, msg.document.file_id, "document").catch(() => {});
          if (media.url) {
            mediaCache.setFileId(media.url, msg.document.file_id, "document").catch(() => {});
          }
        }
        await storage.incrementDownloads();
        return;
      }
      throw err;
    }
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

      const cached = await mediaCache.getFileId(format.url);
      const mediaSource = cached
        ? cached.fileId
        : resolveMediaInput(
            format.url,
            format.headers,
            format.type === "video" ? `video_${idx}.mp4` : `photo_${idx}.jpg`
          );

      if (format.type === "video") {
        mediaGroup.push({
          type: "video",
          media: mediaSource,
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
          media: mediaSource,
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
          await ctx.replyWithVideo(single.media, {
            caption: single.caption,
            parse_mode: "HTML",
            disable_notification: silent,
            reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
          });
        } else {
          await ctx.replyWithPhoto(single.media, {
            caption: single.caption,
            parse_mode: "HTML",
            disable_notification: silent,
            reply_parameters: replyToMessageId ? { message_id: replyToMessageId } : undefined,
          });
        }
      } else {
        const sentMessages = await ctx.replyWithMediaGroup(mediaGroup, {
          disable_notification: silent,
          reply_parameters: i === 0 && replyToMessageId ? { message_id: replyToMessageId } : undefined,
        });

        if (Array.isArray(sentMessages)) {
          for (let mIdx = 0; mIdx < sentMessages.length; mIdx++) {
            const m = sentMessages[mIdx] as Record<string, any>;
            const fmt = chunk[mIdx]?.formats[0];
            if (fmt && m) {
              if (m.video?.file_id) {
                mediaCache.setFileId(fmt.url, m.video.file_id, "video").catch(() => {});
              } else if (Array.isArray(m.photo) && m.photo.length > 0) {
                const largest = m.photo[m.photo.length - 1];
                if (largest?.file_id) {
                  mediaCache.setFileId(fmt.url, largest.file_id, "photo").catch(() => {});
                }
              }
            }
          }
        }
      }
      await storage.incrementDownloads();
    }
  }
}
