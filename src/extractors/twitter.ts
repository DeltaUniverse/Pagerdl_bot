import { Extractor, ExtractorContext, Media, MediaFormat, MediaItem } from "../core/types.ts";
import { createMedia, createVideoMedia, fetchJson } from "./base.ts";

export const twitterExtractor: Extractor = {
  id: "twitter",
  displayName: "Twitter / X",
  hosts: ["twitter.com", "x.com", "vxtwitter.com", "fixupx.com", "fxtwitter.com"],
  urlPatterns: [
    /https?:\/\/(?:www\.)?(?:(?:vx|fx|fixup)?twitter\.com|x\.com)\/(?:#!\/)?(\w+)\/status(?:es)?\/(\d+)/i,
    /https?:\/\/t\.co\/([a-zA-Z0-9]+)/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    const match = rawUrl.match(/status(?:es)?\/(\d+)/i);
    const tweetId = match ? match[1] : null;

    if (!tweetId) {
      return null;
    }

    // Use FxTwitter / VxTwitter public API for high-resolution media extraction
    try {
      ctx.debug(`Fetching Twitter/X status ${tweetId} metadata...`);
      const apiUrl = `https://api.fxtwitter.com/status/${tweetId}`;
      const data = await fetchJson<{
        code: number;
        message: string;
        tweet?: {
          id: string;
          url: string;
          text: string;
          author: {
            name: string;
            screen_name: string;
          };
          media?: {
            all?: Array<{
              type: "photo" | "video" | "gif";
              url: string;
              width?: number;
              height?: number;
              duration?: number;
              thumbnail_url?: string;
            }>;
            photos?: Array<{ url: string }>;
            videos?: Array<{
              url: string;
              thumbnail_url?: string;
              duration?: number;
              width?: number;
              height?: number;
            }>;
          };
          possibly_sensitive?: boolean;
        };
      }>(apiUrl);

      if (data && data.tweet) {
        const tweet = data.tweet;
        const author = `${tweet.author.name} (@${tweet.author.screen_name})`;
        const caption = tweet.text;
        const isNSFW = tweet.possibly_sensitive;

        const allMedia = tweet.media?.all || [];

        if (allMedia.length === 0) {
          // Check photos/videos fallback
          if (tweet.media?.photos && tweet.media.photos.length > 0) {
            const items: MediaItem[] = tweet.media.photos.map((p: { url: string }, i: number) => ({
              id: `photo_${i}`,
              formats: [{ type: "photo", url: p.url }],
            }));
            ctx.info(`Successfully extracted Twitter/X photo(s) via FxTwitter`);
            return createMedia({
              url: rawUrl,
              extractorId: "twitter",
              caption,
              author,
              items,
              isNSFW,
            });
          }
          if (tweet.media?.videos && tweet.media.videos.length > 0) {
            const v = tweet.media.videos[0];
            ctx.info(`Successfully extracted Twitter/X video via FxTwitter`);
            return createVideoMedia({
              url: rawUrl,
              extractorId: "twitter",
              videoUrl: v.url,
              caption,
              author,
              thumbnail: v.thumbnail_url,
              duration: v.duration,
              width: v.width,
              height: v.height,
              isNSFW,
            });
          }
          return null;
        }

        // Multiple media items (photos / videos combined)
        const items: MediaItem[] = allMedia.map((m: any, idx: number) => ({
          id: `media_${idx}`,
          formats: [
            {
              type: m.type === "photo" ? "photo" : "video",
              url: m.url,
              width: m.width,
              height: m.height,
              duration: m.duration,
            },
          ],
        }));

        ctx.info(`Successfully extracted Twitter/X media (${items.length} items) via FxTwitter`);
        return createMedia({
          url: rawUrl,
          extractorId: "twitter",
          caption,
          author,
          items,
          isNSFW,
        });
      }
    } catch (err) {
      ctx.debug(`FxTwitter API failed: ${err instanceof Error ? err.message : String(err)}, trying VxTwitter API...`);
    }

    // Backup: VxTwitter API
    try {
      const vxUrl = `https://api.vxtwitter.com/Twitter/status/${tweetId}`;
      const data = await fetchJson<{
        text: string;
        user_name: string;
        user_screen_name: string;
        media_extended?: Array<{
          type: "image" | "video" | "gif";
          url: string;
          thumbnail_url?: string;
          size?: { width: number; height: number };
        }>;
        mediaURLs?: string[];
      }>(vxUrl);

      if (data) {
        const author = `${data.user_name} (@${data.user_screen_name})`;
        const caption = data.text;

        if (data.media_extended && data.media_extended.length > 0) {
          const items: MediaItem[] = data.media_extended.map((m: any, idx: number) => ({
            id: `media_${idx}`,
            formats: [
              {
                type: m.type === "image" ? "photo" : "video",
                url: m.url,
                width: m.size?.width,
                height: m.size?.height,
              },
            ],
          }));

          ctx.info(`Successfully extracted Twitter/X media via VxTwitter`);
          return createMedia({
            url: rawUrl,
            extractorId: "twitter",
            caption,
            author,
            items,
          });
        }
      }
    } catch (err) {
      ctx.debug(`VxTwitter API also failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
