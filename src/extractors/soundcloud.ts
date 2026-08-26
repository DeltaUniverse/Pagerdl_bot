import { Extractor, ExtractorContext, Media } from "../core/types.ts";
import { createAudioMedia, fetchJson, fetchLocation, request } from "./base.ts";

export const soundcloudExtractor: Extractor = {
  id: "soundcloud",
  displayName: "SoundCloud",
  hosts: ["soundcloud.com", "on.soundcloud.com"],
  urlPatterns: [
    /https?:\/\/(?:www\.|m\.)?soundcloud\.com\/[\w-]+\/[\w-]+/i,
    /https?:\/\/on\.soundcloud\.com\/([a-zA-Z0-9]+)/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    let targetUrl = rawUrl;
    if (/on\.soundcloud\.com/i.test(targetUrl)) {
      targetUrl = await fetchLocation(targetUrl);
    }

    try {
      ctx.debug(`Fetching SoundCloud track from ${targetUrl}...`);
      // Use SoundCloud oEmbed API to get title, author, and artwork
      const oembedUrl = `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(targetUrl)}`;
      const oembed = await fetchJson<{
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
        description?: string;
      }>(oembedUrl);

      // Scrape web page to find direct audio stream or progressive mp3 stream
      const res = await request(targetUrl);
      const html = await res.text();

      // Look for stream url or hydration data
      const streamMatch = html.match(/"url":"(https:\/\/api-v2\.soundcloud\.com\/media\/soundcloud:tracks:[^"]*\/stream\/progressive)"/i) ||
                          html.match(/https:\/\/cf-media\.sndcdn\.com\/[^\s"']+/i);

      let audioUrl = streamMatch ? (streamMatch[1] || streamMatch[0]) : "";

      if (!audioUrl) {
        // Fallback: If direct progressive stream not found in page, use Cobalt audio extractor
        const cobaltRes = await fetch("https://co.wuk.sh/api/json", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ url: targetUrl, isAudioOnly: true }),
        });
        if (cobaltRes.ok) {
          const cData = await cobaltRes.json() as { url?: string };
          if (cData.url) audioUrl = cData.url;
        }
      }

      if (audioUrl) {
        ctx.info(`Successfully extracted SoundCloud track: ${oembed?.title || targetUrl}`);
        return createAudioMedia({
          url: rawUrl,
          extractorId: "soundcloud",
          audioUrl,
          title: oembed?.title,
          author: oembed?.author_name,
          thumbnail: oembed?.thumbnail_url,
        });
      }
    } catch (err) {
      ctx.debug(`SoundCloud extraction failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
