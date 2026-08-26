import { logger } from "./logger.ts";

/**
 * Deno KV Database Singleton & Schema Definitions
 * Provides persistent database operations for Deno v2 runtime.
 */

// deno-lint-ignore no-explicit-any
let kvInstance: any = null;
let kvInitPromise: Promise<any> | null = null;

/**
 * Initialize and get the Deno KV database instance.
 * Gracefully falls back if running outside Deno or KV is not enabled.
 */
// deno-lint-ignore no-explicit-any
export async function getKv(): Promise<any> {
  // @ts-ignore: Deno global check
  if (typeof Deno === "undefined" || typeof Deno.openKv !== "function") {
    return null;
  }

  if (kvInstance) return kvInstance;

  if (!kvInitPromise) {
    kvInitPromise = (async () => {
      try {
        // @ts-ignore: Deno global
        kvInstance = await Deno.openKv();
        logger.info("🗄️ [Deno KV] Database connected successfully.");
        return kvInstance;
      } catch (err) {
        logger.warn("⚠️ [Deno KV] Failed to open KV database:", err);
        return null;
      }
    })();
  }

  return kvInitPromise;
}

/**
 * Synchronous getter if KV is already initialized.
 */
// deno-lint-ignore no-explicit-any
export function getKvSync(): any {
  return kvInstance;
}

/**
 * Close KV database connection on shutdown.
 */
export async function closeKv(): Promise<void> {
  if (kvInstance) {
    try {
      await kvInstance.close();
      kvInstance = null;
      kvInitPromise = null;
      logger.info("🗄️ [Deno KV] Database connection closed.");
    } catch (err) {
      logger.warn("⚠️ [Deno KV] Error closing KV database:", err);
    }
  }
}
