# API scripts

One-off maintenance/diagnostic scripts, run with `tsx` (see `package.json` for npm aliases).

## `purge-test-deals.ts`

Purges all deals and their related data (chat messages, mock transactions, disputes,
dispute evidence, archive forum topics) from the database. See ADR-0018 in
[`docs/SPECIFICATION.md`](../../../../docs/SPECIFICATION.md): EscrowVault v3.1 does not
migrate deals created against the old per-deal `DealEscrow` contracts, so all existing
(test) deals are wiped instead. **Users, `PlatformConfig` and `AiPlatformConfig` are not
touched.**

There is no on-chain recovery — if any of the purged deals had funds locked in an old
`DealEscrow` contract on testnet, those funds are abandoned (this is expected and
accepted per ADR-0018; only test data was affected).

```bash
# from apps/api

# 1. Dry run — prints counts, does not delete anything
npm run purge:test-deals

# 2. Actually delete everything (deals, messages, mock tx, disputes, evidence)
npm run purge:test-deals -- --confirm

# 3. Same, but skip calling the Telegram Bot API to delete archive forum topics
#    (DB pointers are purged either way; use if TELEGRAM_BOT_TOKEN is unset or
#    you don't want to touch Telegram)
npm run purge:test-deals -- --confirm --skip-archive
```

Requires `DATABASE_URL` in the environment (same as the API server). Archive topic
deletion additionally requires `TELEGRAM_BOT_TOKEN`; without it the script logs a
warning and only clears the DB pointers, leaving the Telegram topics in place.

## `check-blockchain.ts` / `check-openrouter.ts`

Configuration smoke tests — run via `npm run check:blockchain` / `npm run check:openrouter`.
