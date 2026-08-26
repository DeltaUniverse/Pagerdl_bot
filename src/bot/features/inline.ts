import { Composer, InlineKeyboard, InlineQueryResultBuilder } from "grammy";
import { MyContext } from "../context.ts";
import { extractMedia, findExtractor } from "../../extractors/index.ts";
import { formatCaption } from "../../core/send.ts";
import { getQualityLabel } from "./settings.ts";
import { logger } from "../../core/logger.ts";

export const inlineFeature = new Composer<MyContext>();

inlineFeature.on("inline_query", async (ctx) => {
  const query = ctx.inlineQuery.query.trim();
  const botInfo = await ctx.api.getMe();
  const botUsername = botInfo.username || "pagerdl_bot";
  const s = ctx.chatSettings;

  const extractor = query ? findExtractor(query) : null;

  // If no link or empty query, show interactive settings & help cards
  if (!query || !extractor) {
    const qualityLabel = getQualityLabel(s.defaultQuality, ctx);

    // 1. Settings Article Result
    const settingsText = `⚙️ <b>Pagerdl Bot & Chat Settings</b>\n\n• <b>Default Quality:</b> <code>${qualityLabel}</code>\n• <b>Captions:</b> ${s.captions ? "✅ Enabled" : "❌ Disabled"}\n• <b>Album Limit:</b> <code>${s.mediaAlbumLimit}</code> items\n• <b>Silent Mode:</b> ${s.silent ? "✅ Enabled" : "❌ Disabled"}\n• <b>NSFW Content:</b> ${s.nsfw ? "✅ Allowed" : "❌ Blocked"}\n\n<i>Tap below to customize settings in private chat.</i>`;

    const settingsKeyboard = new InlineKeyboard()
      .url("⚙️ Open Settings", `https://t.me/${botUsername}?start=settings`)
      .url("🎬 Change Quality", `https://t.me/${botUsername}?start=settings_quality`)
      .row()
      .switchInlineCurrent("📥 Download URL", "https://");

    const settingsResult = InlineQueryResultBuilder.article(
      "settings_inline",
      ctx.t("inline_settings_title"),
      {
        description: `Quality: ${qualityLabel} | Captions: ${s.captions ? "On" : "Off"} | Albums: ${s.mediaAlbumLimit}`,
        thumbnail_url: "https://img.icons8.com/fluency/96/settings.png",
        reply_markup: settingsKeyboard,
      }
    ).text(settingsText, { parse_mode: "HTML" });

    // 2. Supported Extractors Article Result
    const extractorsText = `🌐 <b>Supported Platforms & Extractors</b>\n\n• <b>TikTok:</b> Videos, Slideshows, HD Profile Pics\n• <b>Instagram:</b> Reels, Posts, Stories, HD Profile Pics\n• <b>YouTube Shorts:</b> Fast Shorts downloads (≤ 60s)\n• <b>Pinterest:</b> Original High-Res Photos & Videos\n• <b>Twitter / X, Reddit, Facebook, SoundCloud, Threads, 9GAG</b>\n\n<i>Type @${botUsername} [URL] anywhere in Telegram to download!</i>`;

    const extractorsKeyboard = new InlineKeyboard()
      .url("📖 View All Platforms", `https://t.me/${botUsername}?start=extractors`)
      .switchInlineCurrent("📥 Download Link", "https://");

    const extractorsResult = InlineQueryResultBuilder.article(
      "extractors_inline",
      ctx.t("inline_extractors_title"),
      {
        description: ctx.t("inline_extractors_desc"),
        thumbnail_url: "https://img.icons8.com/fluency/96/download-from-cloud.png",
        reply_markup: extractorsKeyboard,
      }
    ).text(extractorsText, { parse_mode: "HTML" });

    // 3. Usage Guide Article Result
    const helpText = `🚀 <b>How to Use Pagerdl Inline:</b>\n\n1. Type <code>@${botUsername} &lt;link&gt;</code> in any chat.\n2. Tap the media result to send it directly into the chat.\n3. Or send any media link directly in private chat.`;

    const helpKeyboard = new InlineKeyboard()
      .switchInlineCurrent("📥 Try Inline Download", "https://")
      .url("🤖 Open Bot PM", `https://t.me/${botUsername}`);

    const helpResult = InlineQueryResultBuilder.article(
      "help_inline",
      ctx.t("inline_help_title"),
      {
        description: ctx.t("inline_help_desc", { bot_username: botUsername }),
        thumbnail_url: "https://img.icons8.com/fluency/96/info.png",
        reply_markup: helpKeyboard,
      }
    ).text(helpText, { parse_mode: "HTML" });

    await ctx.answerInlineQuery([settingsResult, extractorsResult, helpResult], {
      cache_time: 0,
      is_personal: true,
      button: {
        text: "⚙️ Open Bot Settings",
        start_parameter: "settings",
      },
    });
    return;
  }

  try {
    const result = await extractMedia(query, ctx.chatSettings);
    if (!result || !result.media || !result.media.items.length) {
      await ctx.answerInlineQuery([], { cache_time: 0, is_personal: true });
      return;
    }

    const media = result.media;
    const item = media.items[0];
    const format = item.formats[0];
    const caption = formatCaption(media, ctx.chatSettings);
    const title = media.title || extractor.displayName;
    const desc = media.caption?.slice(0, 100) || ctx.t("inline_query_desc");
    const thumbUrl = media.thumbnail || "https://i.imgur.com/Vx8Psjn.png";

    if (format.type === "video") {
      const videoResult = InlineQueryResultBuilder.videoMp4(
        `video_${Date.now()}`,
        title,
        format.url,
        thumbUrl,
        {
          description: desc,
          caption,
          parse_mode: "HTML",
        }
      );

      await ctx.answerInlineQuery([videoResult], {
        cache_time: 300,
        is_personal: false,
      });
      return;
    }

    if (format.type === "photo") {
      const photoResult = InlineQueryResultBuilder.photo(
        `photo_${Date.now()}`,
        format.url,
        {
          thumbnail_url: format.url,
          title,
          description: desc,
          caption,
          parse_mode: "HTML",
        }
      );

      await ctx.answerInlineQuery([photoResult], {
        cache_time: 300,
        is_personal: false,
      });
      return;
    }

    // Default article result
    const articleResult = InlineQueryResultBuilder.article(
      `article_${Date.now()}`,
      title,
      {
        description: ctx.t("inline_query_ready"),
        thumbnail_url: thumbUrl,
      }
    ).text(caption || media.url, { parse_mode: "HTML" });

    await ctx.answerInlineQuery([articleResult], {
      cache_time: 300,
      is_personal: false,
    });
  } catch (err) {
    logger.error("[Inline] Query failed:", err);
    await ctx.answerInlineQuery([], { cache_time: 0, is_personal: true });
  }
});
