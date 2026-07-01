# EscrowVault v3.1 — message & state reference

> Interlayer contract between **Этап 1 (contract)** and **Этапы 2/3 (API, TMA)**.
> Do not change opcodes / field order / `dealId` encoding without syncing API + TMA.
> Source of truth: `contracts/escrow_vault.tact` + `contracts/vault_messages.tact`.
> ADR: [`docs/SPECIFICATION.md`](../../docs/SPECIFICATION.md) ADR-0018.

## Contract

- **One** `EscrowVault` singleton holds every deal in a dict `dealId -> Deal`.
- Holds **TON and USDT Jetton** escrow in the same contract.
- Deployed address → env `ESCROW_VAULT_ADDRESS` (+ `deployments/testnet.json.escrowVaultAddress`).
- `init(oracle, treasury, jettonMaster, defaultGracePeriod)`.

### Recommended integration

API / TMA should **import the generated wrapper** rather than hand-encoding cells:

```ts
import {
  EscrowVault,
  storeOpenDeal, storePayFee, storePayPartial, storeRelease,
  storeCancelOpenDeal, storeExtendDeadline, storeRequestRemainder, storeCancelRemainderRequest,
  storeClaimRemaining, storeDeclineRemaining, storeResolve,
  storeMarkDelivered, storeSetDisputed,
  EscrowVault_opcodes,
  JETTON_OP_OPEN_DEAL, JETTON_OP_PAY_FEE,
} from '@dontrust/contracts/build/EscrowVault/EscrowVault_EscrowVault';
```

`EscrowVault.fromAddress(addr)` gives a typed contract for `getDeal(dealId)` and `send(...)`.

## `Deal` struct (getter `getDeal(dealId) -> Deal | null`)

| Field | Type | Meaning |
|-------|------|---------|
| `customer` | Address | deal customer (escrow payer) |
| `executor` | Address | deal executor (payout target) |
| `escrowAmount` | coins | original escrow (basis for min PayPartial chunk) |
| `balance` | coins | remaining escrow held for this deal |
| `depositPercent` | uint8 | executor platform-fee percent (N%) |
| `deadline` | uint32 | on-chain work deadline (unix s) |
| `gracePeriod` | uint32 | grace seconds after deadline |
| `currency` | uint8 | `0` TON, `1` Jetton |
| `status` | uint8 | `0` OPEN, `1` ACTIVE, `2` COMPLETED, `3` CANCELLED |
| `feePaid` | bool | executor fee received |
| `resultDelivered` | bool | mirrored from off-chain deliver (oracle) |
| `disputed` | bool | mirrored from off-chain dispute (oracle) |
| `remainderRequested` | bool | customer holding remainder; blocks ClaimRemaining |

**Constants:** `CURRENCY_TON=0`, `CURRENCY_JETTON=1`, `STATUS_OPEN=0`, `STATUS_ACTIVE=1`,
`STATUS_COMPLETED=2`, `STATUS_CANCELLED=3`, `TON_DUST=10_000_000` (0.01 TON),
`JETTON_FWD_TON=50_000_000` (0.05 TON), `JETTON_DUST=10_000` (0.01 USDT).

## Messages (TON path — direct internal message to the vault)

`dealId` is a `uint64` field inside every message body (not derived from address).

