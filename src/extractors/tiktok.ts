import { Extractor, ExtractorContext, Media, MediaItem } from "../core/types.ts";
import { createMedia, createVideoMedia, fetchJson, fetchLocation, request, DEFAULT_USER_AGENT } from "./base.ts";

function ensureAbsoluteUrl(url?: string, base = "https://www.tikwm.com"): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
  if (trimmed.startsWith("/")) return `${base}${trimmed}`;
  return `${base}/${trimmed}`;
}

export const tiktokExtractor: Extractor = {
  id: "tiktok",
  displayName: "TikTok",
  hosts: ["tiktok.com", "vxtiktok.com"],
  urlPatterns: [
    /https?:\/\/((?:vm|vt|www|m)\.)?(?:vx)?tiktok\.com\/(?:t\/)?([a-zA-Z0-9_-]+)/i,
    /https?:\/\/((www|m)\.)?(?:vx)?tiktok\.com\/((?:embed|@[\w.-]*)\/)?(v(?:ideo)?|p(?:hoto)?)\/(\d+)/i,
    /https?:\/\/((www|m)\.)?(?:vx)?tiktok\.com\/@([a-zA-Z0-9_.-]+)\/?(?:[?#].*)?$/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    // 1. Resolve short links
    let targetUrl = rawUrl;
    if (/vm\.tiktok\.com|vt\.tiktok\.com|\/t\//i.test(targetUrl)) {
      ctx.debug("Resolving TikTok short URL...");
      targetUrl = await fetchLocation(targetUrl);
    }

    // 2. Check if this is a TikTok Profile URL
    const profileMatch = targetUrl.match(/tiktok\.com\/@([a-zA-Z0-9_.-]+)\/?(?:[?#].*)?$/i);
    const isPost = /\/(?:video|photo|v|p)\/\d+/i.test(targetUrl);
    if (profileMatch && !isPost) {
      const username = profileMatch[1];
      ctx.debug(`Extracting profile picture for user @${username}...`);

      try {
        const res = await fetch(`https://www.tiktok.com/@${username}`, {
          headers: {
            "User-Agent": "TelegramBot (like TwitterBot)",
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          },
        });
        const html = await res.text();
        const ogImg = html.match(/<meta property="og:image" content="([^"]*)"/i)?.[1];
        const ogTitle = html.match(/<meta property="og:title" content="([^"]*)"/i)?.[1];
        const ogDesc = html.match(/<meta property="og:description" content="([^"]*)"/i)?.[1];

        if (ogImg) {
          const cleanImgUrl = ogImg.replace(/&amp;/g, "&");
          const name = (ogTitle || username).replace(/ on TikTok$/i, "").trim();
          let statsFormatted = "";
          if (ogDesc) {
            // E.g. "@username 159.2m Followers, 1439 Following, 12315.3m Likes"
            statsFormatted = `\n\n📊 <i>${ogDesc.replace(new RegExp(`^@${username}\\s*`, "i"), "").replace(/ - Watch awesome short videos.*$/i, "").trim()}</i>`;
          }

          const caption = `👤 <b>${name}</b> (<code>@${username}</code>)${statsFormatted}\n\n🔗 <a href="https://www.tiktok.com/@${username}">TikTok Profile</a>`;

          ctx.info(`Successfully extracted profile picture for @${username}`);
          return createMedia({
            url: targetUrl,
            extractorId: "tiktok",
            caption,
            author: `@${username}`,
            thumbnail: cleanImgUrl,
            items: [
              {
                formats: [
                  {
                    type: "photo",
                    url: cleanImgUrl,
                  },
                ],
              },
            ],
          });
        }
      } catch (err) {
        ctx.debug(`Profile extraction error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const standardHeaders = {
      "User-Agent": DEFAULT_USER_AGENT,
      "Referer": "https://www.tikwm.com/",
    };

    // Try Method A: Free public TikWM API for high quality watermark-free video & slideshow
    try {
      ctx.debug(`Fetching TikTok metadata via TikWM API for ${targetUrl}...`);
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
        const thumbnail = ensureAbsoluteUrl(item.cover);

        // Check if image slideshow
        if (item.images && item.images.length > 0) {
          const mediaItems: MediaItem[] = item.images.map((imgUrl: string, idx: number) => ({
            id: `slide_${idx}`,
            formats: [
              {
                type: "photo",
                url: ensureAbsoluteUrl(imgUrl) || imgUrl,
                headers: standardHeaders,
              },
            ],
          }));

          ctx.info(`Successfully extracted TikTok slideshow (${mediaItems.length} photos) via TikWM`);
          return createMedia({
            url: targetUrl,
            extractorId: "tiktok",
            caption: item.title,
            author,
            thumbnail,
            items: mediaItems,
          });
        }

        // Single Video
        const preferHd = ctx.chatSettings?.defaultQuality !== "480p" && ctx.chatSettings?.defaultQuality !== "360p";
        const rawVideoUrl = preferHd ? (item.hdplay || item.play) : (item.play || item.hdplay);
        const videoUrl = ensureAbsoluteUrl(rawVideoUrl);

        if (videoUrl) {
          ctx.info(`Successfully extracted TikTok video via TikWM`);
          return createVideoMedia({
            url: targetUrl,
            extractorId: "tiktok",
            videoUrl,
            caption: item.title,
            author,
            thumbnail,
            duration: item.duration,
            headers: standardHeaders,
          });
        }
      }
    } catch (err) {
      ctx.debug(`TikWM API failed: ${err instanceof Error ? err.message : String(err)}, trying HTML parse...`);
    }

    // Try Method B: Web HTML Hydration data
    try {
      const res = await request(targetUrl, {
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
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
            ctx.info(`Successfully extracted TikTok slideshow (${mediaItems.length} photos) via HTML hydration`);
            return createMedia({
              url: targetUrl,
              extractorId: "tiktok",
              caption,
              author,
              items: mediaItems,
            });
          }

          if (video?.playAddr) {
            ctx.info(`Successfully extracted TikTok video via HTML hydration`);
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
      ctx.debug(`TikTok fallback HTML extraction failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
