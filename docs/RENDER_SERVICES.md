# Don Trust — Render services

Services in **Ivan's workspace** (created 2026-06-21).

| Resource | URL / Dashboard | ID |
|----------|-----------------|-----|
| **PostgreSQL** `dontrust-db` | [Dashboard](https://dashboard.render.com/d/dpg-d8s2nj37uimc73fsi3gg-a) | `dpg-d8s2nj37uimc73fsi3gg-a` |
| **API** `dontrust-api` | https://dontrust-api.onrender.com | `srv-d8s2opreo5us73e1vbig` |
| **TMA** `dontrust-tma` | https://dontrust-tma.onrender.com | `srv-d8s2nkr7uimc73fsi4rg` |
| **Admin** `dontrust-admin` | https://dontrust-admin.onrender.com | `srv-d8s2npj7uimc73fsia70` |

Repo: https://github.com/BobPoundmax/DonTrust (branch `main`)

Infrastructure as code: [`render.yaml`](../render.yaml) at repo root (includes all four resources).

---

## Production verified (2026-06-24)

| Check | Status |
|-------|--------|
| API `/health` | `ok`, `mockBlockchain: true`, `inviteLinksEnabled: true` |
| API deploy | Live on `main` (`a6588f0`+) |
| Postgres `dontrust-db` | Available (Basic 256MB) |
| TMA / Admin static deploys | Live on `main` |
| SPA rewrite `/*` → `/index.html` | **200** on `/invites`, `/deals/:id`, `/disputes` |
| `DATABASE_URL` | Linked (internal) |
| `JWT_SECRET`, bot tokens, `CORS_ORIGIN`, `ADMIN_TELEGRAM_IDS` | Set |
| `TELEGRAM_TMA_URL`, `TELEGRAM_WEBHOOK_BASE_URL` | Set — webhook registers on API start |
| `VITE_API_URL` (TMA + Admin) | Set |
| `VITE_TELEGRAM_BOT_USERNAME` (TMA) | Set |
| Client bot Menu Button | Set on API startup (`setChatMenuButton`) |
| Admin bot Menu Button | Set via Bot API → `https://dontrust-admin.onrender.com` |
| TON Connect manifest | Points to `https://dontrust-tma.onrender.com` |
| `ARCHIVE_FORUM_LIST_IDS` | **Pending** — one-time forum setup (see below) |

**Health flags** (after health endpoint deploy):

```json
GET https://dontrust-api.onrender.com/health
{
  "ok": true,
  "mockBlockchain": true,
  "inviteLinksEnabled": true,
  "botConfigured": true,
  "archiveConfigured": false,
  "archiveForumsVerified": false,
  "archiveForums": [],
  "openAiConfigured": false,
  "webhookConfigured": true,
  "tmaUrlConfigured": true
}
```

When `archiveConfigured` is `false`, archive topic mirror and file uploads are skipped; TMA text chat and bot DM still work.

After setting `ARCHIVE_FORUM_LIST_IDS`, redeploy API and verify:
- `archiveConfigured: true`
- `archiveForumsVerified: true`
- each entry in `archiveForums[]` has `"ok": true`

---

## Before first successful deploy

1. **Push code to GitHub** — Render deploys from `main`; local MVP code must be committed and pushed.
2. **Link Postgres to API** — in [dontrust-api → Environment](https://dashboard.render.com/web/srv-d8s2opreo5us73e1vbig):
   - Add `DATABASE_URL` → **Add from database** → `dontrust-db` → **Internal connection string**
3. **Secrets on API** (Environment):
   - `JWT_SECRET` — **Generate** or paste a long random string
   - `TELEGRAM_BOT_TOKEN` — from @BotFather (client TMA bot)
   - `TELEGRAM_BOT_ADMIN_TOKEN` — from @BotFather (separate admin bot / admin Mini App)
   - `TELEGRAM_BOT_USERNAME` — bot username without `@`
   - `TELEGRAM_TMA_URL` — `https://dontrust-tma.onrender.com`
   - `TELEGRAM_TMA_APP_SHORT_NAME` — if Mini App uses `t.me/bot/appname` (optional)
   - `TELEGRAM_WEBHOOK_BASE_URL` — `https://dontrust-api.onrender.com` (registers bot webhook on deploy)
   - `TELEGRAM_WEBHOOK_SECRET` — optional secret for webhook header verification
   - `ARCHIVE_FORUM_LIST_IDS` — comma-separated archive supergroup chat IDs (optional until forum ready)
   - `ARCHIVE_RETENTION_DAYS` — default 30 (topic delete after deal closed)
   - `MAX_ATTACHMENT_BYTES` — default 20971520 (20 MB)
   - `OPENROUTER_API_KEY` — OpenRouter for chat monitoring + AI arbiters (required for real arbitration)
   - **Platform TON wallets** (on `dontrust-api`; fill before `MOCK_BLOCKCHAIN=false`):
     - `TON_NETWORK` — `testnet` (default) or `mainnet`
     - `PLATFORM_WALLET_MNEMONIC` — **Secret** — operator wallet seed (24 words); signs dispute/release txs
     - `PLATFORM_TREASURY_ADDRESS` — receives executor deposit (N%); MVP: same as operator address
     - `PLATFORM_ORACLE_ADDRESS` — authorized in escrow contract; MVP: same as operator address
     - `ESCROW_FACTORY_ADDRESS` — deployed escrow/factory contract address (after deploy)
     - Testnet reference: `kQAUEFuvyp3uizEpQhNsM2RZLFFug5FzCDHd9w3aNP8nr16R` (`packages/contracts/deployments/testnet.json`)
     - `TONCENTER_API_KEY` — optional; reduces Toncenter rate limits for oracle sends
   - `OPENAI_API_KEY` — deprecated; optional legacy direct OpenAI
   - `ADMIN_TELEGRAM_IDS` — comma-separated numeric Telegram user IDs allowed to open admin (e.g. `123456789`)
   - `CORS_ORIGIN` — `https://dontrust-tma.onrender.com,https://dontrust-admin.onrender.com` (comma-separated)
4. **Health check** (optional): set path `/health` on API service settings.
5. **Static sites** — confirm env at build time:
   - `VITE_API_URL` = `https://dontrust-api.onrender.com` on both `dontrust-tma` and `dontrust-admin`
   - `VITE_TELEGRAM_BOT_USERNAME` = same as API `TELEGRAM_BOT_USERNAME` (without `@`) on `dontrust-tma` — fallback for invite links in the UI
   - `VITE_TELEGRAM_TMA_APP_SHORT_NAME` — optional, same as API if using `t.me/bot/appname`
6. **TON Connect manifest** — after TMA URL is live, update `apps/tma/public/tonconnect-manifest.json` `url` field to `https://dontrust-tma.onrender.com` and redeploy TMA.
7. **Admin bot (BotFather)** — create a second bot; set **Menu Button** → Web App URL `https://dontrust-admin.onrender.com`
8. **Run migration** — API deploy runs `db:deploy`; after admin-panel migration, verify `platform_config` table exists.

### Archive forum (one-time, still required)

1. Create private supergroup **DonTrust Archive 1** with **Topics** enabled
2. Add **@DonTrust_bot** as admin: Post Messages, Manage Topics, Delete Messages
3. Copy `chat_id` (format `-100…`) → `ARCHIVE_FORUM_LIST_IDS` on API → redeploy
4. **Auto-detect:** when the bot is promoted to admin in a forum supergroup, admins receive a DM with the `chat_id` to paste into env

---

## Admin smoke test

1. Open admin bot in Telegram → Menu Button → admin Mini App loads
2. **Settings** — change deposit % → create a new deal in TMA → verify deposit % on deal
3. Open a dispute in TMA → **Escalate to admin** or **Appeal to admin**
4. Admin **Dispute queue** shows the deal → open → set refund % → **Finalize decision**
5. Deal status in TMA becomes `completed`

## Client bot smoke test

1. Open client bot → **Start** → welcome + inline **Open Don Trust**; menu button opens TMA
2. Complete a deal (both deposits) → archive topic appears in configured forum (if `ARCHIVE_FORUM_LIST_IDS` set)
3. Send a chat message in TMA → mirror in topic + DM to the other party
4. Upload a photo/PDF in TMA chat → appears in archive topic; edit/delete message → `✏️ EDIT` / `🗑 DELETED` in topic
5. Open dispute → evidence link/file; mock AI resolves automatically (~4s); bot DM to both parties
6. Grace period deal → customer receives DM at −3 and −1 day (cron); auto-release DM when grace expires

## Blockchain smoke test (testnet)

**Prerequisite:** API build runs `npm run contracts:build` and copies `EscrowFactory.compiled.json` to `apps/api/dist/assets/` (see [`render.yaml`](../render.yaml) `buildCommand`). Without this, per-deal escrow deploy fails with `ENOENT` on Render.

**Prerequisite:** after any change to `packages/contracts`, redeploy factory and update `ESCROW_FACTORY_ADDRESS` (old deals keep old contract code).

1. Deploy factory: `npm run contracts:deploy:testnet` (or use address in `packages/contracts/deployments/testnet.json`)
2. On API env: set `ESCROW_FACTORY_ADDRESS`, `PLATFORM_WALLET_MNEMONIC`, `PLATFORM_TREASURY_ADDRESS`, `PLATFORM_ORACLE_ADDRESS` (MVP: same W5 address for treasury + oracle)
3. Set `USDT_JETTON_MASTER=kQD0GKBM8ZbryVk2aESmzfU6b9b_8era_IkvBSELujFZPsyy` (testnet)
4. Fund operator wallet with testnet TON (≥ 0.5 TON)
5. Run `npm run check:blockchain` locally with the same env — expect `Signing configured: true` and wallet balance
6. Set `MOCK_BLOCKCHAIN=false` on API → redeploy
7. Executor connects wallet in TMA **before** customer creates deal (escrow deploy needs executor `wallet_address`)
8. **TMA deposit screen** — buttons **Lock escrow** / **Lock deposit** (no «mock» in UI). With `MOCK_BLOCKCHAIN=false`: TonConnect popup; with `true`: status change without on-chain tx.
9. **TON deal:** customer TonConnect deposit → executor deposit → customer ReleaseFull + acceptance → `completed`
10. **USDT deal:** both parties need testnet USDT in jetton wallet + TON for gas; customer/executor send jetton transfer to escrow via TMA deposit screen → API confirm polls contract state
11. Grace auto-release and admin dispute resolve send oracle messages (`TriggerAutoRelease`, `OracleResolve`) when contract address is set
12. `/health` → `mockBlockchain: false`, `blockchainSigningConfigured: true`

---

## SPA routing (TMA and Admin)

Both static sites use React Router (`BrowserRouter`) with path-based URLs such as `/deals/:id`, `/invites`, and `/history`. On a full page refresh the CDN must serve `index.html` for those paths; otherwise Render returns a blank **Not Found** page before React loads.

**Required rule** on each static site (`dontrust-tma`, `dontrust-admin`):

| Type | Source | Destination |
|------|--------|-------------|
| Rewrite | `/*` | `/index.html` |

This rule is defined in [`render.yaml`](../render.yaml). If a service was created manually (MCP or Dashboard) before Blueprint sync, verify the rule exists:

- [dontrust-tma → Redirects/Rewrites](https://dashboard.render.com/static/srv-d8s2nkr7uimc73fsi4rg)
- [dontrust-admin → Redirects/Rewrites](https://dashboard.render.com/static/srv-d8s2npj7uimc73fsia70)

The rule takes effect immediately; no redeploy is needed.

**Smoke test** (browser or `curl -I`):

1. `https://dontrust-tma.onrender.com/invites` → **200** (not 404)
2. `https://dontrust-tma.onrender.com/deals/{any-id}` → **200**
3. In Telegram TMA: open a deal or Invites/History tab → refresh → app loads (spinner, then content)
4. `https://dontrust-admin.onrender.com/disputes` → **200**

To add the rule via API (requires `RENDER_API_KEY`):

```powershell
$body = @{ type = 'rewrite'; source = '/*'; destination = '/index.html'; priority = 0 } | ConvertTo-Json
Invoke-RestMethod -Uri 'https://api.render.com/v1/services/{serviceId}/routes' -Method POST `
  -Headers @{ Authorization = "Bearer $env:RENDER_API_KEY" } -ContentType 'application/json' -Body $body
```

---

## Blueprint sync (alternative)

Instead of manual MCP-created services, you can use **Blueprint** from repo:

1. Dashboard → **Blueprints** → **New Blueprint Instance**
2. Connect `BobPoundmax/DonTrust` → applies `render.yaml`

If Blueprint and MCP services duplicate names, delete one set first to avoid conflicts.

---

## Estimated cost (Starter)

- API: Starter web service
- TMA + Admin: Static sites (free tier eligible)
- Postgres: Basic 256MB

See [Render pricing](https://render.com/pricing).