| Message | opcode (dec) | Sender | Extra fields | Guards |
|---------|-------------:|--------|--------------|--------|
| `OpenDeal` | 1548693309 | customer | `executor:Addr, escrowAmount:coins, depositPercent:uint8, deadline:uint32, gracePeriod:uint32, currency:uint8` | `currency==TON`; deal not exists; `value >= escrowAmount + TON_DUST` |
| `PayFee` | 1861055722 | executor | — | status OPEN; `!feePaid`; `value >= fee + TON_DUST` (fee = escrow·%/100) |
| `CancelOpenDeal` | 4083639473 | customer or oracle | — | status OPEN; `!feePaid`; `balance>0` → refund customer, status CANCELLED |
| `PayPartial` | 206264182 | customer | `amount:coins` | status ACTIVE; `0 < amount <= balance`; `amount >= max(1%,dust)` **or** `== balance` |
| `Release` | 1511303390 | customer | — | status ACTIVE; `balance>0` (**allowed even if disputed**) |
| `ExtendDeadline` | 832003068 | customer | `newDeadline:uint32` | status ACTIVE; `newDeadline > deadline` |
| `RequestRemainder` | 3339162922 | customer | — | status ACTIVE; `resultDelivered`; `!remainderRequested` |
| `CancelRemainderRequest` | 1550032206 | customer | — | status ACTIVE; `remainderRequested` |
| `ClaimRemaining` | 398836313 | executor | — | status ACTIVE; `!remainderRequested`; `!disputed`; `now >= deadline+grace`; `balance>0` |
| `DeclineRemaining` | 1474275419 | executor | — | status ACTIVE; `balance>0` → refund customer |
| `Resolve` | 11467405 | **oracle** | `refundPercent:uint8` | status ACTIVE; `disputed`; `refundPercent<=100` → refund% customer, rest executor |
| `MarkDelivered` | 3680161175 | **oracle** | — | status ACTIVE → set `resultDelivered` (mirror off-chain deliver) |
| `SetDisputed` | 1720096587 | **oracle** | — | status ACTIVE → set `disputed` (mirror off-chain dispute) |

`balance` reaching `0` (via PayPartial / Release / Claim / Decline / Resolve) sets `status = COMPLETED`.

### Settlement gas

TON settlement messages must attach `value >= TON_DUST` (0.01 TON) for gas; jetton settlement
messages must attach `value >= JETTON_FWD_TON + TON_DUST` (0.06 TON). Escrow of *other* deals in
the pool is never spent on gas — gas is covered by the incoming message value.

## Jetton (USDT) path — TEP-74 transfer + forward payload

Jetton **OpenDeal** and **PayFee** arrive as a `JettonTransferNotification` (opcode 1851780529)
from the vault's own jetton wallet. The **forward payload** is an inline cell (no ref) encoding
the op + args. The jetton `amount` transferred **is** the escrow (OpenDeal) or the fee (PayFee).

### `OpenDeal` forward payload

```
storeUint(JETTON_OP_OPEN_DEAL, 32)   // 1330660686 = 0x4F50454E "OPEN"
storeUint(dealId, 64)
storeAddress(executor)
storeUint(depositPercent, 8)
storeUint(deadline, 32)
storeUint(gracePeriod, 32)
```

`escrowAmount = balance = <jetton amount transferred>`, `customer = notification.sender`.

### `PayFee` forward payload

```
storeUint(JETTON_OP_PAY_FEE, 32)     // 1346782533 = 0x50464545 "PFEE"
storeUint(dealId, 64)
```

Requires `notification.sender == deal.executor`, `amount >= escrow·%/100`; forwards the exact fee
jetton to `treasury`, refunds any overpayment to executor, and activates the deal.

### Jetton payouts

`PayPartial` / `Release` / `ClaimRemaining` / `DeclineRemaining` / `Resolve` for jetton deals emit
an outbound `JettonTransfer` (opcode 260734629) from the vault jetton wallet to the recipient's
jetton wallet. The vault records its jetton wallet on the first notification
(getter `getVaultJettonWallet()`).

## Settlement model notes (for API — Этап 2)

- **No on-chain DeliverResult** (executor never signs a deliver tx) and **no oracle timer/payout
  transactions**. After grace, settlement is an explicit action by customer or executor.
- `settlementDeadlineAt = max(backendDeadline, onChainDeadline) + grace`; re-read `deadline` from
  `getDeal` after `ExtendDeadline`.
- On `Release` confirmed while `disputed`, backend closes the off-chain dispute.
- `resultDelivered` / `disputed` are **off-chain-driven mirrors**: backend sends `MarkDelivered`
  when the executor submits a result off-chain, and `SetDisputed` when a dispute opens, so the
  on-chain guards (RequestRemainder / Resolve) stay consistent with backend state.
