# Local development

## Prerequisites

- Node.js 20+
- Docker (for PostgreSQL)

## Setup

```powershell
cd "c:\Ivan Vinnikov\DonTrust"
copy .env.example .env
docker compose up -d
npm install
npm run db:deploy -w @dontrust/api
```

## Run

```powershell
# Terminal 1 — API
npm run dev -w @dontrust/api

# Terminal 2 — TMA
npm run dev -w @dontrust/tma

# Terminal 3 — Admin (optional)
npm run dev -w @dontrust/admin
```

- TMA: http://localhost:5173
- Admin: http://localhost:5174/?devAdmin=1
- API: http://localhost:3001/health

## Telegram Mini App testing

1. Create a bot via [@BotFather](https://t.me/BotFather) and set **Menu Button** → Web App URL (use ngrok/cloudflared tunnel to `localhost:5173` for real initData).
2. Set in `.env`:
   - `TELEGRAM_BOT_TOKEN` — initData HMAC validation + bot webhook
   - `TELEGRAM_BOT_USERNAME` (without `@`) — invite deeplinks
   - `TELEGRAM_TMA_URL` — tunnel or `http://localhost:5173` for Menu Button / welcome `web_app`
   - Optional: `TELEGRAM_TMA_APP_SHORT_NAME` if using direct Mini App link (`t.me/bot/appname`)
3. Without a bot token, dev mode accepts unsigned initData with a default user (`dev_customer`).

## Client bot (webhook + welcome)

On startup the API calls `setChatMenuButton` when `TELEGRAM_BOT_TOKEN` and `TELEGRAM_TMA_URL` are set.

For **`/start`** handling locally, expose the API via a tunnel and register the webhook:

```powershell
# Example: ngrok http 3001 → set in .env:
# TELEGRAM_WEBHOOK_BASE_URL=https://xxxx.ngrok-free.app
```

Restart the API; it registers `POST {TELEGRAM_WEBHOOK_BASE_URL}/webhooks/telegram`.

**Smoke test:**

1. Open the bot in Telegram → **Start** → welcome message + inline **Open Don Trust**
2. Menu button (left of message input) opens the Mini App
3. `/start inv_{dealId}` → welcome + **Открыть сделку**

Optional: `TELEGRAM_WEBHOOK_SECRET` — Telegram sends `X-Telegram-Bot-Api-Secret-Token`; set the same value in env.

## Archive forum (shadow mirror)

One-time setup per archive supergroup:

1. Create a **private supergroup** (e.g. DonTrust Archive 1)
2. Enable **Topics** (forum mode)
3. Add your bot as **admin** with Post Messages, Manage Topics, Delete Messages
4. Copy the group `chat_id` (e.g. `-1001234567890`) into `.env`:

```env
ARCHIVE_FORUM_LIST_IDS=-1001234567890
ARCHIVE_TOPIC_THRESHOLD=900
```

After **both deposits** on a deal, the API creates a forum topic and mirrors TMA chat text there.

## TON Connect

- Manifest: `apps/tma/public/tonconnect-manifest.json`
- Use a wallet with **testnet** enabled for connection testing.
- Deposits are **mock** by default (`MOCK_BLOCKCHAIN=true`): wallet must be connected, but no on-chain transaction is sent.
- For real testnet TON/USDT: set `MOCK_BLOCKCHAIN=false` and platform wallet env (see [`.env.example`](../.env.example) and [`RENDER_SERVICES.md`](RENDER_SERVICES.md#blockchain-smoke-test-testnet)); run `npm run check:blockchain`.

## Admin panel (local)

1. Set in `.env`:
   - `ADMIN_TELEGRAM_IDS=` empty (allows any user in development) or your Telegram numeric ID
   - `TELEGRAM_BOT_ADMIN_TOKEN=` optional in dev (unsigned initData accepted like client bot)
   - `CORS_ORIGIN=http://localhost:5173,http://localhost:5174`
2. Open http://localhost:5174/?devAdmin=1 — uses dev admin user (`telegramId: 1`).
3. Admin auth: `POST /auth/telegram-admin` → JWT → `/admin/*` routes.

## Two-user flow (customer + executor)

Use two Telegram accounts, or temporarily change the dev user in `apps/tma/src/context/AuthContext.tsx` (`getInitData` fallback) to simulate executor (`dev_executor` username must match deal invite).

## Build

```powershell
npm run build
```

## Database

```powershell
npm run db:push -w @dontrust/api    # schema sync (dev)
npm run db:migrate -w @dontrust/api # new migration (dev)
npm run db:deploy -w @dontrust/api  # production migrations
```
