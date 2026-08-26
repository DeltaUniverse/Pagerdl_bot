import { Extractor, ExtractorContext, Media } from "../core/types.ts";
import { createMedia, createVideoMedia, fetchJson, fetchLocation } from "./base.ts";
import { pinterest as btchPinterest } from "btch-downloader";

export const pinterestExtractor: Extractor = {
  id: "pinterest",
  displayName: "Pinterest",
  hosts: ["pinterest.com", "pin.it"],
  urlPatterns: [
    /https?:\/\/(?:www\.|[a-z]{2}\.)?pinterest\.(?:com|co\.[a-z]{2}|[a-z]{2})\/pin\/(\d+)/i,
    /https?:\/\/pin\.it\/([a-zA-Z0-9_-]+)/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    let targetUrl = rawUrl;
    if (/pin\.it/i.test(targetUrl)) {
      ctx.log("Resolving pin.it short URL...");
      targetUrl = await fetchLocation(targetUrl);
    }

    // Extract pin ID if present
    const pinIdMatch = targetUrl.match(/\/pin\/(\d+)/i) || rawUrl.match(/\/pin\/(\d+)/i);
    const pinId = pinIdMatch ? pinIdMatch[1] : null;

    // Strategy 1: btch-downloader API
    try {
      ctx.log(`Attempting btch-downloader for Pinterest URL ${targetUrl}...`);
      const btchRes: any = await btchPinterest(targetUrl);
      if (btchRes && btchRes.status && btchRes.result) {
        const item: any = btchRes.result.result || btchRes.result;
        const title = item.title || item.description || undefined;
        const author = item.user?.full_name || item.user?.username ? `${item.user.full_name || item.user.username}${item.user.username ? ` (@${item.user.username})` : ""}` : undefined;
        
        // Check if video
        if (item.video_url || item.videos) {
          const videoList = item.videos?.video_list || {};
          const firstFormat: any = Object.values(videoList)[0];
          const videoUrl = item.video_url || item.videos?.video_list?.V_720P?.url || firstFormat?.url;
          if (videoUrl) {
            ctx.log(`Successfully extracted Pinterest video via btch-downloader: ${title || item.id}`);
            return createVideoMedia({
              url: rawUrl,
              extractorId: "pinterest",
              videoUrl,
              caption: title,
              author,
              thumbnail: item.image,
            });
          }
        }

        // Image
        const imageUrl = item.images?.orig?.url || item.image;
        if (imageUrl) {
          ctx.log(`Successfully extracted Pinterest image via btch-downloader: ${title || item.id}`);
          return createMedia({
            url: rawUrl,
            extractorId: "pinterest",
            caption: title,
            author,
            thumbnail: imageUrl,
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
      }
    } catch (err) {
      ctx.warn(`btch Pinterest extraction failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Strategy 2: Direct Pinterest PinResource API
    if (pinId) {
      try {
        ctx.log(`Attempting Pinterest PinResource API for pin ${pinId}...`);
        const endpoint = "https://www.pinterest.com/resource/PinResource/get/";
        const params = new URLSearchParams({
          source_url: `/pin/${pinId}/`,
          data: JSON.stringify({ options: { id: pinId, field_set_key: "detailed" }, context: {} }),
        });

        const res = await fetch(`${endpoint}?${params.toString()}`, {
          headers: {
            "X-Pinterest-PWS-Handler": "www/[username]/pin.js",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
            "Accept": "application/json, text/javascript, */*; q=0.01",
          },
        });

        if (res.ok) {
          const json = await res.json();
          const data = json.resource_response?.data;
          if (data) {
            const title = data.title || data.grid_title || data.description || undefined;
            const author = data.pinner?.full_name ? `${data.pinner.full_name} (@${data.pinner.username})` : data.pinner?.username;

            // Check if Video
            if (data.videos?.video_list) {
              const videoList = data.videos.video_list;
              const bestFormat = videoList.V_720P || videoList.V_EXP7 || videoList.V_480P || Object.values(videoList)[0];
              if (bestFormat?.url) {
                return createVideoMedia({
                  url: rawUrl,
                  extractorId: "pinterest",
                  videoUrl: bestFormat.url,
                  caption: title,
                  author,
                  thumbnail: bestFormat.thumbnail || data.images?.orig?.url,
                  width: bestFormat.width,
                  height: bestFormat.height,
                  duration: bestFormat.duration,
                });
              }
            }

            // Image
            const imageUrl = data.images?.orig?.url || data.images?.["736x"]?.url;
            if (imageUrl) {
              return createMedia({
                url: rawUrl,
                extractorId: "pinterest",
                caption: title,
                author,
                thumbnail: imageUrl,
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
          }
        }
      } catch (err) {
        ctx.warn(`Pinterest PinResource API failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // Strategy 3: HTML Scraper Fallback
    try {
      ctx.log(`Fetching Pinterest HTML fallback for ${targetUrl}...`);
      const res = await fetch(targetUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
        },
      });
      const html = await res.text();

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
      ctx.error(`Pinterest HTML fallback failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
