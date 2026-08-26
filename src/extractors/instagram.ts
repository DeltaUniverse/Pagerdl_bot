import crypto from "node:crypto";
import { Extractor, ExtractorContext, Media, MediaFormat, MediaItem } from "../core/types.ts";
import { createMedia } from "./base.ts";

// ==============================================================================
// Constants & Configuration
// ==============================================================================
const EMBED_PATTERN = /new ServerJS\(\)\);s\.handle\((\{.*?\})\);requireLazy/s;
const CONTEXT_JSON_PATTERN = /"contextJSON"\s*:\s*("(?:\\.|[^"\\])*")/;

const GRAPHQL_ENDPOINT = "https://www.instagram.com/graphql/query/";
const POLARIS_ACTION = "PolarisPostActionLoadPostQueryQuery";
const DOC_ID = "8845758582119845";
const APP_ID = "936619743392459";
const BLOKS_VERSION_ID = "6309c8d03d8a3f47a1658ba38b304a3f837142ef5f637ebf1f8f52d4b802951e";
const ASBD_ID = "129477";
const ROLLOUT_HASH = "1019933358";

// ==============================================================================
// Helper utilities
// ==============================================================================
export function parseInstagramShortcode(input: string): string | null {
  if (!input) return null;
  const match = input.match(/\/(?:p|reel|reels|tv)\/([a-zA-Z0-9_-]+)/i);
  return match ? match[1] : null;
}

function randomBase64(bytesLen: number): string {
  return crypto.randomBytes(bytesLen).toString("base64");
}

function randomAlphaString(len: number): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let res = "";
  for (let i = 0; i < len; i++) {
    res += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return res;
}

function findContextJSON(obj: unknown): string | null {
  if (!obj || typeof obj !== "object") return null;

  if (typeof (obj as Record<string, unknown>).contextJSON === "string") {
    return (obj as Record<string, unknown>).contextJSON as string;
  }

  if (Array.isArray(obj)) {
    for (const item of obj) {
      const found = findContextJSON(item);
      if (found) return found;
    }
  } else {
    for (const key of Object.keys(obj)) {
      const found = findContextJSON((obj as Record<string, unknown>)[key]);
      if (found) return found;
    }
  }

  return null;
}

// ==============================================================================
// Strategy 1: Instagram Embed GQL Extraction (Highly Reliable for Reels & Posts)
// ==============================================================================
async function fetchEmbedGQL(shortcode: string): Promise<any | null> {
  const url = `https://www.instagram.com/p/${shortcode}/embed/captioned/`;

  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "none",
      "Sec-Fetch-User": "?1",
      "Upgrade-Insecure-Requests": "1",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`Instagram Embed HTTP error: ${response.status}`);
  }

  const html = await response.text();
  return parseEmbedGQL(html);
}

function parseEmbedGQL(html: string): any | null {
  // Method 1: ServerJS pattern match
  const serverJsMatch = html.match(EMBED_PATTERN);
  if (serverJsMatch && serverJsMatch[1]) {
    try {
      const data = JSON.parse(serverJsMatch[1]);
      const ctxString = findContextJSON(data);
      if (ctxString) {
        const parsedCtx = JSON.parse(ctxString);
        if (parsedCtx.gql_data?.shortcode_media) {
          return parsedCtx.gql_data.shortcode_media;
        }
      }
    } catch {
      // Continue
    }
  }

  // Method 2: Direct contextJSON string match
  const ctxMatch = html.match(CONTEXT_JSON_PATTERN);
  if (ctxMatch && ctxMatch[1]) {
    try {
      const unescaped = JSON.parse(ctxMatch[1]);
      const parsedCtx = JSON.parse(unescaped);
      if (parsedCtx.gql_data?.shortcode_media) {
        return parsedCtx.gql_data.shortcode_media;
      }
    } catch {
      // Continue
    }
  }

  // Method 3: window.__additionalDataLoaded
  const additionalDataMatch = html.match(
    /window\.__additionalDataLoaded\s*\(\s*['"][^'"]+['"]\s*,\s*(\{.+?\})\s*\);/s
  );
  if (additionalDataMatch && additionalDataMatch[1]) {
    try {
      const data = JSON.parse(additionalDataMatch[1]);
      if (data.graphql?.shortcode_media) {
        return data.graphql.shortcode_media;
      }
      if (data.items?.[0]) {
        return data.items[0];
      }
    } catch {
      // Continue
    }
  }

  return null;
}

