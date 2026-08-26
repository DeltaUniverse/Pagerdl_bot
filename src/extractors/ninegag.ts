import { Extractor, ExtractorContext, Media } from "../core/types.ts";
import { createMedia, createVideoMedia, request } from "./base.ts";

export const ninegagExtractor: Extractor = {
  id: "ninegag",
  displayName: "9GAG",
  hosts: ["9gag.com"],
  urlPatterns: [/https?:\/\/(?:www\.)?9gag\.com\/gag\/([a-zA-Z0-9]+)/i],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    try {
      ctx.debug(`Fetching 9GAG post ${rawUrl}...`);
      const res = await request(rawUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });
      const html = await res.text();

      const videoMatch = html.match(/<meta property="og:video" content="([^"]*)"/i) ||
                         html.match(/https:\/\/img-9gag-fun\.9cache\.com\/photo\/[^\s"']+\.mp4/i);
      const imageMatch = html.match(/<meta property="og:image" content="([^"]*)"/i) ||
                         html.match(/https:\/\/img-9gag-fun\.9cache\.com\/photo\/[^\s"']+\.(jpe?g|png|webp)/i);
      const titleMatch = html.match(/<meta property="og:title" content="([^"]*)"/i);

      const caption = titleMatch ? titleMatch[1].replace(/ - 9GAG/i, "").trim() : undefined;

      if (videoMatch) {
        const videoUrl = videoMatch[1] || videoMatch[0];
        ctx.info(`Successfully extracted 9GAG video`);
        return createVideoMedia({
          url: rawUrl,
          extractorId: "ninegag",
          videoUrl,
          caption,
        });
      }

      if (imageMatch) {
        const imageUrl = imageMatch[1] || imageMatch[0];
        ctx.info(`Successfully extracted 9GAG image`);
        return createMedia({
          url: rawUrl,
          extractorId: "ninegag",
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
      ctx.debug(`9GAG extraction failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
