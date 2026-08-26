# 🚀 Pagerdl — Modern Telegram Media Downloader Bot

<p align="center">
  <b>Ultra-fast, lightweight Telegram media downloader bot built with Node.js structure, Deno serverless architecture, and the latest grammY framework.</b>
</p>

---

## ✨ Features

- **🌐 10+ Multi-Platform Extractors:**
  - **TikTok:** HD watermark-free video downloads, multi-image slideshows, `vm.tiktok` / `vt.tiktok` shortlinks, and **Profile Picture (Avatar)** downloads with bio and follower statistics.
  - **Instagram:** Reels, standard posts, multi-slide carousels, stories, and **HD Profile Picture (Avatar)** downloads with bio and profile metadata.
  - **YouTube Shorts (Shorts Only):** Ultra-fast YouTube Shorts video downloads (≤ 60s). Standard long YouTube videos return an informative unsupported notice.
  - **Pinterest:** Original high-resolution images, MP4 video pins, and `pin.it` shortlinks powered by direct API and fallback scrapers.
  - **Twitter / X:** Single/multi-photo tweets, videos, GIFs, `vxtwitter` / `fixupx` redirection.
  - **Reddit:** Reddit videos (audio+video muxing), image galleries, and gifs.
  - **Facebook:** Reels, Watch videos, and public shared clips.
  - **SoundCloud:** High quality audio tracks and podcasts.
  - **Threads:** Photos, carousels, and videos.
  - **9GAG:** Memes, images, and video gags.

- **🔒 "Only for You" Interactive Guard:**
  - Prevents button hijacking in group chats. When an action or menu is opened by User A, User B cannot tamper with it. Other members receive a friendly alert explaining the button is only for the requester.

- **⚡ "Ephem" Ephemeral Feedback Lifecycle:**
  - Eliminates chat clutter! Status messages (`🔍 Analyzing...` $\rightarrow$ `📥 Downloading...` $\rightarrow$ `📤 Uploading...`) automatically delete themselves once media is delivered or on error.

- **⚙️ Interactive Chat Settings & Admin Controls:**
  - **Video Quality:** Customize default resolution (`Best 1080p+`, `HD 720p`, `Medium 480p`, `Data Saver 360p`).
  - **Language Selector:** English, Spanish, Russian, Indonesian (extensible i18n).
  - **Captions Toggle:** Choose between media with source captions or clean media.
  - **Album Limits:** Customize maximum items per album (1, 5, 10, 15, 20).
  - **Silent Mode:** Send downloaded media without notification sound.
  - **NSFW Filter:** Toggle handling of sensitive content.
  - **Delete Links:** Automatically clean up the sender's original link in groups.
  - **Extractors Manager:** Disable or enable specific platforms per chat.

- **🔍 Rich Inline Mode Support:**
  - **Quick Cards & Settings:** Type `@pagerdl_bot` without links in any chat to view instant settings cards, change video quality, or view supported extractors.
  - **Direct Posting:** Type `@pagerdl_bot <URL>` in any chat for instant media previews and direct posting.

- **🏗️ Dual Runtime (Node.js & Deno Serverless):**
  - Run locally or on VPS with Node.js & `@grammyjs/runner` with `sequentialize` per chat.
  - Or deploy serverless to **Deno Deploy**, **Supabase Edge Functions**, or **Cloudflare**.

---

## 📁 Project Structure

```text
pagerdl/
├── deno.json                   # Deno serverless configuration (tasks, compiler, imports)
├── package.json                # Node.js npm configuration & dependencies
├── tsconfig.json               # TypeScript compiler configuration
├── Dockerfile                  # Container definition
├── docker-compose.yml          # Container orchestration
├── .env.example                # Environment variables template
└── src/
    ├── index.ts                # Universal entrypoint (Node & Deno runtime auto-detection)
    ├── deno-server.ts          # Deno Serverless HTTP handler (Deno.serve & webhookCallback)
    ├── node-server.ts          # Node.js runner with sequentialize & high-throughput polling
    ├── config.ts               # Universal configuration parser
    ├── bot/
    │   ├── index.ts            # Bot instantiation, middlewares, error boundaries
    │   ├── context.ts          # Custom Context Flavor (Session, Ephem, ChatSettings)
    │   ├── middlewares/
    │   │   ├── only-for-you.ts # "Only for You" button guard middleware
    │   │   ├── ephem.ts        # "Ephem" auto-deleting lifecycle manager
    │   │   ├── chat-tracker.ts # Settings and i18n context binder
    │   │   ├── logger.ts       # Structured update logger
    │   │   └── whitelist.ts    # Access control middleware
    │   └── features/
    │       ├── start.ts        # /start & /help commands
    │       ├── downloader.ts   # URL listener, queueing, and media dispatch
    │       ├── settings.ts     # Interactive settings menu & submenus
    │       ├── inline.ts       # Inline query handler (@pagerdl_bot)
    │       ├── extractors.ts   # /extractors command
    │       └── stats.ts        # /stats system report
    ├── core/
    │   ├── types.ts            # Media, format, extractor, and chat settings interfaces
    │   ├── queue.ts            # Concurrency-limited async task queue
    │   ├── send.ts             # Smart Telegram media sender (single, albums, audio)
    │   ├── storage.ts          # In-memory and persistent settings repository
    │   └── errors.ts           # Unified GrammyError / HttpError handler
    ├── extractors/
    │   ├── index.ts            # Extractor registry & dispatcher
    │   ├── base.ts             # Common HTTP request, redirect, and media builders
    │   ├── tiktok.ts           # TikTok extractor
    │   ├── instagram.ts        # Instagram extractor
    │   ├── twitter.ts          # Twitter / X extractor
    │   ├── youtube.ts          # YouTube & Shorts extractor
    │   ├── reddit.ts           # Reddit extractor
    │   ├── facebook.ts         # Facebook extractor
    │   ├── pinterest.ts        # Pinterest extractor
    │   ├── soundcloud.ts       # SoundCloud extractor
    │   ├── threads.ts          # Threads extractor
    │   └── ninegag.ts          # 9GAG extractor
    └── localization/
        ├── index.ts            # i18n localization engine
        └── locales/
            ├── en.json         # English
            ├── es.json         # Spanish
            ├── ru.json         # Russian
            └── id.json         # Indonesian
```

