import { config } from "./config.ts";

async function main() {
  console.log("=================================================");
  console.log("             🚀 Pagerdl Telegram Bot             ");
  console.log("=================================================");
  console.log(`Runtime: ${config.isDeno ? "Deno (Serverless)" : "Node.js"}`);
  console.log(`Mode:    ${config.botMode}`);
  console.log("=================================================");

  const token = config.botToken;
  if (!token) {
    console.error("❌ ERROR: BOT_TOKEN is missing! Please set BOT_TOKEN in your environment or .env file.");
    if (config.isDeno) {
      // @ts-ignore: Deno global
      Deno.exit(1);
    } else {
      process.exit(1);
    }
  }

  if (config.isDeno) {
    // In Deno runtime
    if (config.botMode === "webhook") {
      await import("./deno-server.js");
    } else {
      // Deno polling
      const { createBot } = await import("./bot/index.js");
      const bot = createBot(token);
      const botInfo = await bot.api.getMe();
      console.log(`[Deno Polling] Logged in as @${botInfo.username}`);
      await bot.start({
        allowed_updates: [
          "message",
          "edited_message",
          "callback_query",
          "inline_query",
          "chosen_inline_result",
        ],
        onStart: (info) => {
          console.log(`[Deno Polling] @${info.username} is running and listening for updates!`);
        },
      });
    }
  } else {
    // In Node.js runtime
    const { startNodeServer } = await import("./node-server.js");
    await startNodeServer();
  }
}

main().catch((err) => {
  console.error("Fatal error during startup:", err);
  if (typeof process !== "undefined") {
    process.exit(1);
  }
});
