import { Extractor, ExtractorContext, Media, MediaItem } from "../core/types.js";
import { createMedia, createVideoMedia, fetchLocation, request } from "./base.js";

export const pinterestExtractor: Extractor = {
  id: "pinterest",
  displayName: "Pinterest",
  hosts: ["pinterest.com", "pin.it"],
  urlPatterns: [
    /https?:\/\/(?:www\.|[a-z]{2}\.)?pinterest\.(?:com|co\.[a-z]{2}|[a-z]{2})\/pin\/(\d+)/i,
    /https?:\/\/pin\.it\/([a-zA-Z0-9]+)/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    let targetUrl = rawUrl;
    if (/pin\.it/i.test(targetUrl)) {
      targetUrl = await fetchLocation(targetUrl);
    }

    try {
      ctx.log(`Fetching Pinterest pin ${targetUrl}...`);
      const res = await request(targetUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });
      const html = await res.text();

      // Look for video streams in JSON-LD or script tag
      const videoMatch = html.match(/https:\/\/v1\.pinimg\.com\/videos\/mc\/[^\s"']+\.mp4/i) ||
                         html.match(/"url":"(https:\/\/[^"]*pinimg\.com\/videos\/[^\.]*\.mp4)"/i);
      const imageMatch = html.match(/<meta property="og:image" content="([^"]*)"/i) ||
                         html.match(/https:\/\/i\.pinimg\.com\/originals\/[^\s"']+/i);
      const titleMatch = html.match(/<meta property="og:title" content="([^"]*)"/i);

      const title = titleMatch ? titleMatch[1].replace(/ - Pinterest/i, "").trim() : undefined;

      if (videoMatch) {
        const videoUrl = videoMatch[1] || videoMatch[0];
        return createVideoMedia({
          url: rawUrl,
          extractorId: "pinterest",
          videoUrl,
          caption: title,
        });
      }

      if (imageMatch) {
        let imageUrl = imageMatch[1] || imageMatch[0];
        // Upgrade to highest resolution originals if available
        imageUrl = imageUrl.replace(/\/\d+x\//, "/originals/");

        return createMedia({
          url: rawUrl,
          extractorId: "pinterest",
          caption: title,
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
      ctx.error(`Pinterest extraction failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
