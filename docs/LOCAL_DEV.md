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
```

- TMA: http://localhost:5173
- API: http://localhost:3001/health

## Telegram Mini App testing

1. Create a bot via [@BotFather](https://t.me/BotFather) and set **Menu Button** → Web App URL (use ngrok/cloudflared tunnel to `localhost:5173` for real initData).
2. Set `TELEGRAM_BOT_TOKEN` in `.env` for initData HMAC validation.
3. Without a bot token, dev mode accepts unsigned initData with a default user (`dev_customer`).

## TON Connect

- Manifest: `apps/tma/public/tonconnect-manifest.json`
- Use a wallet with **testnet** enabled for connection testing.
- Deposits are **mock** (`MOCK_BLOCKCHAIN=true`): wallet must be connected, but no on-chain transaction is sent.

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