// ==============================================================================
// Strategy 2: Direct Instagram GraphQL Request
// ==============================================================================
function buildGQLData(shortcode: string) {
  const session = "::" + randomAlphaString(6);
  const sessionData = randomBase64(8);
  const csrfToken = randomBase64(32);
  const deviceID = randomBase64(24);
  const machineID = randomBase64(24);
  const dynamicFlags = randomBase64(154);
  const clientSessionRnd = randomBase64(154);
  const jazoest = String(Math.floor(Math.random() * 10000) + 1);
  const timestamp = String(Math.floor(Date.now() / 1000));

  const cookies = [
    `csrftoken=${csrfToken}`,
    `ig_did=${deviceID}`,
    `wd=1280x720`,
    `dpr=2`,
    `mid=${machineID}`,
    `ig_nrcb=1`,
  ].join("; ");

  const headers: Record<string, string> = {
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "Accept-Language": "en-GB,en;q=0.9",
    "Cache-Control": "max-age=0",
    Dnt: "1",
    Priority: "u=0, i",
    "Sec-Ch-Ua": '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"macOS"',
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin",
    "Upgrade-Insecure-Requests": "1",
    "x-ig-app-id": APP_ID,
    "X-FB-LSD": sessionData,
    "X-CSRFToken": csrfToken,
    "X-Bloks-Version-Id": BLOKS_VERSION_ID,
    "x-asbd-id": ASBD_ID,
    cookie: cookies,
    "Content-Type": "application/x-www-form-urlencoded",
    "X-FB-Friendly-Name": POLARIS_ACTION,
    Origin: "https://www.instagram.com",
    Referer: `https://www.instagram.com/p/${shortcode}/`,
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  };

  const variables = {
    shortcode: shortcode,
    fetch_tagged_user_count: null,
    hoisted_comment_id: null,
    hoisted_reply_id: null,
  };

  const bodyParams = new URLSearchParams({
    fb_api_caller_class: "RelayModern",
    fb_api_req_friendly_name: POLARIS_ACTION,
    variables: JSON.stringify(variables),
    server_timestamps: "true",
    doc_id: DOC_ID,
    __d: "www",
    __a: "1",
    __s: session,
    __hs: "20126.HYP:instagram_web_pkg.2.1...0",
    __req: "b",
    __ccg: "EXCELLENT",
    __rev: ROLLOUT_HASH,
    __hsi: "7436540909012459023",
    __dyn: dynamicFlags,
    __csr: clientSessionRnd,
    __user: "0",
    __comet_req: "7",
    libav: "0",
    dpr: "2",
    lsd: sessionData,
    jazoest: jazoest,
    __spin_r: ROLLOUT_HASH,
    __spin_b: "trunk",
    __spin_t: timestamp,
  });

  return { headers, body: bodyParams.toString() };
}

async function fetchGQLDirect(shortcode: string): Promise<any | null> {
  const { headers, body } = buildGQLData(shortcode);

  const response = await fetch(GRAPHQL_ENDPOINT, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`Instagram GraphQL HTTP error: ${response.status}`);
  }

  const result: any = await response.json();
  const media = result.data?.shortcode_media || result.data?.xdt_shortcode_media;
  if (!media) {
    throw new Error("GraphQL response did not contain shortcode_media data");
  }
  return media;
}

