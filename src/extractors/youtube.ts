import { Extractor, ExtractorContext, Media, MediaItem } from "../core/types.ts";
import { createMedia, createVideoMedia, fetchJson, fetchLocation } from "./base.ts";

export const youtubeExtractor: Extractor = {
  id: "youtube",
  displayName: "YouTube / Shorts",
  hosts: ["youtube.com", "youtu.be", "m.youtube.com"],
  urlPatterns: [
    /https?:\/\/(?:www\.|m\.)?youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/i,
    /https?:\/\/youtu\.be\/([a-zA-Z0-9_-]{11})/i,
    /https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    let videoId: string | null = null;

    const shortMatch = rawUrl.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/i);
    const watchMatch = rawUrl.match(/v=([a-zA-Z0-9_-]{11})/i);
    const shortsMatch = rawUrl.match(/shorts\/([a-zA-Z0-9_-]{11})/i);

    if (shortMatch) videoId = shortMatch[1];
    else if (watchMatch) videoId = watchMatch[1];
    else if (shortsMatch) videoId = shortsMatch[1];

    if (!videoId) return null;

    // Method A: Invidious Public API instances
    const invidiousInstances = [
      "https://inv.tux.pizza",
      "https://invidious.nerdvpn.de",
      "https://invidious.private.coffee",
      "https://yewtu.be",
    ];

    for (const instance of invidiousInstances) {
      try {
        ctx.log(`Trying Invidious instance ${instance} for YouTube video ${videoId}...`);
        const data = await fetchJson<{
          title?: string;
          author?: string;
          lengthSeconds?: number;
          videoThumbnails?: Array<{ url: string }>;
          formatStreams?: Array<{
            url: string;
            qualityLabel?: string;
            resolution?: string;
            container?: string;
            size?: string;
          }>;
          adaptiveFormats?: Array<{
            url: string;
            type?: string;
            container?: string;
          }>;
        }>(`${instance}/api/v1/videos/${videoId}`, { timeoutMs: 7000 });

        if (data && data.title && data.formatStreams && data.formatStreams.length > 0) {
          // Pick best combined stream (e.g. 720p or 360p)
          const stream = data.formatStreams[data.formatStreams.length - 1] || data.formatStreams[0];
          const thumbnail = data.videoThumbnails?.[0]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

          return createVideoMedia({
            url: rawUrl,
            extractorId: "youtube",
            videoUrl: stream.url,
            caption: data.title,
            author: data.author,
            thumbnail,
            duration: data.lengthSeconds,
          });
        }
      } catch (err) {
        ctx.warn(`Instance ${instance} error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // Method B: Cobalt API proxy
    try {
      ctx.log("Attempting Cobalt API for YouTube stream...");
      const res = await fetch("https://co.wuk.sh/api/json", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url: `https://www.youtube.com/watch?v=${videoId}`,
          vQuality: "720",
        }),
      });

      if (res.ok) {
        const cobaltData = (await res.json()) as { url?: string; status?: string; text?: string };
        if (cobaltData && cobaltData.url) {
          return createVideoMedia({
            url: rawUrl,
            extractorId: "youtube",
            videoUrl: cobaltData.url,
            thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          });
        }
      }
    } catch (err) {
      ctx.error(`Cobalt YouTube extraction failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
