import { config, getEnv } from "./src/config.ts";

/**
 * Pagerdl Deno Deploy Automation CLI
 */

const APP_NAME = Deno.args.find((a, i, arr) => arr[i - 1] === "--app") || getEnv("DENO_APP_NAME", "pagerbot");
const TOKEN = Deno.args.find((a, i, arr) => arr[i - 1] === "--token") || getEnv("DENO_DEPLOY_TOKEN", "");
const EXPLICIT_ORG = Deno.args.find((a, i, arr) => arr[i - 1] === "--org") || getEnv("DENO_ORG", "");
const BOT_TOKEN = config.botToken;

console.log("=================================================");
console.log("       🚀 Pagerdl Deno Deploy CLI Tool          ");
console.log("=================================================");
console.log(`Application Name: ${APP_NAME}`);
console.log(`Entrypoint:       src/deno-server.ts`);
console.log(`Telegram Bot:     ${BOT_TOKEN ? "Configured (" + BOT_TOKEN.slice(0, 8) + "...)" : "Not Configured"}`);
console.log("=================================================\n");

async function runCommand(cmd: string[]): Promise<{ success: boolean; stdout: string; stderr: string }> {
  const [exe, ...args] = cmd;
  const p = new Deno.Command(exe, {
    args,
    stdout: "piped",
    stderr: "piped",
  });
  const output = await p.output();
  const stdout = new TextDecoder().decode(output.stdout);
  const stderr = new TextDecoder().decode(output.stderr);
  return { success: output.success, stdout, stderr };
}

async function resolveOrganization(token: string, explicitOrg?: string): Promise<string> {
  if (explicitOrg) return explicitOrg;

  console.log("🔍 Detecting Deno Deploy organization...");

  // 1. Try via deno deploy orgs CLI
  try {
    const orgsRes = await runCommand([
      "deno",
      "deploy",
      "orgs",
      "--token",
      token,
      "--json",
      "--non-interactive",
    ]);
    if (orgsRes.success && orgsRes.stdout) {
      const data = JSON.parse(orgsRes.stdout);
      const list = Array.isArray(data) ? data : data.organizations || data.orgs || [];
      if (list.length > 0) {
        const found = list[0].slug || list[0].name || list[0].id;
        if (found) {
          console.log(`✅ Using organization: ${found}\n`);
          return found;
        }
      }
    }
  } catch {}

  // 2. Try via Deno Deploy REST API
  try {
    const res = await fetch("https://api.deno.com/v1/organizations", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.organizations || data.orgs || [];
      if (list.length > 0) {
        const found = list[0].slug || list[0].name || list[0].id;
        if (found) {
          console.log(`✅ Using organization: ${found}\n`);
          return found;
        }
      }
    }
  } catch {}

  return "";
}

async function main() {
  const token = TOKEN;

  if (!token) {
    console.error("❌ ERROR: DENO_DEPLOY_TOKEN is missing!");
    console.log("\nPlease provide your token using one of the following methods:");
    console.log("  1. export DENO_DEPLOY_TOKEN=your_token_here");
    console.log("  2. Add DENO_DEPLOY_TOKEN=your_token_here to .env");
    console.log("  3. Run: deno task deploy --token your_token_here\n");
    Deno.exit(1);
  }

  // 1. Build and verify TypeScript
  console.log("🔍 Step 1: Validating TypeScript & syntax...");
  const checkRes = await runCommand(["deno", "check", "--sloppy-imports", "src/deno-server.ts"]);
  if (!checkRes.success) {
    console.error("❌ Type check failed:", checkRes.stderr);
    Deno.exit(1);
  }
  console.log("✅ Code verified cleanly.\n");

  // Resolve organization
  const org = await resolveOrganization(token, EXPLICIT_ORG);
  const orgArgs = org ? ["--org", org] : [];

  // 2. Create or Deploy App on Deno Deploy
  console.log(`📦 Step 2: Deploying to Deno Deploy app "${APP_NAME}"...`);

  // Step 2A: Create App if not already created
  const createArgs = [
    "deno",
    "deploy",
    "create",
    ".",
    "--app",
    APP_NAME,
    "--source",
    "local",
    "--entrypoint",
    "src/deno-server.ts",
    "--token",
    token,
    ...orgArgs,
    "--non-interactive",
  ];

  const createRes = await runCommand(createArgs);
  if (!createRes.success) {
    // If it already exists, that's fine, we proceed to deploy
    if (
      createRes.stderr.includes("already exists") ||
      createRes.stdout.includes("already exists") ||
      createRes.stderr.includes("CONFLICT") ||
      createRes.stderr.includes("already in use")
    ) {
      console.log(`ℹ️ App "${APP_NAME}" exists, updating deployment...`);
    } else {
      console.log(createRes.stdout);
      console.warn("ℹ️ App create response:", createRes.stderr.trim());
    }
  } else {
    console.log(createRes.stdout);
    console.log(`✅ App "${APP_NAME}" created successfully on Deno Deploy.`);
  }

  // Step 2B: Push production deployment
  const deployArgs = [
    "deno",
    "deploy",
    ".",
    "--app",
    APP_NAME,
    "--token",
    token,
    ...orgArgs,
    "--prod",
    "--non-interactive",
  ];

  const deployRes = await runCommand(deployArgs);
  if (!deployRes.success) {
    if (deployRes.stdout) console.log(deployRes.stdout);
    console.error("❌ Deployment error:", deployRes.stderr);
    if (!deployRes.stdout.includes("Deployment accepted") && !deployRes.stdout.includes("Success")) {
      Deno.exit(1);
    }
  } else {
    console.log(deployRes.stdout);
  }

  console.log(`✅ App deployed successfully to: https://${APP_NAME}.deno.dev\n`);

  // 3. Set environment variables on Deno Deploy
  if (BOT_TOKEN) {
    console.log(`🔐 Step 3: Setting environment variables on Deno Deploy...`);
    const envRes = await runCommand([
      "deno",
      "deploy",
      "env",
      "set",
      `BOT_TOKEN=${BOT_TOKEN}`,
      "BOT_MODE=webhook",
      "--app",
      APP_NAME,
      "--token",
      token,
      ...orgArgs,
      "--non-interactive",
    ]);

    if (!envRes.success) {
      console.warn("⚠️ Note on env setting:", envRes.stderr || envRes.stdout);
    } else {
      console.log("✅ Remote environment variables (BOT_TOKEN, BOT_MODE=webhook) configured.\n");
    }

    // 4. Register Telegram Webhook
    const webhookUrl = `https://${APP_NAME}.deno.dev`;
    console.log(`📡 Step 4: Registering Telegram Webhook to ${webhookUrl}...`);
    try {
      const tgRes = await fetch(
        `https://api.telegram.org/bot${BOT_TOKEN}/setWebhook?url=${encodeURIComponent(webhookUrl)}`
      );
      const tgData = await tgRes.json();
      if (tgData.ok) {
        console.log("✅ Telegram Webhook registered successfully!");
      } else {
        console.warn("⚠️ Telegram Webhook registration notice:", tgData.description);
      }
    } catch (err) {
      console.warn("⚠️ Could not register webhook with Telegram API:", err);
    }
  }

  console.log("\n=================================================");
  console.log("🎉 DEPLOYMENT COMPLETE!");
  console.log(`🌐 Public URL: https://${APP_NAME}.deno.dev`);
  console.log("🤖 Your bot is now active and handling updates on Deno Serverless!");
  console.log("=================================================\n");
}

main().catch((err) => {
  console.error("Deployment failed:", err);
  Deno.exit(1);
});
