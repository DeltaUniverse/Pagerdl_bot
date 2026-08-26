import { Composer, InlineKeyboard } from "grammy";
import { MyContext } from "../context.ts";

/**
 * Modular "Rich Message" Feature Composer
 *
 * Demonstrates:
 * 1. HTML parse mode with bold header, italic subtext, and inline hyperlink
 * 2. InlineKeyboard with URL button (external navigation) and Callback button (interactive action)
 * 3. Callback query handler using `ctx.answerCallbackQuery()` to clear client loading indicators
 */
export const richMessageFeature = new Composer<MyContext>();

/**
 * Helper to build the interactive Inline Keyboard
 */
function createRichMessageKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    // Row 1: External URL button
    .url("🌐 Visit Pagerdl Web", "https://pagerone.web.id")
    .row()
    // Row 2: Interactive Callback buttons
    .text("⚡ Refresh Status", "rich_msg_refresh")
    .text("ℹ️ Quick Info", "rich_msg_info");
}

/**
 * Command: /rich (or trigger via custom handler)
 * Sends a rich-formatted HTML message with an attached inline keyboard.
 */
richMessageFeature.command("rich", async (ctx) => {
  const userMention = ctx.from
    ? `<a href="tg://user?id=${ctx.from.id}">${ctx.from.first_name}</a>`
    : "Valued User";

  // Rich Message Payload with HTML formatting
  const text = [
    `🚀 <b>Pagerdl Media Hub</b>`,
    `<i>Fast, reliable, and multi-platform media downloader.</i>`,
    ``,
    `👋 Hello, ${userMention}! Welcome to the interactive control center.`,
    `You can check out our <a href="https://github.com/DeltaUniverse/Pagerdl_bot">Source Code on GitHub</a> or manage your settings below.`,
    ``,
    `💡 <i>Tip: Tap the buttons below to interact without sending new messages.</i>`,
  ].join("\n");

  await ctx.reply(text, {
    parse_mode: "HTML",
    reply_markup: createRichMessageKeyboard(),
    link_preview_options: { is_disabled: false },
  });
});

/**
 * Callback query handler for "rich_msg_refresh"
 * Clears the user's loading spinner and updates the message in-place.
 */
richMessageFeature.callbackQuery("rich_msg_refresh", async (ctx) => {
  const timestamp = new Date().toLocaleTimeString();

  // 1. Answer callback query immediately to stop the Telegram client loading animation
  await ctx.answerCallbackQuery({
    text: "🔄 Status updated!",
    show_alert: false, // Notification banner
  });

  // 2. Edit message text in-place to avoid chat clutter
  const updatedText = [
    `🚀 <b>Pagerdl Media Hub</b>`,
    `<i>Fast, reliable, and multi-platform media downloader.</i>`,
    ``,
    `⚡ <b>Status:</b> 🟢 Operational (All extractors active)`,
    `🕒 <b>Last Checked:</b> <code>${timestamp}</code>`,
    ``,
    `Explore documentation on <a href="https://github.com/DeltaUniverse/Pagerdl_bot">GitHub</a>.`,
  ].join("\n");

  await ctx.editMessageText(updatedText, {
    parse_mode: "HTML",
    reply_markup: createRichMessageKeyboard(),
  });
});

/**
 * Callback query handler for "rich_msg_info"
 */
richMessageFeature.callbackQuery("rich_msg_info", async (ctx) => {
  // Modal alert dialog popup on user screen
  await ctx.answerCallbackQuery({
    text: "💡 Pagerdl supports TikTok, YouTube Shorts, Instagram, Pinterest, Twitter/X, Reddit, and more!",
    show_alert: true,
  });
});
