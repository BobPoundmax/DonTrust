# Don Trust — TON escrow contracts (Tact + Blueprint)

## Build & test

```powershell
npm run contracts:build
npm run contracts:test
```

## EscrowVault v3.1 (current — ADR-0018)

Single vault contract holding all deals in a dict `dealId -> Deal` (TON + USDT Jetton).
Message set, opcodes and payload encoding: [`vault-messages.md`](vault-messages.md).

### Deploy EscrowVault (testnet)

1. Fund deployer wallet with **≥ 0.2 testnet TON** ([@testgiver_ton_bot](https://t.me/testgiver_ton_bot)).
2. Set `PLATFORM_WALLET_MNEMONIC` on Render (dontrust-api) or in repo root `.env`.
3. Deploy:

```powershell
# From repo root — loads mnemonic from Render API (RENDER_API_KEY required)
npm run contracts:deploy:vault:testnet:render

# Or local .env
npm run deploy:vault:testnet -w @dontrust/contracts
```

4. Script prints `ESCROW_VAULT_ADDRESS` and saves it to
   `deployments/testnet.json` (`escrowVaultAddress`). Set on Render:

```
ESCROW_VAULT_ADDRESS=kQ...
```

---

## Legacy: Deploy EscrowFactory (testnet)

> Superseded by EscrowVault v3.1. Kept for reference; not used by new deals.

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
| `EscrowVault` | **Current** — singleton vault, dict `dealId -> Deal` (`ESCROW_VAULT_ADDRESS`, ADR-0018) |
| `EscrowFactory` | Legacy singleton — `ESCROW_FACTORY_ADDRESS` (ADR-0015, superseded) |
| `DealEscrow` | Legacy per-deal escrow (deployed by factory, superseded) |

See [docs/SPECIFICATION.md](../../docs/SPECIFICATION.md) ADR-0018 (EscrowVault) and ADR-0015 (legacy).