// ==============================================================================
// Media Node Transformer
// ==============================================================================
function convertNodeToMedia(node: any, rawUrl: string): Media | null {
  const shortcode = node.shortcode || node.id || "instagram";
  const caption = node.edge_media_to_caption?.edges?.[0]?.node?.text || undefined;
  const author = node.owner?.username ? `@${node.owner.username}` : undefined;
  const thumbnail = node.display_url || node.display_resources?.[0]?.src;

  const items: MediaItem[] = [];

  // Carousel sidecar
  const sidecarEdges = node.edge_sidecar_to_children?.edges;
  if (sidecarEdges && sidecarEdges.length > 0) {
    for (let i = 0; i < sidecarEdges.length; i++) {
      const child = sidecarEdges[i].node;
      const isVid = child.is_video || !!child.video_url;
      if (isVid && child.video_url) {
        items.push({
          id: `child_${i}`,
          formats: [
            {
              type: "video",
              url: child.video_url,
              width: child.dimensions?.width,
              height: child.dimensions?.height,
            },
          ],
        });
      } else if (child.display_url) {
        items.push({
          id: `child_${i}`,
          formats: [
            {
              type: "photo",
              url: child.display_url,
              width: child.dimensions?.width,
              height: child.dimensions?.height,
            },
          ],
        });
      }
    }
  } else {
    // Single item
    const isVid = node.is_video || !!node.video_url;
    if (isVid && node.video_url) {
      items.push({
        id: shortcode,
        formats: [
          {
            type: "video",
            url: node.video_url,
            width: node.dimensions?.width,
            height: node.dimensions?.height,
            duration: node.video_duration,
          },
        ],
      });
    } else if (node.display_url) {
      items.push({
        id: shortcode,
        formats: [
          {
            type: "photo",
            url: node.display_url,
            width: node.dimensions?.width,
            height: node.dimensions?.height,
          },
        ],
      });
    }
  }

  if (items.length === 0) return null;

  return createMedia({
    url: rawUrl,
    extractorId: "instagram",
    caption,
    author,
    thumbnail,
    items,
  });
}

