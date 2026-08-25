import { ChatSettings, Extractor, ExtractorContext, Media } from "../core/types.js";
import { tiktokExtractor } from "./tiktok.js";
import { instagramExtractor } from "./instagram.js";
import { twitterExtractor } from "./twitter.js";
import { youtubeExtractor } from "./youtube.js";
import { redditExtractor } from "./reddit.js";
import { facebookExtractor } from "./facebook.js";
import { pinterestExtractor } from "./pinterest.js";
import { soundcloudExtractor } from "./soundcloud.js";
import { threadsExtractor } from "./threads.js";
import { ninegagExtractor } from "./ninegag.js";

export const extractors: Extractor[] = [
  tiktokExtractor,
  instagramExtractor,
  twitterExtractor,
  youtubeExtractor,
  redditExtractor,
  facebookExtractor,
  pinterestExtractor,
  soundcloudExtractor,
  threadsExtractor,
  ninegagExtractor,
];

/**
 * Find matching extractor by URL.
 */
export function findExtractor(url: string): Extractor | null {
  for (const extractor of extractors) {
    for (const pattern of extractor.urlPatterns) {
      if (pattern.test(url)) {
        return extractor;
      }
    }
  }
  return null;
}

/**
 * Execute extraction with context, logging, and error handling.
 */
export async function extractMedia(
  url: string,
  chatSettings: ChatSettings,
  abortSignal?: AbortSignal
): Promise<{ extractor: Extractor; media: Media } | null> {
  const extractor = findExtractor(url);
  if (!extractor) return null;

  // Check if disabled in chat settings
  if (chatSettings.disabledExtractors?.includes(extractor.id)) {
    return null;
  }

  const ctx: ExtractorContext = {
    url,
    chatSettings,
    abortSignal,
    log: (msg: string) => console.log(`[${extractor.displayName}] ${msg}`),
    warn: (msg: string) => console.warn(`[${extractor.displayName}] ⚠️ ${msg}`),
    error: (msg: string) => console.error(`[${extractor.displayName}] ❌ ${msg}`),
  };

  const media = await extractor.extract(url, ctx);
  if (!media) return null;

  return { extractor, media };
}

/**
 * Get all available extractor metadata.
 */
export function getAllExtractors(): Extractor[] {
  return extractors;
}
