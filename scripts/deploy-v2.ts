import path from "node:path";
import fs from "node:fs";
import { config } from "../src/config.ts";

/**
 * Pagerdl Deno Deploy API v2 Deployment Script
 * Uses Deno Subhosting / Deploy API v2 (https://api.deno.com/v2/apps)
 */

const APP_NAME = Deno.env.get("DENO_APP_NAME") || "pagerbot";
const TOKEN = Deno.env.get("DENO_DEPLOY_TOKEN") || "";
const BOT_TOKEN = config.botToken || Deno.env.get("BOT_TOKEN") || "";

console.log("=================================================");
console.log("   🦕 Pagerdl Deno Deploy API v2 Deployer        ");
console.log("=================================================");
console.log(`App Name:         ${APP_NAME}`);
console.log(`Entrypoint:       src/deno-server.ts`);
console.log(`Telegram Bot:     ${BOT_TOKEN ? "Configured (" + BOT_TOKEN.slice(0, 8) + "...)" : "❌ MISSING"}`);
console.log(`Auth Token:       ${TOKEN ? "Configured (" + TOKEN.slice(0, 7) + "...)" : "❌ MISSING"}`);
console.log("=================================================\n");

if (!TOKEN) {
  console.error("❌ ERROR: DENO_DEPLOY_TOKEN environment variable is not set.");
  Deno.exit(1);
}

interface FileAsset {
  kind: "file";
  encoding: "utf-8" | "base64";
  content: string;
}

async function collectFiles(dir: string, base = ""): Promise<Record<string, FileAsset>> {
  const assets: Record<string, FileAsset> = {};
  if (!fs.existsSync(dir)) return assets;

  const entries = await Deno.readDir(dir);
  for await (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.join(base, entry.name);

    if (entry.isDirectory) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") continue;
      Object.assign(assets, await collectFiles(fullPath, relPath));
    } else if (entry.isFile) {
      const isBinary = /\.(png|jpg|jpeg|ico|gif|webp|woff|woff2|ttf|eot)$/i.test(entry.name);
      if (isBinary) {
        const bytes = await Deno.readFile(fullPath);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        assets[relPath] = { kind: "file", encoding: "base64", content: btoa(binary) };
      } else {
        const text = await Deno.readTextFile(fullPath);
        assets[relPath] = { kind: "file", encoding: "utf-8", content: text };
      }
    }
  }
  return assets;
}

async function ensureAppExists() {
  console.log(`🔍 Checking if app "${APP_NAME}" exists...`);
  const res = await fetch(`https://api.deno.com/v2/apps/${APP_NAME}`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });

  if (res.status === 404) {
    console.log(`📦 App "${APP_NAME}" not found. Creating new app...`);
    const createRes = await fetch("https://api.deno.com/v2/apps", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: APP_NAME,
        config: {
          runtime: {
            type: "dynamic",
            entrypoint: "src/deno-server.ts",
          },
        },
      }),
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      console.warn(`⚠️ Create app response (${createRes.status}): ${errText}`);
    } else {
      console.log(`✅ App "${APP_NAME}" created successfully on Deno Deploy v2.`);
    }
  } else if (res.ok) {
    console.log(`✅ App "${APP_NAME}" is active.`);
  }
}

async function deploy() {
  await ensureAppExists();

  console.log("📂 Collecting project assets for deployment...");
  const assets: Record<string, FileAsset> = {};

  const rootFiles = ["deno.json", "package.json", "tsconfig.json"];
  for (const file of rootFiles) {
    if (fs.existsSync(file)) {
      assets[file] = { kind: "file", encoding: "utf-8", content: await Deno.readTextFile(file) };
    }
  }

  // Collect src
  Object.assign(assets, await collectFiles("./src", "src"));

  const fileCount = Object.keys(assets).length;
  console.log(`🚀 Uploading ${fileCount} files to Deno Deploy v2 app "${APP_NAME}"...`);

  const payload: any = {
    assets,
    production: true,
    config: {
      runtime: {
        type: "dynamic",
        entrypoint: "src/deno-server.ts",
      },
    },
  };

  if (BOT_TOKEN) {
    payload.env_vars = [
      { key: "BOT_TOKEN", value: BOT_TOKEN },
      { key: "BOT_MODE", value: "webhook" },
    ];
    payload.config.env = {
      BOT_TOKEN,
      BOT_MODE: "webhook",
    };
  }

  const deployRes = await fetch(`https://api.deno.com/v2/apps/${APP_NAME}/deploy`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const responseText = await deployRes.text();

  if (!deployRes.ok && deployRes.status !== 202) {
    console.error(`❌ Deployment failed (${deployRes.status}):\n`, responseText);
    Deno.exit(1);
  }

  console.log("✅ Deployment accepted by Deno Deploy v2 API:");
  const deployJson = JSON.parse(responseText);
  console.log(`Deployment ID: ${deployJson.id} (Status: ${deployJson.status})`);

  // Wait for revision to be assigned live hostnames
  console.log("⏳ Resolving live production domain...");
  let liveHostname = "";
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    try {
      const revRes = await fetch(`https://api.deno.com/v2/revisions/${deployJson.id}`, {
        headers: { Authorization: `Bearer ${TOKEN}` },
      });
      if (revRes.ok) {
        const revData = await revRes.json();
        const prod = revData.timelines?.find((t: any) => t.context === "Production" || t.name === "Production");
        if (prod?.hostnames?.[0]) {
          liveHostname = prod.hostnames[0];
          break;
        }
      }
    } catch {}
  }

  const appUrl = liveHostname ? `https://${liveHostname}` : `https://${APP_NAME}.pagerone.deno.net`;
  console.log(`\n🎉 Your app is live at: ${appUrl}`);

  if (BOT_TOKEN) {
    console.log(`📡 Registering Telegram Webhook to ${appUrl}...`);
    try {
      const tgRes = await fetch(
        `https://api.telegram.org/bot${BOT_TOKEN}/setWebhook?url=${encodeURIComponent(appUrl)}`
      );
      const tgData = await tgRes.json();
      if (tgData.ok) {
        console.log("✅ Telegram Webhook registered successfully!");
      } else {
        console.warn("⚠️ Telegram Webhook registration:", tgData.description);
      }
    } catch (err) {
      console.warn("⚠️ Webhook setup warning:", err);
    }
  }

  console.log("\n=================================================");
  console.log("🎉 ALL STEPS COMPLETED SUCCESSFULLY!");
  console.log("=================================================\n");
}

deploy().catch((err) => {
  console.error("Fatal deployment error:", err);
  Deno.exit(1);
});
