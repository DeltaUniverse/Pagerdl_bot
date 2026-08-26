import fs from "node:fs";
import path from "node:path";

// Ensure Deno DNS resolver finds resolv.conf on Android/Termux if needed
// @ts-ignore: Deno global
if (typeof Deno !== "undefined" && typeof Deno.env?.get === "function") {
  // @ts-ignore: Deno global
  if (!Deno.env.get("RESOLV_CONF")) {
    const termuxResolv = "/data/data/com.termux/files/usr/etc/resolv.conf";
    try {
      // @ts-ignore: Deno global
      if (Deno.statSync(termuxResolv).isFile) {
        // @ts-ignore: Deno global
        Deno.env.set("RESOLV_CONF", termuxResolv);
      }
    } catch {
      // Ignore
    }
  }
}

/**
 * Universal synchronous .env parser that works across Node.js and Deno without external dependencies.
 */
function loadEnvFile(): void {
  const cwd = typeof process !== "undefined" && process.cwd ? process.cwd() : ".";
  const possiblePaths = [
    ".env",
    path.resolve(cwd, ".env"),
    path.resolve(cwd, "../.env"),
  ];

  for (const envPath of possiblePaths) {
    try {
      let content = "";
      // @ts-ignore: Deno global
      if (typeof Deno !== "undefined" && typeof Deno.readTextFileSync === "function") {
        // @ts-ignore: Deno global
        content = Deno.readTextFileSync(envPath);
      } else if (typeof fs !== "undefined" && fs.existsSync && fs.existsSync(envPath)) {
        content = fs.readFileSync(envPath, "utf-8");
      }

      if (content) {
        for (const line of content.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("#")) continue;
          const eqIdx = trimmed.indexOf("=");
          if (eqIdx <= 0) continue;

          const key = trimmed.slice(0, eqIdx).trim();
          let val = trimmed.slice(eqIdx + 1).trim();

          // Strip inline comments if not inside quotes
          if (!val.startsWith('"') && !val.startsWith("'")) {
            const commentIdx = val.indexOf(" #");
            if (commentIdx >= 0) {
              val = val.slice(0, commentIdx).trim();
            }
          }

          // Strip surrounding quotes
          if (
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
          ) {
            val = val.slice(1, -1);
          }

          // Set in process.env
          if (typeof process !== "undefined" && process.env) {
            if (!process.env[key] || process.env[key] === "") {
              process.env[key] = val;
            }
          }

          // Set in Deno.env
          // @ts-ignore: Deno global
          if (typeof Deno !== "undefined" && typeof Deno.env?.set === "function") {
            // @ts-ignore: Deno global
            if (!Deno.env.get(key) || Deno.env.get(key) === "") {
              // @ts-ignore: Deno global
              Deno.env.set(key, val);
            }
          }
        }
        break;
      }
    } catch {
      // Ignore errors when looking for .env
    }
  }
}

// Execute .env loading immediately on module evaluation
loadEnvFile();

// Safe helper to read environment variables across Node.js & Deno
export function getEnv(key: string, defaultValue = ""): string {
  // Check Deno.env if running under Deno
  // @ts-ignore: Deno global
  if (typeof Deno !== "undefined" && typeof Deno.env?.get === "function") {
    // @ts-ignore: Deno global
    const val = Deno.env.get(key);
    if (val !== undefined && val !== "") return val;
  }
  // Check process.env if running under Node.js
  if (typeof process !== "undefined" && process.env) {
    const val = process.env[key];
    if (val !== undefined && val !== "") return val;
  }
  return defaultValue;
}

export const config = {
  // Telegram Bot Token (Dynamic getter)
  get botToken(): string {
    return getEnv("BOT_TOKEN", "").trim();
  },

  // Mode: "polling" or "webhook"
  get botMode(): "polling" | "webhook" {
    return (getEnv("BOT_MODE", "polling").toLowerCase() === "webhook" ? "webhook" : "polling");
  },

  // Webhook settings
  get port(): number {
    return parseInt(getEnv("PORT", "8080"), 10) || 8080;
  },
  get webhookUrl(): string {
    return getEnv("WEBHOOK_URL", "");
  },
  get webhookSecret(): string {
    return getEnv("WEBHOOK_SECRET", "");
  },

  // Admin IDs
  get botAdmins(): number[] {
    return getEnv("BOT_ADMINS", "")
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n));
  },

  // Whitelist settings
  get whitelistEnabled(): boolean {
    return getEnv("WHITELIST_ENABLED", "false").toLowerCase() === "true";
  },
  get whitelistUsers(): number[] {
    return getEnv("WHITELIST_USERS", "")
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n));
  },
  get whitelistChats(): number[] {
    return getEnv("WHITELIST_CHATS", "")
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n));
  },

  // Media & Download Limits
  get maxFileSizeBytes(): number {
    return parseInt(getEnv("MAX_FILE_SIZE_BYTES", "52428800"), 10) || 52428800; // 50MB
  },
  get telegramApiRoot(): string {
    return getEnv("TELEGRAM_API_ROOT", "");
  },

  // Default Settings
  get defaultLanguage(): string {
    return getEnv("DEFAULT_LANGUAGE", "en");
  },
  get defaultCaptions(): boolean {
    return getEnv("DEFAULT_CAPTIONS", "true").toLowerCase() !== "false";
  },
  get defaultMediaAlbumLimit(): number {
    return parseInt(getEnv("DEFAULT_MEDIA_ALBUM_LIMIT", "10"), 10) || 10;
  },
  get defaultSilentMode(): boolean {
    return getEnv("DEFAULT_SILENT_MODE", "false").toLowerCase() === "true";
  },
  get defaultNsfw(): boolean {
    return getEnv("DEFAULT_NSFW", "true").toLowerCase() !== "false";
  },
  get defaultDeleteLinks(): boolean {
    return getEnv("DEFAULT_DELETE_LINKS", "false").toLowerCase() === "true";
  },
  get defaultQuality(): "best" | "1080p" | "720p" | "480p" | "360p" {
    const q = getEnv("DEFAULT_QUALITY", "best").toLowerCase();
    if (["best", "1080p", "720p", "480p", "360p"].includes(q)) {
      return q as any;
    }
    return "best";
  },

  // Ephemeral Messages TTL
  get ephemDefaultTtlMs(): number {
    return parseInt(getEnv("EPHEM_DEFAULT_TTL_MS", "8000"), 10) || 8000;
  },

  // Logging level: "debug" | "info" | "warn" | "error" | "silent"
  get logLevel(): "debug" | "info" | "warn" | "error" | "silent" {
    const l = getEnv("LOG_LEVEL", "info").toLowerCase();
    if (["debug", "info", "warn", "error", "silent"].includes(l)) {
      return l as any;
    }
    return "info";
  },

  // Runtime information
  get isDeno(): boolean {
    return typeof (globalThis as any).Deno !== "undefined";
  },
  get isNode(): boolean {
    return typeof process !== "undefined" && process.versions != null && process.versions.node != null;
  },
};
