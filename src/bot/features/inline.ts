import { Composer, InlineQueryResultBuilder } from "grammy";
import { MyContext } from "../context.ts";
import { extractMedia, findExtractor } from "../../extractors/index.ts";
import { formatCaption } from "../../core/send.ts";

export const inlineFeature = new Composer<MyContext>();

inlineFeature.on("inline_query", async (ctx) => {
  const query = ctx.inlineQuery.query.trim();

  if (!query) {
    await ctx.answerInlineQuery([], {
      cache_time: 0,
      is_personal: true,
      button: {
        text: ctx.t("inline_query_empty"),
        start_parameter: "help",
      },
    });
    return;
  }

  const extractor = findExtractor(query);
  if (!extractor) {
    await ctx.answerInlineQuery([], { cache_time: 0, is_personal: true });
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
    console.error("[Inline] Query failed:", err);
    await ctx.answerInlineQuery([], { cache_time: 0, is_personal: true });
  }
});
