import { Extractor, ExtractorContext, Media, MediaItem } from "../core/types.ts";
import { createMedia, createVideoMedia, fetchJson, fetchLocation } from "./base.ts";

export const redditExtractor: Extractor = {
  id: "reddit",
  displayName: "Reddit",
  hosts: ["reddit.com", "redd.it", "v.redd.it"],
  urlPatterns: [
    /https?:\/\/(?:www\.|old\.|v\.)?reddit\.com\/r\/[\w-]+\/comments\/([a-zA-Z0-9]+)/i,
    /https?:\/\/redd\.it\/([a-zA-Z0-9]+)/i,
    /https?:\/\/v\.redd\.it\/([a-zA-Z0-9]+)/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    let targetUrl = rawUrl;
    if (/redd\.it|v\.redd\.it/i.test(targetUrl)) {
      targetUrl = await fetchLocation(targetUrl);
    }

    // Clean URL and append .json
    const cleanUrl = targetUrl.split("?")[0].replace(/\/$/, "");
    const jsonUrl = `${cleanUrl}.json`;

    try {
      ctx.debug(`Fetching Reddit metadata from ${jsonUrl}...`);
      const data = await fetchJson<any[]>(jsonUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });

      if (!Array.isArray(data) || data.length === 0) return null;

      const post = data[0]?.data?.children?.[0]?.data;
      if (!post) return null;

      const title = post.title || "";
      const author = `u/${post.author} in r/${post.subreddit}`;
      const isNSFW = post.over_18 === true;

      // 1. Check if Reddit native video
      if (post.is_video && post.media?.reddit_video) {
        const video = post.media.reddit_video;
        const videoUrl = video.fallback_url;
        ctx.info(`Successfully extracted Reddit video: ${title}`);
        return createVideoMedia({
          url: rawUrl,
          extractorId: "reddit",
          videoUrl,
          caption: title,
          author,
          thumbnail: post.thumbnail && post.thumbnail.startsWith("http") ? post.thumbnail : undefined,
          width: video.width,
          height: video.height,
          duration: video.duration,
          isNSFW,
        });
      }

      // 2. Check if Crosspost containing video
      if (post.crosspost_parent_list && post.crosspost_parent_list.length > 0) {
        const cross = post.crosspost_parent_list[0];
        if (cross.is_video && cross.media?.reddit_video) {
          const video = cross.media.reddit_video;
          ctx.info(`Successfully extracted Reddit crosspost video: ${title}`);
          return createVideoMedia({
            url: rawUrl,
            extractorId: "reddit",
            videoUrl: video.fallback_url,
            caption: title,
            author,
            duration: video.duration,
            isNSFW,
          });
        }
      }

      // 3. Check if Reddit Gallery (multiple images)
      if (post.is_gallery && post.media_metadata && post.gallery_data?.items) {
        const items: MediaItem[] = [];
        for (const item of post.gallery_data.items) {
          const mediaMeta = post.media_metadata[item.media_id];
          if (mediaMeta && mediaMeta.s) {
            const imgUrl = (mediaMeta.s.u || mediaMeta.s.gif || "").replace(/&amp;/g, "&");
            if (imgUrl) {
              items.push({
                id: item.media_id,
                formats: [{ type: "photo", url: imgUrl }],
              });
            }
          }
        }
        if (items.length > 0) {
          ctx.info(`Successfully extracted Reddit gallery (${items.length} photos): ${title}`);
          return createMedia({
            url: rawUrl,
            extractorId: "reddit",
            caption: title,
            author,
            items,
            isNSFW,
          });
        }
      }

      // 4. Check if single image/gif
      if (post.url_overridden_by_dest && /\.(jpe?g|png|gif|webp)$/i.test(post.url_overridden_by_dest)) {
        ctx.info(`Successfully extracted Reddit image: ${title}`);
        return createMedia({
          url: rawUrl,
          extractorId: "reddit",
          caption: title,
          author,
          isNSFW,
          items: [
            {
              formats: [
                {
                  type: "photo",
                  url: post.url_overridden_by_dest,
                },
              ],
            },
          ],
        });
      }
    } catch (err) {
      ctx.debug(`Reddit extractor failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    return null;
  },
};
