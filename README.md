# Don Trust

P2P escrow on TON — Telegram Mini App + API.

## Status

**MVP scaffold → Demo MVP:** TMA + REST API with mock blockchain (`MOCK_BLOCKCHAIN=true`) and real TON Connect wallet binding. Archive v2, notifications, AI moderator (see ADR-0013).

Product spec: [`docs/SPECIFICATION.md`](docs/SPECIFICATION.md)

## Quick start

See **[`docs/LOCAL_DEV.md`](docs/LOCAL_DEV.md)** for PostgreSQL, env vars, and running locally.

```powershell
npm install
docker compose up -d
copy .env.example .env
npm run db:deploy -w @dontrust/api
npm run dev
```

- TMA: http://localhost:5173 (`?devRole=executor` for executor dev user)
- API: http://localhost:3001/health

## Structure

```text
DonTrust/
├── apps/
│   ├── api/          # Hono REST API + Prisma
│   ├── admin/        # Admin web app (allowlist-gated)
│   └── tma/          # Vite React Telegram Mini App
├── packages/
│   └── shared/       # Shared types and constants
├── docs/
├── render.yaml       # Render Blueprint
└── docker-compose.yml
```

## Deploy (Render)

Services are provisioned in Render — see **[`docs/RENDER_SERVICES.md`](docs/RENDER_SERVICES.md)** for URLs and post-create checklist.

Blueprint: [`render.yaml`](render.yaml)

## Repository

- **GitHub:** [BobPoundmax/DonTrust](https://github.com/BobPoundmax/DonTrust) (private)