// ==============================================================================
// Main Extractor Object
// ==============================================================================
export const instagramExtractor: Extractor = {
  id: "instagram",
  displayName: "Instagram",
  hosts: ["instagram.com", "ddinstagram.com", "instagr.am"],
  urlPatterns: [
    /https?:\/\/(?:www\.)?(?:dd)?instagram\.com\/(?:p|reel|reels|tv|stories)\/([a-zA-Z0-9_-]+)/i,
    /https?:\/\/(?:www\.)?(?:dd)?instagram\.com\/share\/(?:p|reel|reels)\/([a-zA-Z0-9_-]+)/i,
    /https?:\/\/(?:www\.)?(?:dd)?instagram\.com\/([a-zA-Z0-9_.-]+)\/?(?:[?#].*)?$/i,
  ],
  async extract(rawUrl: string, ctx: ExtractorContext): Promise<Media | null> {
    // 1. Check if this is an Instagram Profile URL
    const profileMatch = rawUrl.match(/instagram\.com\/([a-zA-Z0-9_.-]+)\/?(?:[?#].*)?$/i);
    if (profileMatch) {
      const username = profileMatch[1];
      const reserved = ["p", "reel", "reels", "tv", "stories", "share", "explore", "accounts", "developer", "about", "legal", "api"];
      if (!reserved.includes(username.toLowerCase())) {
        ctx.log(`[Instagram] Extracting profile picture for user @${username}...`);

        // Try Method A: web_profile_info API
        try {
          const res = await fetch(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${username}`, {
            headers: {
              "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15",
              "x-ig-app-id": APP_ID,
              Accept: "*/*",
              "Sec-Fetch-Site": "same-origin",
            },
          });
          if (res.ok) {
            const data = await res.json();
            const user = data.data?.user;
            if (user) {
              const picUrl = user.profile_pic_url_hd || user.profile_pic_url;
              if (picUrl) {
                const verified = user.is_verified ? " ✅" : "";
                const followers = user.edge_followed_by?.count?.toLocaleString() ?? "0";
                const following = user.edge_follow?.count?.toLocaleString() ?? "0";
                const posts = user.edge_owner_to_timeline_media?.count?.toLocaleString() ?? "0";
                const bio = user.biography ? `\n\n📝 <i>${user.biography}</i>` : "";
                const caption = `👤 <b>${user.full_name || username}</b>${verified} (<code>@${username}</code>)\n👥 <b>Followers:</b> ${followers} | <b>Following:</b> ${following}\n📸 <b>Posts:</b> ${posts}${bio}\n\n🔗 <a href="https://www.instagram.com/${username}/">Instagram Profile</a>`;

                ctx.log(`[Instagram] Successfully extracted HD profile picture for @${username}!`);
                return createMedia({
                  url: rawUrl,
                  extractorId: "instagram",
                  caption,
                  author: `@${username}`,
                  thumbnail: picUrl,
                  items: [
                    {
                      formats: [
                        {
                          type: "photo",
                          url: picUrl,
                        },
                      ],
                    },
                  ],
                });
              }
            }
          }
        } catch (err) {
          ctx.warn(`[Instagram] web_profile_info failed: ${err instanceof Error ? err.message : String(err)}`);
        }

        // Try Method B: Bot User-Agent Fallback
        try {
          const res = await fetch(`https://www.instagram.com/${username}/`, {
            headers: { "User-Agent": "TelegramBot (like TwitterBot)" },
          });
          if (res.ok) {
            const html = await res.text();
            const ogImg = html.match(/<meta property="og:image" content="([^"]*)"/i)?.[1];
            const ogTitle = html.match(/<meta property="og:title" content="([^"]*)"/i)?.[1];
            const ogDesc = html.match(/<meta property="og:description" content="([^"]*)"/i)?.[1];

            if (ogImg) {
              const cleanImg = ogImg.replace(/&amp;/g, "&");
              const title = (ogTitle || username).replace(/ • Instagram.*$/i, "").trim();
              const desc = ogDesc ? `\n\n📊 <i>${ogDesc.replace(/ - See Instagram photos.*$/i, "").trim()}</i>` : "";
              const caption = `👤 <b>${title}</b> (<code>@${username}</code>)${desc}\n\n🔗 <a href="https://www.instagram.com/${username}/">Instagram Profile</a>`;

              ctx.log(`[Instagram] Extracted profile photo via Bot UA fallback for @${username}`);
              return createMedia({
                url: rawUrl,
                extractorId: "instagram",
                caption,
                author: `@${username}`,
                thumbnail: cleanImg,
                items: [{ formats: [{ type: "photo", url: cleanImg }] }],
              });
            }
          }
        } catch (err) {
          ctx.warn(`[Instagram] Profile fallback error: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }

    const shortcode = parseInstagramShortcode(rawUrl);
    if (!shortcode) {
      ctx.error(`Invalid Instagram shortcode in URL: ${rawUrl}`);
      return null;
    }

    const cleanedUrl = `https://www.instagram.com/p/${shortcode}/`;

    // Strategy 1: Embed GQL (Fastest, direct, and unthrottled for public reels & posts)
    try {
      ctx.log(`[Instagram] Strategy 1: Parsing Embed GQL for shortcode ${shortcode}...`);
      const embedNode = await fetchEmbedGQL(shortcode);
      if (embedNode) {
        const media = convertNodeToMedia(embedNode, cleanedUrl);
        if (media && media.items.length > 0) {
          ctx.log(`[Instagram] Successfully extracted media via Embed GQL! (${media.items.length} item(s))`);
          return media;
        }
      }
    } catch (err) {
      ctx.warn(`[Instagram] Strategy 1 error: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Strategy 2: Direct GraphQL query
    try {
      ctx.log(`[Instagram] Strategy 2: Querying Polaris GraphQL for shortcode ${shortcode}...`);
      const gqlNode = await fetchGQLDirect(shortcode);
      if (gqlNode) {
        const media = convertNodeToMedia(gqlNode, cleanedUrl);
        if (media && media.items.length > 0) {
          ctx.log(`[Instagram] Successfully extracted media via Direct GraphQL! (${media.items.length} item(s))`);
          return media;
        }
      }
    } catch (err) {
      ctx.warn(`[Instagram] Strategy 2 error: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Strategy 3: Fast Public Proxy Fallback
    try {
      ctx.log(`[Instagram] Strategy 3: Querying Cobalt API proxy for ${cleanedUrl}...`);
      const cobaltRes = await fetch("https://co.wuk.sh/api/json", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: cleanedUrl }),
        signal: AbortSignal.timeout(8000),
      });
      if (cobaltRes.ok) {
        const data = (await cobaltRes.json()) as { url?: string };
        if (data.url) {
          return createMedia({
            url: cleanedUrl,
            extractorId: "instagram",
            items: [
              {
                formats: [
                  {
                    type: "video",
                    url: data.url,
                  },
                ],
              },
            ],
          });
        }
      }
    } catch (err) {
      ctx.warn(`[Instagram] Strategy 3 error: ${err instanceof Error ? err.message : String(err)}`);
    }

    ctx.error(`[Instagram] All extraction strategies failed for ${rawUrl}`);
    return null;
  },
};
