import { Extractor, ExtractorContext, Media } from "../core/types.ts";
import { createVideoMedia, fetchLocation, request } from "./base.ts";

export const facebookExtractor: Extractor = {
  id: "facebook",
  displayName: "Facebook",
  hosts: ["facebook.com", "fb.watch", "fb.com"],
  urlPatterns: [
    /https?:\/\/(?:www\.|m\.|fb\.)?facebook\.com\/(?:watch\/?\?v=|reel\/|share\/(?:v|r)\/|[\w.-]+\/videos\/)(\d+)/i,
    /https?:\/\/fb\.watch\/([a-zA-Z0-9_-]+)/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    let targetUrl = rawUrl;
    if (/fb\.watch|share\//i.test(targetUrl)) {
      targetUrl = await fetchLocation(targetUrl);
    }

    try {
      ctx.debug(`Fetching Facebook video from ${targetUrl}...`);
      const res = await request(targetUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });
      const html = await res.text();

      // Look for HD or SD video stream URLs
      const hdMatch = html.match(/"browser_native_hd_url":"([^"]+)"/) || html.match(/"playable_url_quality_hd":"([^"]+)"/);
      const sdMatch = html.match(/"browser_native_sd_url":"([^"]+)"/) || html.match(/"playable_url":"([^"]+)"/);
      const titleMatch = html.match(/<meta property="og:title" content="([^"]*)"/i) || html.match(/<title>([^<]*)<\/title>/i);

      const rawVideoUrl = hdMatch?.[1] || sdMatch?.[1];
      if (rawVideoUrl) {
        const videoUrl = rawVideoUrl.replace(/\\u0026/g, "&").replace(/\\/g, "");
        const title = titleMatch ? titleMatch[1].replace(/Facebook/i, "").trim() : undefined;

        ctx.info(`Successfully extracted Facebook video`);
        return createVideoMedia({
          url: rawUrl,
          extractorId: "facebook",
          videoUrl,
          caption: title,
        });
      }
    } catch (err) {
      ctx.debug(`Facebook extraction failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
