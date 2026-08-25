import { Extractor, ExtractorContext, Media, MediaFormat, MediaItem } from "../core/types.js";
import { createMedia, createVideoMedia, fetchJson, fetchLocation, request } from "./base.js";

export const tiktokExtractor: Extractor = {
  id: "tiktok",
  displayName: "TikTok",
  hosts: ["tiktok.com", "vxtiktok.com"],
  urlPatterns: [
    /https?:\/\/((?:vm|vt|www|m)\.)?(?:vx)?tiktok\.com\/(?:t\/)?([a-zA-Z0-9_-]+)/i,
    /https?:\/\/((www|m)\.)?(?:vx)?tiktok\.com\/((?:embed|@[\w.-]*)\/)?(v(?:ideo)?|p(?:hoto)?)\/(\d+)/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    // 1. Resolve short links
    let targetUrl = rawUrl;
    if (/vm\.tiktok\.com|vt\.tiktok\.com|\/t\//i.test(targetUrl)) {
      ctx.log("Resolving TikTok short URL...");
      targetUrl = await fetchLocation(targetUrl);
    }

    // 2. Extract item ID
    const match = targetUrl.match(/\/(video|photo|v|p)\/(\d+)/i);
    const videoId = match ? match[2] : null;

    // Try Method A: Free public TikWM API for high quality watermark-free video & slideshow
    try {
      ctx.log(`Fetching TikTok metadata via public API for ${targetUrl}...`);
      const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(targetUrl)}&count=12&cursor=0&web=1&hd=1`;
      const data = await fetchJson<{
        code: number;
        msg: string;
        data?: {
          id: string;
          title: string;
          cover: string;
          play: string;
          hdplay?: string;
          duration: number;
          images?: string[];
          author: {
            nickname: string;
            unique_id: string;
          };
        };
      }>(apiUrl);

      if (data && data.code === 0 && data.data) {
        const item = data.data;
        const author = `${item.author.nickname} (@${item.author.unique_id})`;

        // Check if image slideshow
        if (item.images && item.images.length > 0) {
          const mediaItems: MediaItem[] = item.images.map((imgUrl: string, idx: number) => ({
            id: `slide_${idx}`,
            formats: [
              {
                type: "photo",
                url: imgUrl,
              },
            ],
          }));

          return createMedia({
            url: targetUrl,
            extractorId: "tiktok",
            caption: item.title,
            author,
            thumbnail: item.cover,
            items: mediaItems,
          });
        }

        // Single Video
        const videoUrl = item.hdplay || item.play;
        return createVideoMedia({
          url: targetUrl,
          extractorId: "tiktok",
          videoUrl,
          caption: item.title,
          author,
          thumbnail: item.cover,
          duration: item.duration,
        });
      }
    } catch (err) {
      ctx.warn(`TikWM API failed: ${err instanceof Error ? err.message : String(err)}, trying HTML parse...`);
    }

    // Try Method B: Web HTML Hydration data
    try {
      const res = await request(targetUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });
      const html = await res.text();

      const jsonMatch = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application\/json">([\s\S]*?)<\/script>/);
      if (jsonMatch && jsonMatch[1]) {
        const parsed = JSON.parse(jsonMatch[1]);
        const defaultScope = parsed?.["__DEFAULT_SCOPE__"];
        const itemDetail = defaultScope?.["webapp.video-detail"]?.itemInfo?.itemStruct;

        if (itemDetail) {
          const caption = itemDetail.desc || "";
          const author = `${itemDetail.author?.nickname || ""} (@${itemDetail.author?.uniqueId || ""})`;
          const video = itemDetail.video;

          // Image slide
          if (itemDetail.imagePost?.images) {
            const mediaItems: MediaItem[] = itemDetail.imagePost.images.map((img: any, idx: number) => ({
              id: `slide_${idx}`,
              formats: [
                {
                  type: "photo",
                  url: img.imageURL?.urlList?.[0] || img.displayImage?.urlList?.[0],
                },
              ],
            }));
            return createMedia({
              url: targetUrl,
              extractorId: "tiktok",
              caption,
              author,
              items: mediaItems,
            });
          }

          if (video?.playAddr) {
            return createVideoMedia({
              url: targetUrl,
              extractorId: "tiktok",
              videoUrl: video.playAddr,
              caption,
              author,
              thumbnail: video.cover,
              width: video.width,
              height: video.height,
              duration: video.duration,
            });
          }
        }
      }
    } catch (err) {
      ctx.error(`TikTok fallback HTML extraction failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
