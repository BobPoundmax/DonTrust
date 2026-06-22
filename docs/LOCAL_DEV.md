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
2. Set `TELEGRAM_BOT_TOKEN` in `.env` for initData HMAC validation.
3. Set `TELEGRAM_BOT_USERNAME` (without `@`) so the API can build invite deeplinks for executors who have not started the bot.
4. Without a bot token, dev mode accepts unsigned initData with a default user (`dev_customer`).

## TON Connect

- Manifest: `apps/tma/public/tonconnect-manifest.json`
- Use a wallet with **testnet** enabled for connection testing.
- Deposits are **mock** (`MOCK_BLOCKCHAIN=true`): wallet must be connected, but no on-chain transaction is sent.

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
