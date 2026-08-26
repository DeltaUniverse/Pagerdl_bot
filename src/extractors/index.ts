import { ChatSettings, Extractor, ExtractorContext, Media } from "../core/types.ts";
import { logger } from "../core/logger.ts";
import { tiktokExtractor } from "./tiktok.ts";
import { instagramExtractor } from "./instagram.ts";
import { twitterExtractor } from "./twitter.ts";
import { youtubeExtractor } from "./youtube.ts";
import { redditExtractor } from "./reddit.ts";
import { facebookExtractor } from "./facebook.ts";
import { pinterestExtractor } from "./pinterest.ts";
import { soundcloudExtractor } from "./soundcloud.ts";
import { threadsExtractor } from "./threads.ts";
import { ninegagExtractor } from "./ninegag.ts";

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

  const scopedLogger = logger.createScope(extractor.displayName);

  const ctx: ExtractorContext = {
    url,
    chatSettings,
    abortSignal,
    debug: (msg: string) => scopedLogger.debug(msg),
    info: (msg: string) => scopedLogger.info(msg),
    log: (msg: string) => scopedLogger.debug(msg),
    warn: (msg: string) => scopedLogger.warn(msg),
    error: (msg: string) => scopedLogger.error(msg),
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
