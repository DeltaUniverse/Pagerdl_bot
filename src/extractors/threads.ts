import { Extractor, ExtractorContext, Media, MediaItem } from "../core/types.ts";
import { createMedia, createVideoMedia, request } from "./base.ts";

export const threadsExtractor: Extractor = {
  id: "threads",
  displayName: "Threads",
  hosts: ["threads.net"],
  urlPatterns: [
    /https?:\/\/(?:www\.)?threads\.net\/@([\w.-]+)\/post\/([a-zA-Z0-9_-]+)/i,
    /https?:\/\/(?:www\.)?threads\.net\/t\/([a-zA-Z0-9_-]+)/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    try {
      ctx.debug(`Fetching Threads post ${rawUrl}...`);
      const res = await request(rawUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });
      const html = await res.text();

      const videoMatch = html.match(/<meta property="og:video" content="([^"]*)"/i) ||
                         html.match(/"video_url":"([^"]+)"/i);
      const imageMatch = html.match(/<meta property="og:image" content="([^"]*)"/i);
      const titleMatch = html.match(/<meta property="og:description" content="([^"]*)"/i) ||
                         html.match(/<meta property="og:title" content="([^"]*)"/i);

      const caption = titleMatch ? titleMatch[1].replace(/&amp;/g, "&") : undefined;

      if (videoMatch && videoMatch[1]) {
        const videoUrl = videoMatch[1].replace(/&amp;/g, "&").replace(/\\u0026/g, "&");
        ctx.info(`Successfully extracted Threads video`);
        return createVideoMedia({
          url: rawUrl,
          extractorId: "threads",
          videoUrl,
          caption,
        });
      }

      if (imageMatch && imageMatch[1]) {
        const imageUrl = imageMatch[1].replace(/&amp;/g, "&").replace(/\\u0026/g, "&");
        ctx.info(`Successfully extracted Threads image`);
        return createMedia({
          url: rawUrl,
          extractorId: "threads",
          caption,
          items: [
            {
              formats: [
                {
                  type: "photo",
                  url: imageUrl,
                },
              ],
            },
          ],
        });
      }
    } catch (err) {
      ctx.debug(`Threads extraction failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
