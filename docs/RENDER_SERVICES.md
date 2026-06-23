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
