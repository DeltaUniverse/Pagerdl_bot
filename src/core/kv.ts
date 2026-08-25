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
export async function getKv(): Promise<Deno.Kv | null> {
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
        console.log("🗄️ [Deno KV] Database connected successfully.");
        return kvInstance;
      } catch (err) {
        console.warn("⚠️ [Deno KV] Failed to open KV database:", err);
        return null;
      }
    })();
  }

  return kvInitPromise;
}

/**
 * Synchronous getter if KV is already initialized.
 */
export function getKvSync(): Deno.Kv | null {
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
      console.log("🗄️ [Deno KV] Database connection closed.");
    } catch (err) {
      console.warn("⚠️ [Deno KV] Error closing KV database:", err);
    }
  }
}
