import { ExtractorContext, Media, MediaFormat, MediaItem } from "../core/types.ts";

export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";

export const MOBILE_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

export interface RequestOptions extends RequestInit {
  timeoutMs?: number;
}

/**
 * Perform a safe HTTP request with realistic browser headers and timeout.
 */
export async function request(
  url: string,
  options: RequestOptions = {}
): Promise<Response> {
  const { timeoutMs = 15000, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...rest,
      signal: controller.signal,
      headers: {
        "User-Agent": DEFAULT_USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "none",
        ...headers,
      },
    });
    return response;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch the redirected final location of a short URL (e.g. vm.tiktok.com, youtu.be, pin.it).
 */
export async function fetchLocation(
  url: string,
  options: RequestOptions = {}
): Promise<string> {
  const { timeoutMs = 10000, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...rest,
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": DEFAULT_USER_AGENT,
      },
    });
    return res.url || url;
  } catch {
    // If HEAD fails, try GET with manual redirect tracking
    try {
      const resGet = await fetch(url, {
        ...rest,
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
        },
      });
      return resGet.url || url;
    } catch {
      return url;
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch and parse JSON safely.
 */
export async function fetchJson<T = any>(
  url: string,
  options: RequestOptions = {}
): Promise<T> {
  const res = await request(url, options);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  }
  return (await res.json()) as T;
}

/**
 * Helper to build a standard Media object.
 */
export function createMedia(params: {
  url: string;
  extractorId: string;
  title?: string;
  caption?: string;
  author?: string;
  thumbnail?: string;
  items?: MediaItem[];
  isNSFW?: boolean;
}): Media {
  return {
    url: params.url,
    extractorId: params.extractorId,
    title: params.title,
    caption: params.caption,
    author: params.author,
    thumbnail: params.thumbnail,
    items: params.items ?? [],
    isNSFW: params.isNSFW,
  };
}

/**
 * Helper to create a single-item video Media object.
 */
export function createVideoMedia(params: {
  url: string;
  extractorId: string;
  videoUrl: string;
  caption?: string;
  author?: string;
  thumbnail?: string;
  width?: number;
  height?: number;
  duration?: number;
  headers?: Record<string, string>;
  isNSFW?: boolean;
}): Media {
  return createMedia({
    url: params.url,
    extractorId: params.extractorId,
    caption: params.caption,
    author: params.author,
    thumbnail: params.thumbnail,
    isNSFW: params.isNSFW,
    items: [
      {
        formats: [
          {
            type: "video",
            url: params.videoUrl,
            width: params.width,
            height: params.height,
            duration: params.duration,
            headers: params.headers,
          },
        ],
      },
    ],
  });
}

/**
 * Helper to create a single-item audio Media object.
 */
export function createAudioMedia(params: {
  url: string;
  extractorId: string;
  audioUrl: string;
  title?: string;
  author?: string;
  duration?: number;
  thumbnail?: string;
  headers?: Record<string, string>;
}): Media {
  return createMedia({
    url: params.url,
    extractorId: params.extractorId,
    title: params.title,
    author: params.author,
    thumbnail: params.thumbnail,
    items: [
      {
        formats: [
          {
            type: "audio",
            url: params.audioUrl,
            duration: params.duration,
            headers: params.headers,
          },
        ],
      },
    ],
  });
}

/**
 * Format bytes to readable size string.
 */
export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}
