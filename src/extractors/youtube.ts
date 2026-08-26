import { Extractor, ExtractorContext, Media } from "../core/types.ts";
import { createVideoMedia, fetchJson } from "./base.ts";
import { UserFacingError } from "../core/errors.ts";
import { t } from "../localization/index.ts";
import { youtube as btchYoutube } from "btch-downloader";

export const youtubeExtractor: Extractor = {
  id: "youtube",
  displayName: "YouTube Shorts (Shorts only)",
  hosts: ["youtube.com", "youtu.be", "m.youtube.com"],
  urlPatterns: [
    /https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/i,
    /https?:\/\/(?:www\.|m\.)?youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/i,
    /https?:\/\/youtu\.be\/([a-zA-Z0-9_-]{11})/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    let videoId: string | null = null;
    const isExplicitShorts = /shorts\/([a-zA-Z0-9_-]{11})/i.test(rawUrl);

    const shortMatch = rawUrl.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/i);
    const watchMatch = rawUrl.match(/v=([a-zA-Z0-9_-]{11})/i);
    const shortsMatch = rawUrl.match(/shorts\/([a-zA-Z0-9_-]{11})/i);

    if (shortsMatch) videoId = shortsMatch[1];
    else if (shortMatch) videoId = shortMatch[1];
    else if (watchMatch) videoId = watchMatch[1];

    if (!videoId) return null;

    const shortsUrl = `https://www.youtube.com/shorts/${videoId}`;
    const lang = ctx.chatSettings?.language || "en";

    // 1. If not explicitly /shorts/, check if it is a Short or a standard YouTube video
    if (!isExplicitShorts) {
      try {
        // Test if YouTube redirects /shorts/ to /watch (meaning standard video) or keeps as shorts
        const checkRes = await fetch(shortsUrl, {
          method: "HEAD",
          redirect: "manual",
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          },
        });
        const loc = checkRes.headers.get("location") || "";
        if (loc.includes("/watch") || checkRes.status === 303 || checkRes.status === 302) {
          ctx.warn(`URL ${rawUrl} is a standard YouTube video (not Shorts).`);
          throw new UserFacingError(t(lang, "err_youtube_standard_unsupported"));
        }
      } catch (err) {
        if (err instanceof UserFacingError) throw err;
        // Continue to extraction attempts
      }
    }

    // Strategy 1: btch-downloader API (Fastest & most direct)
    try {
      ctx.debug(`Attempting btch-downloader for YouTube Short ${videoId}...`);
      const btchRes = await btchYoutube(shortsUrl);
      if (btchRes && btchRes.status && btchRes.mp4) {
        ctx.info(`Successfully extracted YouTube Short via btch-downloader: ${btchRes.title}`);
        return createVideoMedia({
          url: rawUrl,
          extractorId: "youtube",
          videoUrl: btchRes.mp4,
          caption: btchRes.title,
          author: btchRes.author ? `${btchRes.author}` : undefined,
          thumbnail: btchRes.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
            "Referer": "https://youtube.com/",
          },
        });
      }
    } catch (err) {
      ctx.debug(`btch-downloader failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Strategy 2: yt-dlp native extraction (Ultra reliable)
    // @ts-ignore: Deno global
    if (typeof Deno !== "undefined" && typeof Deno.Command === "function") {
      try {
        ctx.debug(`Attempting yt-dlp extraction for YouTube Short ${videoId}...`);
        // @ts-ignore: Deno global
        const cmd = new Deno.Command("python", {
          args: ["-m", "yt_dlp", "-j", "--no-playlist", "--no-warnings", shortsUrl],
          stdout: "piped",
          stderr: "piped",
        });
        const output = await cmd.output();
        if (output.success) {
          const jsonStr = new TextDecoder().decode(output.stdout);
          const data = JSON.parse(jsonStr);

          // Check if video duration is > 65s (standard video)
          if (data.duration && data.duration > 65) {
            throw new UserFacingError(t(lang, "err_youtube_standard_unsupported"));
          }

          let videoUrl = data.url;
          if (!videoUrl && data.formats && Array.isArray(data.formats)) {
            const muxed = data.formats.filter(
              (f: any) => f.vcodec !== "none" && f.acodec !== "none" && f.url
            );
            if (muxed.length > 0) {
              const quality = ctx.chatSettings?.defaultQuality || "best";
              let selected = muxed[muxed.length - 1]; // Default highest

              if (quality === "720p") {
                selected = muxed.find((f: any) => f.height <= 720) || selected;
              } else if (quality === "480p") {
                selected = muxed.find((f: any) => f.height <= 480) || muxed[0];
              } else if (quality === "360p") {
                selected = muxed.find((f: any) => f.height <= 360) || muxed[0];
              }

              videoUrl = selected.url;
            }
          }

          if (videoUrl) {
            ctx.info(`Successfully extracted YouTube Short via yt-dlp: ${data.title}`);
            return createVideoMedia({
              url: rawUrl,
              extractorId: "youtube",
              videoUrl,
              caption: data.title,
              author: data.uploader ? `${data.uploader}${data.uploader_id ? ` (@${data.uploader_id})` : ""}` : undefined,
              thumbnail: data.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              duration: data.duration,
            });
          }
        }
      } catch (err) {
        if (err instanceof UserFacingError) throw err;
        ctx.debug(`yt-dlp extraction failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // Strategy 3: Invidious Instances Fallback
    const invidiousInstances = [
      "https://invidious.nerdvpn.de",
      "https://inv.nadeko.net",
      "https://invidious.jing.rocks",
      "https://yewtu.be",
    ];

    for (const instance of invidiousInstances) {
      try {
        ctx.debug(`Trying Invidious instance ${instance} for YouTube video ${videoId}...`);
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
        }>(`${instance}/api/v1/videos/${videoId}`, { timeoutMs: 5000 });

        if (data && data.title && data.formatStreams && data.formatStreams.length > 0) {
          if (data.lengthSeconds && data.lengthSeconds > 65) {
            throw new UserFacingError(t(lang, "err_youtube_standard_unsupported"));
          }
          const stream = data.formatStreams[data.formatStreams.length - 1] || data.formatStreams[0];
          const thumbnail = data.videoThumbnails?.[0]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

          ctx.info(`Successfully extracted YouTube Short via Invidious instance ${instance}`);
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
        if (err instanceof UserFacingError) throw err;
        ctx.debug(`Instance ${instance} error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return null;
  },
};