---

## 🚀 Quick Start

### Prerequisites
- Node.js (v20+) or Deno (v2.0+)
- A Telegram Bot Token from [@BotFather](https://t.me/BotFather)

### 1. Configuration
Clone the repository and create your `.env` file:
```bash
cp .env.example .env
```
Edit `.env` and fill in `BOT_TOKEN`:
```env
BOT_TOKEN=123456789:ABCDefGhIJklMNopQRstUVwxyz_1234567
BOT_MODE=polling
```

---

### 2. Running with Node.js
```bash
# Install dependencies
npm install

# Start development mode
npm run dev

# Or build & start production
npm run build
npm start
```

---

### 3. Running with Deno (Serverless & Local)

#### Local Development / Long Polling:
```bash
deno task dev
```

#### Deno Serverless Webhook Server:
```bash
deno task serverless
```

#### 🚀 One-Click Automated Deno Deploy:
You can deploy your bot to Deno Deploy using the built-in deployment scripts:

```bash
# Option A: Deploy via Deno Deploy API v2 (Subhosting / Edge Engine)
export DENO_DEPLOY_TOKEN="your_deno_deploy_token"
deno task deploy:v2

# Option B: Deploy via Deno CLI
deno task deploy --token "your_deno_deploy_token"

# Option C: Custom app name
deno task deploy --app "my-custom-bot-app" --token "your_token"
```

The deployment scripts automatically:
1. Validate and type-check your code.
2. Create and deploy the app to Deno Deploy edge servers.
3. Set remote environment variables (`BOT_TOKEN`, `BOT_MODE=webhook`).
4. Register the Telegram Webhook with your new domain!

---

### 4. Running with Docker
```bash
docker compose up -d --build
```

---

## ⚙️ Environment Variables

| Variable | Description | Default |
| :--- | :--- | :--- |
| `BOT_TOKEN` | Telegram Bot Token from @BotFather (Required) | - |
| `BOT_MODE` | Operational mode (`polling` or `webhook`) | `polling` |
| `PORT` | Webhook HTTP listener port | `8080` |
| `WEBHOOK_URL` | Webhook public domain URL | - |
| `WEBHOOK_SECRET` | Secret token for Telegram update validation | - |
| `BOT_ADMINS` | Comma-separated admin Telegram IDs | - |
| `WHITELIST_ENABLED`| Enable bot restriction to whitelisted users/chats | `false` |
| `MAX_FILE_SIZE_BYTES` | Max media download size in bytes | `52428800` (50MB) |
| `DEFAULT_LANGUAGE` | Default chat language (`en`, `es`, `ru`, `id`) | `en` |
| `DEFAULT_CAPTIONS` | Include original caption with media | `true` |
| `DEFAULT_MEDIA_ALBUM_LIMIT` | Max media items per album | `10` |
| `EPHEM_DEFAULT_TTL_MS` | Auto-delete timer for ephemeral messages (ms) | `8000` |

---

## 🛠️ Bot Commands

- `/start` - Start bot and view interactive control panel
- `/help` - User guide and supported platforms
- `/settings` - Open interactive chat settings (Captions, Albums, Language, Filters)
- `/extractors` - List all supported platforms and their active status
- `/stats` - Display uptime, total downloads, and runtime metrics
- `#skip` - Include anywhere in a message to skip automatic URL downloading

---

## 📄 License
MIT © [Pagerdl Team](LICENSE)
