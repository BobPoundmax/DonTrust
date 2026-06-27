# Don Trust — TON escrow contracts (Tact + Blueprint)

## Build & test

```powershell
npm run contracts:build
npm run contracts:test
```

## Deploy EscrowFactory (testnet)

1. Fund deployer wallet with **≥ 0.2 testnet TON** ([@testgiver_ton_bot](https://t.me/testgiver_ton_bot)).
2. Set `PLATFORM_WALLET_MNEMONIC` on Render (dontrust-api) or in repo root `.env`.
3. Deploy:

```powershell
# From repo root — loads mnemonic from Render API (RENDER_API_KEY required)
npm run contracts:deploy:testnet:render

# Or local .env
npm run contracts:deploy:testnet -w @dontrust/contracts
```

4. Script prints `ESCROW_FACTORY_ADDRESS`. Set on Render:

```
ESCROW_FACTORY_ADDRESS=kQ...
```

Or re-run deploy after funding; then update Render manually or via MCP.

## Contracts

| Contract | Role |
|----------|------|
| `EscrowFactory` | Singleton — `ESCROW_FACTORY_ADDRESS` |
| `DealEscrow` | Per-deal escrow (deployed by factory) |

See [docs/SPECIFICATION.md](../../docs/SPECIFICATION.md) ADR-0015.
